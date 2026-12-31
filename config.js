// =====================================================================
//  RÉGLAGES — tu peux modifier ce fichier sans rien casser.
//  Après une modification : enregistre, puis recharge la page (Cmd + R).
// =====================================================================
window.RADAR_CONFIG = {
  // Point de départ de la carte (ici : Paris).
  // Astuce : sur openstreetmap.org, clic droit > « Afficher l'adresse »
  // pour connaître la latitude et la longitude d'un lieu.
  startLat: 48.85,
  startLon: 2.35,

  // Niveau de zoom au démarrage (de 3 = continent à 13 = quartier).
  startZoom: 9,

  // Fréquence de mise à jour, en secondes (entre 5 et 10).
  refreshSeconds: 6,

  // Unités au premier lancement : 'metric' (m, km/h) ou 'aero' (ft, nœuds).
  defaultUnits: 'metric',

  // Apparence au premier lancement : 'dark' (sombre), 'light' (clair)
  // ou 'auto' (suit le réglage clair / sombre de l'ordinateur ou du téléphone).
  theme: 'dark',

  // Fond de carte au premier lancement : 'osmfr' (plan en français), 'esri-dark' (gris foncé),
  // 'esri-light' (gris clair), 'satellite', 'ign' (plan IGN), 'hot' (humanitaire), 'topo' (relief).
  basemap: 'osmfr',

  // Couleur des avions : 'uniform' (jaunes) ou 'altitude' (selon l'altitude).
  colorMode: 'uniform',

  // Adresse du serveur relais. Vide quand la page et le serveur sont au même endroit (node server.js, Render).
  // La copie rapide de la page chez GitHub (outils/copie-rapide.sh) n'a pas de serveur : elle demande les avions à Render.
  apiBase: /\.github\.io$/.test(location.hostname) ? 'https://radar-avions.onrender.com' : '',

  // Adresse publique du site : c'est elle que « Partager » met dans les liens quand tu
  // utilises la version de ton ordinateur, que les autres ne peuvent pas ouvrir.
  siteUrl: 'https://radar-avions.onrender.com',
};
