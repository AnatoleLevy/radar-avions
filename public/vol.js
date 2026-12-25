// =====================================================================
//  Modèle de vol du simulateur (simulateur.js) : aucune image ici, seulement les calculs
//
//  L'avion est un point qui avance, porté par ses ailes. À chaque instant on calcule :
//   - la poussée des moteurs (plus faible en altitude) et la traînée (vitesse, virage, volets, train) ;
//   - la portance disponible : elle dépend du carré de la vitesse. En dessous de la vitesse de
//     décrochage, l'aile ne porte plus assez et l'avion tombe ;
//   - la trajectoire : montée, descente et virage, à partir de ces forces.
//  Vol simplifié : pas de vent, pas de carburant, un poids habituel. Les vitesses de chaque avion sont
//  arrondies : c'est fait pour s'amuser et comprendre, pas pour apprendre à piloter un vrai avion.
//
//  axe : { cap, cote }, donné par simulateur.js quand l'avion est presque aligné avec la piste visée ; cote en
//  mètres à droite de l'axe. Avec l'aide, l'avion y reste tout seul quand on lâche le manche.
//
//  Repère : x et y sur la carte (voir monde.bouge), z en mètres au-dessus de la mer.
//  Vecteurs [est, nord, haut] : f = où va l'avion, u = vers où ses ailes le portent.
// =====================================================================
'use strict';

globalThis.VOL = (function () {
  const G = 9.80665, KT = 0.514444, FT = 0.3048, RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ajoute = (a, k, b) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const norme = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const entre = (T, k) => { const i = clamp(Math.floor(k), 0, T.length - 2); return lerp(T[i], T[i + 1], k - i); };
  const ecart = (de, a) => ((((a - de) % 360) + 540) % 360) - 180;

  // Densité de l'air par rapport au niveau de la mer (atmosphère standard)
  const densite = (z) => (z < 11000 ? Math.pow(1 - 2.25577e-5 * Math.max(z, -500), 4.2559) : 0.2971 * Math.exp(-(z - 11000) / 6341.6));
  const son = (z) => Math.sqrt(401.87 * Math.max(216.65, 288.15 - 0.0065 * z)); // vitesse du son, m/s

  // ---------------------------------------------------------------------
  // Familles d'avions. finesse : mètres parcourus pour un mètre perdu, moteurs coupés ; tw : poussée / poids ;
  // pw : puissance / poids des avions à hélice (m/s) ; g : charge maximale ; roulis et tangage en degrés par seconde ;
  // bank, monte, pique : limites de l'aide au pilotage ; as : angle de l'aile au décrochage ; regime : temps de réponse des moteurs
  // ---------------------------------------------------------------------
  const FAMILLES = {
    ligne: { finesse: 17, tw: 0.29, g: 2.5, roulis: 21, tangage: 3.2, tau: 0.45, bank: 33, monte: 18, pique: -11, as: 13, a0: [-2, -4.5, -6], regime: 1.6, vmax: 345, mach: 0.85, queue: 11.5 },
    gros: { finesse: 18, tw: 0.28, g: 2.5, roulis: 17, tangage: 2.7, tau: 0.55, bank: 30, monte: 16, pique: -10, as: 13, a0: [-2, -4.5, -6], regime: 1.9, vmax: 350, mach: 0.88, queue: 11 },
    turbo: { finesse: 15, tw: 0.32, pw: 18, g: 2.5, roulis: 24, tangage: 3.6, tau: 0.4, bank: 33, monte: 15, pique: -11, as: 14, a0: [-2, -5, -7], regime: 0.8, vmax: 255, mach: 0.6, queue: 10 },
    affaires: { finesse: 15, tw: 0.38, g: 2.8, roulis: 36, tangage: 4, tau: 0.36, bank: 38, monte: 22, pique: -13, as: 14, a0: [-2, -4, -5.5], regime: 1.2, vmax: 330, mach: 0.88, queue: 12 },
    leger: { finesse: 9.5, tw: 0.3, pw: 11, g: 3.8, roulis: 60, tangage: 7, tau: 0.25, bank: 45, monte: 9, pique: -16, as: 16, a0: [-3, -5, -8], regime: 0.4, vmax: 170, mach: 0.4, queue: 12 },
    rapide: { finesse: 12, tw: 0.33, pw: 17, g: 3.8, roulis: 52, tangage: 6.5, tau: 0.28, bank: 45, monte: 12, pique: -16, as: 15, a0: [-3, -5, -7], regime: 0.6, vmax: 250, mach: 0.55, queue: 12 },
    chasse: { finesse: 9, tw: 0.95, g: 7.5, roulis: 130, tangage: 15, tau: 0.22, bank: 60, monte: 55, pique: -45, as: 24, a0: [-1, -2, -3], regime: 0.9, vmax: 720, mach: 1.8, queue: 14 },
    ecole: { finesse: 11, tw: 0.45, g: 7, roulis: 100, tangage: 12, tau: 0.25, bank: 60, monte: 22, pique: -35, as: 17, a0: [-2, -4, -6], regime: 0.9, vmax: 480, mach: 0.85, queue: 13 },
  };
  // Pour chaque modèle 3D : famille, vitesse d'approche habituelle en nœuds (arrondie), et ce qui le distingue
  const AVIONS = {
    a221: ['ligne', 130], a220: ['ligne', 135], a319: ['ligne', 130], narrow: ['ligne', 137], a321: ['ligne', 142], a19n: ['ligne', 130], a20n: ['ligne', 137], a21n: ['ligne', 142],
    b733: ['ligne', 138], b737: ['ligne', 132], b738: ['ligne', 144], b739: ['ligne', 147], b37m: ['ligne', 134], b38m: ['ligne', 144], b39m: ['ligne', 149], b752: ['ligne', 137, { tw: 0.33 }], md80: ['ligne', 138],
    e145: ['ligne', 130], e170: ['ligne', 126], e190: ['ligne', 130], e295: ['ligne', 130], crj2: ['ligne', 140], rearjet: ['ligne', 141], b146: ['ligne', 120, { vmax: 300 }],
    a332: ['gros', 137], wide: ['gros', 138], a339: ['gros', 138], quad4: ['gros', 140, { tw: 0.24, monte: 12 }], a346: ['gros', 150], a350: ['gros', 140], a35k: ['gros', 147], jumbo4: ['gros', 138], b747: ['gros', 153], b748: ['gros', 155],
    b763: ['gros', 142], b772: ['gros', 138], b77l: ['gros', 145], b777: ['gros', 149], b788: ['gros', 144], b789: ['gros', 148], b78x: ['gros', 152], tri: ['gros', 155],
    b707: ['gros', 135], kc135: ['gros', 135], e3: ['gros', 135], cargo4: ['gros', 125], b52: ['gros', 135, { tw: 0.3 }], b1: ['gros', 155, { tw: 0.42, vmax: 500, mach: 1.2, g: 3, roulis: 30, bank: 45 }], b2: ['gros', 130, { finesse: 21 }],
    at45: ['turbo', 105], turboprop: ['turbo', 113], dh8d: ['turbo', 122, { vmax: 285 }], a400: ['turbo', 120, { tw: 0.36, pw: 30, vmax: 300, mach: 0.72 }], turboprop4: ['turbo', 120, { pw: 21 }], p3: ['turbo', 125, { pw: 24, vmax: 300 }],
    bimoteur: ['rapide', 103, { vmax: 260 }], twinotter: ['rapide', 75, { vmax: 165, pw: 15 }],
    global: ['affaires', 118], gulfstream: ['affaires', 120], falcon3: ['affaires', 115], falcon2: ['affaires', 112], bizjet: ['affaires', 122], cl60: ['affaires', 125], citation: ['affaires', 107, { vmax: 278, mach: 0.74 }],
    c56x: ['affaires', 112, { vmax: 305 }], phenom: ['affaires', 108, { vmax: 320 }], h25b: ['affaires', 118], learjet: ['affaires', 124], lj35: ['affaires', 125],
    light: ['leger', 62, { vmax: 160 }], pa28: ['leger', 66, { vmax: 160 }], legerbas: ['leger', 80, { pw: 15, vmax: 200 }], be36: ['leger', 80, { pw: 14, vmax: 200 }], da40: ['leger', 70, { finesse: 11 }], da42: ['leger', 78, { pw: 13, vmax: 190 }],
    pa44: ['leger', 75, { pw: 13, vmax: 200 }], bipiston: ['leger', 95, { pw: 15, vmax: 220 }], tbm: ['rapide', 85, { vmax: 266 }], pc12: ['rapide', 85, { vmax: 240 }], c208: ['rapide', 75, { pw: 13, vmax: 175 }],
    delta: ['chasse', 125], mirage2000: ['chasse', 145], typhoon: ['chasse', 130, { tw: 1.05 }], fighter: ['chasse', 140], fighter2: ['chasse', 135], f15: ['chasse', 135, { tw: 1.05 }], f22: ['chasse', 135, { tw: 1.1 }], f35: ['chasse', 140, { tw: 0.87, mach: 1.6 }],
    a10: ['ecole', 125, { tw: 0.36, monte: 13, vmax: 420, mach: 0.75 }], alphajet: ['ecole', 115], jetecole: ['ecole', 115], t38: ['ecole', 155, { tw: 0.6, vmax: 600, mach: 1.3 }], trainer: ['ecole', 100, { tw: 0.45, pw: 34, monte: 15, vmax: 370, mach: 0.72 }], u2: ['affaires', 80, { finesse: 25, vmax: 220, mach: 0.8, roulis: 14, bank: 25 }],
  };
  function fiche(id) {
    const A = AVIONS[id];
    if (!A) return null;
    const f = FAMILLES[A[0]], a = { id, famille: A[0], ...f, vref: A[1], ...A[2] };
    const s0 = (a.vref * KT) / 1.25; // vitesse de décrochage, volets sortis (m/s)
    a.vs = [s0 * 1.28, s0 * 1.1, s0];
    a.vr = Math.round((a.vs[1] * 1.08) / KT); // vitesse où l'on lève le nez au décollage (nœuds)
    a.vfe = [9999, Math.round(a.vref * 1.65), Math.round(a.vref * 1.4)]; // vitesses maximales avec les volets
    a.vle = Math.round(a.vref * 1.9);
    a.helice = Boolean(a.pw);
    return a;
  }

  // ---------------------------------------------------------------------
  // Un vol. monde : { sol(x, y) -> { h, pente: [vers l'est, vers le nord], piste, eau }, bouge(vol, est, nord) }
  // pattes : distance entre le centre de l'avion et le bas des roues ; recul : roues principales derrière le centre
  // ---------------------------------------------------------------------
  function cree(id, { x, y, z, cap, vitesse = 0, pente = 0, roulis = 0, sol, volets = 0, train = true, gaz = 0, pattes = 3, recul = 1, aide = true }, monde) {
    const a = fiche(id), c = cap * RAD, g = pente * RAD, r = roulis * RAD;
    const f = [Math.sin(c) * Math.cos(g), Math.cos(c) * Math.cos(g), Math.sin(g)], droite = [Math.cos(c), -Math.sin(c), 0], haut = croix(droite, f);
    const v = {
      a, monde, x, y, z, V: vitesse, f, u: ajoute(haut.map((q) => q * Math.cos(r)), Math.sin(r), droite), n: Math.cos(g), p: 0, N: gaz, gaz, sol, th: 0, alpha: 0,
      volets, voletsK: volets, train, trainK: train ? 1 : 0, frein: false, freinK: 0, pattes, recul, aide, auto: null, axe: null, fini: null, contact: null, plein: false, tropLent: false, cap, sx: 0, sy: 0, secoue: 0, roule: 0,
    };
    mesure(v);
    if (!sol) { v.n = Math.cos(g); v.alpha = angle(v, v.q); v.th = pente + v.alpha; }
    return v;
  }
  const angle = (v, q) => { const a0 = entre(v.a.a0, v.voletsK); return a0 + (v.a.as - a0) * clamp(v.n / Math.max(q, 0.05), -0.6, 1); };
  const roues = (v) => v.pattes + v.recul * Math.sin(Math.max(0, v.th) * RAD);

  // Vitesse lue par le pilote (celle de l'air sur l'avion), portance disponible, hauteur, angles
  function mesure(v) {
    const { f, u } = v, r = croix(f, u);
    v.sigma = densite(v.z);
    v.ve = v.V * Math.sqrt(v.sigma);
    v.vi = v.ve / KT;
    v.mach = v.V / son(v.z);
    v.vs = entre(v.a.vs, v.voletsK);
    v.q = (v.ve / v.vs) ** 2;
    v.vz = v.V * f[2];
    v.gamma = Math.asin(clamp(f[2], -1, 1)) / RAD;
    v.roulis = Math.atan2(-r[2], u[2]) / RAD;
    if (Math.hypot(f[0], f[1]) > 0.12) v.cap = (Math.atan2(f[0], f[1]) / RAD + 360) % 360;
    v.sous = v.monde.sol(v.x, v.y);
    v.h = v.z - roues(v) - v.sous.h;
  }

  // Poussée et traînée, rapportées au poids de l'avion
  function poussee(v, N = 1) {
    const { a } = v, t = a.pw ? Math.min(a.tw, a.pw / Math.max(v.V, 1)) * Math.pow(v.sigma, 0.6) : a.tw * Math.pow(v.sigma, 0.75) * (a.famille === 'chasse' ? 1 : 1 - 0.3 * Math.min(1, v.mach));
    return t * N;
  }
  function trainee(v, n) {
    const { a } = v, vmd = a.vs[0] * 1.35, k = Math.max(v.ve, 1) / vmd, r = (v.ve / (a.vref * KT)) ** 2;
    const vite = Math.max(0, v.vi / a.vmax - 1, v.mach / a.mach - 1);
    return (k * k + (n * n) / Math.max(k * k, 0.09)) / (2 * a.finesse) + r * ((a.fixe ? 0 : 0.024 * v.trainK) + entre([0, 0.013, 0.038], v.voletsK) + 0.06 * v.freinK) + 2.6 * vite + 8 * vite * vite;
  }

  function pas(v, dt) {
    if (v.fini) return;
    const { a } = v, S = v.sol;
    v.voletsK += clamp(v.volets - v.voletsK, -dt * 0.35, dt * 0.35);
    v.trainK += clamp((v.train ? 1 : 0) - v.trainK, -dt * 0.25, dt * 0.25);
    v.freinK += ((v.frein ? 1 : 0) - v.freinK) * part(dt, 0.35);

    // Moteurs. « auto » : la vitesse demandée est tenue toute seule
    if (v.auto && !S) {
      const veut = trainee(v, v.n) + v.f[2] + clamp((v.auto - v.vi) * KT * 0.035, -0.12, 0.14);
      v.gaz = clamp(veut / Math.max(poussee(v), 0.01), 0, 1);
    }
    v.plein = v.aide && !S && v.vi < (v.vs / KT) * 1.12 && v.h > 15; // trop lent : l'aide met les gaz à fond
    v.N += ((v.plein ? 1 : Math.max(0.05, v.gaz)) - v.N) * part(dt, a.regime);
    if (S) roule(v, dt); else vole(v, dt);
    mesure(v);
    v.secoue *= Math.exp(-dt / 0.25);
  }

  // En vol
  function vole(v, dt) {
    const { a, f, u } = v, w = Math.min(1.2, G / Math.max(v.V, 12)), cosg = Math.max(0.05, Math.hypot(f[0], f[1]));
    let { sx, sy } = v;
    const maxN = Math.min(v.q, a.g);

    // Roulis. Avec l'aide : l'inclinaison est limitée, et l'avion se remet à plat quand on lâche
    let p;
    if (v.aide) {
      let veut = sx * a.bank * clamp((v.h + 3) / 40, 0.25, 1);
      if (v.axe && Math.abs(sx) < 0.05) { // presque aligné avec la piste, manche lâché : l'aide garde l'axe, en penchant très peu
        const vise = v.axe.cap - clamp((v.axe.cote * 4.4) / Math.max(v.V, 20), -10, 10); // revenir vers l'axe en une dizaine de secondes
        veut = clamp(ecart(v.cap, vise) * 1.5, -12, 12) * clamp((v.h - 2) / 25, 0.2, 1);
      }
      p = clamp(ecart(v.roulis, veut) * clamp(0.9 / a.tau, 1.6, 3.6), -a.roulis, a.roulis); // un petit avion répond plus vite qu'un gros
    } else p = sx * a.roulis;
    p *= clamp(v.q / 1.2, 0.25, 1); // gouvernes molles à basse vitesse
    v.p += (p - v.p) * part(dt, a.tau * 0.25);

    const marge = (v.vi * KT) / v.vs, perd = poussee(v, v.N) - trainee(v, v.n) - f[2] < 0.005; // marge avant le décrochage ; l'avion perd-il de la vitesse ?
    // Tangage. Sans toucher au manche, l'avion garde sa pente
    if (v.aide) {
      if (sy > 0) sy *= clamp((a.monte - v.gamma) / 4, 0, 1) * clamp((marge - 1.12) / 0.14, 0, 1);
      if (sy < 0) sy *= clamp((v.gamma - a.pique) / 4, 0, 1);
    }
    const raide = Math.abs(v.roulis) > 66;
    let droit = raide ? u[2] : cosg / Math.max(0.4, Math.cos(v.roulis * RAD)); // portance qui garde la pente
    if (raide) droit = Math.max(droit, 0);
    const dn = Math.min(a.g - 0.8, (a.tangage * RAD) / w);
    let n = droit + sy * (sy > 0 ? dn : Math.min(dn, v.aide ? 0.7 : 1.8));
    // Manche lâché : la pente est tenue exactement ; presque à plat, l'avion se met en palier
    if (Math.abs(sy) > 0.04 || v.plein || v.tropLent || raide || !v.aide) v.tient = null;
    else {
      v.tient ??= Math.abs(v.gamma) < 0.7 ? 0 : v.gamma;
      if (v.monte && v.gaz > 0.6) v.tient = Math.max(v.tient, Math.min(8, a.monte * 0.6)); // juste après le décollage, l'aide continue à monter
      if (v.tient > 1 && marge < 1.3 && perd && v.gamma < v.tient + 1.5 + v.tient * 0.1) { v.tient -= dt * (3 + v.tient * 0.4); v.monte = false; } // montée trop raide : l'aide baisse un peu le nez
      n += clamp(((v.tient - v.gamma) * RAD * 0.7) / w, -0.12, 0.12);
    }
    if (v.aide && v.plein && v.gamma > -4) n = Math.min(n, droit - 0.06 - 0.3 * clamp(1.12 - (v.vi * KT) / v.vs, 0, 0.3)); // trop lent : le nez descend un peu
    if (v.aide && perd && marge < 1.24 && v.gamma > 1) n = Math.min(n, droit - clamp((1.24 - marge) * 1.5, 0, 0.16));
    // Arrondi automatique : juste avant de toucher, l'aide freine la descente
    // Hauteur et pente de la piste elle-même, pas celles du ravin juste avant
    const { hPiste, pentePiste: pp = v.sous.pente } = v.sous, hp = hPiste == null ? v.h : v.z - hPiste - roues(v), pente = pp[0] * f[0] + pp[1] * f[1], approche = v.vz - v.V * pente; // vitesse par rapport au sol, même en pente (Lukla monte de 12 %)
    if (v.aide && v.trainK > 0.9 && hp < Math.max(22, -3.5 * approche) && approche < 0 && sy > -0.3 && v.sous.proche) {
      const doux = -(0.7 + (0.2 + 2.5 * Math.max(0, pente)) * Math.max(0, hp)) + v.V * pente;
      if (v.vz < doux) n = Math.max(n, droit + clamp((doux - v.vz) * 0.22, 0, 0.35 + Math.max(0, pente)));
      else if (pente > 0.02) n = Math.min(n, droit + clamp((doux - v.vz) * 0.22, -0.15, 0)); // piste qui monte : ne pas flotter au-dessus
      if (v.h < 5 && v.auto) { v.gaz = Math.min(v.gaz, 0.6); v.auto = null; }
      if (v.h < 5 && v.gaz < 0.7) v.gaz = Math.max(0, v.gaz - dt * 0.4);
    }
    n = clamp(n, -Math.min(v.q * 0.6, a.g * 0.4), maxN);
    v.n += (n - v.n) * part(dt, a.tau);
    v.n = Math.min(v.n, maxN);
    if (v.h > 120) v.monte = false;
    v.tropLent = droit > v.q * 0.97 && v.h > 2;
    if (v.tropLent) v.secoue = Math.max(v.secoue, 0.5);

    // Forces : portance vers u, poids vers le bas, poussée et traînée dans l'axe
    const Vn = clamp(v.V + G * (poussee(v, v.N) - trainee(v, v.n) - f[2]) * dt, 4, 900);
    const tourne = [v.n * u[0] + f[2] * f[0], v.n * u[1] + f[2] * f[1], v.n * u[2] - 1 + f[2] * f[2]];
    v.f = norme(ajoute(f, w * dt, tourne));
    let haut = norme(ajoute(u, -dot(u, v.f), v.f));
    const r = croix(v.f, haut), d = v.p * RAD * dt;
    haut = ajoute(haut.map((q) => q * Math.cos(d)), Math.sin(d), r);
    v.u = norme(haut);
    v.V = Vn;
    v.monde.bouge(v, v.f[0] * v.V * dt, v.f[1] * v.V * dt);
    v.z += v.f[2] * v.V * dt;
    mesure(v);
    const veut = angle(v, v.q);
    v.alpha += (veut - v.alpha) * part(dt, 0.12);
    v.th = Math.asin(clamp(v.f[2] * Math.cos(v.alpha * RAD) + v.u[2] * Math.sin(v.alpha * RAD), -1, 1)) / RAD;
    if (v.h <= 0) touche(v);
  }

  // L'avion touche quelque chose : atterrissage ou accident ?
  function touche(v) {
    const { sous, f } = v, pente = sous.pente[0] * f[0] + sous.pente[1] * f[1], descente = v.V * (pente - f[2]), petit = v.a.famille === 'leger' || v.a.famille === 'rapide';
    if (descente < 0.5 && v.gaz > 0.5 && !v.sous.eau) { v.z = sous.h + roues(v); return; } // les roues frôlent le sol au décollage
    v.contact = { descente, vi: v.vi, roulis: v.roulis, x: v.x, y: v.y, cap: v.cap, piste: sous.piste || null, assiette: v.th };
    const non = sous.eau && !sous.piste ? 'eau' : !sous.piste && descente > 9 ? 'relief' : v.trainK < 0.9 && descente > 3.2 ? 'ventre-dur' : Math.abs(v.roulis) > (petit ? 24 : 15) ? 'aile' : v.th < -5 ? 'nez' : descente > 5.5 ? 'dur' : !sous.piste && Math.hypot(...sous.pente) > 0.13 ? 'relief' : !sous.piste && !petit && descente > 3 ? 'hors-piste' : null;
    if (non) { v.fini = non; v.z = sous.h + roues(v); return; }
    v.sol = true;
    v.secoue = clamp(descente / 3, 0.15, 1);
    v.auto = null;
    v.roule = 0;
    v.f = norme([f[0], f[1], pente * Math.hypot(f[0], f[1])]);
    v.V *= Math.hypot(f[0], f[1]);
    v.posee = true;
  }

  // Au sol : décollage, freinage, roulage
  function roule(v, dt) {
    const { a, sx, sy } = v, sous = v.monde.sol(v.x, v.y), r = v.V, plat = norme([v.f[0], v.f[1], 0]);
    let cap = Math.atan2(plat[0], plat[1]);
    // Direction : la roue avant tourne moins vite quand l'avion roule vite
    const vire = Math.min(20 * RAD, 1.5 / Math.max(r, 1)) * clamp(r / 1.5, 0, 1);
    if (Math.abs(sx) > 0.03) cap += sx * vire * dt;
    else if (v.aide && sous.piste && r > 12) { // l'aide garde l'axe de la piste
      const { axe, cote } = sous.piste, vise = axe - clamp(cote * 0.25, -4, 4);
      cap += clamp(ecart(cap / RAD, vise) * RAD * 0.8, -vire, vire) * dt;
    }
    const h = [Math.sin(cap), Math.cos(cap)], pente = sous.pente[0] * h[0] + sous.pente[1] * h[1], glisse = v.trainK < 0.9;
    // Nez : il se lève quand la vitesse suffit. Avec l'aide, un seul appui suffit : elle finit de le lever, et
    // le lève aussi toute seule si l'on attend trop. Sans elle, il retombe doucement dès qu'on lâche.
    const assez = v.vi > a.vr * 0.88 && !glisse && !v.posee, doux = a.famille === 'gros' || a.famille === 'ligne' ? 3.4 : a.famille === 'turbo' || a.famille === 'affaires' ? 4 : 6;
    if (!assez || !v.aide || sy < -0.3 || v.gaz < 0.6) v.rotation = false;
    else if (sy > 0.3 || v.vi > a.vr * 1.1) v.rotation = true;
    const leve = v.vi > a.vr * 0.88 && !glisse ? Math.max(sy > 0.05 ? sy : 0, v.rotation ? 0.85 : 0) : 0;
    v.th = clamp(v.th + (leve ? doux * leve : -(v.posee ? 2 : v.vi > a.vr ? 1.2 : 3)) * dt, 0, a.queue);
    v.alpha = v.th - Math.atan(pente) / RAD;
    // Après l'atterrissage, les aérofreins sortent : l'aile ne porte plus
    const a0 = entre(a.a0, v.voletsK), porte = v.posee && v.gaz < 0.6 ? 0 : v.q * clamp((v.alpha - a0) / (a.as - a0), 0, 1);
    if (v.posee && v.gaz >= 0.6) v.posee = r > a.vr * KT * 0.9 ? false : v.posee; // on remet les gaz : nouveau décollage
    if (porte > 1.0 && v.ve > v.vs) {
      v.sol = false; v.n = 1; v.contact = null; v.posee = false;
      v.f = norme([h[0], h[1], pente]); v.u = norme(croix(croix(v.f, [0, 0, 1]), v.f)); v.p = 0;
      v.decolle = v.monte = true; v.rotation = false;
      return;
    }
    const ferme = Math.max(0, 1 - porte), herbe = sous.piste ? 0 : 0.05;
    let frein = 0.018 + herbe + (v.frein ? (sous.piste ? 0.36 : 0.22) : 0) + (glisse ? 0.38 : 0);
    if (v.posee && v.gaz < 0.1 && r > 30) frein += 0.1; // aérofreins et inverseurs
    const acc = G * (poussee(v, v.gaz < 0.1 && (v.posee || r < 8) ? 0 : v.N) - trainee(v, Math.min(porte, 1)) * clamp(r / 20, 0, 1) - pente);
    const arret = G * frein * ferme * dt;
    let V = r + acc * dt;
    V = Math.abs(V) <= arret ? 0 : V - Math.sign(V) * arret;
    v.V = Math.max(0, V); // pas de marche arrière
    if (!sous.piste) v.secoue = Math.max(v.secoue, clamp(v.V / 60, 0, 0.6));
    v.f = norme([h[0], h[1], pente]);
    v.u = norme(croix(croix(v.f, [0, 0, 1]), v.f));
    v.monde.bouge(v, v.f[0] * v.V * dt, v.f[1] * v.V * dt);
    const ici = v.monde.sol(v.x, v.y);
    v.roule += v.V * dt;
    if (ici.h - sous.h > 1.5 + v.V * dt * 0.25 && v.V > 8) { v.fini = 'relief'; return; } // un mur devant
    if (sous.h - ici.h > 2 + v.V * dt * 0.12 && v.V > a.vs[1]) { v.sol = false; v.n = 0.5; v.posee = false; return; } // le sol se dérobe, assez vite pour planer
    v.z = ici.h + roues(v);
    if (ici.eau && !ici.piste) v.fini = 'eau';
  }

  // Axes de l'avion dessiné : gauche, haut, avant (l'aile attaque l'air avec un angle « alpha »)
  function axes(v) {
    const c = Math.cos(v.alpha * RAD), s = Math.sin(v.alpha * RAD), { f, u } = v;
    return [croix(u, f), ajoute(u.map((q) => q * c), -s, f), ajoute(f.map((q) => q * c), s, u)];
  }

  return { fiche, cree, pas, axes, poussee, trainee, connus: Object.keys(AVIONS), KT, FT, G };
})();
