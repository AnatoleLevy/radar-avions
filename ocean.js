// =====================================================================
//  Positions estimées au-dessus de l'Atlantique
//  Aucune antenne gratuite ne capte les avions en plein océan. On prolonge donc
//  leur route à partir de leur dernière position reçue, à leur dernière vitesse,
//  vers leur destination habituelle si elle est connue, sinon tout droit.
//  Ce fichier sert à la fois au serveur (server.js) et à la page (app.js).
// =====================================================================
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.OCEAN = fabrique();
})(this, () => {
  const RAD = Math.PI / 180;
  const TERRE_NM = 3440.065; // rayon de la Terre, en milles nautiques
  const MONTRE_KM = 250;     // plus près d'une antenne, l'avion serait capté : on ne l'estime pas
  const SILENCE_S = 150;     // durée sans nouvelle avant de passer à l'estimation
  const MAX_H = 9;           // au-delà, l'avion est oublié
  const CAP_GARDE_H = 0.25;  // il garde le dernier cap reçu pendant un quart d'heure, avant de viser sa destination
  const MAX_TOUT_DROIT_H = 3; // sans destination connue, l'estimation devient vite fausse

  // Contour approximatif de l'Atlantique [lat, lon], du Groenland au sud, puis retour par l'Europe
  const CONTOUR = [[65, -39], [59.5, -43], [61, -50], [64, -55], [60, -62], [53, -55], [47, -52.5], [43.5, -65], [41, -70], [35, -75.5],
    [30, -81], [25, -80], [18.5, -64], [13, -59.5], [10.5, -61], [5, -52], [0, -48], [-5, -35], [-8, -34.8], [-23, -41], [-35, -54],
    [-35, 18], [-17, 11.5], [-5, 12], [4, 8], [4.5, -8], [9, -13.5], [15, -17.5], [21, -17], [28, -12.5], [33, -8.5], [37, -9], [43.3, -9.3],
    [48.5, -5.5], [50, -5.5], [51.5, -10], [54.3, -10], [55.5, -7.5], [58, -7], [62, -7], [64, -14], [63.4, -19],
    [64, -22.5], [65.5, -24.5], [66, -30]];
  // Aéroports sans antenne gratuite à proximité (vérifié le 22/12/2026) : Groenland, Açores, Bermudes, Cap-Vert
  const SANS_ANTENNE = /^(BG|GV|LPPD|TXKF)/;

  function dansOcean(lat, lon) {
    let dedans = false;
    for (let i = 0, j = CONTOUR.length - 1; i < CONTOUR.length; j = i++) {
      const [a, b] = CONTOUR[i], [c, d] = CONTOUR[j];
      if ((a > lat) !== (c > lat) && lon < ((d - b) * (lat - a)) / (c - a) + b) dedans = !dedans;
    }
    return dedans;
  }

  // Distance (NM) et cap de départ (°) du plus court chemin entre deux points
  function chemin(la1, lo1, la2, lo2) {
    const a = la1 * RAD, b = la2 * RAD, d = (lo2 - lo1) * RAD;
    const h = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(d / 2) ** 2;
    const cap = Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d));
    return { nm: 2 * TERRE_NM * Math.asin(Math.min(1, Math.sqrt(h))), cap: (cap / RAD + 360) % 360 };
  }
  // Point atteint en avançant de nm milles depuis (lat, lon), avec ce cap au départ
  function avance(lat, lon, cap, nm) {
    const a = lat * RAD, c = cap * RAD, r = nm / TERRE_NM;
    const b = Math.asin(Math.sin(a) * Math.cos(r) + Math.cos(a) * Math.sin(r) * Math.cos(c));
    const o = lon * RAD + Math.atan2(Math.sin(c) * Math.sin(r) * Math.cos(a), Math.cos(r) - Math.sin(a) * Math.sin(b));
    return [b / RAD, ((o / RAD + 540) % 360) - 180];
  }
  const ecart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  // Aéroports qui comptent pour savoir si un avion serait capté : [[lat, lon], …]
  const antennes = (aeroports) => aeroports.filter((a) => !SANS_ANTENNE.test(a[0])).map((a) => [a[5], a[6]]);
  function antenneKm(liste, lat, lon) {
    const k = Math.cos(lat * RAD);
    let m = Infinity;
    for (const [la, lo] of liste) {
      const dy = la - lat, dx = (((lo - lon + 540) % 360) - 180) * k, d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    return Math.sqrt(m) * 111.2;
  }

  // La route trouvée correspond-elle à ce que fait l'avion ? (une route périmée enverrait l'avion n'importe où)
  function routeCredible(v, orig, dest) {
    const total = chemin(orig.lat, orig.lon, dest.lat, dest.lon).nm;
    const fait = chemin(orig.lat, orig.lon, v.lat, v.lon).nm, reste = chemin(v.lat, v.lon, dest.lat, dest.lon);
    return fait + reste.nm < total * 1.2 + 150 && ecart(reste.cap, v.track) < 60;
  }

  // Vitesse sol habituelle en croisière (nœuds). Entre 30° et 65° nord, le vent d'altitude souffle vers l'est :
  // on vole plus vite dans ce sens. Mesuré sur de vraies traversées du 22/12/2026 (environ 435 nœuds vers l'ouest).
  function vitesseHabituelle(lat, cap) {
    const vent = lat > 30 && lat < 65 ? 50 : 15;
    return 485 + vent * Math.sin(cap * RAD);
  }
  // Distance parcourue en h heures : la vitesse mesurée compte surtout au début, puis on glisse vers l'habituelle
  function parcouru(v, h) {
    const u = vitesseHabituelle(v.lat, v.track), croisiere = v.gs > 330 && v.gs < 660 && !v.monte;
    return u * h + (croisiere ? (v.gs - u) * (1 - Math.exp(-h)) : 0);
  }

  // Position estimée à l'instant t (ms). v : { lat, lon, gs (nœuds), track (°), monte (en montée ou en
  // descente), at (ms), dest: { lat, lon } | null }
  // Renvoie null si l'avion devrait être arrivé, ou si l'estimation n'a plus de sens.
  function estime(v, t) {
    const h = Math.max(0, t - v.at) / 3600000;
    if (h > (v.dest ? MAX_H : MAX_TOUT_DROIT_H)) return null;
    const nm = parcouru(v, h);
    let la = v.lat, lo = v.lon, cap = v.track, reste = nm;
    if (v.dest) {
      // Il garde d'abord le cap reçu, puis se dirige vers sa destination
      const droit = Math.min(nm, parcouru(v, CAP_GARDE_H));
      [la, lo] = avance(v.lat, v.lon, v.track, droit);
      reste = nm - droit;
      const c = chemin(la, lo, v.dest.lat, v.dest.lon);
      if (reste >= c.nm) return null;
      if (reste > 0) cap = c.cap;
    }
    const [lat, lon] = avance(la, lo, cap, reste), [la2, lo2] = avance(la, lo, cap, reste + 5);
    return { lat, lon, cap: chemin(lat, lon, la2, lo2).cap, nm };
  }

  return { MONTRE_KM, SILENCE_S, MAX_H, dansOcean, chemin, avance, antennes, antenneKm, routeCredible, estime };
});
