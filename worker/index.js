import { DurableObject } from "cloudflare:workers";
import { SOCLE_PROTEGE } from "../src/reglages.js";

// Depot du site : lu en lecture seule, jamais modifie.
const DEPOT = "Pause-IA/Fresque-des-risques-de-IA";
const BRANCHE = "main";
const DOSSIERS = ["cartes", "cartes-verso", "social"];
const DUREE_LISTE = 5 * 60 * 1000;

export function estAdmin(request, env) {
  const mdp = request.headers.get("x-admin");
  return Boolean(env.ADMIN_MOT_DE_PASSE) && mdp === env.ADMIN_MOT_DE_PASSE;
}

// Socle protege : pour un non-admin, les elements verrouilles restent tels qu'ils
// etaient (ni deplaces, ni modifies, ni supprimes, ni deverrouilles) et il ne
// peut pas en verrouiller de nouveaux.
function proteger(avant, apres) {
  const socle = new Map(avant.filter((e) => e.locked).map((e) => [e.id, e]));
  const elements = apres.map((e) => socle.get(e.id) ?? (e.locked ? { ...e, locked: false } : e));
  const presents = new Set(apres.map((e) => e.id));
  for (const [id, e] of socle) if (!presents.has(id)) elements.push(e);
  return elements;
}

// Le tableau unique : la version de reference de la scene.
export class Tableau extends DurableObject {
  async fetch(request) {
    const scene = (await this.ctx.storage.get("scene")) || '{"elements":[]}';
    if (request.method === "PUT") {
      let { elements } = JSON.parse(await request.text());
      const avant = JSON.parse(scene).elements;
      // Le tableau vide est initialise par le premier visiteur, socle compris
      if (SOCLE_PROTEGE && avant.length && !estAdmin(request, this.env)) elements = proteger(avant, elements);
      const texte = JSON.stringify({ elements });
      await this.ctx.storage.put("scene", texte);
      return new Response(texte, { headers: { "content-type": "application/json" } });
    }
    return new Response(scene, { headers: { "content-type": "application/json" } });
  }
}

let liste = null;
let listeDate = 0;

async function lireDossier(dossier, env) {
  const entetes = { "user-agent": "tableau-fresque-ia", accept: "application/vnd.github+json" };
  if (env.GITHUB_TOKEN) entetes.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const url = `https://api.github.com/repos/${DEPOT}/contents/site/assets/img/${dossier}?ref=${BRANCHE}`;
  const reponse = await fetch(url, { headers: entetes });
  if (!reponse.ok) throw new Error(`GitHub ${reponse.status} sur ${dossier}`);
  return (await reponse.json()).map((f) => f.name);
}

// Liste des cartes : recto et verso associes par leur nom simplifie,
// numero et lot repris de site/data/cartes.json quand il existe.
async function listerCartes(env) {
  if (liste && Date.now() - listeDate < DUREE_LISTE) return liste;
  const [cartes, versos, social] = await Promise.all(DOSSIERS.map((d) => lireDossier(d, env)));
  let infos = {};
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${DEPOT}/${BRANCHE}/site/data/cartes.json`);
    for (const c of (await r.json()).cartes) infos[c.id] = { n: c.n, lot: c.lot, titre: c.titre };
  } catch {
    infos = {};
  }
  const parId = {};
  for (const nom of cartes) {
    const m = nom.match(/^(.+)-[0-9a-f]{10}-(verso-)?(300|560|900)\.webp$/);
    if (!m) continue;
    const id = m[1];
    parId[id] ??= { id, ...infos[id], recto: {}, verso: {} };
    parId[id][m[2] ? "verso" : "recto"][m[3]] = `/img/cartes/${nom}`;
  }
  for (const nom of versos) {
    const m = nom.match(/^(.+)-[0-9a-f]{10}\.webp$/);
    if (m && parId[m[1]]) parId[m[1]].versoHd = `/img/cartes-verso/${nom}`;
  }
  liste = {
    cartes: Object.values(parId).sort((a, b) => (a.n ?? 999) - (b.n ?? 999) || a.id.localeCompare(b.id)),
    social: social.filter((n) => !n.startsWith(".")).map((n) => `/img/social/${n}`),
  };
  listeDate = Date.now();
  return liste;
}

// Les images du depot du site, servies depuis notre domaine (pas de souci CORS).
// Le nom contient une empreinte : le contenu peut etre garde longtemps.
async function servirImage(chemin) {
  const [, , dossier, fichier] = chemin.split("/");
  if (!DOSSIERS.includes(dossier) || !fichier || fichier.includes("..")) {
    return new Response("introuvable", { status: 404 });
  }
  const source = `https://raw.githubusercontent.com/${DEPOT}/${BRANCHE}/site/assets/img/${dossier}/${fichier}`;
  const reponse = await fetch(source, { cf: { cacheTtl: 31536000, cacheEverything: true } });
  if (!reponse.ok) return new Response("introuvable", { status: 404 });
  const type = fichier.endsWith(".png") ? "image/png" : fichier.endsWith(".jpg") ? "image/jpeg" : "image/webp";
  return new Response(reponse.body, {
    headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/scene") {
      return env.TABLEAU.get(env.TABLEAU.idFromName("tableau")).fetch(request);
    }
    if (url.pathname === "/api/admin") {
      return new Response(null, { status: estAdmin(request, env) ? 204 : 403 });
    }
    if (url.pathname === "/api/cartes") {
      try {
        return Response.json(await listerCartes(env));
      } catch (e) {
        return Response.json({ erreur: e.message }, { status: 502 });
      }
    }
    if (url.pathname.startsWith("/img/")) return servirImage(url.pathname);
    return new Response("introuvable", { status: 404 });
  },
};
