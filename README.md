# Tableau partagé de la Fresque des risques de l'IA

Un tableau Excalidraw unique et public pour l'équipe de la Fresque des risques de l'IA.

- Appli : React + `@excalidraw/excalidraw` (dossier `src/`).
- Serveur : un Worker Cloudflare avec un Durable Object qui garde la scène (dossier `worker/`).
- Les cartes et les logos sont lus dans le dépôt du site (lecture seule) et servis par le Worker sous `/img/`. Le tableau ne garde que leur identifiant (`carte:<nom>:recto`), jamais l'image.
- Les images propres au tableau sont dans `public/` (par exemple l'image de la fresque de référence).

## Travailler sur le tableau en local

Rien n'est mis en ligne : tout tourne sur votre ordinateur (il faut seulement Internet pour charger les cartes depuis le dépôt du site).

```
npm install
npm run tableau
```

Le tableau s'ouvre dans le navigateur (http://localhost:5173). Chaque modification est enregistrée dans `tableau.excalidraw`, à la racine du dépôt, et ce fichier est rechargé à l'ouverture. Pour garder une étape du travail, il suffit de faire un commit de ce fichier. Pour repartir de la mise en page de départ, supprimer le fichier puis vider la scène locale (dossier `.wrangler/`).

## Mode admin et socle protégé

Désactivé pour l'instant, le temps de mettre le contenu en place : tout le monde peut verrouiller, déverrouiller et modifier. Pour l'activer, passer `SOCLE_PROTEGE` à `true` dans `src/reglages.js`.

- Les éléments verrouillés forment le socle. Un non-admin ne peut ni les modifier, ni les déplacer, ni les supprimer, ni les déverrouiller, ni verrouiller ses propres éléments : l'appli annule aussitôt toute tentative, et le serveur refuse ces modifications de son côté.
- L'admin entre par le menu, « Mode admin », avec le mot de passe `ADMIN_MOT_DE_PASSE`. Il peut alors verrouiller et déverrouiller (clic droit ou Ctrl+Shift+L).
- En local : copier `.dev.vars.example` en `.dev.vars`. En ligne : `npx wrangler secret put ADMIN_MOT_DE_PASSE`.

Variable facultative : `GITHUB_TOKEN` (dans `.dev.vars` en local), pour ne pas dépendre de la limite de l'API GitHub sans jeton.
