# 🧱 BriqueMagique

Assistant de construction LEGO® DUPLO® et LEGO® System pour les enfants, qui tourne en local sur un Mac ou un PC
posé devant le tapis de jeu.

L'enfant montre son début de construction à la webcam. BriqueMagique reconnaît le modèle (ou le parent choisit la
boîte dans le catalogue), affiche la photo du modèle fini, puis guide la construction étape par étape. À chaque
étape, il montre les vraies pièces de la boîte à chercher dans le bac et les annonce à voix haute en français.

L'analyse d'image passe par une CLI d'IA déjà installée sur l'ordinateur :
[`agy`](https://antigravity.google/) (Antigravity CLI) ou [`claude`](https://claude.com/claude-code) (Claude Code).
Aucune clé d'API à configurer dans l'application.

## Fonctionnalités

- **Reconnaissance par la webcam** : un clic sur « Scanner mes briques » (ou la barre Espace), ou un mode Auto qui
  prend la photo tout seul quand la construction reste immobile ~1,5 s.
- **Choix de la boîte** dans le catalogue officiel (~15 000 sets, données [Rebrickable](https://rebrickable.com)),
  par mot-clé français ou numéro de set.
- **Vraies pièces de la boîte** : chaque étape utilise l'inventaire officiel du set (bonne référence, bonne couleur,
  photo de la pièce, quantité). La base (châssis à roues, plaque de sol…) est toujours posée en premier, et une
  pièce n'est jamais demandée plus de fois qu'elle n'existe dans la boîte.
- **Mode construction sans écran distrayant** : une fois le modèle trouvé, la webcam est masquée **et coupée**.
  Le bouton « 📷 Scanner à la caméra » la rallume quand on veut montrer l'avancement.
- **Reprise par l'URL** : l'adresse suit la construction (`?set=10915&etape=3`). On peut recharger la page, garder
  un favori ou rouvrir le lien plus tard pour reprendre à la même étape.
- **Autre modèle détecté** : si l'enfant montre une autre construction, l'application demande s'il veut continuer
  l'ancien modèle ou recommencer avec le nouveau.
- **Pensé pour les non-lecteurs** : voix française, gros boutons, couleur et quantité de chaque pièce bien visibles,
  confettis à la fin.
- **Écran toujours allumé** pendant la construction (API *Screen Wake Lock*).
- **Repli automatique** : en mode Auto, si `agy` échoue (quota atteint…), l'analyse est relancée avec `claude`.

## Prérequis

- [Node.js](https://nodejs.org/) **20 ou plus**. Aucune dépendance npm : pas de `npm install`.
- Au moins une CLI d'IA installée **et connectée** : `agy` ou `claude`. Sans CLI, seul le mode Démo fonctionne.
- Un navigateur récent (Chrome, Edge, Safari) et une webcam.

## Lancement

```sh
npm start          # puis ouvrir http://localhost:3210
```

Ou double-cliquer sur `start-mac.command` (macOS) ou `start-windows.bat` (Windows) : le serveur démarre et ouvre le
navigateur.

Variables : `PORT` (défaut `3210`). Le serveur n'écoute que sur `127.0.0.1`.

Au premier lancement, le catalogue Rebrickable (sets, inventaires, pièces, couleurs) est téléchargé dans `.cache/`.
Les photos des sets et des pièces sont mises en cache au même endroit.

## Utilisation

1. **Choisir le modèle** : scanner les briques à la webcam, ou « 🔍 Choisir un set » pour chercher la boîte.
   Quand plusieurs sets correspondent, une fenêtre propose les candidats avec leur photo.
2. **Construire** : les cartes montrent les pièces de l'étape. Cliquer sur une carte la fait relire à voix haute.
   « Suivant ➡️ » / « ⬅️ » ou les flèches du clavier pour changer d'étape.
3. **Montrer l'avancement** (facultatif) : « 📷 Scanner à la caméra », puis « Scanner mes briques ».
4. **« Nouvelle construction »** (bouton orange) pour repartir de zéro.

Les **Réglages** (⚙️) permettent de choisir le moteur IA (`auto`, `agy`, `claude`, démo), le niveau de réflexion,
un modèle précis, la voix, la caméra, l'effet miroir, la disposition de l'écran et la sensibilité du mode Auto.
Ils permettent aussi de tester avec une photo plutôt qu'avec la webcam.

## Vie privée

- Tout tourne sur l'ordinateur : pas de compte, pas de cookie, pas de statistiques.
- **Les photos de la webcam sont envoyées au fournisseur de la CLI choisie** (Google pour `agy`, Anthropic pour
  `claude`) pour être analysées, selon les conditions de votre abonnement à ce service.
- Les dernières photos sont gardées dans `.cache/captures/` (6 au maximum) et ne quittent pas l'ordinateur autrement.
- Le serveur local télécharge le catalogue et les photos de pièces depuis `cdn.rebrickable.com` (et, en secours,
  BrickLink / Brickset pour les images).

## Développement

```sh
npm run dev        # serveur avec rechargement automatique
npm test           # tests (node:test)
```

| Chemin | Rôle |
|---|---|
| `src/server.mjs` | Serveur HTTP (fichiers statiques + API `/api/*`) |
| `src/providers.mjs` | Appel des CLI `agy` / `claude`, extraction et validation du JSON, mode démo |
| `src/prompt.mjs` | Prompts d'analyse de photo et de plan d'un set choisi |
| `src/lego-catalog.mjs` | Catalogue Rebrickable, inventaires, association des pièces, cache d'images |
| `schema/analysis-schema.json` | Schéma JSON imposé à la réponse de l'IA |
| `public/` | Interface (HTML/CSS/JS sans framework) : `app.js`, détection de mouvement, rendu des briques |
| `test/` | Tests |

## Licence

Code sous licence [MIT](LICENSE).

LEGO®, DUPLO® et le logo LEGO sont des marques du groupe LEGO, qui ne parraine, n'autorise ni ne soutient ce
projet. Les données de catalogue viennent de [Rebrickable](https://rebrickable.com/downloads/). Les photos des sets
et des pièces appartiennent à leurs auteurs : elles sont téléchargées à l'usage et ne font pas partie de ce dépôt.
