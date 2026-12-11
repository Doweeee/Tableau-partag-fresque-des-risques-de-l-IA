import { useEffect, useRef, useState } from "react";
import { Excalidraw, MainMenu, CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { miseEnPageInitiale } from "./miseEnPage.js";

const INTROUVABLE =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="398"><rect width="560" height="398" fill="#e9ecef"/>' +
      '<text x="280" y="210" text-anchor="middle" font-family="sans-serif" font-size="36" fill="#868e96">Carte introuvable</text></svg>',
  );

function lireDataURL(blob) {
  return new Promise((ok) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result);
    lecteur.readAsDataURL(blob);
  });
}

// Ce qu'on enregistre : jamais les images, seulement leur identifiant.
// Une carte retournee est enregistree cote recto : le retournement reste personnel.
function pourServeur(elements) {
  const garder = elements
    .filter((e) => !e.isDeleted)
    .map((e) => (e.customData?.carte ? { ...e, fileId: `carte:${e.customData.carte}:recto` } : e));
  return JSON.stringify({ elements: garder });
}

export default function App() {
  const [depart, setDepart] = useState(null);
  const api = useRef(null);
  const cartes = useRef([]);
  const fichiers = useRef({});
  const dernier = useRef("");
  const minuteur = useRef(0);

  useEffect(() => {
    Promise.all([
      fetch("/api/scene").then((r) => r.json()),
      fetch("/api/cartes").then((r) => (r.ok ? r.json() : { cartes: [] })),
    ]).then(([scene, liste]) => {
      cartes.current = liste.cartes;
      let elements = scene.elements;
      if (elements.length) dernier.current = pourServeur(elements);
      else elements = miseEnPageInitiale(liste.cartes);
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

  // Adresse d'une image : "carte:<id>:<face>" ou "src:<chemin dans le depot du tableau>"
  function adresse(fileId) {
    if (fileId.startsWith("src:")) return fileId.slice(4);
    const [, id, face] = fileId.split(":");
    const carte = cartes.current.find((c) => c.id === id);
    if (!carte) return null;
    return face === "verso" ? carte.versoHd || carte.verso["560"] : carte.recto["560"];
  }

  function chargerFichier(id) {
    fichiers.current[id] ??= (async () => {
      let dataURL = INTROUVABLE;
      let mimeType = "image/svg+xml";
      const url = adresse(id);
      if (url) {
        const reponse = await fetch(url);
        if (reponse.ok) {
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
      if (e.type === "image" && /^(carte|src):/.test(e.fileId || "")) chargerFichier(e.fileId);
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

  // Un clic (sans glisser) sur une carte du socle la retourne, pour soi seulement
  async function auRelachement(outil, etat) {
    const { origin: o, lastCoords: f } = etat;
    if (Math.hypot(f.x - o.x, f.y - o.y) > 3) return;
    const carte = api.current
      .getSceneElements()
      .findLast(
        (e) =>
          e.type === "image" && e.locked && e.customData?.carte &&
          o.x >= e.x && o.x <= e.x + e.width && o.y >= e.y && o.y <= e.y + e.height,
      );
    if (!carte) return;
    const face = carte.fileId.endsWith(":verso") ? "recto" : "verso";
    const fileId = `carte:${carte.customData.carte}:${face}`;
    await chargerFichier(fileId);
    api.current.updateScene({
      elements: api.current.getSceneElements().map((e) => (e.id === carte.id ? newElementWith(e, { fileId }) : e)),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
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
    >
      <MainMenu>
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ToggleTheme />
      </MainMenu>
    </Excalidraw>
  );
}
