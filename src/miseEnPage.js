import { convertToExcalidrawElements, FONT_FAMILY, ROUNDNESS } from "@excalidraw/excalidraw";

// Mise en page de depart, utilisee seulement quand le tableau est vide.
// Ensuite tout vit dans la scene enregistree sur le serveur.

const CARTE_L = 160;
const CARTE_H = 114;
const PAS = 16;
const COLONNES = 8;
const LIEN_FRESQUE = "https://fresquedesrisquesdelia.org/animateurs/";

const cadre = { strokeColor: "#adb5bd", backgroundColor: "transparent", roughness: 0, strokeWidth: 1 };
const arrondi = { roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS } };

function bloc(id, x, y, largeur, hauteur, titre, taille = 32) {
  return [
    { type: "rectangle", id, x, y, width: largeur, height: hauteur, ...cadre, ...arrondi },
    {
      type: "text", id: `${id}-titre`, x: x + 24, y: y + 20, text: titre,
      fontSize: taille, fontFamily: FONT_FAMILY.Nunito, strokeColor: "#495057",
    },
  ];
}

function losange(id, x, y, texte) {
  return {
    type: "diamond", id, x, y, width: 380, height: 300, ...cadre,
    label: { text: texte, fontSize: 28, fontFamily: FONT_FAMILY.Nunito, strokeColor: "#495057" },
  };
}

function fleche(de, vers, x1, y1, x2, y2) {
  return {
    type: "arrow", x: x1, y: y1, width: x2 - x1, height: y2 - y1,
    start: { id: de }, end: { id: vers }, ...cadre, endArrowhead: "arrow",
  };
}

export function miseEnPageInitiale(cartes) {
  const s = [];

  // Colonne 1 : guide, avancement, rejoindre
  s.push(...bloc("guide", 0, 0, 640, 520, "Guide d'utilisation"));
  s.push(...bloc("avancement", 0, 560, 640, 520, "Avancement"));
  s.push(...bloc("rejoindre", 0, 1120, 640, 360, "Rejoindre"));

  // Colonne 2 : identite visuelle
  s.push(...bloc("identite", 680, 0, 560, 1480, "Identité visuelle"));
  s.push(...bloc("couleurs", 704, 90, 512, 480, "Couleurs", 24));
  s.push(...bloc("logos", 704, 610, 512, 440, "Logos", 24));
  s.push(...bloc("polices", 704, 1090, 512, 360, "Polices", 24));

  // Cartes : une ligne par lot, retour a la ligne toutes les 8 cartes
  const grilleL = COLONNES * (CARTE_L + PAS) - PAS + 48;
  const cx = 1280;
  s.push(...bloc("cartes", cx, 0, grilleL + 640, 1480, "Cartes"));
  s.push(...bloc("grille", cx + 24, 90, grilleL, 1366, "Toutes les cartes", 24));
  s.push(...bloc("demandes", cx + 48 + grilleL, 90, 568, 1366, "Demandes de modifs et retours", 24));

  const lots = [];
  for (const c of cartes) {
    const lot = c.lot ?? 1;
    (lots[lot] ??= []).push(c);
  }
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
  s.push(...bloc("fresques", cx, fy, 1280, 920, "Fresques de référence"));
  s.push({
    type: "text", id: "fresque-gp-titre", x: cx + 40, y: fy + 80, text: "Version grand public",
    fontSize: 24, fontFamily: FONT_FAMILY.Nunito, strokeColor: "#495057",
  });
  s.push({
    type: "image", id: "fresque-gp", fileId: "src:/fresques/reference-gp.png",
    x: cx + 40, y: fy + 130, width: 1200, height: 741,
  });

  // Concertation, decisions, mise a jour
  s.push(losange("concertation", cx + 1400, fy + 160, "Concertation"));
  s.push(losange("decisions", cx + 1860, fy + 480, "Décisions"));
  s.push(losange("maj", cx + 2320, fy + 160, "Mise à jour"));
  const dx = cx + 48 + grilleL + 284;
  s.push(fleche("demandes", "concertation", dx, 1462, cx + 1590, fy + 170));
  s.push(fleche("fresques", "concertation", cx + 1290, fy + 310, cx + 1400, fy + 310));
  s.push(fleche("concertation", "decisions", cx + 1690, fy + 390, cx + 1950, fy + 545));
  s.push(fleche("decisions", "maj", cx + 2150, fy + 545, cx + 2410, fy + 390));

  // Tout le decor de depart est verrouille : on peut dessiner par-dessus sans le deplacer
  return convertToExcalidrawElements(s, { regenerateIds: false }).map((e) => {
    const plus = { locked: true };
    if (e.type === "image") plus.status = "saved";
    if (e.id.startsWith("carte-")) plus.customData = { carte: e.id.slice(6) };
    if (e.id === "fresque-gp") plus.link = LIEN_FRESQUE;
    return { ...e, ...plus };
  });
}
