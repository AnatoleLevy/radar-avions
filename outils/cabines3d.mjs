// =====================================================================
//  Intérieurs des avions pour la vue 3D « Cockpit » : formes, boutons, vitres et lumière.
//  Dessinés d'après des photos de vrais postes de pilotage (Airbus A320, Boeing 737, Cessna 172…).
//
//  Utilisation : node outils/cabines3d.mjs [airbus boeing …] [--brouillon]
//  Écrit public/modeles/cabine-*.glb. Les textes des panneaux sont dessinés plus tard, par public/cabine.js.
// =====================================================================
import { Cabine, Vitre, T, base, app, prod, add, sub, mul, dot, cross, norm, lerp, mix, clamp, mir, RAD, arrondi, courbe, cuit, ecrisGlb } from './atelier-cabine.mjs';

const lin = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const M = (h, r = 0.6, m = 0, o = {}) => ({ c: lin(h), r, m, ...o });
const doux = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Place une pièce tournée (axe y) dans une direction donnée
const vers = (o, d) => { d = norm(d); const u = norm(cross(Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], d)); return base(o, u, d, cross(u, d)); };
const deuxCotes = (f) => { for (const g of [1, -1]) f(g); };

// Matières communes ; chaque poste y ajoute ses couleurs
const COMMUNES = {
  noir: M('#17181a', 0.5), mat: M('#111214', 0.85), joint: M('#0f1011', 0.7), gris: M('#8d949b', 0.5), clair: M('#c9cdd0', 0.45), alu: M('#b9bdc2', 0.32, 0.9), chrome: M('#d8dadd', 0.16, 1),
  blanc: M('#e6e6e2', 0.4), rouge: M('#b3161c', 0.4), orange: M('#e07a14', 0.5), extBlanc: M('#e9eaea', 0.35), extCapot: M('#e9eaea', 0.35), extGris: M('#7c848b', 0.5), extNoir: M('#1a1b1d', 0.6), jaune: M('#d9b01c', 0.5), vert: M('#2f8f4e', 0.5), caoutchouc: M('#1b1c1e', 0.9), cuir: M('#2a2623', 0.6), sangle: M('#22252b', 0.85), sol: M('#2c2e31', 0.95), papier: M('#e4e2da', 0.9),
};

// ---------------------------------------------------------------------
// Panneau de commandes. Repère : x vers la droite du pilote qui le regarde, y vers le haut, z vers lui.
// Les boutons sont en relief ; les inscriptions sont notées dans C.panneaux pour être dessinées à l'écran.
// ---------------------------------------------------------------------
const mm = (v) => Math.round(v * 10000) / 10;
// Interrupteurs du plafond qui suivent le vol dans le simulateur : phares, éclats, consigne « attachez vos ceintures »…
const INTERRUPTEURS = { STROBE: 'eclats', 'ANTI COL': 'eclats', BEACON: 'feux', NAV: 'feux', POSITION: 'feux', 'LAND L': 'phares', 'LAND R': 'phares', NOSE: 'phares', 'LDG LT L': 'phares', 'LDG LT R': 'phares', 'RWY L': 'phares', 'RWY R': 'phares', TAXI: 'roulage', 'RWY TURN': 'roulage', 'SEAT BELTS': 'ceintures', BELTS: 'ceintures', 'A/T ARM': 'auto' };
class Panneau {
  constructor(C, nom, o, u, v, l, h, { fond = '#5c6a78', mat = 'plaque', ep = 0.006, vis = true, fin = 0.02, encre = '#e8ecef' } = {}) {
    u = norm(u); const w = norm(cross(u, v)); v = cross(w, u);
    Object.assign(this, { C, nom, l, h, encre, m: base(o, u, v, w), u, v, w, o }); this.d = [];
    C.panneaux[nom] = { l: mm(l), h: mm(h), fond, d: this.d };
    if (ep) C.bloc(mat, l + 0.002, h + 0.002, ep, prod(this.m, T(0, 0, -ep / 2 - 0.0004)), { b: 0.0015, fin: 0.1 });
    this.face(0, 0, l, h, 0, { fin });
    if (vis) for (const a of [-1, 1]) for (const b of [-1, 1]) this.vis(a * (l / 2 - 0.006), b * (h / 2 - 0.006));
  }
  a(x, y, z = 0, rx = 0, ry = 0, rz = 0) { return prod(this.m, T(x, y, z, rx, ry, rz)); }
  pt(x, y, z = 0) { return app(this.m, [x, y, z]); } // le même point, dans la cabine
  // Levier qui coulisse dans une fente du panneau, de « a » (commande 0) à « b » (commande 1) : en vrai, il tourne autour d'un axe caché dessous
  levier(nom, q, x, a, b, prof, f, o = {}) {
    const an = Math.atan(Math.abs(b - a) / 2 / prof) / RAD, s = Math.sign(a - b);
    this.C.bouge(nom, this.pt(x, (a + b) / 2, -prof), [{ q, r: [...this.u, s * 2 * an], ...o }], () => f((dx, dz, ...rot) => prod(this.a(x, (a + b) / 2, -prof, -s * an), T(dx, 0, prof + dz, ...rot))));
    return this;
  }
  face(x, y, l, h, z, o = {}) { const P = [[x - l / 2, y - h / 2, z], [x + l / 2, y - h / 2, z], [x + l / 2, y + h / 2, z], [x - l / 2, y + h / 2, z]]; this.C.faces(`P:${this.nom}`, P, [[0, 1, 2, 3]], { uv: P.map((p) => [p[0] / this.l + 0.5, p[1] / this.h + 0.5]), m: this.m, ...o }); return this; }
  // --- Dessins (en millimètres) : t texte, r rectangle plein, b bord, l ligne, c rond, v vis
  txt(x, y, s, t, c = this.encre, al = 'c') { this.d.push(['t', mm(x), mm(y), mm(s), t, c, al]); return this; }
  rect(x, y, l, h, c, r = 0) { this.d.push(['r', mm(x), mm(y), mm(l), mm(h), c, mm(r)]); return this; }
  bord(x, y, l, h, c = '#39424c', e = 0.0007, r = 0.002) { this.d.push(['b', mm(x), mm(y), mm(l), mm(h), c, mm(e), mm(r)]); return this; }
  ligne(x1, y1, x2, y2, c = this.encre, e = 0.0006) { this.d.push(['l', mm(x1), mm(y1), mm(x2), mm(y2), c, mm(e)]); return this; }
  rond(x, y, r, c, e = 0) { this.d.push(['c', mm(x), mm(y), mm(r), c, mm(e)]); return this; }
  vis(x, y) { this.d.push(['v', mm(x), mm(y)]); return this; }
  // --- Commandes
  pous(x, y, l = 0.013, h = l, { t = '', c = '#dfe5ea', t2 = '', c2 = '#8fe3a0', fond = '#121416', haut = 0.004, dessus = '', mat = 'noir' } = {}) {
    this.rect(x, y, l + 0.003, h + 0.003, '#0c0d0e', 0.001); this.rect(x, y, l - 0.0006, h - 0.0006, fond, 0.0008);
    this.C.bloc(mat, l, h, haut, this.a(x, y, haut / 2 - 0.0003), { b: 0.0008 }); this.face(x, y, l - 0.0018, h - 0.0018, haut + 0.0001);
    const s = Math.min(h * 0.3, l * 0.3); if (t) this.txt(x, y + (t2 ? h * 0.2 : 0), s, t, c); if (t2) this.txt(x, y - h * 0.22, s, t2, c2);
    if (dessus) this.txt(x, y + h / 2 + 0.0042, 0.0034, dessus); return this;
  }
  mol(x, y, r = 0.008, h = 0.014, { mat = 'bouton', cran = 0, angle = 0, nom = '', socle = 1.25, marque = true } = {}) { // bouton rotatif
    if (socle) this.C.tour('noir', [[r * socle, 0], [r * socle, 0.0016], [r * socle * 0.94, 0.0024], [0, 0.0024]], this.a(x, y, 0, 90), { n: 20 });
    this.C.tour(mat, [[r, 0.002], [r * 0.97, h * 0.75], [r * 0.9, h * 0.94], [r * 0.78, h], [0, h]], this.a(x, y, 0, 90), { n: 22, cran: cran ? [cran, r * 0.07] : null });
    if (marque) this.C.bloc('blanc', r * 0.14, r * 0.8, 0.0006, prod(this.a(x, y, h), T(Math.sin(angle * RAD) * -r * 0.42, Math.cos(angle * RAD) * r * 0.42, 0, 0, 0, angle)), { b: 0.0001 });
    if (nom) this.txt(x, y - r * socle - 0.0045, 0.0034, nom); return this;
  }
  barre(x, y, r = 0.008, { mat = 'bouton', angle = 0, nom = '', h = 0.012 } = {}) { // sélecteur à barrette
    this.C.tour(mat, [[r, 0], [r, 0.0025], [r * 0.9, 0.0035], [0, 0.0035]], this.a(x, y, 0, 90), { n: 20 });
    this.C.bloc(mat, r * 0.5, r * 2, h, prod(this.a(x, y, h / 2), T(0, 0, 0, 0, 0, angle)), { b: 0.0012 });
    this.C.bloc('blanc', r * 0.12, r * 0.8, 0.0006, prod(this.a(x, y, h), T(Math.sin(angle * RAD) * -r * 0.5, Math.cos(angle * RAD) * r * 0.5, 0, 0, 0, angle)), { b: 0.0001 });
    if (nom) this.txt(x, y - r - 0.0055, 0.0034, nom); return this;
  }
  bascule(x, y, { haut = true, nom = '', l = 0.014, garde = '', q = INTERRUPTEURS[nom] || '' } = {}) { // interrupteur à levier
    const C = this.C; C.tour('alu', [[0.0046, 0], [0.0046, 0.002], [0.0034, 0.003], [0, 0.003]], this.a(x, y, 0, 90), { n: 8, dur: 20 });
    const levier = () => C.tour('clair', [[0.0013, 0], [0.0016, l * 0.6], [0.0026, l * 0.85], [0.0026, l], [0.0016, l + 0.0015], [0, l + 0.0018]], this.a(x, y, 0.001, haut ? 68 : 112), { n: 10 });
    if (q) C.bouge(`${q} ${this.nom} ${haut ? 1 : 0} ${mm(y)}`, this.pt(x, y, 0.001), [{ q, r: [...this.u, -44], base: haut ? 1 : 0 }], levier); else levier();
    if (garde) C.bloc(garde, 0.012, 0.022, 0.009, this.a(x, y + 0.001, 0.006), { b: 0.002 });
    if (nom) this.txt(x, y + 0.012, 0.0034, nom); return this;
  }
  voyant(x, y, l, h, t, c, fond = '#191b1d') { this.rect(x, y, l + 0.002, h + 0.002, '#0b0c0d', 0.0006); this.rect(x, y, l, h, fond, 0.0005); if (t) this.txt(x, y, h * 0.56, t, c); return this; }
  creux(x, y, l, h, t = '', c = '#ffb13c', s = h * 0.66) { this.rect(x, y, l + 0.003, h + 0.003, '#2a2f34', 0.001); this.rect(x, y, l, h, '#060606', 0.0006); if (t) this.txt(x, y, s, t, c); return this; }
  // Écran : cadre en relief ; l'image vivante sera posée par cabine.js
  ecran(quoi, x, y, l, h = l, { cadre = 0.012, mat = 'noir', ep = 0.007, vis = true, coins = 0.01 } = {}) {
    const ext = arrondi(l + 2 * cadre, h + 2 * cadre, coins), int = arrondi(l, h, 0.004), n = ext.length, R = [[ext, 0], [ext, ep - 0.002], [ext.map(([a, b]) => [a * 0.992, b * 0.992]), ep], [int.map(([a, b]) => [a * 1.012, b * 1.012]), ep], [int, ep - 0.0015], [int, ep * 0.35]];
    const P = R.flatMap(([q, z]) => q.map(([a, b]) => [a, b, z])), F = []; for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; F.push([j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i]); }
    this.C.faces(mat, P, F, { dur: 50, m: this.a(x, y) });
    if (vis) for (const a of [-1, 1]) for (const b of [-1, 1]) this.C.tour('alu', [[0.0024, 0], [0.0022, 0.0006], [0, 0.0006]], this.a(x + a * (l / 2 + cadre * 0.55), y + b * (h / 2 + cadre * 0.55), ep, 90), { n: 8 });
    this.C.ecrans.push({ quoi, m: this.a(x, y, ep * 0.35 + 0.0004).map((v) => Math.round(v * 1e5) / 1e5), l, h }); return this;
  }
  cadran(quoi, x, y, r, { mat = 'noir', vis = true, jante = 1.16 } = {}) { // instrument rond derrière son verre
    this.C.tour(mat, [[r * jante, 0], [r * jante, 0.004], [r * (jante - 0.05), 0.0062], [r * 1.02, 0.0066], [r * 0.985, 0.005], [r * 0.98, 0.0012]], this.a(x, y, 0, 90), { n: 40 }); if (vis) for (const a of [45, 135, 225, 315]) this.vis(x + Math.cos(a * RAD) * r * (jante + 0.1), y + Math.sin(a * RAD) * r * (jante + 0.1));
    this.C.ecrans.push({ quoi, rond: 1, m: this.a(x, y, 0.0014).map((v) => Math.round(v * 1e5) / 1e5), l: r * 2, h: r * 2 }); return this;
  }
  pose(quoi, x, y, l, h, z = 0.0005) { this.C.ecrans.push({ quoi, m: this.a(x, y, z).map((v) => Math.round(v * 1e5) / 1e5), l, h }); return this; }
  grille(x, y, l, h, c = '#1d2125') { for (let a = -l / 2; a <= l / 2 + 1e-6; a += 0.005) for (let b = -h / 2; b <= h / 2 + 1e-6; b += 0.005) if ((a / l) ** 2 + (b / h) ** 2 <= 0.26) this.rond(x + a, y + b, 0.0013, c); return this; }
}

// ---------------------------------------------------------------------
// Habillage autour des vitres, d'un seul tenant, avec de vraies épaisseurs.
// vitres : du montant central vers l'arrière, côté gauche ; l'autre côté est symétrique.
// ---------------------------------------------------------------------
class Amas { // faces accumulées, orientées lot par lot
  constructor() { this.P = []; this.F = []; }
  lot(P, F, n, vers) {
    let s = 0; for (const f of F) { const N = cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])); s += dot(N, n || sub(vers, P[f[0]])); }
    const d = this.P.length; this.P.push(...P); for (const f of F) this.F.push((s < 0 ? f.slice().reverse() : f).map((i) => i + d)); return this;
  }
  bandes(R, vers = [0, 0, 0], n = null) { const k = R[0].length, F = []; for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i + 1 < k; i++) F.push([j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i]); return this.lot(R.flat(), F, n, vers); }
}
function coque(C, vitres, { marge = 0.045, bosse = 0.012, prof = 0.036, plaf, rive, fond = -1.3, mur = 'mur', cadre = mur, montant = 0.02, levre = 0.01, fin = 0.06, e = 10, centre = true, joint = 0.006, sol = -1.22, vis = 0.15, large = false, menton = null, ourlet = 1 }) {
  const n = vitres.length, B = [], H = [], moy = (a, b) => (a && b ? mul(add(a, b), 0.5) : a || b);
  for (let i = 0; i <= n; i++) { const g = vitres[i - 1], d = vitres[i]; B.push(moy(g && g.angle(1, marge, bosse), d && d.angle(0, marge, bosse))); H.push(moy(g && g.angle(2, marge, bosse), d && d.angle(3, marge, bosse))); }
  if (large) for (const L of [B, H]) L[0] = [0, L[1][1], L[1][2]]; else if (centre) for (const [L, c] of [[B, 0], [H, 3]]) { const v = vitres[0].V[c]; L[0] = [0, L[0][1], v[2] - montant - (vitres[0].V[0][2] - vitres[0].V[3][2]) / (vitres[0].V[3][1] - vitres[0].V[0][1]) * (L[0][1] - v[1])]; }
  const A = new Amas(), K = cadre === mur ? A : new Amas(), J = new Amas(), N = 8, f = 0.14, TT = [...Array.from({ length: N / 2 + 1 }, (_, j) => (f * j) / (N / 2)), ...Array.from({ length: e - 1 }, (_, k) => lerp(f, 1 - f, (k + 1) / e)), ...Array.from({ length: N / 2 + 1 }, (_, j) => 1 - f + (f * j) / (N / 2))];
  const U = large ? [new Amas(), new Amas()] : null, K0 = K, J0 = J, cases = vitres.map((v, i) => [v, large && !i ? [mir(B[1]), B[1], H[1], mir(H[1])] : [B[i], B[i + 1], H[i + 1], H[i]], large && !i]); if (menton) cases.push([menton.v, [menton.r[0], menton.r[1], B[1], B[0]], false]);
  cases.forEach(([v, coins, seule]) => {
    const ext = [], K = seule ? U[0] : K0, J = seule ? U[1] : J0;
    for (let q = 0; q < 4; q++) { const a = coins[(q + 3) % 4], b = coins[q], c = coins[(q + 1) % 4]; for (let k = 0; k < N / 2; k++) ext.push(mix(a, b, TT[TT.length - 1 - N / 2 + k])); for (const t of TT.slice(0, N / 2 + e)) ext.push(mix(b, c, t)); }
    const r0 = v.anneau(0.0355, levre * 0.55, N, e), R = [ext, ...[0.3, 0.6, 0.85].map((t) => ext.map((q, k) => add(mix(q, r0[k], t), mul(v.n, 0.006 * Math.sin(Math.PI * t))))), ...[[0.0355, levre * 0.55], [0.034, levre * 0.6], [0.0335, levre * 0.05], [0.032, levre * 0.05], [0.0315, levre * 0.65], [0.026, levre * 0.85], [0.02, levre], [0.012, levre], [0.007, levre * 0.6], [0.005, -0.002], [0.003, -prof]].map(([d, h]) => v.anneau(d, h, N, e))];
    const m = ext.length, anneaux = (R) => { const F = []; for (let j = 0; j + 1 < R.length; j++) for (let k = 0; k < m; k++) { const q = (k + 1) % m; F.push([j * m + k, j * m + q, (j + 1) * m + q, (j + 1) * m + k]); } return F; };
    K.lot(R.flat(), anneaux(R), v.n); const S = [[0.0035, -prof + 0.003], [-joint * 0.35, -prof + 0.004], [-joint * 0.75, -prof + 0.001], [-joint, -prof - 0.004]].map(([d, h]) => v.anneau(d, h, N, e)); J.lot(S.flat(), anneaux(S), v.n);
  });
  // Derrière la dernière vitre, la paroi continue jusqu'au fond
  B.push([B[n][0], B[n][1], fond]); H.push([H[n][0], H[n][1], fond]);
  const long = (L, de) => { const r = []; for (let i = de; i + 1 < L.length; i++) TT.forEach((t, k) => { if (k || i === de) r.push(mix(L[i], L[i + 1], t)); }); return r; };
  A.bandes([long(B, n), long(H, n)]);
  const h = long(H, 0), p = long(plaf, 0), centreP = h.map((q, i) => { const d = norm([p[i][0] + q[0], p[i][1] + q[1] + 0.2, (p[i][2] + q[2]) / 2]); return add(mul(add(p[i], q), 0.5), mul(d, 0.035)); });
  A.bandes([0, 0.15, 0.3, 0.5, 0.7, 0.85, 1].map((t) => h.map((q, i) => add(add(mul(q, (1 - t) ** 2), mul(centreP[i], 2 * t * (1 - t))), mul(p[i], t * t)))));
  A.bandes([0, 0.25, 0.5, 0.75, 1].map((t) => p.map((q) => [q[0] * (1 - t), q[1], q[2]])));
  if (rive) { const b = long(B, 1), r = long(rive, 0); A.bandes([0, 0.06, 0.14, 0.5, 1].map((t, j) => b.map((q, i) => add(mix(q, r[i], t), [(j === 1 ? -0.006 : j === 2 ? -0.004 : 0) * ourlet, 0, 0])))); }
  if (sol) { const a = (menton ? menton.r : [B[0], B[1]]).flatMap((q, i, L) => (i ? [q] : TT.slice(0, -1).map((t) => mix(L[0], L[1], t)))), r = [...a, ...(rive ? long(rive, 0) : [])]; C.nappe('bas', [r, r.map((q) => [q[0], sol, q[2]])], { fin: 0.1, vers: [0, (sol + r[0][1]) / 2, 0], miroir: true }); }
  const tout = [...vitres, ...(menton ? [menton.v] : [])], deux = tout.flatMap((v, i) => (large && !i ? [v] : [v, v.miroir()]));
  if (vis) for (const q of deux) { const r = q.anneau(0.0185, levre + 0.0002, N, 60); let d = 0; r.forEach((p, i) => { if (i) d += Math.hypot(...sub(p, r[i - 1])); if (d > vis) { d = 0; const z = q.n, x = norm(cross([0, 1, 0.01], z)); C.tour('gris', [[0.0026, 0], [0.0022, 0.0004], [0, 0.0005]], prod(base(p, x, cross(z, x), z), T(0, 0, 0, 90)), { n: 10 }); } }); }
  if (menton && rive) C.faces(cadre, [menton.r[1], B[1], rive[0]], [[0, 1, 2]], { vers: [0, -0.6, 0], fin, miroir: true });
  if (U) { C.faces(cadre, U[0].P, U[0].F, { dur: 46, fin }); C.faces('joint', U[1].P, U[1].F, { dur: 60 }); }
  C.faces(mur, A.P, A.F, { dur: 46, fin, miroir: true }); if (K !== A) C.faces(cadre, K.P, K.F, { dur: 46, fin, miroir: true }); C.faces('joint', J.P, J.F, { dur: 60, miroir: true });
  C.vitres.push(...deux); C.jour = prof; C.joint = joint;
  return { B, H };
}

// Siège de pilote : assise, dossier, appuie-tête, accoudoirs, harnais. o : point au milieu du haut de l'assise
function siege(C, x, y, z, { tissu = 'tissu', l = 0.46, dossier = 0.62, tete = true, accoudoirs = true, harnais = true, coque: co = 'coqueSiege', laine = null, releve = 0 } = {}) { // releve : côté de l'accoudoir remonté le long du dossier
  const t = laine || tissu;
  C.coussin(t, l, 0.48, 0.15, T(x, y - 0.06, z + 0.24, 94), { p: 5 });
  for (const g of [1, -1]) { C.coussin(tissu, 0.1, 0.46, 0.12, T(x + g * (l / 2 - 0.02), y - 0.035, z + 0.23, 94), { p: 4 }); C.coussin(tissu, 0.1, dossier, 0.12, T(x + g * (l / 2 - 0.02), y + 0.3, z - 0.045, -12), { p: 4 }); }
  C.coussin(t, l - 0.06, dossier, 0.13, T(x, y + 0.29, z - 0.06, -12), { p: 5 });
  C.bloc(co, l + 0.03, dossier + 0.02, 0.05, T(x, y + 0.28, z - 0.14, -12), { b: 0.02, fin: 0.06 }); C.bloc(co, l + 0.04, 0.07, 0.5, T(x, y - 0.14, z + 0.22), { b: 0.015, fin: 0.06 }); C.bloc(co, 0.3, 0.34, 0.3, T(x, y - 0.32, z + 0.14), { b: 0.02, fin: 0.08 });
  if (tete) { for (const g of [1, -1]) C.tuyau('alu', [[x + g * 0.06, y + 0.55, z - 0.14], [x + g * 0.06, y + 0.68, z - 0.165]], 0.006, { n: 2, seg: 8 }); C.coussin(tissu, 0.3, 0.17, 0.11, T(x, y + 0.73, z - 0.16, -10), { p: 4 }); }
  if (accoudoirs) for (const g of [1, -1]) if (g === releve) C.bloc('cuir', 0.055, 0.045, 0.3, T(x + g * (l / 2 + 0.055), y + 0.31, z - 0.1, -98), { b: 0.016, fin: 0.04 }); else { C.bloc('cuir', 0.055, 0.045, 0.3, T(x + g * (l / 2 + 0.055), y + 0.19, z + 0.08, -3), { b: 0.016, fin: 0.04 }); C.bloc(co, 0.025, 0.1, 0.06, T(x + g * (l / 2 + 0.05), y + 0.13, z - 0.06, 20), { b: 0.008 }); }
  if (harnais) { for (const g of [1, -1]) C.tuyau('sangle', [[x + g * 0.09, y + 0.56, z - 0.11], [x + g * 0.085, y + 0.4, z - 0.02], [x + g * 0.07, y + 0.2, z + 0.03], [x + g * 0.04, y + 0.06, z + 0.09], [x + g * 0.02, y + 0.03, z + 0.14]], [0.022, 0.0015], { n: 18, seg: 8, haut: [0, 0, 1] }); C.tour('alu', [[0.026, 0], [0.026, 0.008], [0.021, 0.013], [0, 0.013]], T(x, y + 0.025, z + 0.15, 20), { n: 20 }); for (const g of [1, -1]) C.tuyau('sangle', [[x + g * 0.02, y + 0.028, z + 0.15], [x + g * 0.12, y + 0.03, z + 0.14], [x + g * 0.23, y - 0.01, z + 0.06]], [0.022, 0.0015], { n: 10, seg: 8 }); }
}
const pedales = (C, x, y, z, l = 0.1) => { for (const g of [1, -1]) C.bouge(g > 0 ? 'piedG' : 'piedD', [0, y - 0.05, z - 0.02], [{ q: 'lacet', t: [0, 0, -g * 0.055] }, { q: 'freins', r: [1, 0, 0, 13] }], () => { C.bloc('alu', l, 0.15, 0.012, T(x + g * 0.085, y, z, 62), { b: 0.004, fin: 0.04 }); for (let i = 0; i < 5; i++) C.bloc('caoutchouc', l * 0.86, 0.008, 0.006, prod(T(x + g * 0.085, y, z, 62), T(0, -0.055 + i * 0.027, -0.008)), { b: 0.002 }); C.bloc('mat', 0.03, 0.24, 0.02, T(x + g * 0.085, y - 0.1, z + 0.06, 30), { b: 0.004 }); }); };

// Tableau de boutons poussoirs (Airbus) : noms réels des circuits
function plafonnierAirbus(C, o, u, v, l, h, fond) {
  const P = new Panneau(C, 'plafond', o, u, v, l, h, { fond, fin: 0.03, ep: 0.02 }), w = l / 3, V = '#63c98a';
  const bloc = (x, y, bl, bh, nom) => { P.bord(x, y, bl - 0.004, bh - 0.004, '#3a454f', 0.0008); P.bord(x, y, bl - 0.0025, bh - 0.0025, '#8794a1', 0.0004); for (const a of [-1, 1]) for (const b of [-1, 1]) P.vis(x + a * (bl / 2 - 0.007), y + b * (bh / 2 - 0.007)); if (nom) P.txt(x, y + bh / 2 - 0.0085, 0.0052, nom); };
  const rangee = (x, y, noms, pas, f) => noms.forEach((n, i) => f(x + (i - (noms.length - 1) / 2) * pas, y, n));
  const pb = (x, y, n) => P.pous(x, y, 0.0135, 0.0135, { t: 'FAULT', c: '#4a3a1c', t2: 'OFF', c2: '#4a4d50', dessus: n });
  // Colonne du milieu, de l'avant (en bas) vers l'arrière
  const blocs = [
    ['', 0.055, (y) => { rangee(0, y - 0.004, ['STROBE', 'BEACON', 'WING', 'NAV', 'RWY TURN', 'LAND L', 'LAND R', 'NOSE'], 0.0205, (x, b, n) => P.bascule(x, b, { haut: n.length % 2 === 0, nom: n })); }],
    ['', 0.05, (y) => { rangee(0, y - 0.002, ['APU MASTER', 'APU START', 'SEAT BELTS', 'NO SMOKING', 'EMER EXIT'], 0.032, (x, b, n, i) => (n.startsWith('APU') ? P.pous(x, b, 0.0135, 0.0135, { dessus: n }) : P.bascule(x, b, { nom: n }))); }],
    ['ANTI ICE          PROBE HEAT', 0.06, (y) => { rangee(-0.03, y - 0.005, ['WING', 'ENG 1', 'ENG 2'], 0.028, pb); pb(0.066, y - 0.005, 'AUTO'); }],
    ['CABIN PRESS', 0.062, (y) => { P.barre(-0.06, y - 0.005, 0.009, { angle: 40, nom: 'LDG ELEV' }); rangee(0.03, y - 0.005, ['MODE SEL', 'DITCHING'], 0.04, pb); P.bascule(-0.02, y - 0.006, { nom: 'MAN V/S' }); }],
    ['AIR COND', 0.085, (y) => { rangee(0, y + 0.014, ['PACK 1', 'ENG 1 BLEED', 'X BLEED', 'ENG 2 BLEED', 'PACK 2'], 0.034, (x, b, n) => (n === 'X BLEED' ? P.barre(x, b, 0.008, { nom: n }) : pb(x, b, n))); rangee(0, y - 0.022, ['COCKPIT', 'FWD CABIN', 'AFT CABIN'], 0.045, (x, b, n) => P.mol(x, b, 0.0085, 0.013, { nom: n, angle: -20 })); P.ligne(-0.068, y + 0.0265, 0.068, y + 0.0265, V); }],
    ['ELEC', 0.09, (y) => { rangee(0, y + 0.018, ['BAT 1', 'BAT 2'], 0.06, pb); P.creux(0, y + 0.018, 0.03, 0.012, '--- V', '#63e08a', 0.007); rangee(0, y - 0.018, ['IDG 1', 'GEN 1', 'APU GEN', 'EXT PWR', 'GEN 2', 'IDG 2'], 0.028, pb); P.ligne(-0.07, y - 0.0005, 0.07, y - 0.0005, V); for (const x of [-0.042, -0.014, 0.014, 0.042]) P.ligne(x, y - 0.0005, x, y - 0.0075, V); }],
    ['FUEL', 0.085, (y) => { rangee(0, y - 0.004, ['L TK 1', 'L TK 2', 'CTR TK', 'MODE SEL', 'R TK 1', 'R TK 2'], 0.028, pb); P.ligne(-0.07, y + 0.016, 0.07, y + 0.016, V); for (const x of [-0.07, -0.042, -0.014, 0.042, 0.07]) P.ligne(x, y + 0.016, x, y + 0.009, V); P.pous(0, y - 0.029, 0.0135, 0.0135, { dessus: 'X FEED' }); }],
    ['HYD', 0.08, (y) => { rangee(0, y - 0.006, ['ENG 1', 'RAT', 'ELEC', 'PTU', 'ENG 2', 'ELEC'], 0.028, (x, b, n) => { pb(x, b, n); if (n === 'RAT') C.bloc('rouge', 0.02, 0.026, 0.012, P.a(x, b, 0.007), { b: 0.004 }); }); P.ligne(-0.07, y + 0.014, 0.07, y + 0.014, V); P.txt(-0.056, y + 0.019, 0.0042, 'GREEN', V); P.txt(0, y + 0.019, 0.0042, 'BLUE', V); P.txt(0.056, y + 0.019, 0.0042, 'YELLOW', V); }],
    ['ENG 1          APU          ENG 2', 0.1, (y) => { rangee(0, y - 0.004, ['FIRE', 'FIRE', 'FIRE'], 0.058, (x, b) => { C.bloc('rouge', 0.034, 0.022, 0.012, P.a(x, b + 0.008, 0.006), { b: 0.003 }); P.txt(x, b + 0.026, 0.0046, 'FIRE', '#ff6a5a'); P.pous(x - 0.012, b - 0.02, 0.012, 0.012, { dessus: 'AGENT 1' }); P.pous(x + 0.012, b - 0.02, 0.012, 0.012, { dessus: 'AGENT 2' }); }); }],
  ];
  let y = -h / 2 + 0.01; for (const [nom, bh, f] of blocs) { bloc(0, y + bh / 2, w * 1.02, bh, nom); f(y + bh / 2); y += bh; }
  while (y < h / 2 - 0.03) { const bh = Math.min(0.12, h / 2 - y - 0.005); bloc(0, y + bh / 2, w * 1.02, bh, ''); for (let j = 0; j < Math.floor(bh / 0.022); j++) for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.019, b = y + 0.012 + j * 0.022; C.tour('noir', [[0.0052, 0], [0.0052, 0.004], [0.0035, 0.006], [0.0035, 0.01], [0, 0.0102]], P.a(a, b, 0, 90), { n: 10 }); P.rect(a, b - 0.0088, 0.012, 0.0015, '#c9d0d6'); } y += bh; }
  // Colonnes de côté
  for (const g of [-1, 1]) {
    const X = g * w * 1.01; let q = -h / 2 + 0.01;
    const S = g < 0 ? [['CALLS', 0.07, (y) => rangee(X, y - 0.004, ['MECH', 'ALL', 'FWD', 'AFT', 'EMER'], 0.03, (x, b, n) => P.pous(x, b, 0.0125, 0.0125, { dessus: n }))], ['WIPER', 0.065, (y) => { P.barre(X - 0.03, y - 0.004, 0.0095, { angle: 60, nom: 'OFF  SLOW  FAST' }); P.pous(X + 0.035, y - 0.004, 0.0135, 0.0135, { dessus: 'RAIN RPLNT' }); }], ['OXYGEN', 0.07, (y) => { P.pous(X - 0.04, y - 0.004, 0.0135, 0.0135, { dessus: 'MASK MAN ON' }); C.bloc('rouge', 0.018, 0.024, 0.01, P.a(X - 0.04, y - 0.004, 0.006), { b: 0.003 }); rangee(X + 0.03, y - 0.004, ['PASSENGER', 'CREW SUPPLY'], 0.036, pb); }], ['GPWS', 0.075, (y) => rangee(X, y - 0.004, ['TERR', 'SYS', 'G/S MODE', 'FLAP MODE', 'LDG FLAP 3'], 0.031, pb)], ['EMER ELEC PWR', 0.085, (y) => { rangee(X, y - 0.004, ['EMER GEN TEST', 'GEN 1 LINE', 'RAT'], 0.046, pb); C.bloc('rouge', 0.02, 0.026, 0.011, P.a(X, y - 0.004, 0.006), { b: 0.003 }); }], ['FLT CTL', 0.08, (y) => rangee(X, y - 0.004, ['ELAC 1', 'SEC 1', 'FAC 1'], 0.046, pb)], ['ADIRS', 0.17, (y) => { P.creux(X, y + 0.052, 0.07, 0.016, '------ ------', '#63e08a', 0.008); rangee(X, y + 0.014, ['IR 1', 'IR 3', 'IR 2'], 0.046, (x, b, n) => P.barre(x, b, 0.01, { nom: n, angle: 30 })); rangee(X, y - 0.032, ['ADR 1', 'ADR 3', 'ADR 2'], 0.046, pb); for (let i = 0; i < 12; i++) P.pous(X + 0.052 + 0 * i - ((i % 6) * 0.0165), y - 0.058 - Math.floor(i / 6) * 0.0145, 0.0115, 0.0105, { t: String((i + 1) % 12), haut: 0.003 }); }]]
      : [['AUDIO  SWITCHING', 0.07, (y) => { P.barre(X - 0.03, y - 0.004, 0.0095, { nom: 'NORM' }); P.mol(X + 0.035, y - 0.004, 0.0085, 0.013, { nom: 'VOLUME' }); }], ['WIPER', 0.065, (y) => { P.barre(X + 0.03, y - 0.004, 0.0095, { angle: 60, nom: 'OFF  SLOW  FAST' }); P.pous(X - 0.035, y - 0.004, 0.0135, 0.0135, { dessus: 'RAIN RPLNT' }); }], ['VENTILATION', 0.07, (y) => rangee(X, y - 0.004, ['BLOWER', 'EXTRACT', 'CAB FANS'], 0.046, pb)], ['CARGO HEAT', 0.075, (y) => { P.mol(X - 0.04, y - 0.004, 0.0085, 0.013, { nom: 'FWD', angle: 30 }); P.mol(X, y - 0.004, 0.0085, 0.013, { nom: 'AFT', angle: -30 }); pb(X + 0.045, y - 0.004, 'HOT AIR'); }], ['CARGO SMOKE', 0.085, (y) => { rangee(X, y - 0.004, ['FWD', 'TEST', 'AFT'], 0.046, pb); for (const a of [-0.046, 0.046]) C.bloc('rouge', 0.018, 0.024, 0.01, P.a(X + a, y - 0.004, 0.006), { b: 0.003 }); }], ['FLT CTL', 0.08, (y) => rangee(X, y - 0.004, ['ELAC 2', 'SEC 2', 'SEC 3', 'FAC 2'], 0.036, pb)], ['ENG  N1 MODE      MAINTENANCE', 0.17, (y) => { for (let j = 0; j < 3; j++) rangee(X, y + 0.034 - j * 0.04, [['ENG 1', 'ENG 2', 'FADEC'], ['BLUE PUMP', 'GREEN', 'YELLOW'], ['HYD', 'APU TEST', 'SVCE INT']][j], 0.046, pb); }]];
    for (const [nom, bh, f] of S) { bloc(X, q + bh / 2, w * 0.95, bh, nom); f(q + bh / 2); q += bh; }
    while (q < h / 2 - 0.03) { const bh = Math.min(0.12, h / 2 - q - 0.005); bloc(X, q + bh / 2, w * 0.95, bh, ''); P.grille(X, q + bh / 2, 0.11, 0.08, '#20262c'); q += bh; }
  }
  return P;
}

// MCDU : écran et clavier
function mcdu(P, x, y, quoi) {
  P.rect(x, y - 0.002, 0.146, 0.222, '#3b4046', 0.004); P.bord(x, y - 0.002, 0.146, 0.222, '#20262b', 0.0012, 0.004);
  P.ecran(quoi, x, y + 0.064, 0.094, 0.074, { cadre: 0.008, ep: 0.005, vis: false, coins: 0.004 });
  for (const g of [-1, 1]) for (let i = 0; i < 6; i++) P.pous(x + g * 0.0635, y + 0.089 - i * 0.0112, 0.009, 0.0058, { haut: 0.0028, t: '–', c: '#cfd6dc' });
  const C = '#e8ecef', t = (n, i, j, l = 0.0155) => P.pous(x - 0.052 + i * 0.0182, y + 0.008 - j * 0.0118, l, 0.0086, { t: n, c: C, haut: 0.003, fond: '#2b3137' });
  [['DIR', 'PROG', 'PERF', 'INIT', 'DATA'], ['F-PLN', 'RAD NAV', 'FUEL', 'SEC', 'ATC']].forEach((r, j) => r.forEach((n, i) => P.pous(x - 0.051 + i * 0.0218, y + 0.009 - j * 0.0118, 0.0188, 0.0086, { t: n, c: C, haut: 0.003, fond: '#2b3137' })));
  [['AIRP', '^'], ['<', '>'], ['', 'v']].forEach((r, j) => r.forEach((n, i) => n && P.pous(x - 0.053 + i * 0.016, y - 0.0165 - j * 0.0118, 0.0135, 0.0086, { t: n, c: C, haut: 0.003, fond: '#2b3137' })));
  '123456789.0-'.split('').forEach((n, i) => { const a = x - 0.054 + (i % 3) * 0.0142, b = y - 0.0525 - Math.floor(i / 3) * 0.0135; P.C.tour('noir', [[0.0055, 0], [0.0053, 0.003], [0.0045, 0.0036], [0, 0.0036]], P.a(a, b, 0, 90), { n: 14 }); P.rond(a, b, 0.006, '#101214'); P.txt(a, b, 0.0056, n, C); P.face(a, b, 0.0068, 0.0068, 0.0037); });
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ/ '.split('').forEach((n, i) => P.pous(x - 0.0095 + (i % 5) * 0.0146, y - 0.0165 - Math.floor(i / 5) * 0.0146, 0.0118, 0.0112, { t: n === ' ' ? 'SP' : n, c: C, haut: 0.003, fond: '#22272c' }));
}
function radio(P, x, y, l = 0.146) { // boîte radio : fréquences non transmises par l'avion, donc des tirets
  P.bord(x, y, l - 0.002, 0.074, '#39424c', 0.0008); P.creux(x - l * 0.24, y + 0.02, 0.046, 0.014, '---.---', '#ffb13c', 0.0095); P.creux(x + l * 0.24, y + 0.02, 0.046, 0.014, '---.---', '#ffb13c', 0.0095); P.txt(x - l * 0.24, y + 0.0315, 0.0036, 'ACTIVE'); P.txt(x + l * 0.24, y + 0.0315, 0.0036, 'STBY/CRS');
  P.pous(x, y + 0.02, 0.011, 0.011, { t: '<>' }); ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'AM'].forEach((n, i) => P.pous(x - l * 0.39 + (i % 3) * 0.0195, y - 0.005 - Math.floor(i / 3) * 0.019, 0.013, 0.009, { t: n })); P.mol(x + l * 0.27, y - 0.013, 0.0145, 0.011, { cran: 20, marque: false }); P.mol(x + l * 0.27, y - 0.013, 0.0095, 0.024, { cran: 16, marque: false, socle: 0 });
}
function audio(P, x, y, l = 0.146) {
  P.bord(x, y, l - 0.002, 0.084, '#39424c', 0.0008); const n = ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'INT', 'CAB', 'PA'];
  n.forEach((t, i) => { const a = x - l * 0.41 + (i % 8) * (l * 0.117); P.pous(a, y + 0.03, 0.0125, 0.009, { t }); P.mol(a, y + 0.012, 0.0052, 0.011, { angle: (i * 47) % 90 - 45, socle: 1.15 }); P.mol(a, y - 0.012, 0.0052, 0.011, { angle: (i * 83) % 90 - 45, socle: 1.15 }); }); P.bascule(x - l * 0.36, y - 0.031, { nom: '' }); P.txt(x - l * 0.2, y - 0.031, 0.0036, 'INT / RAD'); for (let i = 0; i < 3; i++) P.pous(x + 0.012 + i * 0.02, y - 0.031, 0.0135, 0.009, { t: ['VOICE', 'RESET', 'ADF'][i] });
}

const TOUT = {};
// =====================================================================
// Airbus (famille A320 et gros-porteurs) : minimanche sur le côté, six écrans, tablette devant le pilote
// =====================================================================
TOUT.airbus = () => {
  const BLEU = '#73828e', C = new Cabine('airbus', { yeux: [0.53, 0, 0], ciel: { haut: [0.7, 0.81, 1.0], bord: [1.0, 1.0, 1.0], sol: [0.36, 0.36, 0.35] }, matieres: { ...COMMUNES,
    mur: M('#a3a8a9', 0.72), plaque: M('#6b7985', 0.6), tableau: M('#66747f', 0.64), casquette: M('#151618', 0.96), bouton: M('#cfd1cf', 0.45), console: M('#56616b', 0.68), tissu: M('#33404f', 0.95), coqueSiege: M('#4d545c', 0.55), bas: M('#2a2d30', 0.8), pareSoleil: M('#33443d', 0.12), housse: M('#6f7b88', 0.8) } });
  C.ecrans = [];
  const V = [[[0.046, -0.31, 1.16], [1.0, -0.3, 0.8], [0.9, 0.39, 0.36], [0.042, 0.4, 0.68]], [[1.085, -0.3, 0.68], [1.34, -0.27, 0.0], [1.17, 0.37, -0.05], [0.985, 0.385, 0.29]], [[1.385, -0.24, -0.13], [1.46, -0.15, -0.56], [1.3, 0.29, -0.6], [1.215, 0.36, -0.19]]].map((v) => new Vitre(v, { r: 0.055 }));
  const { B } = coque(C, V, { plaf: [[0, 0.47, 0.5], [0.45, 0.5, 0.42], [0.66, 0.62, 0.0], [0.72, 0.68, -0.4], [0.72, 0.7, -1.35]], rive: [[1.02, -0.62, 0.74], [1.3, -0.62, 0.0], [1.38, -0.62, -0.42], [1.38, -0.62, -1.35]], fond: -1.35, montant: 0.022 });
  postes(C, B, { lip: 0.6, fond: -1.35, teinte: BLEU });
  // --- Bandeau sous le pare-brise : pilote automatique (FCU) et réglages des écrans
  const face = (x, l, nom, lacet = 0, o = {}) => new Panneau(C, nom, [x, -0.254, 0.588], [-Math.cos(lacet), 0, Math.sin(lacet)], [0, 1, 0.12], l, 0.07, { fond: BLEU, ep: 0.012, ...o });
  const F = face(0, 0.262, 'fcu'); F.rect(0, 0.0235, 0.246, 0.016, '#0a0908', 0.001); F.pose('fcu', 0, 0.0235, 0.24, 0.0135);
  F.mol(-0.108, -0.008, 0.0095, 0.018, { cran: 24 }); F.mol(-0.06, -0.008, 0.0095, 0.018, { cran: 24 }); F.mol(0.052, -0.008, 0.0105, 0.018, { cran: 24 }); F.mol(0.105, -0.008, 0.0095, 0.018, { cran: 24 });
  F.txt(-0.108, -0.0265, 0.0036, 'SPD').txt(-0.06, -0.0265, 0.0036, 'HDG').txt(0.052, -0.0265, 0.0036, 'ALT').txt(0.105, -0.0265, 0.0036, 'V/S'); for (const [a, b, t, v] of [[-0.084, 0.006, 'SPD MACH'], [-0.084, -0.024, 'LOC'], [-0.017, 0.006, 'AP1', 'aide'], [0.005, 0.006, 'AP2'], [-0.006, -0.018, 'A/THR', 'auto'], [0.029, -0.022, 'EXPED'], [0.079, -0.022, 'APPR']]) { F.pous(a, b, 0.0125, 0.0115, { t2: t, c2: '#dfe5ea' }); if (v) F.pose(`feu:${v}|≡||#5dff8a`, a, b + 0.0024, 0.009, 0.0042, 0.0043); }
  for (const g of [1, -1]) {
    const E = face(g * 0.199, 0.128, g > 0 ? 'efisG' : 'efisD'), s = -g; // s : côté extérieur
    E.creux(s * 0.044, 0.023, 0.03, 0.012, '----', '#ffb13c', 0.0085); E.mol(s * 0.044, -0.001, 0.0088, 0.016, { cran: 20 }); E.txt(s * 0.044, -0.0165, 0.0034, 'PULL STD'); E.pous(s * 0.044 - 0.0085, -0.026, 0.0125, 0.0095, { t: 'FD' }); E.pous(s * 0.044 + 0.0085, -0.026, 0.0125, 0.0095, { t: 'LS' });
    ['CSTR', 'WPT', 'VOR.D', 'NDB', 'ARPT'].forEach((t, i) => E.pous(-s * 0.016 + (i - 2) * 0.0165, 0.0255, 0.0132, 0.0095, { t })); E.mol(-s * 0.002, 0.0005, 0.0092, 0.015, { angle: 30 }); E.mol(-s * 0.038, 0.0005, 0.0092, 0.015, { angle: -40 }); E.txt(-s * 0.002, 0.0145, 0.0032, 'ROSE  NAV  ARC').txt(-s * 0.038, 0.0145, 0.0032, '10  40  160');
    for (const a of [0.002, 0.038]) { E.bascule(-s * a, -0.025, { haut: a > 0.01 }); E.txt(-s * a - 0.011, -0.025, 0.0032, 'ADF').txt(-s * a + 0.011, -0.025, 0.0032, 'VOR'); }
    // Côté pilote : alarmes, chronomètre, priorité du minimanche
    const K = face(g * 0.43, 0.322, g > 0 ? 'alarmeG' : 'alarmeD', 0, { vis: true });
    K.pous(-s * 0.118, 0.0, 0.026, 0.021); K.pose('feu:alarme|MASTER|WARN|#ff3a26', -s * 0.118, 0, 0.0236, 0.0186, 0.0043); K.pous(-s * 0.086, 0.0, 0.026, 0.021); K.pose('feu:attention|MASTER|CAUT|#ffb02e', -s * 0.086, 0, 0.0236, 0.0186, 0.0043); K.pous(-s * 0.04, 0.0, 0.015, 0.015, { dessus: 'CHRONO' }); K.pous(s * 0.02, 0.0, 0.0155, 0.0155, { t: 'CAPT', c: '#3d4146', dessus: 'SIDE STICK PRIORITY' }); K.pous(s * 0.09, 0.0, 0.0155, 0.0155, { t: 'AUTO', t2: 'LAND', c: '#5a2b28', c2: '#5a2b28' }); K.pous(s * 0.13, 0.0, 0.0155, 0.0155, { t: 'ATC', t2: 'MSG', c: '#31506a', c2: '#31506a' });
    for (const a of [-0.062, 0.055]) { C.tour('noir', [[0.011, 0], [0.011, 0.006], [0.0085, 0.009], [0.0085, 0.013], [0, 0.013]], T(g * 0.43 + g * a, -0.291, 0.6, 180), { n: 16 }); }
  }
  tablettes(C);
  // --- Tableau de bord : PFD et ND devant chaque pilote, moteur/système au milieu
  const zP = (y) => 0.755 + (y + 0.3) * 0.2, pan = (nom, x, y, l, h, o = {}) => new Panneau(C, nom, [x, y, zP(y) - 0.005], [-1, 0, 0], [0, 1, 0.2], l, h, { fond: BLEU, ...o });
  for (const g of [1, -1]) {
    const K = pan(g > 0 ? 'tabG' : 'tabD', g * 0.505, -0.468, 0.602, 0.222), s = -g;
    K.ecran('pfd', s * 0.095, -0.002, 0.176); K.ecran('nd', -s * 0.117, -0.002, 0.176);
    const X = s * 0.251; K.bord(X, 0.035, 0.09, 0.1); K.txt(X, 0.078, 0.0038, g > 0 ? 'PFD     PFD/ND XFR     ND' : 'ND     PFD/ND XFR     PFD'); K.mol(X - 0.024, 0.052, 0.0088, 0.014, { nom: 'BRT', angle: 60 }); K.mol(X + 0.024, 0.052, 0.0088, 0.014, { nom: 'BRT', angle: 60 }); K.pous(X, 0.052, 0.0125, 0.0125); K.mol(X - 0.024, 0.014, 0.0088, 0.014, { nom: 'LOUD SPEAKER' }); K.mol(X + 0.024, 0.014, 0.0088, 0.014, { nom: 'CONSOLE / FLOOR' }); K.grille(X, -0.06, 0.075, 0.075);
  }
  const K = pan('centre', 0, -0.565, 0.4, 0.43);
  K.ecran('ewd', 0, 0.1, 0.176); K.ecran('sd', 0, -0.102, 0.176);
  K.ecran('isis', -0.1485, 0.13, 0.082, 0.082, { cadre: 0.008 }); K.txt(-0.1485, 0.19, 0.0046, 'STBY'); K.ecran('horloge', -0.1485, 0.028, 0.074, 0.074, { cadre: 0.006, coins: 0.04, vis: false }); K.txt(-0.1485, -0.018, 0.0042, 'UTC');
  K.bord(-0.1485, -0.06, 0.084, 0.06); K.rect(-0.1485, -0.06, 0.078, 0.054, '#dcdcd4', 0.001); ['SPEED LIMITS', 'VLE 280 / .67', 'VFE 1  230   2  200', 'VFE 3  185   FULL 177'].forEach((t, i) => K.txt(-0.1485, -0.042 - i * 0.0125, 0.0052, t, '#1c1d1f')); K.bord(-0.1485, -0.145, 0.086, 0.094); K.mol(-0.17, -0.13, 0.009, 0.013, { nom: 'SWITCHING' }); K.mol(-0.127, -0.13, 0.009, 0.013, { nom: 'ECAM ND' }); K.pous(-0.1485, -0.172, 0.0135, 0.0135);
  K.txt(0.1485, 0.2, 0.0046, 'LDG GEAR'); for (let i = 0; i < 3; i++) { K.voyant(0.1185 + i * 0.03, 0.18, 0.024, 0.021, '', ''); K.pose('train', 0.1185 + i * 0.03, 0.18, 0.023, 0.02); }
  K.txt(0.1485, 0.158, 0.0044, 'AUTO / BRK'); ['LO', 'MED', 'MAX'].forEach((t, i) => K.pous(0.1185 + i * 0.03, 0.141, 0.0185, 0.0165, { t, t2: i === 1 ? '' : 'DECEL', c2: '#3c4a41' })); K.pose('feu:decel|DECEL||#5dff8a', 0.1485, 0.1372, 0.0155, 0.006, 0.0043); K.txt(0.126, 0.116, 0.0038, 'A/SKID & N/W STRG'); K.bascule(0.126, 0.1); K.txt(0.172, 0.116, 0.0038, 'BRK FAN'); K.pous(0.172, 0.1, 0.0135, 0.0135);
  // Levier du train d'atterrissage
  K.rect(0.127, 0.03, 0.026, 0.1, '#16181a', 0.002); K.txt(0.154, 0.066, 0.005, 'UP').txt(0.154, -0.006, 0.005, 'DOWN'); levierTrain(K, 0.127, 0.058, 0.004, 'clair');
  K.ecran('freins', 0.1485, -0.075, 0.066, 0.066, { cadre: 0.006, coins: 0.036, vis: false }); K.txt(0.1485, -0.031, 0.0042, 'ACCU PRESS / BRAKES'); K.bord(0.1485, -0.155, 0.086, 0.07); K.txt(0.1485, -0.128, 0.0042, 'TERR ON ND'); K.pous(0.128, -0.15, 0.0155, 0.0155, { t2: 'ON', c2: '#34463a' }); K.mol(0.17, -0.15, 0.009, 0.013, { nom: 'GPIRS' });
  // --- Pylône central
  C.bloc('console', 0.45, 0.34, 0.27, T(0, -1.065, 0.495), { b: 0.01, fin: 0.06 }); C.bloc('console', 0.42, 0.34, 0.68, T(0, -1.065, 0.02), { b: 0.01, fin: 0.06 });
  const A = new Panneau(C, 'pedAv', [0, -0.815, 0.485], [-1, 0, 0], [0, 0.3, 1], 0.46, 0.32, { fond: BLEU, ep: 0.02 }); C.faces('console', [[0.23, -0.77, 0.64], [0.23, -0.87, 0.33], [0.23, -1.23, 0.33], [0.23, -1.23, 0.64]], [[0, 1, 2, 3]], { fin: 0.06, vers: [9, -1, 0.5], miroir: true });
  mcdu(A, -0.154, 0.045, 'mcdu'); mcdu(A, 0.154, 0.045, 'mcdu'); A.bord(0, 0.118, 0.158, 0.074); ['E/WD', 'S/D'].forEach((n, i) => A.mol(-0.056, 0.134 - i * 0.032, 0.0085, 0.014, { nom: n, angle: 45 })); A.pous(-0.026, 0.134, 0.0135, 0.0135, { t: 'T.O', t2: 'CONFIG', c2: '#dfe5ea' }); A.pous(-0.026, 0.103, 0.0135, 0.0135, { t: 'EMER', t2: 'CANC', c2: '#dfe5ea' }); ['ENG', 'BLEED', 'PRESS', 'ELEC', 'HYD', 'FUEL', 'APU', 'COND', 'DOOR', 'WHEEL', 'F/CTL', 'ALL'].forEach((n, i) => A.pous(0.0 + (i % 4) * 0.0195, 0.139 - Math.floor(i / 4) * 0.018, 0.0155, 0.0125, { t: n }));
  radio(A, -0.154, -0.112); radio(A, 0.154, -0.112);
  const R = new Panneau(C, 'pedAr', [0, -0.872, 0.02], [-1, 0, 0], [0, 0, 1], 0.42, 0.62, { fond: BLEU, ep: 0.02 }); audio(R, -0.137, 0.262, 0.14); audio(R, 0.137, 0.262, 0.14);
  manettes(C, 0.35);
  for (const g of [-1, 1]) { R.bord(g * 0.137, 0.16, 0.136, 0.112); R.txt(g * 0.137, 0.207, 0.0046, g < 0 ? 'LIGHTING' : 'WX RADAR'); for (let i = 0; i < 3; i++) R.mol(g * 0.137 + (i - 1) * 0.042, 0.178, 0.009, 0.014, { nom: [['MAIN PNL', 'FLOOD', 'INTEG LT'], ['GAIN', 'TILT', 'MODE']][g < 0 ? 0 : 1][i], angle: i * 50 - 40 }); for (let i = 0; i < 4; i++) R.pous(g * 0.137 + (i - 1.5) * 0.03, 0.13, 0.0155, 0.0125, { t: [['DOME', 'ANN', 'STBY', 'TEST'], ['WX', 'MAP', 'SYS1', 'SYS2']][g < 0 ? 0 : 1][i] }); }
  R.bord(0, 0.075, 0.12, 0.052); R.txt(0, 0.094, 0.0046, 'ENG'); R.barre(0, 0.07, 0.011, { nom: 'CRANK  NORM  IGN' }); for (const a of [-0.042, 0.042]) { C.bloc('noir', 0.013, 0.03, 0.02, R.a(a, 0.074, 0.012), { b: 0.004 }); C.bloc('clair', 0.016, 0.01, 0.012, R.a(a, 0.084, 0.024), { b: 0.003 }); R.txt(a, 0.05, 0.0036, a < 0 ? 'MASTER 1' : 'MASTER 2'); }
  // Aérofreins et volets
  for (const [a, n, t] of [[-0.137, 'SPEED BRAKE', ['RET', '1/2', 'FULL']], [0.137, 'FLAPS', ['0', '1', '2', '3', 'FULL']]]) { R.bord(a, 0.0, 0.136, 0.2); R.txt(a, 0.089, 0.0046, n); R.rect(a, -0.004, 0.011, 0.15, '#121416', 0.004); t.forEach((q, i) => { const y = 0.06 - i * (0.125 / (t.length - 1)); R.txt(a - 0.026, y, 0.0056, q).txt(a + 0.026, y, 0.0056, q); R.ligne(a - 0.015, y, a - 0.008, y); R.ligne(a + 0.008, y, a + 0.015, y); }); R.levier(a < 0 ? 'aerofreins' : 'volets', a < 0 ? 'aero' : 'volets', a, 0.06, -0.065, 0.25, (m) => { C.bloc('alu', 0.008, 0.012, 0.095, m(0, 0.028), { b: 0.002 }); C.bloc('noir', 0.044, 0.02, 0.018, m(0, 0.08), { b: 0.006 }); }, a < 0 ? {} : { crans: [0, 0.5, 1] }); }
  R.bord(0, -0.035, 0.12, 0.14); R.mol(0, 0.0, 0.012, 0.02, { nom: 'RUD TRIM', cran: 18 }); R.creux(-0.034, 0.0, 0.026, 0.013, '-.-', '#ffb13c', 0.0085); R.pous(0.036, 0.0, 0.0135, 0.0135, { dessus: 'RESET' }); C.bouge('parc', R.pt(0, -0.062), [{ q: 'parc', r: [...R.w, -90] }], () => R.barre(0, -0.062, 0.013, { nom: 'PARK BRK', h: 0.022 }));
  R.bord(0, -0.21, 0.4, 0.19); C.bloc('mat', 0.15, 0.1, 0.012, R.a(-0.115, -0.21, 0.006), { b: 0.004 }); R.txt(-0.115, -0.148, 0.0046, 'PRINTER'); C.bloc('papier', 0.1, 0.05, 0.0008, R.a(-0.115, -0.225, 0.022, 18), { b: 0.0001 }); C.tour('rouge', [[0.013, 0], [0.013, 0.012], [0.009, 0.02], [0, 0.02]], R.a(0.06, -0.2, 0, 90), { n: 16 }); R.txt(0.06, -0.225, 0.0046, 'GRAVITY GEAR EXTN'); C.tuyau('noir', [R.a(0.1, -0.17, 0.01), R.a(0.1, -0.2, 0.035), R.a(0.15, -0.2, 0.035), R.a(0.15, -0.17, 0.01)].map((m) => [m[3], m[7], m[11]]), 0.008, { n: 20 }); R.txt(0.125, -0.28, 0.0046, 'COCKPIT DOOR');
  plafonnierAirbus(C, [0, 0.555, 0.02], [-1, 0, 0], [0, 0.19, -1], 0.6, 0.94, BLEU);
  // --- De chaque côté : console, minimanche, volant de direction au sol, poignées
  deuxCotes((g) => {
    const s = g > 0 ? 'consG' : 'consD', Q = new Panneau(C, s, [g * 1.0, -0.6, 0.06], [-1, 0, 0], [0, 0, 1], 0.34, 1.2, { fond: '#525d67', ep: 0.02, vis: false, fin: 0.035 });
    C.faces('console', [[g * 0.79, -0.606, 0.8], [g * 1.42, -0.606, 0.8], [g * 1.42, -0.606, -0.56], [g * 0.83, -0.606, -0.56]], [[0, 1, 2, 3]], { fin: 0.06, vers: [0, 3, 0] });
    C.faces('console', [[g * 0.83, -0.605, 0.68], [g * 0.83, -0.605, -0.56], [g * 0.85, -1.2, -0.56], [g * 0.85, -1.2, 0.68]], [[0, 1, 2, 3]], { fin: 0.06, vers: [0, -0.8, 0] }); C.faces('console', [[g * 0.83, -0.605, -0.54], [g * 1.36, -0.6, -0.54], [g * 1.36, -1.2, -0.54], [g * 0.85, -1.2, -0.54]], [[0, 1, 2, 3]], { fin: 0.06, vers: [0, -0.8, -1.2] });
    const X = -g * -0.07; minimanche(C, g, g * 0.93, -0.6, 0.26); Q.bord(g * 0.07, 0.2, 0.13, 0.15); void X;
    C.tour('noir', [[0.03, 0], [0.03, 0.012], [0.022, 0.018], [0.02, 0.03], [0, 0.03]], T(g * 1.06, -0.6, 0.42), { n: 24 }); C.bouge(g > 0 ? 'roueG' : 'roueD', [g * 1.06, -0.566, 0.42], [{ q: 'roue', r: [0, 1, 0, -80] }], () => { C.tuyau('noir', Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 1.25 - 0.4; return [g * 1.06 + 0.048 * Math.cos(a), -0.565, 0.42 + 0.048 * Math.sin(a)]; }), 0.009, { n: 40 }); C.tuyau('noir', [[g * 1.06 - 0.046, -0.566, 0.42], [g * 1.06 + 0.046, -0.566, 0.42]], 0.007, { n: 3 }); }); // volant de direction au sol
    C.bloc('plaque', 0.15, 0.13, 0.22, T(g * 1.21, -0.545, 0.3), { b: 0.012, fin: 0.05 }); const O = new Panneau(C, g > 0 ? 'masqueG' : 'masqueD', [g * 1.1335, -0.54, 0.3], [0, 0, g], [0, 1, 0], 0.19, 0.1, { fond: '#5b6670', ep: 0, vis: true }); // boîte du masque à oxygène
    O.bord(-0.022, 0, 0.12, 0.084, '#23292f', 0.0016, 0.004); O.ligne(-0.022, 0.04, -0.022, -0.04, '#23292f', 0.0012); O.rect(-0.022, 0.018, 0.07, 0.016, '#b3261e', 0.001); O.txt(-0.022, 0.018, 0.0095, 'OXYGEN MASK', '#ffffff'); O.mol(0.068, 0.02, 0.01, 0.012, { nom: 'TEST' }); O.pous(0.068, -0.022, 0.015, 0.012, { t: 'RESET' });
    C.bloc('console', 0.2, 0.028, 0.26, T(g * 1.0, -0.595, -0.24), { b: 0.008, fin: 0.05 }); C.bloc('cuir', 0.17, 0.02, 0.22, T(g * 1.0, -0.574, -0.24), { b: 0.008, fin: 0.05 });
    C.tour('mat', [[0.042, 0], [0.042, 0.012], [0.034, 0.014], [0.032, 0.004], [0, 0.004]], T(g * 1.13, -0.6, 0.02), { n: 28 }); // porte-gobelet
    C.bloc('papier', 0.14, 0.004, 0.2, T(g * 1.24, -0.585, -0.12, 0, 6 * g), { b: 0.0005 });
    // Rail, poignée et manivelle de la vitre coulissante
    const p = V[1], q = g > 0 ? p : p.miroir(), pt = (i, t, d, h) => mix(q.angle(i, d, h), q.angle((i + 1) % 4, d, h), t); const bas = g > 0 ? 0 : 0;
    C.tuyau('gris', [pt(bas, 0.03, 0.038, 0.022), pt(bas, 0.97, 0.038, 0.022)], [0.009, 0.006], { n: 6, seg: 10 }); C.bloc('noir', 0.02, 0.1, 0.026, (() => { const c = pt(bas, 0.82, 0.03, 0.05), u = norm(sub(q.angle(1, 0), q.angle(0, 0))), n = q.n; return prod(base(c, cross(u, n), u, n), T(0, 0, 0, 12)); })(), { b: 0.008 });
    C.tuyau('noir', [0.2, 0.22, 0.5, 0.78, 0.8].map((t, i) => pt(1, t, 0.035, [0.012, 0.04, 0.046, 0.04, 0.012][i])), 0.0085, { n: 26 }); // poignée sur le montant
    // Pare-soleil replié sous le plafond, liseuse, bouche d'air
    C.plaque('pareSoleil', arrondi(0.42, 0.2, 0.02), 0.004, base([g * 0.56, 0.455, 0.3], [-1, 0, 0], norm([0, 0.28, -1]), norm([0, -1, -0.28])), { fin: 0.06 }); C.tuyau('alu', [...arrondi(0.424, 0.204, 0.02), arrondi(0.424, 0.204, 0.02)[0]].map(([a, b]) => app(base([g * 0.56, 0.455, 0.3], [-1, 0, 0], norm([0, 0.28, -1]), norm([0, -1, -0.28])), [a, b, 0.002])), 0.0028, { lisse: false, seg: 6 }); C.tuyau('alu', [[g * 0.36, 0.437, 0.395], [g * 0.76, 0.437, 0.395]], 0.005, { n: 3 });
    C.tour('noir', [[0.03, 0], [0.03, 0.02], [0.024, 0.032], [0.013, 0.034], [0.012, 0.02], [0, 0.02]], T(g * 0.88, 0.5, 0.05, 160, 0, g * 24), { n: 24 }); C.tour('mat', [[0.02, 0], [0.024, 0.03], [0.026, 0.06], [0.02, 0.062], [0.016, 0.04], [0, 0.04]], T(g * 0.8, 0.53, -0.18, 150, 0, g * 20), { n: 20 });
    siege(C, g * 0.53, -0.74, -0.13, { releve: -g }); pedalier(C, g * 0.53);
    casque(C, g);
  });
  compas(C, [0, 0.335, 0.685]); essuieGlaces(C, V[0]); fondPoste(C, -1.35);
  return { C, regard: [0, -15], champ: 62, bornes: [125, -66, 62] };
};

// Casquette, tableau, dessous et plancher, communs aux avions de ligne
function postes(C, B, { lip = 0.6, fond = -1.35, y0 = 0, bout = 1.0, teinte }) {
  const n = 56, W = (x) => { const a = Math.abs(x), t = clamp(a / B[1][0], 0, 1), p = mix(B[0], B[1], t); return [x, p[1], p[2]]; }, L = B[1][0] + 0.05, R = [];
  const S = [[-1, 0], [0.5, 0.012], [1, 0.0], [1.0, -0.002]]; void S;
  const col = (x) => { const a = Math.abs(x), ch = 0.13 * doux(bout - 0.2, bout + 0.06, a) + y0, z0 = lip + 0.1 * doux(0.62, 1.05, a), w = W(x); w[1] = Math.min(w[1] + 0.004, -0.23 - ch * 0.8); w[2] += 0.01; const z = (d) => lerp(z0, w[2], d);
    return [w, [x, -0.226 - ch * 0.95, z(0.7)], [x, -0.214 - ch, z(0.4)], [x, -0.21 - ch, z(0.2)], [x, -0.2095 - ch, z0 + 0.03], [x, -0.211 - ch, z0 + 0.012], [x, -0.2145 - ch, z0 + 0.002], [x, -0.22 - ch, z0 - 0.004], [x, -0.226 - ch, z0 - 0.0035], [x, -0.229 - ch, z0 + 0.004], [x, -0.23 - ch * 0.9, z0 + 0.012], [x, -0.294 - ch * 0.5, z0 + 0.006], [x, -0.3 - ch * 0.5, z0 + 0.012], [x, -0.304 - ch * 0.5, z0 + 0.06], [x, -0.302 - ch * 0.4, 0.775]]; };
  for (let i = 0; i <= n; i++) R.push(col(lerp(L, -L, i / n)));
  C.nappe('casquette', R, { dur: 50, fin: 0.05, vers: [0, 0.6, -0.4] });
  const zP = (y) => 0.755 + (y + 0.3) * 0.2, T2 = []; for (const t of [0, 0.25, 0.5, 0.75, 1]) T2.push(Array.from({ length: 41 }, (_, i) => { const x = lerp(1.12, -1.12, i / 40), a = Math.abs(x), y = lerp(-0.29 - 0.125 * doux(bout - 0.2, bout + 0.06, a) - y0, -0.6, t); return [x, y, zP(y) - 0.55 * Math.max(0, a - 0.81) ** 1.2]; }));
  C.nappe('tableau', T2, { fin: 0.05, vers: [0, 0, 0] });
  deuxCotes((g) => {
    const bord = T2[0].filter(([x]) => g * x > 0.78).sort((a, b) => g * (a[0] - b[0])); C.tuyau('tableau', bord.map(([x, y, z]) => [x, y, z - 0.004]), [0.007, 0.009], { n: 24, seg: 10 });
    const f = 0.415, x = 0.925, z = zP(-0.47) - 0.55 * (x - 0.81) ** 1.2 - 0.006, P = new Panneau(C, g > 0 ? 'retourG' : 'retourD', [g * x, -0.47, z], [-1, 0, f * g], [0, 1, 0.2], 0.1, 0.17, { fond: teinte, ep: 0.008, fin: 0.03 });
    C.tour('noir', [[0.031, 0], [0.031, 0.007], [0.026, 0.011], [0.022, 0.006], [0.006, 0.004], [0.005, 0.009], [0, 0.0095]], P.a(0, 0.042, 0, 90), { n: 30 }); for (const a of [0, 60, 120]) C.bloc('noir', 0.044, 0.003, 0.004, prod(P.a(0, 0.042, 0.006), T(0, 0, 0, 0, 0, a)), { b: 0.001 });
    P.mol(-0.024, -0.022, 0.0085, 0.013, { nom: 'MAP LT', angle: 25 }); P.mol(0.024, -0.022, 0.0085, 0.013, { nom: 'FLOOR LT', angle: -35 }); P.bascule(0, -0.062, { nom: 'CONSOLE' });
  }); C.nappe('bas', [[[1.05, -0.6, 0.6], [-1.05, -0.6, 0.6]], [[1.05, -0.62, 0.95], [-1.05, -0.62, 0.95]], [[1.05, -1.22, 1.15], [-1.05, -1.22, 1.15]]], { fin: 0.08, vers: [0, -0.9, 0] });
  C.quad('sol', [1.4, -1.2, fond], [-1.4, -1.2, fond], [-1.4, -1.2, 1.2], [1.4, -1.2, 1.2], { fin: 0.09, vers: [0, 0, 0] });
}
function tablettes(C) { // tablette repliée sous les écrans, repose-pieds
  deuxCotes((g) => { C.bloc('console', 0.5, 0.032, 0.15, T(g * 0.49, -0.602, 0.665, 4), { b: 0.006, fin: 0.04 }); C.bloc('plaque', 0.2, 0.03, 0.03, T(g * 0.49, -0.612, 0.58), { b: 0.006 }); C.bloc('mat', 0.06, 0.012, 0.012, T(g * 0.49, -0.612, 0.562), { b: 0.004 }); C.bloc('housse', 0.15, 0.36, 0.07, T(g * 0.53, -0.96, 0.72, -22), { b: 0.015, fin: 0.05 }); });
}
function pedalier(C, x) { pedales(C, x, -0.98, 0.83, 0.1); }
function minimanche(C, g, x, y, z) { // soufflet, manche et poignée en forme de main
  C.tour('housse', [[0.066, 0], [0.066, 0.008], [0.06, 0.013], [0.056, 0.024], [0.05, 0.026], [0.047, 0.037], [0.041, 0.039], [0.038, 0.05], [0.031, 0.052], [0.026, 0.06], [0.016, 0.062]], T(x, y, z), { n: 4, dur: 30 });
  C.tour('housse', [[0.07, 0], [0.067, 0.012], [0.058, 0.016], [0.056, 0.026], [0.048, 0.03], [0.045, 0.04], [0.037, 0.044], [0.033, 0.054], [0.022, 0.058], [0, 0.06]], T(x, y, z), { n: 32 });
  // Seul celui du pilote bouge : sur un Airbus, les deux manches ne sont pas reliés
  const poignee = () => { C.tuyau('noir', [[x, y + 0.05, z], [x, y + 0.09, z + 0.003], [x - g * 0.002, y + 0.13, z - 0.002], [x - g * 0.004, y + 0.168, z + 0.008], [x - g * 0.006, y + 0.198, z + 0.02], [x - g * 0.006, y + 0.222, z + 0.03]], (t) => { const k = [[0.017, 0.017], [0.02, 0.023], [0.021, 0.027], [0.02, 0.024], [0.023, 0.027], [0.02, 0.024]].map((q) => (t > 0.86 ? mul(q, Math.sqrt(Math.max(0.02, 1 - ((t - 0.86) / 0.14) ** 2))) : q)), i = Math.min(4, Math.floor(t * 5)); return mix(k[i], k[i + 1], t * 5 - i); }, { n: 34, seg: 20, haut: [0, 0, 1] });
  C.tour('rouge', [[0.007, 0], [0.007, 0.005], [0.005, 0.0065], [0, 0.0065]], T(x - g * 0.012, y + 0.212, z + 0.018, -38, 0, g * 14), { n: 16 }); C.bloc('noir', 0.014, 0.028, 0.012, T(x - g * 0.004, y + 0.185, z + 0.048, 14), { b: 0.004 }); C.bloc('mat', 0.052, 0.012, 0.06, T(x - g * 0.008, y + 0.085, z), { b: 0.005 }); };
  if (g > 0) C.bouge('manche', [x, y + 0.048, z], [{ q: 'roulis', r: [0, 0, 1, 19] }, { q: 'tangage', r: [1, 0, 0, -16] }], poignee); else poignee();
}
// Levier du train d'atterrissage : une petite roue au bout d'un bras. haut et bas : ses deux positions sur le panneau
function levierTrain(K, x, haut, bas, mat, l = 0.062, e = 1) {
  K.levier('levier train', 'train', x, haut, bas, l * 2.6, (m) => { K.C.bloc('gris', 0.011, 0.016, l + 0.02, m(0, l / 2 - 0.008), { b: 0.004 }); K.C.tour(mat, [[0, -0.011], [0.017, -0.011], [0.021, -0.006], [0.021, 0.006], [0.017, 0.011], [0, 0.011]].map((q) => q.map((v) => v * e)), m(0, l, 0, 0, 90), { n: 24 }); });
}
function manettes(C, z, { tete = 'noir', roues = true, boeing = false, quatre = false } = {}) { // manettes des gaz (deux, ou quatre pour le 747) et roues de compensation
  const y = -0.865, sec = (r, n = 18, a0 = -10, a1 = 190) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n) * RAD; return [r * Math.cos(a), r * Math.sin(a) * 0.8]; });
  const dq = quatre ? 0.0125 : 0.0225, lp = quatre ? 0.55 : 1;
  for (const x of quatre ? [-0.07, -0.035, 0, 0.035, 0.07] : [-0.048, 0, 0.048]) { const S = sec(0.105), R = [-dq, dq].map((d) => S.map(([a, b]) => [x + d, y - 0.02 + b, z + a])); C.nappe('plaque', R, { vers: [x, y + 2, z], fin: 0.06, dur: 60 }); for (const d of [-dq, dq]) C.faces('plaque', [...S.map(([a, b]) => [x + d, y - 0.02 + b, z + a]), [x + d, y - 0.02, z]], S.slice(1).map((_, i) => [i, i + 1, S.length]), { vers: [x + d * 99, y, z] }); }
  // Ralenti : manettes vers l'arrière ; pleine poussée : vers l'avant. Inverseurs : l'Airbus tire encore les manettes en arrière, le Boeing lève les petits leviers posés devant
  C.bouge('gaz', [0, y - 0.02, z], [{ q: 'gaz', r: [1, 0, 0, 60], base: 0.72 }, ...(boeing ? [] : [{ q: 'inverse', r: [1, 0, 0, -20] }])], () => { for (const x of quatre ? [-0.0525, -0.0175, 0.0175, 0.0525] : [-0.024, 0.024]) { const a = 62 * RAD, d = [0, Math.sin(a), Math.cos(a)], p = (k, o = 0) => [x + o, y - 0.02 + d[1] * k, z + d[2] * k]; C.tuyau('alu', [p(0.05), p(0.155)], [0.009, 0.0035], { n: 4, seg: 10, haut: [1, 0, 0] });
    C.tuyau(tete, [p(0.168, -0.028 * lp), p(0.171, -0.016 * lp), p(0.172, 0), p(0.171, 0.016 * lp), p(0.168, 0.028 * lp)], (t) => [0.0155 - 0.006 * Math.abs(t * 2 - 1) ** 3, 0.0135 - 0.004 * Math.abs(t * 2 - 1) ** 3], { n: 18, seg: 18 }); C.tour('rouge', [[0.005, 0], [0.0045, 0.004], [0, 0.0045]], T(x + Math.sign(x) * 0.0275 * lp, y - 0.02 + d[1] * 0.168, z + d[2] * 0.168, 0, 0, -Math.sign(x) * 90), { n: 14 });
    const inverseur = () => C.tuyau('gris', [p(0.12, 0).map((v, i) => v + (i === 2 ? 0.02 : 0)), p(0.145, 0).map((v, i) => v + (i === 2 ? 0.035 : 0)), p(0.15, 0).map((v, i) => v + (i === 2 ? 0.05 : 0))], [0.012, 0.004], { n: 8, seg: 10, haut: [1, 0, 0] });
    if (boeing) C.bouge('inverseurs', p(0.12).map((v, i) => v + (i === 2 ? 0.012 : 0)), [{ q: 'inverse', r: [1, 0, 0, -75] }], inverseur); else inverseur(); } });
  // Roues du compensateur : elles tournent toutes seules quand il se règle
  if (roues) C.bouge('roues', [0, y - 0.03, z], [{ q: 'trim', r: [1, 0, 0, -1500] }], () => { for (const g of [1, -1]) { const x = g * (boeing ? 0.112 : 0.083), r = boeing ? 0.13 : 0.118, pr = [[r * 0.82, -0.011], [r * 0.97, -0.011], [r, -0.007], [r, 0.007], [r * 0.97, 0.011], [r * 0.82, 0.011]]; C.tour('noir', pr, T(x, y - 0.03, z, 0, 0, 90), { n: 48 }); C.tour('mat', [[r * 0.82, 0.009 * g], [0, 0.006 * g]], T(x, y - 0.03, z, 0, 0, 90), { n: 48 }); for (const a of [20, 80, 140, 200]) C.bloc('blanc', 0.0232, 0.012, 0.004, prod(T(x, y - 0.03, z, a - 90), T(0, 0, r)), { b: 0.0008 }); if (boeing) C.bloc('noir', 0.03, 0.014, 0.04, prod(T(x + g * 0.012, y - 0.03, z, -30), T(0, 0, r * 0.9)), { b: 0.005 }); } });
}
function casque(C, g) { // casque audio accroché près de la vitre arrière
  const o = [g * 1.27, 0.02, -0.7], p = (a, b, c) => [o[0] + a, o[1] + b, o[2] + c]; C.tuyau('noir', Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI; return p(0, 0.075 * Math.sin(a) + 0.02, 0.075 * Math.cos(a)); }), [0.011, 0.004], { n: 30, seg: 10, haut: [1, 0, 0] });
  for (const s of [1, -1]) { C.coussin('noir', 0.07, 0.085, 0.03, T(o[0], o[1] - 0.01, o[2] + s * 0.082), { p: 2.6 }); C.coussin('caoutchouc', 0.064, 0.078, 0.026, T(o[0], o[1] - 0.01, o[2] + s * 0.062), { p: 2.6 }); } C.tuyau('noir', [p(0, -0.03, 0.09), p(-g * 0.03, -0.07, 0.07), p(-g * 0.05, -0.08, 0.03)], 0.002, { n: 12, seg: 6 }); C.boule('mat', 0.009, T(...p(-g * 0.05, -0.08, 0.026)));
  C.tuyau('noir', [p(0, -0.05, -0.08), p(0.01 * g, -0.2, -0.05), p(0, -0.36, -0.02), p(-g * 0.03, -0.55, 0.0)], 0.003, { n: 18, seg: 6 }); C.tour('gris', [[0.006, 0], [0.006, 0.05], [0.009, 0.052], [0, 0.056]], T(o[0] + g * 0.045, o[1] + 0.098, o[2], 0, 0, g * 90), { n: 10 });
}
function compas(C, [x, y, z]) { // compas magnétique sur le montant central
  C.bloc('noir', 0.07, 0.058, 0.05, T(x, y, z - 0.028), { b: 0.01 }); C.bloc('mat', 0.02, 0.05, 0.02, T(x, y + 0.05, z - 0.01), { b: 0.004 }); C.ecrans.push({ quoi: 'compas', m: base([x, y + 0.004, z - 0.0536], [-1, 0, 0], [0, 1, 0], [0, 0, -1]), l: 0.052, h: 0.03 });
}
function essuieGlaces(C, v) { // balai posé en bas du pare-brise, côté extérieur
  for (const q of [v, v.miroir()]) { const p = (a, b, h) => q.pt([lerp(q.q[0][0], q.q[1][0], a), 0], h).map((c, i) => c + q.w[i] * b * -q.s * -1); const s = Math.sign(dot(q.w, [0, 1, 0])), P = (a, b) => add(q.pt([lerp(q.q[0][0], q.q[1][0], a), 0], -0.055), mul(q.w, s * b)); void p;
    C.tuyau('alu', [P(0.24, -0.012), P(0.62, -0.006)], [0.004, 0.003], { n: 3, seg: 8 }); C.tuyau('caoutchouc', [add(P(0.24, -0.006), mul(q.n, 0.006)), add(P(0.62, 0), mul(q.n, 0.006))], [0.0022, 0.003], { n: 3, seg: 8 }); C.tuyau('mat', [P(0.02, -0.06), P(0.22, -0.03), P(0.43, -0.007)], [0.007, 0.004], { n: 8, seg: 8 }); }
}
function fondPoste(C, z) { // cloison du fond : porte, disjoncteurs, extincteur
  C.faces('mur', [[1.6, -1.25, z], [-1.6, -1.25, z], [-1.6, 0.4, z], [-0.9, 0.85, z], [0.9, 0.85, z], [1.6, 0.4, z]], [[0, 1, 2, 5], [5, 2, 3, 4]], { fin: 0.08, vers: [0, 0, 0] });
  C.bloc('mur', 0.62, 1.78, 0.03, T(0, -0.29, z + 0.016), { b: 0.01, fin: 0.07 }); C.bloc('mat', 0.5, 0.012, 0.01, T(0, 0.35, z + 0.034), { b: 0.003 }); C.tour('alu', [[0.014, 0], [0.014, 0.02], [0.02, 0.022], [0.02, 0.04], [0, 0.044]], T(-0.25, -0.25, z + 0.03, 90), { n: 18 }); C.tour('chrome', [[0.008, 0], [0.008, 0.004], [0, 0.005]], T(0, 0.12, z + 0.032, 90), { n: 14 });
  deuxCotes((g) => { const P = new Panneau(C, g > 0 ? 'disjG' : 'disjD', [g * 0.78, 0.05, z + 0.02], [1, 0, 0], [0, 1, 0], 0.5, 0.66, { fond: '#474e55', fin: 0.06 }); for (let j = 0; j < 12; j++) { P.ligne(-0.23, 0.3 - j * 0.052, 0.23, 0.3 - j * 0.052, '#2f3841', 0.0012); for (let i = 0; i < 16; i++) { P.rond(-0.218 + i * 0.029, 0.278 - j * 0.052, 0.0062, '#0d0e0f'); P.rond(-0.218 + i * 0.029, 0.278 - j * 0.052, 0.0036, '#c7ccd0'); P.rect(-0.218 + i * 0.029, 0.266 - j * 0.052, 0.018, 0.0024, '#a9b2ba'); } } });
  C.tour('rouge', [[0.001, 0], [0.05, 0.005], [0.055, 0.02], [0.055, 0.3], [0.04, 0.34], [0.016, 0.35], [0.016, 0.38], [0, 0.38]], T(-0.46, -1.1, z + 0.09), { n: 28, fin: 0.05 }); C.bloc('noir', 0.03, 0.03, 0.1, T(-0.46, -0.71, z + 0.1), { b: 0.006 });
}

// Plafonnier Boeing : interrupteurs à levier, protections rouges et noires, manomètres
function plafonnierBoeing(C, o, u, v, l, h, fond) {
  const P = new Panneau(C, 'plafond', o, u, v, l, h, { fond, fin: 0.03, ep: 0.02 }), w = l / 4;
  const bloc = (x, y, bl, bh, nom) => { P.bord(x, y, bl - 0.003, bh - 0.003, '#24282c', 0.0012); P.bord(x, y, bl - 0.0052, bh - 0.0052, '#7b838a', 0.0004); for (const a of [-1, 1]) for (const b of [-1, 1]) P.vis(x + a * (bl / 2 - 0.0065), y + b * (bh / 2 - 0.0065)); if (nom) P.txt(x, y + bh / 2 - 0.0095, 0.0052, nom); };
  const lev = (x, y, n, o) => P.bascule(x, y, { nom: n, l: 0.016, ...o }), jauge = (x, y, r, n) => { C.tour('noir', [[r * 1.12, 0], [r * 1.12, 0.004], [r, 0.005], [r * 0.97, 0.001], [0, 0.001]], P.a(x, y, 0, 90), { n: 26 }); P.rond(x, y, r, '#08090a'); P.face(x, y, r * 1.35, r * 1.35, 0.0012); for (let i = 0; i < 11; i++) { const a = (-130 + i * 26) * RAD; P.ligne(x + Math.sin(a) * r * 0.55, y + Math.cos(a) * r * 0.55, x + Math.sin(a) * r * 0.66, y + Math.cos(a) * r * 0.66, '#dfe4e8', 0.0007); } P.ligne(x, y, x - r * 0.42, y - r * 0.4, '#f4f4ee', 0.0012); P.txt(x, y + r * 0.25, 0.0036, n); };
  const av = (x, y, t, c = '#5c4a22') => P.voyant(x, y, 0.021, 0.0095, t, c), R = (x, y, noms, pas, f) => noms.forEach((n, i) => f(x + (i - (noms.length - 1) / 2) * pas, y, n, i));
  const col = [
    [['FLT CONTROL', 0.12, (x, y) => { R(x, y + 0.014, ['A', 'B'], 0.05, (a, b, n) => lev(a, b, `FLT CONTROL ${n}`, { garde: 'rouge' })); R(x, y - 0.026, ['SPOILER A', 'SPOILER B', 'YAW DAMPER'], 0.042, (a, b, n) => lev(a, b, n)); R(x, y - 0.045, ['LOW', 'LOW', 'FEEL'], 0.042, (a, b, n) => av(a, b, n)); }], ['NAVIGATION   DISPLAYS', 0.1, (x, y) => { R(x, y, ['VHF NAV', 'IRS', 'FMC'], 0.044, (a, b, n) => P.barre(a, b + 0.004, 0.0095, { nom: n, h: 0.014 })); P.barre(x, y - 0.036, 0.0075, { nom: '' }); }], ['FUEL', 0.2, (x, y) => { jauge(x, y + 0.058, 0.021, 'FUEL TEMP'); P.ligne(x - 0.05, y + 0.02, x + 0.05, y + 0.02); P.ligne(x - 0.05, y + 0.02, x - 0.05, y - 0.075); P.ligne(x + 0.05, y + 0.02, x + 0.05, y - 0.075); P.barre(x, y + 0.02, 0.011, { nom: 'CROSS FEED', h: 0.015 }); R(x, y - 0.022, ['CTR L', 'CTR R'], 0.04, (a, b, n) => lev(a, b, n)); R(x, y - 0.066, ['AFT 1', 'FWD 1', 'FWD 2', 'AFT 2'], 0.033, (a, b, n) => lev(a, b, n)); R(x, y - 0.086, ['LOW PRESS', 'LOW PRESS', 'LOW PRESS', 'LOW PRESS'], 0.033, (a, b, n) => av(a, b, n)); }], ['', 0.06, (x, y) => R(x, y, ['LDG LT L', 'LDG LT R', 'RWY L', 'RWY R', 'TAXI'], 0.027, (a, b, n) => lev(a, b, n))]],
    [['DC   AC', 0.13, (x, y) => { P.creux(x, y + 0.034, 0.082, 0.02, '---  ---  ---', '#63e08a', 0.011); P.barre(x - 0.034, y - 0.008, 0.0105, { nom: 'DC VOLTS', h: 0.015 }); P.barre(x + 0.034, y - 0.008, 0.0105, { nom: 'AC VOLTS', h: 0.015 }); lev(x, y - 0.004, 'BAT', { garde: 'noir' }); R(x, y - 0.046, ['CAB/UTIL', 'IFE/SEAT'], 0.05, (a, b, n) => lev(a, b, n)); }], ['GRD POWER', 0.15, (x, y) => { R(x, y + 0.024, ['STBY PWR', 'GRD PWR'], 0.052, (a, b, n) => lev(a, b, n, { garde: n[0] === 'S' ? 'noir' : '' })); P.ligne(x - 0.052, y + 0.004, x + 0.052, y + 0.004); for (const q of [-0.052, 0, 0.052]) P.ligne(x + q, y + 0.004, x + q, y - 0.01); R(x, y - 0.034, ['GEN 1', 'APU GEN', 'APU GEN', 'GEN 2'], 0.032, (a, b, n) => lev(a, b, n)); R(x, y - 0.057, ['GEN OFF', 'SOURCE', 'SOURCE', 'GEN OFF'], 0.032, (a, b, n) => av(a, b, n, '#31506a')); }], ['ENG START', 0.12, (x, y) => { P.barre(x - 0.04, y, 0.0125, { nom: 'GRD  OFF  CONT', h: 0.018 }); P.barre(x + 0.04, y, 0.0125, { nom: 'GRD  OFF  CONT', h: 0.018 }); lev(x, y + 0.008, 'IGNITION'); P.txt(x - 0.04, y + 0.022, 0.006, '1').txt(x + 0.04, y + 0.022, 0.006, '2'); }], ['', 0.08, (x, y) => R(x, y, ['APU', 'LOGO', 'POSITION', 'ANTI COL', 'WING', 'WHEEL'], 0.0235, (a, b, n) => lev(a, b, n))]],
    [['EQUIP COOLING', 0.085, (x, y) => R(x, y - 0.004, ['SUPPLY', 'EXHAUST'], 0.05, (a, b, n) => lev(a, b, n))], ['EMER EXIT LIGHTS', 0.085, (x, y) => { lev(x - 0.035, y - 0.004, 'ARMED', { garde: 'noir' }); R(x + 0.03, y - 0.004, ['NO SMOKE', 'BELTS'], 0.032, (a, b, n) => lev(a, b, n)); }], ['WINDOW HEAT', 0.12, (x, y) => { R(x, y + 0.016, ['L SIDE', 'L FWD', 'R FWD', 'R SIDE'], 0.031, (a, b, n) => lev(a, b, n)); R(x, y - 0.006, ['ON', 'ON', 'ON', 'ON'], 0.031, (a, b, n) => av(a, b, n, '#3b7a50')); R(x, y - 0.038, ['PROBE A', 'PROBE B'], 0.055, (a, b, n) => lev(a, b, n)); }], ['WING / ENG ANTI-ICE', 0.1, (x, y) => { R(x, y - 0.006, ['WING', 'ENG 1', 'ENG 2'], 0.042, (a, b, n) => lev(a, b, n)); R(x, y - 0.03, ['VALVE', 'COWL', 'COWL'], 0.042, (a, b, n) => av(a, b, n, '#31506a')); }], ['HYD PUMPS', 0.1, (x, y) => { R(x, y - 0.004, ['ENG 1', 'ELEC 2', 'ELEC 1', 'ENG 2'], 0.032, (a, b, n) => lev(a, b, n)); R(x, y - 0.029, ['LOW PRESS', 'OVERHEAT', 'OVERHEAT', 'LOW PRESS'], 0.032, (a, b, n) => av(a, b, n)); }]],
    [['AIR TEMP', 0.12, (x, y) => { jauge(x - 0.03, y, 0.021, 'CABIN'); P.barre(x + 0.034, y - 0.002, 0.0115, { nom: 'SUPPLY DUCT', h: 0.015 }); }], ['DUCT PRESS', 0.2, (x, y) => { jauge(x, y + 0.054, 0.023, 'PSI'); P.ligne(x - 0.05, y + 0.012, x + 0.05, y + 0.012); R(x, y - 0.006, ['PACK L', 'ISOLATION', 'PACK R'], 0.044, (a, b, n) => lev(a, b, n)); R(x, y - 0.026, ['TRIP', 'TRIP'], 0.06, (a, b, n) => av(a, b, n)); P.ligne(x - 0.05, y - 0.04, x + 0.05, y - 0.04); R(x, y - 0.07, ['BLEED 1', 'APU', 'BLEED 2'], 0.044, (a, b, n) => lev(a, b, n)); }], ['CABIN PRESS', 0.16, (x, y) => { P.creux(x - 0.026, y + 0.042, 0.05, 0.016, '-----', '#f1f1ea', 0.011); P.creux(x - 0.026, y + 0.008, 0.05, 0.016, '-----', '#f1f1ea', 0.011); P.txt(x - 0.026, y + 0.055, 0.0036, 'FLT ALT').txt(x - 0.026, y + 0.021, 0.0036, 'LAND ALT'); P.mol(x + 0.04, y + 0.04, 0.0095, 0.016, { cran: 16 }); P.mol(x + 0.04, y + 0.006, 0.0095, 0.016, { cran: 16 }); P.barre(x + 0.036, y - 0.044, 0.0115, { nom: 'AUTO  ALTN  MAN', h: 0.015 }); lev(x - 0.03, y - 0.044, 'VALVE'); }]],
  ];
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * w; let y = -h / 2 + 0.006; for (const [nom, bh, f] of col[i].slice().reverse()) { bloc(x, y + bh / 2, w, bh, nom); f(x, y + bh / 2); y += bh; } while (y < h / 2 - 0.03) { const bh = Math.min(0.13, h / 2 - y - 0.004); bloc(x, y + bh / 2, w, bh, ''); if (bh > 0.06) { (i % 2 ? jauge : (a, b) => P.grille(a, b, 0.09, 0.07, '#15181b'))(x, y + bh / 2, 0.024, ['FLAPS', 'IRS', 'OXYGEN', 'ALT'][i]); } y += bh; } }
  return P;
}
function volant(C, x, y, z) { // manche en forme de volant, sur sa colonne
  const p = (a, b, c = 0) => [x + a, y + b, z + c];
  // Tirer ou pousser penche la colonne ; tourner le volant incline l'avion. « vibre » : la colonne tremble avant le décrochage. Les deux postes sont reliés
  C.bouge('colonnes', [0, -1.16, z + 0.12], [{ q: 'tangage', r: [1, 0, 0, -9.5] }, { q: 'vibre', r: [1, 0, 0, 0.5] }], () => {
  C.tuyau('colonne', [p(0, -0.02, 0.03), p(0, -0.12, 0.075), p(0, -0.4, 0.1), p(0, -0.72, 0.12)], (t) => (t < 0.12 ? 0.032 : 0.034), { n: 20, seg: 22 });
  C.bouge(x > 0 ? 'volantG' : 'volantD', [x, y, z], [{ q: 'roulis', r: [0, Math.cos(78 * RAD), Math.sin(78 * RAD), 70] }], () => {
  C.tour('noir', [[0.04, -0.03], [0.044, -0.02], [0.044, 0.03], [0, 0.03]], T(x, y, z, 78), { n: 26 });
  for (const g of [1, -1]) { C.tuyau('noir', [p(0, -0.012), p(g * 0.05, -0.026), p(g * 0.105, -0.024, -0.004), p(g * 0.148, 0.004, -0.01), p(g * 0.163, 0.05, -0.016), p(g * 0.156, 0.1, -0.022), p(g * 0.146, 0.135, -0.026)], (t) => { const k = t < 0.45 ? [0.0135, 0.0185] : [0.0165, 0.0195]; return t > 0.95 ? mul(k, Math.sqrt(Math.max(0.03, 1 - ((t - 0.95) / 0.05) ** 2))) : k; }, { n: 56, seg: 18, haut: [0, 0, 1] });
    C.bloc('noir', 0.042, 0.032, 0.034, T(x + g * 0.142, y + 0.142, z - 0.026, -10, 0, g * -8), { b: 0.008 }); C.bloc('gris', 0.011, 0.018, 0.008, T(x + g * 0.142, y + 0.146, z - 0.046, -10), { b: 0.003 }); C.tour('rouge', [[0.0055, 0], [0.005, 0.005], [0, 0.0055]], T(x + g * 0.16, y + 0.118, z - 0.034, 0, 0, -g * 90), { n: 14 }); }
  const K = new Panneau(C, x > 0 ? 'volantG' : 'volantD', p(0, 0.028, -0.046), [-1, 0, 0], [0, 1, 0.32], 0.082, 0.13, { fond: '#2b2e31', vis: false, encre: '#e8e6dc', mat: 'noir' }); C.tuyau('alu', [p(-0.03, 0.094, -0.028), p(0.03, 0.094, -0.028)], 0.005, { n: 3 });
  K.txt(0, 0.054, 0.0062, 'TRANSPONDER'); K.ligne(-0.034, 0.048, 0.034, 0.048); ['NORMAL TAKEOFF', 'FLAPS ...... SET', 'TRIM ...... SET', 'FLT CTL .. CHECK', 'CABIN .... READY', '', 'LANDING', 'SPEEDBRAKE  ARM', 'GEAR ....... DOWN', 'FLAPS ....... SET'].forEach((t, i) => K.txt(-0.036, 0.04 - i * 0.0095, 0.0044, t, '#e8e6dc', 'g'));
  }); });
  C.tour('caoutchouc', [[0.11, 0], [0.1, 0.02], [0.085, 0.03], [0.07, 0.06], [0.05, 0.07], [0.04, 0.1]], T(x, -1.2, z + 0.12), { n: 28 });
}
// =====================================================================
// Boeing 737 et autres avions à volant
// =====================================================================
TOUT.boeing = () => posteBoeing(false);
TOUT.jumbo = () => posteBoeing(true); // Boeing 747 : vitres larges et basses, deux petites vitres inclinées de chaque côté, quatre moteurs
function posteBoeing(jumbo) {
  const GRIS = jumbo ? '#75675b' : '#70737a', C = new Cabine(jumbo ? 'jumbo' : 'boeing', { yeux: [0.53, 0, 0], ciel: { haut: [0.7, 0.81, 1.0], bord: [1.0, 1.0, 1.0], sol: [0.36, 0.36, 0.35] }, matieres: { ...COMMUNES,
    mur: M(jumbo ? '#b7ab98' : '#aeaba2', 0.75), cadre: M(jumbo ? '#8f8373' : '#626d77', 0.55), plaque: M(jumbo ? '#6d6054' : '#6a6d74', 0.6), tableau: M(jumbo ? '#64574c' : '#5f6268', 0.65), casquette: M(jumbo ? '#1f1b18' : '#161719', 0.96), bouton: M('#cfcfc9', 0.45), console: M(jumbo ? '#86796a' : '#7f8280', 0.68), tissu: M('#5a4a3c', 0.6), laine: M('#a3a6ab', 1.0), coqueSiege: M('#6d7370', 0.55), bas: M(jumbo ? '#2c2825' : '#292a2c', 0.85), pareSoleil: M('#33443d', 0.12), housse: M('#6f7b88', 0.8), colonne: M(jumbo ? '#3d342e' : '#59636d', 0.45) } });
  C.ecrans = [];
  const V = (jumbo ? [[[0.05, -0.29, 1.06], [1.0, -0.25, 0.8], [0.93, 0.25, 0.46], [0.046, 0.285, 0.68]], [[1.115, -0.28, 0.655], [1.335, -0.315, 0.13], [1.19, 0.245, 0.215], [1.08, 0.25, 0.42]], [[1.375, -0.32, 0.02], [1.45, -0.34, -0.43], [1.265, 0.235, -0.3], [1.22, 0.24, 0.1]]] : [[[0.052, -0.28, 1.06], [0.93, -0.27, 0.77], [0.85, 0.33, 0.37], [0.047, 0.345, 0.62]], [[1.035, -0.28, 0.64], [1.29, -0.35, 0.02], [1.12, 0.31, -0.04], [0.945, 0.335, 0.28]], [[1.335, -0.3, -0.11], [1.4, -0.05, -0.5], [1.265, 0.25, -0.5], [1.165, 0.3, -0.17]]]).map((v) => new Vitre(v, { r: 0.045 }));
  const { B } = coque(C, V, { cadre: 'cadre', marge: 0.05, plaf: [[0, 0.42, 0.46], [0.42, 0.45, 0.4], [0.62, 0.58, 0.0], [0.7, 0.66, -0.4], [0.7, 0.68, -1.3]], rive: [[0.98, -0.62, 0.72], [1.26, -0.64, 0.0], [1.34, -0.62, -0.4], [1.34, -0.62, -1.3]], fond: -1.3, montant: 0.03, levre: 0.012, joint: 0.006, vis: 0.11 });
  postes(C, B, { lip: 0.59, fond: -1.3, bout: 0.98, teinte: GRIS });
  const face = (x, l, nom, o = {}) => new Panneau(C, nom, [x, -0.252, 0.576], [-1, 0, 0], [0, 1, 0.12], l, 0.074, { fond: GRIS, ep: 0.014, ...o });
  // --- Panneau du pilote automatique (MCP)
  const F = face(0, 0.43, 'mcp'); const X = { crsG: -0.185, vit: -0.105, cap: -0.028, alt: 0.048, vs: 0.112, crsD: 0.19 };
  for (const [k, l] of [['vit', 0.046], ['cap', 0.036], ['alt', 0.05], ['vs', 0.05]]) { F.rect(X[k], 0.02, l, 0.0165, '#070504', 0.001); F.pose(`mcp-${k}`, X[k], 0.02, l - 0.002, 0.014); } for (const k of ['crsG', 'crsD']) F.creux(X[k], 0.02, 0.032, 0.0145, '---', '#ffb35a', 0.011);
  for (const [k, t] of [['crsG', 'COURSE'], ['vit', 'GND SPEED'], ['cap', 'HEADING'], ['alt', 'ALTITUDE'], ['vs', 'VERT SPEED'], ['crsD', 'COURSE']]) F.txt(X[k], 0.0318, 0.0036, t); for (const k of ['crsG', 'vit', 'cap', 'alt', 'crsD']) F.mol(X[k], -0.005, k === 'cap' ? 0.0105 : 0.0085, 0.017, { cran: 22 }); C.tour('bouton', [[0.017, -0.0035], [0.0175, 0], [0.017, 0.0035]], F.a(X.vs, -0.006, 0.004, 0, 0, 90), { n: 30, cran: [26, 0.001] });
  [['N1', -0.152, -0.026], ['SPEED', -0.126, -0.026], ['LVL CHG', -0.08, -0.026], ['VNAV', -0.068, 0.003], ['HDG SEL', -0.028, -0.028], ['LNAV', 0.005, 0.014], ['VOR LOC', 0.005, -0.003], ['APP', 0.005, -0.02], ['ALT HLD', 0.048, -0.028], ['V/S', 0.084, -0.028], ['CMD A', 0.142, 0.012], ['CMD B', 0.16, 0.012], ['CWS A', 0.142, -0.008], ['CWS B', 0.16, -0.008]].forEach(([t, a, b]) => F.pous(a, b, 0.0145, 0.0115, { t, t2: '' }));
  F.pose('feu:auto|▬||#5dff8a', -0.126, -0.0287, 0.009, 0.003, 0.0043).pose('feu:aide|▬||#5dff8a', 0.142, 0.0093, 0.009, 0.003, 0.0043); F.bascule(-0.152, 0.006, { nom: 'A/T ARM' }); F.bascule(-0.205, -0.022, { nom: 'F/D' }); F.bascule(0.206, -0.022, { nom: 'F/D' }); C.bloc('noir', 0.036, 0.009, 0.012, F.a(0.151, -0.028, 0.006), { b: 0.002 }); F.txt(0.151, -0.0185, 0.0032, 'DISENGAGE');
  for (const g of [1, -1]) {
    const s = -g, E = face(g * 0.282, 0.128, g > 0 ? 'efisG' : 'efisD'); E.mol(s * 0.042, 0.02, 0.0092, 0.016, { cran: 18 }); E.mol(-s * 0.042, 0.02, 0.0092, 0.016, { cran: 18 }); E.txt(s * 0.042, 0.033, 0.0034, g > 0 ? 'MINS' : 'BARO').txt(-s * 0.042, 0.033, 0.0034, g > 0 ? 'BARO' : 'MINS'); E.pous(-0.009, 0.02, 0.0125, 0.0105, { t: 'FPV' }); E.pous(0.009, 0.02, 0.0125, 0.0105, { t: 'MTRS' }); E.barre(-0.022, -0.004, 0.009, { angle: 30 }); E.barre(0.022, -0.004, 0.009, { angle: -30 }); E.txt(-0.022, 0.0085, 0.0032, 'APP VOR MAP PLN').txt(0.022, 0.0085, 0.0032, '10 20 40 80'); for (const q of [-0.052, 0.052]) { E.bascule(q, -0.008, {}); E.txt(q, 0.003, 0.0032, 'VOR / ADF'); } ['WXR', 'STA', 'WPT', 'ARPT', 'DATA', 'POS', 'TERR'].forEach((t, i) => E.pous((i - 3) * 0.0172, -0.0275, 0.014, 0.0098, { t }));
    const K = face(g * 0.452, 0.205, g > 0 ? 'alarmeG' : 'alarmeD'); K.pous(-s * 0.072, 0, 0.032, 0.026); K.pose('feu:feu|FIRE|WARN|#ff3a26', -s * 0.072, 0, 0.0296, 0.0236, 0.0043); K.pous(-s * 0.034, 0, 0.032, 0.026); K.pose('feu:attention|MASTER|CAUTION|#ffb02e', -s * 0.034, 0, 0.0296, 0.0236, 0.0043); (g > 0 ? [['FLT CONT', 'IRS', 'FUEL'], ['ELEC', 'APU', 'OVHT/DET']] : [['ANTI-ICE', 'HYD', 'DOORS'], ['ENG', 'OVERHEAD', 'AIR COND']]).forEach((r, j) => r.forEach((t, i) => K.voyant(s * (0.012 + i * 0.03), j ? -0.007 : 0.007, 0.027, 0.012, t, '#4a3d20')));
  }
  // --- Tableau de bord
  const zP = (y) => 0.755 + (y + 0.3) * 0.2, pan = (nom, x, y, l, h, o = {}) => new Panneau(C, nom, [x, y, zP(y) - 0.005], [-1, 0, 0], [0, 1, 0.2], l, h, { fond: GRIS, ...o });
  for (const g of [1, -1]) {
    const K = pan(g > 0 ? 'tabG' : 'tabD', g * 0.5, -0.455, 0.64, 0.275), s = -g; K.ecran('pfdB', s * 0.085, -0.018, 0.19, 0.19, { cadre: 0.013, coins: 0.008 }); K.ecran('ndB', -s * 0.137, -0.018, 0.19, 0.19, { cadre: 0.013, coins: 0.008 });
    K.ecran('horloge', s * 0.252, 0.03, 0.074, 0.074, { cadre: 0.006, coins: 0.04, vis: false }); K.txt(s * 0.252, 0.077, 0.004, 'CLOCK'); K.bord(s * 0.252, -0.075, 0.088, 0.09); K.mol(s * 0.252 - 0.022, -0.058, 0.009, 0.014, { nom: 'MAIN PANEL DUs' }); K.mol(s * 0.252 + 0.022, -0.058, 0.009, 0.014, { nom: 'CTR PANEL' }); K.mol(s * 0.252 - 0.022, -0.096, 0.009, 0.014, { nom: 'BACKGROUND' }); K.mol(s * 0.252 + 0.022, -0.096, 0.009, 0.014, { nom: 'AFDS FLOOD' });
    K.bord(-s * 0.03, 0.117, 0.4, 0.034); [['A/P', '#6d2b28'], ['A/T', '#6d5222'], ['FMC', '#6d5222']].forEach(([t, c], i) => K.voyant(s * 0.12 - s * i * 0.028, 0.117, 0.024, 0.014, t, c)); K.bascule(s * 0.028, 0.114, {}); K.txt(s * 0.028, 0.129, 0.0034, 'TEST'); K.mol(-s * 0.04, 0.117, 0.008, 0.013, { angle: 20 }); K.mol(-s * 0.11, 0.117, 0.008, 0.013, { angle: -20 }); K.txt(-s * 0.04, 0.1315, 0.0034, 'MAIN PANEL DUs').txt(-s * 0.11, 0.1315, 0.0034, 'LOWER DU'); K.voyant(-s * 0.19, 0.117, 0.04, 0.013, '', ''); K.pose('feu:pente|BELOW G/S||#ffb02e', -s * 0.19, 0.117, 0.039, 0.0125);
  }
  const K = pan('centre', 0, -0.455, 0.345, 0.275); K.ecran('ewd', 0.012, -0.018, 0.19, 0.19, { cadre: 0.013, coins: 0.008 });
  K.ecran('isisB', -0.1335, 0.045, 0.062, 0.062, { cadre: 0.007, coins: 0.006 }); K.ecran('rmi', -0.1335, -0.055, 0.066, 0.066, { cadre: 0.006, coins: 0.036, vis: false }); K.txt(-0.1335, 0.093, 0.004, 'STANDBY'); K.txt(-0.1335, -0.102, 0.004, 'HEADING');
  K.bord(0, 0.117, 0.2, 0.034); K.mol(-0.06, 0.117, 0.008, 0.013); K.mol(-0.025, 0.117, 0.008, 0.013); K.txt(-0.042, 0.1315, 0.0034, 'N1 SET     SPD REF'); ['AUTO BRAKE'].forEach((t) => K.txt(0.04, 0.1315, 0.0034, t)); K.barre(0.04, 0.115, 0.009, { angle: -60 }); K.voyant(0.078, 0.117, 0.034, 0.013, 'ANTISKID', '#6d5222');
  for (const [a, b] of [[0.1385, 0.078], [0.122, 0.052], [0.155, 0.052]]) { K.voyant(a, b, 0.024, 0.02, '', ''); K.pose('train', a, b, 0.023, 0.02); } K.txt(0.1385, 0.094, 0.004, 'LANDING GEAR'); K.rect(0.1385, -0.035, 0.022, 0.12, '#141618', 0.002); ['UP', 'OFF', 'DN'].forEach((t, i) => K.txt(0.158, 0.012 - i * 0.048, 0.0052, t)); levierTrain(K, 0.1385, 0.012, -0.08, 'gris', 0.064);
  // Rangée du dessous : calculateurs de vol de part et d'autre de l'écran du bas
  C.bloc('console', 0.47, 0.34, 0.27, T(0, -1.065, 0.495), { b: 0.01, fin: 0.06 }); C.bloc('console', 0.44, 0.34, 0.68, T(0, -1.065, 0.02), { b: 0.01, fin: 0.06 });
  const A = new Panneau(C, 'pedAv', [0, -0.745, 0.585], [-1, 0, 0], [0, 0.72, 0.7], 0.48, 0.27, { fond: GRIS, ep: 0.02 }); C.faces('console', [[0.24, -0.64, 0.69], [0.24, -0.85, 0.47], [0.24, -1.23, 0.47], [0.24, -1.23, 0.72]], [[0, 1, 2, 3]], { fin: 0.06, vers: [9, -1, 0.5], miroir: true });
  mcdu(A, -0.163, 0.008, 'mcdu'); mcdu(A, 0.163, 0.008, 'mcdu'); A.ecran('sd', 0, 0.03, 0.15, 0.15, { cadre: 0.012, coins: 0.006 }); A.bord(0, -0.095, 0.17, 0.06); ['EXEC', 'CAPT', 'F/O'].forEach((t, i) => A.pous(-0.045 + i * 0.045, -0.095, 0.02, 0.014, { t }));
  const R = new Panneau(C, 'pedAr', [0, -0.872, 0.05], [-1, 0, 0], [0, 0, 1], 0.44, 0.74, { fond: GRIS, ep: 0.02 }); manettes(C, 0.3, { boeing: true, tete: 'clair', quatre: jumbo });
  for (const [a, n, t] of [[-0.165, 'SPEED BRAKE', ['DOWN', 'ARMED', '50%', 'FLT DET', 'UP']], [0.165, 'FLAP', ['UP', '1', '2', '5', '10', '15', '25', '30', '40']]]) { R.bord(a, 0.22, 0.1, 0.27); R.txt(a, 0.345, 0.0046, n); R.rect(a, 0.215, 0.01, 0.22, '#121416', 0.004); t.forEach((q, i) => { const y = 0.315 - i * (0.2 / (t.length - 1)); R.txt(a + (a < 0 ? -0.026 : 0.024), y, 0.006, q); R.ligne(a - 0.014, y, a - 0.008, y); R.ligne(a + 0.008, y, a + 0.014, y); }); R.levier(a < 0 ? 'aerofreins' : 'volets', a < 0 ? 'aero' : 'volets', a, 0.315, 0.115, 0.3, (m) => { C.bloc('alu', 0.007, 0.014, 0.12, m(0, 0.04), { b: 0.002 }); C.bloc('clair', 0.034, 0.022, 0.022, m(0, 0.105), { b: 0.007 }); }, a < 0 ? {} : { crans: [0, 0.375, 0.875] }); }
  for (const a of [-0.035, 0.035]) { C.bloc('noir', 0.012, 0.018, 0.034, R.a(a, 0.075, 0.016), { b: 0.004 }); C.bloc('clair', 0.018, 0.018, 0.012, R.a(a, 0.075, 0.036), { b: 0.004 }); R.txt(a, 0.052, 0.0046, a < 0 ? 'IDLE / CUTOFF' : ''); }
  (jumbo ? ['1', '2', 'APU', '3', '4'] : ['1', 'APU', '2']).forEach((t, i, l) => { const a = (i - (l.length - 1) / 2) * 0.07; C.bloc('rouge', 0.03, 0.026, 0.028, R.a(a, 0.015, 0.014), { b: 0.004 }); C.bloc('rouge', 0.05, 0.012, 0.014, R.a(a, 0.015, 0.034), { b: 0.004 }); R.txt(a, -0.008, 0.0056, t); }); R.bord(0, 0.012, 0.43, 0.066);
  radio(R, -0.146, -0.065); radio(R, 0.146, -0.065); R.bord(0, -0.065, 0.14, 0.074); R.creux(0, -0.047, 0.06, 0.017, '----', '#ffb13c', 0.012); for (let i = 0; i < 8; i++) R.pous(-0.03 + (i % 4) * 0.02, -0.07 - Math.floor(i / 4) * 0.016, 0.0145, 0.0115, { t: String(i) }); audio(R, -0.146, -0.147); audio(R, 0.146, -0.147); R.bord(0, -0.147, 0.14, 0.084); R.mol(0, -0.147, 0.016, 0.02, { cran: 20, nom: 'RUDDER TRIM' }); R.bord(0, -0.24, 0.43, 0.095); R.mol(-0.15, -0.238, 0.009, 0.014, { nom: 'FLOOD' }); R.mol(-0.11, -0.238, 0.009, 0.014, { nom: 'PANEL' }); C.bloc('mat', 0.15, 0.06, 0.01, R.a(0.02, -0.24, 0.005), { b: 0.003 }); R.bascule(0.15, -0.24, { nom: 'STAB TRIM', garde: 'rouge' }); R.bord(0, -0.325, 0.43, 0.07); R.grille(0, -0.325, 0.3, 0.045);
  plafonnierBoeing(C, [0, 0.52, -0.02], [-1, 0, 0], [0, 0.22, -1], 0.66, 0.92, jumbo ? '#6d5f54' : '#66696f');
  deuxCotes((g) => {
    const x = g * 0.53; volant(C, x, -0.515, 0.425); pedalier(C, x);
    C.faces('console', [[g * 0.82, -0.63, 0.8], [g * 1.42, -0.63, 0.8], [g * 1.42, -0.63, -0.56], [g * 0.82, -0.63, -0.56]], [[0, 1, 2, 3]], { fin: 0.06, vers: [0, 3, 0] }); C.faces('console', [[g * 0.83, -0.63, 0.8], [g * 0.83, -0.63, -0.56], [g * 0.88, -1.2, -0.56], [g * 0.88, -1.2, 0.8]], [[0, 1, 2, 3]], { fin: 0.06, vers: [0, -0.8, 0] }); C.faces('console', [[g * 0.83, -0.63, -0.55], [g * 1.36, -0.63, -0.55], [g * 1.36, -1.2, -0.55], [g * 0.88, -1.2, -0.55]], [[0, 1, 2, 3]], { fin: 0.06, vers: [0, -0.8, -1.2] });
    if (g > 0) C.bouge('roueG', [0.965, -0.56, 0.5], [{ q: 'roue', r: [1, 0, 0, 70] }], () => { C.tuyau('noir', Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI * 1.1 + 0.9; return [0.965, -0.56 + 0.075 * Math.sin(a), 0.5 + 0.075 * Math.cos(a)]; }), 0.011, { n: 40 }); C.tour('noir', [[0.03, -0.02], [0.03, 0.02], [0, 0.025]], T(0.975, -0.56, 0.5, 0, 0, 90), { n: 20 }); }); // volant de direction au sol
    const Q = new Panneau(C, g > 0 ? 'consG' : 'consD', [g * 0.99, -0.628, 0.18], [-1, 0, 0], [0, 0, 1], 0.2, 0.34, { fond: jumbo ? '#7d7062' : '#74777a', ep: 0, fin: 0.04 }); Q.bord(0, 0.1, 0.17, 0.11); Q.mol(-0.05, 0.1, 0.0115, 0.016, { nom: 'FLOW' }); Q.rect(0.03, 0.12, 0.06, 0.014, '#b3261e', 0.001); Q.txt(0.03, 0.12, 0.0085, 'OXYGEN', '#fff'); Q.pous(0.03, 0.09, 0.016, 0.013, { t: 'TEST' }); Q.bord(0, -0.04, 0.17, 0.14); C.tour('mat', [[0.045, 0], [0.045, 0.01], [0.037, 0.012], [0.035, 0.002], [0, 0.002]], Q.a(0, -0.04, 0, 90), { n: 28 });
    C.tour('noir', [[0.034, 0], [0.034, 0.012], [0.026, 0.022], [0.012, 0.024], [0, 0.02]], vers([g * 1.125, -0.45, 0.36], [-g, 0.12, -0.35]), { n: 22 }); // bouche d'air
    C.bloc('papier', 0.15, 0.004, 0.21, T(g * 1.1, -0.622, -0.24, 0, 7 * g), { b: 0.0005 }); C.bloc('console', 0.07, 0.15, 0.26, T(g * 1.175, -0.56, 0.06, 0, g * 20), { b: 0.012, fin: 0.05 }); C.bloc('papier', 0.03, 0.05, 0.21, T(g * 1.175, -0.485, 0.06, 0, g * 20), { b: 0.002 });
    if (!jumbo) { // vitre coulissante et sa poignée : sur le 747, les vitres ne s'ouvrent pas
    const p = V[1], q = g > 0 ? p : p.miroir(), pt = (i, t, d, h) => mix(q.angle(i, d, h), q.angle((i + 1) % 4, d, h), t); C.tuyau('gris', [pt(0, 0.03, 0.044, 0.02), pt(0, 0.97, 0.044, 0.02)], [0.01, 0.006], { n: 6, seg: 10 });
    const c = pt(1, 0.22, 0.03, 0.05), u = norm(sub(q.angle(2, 0), q.angle(1, 0))); C.bloc('noir', 0.024, 0.12, 0.024, base(c, norm(cross(u, q.n)), u, q.n), { b: 0.009 }); C.tour('rouge', [[0.008, 0], [0.008, 0.008], [0, 0.009]], prod(base(add(c, mul(u, 0.075)), norm(cross(u, q.n)), u, q.n), T(0, 0, 0, 90)), { n: 14 });
    }
    C.tuyau('noir', [[g * 0.42, 0.375, 0.51], [g * 0.42, 0.335, 0.475], [g * 0.56, 0.335, 0.46], [g * 0.56, 0.37, 0.48]], 0.008, { n: 22 }); // poignée au-dessus du pare-brise
    const VP = base([g * 0.6, 0.42, 0.22], [-1, 0, 0], norm([0, 0.28, -1]), norm([0, -1, -0.28])); C.plaque('pareSoleil', arrondi(0.34, 0.2, 0.03), 0.004, VP, { fin: 0.06 }); C.tuyau('noir', [...arrondi(0.344, 0.204, 0.03), arrondi(0.344, 0.204, 0.03)[0]].map(([a, b]) => app(VP, [a, b, 0.002])), 0.004, { lisse: false, seg: 6 });
    C.tour('mat', [[0.02, 0], [0.024, 0.03], [0.026, 0.06], [0.02, 0.062], [0.016, 0.04], [0, 0.04]], T(g * 0.84, 0.47, -0.1, 150, 0, g * 20), { n: 20 });
    siege(C, x, -0.74, -0.13, { laine: 'laine', releve: -g }); casque(C, g);
  });
  compas(C, [0, 0.3, 0.6]); essuieGlaces(C, V[0]); fondPoste(C, -1.3);
  return { C, regard: [0, -15], champ: 62, bornes: [125, -66, 62] };
};

// Ce qu'on voit dehors. Aile : xs = [x, y, bord d'attaque z, corde] de l'emplanture au saumon
function aile(C, mat, xs, ep = 0.12) {
  const pos = (u) => { const q = u * (xs.length - 1), i = Math.min(xs.length - 2, Math.floor(q)); return mix4(xs[i], xs[i + 1], q - i); }, e = (x) => 5 * ep * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  C.surface(mat, (u, v) => { const [x, y, z, c] = pos(u), a = v * 2 * Math.PI, t = 0.5 * (1 + Math.cos(a)); return [x, y + c * (Math.sign(Math.sin(a)) * e(t) * (a < Math.PI ? 1 : 0.62) + 0.016 * Math.sin(Math.PI * t)), z - c * t]; }, 30, 36, { dur: 50, miroir: true });
}
const mix4 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
// Nez ou capot : anneaux [z, demi-largeur, y du haut, y du bas]
function nez(C, mat, A, p = 2.6) { const q = (v, e) => Math.sign(v) * Math.abs(v) ** e; C.surface(mat, (u, v) => { const k = u * (A.length - 1), i = Math.min(A.length - 2, Math.floor(k)), [z, l, h, b] = mix4(A[i], A[i + 1], k - i), a = v * 2 * Math.PI; return [l * q(Math.cos(a), 2 / p), (h + b) / 2 + ((h - b) / 2) * q(Math.sin(a), 2 / p), z]; }, 24, 40, { dur: 50 }); }

// Siège simple, une place : coussins, dossier, ceinture
function siegeSimple(C, x, y, z, { l = 0.44, dos = 0.56, tissu = 'tissu', incl = -10, tete = true } = {}) {
  C.coussin(tissu, l, 0.46, 0.13, T(x, y - 0.05, z + 0.22, 96), { p: 4.5 }); C.coussin(tissu, l, dos, 0.12, T(x, y + dos * 0.46, z - 0.05, incl), { p: 4.5 }); for (const g of [1, -1]) { C.coussin(tissu, 0.09, 0.42, 0.1, T(x + g * l * 0.46, y - 0.025, z + 0.22, 96), { p: 3.5 }); C.coussin(tissu, 0.09, dos * 0.9, 0.1, T(x + g * l * 0.46, y + dos * 0.46, z - 0.035, incl), { p: 3.5 }); }
  C.bloc('coqueSiege', l + 0.02, dos, 0.03, T(x, y + dos * 0.46, z - 0.12, incl), { b: 0.012, fin: 0.08 }); C.bloc('coqueSiege', l * 0.9, 0.2, 0.36, T(x, y - 0.2, z + 0.18), { b: 0.02, fin: 0.08 }); if (tete) { C.coussin(tissu, 0.25, 0.15, 0.08, T(x, y + dos + 0.07, z - 0.14, incl), { p: 4 }); for (const g of [1, -1]) C.tuyau('alu', [[x + g * 0.05, y + dos - 0.06, z - 0.12], [x + g * 0.05, y + dos + 0.02, z - 0.14]], 0.005, { n: 2, seg: 8 }); }
  for (const g of [1, -1]) C.tuyau('sangle', [[x + g * 0.03, y + 0.03, z + 0.12], [x + g * 0.12, y + 0.035, z + 0.1], [x + g * 0.22, y - 0.02, z + 0.02]], [0.022, 0.0015], { n: 10, seg: 8 }); C.bloc('alu', 0.05, 0.012, 0.04, T(x, y + 0.035, z + 0.12, 8), { b: 0.004 }); C.tuyau('sangle', [[x + 0.02, y + 0.035, z + 0.11], [x + 0.06, y + 0.2, z + 0.06 - 0.2 * Math.tan(-incl * RAD)], [x + 0.09, y + 0.42, z + 0.055 - 0.42 * Math.tan(-incl * RAD)], [x + 0.1, y + dos + 0.02, z + 0.02 - dos * Math.tan(-incl * RAD)], [x + 0.11, y + dos, z - 0.16 - dos * Math.tan(-incl * RAD)]], [0.022, 0.0015], { n: 18, seg: 8, haut: [0, 0, 1] });
}
// Casquette arrondie au-dessus d'un petit tableau. f : x → hauteur ; z0 : bord vers le pilote ; z1 : pare-brise
function casquette(C, L, f, z0, z1, { mat = 'casquette', bas = -0.03, n = 40, ep = 0.02 } = {}) {
  const R = []; for (let i = 0; i <= n; i++) { const x = lerp(L, -L, i / n), y = f(x), w = z1(x); R.push([[x, y - 0.015, w], [x, y, lerp(z0, w, 0.5)], [x, y + 0.002, z0 + 0.025], [x, y, z0 + 0.01], [x, y - 0.005, z0 + 0.002], [x, y - ep * 0.6, z0], [x, y - ep, z0 + 0.004], [x, y - ep - 0.002, z0 + 0.015], [x, y + bas, z0 + 0.06]]); }
  return C.nappe(mat, R, { dur: 55, fin: 0.05, vers: [0, 0.5, -0.4] });
}
// =====================================================================
// Petit avion à hélice (Cessna 172 et semblables)
// =====================================================================
TOUT.leger = () => {
  const N = '#4d5156', C = new Cabine('leger', { yeux: [0.255, 0, 0], ciel: { haut: [0.7, 0.81, 1.0], bord: [1.0, 1.0, 1.0], sol: [0.36, 0.36, 0.35] }, matieres: { ...COMMUNES, mur: M('#a9a397', 0.8), plaque: M('#4d5156', 0.65), casquette: M('#26272a', 0.85), bouton: M('#26282b', 0.5), console: M('#6d675d', 0.75), tissu: M('#4c4237', 0.6), coqueSiege: M('#3a3733', 0.7), bas: M('#2b2926', 0.9), porte: M('#8a8174', 0.8) } });
  C.ecrans = [];
  const V = [[[-0.5, -0.16, 0.74], [0.5, -0.16, 0.74], [0.44, 0.285, 0.33], [-0.44, 0.285, 0.33]], [[0.565, -0.2, 0.56], [0.59, -0.235, -0.26], [0.515, 0.265, -0.3], [0.49, 0.275, 0.17]], [[0.595, -0.215, -0.38], [0.585, -0.16, -0.98], [0.51, 0.22, -0.92], [0.518, 0.255, -0.42]]].map((v) => new Vitre(v, { r: 0.05 }));
  coque(C, V, { large: true, ourlet: 0, marge: 0.035, bosse: 0.008, prof: 0.018, joint: 0.007, levre: 0.006, vis: 0.12, plaf: [[0, 0.335, 0.24], [0.3, 0.335, 0.24], [0.4, 0.375, -0.1], [0.4, 0.38, -0.5], [0.4, 0.37, -1.25]], rive: [[0.545, -0.5, 0.58], [0.585, -0.52, -0.3], [0.58, -0.5, -0.6], [0.56, -0.5, -1.25]], fond: -1.25, sol: -1.0 });
  C.quad('sol', [0.65, -0.98, -1.25], [-0.65, -0.98, -1.25], [-0.65, -0.98, 1.0], [0.65, -0.98, 1.0], { fin: 0.08, vers: [0, 0, 0] }); C.faces('mur', [[0.8, -1, -1.25], [-0.8, -1, -1.25], [-0.8, 0.5, -1.25], [0.8, 0.5, -1.25]], [[0, 1, 2, 3]], { fin: 0.08, vers: [0, 0, 0] });
  const haut = (x) => -0.172 - 0.1 * (Math.abs(x) / 0.6) ** 10; casquette(C, 0.62, haut, 0.5, () => 0.76, { bas: -0.02 });
  // Tableau de bord découpé en arrondi, planches d'instruments posées dessus
  const zP = (y) => 0.545 + (y + 0.2) * 0.06, pan = (nom, x, y, l, h, o = {}) => new Panneau(C, nom, [x, y, zP(y) - 0.006], [-1, 0, 0], [0, 1, 0.06], l, h, { fond: N, ...o });
  C.nappe('plaque', [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => Array.from({ length: 33 }, (_, i) => { const x = lerp(0.62, -0.62, i / 32), y = lerp(haut(x) - 0.018, -0.66, t); return [x, y, zP(y)]; })), { fin: 0.05, vers: [0, 0, 0] }); C.nappe('bas', [[[0.62, -0.66, 0.52], [-0.62, -0.66, 0.52]], [[0.62, -0.67, 0.75], [-0.62, -0.67, 0.75]], [[0.62, -1, 0.95], [-0.62, -1, 0.95]]], { fin: 0.06, vers: [0, -0.8, 0] });
  const K = pan('tableau', 0.265, -0.355, 0.43, 0.295), r = 0.0385; [['anemo', -0.093, 0.083], ['horizon', 0, 0.083], ['alti', 0.093, 0.083], ['virage', -0.093, -0.014], ['gyro', 0, -0.014], ['vario', 0.093, -0.014]].forEach(([q, a, b]) => K.cadran(q, a - 0.012, b, r));
  K.cadran('fixe:FUEL|QTY|0|20|5', -0.178, 0.105, 0.024); K.cadran('fixe:OIL|TEMP|0|24|6', -0.178, 0.048, 0.024); K.cadran('fixe:OIL|PRESS|0|12|3', -0.178, -0.009, 0.024); K.cadran('fixe:VAC|AMPS|0|8|2', -0.178, -0.066, 0.024); K.cadran('vor', 0.18, 0.083, 0.0345); K.cadran('vor', 0.18, -0.008, 0.0345); K.cadran('fixe:RPM|x100|0|35|5', 0.081, -0.106, 0.034); K.cadran('horloge', -0.105, -0.106, 0.026);
  for (const [a, b] of [[-0.145, 0.04], [0.04, 0.04], [0.04, 0.128], [0.125, -0.05], [0.138, 0.044], [0.218, 0.04]]) K.mol(a, b, 0.0072, 0.016, { cran: 14, marque: false }); K.rect(-0.02, -0.095, 0.06, 0.026, '#dcdad2', 0.001); ['CATÉGORIE : AVION LÉGER', 'MANŒUVRES : VOL NORMAL'].forEach((t, i) => K.txt(-0.02, -0.09 - i * 0.009, 0.0036, t, '#1c1d1f')); K.voyant(0.0, 0.137, 0.05, 0.011, 'LOW FUEL', '#51301c');
  const S = pan('pile', -0.035, -0.375, 0.164, 0.335); audioPetit(S, 0, 0.145); S.ecran('ndB', -0.018, 0.074, 0.098, 0.07, { cadre: 0.007, ep: 0.005, vis: false, coins: 0.004 }); for (let i = 0; i < 4; i++) S.pous(0.06, 0.1 - i * 0.0165, 0.018, 0.0105, { t: ['CDI', 'OBS', 'MSG', 'FPL'][i] }); S.mol(0.064, 0.028, 0.0085, 0.016, { cran: 18 }); S.mol(-0.072, 0.028, 0.0075, 0.014, { cran: 16 }); S.bord(0, 0.073, 0.16, 0.104, '#15171a', 0.0012);
  for (const [i, n] of [[0, 'NAV / COM 2'], [1, 'ADF'], [2, 'TRANSPONDER']]) { const y = -0.006 - i * 0.047; S.bord(0, y, 0.16, 0.045, '#15171a', 0.0012); S.creux(-0.036, y + 0.004, 0.05, 0.017, i === 2 ? '----' : '---.--', '#ff7a2e', 0.012); S.creux(0.022, y + 0.004, 0.05, 0.017, i === 2 ? 'ALT' : '---.--', '#ff7a2e', 0.012); S.txt(-0.005, y - 0.0145, 0.0038, n); S.mol(0.066, y, 0.0078, 0.014, { cran: 16 }); } S.grille(0, -0.145, 0.12, 0.024, '#15171a');
  const D = pan('droite', -0.335, -0.355, 0.4, 0.295); D.ecran('ewd', -0.06, 0.03, 0.17, 0.17, { cadre: 0.014, coins: 0.01 }); D.txt(0.14, 0.125, 0.0048, 'CIRCUIT BREAKERS'); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const a = 0.095 + i * 0.03, b = 0.098 - j * 0.032; C.tour('noir', [[0.0058, 0], [0.0058, 0.004], [0.0042, 0.006], [0.0042, 0.009], [0, 0.0092]], D.a(a, b, 0, 90), { n: 12 }); D.txt(a, b - 0.0115, 0.0034, [['NAV', 'COM', 'XPDR', 'GPS'], ['LAND', 'NAV LT', 'BCN', 'STROBE'], ['FLAP', 'PITOT', 'INST', 'TURN'], ['FUEL', 'ALT', 'BAT', 'CABIN']][j][i]); } D.bord(-0.005, -0.112, 0.36, 0.05); D.txt(-0.005, -0.112, 0.0072, 'RADAR AVIONS');
  // Rangée du bas : clé, interrupteurs, gaz, mélange, volets
  const I = pan('bas', 0, -0.583, 1.04, 0.13, { ep: 0.004 }); C.tour('alu', [[0.014, 0], [0.014, 0.004], [0.01, 0.006], [0.01, 0.012], [0, 0.012]], I.a(-0.44, 0.02, 0, 90), { n: 20 }); C.bloc('alu', 0.003, 0.012, 0.03, I.a(-0.44, 0.02, 0.022), { b: 0.001 }); I.txt(-0.44, 0.044, 0.0042, 'OFF  R  L  BOTH  START'); ['MASTER', 'PUMP', 'BCN', 'LAND', 'TAXI', 'NAV', 'STROBE', 'PITOT', 'AVN 1', 'AVN 2'].forEach((t, i) => { const a = -0.375 + i * 0.026 + (i > 1 ? 0.008 : 0); C.bloc(i < 1 ? 'rouge' : 'noir', 0.0155, 0.03, 0.012, I.a(a, 0.02, 0.004, i % 3 ? 8 : -8), { b: 0.003 }); I.txt(a, -0.0035, 0.0034, t); });
  for (const [a, m, n, l] of [[0.0, 'noir', 'THROTTLE', 0.07], [0.052, 'rouge', 'MIXTURE', 0.026], [-0.05, 'noir', 'CARB HEAT', 0.024]]) { C.tour('noir', [[0.013, 0], [0.013, 0.006], [0.008, 0.008], [0, 0.008]], I.a(a, 0.015, 0, 90), { n: 20 }); const tirette = () => C.tour('alu', [[0.005, 0], [0.005, l], [0, l]], I.a(a, 0.015, 0, 90), { n: 12 }).tour(m, [[0.009, l - 0.004], [0.0175, l], [0.0185, l + 0.008], [0.0165, l + 0.018], [0.011, l + 0.022], [0, l + 0.023]], I.a(a, 0.015, 0, 90), { n: 26, cran: m === 'rouge' ? [12, 0.0016] : null }); if (n[0] === 'T') C.bouge('gaz', I.pt(a, 0.015), [{ q: 'gaz', t: I.w.map((v) => -0.052 * v) }], tirette); else tirette(); I.txt(a, -0.014, 0.0042, n); }
  I.rect(0.14, 0.006, 0.013, 0.085, '#101113', 0.003); ['UP', '10°', '20°', 'FULL'].forEach((t, i) => I.txt(0.163, 0.04 - i * 0.023, 0.0048, t)); I.levier('volets', 'volets', 0.14, 0.04, -0.029, 0.09, (m) => { C.bloc('blanc', 0.036, 0.012, 0.018, m(0, 0.019), { b: 0.004 }); C.bloc('blanc', 0.008, 0.005, 0.016, m(0, 0.004), { b: 0.001 }); }, { crans: [0, 1 / 3, 1] }); I.txt(0.14, -0.047, 0.0042, 'WING FLAPS'); C.bloc('bas', 0.5, 0.012, 0.012, I.a(0.35, -0.02, 0.01), { b: 0.004 });
  // Console du milieu : compensateur et réservoirs
  C.bloc('console', 0.16, 0.4, 0.24, T(0, -0.84, 0.46), { b: 0.015, fin: 0.06 }); const Q = new Panneau(C, 'comp', [0, -0.7, 0.336], [-1, 0, 0], [0, 1, 0], 0.13, 0.11, { fond: '#34373a' }); C.bouge('roues', Q.pt(-0.03, -0.005, 0.004), [{ q: 'trim', r: [1, 0, 0, -700] }], () => C.tour('noir', [[0.04, -0.011], [0.05, -0.008], [0.05, 0.008], [0.04, 0.011]], Q.a(-0.03, -0.005, 0.004, 0, 0, 90), { n: 40, cran: [20, 0.002] }).tour('blanc', [[0.0503, -0.0015], [0.0506, 0], [0.0503, 0.0015]], Q.a(-0.03, -0.005, 0.004, 0, 0, 90), { n: 40 })); Q.txt(0.03, 0.035, 0.0048, 'NOSE DN').txt(0.03, -0.035, 0.0048, 'NOSE UP').txt(0.03, 0, 0.0042, 'TAKE-OFF'); C.tour('rouge', [[0.02, 0], [0.02, 0.008], [0, 0.01]], T(0, -0.975, 0.22), { n: 24 }); C.bloc('rouge', 0.018, 0.02, 0.08, T(0, -0.958, 0.24), { b: 0.006 });
  deuxCotes((g) => {
    const x = g * 0.255, y = -0.485, z = 0.345, p = (a, b, c = 0) => [x + a, y + b, z + c]; C.tour('noir', [[0.03, 0], [0.03, 0.006], [0.018, 0.012], [0, 0.012]], T(x, y - 0.005, 0.528, -90), { n: 24 });
    C.bouge(g > 0 ? 'volantG' : 'volantD', [x, y, z], [{ q: 'tangage', t: [0, 0, -0.075] }, { q: 'roulis', r: [0, 0, 1, 72] }], () => { C.tuyau('alu', [p(0, 0, 0.02), [x, y - 0.002, 0.66]], 0.0125, { n: 3 }); C.bloc('noir', 0.085, 0.062, 0.034, T(x, y, z, 4), { b: 0.013 }); C.tour('mat', [[0.018, 0], [0.018, 0.002], [0, 0.003]], T(x, y, z - 0.017, -86), { n: 24 });
    for (const s of [1, -1]) C.tuyau('noir', [p(s * 0.02, 0), p(s * 0.06, -0.012), p(s * 0.1, -0.008), p(s * 0.126, 0.022, -0.004), p(s * 0.132, 0.06, -0.01), p(s * 0.126, 0.1, -0.016), p(s * 0.116, 0.126, -0.018)], (t) => { const k = t < 0.5 ? [0.011, 0.0175] : [0.014, 0.0175]; return t > 0.95 ? mul(k, Math.sqrt(Math.max(0.04, 1 - ((t - 0.95) / 0.05) ** 2))) : k; }, { n: 44, seg: 16, haut: [0, 0, 1] }); C.bloc('rouge', 0.008, 0.012, 0.006, T(x + 0.12, y + 0.112, z - 0.036), { b: 0.002 }); });
    pedales(C, x, -0.82, 0.8, 0.085); siegeSimple(C, x, -0.6, -0.14, { l: 0.42, dos: 0.52 });
    // Porte : garniture, accoudoir, poignée, loquet de vitre
    C.bloc('porte', 0.024, 0.2, 0.7, T(g * 0.571, -0.39, 0.1, 0, g * -2.6), { b: 0.008, fin: 0.06 }); C.bloc('tissu', 0.06, 0.04, 0.34, T(g * 0.56, -0.43, -0.04), { b: 0.015, fin: 0.05 }); C.tuyau('chrome', [[g * 0.565, -0.35, 0.3], [g * 0.543, -0.352, 0.28], [g * 0.54, -0.354, 0.2], [g * 0.543, -0.356, 0.15], [g * 0.565, -0.357, 0.135]], [0.009, 0.005], { n: 14, seg: 10 }); C.bloc('mat', 0.012, 0.05, 0.06, T(g * 0.576, -0.35, 0.3), { b: 0.004 }); C.bloc('alu', 0.018, 0.04, 0.012, T(g * 0.577, -0.262, 0.14), { b: 0.003 }); C.bloc('porte', 0.05, 0.16, 0.36, T(g * 0.575, -0.66, 0.16), { b: 0.015, fin: 0.06 });
    const VP = base([g * 0.255, 0.31, 0.16], [-1, 0, 0], norm([0, 0.1, -1]), norm([0, -1, -0.1])); C.plaque('porte', arrondi(0.36, 0.15, 0.03), 0.012, VP, { fin: 0.06 }); C.tuyau('alu', [[g * 0.1, 0.3, 0.245], [g * 0.42, 0.3, 0.245]], 0.004, { n: 2, seg: 8 }); C.tour('noir', [[0.024, 0], [0.024, 0.012], [0.018, 0.02], [0.01, 0.02], [0.008, 0.01], [0, 0.01]], vers([g * 0.5, 0.31, 0.2], [-g * 0.5, -0.7, -0.5]), { n: 22 });
  });
  compas(C, [0, 0.235, 0.35]);
  // Dehors : aile haute et son hauban, capot, cône d'hélice
  aile(C, 'extBlanc', [[0.56, 0.4, 0.28, 1.63], [2.6, 0.46, 0.28, 1.63], [5.5, 0.55, 0.12, 1.12]]); nez(C, 'extCapot', [[0.86, 0.5, -0.225, -0.95], [1.3, 0.47, -0.25, -0.95], [1.75, 0.42, -0.3, -0.92], [1.93, 0.36, -0.34, -0.85], [1.97, 0.28, -0.4, -0.75]], 3.4); C.tour('extCapot', [[0.15, 0], [0.14, 0.08], [0.1, 0.18], [0.04, 0.25], [0, 0.265]], T(0, -0.52, 1.97, 90), { n: 30 });
  deuxCotes((g) => { C.tuyau('extBlanc', [[g * 0.62, -0.95, 0.0], [g * 2.55, 0.43, -0.32]], [0.018, 0.055], { n: 6, seg: 16, haut: [0, 0, 1] }); });
  return { C, regard: [0, -14], champ: 64, bornes: [125, -66, 55], lum: 1.7, helice: { c: [0, -0.52, 2.1], n: [0, 0, 1], r: 0.95, pales: 2, tours: 38 } };
};
function audioPetit(P, x, y) { P.bord(x, y, 0.16, 0.034, '#15171a', 0.0012); ['COM1', 'COM2', 'NAV1', 'NAV2', 'MKR', 'SPKR'].forEach((t, i) => P.pous(x - 0.044 + i * 0.0185, y, 0.0155, 0.0135, { t, t2: i === 0 ? '•' : '', c2: '#5dff8a' })); P.mol(x - 0.068, y, 0.007, 0.013, { cran: 14 }); P.mol(x + 0.07, y, 0.006, 0.013, { cran: 14 }); }

// =====================================================================
// Hélicoptère léger (Écureuil et semblables) : le pilote est à droite
// =====================================================================
TOUT.helico = () => {
  const N = '#2b2d30', C = new Cabine('helico', { yeux: [-0.37, 0, 0], ciel: { haut: [0.7, 0.81, 1.0], bord: [1.0, 1.0, 1.0], sol: [0.36, 0.36, 0.35] }, matieres: { ...COMMUNES, mur: M('#63676c', 0.75), cadre: M('#3a3d41', 0.6), plaque: M('#2b2d30', 0.65), casquette: M('#1b1c1e', 0.9), bouton: M('#2a2c2f', 0.5), console: M('#3a3d41', 0.7), tissu: M('#4a4d52', 0.95), coqueSiege: M('#6a6e72', 0.6), bas: M('#5d6165', 0.8) } });
  C.ecrans = [];
  const V = [[[0.026, -0.44, 1.02], [0.64, -0.42, 0.76], [0.555, 0.4, 0.24], [0.024, 0.43, 0.42]], [[0.715, -0.46, 0.62], [0.82, -0.44, -0.3], [0.69, 0.37, -0.34], [0.615, 0.385, 0.12]], [[0.845, -0.42, -0.42], [0.83, -0.38, -1.06], [0.7, 0.33, -1.0], [0.705, 0.36, -0.46]]].map((v) => new Vitre(v, { r: 0.07 })), menton = { v: new Vitre([[0.17, -0.93, 0.74], [0.5, -0.92, 0.65], [0.585, -0.55, 0.78], [0.13, -0.56, 0.98]], { r: 0.06 }), r: [[0, -1.0, 0.82], [0.64, -0.99, 0.6]] };
  coque(C, V, { cadre: 'cadre', menton, marge: 0.035, prof: 0.016, joint: 0.008, levre: 0.007, vis: 0.1, montant: 0.016, plaf: [[0, 0.46, 0.3], [0.36, 0.45, 0.2], [0.5, 0.48, -0.1], [0.5, 0.48, -0.5], [0.5, 0.46, -1.3]], rive: [[0.7, -0.72, 0.64], [0.82, -0.72, -0.3], [0.83, -0.7, -0.6], [0.8, -0.7, -1.3]], fond: -1.3, sol: -1.04 });
  C.quad('sol', [0.9, -1.02, -1.3], [-0.9, -1.02, -1.3], [-0.9, -1.02, 0.85], [0.9, -1.02, 0.85], { fin: 0.08, vers: [0, 0, 0] }); C.faces('mur', [[1, -1.1, -1.3], [-1, -1.1, -1.3], [-1, 0.6, -1.3], [1, 0.6, -1.3]], [[0, 1, 2, 3]], { fin: 0.09, vers: [0, 0, 0] });
  // Tableau au milieu, sous sa casquette arrondie
  const W = 0.35, haut = (x) => -0.225 - 0.16 * Math.max(0, (Math.abs(x) - 0.27) / 0.09) ** 2.6; casquette(C, W + 0.012, haut, 0.56, () => 0.78, { bas: -0.018, ep: 0.024 });
  const bord = [...Array.from({ length: 25 }, (_, i) => { const x = lerp(-W, W, i / 24); return [x, haut(x) - 0.012]; })], dos = (z) => [...bord.map(([x, y]) => [x, y, z]), [W, -0.66, z], [-W, -0.66, z]]; C.nappe('plaque', [dos(0.6), dos(0.78)], { ferme: true, fin: 0.06, vers: [9, 0, 0.7] }); C.faces('plaque', [...dos(0.79), [0, -0.45, 0.79]], Array.from({ length: 27 }, (_, i) => [i, (i + 1) % 27, 27]), { vers: [0, 0, 9], fin: 0.08 });
  C.faces('plaque', [...dos(0.606), [0, -0.45, 0.606]], Array.from({ length: 27 }, (_, i) => [i, (i + 1) % 27, 27]), { vers: [0, 0, 0], fin: 0.04 });
  const K = new Panneau(C, 'tableau', [0, -0.473, 0.598], [-1, 0, 0], [0, 1, 0], 0.66, 0.37, { fond: N }), r = 0.0375;
  [['anemo', 0.115, 0.115], ['horizon', 0.205, 0.115], ['alti', 0.205, 0.018], ['vario', 0.115, 0.018], ['gyro', 0.205, -0.082], ['virage', 0.115, -0.082]].forEach(([q, a, b]) => K.cadran(q, a + 0.012, b - 0.005, r)); K.cadran('fixe:NR / N2|x10|0|45|5', 0.293, 0.028, 0.029); K.cadran('horloge', 0.293, -0.05, 0.026); K.cadran('fixe:FUEL|%|0|100|20', 0.293, -0.118, 0.026);
  K.ecran('ndB', -0.0, 0.08, 0.135, 0.135, { cadre: 0.011, coins: 0.006 }); K.ecran('sd', -0.0, -0.082, 0.135, 0.135, { cadre: 0.011, coins: 0.006 }); K.ecran('ewd', -0.185, 0.045, 0.17, 0.17, { cadre: 0.013, coins: 0.008 }); K.bord(-0.2, -0.095, 0.2, 0.1); ['GEN', 'BATT', 'ENG P', 'HYD', 'FUEL', 'ENG FIRE', 'MGB', 'PITOT', 'DOOR', 'CHIP'].forEach((t, i) => K.voyant(-0.268 + (i % 5) * 0.034, -0.073 - Math.floor(i / 5) * 0.02, 0.031, 0.015, t, i === 5 ? '#6b2420' : '#5b4520')); for (let i = 0; i < 5; i++) K.pous(-0.268 + i * 0.034, -0.123, 0.02, 0.016, { t: ['AVION', 'STROBE', 'NAV', 'LDG LT', 'HORN'][i] });
  // Console entre les sièges
  C.bloc('console', 0.24, 0.36, 0.3, T(0, -0.84, 0.46), { b: 0.015, fin: 0.06 }); C.bloc('console', 0.24, 0.26, 0.7, T(0, -0.9, 0.02), { b: 0.015, fin: 0.06 }); const A = new Panneau(C, 'pedAv', [0, -0.712, 0.43], [-1, 0, 0], [0, 0.62, 0.8], 0.17, 0.27, { fond: N, ep: 0.02 }); radio(A, 0, 0.085, 0.16); radio(A, 0, 0.006, 0.16); audioPetit(A, 0, -0.055); for (let i = 0; i < 10; i++) A.pous(-0.066 + (i % 5) * 0.033, -0.092 - Math.floor(i / 5) * 0.022, 0.024, 0.015, { t: ['BATT', 'GENE', 'PUMP', 'HEAT', 'HYD', 'ACCU', 'TEST', 'WIPER', 'P.HEAT', 'CUT OFF'][i] });
  deuxCotes((g) => {
    const x = g * 0.37, p = (a, b, c) => [x + a, b, c]; C.tuyau('mat', [p(0, -1.02, 0.2), p(0, -0.9, 0.24), p(0, -0.72, 0.27), p(0, -0.58, 0.22), p(0, -0.5, 0.185)], 0.0125, { n: 26 }); C.tour('caoutchouc', [[0.055, 0], [0.045, 0.02], [0.03, 0.04], [0.016, 0.07]], T(x, -1.02, 0.2), { n: 22 }); C.tuyau('noir', [p(0, -0.52, 0.194), p(0, -0.47, 0.18), p(0, -0.43, 0.176), p(0, -0.39, 0.184), p(0, -0.36, 0.2)], (t) => { const k = 0.019 + 0.004 * Math.sin(t * 7); return t > 0.88 ? k * Math.sqrt(Math.max(0.03, 1 - ((t - 0.88) / 0.12) ** 2)) : k; }, { n: 30, seg: 18, haut: [0, 0, 1] }); C.tour('rouge', [[0.006, 0], [0.005, 0.004], [0, 0.0045]], vers([x - 0.01, -0.378, 0.172], [-0.1, 0.4, -1]), { n: 12 }); C.bloc('gris', 0.012, 0.012, 0.008, T(x + 0.01, -0.376, 0.17), { b: 0.003 });
    C.tuyau('noir', [[x + 0.26, -0.93, -0.2], [x + 0.255, -0.78, 0.02], [x + 0.25, -0.67, 0.17]], 0.0135, { n: 8 }); C.tuyau('caoutchouc', [[x + 0.252, -0.7, 0.13], [x + 0.248, -0.6, 0.27]], 0.0185, { n: 4, seg: 16 }); C.bloc('noir', 0.05, 0.034, 0.05, T(x + 0.247, -0.585, 0.29, -35), { b: 0.01 }); // pas collectif
    pedales(C, x, -0.88, 0.62, 0.08); siegeSimple(C, x, -0.62, -0.14, { l: 0.42, dos: 0.64 });
    C.tuyau('alu', [[g * 0.74, -0.52, 0.2], [g * 0.715, -0.53, 0.18], [g * 0.71, -0.54, 0.02], [g * 0.735, -0.55, 0]], 0.008, { n: 16 }); C.bloc('console', 0.05, 0.14, 0.4, T(g * 0.78, -0.74, 0.1), { b: 0.015, fin: 0.06 });
  });
  // Plafond : panneau et manettes de secours
  const P = new Panneau(C, 'plafond', [0, 0.43, 0.06], [-1, 0, 0], [0, 0.06, -1], 0.26, 0.32, { fond: '#34373b', ep: 0.02 }); for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = -0.1 + i * 0.04, b = -0.02 + j * 0.04; C.tour('noir', [[0.0062, 0], [0.0062, 0.005], [0.0042, 0.007], [0.0042, 0.011], [0, 0.0112]], P.a(a, b, 0, 90), { n: 12 }); P.txt(a, b - 0.012, 0.0036, ['NAV', 'COM', 'ICS', 'LTS', 'PUMP', 'HEAT', 'FAN', 'XPDR', 'GPS', 'GOV'][(i * 3 + j * 5) % 10]); } for (const [a, m, t] of [[-0.085, 'jaune', 'ROTOR BRAKE'], [-0.03, 'rouge', 'FUEL SHUT-OFF'], [0.03, 'jaune', 'FUEL FLOW'], [0.085, 'rouge', 'FIRE EXT']]) { C.bloc('mat', 0.012, 0.09, 0.014, P.a(a, -0.1, 0.02, -14), { b: 0.004 }); C.bloc(m, 0.022, 0.05, 0.024, P.a(a, -0.135, 0.032, -14), { b: 0.008 }); P.txt(a, -0.066, 0.0038, t); }
  compas(C, [0, 0.33, 0.475]); casque(C, 0.62);
  return { C, regard: [6, -14], champ: 66, bornes: [125, -74, 60], helice: { c: [0, 1.5, -1.2], n: [0, 1, 0], r: 5.35, pales: 3, tours: 6.5 } };
};

// ---------------------------------------------------------------------
// Baignoire d'un monoplace sous verrière : flancs, rebords, plancher
// ---------------------------------------------------------------------
const largeurs = (pts) => (z) => { const i = Math.max(1, pts.findIndex((p) => p[0] <= z)), [a, b] = [pts[i - 1], pts[i]]; return lerp(a[1], b[1], clamp((z - a[0]) / (b[0] - a[0]), 0, 1)); };
function baignoire(C, L, { y = -0.2, bas = -1.0, z0 = 1.05, z1 = -1.1, rebord = 0.07, flanc = 'flanc', rail = 'rail' }) {
  const Z = Array.from({ length: 37 }, (_, i) => lerp(z0, z1, i / 36)), prof = [[0, 0], [0.004, 0.012], [0.018, 0.018], [rebord * 0.7, 0.014], [rebord, 0.0], [rebord + 0.05, -0.05], [rebord + 0.09, -0.16]];
  C.nappe(rail, Z.map((z) => prof.map(([a, b]) => [L(z) + a, y + b, z])), { fin: 0.06, vers: [0, 2, 0], miroir: true, dur: 50 }); C.nappe(flanc, Z.map((z) => [0, 0.3, 0.6, 1].map((t) => [L(z) - 0.03 * t * t + 0.001, lerp(y, bas, t), z])), { fin: 0.07, vers: [0, -0.5, -0.3], miroir: true });
  C.quad('sol', [0.6, bas, z1], [-0.6, bas, z1], [-0.6, bas, z0], [0.6, bas, z0], { fin: 0.08, vers: [0, 0, 0] });
  for (const z of [z0, z1]) C.faces(flanc, [[L(z) + 0.1, bas, z], [-L(z) - 0.1, bas, z], [-L(z) - 0.1, y, z], [L(z) + 0.1, y, z]], [[0, 1, 2, 3]], { fin: 0.08, vers: [0, -0.5, 0] });
}
function arceau(C, z, l, h, y, pente, r, mat = 'noir') { C.tuyau(mat, Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI; return [l * Math.cos(a) * (1 + 0.04 * Math.sin(a) ** 2), y + h * Math.sin(a) ** 0.82, z - pente * Math.sin(a)]; }), r, { n: 72, seg: 14, haut: [0, 0, 1] }); }
function bulle(C, l, h, y, z0, z1) { C.surface('bulle', (u, v) => { const z = lerp(z0, z1, u), k = Math.sqrt(Math.max(0, 1 - (z / (z > 0 ? z0 : z1 * 1.4)) ** 2)) ** 0.8, a = v * Math.PI; return [l * k * Math.cos(a), y + h * k * Math.sin(a) ** 0.85, z]; }, 28, 24, { dur: 80 }); }
// =====================================================================
// Avion de chasse ou d'entraînement : écrans, viseur tête haute, manche à droite et gaz à gauche
// =====================================================================
TOUT.chasse = () => {
  const N = '#35393e', C = new Cabine('chasse', { yeux: [0, 0, 0], ciel: { haut: [0.7, 0.81, 1.0], bord: [1.0, 1.0, 1.0], sol: [0.36, 0.36, 0.35] }, matieres: { ...COMMUNES, flanc: M('#4b5157', 0.7), rail: M('#5d646b', 0.5), plaque: M('#33373c', 0.6), casquette: M('#1c1d1f', 0.92), bouton: M('#26282b', 0.5), console: M('#2b2e32', 0.7), tissu: M('#5c6049', 0.95), coqueSiege: M('#3a3e42', 0.6), bas: M('#1d1f22', 0.9), bulle: M('#ffffff', 0.05, 0, { vide: true }), sangle: M('#6d7358', 0.9), raye: M('#d9b01c', 0.6) } });
  C.ecrans = []; C.ouvert = 1; const L = largeurs([[1.05, 0.2], [0.75, 0.31], [0.45, 0.4], [0.1, 0.43], [-0.5, 0.42], [-1.1, 0.36]]);
  baignoire(C, L, { y: -0.2 }); arceau(C, 0.56, 0.42, 0.52, -0.2, 0.2, 0.016, 'rail'); bulle(C, 0.46, 0.62, -0.19, 1.15, -1.3);
  // Casquette en deux pans inclinés
  const haut = (x) => -0.185 - 0.1 * Math.max(0, (Math.abs(x) - 0.17) / 0.17) ** 1.5, W = 0.35; casquette(C, W, haut, 0.505, (x) => 0.86 - 0.5 * Math.max(0, Math.abs(x) - 0.12), { bas: -0.02, ep: 0.022 });
  C.nappe('plaque', [0, 0.25, 0.5, 0.75, 1].map((t) => Array.from({ length: 33 }, (_, i) => { const x = lerp(W, -W, i / 32), y = lerp(haut(x) - 0.018, -0.56, t); return [x, y, 0.545 + (y + 0.2) * 0.14]; })), { fin: 0.022, vers: [0, 0, 0] });
  const zP = (y) => 0.54 + (y + 0.2) * 0.14, pan = (nom, x, y, l, h, o = {}) => new Panneau(C, nom, [x, y, zP(y) - 0.003], [-1, 0, 0], [0, 1, 0.14], l, h, { fond: N, ...o });
  const mfd = (P, q, x, y, t) => { P.ecran(q, x, y, t, t, { cadre: 0.02, ep: 0.012, vis: false, coins: 0.008 }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { C.bloc('gris', 0.009, 0.009, 0.003, P.a(x + (i - 2) * t * 0.19, y + s * (t / 2 + 0.0105), 0.0125), { b: 0.001 }); C.bloc('gris', 0.009, 0.009, 0.003, P.a(x + s * (t / 2 + 0.0105), y + (i - 2) * t * 0.19, 0.0125), { b: 0.001 }); } };
  for (const g of [1, -1]) { const K = pan(g > 0 ? 'tabG' : 'tabD', g * 0.222, -0.4, 0.215, 0.235), s = -g; mfd(K, g > 0 ? 'pfdC' : 'ndB', -s * 0.018, 0.01, 0.145); if (g > 0) { K.txt(-0.093, 0.1, 0.0044, 'TRAIN').rect(-0.093, 0.083, 0.021, 0.019, '#0b0c0d', 0.001).pose('train', -0.093, 0.083, 0.0195, 0.017); K.rect(-0.093, 0.02, 0.014, 0.085, '#0b0c0d', 0.003); levierTrain(K, -0.093, 0.045, -0.005, 'clair', 0.04, 0.72); } else for (let i = 0; i < 4; i++) K.mol(s * 0.092, 0.06 - i * 0.034, 0.0075, 0.013, { angle: i * 40 - 60 }); if (g < 0) K.txt(s * 0.092, 0.082, 0.0036, 'BRT'); for (let i = 0; i < 5; i++) K.bascule(-0.07 + i * 0.028 - s * 0.018, -0.103, { haut: i % 2 === 0 }); }
  const K = pan('centre', 0, -0.365, 0.205, 0.31); K.ecran('fcuC', 0, 0.132, 0.12, 0.02, { cadre: 0.006, ep: 0.005, vis: false, coins: 0.003 }); '1 2 3 4 5 6 7 8 9 M 0 E'.split(' ').forEach((t, i) => K.pous(-0.036 + (i % 3) * 0.024, 0.098 - Math.floor(i / 3) * 0.02, 0.019, 0.0155, { t, fond: '#c9ccca', c: '#17191b', mat: 'clair' })); ['COM1', 'COM2', 'IFF', 'LIST', 'A-A', 'A-G'].forEach((t, i) => K.pous(i < 3 ? -0.074 : 0.074, 0.1 - (i % 3) * 0.024, 0.024, 0.016, { t, fond: '#c9ccca', c: '#17191b', mat: 'clair' })); K.mol(-0.074, 0.028, 0.009, 0.014, { cran: 14 }); K.mol(0.074, 0.028, 0.009, 0.014, { cran: 14 }); K.cadran('anemo', -0.051, -0.032, 0.037); K.cadran('alti', 0.051, -0.032, 0.037); K.cadran('horizon', 0, -0.112, 0.037); K.cadran('vario', -0.076, -0.112, 0.022); K.cadran('horloge', 0.076, -0.112, 0.022);
  const B = new Panneau(C, 'pied', [0, -0.645, 0.46], [-1, 0, 0], [0, 1, 0.2], 0.2, 0.22, { fond: N, ep: 0.16 }); B.ecran('ewd', 0, 0.015, 0.155, 0.155, { cadre: 0.014, coins: 0.006 }); for (let i = 0; i < 4; i++) B.bascule(-0.06 + i * 0.04, -0.09, { haut: i % 2 === 1 }); C.nappe('bas', [[[0.4, -0.56, 0.5], [-0.4, -0.56, 0.5]], [[0.4, -0.6, 0.8], [-0.4, -0.6, 0.8]], [[0.4, -1, 1.0], [-0.4, -1, 1.0]]], { fin: 0.07, vers: [0, -0.8, 0] });
  // Viseur tête haute : projecteur, montants et verre
  C.bloc('noir', 0.19, 0.075, 0.2, T(0, -0.17, 0.63), { b: 0.015, fin: 0.05 }); C.tour('chrome', [[0.058, 0], [0.06, 0.004], [0.05, 0.004]], T(0, -0.134, 0.63), { n: 36 }); C.tour('mat', [[0.05, 0.003], [0, 0.003]], T(0, -0.134, 0.63), { n: 36 }); for (const g of [1, -1]) C.tuyau('noir', [[g * 0.098, -0.14, 0.6], [g * 0.1, -0.05, 0.605], [g * 0.095, 0.06, 0.64], [g * 0.085, 0.088, 0.65]], [0.005, 0.009], { n: 22, seg: 10 }); C.tuyau('noir', [[0.085, 0.088, 0.65], [0.04, 0.098, 0.654], [-0.04, 0.098, 0.654], [-0.085, 0.088, 0.65]], [0.004, 0.006], { n: 20, seg: 10 }); C.ecrans.push({ quoi: 'hud', m: base([0, -0.02, 0.628], [-1, 0, 0], norm([0, 1, 0.2]), norm(cross([-1, 0, 0], norm([0, 1, 0.2])))), l: 0.19, h: 0.22 });
  for (const g of [1, -1]) C.bloc('noir', 0.02, 0.07, 0.03, T(g * 0.15, -0.16, 0.56), { b: 0.004 });
  // Consoles latérales
  for (const g of [1, -1]) {
    C.bloc('console', 0.17, 0.5, 1.15, T(g * 0.325, -0.745, -0.1), { b: 0.01, fin: 0.07 }); const Q = new Panneau(C, g > 0 ? 'consG' : 'consD', [g * 0.325, -0.488, -0.06], [-1, 0, 0], [0, 0, 1], 0.155, 1.0, { fond: N, ep: 0.006 });
    const noms = g > 0 ? ['TEST', 'FLT CONTROL', 'TRIM', 'FUEL', 'IFF', 'EXT LIGHTING', 'EPU', 'ELEC', 'AUX COMM'] : ['SENSOR', 'HUD', 'INT LIGHTING', 'AIR COND', 'ZEROIZE', 'AVIONICS POWER', 'OXYGEN', 'ANTI-ICE', 'NUCLEAR']; noms[8] = 'RADIO';
    if (g > 0) Q.rect(0.01, 0.17, 0.018, 0.19, '#0a0b0c', 0.004).txt(0.05, 0.255, 0.0052, 'PC').txt(0.05, 0.17, 0.0052, 'GAZ').txt(0.05, 0.085, 0.0052, 'RALENTI');
    noms.forEach((n, i) => { const y = 0.45 - i * 0.111; Q.bord(0, y, 0.15, 0.106, '#14161a', 0.0012); Q.txt(g > 0 && (i === 2 || i === 3) ? -0.038 : 0, y + 0.044, 0.0056, n); for (let k = 0; k < 4; k++) { const a = -0.052 + k * 0.035, q = (i * 5 + k * 3 + (g > 0 ? 1 : 0)) % 4; if ((i === 3 || i === 2) && g > 0 && k > 1) continue; if (i === 2 && g < 0) continue; if (q === 0) Q.mol(a, y + 0.012, 0.0115, 0.016, { angle: k * 50 - 60 }); else if (q === 1) Q.bascule(a, y + 0.01, { haut: k % 2 === 0 }); else if (q === 2) Q.pous(a, y + 0.012, 0.018, 0.018, { t: ['ON', 'OFF', 'ARM', 'NORM'][k] }); else Q.barre(a, y + 0.012, 0.0115, { angle: k * 40 }); Q.txt(a, y - 0.011, 0.004, ['MAIN', 'AUX', 'TEST', 'RESET', 'AUTO', 'BIT', 'GAIN'][(i + k * 2) % 7]); Q.rond(a, y - 0.03, 0.005, '#14161a'); C.tour('bouton', [[0.0055, 0], [0.0055, 0.008], [0.004, 0.0095], [0, 0.0095]], Q.a(a, y - 0.03, 0, 90), { n: 14 }); } });
  }
  // Manette des gaz à gauche, manche à droite
  C.bouge('gaz', [0.315, -0.66, 0.11], [{ q: 'gaz', r: [1, 0, 0, 27], base: 0.6 }], () => { C.bloc('noir', 0.014, 0.15, 0.028, T(0.315, -0.462, 0.136, 10), { b: 0.004 }); C.tuyau('noir', [[0.36, -0.395, 0.14], [0.33, -0.385, 0.15], [0.3, -0.385, 0.152], [0.265, -0.395, 0.145]], (t) => [0.026 - 0.008 * Math.abs(t * 2 - 1) ** 3, 0.03 - 0.01 * Math.abs(t * 2 - 1) ** 3], { n: 22, seg: 18 }); for (const [a, b, m] of [[0.3, -0.36, 'gris'], [0.28, -0.362, 'rouge'], [0.325, -0.358, 'gris']]) C.tour(m, [[0.006, 0], [0.005, 0.006], [0, 0.007]], T(a, b, 0.145), { n: 12 }); });
  C.tour('caoutchouc', [[0.05, 0], [0.048, 0.015], [0.04, 0.018], [0.038, 0.034], [0.03, 0.038], [0.028, 0.052], [0.018, 0.058]], T(-0.33, -0.485, 0.2), { n: 28 }); C.bouge('manche', [-0.33, -0.432, 0.2], [{ q: 'roulis', r: [0, 0, 1, 15] }, { q: 'tangage', r: [1, 0, 0, -13] }], () => { C.tuyau('noir', [[-0.33, -0.44, 0.2], [-0.33, -0.4, 0.205], [-0.328, -0.36, 0.2], [-0.325, -0.325, 0.212], [-0.322, -0.29, 0.232], [-0.321, -0.272, 0.244]], (t) => { const k = [[0.016, 0.017], [0.019, 0.023], [0.021, 0.027], [0.02, 0.025], [0.025, 0.028], [0.022, 0.024]], i = Math.min(4, Math.floor(t * 5)), q = mix(k[i], k[i + 1], t * 5 - i); return t > 0.86 ? mul(q, Math.sqrt(Math.max(0.03, 1 - ((t - 0.86) / 0.14) ** 2))) : q; }, { n: 36, seg: 20, haut: [0, 0, 1] }); C.tour('rouge', [[0.007, 0], [0.006, 0.006], [0, 0.007]], vers([-0.312, -0.285, 0.215], [0.3, 0.6, -0.8]), { n: 14 }); C.tour('gris', [[0.007, 0], [0.008, 0.006], [0, 0.008]], vers([-0.33, -0.28, 0.212], [-0.1, 0.6, -0.8]), { n: 14 }); });
  // Siège éjectable
  siegeSimple(C, 0, -0.68, -0.16, { l: 0.36, dos: 0.6, incl: -24, tete: false }); C.bloc('coqueSiege', 0.3, 0.3, 0.16, T(0, 0.1, -0.5, -24), { b: 0.02, fin: 0.06 }); C.coussin('cuir', 0.22, 0.2, 0.08, T(0, 0.06, -0.39, -24), { p: 4 }); for (const g of [1, -1]) C.bloc('coqueSiege', 0.03, 0.9, 0.12, T(g * 0.19, -0.3, -0.34, -24), { b: 0.01, fin: 0.08 }); C.tuyau('raye', [[-0.035, -0.66, 0.22], [-0.03, -0.585, 0.2], [0, -0.565, 0.195], [0.03, -0.585, 0.2], [0.035, -0.66, 0.22]], 0.009, { n: 26 }); pedales(C, 0, -0.86, 0.78, 0.085);
  nez(C, 'extGris', [[0.95, 0.36, -0.22, -0.9], [1.6, 0.36, -0.27, -0.95], [2.6, 0.29, -0.4, -0.95], [3.6, 0.17, -0.55, -0.9], [4.3, 0.05, -0.68, -0.78]], 2.3); C.tuyau('extNoir', [[0, -0.73, 4.28], [0, -0.73, 5.0]], 0.018, { n: 3, seg: 8 });
  for (const g of [1, -1]) { C.bloc('noir', 0.1, 0.045, 0.012, T(g * 0.24, 0.2, 0.38, 12, g * -18), { b: 0.006 }); C.ecrans.push({ quoi: 'miroir', m: prod(T(g * 0.24, 0.2, 0.38, 12, g * -18), [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -0.0066]), l: 0.09, h: 0.036 }); } // rétroviseurs
  return { C, regard: [0, -13], champ: 64, bornes: [125, -66, 75] };
};
// =====================================================================
// Planeur : petit tableau, grande verrière, fil de laine pour voir si l'on vole bien droit
// =====================================================================
TOUT.planeur = () => {
  const N = '#2d2f32', C = new Cabine('planeur', { yeux: [0, 0, 0], ciel: { haut: [0.7, 0.81, 1.0], bord: [1.0, 1.0, 1.0], sol: [0.36, 0.36, 0.35] }, matieres: { ...COMMUNES, flanc: M('#8e8f8c', 0.85), rail: M('#26282a', 0.6), plaque: M('#2d2f32', 0.7), casquette: M('#1e1f21', 0.8), bouton: M('#26282b', 0.5), console: M('#8e8f8c', 0.8), tissu: M('#6a6660', 1.0), coqueSiege: M('#8e8f8c', 0.7), bas: M('#3a3b3d', 0.9), bulle: M('#ffffff', 0.05, 0, { vide: true }), bleu: M('#1d4fa3', 0.5) } });
  C.ecrans = []; C.ouvert = 1; const L = largeurs([[1.3, 0.16], [1.0, 0.24], [0.6, 0.3], [0.2, 0.325], [-0.4, 0.32], [-1.0, 0.26]]);
  baignoire(C, L, { y: -0.2, bas: -0.72, z0: 1.3, z1: -1.0, rebord: 0.045 }); bulle(C, 0.36, 0.5, -0.19, 1.4, -1.3); arceau(C, 0.74, 0.29, 0.34, -0.2, -0.03, 0.009, 'rail');
  const W = 0.25, haut = (x) => -0.2 - 0.15 * doux(0.13, 0.25, Math.abs(x)); casquette(C, W, haut, 0.56, () => 0.8, { bas: -0.02, ep: 0.024 });
  const bord = Array.from({ length: 25 }, (_, i) => { const x = lerp(-W, W, i / 24); return [x, haut(x) - 0.012]; }), F = [...bord, [W * 0.96, -0.5], [0.09, -0.55], [-0.09, -0.55], [-W * 0.96, -0.5]]; C.faces('plaque', [...F.map(([x, y]) => [x, y, 0.6]), [0, -0.38, 0.6]], F.map((_, i) => [i, (i + 1) % F.length, F.length]), { fin: 0.04, vers: [0, 0, 0] });
  const K = new Panneau(C, 'tableau', [0, -0.405, 0.594], [-1, 0, 0], [0, 1, 0], 0.36, 0.29, { fond: N, ep: 0.004 }); K.cadran('anemo', -0.115, 0.055, 0.04); K.cadran('vario', 0.115, 0.055, 0.04); K.cadran('alti', -0.115, -0.045, 0.04); K.cadran('gyro', 0.115, -0.045, 0.032); K.ecran('ndB', 0, 0.06, 0.12, 0.12, { cadre: 0.011, coins: 0.008 }); K.cadran('virage', 0, -0.055, 0.032); K.bord(0, -0.122, 0.2, 0.044); K.creux(-0.03, -0.12, 0.06, 0.018, '---.---', '#ff7a2e', 0.011); K.mol(0.04, -0.12, 0.008, 0.014, { cran: 16 }); K.mol(0.07, -0.12, 0.008, 0.014, { cran: 16 }); K.txt(0.055, -0.105, 0.0036, 'VOL   SQ'); for (const a of [-0.15, -0.12]) K.bascule(a, -0.122);
  C.bloc('plaque', 0.16, 0.3, 0.22, T(0, -0.68, 0.72), { b: 0.02, fin: 0.06 }); C.tour('jaune', [[0.004, 0], [0.004, 0.03], [0.014, 0.034], [0.016, 0.046], [0.01, 0.054], [0, 0.055]], K.a(-0.155, -0.005, 0, 90), { n: 20 }); K.txt(-0.155, 0.018, 0.0036, 'CÂBLE');
  // Petit écran portable sur son bras : la fiche du vol
  const E = new Panneau(C, 'tablette', [-0.2, -0.27, 0.5], [-0.93, 0, -0.36], [0, 1, 0.1], 0.135, 0.135, { fond: '#17181a', mat: 'noir', ep: 0.012, vis: false }); E.ecran('ewd', 0, 0, 0.118, 0.118, { cadre: 0.007, ep: 0.003, vis: false }); C.tuyau('noir', [[-0.2, -0.3, 0.51], [-0.215, -0.34, 0.55], [-0.21, -0.36, 0.6]], 0.008, { n: 10 });
  C.tuyau('mat', [[0, -0.72, 0.3], [0, -0.6, 0.31], [0, -0.52, 0.29]], 0.0125, { n: 12 }); C.tuyau('caoutchouc', [[0, -0.53, 0.293], [0, -0.48, 0.28], [0, -0.43, 0.276], [0, -0.395, 0.282]], (t) => { const k = 0.0185 + 0.0022 * Math.abs(Math.sin(t * 15)); return t > 0.9 ? k * Math.sqrt(Math.max(0.03, 1 - ((t - 0.9) / 0.1) ** 2)) : k; }, { n: 40, seg: 18, haut: [0, 0, 1] }); C.tour('rouge', [[0.008, 0], [0.007, 0.005], [0, 0.006]], T(0, -0.39, 0.276, -20), { n: 14 });
  C.tuyau('bleu', [[0.29, -0.4, 0.2], [0.27, -0.395, 0.24], [0.265, -0.39, 0.31], [0.285, -0.395, 0.35]], 0.011, { n: 18 }); C.tuyau('alu', [[0.3, -0.42, -0.2], [0.3, -0.42, 0.5]], 0.006, { n: 3 }); C.tour('vert', [[0.014, 0], [0.016, 0.01], [0.01, 0.02], [0, 0.021]], vers([0.3, -0.5, 0.1], [-1, 0, 0]), { n: 18 }); C.tour('noir', [[0.02, 0], [0.02, 0.01], [0.012, 0.018], [0, 0.016]], vers([-0.305, -0.3, 0.42], [1, 0.1, -0.3]), { n: 20 });
  siegeSimple(C, 0, -0.56, -0.1, { l: 0.44, dos: 0.66, incl: -34, tete: false }); C.coussin('tissu', 0.24, 0.16, 0.09, T(0, 0.04, -0.46, -20), { p: 4 }); for (const g of [1, -1]) C.tuyau('sangle', [[g * 0.02, -0.5, 0.06], [g * 0.07, -0.38, 0.0], [g * 0.1, -0.22, -0.12], [g * 0.1, -0.08, -0.3]], [0.022, 0.0015], { n: 16, seg: 8, haut: [0, 0, 1] }); pedales(C, 0, -0.6, 1.1, 0.075);
  C.tuyau('rouge', [[0, 0.085, 0.93], [0, 0.11, 0.9], [0.002, 0.135, 0.86], [0, 0.155, 0.815]], 0.0016, { n: 14, seg: 6 }); C.bloc('noir', 0.07, 0.05, 0.05, T(0, -0.182, 0.62), { b: 0.012 }); C.ecrans.push({ quoi: 'compas', m: base([0, -0.18, 0.5944], [-1, 0, 0], [0, 1, 0], [0, 0, -1]), l: 0.052, h: 0.03 });
  C.nappe('flanc', [0.72, 0.9, 1.1, 1.3].map((z) => Array.from({ length: 13 }, (_, i) => { const a = lerp(-1, 1, i / 12); return [-a * (L(z) + 0.01), -0.215 + 0.03 * (1 - a * a), z]; })), { fin: 0.05, vers: [0, 1, 0] });
  aile(C, 'extBlanc', [[0.3, -0.2, -0.42, 0.95], [3.8, -0.04, -0.5, 0.75], [7.4, 0.14, -0.72, 0.36]], 0.14);
  return { C, regard: [0, -11], champ: 64, bornes: [125, -66, 75] };
};

// =====================================================================
const args = process.argv.slice(2), brouillon = args.includes('--brouillon'), noms = args.filter((a) => !a.startsWith('--'));
for (const nom of noms.length ? noms : Object.keys(TOUT)) {
  const t0 = Date.now(), { C, ...reste } = TOUT[nom](); if (args.includes('--detail')) { const n = {}; for (const p of C.pieces) { n[p.mat] ||= [0, 0]; n[p.mat][0]++; n[p.mat][1] += p.I.length / 3; } console.log(Object.entries(n).sort((a, b) => b[1][1] - a[1][1]).map(([k, v]) => `${k} ${v}`).join(' | ')); }
  const r = await cuit(C, brouillon ? { rayons: 64, tours: 3 } : { rayons: 512, tours: 5 });
  const vitres = C.vitres.map((v) => [0, 1, 2, 3].map((i) => v.angle(i, -(C.joint || 0.01), -(C.jour || 0.03)).map((q) => Math.round(q * 1e4) / 1e4)));
  const o = ecrisGlb(C, new URL(`../public/modeles/cabine-${nom}.glb`, import.meta.url), { ecrans: C.ecrans, vitres, coins: C.vitres[0]?.r || 0.03, ...(C.ouvert ? { ouvert: 1 } : {}), ...reste });
  console.log(`${nom} : ${r.triangles} triangles (sur ${r.avant}), ${r.points} points, ${(o / 1e6).toFixed(2)} Mo, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
