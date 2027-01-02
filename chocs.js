'use strict';
/* =====================================================================
   Simulateur de vol : la physique d'un accident

   L'avion arrive entier. Il est fait de sections (nez, avant, centre, arrière, queue, ailes, bouts d'aile, moteurs, train), tenues par des attaches.
   À chaque instant, on calcule :
   - les forces : poids, air sur chaque aile et sur la coque, sol, eau, mur ;
   - l'écrasement : la coque résiste avec une force limitée, puis elle s'écrase. Ce qui est devant s'arrête, ce qui est derrière continue ;
   - la charge de chaque attache. Elle casse quand la charge dépasse ce qu'elle supporte, et l'avion se sépare à cet endroit.
   Rien n'est décidé d'avance : le même calcul donne une glissade sur le ventre, une aile arrachée ou un avion détruit.

   Les résistances sont des ordres de grandeur, réglés d'après de vrais accidents (distance de glissade, ce qui casse, ce qui tient) :
   Londres 2008 (777 : 372 m sur l'herbe), Houston 1996 (DC-9 : 2 089 m sur le ventre), New York 2009 (A320 sur l'eau), essai de la NASA de 1984
   (Boeing 720, une aile d'abord), Mexicali 2012 (727), et l'avion de chasse F-4 lancé contre un mur par le laboratoire Sandia en 1988.

   Repère du monde : mètres vers l'est, le nord et le haut. Repère de l'avion : x vers la gauche, y vers le haut, z vers l'avant.
   ===================================================================== */
window.CHOCS = (() => {
  const G = 9.80665, AIR = 1.225, MER = 1025, PAS = 1 / 240;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u;
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const plus = (a, k, b) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], long = (a) => Math.hypot(a[0], a[1], a[2]), norme = (a) => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const ajoute = (a, k, b) => { a[0] += k * b[0]; a[1] += k * b[1]; a[2] += k * b[2]; };
  const FUSELAGE = ['nez', 'avant', 'corps', 'arriere', 'queue'], coque = (nom) => FUSELAGE.includes(nom), aile = (nom) => /^(gauche|droite|bout)/.test(nom);

  // ---------------------------------------------------------------------
  // Une section : ses points de contact, sa boîte, son centre. nuage : des points du modèle 3D (repère de l'avion)
  // ---------------------------------------------------------------------
  function section(nom, nuage, { centre = null, aire = 0, joints = {} } = {}) {
    const b = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]], c = [0, 0, 0]; for (const p of nuage) for (let i = 0; i < 3; i++) { b[i][0] = Math.min(b[i][0], p[i]); b[i][1] = Math.max(b[i][1], p[i]); c[i] += p[i] / nuage.length; }
    if (centre) for (let i = 0; i < 3; i++) c[i] = centre[i];
    const t = b.map(([a, z]) => Math.max(0.2, z - a)), pts = [], vus = new Set();
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
      if (!x && !y && !z) continue; let m = -1e9, k = null; for (const p of nuage) { const d = ((p[0] - c[0]) * x) / t[0] + ((p[1] - c[1]) * y) / t[1] + ((p[2] - c[2]) * z) / t[2]; if (d > m) { m = d; k = p; } }
      if (!k || vus.has(k)) continue; vus.add(k); pts.push({ q: k.slice(), d: [x, y, z], N: norme(coque(nom) ? [(k[0] - c[0]) / t[0], (k[1] - c[1]) / t[1], nom === 'nez' ? (z > 0 ? 0.8 : 0.12) : nom === 'queue' ? (z < 0 ? -0.3 : 0) : 0] : [x / t[0], y / t[1], z / t[2]]), e: 0 });
    }
    return { nom, c, t, pts, aire, joints, haut: null, broye: false, choc: 0, p: [0, 0, 0], v: [0, 0, 0], eau: 0, frotte: 0, bas: null, sol: null, pousse: 0 };
  }

  // ---------------------------------------------------------------------
  // Masses et résistances. A : { m, l, r, b, S, famille, train } (kg, m, m², demi-largeur r du fuselage)
  // ---------------------------------------------------------------------
  function prepare(P, A) {
    const W = A.m * G, combat = A.famille === 'chasse' || A.famille === 'ecole', petit = A.famille === 'leger' || A.famille === 'rapide', par = new Map(P.map((q) => [q.nom, q]));
    const fort = combat ? 2.2 : petit ? 1.3 : 1, pods = P.filter((q) => q.nom.startsWith('moteur')), trains = P.filter((q) => q.nom.startsWith('train'));
    const poids = combat ? { nez: 0.17, avant: 0.1, corps: 0.37, arriere: 0.1, queue: 0.18, gauche: 0.06, droite: 0.06, boutG: 0.014, boutD: 0.014 } : petit ? { nez: 0.3, avant: 0.1, corps: 0.32, arriere: 0.05, queue: 0.06, gauche: 0.08, droite: 0.08, boutG: 0.02, boutD: 0.02 } : { nez: 0.07, avant: 0.13, corps: 0.27, arriere: 0.12, queue: 0.07, gauche: 0.09, droite: 0.09, boutG: 0.015, boutD: 0.015 };
    for (const q of P) q.m = poids[q.nom] ?? (q.nom.startsWith('train') ? 0.045 / Math.max(3, trains.length) : 0.115 / pods.length); // kérosène compris dans les ailes
    const somme = P.reduce((s, q) => s + q.m, 0); for (const q of P) q.m *= A.m / somme;
    // Le centre de gravité de l'avion est au point zéro : la section du milieu porte ce qu'il faut pour cela
    const corps = par.get('corps'); for (const i of [0, 2]) { let s = 0; for (const q of P) if (q !== corps) s += q.m * q.c[i]; corps.c[i] = clamp(-s / corps.m, corps.c[i] - 0.45 * corps.t[i], corps.c[i] + 0.45 * corps.t[i]); }
    const S2 = Math.PI * A.r * A.r;
    for (const q of P) {
      const g = q.m * G, t = q.t; q.I = [(q.m / 12) * (t[1] ** 2 + t[2] ** 2), (q.m / 12) * (t[0] ** 2 + t[2] ** 2), (q.m / 12) * (t[0] ** 2 + t[1] ** 2)];
      // Force qui écrase la section, selon le côté touché. Le fuselage vu de face : 9 fois le poids de l'avion (un avion léger et creux)
      if (coque(q.nom)) { q.F = [10 * g, 10 * g, 9 * W].map((f, i) => f * (combat ? [1.8, 1.8, 2][i] : 1)); q.surface = [(1.2 * A.r * t[2]) / 3, (1.2 * A.r * t[2]) / 3, S2 / 3]; q.volume = S2 * t[2] * (combat ? 0.55 : 0.8); q.mu = 0; q.large = A.r * 0.35; q.soc = petit && q.nom === 'nez' ? 350 : 30; }
      else if (aile(q.nom)) { q.F = [2.5 * W, 30 * g, 12 * g].map((f) => f * (combat ? 1.6 : 1)); q.large = t[2] * 0.3; q.soc = 300; q.S = Math.max(0.2, (q.aire / 2.15) || t[0] * t[2] * 0.45); q.surface = [0.3, q.S / 7, q.S * 0.018]; q.longeron = q.S / t[0]; q.volume = (1.35 * q.m) / MER; q.mu = 0.06; }
      else if (q.nom.startsWith('moteur')) { q.F = [0.9 * W, 0.9 * W, 2 * W]; q.surface = [0.5, 0.5, 0.8].map((k) => k * t[0] * Math.min(t[2], 2 * t[0])); q.volume = (0.35 * q.m) / MER; q.mu = 0.05; q.scoop = true; q.large = t[0] * 0.5; q.soc = 350; }
      else { const avant = q.c[2] > A.l * 0.15; q.jambe = true; q.avant = avant; q.F = [W, (avant ? 0.55 : 2.5 / Math.max(1, trains.length - 1)) * W, W]; q.course = clamp(A.l * 0.016, 0.16, 0.62); q.surface = [1, 1, 1].map(() => clamp(A.m * 6e-6, 0.03, 1)); q.volume = (0.1 * q.m) / MER; q.mu = 0.05; q.large = Math.sqrt(q.surface[0]) * 0.5; q.soc = 300; }
    }
    // ----- Attaches. F : force, M : moment supportés, dans les axes de l'avion -----
    const liens = [], demi = A.b / 2, hasard = () => 0.85 + 0.3 * Math.random();
    const lie = (a, b, x, F, M) => { if (!a || !b || a === b) return; const k = hasard() * fort; liens.push({ a, b, x, F: F.map((f) => f * W * k), M: M.map((f) => f * W * k), q: [0, 0, 0, 0, 0, 0], tau: aile(a.nom) ? 0.045 : coque(a.nom) ? 0.025 : 0.012 }); }; // a : le morceau qui part, b : celui qui le porte ; tau : souplesse, en secondes (une aile plie et encaisse un choc très court)
    const suite = FUSELAGE.map((n) => par.get(n)).filter(Boolean), ou = suite.indexOf(corps), L = A.l;
    suite.forEach((q, i) => { if (q === corps) return; const v = suite[i < ou ? i + 1 : i - 1], bout = i === 0 || i === suite.length - 1, m = bout ? 0.125 : i < ou ? 0.22 : 0.26, f = bout ? 3 : 4.5; lie(q, v, q.joints[v.nom] || [0, q.c[1], i < ou ? q.c[2] - q.t[2] / 2 : q.c[2] + q.t[2] / 2], [f, f, 9], [m * L, m * L, m * L]); });
    for (const [n, s] of [['gauche', 1], ['droite', -1]]) {
      const q = par.get(n), xr = Math.abs(q?.joints.corps?.[0] ?? A.r * 1.7), e = demi - xr, M = 3.75 * 0.5 * 0.42 * e * (combat ? 1.7 : 1); // 2,5 g, avec la marge exigée de moitié en plus ; 9 g pour un avion de combat
      lie(q, corps, q?.joints.corps || [s * xr, 0, 0], combat ? [5, 5, 5] : [3, 3, 3], [0.6 * M, 0.75 * M, M]);
      const p = par.get(s > 0 ? 'boutG' : 'boutD'); if (p && q) { const xb = Math.abs(p.joints[n]?.[0] ?? demi * 0.68), k = clamp((demi - xb) / e, 0.1, 1) ** 2; lie(p, q, p.joints[n] || [s * xb, 0, q.c[2]], [0.9, 0.9, 0.9], [0.5 * M * k, 0.9 * M * k, 1.3 * M * k]); }
    }
    for (const q of pods) { const s = q.c[0] > 0 ? 'gauche' : 'droite', w = par.get(s), loin = Math.abs(q.c[0]) > A.r * 2 && w && Math.abs(q.c[2] - w.c[2]) < w.t[2]; lie(q, loin ? w : suite.slice().sort((a, b) => Math.abs(a.c[2] - q.c[2]) - Math.abs(b.c[2] - q.c[2]))[0], [q.c[0], q.c[1] + q.t[1] * 0.5, q.c[2] - q.t[2] * 0.15], [0.55, 0.9, 0.8].map((f) => f / fort), [1.1, 0.8, 0.6].map((f) => (f * q.t[1]) / fort)); }
    for (const q of trains) lie(q, suite.slice().sort((a, b) => Math.max(0, Math.abs(a.c[2] - q.c[2]) - a.t[2] / 2) - Math.max(0, Math.abs(b.c[2] - q.c[2]) - b.t[2] / 2))[0], [q.c[0], q.c[1] + q.t[1] * 0.5, q.c[2]], q.avant ? [0.35, 1.1, 0.4].map((f) => f / fort) : [0.7, 2.6, 0.75].map((f) => f / fort), (q.avant ? [0.45, 2, 0.4] : [0.8, 3, 0.8]).map((f) => (f * q.t[1]) / fort));
    return { P, liens, A, combat, petit, W };
  }

  // ---------------------------------------------------------------------
  // Le monde. sol(e, n) -> { h, pente, eau, piste } ; toit(e, n) -> hauteur du toit, s'il y a un immeuble ; plan : { p, n, large, haut } (coque d'un navire)
  // ---------------------------------------------------------------------
  function cree(av, { ax, p, v, w = [0, 0, 0], sol, toit = null, plan = null, vent = [0, 0, 0], charge = 1, vole = false }) {
    const mur = toit && ((e, n, h) => h < toit(e, n)), { P, liens, A, combat } = av, faits = [], blocs = []; let t = 0, reste = 0;

    // ----- Blocs : des sections encore attachées bougent ensemble -----
    function bloc(S, ax0, versMonde, vitesse, tour) {
      const B = { S, ax: ax0.map((q) => q.slice()), dort: 0 }; masse(B); B.p = versMonde(B.c); B.v = vitesse(B.p); B.w = tour.slice(); B.L = moment(B, B.w); for (const q of S) q.B = B; blocs.push(B); return B;
    }
    function masse(B) {
      const c = [0, 0, 0]; let m = 0; for (const q of B.S) { m += q.m; for (let i = 0; i < 3; i++) c[i] += q.m * q.c[i]; } B.m = m; B.c = c.map((x) => x / m);
      const I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const q of B.S) { const r = plus(q.c, -1, B.c), d = dot(r, r); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) I[i][j] += (i === j ? q.I[i] + q.m * d : 0) - q.m * r[i] * r[j]; }
      const k0 = croix(I[1], I[2]), k1 = croix(I[2], I[0]), k2 = croix(I[0], I[1]), D = dot(I[0], k0); B.I = I; B.K = [0, 1, 2].map((i) => [k0[i] / D, k1[i] / D, k2[i] / D]);
    }
    const monde = (B, q) => [B.ax[0][0] * q[0] + B.ax[1][0] * q[1] + B.ax[2][0] * q[2], B.ax[0][1] * q[0] + B.ax[1][1] * q[1] + B.ax[2][1] * q[2], B.ax[0][2] * q[0] + B.ax[1][2] * q[1] + B.ax[2][2] * q[2]];
    const avion = (B, q) => [dot(B.ax[0], q), dot(B.ax[1], q), dot(B.ax[2], q)], fois = (M, q) => [dot(M[0], q), dot(M[1], q), dot(M[2], q)];
    const moment = (B, w1) => monde(B, fois(B.I, avion(B, w1))), tourne = (B, L) => monde(B, fois(B.K, avion(B, L)));
    const bras = (B, q) => monde(B, [q[0] - B.c[0], q[1] - B.c[1], q[2] - B.c[2]]);
    const pointe = (B, q) => { const r = bras(B, q); return [B.p[0] + r[0], B.p[1] + r[1], B.p[2] + r[2]]; };
    const vit = (B, r) => { const w1 = B.w; return [B.v[0] + w1[1] * r[2] - w1[2] * r[1], B.v[1] + w1[2] * r[0] - w1[0] * r[2], B.v[2] + w1[0] * r[1] - w1[1] * r[0]]; };
    // Une impulsion J sur la section q, au bout du bras r. Elle compte aussi pour la charge des attaches
    function pousse(B, q, r, J) { const T = croix(r, J); ajoute(B.v, 1 / B.m, J); ajoute(B.L, 1, T); ajoute(B.w, 1, tourne(B, T)); ajoute(q.J, 1, J); ajoute(q.T, 1, T); }
    const rigide = (B, r, u) => 1 / (1 / B.m + dot(croix(tourne(B, croix(r, u)), r), u)); // la masse que sent un choc en ce point

    // ----- Portance de départ : l'aile portait déjà cette charge, et la queue tenait l'assiette -----
    const ailes = P.filter((q) => aile(q.nom)), aireAiles = ailes.reduce((s, q) => s + q.S, 0) || 1, queue = P.find((q) => q.nom === 'queue') || P.find((q) => q.nom === 'arriere');
    const portance = (a) => { const b = Math.abs(a); return Math.sign(a) * (b < 0.24 ? 4.5 * b : lerp(1.08, 0.7 + 0.9 * b, doux(0.24, 0.42, b))); };
    const V0 = long(v), vb = [dot(ax[0], v), dot(ax[1], v), dot(ax[2], v)], a0 = V0 > 5 ? Math.asin(clamp(-vb[1] / V0, -1, 1)) : 0, qd = 0.5 * AIR * V0 * V0; let cal = 0.09, calQ = 0, abime = 0; // abime : volets et bord de fuite arrachés en raclant le sol
    for (const q of ailes) q.S *= (A.S * 0.86) / aireAiles; // l'aile compte pour sa vraie surface ; le reste est dans le fuselage
    const Sq = A.S * (combat ? 0.12 : 0.15), Sd = (0.064 * A.S * A.b) / A.l, // la dérive, moins l'effet contraire du fuselage : un avion de ligne revient mollement dans l'axe
       zq = queue ? queue.c[2] - queue.t[2] * 0.22 : -A.l * 0.42;
    if (V0 > 25) { const veut = clamp((charge * A.m * G) / (qd * A.S * 0.86), -0.9, 1); let a = -0.5, b = 0.5; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (portance(c) < veut) a = c; else b = c; } cal = clamp(a - a0, vole ? -0.3 : 0, 0.3); let M = 0; for (const q of ailes) M += q.S * portance(a0 + cal) * (q.c[2] + 0.1 * q.t[2]); calQ = clamp(-M / (Sq * zq * 4.5) - a0, -0.25, 0.25) || 0; }

    bloc(P.slice(), ax, (c) => { const r = [0, 1, 2].map((i) => ax[0][i] * c[0] + ax[1][i] * c[1] + ax[2][i] * c[2]); return [p[0] + r[0], p[1] + r[1], p[2] + r[2]]; }, (ou) => plus(v, 1, croix(w, plus(ou, -1, p))), w);

    // ----- L'air : chaque aile porte selon son angle, la coque freine en travers -----
    function plaque(B, q, pt, N, S, f, h, cal1) {
      const r = bras(B, pt), u = plus(vit(B, r), -1, vent), V = long(u); if (V < 4) return; const n = monde(B, N), s = dot(u, n) / V, F = 0.5 * AIR * V * V * S * f(-s + cal1), lim = 0.25 * B.m * V / h; pousse(B, q, r, n.map((x) => x * clamp(F, -lim, lim) * h));
      const d = clamp(0.5 * AIR * V * S * 0.012, 0, (0.2 * B.m) / h); pousse(B, q, r, u.map((x) => -x * d * h));
    }
    const travers = (s) => 1.1 * s * Math.abs(s);
    function air(B, h) {
      if (B.S.some((q) => q.contact && !q.jambe)) abime = Math.min(0.6, abime + h * 0.1); const cal1 = cal * (1 - abime) - 0.02 * abime;
      if (long(B.v) < 6 && long(B.w) < 1) return; let tete = null;
      for (const q of B.S) {
        if (q.broye || q.eau > 0.3) continue;
        if (aile(q.nom)) plaque(B, q, [q.c[0], q.c[1], q.c[2] + 0.1 * q.t[2]], [0, 1, 0], q.S, portance, h, cal1);
        else if (coque(q.nom)) { const S = 2 * A.r * q.t[2] * 0.8; plaque(B, q, q.c, [0, 1, 0], S, travers, h, 0); plaque(B, q, q.c, [1, 0, 0], S, travers, h, 0); if (!tete || q.c[2] > tete.c[2]) tete = q; if (q === queue) { plaque(B, q, [0, q.c[1], zq], [0, 1, 0], Sq, portance, h, calQ); plaque(B, q, [0, q.c[1] + A.r * 1.6, zq], [1, 0, 0], Sd, portance, h, 0); } }
        else plaque(B, q, q.c, [0, 0, 1], q.t[0] * q.t[1] * 0.6, travers, h, 0);
      }
      if (tete) { const r = bras(B, tete.c), u = plus(vit(B, r), -1, vent), V = long(u), k = clamp(0.5 * AIR * V * Math.PI * A.r * A.r * (tete.nom === 'nez' ? 0.16 : 0.8), 0, (0.2 * B.m) / h); pousse(B, tete, r, u.map((x) => -x * k * h)); }
    }

    // ----- Ce que la section peut encore supporter, et la part déjà écrasée -----
    const force = (q, n) => Math.hypot(q.F[0] * n[0], q.F[1] * n[1], q.F[2] * n[2]), moyenne = (L, n) => Math.abs(n[0]) * L[0] + Math.abs(n[1]) * L[1] + Math.abs(n[2]) * L[2];
    const tenue = (q) => (q.scoop ? 1 + 3 * doux(0.3, 0.55, q.ecrase || 0) : 1 - 0.75 * (q.ecrase || 0)); // une coque écrasée ne tient plus ; un moteur, si : sous son capot, il est plein
    function ecrasement(B, q, n, nb, h0, avance) { let m = -1e9; for (const k of q.pts) m = Math.max(m, dot(bras(B, k.q), n)); const e = Math.abs(nb[0]) * q.t[0] + Math.abs(nb[1]) * q.t[1] + Math.abs(nb[2]) * q.t[2]; return clamp(1 - (m - h0 - avance) / e, 0, 1); }

    // ----- Le sol, la mer ou un mur -----
    function contacts(B, h) {
      const C = [];
      for (const q of B.S) {
        const S = q.sol, prise = []; let dedans = 0; q.contact = 0;
        for (const k of q.pts) {
          const r = bras(B, k.q), x = B.p[0] + r[0], y = B.p[1] + r[1], z = B.p[2] + r[2], e = S.h + S.pente[0] * (x - q.p[0]) + S.pente[1] * (y - q.p[1]) - z;
          if (e > 0) { if (S.eau) { dedans++; eau(B, q, k, r, e, h); } else prise.push({ q, k, r, n: S.n, e, dur: Boolean(S.piste || S.toit) }); }
          if (q.murs) for (const M of q.murs) { const m = -((x - M.p[0]) * M.n[0] + (y - M.p[1]) * M.n[1]); if (m > 0 && m < 14 && z < M.haut && Math.abs((x - M.p[0]) * M.n[1] - (y - M.p[1]) * M.n[0]) < M.large) prise.push({ q, k, r, n: M.n, e: m, dur: true, mur: true }); }
        }
        if (S.eau) { q.eau = dedans / q.pts.length; if (dedans) flotte(B, q, h); } else q.eau = 0;
        if (!prise.length) continue; q.contact = prise.length;
        for (const c of prise) {
          const nb = avion(B, c.n), F0 = (force(q, nb) * tenue(q)) / Math.max(3, prise.length), Fs = c.dur ? 1e12 : 4.5e5 * moyenne(q.surface, nb); c.nb = nb;
          c.cap = Math.min(F0, Fs * (0.6 + c.e / 0.25)); c.tient = c.dur ? 0 : clamp(0.25 * (F0 / Fs - 0.6), 0, q.jambe ? 0.5 : 0.35 + 0.1 * A.r); // profondeur que le sol mou peut prendre avant que la tôle cède
          const u = vit(B, c.r); c.vn0 = dot(u, c.n); c.K = rigide(B, c.r, c.n); c.J = 0; c.Jt = [0, 0, 0]; const sous = clamp(c.e / 0.4, 0, 1.2);
          const roule = q.jambe && !c.mur && B.S.length > 2; if (roule) { const d = plus(u, -c.vn0, c.n), l = long(d) || 1, c2 = (dot(d, B.ax[2]) / l) ** 2; c.mu = lerp(0.6, c.dur ? 0.05 : 0.12 + 0.4 * sous, c2); } else c.mu = c.mur ? 0.35 : (c.dur ? 0.2 : 0.35) + q.mu;
          c.laboure = c.dur ? 0 : (2e5 + q.soc * dot(u, u)) * q.large * clamp(c.e, 0, 0.8) * h; // le sol mou retient ce qui s'y enfonce, et bien plus à grande vitesse : il faut lancer la terre
          if (c.vn0 < -0.3) { q.choc = Math.max(q.choc, -c.vn0); if (-c.vn0 > (q.tape || 0)) q.tape = -c.vn0; }
          C.push(c);
        }
      }
      for (let tour = 0; tour < 4; tour++) for (const c of C) {
        const u = vit(B, c.r), vn = dot(u, c.n), sort = c.dur && c.vn0 > -0.6 ? Math.min(0.7, c.e * 6) : 0, J1 = clamp(c.J - (vn - sort) * c.K * 0.9, 0, c.cap * h), d = J1 - c.J; c.J = J1; if (d) pousse(B, c.q, c.r, c.n.map((x) => x * d));
        const u2 = vit(B, c.r), vt = plus(u2, -dot(u2, c.n), c.n), l = long(vt); if (l < 1e-3) continue; const T = vt.map((x) => x / l), K = rigide(B, c.r, T), N = plus(c.Jt, -l * K * 0.8, T), m = long(N), max = c.mu * c.J + (c.J > 0 ? c.laboure : 0), k = m > max ? max / m : 1, D = [N[0] * k - c.Jt[0], N[1] * k - c.Jt[1], N[2] * k - c.Jt[2]]; c.Jt = N.map((x) => x * k); pousse(B, c.q, c.r, D);
      }
      for (const c of C) { // ce que la force n'a pas arrêté : la tôle s'écrase
        const { q, k } = c, u = vit(B, c.r), vn = dot(u, c.n), trop = c.e - vn * h - c.tient; if (c.J > q.pousse) { q.pousse = c.J; q.bas = [B.p[0] + c.r[0], B.p[1] + c.r[1], B.p[2] + c.r[2]]; q.nSol = c.n; q.mou = !c.dur; q.fond = c.e; }
        q.frotte = Math.max(q.frotte, c.mur ? 0 : long(plus(u, -vn, c.n)));
        if (trop > 0.004 && c.vn0 < -0.35) { ajoute(k.q, trop, c.nb); k.e += trop; q.plie = Math.max(q.plie || 0, trop); q.face = { n: c.n, mur: c.mur, tient: c.tient }; if (q.jambe && k.e > q.course) q.cede = true; }
      }
      for (const q of B.S) if (q.contact && q.face) { const c = C.find((x) => x.q === q); if (c) { const h0 = (c.mur ? dot(c.n, [q.murs[0].p[0] - B.p[0], q.murs[0].p[1] - B.p[1], 0]) : dot(c.n, [q.p[0] - B.p[0], q.p[1] - B.p[1], q.sol.h - B.p[2]])); q.ecrase = Math.max(q.ecrase || 0, ecrasement(B, q, c.n, c.nb, h0, Math.max(0, -c.vn0) * h)); } }
    }

    // ----- L'eau : elle repousse la tôle qui avance contre elle. À grande vitesse, elle est presque aussi dure que le sol -----
    function eau(B, q, k, r, e, h) {
      const u = vit(B, r), N = monde(B, k.N), vn = dot(u, N), l = long(u), entre = clamp(e / 0.35, 0, 1); if (e > 30) return; const nb = k.N, S = moyenne(q.surface, nb) * (q.scoop ? 1.15 : 1), max = ((force(q, nb) * 1.3 * tenue(q)) / 5) * (q.longeron ? 1 + 9 * doux(0.08, 0.2, k.e / q.longeron) : 1); // derrière le bord d'attaque d'une aile, il y a le longeron : il ne s'écrase presque pas
      if (vn > 0) {
        const F = 0.5 * MER * 1.1 * S * vn * vn * entre, K = rigide(B, r, N), J = Math.min(F * h, max * h, 0.3 * K * vn); pousse(B, q, r, N.map((x) => -x * J));
        if (F > max && vn > 9) { const d = (1 - max / F) * vn * h * 0.7; ajoute(k.q, -d, nb); k.e += d; q.plie = Math.max(q.plie || 0, d); q.face = { eau: true, N: nb }; q.ecrase = Math.max(q.ecrase || 0, clamp(k.e / (0.8 * (Math.abs(nb[0]) * q.t[0] + Math.abs(nb[1]) * q.t[1] + Math.abs(nb[2]) * q.t[2])), 0, 1)); }
        q.choc = Math.max(q.choc, vn); q.tape = Math.max(q.tape || 0, vn * (F > max ? 1 : 0.4)); if (J > q.pousse) { q.pousse = J; q.bas = [B.p[0] + r[0], B.p[1] + r[1], q.sol.h]; }
      }
      const f = Math.min(0.25, h * (0.55 + 0.012 * l)) * (q.m / q.pts.length); pousse(B, q, r, u.map((x, i) => -x * f * (i === 2 ? 2.4 : 1))); q.frotte = Math.max(q.frotte, Math.hypot(u[0], u[1]));
    }
    function flotte(B, q, h) { // la poussée de l'eau, aux deux bouts de la section. Une coque ouverte se remplit
      const ouverte = q.ouvert || q.ecrase > 0.25; q.noye = clamp((q.noye || 0) + h * (coque(q.nom) ? (ouverte ? 0.085 : 0.006 + (q.ecrase || 0) * 0.05) : ouverte ? 0.05 : 0.012), 0, 0.97); const ax2 = aile(q.nom) ? 0 : 2, demi = coque(q.nom) ? A.r : Math.max(0.3, q.t[1] * 0.5);
      for (const s of [-0.34, 0.34]) { const c = q.c.slice(); c[ax2] += s * q.t[ax2]; const r = bras(B, c), e = q.sol.h - (B.p[2] + r[2] - demi), f = doux(0, 1, e / (2 * demi)); if (!f) continue; const vz = vit(B, r)[2], monte = vz > 0 ? Math.max(0, 1 - (vz / 5) ** 2) : 1; pousse(B, q, r, [0, 0, MER * G * (q.volume / 2) * f * (1 - q.noye) * monte * h]); } // l'eau freine ce qui remonte : rien ne jaillit hors de la mer
    }

    // ----- Les attaches : la charge de chacune, puis la casse -----
    function charges(B, v0, w0, h) {
      if (B.S.length < 2) return; const dw = plus(B.w, -1, w0), dv = plus(B.v, -1, v0), ici = liens.filter((l) => !l.casse && l.a.B === B && l.b.B === B), porte = new Map();
      for (const q of B.S) { const r = bras(B, q.c), a = plus(plus(dv, 1, croix(dw, r)), h, croix(B.w, croix(B.w, r))), ma = a.map((x) => x * q.m), Iw = monde(B, avion(B, dw).map((x, i) => x * q.I[i])); porte.set(q, { F: plus(ma, -1, q.J), M: plus(plus(Iw, 1, croix(r, ma)), -1, q.T) }); } // moments comptés autour du centre du bloc
      for (const l of ici) {
        const F = [0, 0, 0], M = [0, 0, 0], file = [l.a], vu = new Set([l.b, l.a]); while (file.length) { const q = file.pop(), c = porte.get(q); ajoute(F, 1, c.F); ajoute(M, 1, c.M); for (const k of ici) for (const [a, b] of [[k.a, k.b], [k.b, k.a]]) if (a === q && !vu.has(b) && k !== l) { vu.add(b); file.push(b); } }
        const r = bras(B, l.x), m = plus(M, -1, croix(r, F)), f = avion(B, F), g = avion(B, m), u = Math.min(1, h / l.tau); let s = 0;
        for (let i = 0; i < 3; i++) { l.q[i] += (f[i] / h - l.q[i]) * u; l.q[i + 3] += (g[i] / h - l.q[i + 3]) * u; s += (l.q[i] / l.F[i]) ** 2 + (l.q[i + 3] / l.M[i]) ** 2; }
        l.s = Math.sqrt(s); l.max = Math.max(l.max || 0, l.s); if (l.s > 1 || l.a.cede) l.rompt = true;
      }
    }
    function casse(l, cause) { if (l.casse) return; l.casse = true; l.a.ouvert = l.b.ouvert = true; const B = l.a.B, x = pointe(B, l.x); for (const q of [l.a, l.b]) if (coque(q.nom) && coque(l.a.nom) && coque(l.b.nom)) { const s = Math.sign(l.x[2] - q.c[2]); for (const k of q.pts) if (k.d[2] === s) k.N = norme([k.N[0], k.N[1], s * 1.4]); } faits.push({ type: 'casse', a: l.a, b: l.b, p: x, v: vit(B, plus(x, -1, B.p)), cause, t }); }
    function separe(B) { // le bloc se partage en groupes encore attachés
      const reste = new Set(B.S), L = liens.filter((l) => !l.casse), groupes = []; while (reste.size) { const q0 = reste.values().next().value, g = [q0]; reste.delete(q0); for (let i = 0; i < g.length; i++) for (const l of L) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) if (a === g[i] && reste.has(b)) { reste.delete(b); g.push(b); } groupes.push(g); }
      if (groupes.length < 2) return; blocs.splice(blocs.indexOf(B), 1); for (const g of groupes) bloc(g, B.ax, (c) => pointe(B, c), (ou) => vit(B, plus(ou, -1, B.p)), B.w);
    }

    // ----- Un petit pas de temps -----
    function pasB(B, h) {
      const v0 = B.v.slice(), w0 = B.w.slice(); for (const q of B.S) { q.J = [0, 0, -q.m * G * h]; q.T = croix(bras(B, q.c), q.J); } B.v[2] -= G * h;
      air(B, h); contacts(B, h); charges(B, v0, w0, h);
      ajoute(B.p, h, B.v); const l = long(B.w), a = Math.min(l, 25) * h;
      if (a > 1e-7) { const k = B.w.map((x) => x / l), c = Math.cos(a), s = Math.sin(a), T = (u) => { const x = croix(k, u), d = dot(k, u) * (1 - c); return [u[0] * c + x[0] * s + k[0] * d, u[1] * c + x[1] * s + k[1] * d, u[2] * c + x[2] * s + k[2] * d]; }, Z = norme(T(B.ax[2])), Y0 = T(B.ax[1]), Y = norme(plus(Y0, -dot(Y0, Z), Z)); B.ax = [croix(Y, Z), Y, Z]; }
      B.w = tourne(B, B.L); // l'élan de rotation se garde : un morceau allongé culbute
    }
    function murPres(B, q) { // de quel côté est la façade ? On regarde autour du point touché
      if (plan) return [plan]; if (!mur) return null; let L = q.murs;
      if (!L) for (const k of q.pts) { const x = pointe(B, k.q), ht = toit(x[0], x[1]) - 1.5; if (x[2] > ht) continue; // posé sur le toit, il ne touche pas la façade
        let n = [0, 0, 0]; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832, c = [Math.cos(a), Math.sin(a), 0]; for (const d of [2.5, 5, 8]) if (!mur(x[0] + c[0] * d, x[1] + c[1] * d, x[2])) ajoute(n, 1 / d, c); }
        const va = [-B.v[0], -B.v[1], 0], lv = long(va); n = long(n) > 0.15 ? norme(n) : [0, 0, 0]; if (lv > 3) { const f = norme(va); n = dot(n, f) > 0.2 ? n : f; } else if (!long(n)) continue;
        let d = 0; while (d < 14 && mur(x[0] + n[0] * d, x[1] + n[1] * d, x[2])) d += 0.5; L = [{ p: [x[0] + n[0] * d, x[1] + n[1] * d], n, haut: ht, large: 28, vu: t }]; break; }
      return L && t - L[0].vu < 8 ? L : null;
    }
    const pret = (q, B) => { const c = pointe(B, q.c); q.p = c; let s = sol(c[0], c[1]); if (toit) { const h = toit(c[0], c[1]); if (h > s.h + 1 && c[2] > h - Math.min(3, A.r)) s = { h, pente: [0, 0], eau: false, piste: null, toit: true }; } q.sol = { h: s.h, pente: s.pente, eau: Boolean(s.eau && !s.piste), piste: s.piste, toit: s.toit, n: norme([-s.pente[0], -s.pente[1], 1]) }; if (long(B.v) > 2.5) q.murs = murPres(B, q); };
    function pas(dt) {
      for (const q of P) { q.choc = q.frotte = q.pousse = 0; q.bas = null; q.plie = 0; }
      for (const B of blocs) for (const q of B.S) pret(q, B);
      reste += dt; while (reste >= PAS) {
        reste -= PAS; t += PAS;
        for (const B of blocs.slice()) { if (B.dort > 0.7) continue; pasB(B, PAS); if (long(B.v) < 0.25 && long(B.w) < 0.08) B.dort += PAS; else B.dort = 0; }
        for (const l of liens) if (l.rompt && !l.casse) casse(l, 'charge');
        for (const q of P) if (!q.broye && q.ecrase > 0.86 && q.tape > 12 && !q.jambe) { // entièrement écrasée : elle reste là, le reste continue
          q.broye = true; q.noye = Math.max(q.noye || 0, 0.72); const B = q.B, c = pointe(B, q.c); faits.push({ type: 'broye', a: q, p: c, v: vit(B, plus(c, -1, B.p)), t }); for (const l of liens) if (!l.casse && (l.a === q || l.b === q)) casse(l, 'ecrase'); q.neuf = true;
        }
        for (const B of blocs.slice()) { const n = blocs.length; separe(B); if (blocs.length !== n) for (const B2 of blocs) for (const q of B2.S) if (!q.sol) pret(q, B2); }
        for (const q of P) if (q.neuf) { q.neuf = false; const B = q.B, n = q.face?.n || q.sol?.n || [0, 0, 1], vn = dot(B.v, n), g = q.face?.mur ? 0.1 : clamp(0.66 - 0.75 * (q.tape / (long(B.v) + q.tape)), 0.15, 0.6); if (B.S.length === 1) { B.v = plus(B.v, -vn, n).map((x) => x * g); B.w = B.w.map((x) => x * 0.15); B.L = moment(B, B.w); } }
      }
      for (const B of blocs) for (const q of B.S) { const r = bras(B, q.c); q.p = [B.p[0] + r[0], B.p[1] + r[1], B.p[2] + r[2]]; q.v = vit(B, r); }
    }
    // Recule l'avion jusqu'au moment où il touche à peine : le simulateur s'aperçoit du choc un peu trop tard
    function recule() {
      const B = blocs[0]; let T = 0; for (const q of B.S) pret(q, B); const V = long(B.v), dedans = () => B.S.some((q) => !q.jambe && q.pts.some((k) => { const x = pointe(B, k.q), s = q.sol; return s.h + s.pente[0] * (x[0] - q.p[0]) + s.pente[1] * (x[1] - q.p[1]) - x[2] > 0.15 || (mur && mur(x[0], x[1], x[2])); }));
      if (V > 4) while (T * V < 24 && dedans()) { const d = 0.5 / V; ajoute(B.p, -d, B.v); T += d; for (const q of B.S) { ajoute(q.p, -d, B.v); pret(q, B); } } return T;
    }
    return { P, blocs, liens, faits, pas, recule, casse: (l, cause) => { casse(l, cause); for (const B of blocs.slice()) separe(B); }, pointe, get t() { return t; } };
  }
  return { section, prepare, cree, coque, aile, PAS };
})();
