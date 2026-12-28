// =====================================================================
//  Atelier des immeubles du simulateur (voir ville.js). Il tourne à part, pour ne jamais figer l'image.
//
//  Il lit un carré de carte d'OpenFreeMap (données OpenStreetMap, libres et sans clé), puis en tire :
//   - les bâtiments : murs et toits, à leur hauteur connue ; sinon la hauteur est estimée ;
//   - les arbres : semés dans les vrais bois et les vrais parcs, mais la place de chaque arbre est inventée ;
//   - les voies de l'aéroport, et une grille des hauteurs pour savoir si l'avion touche un immeuble.
//
//  Repère d'un carré : mètres, depuis son coin nord-ouest, x vers l'est, y vers le nord (donc négatif).
// =====================================================================
'use strict';

const DM = 10; // les positions sont rangées en décimètres

// ---------------------------------------------------------------------
// Lecture d'un carré (format MVT)
// ---------------------------------------------------------------------
function lisCarre(b, veut) {
  let i = 0;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), td = new TextDecoder(), couches = {};
  const v = () => { let r = 0, m = 1, c; do { c = b[i++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  const saute = (t) => { if (t === 0) v(); else if (t === 1) i += 8; else if (t === 2) { const l = v(); i += l; } else i += 4; };
  const mot = () => { const l = v(), s = td.decode(b.subarray(i, i + l)); i += l; return s; };
  const valeur = () => {
    const l = v(), f = i + l; let x = null;
    while (i < f) { const w = v(), n = w >> 3; if (n === 1) x = mot(); else if (n === 2) { x = dv.getFloat32(i, true); i += 4; } else if (n === 3) { x = dv.getFloat64(i, true); i += 8; } else if (n === 6) { const z = v(); x = z % 2 ? -(z + 1) / 2 : z / 2; } else x = v(); }
    return x;
  };
  const objet = ([d, f], cles, vals) => {
    i = d;
    let type = 0;
    const tags = [], g = [], p = {}, traits = [], z = (n) => (n >> 1) ^ -(n & 1);
    while (i < f) { const q = v(), n = q >> 3; if (n === 2 || n === 4) { const l = v(), e = i + l, L = n === 2 ? tags : g; while (i < e) L.push(v()); } else if (n === 3) type = v(); else saute(q & 7); }
    for (let k = 0; k < tags.length; k += 2) p[cles[tags[k]]] = vals[tags[k + 1]];
    let x = 0, y = 0, l = null;
    for (let k = 0; k < g.length;) { const c = g[k] & 7; let n = g[k++] >> 3; if (c === 7) continue; for (; n--;) { x += z(g[k++]); y += z(g[k++]); if (c === 1) traits.push((l = [])); l.push([x, y]); } }
    return { type, p, traits };
  };
  while (i < b.length) {
    const k = v();
    if (k >> 3 !== 3) { saute(k & 7); continue; }
    const l = v(), fin = i + l, C = { nom: '', cles: [], vals: [], F: [], etendue: 4096 };
    while (i < fin) {
      const q = v(), n = q >> 3;
      if (n === 1) C.nom = mot();
      else if (n === 2) { const t = v(); C.F.push([i, i + t]); i += t; }
      else if (n === 3) C.cles.push(mot());
      else if (n === 4) C.vals.push(valeur());
      else if (n === 5) C.etendue = v();
      else saute(q & 7);
    }
    if (veut.includes(C.nom)) couches[C.nom] = { etendue: C.etendue, objets: C.F.map((t) => objet(t, C.cles, C.vals)) };
    i = fin;
  }
  return couches;
}

// ---------------------------------------------------------------------
// Géométrie
// ---------------------------------------------------------------------
const aire = (P) => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return s / 2; }; // positive : sens contraire des aiguilles d'une montre
function simplifie(P, tol) { // retire les points presque alignés
  if (P.length > 3 && P[0][0] === P[P.length - 1][0] && P[0][1] === P[P.length - 1][1]) P = P.slice(0, -1);
  for (let tour = 0; tour < 2; tour++) {
    const Q = [];
    for (let i = 0; i < P.length; i++) {
      const a = Q.length ? Q[Q.length - 1] : P[P.length - 1], b = P[i], c = P[(i + 1) % P.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const e = l < 1e-6 ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l;
      if (e > tol && Math.hypot(b[0] - a[0], b[1] - a[1]) > tol * 0.6) Q.push(b);
    }
    if (Q.length < 3 || Q.length === P.length) break;
    P = Q;
  }
  return P;
}
const cote = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const dedans = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
// Relie chaque cour intérieure au contour, pour n'avoir plus qu'un seul tour à découper
function relie(P, trous) {
  let C = P.map((p, i) => ({ p, i }));
  let n = P.length;
  const tous = [...P];
  const L = trous.map((t) => { const d = n; n += t.length; tous.push(...t); return t.map((p, i) => ({ p, i: d + i })); }).sort((a, b) => Math.max(...b.map((q) => q.p[0])) - Math.max(...a.map((q) => q.p[0])));
  for (const T of L) {
    let m = 0;
    for (let k = 1; k < T.length; k++) if (T[k].p[0] > T[m].p[0]) m = k;
    const h = T[m].p; let mieux = -1, dist = Infinity;
    for (let k = 0; k < C.length; k++) {
      const c = C[k].p, d = (c[0] - h[0]) ** 2 + (c[1] - h[1]) ** 2;
      if (d >= dist) continue;
      let libre = true;
      for (let e = 0, f = C.length - 1; e < C.length && libre; f = e++) {
        const a = C[f].p, b = C[e].p;
        if (a === c || b === c || (a[0] === c[0] && a[1] === c[1]) || (b[0] === c[0] && b[1] === c[1])) continue;
        if (cote(h, c, a) > 0 !== cote(h, c, b) > 0 && cote(a, b, h) > 0 !== cote(a, b, c) > 0) libre = false;
      }
      if (libre) { mieux = k; dist = d; }
    }
    if (mieux < 0) continue;
    C = [...C.slice(0, mieux + 1), ...T.slice(m), ...T.slice(0, m + 1), ...C.slice(mieux)];
  }
  return { C, tous };
}
// Découpe un contour en triangles, en retirant une « oreille » après l'autre
function triangule(P, trous) {
  const { C, tous } = relie(P, trous), S = [], n = C.length;
  if (n < 3) return { S, tous };
  const av = new Int32Array(n), ap = new Int32Array(n);
  for (let i = 0; i < n; i++) { av[i] = (i + n - 1) % n; ap[i] = (i + 1) % n; }
  let reste = n, i = 0, echecs = 0, large = false;
  while (reste > 3) {
    const a = C[av[i]].p, b = C[i].p, c = C[ap[i]].p, s = cote(a, b, c);
    let ok = s > 1e-9 || large;
    if (ok && !large) {
      const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]);
      for (let k = ap[ap[i]]; k !== av[i]; k = ap[k]) {
        const q = C[k].p;
        if (q[0] < x0 || q[0] > x1 || q[1] < y0 || q[1] > y1 || (q[0] === a[0] && q[1] === a[1]) || (q[0] === b[0] && q[1] === b[1]) || (q[0] === c[0] && q[1] === c[1])) continue;
        if (cote(a, b, q) >= 0 && cote(b, c, q) >= 0 && cote(c, a, q) >= 0) { ok = false; break; }
      }
    } else if (!ok && Math.abs(s) <= 1e-9) { // point aligné : il ne fait pas de surface
      ap[av[i]] = ap[i]; av[ap[i]] = av[i]; reste--; i = ap[i]; echecs = 0; continue;
    }
    if (ok) { S.push(C[av[i]].i, C[i].i, C[ap[i]].i); ap[av[i]] = ap[i]; av[ap[i]] = av[i]; reste--; i = ap[ap[i]]; echecs = 0; large = false; } else { i = ap[i]; if (++echecs > reste) { large = true; echecs = 0; } }
  }
  S.push(C[av[i]].i, C[i].i, C[ap[i]].i);
  return { S, tous };
}

const alea = (x, y, k = 0) => { let h = Math.imul(Math.round(x) + 7919 * k, 374761393) + Math.imul(Math.round(y), 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Tableaux qui grandissent tout seuls
class Sac {
  constructor() { this.nv = 0; this.ni = 0; this.taille(4096, 8192); }
  taille(v, i) {
    const neuf = { P: new Int16Array(v * 4), N: new Int8Array(v * 4), U: new Uint16Array(v * 2), S: new Uint8Array(v * 4), I: new Uint32Array(i) };
    for (const k in neuf) { if (this[k]) neuf[k].set(this[k]); this[k] = neuf[k]; }
    this.mv = v; this.mi = i;
  }
  place(v, i) { if (this.nv + v > this.mv || this.ni + i > this.mi) this.taille(Math.max(this.mv * 2, this.nv + v), Math.max(this.mi * 2, this.ni + i)); }
  // x, y, z en mètres ; n : direction de la face ; genre : 0 mur, 1 toit pris dans la photo, 2 toit en pente
  point(x, y, z, nx, ny, nz, genre, u, v, S) {
    const k = this.nv * 4;
    this.P[k] = Math.round(x * DM); this.P[k + 1] = Math.round(y * DM); this.P[k + 2] = Math.round(z * DM);
    this.N[k] = nx * 127; this.N[k + 1] = ny * 127; this.N[k + 2] = nz * 127; this.N[k + 3] = genre;
    this.U[k / 2] = Math.max(0, Math.min(65535, u * DM)); this.U[k / 2 + 1] = Math.max(0, Math.min(65535, v * DM));
    this.S.set(S, k);
    return this.nv++;
  }
  fin() { return { P: this.P.slice(0, this.nv * 4), N: this.N.slice(0, this.nv * 4), U: this.U.slice(0, this.nv * 2), S: this.S.slice(0, this.nv * 4), I: this.I.slice(0, this.ni) }; }
}

// Remplit une grille n × n : une case prend la valeur « val » si son centre est dans la forme (contours et cours compris)
function remplis(G, n, L, anneaux, val, plus) {
  let y0 = Infinity, y1 = -Infinity;
  for (const A of anneaux) for (const [, y] of A) { y0 = Math.min(y0, -y); y1 = Math.max(y1, -y); }
  const p = L / n;
  for (let j = Math.max(0, Math.floor(y0 / p - 0.5)); j <= Math.min(n - 1, Math.ceil(y1 / p)); j++) {
    const y = -(j + 0.5) * p, X = [];
    for (const A of anneaux) for (let i = 0, k = A.length - 1; i < A.length; k = i++) { const a = A[k], b = A[i]; if (a[1] > y !== b[1] > y) X.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])); }
    X.sort((a, b) => a - b);
    for (let i = 0; i + 1 < X.length; i += 2) for (let c = Math.max(0, Math.ceil(X[i] / p - 0.5)); c <= Math.min(n - 1, Math.floor(X[i + 1] / p - 0.5)); c++) { const k = j * n + c; if (!plus || G[k] < val) G[k] = val; }
  }
}

// ---------------------------------------------------------------------
// La tour Eiffel : les données n'en ont que l'enveloppe, comme un immeuble plein. On la dessine poutre par poutre
// ---------------------------------------------------------------------
const EIFFEL = [2.294481, 48.858370];
// [hauteur, demi-largeur de la tour, largeur d'un pilier], en mètres
const PROFIL = [[0, 62.4, 25], [28, 46.5, 19.5], [57.6, 34, 15], [85, 25.2, 12.4], [115.7, 18.5, 10.4], [150, 12.6, 9], [190, 8.4, 8.4], [235, 6, 6], [276, 4.6, 4.6]];
const profil = (z) => { let i = 0; while (i < PROFIL.length - 2 && z > PROFIL[i + 1][0]) i++; const a = PROFIL[i], b = PROFIL[i + 1], u = Math.min(1, (z - a[0]) / (b[0] - a[0])); return [a[1] * (b[1] / a[1]) ** u, a[2] * (b[2] / a[2]) ** u]; };
function eiffel(sac, cx, cy, pied, niveau) {
  const S = [128, 5, 178, 128], q = Math.SQRT1_2, pose = ([x, y, z]) => [cx + (x - y) * q, cy + (x + y) * q, pied + z]; // un pilier vers chaque point cardinal
  const poutre = (A0, B0, e) => {
    const A = pose(A0), B = pose(B0), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
    const m = Math.hypot(d[0], d[1]), a = m < 0.05 ? [1, 0, 0] : [-d[1] / m, d[0] / m, 0], b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], o = e / 2;
    for (const [n, t, s] of [[a, b, 1], [a, b, -1], [b, a, 1], [b, a, -1]]) {
      const k = sac.nv; sac.place(4, 6);
      for (const [P, z, c] of [[A, A0[2], -1], [A, A0[2], 1], [B, B0[2], 1], [B, B0[2], -1]]) sac.point(P[0] + (n[0] * s + t[0] * c) * o, P[1] + (n[1] * s + t[1] * c) * o, P[2] + (n[2] * s + t[2] * c) * o, n[0] * s, n[1] * s, n[2] * s, 0, 0, z + 2, S);
      sac.I.set((n === a) === (s > 0) ? [k, k + 1, k + 2, k, k + 2, k + 3] : [k, k + 2, k + 1, k, k + 3, k + 2], sac.ni); sac.ni += 6;
    }
  };
  const etages = []; for (let z = 0; z < 276; z += Math.max(6.5, profil(z)[1] * (niveau ? 0.85 : 0.6))) etages.push(z); etages.push(276);
  const coins = (z, sx, sy) => { const [h, w] = profil(z); return [[h, h], [h - w, h], [h - w, h - w], [h, h - w]].map(([x, y]) => [x * sx, y * sy, z]); };
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (let i = 0; i + 1 < etages.length; i++) {
    const z0 = etages[i], z1 = etages[i + 1], A = coins(z0, sx, sy), B = coins(z1, sx, sy), gros = z0 < 57 ? 1.9 : z0 < 115 ? 1.4 : 1, fin = gros * 0.5;
    for (let j = 0; j < 4; j++) {
      const m = (j + 1) % 4; poutre(A[j], B[j], gros);
      if (z0 >= 190 && (j === 1 || j === 2)) continue; // en haut, les quatre piliers n'en font plus qu'un
      poutre(B[j], B[m], fin); poutre(A[j], B[m], fin); poutre(A[m], B[j], fin);
    }
  }
  // Les trois étages, la cabine du sommet et l'antenne
  const plateau = (z, l, e) => { for (const y of [-1, -0.5, 0, 0.5, 1]) { poutre([-l, y * l, z], [l, y * l, z], e); poutre([y * l, -l, z], [y * l, l, z], e); } const n = Math.ceil((2 * l) / e); for (let i = 0; i < n; i++) poutre([-l, -l + (i + 0.5) * e, z + e * 0.3], [l, -l + (i + 0.5) * e, z + e * 0.3], e * 1.04); };
  plateau(57.6, 35.4, 4.6); plateau(115.7, 20.4, 3.8); plateau(276, 7.2, 3); poutre([0, 0, 279], [0, 0, 289], 9.5); poutre([0, 0, 289], [0, 0, 301], 4.2); poutre([0, 0, 301], [0, 0, 330], 1.4);
  // Les quatre grands arcs, sous le premier étage
  for (const f of [0, 1, 2, 3]) for (const [R, e] of [[37, 1.5], [41, 1]]) {
    let avant = null;
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI, x = R * Math.cos(a), z = 9 + R * 0.93 * Math.sin(a), y = profil(z)[0] - 0.8, P = [[x, y, z], [-y, x, z], [-x, -y, z], [y, -x, z]][f]; if (avant) poutre(avant, P, e); avant = P; }
  }
}

// ---------------------------------------------------------------------
// Chalet des Alpes : bas crépi, haut en bois, toit à deux pans qui déborde, balcon et cheminée. Le toit suit n'importe quel contour
// ---------------------------------------------------------------------
const PENTE = 0.42;
// Contour écarté de d mètres vers l'extérieur (sens direct)
const ecarte = (P, d) => P.map((p, i) => {
  const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], la = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
  const n1 = [(p[1] - a[1]) / la, (a[0] - p[0]) / la], n2 = [(b[1] - p[1]) / lb, (p[0] - b[0]) / lb], k = d / Math.max(0.45, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
  return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
});
function chalet(sac, { P, a, h, g, k, pied, z0, niveau, sol }) {
  // Sens du faîte : le grand côté ; pour un chalet presque carré, la pente du terrain, car la façade regarde la vallée
  let m = null;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1.5) continue;
    const f = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], F = P.map((v) => v[0] * f[0] + v[1] * f[1]), S = P.map((v) => v[1] * f[0] - v[0] * f[1]), f0 = Math.min(...F), f1 = Math.max(...F), s0 = Math.min(...S), s1 = Math.max(...S);
    if (!m || (f1 - f0) * (s1 - s0) < m.a) m = { a: (f1 - f0) * (s1 - s0), f, f0, f1, s0, s1 };
  }
  if (!m) return null;
  const c0 = [(m.f0 + m.f1) / 2, (m.s0 + m.s1) / 2], cx = m.f[0] * c0[0] - m.f[1] * c0[1], cy = m.f[1] * c0[0] + m.f[0] * c0[1], gx = sol(cx + 8, cy) - sol(cx - 8, cy), gy = sol(cx, cy + 8) - sol(cx, cy - 8);
  let f = m.f, demi = (m.s1 - m.s0) / 2, long = (m.f1 - m.f0) / 2; const rap = long / demi;
  if (rap < 1 / 1.4 || (rap < 1.4 && Math.abs(gx * f[0] + gy * f[1]) < Math.abs(gy * f[0] - gx * f[1]))) { f = [-f[1], f[0]]; [demi, long] = [long, demi]; }
  if (gx * f[0] + gy * f[1] > 0) f = [-f[0], -f[1]]; // f : vers le bas de la pente
  const s = (q) => (q[1] - cy) * f[0] - (q[0] - cx) * f[1], bord = h, faite = h + demi * PENTE, haut = (q) => faite - Math.abs(s(q)) * PENTE, oct = (v) => Math.min(128, Math.max(1, Math.round(v))), T = [Math.floor(g * 255), 6, oct(faite), Math.floor(k * 255)];
  const quad = (A, n, genre, uv, S) => { const i = sac.nv; sac.place(4, 6); A.forEach((q, j) => sac.point(q[0], q[1], pied + q[2], n[0], n[1], n[2], genre, uv[j][0], uv[j][1], S)); sac.I.set([i, i + 1, i + 2, i, i + 2, i + 3], sac.ni); sac.ni += 6; };
  // Murs : ils montent jusqu'au toit ; un pignon est coupé en deux sous le faîte
  let u = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.3) continue;
    const n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], pignon = Math.abs(n[0] * f[0] + n[1] * f[1]) > 0.7, sp = s(p), sq = s(q), M = sp * sq < -0.01 ? [p, [p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)], q] : [p, q], v0 = Math.max(0, z0 - pied + 2);
    for (let j = 0; j + 1 < M.length; j++) { const [x, y] = [M[j], M[j + 1]], hx = haut(x), hy = haut(y), d = Math.hypot(y[0] - x[0], y[1] - x[1]), ux = pignon ? 100 + s(x) : u, uy = pignon ? 100 + s(y) : u + d; quad([[...x, z0 - pied], [...y, z0 - pied], [...y, hy], [...x, hx]], n, 0, [[ux, v0], [uy, v0], [uy, hy + 2], [ux, hx + 2]], [T[0], pignon ? 7 : 6, oct(pignon ? faite : (hx + hy) / 2), T[3]]); u += d; }
    // Balcon en bois sur la façade qui regarde la vallée
    if (!niveau && pignon && n[0] * f[0] + n[1] * f[1] > 0 && l > 5 && bord > 4.4) {
      const e = 1.15, t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], o = (x, y) => [p[0] + t[0] * x + n[0] * y, p[1] + t[1] * x + n[1] * y];
      for (let z = 2.75; z < bord - 1.4 || z < 3; z += 2.8) {
        const A = o(0.35, e), Bq = o(l - 0.35, e), A0 = o(0.35, 0), B0 = o(l - 0.35, 0), w = [[0, 0], [l, 0], [l, 1], [0, 1]], moins = [-n[0], -n[1], 0];
        quad([[...A, z - 0.15], [...Bq, z - 0.15], [...Bq, z + 0.95], [...A, z + 0.95]], n, 4, w, T); quad([[...Bq, z - 0.15], [...A, z - 0.15], [...A, z + 0.95], [...Bq, z + 0.95]], moins, 4, w, T);
        quad([[...A0, z - 0.15], [...A, z - 0.15], [...A, z + 0.95], [...A0, z + 0.95]], [-t[0], -t[1], 0], 4, w, T); quad([[...Bq, z - 0.15], [...B0, z - 0.15], [...B0, z + 0.95], [...Bq, z + 0.95]], [t[0], t[1], 0], 4, w, T); quad([[...A0, z - 0.15], [...B0, z - 0.15], [...Bq, z - 0.15], [...A, z - 0.15]], [0, 0, -1], 4, w, T);
      }
    }
  }
  // Toit : le contour élargi, coupé en deux le long du faîte
  const R = ecarte(P, a > 60 ? 1.15 : 0.4), ep = 0.32;
  for (const c of [1, -1]) {
    const Q = []; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length], x = s(p) * c, y = s(q) * c; if (x >= 0) Q.push(p); if (x * y < 0) Q.push([p[0] + ((q[0] - p[0]) * x) / (x - y), p[1] + ((q[1] - p[1]) * x) / (x - y)]); }
    if (Q.length < 3 || Math.abs(aire(Q)) < 0.5) continue;
    const { S: tri, tous } = triangule(Q, []), l = Math.hypot(1, PENTE), n = [(-f[1] * c * PENTE) / l, (f[0] * c * PENTE) / l, 1 / l];
    let i0 = sac.nv; sac.place(tous.length, tri.length); for (const q of tous) sac.point(q[0], q[1], pied + haut(q) + ep, ...n, 3, 200 + (q[0] - cx) * f[0] + (q[1] - cy) * f[1], 60 - s(q) * c, T); for (const t of tri) sac.I[sac.ni++] = i0 + t;
    if (niveau) continue;
    i0 = sac.nv; sac.place(tous.length, tri.length); for (const q of tous) sac.point(q[0], q[1], pied + haut(q), -n[0], -n[1], -n[2], 4, 0, 5, T); for (let t = 0; t < tri.length; t += 3) { sac.I[sac.ni++] = i0 + tri[t]; sac.I[sac.ni++] = i0 + tri[t + 2]; sac.I[sac.ni++] = i0 + tri[t + 1]; }
  }
  if (niveau < 2) for (let i = 0; i < R.length; i++) { // rives
    const p = R[i], q = R[(i + 1) % R.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, sp = s(p), sq = s(q), M = sp * sq < -0.01 ? [p, [p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)], q] : [p, q];
    for (let j = 0; j + 1 < M.length; j++) { const x = M[j], y = M[j + 1]; quad([[...x, haut(x)], [...y, haut(y)], [...y, haut(y) + ep], [...x, haut(x) + ep]], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], 4, [[0, 5], [0, 5], [0, 5], [0, 5]], T); }
  }
  if (!niveau && a > 60) { // cheminée
    const x = cx + f[0] * long * (g - 0.5) - f[1] * demi * 0.35, y = cy + f[1] * long * (g - 0.5) + f[0] * demi * 0.35, r = 0.42, C = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([i, j]) => [x + i * f[0] - j * f[1], y + i * f[1] + j * f[0]]), z = haut([x, y]), t = faite + 0.9, Sc = [T[0], 4, oct(t), T[3]];
    if (dedans(P, x, y)) { for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4], l = 2 * r; quad([[...p, z], [...q, z], [...q, t], [...p, t]], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], 0, [[0, 20], [1, 20], [1, 20], [0, 20]], Sc); } quad(C.map((q) => [...q, t]), [0, 0, 1], 3, [[0, 0], [0, 0], [0, 0], [0, 0]], T); }
  }
  return (bord + faite) / 2;
}

// ---------------------------------------------------------------------
// Un carré complet
// ---------------------------------------------------------------------
const lus = new Map(); // derniers carrés lus, pour changer de finesse sans redemander
async function carre(url) {
  const deja = lus.get(url);
  if (deja) { lus.delete(url); lus.set(url, deja); return deja; }
  const r = await fetch(url);
  if (r.status !== 404 && r.status !== 204 && !r.ok) throw new Error(`HTTP ${r.status}`);
  const c = r.status === 200 ? lisCarre(new Uint8Array(await r.arrayBuffer()), ['building', 'aeroway', 'landcover', 'landuse', 'park', 'water']) : {};
  lus.set(url, c);
  if (lus.size > 48) lus.delete(lus.keys().next().value);
  return c;
}

// q : { url, L (côté du carré, m), H (hauteurs du sol, n × n points, m), n, niveau (0 près, 1, 2 loin), arbres (nombre au plus), sauf (contours où les bâtiments sont dessinés ailleurs) }
async function fabrique({ url, L, H, n, niveau, arbres, sauf = [] }) {
  const c = await carre(url);
  const zero = Math.min(...H), sac = new Sac();
  const sol = (x, y) => { // hauteur du sol dans le carré, au-dessus du point le plus bas
    const u = Math.max(0, Math.min(n - 1.001, (x / L) * (n - 1))), v = Math.max(0, Math.min(n - 1.001, (-y / L) * (n - 1))), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i;
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b - zero;
  };
  const metres = (couche, t) => t.map(([x, y]) => [(x / couche.etendue) * L, (-y / couche.etendue) * L]);
  const N = 160, hauts = new Uint16Array(N * N); // hauteur des immeubles, en décimètres au-dessus de « zero »
  // Mer, lacs, fleuves et rivières (sans les piscines ni les ruisseaux à sec)
  const eau = new Uint8Array(N * N), eaux = (c.water?.objets || []).filter((o) => o.type === 3 && !/pool/.test(o.p.class || '') && !+o.p.intermittent).map((o) => o.traits.map((t) => metres(c.water, t)));
  for (const A of eaux) remplis(eau, N, L, A, 1, true);
  // Terrain de l'aéroport : les grands bâtiments sans hauteur connue y sont des aérogares et des hangars
  const aero = c.aeroway, terrains = (aero?.objets || []).filter((o) => o.type === 3 && o.p.class === 'aerodrome').flatMap((o) => o.traits.map((t) => metres(aero, t)));
  const [mini, tol] = [[7, 0.35], [55, 1.2], [300, 3.5]][niveau], balises = [], perches = [], appuis = [];

  const [, X, Y] = /\/14\/(\d+)\/(\d+)/.exec(url) || [], tE = EIFFEL[1] * (Math.PI / 180), ex = ((EIFFEL[0] + 180) / 360 * 16384 - X) * L, ey = -((1 - Math.log(Math.tan(tE) + 1 / Math.cos(tE)) / Math.PI) / 2 * 16384 - Y) * L;
  const lonC = (+X + 0.5) / 16384 * 360 - 180, latC = Math.atan(Math.sinh(Math.PI * (1 - (2 * (+Y + 0.5)) / 16384))) * (180 / Math.PI), alpes = lonC > 5.6 && lonC < 16.2 && latC > 43.7 && latC < 48;
  const fer = ex > 0 && ex < L && ey < 0 && ey > -L;

  const B = c.building;
  for (const o of B?.objets || []) {
    if (o.type !== 3) continue;
    const dit = o.p.render_height, h0 = dit == null ? 5 : dit, min = o.p.render_min_height || 0;
    if (h0 - min < 1.5) continue;
    // Contours, puis cours intérieures : le sens de rotation les distingue
    const blocs = [];
    for (const t of o.traits) {
      let P = metres(B, t); const a = aire(P);
      if (Math.abs(a) < (niveau && h0 > 28 ? mini / 3 : mini)) { if (a < 0 && blocs.length) blocs[blocs.length - 1].k++; continue; }
      const brut = P; P = simplifie(P, tol); if (P.length < 3) continue;
      if (a < 0) blocs.push({ P, trous: [], a: -a, brut }); // l'axe y est retourné : un contour tourne à l'envers
      else if (blocs.length && niveau < 2) blocs[blocs.length - 1].trous.push(P);
    }
    for (const { P: P0, trous, a } of blocs) {
      const P = P0.slice().reverse(), T = trous.map((t) => t.slice().reverse()); // contour dans le sens direct
      let cx = 0, cy = 0; for (const [x, y] of P) { cx += x; cy += y; } cx /= P.length; cy /= P.length;
      if (cx < -2 || cy > 2 || cx >= L + 2 || cy <= -L - 2) continue; // il appartient au carré voisin
      if (cx < 0 || cy > 0 || cx >= L || cy <= -L) continue;
      if (fer && Math.hypot(cx - ex, cy - ey) < 75) continue;
      const champ = terrains.some((t) => dedans(t, cx, cy)), g = alea(cx, cy);
      let h = h0;
      if (champ && dit != null && dit <= 5.01 && a > 900) h = a > 6000 ? 17 : 11; // hauteur inconnue : celle d'une aérogare ou d'un hangar courant
      else if (dit == null || dit === 5) h = a > 1500 ? 8 : 4.6 + g * 3.2; // hauteur inconnue : une maison
      h = h <= 128 ? Math.max(2, Math.round(h * 2) / 2) : 128 + Math.min(127, Math.round((h - 128) / 4)) * 4; // la façade reçoit la même hauteur, sur un octet
      let bas = Infinity; for (const [x, y] of P) bas = Math.min(bas, sol(x, y));
      const pied = sol(cx, cy), z1 = pied + h, z0 = min > 0.5 ? pied + min : Math.min(bas, pied) - 2;
      if (z1 > 3200) continue;
      if (sauf.some((t) => dedans(t, cx, cy))) { remplis(hauts, N, L, [P, ...T], Math.round(z1 * DM), true); continue; } // on peut toujours le heurter
      // Genre de façade : 0 pierre ou enduit, 1 bureaux vitrés, 2 bardage d'aéroport ou d'usine, 3 tour de contrôle, 4 mur nu (colonne, cheminée, édicule), 5 fer (tour Eiffel), 6 et 7 chalet (long pan, pignon)
      const tour = champ && h > 26 && a < 900 && min < 1; // tour de contrôle : un pied étroit, une vigie vitrée en haut
      const genre = tour ? 3 : a < 26 || h > 5 * Math.sqrt(a) && a < 160 ? 4 : champ || (a > 2500 && h < 16) ? 2 : g > (h > 90 ? 0.2 : h > 50 ? 0.5 : h > 24 ? 0.9 : 2) ? 1 : 0;
      if (alpes && zero + pied > 760 && !champ && !T.length && min < 0.5 && a < 1900 && h < 26 && genre !== 1 && genre !== 2) {
        const moyen = chalet(sac, { P, a, h: a < 45 ? Math.min(h, 2.6 + g) : dit == null || dit === 5 ? h : Math.max(4.6, h * 0.88), g, k: alea(cx, cy, 3), pied, z0, niveau, sol });
        if (moyen) { remplis(hauts, N, L, [P], Math.round((pied + moyen) * DM), true); continue; }
      }
      const S = [Math.floor(g * 255), genre, h <= 128 ? Math.round(h) : 128 + Math.round((h - 128) / 4), Math.floor(alea(cx, cy, 3) * 255)];
      const murs = (R, z0, z1, min, h) => {
        let u = 0;
        for (let i = 0; i < R.length; i++) {
          const p = R[i], q = R[(i + 1) % R.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
          if (l < 0.3) continue;
          const nx = dy / l, ny = -dx / l, k = sac.nv, v0 = min > 0.5 ? min + 2 : Math.max(0, z0 - pied + 2); // v : hauteur au-dessus du sol, plus 2 m
          sac.place(4, 6);
          sac.point(p[0], p[1], z0, nx, ny, 0, 0, u, v0, S); sac.point(q[0], q[1], z0, nx, ny, 0, 0, u + l, v0, S);
          sac.point(q[0], q[1], z1, nx, ny, 0, 0, u + l, h + 2, S); sac.point(p[0], p[1], z1, nx, ny, 0, 0, u, h + 2, S);
          sac.I.set([k, k + 1, k + 2, k, k + 2, k + 3], sac.ni); sac.ni += 6;
          u = (u + l) % 6000;
        }
      };
      if (tour) { // le contour connu est celui de la vigie, l'étage le plus large
        const k = Math.min(1, Math.max(0.42, 6.5 / Math.sqrt(a / Math.PI))), etage = Math.min(15, h * 0.3), serre = (f) => P.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]);
        murs(serre(k), z0, z1 - etage + 0.5, 0, h - etage); murs(P, z1 - etage, z1, h - etage, h);
        const { S: tri, tous } = triangule(P, []), k0 = sac.nv; sac.place(tous.length, tri.length); for (const [x, y] of tous) sac.point(x, y, z1 - etage, 0, 0, -1, 2, 0, 0, S); for (const q of tri) sac.I[sac.ni++] = k0 + q;
      } else { murs(P, z0, z1, min, h); for (const t of T) murs(t, z0, z1, min, h); }
      // Petite maison à quatre côtés : toit en pente à quatre pans
      if (niveau < 2 && P.length === 4 && !T.length && a < 320 && h < 13 && genre === 0) {
        const l = [0, 1, 2, 3].map((i) => Math.hypot(P[(i + 1) % 4][0] - P[i][0], P[(i + 1) % 4][1] - P[i][1])), d = l[0] + l[2] >= l[1] + l[3] ? 0 : 1; // d : un des deux longs côtés
        const A = P[d], Bq = P[(d + 1) % 4], Cq = P[(d + 2) % 4], D = P[(d + 3) % 4], m = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
        const larg = (l[(d + 1) % 4] + l[(d + 3) % 4]) / 2, lon = (l[d] + l[(d + 2) % 4]) / 2, r = Math.min(0.42, (larg * 0.42) / lon), g0 = m(A, D, 0.5), d0 = m(Bq, Cq, 0.5), F0 = m(g0, d0, r), F1 = m(g0, d0, 1 - r), zf = z1 + Math.min(4.5, larg * 0.3);
        const pan = (pts) => {
          const [p, q, s] = pts, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - p[0], vy = s[1] - p[1], vz = s[2] - p[2];
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const e = Math.hypot(nx, ny, nz) || 1; nx /= e; ny /= e; nz /= e;
          const k = sac.nv; sac.place(4, 6); for (const w of pts) sac.point(w[0], w[1], w[2], nx, ny, nz, 2, 0, 0, S);
          for (let i = 2; i < pts.length; i++) { sac.I.set([k, k + i - 1, k + i], sac.ni); sac.ni += 3; }
        };
        const a3 = [...A, z1], b3 = [...Bq, z1], c3 = [...Cq, z1], d3 = [...D, z1], e3 = [...F0, zf], f3 = [...F1, zf];
        pan([a3, b3, f3, e3]); pan([c3, d3, e3, f3]); pan([b3, c3, f3]); pan([d3, a3, e3]);
      } else {
        const { S: tri, tous } = triangule(P, T), k = sac.nv;
        sac.place(tous.length, tri.length);
        for (const [x, y] of tous) sac.point(x, y, z1, 0, 0, 1, 1, 0, 0, S);
        for (const t of tri) sac.I[sac.ni++] = k + t;
      }
      if (min > 8) perches.push({ P, cx, cy, pied, min, a, S, z0: Math.min(bas, pied) - 2 }); else if (h > 8) appuis.push({ P, h });
      if (min < 0.5) remplis(hauts, N, L, [P, ...T], Math.round(z1 * DM), true);
      if ((h > 95 || tour) && niveau < 2) balises.push(cx, cy, z1 + 1.5); // feux rouges sur les plus hautes tours
    }
  }

  if (fer) {
    const pied = sol(ex, ey); eiffel(sac, ex, ey, pied, niveau); balises.push(ex, ey, pied + 331);
    for (let z = 0; z < 330; z += 12) { const l = z > 276 ? 4 : profil(z)[0]; remplis(hauts, N, L, [[[ex, ey - l * 1.414], [ex + l * 1.414, ey], [ex, ey + l * 1.414], [ex - l * 1.414, ey]]], Math.round((pied + z + 12) * DM), true); }
  }

  // Étage perché sans rien dessous (vigie d'une tour de contrôle dont le pied manque dans les données) : on ajoute son pied
  for (const { P, cx, cy, pied, min, a, S, z0 } of perches) {
    if (appuis.some((q) => q.h > min - 4 && dedans(q.P, cx, cy)) || perches.some((q) => q.min < min - 1 && dedans(q.P, cx, cy))) continue;
    const k = Math.min(0.6, 7 / Math.sqrt(a)), n = P.length;
    for (let i = 0; i < n; i++) {
      const [p, q] = [P[i], P[(i + 1) % n]].map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, ny = (p[0] - q[0]) / l, i0 = sac.nv, T = [S[0], 2, 5, S[3]];
      sac.place(4, 6); sac.point(p[0], p[1], z0, nx, ny, 0, 0, 0, 0, T); sac.point(q[0], q[1], z0, nx, ny, 0, 0, l, 0, T); sac.point(q[0], q[1], pied + min, nx, ny, 0, 0, l, min + 2, T); sac.point(p[0], p[1], pied + min, nx, ny, 0, 0, 0, min + 2, T);
      sac.I.set([i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3], sac.ni); sac.ni += 6;
    }
  }

  // Arbres : grille un peu dérangée, dans les bois et les parcs, jamais sur un immeuble ni sur l'aéroport
  const plantes = [];
  if (arbres > 0) {
    const M = 256, G = new Uint8Array(M * M), bois = c.landcover, p = L / M;
    for (const o of bois?.objets || []) if (o.type === 3) {
      const k = o.p.class === 'wood' ? 255 : /^(park|garden|cemetery|recreation_ground|village_green|golf_course|scrub|heath)$/.test(o.p.subclass) ? 22 : 0;
      if (k) remplis(G, M, L, o.traits.map((t) => metres(bois, t)), k, true);
    }
    if (terrains.length) remplis(G, M, L, terrains, 0, false);
    for (const A of eaux) remplis(G, M, L, A, 0, false); // un parc au bord de l'eau va parfois jusque dans l'eau
    const L2 = [];
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const g = G[j * M + i]; if (!g || alea(i, j, 5) * 255 >= g) continue;
      const x = (i + 0.1 + 0.8 * alea(i, j, 6)) * p, y = -(j + 0.1 + 0.8 * alea(i, j, 7)) * p;
      if (hauts[Math.floor((-y / L) * N) * N + Math.floor((x / L) * N)]) continue;
      L2.push([x, y, alea(i, j, 8), alea(i, j, 9)]);
    }
    const garde = Math.min(1, arbres / L2.length), gros = Math.min(1.25, 1 / Math.sqrt(garde)); // moins d'arbres au loin, mais plus larges
    for (const [x, y, a, b] of L2) if (b < garde) plantes.push(x * DM, y * DM, sol(x, y) * DM, Math.min(255, (0.62 + 0.75 * a) * gros * 100));
  }
  const voies = niveau < 2 ? (aero?.objets || []).filter((o) => o.type === 2 && /^taxi/.test(o.p.class)).flatMap((o) => o.traits.map((t) => metres(aero, t).flat())) : [];
  return { ...sac.fin(), zero, cases: N, hauts, eau, arbres: Int16Array.from(plantes), voies, balises };
}

if (typeof self !== 'undefined' && typeof window === 'undefined' && self.postMessage) {
  self.onmessage = async ({ data }) => {
    try {
      const r = await fabrique(data);
      self.postMessage({ id: data.id, ...r }, [r.P.buffer, r.N.buffer, r.U.buffer, r.S.buffer, r.I.buffer, r.hauts.buffer, r.eau.buffer, r.arbres.buffer]);
    } catch (e) { self.postMessage({ id: data.id, erreur: String(e) }); }
  };
}
