// =====================================================================
//  Atelier des avions de combat : l'avion en cours de fabrication, le corps sculpté et vitré, l'habitacle,
//  et l'écriture du fichier .glb (voir chasseurs.mjs pour s'en servir).
//  Repère : x vers l'aile gauche, y vers le haut, s = distance depuis le nez, vers l'arrière, en mètres.
// =====================================================================
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { borne, lerp, sub, plus, cross, norme, mel, table, pente, sculpte, simplifie, decoupe, extrait, habille, arbre, ombre } from './sculpture.mjs';
import { Lot, lisse, nappe, place, paire, boite, plaque, tole, pilote, siege } from './pieces.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), SORTIE = process.env.SORTIE || path.join(ICI, '..', 'public', 'modeles'), VITE = Boolean(process.env.VITE);

// ---------------------------------------------------------------------
// L'avion en cours de fabrication
// ---------------------------------------------------------------------
const MATIERES = {
  peau: { c: [0.34, 0.37, 0.4], m: 0, r: 0.55 }, detail: { c: [1, 1, 1], m: 0, r: 0.62 }, metal: { c: [1, 1, 1], m: 0.85, r: 0.42 }, brillant: { c: [1, 1, 1], m: 0.1, r: 0.12 },
  verre: { c: [0.012, 0.011, 0.008], m: 0, r: 0.04, a: 0.4 },
};
// Petites plages de couleur unie, pour les pièces trop petites pour avoir leur dessin : la page y met la couleur voulue
export const PLAGES = ['dessus', 'dessous', 'bidon', 'radome', 'cadre', 'antenne', 'trappe', 'pylone', 'pointe', 'bord'];
export class Avion {
  // long, env : vraies mesures ; centre : [y, s] point de rotation ; sol : hauteur du sol ; haut : [bas, haut] de l'avion pour l'image de peinture
  constructor(nom, { long, env, centre, sol, haut, s0 = 0 }) {
    Object.assign(this, { nom, long, env, centre, sol, haut, s0, corps: {}, habitacle: {}, options: {}, trains: [], feux: [], plan: {}, extra: {} });
  }
  lot(groupe, mat) { return (groupe[mat] ||= new Lot()); }
  // Équipement que seules certaines livrées portent (fumigènes d'une patrouille) : un nœud « option_… », caché sinon
  option(nom, f) { const corps = this.corps; this.corps = this.options[nom] ||= {}; f(); this.corps = corps; return this; }
  // Peau peinte ; plage : nom d'une plage de couleur unie, sinon la place sur l'image suit la forme.
  // 'interne' : doubles dérives. Leur face tournée vers l'axe ne porte ni lettres ni emblème : elle prend un coin vide de la
  // vue de dessus (A.interne = [s, y] du coin avant bas de la dérive).
  // A.face : bout du nez vu de face, dans l'autre coin, quand il porte un dessin { l: demi-largeur, y0: bas, s: jusqu'où, n: face à l'avant }
  // plage peut aussi être une fonction (centre, normale) → plage, triangle par triangle : dessous d'aile caché par une nacelle…
  peau(piece, plage) {
    const l = this.lot(this.corps, 'peau'), debut = l.tag.length, fn = typeof plage === 'function' ? plage : null; l.ajoute(piece, '#ffffff', fn ? 0 : plage || 0);
    if (fn) for (let t = debut; t < l.tag.length; t++) { const I = [0, 1, 2].map((k) => l.idx[t * 3 + k]), m = (T) => [0, 1, 2].map((d) => I.reduce((v, i) => v + T[i * 3 + d], 0) / 3); l.tag[t] = fn(m(l.pos), m(l.nor)) || 0; }
    return this;
  }
  detail(piece, c) { this.lot(this.corps, 'detail').ajoute(piece, c); return this; }
  metal(piece, c) { this.lot(this.corps, 'metal').ajoute(piece, c); return this; }
  dedans(piece, c, mat = 'detail') { this.lot(this.habitacle, mat).ajoute(piece, c); return this; }
  // Train rentrant : pièces détaillées + peau ; pos : attache
  train(pos, detail, peau, plage = 'trappe') { const t = { pos, lots: {} }; if (detail) this.lot(t.lots, 'detail').ajoute(detail); if (peau) this.lot(t.lots, 'peau').ajoute(peau, '#ffffff', plage); this.trains.push(t); return this; }
  feu(nom, ...P) { for (const pos of P) this.feux.push({ nom: `feu_${nom}`, pos }); return this; }
}

// Sculpte la moitié gauche d'un corps, y découpe les vitres, l'allège, et range chaque morceau dans son lot.
// vitres : [fonction g(x, y, s) < 0 dans la vitre, …] ; coupes : [[nom, g], …] zones d'une autre matière ; couleurs : leur teinte
export function corpsDe(A, f, boite, { vitres = [], coupes = [], trie, tol = 0.0016, long = 0.42, cadres, couleurs = {}, pli = 26, plage } = {}) {
  let M = sculpte(f, { x0: 0, ...boite }); vitres.forEach((g) => { M = decoupe(M, g, 1, { f }); });
  if (cadres) M = decoupe(M, cadres, 2, { f, seulement: 0 });
  const P = (i) => [M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2]], noms = ['peau', 'verre', 'cadre'];
  for (const [nom, g] of coupes) M = decoupe(M, g, noms.push(nom) - 1, { f, seulement: 0 }); // zones aux bords nets : conduit d'entrée d'air, culot…
  if (!M.E) M.E = new Array(M.T.length / 3).fill(0);
  if (trie) for (let t = 0; t < M.E.length; t++) { if (M.E[t]) continue; const [a, b, c] = [P(M.T[t * 3]), P(M.T[t * 3 + 1]), P(M.T[t * 3 + 2])], q = mel(mel(a, b, 0.5), c, 1 / 3), n = norme(cross(sub(b, a), sub(c, a))), r = trie(q, n); if (r) { let k = noms.indexOf(r); if (k < 0) k = noms.push(r) - 1; M.E[t] = k; } }
  M = simplifie(M, { tol, long });
  noms.forEach((nom, k) => {
    if (!M.E.includes(k)) return; const p = habille(extrait(M, k), f, { pli }), deux = paire(p);
    if (nom === 'peau' || nom === 'cadre' || couleurs[nom]?.plage) A.peau(deux, nom === 'peau' ? plage || 0 : couleurs[nom]?.plage || 'cadre'); else if (nom === 'verre') A.dedans(deux, '#ffffff', 'verre'); else A.lot(A.corps, couleurs[nom]?.mat || 'detail').ajoute(deux, couleurs[nom]?.c || '#777777');
  });
  A.triangles = M.T.length / 3;
  // Épaisseur des cadres de la verrière, vue à travers la vitre
  if (cadres && M.E.includes(2)) A.dedans(paire(doublure(extrait(M, 2), f, 0.022)), '#1f2224');
  return M;
}
// Face intérieure d'une tôle : la même surface, reculée de « e », et sa tranche
function doublure({ P, T }, f, e) {
  const n = P.length / 3, Q = [], tris = [], aretes = new Map(); for (let i = 0; i < n; i++) { const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], g = pente(f, ...p, 0.01); if (Math.abs(p[0]) < 1e-7) g[0] = 0; Q.push([plus(p, norme(g), -0.004), plus(p, norme(g), -e)]); } // la tranche part juste sous la peau, sinon elle affleure
  for (let t = 0; t < T.length; t += 3) { const I = [T[t], T[t + 1], T[t + 2]]; tris.push([Q[I[0]][1], Q[I[2]][1], Q[I[1]][1]]); for (let k = 0; k < 3; k++) { const a = I[k], b = I[(k + 1) % 3], c = a < b ? `${a},${b}` : `${b},${a}`; if (aretes.has(c)) aretes.set(c, null); else aretes.set(c, [a, b]); } }
  for (const v of aretes.values()) if (v && !(Math.abs(Q[v[0]][0][0]) < 1e-7 && Math.abs(Q[v[1]][0][0]) < 1e-7)) { const [a, b] = v; tris.push([Q[a][0], Q[a][1], Q[b][0]], [Q[b][0], Q[a][1], Q[b][1]]); }
  return lisse(tris, 40);
}
// Vitre vue de côté : polygone [[s, y], …] aux coins arrondis de r ; x0, x1 : limites en largeur (facultatif)
export function vitre(P, r = 0.05, { x0 = -1, x1 = 9, y0 = -9 } = {}) {
  // on rétrécit le polygone de r, puis on regonfle : les coins s'arrondissent
  let air = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; air += p[0] * q[1] - q[0] * p[1]; }); const sg = Math.sign(air), n = P.length;
  const L = P.map((p, i) => { const q = P[(i + 1) % n], d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d); return { p, a: -d[1] / l * sg, b: d[0] / l * sg }; });
  const I = P.map((p, i) => { const u = L[(i + n - 1) % n], v = L[i], c1 = u.a * u.p[0] + u.b * u.p[1] + r, c2 = v.a * v.p[0] + v.b * v.p[1] + r, det = u.a * v.b - u.b * v.a; return Math.abs(det) < 1e-4 ? [p[0] + v.a * r, p[1] + v.b * r] : [(c1 * v.b - u.b * c2) / det, (u.a * c2 - c1 * v.a) / det]; });
  return (x, y, s) => {
    let m = 1e9, d = false; for (let i = 0; i < n; i++) { const [ax, ay] = I[i], [bx, by] = I[(i + 1) % n], ex = bx - ax, ey = by - ay, u = borne(((s - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1); m = Math.min(m, (s - ax - ex * u) ** 2 + (y - ay - ey * u) ** 2); if (ay > y !== by > y && s < ax + (ex * (y - ay)) / ey) d = !d; }
    return Math.max((d ? -Math.sqrt(m) : Math.sqrt(m)) - r, x0 - x, x - x1, y0 - y);
  };
}
// Cuve de l'habitacle : planche de bord, banquettes, plancher. bord : [[s, demi-largeur, hauteur du bord], …] ; f : profondeur
export function cuve(bord, { fond = 0.78, c = '#33373a', planches = [], sol = 0.24, banquette = 0.17 } = {}) {
  const X = table(bord.map((q) => [q[0], q[1]])), Y = table(bord.map((q) => [q[0], q[2]])), a = bord[0][0], b = bord[bord.length - 1][0], n = Math.ceil((b - a) / 0.12), D = [], R = [];
  for (let i = 0; i <= n; i++) { const s = lerp(a, b, i / n), x = X(s), y = Y(s), xi = Math.min(sol, x * 0.55); R.push([[x, y - 0.012, s], [x - 0.03, y - 0.03, s], [x - 0.045, y - banquette, s], [xi, y - banquette - 0.01, s], [xi, y - fond, s], [0, y - fond, s]]); }
  const T = nappe(R, { envers: true }); for (const [i, k] of [[0, 1], [n, -1]]) { const r = R[i]; for (let j = 0; j + 1 < r.length; j++) { const o = [0, r[0][1], r[i ? 0 : 0][2]]; T.push(k > 0 ? [o, r[j], r[j + 1]] : [o, r[j + 1], r[j]]); } }
  D.push(...paire([{ piece: lisse(T, 30), c: (p, m) => (m[1] > 0.7 && p[1] > Y(p[2]) - banquette - 0.05 ? '#1e2123' : c) }]));
  // Boutons et manettes sur les banquettes
  for (let i = 0; i < 22; i++) { const s = lerp(a + 0.35, b - 0.25, (i + 0.5) / 22), x = X(s) - 0.1; if (x > sol + 0.02) D.push(...paire([{ piece: boite([x, Y(s) - banquette + 0.008, s], [0.028 + (i % 3) * 0.008, 0.01 + (i % 4) * 0.004, 0.018], 0.004), c: ['#5a5f62', '#8c9092', '#3f4447', '#b9b3a2'][i % 4] }])); }
  for (const q of planches) D.push(...planche(q, X, Y));
  return D;
}
// Planche de bord : casquette, écrans allumés, viseur tête haute (hud)
function planche({ s, y, l, h = 0.32, hud = true, ecrans = 3 }, X) {
  const D = [], w = l ?? X(s) - 0.05, v = (piece, c) => D.push({ piece, c });
  v(tole((u, t) => { const x = lerp(-w, w, t), k = Math.sqrt(Math.max(0, 1 - (x / w) ** 2 * 0.75)); return [x, y - 0.09 * (1 - k) + 0.012 * u, s + lerp(0.02, -0.34, u)]; }, -0.02, 4, 10), '#141618'); // casquette
  v(tole((u, t) => [lerp(w * 0.94, -w * 0.94, t), y - 0.03 - h * u - 0.07 * (2 * t - 1) ** 2 * (1 - u), s - 0.02 - 0.06 * u], 0.015, 3, 8), '#24282a');
  const e = (w * 1.62) / ecrans; for (let i = 0; i < ecrans; i++) { const x = (i - (ecrans - 1) / 2) * e; v(boite([x, y - 0.17, s - 0.012], [e * 0.42, 0.085, 0.012], 0.006), '#0d0f10'); v(boite([x, y - 0.17, s + 0.0015], [e * 0.36, 0.07, 0.002], 0.001), i === (ecrans >> 1) ? '#1f5a4a' : '#1c4a66'); }
  for (let i = 0; i < 9; i++) v(boite([(i - 4) * w * 0.19, y - 0.292, s - 0.02], [w * 0.06, 0.012, 0.012], 0.003), i % 3 ? '#8f9496' : '#c98a2a');
  if (hud) { v(boite([0, y + 0.012, s - 0.13], [0.075, 0.03, 0.11], 0.012), '#191b1d'); for (const g of [-1, 1]) v(plaque([[-0.05, 0], [0.05, 0], [0.028, 0.155], [0.008, 0.155]], 0.006, (a, b, k) => [g * 0.082 + k, y + 0.02 + b, s - 0.13 + a + b * 0.35]), '#26292b'); D.push({ piece: plaque([[-0.076, 0.045], [0.076, 0.045], [0.076, 0.165], [0.05, 0.18], [-0.05, 0.18], [-0.076, 0.165]], 0.004, (a, b, k) => [a, y + 0.02 + b, s - 0.15 + b * 0.45 + k]), c: '#5f8f78', verre: true }); }
  return D;
}
// Pilote assis dans son siège, l'œil en (0, y, s)
export function equipage(A, y, s, o = {}) {
  const p = pilote(o); A.dedans(place(siege(o), { y, s })); A.dedans(place(p.mat, { y, s })); A.dedans(place(p.brillant, { y, s }), '#0b0d10', 'brillant'); return A;
}

// ---------------------------------------------------------------------
// Écriture du fichier .glb
// ---------------------------------------------------------------------
export function ecris(A) {
  const t0 = Date.now(), { nom, centre: [cy, cs] } = A, r3 = (v) => Math.round(v * 1000) / 1000;
  // 1. Ombres douces : tout ce qui n'est pas transparent fait de l'ombre
  const lots = [], ajoute = (g, ou) => { for (const [mat, l] of Object.entries(g)) if (l.idx.length) lots.push({ mat, l, ou }); };
  ajoute(A.corps, 'corps'); ajoute(A.habitacle, 'habitacle'); for (const [n, g] of Object.entries(A.options)) ajoute(g, `option_${n}`); A.trains.forEach((t, i) => ajoute(t.lots, `train_${i + 1}`));
  const tas = (F) => { let n = 0; const L = lots.filter(F); for (const { l } of L) n += l.idx.length * 3; const t = new Float64Array(n); let k = 0; for (const { l } of L) for (const i of l.idx) { t[k++] = l.pos[i * 3]; t[k++] = l.pos[i * 3 + 1]; t[k++] = l.pos[i * 3 + 2]; } return t; };
  if (!VITE) {
    const fixe = arbre(tas((q) => !/^(train|option)/.test(q.ou) && q.mat !== 'verre' && q.mat !== 'brillant')), tout = A.trains.length ? arbre(tas((q) => !/^option/.test(q.ou) && q.mat !== 'verre' && q.mat !== 'brillant')) : fixe;
    for (const { l, ou, mat } of lots) {
      if (mat === 'verre' || mat === 'brillant') continue; const arb = /^train/.test(ou) ? tout : fixe, vus = new Map();
      for (let i = 0; i < l.pos.length / 3; i++) {
        const p = l.pos.slice(i * 3, i * 3 + 3), n = l.nor.slice(i * 3, i * 3 + 3), k = `${Math.round(Math.abs(p[0]) * 500)},${Math.round(p[1] * 500)},${Math.round(p[2] * 500)},${Math.round(Math.abs(n[0]) * 8)},${Math.round(n[1] * 8)},${Math.round(n[2] * 8)}`;
        let o = vus.get(k); if (o === undefined) { o = ombre(arb, p, n, { max: ou === 'habitacle' ? 0.9 : 2.4 }); vus.set(k, o); }
        const q = ou === 'habitacle' ? 0.3 + 0.7 * o : 0.16 + 0.84 * o ** 1.15; for (let d = 0; d < 3; d++) l.col[i * 3 + d] *= q;
      }
    }
  }
  // 2. Image de peinture : l'avion vu de dessus, de dessous, de gauche et de droite, côte à côte, en mètres
  const m = 0.08, L0 = A.s0 - m, L1 = A.long + 0.25, LL = L1 - L0, W = A.env / 2 + 0.12, [b0, b1] = A.haut, HH = b1 - b0, C = 0.3;
  const larg = 2 * LL + 3 * m, haut = 2 * W + HH + C + 4 * m, cartes = { D: [m, m], V: [2 * m + LL, m], G: [m, 2 * m + 2 * W], R: [2 * m + LL, 2 * m + 2 * W] }, yN = 3 * m + 2 * W + HH;
  const uv = (p, k) => { const [X, Y] = cartes[k === 'I' || k === 'F' ? 'D' : k] || [], [x, y, s] = p; if (k === 'F') return [(X + 0.15 + A.face.l + x) / larg, (Y + 2 * W - 0.15 - (y - A.face.y0)) / haut]; if (k === 'I') return [(X + 0.15 + s - A.interne[0]) / larg, (Y + 0.15 + y - A.interne[1]) / haut]; if (!cartes[k]) { const i = PLAGES.indexOf(k); if (i < 0) throw new Error(`plage inconnue : ${k}`); return [(m + (i + 0.5) * C) / larg, (yN + C / 2) / haut]; } return [(k === 'R' ? X + L1 - s : X + s - L0) / larg, (k === 'D' ? Y + x + W : k === 'V' ? Y + W - x : Y + b1 - y) / haut]; };
  // 3. Mise en nombres
  const morceaux = [], vues = [], acces = [], meshes = [], materials = [], noms = []; let taille = 0, triangles = 0, sommets = 0;
  const matIdx = (n) => { let i = noms.indexOf(n); if (i < 0) { const q = MATIERES[n]; i = noms.push(n) - 1; materials.push({ name: n, pbrMetallicRoughness: { baseColorFactor: [...(A.verre && n === 'verre' ? A.verre : q.c), q.a ?? 1], metallicFactor: q.m, roughnessFactor: q.r }, ...(q.a ? { alphaMode: 'BLEND' } : {}) }); } return i; };
  const pose = (tab, cible, pas) => { const b = Buffer.from(tab.buffer, tab.byteOffset, tab.byteLength); vues.push({ buffer: 0, byteOffset: taille, byteLength: b.length, target: cible, ...(pas ? { byteStride: pas } : {}) }); morceaux.push(b); taille += b.length; const r = (4 - (taille % 4)) % 4; if (r) { morceaux.push(Buffer.alloc(r)); taille += r; } return vues.length - 1; };
  const versGl = (p) => [p[0], p[1] - cy, cs - p[2]];
  const mesh = (L, dec) => { // L : lots d'un même nœud ; dec : origine du nœud ; rend le nœud du maillage, avec son échelle
    let demi = 0.01; for (const { l } of L) for (let i = 0; i < l.pos.length; i += 3) { const q = versGl([l.pos[i], l.pos[i + 1], l.pos[i + 2]]); for (let d = 0; d < 3; d++) demi = Math.max(demi, Math.abs(q[d] - dec[d])); }
    demi = Math.ceil(demi * 100) / 100; const K = 32767 / demi, primitives = [];
    for (const { mat, l } of L) {
      const pos = [], nor = [], col = [], tex = [], idx = [], vus = new Map(), P = (i) => versGl([l.pos[i * 3], l.pos[i * 3 + 1], l.pos[i * 3 + 2]]), peau = mat === 'peau';
      for (let t = 0; t < l.idx.length; t += 3) {
        let I = [l.idx[t], l.idx[t + 1], l.idx[t + 2]]; const [a, b, c] = I.map(P), g = cross(sub(b, a), sub(c, a)); if (Math.hypot(...g) < 1e-9) continue;
        const M = [0, 1, 2].map((d) => I.reduce((v, i) => v + l.nor[i * 3 + d], 0)); if (g[0] * M[0] + g[1] * M[1] - g[2] * M[2] < 0) I = [I[0], I[2], I[1]];
        let carte = ''; if (peau) { const tag = l.tag[t / 3], cote = Math.abs(M[0]) > (A.biais || 0.62) * Math.abs(M[1]); carte = tag && tag !== 'interne' ? tag : cote ? (M[0] > 0 ? 'G' : 'R') : M[1] > 0 ? 'D' : 'V'; if (tag === 'interne' && cote && M[0] * l.pos[I[0] * 3] < 0) carte = 'I'; if (A.face && !tag && l.pos[I[0] * 3 + 2] < A.face.s && -M[2] > A.face.n * Math.hypot(...M)) carte = 'F'; }
        for (const i of I) { const k = carte ? `${carte}${i}` : i; let q = vus.get(k); if (q === undefined) { q = vus.size; vus.set(k, q); const w = P(i); for (let d = 0; d < 3; d++) pos.push(Math.round((w[d] - dec[d]) * K)); pos.push(0); nor.push(Math.round(l.nor[i * 3] * 127), Math.round(l.nor[i * 3 + 1] * 127), Math.round(-l.nor[i * 3 + 2] * 127), 0); for (let d = 0; d < 3; d++) col.push(Math.round(borne(l.col[i * 3 + d], 0, 1) * 255)); col.push(255); if (peau) tex.push(...uv([l.pos[i * 3], l.pos[i * 3 + 1], l.pos[i * 3 + 2]], carte).map((v) => Math.round(borne(v, 0, 1) * 65535))); } idx.push(q); }
      }
      const n = pos.length / 4, min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) { min[d] = Math.min(min[d], pos[i * 4 + d]); max[d] = Math.max(max[d], pos[i * 4 + d]); }
      const at = { POSITION: acces.push({ bufferView: pose(Int16Array.from(pos), 34962, 8), componentType: 5122, normalized: true, count: n, type: 'VEC3', min, max }) - 1, NORMAL: acces.push({ bufferView: pose(Int8Array.from(nor), 34962, 4), componentType: 5120, normalized: true, count: n, type: 'VEC3' }) - 1 };
      if (mat !== 'verre') at.COLOR_0 = acces.push({ bufferView: pose(Uint8Array.from(col), 34962, 4), componentType: 5121, normalized: true, count: n, type: 'VEC3' }) - 1;
      if (peau) at.TEXCOORD_0 = acces.push({ bufferView: pose(Uint16Array.from(tex), 34962), componentType: 5123, normalized: true, count: n, type: 'VEC2' }) - 1;
      const I = n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), indices = acces.push({ bufferView: pose(I, 34963), componentType: n > 65535 ? 5125 : 5123, count: idx.length, type: 'SCALAR' }) - 1;
      primitives.push({ attributes: at, indices, material: matIdx(mat) }); triangles += idx.length / 3; sommets += n;
    }
    return { scale: [demi, demi, demi], mesh: meshes.push({ primitives }) - 1 };
  };
  const nodes = [{ name: 'avion', children: [] }], noeud = (n, parent = 0) => { nodes.push(n); (nodes[parent].children ||= []).push(nodes.length - 1); return nodes.length - 1; };
  const ordre = ['peau', 'detail', 'metal', 'brillant', 'verre'], de = (ou) => lots.filter((q) => q.ou === ou).sort((a, b) => ordre.indexOf(a.mat) - ordre.indexOf(b.mat));
  noeud({ name: 'corps', ...mesh(de('corps'), [0, 0, 0]) });
  if (de('habitacle').length) noeud({ name: 'habitacle', ...mesh(de('habitacle'), [0, 0, 0]) });
  for (const n of Object.keys(A.options)) noeud({ name: `option_${n}`, ...mesh(de(`option_${n}`), [0, 0, 0]) });
  A.trains.forEach((t, i) => { const o = versGl(t.pos), k = noeud({ name: `train_${i + 1}`, translation: o.map(r3) }); noeud({ name: `jambe_${i + 1}`, ...mesh(de(`train_${i + 1}`), o.map(r3)) }, k); });
  A.feux.forEach((f, i) => noeud({ name: `${f.nom}_${i + 1}`, translation: versGl(f.pos).map(r3) }));
  nodes[0].extras = { longueur: A.long, envergure: A.env, sol: r3(A.sol - cy), centre: [cy, cs], ...A.extra, plan: { L: A.long, hub: [], por: [], ...A.plan, peau: { l: r3(larg), h: r3(haut), s0: r3(L0), s1: r3(L1), w: r3(W), y0: b0, y1: b1, cartes: Object.fromEntries(Object.entries(cartes).map(([k, v]) => [k, v.map(r3)])), plages: [m, r3(yN), C, PLAGES], ...A.dessin } } };
  const json = { asset: { version: '2.0', generator: 'Radar Avions, outils/chasseurs.mjs', copyright: 'Domaine public (CC0)' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials, accessors: acces, bufferViews: vues, buffers: [{ byteLength: taille }] };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]); const bin = Buffer.concat(morceaux), tete = Buffer.alloc(12), hj = Buffer.alloc(8), hb = Buffer.alloc(8);
  tete.writeUInt32LE(0x46546c67, 0); tete.writeUInt32LE(2, 4); tete.writeUInt32LE(20 + j.length + 8 + bin.length, 8); hj.writeUInt32LE(j.length, 0); hj.writeUInt32LE(0x4e4f534a, 4); hb.writeUInt32LE(bin.length, 0); hb.writeUInt32LE(0x004e4942, 4);
  const fichier = Buffer.concat([tete, hj, j, hb, bin]); fs.writeFileSync(path.join(SORTIE, `${nom}.glb`), fichier);
  console.log(`${nom.padEnd(12)} ${String(triangles).padStart(6)} triangles ${String(sommets).padStart(6)} points ${(fichier.length / 1024).toFixed(0).padStart(5)} Ko ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

