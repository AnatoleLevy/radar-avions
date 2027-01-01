// =====================================================================
//  Modèle de vol du simulateur (simulateur.js) : aucune image ici, seulement les calculs
//
//  L'avion est un vrai solide : il a une masse, une inertie, et il tourne autour de son centre de gravité.
//  120 fois par seconde, on additionne tout ce qui le pousse et tout ce qui le fait tourner :
//   - l'aile, calculée par tranches de gauche et de droite : chacune a son angle et sa vitesse. C'est ce qui
//     freine le roulis, et ce qui fait partir une aile avant l'autre au décrochage ;
//   - l'empennage, la dérive et les gouvernes, qui bougent à vitesse limitée comme de vrais vérins ;
//   - les moteurs, lents à accélérer, plus faibles en altitude, et qui cabrent l'avion quand ils sont sous l'aile ;
//   - l'air : vent, rafales, turbulences, effet de sol, choc de l'air près de la vitesse du son ;
//   - les trois appuis du train : ressort, amortisseur, adhérence des pneus, freins, roue avant qui tourne.
//  L'avion ne « suit » donc pas les touches : les touches bougent les gouvernes, et l'avion réagit.
//
//  Contrôle total (v.libre) : les flèches commandent des vitesses de rotation, sans aucune limite d'inclinaison ni de pente.
//  Manche lâché, l'avion garde sa position, même sur le dos. Voir « franc ». Avec l'aide, le décollage et l'arrivée sur la
//  piste, train sorti, restent guidés.
//
//  Sinon, trois façons de piloter (v.aide et a.fbw) :
//   - avec l'aide : un pilote automatique tient les gouvernes, limite l'inclinaison et arrondit à l'atterrissage ;
//   - sans l'aide, avion à commandes électriques (Airbus, 777, 787, chasseurs récents) : l'ordinateur de bord
//     garde l'inclinaison et la pente, et protège du décrochage, comme sur le vrai ;
//   - sans l'aide, avion classique (737, ATR, Cessna…) : les touches bougent directement les gouvernes. Il faut
//     régler le compensateur (v.compense) et, sur les petits avions, se servir du palonnier (v.sp).
//
//  Masses, surfaces, poussées et vitesses : chiffres publics des constructeurs, arrondis. Le reste (stabilité,
//  amortissement) vient d'ordres de grandeur connus par famille d'avions. C'est fait pour ressentir et comprendre,
//  pas pour apprendre à piloter un vrai avion. Pas de carburant qui baisse, pas de givre.
//
//  Pannes (pannes.js les déclenche, ici on en calcule l'effet), dans v.ko :
//   - moteurs : ce qu'il reste de chaque moteur, de 0 à 1. Un moteur mort d'un côté, et l'autre fait tourner le nez ;
//   - hydrau : force et vitesse des gouvernes, des freins et des volets ; volets, train : bloqués là où ils sont ;
//   - secours : le train descend par son seul poids ; pneu : 1 à gauche, 2 à droite ; vibre : moteur abîmé qui secoue l'avion.
//
//  axe : { cap, cote }, donné par simulateur.js quand l'avion est presque aligné avec la piste visée ; cote en
//  mètres à droite de l'axe. Avec l'aide, l'avion y reste tout seul quand on lâche le manche.
//
//  Repère : x et y sur la carte (voir monde.bouge), z en mètres au-dessus de la mer. Vecteurs [est, nord, haut].
//  v.ax = [avant, droite, haut] : les trois axes de l'avion. Rotations w = [roulis à droite, nez qui monte, nez à droite].
// =====================================================================
'use strict';

globalThis.VOL = (function () {
  const G = 9.80665, KT = 0.514444, FT = 0.3048, RAD = Math.PI / 180, RHO = 1.225;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ajoute = (a, k, b) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const norme = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const entre = (T, k) => { const i = clamp(Math.floor(k), 0, T.length - 2); return lerp(T[i], T[i + 1], k - i); };
  const ecart = (de, a) => ((((a - de) % 360) + 540) % 360) - 180;
  const hasard = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.732; // moyenne 0, écart type 1

  // Densité de l'air par rapport au niveau de la mer (atmosphère standard)
  const densite = (z) => (z < 11000 ? Math.pow(1 - 2.25577e-5 * Math.max(z, -500), 4.2559) : 0.2971 * Math.exp(-(z - 11000) / 6341.6));
  const son = (z) => Math.sqrt(401.87 * Math.max(216.65, 288.15 - 0.0065 * z)); // vitesse du son, m/s

  // ---------------------------------------------------------------------
  // Familles d'avions
  //  Aile : vrille (bout de l'aile moins incliné que l'emplanture, en radians : il décroche en dernier), reste (part de la portance gardée une fois décroché), fleche (degrés), kcl (portance par rapport à une aile seule), aa (angle de l'aile en approche), a00 (angle sans portance,
  //   volets rentrés), kv (vitesse d'approche / vitesse de décrochage), dec (vitesses de décrochage par cran de volets, par rapport
  //   au dernier), ld (finesse : mètres parcourus pour un mètre perdu), e (rendement), tv et tt (traînée des volets et du train)
  //  Rotations : ri (rayons d'inertie), cma cmq cme (tangage : stabilité, amortissement, gouverne), clb clp cld (roulis : effet du
  //   dérapage, amortissement, ailerons), cnb cnr cna cnd (lacet : girouette, amortissement, lacet inverse, gouverne), cyb (poussée de côté)
  //   bras : longueur de l'avion par rapport à son aile ; un avion allongé a une queue plus loin, donc des gouvernes plus fortes
  //  Moteurs : zt (sous l'aile : ils cabrent l'avion ; en part de la longueur), monte en régime en « spool » secondes
  //  Pilotage : kq et kp (vivacité), roulis et tangage (degrés par seconde), ar (l'élan du roulis : degrés par seconde gagnés chaque seconde),
  //   bank, monte, pique (limites de l'aide), g (charge maximale), gv (avion de combat : charge du virage quand on garde seulement la flèche),
  //   colle (avion de combat : freinage de l'aile à grand angle, de 0 à 1)
  //  Sol : avant (part du poids sur la roue avant), am (enfoncement des amortisseurs à l'arrêt, m), frein, queue (angle où la queue touche), aero (aérofreins)
  // ---------------------------------------------------------------------
  const FAMILLES = {
    ligne: { reste: 0.7, vrille: 0.05, bras: 9.2, fleche: 25, kcl: 1.12, aa: 5.2, a00: -2.6, kv: 1.23, dec: [1.33, 1.12, 1], ld: 17.5, e: 0.8, tv: [0, 0.018, 0.055], tt: 0.02, ri: [0.25, 0.4, 0.48], cma: -1.1, cmq: -24, cme: 0.62, clb: -0.13, clp: -0.45, cld: 0.045,
      cnb: 0.13, cnr: -0.22, cna: -0.012, cnd: 0.05, cyb: -0.8, zt: 0.045, spool: 5.5, kq: 3.2, kp: 3.2, roulis: 15, ar: 13, tangage: 4.5, bank: 30, monte: 17, pique: -10, g: 2.5, avant: 0.085, am: 0.28, frein: 0.3, queue: 11.5, vmax: 345, mach: 0.82, aero: 1 },
    gros: { reste: 0.7, vrille: 0.05, bras: 9.3, fleche: 32, kcl: 1.14, aa: 6, a00: -2.6, kv: 1.23, dec: [1.33, 1.12, 1], ld: 18.5, e: 0.82, tv: [0, 0.018, 0.055], tt: 0.02, ri: [0.28, 0.37, 0.47], cma: -1.15, cmq: -22, cme: 0.62, clb: -0.17, clp: -0.42, cld: 0.043,
      cnb: 0.14, cnr: -0.25, cna: -0.008, cnd: 0.05, cyb: -0.85, zt: 0.04, spool: 7, kq: 2.4, kp: 2.4, roulis: 12, ar: 8.5, tangage: 3.6, bank: 28, monte: 15, pique: -9, g: 2.5, avant: 0.075, am: 0.4, frein: 0.29, queue: 11, vmax: 350, mach: 0.87, aero: 1 },
    turbo: { reste: 0.68, vrille: 0.05, bras: 10.6, fleche: 3, kcl: 1.08, aa: 2.6, a00: -3.2, kv: 1.27, dec: [1.24, 1.1, 1], ld: 15.5, e: 0.8, tv: [0, 0.016, 0.055], tt: 0.022, ri: [0.24, 0.4, 0.46], cma: -1.2, cmq: -26, cme: 0.72, clb: -0.08, clp: -0.52, cld: 0.06,
      cnb: 0.12, cnr: -0.2, cna: -0.02, cnd: 0.06, cyb: -0.7, zt: 0, spool: 1.4, kq: 3.6, kp: 3.4, roulis: 20, ar: 22, tangage: 5, bank: 30, monte: 14, pique: -10, g: 2.5, avant: 0.09, am: 0.16, frein: 0.27, queue: 10, vmax: 250, mach: 0.55, wn: 0.0155, eta: 0.83, aero: 0 },
    affaires: { reste: 0.62, vrille: 0.05, bras: 8, fleche: 27, kcl: 1.12, aa: 4.6, a00: -1.8, kv: 1.27, dec: [1.25, 1.1, 1], ld: 17, e: 0.8, tv: [0, 0.016, 0.05], tt: 0.02, ri: [0.27, 0.36, 0.44], cma: -0.95, cmq: -20, cme: 0.6, clb: -0.13, clp: -0.44, cld: 0.055,
      cnb: 0.13, cnr: -0.2, cna: -0.012, cnd: 0.055, cyb: -0.75, zt: -0.018, spool: 4, kq: 4, kp: 4, roulis: 28, ar: 34, tangage: 5.5, bank: 35, monte: 20, pique: -12, g: 2.8, avant: 0.09, am: 0.14, frein: 0.3, queue: 12, vmax: 330, mach: 0.85, aero: 1 },
    leger: { reste: 0.82, vrille: 0.075, bras: 4.9, fleche: 0, kcl: 1.02, aa: 3.6, a00: -4, kv: 1.3, dec: [1.13, 1.05, 1], ld: 10.5, e: 0.76, tv: [0, 0.012, 0.055], tt: 0.012, ri: [0.2, 0.31, 0.32], cma: -0.65, cmq: -19, cme: 0.46, clb: -0.09, clp: -0.48, cld: 0.055,
      cnb: 0.06, cnr: -0.1, cna: -0.035, cnd: 0.026, cyb: -0.45, zt: 0, spool: 0.6, kq: 5, kp: 4.6, roulis: 45, ar: 85, tangage: 9, bank: 40, monte: 11, pique: -15, g: 3.8, avant: 0.17, am: 0.09, frein: 0.2, queue: 12, vmax: 160, mach: 0.4, wn: 0.0168, eta: 0.78, mono: 1, aero: 0 },
    rapide: { reste: 0.74, vrille: 0.065, bras: 6.9, fleche: 2, kcl: 1.05, aa: 3.6, a00: -3, kv: 1.3, dec: [1.2, 1.07, 1], ld: 13, e: 0.78, tv: [0, 0.014, 0.055], tt: 0.018, ri: [0.22, 0.34, 0.38], cma: -0.9, cmq: -22, cme: 0.55, clb: -0.09, clp: -0.5, cld: 0.055,
      cnb: 0.09, cnr: -0.14, cna: -0.025, cnd: 0.04, cyb: -0.55, zt: 0, spool: 1.2, kq: 4.2, kp: 4, roulis: 36, ar: 55, tangage: 7, bank: 40, monte: 13, pique: -14, g: 3.3, avant: 0.12, am: 0.11, frein: 0.27, queue: 12, vmax: 250, mach: 0.5, wn: 0.0155, eta: 0.82, aero: 0 },
    chasse: { reste: 0.7, vrille: 0.01, bras: 3.8, fleche: 45, kcl: 1.2, aa: 11.5, a00: -1, kv: 1.27, dec: [1.1, 1.04, 1], ld: 9.5, e: 0.8, tv: [0, 0.015, 0.03], tt: 0.025, ri: [0.26, 0.38, 0.5], cma: -0.15, cmq: -8, cme: 0.42, clb: -0.09, clp: -0.3, cld: 0.05,
      cnb: 0.18, cnr: -0.35, cna: -0.004, cnd: 0.05, cyb: -0.9, zt: 0, spool: 3, colle: 0.45, kq: 7, kp: 12, roulis: 220, ar: 760, gv: 5.6, tangage: 22, bank: 45, monte: 50, pique: -40, g: 9, avant: 0.1, am: 0.16, frein: 0.32, queue: 14, vmax: 750, mach: 1.8, fbw: 1, aero: 1 },
    ecole: { reste: 0.62, vrille: 0.03, bras: 5.4, fleche: 20, kcl: 1.12, aa: 7, a00: -1.5, kv: 1.25, dec: [1.2, 1.08, 1], ld: 11, e: 0.8, tv: [0, 0.018, 0.05], tt: 0.022, ri: [0.24, 0.36, 0.45], cma: -0.5, cmq: -12, cme: 0.5, clb: -0.1, clp: -0.36, cld: 0.052,
      cnb: 0.14, cnr: -0.25, cna: -0.008, cnd: 0.05, cyb: -0.8, zt: 0, spool: 3, colle: 0.45, kq: 6, kp: 10, roulis: 130, ar: 420, gv: 4.2, tangage: 14, bank: 45, monte: 22, pique: -30, g: 7, avant: 0.1, am: 0.13, frein: 0.3, queue: 13, vmax: 480, mach: 0.85, aero: 1 },
  };
  // Pour chaque modèle 3D : famille ; longueur, envergure, hauteur du centre au-dessus des roues, place des roues avant et des roues
  // principales devant le centre, demi-voie du train (mesurées sur le modèle, m) ; surface de l'aile (m²) ; masses habituelles à l'atterrissage
  // et au décollage (t) ; nombre de moteurs et poussée de chacun (kN), ou puissance (kW) pour une hélice ; vitesse d'approche (nœuds) ;
  // réglages propres. fbw : commandes électriques ; pc : poussée avec postcombustion ; mono : une seule hélice, qui tire l'avion à gauche
  const AVIONS = {
    // Avions de ligne à un couloir
    a221: ['ligne', 35.0, 35.1, 3.3, 11.9, -1.2, 3.4, 112.3, 48, 55, 2, 104, 130, { fbw: 1 }],
    a220: ['ligne', 38.7, 35.1, 3.3, 14.0, -1.2, 3.4, 112.3, 53, 62, 2, 104, 135, { fbw: 1 }],
    a319: ['ligne', 33.8, 34.1, 3.56, 9.9, -1.1, 3.84, 122.6, 56, 64, 2, 105, 130, { fbw: 1 }],
    narrow: ['ligne', 37.6, 34.1, 3.56, 11.5, -1.1, 3.84, 122.6, 61, 71, 2, 118, 137, { fbw: 1 }],
    a321: ['ligne', 44.5, 34.1, 3.56, 15.8, -1.1, 3.84, 122.6, 72, 84, 2, 142, 142, { fbw: 1 }],
    a19n: ['ligne', 33.8, 35.8, 3.56, 9.9, -1.1, 3.84, 122.6, 57, 66, 2, 110, 130, { fbw: 1, ld: 18.5 }],
    a20n: ['ligne', 37.6, 35.8, 3.56, 11.5, -1.1, 3.84, 122.6, 63, 73, 2, 121, 137, { fbw: 1, ld: 18.5 }],
    a21n: ['ligne', 44.5, 35.8, 3.56, 15.8, -1.1, 3.84, 122.6, 74, 87, 2, 147, 142, { fbw: 1, ld: 18.5 }],
    b733: ['ligne', 33.4, 28.9, 2.89, 11.1, -1.35, 2.74, 91, 48, 56, 2, 98, 138, { ld: 16 }],
    b737: ['ligne', 33.7, 35.8, 3.13, 11.1, -1.55, 3.0, 124.6, 54, 62, 2, 107, 132],
    b738: ['ligne', 39.5, 35.8, 3.13, 14.1, -1.55, 3.0, 124.6, 62, 71, 2, 117, 144],
    b739: ['ligne', 42.1, 35.8, 3.13, 15.6, -1.55, 3.0, 124.6, 66, 76, 2, 121, 147],
    b37m: ['ligne', 33.7, 35.8, 3.13, 11.1, -1.55, 3.0, 127, 58, 68, 2, 119, 134, { ld: 18.3 }],
    b38m: ['ligne', 39.5, 35.8, 3.13, 14.1, -1.55, 3.0, 127, 65, 75, 2, 125, 144, { ld: 18.3 }],
    b39m: ['ligne', 42.1, 35.8, 3.13, 15.6, -1.55, 3.0, 127, 69, 80, 2, 125, 149, { ld: 18.3 }],
    b752: ['ligne', 47.3, 41.1, 4.18, 15.7, -2.6, 3.67, 181.3, 86, 100, 2, 180, 137, { mach: 0.86 }],
    md80: ['ligne', 45.1, 32.9, 2.95, 21, -1, 2.49, 112.3, 56, 65, 2, 93, 138, { zt: -0.012, ld: 17.5 }],
    e145: ['ligne', 29.9, 20.0, 2.55, 13.0, -1.3, 2.1, 51.2, 18.5, 21, 2, 33, 130, { zt: -0.012, mach: 0.78, vmax: 320, ld: 17.5 }],
    e170: ['ligne', 31.7, 28.6, 3.1, 10.1, -1.3, 2.7, 72.7, 31, 35, 2, 61, 126, { vmax: 320 }],
    e190: ['ligne', 36.2, 28.7, 3.1, 12.3, -1.6, 3.03, 92.5, 41, 47, 2, 82, 130, { vmax: 320 }],
    e295: ['ligne', 41.5, 35.1, 3.41, 15.0, -1.07, 3.06, 103, 50, 57, 2, 102, 130, { vmax: 320, fbw: 1, ld: 18.5 }],
    crj2: ['ligne', 26.8, 21.2, 2.12, 10.8, -0.45, 1.73, 48.4, 20.5, 23, 2, 38.8, 140, { zt: -0.012, aa: 2.8, mach: 0.85, ld: 16 }],
    rearjet: ['ligne', 36.1, 24.9, 2.52, 16.4, -0.9, 1.98, 70.6, 32, 36, 2, 62, 141, { zt: -0.012, aa: 3.2, mach: 0.85, ld: 16 }],
    b146: ['ligne', 28.6, 26.3, 2.58, 11.0, -0.12, 2.41, 77.3, 36, 41, 4, 31, 120, { vmax: 300, mach: 0.73, fleche: 15, ld: 16.5 }],
    // Gros porteurs
    a332: ['gros', 58.4, 60.3, 4.96, 20.1, -2.22, 5.41, 361.6, 170, 215, 2, 310, 137, { fbw: 1, mach: 0.86 }],
    wide: ['gros', 63.7, 60.3, 4.96, 23.3, -2.22, 5.41, 361.6, 178, 220, 2, 310, 138, { fbw: 1, mach: 0.86 }],
    a339: ['gros', 63.7, 64, 4.96, 23.3, -2.22, 5.41, 372, 180, 235, 2, 320, 138, { fbw: 1, mach: 0.86, ld: 19.5 }],
    quad4: ['gros', 63.7, 60.3, 4.96, 23.3, -2.22, 5.41, 361.6, 180, 250, 4, 151, 140, { fbw: 1, mach: 0.86, monte: 12 }],
    a346: ['gros', 75.4, 63.5, 4.96, 29.7, -3.47, 5.41, 437, 250, 350, 4, 249, 150, { fbw: 1, mach: 0.86 }],
    a350: ['gros', 66.8, 64.8, 5, 27.4, -1.33, 5.52, 442, 200, 255, 2, 374, 140, { fbw: 1, mach: 0.89, ld: 20 }],
    a35k: ['gros', 73.8, 64.8, 5, 31.2, -1.33, 5.52, 464, 230, 290, 2, 431, 147, { fbw: 1, mach: 0.89, ld: 20 }],
    jumbo4: ['gros', 72.7, 79.8, 6.5, 28.0, -2.84, 6.15, 845, 380, 520, 4, 311, 138, { fbw: 1, mach: 0.89, ld: 19.5 }],
    b747: ['gros', 70.7, 64.4, 5.55, 23.6, -2.04, 5.4, 525, 255, 350, 4, 276, 153, { mach: 0.92, fleche: 37, ld: 17 }],
    b748: ['gros', 76.2, 68.4, 5.75, 27.7, -2.04, 5.4, 554, 300, 400, 4, 296, 155, { mach: 0.9, fleche: 37 }],
    b763: ['gros', 55.1, 50.9, 4.3, 20.6, -2.23, 4.66, 283.3, 130, 165, 2, 270, 142, { mach: 0.86 }],
    b772: ['gros', 63.7, 60.9, 5.34, 23.2, -2.75, 5.54, 427.8, 200, 270, 2, 410, 138, { fbw: 1, mach: 0.89 }],
    b77l: ['gros', 63.7, 64.8, 5.34, 23.2, -2.75, 5.54, 436.8, 215, 320, 2, 489, 145, { fbw: 1, mach: 0.89 }],
    b777: ['gros', 73.9, 64.8, 5.34, 28.5, -2.75, 5.54, 436.8, 240, 320, 2, 513, 149, { fbw: 1, mach: 0.89 }],
    b788: ['gros', 56.7, 60.1, 4.63, 21.4, -1.4, 4.97, 360, 165, 210, 2, 285, 144, { fbw: 1, mach: 0.9, ld: 20 }],
    b789: ['gros', 62.8, 60.1, 4.63, 24.4, -1.4, 4.97, 360, 185, 235, 2, 320, 148, { fbw: 1, mach: 0.9, ld: 20 }],
    b78x: ['gros', 68.3, 60.1, 4.63, 27.5, -1.4, 4.97, 360, 200, 245, 2, 340, 152, { fbw: 1, mach: 0.9, ld: 20 }],
    tri: ['gros', 61.7, 51.7, 4.96, 20.2, -4.2, 4.56, 338.9, 195, 250, 3, 274, 155, { mach: 0.87, fleche: 35, ld: 17 }],
    // Militaires lourds
    b707: ['gros', 46.6, 45.2, 3.75, 16.8, -1.4, 3.41, 283, 105, 135, 4, 107, 135, { mach: 0.84, ld: 17 }],
    kc135: ['gros', 41.5, 39.9, 3.75, 14.4, 0.45, 3.41, 226, 85, 125, 4, 96, 135, { mach: 0.85, ld: 17 }],
    e3: ['gros', 46.6, 44.4, 3.75, 16.8, -1.4, 3.41, 283, 110, 140, 4, 96, 135, { mach: 0.8, ld: 16 }],
    cargo4: ['gros', 53, 51.8, 4.45, 20.6, 1.9, 3.93, 353, 180, 225, 4, 180, 125, { fbw: 1, mach: 0.82, ld: 16.5, aa: 4 }],
    b52: ['gros', 48.5, 56.4, 3.8, 9.1, -6.7, 4.3, 370, 120, 180, 8, 76, 135, { mach: 0.84, ld: 20, aa: 1.5, a00: -6, avant: 0.42, roulis: 10 }],
    b1: ['gros', 44.8, 41.8, 4.2, 16.3, -0.1, 2.06, 181, 120, 170, 4, 77, 155, { mach: 1.2, vmax: 560, pc: 136, g: 3, roulis: 30, ar: 20, bank: 45, ld: 15, chaud: 1 }],
    b2: ['gros', 21, 52.4, 2.95, 8.6, -0.4, 4.39, 478, 110, 145, 4, 77, 130, { fbw: 1, mach: 0.85, ld: 23, cyb: -0.15 }],
    // Hélices
    at45: ['turbo', 22.7, 24.6, 2.3, 8.6, -0.13, 1.98, 54.5, 17, 18, 2, 1600, 105],
    turboprop: ['turbo', 27.2, 27.1, 2.3, 10.6, -0.13, 1.98, 61, 20.5, 22, 2, 1950, 113],
    dh8d: ['turbo', 32.8, 28.4, 2.52, 13.7, -0.15, 3.96, 63.1, 26, 28.5, 2, 3780, 122, { vmax: 285, mach: 0.6 }],
    a400: ['turbo', 45.1, 42.4, 4.65, 14.2, 0.6, 2.79, 221.5, 95, 120, 4, 8200, 120, { vmax: 300, mach: 0.72, fbw: 1, fleche: 15, am: 0.3, wn: 0.0142 }],
    turboprop4: ['turbo', 29.8, 40.4, 3.28, 8.6, -0.07, 2.01, 162.1, 50, 65, 4, 3460, 120, { vmax: 300, mach: 0.6, am: 0.25, wn: 0.018 }],
    p3: ['turbo', 35.6, 30.4, 3.1, 10.0, 0.0, 4.47, 120.8, 45, 55, 4, 3430, 125, { vmax: 300, mach: 0.64, am: 0.25 }],
    bimoteur: ['rapide', 13.3, 16.6, 1.75, 4.5, 0.35, 2.42, 28.2, 5, 5.6, 2, 634, 103, { vmax: 260 }],
    twinotter: ['rapide', 15.8, 19.8, 1.98, 4.2, -0.2, 1.71, 39, 5, 5.5, 2, 462, 75, { vmax: 165, tt: 0.03, ld: 11 }],
    // Avions d'affaires
    global: ['affaires', 30.3, 28.7, 2.74, 12.75, 0, 2.03, 94.9, 32, 41, 2, 65.6, 118, { mach: 0.89, fleche: 33, ld: 18 }],
    g7500: ['affaires', 33.8, 31.7, 3.02, 14.6, -0.52, 2.15, 116, 33, 47, 2, 84.2, 115, { mach: 0.95, fbw: 1, fleche: 35, ld: 18.5 }],
    g650: ['affaires', 30.4, 30.4, 2.62, 12.3, -1.46, 2.3, 119.2, 30, 41, 2, 75.2, 115, { mach: 0.925, fbw: 1, fleche: 35, ld: 18.5 }],
    g700: ['affaires', 33.5, 31.4, 2.62, 14, -1.46, 2.3, 119.2, 32, 44, 2, 81.2, 115, { mach: 0.935, fbw: 1, fleche: 35, ld: 18.5 }],
    g800: ['affaires', 30.4, 31.4, 2.62, 12.3, -1.46, 2.3, 119.2, 31, 43, 2, 81.2, 115, { mach: 0.935, fbw: 1, fleche: 35, ld: 18.5 }],
    gulfstream: ['affaires', 29.4, 28.5, 2.75, 13.6, -1.05, 2.15, 105.6, 30, 38, 2, 68.4, 120, { mach: 0.885, ld: 17 }],
    falcon3: ['affaires', 23.4, 26.2, 2.4, 9.65, -1.15, 2, 70.7, 22, 28, 3, 28.5, 115, { mach: 0.9, fbw: 1, ld: 19 }],
    falcon2: ['affaires', 20.2, 21.4, 2.33, 7.4, -0.58, 2.2, 49, 13.5, 16.5, 2, 31, 112, { mach: 0.87, ld: 18 }],
    bizjet: ['affaires', 20.9, 21, 2, 8.35, -0.1, 1.6, 48.5, 14.5, 17, 2, 32.6, 122, { mach: 0.83 }],
    cl60: ['affaires', 20.9, 19.6, 2.1, 7.9, 0.32, 1.7, 48.3, 16, 19.5, 2, 41, 125, { mach: 0.85 }],
    citation: ['affaires', 15.6, 16.3, 1.62, 6, 0.05, 1.9, 27.3, 5.4, 6.1, 2, 12.5, 107, { vmax: 278, mach: 0.737, fleche: 3 }],
    c56x: ['affaires', 15.8, 17.2, 1.65, 6.6, -0.1, 2.2, 34.4, 7.9, 9, 2, 18, 112, { vmax: 305, mach: 0.75, fleche: 3 }],
    phenom: ['affaires', 15.6, 15.9, 1.93, 6.5, -0.08, 1.4, 28.5, 7.2, 8, 2, 14.9, 108, { vmax: 320, mach: 0.78, fleche: 20 }],
    h25b: ['affaires', 15.6, 15.7, 2, 6.35, -0.7, 1.4, 34.8, 9.5, 12, 2, 20.7, 118, { mach: 0.8, fleche: 20 }],
    learjet: ['affaires', 17.6, 14.6, 1.68, 7.75, -0.2, 1.45, 29, 8.5, 9.7, 2, 15.6, 124, { mach: 0.81, fleche: 13 }],
    lj35: ['affaires', 14.8, 12, 1.52, 6.15, -0.35, 1.25, 23.5, 6.4, 8, 2, 15.6, 125, { mach: 0.83, fleche: 13 }],
    u2: ['affaires', 19.2, 31.4, 1.75, 5, -0.4, 2.58, 92.9, 8, 14, 1, 76, 80, { vmax: 220, mach: 0.8, roulis: 14, bank: 25, ld: 25, fleche: 0, tangage: 4, zt: 0 }],
    // Petits avions
    light: ['leger', 8.3, 11, 1.2, 1.5, -0.08, 1.01, 16.2, 1, 1.11, 1, 134, 62],
    pa28: ['leger', 7.2, 10.7, 1.13, 1.6, -0.32, 1.35, 15.8, 1, 1.16, 1, 134, 66],
    legerbas: ['leger', 7.9, 11.7, 1.25, 1.9, -0.55, 1.35, 13.5, 1.4, 1.6, 1, 231, 80, { vmax: 200, tt: 0 }],
    be36: ['leger', 8.1, 10.2, 1.27, 2.3, -0.04, 1.34, 16.8, 1.5, 1.65, 1, 224, 80, { vmax: 200, tt: 0.018 }],
    da40: ['leger', 8.1, 11.9, 1.12, 1.6, -0.25, 1.31, 13.5, 1, 1.2, 1, 134, 70, { ld: 12 }],
    da42: ['leger', 8.6, 13.4, 1.35, 1.9, -0.3, 1.53, 16.3, 1.7, 1.9, 2, 125, 78, { vmax: 190, mono: 0, tt: 0.018 }],
    pa44: ['leger', 8.4, 11.8, 1.4, 2.5, 0.09, 1.48, 17.1, 1.5, 1.72, 2, 134, 75, { vmax: 200, mono: 0, tt: 0.018 }],
    bipiston: ['leger', 8.5, 11.5, 1.4, 2.4, 0.3, 1.33, 18.5, 2.2, 2.45, 2, 224, 95, { vmax: 220, mono: 0, tt: 0.018 }],
    tbm: ['rapide', 10.7, 12.8, 1.42, 3.0, 0.25, 1.75, 18, 2.9, 3.3, 1, 634, 85, { vmax: 266, mono: 1 }],
    pc12: ['rapide', 14.4, 16.3, 1.95, 3.6, -0.45, 2.03, 25.8, 4, 4.6, 1, 895, 85, { vmax: 240, mono: 1 }],
    c208: ['rapide', 12.7, 15.9, 1.58, 3.6, -0.3, 1.63, 26, 3.4, 3.9, 1, 503, 75, { vmax: 175, mono: 1, tt: 0.02, ld: 12 }],
    // Avions de combat
    delta: ['chasse', 15.3, 10.9, 1.79, 3.9, -0.82, 1.26, 45.7, 12.5, 16, 2, 50, 125, { pc: 75, aa: 14, fleche: 48, roulis: 190, colle: 0.25 }],
    mirage2000: ['chasse', 14.4, 9.1, 1.62, 4.6, -0.46, 1.62, 41, 9.5, 12, 1, 64, 145, { pc: 95, aa: 14, fleche: 58, mach: 2.2, roulis: 190 }],
    typhoon: ['chasse', 16.0, 10.9, 1.62, 3.8, -0.42, 1.78, 51.2, 13.5, 17, 2, 60, 130, { pc: 90, aa: 12, fleche: 53, roulis: 190, colle: 0.35 }],
    fighter: ['chasse', 15.0, 10.0, 1.81, 3.1, -0.61, 1.11, 27.9, 10.5, 13.5, 1, 76, 140, { pc: 129, mach: 2, roulis: 200, fleche: 40 }],
    fighter2: ['chasse', 17.1, 12.3, 2.03, 4.5, -1.12, 1.46, 37.2, 14.5, 17, 2, 49, 135, { pc: 79, aa: 8.1, fleche: 27, ld: 8.5 }],
    f15: ['chasse', 19.4, 13.1, 2.45, 4.1, -1.36, 1.29, 56.5, 17, 20, 2, 65, 135, { pc: 106, mach: 2.3, aa: 10, ld: 10 }],
    f22: ['chasse', 18.9, 13.6, 1.91, 5.0, -1.13, 1.5, 78, 23, 29, 2, 116, 135, { pc: 156, mach: 2, aa: 10, fleche: 42, colle: 0.3 }],
    f35: ['chasse', 15.7, 10.7, 1.97, 4.8, -1.05, 2.06, 42.7, 17.5, 22, 1, 125, 140, { pc: 191, mach: 1.6, fleche: 35 }],
    a10: ['ecole', 16.3, 17.5, 2.19, 5.0, -0.12, 2.49, 47, 13.5, 17, 2, 40.3, 125, { vmax: 420, mach: 0.75, monte: 13, fleche: 0, g: 6, ld: 13, aa: 6, roulis: 70 }],
    alphajet: ['ecole', 11.8, 9.1, 1.51, 4.5, -0.21, 1.26, 17.5, 4.5, 5.2, 2, 14, 115],
    jetecole: ['ecole', 11.2, 9.4, 1.67, 4.2, -0.28, 1.57, 16.7, 4.7, 5.6, 1, 29, 115],
    t38: ['ecole', 14.2, 7.7, 1.72, 5.3, -0.71, 1.41, 15.8, 4.4, 5.4, 2, 9.3, 155, { pc: 13, vmax: 680, mach: 1.3, chaud: 1, fleche: 32, aa: 8, ld: 9.5, roulis: 130 }],
    trainer: ['ecole', 11.2, 9.1, 1.72, 2.9, -0.1, 1.17, 15.2, 2.7, 3.1, 1, 1200, 100, { vmax: 370, mach: 0.72, mono: 1, spool: 0.9, wn: 0.0125, eta: 0.84, fleche: 12 }],
  };
  function fiche(id, plein = false) {
    const A = AVIONS[id];
    if (!A) return null;
    const [famille, L, b, pattes, nez, mains, voie, S, mL, mT, moteurs, T, vL, o] = A, f = FAMILLES[famille];
    const a = { id, famille, ...f, L, b, pattes, S, moteurs, ...o };
    a.m = (plein ? mT : mL) * 1000; a.W = a.m * G;
    const k = Math.sqrt(plein ? mT / mL : 1);
    a.vref = Math.round(vL * k); // plus lourd : il faut voler plus vite
    const s0 = (vL * k * KT) / a.kv;
    a.vs = a.dec.map((d) => s0 * d); // vitesses de décrochage par cran de volets (m/s)
    a.vr = Math.round((a.vs[1] * (famille === 'chasse' ? 1.12 : 1.05)) / KT); // vitesse où l'on lève le nez au décollage (nœuds)
    a.vfe = famille === 'leger' ? [9999, Math.round(vL * 1.75), Math.round(vL * 1.4)] : [9999, Math.round(vL * 1.65), Math.round(vL * 1.38)]; // vitesses maximales avec les volets
    a.vle = Math.round(vL * 1.9);
    a.helice = Boolean(a.wn);
    // Aile : pente de portance selon l'allongement et la flèche ; angle sans portance pour chaque cran de volets
    a.AR = (b * b) / S; a.c = (1.14 * S) / b;
    const t = Math.tan(a.fleche * RAD);
    a.cla = ((2 * Math.PI * a.AR) / (2 + Math.sqrt(4 + a.AR * a.AR * (1 + t * t)))) * a.kcl;
    a.clm = a.vs.map((v) => (2 * a.W) / (RHO * S * v * v));
    const plein2 = a.aa * RAD - a.clm[2] / (a.kv * a.kv) / a.cla;
    a.al0 = [a.a00 * RAD, lerp(a.a00 * RAD, plein2, 0.55), plein2];
    a.al1 = a.al0.map((q, i) => q + a.clm[i] / 1.9 / a.cla); // angle où l'avion est naturellement équilibré
    a.leve = clamp(420 / a.roulis, 8, 24); // pente à prendre avant un tonneau : plus l'avion roule lentement, plus il descend pendant
    a.K = 1 / (Math.PI * a.AR * a.e); a.cd0 = 1 / (4 * a.K * a.ld * a.ld);
    a.kprog = Math.abs(a.clp) / (0.1337 * a.cla); // les tranches d'aile donnent le bon amortissement en roulis
    const bras = L / a.c / a.bras; a.cme *= bras; a.cmq *= bras * bras;
    // Inerties
    a.Ix = a.m * (a.ri[0] * b * 0.5) ** 2; a.Iy = a.m * (a.ri[1] * L * 0.5) ** 2; a.Iz = a.m * (a.ri[2] * (b + L) * 0.25) ** 2;
    // Moteurs (N ou W pour l'ensemble)
    a.T0 = a.wn ? moteurs * T * 1000 * a.wn : moteurs * T * 1000; a.P = a.wn ? moteurs * T * 1000 * a.eta : 0; a.Tpc = a.pc ? moteurs * a.pc * 1000 : 0;
    // Avions supersoniques : traînée d'onde réglée pour que la vitesse maximale soit la vraie, à 11 000 m
    if (a.mach > 1) { const M = a.mach, r = densite(11000), q = 0.5 * RHO * r * (M * son(11000)) ** 2; a.cdw = Math.max(0.006, pousseeMax(a, M, r, M * son(11000), true) / (q * S) - a.cd0); }
    // Roues : le centre de gravité est un peu devant les roues principales, qui portent presque tout
    const g = (nez - mains) * a.avant;
    a.cgx = mains + g; a.roues = [[0, nez], [-voie, mains], [voie, mains]]; a.part = [a.avant, (1 - a.avant) / 2, (1 - a.avant) / 2]; a.empat = nez - mains;
    return a;
  }

  // ---------------------------------------------------------------------
  // Moteurs : poussée totale (N) à plein régime, selon le nombre de Mach, la densité de l'air et la vitesse
  // ---------------------------------------------------------------------
  function pousseeMax(a, M, sigma, V, pc) {
    if (a.wn) { const t = a.T0 * Math.pow(sigma, 0.85), p = (a.P * Math.pow(sigma, a.famille === 'leger' ? 1 : 0.55)) / Math.max(V, 1); return t / Math.pow(1 + (t / p) ** 4, 0.25); }
    if (a.famille === 'chasse' || a.chaud) { const s = a.T0 * Math.pow(sigma, 0.75) * (1 - 0.25 * M + 0.3 * M * M); return pc && a.Tpc ? Math.max(s, a.Tpc * Math.pow(sigma, 0.8) * (1 - 0.1 * M + 0.35 * M * M)) : s; }
    const m = Math.min(M, 1.1), l = a.famille === 'ecole' || a.moteurs * a.T0 < 60000 ? 1 - 0.65 * m + 0.35 * m * m : 1 - m + 0.43 * m * m;
    return a.T0 * Math.pow(sigma, 0.75) * l;
  }
  // Où est chaque moteur, de gauche à droite, en part de la demi-envergure
  function bras(a) {
    const n = a.moteurs || 1, k = /ligne|gros|turbo|rapide/.test(a.famille) ? 0.33 : a.famille === 'affaires' ? 0.13 : 0.06; if (n < 2) return [0];
    const d = n === 3 ? [k] : Array.from({ length: n >> 1 }, (_, i) => (n < 4 ? k : 0.34 + (0.3 * i) / Math.max((n >> 1) - 1, 1)));
    return [...d.map((x) => -x).reverse(), ...(n % 2 ? [0] : []), ...d];
  }
  // Abîme ou répare les moteurs : m, ce qu'il reste de chacun. vie : part de la poussée ; asym : bras de levier qui fait tourner le nez, en mètres
  function regleMoteurs(v, m) { const b = bras(v.a), n = m.length; v.ko.moteurs = m; v.vie = m.reduce((t, q) => t + q, 0) / n; v.asym = (m.reduce((t, q, i) => t + q * b[i], 0) / n) * v.a.b * 0.5; if (v.vie < 0.02) v.panne = true; }
  const RALENTI = 0.06;
  // Poussée pour un régime N (0 à 1). Chasseurs : la postcombustion s'allume au-dessus de 90 %
  function poussee(v, N = v.N) {
    if (v.panne) return 0;
    const { a } = v, sec = pousseeMax(a, v.mach, v.sigma, v.ta, false) * v.vie;
    if (a.Tpc) return N <= 0.9 ? sec * lerp(RALENTI, 1, N / 0.9) : lerp(sec, pousseeMax(a, v.mach, v.sigma, v.ta, true) * v.vie, (N - 0.9) / 0.1);
    const montee = (a.famille === 'ligne' || a.famille === 'gros') && !v.sol ? lerp(1, 0.88, doux(350, 600, v.haut)) : 1; // après le décollage, l'ordinateur de bord réduit un peu la poussée
    return sec * lerp(a.wn ? 0.02 : RALENTI, 1, N) * montee;
  }
  // Régime qui donne la poussée voulue
  function regimePour(v, T) {
    T /= Math.max(v.vie, 0.1); const { a } = v, sec = pousseeMax(a, v.mach, v.sigma, v.ta, false), r = a.wn ? 0.02 : RALENTI, u = clamp((T / Math.max(sec, 1) - r) / (1 - r), 0, 1.0001);
    if (!a.Tpc) return clamp(u, 0, 1);
    return u < 1 ? u * 0.9 : clamp(0.9 + (0.1 * (T - sec)) / Math.max(1, pousseeMax(a, v.mach, v.sigma, v.ta, true) - sec), 0.9, 1);
  }

  // ---------------------------------------------------------------------
  // Aile
  // ---------------------------------------------------------------------
  // Coefficient de portance d'une tranche, selon son angle : droite, puis arrondi, puis décrochage, puis simple plaque dans le vent
  function courbe(cla, al0, clm, al, reste) {
    const bas = al < al0, x = Math.abs(al - al0), m = bas ? clm * 0.6 : clm, d = (0.2 * m) / cla, a1 = (0.9 * m) / cla, as = a1 + d;
    let c;
    if (x < a1) c = cla * x;
    else if (x < as) { const u = 1 - (x - a1) / d; c = m * (1 - 0.1 * u * u); }
    else { const plaque = 1.05 * Math.abs(Math.sin(2 * al)); c = lerp(m, Math.max(plaque, x < 0.7 ? m * reste : 0), doux(as, as + 0.35 * reste, x)); }
    return bas ? -c : c;
  }
  const angleMax = (a, al0, clm, cla = a.cla) => al0 + (1.1 * clm) / cla; // angle du décrochage
  const TRANCHES = [[0.2, 0.2], [0.5, 0.18], [0.82, 0.12]]; // place le long de la demi-aile, part de la portance

  // ---------------------------------------------------------------------
  // Air qui bouge. meteo : { dir (d'où vient le vent, degrés), vit et raf (nœuds), turb (m/s), mu (adhérence : 1 piste sèche, 0,76 mouillée, 0,5 enneigée) }
  // ---------------------------------------------------------------------
  const CALME = { dir: 0, vit: 0, raf: 0, turb: 0, mu: 1 };
  function air(v, dt) {
    const M = v.meteo, A = v.vent, h = Math.max(2, v.h + 3), W = M.vit * KT;
    // Vent moyen : freiné par le sol, plus fort et un peu tourné en montant
    const k = W ? clamp(Math.log(h / 0.1) / 4.605, 0.5, 1.75) + clamp((h - 300) / 3000, 0, 1) * 0.5 : 0, dir = (M.dir + 20 * clamp(h / 600, 0, 1)) * RAD;
    A.raf += (-A.raf / 5) * dt + Math.max(0, (M.raf - M.vit) * KT * 0.45) * Math.sqrt((2 * dt) / 5) * hasard();
    const vit = Math.max(0, W * k + A.raf);
    // Turbulence (modèle de Dryden) : elle dépend du vent et de la hauteur
    const sw = (0.075 * W + 0.08 * Math.max(0, M.raf - M.vit) * KT + M.turb) * (h < 600 ? 1 : Math.max(0.35, 1 - (h - 600) / 2500)), r = 0.177 + 0.0027 * Math.min(h, 300);
    const su = sw / r ** 0.4, Lu = h < 300 ? h / r ** 1.2 : 530, Lw = clamp(h, 12, 530), V = Math.max(v.ta, 15);
    const bruit = (q, s, L) => { const t = Math.max(L / V, 0.05); return q * (1 - Math.min(1, dt / t)) + s * Math.sqrt((2 * dt) / t) * hasard(); };
    if (sw > 0.001) { A.u = bruit(A.u, su, Lu); A.v = bruit(A.v, su, Lu); A.w = bruit(A.w, sw, Math.max(Lw, v.a.b * 0.8)); A.p = bruit(A.p, (sw * 1.1) / Math.max(v.a.b, 9), v.a.b); } else A.u = A.v = A.w = A.p = 0;
    // Le vent monte le long des pentes et redescend derrière
    const e = -Math.sin(dir) * vit, n = -Math.cos(dir) * vit, [pe, pn] = v.sous.piste ? [0, 0] : v.sous.pente;
    A.relief += (clamp((e * clamp(pe, -0.6, 0.6) + n * clamp(pn, -0.6, 0.6)) * Math.exp(-h / 700) * 0.8, -7, 7) - A.relief) * part(dt, 2.5);
    const bas = clamp((v.h - 1) / 20, 0, 1); // au ras du sol, l'air ne peut ni monter ni descendre
    A.monde = [e + A.u * v.ax[0][0] + A.v * v.ax[1][0], n + A.u * v.ax[0][1] + A.v * v.ax[1][1], (A.w + A.relief) * lerp(0.25, 1, bas)];
    A.e = e; A.n = n;
  }

  // ---------------------------------------------------------------------
  // Un vol. monde : { sol(x, y) -> { h, pente: [vers l'est, vers le nord], piste, eau }, bouge(vol, est, nord) }
  // cap : la route suivie ; avec du vent de travers, le nez est tourné un peu du côté du vent
  // ---------------------------------------------------------------------
  function cree(id, { x, y, z, cap, vitesse = 0, pente = 0, roulis = 0, sol, volets = 0, train = true, gaz = 0, pattes = null, fixe = false, aide = true, libre = false, meteo = null }, monde) {
    const a = fiche(id, Boolean(sol)), M = { ...CALME, ...meteo };
    if (pattes) a.pattes = pattes;
    a.fixe = fixe;
    const v = {
      a, monde, x, y, z, meteo: M, vent: { raf: 0, u: 0, v: 0, w: 0, p: 0, relief: 0, monde: [0, 0, 0], e: 0, n: 0 },
      vel: [0, 0, 0], ax: null, w: [0, 0, 0], N: gaz, gaz, sol: Boolean(sol), volets, voletsK: volets, train, trainK: train ? 1 : 0, frein: false, freinK: 0, aero: 0, inverse: 0,
      sx: 0, sy: 0, sp: 0, piedsAuto: false, libre, franc: false, remet: false, tr: 0, de: 0, da: 0, dr: 0, braque: 0, nat: [0, 0, 0], aide, auto: null, axe: null, fini: null, contact: null, plein: false, tropLent: false, posee: false, rebonds: 0,
      ko: { moteurs: null, hydrau: 1, volets: false, train: false, secours: false, pneu: 0, vibre: 0 }, vie: 1, asym: 0, asymVu: 0, panne: false,
      secoue: 0, roule: 0, airT: sol ? 0 : 9, n: 1, nl: 1, cote: 0, g: 1, gx: 0, gy: 0, comp: sol ? [1, 1, 1] : [0, 0, 0], haut: 0, nz: 1, pr: 0, qs: 0, lq: 0, serre: 0, tireT: 0, garde2: 1, pretT: false, avantT: 0, rouleT: 0, lance: 0, remetT: 0, vire: null, syA: 0, lache: false, roA: null, porteMax: 1, relache: false, tVire: 0, sensV: 0, penche: false, pente: null, garde: null, retouche: false, tonneau: 0, tourne: 0, arrondi: false, iL: 0, cale: Boolean(sol), decr: 0, h: 0, ta: 0, perdu: 0,
    };
    v.sous = monde.sol(x, y); if (sol) v.z = z = v.sous.h + a.pattes; v.h = sol ? 0 : z - v.sous.h - a.pattes; v.haut = sol ? 0 : v.h;
    v.sigma = densite(z); v.ta = vitesse; v.mach = vitesse / son(z); v.ax = [[0, 1, 0], [1, 0, 0], [0, 0, 1]];
    air(v, 0);
    let c = cap * RAD, th = 0;
    if (!sol) {
      const V = Math.max(vitesse, 15), q = 0.5 * RHO * v.sigma * V * V, travers = (v.vent.e * Math.cos(c) - v.vent.n * Math.sin(c)) / V;
      const g = pente * RAD, clr = (a.W * Math.cos(g)) / Math.cos(roulis * RAD) / (q * a.S), al0 = entre(a.al0, volets), al = Math.min(al0 + clr / a.cla, angleMax(a, al0, entre(a.clm, volets)) - 0.02);
      const vent = v.vent.e * Math.sin(c) + v.vent.n * Math.cos(c);
      c -= Math.asin(clamp(travers, -0.6, 0.6));
      const sol2 = V * Math.cos(Math.asin(clamp(travers, -0.6, 0.6))) + vent, vz = sol2 * Math.tan(g);
      v.vel = [Math.sin(cap * RAD) * sol2, Math.cos(cap * RAD) * sol2, vz];
      th = al + Math.atan2(vz, V);
      v.de = v.tr = clamp((-a.cma * (al - entre(a.al1, volets))) / a.cme, -0.6, 0.9);
    }
    v.ax = repere(c, th, roulis * RAD);
    mesure(v);
    if (!sol) { v.N = v.gaz = regimePour(v, trainee(v) * a.W + a.W * Math.sin(pente * RAD)); v.de = v.tr = clamp(v.tr - (poussee(v) * a.zt * a.L) / (0.5 * RHO * v.ve * v.ve * a.S * a.c * a.cme), -0.6, 0.9); }
    return v;
  }
  function repere(cap, th, ro) { // axes de l'avion à partir du cap, de l'assiette et du roulis (radians)
    const F = [Math.sin(cap) * Math.cos(th), Math.cos(cap) * Math.cos(th), Math.sin(th)], R0 = [Math.cos(cap), -Math.sin(cap), 0], U0 = croix(R0, F), c = Math.cos(ro), s = Math.sin(ro);
    return [F, ajoute(R0.map((q) => q * c), -s, U0), ajoute(U0.map((q) => q * c), s, R0)];
  }

  // Ce que lisent les instruments : vitesses, hauteur, angles
  function mesure(v) {
    const { a } = v, [F, R, U] = v.ax, rel = ajoute(v.vel, -1, v.vent.monde);
    v.sigma = densite(v.z);
    v.ta = Math.hypot(rel[0], rel[1], rel[2]);
    v.al = v.ta > 2 ? Math.atan2(-dot(rel, U), Math.max(dot(rel, F), 0.5)) : 0;
    v.be = v.ta > 2 ? Math.asin(clamp(dot(rel, R) / v.ta, -1, 1)) : 0;
    v.ve = v.ta * Math.sqrt(v.sigma); v.vi = v.ve / KT; v.mach = v.ta / son(v.z);
    v.V = Math.hypot(v.vel[0], v.vel[1], v.vel[2]);
    v.vsol = Math.hypot(v.vel[0], v.vel[1]);
    v.f = v.V > 1 ? v.vel.map((q) => q / v.V) : F.slice();
    v.vz = v.vel[2];
    v.gamma = v.V > 3 ? Math.asin(clamp(v.f[2], -1, 1)) / RAD : 0;
    v.th = Math.asin(clamp(F[2], -1, 1)) / RAD;
    v.roulis = Math.atan2(-R[2], U[2]) / RAD;
    if (Math.hypot(F[0], F[1]) > 0.12) v.cap = (Math.atan2(F[0], F[1]) / RAD + 360) % 360;
    v.route = v.vsol > 3 ? (Math.atan2(v.vel[0], v.vel[1]) / RAD + 360) % 360 : v.cap;
    v.al0 = entre(a.al0, v.voletsK); v.clm = entre(a.clm, v.voletsK); v.vs = entre(a.vs, v.voletsK);
    v.alpha = v.al / RAD; v.beta = v.be / RAD;
    v.sous = v.monde.sol(v.x, v.y);
    const bas = hauteurTrain(v);
    v.h = Infinity;
    for (const [x, f] of a.roues) { const e = R[0] * x + F[0] * f - U[0] * bas, n = R[1] * x + F[1] * f - U[1] * bas; v.h = Math.min(v.h, v.z + R[2] * x + F[2] * f - U[2] * bas - v.sous.h - v.sous.pente[0] * e - v.sous.pente[1] * n); }
  }
  const hauteurTrain = (v) => v.a.pattes * (v.trainK > 0.9 ? 1 : 0.5); // train rentré : c'est le ventre qui touche

  // Traînée, rapportée au poids (pour l'équilibre des gaz)
  function trainee(v, n = 1) {
    const { a } = v, q = Math.max(0.5 * RHO * v.ve * v.ve, 20), cl = (n * a.W) / (q * a.S);
    return ((cd(v) + a.K * cl * cl + decolle(a, cl, cl / a.cla, entre(a.clm, v.voletsK))) * q * a.S) / a.W;
  }
  // Virer coûte de la vitesse. Aux petits angles, l'air contourne bien le bord avant de l'aile et le tire un peu vers l'avant. Quand un avion de combat
  // cabre fort, l'air se décolle de ce bord et cette aide disparaît : toute la portance penche vers l'arrière et freine. d : angle de l'aile au-dessus de l'angle sans portance
  function decolle(a, cl, d, clm) {
    if (a.g < 5 || cl <= 0) return 0;
    return Math.max(0, cl * Math.tan(Math.min(d, 0.7)) - a.K * cl * cl) * a.colle * doux(0.3, 1.05, (d * a.cla) / clm);
  }
  function cd(v) { // tout ce qui freine, sauf la traînée due à la portance
    const { a } = v, M = v.mach;
    let c = a.cd0 + (v.panne ? 0 : 0.005 * (1 - v.vie)) + entre(a.tv, v.voletsK) + (a.fixe ? 0 : a.tt * v.trainK) + 0.045 * v.aero + 0.6 * Math.sin(v.be) ** 2;
    if (a.cdw) c += a.cdw * doux(0.88, 1.12, M) * (1 + 0.35 * Math.exp(-(((M - 1.08) / 0.12) ** 2)));
    else { const x = Math.max(0, M - (a.mach - 0.07)); c += 20 * x ** 4 + 1.2 * Math.max(0, M - a.mach - 0.01) ** 2; }
    return c;
  }

  // =====================================================================
  // Un pas de calcul
  // =====================================================================
  function pas(v, dt) {
    if (v.fini) return;
    const { a } = v, S = v.sol, [F, R, U] = v.ax, D = [-U[0], -U[1], -U[2]];
    // Pièces lentes : volets, train, aérofreins, inverseurs
    const { ko } = v, hy = ko.hydrau;
    if (!ko.volets) v.voletsK += clamp(v.volets - v.voletsK, -dt * 0.16, dt * 0.16) * (a.famille === 'leger' ? 1.6 : 1) * lerp(0.3, 1, hy);
    v.trainK = a.fixe ? 1 : ko.secours ? Math.min(1, v.trainK + dt * 0.1) : ko.train || hy < 0.5 ? v.trainK : v.trainK + clamp((v.train ? 1 : 0) - v.trainK, -dt * 0.13, dt * 0.13); // secours : les portes s'ouvrent et le train tombe tout seul
    v.freinK += ((v.frein ? 1 : 0) - v.freinK) * part(dt, S ? 0.5 : 0.35);
    const sorti = (S && v.posee && v.gaz < 0.1 && a.aero ? 1 : !S && v.frein && a.aero ? 0.6 : 0) * hy;
    v.aero += clamp(sorti - v.aero, -dt * 1.2, dt * 1.6);
    v.inverse += clamp((S && v.posee && v.gaz < 0.05 && v.frein && v.V > (a.wn ? 11 : 28) && (a.famille === 'ligne' || a.famille === 'gros' || a.famille === 'turbo' || a.famille === 'rapide') ? 1 : 0) - v.inverse, -dt * 0.8, dt * 0.6);

    // Moteurs. « auto » : la vitesse demandée est tenue toute seule
    if (v.panne) { v.auto = null; v.gaz = 0; } // moteurs en panne : l'avion plane
    if (v.auto && !S) {
      const manque = v.auto - v.vi, rafale = v.trainK > 0.5 && v.volets ? clamp((manque - 3) * KT * 0.2, 0, 1.2) : 0; // en approche, une rafale qui vole de la vitesse se rattrape tout de suite
      const acc = clamp(manque * KT * 0.07, -0.9, 0.9) + rafale, T = a.W * (trainee(v, clamp(v.n, 0.6, 2)) + clamp(v.gamma, -12, 12) * RAD + acc / G);
      const veut = regimePour(v, T); v.gaz = clamp(v.N + (veut - v.N) * (a.spool > 3 ? 1.9 : 1.3), 0, a.Tpc ? 0.9 : 1); v.gaz = clamp(lerp(v.gazA ?? v.gaz, v.gaz, part(dt, 0.4)), 0, 1); v.gazA = v.gaz;
    } else v.gazA = null;
    v.plein = !(v.franc && a.g > 5) && (v.aide || (a.fbw && a.famille !== 'chasse')) && !S && v.vi < (v.vs / KT) * (v.aide ? 1.12 : 1.05) && v.h > 15 && v.airT > 3 && !v.panne; // trop lent : l'aide, ou l'ordinateur de bord, met les gaz à fond
    const cible = v.plein ? 1 : v.gaz, lent = a.spool * lerp(0.42, 0.13, clamp(v.N / 0.6, 0, 1)); // au ralenti, un réacteur met du temps à répondre
    v.N += clamp((cible - v.N) * part(dt, lent), -dt / (a.spool * 0.5), dt / (a.spool * 0.62));

    air(v, dt);
    const { al, be, ta } = v, q = 0.5 * RHO * v.ve * v.ve, qS = q * a.S, V = Math.max(ta, 8), [p, qq, r] = v.w;

    // ----- Aile, par tranches -----
    const hAile = Math.max(0.5, v.z - v.sous.h), e16 = (16 * hAile) / a.b, sol = (e16 * e16) / (1 + e16 * e16); // effet de sol : 1 loin du sol, presque 0 tout près
    const M = v.mach, cla = a.cla * (M < 0.8 ? 1 / Math.sqrt(1 - M * M * 0.55) : a.cdw ? lerp(1.24, 0.8, doux(0.9, 1.6, M)) : 1.24) * (1 + 0.09 * (1 - sol)), lisse = 1 - (S ? 0.75 : 0.3) * v.aero;
    const sb = Math.sin(be), face = 1 - sb * sb, tb = sb * Math.cos(be); // un vent venu de côté ne porte pas l'aile
    let CL = 0, Cl = 0, Cn = 0, perdu = 0;
    for (const cote of [-1, 1]) for (const [eta, part2] of TRANCHES) {
      const y = cote * eta * a.b * 0.5, ai = al + ((p * a.kprog + v.vent.p) * y) / V + cote * v.decr + a.vrille * (0.457 - eta), k = clamp(1 - (r * y) / V, 0.4, 1.6) ** 2 * face;
      const c = courbe(cla, v.al0, v.clm, ai, a.reste) * k * lisse, as = angleMax(a, v.al0, v.clm, cla), s = doux(as - 0.02, as + 0.14, ai);
      CL += part2 * c; Cl -= (part2 * c * y) / a.b; Cn += (part2 * (a.K * c * c * sol + s * 1.1 * Math.sin(ai) ** 2) * y) / a.b; perdu += part2 * s;
    }
    if (perdu > 0.1 && !v.decr) v.decr = (Math.random() - 0.5) * (petit(a) ? 0.012 : 0.02); else if (perdu < 0.02) v.decr = 0; // une aile décroche toujours un peu avant l'autre
    v.perdu = perdu;
    const CD = cd(v) + a.K * CL * CL * lerp(0.45, 1, sol) + decolle(a, CL, al - v.al0, v.clm) + perdu * 1.1 * Math.sin(al) ** 2 + (S ? 0.05 * v.aero : 0);
    const queue = (a.cme * v.de * a.c) / (0.47 * a.L) * (a.famille === 'chasse' ? -0.4 : 1); // pour lever le nez, l'empennage pousse la queue vers le bas

    // ----- Moments aérodynamiques : [roulis, tangage, lacet] -----
    const T = poussee(v) * (1 - 1.35 * v.inverse * (v.N < 0.3 ? 1 : 0)) + (v.inverse ? -v.inverse * a.T0 * (a.wn ? 0.24 * clamp(v.V / 30, 0, 1) : 0.1 * clamp(v.V / 60, 0, 1)) : 0);
    const b2 = a.b / (2 * V), c2 = a.c / (2 * V), efficace = 1 - 0.6 * perdu, souffle = a.mono ? clamp((14 * T) / a.T0 * Math.exp(-V / 45), 0, 6) + 1 : 1; // un petit avion à hélice souffle sur ses gouvernes
    const cma = a.cma * (a.cdw ? lerp(1, 2.2, doux(0.9, 1.2, M)) : 1), qb = qS * a.b, qc = qS * a.c;
    const mCom = [qb * a.cld * efficace * (v.franc ? (a.g > 5 ? 2.4 : 1.4) : 1), qc * a.cme * (1 + 0.25 * (souffle - 1)), qb * a.cnd * (1 + 0.35 * (souffle - 1))]; // force des gouvernes braquées à fond
    const nat = [
      qb * (Cl + a.clb * tb * (0.55 + 0.5 * CL) + 0.01 * v.dr),
      qc * (cma * (al - entre(a.al1, v.voletsK)) + a.cmq * qq * c2 - 0.35 * perdu - 0.03 * (1 - sol)) + T * a.zt * a.L,
      qb * (Cn + a.cnb * tb + a.cnr * r * b2 - 0.05 * p * b2 * CL + a.cna * v.da * CL),
    ];
    const tire = v.asym ? (-T / Math.max(v.vie, 0.05)) * v.asym : 0; nat[2] += tire; // un moteur mort : l'autre pousse le nez de son côté
    if (a.mono) { const k = clamp(1.3 - V / (a.vref * 0.66), -0.12, 1); nat[2] -= 0.026 * T * a.b * k; nat[0] -= (a.P / a.eta) * v.N * 0.004 * k; } // souffle de l'hélice et couple du moteur : l'avion tire à gauche, surtout lent et plein gaz ; il est réglé pour voler droit en croisière

    // ----- Forces, dans le monde -----
    const ca = Math.cos(al), sa = Math.sin(al), X = qS * (-CD * ca + (CL - queue) * sa) + T, Z = qS * (CD * sa + (CL - queue) * ca), Y = qS * (a.cyb * sb - 0.13 * v.dr - CD * sb);
    const Fo = [0, 0, -a.W];
    for (let i = 0; i < 3; i++) Fo[i] += X * F[i] + Y * R[i] + Z * U[i];
    v.n = Z / a.W; v.cote = (qS * a.cyb * sb) / a.W;
    v.nl = v.n + (queue * (v.de - v.tr) * qS) / (Math.abs(v.de) < 0.01 ? 1e9 : v.de) / a.W; // la même, sans le petit coup de la profondeur : l'ordinateur ne doit pas courir après

    // ----- Roues -----
    const roues = v.h < 1.2 ? appuis(v, Fo, dt) : null, mo = nat.slice();
    if (roues) for (let i = 0; i < 3; i++) mo[i] += roues.mo[i];
    if (!roues) v.comp[0] = v.comp[1] = v.comp[2] = 0;
    v.monde.forces?.(v, Fo, dt); // catapulte et brins d'arrêt du porte-avions
    v.gx = (dot(Fo, F) + a.W * F[2]) / a.W; v.gy = (dot(Fo, R) + a.W * R[2]) / a.W; v.g = (dot(Fo, U) + a.W * U[2]) / a.W; // ce que sentent les passagers, en g

    // ----- Gouvernes : ce que demande le pilote, ou l'ordinateur de bord -----
    const f = part(dt, 0.1);
    v.asymVu += (tire - v.asymVu) * part(dt, v.aide ? 1 : 2.5); // le pilote met un moment à comprendre quel moteur a lâché : le nez part d'abord de côté
    for (let i = 0; i < 3; i++) v.nat[i] += (mo[i] - (i === 2 ? tire - v.asymVu : 0) - v.nat[i]) * f; // l'ordinateur sent les forces avec un léger retard
    const C = gouvernes(v, dt, { q, qS, V, CL, cla, sol, mCom });
    const vif = v.franc && a.g > 5, vite = (vif ? 14 : a.famille === 'gros' ? 2 : a.famille === 'ligne' ? 2.6 : 4) * lerp(0.22, 1, hy), bout = lerp(0.45, 1, hy); // en contrôle total, les gouvernes d'un avion de combat sont plus vives et plus fortes que les vraies : il répond au doigt
    for (const [k, veut, m] of [['da', C.da, 1], ['de', C.de, -0.75], ['dr', C.dr, 1]]) v[k] = clamp(v[k] + clamp((clamp(veut, (k === 'de' ? m : -1) * bout, bout) - v[k]) * part(dt, vif ? 0.02 : 0.05), -vite * dt, vite * dt), -1, 1);
    mo[0] += mCom[0] * v.da; mo[1] += mCom[1] * v.de; mo[2] += mCom[2] * v.dr;

    // ----- Rotation, puis déplacement -----
    const w = v.w;
    w[0] = clamp(p + ((mo[0] + (a.Iy - a.Iz) * qq * r) / a.Ix) * dt, -7, 7);
    w[1] = clamp(qq + ((mo[1] + (a.Iz - a.Ix) * p * r) / a.Iy) * dt, -3, 3);
    w[2] = clamp(r + ((mo[2] + (a.Ix - a.Iy) * p * qq) / a.Iz) * dt, -3, 3);
    for (let i = 0; i < 3; i++) v.vel[i] += (Fo[i] / a.m) * dt;
    if (v.bloque) { v.vel[0] = v.vel[1] = 0; w[2] = 0; } // tenu par la catapulte, ou arrêté par un brin
    else if (v.cale) { v.vel[0] = v.vel[1] = 0; w[2] = 0; if (v.gaz > 0.08 || !v.sol) v.cale = false; } // frein de parc
    else if (v.sol && v.vsol < 0.25 && v.gaz < 0.08) v.cale = true;
    const tour = [0, 1, 2].map((i) => w[0] * F[i] + w[1] * R[i] + w[2] * D[i]), an = Math.hypot(...tour) * dt;
    if (an > 1e-9) {
      const k = norme(tour), c = Math.cos(an), s = Math.sin(an), tourne = (u) => { const kx = croix(k, u), kd = dot(k, u) * (1 - c); return [u[0] * c + kx[0] * s + k[0] * kd, u[1] * c + kx[1] * s + k[1] * kd, u[2] * c + kx[2] * s + k[2] * kd]; };
      const F2 = norme(tourne(F)), R1 = tourne(R), R2 = norme(ajoute(R1, -dot(R1, F2), F2));
      v.ax = [F2, R2, croix(R2, F2)];
    }
    const de = v.vel.map((q, i) => q * dt - a.cgx * (v.ax[0][i] - F[i])); // le point dessiné n'est pas tout à fait le centre de gravité
    v.monde.bouge(v, de[0], de[1]);
    v.z += de[2];
    v.roule += v.vsol * dt;
    mesure(v);
    if (!v.sol) v.haut += v.vz * dt;
    evenements(v, roues, dt);
    v.secoue = v.secoue * Math.exp(-dt / 0.25);
    const trem = ko.vibre * (0.25 + 0.75 * v.N) * (v.panne ? 0 : 1) + (ko.pneu && v.sol ? clamp(v.V / 60, 0, 0.7) : 0) + clamp((perdu - 0.03) * 2.2, 0, 0.8) + (a.cdw ? 0 : clamp((M - a.mach - 0.005) * 14, 0, 0.7)) + (v.aero > 0.3 && !v.sol ? 0.12 : 0);
    if (trem > v.secoue) v.secoue = trem;
  }

  // ---------------------------------------------------------------------
  // Train : ressort, amortisseur et pneus de chaque appui. Ajoute les forces à Fo et renvoie les moments
  // ---------------------------------------------------------------------
  function appuis(v, Fo, dt) {
    const { a, sous } = v, [F, R, U] = v.ax, train = v.trainK > 0.9, bas = hauteurTrain(v), d0 = train ? a.am : 0.08, n = norme([-sous.pente[0], -sous.pente[1], 1]);
    const tour = [0, 1, 2].map((i) => v.w[0] * F[i] + v.w[1] * R[i] - v.w[2] * U[i]), mo = [0, 0, 0], N = [0, 0, 0], herbe = !sous.piste;
    let choc = 0;
    for (let i = 0; i < 3; i++) {
      const [x, f] = a.roues[i], off = [0, 1, 2].map((j) => R[j] * x + F[j] * f - U[j] * bas), b = [0, 1, 2].map((j) => off[j] - a.cgx * F[j]);
      // Petites bosses de la piste, plus fortes dans l'herbe
      const s = v.roule + f, bosse = v.vsol < 1 ? 0 : (herbe ? 0.022 : 0.0022) * (Math.sin(s * 0.9 + i) + Math.sin(s * 0.37 + 2 * i) + 0.6 * Math.sin(s * 2.3));
      const h = v.z + off[2] - sous.h - sous.pente[0] * off[0] - sous.pente[1] * off[1] - bosse, d = d0 - h;
      v.comp[i] = Math.max(0, d / d0);
      if (d <= 0) continue;
      const vp = ajoute(v.vel, 1, croix(tour, b)), vn = dot(vp, n), N0 = a.W * a.part[i], x0 = d / d0;
      choc = Math.max(choc, -vn);
      N[i] = clamp(N0 * (x0 + 0.5 * Math.max(0, x0 - 1.6) ** 2) - (vn < 0 ? 1.1 : 1.6) * (N0 / Math.sqrt(G * d0)) * vn, 0, 9 * N0);
      // Pneu : il roule vers l'avant, il accroche de côté
      const braque = i === 0 ? v.braque : 0, c = Math.cos(braque), si = Math.sin(braque);
      let t = [0, 1, 2].map((j) => F[j] * c + R[j] * si); t = norme(ajoute(t, -dot(t, n), n));
      const co = croix(t, n), vl = dot(vp, t), vc = dot(vp, co), creve = i && i === v.ko.pneu && train, frein = i || !train ? a.frein * v.freinK * (herbe ? 0.65 : 1) * v.meteo.mu * lerp(0.4, 1, v.ko.hydrau) * (creve ? 0.3 : 1) : 0;
      let fl = -(train ? (herbe ? 0.05 : 0.014) + frein + (creve ? 0.15 : 0) : 0.42) * clamp(vl / 0.3, -1, 1), fc = -(i ? 0.72 : 0.6) * (herbe ? 0.7 : 1) * (0.4 + 0.6 * v.meteo.mu) * clamp(vc / Math.max(0.35, 0.11 * Math.abs(vl)), -1, 1);
      const l = Math.hypot(fl, fc); if (l > 0.8) { fl *= 0.8 / l; fc *= 0.8 / l; }
      const fw = [0, 1, 2].map((j) => N[i] * (n[j] + fl * t[j] + fc * co[j])), m = croix(b, fw);
      for (let j = 0; j < 3; j++) Fo[j] += fw[j];
      mo[0] += dot(m, F); mo[1] += dot(m, R); mo[2] -= dot(m, U);
    }
    return N[0] + N[1] + N[2] > 0 ? { mo, N, choc, principal: N[1] + N[2] > 0 } : null;
  }

  // Quitter le sol, le toucher, rebondir, casser
  function evenements(v, roues, dt) {
    const { a } = v;
    if (roues?.principal || roues && v.sol) {
      if (!v.sol) touche(v, roues.choc);
      v.airT = 0;
    } else v.airT += dt;
    if (v.sol && v.airT > 0.25 && v.h > 0.15) {
      v.sol = false;
      if (v.posee && v.gaz < 0.6) v.rebonds++; else { v.decolle = v.monte = true; v.contact = null; v.rebonds = 0; v.haut = 0; }
      v.posee = v.rotation = false; v.tient = null;
    }
    if (v.sol && v.posee && v.gaz >= 0.6) v.posee = false; // on remet les gaz : nouveau décollage
    if (v.sol && !v.fini) {
      if (v.amerri) { if (v.vsol < 1.5) v.fini = 'amerri'; }
      else if (v.sous.eau && !v.sous.piste) { if (v.h < 1.5) v.fini = 'eau'; } // au bout du pont d'un navire, l'avion est encore en l'air
      else if (Math.abs(v.roulis) > (petit(a) ? 26 : 16)) v.fini = 'aile';
      else if (v.th > a.queue + 0.4) { v.queue = Math.max(v.queue || 0, v.th - a.queue); v.w[1] = Math.min(v.w[1], 0); v.secoue = Math.max(v.secoue, 0.7); } // la queue frotte
      if (!v.sous.piste) v.secoue = Math.max(v.secoue, clamp(v.V / 90, 0, 0.35));
    }
    const serre = (v.al - v.al0) / (angleMax(a, v.al0, v.clm) - v.al0); // 1 : au bord du décrochage
    v.tropLent = !v.sol && v.h > 2 && (v.perdu > 0.2 || (serre > 0.93 && !v.aide && !a.fbw));
    if (v.h < -2.5 - v.V * dt) v.fini = v.sous.pont ? 'navire' : 'relief';
  }
  const petit = (a) => a.famille === 'leger' || a.famille === 'rapide';
  // Moteurs coupés : la pente qui garde la vitesse de plané. Un petit avion plane moins loin qu'un avion de ligne, surtout volets sortis
  const plane = (v) => (petit(v.a) ? clamp(-trainee(v, clamp(v.n, 0.8, 1.6)) / RAD + (v.vi - v.a.vref * 1.08) * 0.22, -14, 1.5) : clamp(-3.2 + (v.vi - v.a.vref * (v.h < 250 ? 1.24 : 1.35)) * 0.1, -6.5, 1.5));
  // L'avion touche quelque chose : atterrissage ou accident ?
  function touche(v, descente) {
    const { sous, a } = v, avant = v.rebonds ? v.contact : null;
    if (descente < 0.6 && v.gaz > 0.6 && !sous.eau && !v.posee && v.airT < 4) { v.sol = true; return; } // les roues frôlent le sol au décollage
    v.contact = { descente: Math.max(descente, avant?.descente || 0), rebonds: v.rebonds, vi: avant?.vi ?? v.vi, roulis: v.roulis, x: v.x, y: v.y, cap: v.cap, piste: avant ? avant.piste : sous.piste || null, assiette: v.th };
    // Amerrissage : train rentré, ailes à plat, nez un peu levé et contact doux. L'avion glisse sur le ventre
    v.amerri = Boolean(sous.eau && !sous.piste && v.trainK < 0.1 && descente < 3.6 && Math.abs(v.roulis) < 9 && v.th > 0 && !petit(a));
    const non = v.amerri ? null : sous.eau && !sous.piste ? 'eau' : !sous.piste && descente > 9 ? 'relief' : v.trainK < 0.9 && descente > 3.2 ? 'ventre-dur' : Math.abs(v.roulis) > (petit(a) ? 24 : 15) ? 'aile' : v.th < -5 ? 'nez' : descente > (sous.pont ? 8.5 : 5.5) ? 'dur' : !sous.piste && Math.hypot(...sous.pente) > 0.25 ? 'relief' : !sous.piste && !petit(a) && v.V > 45 ? 'hors-piste' : null;
    if (non) { v.fini = non; return; }
    v.sol = v.posee = true;
    if (v.aide && v.gaz < 0.6) v.gaz = 0;
    v.secoue = clamp(descente / 3, 0.1, 1);
    v.auto = null;
  }

  // ---------------------------------------------------------------------
  // Gouvernes. Renvoie le braquage voulu : da (ailerons), de (profondeur), dr (direction), entre -1 et 1
  // ---------------------------------------------------------------------
  // Commandes électriques et aide : on choisit une vitesse de rotation, l'ordinateur trouve le braquage qui la donne
  const braquage = (v, c, i, inertie, k, veut) => (inertie * k * (veut - v.w[i]) - v.nat[i]) / Math.max(c.mCom[i], 1);
  const DEPART = 10.5, ARRET = 15; // vivacité du roulis d'un avion de combat (par seconde) : après la flèche, il tourne encore 2 / ARRET seconde
  function gouvernes(v, dt, c) {
    if (v.sol) return auSol(v, dt, c);
    v.iL = 0;
    const { a, sx, sp } = v, [, R, U] = v.ax, { V, qS } = c, sage = a.famille !== 'chasse', electrique = v.aide || a.fbw, ro = v.roulis;
    v.braque += -v.braque * part(dt, 0.4);
    const basse = a.fixe ? 40 : 150, arrivee = v.aide && ((v.trainK > 0.5 && (v.axe || v.penteV != null || v.h < (v.franc ? basse * 0.8 : basse))) || (v.panne && v.h < 90)); // train sorti près du sol ou de la piste, ou moteurs coupés tout en bas : l'aide guide encore
    const etait = v.franc; v.franc = Boolean(v.libre && electrique && !arrivee);
    if (v.franc !== etait) { v.tient = v.tientR = v.tientC = v.garde = v.pente = null; v.penche = false; v.vire = null; v.rouleT = 90; if (!v.franc) v.remet = false; }
    if (!electrique) return direct(v, dt, c);

    v.redresse = Boolean(v.aide && v.axe && v.sous.proche && v.h < (petit(a) ? 4 : 7) && !sp);

    // En virage serré, un avion de combat garde de l'élan : plus il ralentit, moins il cabre
    const parG = a.W / Math.max(qS * c.cla, 1), haut = angleMax(a, v.al0, v.clm, c.cla);
    const elance = v.vire ? clamp(((v.vire.plat || 1) * 1.3 * parG) / Math.max(haut - v.al0, 0.01), a.g > 5 ? lerp(0.5, 0.82, doux(1.7, 2.9, v.ve / v.vs)) : 0.82, 0.92) : 0.94; // toujours assez pour serrer plus que le virage de départ
    const plafond = v.al0 + (haut - v.al0) * (v.franc ? elance : v.aide ? 0.84 : sage ? 0.92 : 0.95);

    // ----- Roulis -----
    v.porteMax = v.nl + (plafond - v.al) / parG;
    const franc = v.franc && controleTotal(v, dt, { V, parG, haut }); if (franc) franc.n = Math.min(franc.n, Math.max(0.1, v.nl + (plafond - v.al) / parG)); // pas plus que ce que l'aile peut porter
    const combat = !franc && v.aide && a.g > 5 && v.trainK < 0.5 && !v.panne, serre = combat && virageSerre(v, dt, v.nl + (plafond - v.al) / parG);
    let P; // degrés par seconde
    if (franc) P = franc.P;
    else if (serre) P = serre.P;
    else if (v.aide) {
      let veut = sx * a.bank * clamp((v.h + 3) / 40, 0.25, 1);
      if (v.axe && Math.abs(sx) < 0.05) { // presque aligné, manche lâché : l'aide garde l'axe de la piste. Elle suit la route, pas le nez : par vent de travers, l'avion vole un peu en crabe
        const vise = v.axe.cap - clamp((v.axe.cote * 6) / Math.max(v.vsol, 20), -14, 14);
        veut = clamp(ecart(v.route, vise) * 1.4, -14, 14) * clamp((v.h - 1) / 20, 0.3, 1);
        if (v.redresse) veut += clamp(-v.cote / RAD, -1, 1) * Math.min(Math.abs(v.cote / RAD), petit(a) ? 10 : 5); // nez dans l'axe, aile basse du côté du vent
      }
      else if (!sx && (v.tientC != null ? Math.abs(ro) < 8 : Math.abs(ro) < 2 && Math.abs(v.w[0]) < 0.04)) { v.tientC ??= v.cap + v.beta; veut = clamp(ecart(v.cap, v.tientC) * 0.8, -3, 3); } // manche lâché : le cap est gardé
      if (sx || v.axe) v.tientC = null;
      P = capte(ecart(ro, veut), a.ar * (v.axe ? 2 : 1), Math.min(a.kp * 0.4, 1.9), a.g > 5 ? 75 : a.roulis);
      v.tientR = null;
    } else {
      P = sx * a.roulis;
      if (Math.abs(sx) > 0.04) { v.tientR = null; if (sage && sx * ro > 0) P *= clamp((67 - Math.abs(ro)) / 12, 0, 1); } // jamais plus de 67 degrés
      else if (sage && Math.abs(ro) > 33) { P = -Math.sign(ro) * Math.min(a.roulis, (Math.abs(ro) - 32) * 0.8); v.tientR = null; } // au-delà de 33 degrés, il revient à 33 quand on lâche
      else { v.tientR ??= Math.abs(ro) < 1.5 ? 0 : ro + (v.w[0] / RAD) * 0.25; P = clamp(ecart(ro, v.tientR), -4, 4); }
    }
    const mou = lerp(0.1, 1, v.ko.hydrau); P *= mou; // sans hydraulique, il roule et tire bien moins
    // Un avion ne se met pas à rouler d'un coup : il prend de l'élan, puis il en perd. Un gros porteur met plus d'une seconde
    // En contrôle total, l'ordinateur devance ce retard : le roulis part avec la flèche et s'arrête avec elle
    const freine = Math.abs(P) < Math.abs(v.pr) || P * v.pr < 0;
    if (franc && a.g > 5) { // avion de combat : le roulis monte et retombe en courbe, sans à-coup, un peu plus vite à l'arrêt qu'au départ
      const k = freine ? ARRET : DEPART; v.lance += (k * k * (P - v.pr) - 2 * k * v.lance) * dt; v.pr += v.lance * dt;
    } else {
      const elan = a.ar * (franc ? (freine ? 2 : 1.4) : v.axe && a.g < 5 ? 2.5 : 1) * dt, avant = v.pr; v.pr += clamp((P - v.pr) * part(dt, franc ? 0.03 : 0.07), -elan, elan);
      v.lance = franc ? v.lance + ((v.pr - avant) / dt - v.lance) * part(dt, 0.02) : 0;
    }
    const da = braquage(v, c, 0, a.Ix, a.kp, (v.pr + v.lance * (1 / a.kp + (a.g > 5 ? 0.04 : 0.05))) * RAD);

    // ----- Tangage : on demande une charge (en g), donc une courbe de la trajectoire -----
    const voulu = franc ? franc.n : serre ? serre.n : v.aide ? chargeAide(v, dt) : chargeElec(v, dt), nz = v.nz += ((mou < 1 ? clamp(voulu, 1 - 1.2 * mou, 1.08 + (a.g - 1) * mou * 0.8) : voulu) - v.nz) * part(dt, franc ? detend(v, franc, parG) : serre ? 0.16 : sage ? 0.35 : 0.12);
    const vise = clamp(v.al + clamp((nz - v.nl) * parG, -0.12, 0.12), -haut * 0.7, plafond);
    let Q = franc?.Q ?? (G / V) * (nz - U[2]) + a.kq * (franc && a.g > 5 ? 0.8 : 0.5) * (vise - v.al);
    if (v.al > plafond && franc?.Q == null) Q = Math.min(Q, (plafond - v.al) * a.kq);
    const lim = (sage ? 1.6 : 1.3) * a.tangage * RAD + 0.05, de = braquage(v, c, 1, a.Iy, a.kq * 1.6, clamp(Q, -lim, lim));
    v.tr += (clamp(v.de, -0.75, 1) - v.tr) * part(dt, 5); // le compensateur suit tout seul

    // ----- Lacet : virage coordonné ; le palonnier met l'avion en travers -----
    // L'avion roule autour de sa route, pas autour de son nez : le nez dessine un petit cercle, et l'air arrive toujours de face
    let rc = (G * -R[2]) / V + v.w[0] * Math.sin(v.al) + (sage ? 1.6 : 0.9) * (v.be + sp * (sage ? 0.12 : 0.08));
    if (v.redresse) rc = ecart(v.cap, v.axe.cap) * RAD * 0.9; // juste avant de toucher, le nez revient dans l'axe de la piste
    const dr = braquage(v, c, 2, a.Iz, franc && a.g > 5 ? 6 : sage ? (v.redresse ? 1.6 : 4) : 3, franc && a.g > 5 ? clamp(rc + 1.2 * v.be, -1.4, 1.4) : clamp(rc, -0.5, 0.5));
    return { da, de, dr };
  }

  // Contrôle total : l'avion tire vite. Quand on lâche, il détend juste assez doucement pour que le nez reste où il pointe : la route le rattrape
  function detend(v, franc, parG) {
    const combat = v.a.g > 5, vite = combat ? 0.1 : 0.25;
    if (Math.abs(franc.n) > Math.abs(v.nz) || franc.n * v.nz < 0 || Math.abs(v.w[0]) > 0.6 || v.sy < -0.04) return vite;
    return clamp((parG * v.V) / G, vite, combat ? 0.45 : 0.8);
  }
  // Aller à une inclinaison voulue et s'y arrêter en douceur : vite quand elle est loin, de plus en plus lentement en arrivant
  const capte = (e, ar, k, max) => Math.sign(e) * Math.min(Math.abs(e) * k, Math.sqrt(0.75 * ar * Math.abs(e)), max);

  // Virage d'un avion de combat avec l'aide, comme le fait un vrai pilote : pencher presque sur la tranche, puis tirer.
  // La portance (n fois le poids) fait tourner l'avion ; sa part vers le haut doit rester égale au poids, sinon il descend : cos(inclinaison) = 1 / n.
  //  ← → gardée : l'avion penche et tire de plus en plus fort. ↑ en virage : il serre à fond, jusqu'à 9 g, et perd de la vitesse.
  //  Petit appui : une retouche, l'avion se remet à plat tout seul. Appui plus long, puis lâché : il reste penché, dans un virage plus large. Flèche opposée : il se remet à plat, ou part de l'autre côté.
  function virageSerre(v, dt, nAile) {
    const { a, sx, sy } = v, ro = v.roulis, cg = Math.cos(v.gamma * RAD), parDeg = (Math.max(v.ta, 20) * RAD) / G, marge = v.ve / v.vs, tire = Math.abs(sx) > 0.04 ? Math.sign(sx) : 0;
    const agile = a.roulis * clamp(marge / 2, 0.3, 1) * (1 - 0.4 * doux(3.5, 8, Math.abs(v.n))); // chargé ou lent, il roule moins vite
    if (v.tonneau) return tonneau(v, dt, agile);
    if (tire) { v.penche = true; v.tVire = tire === v.sensV ? v.tVire + dt : 0; v.sensV = tire; v.garde = null; }
    else if (v.penche) {
      v.sensV = 0; v.tVire = 0; const lache = Math.abs(ro + v.pr * 0.12); if (v.garde == null) { v.garde = clamp(lache, 25, 60); v.retouche = lache < 45; } // l'inclinaison qu'il avait quand on a lâché
      if (lache < 25 || v.retouche || (v.axe && Math.abs(ro) < 50)) v.penche = false; // presque à plat : l'aide remet les ailes à plat et garde le cap
    }
    if (!v.penche) { v.pente = v.garde = null; return null; }
    v.tientR = v.tientC = v.tient = null; v.monte = false;

    // Pente à garder pendant le virage : celle d'avant. ↓ fait plonger, ↑ arrête d'abord la descente
    v.pente ??= Math.abs(v.gamma) < 4 ? 0 : clamp(v.gamma, a.pique, a.monte);
    if (sy < -0.04) v.pente = Math.max(a.pique, v.pente + sy * 18 * dt);
    else if (sy > 0.04 && v.pente < 0) v.pente = Math.min(0, v.pente + sy * 22 * dt);
    if (v.pente > 0 && marge < 1.9) v.pente = Math.max(0, v.pente - 7 * dt); // en montée, un virage serré mange toute la vitesse
    if (v.pente < 0 && v.h < 40 - v.vz * 5) v.pente = Math.min(0, v.pente + 30 * dt); // le sol approche : fin du plongeon

    // Charge voulue, sans dépasser ce que l'aile peut porter
    let g = tire ? 1 + (lerp(2, a.gv, doux(0.1, 1.5, v.tVire)) - 1) * Math.max(0.35, Math.abs(sx)) : 1 / Math.cos(v.garde * RAD);
    if (sy > 0.04) g = lerp(g, a.g, sy);
    const couche = lerp(25, 84, doux(4, 90, v.h)); // au ras du sol, il ne se couche pas
    g = Math.max(1.03, Math.min(g, nAile * 0.96, 1 / Math.cos(couche * RAD), 1.15 + 2.2 * Math.max(0, marge - 1.12) + 20 * Math.max(0, marge - 1.6)));
    const corr = clamp((v.pente - v.gamma) * 0.9 * parDeg, v.h > 500 ? -0.45 * g : -0.9, 0.7 * g), lift = cg + corr; // pour plonger, il passe un peu plus loin que la tranche
    // Presque sur la tranche, la pente se règle en penchant un peu plus ou un peu moins ; dans un virage large, en tirant un peu plus ou un peu moins
    const large = 1 - doux(58, 72, Math.acos(clamp(cg / g, 0, 1)) / RAD), phi = Math.acos(clamp((cg + corr * (1 - large)) / g, couche < 84 ? Math.cos(couche * RAD) : -0.4, 1)) / RAD;

    // Rouler, puis tirer : la charge suit l'inclinaison ; en passant d'un virage à l'autre, l'avion se décharge au milieu
    const cote = tire || Math.sign(ro) || 1, e = cote * phi - ro, P = capte(e, a.ar, 3.6, tire ? Math.abs(sx) * agile : Math.min(agile, 55));
    const la = cote * (ro + v.pr * 0.16), n = la > 95 && la > phi + 12 || la < -95 ? 0.6 : Math.min(g * (1 + 0.25 * large), Math.max(lift, 0.3) / Math.max(Math.cos(la * RAD), 0.05)); // la main tire un peu en avance sur l'inclinaison
    return { P, n: clamp(n, -0.5, a.g) };
  }

  // Contrôle total : l'avion fait ce que demande le manche, et rien d'autre.
  //  ← → : il roule aussi longtemps qu'on appuie, sans limite d'inclinaison. ↑ ↓ : il tire ou pousse, dans n'importe quelle position : looping, vol sur le dos.
  //  Manche lâché : il garde son inclinaison et sa pente. Presque à plat, ou presque sur le dos, il s'y pose exactement.
  //  Il ne reste que les limites du vrai avion : l'air (décrochage), les ailerons et la charge maximale.
  function controleTotal(v, dt, c) {
    const { a, sx, sy } = v, combat = a.g > 5, [F, , U] = v.ax, ro = v.roulis, marge = v.ve / v.vs, parDeg = (Math.max(v.ta, 20) * RAD) / G, p = Math.abs(v.w[0]) / RAD,
      cp = Math.cos((ro + (combat || Math.abs(ro) > 80 ? 0 : clamp(v.pr * 0.35, -12, 12))) * RAD); // avion de ligne : la main tire un peu avant que l'inclinaison soit là
    const agile = a.roulis * (combat ? clamp(marge / 2, 0.3, 1) * (1 - 0.35 * doux(3.5, 8, Math.abs(v.n))) : 1);
    const debout = Math.abs(F[2]) > 0.72; // nez presque à la verticale : « inclinaison » n'y veut plus rien dire
    v.tientC = null; v.monte = v.monte && v.haut < 120;
    if (v.ordre) { v.tient = v.tientR = v.vire = null; return { P: clamp(v.ordre.P, -agile, agile), n: clamp(v.ordre.n, -2.5, a.g) }; } // avion mené par l'ordinateur (duel.js) : il demande un roulis et une charge, et vole avec les mêmes limites que les autres
    if (combat && (v.remet || v.tonneau)) { v.qs = v.lq = 0; v.rouleA = false; v.vire = null; }
    if (v.remet) return redresse(v, dt, agile, parDeg);
    if (combat && !v.tonneau) return chasse(v, dt, c, agile, parDeg);

    // ----- Virage : c'est la portance qui tire l'avion du côté où il penche. Tirer (flèche du haut) serre le virage -----
    // L'inclinaison reste celle que la main a donnée : peu penché, tirer fait surtout monter ; très penché, tirer fait surtout tourner.
    // Au-delà de 35 degrés, l'aide corrige seulement de quelques degrés, comme un pilote qui surveille sa hauteur. Au lâcher, rien ne bouge tout seul
    const roule = Math.abs(sx) > 0.04 || v.tonneau, tire = sy > 0.04; if (sy !== v.syA) v.lache = sy < v.syA; v.syA = sy;
    if (!tire) v.roA = null; else if (roule) v.roA ??= ro;
    if (roule || sy < -0.04 || debout || !v.aide) v.vire = null;
    else if (tire && v.vire === null && !v.lache) { // la main tire vraiment : elle n'est pas en train de lâcher
      const x = Math.abs(ro), moins = v.roA != null && v.roA * ro > 0 && x < Math.abs(v.roA) - 2; v.roA = null; // l'aide ne repenche pas l'avion derrière la main
      v.vire = !moins && x > 35 && x < 105 && Math.abs(v.gamma) < 40 ? { cote: Math.sign(ro), base: x, pente: Math.abs(v.gamma) < 4 ? 0 : v.gamma } : false; // false : on tire sans correction, jusqu'à ce qu'on lâche
    } else if (!tire) { if (v.vire) { v.tientR = ro + v.pr * 0.25; v.tient = Math.abs(v.gamma - v.vire.pente) < 2 ? v.vire.pente : null; } v.vire = null; }
    if (v.vire) {
      const { cote, base, pente } = v.vire, porte = Math.cos(v.gamma * RAD) + clamp(((v.V * 0.5) / G) * (pente - v.gamma) * RAD, -0.6, 0.6), n0 = 1 / Math.max(Math.cos(base * RAD), 0.6);
      const veut = lerp(n0, Math.min(a.g, n0 + a.tangage * parDeg * 1.15), sy), marge2 = 12 * doux(35, 50, base), but = Math.acos(clamp(porte / Math.max(Math.min(veut, v.porteMax, Math.max(n0, v.nl + 0.15)), 1.02), -0.2, 0.98)) / RAD;
      v.tient = v.tientR = null; v.vire.plat = n0;
      return { P: capte(ecart(ro, cote * clamp(but, base - lerp(0.4, 1, doux(70, 90, base)) * marge2, base + marge2)), a.ar, 1.2, agile * 0.5), n: veut };
    }

    // ----- Roulis -----
    let P;
    if (v.tonneau) { // touche T : un tour complet, puis l'avion reprend l'inclinaison d'avant
      v.tT = v.pretT ? 0 : (v.tT || 0) + dt; v.pretT = v.pretT || (combat && (v.h > 500 || v.gamma > 4)) || v.gamma > a.leve || v.tT > 7 || v.sy < -0.3; // un avion lent à rouler, ou près du sol, lève d'abord le nez : il descend ensuite
      if (v.pretT) v.tourne += Math.max(0, (v.tonneau * v.w[0]) / RAD) * dt; const reste = 360 - v.tourne;
      if (reste < Math.min(28, 3 + a.roulis * 0.15) || v.sx * v.tonneau < -0.3) { v.tonneau = 0; v.pretT = false; v.tT = 0; v.tientR = v.avantT || 0; } else v.tientR = null;
      P = v.pretT ? v.tonneau * Math.min(agile, capte(Math.max(reste, 1), a.ar, combat ? 4 : 1.2, agile)) : 0;
      if (!v.pretT && v.tonneau) return { P, n: Math.min(a.g * 0.8, 1 + a.tangage * parDeg * 0.8) };
    } else if (Math.abs(sx) > 0.04) { P = sx * agile; if (v.tientR != null) v.rouleT = 0; v.rouleT += p * dt; v.tientR = null; }
    else if (debout) { P = 0; v.tientR = null; }
    else {
      // Après un grand mouvement, les ailes presque à plat s'y mettent tout à fait. Un petit appui, lui, est respecté au degré près
      if (v.tientR == null) {
        const x = ro + (v.w[0] / RAD) * Math.min(0.9, 0.07 + p / (4 * a.ar)), pres = v.rouleT < 15 ? 0.6 : 7;
        v.tientR = Math.abs(x) < pres ? 0 : Math.abs(ecart(180, x)) < pres ? 180 : x;
      }
      P = capte(ecart(ro, v.tientR), a.ar, 1.6, Math.min(agile, 60));
    }

    // ----- Charge -----
    // Sans toucher au manche : de quoi continuer tout droit, jusqu'à 45 degrés d'inclinaison (60 pour un avion de combat). Plus penché, il faut tirer, sinon le nez descend ; sur la tranche, l'aile ne porte plus et l'avion tombe
    const cg = Math.sqrt(Math.max(0, 1 - v.f[2] ** 2)), tourne = combat ? doux(60, 150, p) : doux(25, 90, p), tranche = combat && cp < 0 ? 1 - doux(110, 140, Math.abs(ro)) : 0, // un peu passé la tranche, un avion de combat laisse filer : il ne pousse pas pour tenir sa hauteur
      n0 = lerp(debout ? U[2] : cg * lerp(cp / Math.max(cp * cp, combat ? 0.25 : 0.5), cp, tranche), U[2] * 1.35, tourne);
    if (Math.abs(sy) > 0.04) {
      v.tient = null; v.relache = true;
      const mieux = a.tangage * parDeg * 1.15, n = sy > 0 ? lerp(n0, Math.min(a.g, Math.max(n0, 0) + mieux), sy) : lerp(n0, Math.max(combat ? -3.2 : -1.4, Math.min(n0, 0) - mieux), -sy);
      return { P, n };
    }
    if (debout) { v.tient = null; return { P, n: U[2] }; }
    v.relache = v.relache && (v.nz - n0 > 0.35 || (combat && p > 9 && !sx)) && (p < 25 || (combat && !sx)); // on vient de lâcher : la pente gardée sera celle d'une fois le nez rattrapé
    if (v.tient == null || Math.abs(v.gamma - v.tient) > 40 || v.relache) v.tient = Math.abs(v.gamma) < (combat ? 1.2 : 0.7) ? 0 : v.gamma; // un tonneau ne change pas la pente : l'avion la retrouve après
    if (!combat && cp > 0 && cp < 0.7 && v.gamma < v.tient) v.tient = Math.max(v.gamma, Math.min(v.tient, 0)); // très penché sans tirer, la montée est perdue : il ne la reprend pas tout seul
    if (v.aide && cp > 0.5) { // manche lâché, l'aide garde assez de vitesse
      const reste = (poussee(v) / a.W - trainee(v, clamp(v.n, 0.7, 2))) / RAD;
      if (v.panne) v.tient = plane(v);
      else if (v.monte && v.gaz > 0.6) v.tient += (clamp(reste + (marge - 1.34) * 25, 0.8, Math.min(8, a.monte * 0.6)) - v.tient) * part(dt, 1.2);
      else if (v.tient > 0.5 && marge < 1.32) v.tient += (Math.min(v.tient, Math.max(0, reste + (marge - 1.24) * 25)) - v.tient) * part(dt, 1.2);
    }
    return { P, n: n0 + clamp((v.tient - v.gamma) * (combat ? 0.45 : 0.7) * parDeg, combat ? -0.8 : -0.35, combat ? 1.2 : 0.35 * cp * cp) * clamp(cp * 2, -1, 1) * (1 - tourne) };
  }
  // Avion de combat en contrôle total : une seule règle pour monter, descendre et virer, sans changement de mode.
  //  Le manche commande la vitesse du nez. On le lâche : le nez ralentit en douceur et reste où il pointe, puis la trajectoire le rattrape.
  //  Renvoie P (roulis, degrés par seconde) et Q (tangage, radians par seconde).
  const VIF = 13; // vivacité du manche en tangage (par seconde)
  function chasse(v, dt, { V, parG, haut }, agile, parDeg) {
    const { a, sx, sy } = v, [F, , U] = v.ax, ro = v.roulis, marge = v.ve / v.vs, p = Math.abs(v.w[0]) / RAD, cp = Math.cos(ro * RAD), cg = Math.sqrt(Math.max(0, 1 - v.f[2] ** 2)), parV = G / V;
    const roule = Math.abs(sx) > 0.04, tire = sy > 0.04, pousse = sy < -0.04, vertical = doux(0.62, 0.8, Math.abs(F[2])); // vertical : le nez pointe presque vers le ciel ou vers le sol, « inclinaison » n'y veut plus rien dire

    // Flèche lâchée : l'inclinaison à garder. Après un grand mouvement, les ailes presque à plat s'y mettent tout à fait, et plus facilement
    // quand on sort d'un virage. Un petit appui, lui, est respecté au degré près
    const x = Math.abs(ro), fin = ro + (v.w[0] / RAD) * (2 / ARRET);
    if (roule) { if (!v.rouleA) { v.rouleT = 0; v.ro0 = ro; v.passe = Boolean(v.vire && sx * ro < 0); } v.rouleT += p * dt; v.tientR = null; }
    else if (vertical > 0.5) { v.tientR = null; v.rouleT = 90; } // en passant à la verticale d'un looping, l'endroit devient l'envers
    else if (v.tientR == null) {
      const y = Math.abs(fin), pres = v.rouleT < 15 ? 0.6 : Math.abs(v.ro0) > 35 && y < Math.abs(v.ro0) ? 20 : 9;
      v.tientR = y < pres ? 0 : v.rouleT > 15 && Math.abs(ecart(180, fin)) < 11 ? 180 : p > 9 ? null : fin; // il finit d'abord son élan
    }

    // ----- Virage : c'est la portance qui tire l'avion du côté où il penche -----
    // L'inclinaison reste celle que la main a donnée. Peu penché, tirer fait surtout monter ; presque sur la tranche, tirer fait tourner. Un peu trop penché, le nez descend.
    // Au-delà de 30 à 45 degrés, l'aide corrige l'inclinaison d'une vingtaine de degrés au plus, sans hâte, comme un pilote qui surveille l'horizon.
    // Une flèche de côté reprend tout de suite la main. Si elle sert à moins pencher l'avion pendant qu'on tire, l'aide ne le repenche pas derrière la main
    if (!tire) v.roA = null; else if (roule && !v.rouleA && v.tireT > 0.15) v.roA = ro;
    if (tire && (!v.tireT || v.rouleA)) v.choisit = true; // l'inclinaison du virage : celle qu'a l'avion quand la main commence à tirer, ou quand elle finit de le pencher
    v.rouleA = roule; v.tireT = tire ? v.tireT + dt : 0; if (sy !== v.syA) v.lache = sy < v.syA; v.syA = sy; // lache : la main est en train de lâcher
    const moins = v.roA != null && v.roA * ro > 0 && x < Math.abs(v.roA) - 3;
    if (roule || pousse || !v.aide || vertical > 0.5 || moins || x > 118) v.vire = null;
    else if (tire && v.choisit && !v.lache) { v.choisit = false; const base = Math.abs(v.tientR ?? fin); if (base > 28 && base < 108 && Math.abs(v.gamma) < 40) v.vire = { cote: Math.sign(fin), base, pente: Math.abs(v.gamma) < 5 ? 0 : v.gamma }; }
    else if (!tire && v.vire) { v.tientR = fin; v.tient = Math.abs(v.gamma - v.vire.pente) < 2.5 ? v.vire.pente : null; v.vire = null; } // main lâchée : l'avion reste penché comme il est
    v.serre += ((v.vire ? 1 : 0) - v.serre) * part(dt, v.vire ? 0.12 : 0.2);

    // Ce que l'aile peut porter. En virage, l'avion garde de l'élan : plus il ralentit, moins il cabre
    const plafond = v.al0 + (haut - v.al0) * lerp(0.88, lerp(0.7, 0.86, doux(1.6, 2.8, marge)), v.serre), nAile = v.nl + (plafond - v.al) / parG;

    // ----- Roulis -----
    let P, but = null;
    if (roule) P = sx * agile;
    else if (v.vire) {
      v.vire.main = Math.max(sy, (v.vire.main || 0) - dt * 1.5); const { cote, pente } = v.vire, porte = cg + clamp(((V * 0.9) / G) * (pente - v.gamma) * RAD, -1.2, 1.2), n = Math.max(1.02, Math.min(a.g, nAile, 1.5 + a.tangage * parDeg * 1.15 * v.vire.main));
      const { base } = v.vire, marge2 = 22 * doux(28, 45, base);
      but = clamp(Math.acos(clamp(porte / n, -0.2, 0.96)) / RAD, base - lerp(0.3, 1, doux(70, 90, base)) * marge2, base + marge2); v.vire.porte = porte; v.tientR = null; v.rouleT = 90; v.ro0 = ro;
      P = capte(ecart(ro, cote * but), a.ar, 2.4, 45);
    } else P = v.tientR == null ? 0 : capte(ecart(ro, v.tientR), a.ar, 3.2, Math.min(agile, 110)) * (1 - vertical);

    // ----- Tangage -----
    // Manche au milieu : de quoi continuer tout droit. À plat 1 g, sur le dos -1 g, penché à 60 degrés 2 g ; plus penché, il faut tirer, sinon le nez descend ; sur la tranche, l'aile ne porte plus et l'avion tombe
    const tourne = doux(60, 150, p), tranche = cp < 0 ? 1 - doux(110, 140, x) : 0, droit = lerp(cg * lerp(cp / Math.max(cp * cp, 0.25), cp, tranche), U[2], vertical); // un peu passé la tranche, il laisse filer : il ne pousse pas pour tenir sa hauteur
    let n0 = lerp(droit, U[2] * 1.35, tourne), rappel = 0;
    // Le manche a du poids : la vitesse du nez monte et retombe en courbe
    const veut = sy * a.tangage * (sy > 0 ? 1.15 : 0.85) * RAD; v.lq += (VIF * VIF * (veut - v.qs) - 2 * VIF * v.lq) * dt; v.qs += v.lq * dt;
    if (tire || pousse || vertical > 0.5) { v.tient = null; v.relache = true; v.garde2 = 0; }
    else {
      // On vient de lâcher : le nez ne bouge plus, la route le rattrape. Ensuite l'avion garde cette pente
      const reste = v.nl - droit;
      if (v.relache && Math.abs(reste) < 0.3 && p < 25) { v.relache = false; const g = v.gamma + ((reste * parG) / RAD) * cp; v.tient ??= Math.abs(g) < 1.2 ? 0 : g; }
      if (!v.relache && (v.tient == null || Math.abs(v.gamma - v.tient) > 40)) v.tient = Math.abs(v.gamma) < 1.2 ? 0 : v.gamma; // un tonneau ne change pas la pente : l'avion la retrouve après
      v.garde2 += ((v.relache ? 0 : 1) - v.garde2) * part(dt, 0.4);
      const T = (parG * V) / G; // temps que met la route pour rattraper le nez : long à basse vitesse, l'aide le raccourcit un peu
      rappel = lerp(Math.max(0.2, 1.3 - 1 / T) + 0.15 * doux(20, 60, x), 1.3, v.garde2); rappel = lerp(rappel, 2.6, doux(25, 90, p) * clamp(reste, 0, 1)); // avant de rouler pour sortir d'un virage, il se décharge
      if (v.aide && cp > 0.5 && v.tient != null) { // manche lâché, l'aide garde assez de vitesse
        const pousseReste = (poussee(v) / a.W - trainee(v, clamp(v.n, 0.7, 2))) / RAD;
        if (v.panne) v.tient = plane(v);
        else if (v.monte && v.gaz > 0.6) v.tient += (clamp(pousseReste + (marge - 1.34) * 25, 0.8, Math.min(8, a.monte * 0.6)) - v.tient) * part(dt, 1.2);
        else if (v.tient > 0.5 && marge < 1.32) v.tient += (Math.min(v.tient, Math.max(0, pousseReste + (marge - 1.24) * 25)) - v.tient) * part(dt, 1.2);
      }
      if (v.tient != null) n0 += clamp((v.tient - v.gamma) * 0.45 * parDeg, -0.8, 1.2) * clamp(cp * 2, -1, 1) * (1 - tourne) * v.garde2;
    }
    // Limites : l'aile et la charge. Le nez ralentit en s'en approchant, il ne bute pas dessus
    const la = x + v.pr * Math.sign(ro) * 0.1, nHaut = v.vire ? lerp(a.g, Math.min(a.g, but != null && la > but - 1 ? a.g : (v.vire.porte + 0.7) / Math.max(Math.cos(la * RAD), 0.05)), v.serre) : v.passe && roule && tire && x < 90 ? lerp(1.4, a.g, doux(45, 80, x)) : a.g; // en virage, il penche d'abord et la charge suit ; en passant d'un virage à l'autre, il se décharge au milieu
    const nBas = lerp(-2.8, 0.2, cp > 0 ? doux(25, 60, x) : 0), route = parV * (v.nl - U[2]);
    const fort = route + 3.6 * (Math.min(plafond, v.al + (nHaut - v.nl) * parG) - v.al), faible = route + 3.6 * (Math.max(v.al0 - (haut - v.al0) * 0.6, v.al + (nBas - v.nl) * parG) - v.al);
    const Q = v.qs + parV * (n0 - U[2]) + rappel * clamp((n0 - v.nl) * parG, -0.3, 0.3);
    return { P, Q: Math.max(faible, adoucit(Q, fort)), n: v.nl };
  }
  const adoucit = (a, b, e = 0.06) => (a + b - Math.sqrt((a - b) ** 2 + e * e)) / 2; // le plus petit des deux, sans angle vif

  // Touche E : l'avion se remet à plat tout seul, d'où qu'il parte. Il roule d'abord vers l'endroit, puis tire. Toucher au manche l'arrête
  function redresse(v, dt, agile, parDeg) {
    const { a } = v, combat = a.g > 5, ro = v.roulis, cp = Math.cos(ro * RAD), U = v.ax[2];
    v.tient = v.tientR = v.vire = null; v.tonneau = 0;
    // Le manche peut finir de revenir au milieu : seul un nouveau geste, ou une flèche gardée, reprend la main
    const tenu = Math.abs(v.sx) > 0.3 || Math.abs(v.sy) > 0.3; v.remetT = tenu ? v.remetT + dt : 9;
    if ((tenu && v.remetT > 0.4) || (Math.abs(ro) < 2 && Math.abs(v.gamma) < 1)) { v.remet = false; if (Math.abs(ro) < 6) v.tientR = 0; if (Math.abs(v.gamma) < 2) v.tient = 0; }
    if (Math.abs(v.ax[0][2]) > 0.93) return { P: 0, n: Math.min(a.g * 0.7, 1 + a.tangage * parDeg) }; // nez à la verticale : tirer d'abord, il n'y a ni endroit ni envers
    const tire = clamp(-v.gamma * 0.6 * parDeg, combat ? -2.5 : -0.6, combat ? 5 : 1.4), haut = doux(0.2, 0.8, cp); // on ne tire qu'une fois les ailes presque à plat
    return { P: capte(ecart(ro, 0), a.ar, combat ? 4 : 1.4, agile), n: lerp(U[2] * 0.6, 1 / Math.max(cp, 0.5) * Math.cos(v.gamma * RAD) + tire, haut) };
  }

  // Tonneau : un tour complet autour du nez, puis les ailes reviennent à plat. Le nez est un peu levé avant, sinon l'avion finit en descente
  function tonneau(v, dt, agile) {
    const c = v.tonneau, reste = 360 - v.tourne; v.tourne += Math.max(0, (c * v.w[0]) / RAD) * dt; v.tVire = 0; v.penche = false;
    if (reste < 28 || v.sx * c < -0.3 || v.h < 60) { v.tonneau = 0; v.pente = null; return null; }
    const haut = v.ax[2][2], leve = clamp(1 - v.tourne / 25, 0, 1); // une petite traction au départ
    return { P: c * Math.min(agile, capte(reste, v.a.ar, 4, agile)), n: haut * (haut > 0 ? 1.25 : 0.5) + leve * 2.6 };
  }

  // Avion classique sans aide : les touches bougent directement les gouvernes. Plus on va vite, plus le manche est dur
  function direct(v, dt, c) {
    const { a, sx, sy, sp } = v, { V, qS } = c, [, R] = v.ax;
    v.tient = v.tientR = null;
    const taux = ((a.cld / Math.abs(a.clp)) * 2 * V) / a.b / RAD, da = sx * clamp((a.roulis * 1.25) / Math.max(taux, 1), 0.1, 1);
    const stable = Math.abs(a.cma) + (Math.abs(a.cmq) * 0.25 * RHO * v.sigma * a.S * a.c * G * c.cla) / a.W, gParDe = ((a.cme / stable) * c.cla * qS) / a.W;
    // Manche en butée : de quoi dépasser un peu le décrochage, ou environ 1,5 g de plus, pas davantage. Un vrai pilote sent l'effort et ne tire pas plus
    const reste = angleMax(a, v.al0, v.clm) - (entre(a.al1, v.voletsK) + (a.cme * v.tr) / Math.abs(a.cma)), butee = Math.min(clamp((Math.min(a.g - 1, 2.6) * 0.62) / Math.max(gParDe, 0.1), 0.08, 1), (Math.max(reste, 0.07) * 1.2 * Math.abs(a.cma)) / a.cme);
    const de = v.tr + (sy < 0 ? 0.55 : 1) * sy * butee;
    const plat = (G * -R[2]) / V, petitAvion = petit(a);
    const dr = petitAvion && !v.piedsAuto ? sp : sp * clamp(60 / V, 0.15, 1) + clamp(braquage(v, c, 2, a.Iz, 1.4, plat + (v.piedsAuto ? 0.9 * v.be : 0)), v.piedsAuto ? -1 : -0.3, v.piedsAuto ? 1 : 0.3); // amortisseur de lacet
    return { da, de, dr };
  }

  // Charge qui garde la pente quand l'avion penche
  // Le pilote sent l'inclinaison venir : il tire un peu avant qu'elle soit là, sinon l'avion descend au début du virage
  const droit = (v, max) => { const ro = v.roulis + clamp(v.pr * 0.4, -14, 14); return Math.abs(ro) > 90 ? Math.max(0, v.ax[2][2]) : Math.cos(v.gamma * RAD) / Math.max(Math.cos(max * RAD), Math.cos(ro * RAD)); };

  // Sans l'aide, commandes électriques : manche lâché, l'avion garde sa pente ; près du sol, il faut tirer doucement pour arrondir
  function chargeElec(v) {
    const { a, sy } = v, sage = a.famille !== 'chasse', d = droit(v, sage ? 33 : 60), parDeg = (Math.max(v.ta, 20) * RAD) / G;
    if (Math.abs(sy) > 0.04) {
      v.tient = null;
      const max = (sage && v.voletsK > 0.5 ? 2 : a.g) - 1, dn = Math.min(max, a.tangage * parDeg);
      return clamp(d + sy * (sy > 0 ? dn : Math.min(dn, sage ? 1.2 : 3)), sage ? -0.2 : -2.5, max + 1);
    }
    v.tient ??= v.gamma + (v.w[1] / RAD) * 0.2;
    if (sage && v.h < 15 && v.vz < 0 && v.trainK > 0.9) return d - 0.012; // comme sur un Airbus : à 50 pieds, le nez veut redescendre un peu
    return d + clamp((v.tient - v.gamma) * 0.7 * parDeg, -0.25, 0.25);
  }

  // Avec l'aide : pente limitée, vitesse surveillée, arrondi automatique
  function chargeAide(v, dt) {
    const { a, f } = v, parDeg = (Math.max(v.ta, 20) * RAD) / G, marge = v.ve / v.vs, reste = poussee(v) / a.W - trainee(v, clamp(v.n, 0.7, 2)) - f[2], perd = reste < 0.005, raide = Math.abs(v.roulis) > 66;
    const dispo = (reste + f[2]) / RAD; // pente que les moteurs peuvent tenir sans perdre de vitesse
    let { sy } = v;
    if (sy > 0) sy *= clamp((Math.min(a.monte, dispo + Math.max(0, marge - 1.16) * 50) - v.gamma) / 4, 0, 1) * clamp((marge - 1.14) / 0.12, 0, 1);
    if (sy < 0) sy *= clamp((v.gamma - a.pique) / 4, 0, 1);
    const d = droit(v, 66), dn = Math.min(a.g - 0.8, a.tangage * parDeg);
    let n = d + sy * (sy > 0 ? dn : Math.min(dn, a.g > 5 ? 1.7 : 0.7)); // un chasseur accepte de plonger franchement
    // Manche lâché : la pente est tenue ; presque à plat, l'avion se met en palier
    if (Math.abs(sy) > 0.04 || v.plein || v.perdu > 0.2 || raide) v.tient = null;
    else {
      v.tient ??= Math.abs(v.gamma) < (a.g > 5 ? 0.4 : 0.7) ? 0 : v.gamma;
      if (v.penteV != null) v.tient = v.penteV; // vers le porte-avions, l'aide garde la pente jusqu'au pont : on n'arrondit pas
      if (v.panne) v.tient = plane(v); // moteurs coupés : l'aide baisse le nez pour garder la vitesse de plané
      if (v.tient < 0 && v.trainK < 0.1 && !v.panne && v.h < 140) v.tient = Math.max(v.tient, Math.min(0, (20 - v.h) * 0.05)); // train rentré, au ras du sol : l'aide se remet à plat vers 20 m
      if (v.monte && v.gaz > 0.6) v.tient += (clamp(dispo + (marge - 1.34) * 25, 0.8, Math.min(8, a.monte * 0.6)) - v.tient) * part(dt, 1.2); // juste après le décollage, l'aide continue à monter, en gardant une bonne vitesse
      else if (v.tient > 0.5 && marge < 1.32) v.tient += (Math.min(v.tient, Math.max(0, dispo + (marge - 1.24) * 25)) - v.tient) * part(dt, 1.2); // montée trop raide : l'aide baisse un peu le nez
      n += clamp((v.tient - v.gamma) * 0.75 * parDeg, a.g > 5 ? -0.6 : -0.22, 0.22);
    }
    if (v.plein && v.gamma > -4) n = Math.min(n, d - 0.05 - 0.4 * clamp(1.12 - marge, 0, 0.3)); // trop lent : le nez descend un peu
    if (perd && marge < 1.24 && v.gamma > 1) n = Math.min(n, d - clamp((1.24 - marge) * 1.5, 0, 0.16));
    if (v.haut > 120) v.monte = false;
    // Arrondi : juste avant de toucher, l'aide freine la descente. Hauteur et pente de la piste elle-même, pas celles du ravin juste avant
    const { hPiste, pentePiste: pp = v.sous.pente } = v.sous, hp = hPiste == null ? v.h : v.h + v.sous.h - hPiste, pente = pp[0] * f[0] + pp[1] * f[1], sol = v.V * pente, approche = v.vz - sol;
    const amerrit = v.panne && v.sous.eau && v.trainK < 0.1; // moteurs en panne au-dessus de l'eau : l'aide arrondit aussi
    if ((!amerrit && (v.trainK < 0.9 || !v.sous.proche)) || hp > 25 || v.gaz > 0.9 || v.sous.pont) v.arrondi = false;
    else if (hp < Math.max(petit(a) ? 7 : 11, -3.4 * approche) && approche < 0) v.arrondi = true;
    if (v.arrondi && v.sy > -0.3) {
      const doux = -(0.55 + (0.2 + 2.5 * Math.max(0, pente)) * Math.max(0, hp)) + sol, ne = v.nl - d, vif = 1 + 12 * Math.max(0, pente), e = doux - v.vz - ((petit(a) ? 0.3 : 0.55) * G * ne) / vif; // on tient compte de ce que l'avion est déjà en train de faire : sinon, il ondule
      if (e > 0) n = Math.max(n, d + clamp(e * 0.13 * vif, 0, (petit(a) || a.g > 5 ? 0.35 : 0.22) + 2 * Math.max(0, pente)));
      else n = Math.min(n, d + clamp(e * (pente > 0.02 ? 0.16 : 0.1), -0.12 - 1.6 * Math.max(0, pente) * clamp((4 - hp) / 2, 0, 1), 0)); // ne pas flotter au-dessus de la piste, même quand elle monte
      if (v.h < (petit(a) ? 4 : 9) || (pente > 0.02 && hp < 9)) { if (v.auto) { v.gaz = Math.min(v.gaz, 0.6); v.auto = null; } if (v.gaz < 0.7) v.gaz = Math.max(0, v.gaz - dt * 0.3); }
      v.tient = null;
    }
    return clamp(n, a.g > 5 ? -0.8 : 0.1, a.g);
  }

  // Au sol : roue avant, direction, et lever du nez au décollage
  function auSol(v, dt, c) {
    const { a, sx, sy, sp } = v, { piste } = v.sous, V = v.vsol, [, qq, r] = v.w, ordre = clamp(sx + sp, -1, 1);
    v.tient = v.tientR = null;
    const vire = petit(a) ? 0.14 : 0.2, maxR = Math.min(0.24, (vire * G) / Math.max(V, 1)), maxB = clamp(Math.atan((1.2 * vire * G * a.empat) / Math.max(V * V, 1)), 0.012, 1.05); // plus on roule vite, moins la roue avant tourne
    let rc = ordre * maxR, br = V < 4 ? ordre * maxB : clamp(Math.atan(((rc + 0.6 * (rc - r)) * a.empat) / V), -maxB, maxB), dr = clamp((rc - r) * 6 + rc * 3, -1, 1); // les pieds du pilote amortissent les embardées
    if (v.aide) {
      if (Math.abs(ordre) < 0.03 && piste && V > 2.5) { // l'aide garde l'axe de la piste
        const vise = piste.axe - clamp(piste.cote * 0.45, -5, 5) * clamp(40 / Math.max(V, 1), 0.4, 1);
        const e = ecart(v.cap, vise) * RAD; v.iL = clamp(v.iL + e * dt * 0.8, -0.12, 0.12); // l'hélice ou le vent tirent toujours du même côté : l'aide s'y habitue
        rc = clamp(e * 0.9 + v.iL, -maxR, maxR);
      }
      br = clamp(Math.atan(((rc + 0.6 * (rc - r)) * a.empat) / Math.max(V, 1.5)), -maxB, maxB);
      dr = clamp((rc - r) * 9 + rc * 3 + v.iL * 5, -1, 1);
    }
    v.braque += clamp(br - v.braque, -0.7 * dt, 0.7 * dt);
    const da = clamp(-v.roulis * 0.12 + (v.aide ? 0 : sx * 0.4), -1, 1); // tant que les roues touchent, les ailes restent à plat

    // Nez : il se lève quand la vitesse suffit. Avec l'aide, un seul appui suffit, et elle le lève aussi si l'on attend trop
    const assez = v.vi > a.vr * 0.94 && v.trainK > 0.9 && !v.posee, gros = a.famille === 'gros' || a.famille === 'ligne';
    if (!v.aide || !assez || sy < -0.3 || v.gaz < 0.6) v.rotation = false;
    else if (sy > 0.3 || v.vi > a.vr * 1.08) v.rotation = true;
    const taux = gros ? 3 : petit(a) ? 5 : a.famille === 'chasse' ? 7 : 4, limite = a.queue - (v.airT > 0 ? 1 : 2.2), leve = braquage(v, c, 1, a.Iy, a.kq, 0);
    let de;
    if (v.aide) {
      if (v.rotation) de = leve + (a.Iy * a.kq * clamp((limite - v.th) * 1.2, -2, taux) * RAD) / Math.max(c.mCom[1], 1);
      else if (v.posee && v.th > 1) de = leve - (a.Iy * a.kq * 2 * RAD) / Math.max(c.mCom[1], 1); // la roue avant est reposée en douceur
      else de = v.vi > a.vr * 0.5 && !petit(a) ? -0.22 : 0;
    } else if (a.fbw && v.vi > a.vr * 0.8 && (sy > 0.05 || v.th > 2.5) && !(v.posee && sy < 0.05)) de = leve + (a.Iy * a.kq * (sy > 0.05 ? Math.min(sy * taux * 1.3, (a.queue + 3 - v.th) * 1.5) : -1.2) * RAD) / Math.max(c.mCom[1], 1);
    else de = v.tr * (a.fbw ? 0 : 1) + sy - (sy > 0 ? Math.max(0, qq / RAD - taux) * 0.09 + Math.max(0, v.th - limite + 3) * 0.12 : 0) - (Math.abs(sy) < 0.05 && v.posee ? 0.05 : 0);
    void qq;
    return { da, de, dr };
  }

  // Axes de l'avion dessiné : gauche, haut, avant
  const axes = (v) => [v.ax[1].map((q) => -q), v.ax[2], v.ax[0]];

  return { fiche, cree, pas, axes, poussee, pousseeMax, regime: regimePour, trainee, regleMoteurs, bras, densite, son, connus: Object.keys(AVIONS), KT, FT, G };
})();
