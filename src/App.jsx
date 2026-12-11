import { useEffect, useRef, useState } from "react";
import {
  Excalidraw, MainMenu, Sidebar, CaptureUpdateAction, convertToExcalidrawElements, newElementWith,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { miseEnPageInitiale } from "./miseEnPage.js";
import { imageNuancier, codesAuClic } from "./nuancier.js";
import identite from "./identite.json";
import { SOCLE_PROTEGE } from "./reglages.js";

const INTROUVABLE =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="398"><rect width="560" height="398" fill="#e9ecef"/>' +
      '<text x="280" y="210" text-anchor="middle" font-family="sans-serif" font-size="36" fill="#868e96">Carte introuvable</text></svg>',
  );

const ICONE_CLAVIER = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
  </svg>
);

function lireDataURL(blob) {
  return new Promise((ok) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result);
    lecteur.readAsDataURL(blob);
  });
}

// Ce qu'on enregistre : jamais les images, seulement leur identifiant.
// Une carte du socle retournee est enregistree cote recto : le retournement reste personnel.
function pourServeur(elements) {
  const garder = elements
    .filter((e) => !e.isDeleted)
    .map((e) => (e.locked && e.customData?.carte ? { ...e, fileId: `carte:${e.customData.carte}:recto` } : e));
  return JSON.stringify({ elements: garder });
}

function sousLePointeur(elements, p, condition) {
  return elements.findLast(
    (e) => e.locked && condition(e) && p.x >= e.x && p.x <= e.x + e.width && p.y >= e.y && p.y <= e.y + e.height,
  );
}

export default function App() {
  const [depart, setDepart] = useState(null);
  const [liste, setListe] = useState({ cartes: [], social: [] });
  const [face, setFace] = useState("recto");
  const api = useRef(null);
  const cartes = useRef([]);
  const fichiers = useRef({});
  const dernier = useRef("");
  const minuteur = useRef(0);
  // Mode admin : le mot de passe est garde dans ce navigateur et envoye avec chaque enregistrement
  const [admin, setAdmin] = useState(false);
  const motDePasse = useRef(localStorage.getItem("admin") || "");
  const [connexion, setConnexion] = useState(false);
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "dark");
  // Derniere version connue de chaque element du socle (verrouille)
  const socle = useRef(new Map());
  // Socle protege desactive (voir reglages.js) : tout le monde a les droits de l'admin
  const libre = admin || !SOCLE_PROTEGE;

  async function verifierAdmin(mdp) {
    const reponse = await fetch("/api/admin", { method: "POST", headers: { "x-admin": mdp } });
    return reponse.ok;
  }

  useEffect(() => {
    if (motDePasse.current) {
      verifierAdmin(motDePasse.current).then((ok) => {
        if (ok) setAdmin(true);
        else localStorage.removeItem("admin");
      });
    }
    Promise.all([
      fetch("/api/scene").then((r) => r.json()),
      fetch("/api/cartes").then((r) => (r.ok ? r.json() : { cartes: [], social: [] })),
      // En local, le fichier tableau.excalidraw du depot fait foi
      import.meta.env.DEV ? fetch("/__tableau").then((r) => (r.ok ? r.json() : null)) : null,
    ]).then(async ([scene, l, fichier]) => {
      cartes.current = l.cartes;
      setListe(l);
      let elements = fichier?.elements.length ? fichier.elements : scene.elements;
      if (elements.length) dernier.current = pourServeur(elements);
      else elements = await miseEnPageInitiale(l.cartes, l.social);
      socle.current = new Map(elements.filter((e) => e.locked && !e.isDeleted).map((e) => [e.id, e]));
      setDepart({
        elements,
        appState: {
          theme,
          currentItemFontFamily: 6,
          currentItemRoughness: 0,
        },
      });
    });
  }, []);

  // Adresse d'une image : "carte:<id>:<face>" ou "src:<chemin>"
  function adresse(fileId) {
    if (fileId.startsWith("src:")) return fileId.slice(4);
    const [, id, cote] = fileId.split(":");
    const carte = cartes.current.find((c) => c.id === id);
    if (!carte) return null;
    return cote === "verso" ? carte.versoHd || carte.verso["560"] : carte.recto["560"];
  }

  function chargerFichier(id) {
    fichiers.current[id] ??= (async () => {
      let dataURL = INTROUVABLE;
      let mimeType = "image/svg+xml";
      if (id.startsWith("nuancier:")) {
        dataURL = imageNuancier(identite.couleurs[Number(id.slice(9))]?.codes ?? []);
        mimeType = "image/png";
      } else {
        const url = adresse(id);
        const reponse = url && (await fetch(url));
        if (reponse?.ok) {
          const blob = await reponse.blob();
          dataURL = await lireDataURL(blob);
          mimeType = blob.type;
        }
      }
      api.current.addFiles([{ id, dataURL, mimeType, created: Date.now() }]);
    })();
    return fichiers.current[id];
  }

  function chargerImages(elements) {
    for (const e of elements) {
      if (e.type === "image" && /^(carte|src|nuancier):/.test(e.fileId || "")) chargerFichier(e.fileId);
    }
  }

  // Socle protege : un non-admin ne peut ni deverrouiller, ni supprimer un element du socle,
  // ni verrouiller ses propres elements. Toute tentative est annulee aussitot.
  // Le serveur applique la meme regle de son cote.
  function protegerSocle(elements, appState) {
    if (libre) {
      socle.current = new Map(elements.filter((e) => e.locked && !e.isDeleted).map((e) => [e.id, e]));
      return false;
    }
    let annule = false;
    // La version restauree doit depasser celle de la tentative, et devient la reference
    const restaurer = (ref, e) => {
      const r = { ...ref, version: Math.max(ref.version, e?.version ?? 0) + 1 };
      socle.current.set(r.id, r);
      return r;
    };
    const suite = elements.map((e) => {
      const ref = socle.current.get(e.id);
      if (ref) {
        // Toute modification d'un element du socle (style, position, ordre, suppression...) est annulee
        if (e.version === ref.version) return e;
        annule = true;
        return restaurer(ref, e);
      }
      if (e.locked && !e.isDeleted) {
        annule = true;
        return newElementWith(e, { locked: false });
      }
      return e;
    });
    const presents = new Set(elements.map((e) => e.id));
    for (const [id, ref] of socle.current) {
      if (!presents.has(id)) {
        annule = true;
        suite.push(restaurer(ref));
      }
    }
    // Un clic droit sur un element verrouille le selectionne : on le deselectionne
    const selection = Object.keys(appState.selectedElementIds).filter((id) => !socle.current.has(id));
    const deselectionner = selection.length !== Object.keys(appState.selectedElementIds).length;
    if (annule || deselectionner) {
      api.current.updateScene({
        ...(annule && { elements: suite }),
        ...(deselectionner && { appState: { selectedElementIds: Object.fromEntries(selection.map((id) => [id, true])) } }),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    }
    if (annule) api.current.setToast({ message: "Cet élément fait partie du socle protégé", duration: 2500 });
    return annule;
  }

  function auChangement(elements, appState) {
    if (appState.theme !== theme) {
      localStorage.setItem("theme", appState.theme);
      setTheme(appState.theme);
    }
    if (protegerSocle(elements, appState)) return;
    chargerImages(elements);
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      const texte = pourServeur(elements);
      if (texte === dernier.current) return;
      dernier.current = texte;
      const headers = admin ? { "x-admin": motDePasse.current } : {};
      fetch("/api/scene", { method: "PUT", body: texte, headers });
      if (import.meta.env.DEV) fetch("/__tableau", { method: "PUT", body: texte });
    }, 1000);
  }

  async function entrerAdmin(mdp) {
    if (!(await verifierAdmin(mdp))) return false;
    motDePasse.current = mdp;
    localStorage.setItem("admin", mdp);
    setAdmin(true);
    setConnexion(false);
    api.current.setToast({ message: "Mode admin activé", duration: 2500 });
    return true;
  }

  function quitterAdmin() {
    motDePasse.current = "";
    localStorage.removeItem("admin");
    setAdmin(false);
  }

  // Un clic (sans glisser) sur un element du socle : retourner une carte,
  // copier une couleur, ou zoomer sur une zone en cliquant son titre
  async function auRelachement(outil, etat) {
    const { origin: o, lastCoords: f } = etat;
    // Un element libre pose par-dessus a la priorite
    if (etat.hit.element || Math.hypot(f.x - o.x, f.y - o.y) > 3) return;
    const elements = api.current.getSceneElements();

    const zone = sousLePointeur(elements, o, (e) => e.customData?.zone);
    if (zone) {
      const cadre = elements.find((e) => e.id === zone.customData.zone);
      if (cadre) api.current.scrollToContent(cadre, { fitToViewport: true, viewportZoomFactor: 0.9, animate: true });
      return;
    }

    const nuancier = sousLePointeur(elements, o, (e) => e.customData?.nuancier !== undefined);
    if (nuancier) {
      const codes = identite.couleurs[nuancier.customData.nuancier]?.codes ?? [];
      const copie = codesAuClic(codes, (o.x - nuancier.x) / nuancier.width);
      if (copie) {
        await navigator.clipboard.writeText(copie);
        api.current.setToast({ message: `Copié : ${copie}`, duration: 2500 });
      }
      return;
    }

    const carte = sousLePointeur(elements, o, (e) => e.type === "image" && e.customData?.carte);
    if (!carte) return;
    const cote = carte.fileId.endsWith(":verso") ? "recto" : "verso";
    const fileId = `carte:${carte.customData.carte}:${cote}`;
    await chargerFichier(fileId);
    const retournee = newElementWith(carte, { fileId });
    // Le retournement n'est pas une modification du socle : il devient la reference
    if (socle.current.has(carte.id)) socle.current.set(carte.id, retournee);
    api.current.updateScene({
      elements: api.current.getSceneElementsIncludingDeleted().map((e) => (e.id === carte.id ? retournee : e)),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }

  // Bibliotheque : pose l'image au centre de l'ecran
  function poser(fileId, largeur, hauteur, customData) {
    const { scrollX, scrollY, zoom, width, height } = api.current.getAppState();
    const x = -scrollX + width / 2 / zoom.value - largeur / 2;
    const y = -scrollY + height / 2 / zoom.value - hauteur / 2;
    const [element] = convertToExcalidrawElements([{ type: "image", fileId, x, y, width: largeur, height: hauteur }]);
    api.current.updateScene({
      elements: [...api.current.getSceneElementsIncludingDeleted(), { ...element, status: "saved", customData }],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    chargerFichier(fileId);
  }

  if (!depart) return null;

  return (
    <div className={`cadre ${theme}${libre ? " admin" : ""}`}>
    {connexion && <Connexion onValider={entrerAdmin} onFermer={() => setConnexion(false)} />}
    <Excalidraw
      excalidrawAPI={(a) => {
        api.current = a;
        setTimeout(() => a.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.95 }));
      }}
      initialData={depart}
      langCode="fr-FR"
      onChange={auChangement}
      onPointerUp={auRelachement}
      UIOptions={{
        canvasActions: {
          changeViewBackgroundColor: false,
          clearCanvas: false,
          export: false,
          loadScene: false,
          saveToActiveFile: false,
        },
      }}
      renderTopRightUI={() => (
        <Sidebar.Trigger name="bibliotheque" title="Bibliothèque" icon={<span className="icone-biblio">▦</span>} />
      )}
    >
      <MainMenu>
        <MainMenu.Item
          icon={ICONE_CLAVIER}
          shortcut="?"
          onSelect={() => api.current.updateScene({ appState: { openDialog: { name: "help" } } })}
        >
          Raccourcis
        </MainMenu.Item>
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ToggleTheme />
        {SOCLE_PROTEGE && <MainMenu.Separator />}
        {SOCLE_PROTEGE &&
          (admin ? (
            <MainMenu.Item onSelect={quitterAdmin}>Quitter le mode admin</MainMenu.Item>
          ) : (
            <MainMenu.Item onSelect={() => setConnexion(true)}>Mode admin</MainMenu.Item>
          ))}
      </MainMenu>

      <Sidebar name="bibliotheque" className="bibliotheque">
        <Sidebar.Header>Bibliothèque</Sidebar.Header>
        <div className="biblio-contenu">
          <details>
            <summary>Cartes</summary>
            <div className="biblio-faces">
              {["recto", "verso"].map((f) => (
                <button key={f} className={face === f ? "actif" : ""} onClick={() => setFace(f)}>
                  {f === "recto" ? "Recto" : "Verso"}
                </button>
              ))}
            </div>
            <div className="biblio-grille">
            {liste.cartes.map((c) => (
              <img
                key={c.id}
                src={c[face]["300"]}
                alt={c.titre || c.id}
                title={c.titre || c.id}
                loading="lazy"
                onClick={() => poser(`carte:${c.id}:${face}`, 160, 114, { carte: c.id })}
              />
            ))}
            </div>
          </details>
          <details>
            <summary>Logos</summary>
            <div className="biblio-grille">
            {liste.social.map((url) => (
              <img
                key={url}
                src={url}
                alt={url.split("/").pop()}
                title={url.split("/").pop()}
                loading="lazy"
                onClick={(ev) => {
                  const { naturalWidth: l, naturalHeight: h } = ev.currentTarget;
                  poser(`src:${url}`, Math.round((120 * l) / h), 120);
                }}
              />
            ))}
            </div>
          </details>
        </div>
      </Sidebar>
    </Excalidraw>
    </div>
  );
}

function Connexion({ onValider, onFermer }) {
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState(false);
  async function valider(ev) {
    ev.preventDefault();
    setErreur(!(await onValider(mdp)));
  }
  return (
    <div className="connexion-fond" onClick={onFermer}>
      <form className="connexion" onClick={(ev) => ev.stopPropagation()} onSubmit={valider}>
        <label htmlFor="mdp-admin">Mot de passe admin</label>
        <input id="mdp-admin" type="password" autoFocus value={mdp} onChange={(ev) => setMdp(ev.target.value)} />
        {erreur && <p>Mot de passe incorrect</p>}
        <div>
          <button type="button" onClick={onFermer}>Annuler</button>
          <button type="submit">Entrer</button>
        </div>
      </form>
    </div>
  );
}
