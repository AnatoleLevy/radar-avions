// =====================================================================
//  Formes de base des modèles 3D : surfaces, fuselages, vitres, ailes, hélices, et écriture du fichier .glb
//
//  Repère glTF : l'avion regarde vers +Z, le haut est +Y, l'aile gauche est du côté +X.
//  Les mesures « s » sont des distances depuis le nez, vers l'arrière, en mètres.
//  Servi par ligne.mjs (avions de ligne) et modeles3d.mjs (tous les autres). Aucune dépendance.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arbre, ombre } from './sculpture.mjs';

export const SORTIE = process.env.SORTIE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'modeles');
export const RAD = Math.PI / 180;

// ---------------------------------------------------------------------
// Matières. La page recolore « derive » selon la catégorie de l'avion (ligne,
// cargo, militaire…), et remet en blanc les avions gris quand ils sont civils.
// ---------------------------------------------------------------------
export const MATIERES = {
  fuselage: { c: [0.90, 0.92, 0.95], m: 0.05, r: 0.42 },
  aile: { c: [0.66, 0.69, 0.74], m: 0.15, r: 0.5 },
  stab: { c: [0.72, 0.75, 0.79], m: 0.1, r: 0.5 }, // plan horizontal arrière
  ailette: { c: [0.90, 0.92, 0.95], m: 0.05, r: 0.42 }, // bouts d'ailes relevés
  carene: { c: [0.66, 0.69, 0.74], m: 0.1, r: 0.5 }, // rails des volets, sous l'aile
  derive: { c: [0.90, 0.55, 0.03], m: 0.05, r: 0.42 },
  moteur: { c: [0.82, 0.84, 0.88], m: 0.1, r: 0.4 },
  metal: { c: [0.55, 0.57, 0.60], m: 0.75, r: 0.35 },
  cadre: { c: [0.55, 0.57, 0.60], m: 0.75, r: 0.35 }, // comme « metal », mais invisible de l'intérieur (vue du cockpit)
  sombre: { c: [0.03, 0.035, 0.045], m: 0.1, r: 0.7 },
  conduit: { c: [0.42, 0.44, 0.47], m: 0.3, r: 0.45 }, // intérieur des entrées d'air
  aube: { c: [0.24, 0.25, 0.27], m: 0.8, r: 0.35 },
  echappement: { c: [0.36, 0.34, 0.32], m: 0.8, r: 0.4 },
  blanc: { c: [0.92, 0.93, 0.94], m: 0, r: 0.5 },
  jambe: { c: [0.8, 0.82, 0.84], m: 0.1, r: 0.45 }, // train d'atterrissage : jamais peint aux couleurs de la compagnie
  masque: { c: [0.004, 0.0045, 0.006], m: 0, r: 0.38 }, // contour noir des vitres (A350, A330neo)
  verre: { c: [0.014, 0.02, 0.026], m: 0.25, r: 0.07 },
  essuie: { c: [0.03, 0.032, 0.036], m: 0.2, r: 0.55 }, // essuie-glaces : cachés dans la vue du cockpit, qui a les siens
  pale: { c: [0.05, 0.055, 0.065], m: 0.1, r: 0.5 },
  disque: { c: [0.55, 0.58, 0.62], m: 0, r: 0.9, a: 0.16 }, // hélice qui tourne vite : disque transparent
  // Avions militaires et véhicules : couleurs fixes
  gris: { c: [0.40, 0.43, 0.46], m: 0.1, r: 0.6 },
  grisFonce: { c: [0.16, 0.18, 0.20], m: 0.1, r: 0.65 },
  furtif: { c: [0.066, 0.074, 0.083], m: 0.1, r: 0.6 }, // peinture du B-2
  noir: { c: [0.035, 0.037, 0.042], m: 0.1, r: 0.7 },
  jaune: { c: [0.95, 0.62, 0.02], m: 0.05, r: 0.5 },
};

// ---------------------------------------------------------------------
// Maillage : une liste de triangles par matière
// ---------------------------------------------------------------------
export class Maille {
  constructor() { this.tris = new Map(); }
  // rep : repère de peinture d'un réacteur { x, y, s, l, h } (centre, début, longueur, hauteur)
  // col : couleur propre à ce triangle [r, v, b], qui multiplie celle de la matière
  // nor : normales de ses trois points, quand la pièce les connaît (sinon elles sont calculées avec les triangles voisins)
  tri(mat, a, b, c, rep, col, nor) {
    if (!this.tris.has(mat)) this.tris.set(mat, []);
    const t = [a, b, c];
    if (rep) t.rep = rep;
    if (col) t.col = col;
    if (nor) t.nor = nor;
    this.tris.get(mat).push(t);
  }
  quad(mat, a, b, c, d, col) { this.tri(mat, a, b, c, null, col); this.tri(mat, a, c, d, null, col); }
  ajoute(autre, f = (p) => p, inverse = false) {
    for (const [mat, l] of autre.tris) for (const t of l) {
      const [a, b, c] = t, rep = t.rep && (inverse ? { ...t.rep, x: -t.rep.x } : t.rep);
      const nor = t.nor && (inverse ? [t.nor[0], t.nor[2], t.nor[1]].map(([x, y, z]) => [-x, y, z]) : t.nor);
      if (inverse) this.tri(mat, f(a), f(c), f(b), rep, t.col, nor); else this.tri(mat, f(a), f(b), f(c), rep, t.col, nor);
    }
    return this;
  }
  repere(rep) { for (const l of this.tris.values()) for (const t of l) t.rep = rep; return this; }
  teinte(col) { for (const l of this.tris.values()) for (const t of l) t.col = col; return this; }
  // Même pièce des deux côtés de l'avion
  symetrique(piece) { return this.ajoute(piece).ajoute(piece, ([x, y, z]) => [-x, y, z], true); }
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norme = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, k) => a + (b - a) * k;
export const borne = (v, a, b) => Math.min(b, Math.max(a, v));

// Courbe douce qui passe par des mesures [[s, valeur], …] sans jamais les dépasser (interpolation monotone)
// Même courbe, adoucie : les petites erreurs de mesure ne font plus de bosses. force(x) = largeur du lissage
export function adoucie(points, force) {
  const f = courbe(points), A = points[0][0], B = points[points.length - 1][0], fa = f(A), fb = f(B);
  const g = (x) => (x < A ? 2 * fa - f(2 * A - x) : x > B ? 2 * fb - f(2 * B - x) : f(x));
  const pas = 0.1, n = Math.ceil((B - A) / pas), V = [];
  for (let i = 0; i <= n; i++) {
    const x = Math.min(B, A + i * pas), l = force(x); let t = 0, p = 0;
    for (let k = -8; k <= 8; k++) { const w = Math.exp(-((k / 4) ** 2) / 2); t += w * g(x + (k / 4) * l); p += w; }
    V.push([x, t / p]);
  }
  return courbe(V.filter((q, i) => !i || q[0] > V[i - 1][0] + 1e-6));
}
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

// Relie des contours successifs (mêmes nombres de points) en une surface fermée.
// Le sens des triangles est corrigé tout seul pour que l'extérieur soit visible.
export function tube(mat, anneaux, { debut = true, fin = true, ferme = true, double = false } = {}) {
  const m = new Maille();
  const n = anneaux[0].length;
  const tris = [];
  const t = (a, b, c) => { if (Math.hypot(...cross(sub(b, a), sub(c, a))) > 1e-9) tris.push([a, b, c]); };
  for (let i = 0; i + 1 < anneaux.length; i++) {
    const A = anneaux[i], B = anneaux[i + 1];
    for (let j = 0; j < (ferme ? n : n - 1); j++) {
      const k = (j + 1) % n;
      t(A[j], B[j], B[k]); t(A[j], B[k], A[k]);
    }
  }
  const bouchon = (R, inv) => {
    const c = R.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; if (inv) t(c, R[k], R[j]); else t(c, R[j], R[k]); }
  };
  if (debut) bouchon(anneaux[0], false);
  if (fin) bouchon(anneaux[anneaux.length - 1], true);
  // Volume signé : négatif = surface retournée
  let v = 0;
  for (const [a, b, c] of tris) v += dot(a, cross(b, c));
  for (const [a, b, c] of tris) {
    if (v >= 0) m.tri(mat, a, b, c); else m.tri(mat, a, c, b);
    if (double) { if (v >= 0) m.tri(mat, a, c, b); else m.tri(mat, a, b, c); }
  }
  return m;
}

// ---------------------------------------------------------------------
// Fuselage : une fonction donne le point de surface pour (s, angle),
// ce qui permet d'y poser aussi les vitres et les hublots.
// angle 0 = dessus, 90° = côté gauche (+X), 180° = dessous
// ---------------------------------------------------------------------
export const lisser = (v) => { const u = borne(v, 0, 1); return u * u * (3 - 2 * u); };
export function fuselage(o) {
  const T = o.coupes; // fuselage mesuré : [[s, haut, bas, demi-largeur, hauteur du plus large ?, arrondi du haut ?, arrondi du bas ?], …]
  const L = T ? T[T.length - 1][0] : o.long;
  const R = T ? Math.max(...T.map((c) => c[3])) : o.l / 2, H = T ? Math.max(...T.map((c) => (c[1] - c[2]) / 2)) : (o.h || o.l) / 2;
  const nez = o.nez, queue = o.queue;
  const bosse = o.bosse && { haut: courbe(o.bosse.haut), r: courbe(o.bosse.r), de: o.bosse.haut[0][0], a: o.bosse.haut[o.bosse.haut.length - 1][0] }; // pont supérieur du 747
  // Le long du nez, les mesures sont reliées selon la racine carrée de la distance : un bout rond, sans pointe ni pli
  const NEZ = 4, versU = (s) => (s < NEZ ? Math.sqrt(Math.max(0, s) / NEZ) * 2 * NEZ : s + NEZ);
  const bout0 = T && (T[0][1] + T[0][2]) / 2;
  const mesure = T && [1, 2, 3].map((i) => adoucie(T.map((c, j) => [versU(c[0]), j ? c[i] : i === 3 ? 0 : bout0]), (x) => (x < 2 * NEZ ? 0.35 : borne(0.35 + (x - 2 * NEZ) * 0.1, 0.35, 0.9))));
  const large = T && T.some((c) => c[4] !== undefined) && adoucie(T.map((c, j) => [versU(c[0]), c[4] ?? (j ? (c[1] + c[2]) / 2 : bout0)]), (x) => (x < 2 * NEZ ? 0.35 : borne(0.35 + (x - 2 * NEZ) * 0.1, 0.35, 0.9))); // 5e valeur d'une coupe : hauteur du point le plus large
  const lisse5 = (i, defaut) => T && T.some((c) => c[i] !== undefined) && adoucie(T.map((c) => [versU(c[0]), c[i] ?? defaut]), () => 0.5), carreH = lisse5(5, o.carre ?? 2), carreB = lisse5(6, o.carre ?? 2); // 6e et 7e valeurs : arrondi du haut et du bas (2 = ellipse, moins = pointu, plus = plat)
  const profil = T ? (s) => {
    const u = versU(s), haut = mesure[0](u), bas = mesure[1](u);
    return { l: Math.max(1e-4, mesure[2](u)), h: Math.max(1e-4, (haut - bas) / 2), y: (haut + bas) / 2, m: large ? borne(large(u), bas + (haut - bas) * 0.12, haut - (haut - bas) * 0.12) : undefined };
  } : (s) => {
    let k = 1, y = 0, kh = 1;
    if (s < nez) {
      const u = borne(s / nez, 0, 1);
      k = Math.pow(1 - Math.pow(1 - u, o.nezP ?? 2.1), o.nezQ ?? 0.62);
      kh = Math.pow(1 - Math.pow(1 - u, o.nezP ?? 2.1), (o.nezQ ?? 0.62) * 1.06);
      y = -(o.nezBas ?? 0.16) * 2 * H * Math.pow(1 - u, 1.7);
    } else if (s > L - queue) {
      const u = borne((s - (L - queue)) / queue, 0, 1);
      const b = o.queueBout ?? 0.1;
      k = 1 - (1 - b) * Math.pow(u, o.queueP ?? 1.75);
      kh = 1 - (1 - (o.queueBoutH ?? b)) * Math.pow(u, o.queueP ?? 1.75);
      y = (o.queueHaut ?? 0.62) * H * Math.pow(u, o.queueP ?? 1.75); // le dessous remonte, le dessus reste presque droit
    }
    return { l: R * k, h: H * kh, y };
  };
  const pointRond = (s, a) => {
    const p = profil(s);
    const sa = Math.sin(a), ca = Math.cos(a);
    const e = ca > 0 && carreH ? carreH(versU(s)) : ca <= 0 && carreB ? carreB(versU(s)) : o.carre ?? 2; // 2 = ellipse ; plus grand = section plus carrée
    const q = Math.pow(Math.pow(Math.abs(sa), e) + Math.pow(Math.abs(ca), e), -1 / e);
    let x = p.l * sa * q, y = p.m === undefined ? p.y + p.h * ca * q : p.m + (ca > 0 ? p.y + p.h - p.m : p.m - p.y + p.h) * ca * q; // m : hauteur du point le plus large, si la section n'est pas symétrique
    if (bosse && s > bosse.de && s < bosse.a) {
      // Lobe du pont supérieur : un cercle plus étroit, raccordé en douceur au lobe principal
      const r = bosse.r(s), dy = p.y - (bosse.haut(s) - r), B = dy * ca, D = B * B - dy * dy + r * r;
      if (D > 0) {
        const t = -B + Math.sqrt(D), t0 = Math.hypot(x, y - p.y), k = 0.5;
        const g = Math.max(0, k - Math.abs(t - t0)) / k, tt = Math.max(t, t0) + g * g * k * 0.25 * borne((s - bosse.de) / 2, 0, 1) * borne((bosse.a - s) / 3, 0, 1);
        x = tt * sa; y = p.y + tt * ca;
      }
    }
    return [x, y, -s];
  };
  // Vitres du poste : les vraies sont des panneaux plats. Le nez est taillé en facettes : sur chaque vitre la surface
  // rejoint le plan des coins, entre deux vitres elle passe d'un plan à l'autre, et plus loin elle redevient ronde.
  const facettes = [], plat = o.bordPlat ?? 0.06, fondu = o.fondu ?? 0.2; // largeur plate autour de la vitre : le cadre s'y pose
  const point = (s, a, creux = 0) => {
    const p = pointRond(s, a);
    if (!facettes.length || s < facettes.de || s > facettes.a) return p;
    const q = [Math.abs(p[0]), p[1], p[2]], sa = Math.abs(Math.sin(a)), ca = Math.cos(a);
    let W = 0, D = 0, pres = 9, taille = 9, bord = 9;
    for (const F of facettes) {
      const k = F.n[0] * sa + F.n[1] * ca, u = dot(sub(q, F.mil), F.u), v = dot(sub(q, F.mil), F.v), e = dot(F.n, sub(q, F.mil)) - F.bombe(u, v);
      if (k < 0.2 || Math.abs(e) > 0.5) continue;
      const d0 = horsDe(F.P, u, v), d = d0 - plat;
      let delta = borne(-e / k, -0.45, 0.25);
      if (delta > 0) delta *= 1 - lisser(d0 / (o.bourrelet ?? 0.07)); // hors de la vitre, la tôle retrouve vite sa rondeur : pas de bourrelet
      bord = Math.min(bord, d0);
      if (d0 <= 1e-4) taille = Math.min(taille, delta); // sur la vitre : exactement son plan
      else { const w = (lisser((k - 0.2) / 0.35) * (1 - lisser((Math.abs(e) - 0.2) / 0.3)) + 1e-6) / (d0 * d0); W += w; D += w * delta; pres = Math.min(pres, Math.max(0, d)); } // entre deux vitres : passage progressif d'un plan à l'autre, sans pli
    }
    if (taille < 9) { W = 1; D = taille; pres = 0; }
    if (!W || pres > fondu) return p;
    const t = (D / W) * (1 - lisser(pres / fondu)) * (o.plan ?? 1) - (bord < (o.creuxBord ?? 0.02) ? creux : 0);
    return [p[0] + t * Math.sin(a), p[1] + t * ca, p[2]];
  };
  // Angle du point de la surface qui se trouve à la hauteur y (vue de profil)
  const angleDe = (s, y) => {
    let a = 0, b = Math.PI;
    for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (point(s, m)[1] > y) a = m; else b = m; }
    return (a + b) / 2;
  };
  const normale = (s, a) => {
    const d = 0.02, e = 0.01;
    const ds = sub(point(s + d, a), point(Math.max(0, s - d), a)), da = sub(point(s, a + e), point(s, a - e));
    let n = norme(cross(da, ds));
    const c = profil(s);
    const p = point(s, a);
    if (n[0] * p[0] + n[1] * (p[1] - c.y) < 0) n = n.map((v) => -v);
    return n;
  };
  // Coins des vitres : [s, hauteur], [s, null] sur l'axe de l'avion, [s, null, x] à x mètres de l'axe (x < 0 : de l'autre côté, pour une vitre centrale)
  const angleX = (s, x) => { if (x < 0) return -angleX(s, -x); let a = 0, b = Math.PI / 2; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (point(s, m)[0] < x) a = m; else b = m; } return (a + b) / 2; };
  const panneaux = T && (o.vitres || []).map((coins) => coins.map(([s, y, x]) => [s, (y === null ? (x ? angleX(s, x) : angleX(s, 0.045)) : angleDe(s, y)) / RAD]));
  if (panneaux) {
    const F = panneaux.map((q) => planDes(q.map(([s, a]) => pointRond(s, a * RAD))));
    const S = panneaux.flat().map((q) => q[0]);
    facettes.push(...F); facettes.de = Math.min(...S) - fondu - 0.2; facettes.a = Math.max(...S) + fondu + 0.2;
  }
  const N = o.cotes ?? (T ? 52 : 36), tour = Array.from({ length: N }, (_, j) => (j / N) * 2 * Math.PI);
  let pas = [];
  if (T) {
    pas.push(0, 0.004, 0.016, 0.04, 0.08, 0.14);
    for (let i = 0; i + 1 < T.length; i++) {
      const [a, b] = [T[i][0], T[i + 1][0]], n = Math.max(1, Math.ceil((b - a) / (T[i][3] === T[i + 1][3] ? o.pas ?? 4 : a < 6 ? 0.26 : Math.min(0.8, o.pas ?? 0.8))));
      for (let j = i || a > 0 ? 0 : 1; j < n; j++) { const v = lerp(a, b, j / n); if (v > 0.15) pas.push(v); }
    }
    pas.push(L);
    for (let v = o.bosse ? 6 : 99; v < (o.bosse ? o.bosse.haut[o.bosse.haut.length - 1][0] : 0); v += 1.2) pas.push(v);
    if (facettes.length) { const a = Math.max(0.2, facettes.de), b = facettes.a; pas = pas.filter((v) => v < a - 0.04 || v > b + 0.04); pas.push(a, b); }
  } else {
  for (const u of [0.0015, 0.012, 0.04, 0.09, 0.16, 0.25, 0.36, 0.48, 0.62, 0.8]) pas.push(nez * u);
  const milieu = o.pasMilieu || Math.max(2, Math.round((L - nez - queue) / (R * 2.5)));
  for (let i = 0; i <= milieu; i++) pas.push(lerp(nez, L - queue, i / milieu));
  for (const u of [0.12, 0.24, 0.36, 0.48, 0.6, 0.71, 0.81, 0.9, 0.96, 1]) pas.push(L - queue + queue * u);
  }
  pas.sort((a, b) => a - b);
  pas = pas.filter((v, i) => !i || v - pas[i - 1] > (v > 0.3 ? 0.03 : 0.004));
  const maille = new Maille(), anneau = (T2, s) => T2.map((a) => point(s, a, 0.022)); // sous les vitres, la tôle est un peu en retrait : elle ne peut pas les traverser
  if (!facettes.length) maille.ajoute(tube(o.mat || 'fuselage', pas.map((s) => anneau(tour, s))));
  else {
    // Autour des vitres : des points bien plus serrés, sur la moitié haute. Aux deux raccords, les points ajoutés sont confondus avec les autres : aucune fente
    const de = Math.max(0.2, facettes.de), a = facettes.a, K = 4, n = Math.round((a - de) / 0.045), haut = (t) => Math.cos(t) > -0.3;
    const serre = (s, bord) => tour.flatMap((t, j) => {
      const t2 = t + (2 * Math.PI) / N; if (!haut(t) && !haut(t2)) return [point(s, t, 0.022)];
      return Array.from({ length: K }, (_, i) => (bord ? point(s, i < K / 2 ? t : t2) : point(s, lerp(t, t2, i / K), 0.022)));
    });
    maille.ajoute(tube(o.mat || 'fuselage', pas.filter((v) => v <= de).map((s) => anneau(tour, s)), { fin: false }));
    maille.ajoute(tube(o.mat || 'fuselage', Array.from({ length: n + 1 }, (_, i) => serre(lerp(de, a, i / n), !i || i === n)), { debut: false, fin: false }));
    maille.ajoute(tube(o.mat || 'fuselage', pas.filter((v) => v >= a).map((s) => anneau(tour, s)), { debut: false }));
  }

  // Pièce collée sur le fuselage (vitre, hublot) : quadrilatère (s, angle) suivant la surface
  const colle = (mat, coins, { n = 3, dec = 0.012 } = {}) => {
    const m = new Maille();
    const P = (u, v) => {
      const [A, B, C, D] = coins;
      const s = lerp(lerp(A[0], B[0], u), lerp(D[0], C[0], u), v), a = lerp(lerp(A[1], B[1], u), lerp(D[1], C[1], u), v) * RAD;
      const p = point(s, a), nn = normale(s, a);
      return [p[0] + nn[0] * dec, p[1] + nn[1] * dec, p[2] + nn[2] * dec];
    };
    const C0 = coins.reduce((t, c) => [t[0] + c[0] / 4, t[1] + c[1] / 4], [0, 0]);
    const dehors = normale(C0[0], C0[1] * RAD);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = P(i / n, j / n), b = P((i + 1) / n, j / n), c = P((i + 1) / n, (j + 1) / n), d = P(i / n, (j + 1) / n);
      if (dot(cross(sub(b, a), sub(c, a)), dehors) > 0) m.quad(mat, a, b, c, d); else m.quad(mat, a, d, c, b);
    }
    return m;
  };
  const angleEn = (p, s) => {
    const q = profil(s), lobe = bosse && s > bosse.de && s < bosse.a;
    if (q.m !== undefined) return Math.atan2(p[0] / q.l, (p[1] - q.m) / (p[1] > q.m ? q.y + q.h - q.m : q.m - q.y + q.h));
    return lobe ? Math.atan2(p[0], p[1] - q.y) : Math.atan2(p[0] / q.l, (p[1] - q.y) / q.h);
  };
  const vitre = (mat, coins, opts) => vitreSur({ point, normale, angleEn }, mat, coins, opts);
  return { maille, point, normale, profil, colle, vitre, angleDe, angleX, angleEn, panneaux, R, H, L };
}

// Plan moyen d'une vitre, avec ses deux axes et son contour dans ce plan
export function planDes(C) {
  const n0 = C.length, mil = C.reduce((t, c) => t.map((v, i) => v + c[i] / n0), [0, 0, 0]);
  let n = [0, 0, 0]; // méthode de Newell : marche pour un contour de 3 à 6 coins pas tout à fait plat
  C.forEach((a, i) => { const b = C[(i + 1) % n0], c = cross(sub(a, mil), sub(b, mil)); n = n.map((v, k) => v + c[k]); });
  n = norme(n); if (n[0] * mil[0] + n[1] * Math.abs(mil[1]) < 0) n = n.map((v) => -v);
  const u = norme(sub(sub(C[1], C[0]), n.map((v) => v * dot(n, sub(C[1], C[0]))))), v = cross(n, u);
  let P = C.map((c) => [dot(sub(c, mil), u), dot(sub(c, mil), v)]);
  const aire = P.reduce((t, a, i) => { const b = P[(i + 1) % n0]; return t + a[0] * b[1] - a[1] * b[0]; }, 0);
  // Les coins mesurés ne sont pas toujours dans un même plan : un léger vrillage rattrape l'écart
  const h = C.map((c) => dot(n, sub(c, mil))), M = P.map(([a, b]) => [1, a, b, a * b]);
  let X = [0, 0, 0, 0];
  if (n0 > 3) {
    const A = [0, 1, 2, 3].map((i) => [...[0, 1, 2, 3].map((j) => M.reduce((t, q) => t + q[i] * q[j], 0) + (i === j ? 1e-9 : 0)), M.reduce((t, q, k) => t + q[i] * h[k], 0)]);
    for (let i = 0; i < 4; i++) { let k = i; for (let j = i; j < 4; j++) if (Math.abs(A[j][i]) > Math.abs(A[k][i])) k = j; [A[i], A[k]] = [A[k], A[i]]; for (let j = 0; j < 4; j++) if (j !== i) { const g = A[j][i] / A[i][i]; for (let c = i; c < 5; c++) A[j][c] -= g * A[i][c]; } }
    X = [0, 1, 2, 3].map((i) => A[i][4] / A[i][i]);
  }
  if (aire < 0) P = P.reverse();
  return { mil, n, u, v, P, bombe: (a, b) => X[0] + X[1] * a + X[2] * b + X[3] * a * b };
}
// Distance d'un point au contour : négative ou nulle à l'intérieur
export function horsDe(P, x, y) {
  let dedans = true, d = 1e9;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], px = x - a[0], py = y - a[1];
    if (ex * py - ey * px < 0) dedans = false;
    const t = borne((px * ex + py * ey) / (ex * ex + ey * ey), 0, 1); d = Math.min(d, Math.hypot(px - t * ex, py - t * ey));
  }
  return dedans ? 0 : d;
}
// Vitres du poste de pilotage. cadre = largeur de l'encadrement de métal (0 = aucun)
export function vitres(m, f, { cadre = 0.032, joint = 0.013, essuie = 'dedans', masque, ronds = [], lisere } = {}) {
  if (masque) m.symetrique(bandeau(f, masque));
  const centrale = (q) => q.some(([, a]) => a < 0); // vitre centrale, à cheval sur l'axe : posée une seule fois
  // Le cadre s'arrête à mi-chemin de la vitre voisine
  const C3 = f.panneaux.map((q) => q.map(([s, a]) => f.point(s, a * RAD))), moitieVide = (i) => C3[i].map((a, k) => {
    const b = C3[i][(k + 1) % C3[i].length], mil = a.map((v, c) => (v + b[c]) / 2), autres = [...C3.filter((_, j) => j !== i), ...(centrale(f.panneaux[i]) ? [] : [C3[i].map(([x, y, z]) => [-x, y, z])])];
    let d = 9;
    for (const O of autres) O.forEach((p, j) => { const e = sub(O[(j + 1) % O.length], p), t = borne(dot(sub(mil, p), e) / dot(e, e), 0, 1); d = Math.min(d, Math.hypot(...sub(mil, p.map((v, c) => v + e[c] * t)))); });
    return d / 2;
  });
  f.panneaux.forEach((q, i) => {
    const pose = (v) => (centrale(q) ? m.ajoute(v) : m.symetrique(v)), place = moitieVide(i), M = (v) => place.map((d) => Math.min(v, d));
    if (cadre && !masque) pose(f.vitre('cadre', q, { dec: 0.007, marge: M(cadre + joint), rond: 0.075, dedans: 0.004 }));
    const rond = ronds[i];
    if (lisere?.[i]) pose(f.vitre('cadre', q, { dec: 0.02, marge: lisere[i], rond: (rond ?? 0.05) + lisere[i], dedans: 0.004 })); // fin bord de métal clair sur le masque noir
    else pose(f.vitre('sombre', q, { dec: masque ? 0.016 : 0.011, marge: M(joint), rond: rond ?? 0.06, dedans: 0.012 }));
    pose(f.vitre('verre', q, { dec: masque ? 0.019 : 0.014, rond: rond ?? 0.05 }));
    if (!i && essuie) m.symetrique(essuieGlace(f, q, essuie));
  });
}
// Contour noir des vitres (A350, A330neo) : bande lisse entre deux courbes. bas et haut = [[s, hauteur], …], ou [s, null, x] à x mètres de l'axe
export function bandeau(f, { bas, haut }) {
  const m = new Maille(), n = 64, k = 14;
  const ligne = (L) => {
    const A = L.map(([s, y, x]) => [s, y === null ? (x ? f.angleX(s, x) : 0) : f.angleDe(s, y)]);
    return (t) => { const x = t * (A.length - 1), i = Math.min(A.length - 2, Math.floor(x)), u = x - i, q = (j) => A[borne(j, 0, A.length - 1)]; return [0, 1].map((c) => { const [a, b, d, e] = [q(i - 1)[c], q(i)[c], q(i + 1)[c], q(i + 2)[c]]; return 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u ** 3); }); };
  };
  const B = ligne(bas), H = ligne(haut);
  const P = (i, j) => { const a = B(i / n), b = H(i / n), s = lerp(a[0], b[0], j / k), g = lerp(a[1], b[1], j / k), p = f.point(s, g), v = f.normale(s, g); return p.map((c, d) => c + v[d] * 0.012); };
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const [a, b, c, d] = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], g = cross(sub(c, a), sub(d, b));
    if (g[0] + g[1] > 0) m.quad('masque', a, b, c, d); else m.quad('masque', a, d, c, b);
  }
  return m;
}
// Essuie-glace posé le long du bord bas du pare-brise ; son axe est près du milieu de l'avion (« dedans ») ou vers le côté (« dehors »)
export function essuieGlace(f, q, cote) {
  if (cote === 'debout') { // A350 : rangés debout, de part et d'autre du montant central
    const m = new Maille(), [s0, s1] = [q[0][0] - 0.12, q[q.length - 1][0] - 0.1], N = 10;
    const P = (s, x, haut) => { const a = f.angleX(s, x), p = f.point(s, a), n = f.normale(s, a); return p.map((v, i) => v + n[i] * haut); };
    const bras = (t) => P(lerp(s0, lerp(s0, s1, 0.62), t), lerp(0.13, 0.062, Math.min(1, t * 2.2)), lerp(0.035, 0.06, t)), balai = (t) => P(lerp(s0 + 0.16, s1, t), 0.055, 0.036);
    for (let i = 0; i < N; i++) { m.ajoute(cylindre('essuie', bras(i / N), bras((i + 1) / N), 0.012, 6)); m.ajoute(cylindre('essuie', balai(i / N), balai((i + 1) / N), 0.009, 6)); }
    m.ajoute(cylindre('essuie', P(s0, 0.13, -0.03), P(s0, 0.13, 0.05), 0.028, 10));
    return m;
  }
  const C = q.map(([s, a]) => f.point(s, a * RAD)), { n } = planDes(C), m = new Maille(), bas = C.length > 4 ? [C[0], C[1], C[2]] : [C[0], C[1]];
  const [A, B] = bas.length > 2 ? [bas[1], bas[2]] : bas, e = norme(sub(B, A)), mil = C.reduce((t, c) => t.map((v, i) => v + c[i] / C.length), [0, 0, 0]);
  let o = norme(cross(n, e)); if (dot(o, sub(mil, A)) > 0) o = o.map((v) => -v);
  const P = (t, bord, haut) => {
    const p = A.map((v, i) => lerp(v, B[i], t) + o[i] * bord), z = -p[2], a = f.angleEn(p, z), r = f.point(z, a), g = f.normale(z, a);
    return r.map((v, i) => v + g[i] * haut);
  };
  if (cote === 'bas') { // A320 : couché sur le joint du bas de la vitre, axe côté extérieur
    const T = [0.9, 0.12], N = 8;
    for (let i = 0; i < N; i++) m.ajoute(cylindre('essuie', P(lerp(T[0], T[1], i / N), 0.005, 0.03), P(lerp(T[0], T[1], (i + 1) / N), 0.005, 0.03), 0.011, 6));
    m.ajoute(cylindre('essuie', P(0.93, 0.04, -0.03), P(0.93, 0.04, 0.04), 0.024, 10));
    return m;
  }
  const axe = cote === 'dehors' ? 0.8 : 0.14, bout = cote === 'dehors' ? 0.08 : 0.94, pied = cote === 'dehors' ? 0.97 : 0.02, N = 8;
  for (let i = 0; i < N; i++) m.ajoute(cylindre('essuie', P(lerp(pied, bout, i / N), -0.02, 0.032), P(lerp(pied, bout, (i + 1) / N), -0.02, 0.032), 0.01, 6)); // balai
  const coude = (t) => P(lerp(axe, (pied + bout) / 2, t), lerp(0.085, -0.02, t), lerp(0.03, 0.046, t));
  for (let i = 0; i < 4; i++) m.ajoute(cylindre('essuie', coude(i / 4), coude((i + 1) / 4), 0.012, 6)); // bras
  m.ajoute(cylindre('essuie', P(axe, 0.085, -0.03), P(axe, 0.085, 0.036), 0.026, 10)); // axe
  return m;
}

// Coque : section « superellipse » variable (avions légers, militaires, hélicoptère, véhicule).
// Une section = { s, l, h, y, e, x } : demi-largeur, demi-hauteur, hauteur du centre, rondeur (2 = ellipse)
export const contour = (q, a) => {
  const e = 2 / (q.e || 2), sa = Math.sin(a), ca = Math.cos(a);
  const hh = ca > 0 ? q.h : q.hb ?? q.h; // demi-hauteur du bas, si elle est différente
  return [(q.x || 0) + q.l * Math.sign(sa) * Math.abs(sa) ** e, (q.y || 0) + hh * Math.sign(ca) * Math.abs(ca) ** e, -q.s];
};
// Ajoute des sections intermédiaires (courbe douce entre les mesures données)
export function lisse(secs, n = 4) {
  const out = [];
  const val = (q, k) => q[k] ?? (k === 'e' ? 2 : k === 'hb' ? q.h : 0);
  for (let i = 0; i + 1 < secs.length; i++) {
    const [p0, p1, p2, p3] = [secs[Math.max(0, i - 1)], secs[i], secs[i + 1], secs[Math.min(secs.length - 1, i + 2)]];
    for (let j = 0; j < n; j++) {
      const u = j / n, q = { s: lerp(p1.s, p2.s, u) };
      for (const k of ['l', 'h', 'hb', 'y', 'e', 'x']) {
        const a = val(p1, k), b = val(p2, k), d = p2.s - p1.s || 1e-6;
        const pente = (x, y) => { const m1 = (val(y, k) - val(x, k)) / ((y.s - x.s) || 1e-6); return m1; };
        const g = (b - a) / d;
        let ma = i ? (pente(p0, p1) + g) / 2 : g, mb = i + 2 < secs.length ? (pente(p2, p3) + g) / 2 : g;
        if (pente(p0, p1) * g <= 0 && i) ma = 0;
        if (pente(p2, p3) * g <= 0 && i + 2 < secs.length) mb = 0;
        ma = borne(ma, -3 * Math.abs(g), 3 * Math.abs(g)); mb = borne(mb, -3 * Math.abs(g), 3 * Math.abs(g));
        const u2 = u * u, u3 = u2 * u;
        q[k] = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * d * ma + (3 * u2 - 2 * u3) * b + (u3 - u2) * d * mb;
      }
      out.push(q);
    }
  }
  const z = secs[secs.length - 1];
  out.push({ s: z.s, l: z.l, h: z.h, hb: val(z, 'hb'), y: val(z, 'y'), e: val(z, 'e'), x: val(z, 'x') });
  return out;
}
export function coque(matiere, secs, { n = 28, pas = 4 } = {}) {
  return tube(matiere, lisse(secs, pas).map((q) => Array.from({ length: n }, (_, j) => contour(q, (j / n) * 2 * Math.PI))));
}
// Section d'une coque à la distance s du nez
export function coupe(secs, s, L = lisse(secs, 8)) {
  let i = 0;
  while (i + 2 < L.length && L[i + 1].s < s) i++;
  const a = L[i], b = L[i + 1], u = borne((s - a.s) / (b.s - a.s || 1e-6), 0, 1), q = { s };
  for (const k of ['l', 'h', 'hb', 'y', 'e', 'x']) q[k] = lerp(a[k], b[k], u);
  return q;
}
// Morceau de peau (vitre, bande) posé sur une coque entre s0 et s1, des angles a0 à a1 (degrés)
export function peau(matiere, secs, s0, s1, a0, a1, { dec = 0.015, n = 6, biais = 0 } = {}) {
  const m = new Maille();
  const P = (u, v) => {
    const a = lerp(a0, a1, v) * RAD, s = lerp(s0, s1, u) + biais * (v - 0.5);
    const q = coupe(secs, s), p = contour(q, a), c = [q.x, q.y, -s];
    const d = norme([p[0] - c[0], p[1] - c[1], 0]);
    return [p[0] + d[0] * dec, p[1] + d[1] * dec, p[2]];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = P(i / n, j / n), b = P((i + 1) / n, j / n), c = P((i + 1) / n, (j + 1) / n), d = P(i / n, (j + 1) / n);
    const q = coupe(secs, s0), dehors = [a[0] - q.x, a[1] - q.y, 0];
    if (dot(cross(sub(b, a), sub(c, a)), dehors) > 0) m.quad(matiere, a, b, c, d); else m.quad(matiere, a, d, c, b);
  }
  return m;
}

// Vitre posée sur la surface : contour à bords droits et coins arrondis. coins = [[s, angle en degrés], …] (3 à 6 coins)
export function vitreSur({ point, normale, angleEn }, mat, coins, { dec = 0.016, rond = 0.07, marge = 0, dedans = 0 } = {}) {
  const m = new Maille(), C = coins.map(([s, a]) => point(s, a * RAD)), n = C.length;
  const mil = C.reduce((t, c) => t.map((v, i) => v + c[i] / n), [0, 0, 0]);
  const F = planDes(C); // chaque bord est écarté de « marge » : un cadre de largeur régulière
  const bords = (marge) => C.map((c, i) => {
    if (!marge) return c;
    const m1 = marge[(i + n - 1) % n] ?? marge, m2 = marge[i] ?? marge;
    const dehors2 = (a, b) => { let g = norme(cross(F.n, sub(b, a))); if (dot(g, sub(mil, a)) > 0) g = g.map((v) => -v); return g; };
    const g1 = dehors2(C[(i + n - 1) % n], c), g2 = dehors2(c, C[(i + 1) % n]), w = dot(g1, g2), D = Math.max(0.2, 1 - w * w), k1 = (m1 - m2 * w) / D, k2 = (m2 - m1 * w) / D;
    return c.map((v, d) => v + g1[d] * k1 + g2[d] * k2);
  });
  const surface = (p) => { // ramène un point sur la peau de l'avion
    const s = Math.max(0.01, -p[2]), a = angleEn(p, s), r = point(s, a), nn = normale(s, a);
    return r.map((v, i) => v + nn[i] * dec);
  };
  const contourA = (marge) => {
    const B = bords(marge), tour = [];
    for (let i = 0; i < n; i++) {
      const a = B[(i + n - 1) % n], b = B[i], c = B[(i + 1) % n], lab = Math.hypot(...sub(a, b)), lbc = Math.hypot(...sub(c, b));
      const r = Math.min(rond, lab * 0.4, lbc * 0.4), P = b.map((v, k) => v + ((a[k] - v) / lab) * r), Q = b.map((v, k) => v + ((c[k] - v) / lbc) * r);
      for (let j = 0; j <= 4; j++) { const t = j / 4; tour.push(b.map((v, k) => (1 - t) ** 2 * P[k] + 2 * t * (1 - t) * v + t * t * Q[k])); }
      const A2 = C.length && B[(i + 1) % n], r2 = Math.min(rond, lbc * 0.4), Z = A2.map((v, k) => v + ((b[k] - v) / lbc) * r2);
      for (let j = 1; j < 8; j++) tour.push(Q.map((v, k) => lerp(v, Z[k], j / 8)));
    }
    return tour;
  };
  const tour = contourA(marge);
  const anneau = (k) => tour.map((p) => surface(p.map((v, i) => lerp(mil[i], v, k))));
  const centre = surface(mil), dehors = normale(-mil[2], angleEn(mil, -mil[2]));
  const tri = (a, b, c) => { const nn = cross(sub(b, a), sub(c, a)); if (Math.hypot(...nn) < 1e-9) return; if (dot(nn, dehors) > 0) m.tri(mat, a, b, c); else m.tri(mat, a, c, b); };
  if (dedans) { // cadre ou joint : une bande étroite, en petits pas pour bien suivre la tôle
    const int = contourA(-dedans), tours = [0, 0.25, 0.5, 0.75, 1].map((t) => tour.map((p, j) => surface(p.map((v, i) => lerp(v, int[j][i], t)))));
    for (let i = 0; i < 4; i++) for (let j = 0; j < tour.length; j++) { const k = (j + 1) % tour.length; tri(tours[i][j], tours[i + 1][j], tours[i + 1][k]); tri(tours[i][j], tours[i + 1][k], tours[i][k]); }
    return m;
  }
  const K = [0.2, 0.4, 0.6, 0.8, 1].map(anneau), N2 = tour.length;
  for (let j = 0; j < N2; j++) { const k = (j + 1) % N2; tri(centre, K[0][j], K[0][k]); for (let i = 0; i < 4; i++) { tri(K[i][j], K[i + 1][j], K[i + 1][k]); tri(K[i][j], K[i + 1][k], K[i][k]); } }
  return m;
}

// Pare-brise : trois vitres de chaque côté. Les mesures sont en fraction de la longueur du nez.
export function parebrise(m, f, nez, v) {
  for (const [a, b, c, d] of v) {
    const q = (p) => [p[0] * nez, p[1]];
    const Q = [q(a), q(b), q(c), q(d)];
    m.symetrique(f.vitre('sombre', Q, { dec: 0.008, marge: 0.02, rond: 0.07 }));
    m.symetrique(f.vitre('verre', Q, { dec: 0.015, rond: 0.05 }));
  }
}
// Vitres d'un avion de ligne classique
export const VITRES = [
  [[0.262, 2], [0.43, 2], [0.45, 33], [0.285, 37]],
  [[0.292, 41], [0.458, 36], [0.50, 60], [0.335, 66]],
  [[0.352, 69], [0.515, 63], [0.565, 78], [0.455, 84]],
];

// ---------------------------------------------------------------------
// Ailes et empennages : suite de profils le long de l'envergure
// Une section = { x, y, s, c, e, d, v } : position du bord d'attaque, corde,
// épaisseur relative, dièdre local (degrés), vrillage (degrés)
// ---------------------------------------------------------------------
export const XS = (n) => Array.from({ length: n + 1 }, (_, i) => (1 - Math.cos((i / n) * Math.PI)) / 2);
export function profilAile(sec, n, cambre) {
  const pts = [];
  const xs = XS(n);
  const ep = (x) => 5 * sec.e * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const cam = (x) => (cambre ? (x < 0.45 ? (cambre / 0.2025) * (0.9 * x - x * x) : (cambre / 0.3025) * (0.1 + 0.9 * x - x * x)) : 0);
  const d = (sec.d || 0) * RAD, v = (sec.v || 0) * RAD;
  const place = (x, t) => {
    // x le long de la corde (vers l'arrière), t vers le haut de l'aile
    const cx = x * sec.c, ct = t * sec.c;
    const rx = cx * Math.cos(v) + ct * Math.sin(v), rt = ct * Math.cos(v) - cx * Math.sin(v);
    return [sec.x - rt * Math.sin(d), sec.y + rt * Math.cos(d), -(sec.s + rx)];
  };
  for (let i = n; i >= 0; i--) pts.push(place(xs[i], cam(xs[i]) + ep(xs[i]))); // extrados, de l'arrière vers l'avant
  for (let i = 1; i < n; i++) pts.push(place(xs[i], cam(xs[i]) - ep(xs[i]))); // intrados
  return pts;
}
export function aile(mat, sections, { n = 9, cambre = 0.014 } = {}) {
  return tube(mat, sections.map((s) => profilAile(s, n, cambre)));
}
// Dérive : même principe, mais dressée (x et y échangés)
export function derive(mat, sections, { n = 8 } = {}) {
  const droite = sections.map((s) => profilAile({ ...s, x: s.y, y: 0, d: 0 }, n, 0).map(([x, y, z]) => [y, x, z]));
  return tube(mat, droite);
}

// Bout d'aile relevé en courbe douce (« sharklet », « blended winglet »)
export function ailette(base, { haut, angle = 78, rayon = 0.9, bout = 0.35, fleche = 0.75, n = 10 }) {
  const out = [];
  let { x, y, s, c, e } = base;
  const d0 = base.d || 0;
  const arc = rayon * (angle - d0) * RAD;
  let d = d0;
  for (let i = 1; i <= n; i++) {
    d = lerp(d0, angle, i / n);
    const dl = arc / n;
    x += dl * Math.cos(d * RAD); y += dl * Math.sin(d * RAD);
    const k = (i / n) * 0.3;
    out.push({ x, y, s: s + fleche * arc * (i / n), c: c * lerp(1, 0.78, i / n), e: lerp(e, 0.085, k), d });
  }
  const der = out[out.length - 1];
  const reste = Math.max(0.1, haut - (der.y - base.y)) / Math.sin(angle * RAD);
  out.push({ x: der.x + reste * Math.cos(angle * RAD), y: der.y + reste * Math.sin(angle * RAD), s: der.s + reste * fleche * 1.05, c: c * bout, e: 0.07, d: angle });
  return out;
}


// ---------------------------------------------------------------------
// Pièces rondes, hélices et petits détails
// ---------------------------------------------------------------------
export function revolution(mat, profil, centre, n = 24, opts = {}) {
  // profil : [s, rayon] depuis l'entrée d'air ; centre : [x, y, s] de l'entrée
  const anneaux = profil.map(([s, r]) => Array.from({ length: n }, (_, j) => {
    const a = (j / n) * 2 * Math.PI;
    return [centre[0] + Math.sin(a) * Math.max(r, 1e-4), centre[1] + Math.cos(a) * Math.max(r, 1e-4), -(centre[2] + s)];
  }));
  return tube(mat, anneaux, opts);
}
// Surface tournée vers l'intérieur (conduit d'entrée d'air, tuyère)
export function conduit(mat, profil, centre, n = 24) {
  const r = revolution(mat, profil, centre, n, { debut: false, fin: false });
  const m = new Maille();
  // L'intérieur doit être visible : on oriente chaque triangle vers l'axe
  for (const [k, l] of r.tris) for (const [a, b, c] of l) {
    const g = [(a[0] + b[0] + c[0]) / 3 - centre[0], (a[1] + b[1] + c[1]) / 3 - centre[1], 0];
    const nn = cross(sub(b, a), sub(c, a));
    if (dot(nn, g) <= 0) m.tri(k, a, b, c); else m.tri(k, a, c, b);
  }
  return m;
}
export function disqueAvant(mat, r, centre, n = 24) {
  const m = new Maille();
  const z = -centre[2];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * 2 * Math.PI, b = ((j + 1) / n) * 2 * Math.PI;
    m.tri(mat, [centre[0], centre[1], z], [centre[0] + Math.sin(b) * r, centre[1] + Math.cos(b) * r, z], [centre[0] + Math.sin(a) * r, centre[1] + Math.cos(a) * r, z]);
  }
  return m;
}
export function disqueArriere(mat, r, centre, n = 24) {
  const m = new Maille();
  const z = -centre[2];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * 2 * Math.PI, b = ((j + 1) / n) * 2 * Math.PI;
    m.tri(mat, [centre[0], centre[1], z], [centre[0] + Math.sin(a) * r, centre[1] + Math.cos(a) * r, z], [centre[0] + Math.sin(b) * r, centre[1] + Math.cos(b) * r, z]);
  }
  return m;
}

// Hélice : pièce à part (elle tourne). Le pivot est son moyeu.
export function helice({ d, pales, cone = 0.16, largeur = 0.09, sabre = 0 }) { // sabre : pales courbées en cimeterre (A400M), décalage du bout en fraction du rayon
  const m = new Maille(), R = d / 2;
  m.ajoute(revolution('pale', [[-cone * d * 0.75, 0.0], [-cone * d * 0.6, cone * R * 0.55], [-cone * d * 0.3, cone * R * 0.9], [cone * d * 0.1, cone * R]], [0, 0, 0], 16));
  for (let i = 0; i < pales; i++) {
    const a = (i / pales) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    const P = (r, w, e) => { w += sabre * R * (Math.pow(r / R, 3) - 0.3 * (r / R)); const X = w * ca + r * sa, Y = r * ca - w * sa; return [X, Y, e]; };
    const w = largeur * R;
    const sec = (r, k, t) => [P(r, -w * k, w * k * t), P(r, 0, w * k * t * 0.15 + 0.012 * R), P(r, w * k, -w * k * t), P(r, 0, w * k * t * 0.15 - 0.012 * R)];
    if (sabre) m.ajoute(tube('pale', [sec(0.12 * R, 0.55, 1.1), sec(0.3 * R, 0.95, 0.9), sec(0.5 * R, 1.05, 0.7), sec(0.7 * R, 0.95, 0.55), sec(0.86 * R, 0.75, 0.45), sec(0.96 * R, 0.45, 0.4), sec(R, 0.15, 0.4)]));
    else m.ajoute(tube('pale', [sec(0.1 * R, 0.6, 1.1), sec(0.45 * R, 1.15, 0.75), sec(0.82 * R, 1, 0.5), sec(R, 0.45, 0.4)]));
  }
  const n = 40;
  for (let j = 0; j < n; j++) {
    const a = (j / n) * 2 * Math.PI, b = ((j + 1) / n) * 2 * Math.PI;
    m.tri('disque', [0, 0, 0], [Math.sin(a) * R, Math.cos(a) * R, 0], [Math.sin(b) * R, Math.cos(b) * R, 0]);
  }
  return m;
}

// Rotor : mêmes pales, à plat (axe vertical) ou de côté (axe horizontal, rotor de queue)
export function rotor({ d, pales, largeur = 0.05, axe = 'y' }) {
  const h = helice({ d, pales, cone: 0.03, largeur });
  const m = new Maille();
  // (x, y, z) -> axe vertical : le plan des pales devient horizontal
  return m.ajoute(h, axe === 'y' ? ([x, y, z]) => [x, z, -y] : ([x, y, z]) => [z, y, -x]);
}

// Ellipsoïde (carénage sous les ailes, bidons, verrières…)
export function ellipsoide(matiere, [cx, cy, cs], [rx, ry, rs], { n = 18, p = 10, haut = false } = {}) {
  const anneaux = [];
  for (let i = 0; i <= p; i++) {
    const t = (i / p) * Math.PI, k = Math.pow(Math.sin(t), 0.8), z = -Math.cos(t) * rs;
    anneaux.push(Array.from({ length: n }, (_, j) => {
      const a = (j / n) * 2 * Math.PI;
      let y = Math.cos(a) * ry * Math.max(k, 1e-3);
      if (haut && y < 0) y = 0;
      return [cx + Math.sin(a) * rx * Math.max(k, 1e-3), cy + y, -(cs + z)];
    }));
  }
  return tube(matiere, anneaux);
}
export function cylindre(matiere, a, b, r, n = 10, r2 = r) {
  const d = norme(sub(b, a));
  const u = norme(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(d, u);
  const R = (c, k) => Array.from({ length: n }, (_, j) => {
    const t = (j / n) * 2 * Math.PI;
    return [0, 1, 2].map((i) => c[i] + (u[i] * Math.cos(t) + v[i] * Math.sin(t)) * k);
  });
  return tube(matiere, [R(a, r), R(b, r2)]);
}
// Roue : pneu arrondi et jante creuse. Axe le long de x.
export function roueDe(x, y, s, r, l) {
  const m = new Maille(), N = 22;
  const tour = (mat, prof, opts) => tube(mat, prof.map(([dx, k]) => Array.from({ length: N }, (_, j) => { const a = (j / N) * 2 * Math.PI; return [x + dx * l, y + Math.cos(a) * r * k, -s + Math.sin(a) * r * k]; })), opts);
  m.ajoute(tour('sombre', [[-0.42, 0.56], [-0.5, 0.7], [-0.48, 0.86], [-0.34, 0.97], [0, 1], [0.34, 0.97], [0.48, 0.86], [0.5, 0.7], [0.42, 0.56]], {}));
  for (const c of [-1, 1]) m.ajoute(tour('jambe', [[c * 0.425, 0.56], [c * 0.47, 0.54], [c * 0.43, 0.42], [c * 0.43, 0.2], [c * 0.52, 0.17], [c * 0.52, 0.02]], { debut: false }));
  return m;
}
// Plaque mince (trappe de train) : contour [[s, y], …] dans un plan vertical à la distance x
export function trappe(mat, x, pts, biais = 0) {
  const P = (e) => pts.map(([s, y], i) => [x + e + (i > 1 ? biais : 0), y, -s]);
  return tube(mat, [P(-0.02), P(0.02)]);
}
// Jambe de train : fût, piston, compas, contrefiche, roues et trappes. ventre = hauteur du dessous de l'avion à cet endroit
export function jambe({ x, s, haut, sol, roue, paires = 1, ecart = 0.45, essieux = 1, mat = 'jambe', trappes = 'jambe' }, ventre) {
  const m = new Maille(), r = roue, axe = sol + r, H = haut - axe, gros = r * 0.2;
  const milieu = axe + Math.min(H * 0.45, r * 2.1);
  m.ajoute(cylindre(mat, [x, haut, -s], [x, milieu, -s], gros * 1.12, 14, gros));
  m.ajoute(cylindre(mat, [x, milieu + r * 0.1, -s], [x, milieu - r * 0.06, -s], gros * 1.35, 14));
  m.ajoute(cylindre('metal', [x, milieu, -s], [x, axe, -s], gros * 0.68, 12));
  // Compas (derrière le piston), puis contrefiche
  const cz = s + r * 0.62, cy = (milieu + axe) / 2;
  for (const [a, b] of [[[milieu, s + gros], [cy, cz]], [[cy, cz], [axe + r * 0.08, s + gros * 0.6]]]) m.ajoute(cylindre(mat, [x, a[0], -a[1]], [x, b[0], -b[1]], r * 0.07, 8));
  if (x) m.ajoute(cylindre(mat, [x, milieu + r * 0.25, -s], [x - Math.min(Math.abs(x) * 0.45, H * 0.55), haut, -(s - r * 0.15)], r * 0.1, 10));
  else m.ajoute(cylindre(mat, [0, milieu + r * 0.2, -s], [0, haut, -(s - H * 0.55)], r * 0.1, 10));
  const dernier = ((essieux - 1) / 2) * r * 2.25;
  if (essieux > 1) m.ajoute(cylindre(mat, [x, axe, -(s - dernier)], [x, axe, -(s + dernier)], r * 0.19, 12));
  for (let e = 0; e < essieux; e++) {
    const se = s - dernier + e * r * 2.25, bout = ecart * (paires - 0.5);
    m.ajoute(cylindre('metal', [x - bout, axe, -se], [x + bout, axe, -se], r * 0.11, 10));
    for (let i = 0; i < paires; i++) for (const c of [-1, 1]) m.ajoute(roueDe(x + c * ecart * (i + 0.5), axe, se, r, r * 0.68));
  }
  if (ventre !== undefined && r > 0.3) {
    const y = ventre + 0.04;
    if (!x) { // deux trappes devant la jambe avant, et le phare de roulage
      const h = Math.min(r * 1.15, (y - axe) * 0.6), k = Math.max(0.28, ecart * 0.72);
      m.symetrique(trappe(trappes, k, [[s - r * 4.1, y + 0.1], [s - r * 0.35, y + 0.02], [s - r * 0.35, y - h], [s - r * 3.8, y - h * 0.82]], 0.06));
      m.ajoute(cylindre('metal', [0, milieu + r * 0.05, -(s - gros * 1.1)], [0, milieu + r * 0.05, -(s - gros * 2.3)], r * 0.17, 12, r * 0.24));
    } else { // trappe fixée sur le côté de la jambe principale
      const yh = haut - H * 0.12, yb = Math.max(axe + r * 0.75, milieu - r * 0.2);
      m.ajoute(trappe(trappes, x + gros * 1.5, [[s - r * 0.62, yh], [s + r * 0.62, yh], [s + r * 0.5, yb], [s - r * 0.5, yb]], 0.05));
    }
  }
  return m;
}
export function train({ sol, jambes, fixe, ventre, trappes }) { // trappes : matière des portes du train
  const t = new Maille();
  for (const j of jambes) { const J = jambe({ sol, trappes, ...j }, ventre?.(j.s)); if (j.x) t.symetrique(J); else t.ajoute(J); }
  const haut = Math.max(...jambes.map((j) => j.haut));
  return { nom: fixe ? 'trainFixe' : 'train', pos: [0, haut, 0], absolu: true, maille: t };
}
// bout = bout de l'aile gauche ; queue = [x, y, s] ; haut et bas = [y, s] des feux rouges clignotants
export function feux(bout, queue, haut, bas) {
  return [
    { nom: 'feu_gauche', pos: [bout.x, bout.y, -bout.s] }, { nom: 'feu_droite', pos: [-bout.x, bout.y, -bout.s] },
    { nom: 'feu_eclat', pos: [bout.x, bout.y, -(bout.s + 0.35)] }, { nom: 'feu_eclat', pos: [-bout.x, bout.y, -(bout.s + 0.35)] },
    { nom: 'feu_queue', pos: [queue[0], queue[1], -queue[2]] },
    { nom: 'feu_anticol', pos: [0, haut[0], -haut[1]] }, { nom: 'feu_anticol', pos: [0, bas[0], -bas[1]] },
  ];
}

// ---------------------------------------------------------------------
// Écriture du fichier .glb
// ---------------------------------------------------------------------
// Normales lissées, sauf aux arêtes vives (plus de « pli » degrés)
// uv(point, triangle) donne la position sur l'image de peinture (facultatif)
export function primitive(tris, pli = 38, uv = null) {
  const cle = (p) => `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`;
  if (tris.some((t) => t.some((p) => !p.every(Number.isFinite)))) throw new Error('mesure manquante : un point de la pièce ne peut pas être calculé');
  const faces = tris.map(([a, b, c]) => norme(cross(sub(b, a), sub(c, a))));
  const aires = tris.map(([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))));
  const autour = new Map();
  tris.forEach((t, i) => { if (!t.nor) t.forEach((p) => { const k = cle(p); if (!autour.has(k)) autour.set(k, []); autour.get(k).push(i); }); });
  const pos = [], nor = [], tex = [], col = [], idx = [], vus = new Map(), lim = Math.cos(pli * RAD), couleurs = tris.some((t) => t.col);
  tris.forEach((t, i) => t.forEach((p, r) => {
    const k = cle(p);
    let n = [0, 0, 0];
    if (t.nor) n = t.nor[r];
    else for (const j of autour.get(k)) if (dot(faces[j], faces[i]) > lim) n = n.map((v, d) => v + faces[j][d] * aires[j]);
    n = norme(n);
    const q = uv ? uv(p, t, faces[i]) : null;
    const kk = `${k}|${n.map((v) => Math.round(v * 60)).join(',')}${q ? `|${q.map((v) => Math.round(v * 8192)).join(',')}` : ''}${t.col ? `|${t.col.map((v) => Math.round(v * 255)).join(',')}` : ''}`;
    if (!vus.has(kk)) { vus.set(kk, pos.length / 3); pos.push(...p); nor.push(...n); if (q) tex.push(...q); if (couleurs) col.push(...(t.col || [1, 1, 1])); }
    idx.push(vus.get(kk));
  }));
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), tex: uv && new Float32Array(tex), col: couleurs ? col : null, idx: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

// Images de peinture : une par matière. La moitié du haut montre l'avion vu de gauche (ou l'aile vue de dessus),
// la moitié du bas l'avion vu de droite (ou l'aile vue de dessous). Le nez est toujours à gauche de l'image.
export const MARGE = 0.02; // bande de sécurité autour de chaque moitié
export const moitie = (haut, v) => (haut ? 0 : 0.5) + 0.5 * (MARGE + (1 - 2 * MARGE) * borne(v, 0, 1));
export function peinture(matiere, tris) {
  if (!['fuselage', 'derive', 'moteur', 'aile'].includes(matiere)) return null;
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const p of t) for (let d = 0; d < 3; d++) { b[d] = Math.min(b[d], p[d]); b[d + 3] = Math.max(b[d + 3], p[d]); }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  if (matiere === 'moteur') {
    if (!tris.every((t) => t.rep)) return null;
    return { uv: (p, t) => {
      const x = (t[0][0] + t[1][0] + t[2][0]) / 3, cache = t.rep.arriere && (x - t.rep.x) * t.rep.x < 0; // réacteur arrière, face tournée vers le fuselage : la couleur du dessus, sans rien d'écrit
      return [(-p[2] - t.rep.s) / t.rep.l, moitie(x > t.rep.x, cache ? 0.02 : (t.rep.y + t.rep.h - p[1]) / t.rep.h)];
    } };
  }
  const s0 = -b[5], s1 = -b[2];
  if (matiere === 'aile') {
    const X = Math.max(b[3], -b[0]);
    return { boite: [0, r3(s0), r3(X), r3(s1)], uv: (p, t, f) => [Math.abs(p[0]) / X, moitie(f[1] >= 0, (-p[2] - s0) / (s1 - s0))] };
  }
  return { boite: [r3(s0), r3(b[1]), r3(s1), r3(b[4])], uv: (p, t) => [(-p[2] - s0) / (s1 - s0), moitie(t[0][0] + t[1][0] + t[2][0] >= 0, (b[4] - p[1]) / (b[4] - b[1]))] };
}

// a.ombres : ombres douces calculées dans les creux (sous l'aile, au pied de la dérive, dans les moteurs), rangées point par point.
// Nombre = distance, en mètres, au-delà de laquelle une pièce ne fait plus d'ombre à une autre
export function ecris(nom, a) {
  const matieres = [], materials = [], TEINTES = { ...MATIERES, ...a.matieres };
  const opaque = (n) => !/^(verre|disque|aube)$/.test(n);
  const tas = (L) => { let n = 0; for (const [m] of L) for (const [mat, l] of m.tris) if (opaque(mat)) n += l.length * 9; const t = new Float64Array(n); let k = 0; for (const [m, d] of L) for (const [mat, l] of m.tris) if (opaque(mat)) for (const q of l) for (const p of q) for (let i = 0; i < 3; i++) t[k++] = p[i] + d[i]; return t; };
  const ZERO = [0, 0, 0], ou = (p) => [p.maille, p.absolu ? ZERO : p.pos], fixes = a.pieces.filter((p) => p.maille && !/^(train|soufflante|helice|rotor)/.test(p.nom));
  const arbreFixe = a.ombres && arbre(tas([[a.maille, ZERO], ...fixes.map(ou)])), arbreTout = a.ombres && arbre(tas([[a.maille, ZERO], ...a.pieces.filter((p) => p.maille && !/^(soufflante|helice|rotor)/.test(p.nom)).map(ou)]));
  const vues2 = new Map(); // les deux côtés de l'avion sont pareils : chaque ombre n'est calculée qu'une fois
  const ombreEn = (arb, p, n, sol) => { const k = `${arb === arbreFixe ? 0 : 1}${sol}/${Math.round(Math.abs(p[0]) * 400)},${Math.round(p[1] * 400)},${Math.round(p[2] * 400)},${Math.round(Math.abs(n[0]) * 7)},${Math.round(n[1] * 7)},${Math.round(n[2] * 7)}`; let o = vues2.get(k); if (o === undefined) { o = ombre(arb, p, n, { max: a.ombres, clos: true, sol }); vues2.set(k, o); } return o; };
  const matIdx = (n) => {
    let i = matieres.indexOf(n);
    if (i < 0) {
      const q = TEINTES[n];
      i = matieres.push(n) - 1;
      materials.push({
        name: n, pbrMetallicRoughness: { baseColorFactor: [...q.c, q.a ?? 1], metallicFactor: q.m, roughnessFactor: q.r },
        ...(q.a ? { alphaMode: 'BLEND', doubleSided: true } : {}), ...(/^(metal|pale|aube|blanc|jambe)$/.test(n) ? { doubleSided: true } : {}),
      });
    }
    return i;
  };
  const morceaux = [], vues = [], acces = [];
  let taille = 0, triangles = 0;
  const ajoute = (tab, cible, pas) => {
    const b = Buffer.from(tab.buffer, tab.byteOffset, tab.byteLength);
    vues.push({ buffer: 0, byteOffset: taille, byteLength: b.length, target: cible, ...(pas ? { byteStride: pas } : {}) });
    morceaux.push(b); taille += b.length;
    const reste = (4 - (taille % 4)) % 4;
    if (reste) { morceaux.push(Buffer.alloc(reste)); taille += reste; }
    return vues.length - 1;
  };
  const meshes = [];
  const c0 = a.centre; // point de rotation : proche du centre de gravité
  const boites = {};
  const mesh = (maille, dec, peinte = false, echelle = 0, arb = null) => {
    const primitives = [];
    for (const [matiere, tris] of maille.tris) {
      if (tris.some((q) => q.some((p) => !p.every(Number.isFinite)))) throw new Error(`mesure manquante : un point de la matière « ${matiere} » ne peut pas être calculé`);
      const pe = peinte ? peinture(matiere, tris) : null;
      if (pe?.boite) boites[matiere] = pe.boite;
      const orig = new Map(); // point déplacé -> point d'origine, pour les coordonnées de peinture
      const p = primitive(tris.map((t) => { const u = t.map((q) => { const v = [q[0] - dec[0], q[1] - dec[1], q[2] - dec[2]]; orig.set(v, q); return v; }); u.src = t; if (t.nor) u.nor = t.nor; if (t.col) u.col = t.col; return u; }), 38, pe && ((q, t, face) => pe.uv(orig.get(q), t.src, face)));
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < p.pos.length; i += 3) for (let d = 0; d < 3; d++) { min[d] = Math.min(min[d], p.pos[i + d]); max[d] = Math.max(max[d], p.pos[i + d]); }
      const n = p.pos.length / 3;
      // Fichiers deux fois plus légers : nombres entiers courts au lieu de nombres à virgule (extension KHR_mesh_quantization)
      let pos = p.pos, type = 5126, large;
      if (echelle) {
        const K = 32767 / echelle;
        pos = new Int16Array(n * 4); type = 5122; large = 8;
        for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) pos[i * 4 + d] = Math.round(p.pos[i * 3 + d] * K);
        for (let d = 0; d < 3; d++) { min[d] = Math.round(min[d] * K); max[d] = Math.round(max[d] * K); }
      }
      const iP = acces.push({ bufferView: ajoute(pos, 34962, large), componentType: type, ...(large ? { normalized: true } : {}), count: n, type: 'VEC3', min, max }) - 1;
      const nor = new Int8Array(n * 4);
      for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) nor[i * 4 + d] = Math.round(p.nor[i * 3 + d] * 127);
      const iN = acces.push({ bufferView: ajoute(nor, 34962, 4), componentType: 5120, normalized: true, count: n, type: 'VEC3' }) - 1;
      // Couleur de chaque point : celle de la pièce, assombrie dans les creux
      let iC = -1;
      if ((arb || p.col) && opaque(matiere) || p.col) {
        const grande = /^(fuselage|derive|aile|stab|ailette|carene)$/.test(matiere), col = new Uint8Array(n * 4), O = Float64Array.from({ length: n }, (_, i) => (arb && opaque(matiere) ? ombreEn(arb, [p.pos[i * 3] + dec[0], p.pos[i * 3 + 1] + dec[1], p.pos[i * 3 + 2] + dec[2]], [p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]], grande ? 0.035 : 0.012) : 1)); // grandes tôles : deux pièces collées l'une sur l'autre ne se font pas d'ombre
        // Un point caché dans une autre pièce (fuselage sous le carénage…) prend l'ombre de ses voisins visibles : sans cela, il ferait une tache autour
        if (grande) for (let tour = 0; tour < 4; tour++) {
          const S = new Float64Array(n), N = new Uint16Array(n); let reste = 0;
          for (let t = 0; t < p.idx.length; t += 3) for (let c = 0; c < 3; c++) { const i = p.idx[t + c]; if (O[i] >= 0) continue; for (const j of [p.idx[t + (c + 1) % 3], p.idx[t + (c + 2) % 3]]) if (O[j] >= 0) { S[i] += O[j]; N[i]++; } }
          for (let i = 0; i < n; i++) if (O[i] < 0) { if (N[i]) O[i] = S[i] / N[i]; else reste++; } if (!reste) break;
        }
        for (let i = 0; i < n; i++) {
          const o = Math.abs(O[i]), q = 0.2 + 0.8 * o ** 1.1;
          for (let d = 0; d < 3; d++) col[i * 4 + d] = Math.round(borne((p.col ? p.col[i * 3 + d] : 1) * q, 0, 1) * 255);
          col[i * 4 + 3] = 255;
        }
        iC = acces.push({ bufferView: ajoute(col, 34962, 4), componentType: 5121, normalized: true, count: n, type: 'VEC3' }) - 1;
      }
      const iT = p.tex ? acces.push({ bufferView: ajoute(Uint16Array.from(p.tex, (v) => Math.round(borne(v, 0, 1) * 65535)), 34962), componentType: 5123, normalized: true, count: n, type: 'VEC2' }) - 1 : 0;
      const iI = acces.push({ bufferView: ajoute(p.idx, 34963), componentType: p.idx instanceof Uint32Array ? 5125 : 5123, count: p.idx.length, type: 'SCALAR' }) - 1;
      triangles += p.idx.length / 3;
      primitives.push({ attributes: { POSITION: iP, NORMAL: iN, ...(iC >= 0 ? { COLOR_0: iC } : {}), ...(p.tex ? { TEXCOORD_0: iT } : {}) }, indices: iI, material: matIdx(matiere) });
    }
    return meshes.push({ primitives }) - 1;
  };
  const centre = [0, c0.y || 0, -c0.s];
  for (const matiere of a.maille.tris.keys()) if (!TEINTES[matiere]) throw new Error(`${nom} : matière inconnue ${matiere}`);
  let demi = 0; // plus grande distance au centre : sert d'unité aux nombres entiers
  for (const l of a.maille.tris.values()) for (const t of l) for (const p of t) for (let d = 0; d < 3; d++) demi = Math.max(demi, Math.abs(p[d] - centre[d]));
  demi = Math.ceil(demi * 10) / 10;
  const nodes = [{ name: 'avion', children: [1] }, { name: 'corps', scale: [demi, demi, demi], mesh: mesh(a.maille, centre, true, demi, arbreFixe) }];
  const deja = new Map(); // pièce identique (soufflantes) : enregistrée une seule fois
  const pieceMesh = (p) => { if (!deja.has(p.maille)) deja.set(p.maille, mesh(p.maille, p.absolu ? p.pos : [0, 0, 0], false, 0, p.absolu && a.ombres ? (/^train/.test(p.nom) ? arbreTout : arbreFixe) : null)); return deja.get(p.maille); };
  a.pieces.forEach((p, i) => {
    nodes.push({ name: `${p.nom}_${i + 1}`, translation: p.pos.map((v, d) => +(v - centre[d]).toFixed(4)), ...(p.miroir ? { scale: [-1, 1, 1] } : {}),
      ...(p.maille ? { mesh: pieceMesh(p) } : {}),
      ...(p.sens || p.axe ? { extras: { ...(p.sens ? { sens: p.sens } : {}), ...(p.axe ? { axe: p.axe } : {}), ...(p.r ? { r: +p.r.toFixed(3) } : {}) } } : {}) });
    nodes[0].children.push(nodes.length - 1);
  });
  // Mesures utiles à la page : taille réelle du modèle et hauteur du sol sous le centre
  nodes[0].extras = { longueur: a.ref.long, envergure: a.ref.env, sol: +(a.sol - (c0.y || 0)).toFixed(3), centre: [c0.y || 0, c0.s], plan: { ...a.plan, boites } };
  const json = {
    asset: { version: '2.0', generator: 'Radar Avions, outils/modeles3d.mjs', copyright: 'Domaine public (CC0)' },
    extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials, accessors: acces, bufferViews: vues, buffers: [{ byteLength: taille }],
  };
  let j = Buffer.from(JSON.stringify(json));
  j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(morceaux);
  const tete = Buffer.alloc(12), hj = Buffer.alloc(8), hb = Buffer.alloc(8);
  tete.writeUInt32LE(0x46546c67, 0); tete.writeUInt32LE(2, 4); tete.writeUInt32LE(12 + 8 + j.length + 8 + bin.length, 8);
  hj.writeUInt32LE(j.length, 0); hj.writeUInt32LE(0x4e4f534a, 4);
  hb.writeUInt32LE(bin.length, 0); hb.writeUInt32LE(0x004e4942, 4);
  const fichier = Buffer.concat([tete, hj, j, hb, bin]);
  fs.writeFileSync(path.join(SORTIE, `${nom}.glb`), fichier);
  console.log(`${nom.padEnd(12)} ${String(triangles).padStart(6)} triangles ${(fichier.length / 1024).toFixed(0).padStart(5)} Ko`);
}
