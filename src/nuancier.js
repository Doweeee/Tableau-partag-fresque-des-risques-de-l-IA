// Une ligne de couleurs dessinee en image PNG : en theme sombre, Excalidraw inverse
// les couleurs du dessin et des images SVG, mais pas celles des images PNG.

export const LARGEUR = 464;
export const HAUTEUR = 44;
const BOUTON = 104;
const ECART = 4;
const ECHELLE = 2;

function largeurPastille(n) {
  return (LARGEUR - BOUTON - 8 - (n - 1) * ECART) / n;
}

export function imageNuancier(codes) {
  const toile = document.createElement("canvas");
  toile.width = LARGEUR * ECHELLE;
  toile.height = HAUTEUR * ECHELLE;
  const c = toile.getContext("2d");
  c.scale(ECHELLE, ECHELLE);
  const l = largeurPastille(codes.length);
  codes.forEach((code, i) => {
    c.beginPath();
    c.roundRect(i * (l + ECART), 0, l, HAUTEUR, 6);
    c.fillStyle = code;
    c.fill();
    c.strokeStyle = "rgba(0, 0, 0, 0.15)";
    c.stroke();
  });
  c.beginPath();
  c.roundRect(LARGEUR - BOUTON, 6, BOUTON, HAUTEUR - 12, 16);
  c.fillStyle = "#e8811c";
  c.fill();
  c.fillStyle = "#ffffff";
  c.font = "14px sans-serif";
  c.textAlign = "center";
  c.fillText("Tout copier", LARGEUR - BOUTON / 2, HAUTEUR / 2 + 5);
  return toile.toDataURL("image/png");
}

// Ce qu'un clic a l'abscisse x (0 a 1 sur la largeur de l'image) doit copier
export function codesAuClic(codes, x) {
  const px = x * LARGEUR;
  if (px >= LARGEUR - BOUTON) return codes.join(" ");
  const i = Math.floor(px / (largeurPastille(codes.length) + ECART));
  return codes[i] ?? null;
}
