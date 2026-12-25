// =====================================================================
//  Pièces des avions de combat : pilote, siège, train, tuyères, missiles, bidons (voir chasseurs.mjs)
//
//  Une pièce est un maillage { pos, nor, idx } dans le repère de sculpture.mjs :
//  x vers l'aile gauche, y vers le haut, s = distance depuis le nez, vers l'arrière, en mètres.
//  Aucune dépendance.
// =====================================================================
import { RAD, borne, lerp, lisser, sub, plus, cross, dot, norme, mel, courbe, capsule, boule, bloc, fondre, unir, creuser, garder, sculpte, simplifie, habille, profil } from './sculpture.mjs';

// Couleur « #rrggbb » → nombres linéaires, comme les attend le format glTF
export const teinte = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

// Peint une pièce, point par point. c : « #hex » ou fonction (point, normale) → « #hex » ou [r, v, b].
// La couleur suit ensuite la pièce quand on la déplace ; une pièce pas encore peinte s'écrit { piece, c }
export function peint(piece, c) {
  if (!c) return piece; const n = piece.pos.length / 3, col = [], fixe = typeof c === 'function' ? null : typeof c === 'string' ? teinte(c) : c;
  for (let i = 0; i < n; i++) { let q = fixe || c([piece.pos[i * 3], piece.pos[i * 3 + 1], piece.pos[i * 3 + 2]], [piece.nor[i * 3], piece.nor[i * 3 + 1], piece.nor[i * 3 + 2]]); if (typeof q === 'string') q = teinte(q); col.push(...q); }
  return { ...piece, col };
}
const cuit = (p) => (p.piece ? peint(p.piece, p.c) : p);

// Un lot : tout ce qui partage la même matière
export class Lot {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.tag = []; }
  // couleur : « #hex » ou fonction (point, normale) → « #hex » ou [r, v, b] ; tag : étiquette des triangles (place sur l'image de peinture)
  ajoute(piece, couleur = '#ffffff', tag = 0) {
    if (Array.isArray(piece)) { for (const p of piece) this.ajoute(p, couleur, tag); return this; }
    const o = this.pos.length / 3, q = piece.piece ? cuit(piece) : piece, { pos, nor, idx, tri } = q, col = q.col || peint(q, couleur).col;
    for (const v of pos) this.pos.push(v); for (const v of nor) this.nor.push(v); for (const v of col) this.col.push(v); for (const i of idx) this.idx.push(o + i);
    for (let t = 0; t < idx.length / 3; t++) this.tag.push(typeof tag === 'function' ? tag(tri ? tri[t] : 0) : tag);
    return this;
  }
}

// ---------------------------------------------------------------------
// Formes de base
// ---------------------------------------------------------------------
// Triangles [[a, b, c], …] → pièce aux normales lissées, sauf aux arêtes de plus de « pli » degrés
export function lisse(tris, pli = 35) {
  const cle = (p) => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`, V = new Map(), cos = Math.cos(pli * RAD), pos = [], nor = [], idx = [], vus = new Map();
  tris = tris.filter(([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))) > 1e-10);
  const F = tris.map(([a, b, c]) => cross(sub(b, a), sub(c, a))), U = F.map(norme);
  tris.forEach((t, i) => t.forEach((p) => { const k = cle(p); if (!V.has(k)) V.set(k, []); V.get(k).push(i); }));
  tris.forEach((t, i) => { for (const p of t) {
    const k = cle(p); let n = [0, 0, 0]; for (const j of V.get(k)) if (dot(U[j], U[i]) > cos) n = plus(n, F[j]); n = norme(n);
    const q = `${k}|${n.map((v) => Math.round(v * 40)).join()}`; if (!vus.has(q)) { vus.set(q, pos.length / 3); pos.push(...p); nor.push(...n); } idx.push(vus.get(q));
  } });
  return { pos, nor, idx };
}
// Rangées de points → triangles. boucle : la dernière colonne rejoint la première
export function nappe(R, { boucle = false, envers = false } = {}) {
  const T = [], n = R[0].length;
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < (boucle ? n : n - 1); j++) {
    const k = (j + 1) % n, a = R[i][j], b = R[i][k], c = R[i + 1][k], d = R[i + 1][j];
    if (envers) T.push([a, d, b], [b, d, c]); else T.push([a, b, d], [b, c, d]);
  }
  return T;
}
export const unis = (...P) => { const o = { pos: [], nor: [], idx: [] }; for (const p of P.flat(9)) { const k = o.pos.length / 3; for (const v of p.pos) o.pos.push(v); for (const v of p.nor) o.nor.push(v); for (const i of p.idx) o.idx.push(i + k); } return o; };
// Déplace une pièce : agrandie (k), puis tournée (roule autour de l'axe avant-arrière, tangue : le haut part vers l'arrière, lacet : l'avant part à gauche), puis posée en (x, y, s)
export function place(piece, { x = 0, y = 0, s = 0, roule = 0, tangue = 0, lacet = 0, k = 1 } = {}) {
  if (Array.isArray(piece)) return piece.map((p) => place(p, { x, y, s, roule, tangue, lacet, k }));
  piece = cuit(piece);
  const K = Array.isArray(k) ? k : [k, k, k], tour = (v) => {
    let [a, b, c] = v, t; const R = roule * RAD, G = tangue * RAD, L = lacet * RAD;
    if (R) { t = a * Math.cos(R) + b * Math.sin(R); b = -a * Math.sin(R) + b * Math.cos(R); a = t; }
    if (G) { t = b * Math.cos(G) - c * Math.sin(G); c = b * Math.sin(G) + c * Math.cos(G); b = t; }
    if (L) { t = a * Math.cos(L) - c * Math.sin(L); c = a * Math.sin(L) + c * Math.cos(L); a = t; }
    return [a, b, c];
  };
  const o = { ...piece, pos: [], nor: [], idx: piece.idx };
  for (let i = 0; i < piece.pos.length; i += 3) {
    const p = tour([piece.pos[i] * K[0], piece.pos[i + 1] * K[1], piece.pos[i + 2] * K[2]]), n = norme(tour([piece.nor[i] / K[0], piece.nor[i + 1] / K[1], piece.nor[i + 2] / K[2]]));
    o.pos.push(p[0] + x, p[1] + y, p[2] + s); o.nor.push(...n);
  }
  return o;
}
export const miroir = (piece) => { if (Array.isArray(piece)) return piece.map(miroir); const p = cuit(piece); return { ...p, pos: p.pos.map((v, i) => (i % 3 ? v : -v)), nor: p.nor.map((v, i) => (i % 3 ? v : -v)) }; };
export const paire = (piece) => (Array.isArray(piece) ? [...piece, ...miroir(piece)] : [piece, miroir(piece)]);
// Pièce tournée autour de l'axe avant-arrière. Profil [[s, rayon], …], du centre avant jusqu'au centre arrière, en passant par l'extérieur.
// creux(angle, rang) : retrait local du rayon (volets d'une tuyère)
export function tour(P, n = 24, { pli = 32, creux, de = 0, a = 360 } = {}) {
  const plein = a - de >= 360, m = plein ? n : n + 1;
  return lisse(nappe(P.map(([s, r], i) => Array.from({ length: m }, (_, j) => { const t = (de + ((a - de) * j) / n) * RAD, q = Math.max(0, r - (creux && r > 0 ? creux(t, i, j) : 0)); return [q * Math.cos(t), q * Math.sin(t), s]; })), { boucle: plein }), pli);
}
// Amène une pièce faite le long de s (de 0 vers l'arrière) sur la droite a → b
export function oriente(piece, a, b) {
  const d = norme(sub(b, a)), u = norme(cross(Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], d)), v = cross(d, u), f = (x, y, s) => [0, 1, 2].map((i) => u[i] * x + v[i] * y + d[i] * s), o = { ...piece, pos: [], nor: [], idx: piece.idx };
  for (let i = 0; i < piece.pos.length; i += 3) { o.pos.push(...plus(f(piece.pos[i], piece.pos[i + 1], piece.pos[i + 2]), a)); o.nor.push(...f(piece.nor[i], piece.nor[i + 1], piece.nor[i + 2])); }
  return o;
}
export const tige = (a, b, r, r2 = r, n = 12) => { const l = Math.hypot(...sub(b, a)); return oriente(tour([[0, 0], [0, r], [l, r2], [l, 0]], n), a, b); };
export const bille = ([x, y, s], r, n = 12) => place(tour(Array.from({ length: (n >> 1) + 1 }, (_, i) => { const t = (i / (n >> 1)) * Math.PI; return [-Math.cos(t), Math.sin(t)]; }), n, { pli: 60 }), { x, y, s, k: r });
// Tuyau qui suit des points, arrondi entre eux
export function tuyau(points, r, n = 8, pas = 4) {
  const P = []; for (let i = 0; i + 1 < points.length; i++) { const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)]; for (let k = 0; k < pas; k++) { const t = k / pas, t2 = t * t, t3 = t2 * t; P.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); } } P.push(points[points.length - 1]);
  let u = null; const R = P.map((p, i) => { const d = norme(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])); u = norme(u ? sub(u, d.map((v) => v * dot(u, d))) : cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)); const v = cross(d, u), q = typeof r === 'function' ? r(i / (P.length - 1)) : r; return Array.from({ length: n }, (_, j) => { const t = (j / n) * 2 * Math.PI; return [0, 1, 2].map((k) => p[k] + q * (u[k] * Math.cos(t) + v[k] * Math.sin(t))); }); });
  const T = nappe(R, { boucle: true }), bout = (L, c, inv) => L.forEach((a, j) => { const b = L[(j + 1) % n]; T.push(inv ? [c, b, a] : [c, a, b]); }); bout(R[0], P[0], true); bout(R[R.length - 1], P[P.length - 1], false);
  return lisse(T, 50);
}
// Sonde de pression : un mât court, coudé vers l'avant. p : pied sur la peau, d : [dx, dy] vers l'extérieur, l : longueur du tube
export const sonde = ([x, y, s], [dx, dy], l = 0.16, r = 0.013) => tuyau([[x - dx * 0.2, y - dy * 0.2, s + 0.03], [x + dx * 0.55, y + dy * 0.55, s], [x + dx, y + dy, s - 0.045], [x + dx, y + dy, s - 0.045 - l * 0.5], [x + dx, y + dy, s - 0.045 - l]], (u) => lerp(r * 1.25, r * 0.62, u), 8, 3);
// Boîte aux bords adoucis. t : [haut, avant…] réduit le dessus (dépouille)
export function boite([cx, cy, cs], [lx, ly, ls], b = 0.008, { haut = 1, avant = 1 } = {}) { // l : demi-tailles
  b = Math.min(b, lx * 0.9, ly * 0.9, ls * 0.9); const T = [], pt = (i, j, k, axe) => { const r = [axe === 0 ? 0 : b, axe === 1 ? 0 : b, axe === 2 ? 0 : b], kx = j > 0 ? haut : 1, kk = k < 0 ? avant : 1; return [cx + i * (lx - r[0]) * kx * kk, cy + j * (ly - r[1]) * kk, cs + k * (ls - r[2]) * kx]; };
  const quad = (a, b2, c, d) => { const n = cross(sub(b2, a), sub(d, a)), m = mel(mel(a, b2, 0.5), mel(c, d, 0.5), 0.5); if (dot(n, sub(m, [cx, cy, cs])) > 0) T.push([a, b2, c], [a, c, d]); else T.push([a, c, b2], [a, d, c]); };
  for (const g of [-1, 1]) { quad(pt(g, -1, -1, 0), pt(g, 1, -1, 0), pt(g, 1, 1, 0), pt(g, -1, 1, 0)); quad(pt(-1, g, -1, 1), pt(1, g, -1, 1), pt(1, g, 1, 1), pt(-1, g, 1, 1)); quad(pt(-1, -1, g, 2), pt(1, -1, g, 2), pt(1, 1, g, 2), pt(-1, 1, g, 2)); }
  for (const g of [-1, 1]) for (const h of [-1, 1]) { quad(pt(g, h, -1, 0), pt(g, h, 1, 0), pt(g, h, 1, 1), pt(g, h, -1, 1)); quad(pt(g, -1, h, 0), pt(g, 1, h, 0), pt(g, 1, h, 2), pt(g, -1, h, 2)); quad(pt(-1, g, h, 1), pt(1, g, h, 1), pt(1, g, h, 2), pt(-1, g, h, 2)); }
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) { const a = pt(i, j, k, 0), b2 = pt(i, j, k, 1), c = pt(i, j, k, 2); T.push(dot(cross(sub(b2, a), sub(c, a)), [i, j, k]) > 0 ? [a, b2, c] : [a, c, b2]); }
  return lisse(T, 20);
}
// Découpe d'un polygone plan en triangles (méthode des oreilles). points : [[a, b], …] ; rend des rangs
export function oreilles(P) {
  const I = P.map((_, i) => i), T = [], air = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let s = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; }); if (s < 0) I.reverse();
  for (let g = 0; I.length > 3 && g < 9999; g++) {
    let ok = false;
    for (let i = 0; i < I.length; i++) { const a = I[(i + I.length - 1) % I.length], b = I[i], c = I[(i + 1) % I.length]; if (air(P[a], P[b], P[c]) <= 1e-12) continue; if (I.some((j) => j !== a && j !== b && j !== c && air(P[a], P[b], P[j]) >= 0 && air(P[b], P[c], P[j]) >= 0 && air(P[c], P[a], P[j]) >= 0)) continue; T.push([a, b, c]); I.splice(i, 1); ok = true; break; }
    if (!ok) I.splice(0, 1);
  }
  if (I.length === 3) T.push(I); return T;
}
// Plaque découpée : contour [[a, b], …], épaisseur e. repere(a, b, h) → point ; h va de −e/2 à e/2
export function plaque(C, e, repere, pli = 25) {
  const T = [], O = oreilles(C), P = (i, h) => repere(C[i][0], C[i][1], (h * e) / 2), n = C.length; let s = 0; C.forEach((p, i) => { const q = C[(i + 1) % n]; s += p[0] * q[1] - q[0] * p[1]; });
  const o = repere(0, 0, 0), dir = dot(cross(sub(repere(1, 0, 0), o), sub(repere(0, 1, 0), o)), sub(repere(0, 0, 1), o)) > 0;
  const tri = (a, b, c) => T.push(dir ? [a, b, c] : [a, c, b]);
  for (const [a, b, c] of O) { tri(P(a, 1), P(b, 1), P(c, 1)); tri(P(a, -1), P(c, -1), P(b, -1)); }
  for (let i = 0; i < n; i++) { const [a, b] = s > 0 ? [i, (i + 1) % n] : [(i + 1) % n, i]; tri(P(a, -1), P(b, -1), P(b, 1)); tri(P(a, -1), P(b, 1), P(a, 1)); }
  return lisse(T, pli);
}
// Tôle courbe : f(u, v) → point de la face du dessus (u, v de 0 à 1), épaisseur e
export function tole(f, e, nu = 6, nv = 6, pli = 30) {
  const G = [], N = []; for (let i = 0; i <= nu; i++) { G.push([]); N.push([]); for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv, h = 1e-3; G[i].push(f(u, v)); N[i].push(norme(cross(sub(f(Math.min(1, u + h), v), f(Math.max(0, u - h), v)), sub(f(u, Math.min(1, v + h)), f(u, Math.max(0, v - h)))))); } }
  const D = G.map((r, i) => r.map((p, j) => plus(p, N[i][j], -e))), T = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { T.push([G[i][j], G[i + 1][j], G[i + 1][j + 1]], [G[i][j], G[i + 1][j + 1], G[i][j + 1]], [D[i][j], D[i + 1][j + 1], D[i + 1][j]], [D[i][j], D[i][j + 1], D[i + 1][j + 1]]); }
  const bord = (a, b, c, d) => T.push([a, b, c], [a, c, d]);
  for (let i = 0; i < nu; i++) { bord(D[i][0], D[i + 1][0], G[i + 1][0], G[i][0]); bord(G[i][nv], G[i + 1][nv], D[i + 1][nv], D[i][nv]); }
  for (let j = 0; j < nv; j++) { bord(G[0][j], G[0][j + 1], D[0][j + 1], D[0][j]); bord(D[nu][j], D[nu][j + 1], G[nu][j + 1], G[nu][j]); }
  return lisse(T, pli);
}

// Pavé courbe : du plein entre deux nappes. haut(u, v) et bas(u, v) donnent des points, u et v allant de 0 à 1
export function pave(haut, bas, nu = 6, nv = 6, pli = 30) {
  const g = (f) => Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => f(i / nu, j / nv))), H = g(haut), B = g(bas), col = (M, j) => M.map((r) => r[j]);
  const T = [...nappe(H, { envers: true }), ...nappe(B), ...nappe([H[0], B[0]]), ...nappe([B[nu], H[nu]]), ...nappe([col(B, 0), col(H, 0)]), ...nappe([col(H, nv), col(B, nv)])];
  const i = nu >> 1, j = nv >> 1, o = H[i][j], droit = dot(cross(sub(H[i + 1]?.[j] || H[i][j], o), sub(H[i][j + 1] || H[i][j], o)), sub(o, B[i][j])) > 0;
  return lisse(droit ? T : T.map(([a, b, c]) => [a, c, b]), pli);
}

// Lèvre d'entrée d'air : l'anneau net qui borde l'ouverture. dehors, dedans : champs « contours » fermés, aux points numérotés pareil ;
// face(x, y) → s : plan de l'ouverture ; l : longueur couverte ; e : épaisseur ajoutée de part et d'autre
export function levre(dehors, dedans, face, l = 0.2, e = 0.003, li = l) {
  const N = dehors.polygone(0)[0].length - 1, pt = (C, i, dl, sg) => {
    let s = dehors.bouts[0]; for (let k = 0; k < 6; k++) { const [X, Y] = C.polygone(s); s = face(X[i], Y[i]); } s += dl; const [X, Y] = C.polygone(s), a = (i + N - 1) % N, b = (i + 1) % N, tx = X[b] - X[a], ty = Y[b] - Y[a], n = Math.hypot(tx, ty) || 1;
    return [X[i] - (ty / n) * e * sg, Y[i] + (tx / n) * e * sg, s];
  };
  let air = 0; { const [X, Y] = dehors.polygone(dehors.bouts[0]); for (let i = 0; i < N; i++) air += X[i] * Y[i + 1] - X[i + 1] * Y[i]; } const k = air > 0 ? -1 : 1, I = Array.from({ length: N }, (_, i) => i), rang = (C, dl, sg) => I.map((i) => pt(C, i, dl, sg));
  const av = rang(dehors, 0.004, k), de = rang(dedans, 0.004, -k), R = [rang(dehors, l, k), rang(dehors, l * 0.5, k), av, av.map((p, i) => { const q = mel(p, de[i], 0.5); return [q[0], q[1], q[2] - 0.012]; }), de, rang(dedans, li * 0.5, -k), rang(dedans, li, -k)];
  return lisse(nappe(R, { boucle: true, envers: air > 0 }), 38);
}

// Lame de bord : recouvre une arête vive d'un corps « contours » (apex, chine), trop mince pour la grille qui le sculpte.
// i : numéro du point vif ; s0 → s1 : longueur couverte ; l : largeur de part et d'autre ; e : épaisseur ajoutée
export function tranchant(corps, i, s0, s1, { l = 0.11, e = 0.004, pas = 0.1, n = 5 } = {}) {
  const K = i * n, m = Math.max(2, Math.ceil((s1 - s0) / pas)), R = [], D = [-1, -0.6, -0.25, -0.04, 0, 0.04, 0.25, 0.6, 1];
  for (let q = 0; q <= m; q++) {
    const s = lerp(s0, s1, q / m), [X, Y] = corps.polygone(s), fin = borne(Math.min(q, m - q) / 2, 0.25, 1);
    R.push(D.map((d) => {
      let k = K, r = Math.abs(d) * l * fin; const g = d < 0 ? -1 : 1; let x = X[K], y = Y[K];
      while (r > 1e-6 && X[k + g] !== undefined) { const c = Math.hypot(X[k + g] - X[k], Y[k + g] - Y[k]) || 1e-9, u = Math.min(1, r / c); x = lerp(X[k], X[k + g], u); y = lerp(Y[k], Y[k + g], u); r -= c; if (r > 0) k += g; }
      const a = d ? (g < 0 ? k - 1 : k) : K - 1, b = d ? a + 1 : K + 1, tx = X[b] - X[a], ty = Y[b] - Y[a], h = Math.hypot(tx, ty) || 1, f = e * (Math.abs(d) === 1 ? -0.5 : 1);
      return [x - (ty / h) * f, y + (tx / h) * f, s];
    }));
  }
  return lisse(nappe(R), 40);
}

// Aile, plan canard, dérive : sections { o : bord d'attaque [x, y, s], c : corde, e : épaisseur relative }, du pied vers le bout.
// d : direction de l'épaisseur (le dessus). bout : arrondi du bout. gorges : fentes des volets, en fraction de corde, par section.
export function voilure(secs, d = [0, 1, 0], { n = 11, bout = 1, pied = false, max = 0.42, fuite = 0.05, pli = 28, pas = 0.35, courbure = 0 } = {}) {
  const U = [0]; for (let i = 1; i <= n; i++) U.push((1 - Math.cos((Math.PI * i) / n)) / 2); // serré aux deux bords
  const S = []; for (let i = 0; i + 1 < secs.length; i++) { const a = secs[i], b = secs[i + 1], m = Math.max(1, Math.round(Math.hypot(...sub(b.o, a.o)) / pas)); for (let k = 0; k < m; k++) { const t = k / m; S.push({ o: mel(a.o, b.o, t), c: lerp(a.c, b.c, t), h: lerp(a.c * a.e, b.c * b.e, t), k: lerp(a.v || 0, b.v || 0, t) }); } } { const z = secs[secs.length - 1]; S.push({ o: z.o, c: z.c, h: z.c * z.e, k: z.v || 0 }); }
  const dir = typeof d === 'function' ? d : () => d;
  const ligne = (q, i, sg, f = 1) => U.map((u) => { const D = dir(i / (S.length - 1)), y = (sg * q.h * profil(u, max, fuite) * f) / 2 + courbure * q.c * 4 * u * (1 - u) + (0.4 - u) * q.c * Math.sin(q.k * RAD); return [q.o[0] + D[0] * y, q.o[1] + D[1] * y, q.o[2] + u * q.c]; });
  const H = S.map((q, i) => ligne(q, i, 1)), B = S.map((q, i) => ligne(q, i, -1));
  if (bout) { // bout arrondi : trois petites sections de plus en plus minces
    const z = S[S.length - 1], av = S[S.length - 2], g = norme(sub(z.o, av.o)), e = z.h * 0.5 * bout, hors = norme([g[0], g[1], 0]);
    for (const [t, f] of [[0.55, 0.83], [0.86, 0.5], [1, 0.05]]) { const q = { ...z, o: plus([z.o[0], z.o[1], z.o[2] + (z.c * 0.02 * t * t)], hors, e * t), c: z.c * (1 - 0.03 * t * t) }; H.push(ligne(q, S.length - 1, 1, f)); B.push(ligne(q, S.length - 1, -1, f)); }
  }
  // sens : l'épaisseur doit regarder vers d
  const T = [], a = H[0][2], b = H[0][3], c = H[1][2], env = dot(cross(sub(b, a), sub(c, a)), dir(0)) < 0;
  T.push(...nappe(H, { envers: env }), ...nappe(B, { envers: !env }));
  for (let i = 0; i + 1 < H.length; i++) { const p = H[i][n], q = H[i + 1][n], r = B[i + 1][n], t = B[i][n]; T.push(...(env ? [[p, q, r], [p, r, t]] : [[p, r, q], [p, t, r]])); }
  { const h = H[H.length - 1], v = B[B.length - 1], ex = env; for (let i = 0; i < n; i++) T.push(...(ex ? [[h[i], v[i], h[i + 1]], [v[i], v[i + 1], h[i + 1]]] : [[h[i], h[i + 1], v[i]], [v[i], h[i + 1], v[i + 1]]])); }
  if (pied) { const h = H[0], v = B[0]; for (let i = 0; i < n; i++) T.push(...(env ? [[h[i], h[i + 1], v[i]], [v[i], h[i + 1], v[i + 1]]] : [[h[i], v[i], h[i + 1]], [v[i], v[i + 1], h[i + 1]]])); }
  return lisse(T, pli);
}

// ---------------------------------------------------------------------
// Pilote et siège éjectable. L'origine est l'œil du pilote ; incline : dossier penché en arrière, en degrés
// ---------------------------------------------------------------------
const COMBI = { kaki: '#4a4d33', vert: '#3d4a35', bleu: '#2f3b52', orange: '#c4602a' };
let corpsPilote = null, tetePilote = null;
export function pilote({ incline = 18, combi = 'kaki', casque = '#c9cbc8', visiere = '#0b0d10' } = {}) {
  const I = incline * RAD, dos = (h, av = 0) => [0, -Math.cos(I) * h + Math.sin(I) * av, -Math.sin(I) * h - Math.cos(I) * av]; // h : descente le long du dos, av : vers l'avant
  const P = (x, h, av) => { const q = dos(h, av); return [x, q[1], q[2] + 0.09]; };
  if (!corpsPilote || corpsPilote.I !== incline) {
    const ep = P(0.19, 0.3, 0), hanche = P(0.1, 0.79, 0.06), genou = [0.15, hanche[1] + 0.17, hanche[2] - 0.47], pied = [0.13, hanche[1] - 0.24, hanche[2] - 0.8];
    const main = [0.25, hanche[1] + 0.24, hanche[2] - 0.3], coude = [0.285, lerp(ep[1], main[1], 0.72), ep[2] + 0.02];
    const torse = fondre(0.09, boule(P(0, 0.42, 0.02), [0.185, 0.2, 0.125]), boule(P(0, 0.62, 0.03), [0.16, 0.2, 0.12]), capsule(P(0, 0.2, 0.0), P(0, 0.33, 0), 0.062, 0.075));
    const gilet = fondre(0.03, boule(P(0, 0.45, 0.07), [0.17, 0.17, 0.11]), boule(P(0.085, 0.52, 0.13), [0.055, 0.075, 0.04]), boule(P(0.09, 0.38, 0.11), [0.05, 0.06, 0.04]));
    const bras = fondre(0.05, capsule(ep, coude, 0.066, 0.052), capsule(coude, main, 0.05, 0.036)), jambe = fondre(0.05, capsule(hanche, genou, 0.092, 0.066), capsule(genou, pied, 0.062, 0.05));
    const f = fondre(0.04, torse, gilet, bras, jambe), B = { x1: 0.4, y0: pied[1] - 0.1, y1: 0.05, s0: pied[2] - 0.1, s1: P(0, 0.5, -0.2)[2] + 0.1, dx: 0.024, ds: 0.024 };
    corpsPilote = { I: incline, m: habille(simplifie(sculpte(f, B), { tol: 0.004, long: 0.2 }), f, { pli: 50 }), main, gilet };
  }
  if (!tetePilote) {
    const c = [0, 0.045, 0.045], coque = fondre(0.02, boule(c, [0.128, 0.142, 0.15]), boule([0.105, 0.005, 0.05], [0.032, 0.06, 0.055])), ouv = bloc([0, -0.06, -0.12], [0.085, 0.085, 0.1], 0.03);
    const casq = creuser(coque, ouv, 0.015), vis = garder(boule([0, 0.038, 0.034], [0.134, 0.125, 0.155]), bloc([0, 0.012, -0.12], [0.14, 0.06, 0.13], 0.02), 0.012);
    const face = fondre(0.02, boule([0, -0.02, -0.01], [0.075, 0.1, 0.09]), boule([0, -0.075, -0.085], [0.045, 0.05, 0.05]));
    const fais = (f, dx) => habille(simplifie(sculpte(f, { x1: 0.17, y0: -0.18, y1: 0.24, s0: -0.24, s1: 0.24, dx, ds: dx }), { tol: 0.0012, long: 0.1 }), f, { pli: 40, h: 0.004 });
    tetePilote = { casque: fais(casq, 0.013), visiere: fais(vis, 0.012), masque: fais(face, 0.014) };
  }
  const k = COMBI[combi] || combi, g = corpsPilote.gilet, moitie = [
    { piece: corpsPilote.m, c: (p) => (p[1] < -0.95 ? '#17181a' : g(...p.map((v, i) => (i ? v : Math.abs(v)))) < 0.012 ? '#2f3226' : Math.hypot(Math.abs(p[0]) - corpsPilote.main[0], p[1] - corpsPilote.main[1], p[2] - corpsPilote.main[2]) < 0.085 ? '#2b2a24' : k) },
    { piece: tetePilote.casque, c: casque }, { piece: tetePilote.masque, c: (p) => (p[1] < -0.028 ? '#20231f' : '#8a6a55') },
  ];
  const sangle = (x0, x1) => tole((u, v) => { const h = lerp(0.24, 0.66, u), q = P(0, h, 0.14 + 0.05 * Math.sin(u * 3)); return [lerp(x0, x1, u) + (v - 0.5) * 0.045, q[1], q[2]]; }, -0.006, 6, 1);
  return { mat: [...paire(moitie), { piece: tuyau([[0.01, -0.1, -0.12], [0.03, -0.2, -0.13], [0.1, -0.33, -0.09], [0.17, -0.47, -0.05]], 0.017, 7), c: '#26282a' }, { piece: sangle(0.11, 0.05), c: '#6d6a4c' }, { piece: miroir(sangle(0.11, 0.05)), c: '#6d6a4c' }], brillant: paire([{ piece: tetePilote.visiere, c: visiere }]) };
}
export function siege({ incline = 18, tete = '#22261f', coque = '#2a2c2e', coussin = '#3b4030' } = {}) {
  const O = [], v = (piece, c) => O.push({ piece, c });
  // Le dossier est dessiné droit, puis penché autour de la hanche
  v(boite([0, -0.47, 0.235], [0.215, 0.41, 0.05], 0.015), coque); v(boite([0, -0.47, 0.18], [0.17, 0.36, 0.02], 0.015), coussin); // dossier et coussin
  for (const g of [-1, 1]) { v(boite([g * 0.225, -0.3, 0.27], [0.022, 0.62, 0.055], 0.006), '#4a4d50'); v(boite([g * 0.235, -0.62, 0.1], [0.015, 0.22, 0.17], 0.01), coque); v(tige([g * 0.13, 0.2, 0.31], [g * 0.13, -0.8, 0.31], 0.032), '#1c1e20'); }
  v(boite([0, 0.1, 0.26], [0.165, 0.145, 0.075], 0.03, { haut: 0.86 }), tete); v(boite([0, 0.075, 0.178], [0.12, 0.09, 0.02], 0.014), '#171a17'); v(boite([0, 0.26, 0.29], [0.13, 0.025, 0.05], 0.01), '#54585c'); // boîte du parachute et appui-tête
  for (const g of [-1, 1]) { v(boite([g * 0.185, 0.1, 0.27], [0.012, 0.16, 0.06], 0.006), '#3b3e41'); v(tige([g * 0.2, 0.24, 0.24], [g * 0.2, -0.02, 0.24], 0.014), '#8b2f22'); }
  const dossier = place(place(place(O, { y: 0.79 }), { tangue: incline }), { y: -0.79 * Math.cos(incline * RAD), s: -0.79 * Math.sin(incline * RAD) + 0.02 });
  const hy = -0.79 * Math.cos(incline * RAD), hs = -0.79 * Math.sin(incline * RAD), B = [{ piece: boite([0, hy - 0.13, hs - 0.1], [0.215, 0.06, 0.28], 0.02), c: coque }, { piece: boite([0, hy - 0.06, hs - 0.12], [0.18, 0.03, 0.24], 0.02), c: coussin }];
  B.push({ piece: tuyau([[-0.045, hy - 0.06, hs - 0.37], [-0.05, hy + 0.02, hs - 0.4], [0, hy + 0.045, hs - 0.41], [0.05, hy + 0.02, hs - 0.4], [0.045, hy - 0.06, hs - 0.37]], 0.011, 7), c: (p) => (Math.sin((p[0] + p[1]) * 150) > 0 ? '#e0b01c' : '#15150f') }); // poignée d'éjection
  return [...dossier, ...B];
}

// ---------------------------------------------------------------------
// Train d'atterrissage
// ---------------------------------------------------------------------
const BLANC_TRAIN = '#c9cccd', CHROME = '#d5d8da', PNEU = '#1b1c1d', NOIR = '#101113';
// Roue : axe le long de x, centrée. r : rayon, l : largeur. cote : +1 si la jante visible est vers +x
export function roue(r, l, { jante = '#b9bdbf', cote = 0, trous = 8 } = {}) {
  const m = l / 2, j = r * 0.56, axe = (p) => place(p, { lacet: -90 }), D = [], N = 30;
  const pneu = tour([[-m * 0.72, j * 0.98], [-m * 0.9, j * 1.1], [-m, r * 0.78], [-m * 0.93, r * 0.9], [-m * 0.7, r * 0.975], [-m * 0.42, r * 0.997], [-m * 0.36, r * 0.985], [-m * 0.3, r], [-m * 0.05, r * 1.003], [0, r * 0.988], [m * 0.05, r * 1.003], [m * 0.3, r], [m * 0.36, r * 0.985], [m * 0.42, r * 0.997], [m * 0.7, r * 0.975], [m * 0.93, r * 0.9], [m, r * 0.78], [m * 0.9, j * 1.1], [m * 0.72, j * 0.98]], N, { pli: 40 });
  D.push({ piece: axe(pneu), c: PNEU });
  const flanc = (k) => { const q = tour([[0, 0], [0, j * 0.2], [m * 0.1, j * 0.24], [m * 0.1, j * 0.34], [m * 0.42, j * 0.5], [m * 0.42, j * 0.72], [m * 0.14, j * 0.8], [m * 0.02, j * 0.97], [m * 0.16, j * 1.03]].map(([s, q2]) => [s - m * 0.86, q2]), 24, { pli: 25 }); return axe(k > 0 ? miroirS(q) : q); };
  for (const k of [-1, 1]) {
    D.push({ piece: flanc(k), c: (p) => { const d = Math.hypot(p[1], p[2]); return d > j * 0.44 && d < j * 0.76 ? '#8d9193' : jante; } });
    for (let i = 0; i < trous; i++) { const a = ((i + 0.5) / trous) * 2 * Math.PI, q = j * 0.63; D.push({ piece: tige([k * m * 0.5, q * Math.cos(a), q * Math.sin(a)], [k * m * 0.47, q * Math.cos(a), q * Math.sin(a)], j * 0.11, j * 0.11, 7), c: '#2a2c2e' }); }
  }
  return D;
}
export const miroirS = (p) => ({ ...p, pos: p.pos.map((v, i) => (i % 3 === 2 ? -v : v)), nor: p.nor.map((v, i) => (i % 3 === 2 ? -v : v)) });
// Compas : deux bras articulés derrière (ou devant) l'amortisseur
function compas(a, b, dir, larg = 0.05, ep = 0.022, c = BLANC_TRAIN) {
  const m = plus(mel(a, b, 0.5), dir), bras = (p, q) => { const d = norme(sub(q, p)), l = Math.hypot(...sub(q, p)); const X = norme(cross(d, norme(dir))), Z = cross(X, d); return plaque([[0, -larg], [l, -larg * 0.45], [l, larg * 0.45], [0, larg]], ep, (u, v, h) => [0, 1, 2].map((i) => p[i] + d[i] * u + X[i] * v + Z[i] * h)); };
  return [{ piece: bras(a, m), c }, { piece: bras(b, m), c }, { piece: tige(plus(m, [larg * 0.6, 0, 0]), plus(m, [-larg * 0.6, 0, 0]), 0.018, 0.018, 8), c: '#6b6f72' }];
}
// Jambe de train. haut : attache ; roue : centre de la roue ; r, l : roue ; roues : nombre (1 ou 2) ; cote : côté de la fourche
// contre : [[point sur la jambe de 0 à 1, attache], …] contrefiches et vérins ; phares : hauteurs des phares
export function jambe({ haut, roue: R, r, l, roues = 1, ecart = 0.14, corps = 0.06, piston = 0.042, coupe = 0.55, fourche = 'demi', cote = 1, contre = [], phares = [], compasVers = [0, 0, 0.14], teinteJambe = BLANC_TRAIN, jante, balancier }) {
  const D = [], v = (piece, c) => D.push({ piece, c }), T = teinteJambe;
  const axe = roues === 2 ? R : fourche === 'demi' ? [R[0] - cote * (l / 2 + piston + 0.02), R[1], R[2]] : [R[0], R[1] + r * 1.12, R[2]];
  const bas = balancier ? balancier : axe, en = (t) => mel(haut, bas, t), f = coupe;
  v(tige(haut, en(f), corps, corps * 0.96, 16), T); v(tige(en(f - 0.05), en(f), corps * 1.22, corps * 1.22, 16), T); v(tige(en(0.12), en(0.17), corps * 1.3, corps * 1.3, 16), T);
  v(tige(en(f), balancier ? bas : en(fourche === 'demi' || roues === 2 ? 1.0 : 0.98), piston, piston, 14), CHROME);
  v(tige(plus(haut, [corps * 2.4, 0, 0]), plus(haut, [-corps * 2.4, 0, 0]), corps * 0.75, corps * 0.75, 12), T);
  if (balancier) { v(tige(balancier, axe, corps * 0.95, corps * 0.75, 14), T); v(bille(balancier, corps * 1.05), T); v(tige(en(0.45), mel(balancier, axe, 0.62), corps * 0.55, corps * 0.5, 12), T); v(tige(en(0.62), mel(balancier, axe, 0.62), corps * 0.36, corps * 0.36, 10), CHROME); }
  else D.push(...compas(en(f - 0.02), en(0.93), compasVers, corps * 0.75, 0.02, T));
  if (roues === 2) { v(tige([R[0] - ecart - l * 0.4, R[1], R[2]], [R[0] + ecart + l * 0.4, R[1], R[2]], piston * 0.95, piston * 0.95, 12), T); v(bille(R, piston * 1.35), T); for (const g of [-1, 1]) D.push(...place(roue(r, l, { jante }), { x: R[0] + g * ecart, y: R[1], s: R[2] })); }
  else {
    if (fourche === 'demi') { v(tige([axe[0] - cote * piston * 0.9, R[1], R[2]], [R[0] + cote * l * 0.3, R[1], R[2]], piston * 1.05, piston * 0.95, 12), T); v(bille(axe, piston * 1.4), T); v(tige([axe[0] + cote * piston, R[1], R[2]], [R[0] - cote * l * 0.3, R[1], R[2]], r * 0.36, r * 0.36, 18), '#4d5053'); }
    else for (const g of [-1, 1]) { v(tuyau([[R[0], R[1] + r * 1.16, R[2]], [R[0] + g * (l * 0.5 + 0.02), R[1] + r * 1.05, R[2]], [R[0] + g * (l * 0.5 + 0.035), R[1] + r * 0.5, R[2]], [R[0] + g * (l * 0.5 + 0.035), R[1], R[2]]], piston * 0.72, 10), T); v(tige([R[0], R[1], R[2]], [R[0] + g * (l * 0.5 + 0.06), R[1], R[2]], piston * 0.6, piston * 0.6, 10), T); }
    D.push(...place(roue(r, l, { jante }), { x: R[0], y: R[1], s: R[2] }));
  }
  for (const [t, b, q = 0.028, chrome = 0.4] of contre) { const a = en(t); v(tige(a, mel(a, b, 1 - chrome), q, q, 10), T); v(tige(mel(a, b, 1 - chrome), b, q * 0.7, q * 0.7, 10), CHROME); v(bille(a, q * 1.5, 10), T); }
  for (const [t, dx = 0, taille = 0.075] of phares) { const a = en(t), c = [a[0] + dx, a[1], a[2] - corps - 0.05]; v(oriente(tour([[0, 0], [0, taille * 0.55], [0.05, taille], [0.09, taille], [0.09, taille * 0.88]], 16), [c[0], c[1], c[2] + 0.07], [c[0], c[1], c[2] - 0.1]), '#3c3f42'); v(oriente(tour([[0, taille * 0.88], [0.004, taille * 0.5], [0.006, 0]], 16), [c[0], c[1], c[2] - 0.012], [c[0], c[1], c[2] - 0.1]), '#f4f6f2'); v(tige(a, c, 0.018, 0.018, 8), '#3c3f42'); }
  // Durites
  v(tuyau([plus(en(0.05), [corps * 1.1, 0, corps * 0.7]), plus(en(f * 0.6), [corps * 1.25, 0, corps * 0.8]), plus(en(lerp(f, 1, 0.45)), [corps * 1.5, 0, corps * 1.7]), plus(en(0.97), [piston, 0, piston])], 0.009, 6), NOIR);
  return D;
}
// Trappe : tôle courbe. axe : [x, y] de la charnière, s0 → s1, l : largeur, angle : 0 = à plat vers l'extérieur (+x), −90 = pendante
export function trappe({ x, y, s0, s1, l, angle = -88, bombe = 0.03, ep = 0.022, dents = 0, y1 = y, x1 = x }) {
  const a = angle * RAD; return tole((u, v) => { const s = lerp(s0, s1, u), q = v * l, b = bombe * 4 * v * (1 - v), xx = lerp(x, x1, u), yy = lerp(y, y1, u), d = dents ? (Math.abs(((u * dents * 2) % 2) - 1) - 0.5) * 0.08 * v : 0; return [xx + q * Math.cos(a) - b * Math.sin(a), yy + q * Math.sin(a) + b * Math.cos(a), s + d]; }, ep, 8, 4);
}

// ---------------------------------------------------------------------
// Tuyères. Centre (x, y), de s0 (rayon r0) à s1 (rayon r1). volets : nombre de volets extérieurs
// ---------------------------------------------------------------------
export function tuyere({ x = 0, y = 0, s0, s1, r0, r1, volets = 15, bombe = 0.02, fond = 1.6, teintes = ['#4b4a48', '#2f2d2b', '#6a6661'], col = 0.12, rainure = 0.012, dents = 0, r2 }) {
  const N = volets * 6, L = s1 - s0, D = [], M = [], g = (t) => { const u = ((t / (2 * Math.PI)) * volets + 1e-6) % 1; return u < 0.1 || u > 0.9 ? rainure : 0; };
  const R = (u) => lerp(r0, r1, u) + bombe * 4 * u * (1 - u), P = []; for (let i = 0; i <= 7; i++) P.push([s0 + (L * i) / 7, R(i / 7)]);
  const pointe = (piece) => { if (dents) for (let i = 0; i < piece.pos.length; i += 3) { const k = lisser((piece.pos[i + 2] - s0) / L), t = Math.atan2(piece.pos[i + 1], piece.pos[i]); piece.pos[i + 2] += k * dents * (Math.abs((((t / (2 * Math.PI)) * volets + 10) % 1) - 0.5) - 0.25) * -2; } return piece; };
  M.push({ piece: pointe(tour([[s0 - col, r0 * 0.985], ...P, [s1 + 0.004, r1 - 0.012]], N, { creux: (t, i) => (i > 0 ? g(t) : 0), pli: 11 })), c: (p) => { const u = borne((p[2] - s0) / L, 0, 1), t = Math.atan2(p[1], p[0]), w = 0.5 + 0.5 * Math.sin(t * volets * 0.5 + 1) * Math.sin(t * 3.7), q = teintes.map(teinte), v = mel(q[0], q[1], lisser(u * 1.1) * 0.75); return mel(v, q[2], w * 0.28 + (g(t) ? -0.12 : 0)).map((a) => Math.max(0.004, a * (g(t) ? 0.3 : 1))); } });
  // Volets intérieurs : col étranglé, puis chambre
  const rc = r2 || r1 * 0.8; D.push({ piece: pointe(tour([[s1, r1 - 0.012], [s1 - L * 0.45, lerp(r1, rc, 0.55)], [s1 - L * 0.95, rc], [s1 - L * 1.15, rc * 0.99]], N, { creux: (t) => -g(t) * 0.8, pli: 11 })), c: (p) => mel(teinte('#34302d'), teinte('#0f0d0c'), borne((s1 - p[2]) / L, 0, 1)).map((v) => v * (g(Math.atan2(p[1], p[0])) ? 0.45 : 1)) });
  D.push({ piece: tour([[s1 - L * 1.15, rc * 0.99], [s1 - L * 1.5, r0 * 0.93], [s1 - L - fond * 0.55, r0 * 0.93]], 40), c: '#120f0e' });
  // Accroche-flammes et turbine, au fond
  const sf = s1 - L - fond * 0.45; for (const q of [0.38, 0.68]) D.push({ piece: place(tour([[-0.03, r0 * q], [0.03, r0 * q + 0.022], [0.03, r0 * q - 0.022], [-0.03, r0 * q]], 32), { s: sf }), c: '#3a332d' });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; D.push({ piece: tige([r0 * 0.16 * Math.cos(a), r0 * 0.16 * Math.sin(a), sf], [r0 * 0.92 * Math.cos(a), r0 * 0.92 * Math.sin(a), sf], 0.012, 0.012, 6), c: '#3a332d' }); }
  D.push({ piece: tour([[s1 - L - fond * 0.55, r0 * 0.93], [s1 - L - fond * 0.55, 0]].map(([s, r]) => [s, r]), 40), c: '#141210' }, { piece: tour([[sf - 0.05, r0 * 0.2], [sf + 0.12, r0 * 0.14], [sf + 0.22, 0]], 20), c: '#2b2521' });
  return { metal: place(M, { x, y }), mat: place(D, { x, y }) };
}

// ---------------------------------------------------------------------
// Missiles et bidons : le long de s, l'avant en s = 0, centrés sur l'axe
// ---------------------------------------------------------------------
const ailette = (C, e, a, r0) => { const t = a * RAD, c = Math.cos(t), z = Math.sin(t); return plaque(C, e, (s, r, h) => [(r0 + r) * c - h * z, (r0 + r) * z + h * c, s]); };
const croix = (C, e, r, dec = 45, n = 4) => Array.from({ length: n }, (_, i) => ailette(C, e, dec + (i * 360) / n, r));
export const MISSILES = {
  mica() { const r = 0.08, L = 3.1; return [{ piece: tour([[0, 0], [0.02, 0.028], [0.12, 0.05], [0.3, 0.071], [0.48, r], [L, r * 0.98], [L, r * 0.7], [L - 0.05, 0]], 18), c: (p) => (p[2] < 0.46 ? (p[2] < 0.05 ? '#2c2c2a' : '#cfcfc6') : (p[2] > 0.95 && p[2] < 1.0) || (p[2] > 2 && p[2] < 2.04) ? '#c9a227' : '#b9bcb9') }, ...croix([[1.0, 0], [1.25, 0.1], [2.35, 0.1], [2.45, 0]], 0.012, r * 0.95).map((piece) => ({ piece, c: '#aeb1ae' })), ...croix([[2.62, 0], [2.86, 0.2], [3.04, 0.2], [3.04, 0]], 0.014, r * 0.95).map((piece) => ({ piece, c: '#a5a8a6' }))]; },
  aim9() { const r = 0.0635, L = 3.02; return [{ piece: tour([[0, 0], [0.012, 0.025], [0.05, 0.043], [0.1, 0.052], [0.22, r], [L, r], [L, r * 0.72], [L - 0.04, 0]], 16), c: (p) => (p[2] < 0.06 ? '#14181b' : p[2] < 0.24 ? '#8f9496' : (p[2] > 1.02 && p[2] < 1.06) || (p[2] > 1.6 && p[2] < 1.64) ? '#8a6d1e' : '#b7bbbd') }, ...croix([[0.42, 0], [0.62, 0.145], [0.68, 0.145], [0.66, 0]], 0.009, r * 0.95).map((piece) => ({ piece, c: '#9a9ea0' })), ...croix([[2.38, 0], [2.56, 0.22], [2.99, 0.22], [2.99, 0]], 0.012, r * 0.95).map((piece) => ({ piece, c: '#a4a8aa' }))]; },
  aim9x() { const r = 0.0635, L = 3.02; return [{ piece: tour([[0, 0], [0.015, 0.03], [0.06, 0.05], [0.13, 0.058], [0.24, r], [L, r], [L, r * 0.72], [L - 0.04, 0]], 16), c: (p) => (p[2] < 0.07 ? '#14181b' : p[2] < 0.24 ? '#8f9496' : (p[2] > 1.02 && p[2] < 1.06) || (p[2] > 1.6 && p[2] < 1.64) ? '#8a6d1e' : '#b3b7b9') }, ...croix([[0.72, 0], [0.8, 0.055], [0.92, 0.055], [0.94, 0]], 0.008, r * 0.95).map((piece) => ({ piece, c: '#9a9ea0' })), ...croix([[2.62, 0], [2.78, 0.1], [2.98, 0.1], [2.98, 0]], 0.012, r * 0.95).map((piece) => ({ piece, c: '#a4a8aa' }))]; },
  aim120() { const r = 0.089, L = 3.65; return [{ piece: tour([[0, 0], [0.03, 0.02], [0.2, 0.057], [0.42, 0.082], [0.56, r], [L, r], [L, r * 0.7], [L - 0.05, 0]], 18), c: (p) => (p[2] < 0.52 ? '#d2d1c7' : (p[2] > 1.25 && p[2] < 1.29) || (p[2] > 1.95 && p[2] < 1.99) ? '#a88a28' : '#b0b4b6') }, ...croix([[1.62, 0], [1.93, 0.17], [1.99, 0.17], [1.99, 0]], 0.011, r * 0.95).map((piece) => ({ piece, c: '#a2a6a8' })), ...croix([[3.2, 0], [3.38, 0.225], [3.52, 0.225], [3.5, 0]], 0.013, r * 0.95).map((piece) => ({ piece, c: '#a2a6a8' }))]; },
  magic() { const r = 0.0785, L = 2.75; return [{ piece: tour([[0, 0], [0.012, 0.03], [0.05, 0.05], [0.11, 0.058], [0.26, r], [L, r], [L, r * 0.72], [L - 0.04, 0]], 16), c: (p) => (p[2] < 0.06 ? '#22201d' : p[2] < 0.26 ? '#8b8f90' : '#cfd1cd') }, ...croix([[0.34, 0], [0.42, 0.09], [0.5, 0.09], [0.52, 0]], 0.009, r * 0.95).map((piece) => ({ piece, c: '#b9bbb7' })), ...croix([[0.56, 0], [0.68, 0.14], [0.78, 0.14], [0.76, 0]], 0.009, r * 0.95).map((piece) => ({ piece, c: '#b9bbb7' })), ...croix([[2.2, 0], [2.45, 0.21], [2.72, 0.21], [2.72, 0]], 0.012, r * 0.95).map((piece) => ({ piece, c: '#b9bbb7' }))]; },
  irist() { const r = 0.0635, L = 2.94; return [{ piece: tour([[0, 0], [0.015, 0.028], [0.06, 0.047], [0.16, 0.057], [0.3, r], [L, r], [L, r * 0.7], [L - 0.04, 0]], 16), c: (p) => (p[2] < 0.07 ? '#1b1c1e' : p[2] < 0.3 ? '#8d9193' : (p[2] > 0.9 && p[2] < 0.94) ? '#a88a28' : '#b4b8ba') }, ...croix([[1.35, 0], [1.6, 0.075], [2.35, 0.075], [2.4, 0]], 0.009, r * 0.95).map((piece) => ({ piece, c: '#a0a4a6' })), ...croix([[2.55, 0], [2.75, 0.16], [2.91, 0.16], [2.91, 0]], 0.011, r * 0.95).map((piece) => ({ piece, c: '#a0a4a6' }))]; },
};
// Bidon : L longueur, r rayon ; ailettes : [corde, envergure, nombre, décalage]
export function bidon(L, r, { nez = 0.3, queue = 0.38, ailettes = [0.5, 0.26, 3, 90], n = 24 } = {}) {
  const P = []; for (let i = 0; i <= 9; i++) { const u = i / 9; P.push([L * nez * u, r * (1 - (1 - u) ** 1.9) ** 0.72]); } P.push([L * 0.5, r]); for (let i = 0; i <= 8; i++) { const u = i / 8; P.push([L * (1 - queue * (1 - u)), r * (1 - 0.93 * u ** 1.9)]); } P.push([L, 0]);
  const [c, e, k, dec] = ailettes, s = L - c - 0.1; return [tour(P, n, { pli: 40 }), ...(k ? croix([[s, 0], [s + c * 0.55, e], [s + c, e], [s + c, 0]], 0.016, r * 0.4, dec, k) : [])];
}
// Pylône : profil mince vu de côté. C : contour [[s, y], …], e : épaisseur, posé en x
export function pylone(C, e, x = 0, { biseau = 0.12 } = {}) {
  const s0 = Math.min(...C.map((p) => p[0])), s1 = Math.max(...C.map((p) => p[0])), l = s1 - s0, D = []; // on ajoute des points le long des bords pour amincir l'avant et l'arrière
  C.forEach((p, i) => { const q = C[(i + 1) % C.length], m = Math.max(1, Math.round(Math.abs(q[0] - p[0]) / (l * 0.1))); for (let k = 0; k < m; k++) D.push([lerp(p[0], q[0], k / m), lerp(p[1], q[1], k / m)]); });
  return plaque(D, e, (s, y, h) => { const u = (s - s0) / l, f = Math.min(1, 0.12 + Math.sqrt(borne(u / biseau, 0, 1)), 0.12 + borne((1 - u) / (biseau * 1.8), 0, 1)); return [x + h * f, y, s]; }, 40);
}
export { lisser };
