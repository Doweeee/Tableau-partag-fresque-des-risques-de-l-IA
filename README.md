# Tableau partagé de la Fresque des risques de l'IA

Un tableau Excalidraw unique et public pour l'équipe de la Fresque des risques de l'IA.

- Appli : React + `@excalidraw/excalidraw` (dossier `src/`).
- Serveur : un Worker Cloudflare avec un Durable Object qui garde la scène (dossier `worker/`).
- Les cartes et les logos sont lus dans le dépôt du site (lecture seule) et servis par le Worker sous `/img/`. Le tableau ne garde que leur identifiant (`carte:<nom>:recto`), jamais l'image.
- Les images propres au tableau sont dans `public/` (par exemple l'image de la fresque de référence).

## Lancer en local

```
npm install
npm run dev
```

Puis ouvrir http://localhost:5173. La scène locale est gardée dans `.wrangler/`.

Variable facultative : `GITHUB_TOKEN` (dans `.dev.vars` en local), pour ne pas dépendre de la limite de l'API GitHub sans jeton.
