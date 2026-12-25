// =====================================================================
//  Trains d'atterrissage des avions de ligne : roues, jambes, bogies, contrefiches, phares et trappes
//
//  Points [x, y, s] : x vers l'aile gauche, y vers le haut, s = distance depuis le nez, en mètres.
//  Une jambe = une pièce à part, dont le pivot est l'attache : la page la rentre en la raccourcissant.
// =====================================================================
import { RAD, Maille, lerp, borne, courbe, cross, sub, dot } from './formes.mjs';
import { nappe } from './reacteurs.mjs';
import { tour, tige, bille, tuyau, boite, tole, place, oriente, peint } from './pieces.mjs';

const BLANC = '#c6cacc', CLAIR = '#b2b7ba', CHROME = '#dfe3e5', PNEU = '#1a1b1d', NOIR = '#141517', ACIER = '#74797d', FREIN = '#33363a';
const Z = ([x, y, s]) => [x, y, -s];
// Range des pièces [{ piece, c : couleur }, …] dans un maillage, sous une matière
export function depose(m, mat, D) {
  for (const e of D.flat(9)) {
    const q = e.piece ? peint(e.piece, e.c) : e, P = (T, i) => [T[i * 3], T[i * 3 + 1], T[i * 3 + 2]];
    for (let t = 0; t < q.idx.length; t += 3) {
      const I = [q.idx[t], q.idx[t + 1], q.idx[t + 2]], [a, b, c] = I.map((i) => Z(P(q.pos, i))), n = I.map((i) => Z(P(q.nor, i))), g = cross(sub(b, a), sub(c, a));
      if (Math.hypot(...g) < 1e-10) continue;
      const col = q.col ? [0, 1, 2].map((d) => I.reduce((v, i) => v + q.col[i * 3 + d] / 3, 0)) : undefined;
      if (dot(g, [0, 1, 2].map((d) => n[0][d] + n[1][d] + n[2][d])) < 0) m.tri(mat, a, c, b, null, col, [n[0], n[2], n[1]]); else m.tri(mat, a, b, c, null, col, n);
    }
  }
  return m;
}
// Roue d'avion de ligne, axe le long de x. r : rayon, l : largeur
export function roue(r, l, n = 26) {
  const j = r * 0.54, axe = (p) => place(p, { lacet: -90 }), V = [[0.36, 0.55], [0.455, 0.6], [0.5, 0.74], [0.485, 0.87], [0.4, 0.955], [0.26, 0.992], [0.17, 1], [0.155, 0.985], [0.125, 0.985], [0.11, 1.002]], D = [];
  const pneu = [...V.map(([a, b]) => [-a * l, b * r]), ...V.slice().reverse().map(([a, b]) => [a * l, b * r])];
  D.push({ piece: axe(tour(pneu, n, { pli: 32 })), c: PNEU });
  for (const k of [-1, 1]) {
    const F = [[0.37, 0.98], [0.42, 1.0], [0.4, 0.93], [0.27, 0.86], [0.25, 0.62], [0.3, 0.44], [0.3, 0.36], [0.44, 0.33], [0.47, 0.2], [0.47, 0]].map(([a, b]) => [k * a * l, b * j]);
    D.push({ piece: axe(tour(F, n, { pli: 25 })), c: (p) => { const d = Math.hypot(p[1], p[2]) / j; return d > 0.5 && d < 0.84 ? '#7d8286' : d < 0.36 ? '#9ea3a6' : '#c0c4c7'; } });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 2 * Math.PI, q = j * 0.72; D.push({ piece: tige([k * l * 0.262, q * Math.cos(a), q * Math.sin(a)], [k * l * 0.25, q * Math.cos(a), q * Math.sin(a)], j * 0.085, j * 0.085, n < 20 ? 4 : 6), c: '#232527' }); }
  }
  return D;
}
// Compas : deux bras articulés derrière l'amortisseur
function compas(a, b, recul, l, e) {
  const c = [a[0], lerp(a[1], b[1], 0.5), Math.max(a[2], b[2]) + recul], D = [];
  for (const [p, q] of [[a, c], [b, c]]) for (const g of [-1, 1]) D.push({ piece: tige([p[0] + g * l, p[1], p[2]], [q[0] + g * l * 0.35, q[1], q[2]], e, e * 0.8, 8), c: BLANC });
  D.push({ piece: tige([c[0] - l * 0.6, c[1], c[2]], [c[0] + l * 0.6, c[1], c[2]], e * 1.1, e * 1.1, 8), c: ACIER });
  return D;
}
const phare = (p, r) => [{ piece: oriente(tour([[0, 0], [0, r * 0.6], [r * 0.7, r], [r * 1.2, r], [r * 1.2, r * 0.86], [r * 1.12, 0]], 14), [p[0], p[1], p[2] + r * 1.2], [p[0], p[1], p[2] - 1]), c: (q) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < r * 0.84 && q[2] < p[2] + r * 0.2 ? '#eef1ee' : '#4a4d50') }];
// Trappe : tôle à peine bombée, tenue par son bord haut. (x, y) : charnière ; angle : −90 = pendante ; de, a : longueur ; h : hauteur ; pointe : bas plus court
const volet = ({ x, y, de, a, h, angle = -90, ep = 0.03, bombe = 0.03, pointe = 0, y1 = y }) => tole((u, v) => { const A = angle * RAD, q = v * h, b = bombe * 4 * v * (1 - v), s = lerp(lerp(de, a, u), lerp(de, a, 0.5), pointe * v); return [x + q * Math.cos(A) - b * Math.sin(A), lerp(y, y1, u) + q * Math.sin(A) + b * Math.cos(A), s]; }, ep, 6, 4);

// Jambe avant : fût, amortisseur, deux roues, contrefiche, vérins de direction, phares et trappes.
// portes : « longues » (737, Embraer : deux grandes portes ouvertes devant la jambe) ou « courtes » (Airbus et gros Boeing : seules deux petites restent ouvertes)
export function avant({ s, haut, roue: r, ecart = 0.45, contre = 'avant', portes = 'courtes', larg = r * 0.62, porte, phares = 2, incline = 0 }, sol, ventre) {
  const D = [], v = (piece, c) => D.push({ piece, c }), axe = sol + r, g = r * 0.23, vb = ventre(s), k = (y) => s + (y - axe) * Math.tan(incline * RAD), P = (y, x = 0, ds = 0) => [x, y, k(y) + ds];
  const mil = lerp(axe, vb, 0.52);
  v(tige(P(haut), P(mil), g * 1.08, g, 16), BLANC); v(tige(P(mil + 0.02), P(mil - r * 0.13), g * 1.28, g * 1.28, 16), CLAIR); v(tige(P(mil + r * 0.62), P(mil + r * 0.34), g * 1.4, g * 1.4, 16), CLAIR);
  v(tige(P(mil), P(axe), g * 0.68, g * 0.68, 14), CHROME); v(bille(P(axe), g * 0.95, 12), BLANC);
  const b = ecart / 2 + larg * 0.36; v(tige([-b, axe, k(axe)], [b, axe, k(axe)], g * 0.62, g * 0.62, 12), ACIER);
  for (const c of [-1, 1]) D.push(...place(roue(r, larg), { x: c * ecart / 2, y: axe, s: k(axe) }));
  D.push(...compas(P(mil - r * 0.02, 0, g), P(axe + r * 0.12, 0, g * 0.6), r * 0.5, g * 0.8, g * 0.24));
  for (const c of [-1, 1]) v(tige(P(mil + r * 0.48, c * g * 1.1, -g * 1.2), P(mil + r * 0.48, c * g * 3.6, -g * 1.2), g * 0.5, g * 0.5, 10), CLAIR); // vérins de direction
  const cs = contre === 'avant' ? -1 : 1, pied = P(lerp(mil, vb, 0.55)), tete = [0, vb + 0.25, pied[2] + cs * (vb - pied[1] + 0.25) * 1.25]; // contrefiche en V
  for (const c of [-1, 1]) v(tige([c * g * 0.8, pied[1], pied[2]], [c * Math.min(0.3, ecart * 0.5), tete[1], tete[2]], g * 0.36, g * 0.36, 10), BLANC);
  for (let i = 0; i < phares; i++) D.push(...phare(P(mil + r * 0.95, phares > 1 ? (i ? 1 : -1) * g * 1.75 : 0, -g * 1.7), r * 0.2));
  v(tuyau([P(vb, g * 1.1, g * 0.8), P(mil + r * 0.5, g * 1.35, g * 0.9), P(mil - r * 0.2, g * 1.2, r * 0.42), P(axe + r * 0.1, g * 0.7, g * 0.7)], 0.011, 6), NOIR);
  const x = porte?.x ?? Math.max(0.3, ecart * 0.62 + larg * 0.35), h = porte?.h ?? (vb - axe) * 0.42;
  if (portes === 'longues') for (const c of [-1, 1]) v(volet({ x: c * x, y: vb + 0.05, de: porte?.de ?? s - r * 5, a: porte?.a ?? s + r * 0.6, h, angle: -90 + c * 6, pointe: 0.08, y1: ventre(s + r * 0.6) + 0.05 }), CLAIR);
  else if (portes) for (const c of [-1, 1]) v(volet({ x: c * x, y: vb + 0.04, de: porte?.de ?? s - r * 0.35, a: porte?.a ?? s + r * 1.55, h, angle: -90 + c * 8, pointe: 0.12 }), CLAIR);
  return D;
}
// Jambe principale. essieux : 1, 2 ou 3 ; pas : distance entre essieux ; panneau : trappe fixée à la jambe { l, bas } ou null
// interieur : +1 si la contrefiche part vers le fuselage ; levier : jambe à balancier (Dash 8, ATR)
export function principal({ x, s, haut, roue: r, ecart = 0.9, essieux = 1, pas = r * 2.25, paires = 1, larg = r * 0.74, panneau = {}, contre = 1, incline = 0, tangage = 0, xh = x }, sol, sous) {
  const D = [], v = (piece, c) => D.push({ piece, c }), axe = sol + r, g = r * (essieux > 1 ? 0.235 : 0.2), H = haut - axe, k = (y) => s - (y - axe) * Math.tan(incline * RAD), X = (y) => lerp(x, xh, borne((y - axe) / H, 0, 1)), P = (y, dx = 0, ds = 0) => [X(y) + dx, y, k(y) + ds];
  const mil = axe + Math.min(H * 0.46, r * (essieux > 1 ? 1.55 : 1.75));
  v(tige(P(haut), P(mil), g * 1.14, g, 18), BLANC); v(tige(P(mil + 0.03), P(mil - r * 0.1), g * 1.25, g * 1.25, 18), CLAIR); v(tige(P(haut - H * 0.13, 0, -g * 2.6), P(haut - H * 0.13, 0, g * 2.6), g * 0.9, g * 0.9, 14), CLAIR);
  v(tige(P(mil), P(axe), g * 0.72, g * 0.72, 16), CHROME); v(bille(P(axe), g * 1.05, 14), BLANC);
  const n0 = ((essieux - 1) / 2) * pas, T = Math.tan(tangage * RAD), ya = (q) => axe + q * T; // tangage : bogie penché quand l'avion est en l'air
  if (essieux > 1) { v(tige([x, ya(-n0), s - n0], [x, ya(n0), s + n0], g * 0.86, g * 0.86, 14), BLANC); v(tige(P(mil - r * 0.02, 0, -g * 1.1), [x, ya(-n0 * 0.72) + g * 0.6, s - n0 * 0.72], g * 0.34, g * 0.34, 10), CHROME); }
  for (let e = 0; e < essieux; e++) {
    const q = -n0 + e * pas, b = ecart * (paires - 0.5) + larg * 0.36, y = ya(q);
    v(tige([x - b, y, s + q], [x + b, y, s + q], g * 0.55, g * 0.55, 12), ACIER);
    for (let i = 0; i < paires; i++) for (const c of [-1, 1]) {
      const xr = x + c * ecart * (i + 0.5); D.push(...place(roue(r, larg, essieux > 2 ? 18 : essieux > 1 ? 20 : 26), { x: xr, y, s: s + q }));
      v(tige([xr - c * larg * 0.62, y, s + q], [xr - c * larg * 0.2, y, s + q], r * 0.4, r * 0.43, 18), FREIN); // freins, côté jambe
    }
  }
  D.push(...compas(P(mil - r * 0.04, 0, g), P(axe + r * 0.16, 0, g * 0.7), r * 0.58, g * 0.85, g * 0.26));
  // Contrefiche vers le fuselage, et son vérin de verrouillage
  const pied = P(lerp(mil, haut, 0.18)), dx = Math.min(H * 0.72, Math.abs(x) * 0.5), tete = [pied[0] - contre * dx, haut + 0.02, pied[2] - r * 0.1];
  if (contre) { const m2 = pied.map((q, i) => lerp(q, tete[i], 0.5)); v(tige(pied, m2, g * 0.46, g * 0.42, 12), BLANC); v(tige(m2, tete, g * 0.42, g * 0.46, 12), BLANC); v(bille(m2, g * 0.62, 10), ACIER); v(tige(m2, P(haut - H * 0.08, -contre * g), g * 0.24, g * 0.24, 8), CHROME); }
  else for (const c of [-1, 1]) v(tige(P(lerp(mil, haut, 0.2), c * g * 0.6), [X(haut) + c * 0.18, haut, s - H * 0.6], g * 0.38, g * 0.38, 10), BLANC);
  for (const c of [0.8, 1.25]) v(tuyau([P(haut - 0.05, g * c, g * 0.9), P(mil + r * 0.4, g * 1.2, g * 1.0), P(mil - r * 0.15, g * 0.9, r * 0.5 * c), P(axe + r * 0.2, g * 0.6, g * 0.9)], 0.012, 6), NOIR);
  if (panneau) { // trappe fixée à la jambe, du côté extérieur
    const l = panneau.l ?? r * 1.55, yh = (sous?.(s) ?? haut) + 0.02, yb = panneau.bas ?? lerp(axe, yh, 0.42), c = panneau.cote ?? 1, xp = X(lerp(yb, yh, 0.5)) + c * (panneau.x ?? g * 1.9);
    v(volet({ x: xp, y: yh, de: s - l * (panneau.av ?? 0.5), a: s + l * (1 - (panneau.av ?? 0.5)), h: yh - yb, angle: -90 + c * (panneau.angle ?? 3), bombe: c * 0.05, pointe: panneau.pointe ?? 0.16, ep: 0.035 }), CLAIR);
    for (const q of [0.25, 0.7]) v(tige(P(lerp(yh, yb, q)), [xp, lerp(yh, yb, q), s], g * 0.26, g * 0.26, 8), ACIER);
  }
  return D;
}
const lisseL = (P) => { const u = P.map((_, i) => i), a = courbe(P.map((q, i) => [u[i], q[0]])), b = courbe(P.map((q, i) => [u[i], q[1]])), n = (P.length - 1) * 4; return Array.from({ length: n + 1 }, (_, i) => [a(i / 4), b(i / 4)]); };
// Toutes les jambes d'un avion. ventre(s) : dessous du fuselage ; sous(x) : fonction qui donne le dessous de l'aile en (x, s) ; puits : ombre du logement ouvert
export function trains({ sol: solCommun, jambes, ...commun }, { ventre, sous }) {
  const pieces = [];
  for (const j of jambes) {
    const J = { ...commun, ...j }, m = new Maille(), sol = J.sol ?? solCommun; // une jambe peut avoir son propre appui (avion posé un peu en pente)
    if (!J.x) depose(m, 'detail', J.central ? principal({ ...J, contre: 0, panneau: null }, sol, null) : avant(J, sol, ventre));
    else depose(m, 'detail', principal(J, sol, sous?.(J.xh ?? J.x)));
    if (J.garde) { // garde-boue fixé à la jambe : une bande de tôle qui suit le haut de la roue, avec un bord rabattu du côté extérieur : { x0, x1, bord, pts: [[s, y] depuis l'axe de la roue] }
      const { x0, x1, bord = 0.13, pts, plaque } = J.garde, y0 = sol + J.roue, L = lisseL(pts), R = L.map(([s, y], i) => { const k = Math.sin(Math.PI * Math.min(1, 0.25 + i / (L.length - 1))) ** 0.5; return [[x0, y0 + y - 0.02, J.s + s], [x0 + 0.03, y0 + y, J.s + s], [x1 - 0.06, y0 + y, J.s + s], [x1, y0 + y - 0.045, J.s + s], [x1 + 0.005, y0 + y - 0.045 - bord * k, J.s + s]]; });
      const c = [0.78, 0.8, 0.82]; nappe(m, 'detail', R, { vers: () => [0.3, 1, 0], col: c }); nappe(m, 'detail', R.map((r) => r.map(([x, y, s]) => [x - 0.012, y - 0.014, s])), { vers: () => [-0.3, -1, 0], col: c.map((v) => v * 0.5) });
      if (plaque) { const [s0, s1, b0, b1, xp, xh] = plaque, Q = (d) => [0, 1].map((i) => [0, 1].map((j) => [(j ? xh : xp) + d, y0 + (j ? b1 : b0), J.s + (i ? s1 : s0)])); nappe(m, 'detail', Q(0), { vers: () => [1, 0, 0], col: c }); nappe(m, 'detail', Q(-0.03), { vers: () => [-1, 0, 0], col: c.map((v) => v * 0.6) }); }
    }
    if (J.puits && J.x) { // logement ouvert, vu de dessous : une plaque sombre collée sous l'aile
      const [de, a, s0, s1] = J.puits, n = 8, P = (u, v) => { const x = lerp(de, a, u), s = lerp(s0, s1, v); return [x, (sous(x)?.(s) ?? J.haut) - 0.012, -s]; };
      for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) m.quad('sombre', P(i / n, k / n), P((i + 1) / n, k / n), P((i + 1) / n, (k + 1) / n), P(i / n, (k + 1) / n));
    }
    pieces.push({ nom: 'train', pos: [J.x ? J.xh ?? J.x : 0, J.haut, -J.s], absolu: true, maille: m });
    if (J.x) pieces.push({ nom: 'train', pos: [-(J.xh ?? J.x), J.haut, -J.s], absolu: true, maille: m, miroir: true });
  }
  return pieces;
}
