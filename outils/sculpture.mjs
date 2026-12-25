// =====================================================================
//  Sculpture : fabrique les formes des avions de combat (voir chasseurs.mjs)
//
//  Une forme est une fonction « champ » : (x, y, s) → distance à la peau, négative à l'intérieur.
//  On fond des champs entre eux (fuselage, entrées d'air, emplanture des ailes) comme de la pâte à modeler,
//  puis « sculpte » pose un maillage sur la peau obtenue, « simplifie » l'allège et « decoupe » y taille les vitres.
//
//  Repère : x vers l'aile gauche, y vers le haut, s = distance depuis le nez, vers l'arrière, en mètres.
//  Les avions étant symétriques, on ne sculpte que la moitié x ≥ 0.
//  Aucune dépendance.
// =====================================================================
export const RAD = Math.PI / 180;
export const borne = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const lisser = (v) => { const u = borne(v, 0, 1); return u * u * (3 - 2 * u); };
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norme = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mel = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// Courbe douce qui passe par des mesures [[s, valeur], …] sans jamais les dépasser (interpolation monotone)
export function courbe(points) {
  const n = points.length, X = points.map((p) => p[0]), Y = points.map((p) => p[1]);
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i + 1 < n; i++) d.push((Y[i + 1] - Y[i]) / (X[i + 1] - X[i] || 1e-9));
  m[0] = d[0] || 0; m[n - 1] = d[n - 2] || 0;
  for (let i = 1; i + 1 < n; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const a = X[i] - X[i - 1], b = X[i + 1] - X[i], w1 = 2 * b + a, w2 = b + 2 * a;
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return (x) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    let i = 0;
    while (X[i + 1] < x) i++;
    const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * Y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
// La même, calculée d'avance tous les centimètres (bien plus rapide)
export function table(points, pas = 0.01) {
  if (points.length === 1 || points.every((p) => p[1] === points[0][1])) { const v = points[0][1]; return () => v; }
  const f = courbe(points), a = points[0][0], b = points[points.length - 1][0], n = Math.ceil((b - a) / pas) + 2, T = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) T[i] = f(a + i * pas);
  return (s) => { if (s <= a) return T[0]; if (s >= b) return T[n]; const u = (s - a) / pas, i = u | 0; return T[i] + (T[i + 1] - T[i]) * (u - i); };
}

// ---------------------------------------------------------------------
// Champs
// ---------------------------------------------------------------------
// Corps à sections rondes ou carrées. Sections : { s, x, y : centre, l : demi-largeur, h, hb : hauteurs au-dessus et au-dessous,
// e, eb : rondeur au-dessus et au-dessous (2 = ovale, 4 = presque carré) }
export function fuseau(secs, { biais = 0 } = {}) { // biais : le bout avant est coupé en oblique (recul en s par mètre de hauteur)
  const col = (k, d) => table(secs.map((q) => [q.s, q[k] ?? d(q)]));
  const L = col('l'), H = col('h'), B = col('hb', (q) => q.h), Y = col('y', () => 0), X = col('x', () => 0), E = col('e', () => 2), EB = col('eb', (q) => q.e ?? 2);
  const s0 = secs[0].s, s1 = secs[secs.length - 1].s;
  return (x, y, s) => {
    const t = s < s0 ? s0 : s > s1 ? s1 : s, l = Math.max(L(t), 1e-3), yc = Y(t), haut = y >= yc, h = Math.max(haut ? H(t) : B(t), 1e-3);
    const u = Math.abs(x - X(t)) / l, v = Math.abs(y - yc) / h, e = haut ? E(t) : EB(t);
    let d;
    if (u + v < 1e-6) d = -Math.min(l, h);
    else { const a = u ** e, b = v ** e, r = (a + b) ** (1 / e), gx = u > 0 ? a / u / l : 0, gy = v > 0 ? b / v / h : 0; d = (r - 1) / (r ** (1 - e) * Math.sqrt(gx * gx + gy * gy)); }
    const c = Math.max(s0 + (biais ? biais * (y - yc) : 0) - s, s - s1);
    return c > 0 && d > 0 ? Math.hypot(c, d) : Math.max(c, d);
  };
}
// Corps à sections dessinées : chaque section { s, p: [[x, y], …] } donne le demi-contour, du dessus au dessous (x = 0 aux deux bouts),
// toujours avec le même nombre de points. vifs : rangs des points où passe une arête ; ailleurs, le contour est arrondi.
// ferme : contour fermé qui ne touche pas l'axe (nacelle)
export function contours(secs, { vifs = [], n = 6, ferme = false, avant } = {}) {
  const K = secs[0].p.length, F = Array.from({ length: K }, (_, j) => [0, 1].map((d) => table(secs.map((q) => [q.s, q.p[j][d]]), 0.02)));
  const s0 = secs[0].s, s1 = secs[secs.length - 1].s, vif = new Set(vifs), cache = new Map();
  const polygone = (s) => {
    let c = cache.get(s); if (c) return c;
    if (cache.size > 6000) cache.clear();
    const p = F.map(([a, b]) => [a(s), b(s)]), X = [], Y = [], seg = ferme ? K : K - 1;
    const voisin = (i, j) => { // point avant ou après, pour arrondir ; miroir sur l'axe, opposé aux arêtes
      if (vif.has(i)) { const q = p[(j + K) % K]; return [2 * p[i][0] - q[0], 2 * p[i][1] - q[1]]; }
      const k = 2 * i - j;
      if (ferme) return p[(k + K) % K];
      return k < 0 || k >= K ? [-p[j][0], p[j][1]] : p[k];
    };
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % K, b = p[i], c2 = p[j], a = voisin(i, ferme ? i + 1 : j), d = ferme ? (vif.has(j) ? [2 * c2[0] - b[0], 2 * c2[1] - b[1]] : p[(j + 1) % K]) : voisin(j, i);
      const la = Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5), lb = Math.max(1e-4, Math.hypot(c2[0] - b[0], c2[1] - b[1]) ** 0.5), lc = Math.max(1e-4, Math.hypot(d[0] - c2[0], d[1] - c2[1]) ** 0.5);
      const m1 = [0, 1].map((q) => lb * ((b[q] - a[q]) / la - (c2[q] - a[q]) / (la + lb) + (c2[q] - b[q]) / lb)), m2 = [0, 1].map((q) => lb * ((c2[q] - b[q]) / lb - (d[q] - b[q]) / (lb + lc) + (d[q] - c2[q]) / lc));
      for (let k = 0; k < n; k++) { const u = k / n, u2 = u * u, u3 = u2 * u; const [x, y] = [0, 1].map((q) => (2 * u3 - 3 * u2 + 1) * b[q] + (u3 - 2 * u2 + u) * m1[q] + (3 * u2 - 2 * u3) * c2[q] + (u3 - u2) * m2[q]); X.push(ferme ? x : Math.max(0, x)); Y.push(y); }
    }
    if (ferme) { X.push(X[0]); Y.push(Y[0]); } else { X.push(p[K - 1][0]); Y.push(p[K - 1][1]); }
    c = [Float64Array.from(X), Float64Array.from(Y)]; cache.set(s, c); return c;
  };
  const champ = (x, y, s) => {
    const t = s < s0 ? s0 : s > s1 ? s1 : s, [X, Y] = polygone(t), N = X.length; if (!ferme && x < 0) x = -x;
    let m = 1e9, dedans = false;
    for (let i = 0; i + 1 < N; i++) {
      const ax = X[i], ay = Y[i], bx = X[i + 1] - ax, by = Y[i + 1] - ay, px = x - ax, py = y - ay, l = bx * bx + by * by;
      let u = l > 0 ? (px * bx + py * by) / l : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
      const dx = px - bx * u, dy = py - by * u, q = dx * dx + dy * dy; if (q < m) m = q;
      if (ay > y !== ay + by > y && x < ax + (bx * (y - ay)) / by) dedans = !dedans;
    }
    const d = dedans ? -Math.sqrt(m) : Math.sqrt(m), c = Math.max(avant ? avant(x, y) - s : s0 - s, s - s1);
    return c > 0 && d > 0 ? Math.hypot(c, d) : Math.max(c, d);
  };
  champ.polygone = polygone; champ.bouts = [s0, s1];
  return champ;
}
// Épaisseur d'un profil d'aile rapide : u de 0 (bord d'attaque) à 1 (bord de fuite), 1 au plus épais
export const profil = (u, m = 0.42, fuite = 0.05) => (u <= 0 || u >= 1 ? (u >= 1 && u < 1.0001 ? fuite : 0) : u < m ? (1 - (1 - u / m) ** 2.3) ** 0.6 : 1 - (1 - fuite) * ((u - m) / (1 - m)) ** 1.8);
// Aile vue comme un champ (sert aux raccords) : sections { x, y, s, c : corde, e : épaisseur relative }, rangées de l'axe vers le bout
export function voile(secs, { maigre = 0 } = {}) { // maigre : un peu plus mince que la vraie aile, qui la recouvre
  const n = secs.length, at = (x) => { let i = 1; while (i < n - 1 && secs[i].x < x) i++; const a = secs[i - 1], b = secs[i], k = borne((x - a.x) / (b.x - a.x || 1), 0, 1); return [lerp(a.s, b.s, k), lerp(a.c, b.c, k), lerp(a.y, b.y, k), (lerp(a.c * a.e, b.c * b.e, k)) / 2]; };
  const bout = secs[n - 1].x, pied = secs[0].x;
  return (x, y, s) => {
    const [s0, c, yc, ep] = at(x), u = (s - s0) / c, d = Math.abs(y - yc), bord = Math.max(s0 - s, s - s0 - c, x - bout, pied - x);
    if (bord > 0) return Math.hypot(bord, d);
    return Math.max(d - Math.max(0, ep * profil(borne(u, 0, 1)) - maigre), bord);
  };
}
// Capsule effilée entre deux points, rayons r et r2
export function capsule(a, b, r, r2 = r) {
  const ab = sub(b, a), l = dot(ab, ab) || 1e-9;
  return (x, y, s) => { const p = [x - a[0], y - a[1], s - a[2]], u = borne(dot(p, ab) / l, 0, 1); return Math.hypot(p[0] - ab[0] * u, p[1] - ab[1] * u, p[2] - ab[2] * u) - lerp(r, r2, u); };
}
export const boule = ([cx, cy, cs], [rx, ry, rs]) => (x, y, s) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (s - cs) / rs, r = Math.sqrt(a * a + b * b + c * c); if (r < 1e-6) return -Math.min(rx, ry, rs); const g = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rs) ** 2) / r; return (r - 1) / g; };
export const bloc = ([cx, cy, cs], [lx, ly, ls], r = 0.01) => (x, y, s) => { const a = Math.abs(x - cx) - lx + r, b = Math.abs(y - cy) - ly + r, c = Math.abs(s - cs) - ls + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; };
// Assemblages
export const minDoux = (a, b, k) => { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return (a < b ? a : b) - h * h * k * 0.25; };
export const unir = (...F) => (x, y, s) => { let d = 1e9; for (const f of F) { const v = f(x, y, s); if (v < d) d = v; } return d; };
export const fondre = (k, ...F) => { const K = typeof k === 'function' ? k : () => k; return (x, y, s) => { const q = K(s, x, y); let d = F[0](x, y, s); for (let i = 1; i < F.length; i++) d = minDoux(d, F[i](x, y, s), q); return d; }; };
export const creuser = (f, g, k = 0) => (x, y, s) => -minDoux(-f(x, y, s), g(x, y, s), k);
export const garder = (f, g, k = 0) => (x, y, s) => -minDoux(-f(x, y, s), -g(x, y, s), k);
export const jumeaux = (f, k = 0) => (x, y, s) => minDoux(f(x, y, s), f(-x, y, s), k); // la même pièce des deux côtés
export const enfler = (f, r) => (x, y, s) => f(x, y, s) - r;

export function pente(f, x, y, s, h = 0.004) {
  return norme([f(x + h, y, s) - f(x - h, y, s), f(x, y + h, s) - f(x, y - h, s), f(x, y, s + h) - f(x, y, s - h)]);
}

// ---------------------------------------------------------------------
// Maillage : { P : points à la suite, T : triangles à la suite }
// ---------------------------------------------------------------------
// Pose un maillage sur la peau f = 0, dans la boîte. Les arêtes vives restent vives (« dual contouring »).
// moitie : seulement x ≥ 0, avec un bord exactement sur le plan de symétrie
export function sculpte(f, { x0 = 0, x1, y0, y1, s0, s1, dx = 0.04, dy = dx, ds = 0.06, moitie = true }) {
  const ox = moitie ? -dx / 2 : x0, nx = Math.ceil((x1 - ox) / dx) + 2, ny = Math.ceil((y1 - y0) / dy) + 2, ns = Math.ceil((s1 - s0) / ds) + 2;
  const X = (i) => ox + i * dx, Y = (j) => y0 + j * dy, S = (k) => s0 + k * ds, id = (i, j, k) => (k * ny + j) * nx + i;
  const V = new Float32Array(nx * ny * ns), B = 4, demi = Math.hypot(dx, dy, ds) * B * 0.5 * 1.9;
  // Par blocs : loin de la peau, inutile de tout calculer
  for (let k = 0; k < ns; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(X(i + (B - 1) / 2), Y(j + (B - 1) / 2), S(k + (B - 1) / 2)), plein = Math.abs(c) < demi;
    for (let c3 = k; c3 < Math.min(ns, k + B); c3++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) V[id(a, b, c3)] = plein ? f(X(a), Y(b), S(c3)) : c;
  }
  const cases = new Map(), A = []; // par case traversée : somme des plans, centre, nombre
  const caseDe = (i, j, k) => { const q = id(i, j, k); let n = cases.get(q); if (n === undefined) { n = A.length; A.push({ m: [0, 0, 0], n: 0, H: [0, 0, 0, 0, 0, 0], L: [], c: [i, j, k] }); cases.set(q, n); } return n; };
  const pose = (n, p, g) => { const a = A[n]; a.n++; for (let d = 0; d < 3; d++) a.m[d] += p[d]; a.L.push([p, g]); if (moitie && a.c[0] === 0) { a.n++; a.m[1] += p[1]; a.m[2] += p[2]; a.m[0] -= p[0]; a.L.push([[-p[0], p[1], p[2]], [-g[0], g[1], g[2]]]); } };
  const Q = [];
  const arete = (a, b, va, vb, C) => { // croisement de la peau sur une arête de la grille
    let t0 = 0, t1 = 1, f0 = va, f1 = vb, t = 0.5;
    const en = (u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
    for (let n = 0; n < 9; n++) { t = n < 3 && Math.abs(f0) < 1 && Math.abs(f1) < 1 ? borne(t0 + ((t1 - t0) * f0) / (f0 - f1), t0 + (t1 - t0) * 0.05, t1 - (t1 - t0) * 0.05) : (t0 + t1) / 2; const v = f(...en(t)); if (Math.abs(v) < 1e-5) break; if (v < 0 === f0 < 0) { t0 = t; f0 = v; } else { t1 = t; f1 = v; } }
    const p = en(t), g = pente(f, ...p), N = C.map((c) => caseDe(...c)); for (const n of N) pose(n, p, g);
    Q.push(va < 0 ? N : [N[0], N[3], N[2], N[1]]);
  };
  const i0 = moitie ? 1 : 1;
  for (let k = 0; k < ns; k++) for (let j = 0; j < ny; j++) for (let i = moitie ? 1 : 0; i < nx; i++) {
    const v = V[id(i, j, k)], p = [X(i), Y(j), S(k)];
    if (i + 1 < nx && j > 0 && k > 0) { const w = V[id(i + 1, j, k)]; if (v < 0 !== w < 0) arete(p, [X(i + 1), p[1], p[2]], v, w, [[i, j - 1, k - 1], [i, j, k - 1], [i, j, k], [i, j - 1, k]]); }
    if (j + 1 < ny && i >= i0 && k > 0) { const w = V[id(i, j + 1, k)]; if (v < 0 !== w < 0) arete(p, [p[0], Y(j + 1), p[2]], v, w, [[i - 1, j, k - 1], [i - 1, j, k], [i, j, k], [i, j, k - 1]]); }
    if (k + 1 < ns && i >= i0 && j > 0) { const w = V[id(i, j, k + 1)]; if (v < 0 !== w < 0) arete(p, [p[0], p[1], S(k + 1)], v, w, [[i - 1, j - 1, k], [i, j - 1, k], [i, j, k], [i - 1, j, k]]); }
  }
  // Un point par case : là où les plans se coupent (arête, coin), sinon posé sur la peau
  const P = new Float64Array(A.length * 3);
  A.forEach((a, n) => {
    const m = a.m.map((v) => v / a.n); let ecart = 1; const g0 = a.L[0][1]; for (const [, g] of a.L) ecart = Math.min(ecart, dot(g, g0));
    let p = m;
    if (ecart < 0.85) {
      const M = [[0.02 * a.n, 0, 0], [0, 0.02 * a.n, 0], [0, 0, 0.02 * a.n]], b = [0, 0, 0];
      for (const [q, g] of a.L) { const w = dot(g, sub(q, m)); for (let r = 0; r < 3; r++) { b[r] += g[r] * w; for (let c = 0; c < 3; c++) M[r][c] += g[r] * g[c]; } }
      const d = resous(M, b); if (d) p = plus(m, d);
      const lo = [X(a.c[0]), Y(a.c[1]), S(a.c[2])], pas = [dx, dy, ds]; p = p.map((v, r) => borne(v, lo[r] - pas[r] * 0.05, lo[r] + pas[r] * 1.05));
    } else for (let t = 0; t < 2; t++) { const v = f(...p), g = pente(f, ...p); p = plus(p, g, -borne(v, -0.02, 0.02)); }
    if (moitie && a.c[0] === 0) p[0] = 0;
    P.set(p, n * 3);
  });
  const T = [], pt = (n) => [P[n * 3], P[n * 3 + 1], P[n * 3 + 2]], nf = (a, b, c) => norme(cross(sub(pt(b), pt(a)), sub(pt(c), pt(a))));
  for (const [a, b, c, d] of Q) {
    const u = dot(nf(a, b, c), nf(a, c, d)), v = dot(nf(a, b, d), nf(b, c, d));
    for (const t of u >= v ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) T.push(...t);
  }
  const M = { P, T: Int32Array.from(T) };
  // Sens des triangles : l'extérieur doit être visible
  let bon = 0; for (let t = 0; t < M.T.length; t += 3 * Math.max(1, Math.floor(M.T.length / 900))) { const [a, b, c] = [M.T[t], M.T[t + 1], M.T[t + 2]], n = nf(a, b, c), q = mel(mel(pt(a), pt(b), 0.5), pt(c), 1 / 3); bon += Math.sign(dot(n, pente(f, ...q))); }
  if (bon < 0) for (let t = 0; t < M.T.length; t += 3) { const q = M.T[t + 1]; M.T[t + 1] = M.T[t + 2]; M.T[t + 2] = q; }
  return M;
}
function resous(M, b) { // système 3 × 3
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(M); if (Math.abs(d) < 1e-12) return null;
  return [0, 1, 2].map((c) => det(M.map((l, r) => l.map((v, k) => (k === c ? b[r] : v)))) / d);
}

// Allège un maillage : fusionne les arêtes tant que la forme bouge de moins de « tol » (quadriques de Garland et Heckbert).
// E : étiquette de chaque triangle ; les frontières entre étiquettes et les bords ne bougent pas.
export function simplifie({ P: P0, T: T0, E: E0 }, { tol = 0.002, long = 0.45, cible = 0 } = {}) {
  const n = P0.length / 3, m = T0.length / 3, P = Float64Array.from(P0), T = Int32Array.from(T0), E = E0 ? E0.slice() : new Array(m).fill(0);
  const Q = new Float64Array(n * 10), W = new Float64Array(n), mort = new Uint8Array(m), V = Array.from({ length: n }, () => []), ver = new Int32Array(n), dur = new Uint8Array(n);
  const p = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const plan = (i, [a, b, c], d, w) => { const o = i * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
  const aretes = new Map(), cle = (a, b) => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < m; t++) {
    const [a, b, c] = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], g = cross(sub(p(b), p(a)), sub(p(c), p(a))), ar = Math.hypot(...g) / 2, nn = norme(g), d = -dot(nn, p(a));
    for (const i of [a, b, c]) { V[i].push(t); plan(i, nn, d, ar); W[i] += ar; }
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = cle(u, v), q = aretes.get(k); if (q) q.push(t); else aretes.set(k, [t]); }
  }
  const bord = new Set();
  for (const [k, L] of aretes) if (L.length === 1 || L.length > 2 || E[L[0]] !== E[L[1]]) {
    const a = Math.floor(k / n), b = k % n, l = Math.hypot(...sub(p(a), p(b))); bord.add(k); dur[a] = dur[b] = 1;
    for (const t of L) { const nt = norme(cross(sub(p(T[t * 3 + 1]), p(T[t * 3])), sub(p(T[t * 3 + 2]), p(T[t * 3])))), q = norme(cross(sub(p(b), p(a)), nt)), d = -dot(q, p(a)); for (const i of [a, b]) plan(i, q, d, l * l * 30); }
  }
  // Extrémités de lignes de bord (coins) : intouchables
  const nb = new Map(); for (const k of bord) for (const i of [Math.floor(k / n), k % n]) nb.set(i, (nb.get(i) || 0) + 1); for (const [i, c] of nb) if (c !== 2) dur[i] = 2;
  const err = (u, v, [x, y, z]) => { let e = 0; for (const i of [u, v]) { const o = i * 10; e += x * x * Q[o] + 2 * x * y * Q[o + 1] + 2 * x * z * Q[o + 2] + 2 * x * Q[o + 3] + y * y * Q[o + 4] + 2 * y * z * Q[o + 5] + 2 * y * Q[o + 6] + z * z * Q[o + 7] + 2 * z * Q[o + 8] + Q[o + 9]; } return e / (W[u] + W[v]); };
  const tas = [], pousse = (e) => { tas.push(e); let i = tas.length - 1; while (i) { const j = (i - 1) >> 1; if (tas[j][0] <= e[0]) break; tas[i] = tas[j]; i = j; } tas[i] = e; };
  const tire = () => { const r = tas[0], e = tas.pop(); if (tas.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= tas.length) break; if (j + 1 < tas.length && tas[j + 1][0] < tas[j][0]) j++; if (tas[j][0] >= e[0]) break; tas[i] = tas[j]; i = j; } tas[i] = e; } return r; };
  const propose = (u, v) => {
    const k = cle(u, v), b = bord.has(k); if (dur[u] && dur[v] && !b) return; if (dur[u] === 2 && dur[v] === 2) return;
    const a = p(u), c = p(v); let L;
    if (dur[u] > dur[v]) L = [a]; else if (dur[v] > dur[u]) L = [c]; else {
      const mi = mel(a, c, 0.5); L = [a, c, mi]; const q = (r) => Q[u * 10 + r] + Q[v * 10 + r], s = b ? null : resous([[q(0) + 1e-9, q(1), q(2)], [q(1), q(4) + 1e-9, q(5)], [q(2), q(5), q(7) + 1e-9]], [-q(3), -q(6), -q(8)]);
      if (s && Math.hypot(...sub(s, mi)) < Math.hypot(...sub(a, c))) L.push(s);
    }
    let best = null, be = Infinity; for (const q of L) { const e = Math.max(0, err(u, v, q)); if (e < be) { be = e; best = q; } }
    be += 1e-9 * dot(sub(a, c), sub(a, c)); // à égalité, les petites arêtes d'abord
    if (be < tol * tol) pousse([be, u, v, best, ver[u], ver[v]]);
  };
  for (const k of aretes.keys()) propose(Math.floor(k / n), k % n);
  let vivants = m; const l2 = long * long;
  while (tas.length && vivants > cible) {
    const [, u, v, q, a, b] = tire(); if (ver[u] !== a || ver[v] !== b) continue;
    const Tu = V[u].filter((t) => !mort[t]), Tv = V[v].filter((t) => !mort[t]), S = new Set(Tu), com = Tv.filter((t) => S.has(t));
    const vois = (L, i) => { const R = new Set(); for (const t of L) for (let d = 0; d < 3; d++) if (T[t * 3 + d] !== i) R.add(T[t * 3 + d]); return R; };
    const Nu = vois(Tu, u), Nv = vois(Tv, v); let c = 0; for (const i of Nu) if (Nv.has(i)) c++; if (c !== com.length) continue; // la surface resterait-elle propre ?
    let ok = true;
    for (const [L, i, o] of [[Tu, u, v], [Tv, v, u]]) for (const t of L) {
      const I = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if (I.includes(o)) continue;
      const A0 = I.map(p), A1 = I.map((r) => (r === i ? q : p(r))), g0 = cross(sub(A0[1], A0[0]), sub(A0[2], A0[0])), g1 = cross(sub(A1[1], A1[0]), sub(A1[2], A1[0])), h1 = Math.hypot(...g1);
      if (dot(norme(g0), g1) < 0.55 * h1 || h1 < 1e-9) { ok = false; break; }
      let lm = 0; for (let d = 0; d < 3; d++) { const w = sub(A1[d], A1[(d + 1) % 3]); lm = Math.max(lm, dot(w, w)); } if (lm > l2 || h1 < lm * 0.05) { const w0 = Math.max(...[0, 1, 2].map((d) => { const w = sub(A0[d], A0[(d + 1) % 3]); return dot(w, w); })); if (lm > l2 || h1 / lm < Math.hypot(...g0) / w0) { ok = false; break; } }
    }
    if (!ok) continue;
    for (const i of Nu) if (bord.has(cle(u, i))) { bord.delete(cle(u, i)); if (i !== v) bord.add(cle(v, i)); }
    P.set(q, v * 3); for (let r = 0; r < 10; r++) Q[v * 10 + r] += Q[u * 10 + r]; W[v] += W[u]; dur[v] = Math.max(dur[u], dur[v]);
    for (const t of com) { mort[t] = 1; vivants--; }
    for (const t of Tu) if (!mort[t]) { for (let d = 0; d < 3; d++) if (T[t * 3 + d] === u) T[t * 3 + d] = v; Tv.push(t); }
    V[v] = Tv.filter((t) => !mort[t]); V[u] = []; ver[u]++; ver[v]++;
    for (const i of vois(V[v], v)) propose(i, v);
  }
  return tasse({ P, T: T.filter((_, i) => !mort[(i / 3) | 0]), E: E.filter((_, i) => !mort[i]) });
}
// Retire les points inutilisés
export function tasse({ P, T, E }) {
  const N = new Map(), Q = []; const R = Int32Array.from(T, (i) => { let k = N.get(i); if (k === undefined) { k = N.size; N.set(i, k); Q.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } return k; });
  return { P: Float64Array.from(Q), T: R, E };
}
// Taille une découpe : coupe les triangles sur la ligne g = 0. Rend le maillage et l'étiquette de chaque triangle : « oui » si g < 0
export function decoupe({ P, T, E }, g, oui, { f, seulement } = {}) {
  const Q = Array.from(P), G = new Float64Array(P.length / 3), R = [], F = [], coupe = new Map(); let n = P.length / 3; const gv = [];
  for (let i = 0; i < n; i++) { let v = g(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (Math.abs(v) < 2e-4) v = 0; gv.push(v); G[i] = v; }
  const pt = (i) => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]];
  const milieu = (a, b) => {
    const k = a < b ? `${a},${b}` : `${b},${a}`; if (coupe.has(k)) return coupe.get(k);
    const A = pt(a), B = pt(b); let t0 = 0, t1 = 1, q = A; const neg = gv[a] < 0;
    for (let i = 0; i < 22; i++) { const t = (t0 + t1) / 2; q = mel(A, B, t); if (g(...q) < 0 === neg) t0 = t; else t1 = t; }
    if (f) { const v = f(...q); if (Math.abs(v) < 0.02) { const h = pente(f, ...q); q = plus(q, h, -v); } }
    if (Math.abs(A[0]) < 1e-9 && Math.abs(B[0]) < 1e-9) q[0] = 0;
    Q.push(...q); gv.push(0); coupe.set(k, n); return n++;
  };
  for (let t = 0; t < T.length; t += 3) {
    const I = [T[t], T[t + 1], T[t + 2]], e = E ? E[t / 3] : 0;
    if (seulement !== undefined && e !== seulement) { R.push(...I); F.push(e); continue; }
    const s = I.map((i) => Math.sign(gv[i])), som = s[0] + s[1] + s[2];
    if (!s.includes(1) || !s.includes(-1)) { let d = som < 0; if (som === 0) d = g(...mel(mel(pt(I[0]), pt(I[1]), 0.5), pt(I[2]), 1 / 3)) < 0; R.push(...I); F.push(d ? oui : e); continue; }
    if (s.includes(0)) { const z = s.indexOf(0), a = I[z], b = I[(z + 1) % 3], c = I[(z + 2) % 3], q = milieu(b, c); R.push(a, b, q, a, q, c); F.push(gv[b] < 0 ? oui : e, gv[c] < 0 ? oui : e); continue; }
    const z = s.findIndex((v, i) => v !== s[(i + 1) % 3] && v !== s[(i + 2) % 3]), a = I[z], b = I[(z + 1) % 3], c = I[(z + 2) % 3], q = milieu(a, b), r = milieu(a, c);
    R.push(a, q, r); F.push(gv[a] < 0 ? oui : e); const u = Math.hypot(...sub(pt(q), pt(c))) < Math.hypot(...sub(pt(b), pt(r))); R.push(...(u ? [q, b, c, q, c, r] : [q, b, r, b, c, r])); F.push(gv[b] < 0 ? oui : e, gv[b] < 0 ? oui : e);
  }
  return { P: Float64Array.from(Q), T: Int32Array.from(R), E: F };
}
// Garde les triangles d'une étiquette
export const extrait = ({ P, T, E }, ...qui) => tasse({ P, T: T.filter((_, i) => qui.includes(E[(i / 3) | 0])), E: E.filter((e) => qui.includes(e)) });

// Normales lues sur le champ : lisses partout, sauf aux arêtes vives où le point est dédoublé.
// Rend { pos, nor, idx, tri : étiquettes } en listes simples
export function habille({ P, T, E }, f, { pli = 24, h = 0.008, moitie = true } = {}) {
  const n = P.length / 3, V = Array.from({ length: n }, () => []), cos = Math.cos(pli * RAD), pos = [], nor = [], idx = new Array(T.length), tri = [];
  for (let i = 0; i < T.length; i++) V[T[i]].push(i);
  const p = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], C = [];
  for (let t = 0; t < T.length; t += 3) C.push(mel(mel(p(T[t]), p(T[t + 1]), 0.5), p(T[t + 2]), 1 / 3));
  for (let i = 0; i < n; i++) {
    const a = p(i), G = [];
    for (const c of V[i]) {
      const d = sub(C[(c / 3) | 0], a), l = Math.hypot(...d) || 1e-6, q = plus(a, d, Math.min(0.35, 0.03 / l)), b = (c / 3) | 0, g = pente(f, ...q, Math.min(h, 0.014)), fa = norme(cross(sub(p(T[b * 3 + 1]), p(T[b * 3])), sub(p(T[b * 3 + 2]), p(T[b * 3]))));
      const v = dot(g, fa) > 0.5 ? g : fa; let k = G.find((o) => dot(norme(o.s), v) > cos); if (!k) G.push((k = { s: [0, 0, 0], c: [] })); k.s = plus(k.s, v); k.c.push(c);
    }
    for (const k of G) { const m = norme(moitie && Math.abs(a[0]) < 1e-7 && G.length === 1 ? [0, k.s[1], k.s[2]] : k.s); const o = pos.length / 3; pos.push(...a); nor.push(...m); for (const c of k.c) idx[c] = o; }
  }
  for (let t = 0; t < T.length / 3; t++) tri.push(E ? E[t] : 0);
  return { pos, nor, idx, tri };
}

// ---------------------------------------------------------------------
// Ombre douce des creux (occultation ambiante) : pour chaque point, part du ciel visible
// ---------------------------------------------------------------------
export function arbre(tris) { // tris : Float64Array, neuf nombres par triangle → arbre de boîtes
  const n = tris.length / 9, ord = Uint32Array.from({ length: n }, (_, i) => i), cen = new Float64Array(n * 3), N = [];
  for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) cen[i * 3 + d] = (tris[i * 9 + d] + tris[i * 9 + 3 + d] + tris[i * 9 + 6 + d]) / 3;
  const fais = (a, b) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = a; i < b; i++) for (let q = 0; q < 9; q++) { const v = tris[ord[i] * 9 + q], d = q % 3; if (v < lo[d]) lo[d] = v; if (v > hi[d]) hi[d] = v; }
    const k = N.length; N.push({ lo, hi, a, b, g: 0, d: 0 });
    if (b - a > 6) { const e = [0, 1, 2].reduce((m, d) => (hi[d] - lo[d] > hi[m] - lo[m] ? d : m), 0); ord.subarray(a, b).sort((x, y) => cen[x * 3 + e] - cen[y * 3 + e]); const m = (a + b) >> 1; N[k].g = fais(a, m); N[k].d = fais(m, b); }
    return k;
  };
  fais(0, n);
  return { N, ord, tris };
}
export function touche({ N, ord, tris }, o, v, max) { // distance du premier triangle touché, ou max
  const pile = [0], inv = v.map((q) => 1 / (Math.abs(q) < 1e-9 ? 1e-9 : q)); let best = max;
  while (pile.length) {
    const b = N[pile.pop()]; let t0 = 0, t1 = best;
    for (let d = 0; d < 3; d++) { const a = (b.lo[d] - o[d]) * inv[d], c = (b.hi[d] - o[d]) * inv[d]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } if (t0 > t1) continue;
    if (b.g) { pile.push(b.g, b.d); continue; }
    for (let i = b.a; i < b.b; i++) {
      const q = ord[i] * 9, ax = tris[q], ay = tris[q + 1], az = tris[q + 2], e1x = tris[q + 3] - ax, e1y = tris[q + 4] - ay, e1z = tris[q + 5] - az, e2x = tris[q + 6] - ax, e2y = tris[q + 7] - ay, e2z = tris[q + 8] - az;
      const px = v[1] * e2z - v[2] * e2y, py = v[2] * e2x - v[0] * e2z, pz = v[0] * e2y - v[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
      const k = 1 / det, tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = (tx * px + ty * py + tz * pz) * k; if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (v[0] * qx + v[1] * qy + v[2] * qz) * k; if (w < 0 || u + w > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * k; if (t > 1e-4 && t < best) best = t;
    }
  }
  return best;
}
const RAYONS = (() => { const R = [], n = 40; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, r = Math.sqrt(u), a = i * 2.399963; R.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]); } return R; })();
export function ombre(A, p, n, { max = 2.2, sol = 0.012, clos = false } = {}) { // 1 = tout dégagé, 0 = au fond d'un trou ; « clos » : négatif quand aucun rayon ne sort (point enfermé dans une autre pièce)
  const t = norme(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), b = cross(n, t), o = plus(p, n, sol); let s = 0, libre = 0;
  for (const [x, y, z] of RAYONS) { const v = [0, 1, 2].map((d) => t[d] * x + b[d] * y + n[d] * z), k = touche(A, o, v, max) / max; if (k >= 1) libre++; s += k >= 1 ? 1 : 0.75 * k ** 0.6; }
  return clos && !libre ? -s / RAYONS.length - 1e-6 : s / RAYONS.length;
}
