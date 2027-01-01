'use strict';
/* =====================================================================
   Voler en patrouille, au simulateur de vol (simulateur.js)

   Huit Alpha Jet, comme la Patrouille de France. Sept sont menés par l'ordinateur, le huitième, c'est toi : tu tiens le bout droit
   de la formation. Le meneur suit un programme écrit d'avance (virages, montées, boucle), toujours le même pour un niveau donné.

   - voie(…)     : calcule tout le trajet du meneur avant le départ, avec les lois d'un vrai virage (charge, inclinaison, vitesse) ;
   - etat(…)     : où est chaque avion à l'instant t, avec sa vitesse et ses axes. Ils gardent leur place dans le plan des ailes du meneur ;
   - suis(…)     : « calé sur le meneur ». L'avion fait les mêmes gestes que lui, et les flèches le déplacent dans la formation ;
   - pas(…)      : fait avancer le programme, note ta place et dit ce qui vient de se passer.
   Aucune image ici : les avions sont dessinés par trafic.js, l'écran par simulateur.js. Les figures et leurs noms sont simplifiés :
   ce n'est pas le vrai programme de la Patrouille. Les résultats restent dans le navigateur (« radar-patrouille »).
   Repère : mètres vers l'est, le nord et le haut. Places : [à droite, devant, au-dessus] du meneur, en mètres.
   ===================================================================== */
window.PATROUILLE = (() => {
  const RAD = Math.PI / 180, G = 9.80665;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], plus = (a, k, b) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], long = (a) => Math.hypot(a[0], a[1], a[2]);
  const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norme = (a) => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  const MODELE = 'alphajet', PEINTURE = 's-F-TERR', TOI = 7, TOUS = 8; // peinture relevée sur les photos ; TOI : ton numéro dans les figures
  // ---------------------------------------------------------------------
  // Figures : la place de chacun. Les avions de derrière sont un peu plus bas, pour passer sous le souffle de ceux de devant
  // ---------------------------------------------------------------------
  const E = 12.5, P = 12.5, B = -1.3; // écart de côté, écart en longueur, un peu plus bas à chaque rang
  const range = (L) => L.map(([x, y]) => [x * E, -y * P, y * B]);
  const FIGURES = {
    // part : quand chacun quitte sa place pour prendre celle-ci (s), dans un ordre où personne ne se croise. Le dernier, c'est toi
    fleche: { nom: 'Grande flèche', places: range([[0, 0], [1, 1], [-1, 1], [0, 2], [2, 2], [-2, 2], [-3, 3], [3, 3]]), part: [0, 0.3, 0.3, 4, 0.6, 0.6, 0, 1] },
    losange: { nom: 'Losange', places: range([[0, 0], [1, 1], [-1, 1], [0, 2], [1, 3], [-2, 2], [-1, 3], [2, 2]]), part: [0, 0, 0, 0, 0, 0, 0.5, 3.2] },
    croix: { nom: 'Croix', places: range([[0, 0], [1.25, 1.5], [-1.25, 1.5], [0, 1], [0, 2], [-2.5, 1.5], [0, 3], [2.5, 1.5]]), part: [0, 0.5, 0.5, 0, 1.6, 0.3, 2.6, 1] },
  };
  // Fumée, vue de derrière : bleu à gauche, blanc au milieu, rouge à droite. x : écart avec le meneur, en mètres
  const BLEU = [0.1, 0.25, 0.8], BLANC = [0.95, 0.96, 0.98], ROUGE = [0.88, 0.09, 0.12];
  const teinte = (x) => { const u = clamp((Math.abs(x) - 5) / 5, 0, 1), c = x < 0 ? BLEU : ROUGE; return BLANC.map((q, i) => lerp(q, c[i], u)); };

  // ---------------------------------------------------------------------
  // Programmes. d : durée (s) ; bank : inclinaison (degrés, à droite) ; pente ; n : charge imposée (au lieu de la pente) ; fig : figure à prendre ;
  // fum : fumée allumée ou éteinte ; dit : annonce, trois secondes avant ; boucle : looping complet, avec cette charge ; passe : milieu du passage, au-dessus du lieu choisi
  // ---------------------------------------------------------------------
  const PROGRAMMES = [
    [ // Facile : virages larges
      { d: 24, dit: 'Rejoins ta place, au bout à droite' }, { d: 9, fum: true, dit: 'Fumigènes… top !' }, { d: 26, bank: -36, dit: 'Virage à gauche' }, { d: 9, dit: 'Ailes à plat' },
      { d: 14, fig: 'losange', dit: 'On passe en losange : avance d\'un rang' }, { d: 26, bank: 36, dit: 'Virage à droite' }, { d: 8, dit: 'Ailes à plat' }, { d: 9, pente: 7, dit: 'On monte' }, { d: 9, pente: -7, dit: 'On redescend' },
      { d: 13, fig: 'fleche', dit: 'Retour en grande flèche : recule d\'un rang' }, { d: 20, passe: true, dit: 'Dernier passage, bien serrés' },
    ],
    [ // Moyen : virages serrés, montée en virage, trois changements de figure
      { d: 20, dit: 'Rejoins ta place, au bout à droite' }, { d: 7, fum: true, dit: 'Fumigènes… top !' }, { d: 17, bank: 52, dit: 'Virage serré à droite' }, { d: 6, dit: 'Ailes à plat' },
      { d: 11, fig: 'losange', dit: 'On passe en losange : avance d\'un rang' }, { d: 8, pente: 15, dit: 'On monte' }, { d: 15, bank: -55, pente: -6, dit: 'Virage à gauche, en descendant' }, { d: 6, pente: 0, dit: 'Ailes à plat' },
      { d: 11, fig: 'croix', dit: 'On passe en croix : avance un peu et écarte-toi' }, { d: 12, bank: -50, dit: 'Virage à gauche' }, { d: 12, bank: 50, dit: 'On repart à droite !' }, { d: 5, dit: 'Ailes à plat' },
      { d: 11, fig: 'fleche', dit: 'Retour en grande flèche : recule' }, { d: 17, passe: true, dit: 'Dernier passage, bien serrés' },
    ],
    [ // As : boucle complète et virages à 65 degrés
      { d: 17, dit: 'Rejoins ta place, au bout à droite' }, { d: 6, fum: true, dit: 'Fumigènes… top !' }, { d: 12, bank: -62, dit: 'Virage serré à gauche' }, { d: 5, dit: 'Ailes à plat' },
      { d: 9, fig: 'losange', vite: 175, dit: 'Losange, et on accélère' }, { d: 5, vite: 175, pente: -4, dit: 'Gaz ! La boucle arrive' }, { boucle: 4.1, dit: 'Boucle : tire !' }, { d: 6, dit: 'Ailes à plat' },
      { d: 9, fig: 'croix', dit: 'On passe en croix : avance un peu et écarte-toi' }, { d: 10, bank: 64, dit: 'Virage serré à droite' }, { d: 10, bank: -64, dit: 'On repart à gauche !' }, { d: 5, dit: 'Ailes à plat' },
      { d: 9, fig: 'fleche', dit: 'Retour en grande flèche : recule' }, { d: 15, passe: true, dit: 'Dernier passage, bien serrés' },
    ],
  ];
  // r1 et r2 : bien en place à moins de r1 mètres, plus rien ne compte au-delà de r2 ; mou : retard de l'aide sur les gestes du meneur (s) ;
  // derive : ce que l'air fait bouger (m/s) ; tenir : tout près de sa place, l'avion finit d'y glisser seul ; arret : en revenant de loin, l'avion s'arrête à cette distance de sa place (m)
  const NIVEAUX = [
    { nom: 'Facile', texte: 'Virages larges. L\'avion suit les gestes du meneur : tu le mets à sa place, et il y reste presque tout seul.', V: 140, roule: 8, r1: 9, r2: 24, mou: 0.35, derive: 0.3, tenir: 1, arret: 21, debut: 20 },
    { nom: 'Moyen', texte: 'Virages serrés, montées et trois figures. L\'air fait dériver ton avion : il faut corriger sans arrêt.', V: 148, roule: 13, r1: 7, r2: 18, mou: 0.6, derive: 1.6, tenir: 0, arret: 18, debut: 18 },
    { nom: 'As', texte: 'Une boucle complète et des virages à 65 degrés. L\'avion dérive vite, et la place est étroite.', V: 152, roule: 18, r1: 5.5, r2: 14, mou: 0.8, derive: 2.6, tenir: 0, arret: 16, debut: 18 },
  ];
  const SEUILS = [45, 65, 82]; // part du vol passée en place (%), pour une, deux et trois étoiles
  const FIN = 9; // après le dernier passage, chacun part de son côté (s)

  // Où : le milieu du dernier passage, et sa direction ; aero, l'aéroport le plus proche (météo, décor) ; z, hauteur du meneur au-dessus de la mer pendant ce passage
  const LIEUX = [
    { id: 'azur', nom: 'Nice, la baie des Anges', aero: 'LFMN', passe: { lat: 43.682, lon: 7.25, cap: 62 }, z: 800 },
    { id: 'paris', nom: 'Paris, les Champs-Élysées', aero: 'LFPG', passe: { lat: 48.8697, lon: 2.3081, cap: 115.5 }, z: 480 },
    { id: 'salon', nom: 'Salon-de-Provence, sa base', aero: 'LFMY', passe: { lat: 43.6064, lon: 5.1092, cap: 340 }, z: 900 },
  ];

  // ---------------------------------------------------------------------
  // Le trajet du meneur, calculé d'un coup. Un virage vient de la portance : elle est penchée avec l'avion, et sa part vers le haut porte le poids
  // ---------------------------------------------------------------------
  const PAS = 1 / 30;
  function voie(niveau) {
    const N = NIVEAUX[niveau], S = [], figures = [], ordres = []; let t = 0, k = 0;
    const essai = VOL.cree(MODELE, { x: 0, y: 0, z: 900, cap: 0, vitesse: N.V, gaz: 0.5, train: false }, { sol: () => ({ h: 0, pente: [0, 0], piste: null }) }); essai.sigma = 0.9;
    let p = [0, 0, 0], F = [0, 1, 0], U = [0, 0, 1], V = N.V, ro = 0, pr = 0, n = 1, passe = null, fumee = null;
    const dt = 1 / 120, avance = (q, libre) => {
      const gamma = Math.asin(clamp(F[2], -1, 1)), cg = Math.cos(gamma); let veutN = q.n;
      if (!libre) { // inclinaison et pente voulues
        ro = Math.atan2(-croix(F, U)[2], U[2]) / RAD;
        const e = (q.bank || 0) - ro, veut = Math.sign(e) * Math.min(Math.abs(e) * 0.9, Math.sqrt(1.1 * N.roule * Math.abs(e)), N.roule); pr += clamp(veut - pr, -N.roule * 1.6 * dt, N.roule * 1.6 * dt);
        const dg = clamp(((q.pente || 0) * RAD - gamma) * 0.55, -0.055, 0.055); veutN = (cg + (V * dg) / G) / Math.max(Math.cos(ro * RAD), 0.3);
      } else pr += clamp(-pr, -20 * dt, 20 * dt);
      n += clamp(veutN - n, -1.6 * dt, 1.6 * dt);
      Object.assign(essai, { ve: V * 0.95, ta: V, mach: V / 336 }); // ce que les moteurs d'un Alpha Jet peuvent donner à cette vitesse : plus on tire, plus l'aile freine. Le meneur garde 15 % de marge pour que les autres puissent suivre
      const reste = G * ((VOL.poussee(essai, 1) * 0.85) / essai.a.W - VOL.trainee(essai, n)), poussee = clamp(((q.vite || N.V) - V) * 0.5 + G * F[2], -3.2, Math.max(reste, -8)), R = croix(F, U), a = pr * RAD * dt; V += (poussee - G * F[2]) * dt;
      U = norme(plus(U.map((c) => c * Math.cos(a)), Math.sin(a), R));
      const acc = [n * G * U[0], n * G * U[1], n * G * U[2] - G], F2 = norme(plus(F, dt / V, plus(acc, -dot(acc, F), F))); U = norme(plus(U, -dot(U, F2), F2)); F = F2;
      p = plus(p, V * dt, F); t += dt; if (k++ % 4 === 3) S.push([...p, ...F, ...U]);
    };
    S.push([...p, ...F, ...U]);
    for (const q of PROGRAMMES[niveau]) {
      const t0 = t; if (q.dit) ordres.push({ t: t0, dit: q.dit, fum: q.fum }); if (q.fig) figures.push({ t: t0 + 0.6, nom: q.fig, part: [] }); if (q.fum) fumee = t0;
      if (q.boucle) { // un tour complet vers le haut : il finit quand le nez est revenu à l'horizon
        const cap = [F[0], F[1]]; let haut = false; const l = Math.hypot(...cap);
        while (t - t0 < 45) { avance({ n: clamp(q.boucle * (V / 178) ** 1.4, 1.7, q.boucle), vite: 180 }, true); const c = (F[0] * cap[0] + F[1] * cap[1]) / l; if (c < -0.9) haut = true; if (haut && c > 0.9 && F[2] > -0.22) break; }
      } else while (t - t0 < q.d) avance(q);
      if (q.passe) passe = t0 + q.d * 0.5;
    }
    const fin = t; while (t < fin + FIN + 8) avance({}); // ensuite, tout droit
    return { N, niveau, S, figures, ordres, passe, fin, fumee };
  }
  // Pose le trajet au bon endroit : au milieu du dernier passage, le meneur est au-dessus du lieu, dans la bonne direction
  function pose(W, lieu) {
    const a = lis(W, W.passe), r = Math.atan2(a.F[0], a.F[1]) - lieu.passe.cap * RAD, c = Math.cos(r), s = Math.sin(r), tourne = (x, y) => [x * c - y * s, x * s + y * c], [px, py] = tourne(a.p[0], a.p[1]), dz = lieu.z - a.p[2];
    W.S = W.S.map((q) => { const [x, y] = tourne(q[0], q[1]), [fx, fy] = tourne(q[3], q[4]), [ux, uy] = tourne(q[6], q[7]); return [x - px, y - py, q[2] + dz, fx, fy, q[5], ux, uy, q[8]]; });
    return W; // origine : le milieu du passage
  }
  function lis(W, t) {
    const x = clamp(t / PAS, 0, W.S.length - 1.001), i = Math.floor(x), u = x - i, a = W.S[i], b = W.S[i + 1], m = (k) => lerp(a[k], b[k], u), F = norme([m(3), m(4), m(5)]); let U = [m(6), m(7), m(8)]; U = norme(plus(U, -dot(U, F), F));
    return { p: [m(0), m(1), m(2)], F, U };
  }

  // ---------------------------------------------------------------------
  // Où est l'avion i à l'instant t ? Tout vient du trajet du meneur : sa place tourne avec lui
  // ---------------------------------------------------------------------
  function ecartDe(W, i, t) {
    let o = FIGURES.fleche.places[i];
    for (const f of W.figures) { // chacun part à son tour, et passe un peu sous les autres
      const q = FIGURES[f.nom].places[i], t0 = f.part[i]; if (t0 == null || t <= t0) break;
      const u = doux(t0, t0 + 5.5, t), loin = Math.hypot(q[0] - o[0], q[1] - o[1]); o = [lerp(o[0], q[0], u), lerp(o[1], q[1], u), lerp(o[2], q[2], u) - (i === TOI ? 0 : Math.sin(Math.PI * u) * Math.min(5, loin * 0.18))];
    }
    const a = Math.max(0, t - W.fin); // l'éclatement final : en éventail vers le haut et les côtés
    if (a > 0) { const c = i ? (Math.sign(o[0]) || (i % 2 ? 0.25 : -0.25)) * (0.4 + Math.abs(o[0]) / 40) : 0, k = 0.5 * Math.min(a, 3) ** 2 + 3 * Math.max(0, a - 3); o = [o[0] + c * 15 * k, o[1] - 2 * k, o[2] + (11 - Math.abs(c) * 4) * k]; }
    return o;
  }
  // Le même programme, prêt à recommencer
  const neuve = (W) => ({ ...W, figures: W.figures.map(({ t, nom }) => ({ t, nom, part: [] })) });
  // Changement de figure : chacun part à son heure, et seulement quand la place où il va est libre. Si c'est toi qui l'occupes, il attend que tu aies bougé. toi : ton écart avec le meneur
  // Le point du trajet de a vers b le plus proche de o. Pour toi, tout le trajet doit être libre : un équipier attend que tu sois passé
  const surTrajet = (o, a, b) => { const d = plus(b, -1, a), l = dot(d, d); return l ? plus(a, clamp(dot(plus(o, -1, a), d) / l, 0, 1), d) : a; };
  function change(W, t, toi) {
    for (const f of W.figures) {
      if (t < f.t) break; const F = FIGURES[f.nom]; if (f.pret) continue;
      const ou = F.places.map((q, i) => (i === TOI ? toi : ecartDe(W, i, t)));
      for (let i = 0; i < TOUS; i++) { if (f.part[i] != null || t < f.t + F.part[i]) continue; const q = F.places[i]; if (i !== TOI && ou.some((o, j) => { if (j === i) return false; const k = j === TOI ? surTrajet(o, ou[i], q) : q; return Math.hypot(o[0] - k[0], o[1] - k[1]) < 11 && Math.abs(o[2] - k[2]) < 8; })) continue; f.part[i] = t + 0.35; } // 0,35 : la position se calcule aussi un instant plus tard
      f.pret = f.part.filter((x) => x != null).length === TOUS;
    }
  }
  function place(W, i, t) {
    const { p, F, U } = lis(W, t), R = croix(F, U), o = ecartDe(W, i, t), k = i === TOI || !i ? 0 : 0.22; // ils ne sont jamais tout à fait immobiles
    const x = o[0] + k * Math.sin(t * 0.83 + i * 2.1), y = o[1] + k * 1.4 * Math.sin(t * 0.47 + i * 1.3), z = o[2] + k * Math.sin(t * 1.07 + i * 3.7);
    return [0, 1, 2].map((j) => p[j] + R[j] * x + F[j] * y + U[j] * z);
  }
  // Sa vitesse, sa poussée vers le haut et ses axes se déduisent de son trajet : il penche et tire juste ce qu'il faut pour rester là
  function etat(W, i, t, calage = 0.09) {
    const h = 0.16; t = Math.max(t, h); const a = place(W, i, t - h), b = place(W, i, t), c = place(W, i, t + h), vel = [0, 1, 2].map((j) => (c[j] - a[j]) / (2 * h)), acc = [0, 1, 2].map((j) => (c[j] - 2 * b[j] + a[j]) / (h * h)), V = long(vel), f = norme(vel);
    let L = [acc[0], acc[1], acc[2] + G]; L = plus(L, -dot(L, f), f); const n = long(L) / G, M = lis(W, t); let U = norme(plus(L.map((q) => q / G), 0.25, M.U)); U = norme(plus(U, -dot(U, f), f));
    const al = clamp(calage * n * (140 / V) ** 2 * 0.42, 0, 0.16), F = norme(plus(f, al, U)), H = norme(plus(U, -al, f)); // le nez est un peu plus haut que la route
    return { p: b, vel, acc, V, n, f, U, ax: [F, croix(F, H), H], roulis: Math.atan2(-croix(f, U)[2], U[2]) / RAD, cap: (Math.atan2(F[0], F[1]) / RAD + 360) % 360 };
  }

  // ---------------------------------------------------------------------
  // Le vol en cours. moi : ton avion (vol.js) ; r : écart de ta place vers toi, en mètres (est, nord, haut)
  // ---------------------------------------------------------------------
  function commence(niveau, moi) { const N = NIVEAUX[niveau]; return { niveau, N, moi, t: 0, cale: true, quitte: 0, d: 999, e: [0, 0, 0], but: null, q: 0, temps: 0, compte: 0, place: 0, pire: 0, ordre: 0, fumee: false, fini: null, r: [0, 0, 0], a: [0, 0, 0], main: 0, bouge: [0, 0, 0], souffle: Math.random() * 20 }; }

  // Calé sur le meneur : l'avion vire, monte et accélère avec lui. Les flèches et les gaz ne commandent plus l'avion lui-même, mais le point qu'il tient dans la formation (D.but) :
  // un peu plus à droite, plus haut, plus en avant. moi.ordre (roulis et charge) passe par vol.js : mêmes ailes, même moteur, mêmes limites.
  // main : [droite, avant, haut], de -1 à 1. Une flèche gardée alors qu'on s'éloigne déjà de sa place rend la main : on quitte la formation quand on veut
  const KV = [1.6, 1.7, 0.9]; // fermeté de l'aide : de côté, en hauteur, en vitesse
  const COUP = 3; // m/s². Un vrai pilote corrige sans cesse, du bout des doigts. Au clavier, c'est impossible : une petite poussée cachée, jamais plus forte que ça, fait ces corrections à ta place
  function suis(D, main, dt) {
    const { N, moi, W } = D, cote = Math.hypot(main[0], main[2]), fuit = cote > 0.7 && main[0] * D.e[0] + main[2] * D.e[2] > 0; D.main = fuit ? D.main + dt : 0;
    if (D.main > 1 && D.d > N.r2) D.quitte = 2.5; D.quitte = Math.max(0, D.quitte - (cote > 0.1 ? 0 : dt));
    if (!D.cale || D.fini || D.quitte || D.d > 260 || moi.fini) { moi.ordre = null; D.but = null; D.suit = false; return false; }
    D.suit = true; const S = D.ici, L = lis(W, D.t), axes = [croix(L.F, L.U), L.F, L.U], but = (D.but ||= D.e.slice());
    D.a = D.a.map((q, j) => lerp(q, S.acc[j], part(dt, N.mou))); // l'aide voit le geste du meneur avec un peu de retard
    const v = [0, 0, 0], libre = main.every((q) => Math.abs(q) < 0.05), reste = long(but), s = D.t + D.souffle; // v : vitesse du point, en m/s dans la formation
    for (let j = 0; j < 3; j++) { // la flèche lance l'avion doucement. Au lâcher, il s'arrête là où il est, pas plus loin
      const u = main[j] * [5, 4.5, 4][j] - D.bouge[j], x = D.e[j] + D.bouge[j] * 0.3; if (Math.abs(main[j]) < 0.05 && (but[j] - x) * D.bouge[j] > 0) but[j] = x;
      v[j] = D.bouge[j] += clamp(u, -[7, 2.6, 6][j] * dt, [7, 2.6, 6][j] * dt);
    }
    D.loin = reste > (D.loin ? N.arret : 45); // de loin, l'avion revient tout seul près de sa place. À toi de finir
    if (libre && reste > 0.1) { const k = D.loin ? clamp(reste / 7, 2.5, 18) : N.tenir && reste < 3.5 ? reste * 0.3 : 0; for (let j = 0; j < 3; j++) v[j] -= (but[j] / reste) * k; }
    if (!D.loin) { v[0] += N.derive * (Math.sin(s * 0.41) + Math.sin(s * 0.97)) * 0.5; v[1] += N.derive * 0.8 * Math.sin(s * 0.29 + 2); v[2] += N.derive * 0.6 * Math.sin(s * 0.63 + 1); }
    for (let j = 0; j < 3; j++) { but[j] = clamp(but[j] + v[j] * dt, D.e[j] - 12, D.e[j] + 12); v[j] += clamp((but[j] - D.e[j]) * [0.7, 0.4, 0.7][j], -8, 8); }
    let veut = S.vel; for (let j = 0; j < 3; j++) veut = plus(veut, v[j], axes[j]);
    const dv = [0, 1, 2].map((j) => veut[j] - moi.vel[j]), { f } = moi, [, Rm, Um] = moi.ax, [R, , U] = axes;
    let A = D.a; A = plus(A, KV[0] * dot(dv, R), R); A = plus(A, KV[1] * dot(dv, U), U); A = plus(A, KV[2] * dot(dv, L.F), L.F); const acc = clamp(dot(A, f), -4, 5); A[2] += G; const P = plus(A, -dot(A, f), f); // P : ce que l'aile doit porter
    for (let j = 0; j < 3; j++) { const k = clamp(dot(dv, axes[j]) / 0.45, -COUP, COUP) * dt; moi.vel = plus(moi.vel, k, axes[j]); }
    // Inclinaison : celle du meneur, plus ou moins 35 degrés. Au-delà, l'avion se retournerait dès que l'aile ne porte presque plus
    const de = clamp(Math.atan2(dot(P, R), Math.max(dot(P, U), 0.55 * G)), -0.6, 0.6), B = plus(U.map((q) => q * Math.cos(de)), Math.sin(de), R), e = Math.atan2(dot(B, Rm), dot(B, Um)) / RAD;
    moi.ordre = { P: clamp(e * 3.2, -75, 75), n: clamp(dot(P, Um) / G, -1, 6) };
    // Moteur : la poussée qui donne la bonne accélération, et les aérofreins s'il faut ralentir vite
    const g = VOL.regime(moi, moi.a.W * (VOL.trainee(moi, clamp(moi.n, 0.6, 5)) + Math.sin(moi.gamma * RAD) + acc / G)); moi.auto = null; moi.gaz = clamp(moi.N + (g - moi.N) * 1.7, 0, 1); D.frein = g < 0.02 && acc < (D.frein ? -0.3 : -0.9);
    return true;
  }

  // Un pas : où est ta place, à quel point tu y es, et ce que dit le meneur. ou : ta position, dans le repère de la patrouille
  function pas(D, ou, dt) {
    const { W, N } = D; D.t += dt; const t = D.t, L = lis(W, t), R = croix(L.F, L.U); D.ici = etat(W, TOI, t); const r = (D.r = ou.map((q, j) => q - D.ici.p[j])); D.e = [dot(r, R), dot(r, L.F), dot(r, L.U)]; D.d = long(r); change(W, t, plus(ecartDe(W, TOI, t), 1, D.e));
    const signes = []; while (D.ordre < W.ordres.length && t > W.ordres[D.ordre].t - 3) signes.push(W.ordres[D.ordre++]);
    if (W.fumee != null && !D.fumee && t > W.fumee) { D.fumee = true; signes.push({ allume: true }); }
    const note = t > N.debut && t < W.fin; D.q = lerp(D.q, 1 - doux(N.r1, N.r2, D.d), part(dt, 0.15));
    if (note) { D.temps += dt; D.compte += (1 - doux(N.r1, N.r2, D.d)) * dt; if (D.d < N.r1) D.place += dt; if (D.d > D.pire) D.pire = D.d; }
    if (t > W.fin && !D.eclate) { D.eclate = true; signes.push({ eclate: true }); } if (t > W.fin + FIN && !D.fini) { D.fini = 'fin'; signes.push({ fin: true }); }
    return signes;
  }
  const note100 = (D) => (D.temps > 1 ? Math.round((100 * D.compte) / D.temps) : 0), etoiles = (p) => SEUILS.filter((s) => p >= s).length;
  const figure = (W, t) => { let n = 'fleche'; for (const q of W.figures) if (t > q.t) n = q.nom; return FIGURES[n].nom; };
  // Ton avion touche-t-il celui de l'écart r, vu dans tes axes ? Deux Alpha Jet : 11,8 m de long, 9,1 m d'envergure
  const touche = (ax, r, k = 1) => Math.abs(dot(r, ax[1])) < 8 * k && Math.abs(dot(r, ax[0])) < 10.5 * k && Math.abs(dot(r, ax[2])) < 2.3 * k;

  // ---------------------------------------------------------------------
  // Ce que lit le joueur
  // ---------------------------------------------------------------------
  const metres = (d) => (d < 30 ? `${Math.round(d)} m` : d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1).replace('.', ',')} km`);
  function bandeau(D) {
    const { W, t, N } = D, suite = W.ordres[D.ordre], dans = suite ? suite.t - t : W.fin - t;
    return { cap: null, titre: figure(W, t), texte: t < N.debut ? `ta place est à ${metres(D.d)}` : `${note100(D)} % en place${dans > 3 && dans < 90 ? ` · suite dans ${Math.ceil(dans)} s` : ''}`, actif: D.q > 0.75 };
  }
  // Un conseil à la fois : le plus grand écart. mots : les touches ou les gestes, selon l'écran
  function conseil(D, mots) {
    const { e, N, d, t, W } = D; if (t > W.fin) return 'Éclatement : pars à droite en montant !';
    if (d > 260) return `Ta place est à ${metres(d)}. Suis la flèche`;
    const tol = [N.r1 * 0.6, N.r1 * 0.75, N.r1 * 0.6], k = e.map((q, j) => Math.abs(q) / tol[j]), j = k.indexOf(Math.max(...k)); if (k[j] < 1) return t < N.debut + 12 ? 'Bien en place. Ne bouge plus' : '';
    const loin = metres(Math.abs(e[j])); if (j === 1) return e[1] < 0 ? `Avance de ${loin} : ${mots.avance}` : `Recule de ${loin} : ${mots.recule}`;
    return j ? (e[2] < 0 ? `Monte de ${loin} : ${mots.monte}` : `Descends de ${loin} : ${mots.descend}`) : e[0] < 0 ? `Va à droite de ${loin} : ${mots.droite}` : `Va à gauche de ${loin} : ${mots.gauche}`;
  }

  // Résultats : { niveau: { n: vols, p: meilleur pourcentage } }
  const lisNotes = () => { try { return JSON.parse(localStorage.getItem('radar-patrouille') || '{}') || {}; } catch { return {}; } };
  function garde(D) {
    const T = lisNotes(), r = (T[D.niveau] ||= { n: 0, p: 0 }), p = note100(D), record = r.n > 0 && p > r.p; r.n++; r.p = Math.max(r.p, p);
    try { localStorage.setItem('radar-patrouille', JSON.stringify(T)); } catch { /* navigation privée */ }
    return record;
  }

  return { NIVEAUX, LIEUX, FIGURES, PROGRAMMES, teinte, MODELE, PEINTURE, TOI, TOUS, FIN, SEUILS, voie, pose, neuve, lis, ecartDe, change, place, etat, commence, suis, pas, touche, bandeau, conseil, figure, note100, etoiles, metres, lisNotes, garde };
})();
