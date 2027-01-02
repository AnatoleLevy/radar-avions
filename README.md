# Radar Avions

## 👉 [Ouvrir le site : radar-avions.onrender.com](https://radar-avions.onrender.com)

Sur ordinateur, iPad ou iPhone. Projet personnel en cours d'évolution. Le premier chargement
prend parfois 15 secondes (le site se réveille). Pour une première visite, cette adresse s'affiche tout de suite :
[anatolelevy.github.io/radar-avions](https://anatolelevy.github.io/radar-avions/).

---

Une petite application web personnelle pour voir **les avions en direct sur une carte**,
dans l'esprit des grands sites de suivi de vols. Tout est gratuit et open source : pas de compte,
pas de clé API, rien à payer.

- Carte : [Leaflet](https://leafletjs.com) + fond de carte [OpenStreetMap France](https://www.openstreetmap.fr),
  qui écrit le nom des villes et des pays **en français** quand il existe (Londres, Cologne, Anvers…).
  Les petits lieux sans nom français gardent leur nom local. Si ce serveur associatif ne répond
  plus, l'application repasse automatiquement sur la carte OpenStreetMap habituelle.
- Positions des avions (ADS-B) : [adsb.fi](https://adsb.fi), avec secours automatique sur
  [adsb.lol](https://adsb.lol) puis [airplanes.live](https://airplanes.live)
- Départ / arrivée des vols : [adsbdb.com](https://www.adsbdb.com)
- Lumières des villes, la nuit, sur le globe, au simulateur et sur l'image du carnet de vols : [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/), image « Black Marble » de 2016
- Pistes du simulateur de vol (position, longueur, largeur) : [OurAirports](https://ourairports.com), domaine public
- Immeubles, bois et voies d'aéroport du simulateur de vol : [OpenFreeMap](https://openfreemap.org), gratuit et sans clé,
  d'après [OpenMapTiles](https://openmaptiles.org) et [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL)
- Altiport de Megève au simulateur : photo aérienne et hauteurs des bâtiments de l'[IGN](https://geoservices.ign.fr/bdortho), sans clé, Licence Ouverte
- Orbite de la station spatiale : [celestrak.org](https://celestrak.org), avec secours sur [wheretheiss.at](https://wheretheiss.at)
- Photos des appareils : [planespotters.net](https://www.planespotters.net) (photographe cité sous chaque photo)
- Logos des compagnies : [pics.avs.io](https://pics.avs.io) (service gratuit, sans clé, non documenté officiellement : il peut changer ou disparaître)
- Fiche de l'appareil (constructeur, modèle exact, propriétaire, pays) : [adsbdb.com](https://www.adsbdb.com), puis [hexdb.io](https://hexdb.io) en secours
- Police de caractères : IBM Plex (libre, chargée depuis Google Fonts)

---

## 1. Ce qu'il faut installer (seulement pour la version localhost)

L'application a besoin de **Node.js**, un programme gratuit qui fait tourner le
petit serveur local.

1. Va sur **https://nodejs.org**
2. Clique sur le gros bouton de la version **LTS** et télécharge l'installateur.
3. Ouvre le fichier téléchargé et suis les étapes (Suivant, Suivant, Installer…).
   Ton mot de passe d'ordinateur te sera demandé : c'est normal.

> **Pourquoi un serveur ?** Les sites adsb.fi et adsb.lol n'autorisent pas un navigateur
> à leur parler directement (c'est une protection appelée « CORS »). Le petit fichier
> `server.js` sert d'intermédiaire : la page demande les avions à ton ordinateur,
> et ton ordinateur les demande à adsb.fi. Il n'utilise **aucune bibliothèque
> externe**, seulement Node.js.

## 2. Ouvrir le site

### En ligne, rien à installer (Render)

**➡️ [https://radar-avions.onrender.com](https://radar-avions.onrender.com)**

C'est l'adresse à utiliser sur iPad, iPhone ou n'importe quel ordinateur.

**Adresse rapide, à donner aux nouveaux visiteurs : [https://anatolelevy.github.io/radar-avions/](https://anatolelevy.github.io/radar-avions/)**

C'est le même site. La page s'affiche tout de suite, même quand le serveur dort ; les avions arrivent quand il est réveillé.
Le carnet de vols et les étoiles du simulateur restent dans le navigateur, à part pour chaque adresse : garde toujours la même.

### Sur ton ordinateur (localhost) : double-clic

Cette version ne marche que sur l'ordinateur où l'application est installée (étape 1).


- **Mac** : double-clique sur **`Lancer Radar Avions.command`**.
  La première fois, macOS peut refuser (« développeur non identifié ») :
  fais **clic droit > Ouvrir**, puis confirme **Ouvrir**.
- **Windows** : double-clique sur **`Lancer Radar Avions (Windows).bat`**.

Une fenêtre noire (le serveur) s'ouvre, puis ton navigateur affiche la carte.
**Laisse la fenêtre noire ouverte** tant que tu utilises la carte. Pour arrêter,
ferme-la (ou appuie sur `Ctrl + C` dedans).

### Autre méthode : avec le Terminal

1. Ouvre le **Terminal** (Mac : touche `Cmd + Espace`, tape « Terminal », Entrée).
2. Tape `cd ` (avec un espace), puis **fais glisser le dossier de l'application**
   dans la fenêtre du Terminal, et appuie sur Entrée.
3. Tape :
   ```bash
   node server.js
   ```
4. Ouvre ton navigateur à l'adresse **http://radar-avions.localhost**

Autres commandes possibles dans le dossier de l'application :
- `npm start` : lance le serveur (comme `node server.js`).
- `npm run dev` : mode développement, le serveur redémarre tout seul quand tu modifies `server.js`
  (les fichiers du dossier `public` sont de toute façon relus à chaque rechargement de la page).

## 3. Utiliser la carte

| Action | Comment |
|---|---|
| Voir la fiche d'un vol | Clique sur l'avion : la fiche s'ouvre à gauche (en bas sur téléphone) avec photo, route, progression du trajet et toutes les données |
| Fermer la fiche | Bouton **×**, touche `Échap`, ou clic sur la carte |
| Chercher un vol | Tape un indicatif (`AFR1234`), une immatriculation (`F-GKXA`) ou un type (`A320`) |
| Réglages et filtres | Bouton à droite de la barre du haut : unités (m · km/h ou ft · nœuds), apparence (sombre, clair ou auto), couleur des avions (uniforme, altitude ou catégorie), filtres d'altitude et en vol / au sol. Un point jaune sur le bouton signale un filtre actif |
| Partager un avion | Bouton **Partager** dans la fiche, ou pendant la vue 3D. Sur téléphone, la fenêtre de partage s'ouvre (WhatsApp, Messages…) ; sur ordinateur, le lien est copié |
| Hangar 3D | Bouton **Hangar 3D** en haut de la carte, ou lien dans les réglages. Tous les avions du site, posés dans un hangar : tu tournes autour, tu changes leur peinture, tu entres dans le cockpit |
| Piloter un avion | Bouton **Piloter** en haut de la carte (sur téléphone : le petit manche, à droite). Tu choisis un avion et une piste, puis tu décolles, tu voles et tu te poses |
| Me localiser | Bouton viseur au-dessus du zoom, en bas à droite (ton navigateur te demande l'autorisation) |
| État de la source | En haut à droite : point vert = adsb.fi, orange = source de secours, rouge = problème. Clique dessus pour le détail |

- Au-dessus de chaque avion s'affiche le **logo de sa compagnie** (ou son numéro de vol si le logo est inconnu). Pour garder la carte lisible, ces étiquettes n'apparaissent que quand on zoome assez, ou quand il y a peu d'avions à l'écran ; celle de l'avion choisi est toujours visible. Pour ajouter une compagnie, mets son code dans `AIRLINE_IATA` (fichier `public/airlines.js`), par exemple `AFR: 'AF'`.
- Les avions sont **jaunes** ; celui que tu as choisi devient **blanc**.
- **Aéroports** : un petit point pour chacun des **1 174 grands aéroports** du monde (blanc sur les
  cartes sombres, bleu nuit sur les claires), toujours sous les avions. Leur code (CDG, ORY…) apparaît
  quand on zoome ; au survol, le nom complet. **Au clic, une fiche complète s'ouvre à gauche** :
  - **météo en direct** (température, vent, visibilité, nuages, pression, conditions de vol), d'après
    le bulletin officiel METAR (aviationweather.gov, service public américain), mis à jour toutes les
    10 minutes au plus ;
  - **présentation** : court extrait de l'article Wikipédia en français (licence CC BY-SA), avec les
    liens vers Wikipédia et le site officiel ;
  - **perturbations** : orage, neige, verglas, brouillard, vent fort ou visibilité réduite (d'après la
    météo), avions en **circuit d'attente** (signe de retards à l'arrivée), avion en urgence à
    proximité. Pour les aéroports des **États-Unis**, s'y ajoutent les avis officiels de la FAA
    (nasstatus.faa.gov, gratuit) : arrêts des décollages, programmes de retards avec le retard moyen,
    retards à l'arrivée et au départ, fermetures. Il n'existe pas de source ouverte équivalente pour
    l'Europe : ailleurs, seuls la météo et le trafic sont analysés ;
  - **trafic en direct**, même si l'aéroport n'est pas à l'écran : avions dans un rayon d'environ
    75 km, mis à jour toutes les 15 secondes, rangés en **arrivées** (avec leur provenance),
    **départs** (avec leur destination), **au sol** (dont ceux qui roulent) et **en attente**.
    Arrivée ou départ d'après la route habituelle du vol quand elle est connue (adsbdb), sinon
    d'après la descente ou la montée. Chaque vol est cliquable. Les avions au sol sont souvent mal
    captés par les antennes (beaucoup à New York, presque aucun à Roissy) : ce chiffre peut être
    sous-estimé ;
  - **pistes** (nom, longueur, revêtement, éclairage) et **fréquences radio** (tour, sol, ATIS…).
  Interrupteur « Aéroports » dans les Réglages. Aéroports, pistes et fréquences viennent
  d'[OurAirports](https://ourairports.com) (domaine public), rangés dans `public/airports.json` (401 Ko).
- **Replay des vols passés** : bouton horloge en bas à droite (au-dessus du bouton « ma position »).
  Une barre fine apparaît en bas : lecture / pause, curseur pour choisir le moment, vitesse (×10, ×60,
  ×300) et « Direct » pour revenir au temps réel. Pendant le replay, les données en direct sont en
  pause. Le replay rejoue ce que **ton serveur a lui-même enregistré** : les zones que tu as regardées,
  plus les urgences et les avions militaires du monde entier, sur **12 heures maximum** et depuis le
  dernier lancement du serveur (rien n'est sauvegardé sur le disque). Pour économiser la mémoire, le
  serveur garde au plus un point toutes les 15 secondes par avion ; le mouvement est lissé entre les
  points. Si tu déplaces la carte pendant le replay, l'historique de la nouvelle zone est chargé.
- **À la une** (bouton étoile en haut) : une liste des 12 vols les plus remarquables du moment, avec
  la raison à côté : urgences, bombardiers, avions espions, avions radar, ravitailleurs, géants rares
  (Antonov 124…), avions présidentiels, gros avions à très basse altitude…
  Elle couvre les urgences et les avions militaires **du monde entier** (une demande par minute),
  les **avions civils rares du monde entier** (An-124, 777X en
  essais, C919 hors de Chine, DC-3). Aucun Boeing 747 de ligne (trop courant) : seuls les 747
  officiels sont gardés (États-Unis, Qatar, Turquie, Égypte…), et les avions rares de la zone affichée.
  Les **avions officiels** des pays (présidents, gouvernements : 45 avions vérifiés, listes `STATE_HEX` dans
  `public/app.js` et `server.js`) ont leur propre partie, avec le transport des hauts responsables américains.
  Elle surveille aussi les **vols spéciaux** : vols de Noël SANTA, NASA, chasseurs d'ouragans, avion
  Zéro-G, avions historiques, Red Arrows… (via adsb.fi, toutes les 3 minutes quand elle est ouverte).
  La liste garde **6 places pour les civils et 6 pour les militaires**. Les avions civils rares
  viennent d'adsb.lol, qui limite à 500 demandes par jour : ils ne sont demandés que lorsque
  « À la une » est ouvert, au plus une fois toutes les 20 minutes (250 demandes par jour au
  maximum). Leurs positions dans la liste peuvent donc avoir jusqu'à 20 minutes de retard ;
  la carte se met à jour dès qu'on clique dessus. Clique sur un vol pour que la carte vole jusqu'à lui. Ce classement est **calculé par
  l'application** à partir des données ouvertes : ce n'est pas le nombre de personnes qui suivent le
  vol (cette donnée appartient à d'autres sites et n'est pas reprise). Les règles et les points sont
  dans `public/app.js` (`NOTABLE_TYPES`).
- **Fond de carte** (menu Réglages) : 7 fonds gratuits et sans clé, chacun avec une vignette
  d'aperçu. **Plan en français** (OSM France, assombri en mode sombre), **Gris foncé** et **Gris
  clair** (Esri, très épurés), **Satellite** (Esri, monde entier), **Plan IGN** (carte officielle
  française), **Humanitaire** (OSM France, coloré) et **Relief** (OpenTopoMap). La mention « FR »
  signale les fonds qui écrivent les noms en français ; les autres les écrivent en anglais ou dans
  la langue du pays. Le lien « Comparer en grand » ouvre la page `fonds.html`, qui montre tous les
  fonds côte à côte avec les avions du moment. Si un fond ne répond plus, l'application repasse
  toute seule sur la carte OpenStreetMap habituelle. Fond par défaut : `basemap` dans `config.js`.
- **Apparence** (menu Réglages) : **Sombre**, **Clair** ou **Auto**. L'interface et la carte
  basculent ensemble. En mode Auto, l'application suit le réglage clair / sombre de ton ordinateur
  ou de ton téléphone, et change toute seule s'il change (par exemple le soir). En mode clair,
  l'avion sélectionné est bleu nuit au lieu de blanc, pour rester visible sur la carte claire.
- **Le cadre « Dans la zone »**, en bas à gauche, indique combien d'avions de chaque catégorie
  (ligne, cargo, militaire, affaires et privé, hélicoptères, autres) se trouvent dans la partie de
  la carte que tu regardes, avec le total et une ligne rouge « Urgences » s'il y en a. Il se met à
  jour quand tu déplaces ou zoomes la carte. Clique sur une catégorie pour la masquer ou la
  réafficher, sur « Urgences » pour aller à l'avion concerné, et sur le titre pour replier le
  cadre. Le décompte inclut aussi les catégories masquées (elles apparaissent barrées).
- **Classer les avions** (menu Réglages) :
  - **Couleur des avions → Catégorie** colore chaque avion selon sa catégorie : ligne (jaune),
    cargo (violet), militaire (vert), affaires et privé (bleu), hélicoptères (orange),
    autres ou inconnus (gris). Une légende apparaît en bas à gauche.
  - **Catégories** : clique sur une catégorie pour la masquer ou la réafficher. Le nombre
    d'avions de chaque catégorie est indiqué.
  - **Compagnies** : la liste des compagnies présentes dans la zone, avec leur nombre d'avions.
    Coche une ou plusieurs compagnies pour n'afficher qu'elles ; « Toutes » annule.
  - Le classement est automatique et peut se tromper : « militaire » vient de la base d'adsb.fi
    et de quelques indicatifs d'armées de l'air ; « cargo » d'une liste de compagnies cargo
    (FedEx, UPS, Cargolux, DHL…). Un vol cargo d'une compagnie mixte (par exemple Air France
    Cargo, qui utilise l'indicatif AFR) reste classé « ligne ». Les listes sont au début de
    `public/app.js` (`CARGO_OPS`, `MIL_OPS`, `BIZ_OPS`) si tu veux les compléter.
- **Le rouge est réservé aux urgences** : un avion qui affiche le code transpondeur (squawk)
  **7700** (urgence), **7600** (panne radio) ou **7500** (détournement), ou qui déclare une
  urgence, devient rouge vif, en plus grand, avec un double halo et une étiquette rouge
  (« 7700 · Urgence »). Il passe au premier plan, n'est jamais masqué par les filtres ni estompé.
  - **Surveillance du monde entier** : toutes les 30 secondes, le serveur demande à adsb.fi
    (ou adsb.lol en secours) la liste des avions en 7700, 7600 et 7500 **partout dans le monde**.
    Ils s'affichent même s'ils sont loin de la zone que tu regardes.
  - Quand une nouvelle urgence apparaît, un message s'affiche en bas et le titre de l'onglet
    indique « (1 urgence) Radar Avions ».
  - Un bouton rouge apparaît en haut de l'écran : clique dessus pour que la carte vole jusqu'à
    l'avion et ouvre sa fiche (s'il y en a plusieurs, chaque clic passe au suivant).
  - **Pourquoi cette urgence ?** La fiche de l'avion explique brièvement ce que veut dire le code
    (7700, 7600 ou 7500), le type d'urgence si l'avion le transmet (médicale, carburant, radio…),
    puis ce que montrent les données : descente rapide, altitude perdue, demi-tour vers l'aéroport
    de départ, déroutement, avion déjà au sol. Attention : l'avion ne transmet jamais la cause
    exacte, ces indices ne sont donc pas des certitudes. Un lien permet de chercher dans
    l'actualité, où la compagnie ou la presse publient souvent la cause plus tard.
  - **Position approximative (cercle en pointillés)** : certains avions, surtout militaires
    et gouvernementaux comme **Air Force One**, n'émettent pas leur position GPS. On reçoit
    seulement leur code, leur indicatif et leur altitude. L'application les affiche quand même,
    à une position **estimée** d'après les antennes qui les captent (erreur possible de plus de
    100 km), avec une icône pâle entourée de pointillés. La fiche le signale clairement. Ces
    avions sont repris de la liste militaire mondiale, mise à jour une fois par minute.
  - **Type d'avion incertain** : les bases de données donnent le type d'après le code de
    l'avion, mais ces codes sont parfois réutilisés. C'est le cas notamment des avions d'essai
    Airbus (immatriculations « F-W… »), dont le code passe d'un avion neuf à l'autre. Dans ce
    cas, ou si le type contredit la catégorie émise par l'avion (un « A380 » qui se dit avion
    moyen, par exemple), l'application ignore ce type : silhouette d'après la catégorie, et
    « type incertain » dans la fiche.
  - **Voir à quoi ressemble une urgence (simulation)** : ouvre
    http://radar-avions.localhost/?simu=7700 (ou `?simu=7600`, `?simu=7500`). Un vrai avion en
    vol de la zone reçoit un **faux** code d'urgence, seulement dans ta page ; un message
    « SIMULATION » le rappelle. Retire `?simu=…` de l'adresse pour revenir à la normale.
- Dans les réglages, tu peux aussi colorer les avions **selon l'altitude** (une légende apparaît
  alors en bas à gauche). La trace de l'avion choisi est toujours colorée selon l'altitude.
- La **forme et la taille** de l'icône dépendent du type d'appareil : très gros porteur
  à deux ponts (A380), Boeing 747, Boeing 777 (bouts d'ailes pointus, énormes réacteurs),
  Airbus A350 (bouts d'ailes recourbés), quadriréacteur (A340), triréacteur (MD-11), long-courrier
  (A350, 777, 787), moyen-courrier (A320, 737), jet régional à moteurs arrière (CRJ),
  avion à hélices (ATR, Dash 8), quadrimoteur à hélices (A400M, C-130), jet d'affaires,
  avion léger, planeur, avion de chasse, hélicoptère et véhicule au sol. La famille
  choisie est écrite dans la fiche (section « Appareil »). Si un type manque, ajoute son code
  dans la bonne ligne de `public/shapes.js` (liste `RULES`).
  Toutes les silhouettes sont visibles en grand sur la page **http://radar-avions.localhost/icones.html**
  (lien en bas du menu Réglages).
- Le **chemin emprunté** par l'avion choisi s'affiche en trait plein (coloré selon l'altitude).
  Aucune source gratuite et ouverte ne fournit l'historique complet d'un vol (adsb.fi et adsb.lol
  le réservent à leur propre site) : c'est donc **le serveur local qui enregistre lui-même**
  les positions de chaque avion qu'il voit passer, pendant 12 heures maximum. Le chemin affiché
  commence donc au moment où ton serveur a vu l'avion pour la première fois, et il est perdu
  quand tu arrêtes le serveur. Plus le serveur tourne longtemps, plus les chemins sont complets.
- Quand l'aéroport de départ est connu, le **début du trajet est estimé** en pointillés clairs
  (ligne la plus courte depuis l'aéroport). Les passages sans données de plus de 5 minutes sont
  en pointillés gris. La fiche indique depuis quand le trajet est enregistré.
- La section **Appareil** de la fiche donne le modèle exact, l'immatriculation, le
  propriétaire, le pays d'immatriculation et, pour les avions courants (A320, 737, A350, ATR…),
  leurs **caractéristiques typiques** : places, moteurs, longueur, envergure, autonomie, année de
  mise en service (fichier `public/aircraft-types.js`, modifiable). **L'âge** n'est affiché que
  s'il est réellement connu : aucune source gratuite ne le donne pour les avions européens, il
  n'apparaît donc surtout que pour les avions immatriculés aux États-Unis, au Canada ou en
  Australie. Si la fiche d'une base de données ne correspond pas à l'avion (immatriculation ou
  type différents, code réattribué), elle est ignorée plutôt que d'afficher une erreur.
- Le bouton **Suivre cet avion** de la fiche masque tous les autres avions et ouvre une **vue
  en 3D** qui accompagne l'avion (voir plus bas). **Arrêter le suivi** ramène la carte normale.
  Même sans ce bouton, l'avion choisi continue d'être suivi s'il sort de la zone affichée.
- Seule la **zone visible** de la carte est interrogée, toutes les 6 secondes.
- **Vue large** : les sources limitent chaque recherche à un cercle d'environ 460 km.
  Quand l'écran montre plus grand, la carte est découpée en zones qui se chevauchent,
  interrogées **une par une** (jamais plus d'une demande par seconde). Les zones proches d'une
  terre passent d'abord, en partant du centre, puis le large, puis le plein océan.
  Le bouton de la source affiche l'avancement (« zones 12/60 »). Une zone vide (désert, région
  sans antennes) n'est revérifiée que toutes les 5 minutes, et le plein océan toutes les
  20 minutes. Plus on dézoome,
  plus un tour complet est long : environ 1 à 2 minutes pour l'Europe, et environ
  30 minutes pour le monde entier (près de 1 500 zones).
- **Régions mal couvertes** : les sources gratuites dépendent d'antennes de bénévoles. Il y en
  a très peu en Arabie saoudite, en Iran, en Afrique ou sur les océans : peu ou pas d'avions y
  apparaissent, même quand il y en a beaucoup en réalité.
- **Atlantique : positions estimées.** Aucune antenne gratuite ne capte les avions en plein océan
  (essayé le 22/12/2026 : adsb.fi, adsb.lol et OpenSky y voient 0 avion ; les grands sites payants
  utilisent des satellites). Le site retient donc la dernière position de chaque avion qui quitte les
  côtes, puis prolonge sa route.
  - Ces avions sont des **silhouettes grises et creuses**, avec la mention « Position estimée » dans la
    fiche, et un trait en pointillés depuis leur dernière vraie position. Ils sont comptés à part (ligne
    « Estimés » du cadre « Dans la zone »). Dès qu'une antenne capte l'avion, sa vraie position reprend la place.
  - Le calcul garde le dernier cap reçu pendant un quart d'heure, puis vise la destination habituelle du
    vol. Si elle est inconnue, il continue tout droit pendant 3 heures au plus.
    La vitesse est la dernière reçue, puis elle glisse vers une vitesse moyenne.
  - **Ce n'est pas exact.** L'écart grandit avec le temps passé sans nouvelle : environ 35 km par heure,
    donc 200 km après 6 heures, et parfois plus de 500 km (route périmée, vent, détour). C'est mesuré sur
    une quinzaine de vraies traversées vers l'Amérique, le 22/12/2026. Le sens Amérique vers Europe n'a
    pas encore pu être vérifié. Sur de courts silences (4 à 11 minutes), 11 positions sur 13 étaient justes à
    5 km près. La fiche de l'avion donne l'écart probable.
  - Il faut que le site ait vu l'avion partir. Juste après un démarrage, l'océan est donc vide. Les
    premiers apparaissent au bout de 5 à 10 minutes, et il faut quelques heures pour le
    remplir. En ligne, le site s'endort après 15 minutes sans visite et oublie tout.
  - Le serveur surveille pour cela 17 points le long des côtes, toutes les 10 minutes environ (toutes les
    4 minutes au début), sans dépasser une demande par seconde. Il s'arrête 6 heures après la dernière visite.
  - Pas de vue 3D ni de lien de partage pour ces avions. Pour les cacher : réglages,
    « Positions estimées (Atlantique) ».
- Si l'onglet est caché, les mises à jour s'arrêtent pour économiser les requêtes.

- **Actualités des grands aéroports** : une tâche planifiée de l'application Claude cherche
  sur le web, toutes les 5 heures, les perturbations de 66 grands aéroports (grèves,
  fermetures, annulations en masse, tempêtes…). Elle les publie dans la branche
  `infos-aeroports` du dépôt GitHub (fichier `airport-news.json`, dossier local
  « Radar Avions - infos »). La fiche de l'aéroport les affiche dans « Actualités », avec la
  source. Cette tâche tourne sur le Mac : elle ne se fait que si l'application Claude est
  ouverte. Les actualités de plus de 36 heures disparaissent toutes seules.

### Suivre un avion en 3D

Ouvre la fiche d'un avion, puis clique sur **Suivre cet avion**. Le premier chargement prend une à
quelques secondes (environ 1 Mo). Ensuite :

- **Les valeurs** (altitude, vitesse, cap, montée ou descente) restent affichées en haut.
- **Les réglages** (bouton avec les curseurs) : vue arrière, gauche, droite ou avant, zoom, angle,
  altitude réelle ou exagérée (jusqu'à × 5, relief compris), photos satellite ou plan, relief.
  Le site retient l'altitude, le fond et le relief choisis.
- **Cockpit** et **Hublot** (en haut des réglages) : monte dans l'avion ! Le cockpit te place dans le siège du
  pilote, le hublot dans un siège de passager, côté gauche ou côté droit, avec l'aile dehors. Glisse sur l'image
  pour tourner la tête, molette ou pincement pour zoomer, double-clic pour regarder à nouveau tout droit.
  **Extérieur** te ramène à la vue de départ. Le cockpit se charge au premier clic (environ 1 à 2 Mo).
- **Voir le moteur de près** (dans les réglages) : la caméra se place devant un réacteur, une hélice ou le
  rotor. Le même bouton ramène à l'avion entier.
- **Traînée blanche** (dans les réglages) : les lignes blanches que laissent les moteurs dans l'air très froid. La ligne
  sous le bouton dit s'il fait assez froid autour de l'avion.
- **À la souris ou au doigt** : glisse pour tourner autour de l'avion, molette ou pincement pour
  zoomer, double-clic pour revenir à la vue de départ. **Au clavier** : flèches, `+`, `-`, et `Échap` pour arrêter.

Bon à savoir :

- **La vue a un petit retard volontaire** : 3 à 6 secondes d'habitude, 14 au plus. Le site attend la
  position suivante pour faire glisser l'avion de l'une à l'autre, au lieu de le faire sauter.
- **Si l'avion n'est plus capté**, un message s'affiche au bout de 40 secondes environ et la vue garde
  sa dernière position. Elle repart toute seule s'il réapparaît : le passage inconnu est en gris.
- **Ce qui est vrai, ce qui est déduit** : la position, l'altitude, la vitesse, le cap et le taux de
  montée sont transmis par l'avion. L'inclinaison en virage est transmise par certains avions, sinon
  calculée. Le train d'atterrissage sorti ou rentré est une déduction : aucune donnée ne le dit.
- **L'intérieur des avions est un modèle type**, pas la copie exacte de chaque avion. Il y a sept cockpits : Airbus
  (petit manche sur le côté), Boeing (volant), Boeing 747 (tableau brun et parois beiges, vitres larges et basses, quatre manettes de gaz), petit avion à hélice, hélicoptère, chasseur et planeur. Un ATR ou un jet
  privé, par exemple, reçoit celui qui ressemble à Boeing.
- **Dans le cockpit, les écrans et les cadrans marchent vraiment** : vitesse par rapport au sol, altitude, cap, montée et
  inclinaison de l'avion, trajet suivi et aéroports autour. L'assiette (nez vers le haut ou vers le bas) est déduite de la
  montée. Ce que l'avion ne transmet pas reste éteint, à zéro ou marqué « --- » : essence, régime du moteur, radios…
  Le soleil éclaire la cabine du vrai côté, selon l'heure et le cap. La nuit (thème sombre avec le fond « Plan »),
  les inscriptions s'allument.
- **Le radar du cockpit montre les vrais avions autour**, captés en direct : une flèche dirigée comme l'avion (pleine s'il est à
  moins de 6 milles et de 1 200 pieds), son nom et son écart de hauteur en centaines de pieds (`+12` : 1 200 pieds plus haut),
  avec `↑` ou `↓` s'il monte ou descend. Touche l'écran pour le voir de près, puis encore pour changer sa portée : 10, 20 ou
  40 milles. Au début, le site choisit la plus petite qui montre au moins trois avions. Comme sur un vrai écran, seuls les avions
  en vol à moins de 9 900 pieds au-dessus ou au-dessous sont affichés, et surtout ceux de devant. Leurs positions sont
  redemandées toutes les 8 à 12 secondes, seulement quand tu es au cockpit ; entre deux, ils avancent tout droit.
  Dehors, la vue reste celle du seul avion suivi.
- **Au hublot aussi, la lumière est la vraie** : le soleil entre du bon côté selon l'heure et le cap, et sa tache tombe sur
  la paroi ou la tablette de devant. En altitude, un peu de givre se forme autour du petit trou de la vitre. La nuit, la
  cabine se reflète dans le hublot. Les sièges et leurs couleurs sont inventés : ce ne sont pas ceux de la compagnie.
- **Pas de hublot partout** : les avions-cargos, les chasseurs et la plupart des avions militaires n'ont pas
  de vue par le hublot, et les drones n'ont ni cockpit ni hublot : personne n'est à bord.
- **Les moteurs tournent** : réacteurs, hélices et rotors. C'est une animation, pas une donnée : le régime est
  déduit du vol (plus vite en montée, plus lentement en descente et au roulage, arrêt quand l'avion est
  immobile au sol). La rotation est ralentie exprès : à la vraie vitesse, on ne la verrait pas.
- **La traînée blanche est une estimation** : elle apparaît quand l'air est à moins de −40 °C, en général au-dessus de
  8 500 m. La température est celle que l'avion transmet, sinon la température habituelle à son altitude. L'humidité,
  qui compte aussi, n'est pas connue : en vrai, la traînée peut être plus longue, plus courte ou absente. Elle suit le
  trajet enregistré ; s'il n'est pas encore connu, elle est dessinée tout droit sur 3 km au plus.
- **Les avions ressemblent aux vrais** : 112 formes (A320, A350, 737, 777, 787, ATR, seize jets privés dont les Global 8000 et Gulfstream G800, quatorze
  petits avions, douze hélicoptères, militaires…), à leur taille réelle si elle est connue. Un type rare reçoit la forme la plus proche.
  La plupart des formes sont mesurées sur des plans ou comparées à des photos libres, surtout de Wikimedia Commons.
  Ce sont des dessins faits pour ce site : de petits détails (antennes, trappes, écussons) manquent ou sont simplifiés. Les avions de ligne et les jets ont de vraies vitres plates (bombées sur le 787, l'A220 et l'A350),
  avec leur cadre de métal ou leur contour noir, et des essuie-glaces.
- **Avions militaires et présidentiels** : des formes militaires à part (A-10, F-15, ravitailleur KC-135, avion-radar E-3, A400M, P-3, Black Hawk,
  Chinook, Apache, Osprey, Typhoon, F-35, T-38, Hawk, drone…). Le gris ou le vert, la cocarde, le drapeau et le nom de l'armée
  sont choisis selon le type et le pays de l'avion : ce n'est pas la copie exacte de chaque appareil (marques d'escadron, décorations).
  Une trentaine d'États ont leur avion officiel peint d'après des photos, avec des détails simplifiés (blasons, calligraphies).
- **La peinture est celle de la compagnie** : environ 180 livrées, la plupart dessinées d'après des photos, avec le nom
  ou le logo, les couleurs, les hublots et l'immatriculation. Les autres compagnies connues ont un avion
  blanc avec leur logo et leur couleur. Les avions privés, les petits avions à hélice et les hélicoptères civils ont
  des couleurs inventées, choisies à partir de leur immatriculation : ce n'est pas leur vraie peinture.
- **Compagnies régionales américaines** (SkyWest, Republic…) : elles volent aux couleurs de Delta, United, American
  ou Alaska. Le site regarde pour qui vole l'avion d'après sa photo ; sans photo, il garde parfois leur propre logo.
- **Le nom de la compagnie n'est jamais posé sur les hublots** : il tient dans la bande libre au-dessus, même quand la vraie
  compagnie l'écrit en plus grand. Les avions-cargos, sans hublots, gardent leur grand nom.
- **Les livrées spéciales** : une centaine de vrais avions décorés (100 ans de Lufthansa, tortues d'ANA, drapeaux de Southwest,
  peintures rétro, SkyTeam, Star Alliance, oneworld…) sont reconnus à leur immatriculation et peints avec leur vrai motif,
  redessiné à la main et simplifié d'après des photos. Le nom de la livrée s'affiche à côté du type de l'avion.
  La Patrouille de France, les Red Arrows, les Thunderbirds et les Blue Angels sont reconnus aussi, quand leurs avions émettent leur position.
  Les avions décorés de personnages de films, de jeux ou de bandes dessinées n'y sont pas : ces dessins sont protégés.
- **La peinture peut différer de la réalité** : décoration récente ou absente de la liste, ancienne livrée ou avion loué.
  La photo de la fiche montre l'avion tel qu'il est.
- **Si la 3D est impossible** (vieux navigateur, téléchargement bloqué), l'avion est suivi sur la
  carte normale.

Comment c'est fait (tout est gratuit, sans clé ni compte) :

- **MapLibre GL JS** (licence BSD) dessine le sol incliné et les montagnes. **Three.js** (licence MIT)
  dessine l'avion. deck.gl aurait aussi marché, mais il est fait pour afficher des milliers d'objets et
  il est plus lourd. Ici il n'y en a qu'un seul, à orienter et à éclairer avec soin.
- **Le relief** vient de [Mapterhorn](https://mapterhorn.com/attribution) (données publiques ouvertes).
- **Les avions 3D** (dossier `public/modeles/`, format glTF) ont été créés pour ce projet et sont libres
  de droits (CC0). Les 45 avions de ligne, les 12 avions de combat et les 16 jets d'affaires
  (Global, Challenger, Gulfstream, Falcon, Citation, Phenom, Hawker et Learjet) ont été mesurés sur des photos et des plans,
  puis comparés à ces photos : ils sont proches du vrai avion, sans en être la copie exacte. Les petits avions, les
  hélicoptères et les avions de transport militaires viennent d'une méthode plus ancienne, moins précise ; ils ont été
  relus un par un face à des photos, et les plus faux ont été corrigés (E-6, E-3, KC-135, B-1, B-2, Global Hawk, PC-21, H145).
  Le H145 et l'EC145 ont le même code sur la carte (EC45) : le site les distingue par l'immatriculation, quand il la connaît.
  Le Global 8000 est un Global 7500 amélioré : même forme, même code sur la carte (GL7T). Pour modifier un avion de ligne : change
  les mesures dans `outils/modeles3d.mjs`, puis lance `node outils/modeles3d.mjs a350` (ou un autre nom de fichier).
  Les jets d'affaires : `outils/jets.mjs`, avec le même programme. Pour un avion de combat : sa forme est dans `outils/chasse/`, et le programme est `outils/chasseurs.mjs`. Augmente ensuite le nombre `MODELES` dans `public/avions3d.js`, sinon les
  navigateurs gardent les anciens pendant un jour.
- **Les cockpits** (fichiers `public/modeles/cabine-….glb`) sont aussi créés pour ce projet et libres de droits (CC0).
  Les formes sont dans `outils/cabines3d.mjs` ; la lumière du ciel y est calculée à l'avance, comme pour un dessin
  animé. Pour les refaire : `node outils/cabines3d.mjs airbus` (ou `boeing`, `jumbo`, `leger`, `helico`, `chasse`, `planeur`),
  une à trois minutes chacun, ou quelques secondes avec `--brouillon`. Augmente ensuite le nombre `POSTES` dans
  `public/avions3d.js`. Les écrans utilisent la police **B612 Mono** (licence libre OFL), créée avec Airbus pour les cockpits.
- **Les livrées** sont dans `public/livrees.js` : le site peint l'avion au moment où tu le suis. Les camouflages et les
  cocardes des avions de combat sont dans `public/chasse.js`. Les logos
  viennent de pics.avs.io ; sans eux, le nom est écrit en lettres simples. Les noms, logos et couleurs des
  compagnies restent leur propriété : ils servent ici seulement à reconnaître les avions.
- **Les livrées spéciales** sont dans `public/speciales.js` : 720 peintures, portées par 1 120 vrais avions de 184 compagnies.
  La liste `LISTE`, en haut, donne une ligne par peinture : compagnie, dessin, nom, puis les avions qui la portent, rangés
  par type (`A320 D-AICH D-AICS, A321 D-AIAD`). Un avion a été repeint ? Enlève son immatriculation, et il retrouve la peinture
  normale de sa compagnie. Les motifs sont redessinés à la main d'après des photos, en simplifié. Les personnages protégés
  (Pokémon, Disney…) ne sont pas dessinés : seules leurs couleurs le sont, et le nom porte alors « (couleurs) ».

### Partager un avion

Le bouton **Partager** donne un lien du type `…/?avion=4952d0&vol=TAP53ED`. Celui qui l'ouvre arrive directement sur
l'avion, en 3D, où qu'il soit dans le monde.

- **Le lien marche tant que l'avion est capté.** Après l'atterrissage, le site le dit et montre la carte normale. Si
  l'appareil a changé de vol, le site l'ouvre quand même et le signale.
- **Depuis ton ordinateur**, le lien mène à la version en ligne, car les autres ne peuvent pas ouvrir la tienne. L'adresse
  est dans `public/config.js` (`siteUrl`). Si tu changes d'adresse, change-la aussi en haut de `public/index.html`.
- **L'image de l'aperçu** affichée par les messageries est `public/apercu.jpg` (1200 × 630), dessinée pour ce site avec un
  avion aux couleurs inventées. Le numéro de vol est ajouté au titre par `server.js`.

### La station spatiale (ISS)
La Station spatiale internationale avance sur la carte en temps réel, à environ 27 600 km/h.
- **La trouver** : bouton **À la une** (elle est tout en haut), ou tape `ISS` dans la recherche. **Suivre la
  station** la garde au milieu de la carte ; déplacer la carte arrête le suivi.
- Le trait plein montre la demi-heure passée. Les pointillés montrent le tour de la Terre à venir.
- La fiche donne son altitude, sa vitesse, le grand aéroport le plus proche, et si elle est au soleil ou dans
  l'ombre de la Terre.
- **La voir passer** : les prochains passages visibles à l'œil nu dans les 5 jours, avec l'heure, la hauteur et la
  direction. Le calcul part de la région affichée sur la carte, ou de ta position si tu l'autorises. Cette position reste
  dans ton navigateur.
- Le serveur lit l'orbite officielle toutes les 6 heures au plus, et la page calcule le reste (`public/iss.js`). Comparé à
  wheretheiss.at le 23/12/2026 : environ 1 km d'écart avec la même orbite, 5 km avec une orbite plus récente.
- La cacher : réglages, « Station spatiale (ISS) ». Elle est aussi cachée pendant le suivi d'un avion et le replay.

### La Terre en globe 3D
Bouton **globe**, à droite de la carte. L'adresse `?globe` l'ouvre directement
(exemple : https://radar-avions.onrender.com/?globe).
- **Bouger** : fais glisser pour tourner, pince ou utilise la molette pour zoomer. Le premier bouton à droite revient à la
  carte à plat, au même endroit.
- **Boutons** : rotation automatique, jour et nuit, photos satellite ou plan, ma position, zoom.
- **Avions** : ils arrivent zone par zone, comme sur la carte (jamais plus d'une demande par seconde), les régions qui ont le
  plus d'aéroports d'abord. Tout un côté de la Terre demande plusieurs minutes. Une demande sur deux revoit les avions déjà
  affichés.
- **Jour et nuit** : calculés d'après la vraie position du Soleil. Les lumières des villes viennent d'une image de la NASA de
  2016 : ce n'est pas du direct. Les étoiles sont un décor.
- **Station spatiale** : dessinée à sa vraie altitude, avec son orbite.
- Les fiches, la recherche, les filtres et « À la une » marchent comme sur la carte. « Suivre cet avion » ouvre la vue 3D, puis
  ramène au globe. Le replay et les logos des compagnies restent sur la carte à plat.
- Fichier : `public/globe.js`, chargé seulement au premier clic, avec MapLibre (déjà utilisé par le suivi en 3D).

### Mon carnet de vols
Bouton **Mon carnet** en haut de la page (sur téléphone : la petite valise, à droite de la carte). L'adresse `?carnet`
l'ouvre directement.
- **Ajouter un vol** : le départ et l'arrivée suffisent. La date peut être complète, réduite à l'année, ou vide. Avec un numéro
  de vol, « Chercher » remplit la route **actuelle** de ce numéro (adsbdb.com) : à vérifier pour un vieux vol.
- **Depuis la fiche d'un avion en direct** : la petite valise à côté de « Partager » reprend le vol, la compagnie, l'avion et la
  date du jour.
- **Trajets** sur la carte à plat et sur le globe, le plus court chemin entre les deux aéroports. Les avions en direct sont
  masqués et mis en pause tant que le carnet est ouvert.
- **Totaux** : distance en ligne directe ; heures estimées (830 km/h, plus une demi-heure par vol) ; pays (un territoire compte
  avec son pays).
- **Image à partager** : 1080 × 1350, dessinée dans le navigateur, sur une image de la Terre de nuit de la NASA.
- **Où est-ce gardé ?** Dans le navigateur, sur l'appareil (clé `radar-carnet`), jamais sur le serveur. Le site en ligne et le site
  local ont donc **chacun leur carnet**, comme deux appareils différents. « Sauvegarder » crée un fichier, « Reprendre une
  sauvegarde » ajoute les vols absents sans rien effacer.
- Fichiers : `public/carnet.js`, et `public/aeroports-carnet.json` (5 342 aéroports qui ont un code à trois lettres, dont quatre
  fermés comme Berlin-Tegel ; noms de villes en français ajoutés à la main), chargés seulement à l'ouverture du carnet.

### Le hangar 3D

La page `hangar.html` montre les 113 avions du site de près, sans suivre de vol.

- **Bouger** : glisse pour tourner, pince ou utilise la molette pour zoomer. Un double clic (ou un double toucher)
  s'approche de l'endroit visé. Deux doigts, ou le bouton droit de la souris, déplacent la vue le long de l'avion.
- **Peintures** : toutes les compagnies que le site sait peindre, les pays pour les avions militaires, quelques avions
  d'État comme Air Force One, et des couleurs imaginées pour les avions privés. Chaque compagnie va sur chaque avion :
  certaines associations n'existent pas en vrai, et la page le dit.
- **Livrées spéciales** : une rubrique à part, en haut de la liste, montre une centaine de vrais avions décorés et quatre
  patrouilles acrobatiques. Chacun est posé sur le bon modèle d'avion, avec sa vraie immatriculation.
- **Cockpit, hublot et moteurs** : les mêmes que dans la vue « Suivre cet avion ». L'avion est garé : ses écrans ne
  montrent aucun vol. Le V-22 garde ses moteurs arrêtés, car ses hélices toucheraient le sol.
- **Un lien par avion** : l'adresse garde l'avion et la peinture, par exemple `…/hangar.html?avion=a350&peinture=QTR`.
- **Piloter** : le bouton ouvre le simulateur de vol avec cet avion et cette peinture.
- **Ajouter un avion** : une ligne dans la liste `FAMILLES`, en haut de `public/flotte.js` (liste commune avec le simulateur).
- La page ne demande aucune position d'avion : elle n'utilise donc pas les sources ADS-B.

### Le simulateur de vol
Bouton **Piloter** en haut de la page (sur téléphone : le petit manche, à droite de la carte). L'adresse `?pilote` l'ouvre
directement, et `?pilote=a350&peinture=KLM` choisit l'avion et sa peinture.
- **Choisir** : un avion parmi tous ceux du hangar (sauf les hélicoptères, le planeur, le drone et le V-22, qui volent
  autrement), un aéroport parmi 4 466, un bout de piste, et le départ : décoller, se poser, ou déjà en vol.
- **Prendre les commandes d'un vrai avion** : pendant la vue « Suivre cet avion », le bouton « Piloter » reprend l'avion là où
  il est, avec sa vitesse et sa peinture. Le vrai vol continue sans toi.
- **Clavier** : `↑ ↓` monter et descendre, `← →` tourner, `Z S` gaz, `W X` palonnier (la direction), `I K` compensateur,
  `F D` volets, `G` train, `Espace` freins (aérofreins en vol), `A` vitesse automatique, `L` guide d'atterrissage, `J` réagir à
  une panne, `C` vue suivante (ou `1` à `6`), `V` regarder les commandes (dans le cockpit), `M` son, `R` recommencer, `P` pause.
- **Téléphone et tablette** : manche à droite, gaz à gauche, et un bouton pour chaque commande.
- **Manette de jeu ou joystick** : branche-le, puis appuie sur un bouton. Manche à gauche, gâchettes pour les gaz, `A` freins,
  `B` train, `X` et `LB` volets, `Y` vue, `RB` vitesse automatique, `Start` pause.
- **Six vues** : extérieur, cockpit, hublot, dérive (une caméra en haut de la queue), passage (l'avion passe devant toi) et tour
  de contrôle.
- **Duel aérien** (`duel.js`) : dans l'onglet « Duel », un adversaire mené par l'ordinateur. Reste derrière lui, à moins de
  1 300 m (1 200 m au dernier niveau), et garde-le dans le cercle du viseur : l'anneau se remplit et tu marques une touche. Lui aussi peut te viser. Le
  premier à trois touches gagne, en six minutes au plus. C'est un duel d'entraînement : les tirs sont simulés, et de face ça ne
  compte pas. Huit avions de combat au choix pour chacun, trois lieux (Côte d'Azur, Mont-Blanc, New York), trois niveaux : au
  premier tu pars derrière lui, au deuxième vous vous croisez face à face, au troisième il serre ses virages à fond. Il vole avec
  le même modèle de vol que toi (`vol.js`) : mêmes ailes, mêmes moteurs, mêmes limites. Une flèche montre où il est quand il
  sort de l'image ; la touche B (ou le bouton « Adversaire ») tourne la caméra vers lui. Il apparaît aussi sur le radar du
  cockpit. Sa fumée est ajoutée pour le retrouver plus facilement. Les résultats restent dans le navigateur (`radar-duel`).
- **Patrouille** (`patrouille.js`, `patrouille3d.js`) : dans l'onglet « Patrouille », huit Alpha Jet aux couleurs de la Patrouille
  de France. L'ordinateur en mène sept, et le huitième, au bout à droite, c'est toi. Le meneur annonce chaque geste par écrit,
  trois secondes avant : virages, montées, grande flèche, losange, croix, et une boucle complète au troisième niveau. Un anneau
  montre ta place, et le score est la part du vol passée dedans : 45 % pour une étoile, 65 % pour deux, 82 % pour trois. Les flèches
  déplacent l'avion dans la formation, `Z S` l'avancent ou le reculent, et `H` coupe ou rallume ta fumée. « Calé sur le meneur »
  (allumé au départ) fait les mêmes gestes que lui à ta place ; sans lui, tu voles tout à la main. Trois lieux : la baie des Anges,
  les Champs-Élysées et Salon-de-Provence. Les figures sont simplifiées : ce n'est pas le vrai programme de la Patrouille. Les
  résultats restent dans le navigateur (`radar-patrouille`).
- **Pannes** (`pannes.js`) : en vol libre, au départ ou pendant la pause. Oiseaux, moteur arrêté, moteur en feu, plus d'essence,
  train ou volets bloqués, hydraulique, vitesse fausse, écrans éteints, pneu éclaté, dépressurisation, ou « Surprise », qui en tire une
  au hasard, à un moment que tu ne connais pas. Le vol d'oiseaux se voit de loin et s'évite. Une alerte dit ce qui se passe, et la touche `J` (ou le
  bouton rouge) sert à réagir : rallumer, éteindre, sortir le train de secours. Chaque panne change vraiment le vol : un moteur mort
  fait tourner le nez, un avion sans hydraulique répond mollement, une sonde bouchée affiche une vitesse fausse. Les chances de
  réussite et les délais sont inventés.
- **Accidents** (`chocs.js` pour le calcul, `accident.js` pour l'image) : rien n'est décidé d'avance. L'avion est fait de sections (nez,
  fuselage, queue, ailes, moteurs, train) tenues par des attaches. 240 fois par seconde, on calcule le poids, l'air, le sol, l'eau ou le
  mur, ce que chaque section peut encaisser avant de s'écraser, et la charge de chaque attache : quand elle est trop forte, l'avion se
  casse à cet endroit. Le même calcul donne une glissade sur le ventre, une aile arrachée, un avion qui flotte ou un avion détruit.
  À l'écran, la tôle se froisse, l'avion laisse un sillon dans la terre, et le feu part quand un réservoir s'ouvre. Personne n'est
  montré. `Espace` passe directement à la suite.
- **Ce que vaut ce calcul** : les résistances sont des ordres de grandeur, réglés sur de vrais accidents et de vrais essais. Londres
  2008 (Boeing 777) : environ 380 m de glissade au lieu de 372, et près de 3 g au lieu de 2,9. Houston 1996 (DC-9 sur le ventre) :
  environ 2 040 m au lieu de 2 089. Un F-4 lancé contre un mur à 215 m/s : écrasé en moins d'un dixième de seconde, comme à l'essai
  de 1988. Le calcul se trompe encore : le Boeing 720 de la NASA (1984) a pivoté bien plus que le nôtre, l'A320 de l'Hudson a perdu
  un seul moteur et non deux, et le DC-10 de Sioux City (1989) s'est brisé bien davantage.
- **Défis** (`defis.js`) : douze missions à trois étoiles, dans l'onglet « Défis ». Anneaux entre Nice et Monaco, vol au ras des
  vagues, décollage sur alerte, amerrissage sur l'Hudson moteurs coupés, appontage, pistes difficiles (Lukla, Megève, Madère,
  London City, Saint-Martin, Innsbruck). Le ciel, l'heure et le vent sont les mêmes à chaque essai. Les étoiles restent dans le
  navigateur.
- **Trois niveaux par défi** : Normal, Difficile et Expert, soit 36 épreuves et 108 étoiles. Tous sont ouverts dès le départ.
  Un niveau plus dur ne serre pas seulement les chiffres : vent de travers, nuit, orage, brouillard, avion plus gros, moteur
  coupé au-dessus de la mer, anneaux dans la vallée du Var, ou presque le trajet du vrai vol 1549 vers l'Hudson.
- **Porte-avions** (`porteavions.js`) : au large de Nice, avec le Rafale ou le F/A-18. Une catapulte lance l'avion, et une
  crosse accroche l'un des trois câbles à l'arrivée. Câble manqué : remets les gaz et recommence. Le navire est inventé, et sa
  position aussi : les vrais porte-avions ne la donnent pas.
- **Altiport de Megève** (`altiport.js`) : la piste en pente, ses marques, le chalet et sa terrasse, les hangars, les
  héliports, la manche à air et les pylônes du télésiège sont à leur vraie place, mesurés sur la photo aérienne de l'IGN, qui
  sert aussi de sol autour de la piste. L'hiver, la piste est damée et bordée de balises orange. Les façades, les voitures,
  les clients et les avions garés sont inventés. En vrai, il n'y a pas de lumières de piste : on en ajoute la nuit.
- **Guide d'atterrissage** : une flèche mène à la piste assez longue la plus proche, puis des cadres bleus dessinent la bonne
  pente. Les quatre feux à côté de la piste marchent comme les vrais : deux blancs et deux rouges, c'est la bonne hauteur.
- **Contrôle total** (allumé au départ) : aucune limite d'inclinaison ni d'assiette. Garder `← →` fait un tonneau, garder `↑`
  un looping, les deux ensemble une barrique. L'avion s'arrête de rouler en douceur quand la flèche est lâchée et garde sa position, même
  sur le dos. `T` fait un tonneau tout seul, `E` remet l'avion à plat d'où qu'il parte. Près de la piste, train sorti, l'aide
  au pilotage reprend la main : il suffit de rentrer le train pour retrouver tous les mouvements. Les lois de la physique
  restent : un avion de ligne perd de l'altitude dans un tonneau et n'a pas la puissance de finir un looping.
  Pour que les avions de combat répondent au doigt, leurs gouvernes de roulis sont plus fortes que les vraies dans ce mode.
- **Virages** : c'est la portance qui tire l'avion du côté où il penche, comme en vrai. Pencher avec `← →`, puis garder `↑`.
  L'inclinaison reste celle qu'on a donnée. Peu penché, tirer fait surtout monter en tournant ; presque sur la tranche, tirer
  fait tourner, jusqu'à 9 g pour un avion de combat et 2,5 g pour un avion de ligne. L'aide corrige seulement un peu
  l'inclinaison (22° au plus pour un avion de combat, 12° pour les autres), comme un pilote qui surveille l'horizon. Quand on lâche,
  rien ne bouge tout seul : l'avion reste penché. Il garde sa hauteur sans qu'on tire jusqu'à 60° d'inclinaison (45° pour les autres) ;
  au-delà, le nez descend. Virer serré coûte de la vitesse : à grand angle, l'aile d'un avion de combat freine très fort et
  frémit. Les vitesses de virage ont été comparées à des chiffres publiés, souvent de seconde main : environ 21° par seconde tenus
  au ras du sol pour un F-16, 22° pour un Rafale. La caméra de dehors a du poids : elle tourne et s'arrête en douceur.
- **Montées et descentes d'un avion de combat** : `↑ ↓` règlent la vitesse du nez. On lâche : le nez ralentit en douceur et reste
  où il pointe, puis la trajectoire le rattrape en une ou deux secondes. L'avion garde ensuite cette pente. Près de la limite
  de l'aile ou des 9 g, le nez ralentit peu à peu au lieu de buter.
- **Sans le contrôle total**, l'avion se remet à plat tout seul et ne penche pas trop. Un avion de combat penche à 80° en une
  seconde, puis tire jusqu'à 5,6 g quand on garde `← →`, et jusqu'à 9 g si l'on ajoute `↑`.
- **Aide au pilotage** (allumée au départ) : elle garde la vitesse et adoucit le contact avec la piste. Au décollage,
  un seul appui sur `↑` suffit : elle finit de lever le nez, et le lève même toute seule si l'on attend trop. En approche,
  une fois l'avion presque aligné, elle garde l'axe de la piste et la bonne pente quand on lâche le manche. Moteurs coupés, au ras
  de l'eau, elle remet l'avion à plat vers 20 m. La cinquième étoile de l'atterrissage se gagne sans elle.
- **Sans l'aide**, chaque avion réagit comme le vrai. Airbus, 777, 787, A220, Embraer E2 et avions de combat récents :
  les commandes électriques gardent la pente et empêchent le décrochage. Boeing 737, 747, ATR, avions légers : il faut régler
  le compensateur, et l'avion peut décrocher. Sur un monomoteur, l'hélice tire à gauche au décollage.
- **Mouvements de l'avion** : `vol.js` calcule 120 fois par seconde les forces sur trois tranches de chaque aile, l'empennage,
  les moteurs et chaque jambe du train. Les 98 avions ont leur masse, leur surface d'aile, leur poussée et leur vitesse
  d'approche. On sent l'inertie, le roulis qui s'amortit, le décrochage d'une aile, l'effet de sol, le temps de réponse des
  réacteurs, les rebonds, la queue qui frotte. Dans le cockpit, la tête bouge avec les accélérations.
- **Sensations** (`sensations.js`) : vapeur sur les ailes et filets blancs quand on tire fort, nuage en cône près du mur du son,
  voile gris au-delà de ce qu'un pilote supporte, embruns près de l'eau, fumée des pneus. Un avion qui touche l'eau tout
  doucement, à plat et train rentré, glisse et flotte ; sinon, il casse. Posé doucement sur le ventre, il glisse sur la piste.
- **Vent** : « Réel » prend le dernier bulletin de l'aéroport (METAR) et choisit le bout de piste face au vent ; « Calme »
  l'éteint ; « Fort » souffle de travers à 24 nœuds, avec des rafales à 36. Le vent forcit en montant et secoue l'avion.
- **Météo visible** (`meteo3d.js`) : « Réelle » montre le ciel du dernier bulletin de l'aéroport (nuages, pluie, neige, brume,
  orage). On peut aussi choisir beau temps, nuages, pluie, orage, brouillard, neige ou soleil d'hiver (ciel bleu et neige au
  sol), au départ ou pendant la pause. Les
  nuages ont du volume : on vole dessous, dedans et au-dessus, et ils secouent l'avion. La pluie coule sur les vitres, le
  tonnerre arrive après l'éclair, et la piste mouillée ou enneigée allonge le freinage (environ 30 % et 80 % de plus). La
  neige damée du soleil d'hiver accroche mieux que la neige qui tombe.
- **Heure** : « Réelle » place le soleil et la lune comme en ce moment à cet endroit. On peut choisir jour, coucher de soleil
  ou nuit. La nuit : étoiles, villes éclairées, lumières de piste et phares de l'avion.
- **Reprise d'un vrai avion** : la météo est celle de l'aéroport le plus proche (90 km au plus), et l'heure est la vraie.
- **Villes et aéroports en 3D** (`ville.js`, `ville-atelier.js`) : les immeubles, aérogares, hangars et tours de contrôle sont
  ceux d'OpenStreetMap, à leur place et à leur hauteur, dans un rayon de 6 km (2,6 km sur téléphone). La nuit, les fenêtres
  s'allument. Dans les Alpes, au-dessus de 760 m, les maisons sont des chalets : bas crépi, haut en bois, balcon et toit à deux
  pans. Plus on monte, plus il y a de sapins. La tour Eiffel est dessinée poutre par poutre. Toucher un bâtiment arrête le vol ; une alerte prévient avant.
- **Vrais avions autour de toi** (`trafic.js`) : ceux que le radar reçoit en ce moment à moins de 46 km volent aussi au
  simulateur, avec leur vrai modèle, leur peinture et leurs feux. Ils ont environ 7 secondes de retard, pour bouger sans à-coups.
  Eux ne te voient pas, et les toucher ne fait rien.
- **Écran dégagé** : sur ordinateur, les boutons et la manette s'effacent quand la souris ne bouge plus, et reviennent dès
  qu'elle bouge. Au cockpit, les valeurs du haut s'effacent aussi : tout se lit sur les écrans de l'avion.
- **Cockpit vivant** (`cockpit.js`) : le manche ou le volant, les pédales, les manettes de gaz, les inverseurs, les volets, les
  aérofreins, le frein de parc, le levier du train et les roues du compensateur suivent le vol. Chaque famille garde ses
  habitudes : sur Airbus, le petit manche ne bouge que sous ta main et les manettes restent dans leur cran en vitesse
  automatique ; sur Boeing et avion léger, le volant suit les gouvernes et tremble près du décrochage. Les voyants, les boutons
  et l'écran des moteurs disent l'état de l'avion. Le bouton « Commandes » (touche `V`) tourne la tête vers elles,
  puis vers le radar, où les vrais avions autour de toi s'affichent en direct (jusqu'à 40 milles).
  En suivi d'un vrai vol et au hangar, elles restent au repos : l'avion ne transmet pas leur position.
- **Pièces qui bougent** (`gouvernes.js`) : volets, becs, ailerons, profondeur, direction, aérofreins, train qui se replie,
  amortisseurs, et ailes qui plient avec la portance. Les modèles 3D ne changent pas : les pièces sont repérées à l'ouverture
  d'après le plan de l'aile, puis déplacées par la carte graphique. À pleins gaz, les chasseurs crachent leur flamme.
- **Fluidité** : si l'appareil descend sous 50 images par seconde, l'image devient un peu moins fine, par petits pas ; si cela
  n'accélère rien, l'image nette revient. Le vol commence quand les photos du sol sont arrivées (5 secondes d'attente au plus).
- **Ce qui est vrai** : le relief, les photos du sol, les pistes, la place et la hauteur des immeubles quand OpenStreetMap
  les connaît, les avions autour de toi, et ce que dit le dernier bulletin (vent au sol, hauteur et quantité de nuages,
  visibilité, pluie, neige, orage). **Ce qui est simplifié** : la forme et l'épaisseur des nuages sont estimées, avec le
  même temps tout autour de l'aéroport ; les lumières de villes suivent une image satellite de 2016 ; les réactions sont
  calculées à partir de chiffres publics et de formules générales, pas des données secrètes des constructeurs ; le vent en
  altitude est estimé ; les façades, la place de chaque arbre et les hauteurs inconnues sont inventées ; les autres
  monuments restent des blocs simples ; il y a cinq cockpits types, un par famille d'avions, et leurs boutons ne se cliquent
  pas ; les petits cadrans d'huile et de carburant montrent une valeur normale ; le carburant ne baisse pas ; rien ne tombe en
  panne si tu ne l'as pas demandé, sauf les moteurs dans le défi de l'Hudson. C'est fait pour s'amuser, pas pour apprendre à piloter.
- La peinture au sol des pistes et leurs lumières sont dessinées sur un modèle commun : le détail peut différer du vrai.
  Courchevel manque : OurAirports ne donne pas les deux bouts de sa piste.
- Le vol simulé reste sur l'appareil. Il n'apparaît jamais sur la carte en direct, et la page porte « ce vol n'est pas réel ».
- Fichiers : `public/simulateur.js`, `public/vol.js`, `public/gouvernes.js`, `public/meteo3d.js`, `public/ville.js`,
  `public/ville-atelier.js`, `public/trafic.js`, `public/sensations.js`, `public/porteavions.js`, `public/altiport.js`, `public/defis.js`, `public/duel.js`, `public/patrouille.js`,
  `public/patrouille3d.js`, `public/pannes.js`, `public/chocs.js`, `public/accident.js`, `public/flotte.js` et `public/pistes.json`,
  chargés seulement à l'ouverture. Les sons sont fabriqués par le navigateur, sans fichier et sans voix.

### Écouter le contrôle aérien (ATC)

- Le bouton **ATC** (à droite de la carte) ou l'interrupteur « ATC : écouter la radio » des Réglages
  affiche les aéroports à écouter. Casque **jaune** : écoute connue (antenne publique proche ou flux
  LiveATC) ; **gris** : flux non vérifié ; **pâle** : pays où la diffusion est interdite, selon LiveATC.
- Les **antennes** (169, dans `public/atc-antennes.json`) sont reliées toutes seules à tous les
  aéroports de la carte situés à moins de 150 km. Au-delà de 60 km, on n'entend que les avions en vol.
- **Clic sur un aéroport** : d'abord les **antennes publiques** proches (OpenWebRX, trouvées sur
  receiverbook.de) ; toucher une fréquence ouvre l'antenne dans une **fenêtre du site** (elle reste ouverte
  pendant qu'on regarde les avions, et peut être réduite), réglée dessus si elle est
  déjà sur le bon profil (sinon, choisir le profil indiqué puis retoucher la fréquence). Sinon, page LiveATC et
  carte des récepteurs.
- **Recherche** : la barre du haut trouve aussi un aéroport par code OACI ou IATA, nom ou ville.
- **Fiche d'un avion** : « Écouter l'ATC » ouvre l'aéroport d'arrivée ou de départ s'il est connu,
  sinon le plus proche. L'audio est diffusé **par fréquence**, jamais par avion.
- Le site ne rediffuse, ne relaie et n'enregistre aucun flux. LiveATC interdit l'intégration de ses
  flux sur un autre site : on ouvre donc sa page dans un nouvel onglet.
- L'écoute de ces fréquences est réglementée dans certains pays : renseigne-toi sur les règles du tien.

- **Avion en urgence** : le bouton « Chercher la raison » ouvre une recherche d'actualités avec ses
  numéros de vol, son immatriculation et la date. « Voir sur X » cherche les messages publics récents
  (non vérifiés, connexion à X parfois demandée).

#### Ajouter un aéroport ATC

Ajoute une entrée dans la liste `airports` de **`public/airports-atc.json`**, puis recharge la page :

```json
{"icao": "LFBO", "iata": "TLS", "nom": "Toulouse-Blagnac", "ville": "Toulouse", "pays": "FR",
 "latitude": 43.629, "longitude": 1.364, "couverture": "inconnue", "flux": [
  {"nom": "Tour", "frequence": 118.1, "url": "https://www.liveatc.net/search/?icao=LFBO", "type": "page"}
]}
```

N'oublie pas la virgule entre deux entrées. Les champs à connaître :

| Champ | Valeurs |
|---|---|
| `pays` | code à 2 lettres (`FR`, `US`…) |
| `couverture` | `oui` (flux LiveATC confirmé), `inconnue`, `interdit` (diffusion interdite) |
| `frequence` | en MHz, ou `null` si elle est inconnue |
| `type` | `page` (ouvre un onglet), `direct` (lu dans le site) |

N'utilise `direct` que pour un flux audio (MP3, AAC…) dont le propriétaire **autorise** l'écoute sur
d'autres sites, par exemple ta propre antenne. Son adresse doit être en `https` pour marcher en ligne.

#### Ajouter une antenne publique

Ajoute une ligne dans **`public/atc-antennes.json`**. Les aéroports proches la proposent tout seuls :

```json
{"nom": "Mon antenne", "url": "https://exemple.fr/", "modele": "openwebrx", "lat": 48.85, "lon": 2.35,
 "profils": [["AIR 118-120", 118, 120], ["AIR 120-122", 120, 122]]}
```

- `modele` : `openwebrx`, `websdr` ou `kiwisdr` (chacun se règle différemment par son adresse).
- `profils` : nom du profil dans le menu de l'antenne, fréquence la plus basse et la plus haute (MHz).
- `"fenetre": false` si son propriétaire refuse l'affichage sur un autre site : elle s'ouvre alors
  dans un onglet. En ligne (https), c'est aussi le cas de toutes les antennes en `http`.

Les antennes viennent de l'annuaire receiverbook.de ; leurs bandes ont été lues sur chaque antenne le
12/12/2026. La liste de websdr.org n'est pas utilisée : son auteur interdit de la réutiliser.

## 4. Changer la zone de départ (ou d'autres réglages)

Ouvre le fichier **`public/config.js`** avec un éditeur de texte (TextEdit sur Mac,
Bloc-notes sur Windows) et modifie les nombres :

```js
startLat: 48.85,   // latitude du centre (Paris)
startLon: 2.35,    // longitude du centre (Paris)
startZoom: 9,      // zoom : 3 = continent ... 13 = quartier
refreshSeconds: 6, // mise à jour toutes les 6 s (entre 5 et 10)
defaultUnits: 'metric', // ou 'aero'
theme: 'dark',         // ou 'light' (clair) ou 'auto' (suit l'ordinateur)
colorMode: 'uniform',  // ou 'altitude' (avions colorés selon l'altitude)
```

Exemples : Lyon `45.76 / 4.84`, Marseille `43.30 / 5.37`, Toulouse `43.60 / 1.44`,
Nice `43.70 / 7.27`, Bruxelles `50.85 / 4.35`, Genève `46.20 / 6.14`.

Pour trouver les coordonnées d'un lieu : sur [openstreetmap.org](https://www.openstreetmap.org),
fais un clic droit sur la carte > **Afficher l'adresse** : les deux nombres apparaissent
à gauche. Enregistre le fichier, puis recharge la page (`Cmd + R` ou `F5`).

**L'adresse du site** est **http://radar-avions.localhost**. Les noms en `.localhost` désignent
toujours ton propre ordinateur : rien à installer, et personne d'autre ne peut y accéder.
- Changer le nom : `SITE_NAME=mon-radar node server.js` → http://mon-radar.localhost
- Si le port 80 (celui qui évite le « :8080 » dans l'adresse) est déjà pris par un autre
  programme, le serveur passe tout seul sur http://radar-avions.localhost:8080 et l'écrit
  dans la fenêtre noire. Pour choisir un port précis : `PORT=8090 node server.js`.
- Si tu viens de l'ancienne adresse (localhost:8080), tes réglages (unités, apparence)
  sont à refaire une fois : le navigateur les range par adresse.

## 5. L'utiliser sur ton téléphone

Le serveur n'accepte par défaut que les connexions venant **de ton ordinateur**
(c'est plus sûr). Pour l'ouvrir à ton téléphone **sur le même Wi-Fi** :

```bash
ALLOW_LAN=1 node server.js
```

Puis, sur le téléphone, ouvre `http://ADRESSE-DE-TON-ORDI` (l'adresse se trouve
dans Réglages Système > Wi-Fi > Détails, par exemple `192.168.1.20`).
Limite : le bouton **ma position** (le viseur) ne marchera pas de cette façon, car les navigateurs
n'autorisent la localisation que sur `localhost` ou en `https`.

## 6. Sur iPad (et partout) : la version en ligne

**Le site est déjà en ligne ici : [https://radar-avions.onrender.com](https://radar-avions.onrender.com)**

L'iPad ne peut pas faire tourner `server.js`. On met donc **toute l'application chez un
hébergeur gratuit, Render**, qui la fait tourner à votre place. Elle marche ensuite
sur l'iPad (et le téléphone, et n'importe quel ordinateur), même Mac éteint,
avec **toutes les fonctions** de la version Mac.

Ce qui est déjà prêt dans le projet :
- **l'écran tactile** : boutons plus grands au doigt, bords de l'iPad respectés,
  portrait et paysage ;
- **une vraie icône d'appli** : `manifest.webmanifest` et `icon-*.png` ;
- **un code d'accès** : sans lui, personne d'autre ne peut utiliser votre site, ni
  consommer les requêtes gratuites d'adsb.fi. Il est demandé une seule fois par appareil ;
- **`render.yaml`** : Render y lit tout seul comment lancer l'application.

### Étape 1 : mettre les fichiers sur GitHub (gratuit)
1. Créez un compte sur **github.com**. C'est vous qui le créez.
2. En haut à droite, cliquez sur **+**, puis **New repository**. Nom : `radar-avions`.
   Cochez **Private** et cliquez sur **Create repository**.
3. Sur la page suivante, cliquez sur le lien **uploading an existing file**. Glissez-y
   **tout le contenu** du dossier du projet : le dossier `public`, `server.js`,
   `package.json`, `render.yaml`, `README.md`, etc.
4. Cliquez sur **Commit changes**.

### Étape 2 : mettre l'application en ligne avec Render (gratuit)
1. Allez sur **render.com** et choisissez **Get Started**, puis **GitHub** pour vous
   connecter avec le compte de l'étape 1. Autorisez Render à voir le dépôt `radar-avions`.
2. Cliquez sur **New +**, puis **Blueprint**, et choisissez `radar-avions`.
3. Render demande une valeur pour **ACCESS_CODE** : c'est **votre code d'accès**
   (par exemple une phrase de 3-4 mots). Notez-le.
4. Cliquez sur **Apply**. Au bout de 2 à 3 minutes, Render affiche l'adresse du site,
   du genre `https://radar-avions-xxxx.onrender.com`.

### Étape 3 : l'installer sur l'iPad
1. Ouvrez l'adresse dans **Safari** et entrez votre code d'accès.
2. Touchez le bouton **Partager** (carré avec une flèche), puis
   **Sur l'écran d'accueil**, puis **Ajouter**.
3. L'icône **Radar Avions** apparaît sur l'écran d'accueil. Elle s'ouvre en plein
   écran, comme une vraie appli.

### Limites de l'offre gratuite de Render
- **Mise en veille** : après 15 minutes sans visite, le site s'endort. Il met ensuite une douzaine de secondes à repartir
  (mesuré en décembre 2026), parfois plus. Deux choses cachent cette attente :
  - **`public/sw.js`** : dès la première visite, le navigateur garde la page. La fois suivante, si le serveur ne répond pas en
    une seconde, la page gardée s'affiche, et les avions arrivent au réveil. Aucune position d'avion n'est gardée. Quand le
    serveur répond vite, c'est toujours la dernière version du site qui s'ouvre.
  - **La copie rapide** (`outils/copie-rapide.sh`) : le dossier `public/` est aussi posé chez GitHub Pages, gratuit et jamais
    endormi, sur la branche `gh-pages`. Cette page demande les avions au serveur de Render (`apiBase` dans `config.js`), qui
    n'accepte que cette adresse-là (`COPIES` dans `server.js`). Relance `sh outils/copie-rapide.sh` après chaque mise à jour.
    La copie ne marche pas si un code d'accès est réglé.
- **Historique remis à zéro** à chaque mise en veille ou mise à jour. Le **replay** et
  les traces des avions ne remontent donc qu'au dernier réveil, au lieu de 12 h sur le Mac.
- 750 heures gratuites par mois : assez pour un seul site allumé en permanence.
- Je n'ai **pas pu tester** si adsb.fi accepte les requêtes venant des serveurs de Render.
  Si ce n'est pas le cas, l'application passe toute seule à adsb.lol (voyant en haut à droite).
- La version Mac (`npm start`) continue de fonctionner exactement comme avant.

### Mettre à jour la version en ligne
Après une modification, renvoyez les fichiers changés sur GitHub (**Add file**,
puis **Upload files**). Render remet le site à jour tout seul en 2 à 3 minutes.

### Changer le code d'accès
Sur render.com, ouvrez le service **radar-avions**, puis **Environment**, et modifiez
**ACCESS_CODE**. Chaque appareil devra alors saisir le nouveau code.

## 7. En cas de problème

| Message / symptôme | Que faire |
|---|---|
| 🔌 « Impossible de joindre le serveur local » | La fenêtre du serveur a été fermée : relance-le (étape 2). |
| ⚠️ « Les sources de données gratuites sont saturées » | Surtout sur la version Render : son adresse Internet est partagée avec d'autres sites, et adsb.fi la refuse par moments. Le site réessaie seul au bout de quelques secondes. Sur le Mac, c'est beaucoup plus rare. |
| ⚠️ « Aucune source de données ne répond » | adsb.fi et adsb.lol sont en panne ou ta connexion est coupée. La page réessaie seule. |
| 📡 « Pas de connexion Internet » | Vérifie ton Wi-Fi. La page repart toute seule au retour du réseau. |
| « Radar Avions tourne déjà » | Le site est déjà lancé : la page s'ouvre simplement sur http://radar-avions.localhost. |
| Le Mac demande d'autoriser « node » à recevoir des connexions | Tu peux refuser : le site reste accessible depuis ton ordinateur. Accepte seulement si tu veux l'ouvrir à ton téléphone (ALLOW_LAN=1). |
| « Accès réservé à l'ordinateur… » sur un autre appareil | Normal : le site est privé. Lance `ALLOW_LAN=1 node server.js` pour l'ouvrir au Wi-Fi. |
| `node: command not found` | Node.js n'est pas installé (étape 1), ou il faut fermer/rouvrir le Terminal. |
| « La vue 3D n'a pas pu se charger » | Connexion lente, ou site unpkg.com bloqué (école, entreprise, bloqueur de publicité). L'avion est suivi sur la carte normale ; arrête le suivi et relance-le pour réessayer. |
| La vue 3D est un peu floue | L'appareil est lent : le site dessine moins finement pour rester fluide. Ferme d'autres onglets, ou coupe le relief. |
| La carte reste grise | Les tuiles OpenStreetMap ne se chargent pas : vérifie ta connexion. |

Pour tester le basculement de source, tu peux simuler une panne d'adsb.fi :
`DISABLE_SOURCES=adsbfi node server.js` (la pastille devient orange « adsb.lol (secours) »).

## 8. Les fichiers du projet

```
server.js            le serveur local (relais + affichage de la page)
public/index.html    la structure de la page
public/sw.js         l'ouverture rapide : la page gardée par le navigateur
public/style.css     l'apparence (thème sombre, fiche de vol, téléphone…)
public/app.js        le programme de la carte (avions, panneau, filtres…)
public/config.js     TES RÉGLAGES (zone de départ, fréquence…)
public/airlines.js   les compagnies : préfixe → nom, et préfixe → code pour le logo
public/shapes.js     les silhouettes d'avions et quel type reçoit quelle forme
public/ocean.js      le calcul des positions estimées au-dessus de l'Atlantique
public/iss.js        la station spatiale : calcul de l'orbite, trajectoire, fiche et passages visibles
public/globe.js      la Terre en globe 3D : avions, jour et nuit, station spatiale
public/carnet.js     mon carnet de vols : saisie, trajets, totaux, sauvegarde, image
public/aeroports-carnet.json  aéroports proposés dans le carnet (OurAirports, domaine public)
public/simulateur.js  le simulateur de vol : écran de choix, commandes, pistes, instruments et sons (avec simulateur.css)
public/vol.js        le modèle de vol du simulateur : forces, rotations, moteurs, vent, roues, et les chiffres des 98 avions
public/gouvernes.js  les pièces de l'avion qui bougent au simulateur : volets, ailerons, ailes souples, amortisseurs
public/meteo3d.js    la météo visible du simulateur : nuages, brume, pluie, neige, orage, jour et nuit
public/ville.js       les immeubles, aérogares, arbres et voies d'aéroport du simulateur (OpenFreeMap)
public/ville-atelier.js  leur fabrication, à part, pour ne pas ralentir l'image
public/trafic.js      les vrais avions autour de toi au simulateur
public/sensations.js  la vapeur, les filets, le mur du son, les embruns, la fumée des pneus et les grains de feu et de fumée
public/porteavions.js  le porte-avions du simulateur : navire, catapulte et câbles d'arrêt
public/altiport.js   l'altiport de Megève : piste, chalet, hangars, télésiège
public/defis.js      les douze défis du simulateur, leurs trois niveaux et leurs étoiles
public/duel.js       le duel aérien du simulateur : le pilote adverse, ses trois niveaux, le viseur et les touches
public/patrouille.js  la patrouille du simulateur : trajet du meneur, figures, place de chacun et score
public/patrouille3d.js  la patrouille en 3D : les sept équipiers, leurs fumées et l'anneau de ta place
public/pannes.js     les pannes et les oiseaux du simulateur : ce qui arrive, quoi faire, et ce qu'on en voit
public/chocs.js      la physique d'un accident au simulateur : ce qui s'écrase, ce qui casse, ce qui glisse, ce qui flotte
public/accident.js   l'accident à l'écran : le modèle 3D coupé en morceaux, la tôle froissée, le feu, l'eau et la caméra
public/pistes.json   les pistes du simulateur (OurAirports, domaine public)
public/flotte.js     la liste des avions du hangar et du simulateur
public/aircraft-types.js  caractéristiques typiques des modèles et pays des immatriculations
public/airports.json    les grands aéroports du monde (OurAirports, domaine public)
public/airports-atc.json   les aéroports à écouter (ATC) : fréquences et liens, à compléter librement
public/atc-antennes.json   les antennes radio publiques qui captent les avions
public/atc.js        l'écoute du contrôle aérien : calque, lecteur, choix de l'aéroport
public/suivi3d.js    la vue 3D du bouton « Suivre cet avion »
public/avions3d.js   ce que cette vue et le hangar ont en commun : modèles, moteurs, places à l'intérieur
public/hangar.html   le hangar 3D (avec hangar.js et hangar.css)
public/livrees.js    la peinture des avions en 3D : une livrée par compagnie
public/chasse.js     la peinture des avions de combat : camouflages, cocardes, lignes de tôles
public/speciales.js  les livrées spéciales : de vrais avions décorés, reconnus à leur immatriculation
public/cockpit.js    le cockpit en 3D : écrans, cadrans, soleil, ombres et reflets
public/cabine.js     la cabine des passagers en 3D, vue du hublot
public/trainee.js    la traînée blanche des moteurs en 3D
public/modeles/      les avions et les cockpits en 3D (glTF, libres de droits)
outils/modeles3d.mjs   le programme qui fabrique ces avions en 3D (avec formes.mjs, ligne.mjs, jets.mjs, reacteurs.mjs et trains.mjs)
outils/chasseurs.mjs   celui des avions de combat (avec chasse/, sculpture.mjs, pieces.mjs et atelier.mjs)
outils/cabines3d.mjs   le programme qui fabrique les cockpits (avec atelier-cabine.mjs)
outils/copie-rapide.sh  la copie de la page chez GitHub Pages, qui ne s'endort jamais
public/manifest.webmanifest + icon-*.png   l'icône et le nom de l'appli sur l'écran d'accueil (iPad)
render.yaml          la recette pour l'hébergeur gratuit Render (version en ligne)
```

## 9. À propos des données

- **ADS-B** : les avions émettent eux-mêmes leur position ; des bénévoles la captent avec
  des antennes et la partagent (adsb.fi, adsb.lol). Certains avions n'apparaissent pas
  (pas d'ADS-B, zone mal couverte, ou propriétaire qui demande l'anonymat).
- **Routes (départ → arrivée)** : l'ADS-B ne les donne pas. Elles viennent d'adsbdb.com,
  une base communautaire qui associe un numéro de vol à sa route *habituelle*. Elle peut
  être fausse ou périmée : l'application affiche un avertissement quand la position de
  l'avion ne colle pas avec la route.
- **Compagnie** : déduite des 3 premières lettres de l'indicatif (`AFR` → Air France)
  grâce à `public/airlines.js`, ou donnée par adsbdb.com quand la route est connue.

Données ADS-B : adsb.fi (API ouverte, usage personnel, 1 requête/s max) et adsb.lol (ODbL). Carte : © contributeurs
OpenStreetMap (ODbL). Relief de la vue 3D : Mapterhorn.
