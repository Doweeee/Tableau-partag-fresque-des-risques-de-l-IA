import { useEffect, useRef, useState } from "react";
import {
  Excalidraw, MainMenu, Sidebar, CaptureUpdateAction, convertToExcalidrawElements, newElementWith,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { miseEnPageInitiale } from "./miseEnPage.js";
import { imageNuancier, codesAuClic } from "./nuancier.js";
import identite from "./identite.json";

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

  useEffect(() => {
    Promise.all([
      fetch("/api/scene").then((r) => r.json()),
      fetch("/api/cartes").then((r) => (r.ok ? r.json() : { cartes: [], social: [] })),
    ]).then(async ([scene, l]) => {
      cartes.current = l.cartes;
      setListe(l);
      let elements = scene.elements;
      if (elements.length) dernier.current = pourServeur(elements);
      else elements = await miseEnPageInitiale(l.cartes, l.social);
      setDepart({
        elements,
        appState: {
          theme: localStorage.getItem("theme") || "dark",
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

  function auChangement(elements, appState) {
    if (appState.theme !== localStorage.getItem("theme")) localStorage.setItem("theme", appState.theme);
    chargerImages(elements);
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      const texte = pourServeur(elements);
      if (texte === dernier.current) return;
      dernier.current = texte;
      fetch("/api/scene", { method: "PUT", body: texte });
    }, 1000);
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
    api.current.updateScene({
      elements: api.current.getSceneElementsIncludingDeleted().map((e) => (e.id === carte.id ? newElementWith(e, { fileId }) : e)),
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
  );
}
