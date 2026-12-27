// =====================================================================
//  Atelier des cockpits : formes de base, calcul de la lumière et fichier .glb
//  Utilisé par cabines3d.mjs. Aucune dépendance.
//
//  Repère, en mètres : x vers la gauche de l'avion, y vers le haut, z vers l'avant. Origine : hauteur
//  et recul des yeux du pilote, sur l'axe de l'avion.
//
//  La lumière du ciel est calculée ici une fois pour toutes : de chaque point partent des centaines de
//  rayons ; ceux qui sortent par une vitre rapportent la lumière du ciel ou du sol, les autres celle
//  de la surface touchée. Quatre tours donnent les rebonds. Le résultat est gardé dans la couleur des points.
// =====================================================================
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

// --- Vecteurs et matrices (3 lignes × 4)
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => mul(a, 1 / (len(a) || 1)), lerp = (a, b, t) => a + (b - a) * t, mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), RAD = Math.PI / 180, mir = ([x, y, z]) => [-x, y, z];
export const base = (o, u, v, w) => [u[0], v[0], w[0], o[0], u[1], v[1], w[1], o[1], u[2], v[2], w[2], o[2]];
export const app = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
export const prod = (a, b) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r.push(a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)); return r; };
// Position, puis rotations en degrés (lacet y, tangage x, roulis z)
export function T(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const R = (ax, d) => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return ax === 0 ? [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0] : ax === 1 ? [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0] : [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
  return prod([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z], prod(R(1, ry), prod(R(0, rx), R(2, rz))));
}

export class Cabine {
  constructor(nom, { matieres, ciel, yeux }) { Object.assign(this, { nom, matieres, ciel, yeux, pieces: [], panneaux: {}, vitres: [], mobiles: {}, mobile: null }); }

  // Pièce qui bouge (manche, manette, levier…) : tout ce que f dessine est gardé à part. c : son point fixe.
  // axes : ce qui la fait bouger, dans l'ordre. q : nom de la commande ; r : axe et degrés pour une commande de 1 ;
  // t : déplacement pour une commande de 1 ; crans : table qui traduit la commande (0, 1, 2… donnent ces valeurs) ;
  // base : valeur de la commande quand la pièce est dessinée. Une pièce dessinée dans une autre la suit.
  bouge(nom, c, axes, f) {
    const avant = this.mobile, rond = (v) => Math.round(v * 1e5) / 1e5;
    this.mobiles[nom] = { c: c.map(rond), axes: axes.map((a) => ({ ...a, ...(a.r ? { r: a.r.map(rond) } : {}), ...(a.t ? { t: a.t.map(rond) } : {}) })), ...(avant ? { dans: avant } : {}) };
    this.mobile = nom; f(); this.mobile = avant; return this;
  }

  // Ajoute des faces. Les normales sont adoucies entre faces proches (dur = angle maximal), pondérées par la surface.
  // vers : point que les faces regardent (surfaces ouvertes) ; fin : longueur maximale des arêtes
  faces(mat, P, F, { dur = 40, fin = 0, uv = null, vers = null, m = null, miroir = false } = {}) {
    if (m) P = P.map((p) => app(m, p));
    const tri = []; for (const f of F) for (let i = 1; i + 1 < f.length; i++) tri.push([f[0], f[i], f[i + 1]]);
    const nf = tri.map(([a, b, c]) => cross(sub(P[b], P[a]), sub(P[c], P[a])));
    if (vers) { let s = 0; tri.forEach(([a], i) => { s += dot(nf[i], sub(vers, P[a])); }); if (s < 0) { tri.forEach((t) => t.reverse()); nf.forEach((n, i) => { nf[i] = mul(n, -1); }); } }
    // Points confondus : même sommet pour l'adoucissement
    const cle = (p) => `${Math.round(p[0] * 5e4)},${Math.round(p[1] * 5e4)},${Math.round(p[2] * 5e4)}`, K = P.map(cle), autour = new Map();
    tri.forEach((t, i) => { if (len(nf[i]) < 1e-12) return; for (const v of t) { if (!autour.has(K[v])) autour.set(K[v], []); autour.get(K[v]).push(i); } });
    const seuil = Math.cos(dur * RAD), un = nf.map(norm), V = { P: [], N: [], U: [], I: [] }, vu = new Map();
    tri.forEach((t, i) => {
      if (len(nf[i]) < 1e-12) return;
      for (const v of t) {
        let n = [0, 0, 0]; for (const j of autour.get(K[v])) if (dot(un[i], un[j]) > seuil) n = add(n, nf[j]);
        n = norm(n); const u = uv ? uv[v] : null, k = `${v}|${n.map((q) => Math.round(q * 200))}`;
        if (!vu.has(k)) { vu.set(k, V.P.length); V.P.push(P[v]); V.N.push(n); V.U.push(u); }
        V.I.push(vu.get(k));
      }
    });
    if (fin) decoupe(V, fin);
    this.pieces.push({ mat, mobile: this.mobile, ...V });
    if (miroir) this.pieces.push({ mat, mobile: this.mobile, P: V.P.map(mir), N: V.N.map(mir), U: uv ? V.U.map(([a, b]) => [1 - a, b]) : V.U, I: V.I.map((_, i) => V.I[i - (i % 3) + [0, 2, 1][i % 3]]) });
    return this;
  }

  // Surface tendue sur des rangées de points (toutes de même longueur)
  nappe(mat, R, o = {}) {
    const n = R[0].length, P = R.flat(), F = [], uv = o.dessin ? R.flatMap((r, j) => r.map((_, i) => [i / (n - 1), j / (R.length - 1)])) : null;
    for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < (o.ferme ? n : n - 1); i++) { const k = (i + 1) % n; F.push([j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i]); }
    if (o.bouchon) { const c = P.length; for (const j of o.bouchon === 2 ? [0, R.length - 1] : [R.length - 1]) { const m = P.length; P.push(mul(R[j].reduce(add), 1 / n)); for (let i = 0; i < n; i++) F.push(j ? [j * n + i, j * n + ((i + 1) % n), m] : [j * n + ((i + 1) % n), j * n + i, m]); } void c; }
    return this.faces(mat, P, F, { ...o, uv });
  }
  quad(mat, a, b, c, d, o = {}) { return this.nappe(mat, [[a, b], [d, c]], o); }
  surface(mat, f, nu, nv, o = {}) { return this.nappe(mat, Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => f(i / nu, j / nv))), o); }

  // Bloc aux arêtes adoucies, centré
  bloc(mat, l, h, e, m, { b = 0.0025, ...o } = {}) {
    b = Math.min(b, l * 0.45, h * 0.45, e * 0.45);
    const P = [], F = [], id = (sx, sy, sz, ax) => ((sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)) * 3 + ax;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let ax = 0; ax < 3; ax++) P.push([sx * (l / 2 - (ax === 0 ? 0 : b)), sy * (h / 2 - (ax === 1 ? 0 : b)), sz * (e / 2 - (ax === 2 ? 0 : b))]);
    const ori = (f) => { const c = mul(f.map((i) => P[i]).reduce(add), 1 / f.length), n = cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])); F.push(dot(n, c) < 0 ? f.reverse() : f); };
    const S = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const s of [-1, 1]) { ori(S.map(([a, c]) => id(s, a, c, 0))); ori(S.map(([a, c]) => id(a, s, c, 1))); ori(S.map(([a, c]) => id(a, c, s, 2))); }
    for (const a of [-1, 1]) for (const c of [-1, 1]) { ori([id(a, c, -1, 0), id(a, c, 1, 0), id(a, c, 1, 1), id(a, c, -1, 1)]); ori([id(a, -1, c, 0), id(a, 1, c, 0), id(a, 1, c, 2), id(a, -1, c, 2)]); ori([id(-1, a, c, 1), id(1, a, c, 1), id(1, a, c, 2), id(-1, a, c, 2)]); }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) ori([0, 1, 2].map((ax) => id(sx, sy, sz, ax)));
    return this.faces(mat, P, F, { dur: 65, m, ...o });
  }
  // Pièce tournée autour de l'axe y local : profil [[rayon, hauteur]…]. cran = [nombre, profondeur]
  tour(mat, profil, m, { n = 24, cran = null, ...o } = {}) {
    if (cran) n = cran[0] * 4;
    return this.nappe(mat, profil.map(([r, y]) => Array.from({ length: n }, (_, i) => { const a = (-i / n) * 2 * Math.PI, q = cran && r > 0.4 * profil[0][0] ? r - cran[1] * (i % 4 === 0 ? 1 : 0) : r; return [q * Math.cos(a), y, q * Math.sin(a)]; })), { ferme: true, dur: 40, m, ...o });
  }
  boule(mat, r, m, o = {}) { return this.tour(mat, Array.from({ length: 11 }, (_, i) => { const a = (i / 10 - 0.5) * Math.PI; return [Math.max(1e-5, r * Math.cos(a)), r * Math.sin(a)]; }), m, { n: 18, dur: 80, ...o }); }
  // Tuyau le long d'une courbe. r : rayon, [largeur, épaisseur] ou fonction de 0 à 1
  tuyau(mat, pts, r, { n = 24, seg = 14, lisse = true, haut = [0, 1, 0], ...o } = {}) {
    const C = lisse ? courbe(pts, n) : pts, R = []; let g = haut;
    C.forEach((p, i) => {
      const t = norm(sub(C[Math.min(C.length - 1, i + 1)], C[Math.max(0, i - 1)])); if (Math.abs(dot(g, t)) > 0.98) g = [1, 0, 0];
      const a = norm(cross(g, t)), b = cross(t, a); g = b;
      let q = typeof r === 'function' ? r(i / (C.length - 1)) : r; if (!Array.isArray(q)) q = [q, q];
      R.push(Array.from({ length: seg }, (_, k) => { const w = (k / seg) * 2 * Math.PI; return add(p, add(mul(a, q[0] * Math.cos(w)), mul(b, q[1] * Math.sin(w)))); }));
    });
    return this.nappe(mat, R, { ferme: true, bouchon: 2, dur: 50, ...o });
  }
  // Plaque découpée selon un contour (coins arrondis possibles), épaisseur e vers +z, arête adoucie b
  plaque(mat, contour, e, m, { b = 0.002, dessin = null, ...o } = {}) {
    const n = contour.length, P = [], F = [], c = mul(contour.map(([x, y]) => [x, y, 0]).reduce(add), 1 / n);
    const anneau = (d, z) => contour.map(([x, y]) => { const q = [x - c[0], y - c[1]], k = Math.max(0, 1 - d / (Math.hypot(...q) || 1)); return [c[0] + q[0] * k, c[1] + q[1] * k, z]; });
    for (const r of [anneau(0, 0), anneau(0, e - b), anneau(b * 0.3, e - b * 0.3), anneau(b, e)]) P.push(...r);
    for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; F.push([j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i]); }
    const t = P.length; P.push([c[0], c[1], e]); for (let i = 0; i < n; i++) F.push([3 * n + i, 3 * n + ((i + 1) % n), t]);
    void dessin; return this.faces(mat, P, F, { dur: 65, m, ...o });
  }
  coussin(mat, l, h, e, m, { r = 0.06, p = 3, ...o } = {}) { // volume rembourré
    const n = 16; void r;
    return this.surface(mat, (u, v) => {
      const a = u * 2 * Math.PI, b = (v - 0.5) * Math.PI, sg = (x, q) => Math.sign(x) * Math.abs(x) ** q, k = 2 / p;
      return [(l / 2) * sg(Math.cos(b), k) * sg(Math.cos(a), k), (h / 2) * sg(Math.cos(b), k) * sg(Math.sin(a), k), (e / 2) * sg(Math.sin(b), 0.8)];
    }, n * 2, n, { dur: 80, m, ...o });
  }
}

export function courbe(pts, n) { // Catmull-Rom
  const R = [], k = pts.length - 1;
  for (let i = 0; i <= n; i++) { const t = (i / n) * k, j = Math.min(k - 1, Math.floor(t)), u = t - j, q = (d) => pts[clamp(j + d, 0, k)], [a, b, c, d] = [q(-1), q(0), q(1), q(2)]; R.push(b.map((_, x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * u + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * u * u + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * u ** 3))); }
  return R;
}
export const arrondi = (l, h, r, n = 5) => [[l / 2 - r, h / 2 - r, 0], [-l / 2 + r, h / 2 - r, 90], [-l / 2 + r, -h / 2 + r, 180], [l / 2 - r, -h / 2 + r, 270]].flatMap(([x, y, a]) => Array.from({ length: n + 1 }, (_, i) => { const w = (a + (i / n) * 90) * RAD; return [x + r * Math.cos(w), y + r * Math.sin(w)]; }));

// Vitre plane à 4 coins (bas avant, bas arrière, haut arrière, haut avant) : contour arrondi décalable
export class Vitre {
  constructor(V, { r = 0.05, vers = [0, 0, 0] } = {}) {
    this.V = V; let n = norm(cross(sub(V[1], V[0]), sub(V[3], V[0]))); if (dot(n, sub(vers, V[0])) < 0) n = mul(n, -1);
    this.n = n; this.r = r; this.u = norm(sub(V[1], V[0])); this.w = cross(this.n, this.u);
    this.q = V.map((p) => [dot(sub(p, V[0]), this.u), dot(sub(p, V[0]), this.w)]);
    const a = this.q.reduce((s, p, i) => { const z = this.q[(i + 1) % 4]; return s + p[0] * z[1] - z[0] * p[1]; }, 0); this.s = Math.sign(a);
  }
  coin(i, d) { // coin du contour décalé de d vers l'extérieur
    const Q = this.q, g = (a, b) => { const t = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...t); return { p: [a[0] + (this.s * t[1] * d) / l, a[1] - (this.s * t[0] * d) / l], t }; };
    const A = g(Q[(i + 3) % 4], Q[i]), B = g(Q[i], Q[(i + 1) % 4]), D = A.t[0] * B.t[1] - A.t[1] * B.t[0], k = ((B.p[0] - A.p[0]) * B.t[1] - (B.p[1] - A.p[1]) * B.t[0]) / D;
    return [A.p[0] + A.t[0] * k, A.p[1] + A.t[1] * k];
  }
  pt([a, b], h = 0) { return add(this.V[0], add(add(mul(this.u, a), mul(this.w, b)), mul(this.n, h))); }
  angle(i, d, h = 0) { return this.pt(this.coin(i, d), h); }
  // Anneau à la distance d du bord et à la hauteur h vers l'intérieur
  anneau(d, h, n = 8, e = 10) {
    const A = []; for (let i = 0; i < 4; i++) {
      const c = this.coin(i, -this.r), a = this.q[(i + 3) % 4], b = this.q[i], z = this.q[(i + 1) % 4], no = (p, q) => Math.atan2(-this.s * (q[0] - p[0]), this.s * (q[1] - p[1]));
      let w0 = no(a, b), w1 = no(b, z); while (this.s * (w1 - w0) < 0) w1 += this.s * 2 * Math.PI;
      const R = this.r + d; for (let k = 0; k <= n; k++) { const w = lerp(w0, w1, k / n); A.push([c[0] + R * Math.cos(w), c[1] + R * Math.sin(w)]); }
    }
    const m = n + 1, out = []; for (let i = 0; i < 4; i++) { for (let k = 0; k < m; k++) out.push(A[i * m + k]); const p = A[i * m + n], q = A[((i + 1) % 4) * m]; for (let k = 1; k < e; k++) out.push([lerp(p[0], q[0], k / e), lerp(p[1], q[1], k / e)]); }
    return out.map((p) => this.pt(p, h));
  }
  miroir() { return new Vitre(this.V.map(mir), { r: this.r }); }
}

// Découpe les arêtes trop longues ; deux faces voisines coupent leur arête commune au même endroit
function decoupe(V, fin) {
  for (let tour = 0; tour < 9; tour++) {
    const mil = new Map(), J = []; let coupe = false;
    const m = (a, b) => {
      if (len(sub(V.P[a], V.P[b])) <= fin) return -1;
      const k = a < b ? a * 1e7 + b : b * 1e7 + a;
      if (!mil.has(k)) { mil.set(k, V.P.length); V.P.push(mul(add(V.P[a], V.P[b]), 0.5)); V.N.push(norm(add(V.N[a], V.N[b]))); V.U.push(V.U[a] ? [(V.U[a][0] + V.U[b][0]) / 2, (V.U[a][1] + V.U[b][1]) / 2] : null); }
      coupe = true; return mil.get(k);
    };
    for (let i = 0; i < V.I.length; i += 3) {
      const [a, b, c] = [V.I[i], V.I[i + 1], V.I[i + 2]], x = m(a, b), y = m(b, c), z = m(c, a), n = (x >= 0) + (y >= 0) + (z >= 0);
      if (!n) J.push(a, b, c);
      else if (n === 3) J.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else { // tourne pour ramener au cas « première arête coupée »
        let [p, q, r, u, v, w] = [a, b, c, x, y, z]; while (u < 0 || (n === 2 && v < 0)) [p, q, r, u, v, w] = [q, r, p, v, w, u];
        if (n === 1) J.push(p, u, r, u, q, r); else J.push(u, q, v, p, u, v, p, v, r);
      }
    }
    V.I = J; if (!coupe) break;
  }
}

// =====================================================================
// Calcul de la lumière
// =====================================================================
function arbre(P, I) { // boîtes englobantes hiérarchiques
  const n = I.length / 3, ordre = new Uint32Array(n).map((_, i) => i), C = new Float32Array(n * 3), B = new Float32Array(n * 6);
  for (let t = 0; t < n; t++) for (let a = 0; a < 3; a++) { const v = [0, 1, 2].map((k) => P[I[t * 3 + k] * 3 + a]); B[t * 6 + a] = Math.min(...v); B[t * 6 + 3 + a] = Math.max(...v); C[t * 3 + a] = (B[t * 6 + a] + B[t * 6 + 3 + a]) / 2; }
  const boites = [], info = [];
  const noeud = (d, f) => {
    const id = boites.length / 6, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = d; i < f; i++) { const t = ordre[i]; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], B[t * 6 + a]); b[3 + a] = Math.max(b[3 + a], B[t * 6 + 3 + a]); c[a] = Math.min(c[a], C[t * 3 + a]); c[3 + a] = Math.max(c[3 + a], C[t * 3 + a]); } }
    boites.push(...b); info.push(0, 0);
    const e = [c[3] - c[0], c[4] - c[1], c[5] - c[2]], ax = e[0] > e[1] && e[0] > e[2] ? 0 : e[1] > e[2] ? 1 : 2;
    if (f - d <= 4 || e[ax] < 1e-9) { info[id * 2] = d; info[id * 2 + 1] = -(f - d); return id; }
    // Coupe au meilleur coût parmi 12
    const K = 12, cnt = new Array(K).fill(0), bb = Array.from({ length: K }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), k = (t) => Math.min(K - 1, Math.floor(((C[t * 3 + ax] - c[ax]) / e[ax]) * K));
    const gr = (x, y) => { for (let a = 0; a < 3; a++) { x[a] = Math.min(x[a], y[a]); x[3 + a] = Math.max(x[3 + a], y[3 + a]); } }, aire = (x) => { const [u, v, w] = [x[3] - x[0], x[4] - x[1], x[5] - x[2]]; return u < 0 ? 0 : u * v + v * w + w * u; };
    for (let i = d; i < f; i++) { const t = ordre[i], q = k(t); cnt[q]++; gr(bb[q], B.subarray(t * 6, t * 6 + 6)); }
    let best = 1e9, bs = 0; for (let s = 1; s < K; s++) { const l = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], r = l.slice(); let nl = 0, nr = 0; for (let q = 0; q < K; q++) if (q < s) { gr(l, bb[q]); nl += cnt[q]; } else { gr(r, bb[q]); nr += cnt[q]; } const co = nl && nr ? aire(l) * nl + aire(r) * nr : 1e9; if (co < best) { best = co; bs = s; } }
    let i = d, j = f - 1; while (i <= j) { if (k(ordre[i]) < bs) i++; else { const x = ordre[i]; ordre[i] = ordre[j]; ordre[j--] = x; } }
    if (i === d || i === f) i = (d + f) >> 1;
    noeud(d, i); info[id * 2] = noeud(i, f); return id;
  };
  noeud(0, n);
  return { boites: new Float32Array(boites), info: new Int32Array(info), ordre };
}

function tireur({ P, I, boites, info, ordre }) { // premier triangle touché par un rayon
  const pile = new Int32Array(64), h = { t: 0, f: -1, u: 0, v: 0 };
  const lance = (ox, oy, oz, dx, dy, dz) => {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let s = 0; pile[s++] = 0; h.t = 1e9; h.f = -1;
    while (s) {
      const n = pile[--s], b = n * 6; let a = (boites[b] - ox) * ix, c = (boites[b + 3] - ox) * ix, lo = Math.min(a, c), hi = Math.max(a, c);
      a = (boites[b + 1] - oy) * iy; c = (boites[b + 4] - oy) * iy; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
      a = (boites[b + 2] - oz) * iz; c = (boites[b + 5] - oz) * iz; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
      if (hi < Math.max(lo, 0) || lo > h.t) continue;
      const d = info[n * 2], k = info[n * 2 + 1];
      if (k < 0) for (let i = d; i < d - k; i++) {
        const t = ordre[i] * 3, A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3;
        const e1x = P[B] - P[A], e1y = P[B + 1] - P[A + 1], e1z = P[B + 2] - P[A + 2], e2x = P[C] - P[A], e2y = P[C + 1] - P[A + 1], e2z = P[C + 2] - P[A + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det, tx = ox - P[A], ty = oy - P[A + 1], tz = oz - P[A + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const w = (e2x * qx + e2y * qy + e2z * qz) * inv; if (w > 1e-5 && w < h.t) { h.t = w; h.f = t; h.u = u; h.v = v; }
      } else { pile[s++] = d; pile[s++] = n + 1; }
    }
  };
  return { lance, h };
}

if (!isMainThread && workerData?.cuisson) {
  const { P, N, I, E, E2, alb, dirs, quads, ouvert, ciel, ext } = workerData;
  const { lance, h } = tireur(workerData);
  const passe = (o, d, i) => { // le rayon sort-il par une vitre ?
    if (ouvert || ext[i]) return true; // verrière : tout ce qui n'est pas arrêté voit le ciel ou le sol
    for (const Q of quads) { const t = (Q.n[0] * (Q.o[0] - o[0]) + Q.n[1] * (Q.o[1] - o[1]) + Q.n[2] * (Q.o[2] - o[2])) / (Q.n[0] * d[0] + Q.n[1] * d[1] + Q.n[2] * d[2]); if (!(t > 0)) continue; const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; if (Q.b.every(([a, n]) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] + (p[2] - a[2]) * n[2] >= -0.002)) return true; }
    return false;
  };
  const K = dirs.length / 3;
  parentPort.on('message', ({ d, f }) => {
    for (let i = d; i < f; i++) {
      const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a;
      const t = [1 + s * nx * nx * a, s * b, -s * nx], w = [b, s + ny * ny * a, -ny], o = [P[i * 3] + nx * 0.0015, P[i * 3 + 1] + ny * 0.0015, P[i * 3 + 2] + nz * 0.0015];
      let r = 0, g = 0, l = 0;
      for (let k = 0; k < K; k++) {
        const x = dirs[k * 3], y = dirs[k * 3 + 1], z = dirs[k * 3 + 2], q = [t[0] * x + w[0] * y + nx * z, t[1] * x + w[1] * y + ny * z, t[2] * x + w[2] * y + nz * z];
        lance(o[0], o[1], o[2], q[0], q[1], q[2]);
        if (h.f < 0) { if (!passe(o, q, i)) continue; const c = q[1] > 0 ? ciel.haut.map((v, m) => ciel.bord[m] + (v - ciel.bord[m]) * Math.sqrt(q[1])) : ciel.sol; r += c[0]; g += c[1]; l += c[2]; } else {
          const A = I[h.f], B = I[h.f + 1], C = I[h.f + 2], m = 1 - h.u - h.v, e = (j) => alb[A * 3 + j] * (E[A * 3 + j] * m + E[B * 3 + j] * h.u + E[C * 3 + j] * h.v); r += e(0); g += e(1); l += e(2);
        }
      }
      E2[i * 3] = r / K; E2[i * 3 + 1] = g / K; E2[i * 3 + 2] = l / K;
    }
    parentPort.postMessage(0);
  });
}

// Chaque point tire un nombre limité de rayons : un peu de bruit reste, surtout sur les longues bandes étroites.
// On le fond avec les points voisins de la même surface, sauf de l'autre côté d'une arête vive.
function lisse(p, E, tours = 3) {
  const V = new Map(), lie = (a, b) => { if (!V.has(a)) V.set(a, new Set()); V.get(a).add(b); };
  for (let i = 0; i < p.I.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { lie(p.I[i + a], p.I[i + b]); lie(p.I[i + b], p.I[i + a]); }
  for (let t = 0; t < tours; t++) {
    const F = E.slice();
    for (const [a, S] of V) {
      let w = 0, r = 0, g = 0, b = 0;
      for (const c of S) { const k = Math.max(0, dot(p.N[a], p.N[c])) ** 12 / (len(sub(p.P[a], p.P[c])) + 0.006); w += k; r += k * E[c * 3]; g += k * E[c * 3 + 1]; b += k * E[c * 3 + 2]; }
      if (w > 0) [r, g, b].forEach((v, i) => { F[a * 3 + i] = 0.45 * E[a * 3 + i] + (0.55 * v) / w; });
    }
    E = F;
  }
  return E;
}

const part = (A, T2) => { const s = new T2(new SharedArrayBuffer(A.length * T2.BYTES_PER_ELEMENT)); s.set(A); return s; };
export async function cuit(C, { rayons = 400, tours = 4 } = {}) {
  const L = C.pieces; let nv = 0, ni = 0; for (const p of L) { p.d = nv; nv += p.P.length; ni += p.I.length; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), alb = new Float32Array(nv * 3), ext = new Uint8Array(nv), I = new Uint32Array(ni); let k = 0;
  for (const p of L) { const a = C.matieres[p.mat]?.c || [0.2, 0.2, 0.2]; p.P.forEach((q, i) => { P.set(q, (p.d + i) * 3); N.set(p.N[i], (p.d + i) * 3); alb.set(a, (p.d + i) * 3); if (p.mat.startsWith('ext')) ext[p.d + i] = 1; }); for (const i of p.I) I[k++] = i + p.d; }
  // Les pièces transparentes n'arrêtent pas la lumière
  const J = []; for (const p of L) if (!C.matieres[p.mat]?.vide) for (const i of p.I) J.push(i + p.d);
  const Jn = new Uint32Array(J), { boites, info, ordre } = arbre(P, Jn);
  const dirs = new Float32Array(rayons * 3); for (let i = 0; i < rayons; i++) { let b = 0, f = 0.5; for (let q = i; q; q >>= 1, f /= 2) if (q & 1) b += f; const u = (i + 0.5) / rayons, r = Math.sqrt(u), a = 2 * Math.PI * b; dirs.set([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)], i * 3); }
  const quads = C.vitres.map((v) => { const p = [0, 1, 2, 3].map((i) => v.angle(i, 0.012)), c = mul(p.reduce(add), 0.25); return { o: p[0], n: v.n, b: p.map((a, i) => { let n = cross(v.n, sub(p[(i + 1) % 4], a)); if (dot(n, sub(c, a)) < 0) n = mul(n, -1); return [a, norm(n)]; }) }; });
  let E = part(new Float32Array(nv * 3), Float32Array), E2 = part(new Float32Array(nv * 3), Float32Array);
  const S = { P: part(P, Float32Array), N: part(N, Float32Array), I: part(Jn, Uint32Array), alb: part(alb, Float32Array), ext: part(ext, Uint8Array), boites: part(boites, Float32Array), info: part(info, Int32Array), ordre: part(ordre, Uint32Array), dirs: part(dirs, Float32Array) };
  for (let t = 0; t < tours; t++) {
    const W = Math.max(1, availableParallelism() - 1), T3 = []; let suite = 0; const lot = 700;
    for (let w = 0; w < W; w++) T3.push(new Promise((ok, ko) => {
      const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { cuisson: true, ...S, E, E2, quads, ouvert: C.ouvert, ciel: C.ciel } });
      const donne = () => { if (suite >= nv) { wk.terminate(); ok(); return; } const d = suite; suite += lot; wk.postMessage({ d, f: Math.min(nv, d + lot) }); };
      wk.on('message', donne); wk.on('error', ko); donne();
    }));
    await Promise.all(T3); [E, E2] = [E2, E];
  }
  for (const p of L) p.E = lisse(p, E.slice(p.d * 3, (p.d + p.P.length) * 3));
  // L'œil ne bouge pas, il tourne seulement : ce qu'on ne peut jamais voir est retiré des petites pièces.
  // Les pièces mobiles, elles, restent entières et ne cachent rien : ce qu'il y a derrière se verra quand elles bougeront.
  const F = []; for (const p of L) if (!C.matieres[p.mat]?.vide && !p.mobile) for (const i of p.I) F.push(i + p.d);
  const Fn = new Uint32Array(F), { lance, h } = tireur({ P, I: Fn, ...arbre(P, Fn) }), [ex, ey, ez] = C.yeux, vu = (q) => { const d = [q[0] - ex, q[1] - ey, q[2] - ez]; lance(ex, ey, ez, ...d); return h.f < 0 || h.t > 1 - 0.0025 / Math.hypot(...d); }; let gardes = 0;
  for (const p of L) {
    if (p.mobile) { gardes += p.I.length / 3; continue; }
    const lo = [0, 1, 2].map((a) => Math.min(...p.P.map((q) => q[a]))), hi = [0, 1, 2].map((a) => Math.max(...p.P.map((q) => q[a]))), taille = len(sub(hi, lo)), J2 = [];
    for (let i = 0; i < p.I.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => p.P[p.I[i + k]]), m = mul(add(add(a, b), c), 1 / 3), n = cross(sub(b, a), sub(c, a)), dos = dot(n, sub(C.yeux, m)) < 0;
      if (taille < 0.2 && (dos || (!vu(m) && [a, b, c, mix(a, b, 0.5), mix(b, c, 0.5), mix(c, a, 0.5)].every((q) => !vu(mix(q, m, 0.06)))))) continue;
      J2.push(p.I[i], p.I[i + 1], p.I[i + 2]);
    }
    const neuf = new Map(), P2 = [], N2 = [], U2 = [], E3 = []; p.I = J2.map((i) => { if (!neuf.has(i)) { neuf.set(i, P2.length); P2.push(p.P[i]); N2.push(p.N[i]); U2.push(p.U[i]); E3.push(p.E[i * 3], p.E[i * 3 + 1], p.E[i * 3 + 2]); } return neuf.get(i); });
    Object.assign(p, { P: P2, N: N2, U: U2, E: E3 }); gardes += J2.length / 3;
  }
  C.pieces = L.filter((p) => p.I.length);
  return { points: C.pieces.reduce((s, p) => s + p.P.length, 0), triangles: gardes, avant: ni / 3 };
}

// =====================================================================
// Fichier .glb : un objet par matière (et par pièce mobile), positions sur 16 bits, lumière dans COLOR_0 (racine carrée, 1 = 2)
// =====================================================================
export function ecrisGlb(C, chemin, extras = {}) {
  const buf = [], vues = [], acc = []; let off = 0;
  const vue = (a, cible, pas) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), r = (4 - (b.length % 4)) % 4; vues.push({ buffer: 0, byteOffset: off, byteLength: b.length, target: cible, ...(pas ? { byteStride: pas } : {}) }); buf.push(b, Buffer.alloc(r)); off += b.length + r; return vues.length - 1; };
  const cle = (p) => `${p.mat}\n${p.mobile || ''}`, noms = [...new Set(C.pieces.map(cle))], mats = [...new Set(C.pieces.map((p) => p.mat))], meshes = [], nodes = [];
  for (const id of noms) {
    const [n, mobile] = id.split('\n');
    const K = n.startsWith('ext') ? 13 : 2.6; // échelle des positions : ce qui est dehors (ailes, capot) va plus loin
    const L = C.pieces.filter((p) => cle(p) === id), nv = L.reduce((s, p) => s + p.P.length, 0), P = new Int16Array(nv * 4), N = new Int8Array(nv * 4), U = new Uint16Array(nv * 2), dessin = n.startsWith('P:'), E = new Uint8Array(nv * 4), I = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let k = 0;
    for (const p of L) { for (const i of p.I) I.push(i + k); p.P.forEach((q, i) => { for (let a = 0; a < 3; a++) { const v = Math.round((q[a] / K) * 32767); P[k * 4 + a] = v; lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); N[k * 4 + a] = Math.round(p.N[i][a] * 127); E[k * 4 + a] = p.E ? Math.round(255 * Math.sqrt(clamp(p.E[i * 3 + a] / 2, 0, 1))) : 128; } E[k * 4 + 3] = 255; if (dessin) for (const a of [0, 1]) U[k * 2 + a] = Math.round(65535 * clamp(p.U[i][a], 0, 1)); k++; }); }
    const A = (v, t, c, ty, o = {}) => { acc.push({ bufferView: v, componentType: t, count: c, type: ty, ...o }); return acc.length - 1; };
    const attr = { POSITION: A(vue(P, 34962, 8), 5122, nv, 'VEC3', { normalized: true, min: lo, max: hi }), NORMAL: A(vue(N, 34962, 4), 5120, nv, 'VEC3', { normalized: true }), ...(dessin ? { TEXCOORD_0: A(vue(U, 34962, 4), 5123, nv, 'VEC2', { normalized: true }) } : {}), COLOR_0: A(vue(E, 34962, 4), 5121, nv, 'VEC4', { normalized: true }) };
    const idx = nv < 65536 ? new Uint16Array(I) : new Uint32Array(I);
    meshes.push({ name: n, primitives: [{ attributes: attr, indices: A(vue(idx, 34963), nv < 65536 ? 5123 : 5125, I.length, 'SCALAR'), material: mats.indexOf(n) }] });
    nodes.push({ mesh: meshes.length - 1, name: mobile ? `${n} ${mobile}` : n, scale: [K, K, K], ...(mobile ? { extras: { mobile } } : {}) });
  }
  const materials = mats.map((n) => { const M = C.matieres[n] || {}; return { name: n, pbrMetallicRoughness: { baseColorFactor: [...(M.c || [0.2, 0.2, 0.2]), 1], roughnessFactor: M.r ?? 0.7, metallicFactor: M.m ?? 0 } }; });
  const json = { asset: { version: '2.0', generator: 'Radar Avions, outils/cabines3d.mjs' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [nodes.length] }], nodes: [...nodes, { name: C.nom, children: nodes.map((_, i) => i), extras: { yeux: C.yeux, panneaux: C.panneaux, ...(Object.keys(C.mobiles).length ? { mobiles: C.mobiles } : {}), ...extras } }], meshes, materials, accessors: acc, bufferViews: vues, buffers: [{ byteLength: off }] };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
  const b = Buffer.concat(buf), t = Buffer.alloc(12), h1 = Buffer.alloc(8), h2 = Buffer.alloc(8); t.writeUInt32LE(0x46546c67, 0); t.writeUInt32LE(2, 4); t.writeUInt32LE(28 + j.length + b.length, 8); h1.writeUInt32LE(j.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); h2.writeUInt32LE(b.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  const f = Buffer.concat([t, h1, j, h2, b]); writeFileSync(chemin, f); return f.length;
}
