import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import { fileURLToPath } from "node:url";

// Polices du site ajoutees au selecteur de polices d'Excalidraw.
// Excalidraw n'offre pas d'API pour cela : on complete sa liste dans son code au chargement.
// Fichiers dans public/polices. Metriques mesurees dans le navigateur (taille 1000).
const POLICES = [
  { nom: "Saira Condensed", id: 20, fichier: "SairaCondensed", ascender: 1135, descender: -439, lineHeight: 1.25 },
  { nom: "Montserrat", id: 21, fichier: "Montserrat", ascender: 968, descender: -251, lineHeight: 1.25 },
  { nom: "Roboto Slab", id: 22, fichier: "RobotoSlab", ascender: 1048, descender: -271, lineHeight: 1.25 },
];

function remplacer(code, ancien, nouveau) {
  if (!code.includes(ancien)) throw new Error(`polices du site : "${ancien}" introuvable dans Excalidraw`);
  return code.replace(ancien, nouveau);
}

const policesDuSite = {
  name: "polices-du-site",
  transform(code) {
    if (!code.includes("var FONT_FAMILY = {") || code.includes(`"${POLICES[0].nom}": ${POLICES[0].id}`)) return null;
    const familles = POLICES.map((p) => `"${p.nom}": ${p.id}`).join(", ");
    const metriques = POLICES.map(
      (p) =>
        `FONT_METADATA[${p.id}] = { metrics: { unitsPerEm: 1000, ascender: ${p.ascender}, descender: ${p.descender}, lineHeight: ${p.lineHeight} } };`,
    ).join("\n");
    const inits = POLICES.map(
      (p) => `init("${p.nom}", { uri: new URL("/polices/${p.fichier}.woff2", location.href).href, descriptors: {} });`,
    ).join("\n");
    code = remplacer(code, '"Liberation Sans": 9\n};', `"Liberation Sans": 9, ${familles}\n};`);
    code = remplacer(code, 'var LOCAL_FONT_PROTOCOL = "local:";', `${metriques}\nvar LOCAL_FONT_PROTOCOL = "local:";`);
    code = remplacer(code, 'init("Virgil", ...VirgilFontFaces);', `init("Virgil", ...VirgilFontFaces);\n${inits}`);
    return code;
  },
};

export default defineConfig({
  plugins: [react(), cloudflare(), policesDuSite],
  // Toujours la version non minifiee d'Excalidraw, pour que la retouche des polices s'applique aussi au build
  resolve: {
    alias: [
      {
        find: /^@excalidraw\/excalidraw$/,
        replacement: fileURLToPath(new URL("./node_modules/@excalidraw/excalidraw/dist/dev/index.js", import.meta.url)),
      },
    ],
  },
  optimizeDeps: { rolldownOptions: { plugins: [policesDuSite] } },
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
});
