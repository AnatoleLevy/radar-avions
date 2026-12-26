// =====================================================================
//  Réacteurs des avions de ligne : capot, lèvre, soufflante aux vraies aubes, corps chaud, tuyère et mât
//
//  Les points sont écrits [x, y, s] : x vers l'aile gauche, y vers le haut, s = distance depuis le nez, en mètres.
//  « nappe » les tourne vers l'extérieur et calcule des reflets sans pli. Aucune dépendance.
// =====================================================================
import { RAD, Maille, lerp, borne, lisser, cross, sub, dot, norme, courbe } from './formes.mjs';

const TAU = 2 * Math.PI;
const Z = ([x, y, s]) => [x, y, -s];
// Couleur « #rrggbb » → nombres linéaires, comme les attend le format glTF
export const teinte = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

// Rangées de points → surface. boucle : la dernière colonne rejoint la première.
// vers(p) : direction de l'extérieur au point p, en [x, y, s]. style(i, j) → { mat, col } change la matière d'une case ; null la supprime.
// Les reflets passent d'une case à l'autre sans pli, sauf aux arêtes de plus de « pli » degrés, même quand la matière change.
export function nappe(m, mat, R, { boucle = false, vers, style, col, rep, pli = 38 } = {}) {
  const I = R.length - 1, n = R[0].length, J = boucle ? n : n - 1, P = R.map((r) => r.map(Z)), k1 = (j) => (j + 1) % n;
  const G = []; let signe = 0;
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
    const a = P[i][j], b = P[i][k1(j)], c = P[i + 1][k1(j)], d = P[i + 1][j], g = cross(sub(c, a), sub(d, b)); G.push(g);
    if (vers) { const q = [0, 1, 2].map((x) => (R[i][j][x] + R[i + 1][k1(j)][x]) / 2), v = vers(q); signe += g[0] * v[0] + g[1] * v[1] - g[2] * v[2]; } else signe += dot(g, a);
  }
  const s = signe < 0 ? -1 : 1, U = G.map(norme), lim = Math.cos(pli * RAD), en = (i, j) => (i < 0 || i >= I || (!boucle && (j < 0 || j >= J)) ? -1 : i * J + ((j + J) % J));
  // Normale au coin (di, dj) de la case (i, j) : moyenne des cases voisines qui ne font pas d'arête avec elle
  const nor = (i, j, di, dj) => {
    const q = en(i, j), N = [0, 0, 0]; if (Math.hypot(...G[q]) < 1e-12) return null;
    for (const [a, b] of [[i, j], [i + di, j], [i, j + dj], [i + di, j + dj]]) { const t = en(a, b); if (t >= 0 && dot(U[t], U[q]) > lim) for (let d = 0; d < 3; d++) N[d] += G[t][d]; }
    return norme(N).map((v) => v * s);
  };
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
    const st = style ? style(i, j) : {}; if (st === null) continue;
    const a = P[i][j], b = P[i][k1(j)], c = P[i + 1][k1(j)], d = P[i + 1][j], M = st?.mat || mat, C = st?.col || col, na = nor(i, j, -1, -1); if (!na) continue;
    const nb = nor(i, j, -1, 1), nc = nor(i, j, 1, 1), nd = nor(i, j, 1, -1), t = (p, q, r, x, y, z) => { if (Math.hypot(...cross(sub(q, p), sub(r, p))) < 1e-10) return; if (s > 0) m.tri(M, p, q, r, rep, C, [x, y, z]); else m.tri(M, p, r, q, rep, C, [x, z, y]); };
    t(a, b, c, na, nb, nc); t(a, c, d, na, nc, nd);
  }
  return m;
}
// Disque plat ou en cône au bout d'une rangée de points. sens : +1 regarde vers l'arrière, −1 vers l'avant
export function bouche(m, mat, R, sens, { centre, col, rep } = {}) {
  const n = R.length, c = centre || R.reduce((t, p) => t.map((v, d) => v + p[d] / n), [0, 0, 0]);
  for (let j = 0; j < n; j++) { const a = R[j], b = R[(j + 1) % n], g = cross(sub(Z(a), Z(c)), sub(Z(b), Z(c))); if (Math.hypot(...g) < 1e-10) continue; if (-g[2] * sens > 0) m.tri(mat, Z(c), Z(a), Z(b), rep, col); else m.tri(mat, Z(c), Z(b), Z(a), rep, col); }
  return m;
}
export const anneauRond = (x, y, s, r, n = 32, de = 0) => Array.from({ length: n }, (_, j) => { const a = de + (j / n) * TAU; return [x + Math.sin(a) * r, y + Math.cos(a) * r, s]; });
export const depuisAxe = (x, y) => (p) => [p[0] - x, p[1] - y, 0], versAxe = (x, y) => (p) => [x - p[0], y - p[1], 0];

// ---------------------------------------------------------------------
// Les vrais moteurs. df : diamètre de la soufflante (m) ; n : nombre d'aubes ; aubes : « noires » (carbone, bord en titane) ou « grises »
// cone : dessin blanc du cône, « virgule » (CFM, GE) ou « spirale » (Rolls-Royce, Pratt & Whitney, IAE)
// ---------------------------------------------------------------------
export const MOTEURS = {
  cfm3: { df: 1.52, n: 38, cone: 'virgule' }, cfm5b: { df: 1.735, n: 36, cone: 'virgule' }, cfm5c: { df: 1.84, n: 36, cone: 'virgule' }, cfm7b: { df: 1.55, n: 24, cone: 'virgule' },
  leap1a: { df: 1.98, n: 18, aubes: 'noires', cone: 'virgule' }, leap1b: { df: 1.76, n: 18, aubes: 'noires', cone: 'virgule' },
  v2500: { df: 1.6, n: 22, cone: 'spirale' }, pw1100: { df: 2.06, n: 20, cone: 'spirale' }, pw1500: { df: 1.85, n: 18, cone: 'spirale' },
  cf680c2: { df: 2.36, n: 38, cone: 'virgule' }, ge90: { df: 3.25, n: 22, aubes: 'noires', cone: 'virgule' }, ge9094: { df: 3.12, n: 22, aubes: 'noires', cone: 'virgule' },
  genx1: { df: 2.82, n: 18, aubes: 'noires', cone: 'virgule' }, genx2: { df: 2.66, n: 18, aubes: 'noires', cone: 'virgule' },
  trent5: { df: 2.47, n: 26, cone: 'spirale' }, trent7: { df: 2.47, n: 26, cone: 'spirale' }, trent70: { df: 2.84, n: 20, cone: 'spirale' }, trent9: { df: 2.95, n: 24, cone: 'spirale' }, trentxwb: { df: 3.0, n: 22, cone: 'spirale' },
  rb211: { df: 1.88, n: 22, cone: 'spirale' }, cf3410: { df: 1.35, n: 24, cone: 'virgule' }, cf348: { df: 1.17, n: 28, cone: 'virgule' }, cf343: { df: 1.12, n: 28, cone: 'virgule' },
  jt8d: { df: 1.25, n: 34, cone: 'spirale' }, ae3007: { df: 0.98, n: 24, cone: 'spirale' },
  fj44: { df: 0.6, n: 20, cone: 'spirale' }, pw545: { df: 0.82, n: 24, cone: 'spirale' }, pw535: { df: 0.7, n: 20, cone: 'spirale' }, tfe731: { df: 0.73, n: 28, cone: 'spirale' },
  pw307: { df: 0.83, n: 22, cone: 'spirale' }, cfe738: { df: 0.9, n: 28, cone: 'spirale' }, htf7350: { df: 0.87, n: 22, cone: 'spirale' }, br710: { df: 1.22, n: 24, cone: 'spirale' }, passport: { df: 1.32, n: 18, cone: 'spirale' }, br725: { df: 1.27, n: 24, cone: 'spirale' }, pearl700: { df: 1.31, n: 24, cone: 'spirale' },
};
// Toutes les mesures d'un réacteur, avec des valeurs courantes quand elles ne sont pas données.
// x, y : centre ; s : lèvre d'entrée d'air ; d : diamètre maximal du capot ; l : longueur totale, cône arrière compris.
// Le reste est en fraction du rayon (r…), de la longueur du capot (u…) ou en mètres.
export function reglages(e) {
  const M = MOTEURS[e.m] || {}, mixte = e.type === 'mixte', d = e.d, R = d / 2, l = e.l, lc = e.lc ?? l * (e.capot ?? (mixte ? 0.9 : 0.64));
  const df = Math.min(e.df ?? M.df ?? d * 0.79, d * 0.9), rf = df / 2;
  return {
    n: e.pales || M.n || 24, aubes: 'grises', cone: 'spirale', ...M, ...e, mixte, R, l, lc, df, rf, pales: e.pales || M.n || 24,
    rl: e.rl ?? Math.max(0.865, (rf / R) * 1.055), rg: e.rg ?? 0.965 * (rf / R), // bord de la lèvre, col de l'entrée d'air
    levre: e.levre ?? 0.085 * d, um: e.um ?? 0.36, rs: e.rs ?? (mixte ? 0.72 : 0.83), sf: e.sf ?? 0.36 * d, biais: e.biais ?? 3,
  };
}

// Soufflante : aubes vrillées, qui se recouvrent près du moyeu, et cône d'entrée. Pièce à part (elle tourne) ; pivot au centre, sur l'axe
export function soufflante(E) {
  const m = new Maille(), { rf, pales: n } = E, rm = rf * (E.moyeu ?? 0.3), large = n < 30, noires = E.aubes === 'noires';
  const bord = teinte(noires ? '#9ba1a8' : '#c3c8cd'), plat = teinte(noires ? '#24272c' : '#848b93'), creux = teinte(noires ? '#17191d' : '#5d646c');
  const Q = noires ? [-0.5, -0.43, -0.2, 0.15, 0.5] : [-0.5, -0.45, -0.15, 0.2, 0.5], K = large ? 8 : 5;
  const aube = (a0) => {
    const R = [];
    for (let k = 0; k <= K; k++) {
      const t = k / K, r = lerp(rm * 0.96, rf * 0.992, t), pas = (TAU * r) / n, corde = pas * lerp(1.05, large ? 1.36 : 1.3, lisser(t * 1.2)) * (large ? 1 : 1.05) + (large ? 0.05 * rf * Math.sin(Math.PI * t) : 0);
      const ang = lerp(18, 63, t ** 0.75) * RAD, camb = lerp(0.13, 0.03, t) * corde;
      const av = large ? -0.055 * rf * Math.sin(Math.PI * Math.min(1, t * 1.12)) + 0.05 * rf * Math.max(0, t - 0.72) / 0.28 : 0; // flèche des grandes aubes : ventre vers l'avant, bout rentré
      const incl = large ? 0.075 * Math.sin(TAU * (t * 0.92 + 0.02)) : 0.02 * Math.sin(Math.PI * t); // allure en S, vue de face
      R.push(Q.map((q) => { const c = camb * (1 - 4 * q * q), ax = q * corde * Math.cos(ang) + c * Math.sin(ang) + av, tg = -q * corde * Math.sin(ang) + c * Math.cos(ang), a = a0 + tg / r + incl; return [Math.sin(a) * r, Math.cos(a) * r, ax]; }));
    }
    const mil = R[K >> 1][2], u = [Math.cos(a0), -Math.sin(a0), -1.2]; void mil;
    nappe(m, 'aube', R, { vers: () => u, pli: 60, style: (i, j) => { const o = lerp(0.42, 1, lisser(((i + 0.5) / K) * 1.5)); return { col: (j ? (j > 2 ? creux : plat) : bord).map((v) => v * o) }; } });
  };
  for (let i = 0; i < n; i++) aube((i / n) * TAU);
  // Cône et sa marque blanche
  const L = rf * (E.lcone ?? 0.5), C = [[0, 0.02], [0.05, 0.2], [0.16, 0.42], [0.34, 0.65], [0.58, 0.85], [0.82, 0.965], [1, 1], [1.35, 1.0]], sa = -L * 0.86, cone = (u) => courbe(C)(u) * rm;
  nappe(m, 'sombre', C.map(([u, k]) => anneauRond(0, 0, sa + u * L, k * rm, 28)), { boucle: true, vers: depuisAxe(0, 0) });
  bouche(m, 'sombre', anneauRond(0, 0, sa, 0.02 * rm, 28), -1);
  const spire = E.cone === 'spirale', T = spire ? 5.6 : 3.6, u0 = spire ? 0.1 : 0.12, u1 = spire ? 0.8 : 0.42, N = 18, lg = spire ? 0.1 : 0.15; // virgule courte ou longue spirale
  const V = Array.from({ length: N + 1 }, (_, i) => { const t = i / N, u = lerp(u0, u1, t), a = -t * T, w = lg * Math.sin(Math.PI * lerp(0.2, 0.98, t)) ** 0.7; return [-1, 0, 1].map((c) => { const v = borne(u + c * w * 0.5, 0.01, 1), r = cone(v) + 0.006 * rf; return [Math.sin(a) * r, Math.cos(a) * r, sa + v * L - 0.006 * rf]; }); });
  nappe(m, 'blanc', V, { vers: (p) => [p[0], p[1], -0.4 * rf] });
  return m;
}

// Capot, conduit, corps chaud et tuyère d'un réacteur. type « separe » : capot court, corps chaud visible derrière (CFM56, GE90, Trent XWB…) ;
// « mixte » : capot long qui couvre tout (V2500, Trent 700…). plat : dessous aplati (Boeing 737). large : capot ovale, plus large que haut (Embraer 190). chevrons : bord dentelé (787, 737 MAX, 747-8).
export function reacteur(e, mat = 'moteur') {
  const E = reglages(e), { x, y, s, R, lc, l, mixte } = E, m = new Maille(), N = E.chevrons > 1 ? 4 * E.chevrons : 64, rep = { x, y: y - R * 1.06, s, l: lc, h: R * 2.12, arriere: E.face }; // face : rien d'écrit du côté du fuselage // chevrons : nombre de dents
  const pente = Math.tan(E.biais * RAD), chute = E.chute || 0; // chute : l'axe descend un peu vers l'arrière (m par m)
  const anneau = (q, r, { dent = 0, plat = 1, axe = 1 } = {}) => Array.from({ length: N }, (_, j) => {
    const a = (j / N) * TAU, sa = Math.sin(a), ca = Math.cos(a), k0 = E.plat ? E.plat * plat * borne(1.18 - q / lc, 0, 1) : 0, k = ca < 0 ? k0 : 0; // dessous aplati, flancs bas un peu renflés
    const X = sa * r * (1 + 0.38 * k0 * lisser((0.75 - ca) / 1.3)) * (1 + ((E.large || 1) - 1) * plat), Y = ca * r * (1 - k * ca * ca), w = axe * (1 - lisser(q / (0.55 * lc)));
    return [x + X, y + Y - chute * q, s + q - pente * Y * w + (dent ? dent * (Math.abs((j % 4) - 2) / 2 - 1) : 0)]; // l'entrée d'air penche : son haut est plus en avant
  });
  const { rl, rg, um, rs, levre, sf } = E, dehors = (u) => (u < um ? rl + (1 - rl) * (1 - (1 - u / um) ** 2.3) ** 0.52 : 1 - (1 - rs) * lisser(((u - um) / (1 - um)) * 0.62 + 0.0) / lisser(0.62));
  // Lèvre en métal poli : du col jusqu'au bord, puis le dessus du capot
  const li = E.li ?? 0.13 * R * 2, B = [], dedansL = (t) => { const a = t * 90 * RAD; return [li * (1 - Math.sin(a)), lerp(rg, rl, 1 - Math.cos(a)) * R]; };
  for (let i = 0; i <= 7; i++) B.push(dedansL(i / 7));
  const uL = levre / lc; for (const t of [0.012, 0.04, 0.09, 0.17, 0.29, 0.45, 0.68, 1]) B.push([levre * t, dehors(uL * t) * R]);
  nappe(m, 'metal', B.map(([q, r]) => anneau(q, r)), { boucle: true, vers: (p) => { const d = Math.hypot(p[0] - x, p[1] - y), k = d < rl * R ? -1 : 1; return [(p[0] - x) * k, (p[1] - y) * k, d < rl * R * 1.02 ? -R * 0.5 : 0]; }, col: E.levreCol && teinte(E.levreCol), pli: 60 });
  // Capot peint. brut : partie arrière laissée en métal (V2500, Trent 700…), en fraction de la longueur
  const dent = E.chevrons ? E.dent ?? 0.075 * R * 2 : 0, U = [uL]; for (const u of [0.07, 0.11, 0.16, 0.22, 0.29, 0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.9, 0.95]) if (u > uL + 0.02) U.push(u); U.push(1);
  if (E.brut) U.push(E.brut); U.sort((a, b) => a - b);
  const peau = U.map((u) => anneau(u * lc, dehors(u) * R, { dent: u === 1 ? dent : 0 })), metal = teinte('#b9b4ac');
  nappe(m, mat, peau, { boucle: true, vers: depuisAxe(x, y), rep: mat === 'moteur' ? rep : null, style: E.brut ? (i) => (U[i] >= E.brut - 1e-6 ? { mat: 'echappement', col: metal } : {}) : null });
  // Tranche du bord arrière, puis l'intérieur du conduit
  const ri = rs - 0.022, gris = teinte('#5b5f64');
  nappe(m, 'echappement', [anneau(lc, dehors(1) * R, { dent }), anneau(lc - 0.004, ri * R, { dent }), anneau(lc * 0.93, (ri + 0.012) * R), anneau(lc * 0.82, (ri + 0.02) * R), anneau(lc * 0.7, (ri + 0.01) * R)], { boucle: true, vers: (p) => [x - p[0], y - p[1], 0.2 * R], col: gris, pli: 50 });
  // Entrée d'air : panneaux gris qui absorbent le bruit, puis carter de la soufflante
  const cr = teinte(E.conduit || '#8a8f95'), carter = teinte('#3a3d41');
  const G = [[li, rg * R], [lerp(li, sf, 0.3), lerp(rg * R, E.rf, 0.45)], [lerp(li, sf, 0.62), lerp(rg * R, E.rf, 0.9)], [sf - 0.09 * R, E.rf * 1.004], [sf - 0.085 * R, E.rf * 1.004], [sf + 0.24 * R, E.rf * 1.004], [sf + 0.5 * R, E.rf * 0.98]];
  nappe(m, 'conduit', G.map(([q, r]) => anneau(q, r, { plat: borne((sf - q) / (sf - li), 0, 1) })), { boucle: true, vers: versAxe(x, y), style: (i) => ({ col: i > 3 ? carter : cr }) });
  bouche(m, 'sombre', anneauRond(x, y, s + sf + 0.42 * R, E.rf * 1.01, 32), -1);
  // Redresseurs fixes derrière la soufflante, qu'on devine entre les aubes
  if (E.rf > 0.5) for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, c = Math.cos(a), t = Math.sin(a), P = (r, q, g) => [x + t * r + c * g, y + c * r - t * g, s + sf + q]; nappe(m, 'echappement', [[P(E.rf * 0.45, 0.28 * R, 0.02 * R), P(E.rf * 0.45, 0.4 * R, 0)], [P(E.rf * 0.99, 0.28 * R, 0.02 * R), P(E.rf * 0.99, 0.4 * R, 0)]], { vers: () => [c, -t, -1], col: teinte('#4b4e53') }); }
  // Arrière : corps chaud, tuyère et cône
  const tole = teinte(E.coeurCol || '#a7a9ac'), chaud = teinte(E.tuyereCol || '#8c8073'), cone = teinte(E.coneCol || '#75695d'), noirci = teinte('#4d443c');
  const rond = (q, r) => anneauRond(x, y - chute * q, s + q, r * R, 40), tourne = (P, col, opts = {}) => nappe(m, 'echappement', P.map(([q, r]) => rond(q, r)), { boucle: true, vers: depuisAxe(x, y), col, ...opts });
  bouche(m, 'sombre', anneau(lc * 0.72, (ri + 0.012) * R), 1);
  if (mixte) {
    const c0 = Math.min(lc, l) * 0.72, cq = (u) => lerp(c0, l, u); tourne([[c0, 0.5], [cq(0.35), 0.45], [cq(0.65), 0.31], [cq(0.86), 0.15], [l, 0.03]], cone); // cône intérieur : il peut finir avant la sortie (l < lc)
    bouche(m, 'echappement', rond(l, 0.03), 1, { col: cone });
  } else {
    const c = E.coeur || [[0.7, 0.67], [0.9, 0.655], [1, 0.635]], lx = E.lx ?? lerp(lc, l, 0.62), rx = E.rx ?? 0.42, r1 = c[c.length - 1][1];
    tourne([...c.map(([u, r]) => [u * lc, r]), [lerp(lc, lx, 0.3), lerp(r1, rx, 0.24)], [lerp(lc, lx, 0.62), lerp(r1, rx, 0.6)]], tole);
    tourne([[lerp(lc, lx, 0.62), lerp(r1, rx, 0.6)], [lerp(lc, lx, 0.82), lerp(r1, rx, 0.83)], [lx, rx]], chaud);
    nappe(m, 'echappement', [rond(lx, rx), rond(lx - 0.004, rx - 0.025), rond(lx - 0.35 * (lx - lc) - 0.1, rx - 0.02)], { boucle: true, vers: (p) => [x - p[0], y - p[1], 0.2 * R], col: noirci, pli: 50 });
    bouche(m, 'sombre', rond(lx - 0.35 * (lx - lc) - 0.08, rx - 0.018), 1);
    const rc = E.rcone ?? rx * 0.68, a = lx - 0.3 * (lx - lc) - 0.08, C = [[0, 1], [0.3, 0.97], [0.55, 0.76], [0.78, 0.44], [0.94, 0.17], [1, 0.05]];
    tourne(C.map(([u, k]) => [lerp(a, l, u), rc * k]), cone); bouche(m, 'echappement', rond(l, rc * 0.05), 1, { col: cone });
  }
  // Ailettes sur le capot : [angle depuis le haut (+ = côté fuselage), début, fin, hauteur]
  for (const [ang, u0, u1, h] of E.ailettes || []) {
    const a = -ang * RAD, c = [Math.sin(a), Math.cos(a)], t = [c[1], -c[0]], ep = 0.012, H = (k) => h * (k / 0.9) ** 1.2, P = (k0, v, g) => { const k = Math.min(k0, 0.9 + 0.1 * (1 - v)), u = lerp(u0, u1, k0 <= 0.9 ? k0 : 0.9 + (k0 - 0.9) * (1 - 0.75 * v)), r = dehors(u) * R - 0.02 + v * (H(Math.min(k, 0.9)) + 0.02), w = ep * (1 - 0.6 * v) * g * Math.min(1, k * 8 + 0.15) * Math.min(1, (1 - k) * 8 + 0.15); return [x + c[0] * r * (E.large || 1) + t[0] * w, y + c[1] * r + t[1] * w, s + u * lc]; };
    for (const g of [-1, 1]) nappe(m, mat, [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.9, 1].map((k) => [0, 0.5, 1].map((v) => P(k, v, g))), { vers: () => [t[0] * g, t[1] * g, 0], rep: mat === 'moteur' ? rep : null });
  }
  // Carène du dessous, là où les deux moitiés du capot se ferment (LEAP, PW1100G…)
  if (E.quille) {
    const [u0, u1, w, h] = E.quille, K = 16, bosse = courbe([[0, 0.02], [0.12, 0.3], [0.3, 0.72], [0.5, 0.96], [0.68, 1], [0.84, 0.93], [0.93, 0.74], [0.98, 0.45], [1, 0.1]]); // début, fin (fraction du capot), demi-largeur et hauteur (m)
    const R0 = Array.from({ length: K + 1 }, (_, i) => {
      const t = Math.sin((i / K) * (Math.PI / 2)) ** 1.1, k = bosse(t), u = lerp(u0, u1, t), r = (u < 1 ? dehors(u) : lerp(rs, rs * 0.92, (u - 1) / 0.2)) * R, l = w * Math.min(1, k * 1.15);
      const bas = Array.from({ length: 13 }, (_, j) => { const b = lerp(-1, 1, j / 12); return [x + b * l, y - Math.sqrt(Math.max(0, r * r - (b * l) ** 2)) + 0.03 - (h * k + 0.03) * Math.sqrt(Math.max(0, 1 - Math.abs(b) ** 3.2)), s + u * lc]; });
      return [...bas, ...[0.8, 0, -0.8].map((b) => [x + b * l, y - Math.sqrt(Math.max(0, r * r - (b * l) ** 2)) + 0.05, s + u * lc])]; // dessus, caché dans le capot puis visible derrière lui
    });
    nappe(m, mat, R0, { boucle: true, vers: (p) => [p[0] - x, p[1] - (y - R * rs), 0], rep: mat === 'moteur' ? rep : null, pli: 60 }); bouche(m, mat, R0[K], 1, { rep: mat === 'moteur' ? rep : null });
  }
  return m;
}

// Mât qui tient un réacteur sous l'aile. w : aile à cet endroit { y, s, c, e } (bord d'attaque, corde, épaisseur).
// Il sort du dessus du capot par un nez arrondi, monte jusqu'au bord d'attaque, couvre la tuyère puis s'amincit sous l'aile.
// Réglages dans e.mat : ep épaisseur (m), de début (fraction du capot), fin (s, en m), haut et bosse : dessus du mât ; bas : bout au-dessus
// de la tuyère (en m au-dessus de l'axe) ; creux : forme de la remontée ; plaque [début, demi-largeur] : tôle sombre posée sur le capot ; effile : le mât s'amincit en pointe dès la tuyère (777) ; teinte.
// dos : ligne du dessus du mât, donnée point par point [[s, y], …], sinon calculée
export function pylone(e, w, { mat = 'carene' } = {}) {
  const E = reglages(e), { x, y, s, R, lc, l, rs, um } = E, m = new Maille(), P = E.mat || {}, ep = P.ep ?? 0.2 * R * 2, col = teinte(P.teinte || '#c4c8cc');
  const de = s + lc * (P.de ?? 0.4), bordA = w.s + 0.02 * w.c, fin = P.fin ?? Math.max(s + l * 1.02, w.s + w.c * 0.68), N = 34;
  const peau = (q) => { const u = borne((q - s) / lc, 0, 1); return R * (u < um ? 1 : 1 - (1 - rs) * lisser(((u - um) / (1 - um)) * 0.62) / lisser(0.62)); }, dessus = (q) => y + peau(q) - 0.015 - (E.chute || 0) * (q - s); // dessus du capot
  const intra = (q) => { const u = borne((q - w.s) / w.c, 0, 1); return w.y - w.c * w.e * 0.47 * Math.sin(Math.PI * u ** 0.62); }; // dessous de l'aile
  const yb = w.y + w.c * w.e * (P.haut ?? 0.1), H = courbe((P.dos || [[de, dessus(de) - 0.02], [lerp(de, bordA, 0.1), dessus(lerp(de, bordA, 0.1)) + (P.bosse ?? 0.11) * R], [lerp(de, bordA, 0.55), lerp(dessus(lerp(de, bordA, 0.55)), yb, 0.72) + 0.02 * R], [bordA, yb]]).sort((a, b) => a[0] - b[0]));
  const sTE = s + lc * 0.97, sN = s + (E.mixte ? lc : E.lx ?? lerp(lc, l, 0.62)) + 0.1 * R, yN = y + (P.bas ?? (E.mixte ? 0.6 * R : (E.rx ?? 0.42) * R + 0.04)), y0 = Math.min(y + R * (E.mixte ? 0.6 : 0.62), dessus(sTE) - 0.12 * R);
  const bas = (q) => { if (q < sTE) return dessus(q) - 0.2 * R; if (q < sN) return lerp(y0, yN, lisser((q - sTE) / (sN - sTE))); return lerp(yN, intra(q) - 0.02, borne((q - sN) / (fin - sN), 0, 1) ** (P.creux ?? 0.6)); };
  const A = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, q = lerp(de, fin, t < 0.2 ? 5 * t * t : 0.2 + (t - 0.2) * 1), haut = q < bordA ? H(q) : lerp(yb, intra(q) + 0.06 * w.c * w.e, borne((q - bordA) / (0.12 * w.c), 0, 1)), b = Math.min(haut - 0.012, bas(q));
    const nez = borne((q - de) / (ep * 1.5), 0, 1), pointe = borne((fin - q) / Math.max(0.5, (fin - sN) * 0.9), 0, 1), large = (ep / 2) * Math.sqrt(Math.max(0.0004, 1 - (1 - nez) ** 2)) * (P.effile ? lerp(0.1, 1, borne((fin - q) / (fin - sN), 0, 1) ** P.effile) : lerp(0.12, 1, Math.sin((Math.PI / 2) * pointe) ** 0.7));
    const c = (haut + b) / 2, h = Math.max(0.006, (haut - b) / 2);
    A.push(Array.from({ length: 24 }, (_, j) => { const a = (j / 24) * TAU, sa = Math.sin(a), ca = Math.cos(a); return [x + large * Math.sign(sa) * Math.abs(sa) ** 0.5, c + h * Math.sign(ca) * Math.abs(ca) ** 0.6, q]; }));
  }
  nappe(m, mat, A, { boucle: true, vers: (p) => [p[0] - x, 0, 0], pli: 50, col }); bouche(m, mat, A[N], 1, { col }); bouche(m, mat, A[0], -1, { col });
  if (P.plaque) { // tôle sombre sur le dessus du capot, sous le mât
    const [u0, l0] = P.plaque, sombre = teinte(P.plaque[2] || '#5a6068');
    nappe(m, mat, Array.from({ length: 11 }, (_, i) => { const q = lerp(s + u0 * lc, s + lc * 0.992, i / 10), r = peau(q) + 0.008; return Array.from({ length: 9 }, (_, j) => { const a = lerp(-l0, l0, j / 8) / R; return [x + Math.sin(a) * r, y + Math.cos(a) * r, q]; }); }), { vers: () => [0, 1, 0], col: sombre });
  }
  return m;
}
