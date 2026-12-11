# Passage du tableau sur Netlify (à faire plus tard)

Décision : pour la mise en ligne, aligner le tableau sur la pile du site officiel plutôt que sur Cloudflare. Rien n'est commencé. Ce document liste les changements prévus pour ne pas avoir à les redécouvrir.

## Pile du site (d'après `docs/PASSATION-FRESQUE-EN-LIGNE.md` du dépôt du site)

- Site statique sur Netlify, logique serveur en fonctions Netlify (`netlify/functions/`).
- État dans Netlify Blobs. Les lectures sont éventuellement cohérentes : une écriture peut mettre plusieurs secondes à être visible des autres. La cohérence forte n'est pas disponible dans ces fonctions.
- Temps réel par un relais WebSocket sans état sur le serveur Hetzner de Pause IA (`wss://curseurs.pauseia.fr`, code dans `infra/curseurs/`). Après chaque action, le client envoie aux autres l'état que le serveur vient de lui renvoyer, ce qui contourne la latence de Netlify Blobs.
- Le développeur du site décide des fusions : toute intégration passe par une proposition de modification (PR), une fois l'usage validé.

## Ce qui change dans ce dépôt

### Ne change pas (ou presque)
- L'appli `src/` : Excalidraw, mise en page, bibliothèque, nuancier, polices, retournement des cartes, socle protégé côté appli (`SOCLE_PROTEGE` dans `src/reglages.js`).
- Le format de la scène : identifiants d'images seulement (`carte:<nom>:<face>`, `src:<chemin>`), jamais les images.
- Le contenu : `tableau.excalidraw` sert de scène de départ.

### À remplacer : `worker/` (Cloudflare) par des fonctions Netlify
| Aujourd'hui (Worker + Durable Object) | Demain (Netlify) |
|---|---|
| `GET /api/scene` lit le Durable Object | fonction qui lit la scène dans Netlify Blobs ; si elle est vide, renvoie `tableau.excalidraw` |
| `PUT /api/scene` écrit, avec `proteger()` si `SOCLE_PROTEGE` | même fonction : fusion élément par élément (garder la version la plus haute, comme `reconcileElements` d'Excalidraw) pour limiter les pertes entre écritures proches, puis `proteger()` (à reprendre telle quelle) |
| `POST /api/admin` compare à `ADMIN_MOT_DE_PASSE` | même chose, mot de passe en variable d'environnement Netlify |
| `GET /api/cartes` liste les dossiers via l'API GitHub | si le tableau est servi depuis le domaine du site : lire `site/data/cartes.json` et les fichiers présents au déploiement, sans API GitHub ; sinon garder l'API GitHub avec un cache |
| `/img/...` relaie les images depuis GitHub | inutile si le tableau est sur le domaine du site (images sur la même origine) ; sinon fonction relais ou redirection Netlify |

- Retirer `wrangler.jsonc`, `@cloudflare/vite-plugin`, `wrangler` et `.dev.vars*` ; ajouter `netlify.toml` (ou s'intégrer à celui du site) et `@netlify/blobs`.
- Le développement local passe par `netlify dev` au lieu du plugin Cloudflare. Le plugin Vite `fichierTableau` (écriture de `tableau.excalidraw`) peut rester tel quel.
- Garder le plugin Vite `policesDuSite` et l'alias vers la version non minifiée d'Excalidraw : ils ne dépendent pas de l'hébergeur.

### Temps réel (étape 5 du plan de vérification)
- Utiliser le relais existant avec un salon dédié au tableau (par exemple `?code=tableau`), ou un relais à part sur le même serveur.
- Messages à prévoir : éléments modifiés (pas la scène entière, pour rester léger), curseurs à fréquence limitée. Chaque client fusionne avec `reconcileElements`, puis écrit dans Netlify Blobs par la fonction ci-dessus (écritures regroupées, par exemple toutes les quelques secondes).
- Vérifier que la CSP du site (`netlify.toml`) autorise la connexion au relais pour la page du tableau.

### Sauvegardes (étape 4)
- Instantanés réguliers dans Netlify Blobs (clés datées, garder les N derniers), restauration par l'admin, export `.excalidraw` téléchargeable.
- Instantanés déclenchés par la fonction d'écriture (au plus un toutes les X minutes) ou par une fonction planifiée Netlify.

### Intégration au site
- Option la plus simple : une page du site (par exemple `site/tableau/`) qui charge l'appli construite (`vite build`) et les fonctions ajoutées à `netlify/functions/`. À proposer en PR au développeur du site.
- Respecter les conventions du site : aucun tiret long, secrets seulement en variables d'environnement Netlify, données de test isolées par déploiement (voir `netlify/functions/lib/magasin.js`).

## Quotas à vérifier au moment de la mise en ligne
- Nombre d'appels de fonctions et volume Netlify Blobs sur l'offre du site.
- Charge du relais WebSocket : sur le serveur Hetzner, il est prévu pour céder en premier en cas de tension.
