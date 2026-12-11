import { convertToExcalidrawElements, FONT_FAMILY, ROUNDNESS } from "@excalidraw/excalidraw";
import identite from "./identite.json";
import { LARGEUR, HAUTEUR } from "./nuancier.js";

// Mise en page de depart, utilisee seulement quand le tableau est vide.
// Ensuite tout vit dans la scene enregistree sur le serveur.

const CARTE_L = 160;
const CARTE_H = 114;
const PAS = 16;
const COLONNES = 8;
const LIEN_FRESQUE = "https://fresquedesrisquesdelia.org/animateurs/";
const TITRE = FONT_FAMILY["Saira Condensed"];
const TEXTE = "#495057";

// Zones qui restent modifiables par tous
const LIBRES = new Set(["concertation", "decisions", "maj"]);

const cadre = { strokeColor: "#adb5bd", backgroundColor: "transparent", roughness: 0, strokeWidth: 1 };
const arrondi = { roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS } };

function bloc(id, x, y, largeur, hauteur, titre, taille = 44) {
  return [
    { type: "rectangle", id, x, y, width: largeur, height: hauteur, ...cadre, ...arrondi },
    { type: "text", id: `${id}-titre`, x, y: y + 16, text: titre, fontSize: taille, fontFamily: TITRE, strokeColor: TEXTE },
  ];
}

function texte(id, x, y, contenu, taille, police = FONT_FAMILY.Nunito) {
  return { type: "text", id, x, y, text: contenu, fontSize: taille, fontFamily: police, strokeColor: TEXTE };
}

function losange(id, x, y, contenu) {
  return {
    type: "diamond", id, x, y, width: 400, height: 300, ...cadre,
    label: { text: contenu, fontSize: 32, fontFamily: TITRE, strokeColor: TEXTE },
  };
}

function fleche(de, vers, x1, y1, x2, y2) {
  return {
    type: "arrow", x: x1, y: y1, width: x2 - x1, height: y2 - y1,
    start: { id: de }, end: { id: vers }, ...cadre, endArrowhead: "arrow",
  };
}

function taille(url) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => ok(null);
    img.src = url;
  });
}

export async function miseEnPageInitiale(cartes, logos) {
  // Les titres sont mesures avec leur police : elle doit etre chargee avant
  await Promise.all(
    identite.polices.map(async (p) => {
      const police = new FontFace(p.nom, `url(/polices/${p.fichier}.woff2)`);
      document.fonts.add(await police.load());
    }),
  );
  const s = [];

  // Colonne 1 : guide, avancement, rejoindre
  s.push(...bloc("guide", 0, 0, 640, 520, "Guide d'utilisation"));
  s.push(...bloc("avancement", 0, 560, 640, 520, "Avancement"));
  s.push(...bloc("rejoindre", 0, 1120, 640, 360, "Rejoindre"));

  // Colonne 2 : identite visuelle
  s.push(...bloc("identite", 680, 0, 560, 1480, "Identité visuelle"));
  s.push(...bloc("couleurs", 704, 90, 512, 480, "Couleurs", 30));
  identite.couleurs.forEach((ligne, i) => {
    const y = 160 + i * 132;
    s.push(texte(`couleurs-${i}-nom`, 728, y, ligne.nom, 18));
    s.push({ type: "image", id: `nuancier-${i}`, fileId: `nuancier:${i}`, x: 728, y: y + 34, width: LARGEUR, height: HAUTEUR });
  });

  s.push(...bloc("logos", 704, 610, 512, 440, "Logos", 30));
  let lx = 728;
  let ly = 690;
  for (const url of logos) {
    const t = await taille(url);
    if (!t) continue;
    const l = Math.round((90 * t[0]) / t[1]);
    if (lx + l > 1192) {
      lx = 728;
      ly += 106;
    }
    if (ly + 90 > 1030) break;
    s.push({ type: "image", id: `logo-${url}`, fileId: `src:${url}`, x: lx, y: ly, width: l, height: 90 });
    lx += l + 16;
  }

  s.push(...bloc("polices", 704, 1090, 512, 360, "Polices", 30));
  identite.polices.forEach((p, i) => s.push(texte(`police-${p.id}`, 728, 1170 + i * 86, p.nom, 44, p.id)));

  // Cartes : une ligne par lot, retour a la ligne toutes les 8 cartes
  const grilleL = COLONNES * (CARTE_L + PAS) - PAS + 48;
  const cx = 1280;
  s.push(...bloc("cartes", cx, 0, grilleL + 640, 1480, "Cartes"));
  s.push(...bloc("grille", cx + 24, 90, grilleL, 1366, "Toutes les cartes", 30));
  s.push(...bloc("demandes", cx + 48 + grilleL, 90, 568, 1366, "Demandes de modifs et retours", 30));

  const lots = [];
  for (const c of cartes) (lots[c.lot ?? 1] ??= []).push(c);
  let y = 170;
  for (const lot of lots.filter(Boolean)) {
    lot.forEach((c, i) => {
      if (i > 0 && i % COLONNES === 0) y += CARTE_H + PAS;
      s.push({
        type: "image", id: `carte-${c.id}`, fileId: `carte:${c.id}:recto`,
        x: cx + 48 + (i % COLONNES) * (CARTE_L + PAS), y, width: CARTE_L, height: CARTE_H,
      });
    });
    y += CARTE_H + PAS + 24;
  }

  s.push(...bloc("liens", cx + grilleL + 680, 0, 560, 720, "Liens utiles"));

  // Fresques de reference : une seule version pour l'instant
  const fy = 1560;
  s.push(...bloc("fresques", cx, fy, 1280, 760, "Fresques de référence"));
  s.push(texte("fresque-gp-titre", cx + 40, fy + 90, "Version grand public", 24));
  s.push({
    type: "image", id: "fresque-gp", fileId: "src:/fresques/reference-gp.webp",
    x: cx + 40, y: fy + 140, width: 1200, height: 539,
  });

  // Concertation, decisions, mise a jour : modifiables par tous
  s.push(losange("concertation", cx + 1400, fy + 80, "Concertation"));
  s.push(losange("decisions", cx + 1860, fy + 400, "Décisions"));
  s.push(losange("maj", cx + 2320, fy + 80, "Mise à jour"));
  const dx = cx + 48 + grilleL + 284;
  s.push(fleche("demandes", "concertation", dx, 1462, cx + 1590, fy + 90));
  s.push(fleche("fresques", "concertation", cx + 1290, fy + 230, cx + 1400, fy + 230));
  s.push(fleche("concertation", "decisions", cx + 1690, fy + 310, cx + 1950, fy + 465));
  s.push(fleche("decisions", "maj", cx + 2150, fy + 465, cx + 2410, fy + 310));

  const rectangles = Object.fromEntries(s.filter((e) => e.type === "rectangle").map((e) => [e.id, e]));

  // Le decor de depart est verrouille, sauf les zones libres et les fleches
  return convertToExcalidrawElements(s, { regenerateIds: false }).map((e) => {
    const plus = { locked: !(LIBRES.has(e.id) || LIBRES.has(e.containerId) || e.type === "arrow") };
    if (e.type === "image") plus.status = "saved";
    if (e.id.startsWith("carte-")) plus.customData = { carte: e.id.slice(6) };
    if (e.id.startsWith("nuancier-")) plus.customData = { nuancier: Number(e.id.slice(9)) };
    if (e.id === "fresque-gp") plus.link = LIEN_FRESQUE;
    const zone = rectangles[e.id.replace(/-titre$/, "")];
    if (e.id.endsWith("-titre") && zone) {
      plus.x = zone.x + (zone.width - e.width) / 2;
      plus.customData = { zone: zone.id };
    }
    return { ...e, ...plus };
  });
}
