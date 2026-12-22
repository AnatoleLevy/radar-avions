// =====================================================================
//  Générateur des modèles 3D d'avions (format glTF binaire : .glb)
//
//  Chaque avion est dessiné ici par des mesures en mètres (fuselage, ailes,
//  moteurs, dérive…), puis écrit dans public/modeles/. Rien n'est copié
//  d'ailleurs : les modèles appartiennent au projet et sont libres de droits
//  (domaine public, CC0).
//
//  Pour les refaire après une modification :  node outils/modeles3d.mjs
//  Aucune dépendance.
//
//  Repère glTF : l'avion regarde vers +Z, le haut est +Y, l'aile gauche est
//  du côté +X. Les mesures « s » sont des distances depuis le nez, vers l'arrière.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SORTIE = process.env.SORTIE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'modeles');
const RAD = Math.PI / 180;

// ---------------------------------------------------------------------
// Matières. La page recolore « derive » selon la catégorie de l'avion (ligne,
// cargo, militaire…), et remet en blanc les avions gris quand ils sont civils.
// ---------------------------------------------------------------------
const MATIERES = {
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
  noir: { c: [0.035, 0.037, 0.042], m: 0.1, r: 0.7 },
  jaune: { c: [0.95, 0.62, 0.02], m: 0.05, r: 0.5 },
};

// ---------------------------------------------------------------------
// Maillage : une liste de triangles par matière
// ---------------------------------------------------------------------
class Maille {
  constructor() { this.tris = new Map(); }
  // rep : repère de peinture d'un réacteur { x, y, s, l, h } (centre, début, longueur, hauteur)
  tri(mat, a, b, c, rep) {
    if (!this.tris.has(mat)) this.tris.set(mat, []);
    const t = [a, b, c];
    if (rep) t.rep = rep;
    this.tris.get(mat).push(t);
  }
  quad(mat, a, b, c, d) { this.tri(mat, a, b, c); this.tri(mat, a, c, d); }
  ajoute(autre, f = (p) => p, inverse = false) {
    for (const [mat, l] of autre.tris) for (const t of l) {
      const [a, b, c] = t, rep = t.rep && (inverse ? { ...t.rep, x: -t.rep.x } : t.rep);
      if (inverse) this.tri(mat, f(a), f(c), f(b), rep); else this.tri(mat, f(a), f(b), f(c), rep);
    }
    return this;
  }
  repere(rep) { for (const l of this.tris.values()) for (const t of l) t.rep = rep; return this; }
  // Même pièce des deux côtés de l'avion
  symetrique(piece) { return this.ajoute(piece).ajoute(piece, ([x, y, z]) => [-x, y, z], true); }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norme = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, k) => a + (b - a) * k;
const borne = (v, a, b) => Math.min(b, Math.max(a, v));

// Courbe douce qui passe par des mesures [[s, valeur], …] sans jamais les dépasser (interpolation monotone)
// Même courbe, adoucie : les petites erreurs de mesure ne font plus de bosses. force(x) = largeur du lissage
function adoucie(points, force) {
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
function courbe(points) {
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
function tube(mat, anneaux, { debut = true, fin = true, ferme = true, double = false } = {}) {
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
const lisser = (v) => { const u = borne(v, 0, 1); return u * u * (3 - 2 * u); };
function fuselage(o) {
  const T = o.coupes; // fuselage mesuré : [[s, haut, bas, demi-largeur], …]
  const L = T ? T[T.length - 1][0] : o.long;
  const R = T ? Math.max(...T.map((c) => c[3])) : o.l / 2, H = T ? Math.max(...T.map((c) => (c[1] - c[2]) / 2)) : (o.h || o.l) / 2;
  const nez = o.nez, queue = o.queue;
  const bosse = o.bosse && { haut: courbe(o.bosse.haut), r: courbe(o.bosse.r), de: o.bosse.haut[0][0], a: o.bosse.haut[o.bosse.haut.length - 1][0] }; // pont supérieur du 747
  // Le long du nez, les mesures sont reliées selon la racine carrée de la distance : un bout rond, sans pointe ni pli
  const NEZ = 4, versU = (s) => (s < NEZ ? Math.sqrt(Math.max(0, s) / NEZ) * 2 * NEZ : s + NEZ);
  const bout0 = T && (T[0][1] + T[0][2]) / 2;
  const mesure = T && [1, 2, 3].map((i) => adoucie(T.map((c, j) => [versU(c[0]), j ? c[i] : i === 3 ? 0 : bout0]), (x) => (x < 2 * NEZ ? 0.35 : borne(0.35 + (x - 2 * NEZ) * 0.1, 0.35, 0.9))));
  const profil = T ? (s) => {
    const u = versU(s), haut = mesure[0](u), bas = mesure[1](u);
    return { l: Math.max(1e-4, mesure[2](u)), h: Math.max(1e-4, (haut - bas) / 2), y: (haut + bas) / 2 };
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
    const e = o.carre ?? 2; // 2 = ellipse ; plus grand = section plus carrée
    const q = Math.pow(Math.pow(Math.abs(sa), e) + Math.pow(Math.abs(ca), e), -1 / e);
    let x = p.l * sa * q, y = p.y + p.h * ca * q;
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
  // Coins des vitres : [s, hauteur], [s, null] sur l'axe de l'avion, [s, null, x] à x mètres de l'axe
  const angleX = (s, x) => { let a = 0, b = Math.PI / 2; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (point(s, m)[0] < x) a = m; else b = m; } return (a + b) / 2; };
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
      const [a, b] = [T[i][0], T[i + 1][0]], n = Math.max(1, Math.ceil((b - a) / (T[i][3] === T[i + 1][3] ? 4 : a < 6 ? 0.26 : 0.8)));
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
    return lobe ? Math.atan2(p[0], p[1] - q.y) : Math.atan2(p[0] / q.l, (p[1] - q.y) / q.h);
  };
  const vitre = (mat, coins, opts) => vitreSur({ point, normale, angleEn }, mat, coins, opts);
  return { maille, point, normale, profil, colle, vitre, angleDe, angleX, angleEn, panneaux, R, H, L };
}

// Plan moyen d'une vitre, avec ses deux axes et son contour dans ce plan
function planDes(C) {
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
function horsDe(P, x, y) {
  let dedans = true, d = 1e9;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], px = x - a[0], py = y - a[1];
    if (ex * py - ey * px < 0) dedans = false;
    const t = borne((px * ex + py * ey) / (ex * ex + ey * ey), 0, 1); d = Math.min(d, Math.hypot(px - t * ex, py - t * ey));
  }
  return dedans ? 0 : d;
}
// Vitres du poste de pilotage. cadre = largeur de l'encadrement de métal (0 = aucun)
function vitres(m, f, { cadre = 0.032, joint = 0.013, essuie = 'dedans', masque, ronds = [], lisere } = {}) {
  if (masque) m.symetrique(bandeau(f, masque));
  // Le cadre s'arrête à mi-chemin de la vitre voisine
  const C3 = f.panneaux.map((q) => q.map(([s, a]) => f.point(s, a * RAD))), moitieVide = (i) => C3[i].map((a, k) => {
    const b = C3[i][(k + 1) % C3[i].length], mil = a.map((v, c) => (v + b[c]) / 2), autres = [...C3.filter((_, j) => j !== i), C3[i].map(([x, y, z]) => [-x, y, z])];
    let d = 9;
    for (const O of autres) O.forEach((p, j) => { const e = sub(O[(j + 1) % O.length], p), t = borne(dot(sub(mil, p), e) / dot(e, e), 0, 1); d = Math.min(d, Math.hypot(...sub(mil, p.map((v, c) => v + e[c] * t)))); });
    return d / 2;
  });
  f.panneaux.forEach((q, i) => {
    const place = moitieVide(i), M = (v) => place.map((d) => Math.min(v, d));
    if (cadre && !masque) m.symetrique(f.vitre('cadre', q, { dec: 0.007, marge: M(cadre + joint), rond: 0.075, dedans: 0.004 }));
    const rond = ronds[i];
    if (lisere?.[i]) m.symetrique(f.vitre('cadre', q, { dec: 0.02, marge: lisere[i], rond: (rond ?? 0.05) + lisere[i], dedans: 0.004 })); // fin bord de métal clair sur le masque noir
    else m.symetrique(f.vitre('sombre', q, { dec: masque ? 0.016 : 0.011, marge: M(joint), rond: rond ?? 0.06, dedans: 0.012 }));
    m.symetrique(f.vitre('verre', q, { dec: masque ? 0.019 : 0.014, rond: rond ?? 0.05 }));
    if (!i && essuie) m.symetrique(essuieGlace(f, q, essuie));
  });
}
// Contour noir des vitres (A350, A330neo) : bande lisse entre deux courbes. bas et haut = [[s, hauteur], …], ou [s, null, x] à x mètres de l'axe
function bandeau(f, { bas, haut }) {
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
function essuieGlace(f, q, cote) {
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
const contour = (q, a) => {
  const e = 2 / (q.e || 2), sa = Math.sin(a), ca = Math.cos(a);
  const hh = ca > 0 ? q.h : q.hb ?? q.h; // demi-hauteur du bas, si elle est différente
  return [(q.x || 0) + q.l * Math.sign(sa) * Math.abs(sa) ** e, (q.y || 0) + hh * Math.sign(ca) * Math.abs(ca) ** e, -q.s];
};
// Ajoute des sections intermédiaires (courbe douce entre les mesures données)
function lisse(secs, n = 4) {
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
function coque(matiere, secs, { n = 28, pas = 4 } = {}) {
  return tube(matiere, lisse(secs, pas).map((q) => Array.from({ length: n }, (_, j) => contour(q, (j / n) * 2 * Math.PI))));
}
// Section d'une coque à la distance s du nez
function coupe(secs, s, L = lisse(secs, 8)) {
  let i = 0;
  while (i + 2 < L.length && L[i + 1].s < s) i++;
  const a = L[i], b = L[i + 1], u = borne((s - a.s) / (b.s - a.s || 1e-6), 0, 1), q = { s };
  for (const k of ['l', 'h', 'hb', 'y', 'e', 'x']) q[k] = lerp(a[k], b[k], u);
  return q;
}
// Morceau de peau (vitre, bande) posé sur une coque entre s0 et s1, des angles a0 à a1 (degrés)
function peau(matiere, secs, s0, s1, a0, a1, { dec = 0.015, n = 6, biais = 0 } = {}) {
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
function vitreSur({ point, normale, angleEn }, mat, coins, { dec = 0.016, rond = 0.07, marge = 0, dedans = 0 } = {}) {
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
// Vitre à coins arrondis posée sur une coque, avec son joint. coins = [[s, angle], …]
function vitreCoque(C, coins) {
  const L = lisse(C, 8), point = (s, a) => contour(coupe(C, s, L), a);
  const normale = (s, a) => {
    const n = norme(cross(sub(point(s, a + 0.02), point(s, a - 0.02)), sub(point(s + 0.02, a), point(s - 0.02, a)))), p = point(s, a), q = coupe(C, s, L);
    return n[0] * (p[0] - q.x) + n[1] * (p[1] - q.y) < 0 ? n.map((v) => -v) : n;
  };
  const angleEn = (p, s) => {
    const q = coupe(C, s, L), x = (p[0] - q.x) / q.l, y = (p[1] - q.y) / (p[1] > q.y ? q.h : q.hb), g = (v) => Math.sign(v) * Math.abs(v) ** (q.e / 2);
    return Math.atan2(g(x), g(y));
  };
  const f = { point, normale, angleEn };
  return new Maille().ajoute(vitreSur(f, 'sombre', coins, { dec: 0.007, marge: 0.015, rond: 0.07 })).ajoute(vitreSur(f, 'verre', coins, { dec: 0.013, rond: 0.06 }));
}

// Pare-brise : trois vitres de chaque côté. Les mesures sont en fraction de la longueur du nez.
function parebrise(m, f, nez, v) {
  for (const [a, b, c, d] of v) {
    const q = (p) => [p[0] * nez, p[1]];
    const Q = [q(a), q(b), q(c), q(d)];
    m.symetrique(f.vitre('sombre', Q, { dec: 0.008, marge: 0.02, rond: 0.07 }));
    m.symetrique(f.vitre('verre', Q, { dec: 0.015, rond: 0.05 }));
  }
}
// Vitres d'un avion de ligne classique
const VITRES = [
  [[0.262, 2], [0.43, 2], [0.45, 33], [0.285, 37]],
  [[0.292, 41], [0.458, 36], [0.50, 60], [0.335, 66]],
  [[0.352, 69], [0.515, 63], [0.565, 78], [0.455, 84]],
];

// ---------------------------------------------------------------------
// Ailes et empennages : suite de profils le long de l'envergure
// Une section = { x, y, s, c, e, d, v } : position du bord d'attaque, corde,
// épaisseur relative, dièdre local (degrés), vrillage (degrés)
// ---------------------------------------------------------------------
const XS = (n) => Array.from({ length: n + 1 }, (_, i) => (1 - Math.cos((i / n) * Math.PI)) / 2);
function profilAile(sec, n, cambre) {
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
function aile(mat, sections, { n = 9, cambre = 0.014 } = {}) {
  return tube(mat, sections.map((s) => profilAile(s, n, cambre)));
}
// Dérive : même principe, mais dressée (x et y échangés)
function derive(mat, sections, { n = 8 } = {}) {
  const droite = sections.map((s) => profilAile({ ...s, x: s.y, y: 0, d: 0 }, n, 0).map(([x, y, z]) => [y, x, z]));
  return tube(mat, droite);
}

// Bout d'aile relevé en courbe douce (« sharklet », « blended winglet »)
function ailette(base, { haut, angle = 78, rayon = 0.9, bout = 0.35, fleche = 0.75, n = 10 }) {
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
// Moteurs
// ---------------------------------------------------------------------
function revolution(mat, profil, centre, n = 24, opts = {}) {
  // profil : [s, rayon] depuis l'entrée d'air ; centre : [x, y, s] de l'entrée
  const anneaux = profil.map(([s, r]) => Array.from({ length: n }, (_, j) => {
    const a = (j / n) * 2 * Math.PI;
    return [centre[0] + Math.sin(a) * Math.max(r, 1e-4), centre[1] + Math.cos(a) * Math.max(r, 1e-4), -(centre[2] + s)];
  }));
  return tube(mat, anneaux, opts);
}
// Surface tournée vers l'intérieur (conduit d'entrée d'air, tuyère)
function conduit(mat, profil, centre, n = 24) {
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
function disqueAvant(mat, r, centre, n = 24) {
  const m = new Maille();
  const z = -centre[2];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * 2 * Math.PI, b = ((j + 1) / n) * 2 * Math.PI;
    m.tri(mat, [centre[0], centre[1], z], [centre[0] + Math.sin(b) * r, centre[1] + Math.cos(b) * r, z], [centre[0] + Math.sin(a) * r, centre[1] + Math.cos(a) * r, z]);
  }
  return m;
}
const capotDe = ({ l, type, capot }) => l * (capot ?? (type === 'mixte' ? 0.9 : 0.64)); // longueur du capot
// Soufflante d'un réacteur : aubes vrillées, moyeu et sa spirale blanche. Pièce à part (elle tourne), pivot au centre.
function soufflante({ d, pales = 24, ...e }) {
  const m = new Maille(), R = d / 2, lc = capotDe(e);
  for (let i = 0; i < pales; i++) {
    const a0 = (i / pales) * 2 * Math.PI, w = 2.5 / pales;
    const P = (k, cote) => {
      const r = lerp(0.25, 0.79, k) * R, vr = lerp(0.35, 1, k), a = a0 + 0.16 * Math.sin(k * 2.6) + cote * w * lerp(1.25, 0.95, k) * 0.62;
      return [Math.sin(a) * r, Math.cos(a) * r, cote * vr * 0.035 * lc];
    };
    for (let k = 0; k < 4; k++) m.quad('aube', P(k / 4, -1), P((k + 1) / 4, -1), P((k + 1) / 4, 1), P(k / 4, 1));
  }
  const pt = -0.13 * lc, cone = [[0, 0], [0.02 * lc, 0.07 * R], [0.06 * lc, 0.155 * R], [0.12 * lc, 0.26 * R]];
  m.ajoute(revolution('sombre', cone, [0, 0, pt], 20, { fin: false }));
  for (let i = 0; i < 16; i++) { // spirale blanche
    const P = (t, b) => { const k = lerp(0.08, 0.92, t), a = t * 5.2 + b * 0.5 * (1 - t * 0.55), q = k * 3, n = Math.min(2, Math.floor(q)), r = lerp(cone[n][1], cone[n + 1][1], q - n) + 0.012 * R, z = lerp(cone[n][0], cone[n + 1][0], q - n); return [Math.sin(a) * r, Math.cos(a) * r, -(pt + z - 0.012 * R)]; };
    m.quad('blanc', P(i / 16, 0), P(i / 16, 1), P((i + 1) / 16, 1), P((i + 1) / 16, 0));
  }
  return m;
}
// Un réacteur de chaque côté (ou un seul au milieu), avec sa soufflante. Comme sur les vrais avions,
// les soufflantes tournent toutes dans le même sens.
function poseReacteur(m, pieces, e) {
  const r = reacteur(e), maille = soufflante(e), z = -(e.s + 0.4 * capotDe(e));
  if (e.x) m.symetrique(r); else m.ajoute(r);
  for (const x of e.x ? [e.x, -e.x] : [0]) pieces.push({ nom: 'soufflante', pos: [x, e.y, z], maille, sens: -1, r: 0.79 * e.d / 2 });
}

// Réacteur double flux. type « separe » : capot court, corps chaud visible derrière (CFM56, GE90, Trent XWB…) ;
// « mixte » : capot long qui couvre tout (V2500, Trent 700…). plat : dessous aplati (Boeing 737). chevrons : bord dentelé (787, 737 MAX, 747-8).
function reacteur({ x, y, s, d, l, matiere = 'moteur', type = 'separe', capot, plat = 0, chevrons = 0 }) {
  const m = new Maille(), R = d / 2, c = [x, y, s], lc = capotDe({ l, type, capot });
  const rep = { x, y: y - R * 1.06, s, l: lc, h: R * 2.12 };
  const N = 40;
  const anneau = (u, k, dent = 0) => Array.from({ length: N }, (_, j) => {
    const a = (j / N) * 2 * Math.PI, ca = Math.cos(a), bas = ca < 0 ? 1 - plat * ca * ca * borne(1.15 - u, 0, 1) : 1;
    const r = k * R * (1 + (ca < 0.2 && plat ? plat * 0.35 * Math.sin(a) ** 2 * borne(1.1 - u, 0, 1) : 0));
    return [x + Math.sin(a) * r, y + ca * r * bas, -(s + u * lc - (dent && j % 2 ? dent * lc : 0))];
  });
  const peau = (mat, l2, o) => tube(mat, l2.map((q) => anneau(...q)), { debut: false, fin: false, ...o });
  const dent = chevrons ? 0.05 : 0;
  // Lèvre de l'entrée d'air, en métal poli
  m.ajoute(peau('metal', [[0.085, 0.80], [0.035, 0.82], [0.01, 0.855], [0, 0.89], [0.008, 0.925], [0.03, 0.955], [0.075, 0.978]]));
  m.ajoute(peau(matiere, [[0.075, 0.978], [0.16, 0.995], [0.3, 1.0], [0.45, 0.995], [0.6, 0.975], [0.74, 0.94], [0.87, 0.895], [0.945, 0.865], [1, 0.84, dent], [0.995, 0.825, dent]]).repere(rep));
  // Conduit (la soufflante est une pièce à part : elle tourne)
  m.ajoute(conduit('conduit', [[0.06 * lc, 0.81 * R], [0.2 * lc, 0.79 * R], [0.42 * lc, 0.80 * R]], c, 36));
  m.ajoute(disqueAvant('sombre', 0.81 * R, [x, y, s + 0.44 * lc], 32));
  // Sortie
  m.ajoute(conduit('sombre', [[0.8 * lc, 0.80 * R], [0.99 * lc, 0.815 * R]], c, 32));
  m.ajoute(disqueArriere('sombre', 0.8 * R, [x, y, s + 0.82 * lc], 28));
  if (type === 'mixte') {
    m.ajoute(revolution('echappement', [[0.82 * lc, 0.42 * R], [0.98 * lc, 0.3 * R], [l, 0.02 * R]], c, 20, { debut: false }));
  } else {
    m.ajoute(revolution('echappement', [[0.82 * lc, 0.66 * R], [lc, 0.64 * R], [lerp(lc, l, 0.35), 0.56 * R], [lerp(lc, l, 0.62), 0.455 * R], [lerp(lc, l, 0.62), 0.42 * R]], c, 28, { debut: false, fin: false }));
    m.ajoute(disqueArriere('sombre', 0.43 * R, [x, y, s + lerp(lc, l, 0.56)], 22));
    m.ajoute(revolution('echappement', [[lerp(lc, l, 0.55), 0.29 * R], [lerp(lc, l, 0.75), 0.24 * R], [l, 0.03 * R]], c, 18, { debut: false }));
  }
  return m;
}
function disqueArriere(mat, r, centre, n = 24) {
  const m = new Maille();
  const z = -centre[2];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * 2 * Math.PI, b = ((j + 1) / n) * 2 * Math.PI;
    m.tri(mat, [centre[0], centre[1], z], [centre[0] + Math.sin(a) * r, centre[1] + Math.cos(a) * r, z], [centre[0] + Math.sin(b) * r, centre[1] + Math.cos(b) * r, z]);
  }
  return m;
}
// Mât qui tient un réacteur sous l'aile : une lame arrondie qui sort du capot, monte jusqu'au bord d'attaque,
// puis s'affine en pointe sous l'aile. w = aile à cet endroit.
function pylone(matiere, { x, y, R, s, lc, l, ep, w }) {
  const de = s + lc * 0.3, bordA = Math.max(w.s, de + lc * 0.25), fin = Math.max(s + l * 1.12, w.s + w.c * 0.62);
  const sous = (q) => { const u = borne((q - w.s) / w.c, 0, 1); return w.y - w.c * w.e * (0.46 * Math.sin(Math.PI * Math.pow(u, 0.6))) - 0.0; };
  const capot = (q) => { const u = borne((q - s) / lc, 0, 1); return y + R * (u < 0.4 ? 0.98 : lerp(0.98, 0.8, (u - 0.4) / 0.6)); };
  const N = 18, anneaux = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, q = lerp(de, fin, u);
    const monte = borne((q - de) / (bordA - de), 0, 1), m2 = monte * monte * (3 - 2 * monte);
    const haut = q < bordA ? lerp(capot(q) + 0.01, w.y + w.c * w.e * 0.12, m2) : sous(q) + w.c * w.e * 0.3 * (1 - borne((q - bordA) / (fin - bordA), 0, 1));
    const k = borne((q - (s + lc * 0.95)) / (fin - s - lc * 0.95), 0, 1);
    const bas = Math.min(haut - 0.015, q < s + lc * 0.95 ? capot(q) - R * 0.16 : lerp(capot(s + lc * 0.95) - R * 0.16, sous(q) - 0.02, Math.pow(k, 0.85)));
    const large = (ep / 2) * Math.pow(Math.sin(Math.PI * borne(0.06 + u * 0.93, 0, 1)), 0.5);
    const c = (haut + bas) / 2, h = (haut - bas) / 2;
    anneaux.push(Array.from({ length: 16 }, (_, j) => { const a = (j / 16) * 2 * Math.PI, sa = Math.sin(a), ca = Math.cos(a); return [x + large * Math.sign(sa) * Math.abs(sa) ** 0.6, c + h * Math.sign(ca) * Math.abs(ca) ** 0.6, -q]; }));
  }
  return tube(matiere, anneaux);
}

// Hélice : pièce à part (elle tourne). Le pivot est son moyeu.
function helice({ d, pales, cone = 0.16, largeur = 0.09, sabre = 0 }) { // sabre : pales courbées en cimeterre (A400M), décalage du bout en fraction du rayon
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
function rotor({ d, pales, largeur = 0.05, axe = 'y' }) {
  const h = helice({ d, pales, cone: 0.03, largeur });
  const m = new Maille();
  // (x, y, z) -> axe vertical : le plan des pales devient horizontal
  return m.ajoute(h, axe === 'y' ? ([x, y, z]) => [x, z, -y] : ([x, y, z]) => [z, y, -x]);
}

// Ellipsoïde (carénage sous les ailes, bidons, verrières…)
function ellipsoide(matiere, [cx, cy, cs], [rx, ry, rs], { n = 18, p = 10, haut = false } = {}) {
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
function cylindre(matiere, a, b, r, n = 10, r2 = r) {
  const d = norme(sub(b, a));
  const u = norme(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(d, u);
  const R = (c, k) => Array.from({ length: n }, (_, j) => {
    const t = (j / n) * 2 * Math.PI;
    return [0, 1, 2].map((i) => c[i] + (u[i] * Math.cos(t) + v[i] * Math.sin(t)) * k);
  });
  return tube(matiere, [R(a, r), R(b, r2)]);
}
// Roue : pneu arrondi et jante creuse. Axe le long de x.
function roueDe(x, y, s, r, l) {
  const m = new Maille(), N = 22;
  const tour = (mat, prof, opts) => tube(mat, prof.map(([dx, k]) => Array.from({ length: N }, (_, j) => { const a = (j / N) * 2 * Math.PI; return [x + dx * l, y + Math.cos(a) * r * k, -s + Math.sin(a) * r * k]; })), opts);
  m.ajoute(tour('sombre', [[-0.42, 0.56], [-0.5, 0.7], [-0.48, 0.86], [-0.34, 0.97], [0, 1], [0.34, 0.97], [0.48, 0.86], [0.5, 0.7], [0.42, 0.56]], {}));
  for (const c of [-1, 1]) m.ajoute(tour('jambe', [[c * 0.425, 0.56], [c * 0.47, 0.54], [c * 0.43, 0.42], [c * 0.43, 0.2], [c * 0.52, 0.17], [c * 0.52, 0.02]], { debut: false }));
  return m;
}
// Plaque mince (trappe de train) : contour [[s, y], …] dans un plan vertical à la distance x
function trappe(mat, x, pts, biais = 0) {
  const P = (e) => pts.map(([s, y], i) => [x + e + (i > 1 ? biais : 0), y, -s]);
  return tube(mat, [P(-0.02), P(0.02)]);
}
// Jambe de train : fût, piston, compas, contrefiche, roues et trappes. ventre = hauteur du dessous de l'avion à cet endroit
function jambe({ x, s, haut, sol, roue, paires = 1, ecart = 0.45, essieux = 1, mat = 'jambe', trappes = 'jambe' }, ventre) {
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

// ---------------------------------------------------------------------
// Avion « classique » : fuselage, ailes, empennage, moteurs. Tout est en mètres.
// ---------------------------------------------------------------------
// Les avions de ligne sont décrits par des mesures relevées sur leurs plans :
//   fuselage.coupes = [[s, haut, bas, demi-largeur], …] ; aile.plan = [[x, bord d'attaque, bord de fuite, épaisseur, vrillage], …]
//   derive.plan et empennage.plan : même principe. vitres = coins [s, hauteur].
// hublots et portes ne sont pas des pièces : leurs positions sont notées dans le fichier, la page les peint.
function avion(o) {
  const m = new Maille();
  const pieces = [];
  const f = fuselage(o.fuselage.coupes && o.vitres ? { ...o.fuselage, vitres: o.vitres, plan: o.vitresPlates, bordPlat: o.masque ? 0.15 : (o.cadre ?? 0.032) + 0.03, creuxBord: o.masque ? 0.07 : (o.cadre ?? 0.032) + 0.008 } : o.fuselage);
  m.ajoute(f.maille);
  if (o.vitres && o.fuselage.coupes) vitres(m, f, { cadre: o.cadre, joint: o.joint, essuie: o.essuie, masque: o.masque, ronds: o.ronds, lisere: o.lisere });
  else if (o.vitres !== false) parebrise(m, f, o.fuselage.nez, o.vitres || VITRES);

  // Aile : sections jusqu'au bout, puis le bout d'aile
  const A = o.aile, E = A.plan ? A.plan[A.plan.length - 1][0] : 1;
  const brut = A.plan ? A.plan.map(([x, a, b, e = 0.11, v = 0]) => ({ x, s: a, c: b - a, e, v })) : A.sections;
  let sec = brut.map((q) => ({ e: 0.11, d: (A.diedre ?? 5) + (A.flexion ? (Math.atan((2 * A.flexion * q.x) / (E * E)) / RAD) : 0), ...q }));
  sec = sec.map((q) => ({ ...q, y: q.y ?? A.y + q.x * Math.tan((A.diedre ?? 5) * RAD) + (A.flexion || 0) * (q.x / E) ** 2 }));
  const bout = sec[sec.length - 1];
  const mAile = A.mat || 'aile';
  // Sections intermédiaires : la courbure de l'aile reste douce
  const fines = [];
  for (let i = 0; i + 1 < sec.length; i++) for (let j = 0; j < (A.flexion ? 3 : 1); j++) {
    const u = j / (A.flexion ? 3 : 1), q = {};
    for (const k of ['x', 's', 'c', 'e', 'v', 'd', 'y']) q[k] = lerp(sec[i][k] || 0, sec[i + 1][k] || 0, u);
    if (A.flexion) { q.y = A.y + q.x * Math.tan((A.diedre ?? 5) * RAD) + A.flexion * (q.x / E) ** 2; q.d = (A.diedre ?? 5) + Math.atan((2 * A.flexion * q.x) / (E * E)) / RAD; }
    fines.push(q);
  }
  fines.push(bout);
  m.symetrique(aile(mAile, [{ ...fines[0], x: 0, y: A.y, s: fines[0].s - fines[0].x * (A.emp ?? 0.35) }, ...fines], { n: 15 }));
  if (A.ailette) m.symetrique(aile(A.ailette.mat || 'ailette', [bout, ...ailette(bout, A.ailette)], { n: 11, cambre: 0 }));
  if (A.ailette?.bas) { // deuxième ailette, vers le bas (737 MAX, 737 « scimitar »)
    const b = { ...bout, s: bout.s + bout.c * 0.3, c: bout.c * 0.62 };
    m.symetrique(aile('ailette', [b, { ...b, x: b.x + 0.28, y: b.y - 0.1, s: b.s + 0.3, c: b.c * 0.8, d: -30, e: 0.08 }, { ...b, x: b.x + 0.28 + A.ailette.bas * 0.45, y: b.y - 0.1 - A.ailette.bas, s: b.s + 0.35 + A.ailette.bas, c: b.c * 0.3, d: -62, e: 0.07 }], { n: 6, cambre: 0 }));
  }
  if (A.plaque) { // petite plaque en flèche au bout de l'aile (A320, A310, A380)
    const [h, b2, c] = A.plaque, s0 = bout.s + bout.c * 0.12;
    const p = derive('ailette', [{ y: bout.y - b2, s: s0 + c * 0.72, c: c * 0.28, e: 0.06 }, { y: bout.y, s: s0, c, e: 0.05 }, { y: bout.y + h, s: s0 + c * 0.75, c: c * 0.3, e: 0.06 }]);
    m.symetrique(new Maille().ajoute(p, ([x, y, z]) => [x + bout.x + 0.02, y, z]));
  }
  const bouts = (A.bout || []).map((q) => ({ e: 0.09, d: bout.d, ...q, y: q.y ?? bout.y + q.dy }));
  if (A.bout) m.symetrique(aile(A.matBout || mAile, [bout, ...bouts], { n: 7, cambre: 0.008 }));
  if (A.carenage) {
    const C = A.carenage, mc = C.mat || 'fuselage';
    if (C.de === undefined) m.ajoute(ellipsoide(mc, [0, C.y, C.s], [C.l, C.h, C.long]));
    else m.ajoute(coque(mc, [[0, 0.04, 0.05], [0.07, 0.45, 0.42], [0.18, 0.8, 0.78], [0.32, 0.98, 0.97], [0.5, 1, 1], [0.66, 1, 0.97], [0.8, 0.86, 0.78], [0.92, 0.5, 0.4], [1, 0.05, 0.05]].map(([u, kl, kh]) => ({ s: lerp(C.de, C.a, u), l: C.l * kl, h: C.h * kh, y: C.y + (1 - kh) * C.h * 0.55, e: 2.7 })), { n: 32 }));
  }
  // Hauteur et bord d'attaque de l'aile en un point de l'envergure
  const surAile = (x) => {
    let i = 0;
    while (i + 2 < fines.length && fines[i + 1].x < x) i++;
    const a = fines[i], b = fines[i + 1], k = (x - a.x) / (b.x - a.x);
    return { y: lerp(a.y, b.y, k), s: lerp(a.s, b.s, k), c: lerp(a.c, b.c, k), e: lerp(a.e, b.e, k) };
  };
  for (const [x, l, h] of A.rails || []) { // carénages des rails de volets
    const w = surAile(x), L2 = l ?? w.c * 0.62, H2 = h ?? 0.16 + w.c * 0.035;
    const yr = w.y - w.c * w.e * 0.2, d0 = w.s + w.c * 1.1 - L2 * 0.95;
    m.symetrique(tube('carene', [[0, 0.03], [0.05, 0.34], [0.15, 0.66], [0.3, 0.92], [0.45, 1], [0.6, 0.94], [0.75, 0.72], [0.88, 0.42], [1, 0.05]].map(([u, k]) => Array.from({ length: 14 }, (_, j) => {
      const a = (j / 14) * 2 * Math.PI, ca = Math.cos(a); // dessus caché dans l'aile, dessous arrondi, pointe à l'arrière
      return [x + Math.sin(a) * H2 * 0.5 * k, yr - u * 0.05 * L2 + ca * (ca > 0 ? H2 * 0.5 : H2 * 1.15) * k, -(d0 + u * L2)];
    }))));
  }

  for (const e of o.reacteurs || []) {
    const w = surAile(e.x);
    const y = e.y ?? w.y - e.bas, s = e.s ?? w.s - e.avant;
    poseReacteur(m, pieces, { ...e, y, s, matiere: e.mat });
    const R = e.d / 2, lc = e.l * (e.capot ?? (e.type === 'mixte' ? 0.9 : 0.64)), ep = e.d * 0.15;
    m.symetrique(pylone(A.mat || 'carene', { x: e.x, y, R, s, lc, l: e.l, ep, w }));
  }
  for (const e of o.arriere || []) { // réacteurs à l'arrière du fuselage
    poseReacteur(m, pieces, { type: 'mixte', ...e });
    const r = f.profil(e.s + e.l / 2).l;
    m.symetrique(aile(o.fuselage.mat || 'fuselage', [{ x: r * 0.7, y: e.y - 0.05, s: e.s + e.l * 0.2, c: e.l * 0.62, e: 0.14, d: 0 }, { x: e.x - e.d * 0.46, y: e.y, s: e.s + e.l * 0.22, c: e.l * 0.55, e: 0.12, d: 0 },
      { x: e.x - e.d * 0.36, y: e.y, s: e.s + e.l * 0.46, c: e.l * 0.31, e: 0.12, d: 0 }], { cambre: 0 })); // l'attache ne dépasse pas dans l'entrée d'air
  }
  for (const e of o.turboprops || []) { // turbopropulseurs sur l'aile
    const w = surAile(e.x);
    const y = w.y + (e.dy ?? -0.1), s0 = w.s - e.avant;
    const N = new Maille();
    N.ajoute(tube(e.mat || 'moteur', [[0, 0.4], [0.012, 0.5], [0.05, 0.66], [0.12, 0.82], [0.2, 0.92], [0.32, 0.98], [0.45, 1], [0.58, 0.97], [0.7, 0.88], [0.82, 0.66], [0.92, 0.4], [1, 0.1]].map(([u, k]) => Array.from({ length: 24 }, (_, j) => {
      const a = (j / 24) * 2 * Math.PI;
      return [e.x + Math.sin(a) * (e.lg / 2) * k, y + Math.cos(a) * (e.ht / 2) * k - (1 - k) * e.ht * 0.06, -(s0 + u * e.l)];
    }))).repere({ x: e.x, y: y - e.ht * 0.53, s: s0, l: e.l, h: e.ht * 1.06 }));
    if (!e.mat) N.ajoute(ellipsoide('sombre', [e.x, y - e.ht * 0.3, s0 + e.l * 0.028], [e.lg * 0.17, e.ht * 0.085, e.l * 0.03], { n: 14, p: 6 })); // entrée d'air
    m.symetrique(N);
    for (const c of [1, -1]) pieces.push({ nom: 'helice', pos: [c * e.x, y, -(s0 - 0.12)], maille: helice({ d: e.helice, pales: e.pales || 6, cone: e.cone || 0.17, largeur: e.pale || 0.1, sabre: e.sabre || 0 }), sens: 1, r: e.helice / 2 });
  }
  if (o.nezHelice) pieces.push({ nom: 'helice', pos: [0, o.nezHelice.y ?? f.profil(0).y, o.nezHelice.s ?? 0.05], maille: helice(o.nezHelice), sens: 1, r: o.nezHelice.d / 2 });

  // Empennage
  const V = o.derive, mv = V.mat || 'derive';
  const vs = V.plan ? V.plan.map(([y, a, b, e = 0.1]) => ({ y, s: a, c: b - a, e })) : V.sections;
  m.ajoute(derive(mv, vs.map((q) => ({ e: 0.1, ...q })), { n: 14 }));
  if (V.arete) m.ajoute(derive(mv, V.arete.map((q) => (Array.isArray(q) ? { y: q[0], s: q[1], c: q[2] - q[1], e: 0.05 } : { e: 0.06, ...q }))));
  const T = o.empennage;
  const tb = T.plan ? T.plan.map(([x, a, b, e = 0.1]) => ({ x, s: a, c: b - a, e })) : T.sections;
  const ts = tb.map((q) => ({ e: 0.09, d: T.diedre ?? 6, ...q, y: q.y ?? T.y + q.x * Math.tan((T.diedre ?? 6) * RAD) }));
  m.symetrique(aile(T.mat || 'stab', [{ ...ts[0], x: 0, y: T.y }, ...ts], { n: 12, cambre: 0 }));

  // Petits détails : antennes et sortie du groupe auxiliaire, au bout de la queue
  for (const [s, cote, h = 0.32] of o.antennes || []) {
    const y = f.point(s, cote > 0 ? 0 : Math.PI)[1];
    m.ajoute(derive('blanc', cote > 0 ? [{ y: y - 0.05, s, c: 0.5, e: 0.08 }, { y: y + h, s: s + 0.3, c: 0.24, e: 0.06 }] : [{ y: y - h, s: s + 0.3, c: 0.24, e: 0.06 }, { y: y + 0.05, s, c: 0.5, e: 0.08 }]));
  }
  if (o.auxiliaire !== false && o.fuselage.coupes) { const q = f.profil(f.L); m.ajoute(ellipsoide('sombre', [0, q.y, f.L - 0.02], [Math.max(0.05, q.l * 0.75), q.h * 0.75, 0.05], { n: 16, p: 4 })); }

  for (const g of o.extra || []) g(m, f, pieces, surAile);

  // Train d'atterrissage : pièce à part, montrée seulement au sol et en finale.
  // Son pivot est en haut des jambes : la page le fait rentrer en le raccourcissant.
  if (o.train) pieces.push(train({ ...o.train, ventre: o.reacteurs || o.arriere || o.turboprops ? (s) => f.point(s, Math.PI)[1] : undefined }));
  // Feux de position : bouts d'ailes, queue, dessus et dessous du fuselage
  const boutAile = A.ailette ? ailette(bout, A.ailette).pop() : A.bout ? bouts[bouts.length - 1] : bout;
  pieces.push(...feux({ x: boutAile.x, y: boutAile.y ?? bout.y, s: boutAile.s + boutAile.c * 0.4 }, [0, f.profil(f.L).y, f.L + 0.05],
    o.gyro ?? [f.point(f.L * 0.45, 0)[1] + 0.12, f.L * 0.45], [f.point(f.L * 0.5, Math.PI)[1] - 0.2, f.L * 0.5]));

  // Plan de peinture : ce que la page doit savoir pour peindre hublots, portes et livrée au bon endroit
  const r2 = (v) => Math.round(v * 100) / 100, prof = [];
  for (let i = 0; i <= 36; i++) { const s = (i < 14 ? (i / 14) * 0.16 : 0.16 + ((i - 14) / 22) * 0.84) * f.L; prof.push([r2(s), r2(f.point(s, 0)[1]), r2(f.point(s, Math.PI)[1])]); }
  const hub = (o.hublots || []).map((h) => [h.de, h.a, r2(h.y ?? f.point((h.de + h.a) / 2, (h.angle ?? 78) * RAD)[1]), h.l ?? 0.24, h.h ?? 0.35, h.pas ?? 0.53, h.sauf || []]);
  const plan = {
    L: r2(f.L), prof, hub, por: o.portes || [], ...(o.radome ? { nez: o.radome } : {}), ...(o.arriere ? { arr: o.arriere[0].s } : {}), ...(o.immMoteur ? { imo: 1 } : {}), ...(o.finVitres ? { fin: o.finVitres } : {}), cock: o.vitres && o.fuselage.coupes ? r2(Math.max(...o.vitres.flat().map((q) => q[0]))) : r2((o.fuselage.nez || 4) * 0.55),
    der: vs.map((q) => [r2(q.y), r2(q.s), r2(q.s + q.c)]), ail: fines.map((q) => [r2(q.x), r2(q.s), r2(q.s + q.c)]),
    mot: [...(o.reacteurs || []), ...(o.arriere || [])].map((e) => [r2(e.l * (e.capot ?? (o.arriere || e.type === 'mixte' ? 0.9 : 0.64))), e.d])[0] || (o.turboprops ? [o.turboprops[0].l, o.turboprops[0].ht] : undefined),
  };
  return { maille: m, pieces, centre: o.centre, sol: o.train ? o.train.sol : -f.H, ref: o.ref, plan };
}

function train({ sol, jambes, fixe, ventre, trappes }) { // trappes : matière des portes du train
  const t = new Maille();
  for (const j of jambes) { const J = jambe({ sol, trappes, ...j }, ventre?.(j.s)); if (j.x) t.symetrique(J); else t.ajoute(J); }
  const haut = Math.max(...jambes.map((j) => j.haut));
  return { nom: fixe ? 'trainFixe' : 'train', pos: [0, haut, 0], absolu: true, maille: t };
}
// bout = bout de l'aile gauche ; queue = [x, y, s] ; haut et bas = [y, s] des feux rouges clignotants
function feux(bout, queue, haut, bas) {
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
function primitive(tris, pli = 38, uv = null) {
  const cle = (p) => `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`;
  if (tris.some((t) => t.some((p) => !p.every(Number.isFinite)))) throw new Error('mesure manquante : un point de la pièce ne peut pas être calculé');
  const faces = tris.map(([a, b, c]) => norme(cross(sub(b, a), sub(c, a))));
  const aires = tris.map(([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))));
  const autour = new Map();
  tris.forEach((t, i) => t.forEach((p) => { const k = cle(p); if (!autour.has(k)) autour.set(k, []); autour.get(k).push(i); }));
  const pos = [], nor = [], tex = [], idx = [], vus = new Map(), lim = Math.cos(pli * RAD);
  tris.forEach((t, i) => t.forEach((p) => {
    const k = cle(p);
    let n = [0, 0, 0];
    for (const j of autour.get(k)) if (dot(faces[j], faces[i]) > lim) n = n.map((v, d) => v + faces[j][d] * aires[j]);
    n = norme(n);
    const q = uv ? uv(p, t, faces[i]) : null;
    const kk = `${k}|${n.map((v) => Math.round(v * 60)).join(',')}${q ? `|${q.map((v) => Math.round(v * 8192)).join(',')}` : ''}`;
    if (!vus.has(kk)) { vus.set(kk, pos.length / 3); pos.push(...p); nor.push(...n); if (q) tex.push(...q); }
    idx.push(vus.get(kk));
  }));
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), tex: uv && new Float32Array(tex), idx: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

// Images de peinture : une par matière. La moitié du haut montre l'avion vu de gauche (ou l'aile vue de dessus),
// la moitié du bas l'avion vu de droite (ou l'aile vue de dessous). Le nez est toujours à gauche de l'image.
const MARGE = 0.02; // bande de sécurité autour de chaque moitié
const moitie = (haut, v) => (haut ? 0 : 0.5) + 0.5 * (MARGE + (1 - 2 * MARGE) * borne(v, 0, 1));
function peinture(matiere, tris) {
  if (!['fuselage', 'derive', 'moteur', 'aile'].includes(matiere)) return null;
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const p of t) for (let d = 0; d < 3; d++) { b[d] = Math.min(b[d], p[d]); b[d + 3] = Math.max(b[d + 3], p[d]); }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  if (matiere === 'moteur') {
    if (!tris.every((t) => t.rep)) return null;
    return { uv: (p, t) => [(-p[2] - t.rep.s) / t.rep.l, moitie((t[0][0] + t[1][0] + t[2][0]) / 3 > t.rep.x, (t.rep.y + t.rep.h - p[1]) / t.rep.h)] };
  }
  const s0 = -b[5], s1 = -b[2];
  if (matiere === 'aile') {
    const X = Math.max(b[3], -b[0]);
    return { boite: [0, r3(s0), r3(X), r3(s1)], uv: (p, t, f) => [Math.abs(p[0]) / X, moitie(f[1] >= 0, (-p[2] - s0) / (s1 - s0))] };
  }
  return { boite: [r3(s0), r3(b[1]), r3(s1), r3(b[4])], uv: (p, t) => [(-p[2] - s0) / (s1 - s0), moitie(t[0][0] + t[1][0] + t[2][0] >= 0, (b[4] - p[1]) / (b[4] - b[1]))] };
}

function ecris(nom, a) {
  const matieres = [], materials = [];
  const matIdx = (n) => {
    let i = matieres.indexOf(n);
    if (i < 0) {
      const q = MATIERES[n];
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
  const mesh = (maille, dec, peinte = false, echelle = 0) => {
    const primitives = [];
    for (const [matiere, tris] of maille.tris) {
      const pe = peinte ? peinture(matiere, tris) : null;
      if (pe?.boite) boites[matiere] = pe.boite;
      const orig = new Map(); // point déplacé -> point d'origine, pour les coordonnées de peinture
      const p = primitive(tris.map((t) => { const u = t.map((q) => { const v = [q[0] - dec[0], q[1] - dec[1], q[2] - dec[2]]; orig.set(v, q); return v; }); u.src = t; return u; }), 38, pe && ((q, t, face) => pe.uv(orig.get(q), t.src, face)));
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
      const iT = p.tex ? acces.push({ bufferView: ajoute(Uint16Array.from(p.tex, (v) => Math.round(borne(v, 0, 1) * 65535)), 34962), componentType: 5123, normalized: true, count: n, type: 'VEC2' }) - 1 : 0;
      const iI = acces.push({ bufferView: ajoute(p.idx, 34963), componentType: p.idx instanceof Uint32Array ? 5125 : 5123, count: p.idx.length, type: 'SCALAR' }) - 1;
      triangles += p.idx.length / 3;
      primitives.push({ attributes: { POSITION: iP, NORMAL: iN, ...(p.tex ? { TEXCOORD_0: iT } : {}) }, indices: iI, material: matIdx(matiere) });
    }
    return meshes.push({ primitives }) - 1;
  };
  const centre = [0, c0.y || 0, -c0.s];
  for (const matiere of a.maille.tris.keys()) if (!MATIERES[matiere]) throw new Error(`${nom} : matière inconnue ${matiere}`);
  let demi = 0; // plus grande distance au centre : sert d'unité aux nombres entiers
  for (const l of a.maille.tris.values()) for (const t of l) for (const p of t) for (let d = 0; d < 3; d++) demi = Math.max(demi, Math.abs(p[d] - centre[d]));
  demi = Math.ceil(demi * 10) / 10;
  const nodes = [{ name: 'avion', children: [1] }, { name: 'corps', scale: [demi, demi, demi], mesh: mesh(a.maille, centre, true, demi) }];
  const deja = new Map(); // pièce identique (soufflantes) : enregistrée une seule fois
  const pieceMesh = (p) => { if (!deja.has(p.maille)) deja.set(p.maille, mesh(p.maille, p.absolu ? p.pos : [0, 0, 0])); return deja.get(p.maille); };
  a.pieces.forEach((p, i) => {
    nodes.push({ name: `${p.nom}_${i + 1}`, translation: p.pos.map((v, d) => +(v - centre[d]).toFixed(4)),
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

// ---------------------------------------------------------------------
// Les avions (mesures réelles arrondies du modèle de référence)
// ---------------------------------------------------------------------
// Aile droite en flèche : r = côté du fuselage, s = bord d'attaque à cet endroit, fleche en degrés
// cordes = [[distance à l'axe, corde, épaisseur, vrillage], …]
const voilure = (s, fleche, cordes) => cordes.map(([x, c, e = 0.1, v = 0]) => ({ x, s: s + (x - cordes[0][0]) * Math.tan(fleche * RAD), c, e, v }));
// Dérive : y = hauteurs, même principe
const deriveDe = (s, fleche, cordes) => cordes.map(([y, c, e = 0.1]) => ({ y, s: s + (y - cordes[0][0]) * Math.tan(fleche * RAD), c, e }));
const stab = (y, s, fleche, cordes, diedre = 6) => ({ y, diedre, sections: voilure(s, fleche, cordes) });

// ---------------------------------------------------------------------
// Avions de ligne : mesures relevées sur des plans trois vues, en mètres.
// Hauteurs comptées depuis l'axe du fuselage, distances s depuis la pointe du nez.
// ---------------------------------------------------------------------
// Version allongée ou raccourcie : « av » mètres ajoutés devant l'aile (après sa), « ar » derrière (après sb).
// L'aile, ses réacteurs et son train avancent d'un bloc : en flèche, le bout de l'aile dépasse souvent sb.
function allonge(o, { sa, av, sb, ar, ...plus }) {
  const S = (s) => s + (s > sa ? av : 0) + (s > sb ? ar : 0), bloc = (s) => s + av;
  const { extra, ...reste } = o;
  const r = { ...structuredClone(reste), ...(extra ? { extra } : {}) };
  const plan = (p, F = S) => p.forEach((q) => { q[1] = F(q[1]); q[2] = F(q[2]); });
  r.fuselage.coupes.forEach((c) => { c[0] = S(c[0]); });
  if (r.fuselage.bosse) for (const k of ['haut', 'r']) r.fuselage.bosse[k].forEach((c) => { c[0] = S(c[0]); });
  for (const h of r.hublots || []) { h.de = S(h.de); h.a = S(h.a); }
  for (const p of r.portes || []) { p[0] = S(p[0]); p[1] = S(p[1]); }
  for (const p of r.antennes || []) p[0] = S(p[0]);
  plan(r.aile.plan, bloc); plan(r.derive.plan); plan(r.derive.arete || []); plan(r.empennage.plan);
  for (const b of r.aile.bout || []) b.s = bloc(b.s);
  if (r.aile.carenage) { r.aile.carenage.de = bloc(r.aile.carenage.de); r.aile.carenage.a = bloc(r.aile.carenage.a); }
  for (const e of [...(r.reacteurs || []), ...(r.turboprops || [])]) if (e.s !== undefined) e.s = bloc(e.s);
  for (const e of r.arriere || []) e.s = S(e.s);
  for (const j of r.train.jambes) j.s = j.s > sa ? bloc(j.s) : S(j.s);
  r.centre.s = S(r.centre.s);
  r.ref.long += av + ar;
  return Object.assign(r, plus);
}
// Change seulement quelques mesures de l'aile
const avecAile = (o, a) => ({ ...o, aile: { ...o.aile, ...a } });

// --- Famille Airbus A320 ---
const A320 = {
  ref: { long: 37.57, env: 34.1 }, centre: { s: 16.6, y: -0.3 },
  fuselage: { coupes: [[0, -0.51, -0.74, 0.14], [0.25, -0.18, -1.08, 0.46], [0.5, -0.01, -1.23, 0.66], [0.75, 0.16, -1.36, 0.82], [1, 0.26, -1.51, 0.96], [1.3, 0.37, -1.61, 1.12], [1.5, 0.47, -1.65, 1.22], [2, 0.97, -1.69, 1.43], [2.5, 1.3, -1.78, 1.62], [3, 1.47, -1.88, 1.76], [3.5, 1.58, -1.92, 1.87], [4, 1.74, -1.98, 1.95], [5, 1.87, -1.98, 1.98], [6, 1.92, -1.98, 1.98], [7, 1.98, -1.98, 1.98], [26.3, 1.98, -1.98, 1.975], [27.8, 1.98, -1.85, 1.93], [29.3, 1.98, -1.62, 1.78], [30.8, 1.97, -1.25, 1.5], [32.3, 1.93, -0.79, 1.19], [33.8, 1.86, -0.3, 0.93], [35.3, 1.75, 0.16, 0.68], [36.8, 1.55, 0.66, 0.42], [37.5, 1.42, 0.9, 0.26]] },
  // Vitres d'après des photos de face : joint noir fin sans cadre de métal, coins peu arrondis, haut du pare-brise
  // qui descend vers le montant central, coin bas intérieur coupé, essuie-glaces couchés au bas des vitres
  vitres: [[[1.29, null, 0.06], [1.23, null, 0.15], [1.87, 0.36], [2.2, 0.79], [1.74, null, 0.05]], [[2, 0.39], [2.61, 0.26], [2.61, 0.81], [2.32, 0.8]], [[2.79, 0.25], [3.22, 0.23], [3.26, 0.6], [3.08, 0.77], [2.77, 0.8]]],
  cadre: 0, joint: 0.02, ronds: [0.03, 0.035, 0.045], essuie: 'bas',
  hublots: [{ de: 6.05, a: 27.6, y: 0.41 }],
  portes: [[4.65, 5.5, -0.62, 1.25], [29.2, 30.02, -0.6, 1.25], [14.08, 14.6, -0.03, 0.99, 1], [14.93, 15.45, -0.03, 0.99, 1]],
  aile: { y: -1.3, diedre: 4.6, flexion: 0.4, emp: 0.5,
    plan: [[1.95, 12.55, 18.9, 0.15, 2.5], [3.2, 13.36, 18.9, 0.14, 1.8], [6.4, 15.02, 18.92, 0.118, 0.6], [11.4, 17.6, 20.28, 0.108, 0], [16.9, 20.46, 21.95, 0.105, -1]],
    plaque: [0.85, 0.55, 1.5], rails: [[4.2], [8.6], [12.4]],
    carenage: { de: 10.4, a: 21.4, l: 2.06, h: 0.95, y: -1.32 } },
  reacteurs: [{ x: 5.75, s: 11.3, y: -2.02, d: 2.35, l: 4.7, pales: 30 }],
  derive: { plan: [[1.5, 29.3, 35.15], [2.4, 30.1, 35.4], [7.7, 34.64, 36.75, 0.09], [7.95, 35.05, 36.72, 0.05]], arete: [[1.8, 28.2, 33], [2.35, 29.75, 33]] },
  empennage: { y: 0.75, diedre: 6, plan: [[0.5, 31.65, 35.4], [5.9, 35.25, 36.65], [6.22, 35.6, 36.7, 0.06]] },
  antennes: [[5.4, 1], [21.6, 1], [8.5, -1, 0.26]],
  train: { sol: -3.86, jambes: [{ x: 0, s: 5.07, haut: -1.6, roue: 0.38, ecart: 0.5 }, { x: 3.8, s: 17.7, haut: -1.2, roue: 0.58, ecart: 0.92 }] },
};
const SHARKLET = { plaque: undefined, ailette: { haut: 2.4, angle: 79, rayon: 0.75, bout: 0.42, fleche: 0.62 } };
const neo = (o) => ({ ...avecAile(o, SHARKLET), ref: { ...o.ref, env: 35.8 }, reacteurs: [{ ...o.reacteurs[0], s: o.reacteurs[0].s - 0.35, d: 2.62, l: 4.95, y: -2.02, capot: 0.7, pales: 18 }] });
const A319 = allonge(A320, { sa: 9, av: -1.6, sb: 22, ar: -2.13 });
A319.portes = [A319.portes[0], A319.portes[1], [12.9, 13.42, -0.03, 0.99, 1]];
const A321 = allonge(A320, { sa: 9, av: 4.27, sb: 22, ar: 2.67 });
A321.portes = [A321.portes[0], A321.portes[1], [13.4, 14.15, -0.6, 1.05], [26.5, 27.25, -0.6, 1.05]];

// --- Famille Boeing 737 ---
const B738 = {
  ref: { long: 39.5, env: 35.8 }, centre: { s: 18.2, y: -0.2 },
  fuselage: { coupes: [[0, -0.34, -0.52, 0.09], [0.25, -0.1, -0.8, 0.35], [0.5, 0.06, -0.97, 0.5], [0.75, 0.2, -1.12, 0.62], [1, 0.33, -1.2, 0.71], [1.35, 0.48, -1.34, 0.83], [1.5, 0.52, -1.4, 0.88], [2, 0.99, -1.56, 1.05], [2.5, 1.22, -1.67, 1.18], [3, 1.41, -1.75, 1.3], [3.5, 1.55, -1.81, 1.41], [4, 1.69, -1.85, 1.5], [5, 1.82, -1.92, 1.65], [6, 1.89, -1.96, 1.76], [7, 1.99, -1.99, 1.83], [8.5, 2, -2, 1.88], [25.5, 2, -2, 1.88], [27.6, 2, -1.89, 1.88], [30, 2, -1.61, 1.76], [31.6, 1.98, -1.34, 1.52], [33.2, 1.94, -1, 1.24], [34.8, 1.86, -0.57, 0.9], [36.3, 1.72, -0.06, 0.57], [37.4, 1.52, 0.28, 0.34], [38.1, 1.3, 0.52, 0.18]] },
  vitres: [[[1.49, null, 0.05], [1.98, 0.49], [2.2, 0.8], [1.85, null, 0.05]], [[2.04, 0.48], [2.42, 0.37], [2.6, 0.81], [2.26, 0.8]], [[2.5, 0.39], [3.1, 0.57], [3.1, 0.82], [2.68, 0.8]]],
  hublots: [{ de: 6.05, a: 30.8, y: 0.5, pas: 0.508 }],
  portes: [[4.6, 5.43, -0.42, 1.4], [31.75, 32.5, -0.42, 1.36], [16.95, 17.46, 0.02, 1, 1], [17.95, 18.46, 0.02, 1, 1]],
  aile: { y: -1.2, diedre: 5.4, flexion: 0.45, emp: 0.45,
    plan: [[1.85, 13.9, 21.06, 0.15, 2.2], [2.9, 15.0, 21.06, 0.14, 1.5], [5.6, 16.9, 21.1, 0.12, 0.5], [10.07, 19.17, 22.2, 0.11, 0], [16.7, 22.3, 23.72, 0.105, -1]],
    ailette: { haut: 2.45, angle: 80, rayon: 0.95, bout: 0.36, fleche: 0.62 }, rails: [[3.9], [8.0], [11.6]],
    carenage: { de: 11.6, a: 24.6, l: 1.96, h: 0.9, y: -1.38 } },
  reacteurs: [{ x: 4.83, s: 13.1, y: -1.62, d: 2.22, l: 4.9, plat: 0.17, pales: 24, capot: 0.68 }],
  derive: { plan: [[1.4, 31.1, 37.7], [3.0, 32.6, 38.1], [8.25, 37.52, 39.35, 0.09], [8.45, 37.95, 39.3, 0.05]], arete: [[1.85, 27.8, 34], [2.2, 29.2, 34], [3.2, 32.65, 34]] },
  empennage: { y: 1.0, diedre: 7, plan: [[0.5, 34.65, 38.15], [6.7, 38.1, 39.42], [7.17, 38.55, 39.47, 0.06]] },
  antennes: [[9.6, 1], [21.5, 1], [12.4, -1, 0.26]],
  train: { sol: -3.2, jambes: [{ x: 0, s: 4.0, haut: -1.6, roue: 0.34, ecart: 0.42 }, { x: 2.86, s: 19.6, haut: -1.1, roue: 0.56, ecart: 0.86 }] },
};
const max = (o) => ({ ...avecAile(o, { ailette: { ...B738.aile.ailette, haut: 2.3, angle: 72, bas: 1.15 } }), reacteurs: [{ ...o.reacteurs[0], s: o.reacteurs[0].s - 0.7, y: -1.5, d: 2.42, l: 5.1, plat: 0.06, pales: 18, chevrons: 1, capot: 0.7 }] });
const B737 = allonge(B738, { sa: 10, av: -2.95, sb: 25, ar: -2.92 });
B737.portes = [B737.portes[0], B737.portes[1], [14.5, 15.0, 0.02, 1.0, 1]];
const B739 = allonge(B738, { sa: 10, av: 1.57, sb: 25, ar: 1.07 });
const B733 = avecAile(allonge(B738, { sa: 10, av: -3.1, sb: 25, ar: -2.95, ref: { long: 33.4, env: 28.9 } }), { ailette: undefined, rails: [[3.9], [7.4], [10.2]] });
B733.aile.plan = [[1.85, 10.8, 17.7, 0.15, 2.2], [2.9, 11.9, 17.7, 0.14, 1.5], [5.0, 13.4, 17.75, 0.12, 0.5], [9.2, 15.75, 18.75, 0.11, 0], [14.2, 18.5, 20.1, 0.105, -1], [14.45, 18.85, 20.1, 0.06, -1]];
B733.reacteurs = [{ ...B738.reacteurs[0], s: 10.0, d: 2.05, y: -1.5, plat: 0.18, l: 4.6 }];

// --- Boeing 757 et 767 ---
const B752 = {
  ref: { long: 47.32, env: 38.05 }, centre: { s: 21.6, y: -0.2 },
  fuselage: { coupes: [[0, -0.87, -1.15, 0.14], [0.25, -0.57, -1.39, 0.35], [0.5, -0.31, -1.53, 0.52], [0.75, -0.1, -1.6, 0.66], [1, 0.06, -1.74, 0.78], [1.5, 0.53, -1.84, 1], [2, 0.95, -1.92, 1.2], [2.5, 1.23, -1.95, 1.38], [3, 1.47, -2.01, 1.52], [4, 1.78, -2.01, 1.73], [5, 1.96, -2.01, 1.84], [6.5, 2.01, -2.01, 1.88], [35.9, 2.01, -2.01, 1.88], [37.9, 2.01, -1.78, 1.8], [39.8, 2, -1.44, 1.53], [41.6, 1.95, -0.99, 1.2], [43.5, 1.84, -0.59, 0.87], [45.4, 1.65, -0.08, 0.5], [46.4, 1.45, 0.25, 0.32], [47, 1.22, 0.6, 0.16]] },
  vitres: [[[1.08, null, 0.05], [1.97, 0.13], [2.22, 0.64], [1.59, null, 0.05]], [[2.04, 0.145], [2.5, 0.06], [2.7, 0.61], [2.32, 0.635]], [[2.62, 0.035], [3.28, 0.145], [3.24, 0.54], [2.82, 0.615]]],
  hublots: [{ de: 6.85, a: 37.3, y: 0.42, sauf: [[15.6, 16.2], [17.6, 19.0]] }],
  portes: [[4.82, 5.6, -0.55, 1.32], [13.9, 14.65, -0.55, 1.32], [38.3, 39.05, -0.5, 1.32], [29.8, 30.45, -0.45, 1.15]],
  aile: { y: -1.15, diedre: 4.6, flexion: 0.5, emp: 0.45,
    plan: [[1.85, 18.3, 26.9, 0.14, 2.2], [6.2, 20.8, 26.95, 0.12, 0.7], [11, 23.4, 27.7, 0.108, 0], [18.3, 27.28, 29.48, 0.1, -1.2]],
    ailette: { haut: 2.4, angle: 80, rayon: 0.95, bout: 0.34, fleche: 0.65 }, rails: [[4.3], [9.4], [13.4]],
    carenage: { de: 15.6, a: 30.6, l: 1.98, h: 1.0, y: -1.4 } },
  reacteurs: [{ x: 6.5, s: 17.1, y: -2.3, d: 2.55, l: 6.0, type: 'mixte', pales: 24 }],
  derive: { plan: [[1.5, 37.35, 44.45], [3.0, 38.83, 45.0], [9.0, 44.66, 47.21, 0.09], [9.31, 45.2, 47.2, 0.05]], arete: [[1.9, 35.5, 41], [2.3, 37.6, 41], [3, 38.8, 41]] },
  empennage: { y: 0.8, diedre: 7, plan: [[0.6, 40.15, 45.1], [7.2, 44.65, 46.75], [7.6, 45.1, 46.85, 0.06]] },
  antennes: [[12, 1], [26, 1], [13, -1, 0.26]],
  train: { sol: -4.33, jambes: [{ x: 0, s: 5.9, haut: -1.7, roue: 0.4, ecart: 0.5 }, { x: 3.66, s: 24.2, haut: -1.2, roue: 0.51, ecart: 0.95, essieux: 2 }] },
};
const B763 = {
  ref: { long: 54.94, env: 47.6 }, centre: { s: 25.2, y: -0.3 },
  fuselage: { coupes: [[0, -0.15, -0.46, 0.16], [0.25, 0.19, -0.83, 0.44], [0.5, 0.4, -1.03, 0.62], [0.75, 0.56, -1.19, 0.78], [1, 0.69, -1.34, 0.92], [1.5, 1, -1.62, 1.18], [2, 1.52, -1.83, 1.42], [2.5, 1.88, -2.02, 1.6], [3.1, 2.17, -2.19, 1.8], [4, 2.42, -2.4, 2.05], [5, 2.58, -2.55, 2.24], [6, 2.66, -2.64, 2.38], [7.5, 2.68, -2.66, 2.48], [9, 2.71, -2.71, 2.515], [37.5, 2.71, -2.71, 2.515], [40, 2.71, -2.58, 2.47], [42.15, 2.71, -2.22, 2.3], [44.35, 2.7, -1.79, 2.04], [46.55, 2.66, -1.3, 1.7], [48.75, 2.58, -0.8, 1.32], [50.94, 2.44, -0.37, 0.92], [53.14, 2.1, 0.15, 0.48], [54.1, 1.85, 0.5, 0.22]] },
  vitres: [[[1.08, null, 0.05], [1.82, 0.72], [2.23, 1.24], [1.72, null, 0.05]], [[1.9, 0.71], [2.36, 0.595], [2.56, 1.24], [2.25, 1.245]], [[2.49, 0.58], [2.97, 0.66], [3, 1.2], [2.69, 1.23]]],
  hublots: [{ de: 7.8, a: 42.4, y: 0.57 }],
  portes: [[5.2, 6.25, -0.4, 1.47], [43.2, 44.25, -0.4, 1.46], [23.6, 24.1, 0.05, 1.05, 1], [24.8, 25.3, 0.05, 1.05, 1]],
  aile: { y: -1.55, diedre: 5.6, flexion: 0.6, emp: 0.5,
    plan: [[2.5, 19.9, 31.1, 0.15, 2.5], [6.86, 22.84, 31.22, 0.125, 1], [10.86, 25.2, 31.8, 0.112, 0.5], [18.86, 30.34, 34.61, 0.1, 0], [23.2, 33.3, 36.15, 0.098, -1.2], [23.8, 34.0, 36.3, 0.06, -1.2]],
    rails: [[5.4], [11.4], [15.0], [18.6]], carenage: { de: 16.6, a: 35.6, l: 2.62, h: 1.25, y: -1.9 } },
  reacteurs: [{ x: 7.92, s: 19.3, y: -2.5, d: 2.75, l: 6.0, pales: 26, capot: 0.66 }],
  derive: { plan: [[2.0, 44.3, 51.4], [3.9, 46.15, 52.05], [10.8, 52.9, 54.75, 0.09], [11.2, 53.5, 54.8, 0.05]], arete: [[2.5, 41.5, 48], [3.0, 44.8, 48], [3.6, 45.9, 48]] },
  empennage: { y: 1.05, diedre: 7, plan: [[1, 46.0, 51.4], [8.8, 51.6, 53.5], [9.3, 52.1, 53.6, 0.06]] },
  antennes: [[11, 1], [28, 1], [12, -1, 0.28]],
  train: { sol: -4.62, jambes: [{ x: 0, s: 4.75, haut: -2.1, roue: 0.47, ecart: 0.6 }, { x: 4.65, s: 28.9, haut: -1.5, roue: 0.58, ecart: 1.14, essieux: 2 }] },
};

// --- Airbus A330 et A340 ---
const A333 = {
  ref: { long: 63.66, env: 60.3 }, centre: { s: 29.5, y: -0.4 },
  fuselage: { coupes: [[0, -0.42, -0.7, 0.16], [0.25, -0.12, -1, 0.42], [0.5, 0.04, -1.17, 0.61], [0.75, 0.18, -1.29, 0.78], [1, 0.33, -1.4, 0.94], [1.5, 0.78, -1.6, 1.18], [2, 1.35, -1.8, 1.4], [2.5, 1.64, -1.98, 1.58], [3, 1.77, -2.14, 1.76], [4, 2.09, -2.38, 2.06], [5, 2.28, -2.53, 2.31], [6, 2.48, -2.66, 2.52], [7, 2.57, -2.75, 2.66], [8, 2.68, -2.82, 2.76], [10, 2.79, -2.82, 2.82], [12, 2.82, -2.82, 2.82], [43.5, 2.82, -2.82, 2.82], [45.8, 2.82, -2.75, 2.72], [48.4, 2.82, -2.5, 2.46], [50.9, 2.82, -1.98, 2.1], [53.5, 2.81, -1.27, 1.69], [56, 2.8, -0.37, 1.28], [58.6, 2.75, 0.55, 0.88], [61.1, 2.64, 1.31, 0.53], [63, 2.48, 1.82, 0.28], [63.6, 2.36, 2, 0.16]] },
  vitres: [[[1.17, null, 0.05], [1.85, 0.55], [2.16, 0.97], [1.66, null, 0.05]], [[2.06, 0.72], [2.1, 0.55], [2.6, 0.46], [2.56, 1], [2.37, 1.01]], [[2.71, 0.46], [3.3, 0.46], [3.26, 0.79], [3.01, 1], [2.66, 1.01]]],
  hublots: [{ de: 7.1, a: 49.8, y: 0.7 }],
  portes: [[5.25, 6.4, -0.4, 1.78], [17.4, 18.55, -0.4, 1.78], [50.5, 51.6, -0.35, 1.78], [36.0, 36.8, -0.2, 1.55]],
  aile: { y: -1.75, diedre: 4.8, flexion: 1.1, emp: 0.55,
    plan: [[2.75, 22.9, 35.0, 0.15, 2.5], [5.5, 25.4, 35.0, 0.135, 1.2], [9.6, 27.93, 35.05, 0.118, 0.6], [18.56, 33.45, 37.96, 0.105, 0], [28.6, 39.65, 42.15, 0.1, -1.3]],
    ailette: { haut: 1.7, angle: 62, rayon: 0.6, bout: 0.4, fleche: 0.85 }, rails: [[6.0], [12.2], [16.2], [20.4], [24.4]],
    carenage: { de: 19.4, a: 39.6, l: 2.96, h: 1.45, y: -1.95 } },
  reacteurs: [{ x: 9.37, s: 20.4, y: -2.95, d: 3.05, l: 7.2, type: 'mixte', pales: 26 }],
  derive: { plan: [[1.9, 50.65, 59.95], [3.6, 52.43, 60.55], [11.1, 60.3, 63.25, 0.09], [11.37, 60.8, 63.2, 0.05]], arete: [[2.5, 47.5, 54], [2.95, 50.6, 54], [3.5, 52.35, 54]] },
  empennage: { y: 1.0, diedre: 6, plan: [[0.9, 56.1, 61.1], [9.2, 61.1, 63.45], [9.72, 61.7, 63.5, 0.06]] },
  antennes: [[9.5, 1, 0.4], [27, 1, 0.4], [12, -1, 0.3]],
  train: { sol: -5.36, jambes: [{ x: 0, s: 6.7, haut: -2.2, roue: 0.52, ecart: 0.7 }, { x: 5.34, s: 32.1, haut: -1.6, roue: 0.7, ecart: 1.4, essieux: 2 }] },
};
const A332 = allonge(A333, { sa: 12, av: -2.67, sb: 40.5, ar: -2.17 });
const A339 = { ...avecAile(A333, { ailette: undefined, flexion: 1.6, matBout: 'ailette', bout: [{ x: 30.2, dy: 0.5, s: 40.9, c: 2.0, d: 26 }, { x: 31.2, dy: 1.15, s: 42.0, c: 1.55, d: 44 }, { x: 31.75, dy: 1.95, s: 43.0, c: 1.05, d: 60, e: 0.08 }, { x: 32, dy: 2.75, s: 43.9, c: 0.55, d: 72, e: 0.07 }] }),
  ref: { long: 63.66, env: 64 }, reacteurs: [{ x: 9.37, s: 19.9, y: -3.0, d: 3.5, l: 7.2, capot: 0.66, pales: 20 }],
  masque: { bas: [[1.08, null], [1.83, 0.46], [2.6, 0.36], [3.2, 0.36], [3.52, 0.5]], haut: [[1.76, null], [2.16, 1.08], [2.6, 1.12], [3.05, 1.1], [3.4, 0.88]] } };
const A343 = { ...A333, ref: { long: 63.66, env: 60.3 }, reacteurs: [{ x: 9.37, s: 22.6, y: -2.65, d: 2.4, l: 5.2, type: 'mixte', pales: 30 }, { x: 19.2, s: 29.9, y: -1.55, d: 2.4, l: 5.2, type: 'mixte', pales: 30 }],
  train: { ...A333.train, jambes: [...A333.train.jambes, { x: 0, s: 32.6, haut: -2.4, roue: 0.6, ecart: 1.0 }] } };
const A346 = allonge({ ...A343, reacteurs: [{ x: 9.37, s: 21.2, y: -2.8, d: 2.95, l: 6.4, type: 'mixte', pales: 26 }, { x: 19.2, s: 28.8, y: -1.7, d: 2.95, l: 6.4, type: 'mixte', pales: 26 }] }, { sa: 12, av: 6.4, sb: 40.5, ar: 5.3 });

// --- Airbus A350 : « lunettes noires » et bouts d'ailes recourbés ---
const A359 = {
  ref: { long: 66.8, env: 64.75 }, centre: { s: 31, y: -0.4 },
  fuselage: { coupes: [[0, -1.12, -1.45, 0.16], [0.25, -0.84, -1.82, 0.5], [0.5, -0.58, -2.05, 0.72], [0.75, -0.33, -2.2, 0.9], [1, -0.07, -2.32, 1.06], [1.5, 0.41, -2.5, 1.34], [2, 0.87, -2.65, 1.57], [2.5, 1.3, -2.75, 1.78], [3, 1.68, -2.83, 1.96], [4, 2.22, -2.93, 2.26], [5, 2.58, -2.98, 2.5], [6, 2.8, -3.01, 2.68], [7, 2.93, -3.03, 2.81], [8, 3.0, -3.04, 2.9], [10, 3.045, -3.045, 2.98], [44.5, 3.045, -3.045, 2.98], [47, 3.045, -3.0, 2.95], [49.5, 3.045, -2.78, 2.78], [52, 3.04, -2.38, 2.45], [54.5, 3.03, -1.8, 2.04], [57, 3.0, -1.1, 1.6], [59.5, 2.95, -0.32, 1.16], [62, 2.84, 0.42, 0.75], [64.5, 2.6, 1.1, 0.4], [66.3, 2.3, 1.62, 0.18]] },
  // Nez, masque noir et vitres relevés sur des photos ; la dernière vitre est en forme d'œil, les vitres ont un fin bord clair
  masque: { bas: [[1.56, null], [1.65, null, 0.35], [1.94, null, 0.82], [2.3, 0.52], [2.75, 0.4], [3.12, 0.34], [3.47, 0.41], [3.75, 0.6], [3.84, 0.81]], haut: [[2.42, null], [2.46, null, 0.3], [2.6, null, 0.6], [2.8, null, 0.9], [3.02, 1.28], [3.28, 1.25], [3.55, 1.14], [3.77, 0.98], [3.84, 0.81]] }, vitresPlates: 0.25,
  vitres: [[[1.71, null, 0.1], [2.16, null, 0.98], [2.65, null, 0.77], [2.32, null, 0.12]], [[2.33, 0.6], [2.99, 0.45], [3.0, 1.2], [2.82, 1.2]], [[3.1, 0.44], [3.45, 0.51], [3.71, 0.7], [3.68, 0.94], [3.43, 1.12], [3.11, 1.19]]],
  ronds: [0.09, 0.12, 0.2], lisere: [0.008, 0.02, 0.02], essuie: 'debout', radome: 1.12, // radome = bord du cône de nez, à cette distance de la pointe
  hublots: [{ de: 8.2, a: 51.4, y: 0.62, l: 0.28, h: 0.4, pas: 0.56 }],
  portes: [[6.2, 7.35, -0.55, 1.65], [18.0, 19.15, -0.55, 1.65], [38.2, 39.35, -0.5, 1.65], [52.3, 53.4, -0.45, 1.65]],
  aile: { y: -1.85, diedre: 4.4, flexion: 1.5, emp: 0.6,
    plan: [[2.9, 21.9, 34.6, 0.15, 2.5], [6.5, 24.6, 34.7, 0.13, 1.2], [10.2, 27.0, 34.8, 0.117, 0.5], [19, 33.0, 38.2, 0.103, 0], [28.2, 39.2, 42.0, 0.098, -1]],
    bout: [{ x: 30, dy: 0.5, s: 40.6, c: 2.3, d: 22 }, { x: 31.3, dy: 1.2, s: 41.9, c: 1.8, d: 38 }, { x: 32.0, dy: 2.05, s: 43.0, c: 1.25, d: 55, e: 0.08 }, { x: 32.37, dy: 3.05, s: 44.1, c: 0.65, d: 70, e: 0.07 }],
    rails: [[6.8], [12.6], [17.0], [21.4]], carenage: { de: 18.4, a: 41, l: 3.12, h: 1.6, y: -2.0 } },
  reacteurs: [{ x: 10.5, s: 20.9, y: -2.72, d: 3.5, l: 7.1, capot: 0.66, pales: 22 }],
  derive: { plan: [[2.0, 51.9, 61.7], [4.0, 53.9, 62.5], [11.4, 60.9, 65.3, 0.09], [11.75, 61.6, 65.3, 0.05]], arete: [[2.7, 48.5, 55], [3.15, 51.8, 55], [3.9, 53.8, 55]] },
  empennage: { y: 1.05, diedre: 6, plan: [[1.0, 57.3, 63.6], [8.9, 62.7, 65.6], [9.4, 63.3, 65.7, 0.06]] },
  antennes: [[11, 1, 0.4], [30, 1, 0.4], [13, -1, 0.3]],
  train: { sol: -5.3, jambes: [{ x: 0, s: 4.6, haut: -2.3, roue: 0.53, ecart: 0.72 }, { x: 5.3, s: 33.6, haut: -1.7, roue: 0.7, ecart: 1.4, essieux: 2 }] },
};
const A35K = allonge(A359, { sa: 13, av: 4.0, sb: 41.5, ar: 3.0 });
A35K.train.jambes[1].essieux = 3;

// --- Boeing 777 ---
const B77W = {
  ref: { long: 73.86, env: 64.8 }, centre: { s: 34.5, y: -0.4 },
  fuselage: { coupes: [[0, -0.42, -0.8, 0.18], [0.25, -0.1, -1.14, 0.48], [0.5, 0.1, -1.33, 0.72], [0.75, 0.25, -1.48, 0.88], [1, 0.39, -1.61, 1.04], [1.5, 0.68, -1.84, 1.3], [2, 1.1, -2.02, 1.54], [2.5, 1.43, -2.17, 1.73], [3, 1.69, -2.3, 1.94], [4, 2.1, -2.52, 2.27], [5, 2.39, -2.68, 2.54], [6, 2.62, -2.81, 2.72], [7, 2.8, -2.91, 2.87], [8, 2.9, -2.98, 2.96], [10, 3.02, -3.06, 3.06], [12, 3.1, -3.1, 3.1], [53, 3.1, -3.1, 3.1], [55.5, 3.1, -3.05, 2.9], [57.6, 3.1, -2.76, 2.5], [59.1, 3.08, -2.45, 2.2], [60.6, 3.05, -2.06, 1.9], [62, 3.02, -1.75, 1.6], [65, 2.93, -1.05, 1.05], [68, 2.75, -0.35, 0.6], [70.9, 2.4, 0.35, 0.27], [72.6, 2.1, 0.76, 0.12], [73.5, 1.9, 1, 0.05]] },
  vitres: [[[1.42, null, 0.05], [1.82, 0.48], [2.1, 0.96], [1.84, null, 0.05]], [[1.91, 0.475], [2.32, 0.36], [2.4, 0.975], [2.15, 0.975]], [[2.43, 0.355], [2.89, 0.44], [2.9, 0.935], [2.55, 0.97]]],
  hublots: [{ de: 8.2, a: 58.2, y: 0.45, l: 0.26, h: 0.38 }],
  portes: [[5.75, 6.85, -0.64, 1.35], [16.1, 17.2, -0.68, 1.28], [32.2, 33.3, -0.62, 1.28], [45.7, 46.8, -0.6, 1.28], [59.4, 60.45, -0.6, 1.28]],
  aile: { y: -1.95, diedre: 5.4, flexion: 1.5, emp: 0.6,
    plan: [[3.0, 26.3, 40.3, 0.145, 2.5], [6.75, 29.34, 40.35, 0.125, 1], [10.75, 32.04, 40.4, 0.112, 0.5], [18.75, 37.29, 42.97, 0.1, 0], [29.3, 44.3, 46.55, 0.095, -1.3]],
    bout: [{ x: 31.2, dy: 0.28, s: 46.1, c: 1.35 }, { x: 32.4, dy: 0.46, s: 47.6, c: 0.35, e: 0.06 }], rails: [[6.2], [12.6], [17.4], [22.0]],
    carenage: { de: 22.2, a: 46.4, l: 3.25, h: 1.6, y: -2.1 } },
  reacteurs: [{ x: 9.61, s: 25.0, y: -2.62, d: 3.88, l: 7.5, capot: 0.68, pales: 22 }],
  derive: { plan: [[2.0, 60.05, 69.05], [4.0, 62.03, 69.78], [12.4, 70.3, 72.95, 0.09], [12.78, 70.95, 72.95, 0.05]], arete: [[2.7, 55.5, 64], [3.1, 59.2, 64], [3.8, 61.8, 64]] },
  empennage: { y: 1.0, diedre: 7, plan: [[1.0, 63.55, 70.3], [10.2, 70.95, 73.6], [10.77, 71.6, 73.8, 0.06]] },
  antennes: [[11, 1, 0.4], [33, 1, 0.4], [14, -1, 0.3]],
  train: { sol: -5.52, jambes: [{ x: 0, s: 5.9, haut: -2.4, roue: 0.54, ecart: 0.75 }, { x: 5.5, s: 37.1, haut: -1.8, roue: 0.67, ecart: 1.4, essieux: 3 }] },
};
const B77L = allonge(B77W, { sa: 14, av: -5.33, sb: 42, ar: -4.8 });
B77L.portes = [B77L.portes[0], B77L.portes[4], [14.8, 15.9, -0.68, 1.28], [40.2, 41.3, -0.6, 1.28]];
const B772 = { ...structuredClone(B77L), ref: { long: 63.73, env: 60.9 } };
B772.aile.bout = undefined;
B772.aile.plan = B772.aile.plan.slice(0, 4).concat([[30.0, 39.45, 41.6, 0.095, -1.3], [30.45, 40.1, 41.75, 0.06, -1.3]]);
B772.reacteurs = [{ ...B772.reacteurs[0], s: 20.4, d: 3.6, l: 7.0, pales: 24 }];

// --- Boeing 787 : bord des réacteurs dentelé, ailes très souples, grands hublots ---
const B788 = {
  ref: { long: 56.72, env: 60.1 }, centre: { s: 26, y: -0.3 },
  fuselage: { coupes: [[0, -1.1, -1.37, 0.15], [0.25, -0.69, -1.84, 0.45], [0.5, -0.46, -1.99, 0.67], [0.75, -0.25, -2.07, 0.84], [1, -0.03, -2.18, 1.02], [1.5, 0.45, -2.3, 1.33], [2, 0.82, -2.4, 1.57], [2.5, 1.17, -2.49, 1.77], [3, 1.52, -2.54, 1.95], [4, 1.99, -2.61, 2.26], [5, 2.28, -2.72, 2.49], [6, 2.49, -2.83, 2.65], [7, 2.64, -2.94, 2.77], [8, 2.66, -2.96, 2.83], [10, 2.84, -2.98, 2.89], [12, 2.98, -2.98, 2.89], [37, 2.98, -2.98, 2.885], [39, 2.98, -2.9, 2.87], [40.8, 2.98, -2.77, 2.83], [43.1, 2.98, -2.54, 2.7], [45.4, 2.97, -2.19, 2.46], [47.6, 2.95, -1.77, 2.08], [49.9, 2.9, -1.22, 1.64], [52.2, 2.78, -0.55, 1.1], [54.4, 2.52, 0.14, 0.58], [55.6, 2.25, 0.72, 0.3], [56.3, 2, 1.15, 0.12]] },
  vitresPlates: 0.5, cadre: 0, joint: 0.024,
  vitres: [[[1.43, null, 0.04], [1.99, 0.43], [2.48, 0.94], [2.15, null, 0.04]], [[2.11, 0.42], [2.8, 0.36], [3.19, 0.63], [3.14, 0.94], [2.65, 0.97]]],
  hublots: [{ de: 7.75, a: 42, y: 0.67, l: 0.29, h: 0.47, pas: 0.61 }],
  portes: [[5.35, 6.5, -0.52, 1.6], [14.25, 15.4, -0.52, 1.6], [31.5, 32.6, -0.5, 1.6], [42.9, 44.0, -0.45, 1.6]],
  aile: { y: -1.8, diedre: 4.6, flexion: 2.1, emp: 0.6,
    plan: [[2.8, 19.5, 31.0, 0.15, 2.5], [6.58, 21.98, 31.05, 0.13, 1.2], [10.4, 24.3, 31.1, 0.115, 0.5], [18.58, 29.7, 34.4, 0.1, 0], [26.58, 35.32, 37.74, 0.095, -1]],
    bout: [{ x: 28.6, dy: 0.55, s: 36.95, c: 1.55, d: 14 }, { x: 30.05, dy: 0.98, s: 39.1, c: 0.4, e: 0.06, d: 17 }], rails: [[6.4], [12.4], [16.8], [21.0]],
    carenage: { de: 15.4, a: 36, l: 3.02, h: 1.5, y: -2.0 } },
  reacteurs: [{ x: 9.74, s: 16.5, y: -2.4, d: 3.3, l: 6.5, capot: 0.72, chevrons: 1, pales: 18 }],
  derive: { plan: [[1.9, 43.65, 52.1], [3.85, 45.62, 52.85], [11.4, 53.25, 55.72, 0.09], [11.75, 53.95, 55.75, 0.05]], arete: [[2.6, 41, 47], [3.05, 43.9, 47], [3.7, 45.4, 47]] },
  empennage: { y: 1.05, diedre: 7, plan: [[0.9, 47.4, 53.45], [9.3, 54.9, 56.45], [9.9, 55.6, 56.6, 0.06]] },
  antennes: [[10, 1, 0.4], [27, 1, 0.4], [12, -1, 0.3]],
  train: { sol: -4.8, jambes: [{ x: 0, s: 5.2, haut: -2.3, roue: 0.5, ecart: 0.7 }, { x: 4.9, s: 28, haut: -1.7, roue: 0.64, ecart: 1.3, essieux: 2 }] },
};
const B789 = allonge(B788, { sa: 13.5, av: 3.05, sb: 33.5, ar: 3.05 });
const B78X = allonge(B788, { sa: 13.5, av: 6.1, sb: 33.5, ar: 5.5 });

// --- Boeing 747 : le pont supérieur forme une bosse ---
const B744 = {
  ref: { long: 70.66, env: 64.4 }, centre: { s: 31.5, y: -0.4 },
  fuselage: { cotes: 64, fondu: 0.5, bourrelet: 0.3, coupes: [[0, -0.46, -0.7, 0.15], [0.25, -0.02, -1.0, 0.47], [0.5, 0.23, -1.21, 0.7], [1, 0.6, -1.6, 1.04], [1.5, 0.87, -1.88, 1.32], [2, 1.12, -2.15, 1.56], [3, 1.52, -2.54, 1.98], [4, 1.84, -2.86, 2.3], [5, 2.08, -3.09, 2.55], [6, 2.28, -3.3, 2.75], [8, 2.55, -3.62, 3.03], [10, 2.68, -3.76, 3.2], [12, 2.74, -3.8, 3.25], [45.5, 2.74, -3.8, 3.25], [48, 2.74, -3.58, 3.2], [50.9, 2.74, -3.17, 3.04], [53.7, 2.74, -2.56, 2.76], [56.5, 2.72, -1.92, 2.38], [59.4, 2.68, -1.24, 1.95], [62.2, 2.58, -0.6, 1.5], [65, 2.42, 0.02, 1.02], [67.4, 2.15, 0.56, 0.52], [68.6, 1.85, 0.95, 0.25]],
    bosse: { haut: [[0.9, 0.2], [1.5, 0.78], [2, 1.12], [2.5, 1.41], [3, 1.69], [3.5, 1.98], [4, 2.28], [4.4, 2.6], [4.75, 2.92], [5, 3.12], [5.25, 3.28], [5.5, 3.4], [6, 3.55], [7, 3.7], [8, 3.77], [9, 3.8], [19, 3.8], [22, 3.62], [26, 3.15], [30, 2.5]], r: [[0.9, 0.5], [2, 1.0], [4, 1.5], [5.2, 1.68], [6, 1.86], [8, 2.15], [30, 2.3]] } },
  vitres: [[[4.2, null], [4.4, null, 0.48], [5.12, 2.52], [5.4, 2.83], [4.75, null]], [[5.31, 2.45], [5.845, 2.38], [5.72, 2.83], [5.56, 2.83]], [[5.95, 2.35], [6.39, 2.3], [6.27, 2.83], [5.84, 2.83]]], cadre: 0.055, essuie: 'dehors', // mesurées sur des photos de profil et de face : pare-brise à cinq côtés
  hublots: [{ de: 2.5, a: 54.8, y: -0.4 }, { de: 9.2, a: 20.5, y: 2.2 }],
  portes: [[9.4, 10.45, -1.45, 0.5], [18.5, 19.55, -1.45, 0.5], [30.2, 31.25, -1.4, 0.5], [40.6, 41.65, -1.4, 0.5], [55.3, 56.35, -1.35, 0.5], [13.95, 14.9, 1.3, 3.1]],
  aile: { y: -2.35, diedre: 6, flexion: 1.5, emp: 0.6,
    plan: [[3.15, 21.2, 36.0, 0.14, 2.5], [6.85, 24.2, 36.15, 0.12, 1.2], [11, 27.5, 37.5, 0.1, 0.6], [18.85, 34.31, 41.75, 0.09, 0], [31.0, 45.5, 49.1, 0.085, -1.4]],
    ailette: { haut: 1.85, angle: 62, rayon: 0.45, bout: 0.42, fleche: 1.0 }, rails: [[6.2, 5], [12.6, 4.6], [16.4, 4.2], [24.0, 3.4]],
    carenage: { de: 19.8, a: 44.6, l: 3.4, h: 1.6, y: -2.7 } },
  reacteurs: [{ x: 11.7, s: 23.6, y: -3.35, d: 2.75, l: 6.0, capot: 0.62, pales: 26 }, { x: 20.9, s: 31.65, y: -2.35, d: 2.75, l: 6.0, capot: 0.62, pales: 26 }],
  derive: { plan: [[2.0, 54.2, 66.2], [5, 57.67, 67.37], [12.55, 66.5, 70.3, 0.09], [12.87, 67.2, 70.35, 0.05]], arete: [[2.5, 50.5, 58], [3.0, 54.2, 58], [4.4, 57.0, 58]] },
  empennage: { y: 1.0, diedre: 7, plan: [[1.3, 57.6, 66.3], [10.5, 66.4, 68.9], [11.08, 67.1, 69.1, 0.06]] },
  antennes: [[14, 1, 0.4], [34, -1, 0.3]],
  train: { sol: -5.83, jambes: [{ x: 0, s: 7.9, haut: -2.6, roue: 0.6, ecart: 0.9 }, { x: 5.5, s: 33, haut: -2.2, roue: 0.62, ecart: 1.2, essieux: 2 }, { x: 1.9, s: 36.4, haut: -3, roue: 0.62, ecart: 1.2, essieux: 2 }] },
};
const B748 = allonge({ ...B744, reacteurs: B744.reacteurs.map((e) => ({ ...e, s: e.s - 0.2, d: 3.0, l: 6.2, capot: 0.72, chevrons: 1, pales: 18 })) }, { sa: 15, av: 4.1, sb: 44.9, ar: 1.5 });
B748.ref.env = 68.4;
B748.aile.ailette = undefined;
B748.aile.bout = [{ x: 32.8, dy: 0.42, s: 51.5, c: 2.2 }, { x: 34.2, dy: 0.72, s: 53.1, c: 0.7, e: 0.06 }];
B748.hublots[1].a = 26;

// --- Airbus A380 ---
const A388 = {
  ref: { long: 72.72, env: 79.8 }, centre: { s: 33, y: -0.3 },
  fuselage: { cotes: 48, carre: 2.12, coupes: [[0, -1.6, -2.05, 0.2], [0.25, -1.2, -2.87, 0.72], [0.5, -0.88, -3.09, 1.01], [0.75, -0.59, -3.25, 1.22], [1, -0.35, -3.35, 1.39], [1.5, -0.07, -3.49, 1.67], [2, 0.28, -3.66, 1.92], [2.5, 0.8, -3.7, 2.13], [3, 1.29, -3.75, 2.33], [4, 2, -3.83, 2.66], [5, 2.53, -3.9, 2.93], [6, 2.91, -3.98, 3.14], [7, 3.22, -4.02, 3.31], [8, 3.44, -4.03, 3.43], [10, 3.76, -4.08, 3.55], [12, 3.95, -4.1, 3.57], [14, 4.1, -4.1, 3.57], [44, 4.1, -4.1, 3.57], [48, 4.1, -3.89, 3.55], [50.9, 4.1, -3.6, 3.48], [53.8, 4.1, -3.22, 3.26], [56.7, 4.06, -2.69, 2.9], [59.6, 4, -2.02, 2.38], [62.5, 3.88, -1.25, 1.8], [65.5, 3.65, -0.48, 1.2], [68.4, 3.2, 0.29, 0.66], [70.6, 2.6, 0.95, 0.26], [71.4, 2.2, 1.25, 0.12]] },
  vitres: [[[1.82, null, 0.06], [2.38, 0.19], [2.7, 0.61], [2.28, null, 0.06]], [[2.61, 0.18], [2.77, 0.01], [3.11, 0.01], [3.13, 0.61], [2.92, 0.63], [2.72, 0.48]], [[3.22, 0.01], [3.79, 0.07], [3.5, 0.6], [3.24, 0.63]]],
  hublots: [{ de: 7.6, a: 52.4, y: -0.55, l: 0.26, h: 0.38 }, { de: 12.8, a: 53.5, y: 2.15, l: 0.26, h: 0.36 }],
  portes: [[5.6, 6.75, -1.62, 0.45], [15.7, 16.85, -1.62, 0.45], [31, 32.1, -1.62, 0.45], [53, 54.1, -1.57, 0.45], [20.2, 21.3, 1.15, 3.05], [39.7, 40.75, 1.15, 3.05], [48.6, 49.75, 1.15, 3.05]],
  aile: { y: -2.45, diedre: 4.8, flexion: 1.9, emp: 0.65,
    plan: [[3.4, 20.4, 39.6, 0.145, 3], [7.2, 23.48, 39.91, 0.13, 1.8], [13.5, 28.55, 41.5, 0.115, 0.7], [23.2, 35.98, 45.09, 0.1, 0], [38.8, 47.65, 51.4, 0.09, -1.4]],
    plaque: [1.15, 1.15, 2.6], rails: [[7.6, 6], [12.6, 5.6], [18.4, 5], [23.0, 4.6], [28.0, 4], [33.0, 3.4]], carenage: { de: 16.6, a: 46, l: 3.8, h: 2.0, y: -2.65 } },
  reacteurs: [{ x: 14.9, s: 24.3, y: -3.35, d: 3.5, l: 7.1, capot: 0.64, pales: 24 }, { x: 25.7, s: 32.8, y: -2.15, d: 3.5, l: 7.1, capot: 0.64, pales: 24 }],
  derive: { plan: [[2.6, 53.4, 66.4], [6.07, 57.11, 67.68], [16.9, 67.8, 71.42, 0.09], [17.25, 68.6, 71.5, 0.05]], arete: [[3.7, 48.5, 57], [4.4, 53.2, 57], [5.5, 56.5, 57]] },
  empennage: { y: 1.7, diedre: 6, plan: [[1.5, 58.3, 66.5], [14.6, 68.7, 71.35], [15.2, 69.5, 71.5, 0.06]] },
  antennes: [[13, 1, 0.45], [32, 1, 0.45]],
  train: { sol: -6.15, jambes: [{ x: 0, s: 5.4, haut: -3.2, roue: 0.65, ecart: 0.95 }, { x: 6.2, s: 33.5, haut: -2.4, roue: 0.7, ecart: 1.4, essieux: 2 }, { x: 2.7, s: 36.8, haut: -3.4, roue: 0.7, ecart: 1.5, essieux: 3 }] },
};

// --- McDonnell Douglas MD-11 (troisième réacteur dans la dérive) et MD-80 ---
const MD11 = {
  ref: { long: 61.2, env: 51.7 }, centre: { s: 28.8, y: -0.3 },
  fuselage: { coupes: [[0, -0.23, -0.54, 0.15], [0.25, 0.12, -0.91, 0.44], [0.5, 0.38, -1.17, 0.67], [0.75, 0.53, -1.26, 0.86], [1, 0.71, -1.44, 1.04], [1.5, 1.08, -1.75, 1.28], [2, 1.51, -1.99, 1.51], [2.5, 1.79, -2.2, 1.7], [3, 1.99, -2.32, 1.86], [4, 2.28, -2.48, 2.12], [5, 2.51, -2.62, 2.34], [6, 2.69, -2.74, 2.53], [7, 2.8, -2.82, 2.7], [8, 2.9, -2.9, 2.82], [10, 2.97, -2.97, 2.95], [12, 2.97, -2.97, 3], [41, 3, -3, 3], [43.5, 3, -2.9, 2.95], [46.5, 3, -2.67, 2.66], [49, 2.95, -2.24, 2.2], [51.4, 2.8, -1.63, 1.74], [53.9, 2.5, -0.92, 1.33], [56.3, 2, -0.17, 0.8], [57.7, 1.5, 0.25, 0.4], [58.3, 1.1, 0.5, 0.2]] },
  vitres: [[[1.45, null, 0.05], [1.92, 1.04], [2.2, 1.36], [1.82, null, 0.05]], [[2.05, 1.04], [2.73, 0.88], [2.83, 1.47], [2.29, 1.36]], [[2.86, 0.87], [3.79, 0.89], [3.67, 1.58], [2.98, 1.52]]],
  hublots: [{ de: 6.6, a: 46.2, y: 0.5, l: 0.26, h: 0.38 }],
  portes: [[4.75, 5.7, -0.35, 1.55], [14.8, 15.85, -0.35, 1.55], [29.5, 30.5, -0.3, 1.55], [47.4, 48.4, -0.3, 1.55]],
  aile: { y: -1.9, diedre: 5.4, flexion: 0.9, emp: 0.6,
    plan: [[2.9, 23.7, 36.5, 0.14, 2.5], [6.69, 26.78, 36.74, 0.125, 1.2], [10.69, 30.02, 37.99, 0.11, 0.5], [18.69, 36.51, 41.91, 0.1, 0], [24.9, 41.55, 44.95, 0.095, -1.3]],
    ailette: { haut: 2.1, angle: 72, rayon: 0.55, bout: 0.38, fleche: 0.9 }, rails: [[6.0], [12.2], [16.4], [20.0]], carenage: { de: 20, a: 40.5, l: 3.1, h: 1.45, y: -2.05 } },
  reacteurs: [{ x: 8.1, s: 23.0, y: -2.8, d: 2.75, l: 6.4, capot: 0.64, pales: 26 }],
  derive: { plan: [[6.0, 51.15, 57.35], [6.56, 51.71, 57.5], [11.8, 56.83, 59.85, 0.09], [12.1, 57.4, 59.85, 0.05]] },
  empennage: { y: 0.7, diedre: 9, plan: [[1.3, 50.7, 57.0], [8.5, 56.8, 59.6], [9.0, 57.3, 59.75, 0.06]] },
  extra: [(m, f, pieces) => {
    poseReacteur(m, pieces, { x: 0, y: 4.65, s: 47.7, d: 2.9, l: 12.6, type: 'mixte', capot: 0.93, pales: 26 });
    m.ajoute(derive('fuselage', [{ y: 1.6, s: 47.0, c: 10.5, e: 0.15 }, { y: 4.1, s: 48.6, c: 9.6, e: 0.13 }]));
  }],
  antennes: [[11, 1, 0.4], [26, 1, 0.4]],
  train: { sol: -5.39, jambes: [{ x: 0, s: 7.0, haut: -2.3, roue: 0.52, ecart: 0.75 }, { x: 5.3, s: 32, haut: -1.7, roue: 0.66, ecart: 1.4, essieux: 2 }, { x: 0, s: 32.6, haut: -2.6, roue: 0.6, ecart: 1.0 }] },
};
const MD80 = {
  ref: { long: 45.06, env: 32.87 }, centre: { s: 24.5, y: -0.1 },
  fuselage: { coupes: [[0, -0.63, -0.79, 0.08], [0.25, -0.26, -1.15, 0.35], [0.5, -0.09, -1.29, 0.5], [0.75, 0.05, -1.4, 0.64], [1, 0.19, -1.5, 0.75], [1.5, 0.43, -1.6, 0.95], [2, 0.6, -1.67, 1.12], [2.5, 0.99, -1.7, 1.25], [3, 1.31, -1.72, 1.37], [4, 1.57, -1.74, 1.54], [5, 1.75, -1.76, 1.64], [6, 1.77, -1.77, 1.67], [30.6, 1.77, -1.77, 1.67], [32.4, 1.77, -1.63, 1.62], [34.2, 1.76, -1.38, 1.46], [36, 1.72, -1.04, 1.18], [37.8, 1.62, -0.5, 0.82], [39.6, 1.4, -0.06, 0.46], [41.2, 1.1, 0.4, 0.12]] },
  vitres: [[[2.06, null, 0.05], [2.54, 0.62], [2.75, 0.95], [2.48, null, 0.05]], [[2.66, 0.62], [2.98, 0.51], [3.11, 0.94], [2.83, 0.97]], [[3.15, 0.51], [3.49, 0.59], [3.61, 0.9], [3.27, 0.94]], [[2.93, 1.05], [3.19, 1.07], [3.32, 1.32], [3.09, 1.31]]],
  hublots: [{ de: 6.2, a: 29.6, y: 0.36, pas: 0.482 }],
  portes: [[4.6, 5.45, -0.6, 1.22], [31.2, 31.9, -0.5, 1.1], [20.2, 20.7, -0.1, 0.8, 1], [21.4, 21.9, -0.1, 0.8, 1]],
  aile: { y: -1.2, diedre: 3, flexion: 0.4, emp: 0.4,
    plan: [[1.6, 18.6, 25.9, 0.125, 2], [5.2, 20.5, 26.1, 0.115, 0.6], [16.0, 26.1, 28.15, 0.1, -1], [16.43, 26.5, 28.2, 0.06, -1]], rails: [[4.6], [8.4], [11.8]],
    carenage: { de: 17, a: 28.4, l: 1.75, h: 0.75, y: -1.3 } },
  arriere: [{ x: 2.72, y: 0.5, s: 30.4, d: 1.62, l: 6.2, pales: 22 }],
  derive: { plan: [[1.0, 35.0, 40.2], [2.5, 36.6, 41.0], [5.75, 39.2, 42.9, 0.1]], arete: [[1.6, 33.4, 38], [2.2, 36.0, 38]] },
  empennage: { y: 5.75, diedre: 0, plan: [[0.15, 38.9, 43.2], [6.0, 42.6, 44.9], [6.22, 42.9, 45.0, 0.06]] },
  antennes: [[9, 1], [19, 1]],
  train: { sol: -2.75, jambes: [{ x: 0, s: 2.4, haut: -1.3, roue: 0.33, ecart: 0.36 }, { x: 2.54, s: 24.8, haut: -1, roue: 0.52, ecart: 0.7 }] },
};

// --- Jets régionaux ---
const E190 = {
  ref: { long: 36.24, env: 28.72 }, centre: { s: 16.2, y: -0.2 },
  fuselage: { coupes: [[0, -0.87, -1.06, 0.1], [0.25, -0.61, -1.25, 0.38], [0.5, -0.43, -1.34, 0.56], [0.75, -0.25, -1.43, 0.7], [1, -0.08, -1.46, 0.82], [1.5, 0.28, -1.56, 1.02], [2, 0.67, -1.59, 1.18], [2.5, 0.99, -1.58, 1.31], [3, 1.25, -1.63, 1.4], [4, 1.49, -1.66, 1.49], [5, 1.6, -1.67, 1.51], [6, 1.62, -1.675, 1.51], [7, 1.67, -1.67, 1.51], [23.5, 1.675, -1.675, 1.505], [25.5, 1.675, -1.58, 1.47], [27.5, 1.675, -1.33, 1.33], [29.5, 1.66, -0.95, 1.08], [31.5, 1.6, -0.48, 0.78], [33.5, 1.48, 0.03, 0.48], [35, 1.3, 0.42, 0.24], [35.6, 1.15, 0.6, 0.12]] },
  vitres: [[[1.55, null, 0.05], [2.25, 0.355], [2.62, 0.875], [2.27, null, 0.05]], [[2.43, 0.39], [3.2, 0.345], [3.2, 0.835], [2.72, 0.835]]],
  hublots: [{ de: 6.3, a: 27.2, y: 0.46, l: 0.29, h: 0.4, pas: 0.8 }],
  portes: [[4.65, 5.5, -0.5, 1.36], [28, 28.7, -0.42, 1.28], [14.9, 15.45, -0.02, 0.98, 1]],
  aile: { y: -1.0, diedre: 5, flexion: 0.35, emp: 0.45,
    plan: [[1.45, 12.6, 18.4, 0.14, 2.2], [4.6, 14.6, 18.45, 0.12, 0.6], [9, 17.2, 19.75, 0.11, 0], [13.6, 19.9, 21.3, 0.105, -1]],
    ailette: { haut: 1.5, angle: 72, rayon: 0.5, bout: 0.4, fleche: 0.75 }, rails: [[3.4], [7.4], [10.4]], carenage: { de: 10.8, a: 21.4, l: 1.6, h: 0.8, y: -1.15 } },
  reacteurs: [{ x: 4.45, s: 11.4, y: -1.78, d: 1.85, l: 3.9, capot: 0.72, pales: 24 }],
  derive: { plan: [[1.2, 27.3, 33.6], [2.3, 28.5, 33.9], [7.2, 33.1, 35.6, 0.09], [7.4, 33.5, 35.6, 0.05]], arete: [[1.5, 24.8, 30], [1.95, 27.4, 30], [2.6, 28.7, 30]] },
  empennage: { y: 0.75, diedre: 5, plan: [[0.5, 29.9, 33.9], [5.6, 33.4, 35.1], [6.04, 33.8, 35.2, 0.06]] },
  antennes: [[6.4, 1], [18.6, 1]],
  train: { sol: -3.2, jambes: [{ x: 0, s: 3.9, haut: -1.3, roue: 0.31, ecart: 0.4 }, { x: 2.97, s: 17.7, haut: -0.95, roue: 0.5, ecart: 0.75 }] },
};
const E170 = allonge(E190, { sa: 8, av: -3.2, sb: 20.5, ar: -3.14 });
E170.portes = E170.portes.slice(0, 2);
const E295 = { ...avecAile(allonge(E190, { sa: 8, av: 2.9, sb: 20.5, ar: 2.36 }), { ailette: undefined }), ref: { long: 41.5, env: 35.1 } };
E295.aile.plan = E295.aile.plan.slice(0, 3).concat([[16.0, 24.4, 25.6, 0.1, -1]]);
E295.aile.bout = [{ x: 17.0, dy: 0.25, s: 25.2, c: 0.8 }, { x: 17.55, dy: 0.4, s: 25.9, c: 0.25, e: 0.06 }];
E295.reacteurs = [{ x: 4.6, s: 13.6, y: -1.95, d: 2.2, l: 4.2, capot: 0.74, pales: 18 }];
const A223 = {
  ref: { long: 38.7, env: 35.1 }, centre: { s: 17.4, y: -0.2 },
  fuselage: { coupes: [[0, -0.73, -0.96, 0.12], [0.25, -0.38, -1.18, 0.42], [0.5, -0.19, -1.31, 0.62], [0.75, -0.01, -1.39, 0.77], [1, 0.14, -1.47, 0.9], [1.5, 0.48, -1.56, 1.13], [2, 0.83, -1.63, 1.31], [2.5, 1.14, -1.69, 1.45], [3, 1.37, -1.72, 1.56], [4, 1.63, -1.77, 1.69], [5, 1.77, -1.8, 1.74], [6, 1.85, -1.82, 1.75], [7, 1.85, -1.85, 1.75], [25.5, 1.85, -1.85, 1.75], [27.5, 1.85, -1.76, 1.71], [29.5, 1.85, -1.5, 1.54], [31.5, 1.82, -1.08, 1.26], [33.5, 1.74, -0.56, 0.92], [35.5, 1.58, 0, 0.56], [37.2, 1.35, 0.48, 0.26], [37.9, 1.2, 0.68, 0.14]] },
  vitresPlates: 0.6, cadre: 0.012, joint: 0.02,
  vitres: [[[1.12, null, 0.05], [1.98, 0.34], [2.48, 0.83], [1.85, null, 0.05]], [[2.14, 0.33], [2.65, 0.2], [3, 0.23], [3.14, 0.44], [3.11, 0.79], [2.6, 0.86]]],
  hublots: [{ de: 6.6, a: 29.2, y: 0.5, l: 0.28, h: 0.41, pas: 0.56 }],
  portes: [[4.9, 5.75, -0.54, 1.42], [30, 30.75, -0.45, 1.35], [15.6, 16.15, 0, 1.05, 1]],
  aile: { y: -1.1, diedre: 4.6, flexion: 0.7, emp: 0.45,
    plan: [[1.7, 13.2, 19.9, 0.14, 2.2], [5.2, 15.4, 20.0, 0.12, 0.6], [10, 18.4, 21.4, 0.11, 0], [16.2, 22.3, 23.8, 0.1, -1]],
    ailette: { haut: 1.7, angle: 62, rayon: 0.9, bout: 0.34, fleche: 0.85 }, rails: [[3.8], [8.2], [11.8]], carenage: { de: 11.4, a: 23, l: 1.85, h: 0.85, y: -1.25 } },
  reacteurs: [{ x: 5.45, s: 11.9, y: -1.92, d: 2.25, l: 4.3, capot: 0.74, pales: 18 }],
  derive: { plan: [[1.3, 29.5, 36.2], [2.3, 30.55, 36.6], [7.9, 36.0, 38.2, 0.09], [8.15, 36.45, 38.2, 0.05]], arete: [[1.7, 27, 32], [2.1, 29.5, 32], [2.7, 30.85, 32]] },
  empennage: { y: 0.9, diedre: 5, plan: [[0.5, 32.6, 36.7], [5.8, 36.4, 38.0], [6.1, 36.8, 38.1, 0.06]] },
  antennes: [[7, 1], [21, 1]],
  train: { sol: -3.4, jambes: [{ x: 0, s: 3.45, haut: -1.4, roue: 0.33, ecart: 0.42 }, { x: 3.36, s: 18.8, haut: -1, roue: 0.52, ecart: 0.8 }] },
};
const A221 = allonge(A223, { sa: 9, av: -2.0, sb: 23, ar: -1.7 });
const CRJ9 = {
  ref: { long: 36.2, env: 24.9 }, centre: { s: 18.2, y: -0.2 },
  fuselage: { coupes: [[0, -0.56, -0.68, 0.07], [0.25, -0.3, -0.86, 0.27], [0.5, -0.11, -0.93, 0.42], [1, 0.18, -1.05, 0.65], [1.5, 0.44, -1.14, 0.83], [2, 0.81, -1.22, 0.98], [2.5, 1.11, -1.29, 1.1], [3, 1.26, -1.33, 1.2], [4, 1.345, -1.345, 1.31], [5, 1.345, -1.34, 1.35], [25.5, 1.345, -1.345, 1.345], [27.2, 1.345, -1.22, 1.27], [28.8, 1.34, -0.95, 1.1], [30.4, 1.3, -0.56, 0.84], [32, 1.2, -0.12, 0.54], [33.4, 1.05, 0.26, 0.28], [34.4, 0.9, 0.5, 0.12]] },
  vitres: [[[1.38, null, 0.05], [2.31, 0.31], [2.52, 0.72], [1.89, null, 0.05]], [[2.41, 0.3], [3.52, 0.23], [3.5, 0.7], [2.59, 0.735]]],
  hublots: [{ de: 5.8, a: 23.6, y: 0.42, l: 0.28, h: 0.37, pas: 0.8 }],
  portes: [[4.3, 5.2, -0.75, 1.0], [12.8, 13.3, -0.1, 0.85, 1]],
  aile: { y: -1.0, diedre: 2.6, flexion: 0.3, emp: 0.4,
    plan: [[1.2, 14.7, 20.5, 0.13, 2], [3.9, 16.4, 20.55, 0.115, 0.6], [7.6, 18.4, 21.0, 0.105, 0], [11.4, 20.4, 21.95, 0.1, -1]],
    ailette: { haut: 1.25, angle: 74, rayon: 0.4, bout: 0.4, fleche: 0.75 }, rails: [[3.2], [6.4]], carenage: { de: 13.4, a: 22.6, l: 1.45, h: 0.62, y: -1.02 } },
  arriere: [{ x: 2.25, y: 0.5, s: 23.4, d: 1.55, l: 4.2, pales: 22 }],
  derive: { plan: [[0.8, 27.3, 32.8], [1.6, 28.1, 33.0], [4.7, 30.7, 34.1, 0.1], [4.95, 31.0, 34.1, 0.08]], arete: [[1.1, 25, 30], [1.55, 27.8, 30]] },
  empennage: { y: 4.85, diedre: -2, plan: [[0.2, 31.0, 34.1], [4.1, 33.25, 34.65], [4.27, 33.5, 34.7, 0.06]] },
  antennes: [[7, 1, 0.26], [17, 1, 0.26]],
  train: { sol: -2.55, jambes: [{ x: 0, s: 1.85, haut: -1.0, roue: 0.28, ecart: 0.35 }, { x: 2.0, s: 19.2, haut: -0.85, roue: 0.42, ecart: 0.55 }] },
};
const CRJ2 = { ...avecAile(allonge(CRJ9, { sa: 9, av: -5.2, sb: 22.4, ar: -4.2 }), {}), ref: { long: 26.8, env: 21.2 } };
CRJ2.hublots[0].sauf = [];
CRJ2.aile.plan = CRJ2.aile.plan.slice(0, 3).concat([[9.6, 14.25, 15.6, 0.1, -1]]);
const E145 = {
  ref: { long: 29.87, env: 20.04 }, centre: { s: 15.6, y: -0.1 },
  fuselage: { coupes: [[0, -0.58, -0.66, 0.06], [0.25, -0.42, -0.76, 0.23], [0.5, -0.31, -0.82, 0.37], [1, -0.1, -0.88, 0.56], [1.5, 0.1, -0.93, 0.77], [2, 0.3, -0.99, 0.93], [2.5, 0.53, -1.03, 1.03], [3, 0.79, -1.06, 1.08], [3.5, 1.03, -1.08, 1.12], [4, 1.11, -1.1, 1.14], [5, 1.14, -1.14, 1.14], [20.5, 1.14, -1.14, 1.14], [22.5, 1.14, -1.02, 1.05], [24.5, 1.13, -0.74, 0.86], [26.3, 1.08, -0.4, 0.6], [27.8, 0.95, -0.05, 0.36], [28.9, 0.75, 0.25, 0.14]] },
  vitres: [[[2.25, null, 0.05], [3.02, 0.5], [3.4, 0.9], [3.2, null, 0.05]], [[3.14, 0.5], [4.02, 0.46], [4, 0.9], [3.53, 0.91]]],
  hublots: [{ de: 6.3, a: 21.4, y: 0.3, l: 0.25, h: 0.34, pas: 0.79 }],
  portes: [[4.9, 5.65, -0.8, 0.92], [15.7, 16.2, -0.2, 0.75, 1]],
  aile: { y: -0.88, diedre: 3, flexion: 0.2, emp: 0.4,
    plan: [[1.05, 13.4, 17.3, 0.13, 2], [2.9, 14.35, 17.32, 0.115, 0.6], [6, 15.6, 17.75, 0.105, 0], [9.8, 17.45, 18.5, 0.1, -1], [10.02, 17.7, 18.5, 0.06, -1]], rails: [[2.8], [5.6]], carenage: { de: 12.4, a: 19.4, l: 1.2, h: 0.5, y: -0.88 } },
  arriere: [{ x: 2.02, y: 0.48, s: 20.2, d: 1.4, l: 4.3, pales: 22 }],
  derive: { plan: [[0.7, 24.0, 28.2], [1.5, 24.9, 28.5], [4.3, 27.2, 29.2, 0.1], [4.5, 27.4, 29.2, 0.08]], arete: [[0.95, 21.8, 26], [1.45, 24.6, 26]] },
  empennage: { y: 4.4, diedre: 0, plan: [[0.15, 27.0, 29.0], [3.6, 28.5, 29.75], [3.78, 28.75, 29.8, 0.06]] },
  antennes: [[7, 1, 0.24], [16, 1, 0.24]],
  train: { sol: -2.3, jambes: [{ x: 0, s: 2.2, haut: -1.0, roue: 0.24, ecart: 0.3 }, { x: 2.05, s: 17, haut: -0.75, roue: 0.38, ecart: 0.5 }] },
};

// --- Avions régionaux à hélices ---
const AT76 = {
  ref: { long: 27.17, env: 27.05 }, centre: { s: 12.4, y: 0.1 },
  fuselage: { coupes: [[0, -0.41, -0.64, 0.13], [0.25, -0.17, -0.84, 0.49], [0.5, 0.02, -0.95, 0.7], [0.75, 0.15, -1.03, 0.84], [1, 0.29, -1.09, 0.98], [1.5, 0.75, -1.19, 1.17], [2, 1.1, -1.25, 1.31], [2.5, 1.19, -1.29, 1.38], [3, 1.25, -1.3, 1.42], [5, 1.31, -1.31, 1.43], [17.6, 1.31, -1.31, 1.43], [19.5, 1.31, -1.26, 1.34], [20.7, 1.31, -1.12, 1.15], [21.7, 1.3, -0.88, 0.97], [22.8, 1.27, -0.64, 0.77], [23.9, 1.21, -0.4, 0.6], [25, 1.1, -0.14, 0.42], [26.1, 0.9, 0.12, 0.22], [26.7, 0.75, 0.28, 0.12]] },
  vitres: [[[1.02, null, 0.04], [1.37, 0.35], [1.58, 0.73], [1.45, null, 0.04]], [[1.43, 0.34], [1.76, 0.31], [1.82, 0.73], [1.63, 0.73]], [[1.845, 0.31], [2.18, 0.38], [2.06, 0.75], [1.9, 0.75]]],
  hublots: [{ de: 6.4, a: 19.1, y: 0.37, l: 0.25, h: 0.36 }],
  portes: [[3.05, 4.3, -0.9, 0.93], [19.6, 20.35, -0.85, 0.95], [5.45, 5.95, -0.15, 0.8, 1]],
  aile: { y: 1.55, diedre: 0.2, flexion: 0.3, emp: 0,
    plan: [[0.6, 11.28, 13.87, 0.17], [4.9, 11.32, 13.87, 0.17], [8.5, 11.6, 13.68, 0.15], [12.9, 11.95, 13.45, 0.13], [13.5, 12.45, 13.4, 0.07]],
    carenage: { y: 1.3, s: 12.7, l: 1.02, h: 0.52, long: 3.1 } },
  turboprops: [{ x: 4.05, avant: 1.92, l: 5.6, lg: 0.98, ht: 1.2, dy: -0.26, helice: 3.93, pales: 6 }],
  derive: { plan: [[1.0, 21.4, 25.8], [2.8, 23.0, 26.4], [5.1, 24.75, 27.0, 0.1], [5.35, 25, 27.0, 0.08]], arete: [[1.22, 17.9, 24], [1.38, 18.9, 24], [2.0, 21.85, 24], [2.8, 23.2, 24]] },
  empennage: { y: 5.25, diedre: 0, plan: [[0.15, 24.9, 26.95], [3.3, 25.9, 26.85], [3.65, 26.3, 26.8, 0.06]] },
  extra: [(m) => m.symetrique(ellipsoide('fuselage', [1.25, -1.12, 12.9], [0.72, 0.6, 2.7]))],
  antennes: [[4.2, 1, 0.26], [16.2, 1, 0.26]],
  train: { sol: -2.02, jambes: [{ x: 0, s: 1.7, haut: -1.0, roue: 0.23, ecart: 0.28 }, { x: 1.75, s: 12.8, haut: -1.1, roue: 0.42, ecart: 0.45 }] },
};
const AT45 = allonge(AT76, { sa: 8, av: -2.4, sb: 15.5, ar: -2.1, ref: { long: 22.67, env: 24.57 } });
AT45.extra = [(m) => m.symetrique(ellipsoide('fuselage', [1.25, -1.12, 10.5], [0.72, 0.6, 2.5]))];
AT45.aile.carenage = { y: 1.3, s: 10.3, l: 1.02, h: 0.52, long: 3.1 };
AT45.aile.plan = [[0.6, 8.88, 11.47, 0.17], [4.9, 8.92, 11.47, 0.17], [8.5, 9.25, 11.25, 0.15], [11.8, 9.55, 11.05, 0.13], [12.3, 10, 11, 0.07]];
const DH8D = {
  ref: { long: 32.83, env: 28.42 }, centre: { s: 15.6, y: 0.1 },
  fuselage: { coupes: [[0, -0.84, -0.99, 0.08], [0.25, -0.52, -1.15, 0.34], [0.5, -0.29, -1.2, 0.5], [1, 0.01, -1.27, 0.74], [1.5, 0.26, -1.29, 0.92], [2, 0.61, -1.3, 1.07], [2.5, 1.01, -1.3, 1.18], [3, 1.24, -1.32, 1.26], [4, 1.34, -1.34, 1.33], [5, 1.34, -1.34, 1.35], [22.5, 1.345, -1.345, 1.345], [24.5, 1.345, -1.2, 1.28], [26.5, 1.33, -0.86, 1.06], [28.5, 1.25, -0.42, 0.74], [30.3, 1.08, 0.05, 0.4], [31.4, 0.9, 0.38, 0.16]] },
  vitres: [[[1.83, null, 0.05], [2.7, 0.48], [3.08, 0.88], [2.3, null, 0.05]], [[2.84, 0.5], [4.13, 0.54], [4.04, 0.9], [3.8, 0.94], [3.21, 0.91]]],
  hublots: [{ de: 6.3, a: 25.4, y: 0.36, l: 0.26, h: 0.36, pas: 0.6 }],
  portes: [[5.2, 5.95, -0.8, 0.95], [25.7, 26.4, -0.6, 0.98], [23.8, 24.8, -0.65, 0.8, 1]],
  aile: { y: 1.5, diedre: 0.2, flexion: 0.4, emp: 0,
    plan: [[0.6, 14.0, 17.0, 0.17], [4.4, 14.05, 16.95, 0.17], [9, 14.5, 16.8, 0.15], [13.7, 15.0, 16.35, 0.13], [14.2, 15.5, 16.3, 0.07]],
    carenage: { y: 1.3, s: 15.6, l: 1.05, h: 0.5, long: 3.4 } },
  turboprops: [{ x: 4.4, avant: 2.6, l: 8.6, lg: 1.05, ht: 1.5, dy: -0.42, helice: 4.11, pales: 6 }],
  derive: { plan: [[1.0, 24.8, 30.6], [2.6, 26.6, 31.1], [4.9, 29.2, 32.0, 0.1], [5.1, 29.5, 32.0, 0.08]], arete: [[1.25, 20.5, 28], [1.45, 22.4, 28], [2.1, 25.6, 28], [2.8, 26.9, 28]] },
  empennage: { y: 5.0, diedre: 0, plan: [[0.15, 29.4, 32.1], [4.3, 30.9, 32.4], [4.64, 31.3, 32.4, 0.06]] },
  antennes: [[6, 1, 0.26], [20, 1, 0.26]],
  train: { sol: -2.3, jambes: [{ x: 0, s: 2.2, haut: -1.0, roue: 0.27, ecart: 0.32 }, { x: 4.4, s: 16.6, haut: 0.4, roue: 0.44, ecart: 0.5 }] },
};

const LIGNES = {
  narrow: A320, a319: A319, a321: A321, a19n: neo(A319), a20n: neo(A320), a21n: neo(A321),
  b733: B733, b737: B737, b738: B738, b739: B739, b37m: max(B737), b38m: max(B738), b39m: max(B739),
  b752: B752, b763: B763, wide: A333, a332: A332, a339: A339, quad4: A343, a346: A346, a350: A359, a35k: A35K,
  b777: B77W, b772: B772, b77l: B77L, b788: B788, b789: B789, b78x: B78X, b747: B744, b748: B748, jumbo4: A388, tri: MD11, md80: MD80,
  e170: E170, e190: E190, e295: E295, a220: A223, a221: A221, rearjet: CRJ9, crj2: CRJ2, e145: E145, turboprop: AT76, at45: AT45, dh8d: DH8D,
};

// Plan de peinture d'un avion fait d'une « coque » : mêmes informations que pour les avions de ligne
function planDe(C, { cock, der, ail, mot, hub, por }) {
  const r2 = (v) => Math.round(v * 100) / 100, L = C[C.length - 1].s, lu = lisse(C, 8), prof = [];
  for (let i = 0; i <= 36; i++) { const q = coupe(C, (i / 36) * L, lu); prof.push([r2(q.s), r2(q.y + q.h), r2(q.y - q.hb)]); }
  return { L: r2(L), prof, hub: hub || [], por: por || [], cock, der: der.map((q) => [r2(q.y), r2(q.s), r2(q.s + q.c)]), ail: ail.map((q) => [r2(q.x), r2(q.s), r2(q.s + q.c)]), ...(mot ? { mot } : {}) };
}
// Tuyère d'un avion de chasse
function tuyere(m, x, y, s, r, l = 0.9) {
  m.ajoute(revolution('echappement', [[0, r], [l * 0.5, r * 0.94], [l, r * 0.78], [l, r * 0.72], [l * 0.3, r * 0.6]], [x, y, s], 24, { debut: false, fin: false }));
  m.ajoute(disqueArriere('sombre', r * 0.74, [x, y, s + l * 0.55], 22));
}
// Pièce tournée autour de l'axe avant-arrière (roule en degrés : le haut part vers +x), puis déplacée
const pose = (piece, { x = 0, y = 0, roule = 0 } = {}) => { const a = roule * RAD, c = Math.cos(a), si = Math.sin(a); return new Maille().ajoute(piece, ([px, py, pz]) => [px * c + py * si + x, -px * si + py * c + y, pz]); };
// Corps à facettes (avions furtifs) : chaque rang donne un demi-contour de points [x, y, s], du dessus au dessous,
// toujours avec le même nombre de points. « plis » : rangs des points où passe une arête, le reste est arrondi.
// « vifs » : arêtes qui restent nettes même quand l'angle est faible (le point y est doublé, à 1 mm).
function nappe(mat, rangs, { plis = [], vifs = [], pas = 5, entre = 4, debut = true, fin = true } = {}) {
  const K = rangs[0].length, T = rangs.map((r) => r.reduce((t, p) => t + p[2], 0) / K), coins = [0, ...plis, K - 1];
  const F = Array.from({ length: K }, (_, j) => [0, 1, 2].map((d) => courbe(rangs.map((r, i) => [T[i], r[j][d]]))));
  const ligne = (t) => {
    const p = F.map((f) => f.map((g) => g(t))), out = [];
    const miroir = ([x, y, s]) => [-x, y, s], oppose = (a, b) => a.map((v, d) => 2 * v - b[d]);
    for (let c = 0; c + 1 < coins.length; c++) {
      const A = coins[c], B = coins[c + 1], q = p.slice(A, B + 1);
      if (vifs.includes(A)) { out.push(p[A]); const d = norme(sub(p[A + 1], p[A])); q[0] = p[A].map((v, k) => v + d[k] * 0.0012); }
      const Q = [A === 0 ? miroir(q[1]) : oppose(q[0], q[1]), ...q, B === K - 1 ? miroir(q[q.length - 2]) : oppose(q[q.length - 1], q[q.length - 2])];
      for (let i = 1; i + 2 < Q.length; i++) {
        // Catmull-Rom centripète : pas de boucle ni de bosse quand les points sont inégalement espacés
        const L = [0, 1, 2].map((k) => Math.max(1e-4, Math.hypot(...sub(Q[i + k], Q[i + k - 1])) ** 0.5));
        const m1 = [0, 1, 2].map((d) => L[1] * ((Q[i][d] - Q[i - 1][d]) / L[0] - (Q[i + 1][d] - Q[i - 1][d]) / (L[0] + L[1]) + (Q[i + 1][d] - Q[i][d]) / L[1]));
        const m2 = [0, 1, 2].map((d) => L[1] * ((Q[i + 1][d] - Q[i][d]) / L[1] - (Q[i + 2][d] - Q[i][d]) / (L[1] + L[2]) + (Q[i + 2][d] - Q[i + 1][d]) / L[2]));
        for (let k = 0; k < entre; k++) { const u = k / entre, u2 = u * u, u3 = u2 * u; out.push([0, 1, 2].map((d) => (2 * u3 - 3 * u2 + 1) * Q[i][d] + (u3 - 2 * u2 + u) * m1[d] + (3 * u2 - 2 * u3) * Q[i + 1][d] + (u3 - u2) * m2[d])); }
      }
    }
    out.push(p[K - 1]);
    const g = out.map(([x, y, s]) => [Math.max(0, x), y, -s]);
    return [...g, ...g.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z])];
  };
  const anneaux = [];
  for (let i = 0; i + 1 < T.length; i++) for (let k = 0; k < pas; k++) anneaux.push(ligne(lerp(T[i], T[i + 1], k / pas)));
  anneaux.push(ligne(T[T.length - 1]));
  return tube(mat, anneaux, { debut, fin });
}
// Arceau de verrière : bande peinte posée sur la bulle à la distance s (moitié haute, d'un bord à l'autre). penche : recul du pied, en mètres
function arceau(m, V, s, { large = 0.07, ep = 0.018, mat = 'fuselage', penche = 0 } = {}) {
  const L = lisse(V, 8), bord = (s0, d) => Array.from({ length: 19 }, (_, j) => { const a = (-90 + j * 10) * RAD, q = coupe(V, s0 + penche * (1 - Math.cos(a)), L), p = contour(q, a), c = [q.x || 0, q.y, -q.s], n = norme([p[0] - c[0], (p[1] - c[1]) * (q.l / Math.max(q.h, 0.05)), 0]); return [p[0] + n[0] * d, p[1] + n[1] * d, p[2]]; });
  const a = s - large / 2, b = s + large / 2;
  m.ajoute(tube(mat, [bord(a, ep * 0.3), bord(a, ep), bord(b, ep), bord(b, ep * 0.3)], { debut: false, fin: false, ferme: false }));
}
// Verrière : une bulle de verre et ses montants
const verriere = (m, V) => m.ajoute(coque('verre', V, { n: 26, pas: 5 }));

// Boeing 707 militaires : ravitailleur KC-135 (perche), avion radar E-3 (grand disque), E-6
const b707 = ({ perche, ...plus } = {}) => avion({
  ref: { long: 41.5, env: 39.9 }, centre: { s: 19.6, y: 0 },
  fuselage: { coupes: [[0, -0.9, -1.1, 0.1], [0.3, -0.5, -1.45, 0.4], [0.7, -0.25, -1.65, 0.65], [1.3, 0.05, -1.85, 0.92], [1.9, 0.35, -1.98, 1.12], [2.4, 0.85, -2.05, 1.27], [2.9, 1.3, -2.1, 1.4], [3.6, 1.7, -2.12, 1.55], [5, 2, -2.12, 1.74], [7, 2.12, -2.12, 1.83], [25.5, 2.12, -2.12, 1.83], [28.5, 2.12, -1.8, 1.76], [32, 2.1, -1, 1.4], [35.5, 1.95, 0, 0.95], [38.3, 1.7, 0.75, 0.5], [39.5, 1.45, 1, 0.22]] },
  vitres: [[[1.98, null], [2.15, 0.42], [2.66, 0.95], [2.5, null]], [[2.24, 0.4], [2.8, 0.34], [2.98, 0.92], [2.74, 0.98]], [[2.88, 0.34], [3.4, 0.42], [3.35, 0.84], [3.06, 0.92]]],
  portes: [[4.5, 5.3, -0.6, 1.2]],
  aile: { y: -1.1, diedre: 6.6, flexion: 0.4, emp: 0.5, plan: [[1.8, 12.2, 21.4, 0.14, 2], [8, 16.7, 22.5, 0.12, 0.6], [14, 21, 25.1, 0.105, 0], [19.6, 25, 27.9, 0.1, -1], [19.95, 25.7, 27.9, 0.06, -1]], rails: [[5], [10.6], [15.4]], carenage: { de: 10.6, a: 24.2, l: 1.86, h: 0.8, y: -1.42 } },
  reacteurs: [{ x: 8.2, s: 13.2, y: -1.75, d: 2.1, l: 4.4, capot: 0.7, pales: 30 }, { x: 14.3, s: 17.9, y: -0.95, d: 2.1, l: 4.4, capot: 0.7, pales: 30 }],
  derive: { plan: [[1.7, 29.8, 37.6], [8.4, 35.4, 39.3, 0.09], [8.75, 35.95, 39.3, 0.05]], arete: [[1.85, 27.5, 33], [2.4, 30.2, 33]] },
  empennage: { y: 0.9, diedre: 7, plan: [[0.7, 33.5, 38.1], [6.1, 37.9, 40.2], [6.4, 38.3, 40.3, 0.06]] },
  antennes: [[8, 1], [17, 1], [9, -1, 0.26]],
  extra: [(m) => {
    if (perche) { // perche de ravitaillement, sous la queue, et ses deux petites ailes
      m.ajoute(cylindre('carene', [0, -1.55, -30.6], [0, 0.12, -38.6], 0.2, 14, 0.13));
      m.symetrique(aile('carene', [{ x: 0.08, y: 0, s: 37.3, c: 0.9, e: 0.12, d: 38 }, { x: 1.0, y: 0.72, s: 37.7, c: 0.6, e: 0.1, d: 38 }], { cambre: 0 }));
    }
  }],
  train: { sol: -3.75, trappes: 'carene', jambes: [{ x: 0, s: 5.2, haut: -1.8, roue: 0.45, ecart: 0.55 }, { x: 3.3, s: 19.15, haut: -1.2, roue: 0.58, ecart: 0.95, essieux: 2 }] },
  ...plus,
});
// Boeing 707-320 et E-3 : fuselage rallongé et grande aile, relevés sur le plan trois vues de l'E-3 (Wikimedia Commons)
const long707 = (radar) => b707({
  ref: { long: 46.6, env: 44.4 }, centre: { s: 22, y: 0 },
  fuselage: { coupes: [[0, -0.9, -1.1, 0.1], [0.3, -0.5, -1.45, 0.4], [0.7, -0.25, -1.65, 0.65], [1.3, 0.05, -1.85, 0.92], [1.9, 0.35, -1.98, 1.12], [2.4, 0.85, -2.05, 1.27], [2.9, 1.3, -2.1, 1.4], [3.6, 1.7, -2.12, 1.55], [5, 2, -2.12, 1.74], [7, 2.12, -2.12, 1.83], [29, 2.12, -2.12, 1.83], [33, 2.12, -1.75, 1.76], [36.9, 2.1, -0.95, 1.4], [40.4, 1.95, 0, 0.95], [43.2, 1.7, 0.75, 0.5], [44.4, 1.45, 1, 0.22]] },
  aile: { y: -1.1, diedre: 6.6, flexion: 0.4, emp: 0.5, plan: [[1.8, 14.8, 25.3, 0.14, 2], [8.5, 20.2, 26.8, 0.12, 0.6], [15, 25.3, 29.9, 0.105, 0], [21.6, 30.6, 33.3, 0.1, -1], [22.15, 31.5, 33.4, 0.06, -1]], rails: [[5.4], [11.6], [17]], carenage: { de: 13.2, a: 28.5, l: 1.86, h: 0.8, y: -1.42 } },
  reacteurs: [{ x: 9.7, s: 16.2, y: -1.6, d: 1.95, l: 4.6, capot: 0.58, pales: 30 }, { x: 15.35, s: 21, y: -0.75, d: 1.95, l: 4.6, capot: 0.58, pales: 30 }],
  derive: { plan: [[1.7, 37.3, 43.5], [8.7, 42.3, 45.2, 0.09], [9.1, 42.9, 45.3, 0.05]], arete: [[1.7, 33.6, 39], [2.2, 36.2, 39], [3.3, 38.6, 39.4]] },
  empennage: { y: 0.9, diedre: 7, plan: [[0.7, 39.2, 43.6], [6.8, 44.1, 46.5], [7.2, 44.6, 46.6, 0.06]] },
  hublots: radar ? [] : [{ de: 6.2, a: 36.4, y: 0.5, pas: 0.51 }],
  extra: radar ? [(m) => { // disque radar de 9 m posé sur deux bras
    const s0 = 29.8, N = 64, ep = (r) => 0.9 * Math.sqrt(Math.max(0, 1 - (r / 4.57) ** 2)), D = Array.from({ length: 19 }, (_, i) => { const a = lerp(-88, 88, i / 18) * RAD; return [6.38 + 0.9 * Math.sin(a), 4.57 * Math.cos(a)]; }); // ellipse
    for (const x of [0.75, -0.75]) m.ajoute(tube('carene', [[1.8, x * 1.25], [5.75, x * 0.55]].map(([y, X]) => [[0, 0], [0.1, 0.8], [0.4, 1], [0.8, 0.5], [1, 0], [0.8, -0.5], [0.4, -1], [0.1, -0.8]].map(([u, w]) => [X + w * 0.16, y, -(s0 - 1.2 + u * 2.4)]))));
    m.ajoute(tube('noir', D.map(([y, r]) => Array.from({ length: N }, (_, j) => { const a = (j / N) * 2 * Math.PI; return [Math.sin(a) * r, y, -s0 + Math.cos(a) * r]; }))));
    // Bande claire qui traverse le disque : elle en suit l'épaisseur
    m.ajoute(tube('blanc', Array.from({ length: 25 }, (_, i) => 4.6 * Math.sin(lerp(-90, 90, i / 24) * RAD)).map((X) => { const h = ep(Math.hypot(X, 0.2)) + 0.025; return [[6.38 - h, -0.45], [6.38 + h, -0.45], [6.38 + h, 0.45], [6.38 - h, 0.45]].map(([y, z]) => [X, y, -s0 + z]); })));
  }] : [],
  train: { sol: -3.75, trappes: 'carene', jambes: [{ x: 0, s: 5.2, haut: -1.8, roue: 0.45, ecart: 0.55 }, { x: 3.3, s: 23.4, haut: -1.2, roue: 0.58, ecart: 0.95, essieux: 2 }] },
});


// ---------------------------------------------------------------------
// Jets d'affaires : un nez et une queue aux proportions mesurées sur le Challenger 350, mis à l'échelle.
// L = longueur, R = rayon de la cabine, kn et kq = allongement du nez et de la queue
// ---------------------------------------------------------------------
// nez : sections du nez en mètres, mesurées sur des photos ; sans lui, un nez type mis à l'échelle du fuselage
function jet({ L, R, kn = 1, kq = 1, nez: mesure, ...o }) {
  const k = R / 1.12, a = k * kn, q = k * kq, z = L - 7 * q;
  const nez = [[0, -0.42, -0.52, 0.06], [0.25, -0.24, -0.66, 0.24], [0.5, -0.13, -0.74, 0.38], [1, 0.05, -0.86, 0.6], [1.5, 0.2, -0.95, 0.76], [1.9, 0.32, -1, 0.86], [2.3, 0.6, -1.04, 0.94], [2.7, 0.85, -1.07, 1], [3.1, 1, -1.1, 1.05], [3.6, 1.08, -1.12, 1.09], [4.4, 1.12, -1.12, 1.12]];
  const queue = [[0, 1.12, -1.12, 1.12], [1.6, 1.12, -1, 1.06], [3, 1.1, -0.76, 0.93], [4.4, 1.04, -0.42, 0.72], [5.7, 0.92, -0.05, 0.46], [6.6, 0.76, 0.24, 0.24], [7, 0.64, 0.36, 0.12]];
  const v = (l) => l.map((c) => c.map(([s, y]) => [s * a, y === null ? null : y * k]));
  return avion({
    immMoteur: true,
    fuselage: { coupes: [...(mesure || nez.map(([s, h, b, l]) => [s * a, h * k, b * k, l * k])), ...queue.map(([s, h, b, l]) => [z + s * q, h * k, b * k, l * k])] },
    vitres: v([[[1.95, null], [2.1, 0.28], [2.72, 0.72], [2.6, null]], [[2.18, 0.26], [2.85, 0.2], [3, 0.66], [2.8, 0.72]], [[2.94, 0.2], [3.34, 0.26], [3.27, 0.58], [3.08, 0.65]]]),
    ...o,
  });
}
// Falcon de Dassault : empennage au milieu de la dérive, pointé vers le bas. trois = moteur central dans la queue
// Falcon à trois réacteurs (référence : Falcon 7X, mesuré sur photos)
const falcon = () => jet({
  nez: [[0, -0.29, -0.4, 0.066], [0.28, -0.03, -0.6, 0.27], [0.55, 0.13, -0.72, 0.42], [1.11, 0.38, -0.89, 0.66], [1.66, 0.59, -1, 0.84], [2.1, 0.82, -1.06, 0.95], [2.55, 1.08, -1.11, 1.04], [3, 1.18, -1.16, 1.11], [3.43, 1.22, -1.2, 1.16], [3.99, 1.235, -1.23, 1.21], [4.87, 1.24, -1.24, 1.24]],
  vitres: [[[1.45, null, 0.05], [2.45, 0.51], [2.68, 0.9], [2.22, null, 0.05]], [[2.55, 0.5], [3.33, 0.44], [3.18, 0.83], [2.78, 0.88]]],
  L: 22.6, R: 1.24, kn: 1.0, kq: 0.95, ref: { long: 23.4, env: 26.2 }, centre: { s: 12.6, y: -0.15 },
  hublots: [{ de: 6.5, a: 13.9, y: 0.34, pas: 0.56, l: 0.3, h: 0.42 }], portes: [[4.3, 5.15, -0.85, 1.0]],
  aile: { y: -0.92, diedre: 3, emp: 0.45, sections: voilure(8.4, 33, [[1.05, 6.4, 0.125, 2], [4.2, 3.6, 0.11, 0.6], [8, 2.3, 0.1, 0], [11.9, 1.3, 0.1, -1]]), rails: [[2.9, 2, 0.24], [5.4, 1.7, 0.22], [8, 1.4, 0.2]],
    ailette: { haut: 1.45, angle: 74, rayon: 0.5, bout: 0.32, fleche: 0.95 }, carenage: { y: -0.95, de: 6.8, a: 17.2, l: 1.36, h: 0.6 } },
  arriere: [{ x: 2.0, y: 0.5, s: 14.9, d: 1.25, l: 3.5 }],
  derive: { sections: [{ y: 1.2, s: 17.2, c: 4.4, e: 0.1 }, { y: 1.9, s: 18.3, c: 3.6, e: 0.1 }, { y: 4.35, s: 20.35, c: 2.0, e: 0.1 }], arete: [{ y: 1.5, s: 16.6, c: 3 }, { y: 2.1, s: 18.5, c: 1.6 }] },
  empennage: stab(2.3, 19.3, 36, [[0.15, 2.4], [3.9, 1.0], [4.05, 0.75, 0.05]], -8),
  extra: [(m) => { // prise d'air centrale au pied de la dérive, tuyère au bout de la queue
    m.ajoute(coque('fuselage', [{ s: 15.5, l: 0.5, h: 0.46, y: 1.5 }, { s: 15.8, l: 0.56, h: 0.52, y: 1.5 }, { s: 17.6, l: 0.56, h: 0.52, y: 1.42 }, { s: 19.8, l: 0.56, h: 0.52, y: 1.05 }, { s: 22, l: 0.52, h: 0.5, y: 0.72 }, { s: 23.1, l: 0.42, h: 0.42, y: 0.68 }], { n: 30 }));
    m.ajoute(conduit('metal', [[-0.02, 0.47], [0.02, 0.43]], [0, 1.5, 15.5], 26)).ajoute(disqueAvant('sombre', 0.42, [0, 1.5, 15.48], 26));
    m.ajoute(disqueArriere('sombre', 0.34, [0, 0.68, 23.12], 24));
    m.ajoute(bulbeDe(20.0, 22.75, 4.2, 4.68, 0.15));
  }], antennes: [[7.6, 1, 0.3], [5.4, -1, 0.24]],
  train: { sol: -2.1, jambes: [{ x: 0, s: 3.1, haut: -0.9, roue: 0.24, ecart: 0.3 }, { x: 2.0, s: 13.4, haut: -0.8, roue: 0.36, ecart: 0.44 }] },
});

// ---------------------------------------------------------------------
// Hélicoptères : outils
// ---------------------------------------------------------------------
// Relevé d'un plan : k = pixels par mètre ; nez, axe = pixels du bout du nez et de la hauteur zéro ;
// pente = pixels de descente par pixel vers l'arrière, quand l'appareil est dessiné penché.
function releve(k, nez, axe, pente = 0) {
  const S = (x) => (x - nez) / k, Y = (y, x = nez) => (axe + (x - nez) * pente - y) / k;
  return {
    S, Y, m: (d) => d / k,
    // rangs de section : [x, demi-largeur en mètres, haut, bas, rondeur, hauteur du plus large, décalage de côté en mètres]
    C: (rangs) => rangs.map(([x, l, h, b, e = 2, g, X]) => {
      const c = g ?? (h + b) / 2;
      return { s: S(x), l, y: Y(c, x), h: Math.max(0.01, (c - h) / k), hb: Math.max(0.01, (b - c) / k), e, ...(X ? { x: X } : {}) };
    }),
    v: (points) => points.map((p) => (Array.isArray(p) ? [S(p[0]), Y(p[1], p[0])] : { ...p, s: S(p.s) })),
  };
}
// ---------------------------------------------------------------------
// Petits avions : relevés sur plans ou photos de profil
// ---------------------------------------------------------------------
// rel = releve(…), miroir = nez à droite sur l'image. corps : rangs [x, demi-largeur, haut, bas, rondeur, hauteur du plus large].
// vitres, portes : contours en pixels, [x, y] de profil ou { s: x, x: écart à l'axe en mètres } sur le dessus.
// ailes, stab : [envergure, hauteur, distance au nez, corde, épaisseur] ; derive : [hauteur, distance, corde, épaisseur].
function petit(o) {
  const m = new Maille(), P = o.rel, X = (x) => (o.miroir ? 2 * o.nez - x : x);
  const C = P ? P.C(o.corps.map(([x, ...r]) => [X(x), ...r])) : coupes(o.corps);
  const v = (l) => (P ? P.v(l.map((q) => (Array.isArray(q) ? [X(q[0]), q[1]] : { ...q, s: X(q.s) }))) : l);
  m.ajoute(coque('fuselage', C, { n: 38, pas: 5 }));
  for (const g of o.vitres) { const [l, r] = Array.isArray(g[0]) && g[0].length !== 2 ? [g[0], g[1]] : [g, 0.05]; m.symetrique(vitrage(C, v(l), { rond: r, joint: 0.016, dec: 0.01 })); }
  for (const [l, cote = 0] of o.portes || []) { const t = trait(C, v(l), { rond: 0.1, large: 0.012 }); if (cote > 0) m.ajoute(t); else if (cote < 0) m.ajoute(droite(t)); else m.symetrique(t); }
  // Ailes et empennage
  const pan = (l) => l.map(([x, y, s, c, e = 0.12]) => ({ x, y, s, c, e })), dieu = (w) => w.map((q, i) => { const a = w[Math.max(0, i - 1)], b = w[Math.min(w.length - 1, i + 1)]; return { ...q, d: Math.atan2(b.y - a.y, b.x - a.x) / RAD }; });
  const W = dieu(pan(o.ailes)), T = dieu(pan(o.stab)), D = o.derive.map(([y, s, c, e = 0.1]) => ({ y, s, c, e }));
  m.symetrique(aile('aile', W[0].x ? [{ ...W[0], x: 0 }, ...W] : W, { n: 15 }));
  if (o.ailette) m.symetrique(aile('ailette', [W[W.length - 1], ...ailette(W[W.length - 1], o.ailette)], { n: 10, cambre: 0 }));
  m.symetrique(aile('stab', T[0].x ? [{ ...T[0], x: 0 }, ...T] : T, { n: 12, cambre: 0 }));
  m.ajoute(derive('derive', D, { n: 14 }));
  if (o.arete) m.ajoute(derive('derive', [[coupe(C, Math.min(C[C.length - 1].s, o.arete[0][1] + o.arete[0][2]), lisse(C, 8)).y, ...o.arete[0].slice(1)], ...o.arete].map(([y, s, c, e = 0.045]) => ({ y, s, c, e })))); // premier rang enfoncé dans le fuselage : aucun jour
  if (o.hauban) m.symetrique(aile('aile', o.hauban.map(([x, y, s, c = 0.15]) => ({ x, y, s, c, e: 0.3, d: 40 })), { cambre: 0 }));
  // Hélices et nacelles
  const pieces = [], pose = (h, x, y, s) => pieces.push({ nom: 'helice', pos: [x, y, -s], maille: helice({ cone: 0.13, largeur: 0.085, ...h }), sens: 1, r: h.d / 2 });
  const bouches = (x, y, s, [dx, dy, l, h]) => { for (const c of [1, -1]) m.ajoute(ellipsoide('sombre', [x + c * dx, y + dy, s], [l, h, 0.05], { n: 16, p: 6 })); };
  if (o.helice) { const { s, y = 0, bouche, sb, ...h } = o.helice; pose(h, 0, y, s); if (bouche) bouches(0, y, sb ?? C[0].s + 0.03, bouche); }
  for (const n of o.nacelles || []) {
    m.symetrique(coque('fuselage', coupes(n.rangs).map((q) => ({ ...q, x: n.x })), { n: 28, pas: 5 }));
    const { s, y = 0, bouche, sb, ...h } = n.helice;
    for (const c of [1, -1]) { pose(h, c * n.x, y, s); if (bouche) bouches(c * n.x, y, sb ?? n.rangs[0][0] + 0.03, bouche); }
  }
  // Train : jambes, puis carénages de roues en goutte d'eau
  pieces.push(train(o.train));
  if (o.train.fixe) for (const j of o.train.jambes) {
    const y = o.train.sol + j.roue, L = j.roue * (o.bottes || 5);
    if (o.bottes) { const b = coque('fuselage', [[0, 0.04, 0.05], [0.05, 0.4, 0.42], [0.16, 0.78, 0.78], [0.34, 1, 1], [0.52, 0.94, 0.92], [0.75, 0.55, 0.56], [1, 0.05, 0.1]].map(([u, l, h]) => ({ s: j.s + (u - 0.4) * L, x: j.x, l: 0.125 * l, h: j.roue * 0.98 * h, hb: j.roue * 0.62 * h, y: y + j.roue * 0.2, e: 2.2 })), { n: 20 }); if (j.x) m.symetrique(b); else m.ajoute(b); }
    if (o.lames && j.x) m.symetrique(aile('fuselage', [{ x: o.lames[0], y: o.lames[1], s: j.s - 0.16 + (o.lames[2] || 0), c: 0.34, e: 0.2, d: -50 }, { x: j.x - 0.06, y: y + 0.08, s: j.s - 0.07, c: 0.16, e: 0.28, d: -50 }], { cambre: 0 }));
  }
  for (const f of o.extra || []) f(m, pieces, C);
  const b = W[W.length - 1], L = C[C.length - 1], d = D[D.length - 1], cock = Math.max(...v(Array.isArray(o.vitres[0][0]) && o.vitres[0][0].length !== 2 ? o.vitres[0][0] : o.vitres[0]).map((q) => (Array.isArray(q) ? q[0] : q.s)));
  const toit = coupe(C, cock + 1.1, lisse(C, 8));
  if (o.antenne !== false) m.ajoute(cylindre('blanc', [0, toit.y + toit.h - 0.03, -toit.s], [0, toit.y + toit.h + 0.27, -(toit.s + 0.22)], 0.014, 6));
  pieces.push(...feux({ x: b.x, y: b.y, s: b.s + b.c * 0.3 }, [0, L.y, Math.max(L.s, d.s + d.c) + 0.03], [d.y + 0.06, d.s + d.c * 0.5], [Math.min(...C.map((q) => q.y - q.hb)) - 0.06, W[0].s + 1]));
  return { maille: m, pieces, centre: o.centre, sol: o.train.sol, ref: o.ref, plan: { ...planDe(C, { cock, der: D, ail: W, hub: o.hub, por: o.por }), fin: Math.round(Math.max(...o.vitres.flat(2).map((q) => (typeof q === 'object' && !Array.isArray(q) ? v([q])[0].s : 0)), ...o.vitres.flatMap((g) => (Array.isArray(g[0]) && g[0].length !== 2 ? g[0] : g)).filter(Array.isArray).map((q) => v([q])[0][0])) * 100) / 100 } }; // fin : bout de la dernière vitre
}
const c0 = (s, x = 0.028) => ({ s, x }); // point près de l'axe, en haut : bord d'un pare-brise coupé en deux par un montant (x = 0.001 : d'un seul tenant)
// Jet d'affaires relevé sur un plan ou une photo de profil.
// rel = releve(…) ; miroir : le nez est à droite sur l'image ; corps : rangs [x, haut, bas, demi-largeur en mètres] ;
// glaces : vitres du cockpit, points [x, y] ou [x, null, écart en mètres] sur l'axe ; bulbe : carénage en haut de la dérive.
function affaires({ rel, nez, miroir, corps, glaces, bulbe, extra = [], ...o }) {
  const X = (x) => (miroir ? 2 * nez - x : x), S = (x) => rel.S(X(x)), Y = (y, x) => rel.Y(y, X(x));
  const val = (v) => (typeof v === 'function' ? v(S, Y) : v);
  return avion({
    immMoteur: true,
    fuselage: { coupes: corps.map(([x, h, b, l]) => [S(x), Y(h, x), Y(b, x), l]) },
    vitres: glaces.map((c) => c.map(([x, y, e]) => (y === null ? [S(x), null, e ?? 0.04] : [S(x), Y(y, x)]))),
    ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])),
    extra: [...(bulbe ? [(m) => m.ajoute(bulbeDe(...bulbe))] : []), ...extra],
  });
}
// Carénage en goutte d'eau, en haut d'une dérive : de, a (distance au nez), dessous, dessus, demi-largeur
const bulbeDe = (de, a, bas, haut, l) => coque('derive', [[0, 0.06, 0.5], [0.03, 0.42, 0.52], [0.09, 0.75, 0.53], [0.2, 0.97, 0.53], [0.38, 1, 0.52], [0.6, 0.85, 0.5], [0.82, 0.5, 0.5], [1, 0.06, 0.5]].map(([u, k, c]) => ({ s: lerp(de, a, u), l: l * k, y: lerp(bas, haut, c), h: ((haut - bas) / 2) * k })), { n: 20 });
// Angle, sur la section q, du point de la peau à la hauteur y, ou à la distance x de l'axe (dessus)
const angleY = (q, y) => { const d = y - q.y, h = d > 0 ? q.h : q.hb; return Math.acos(Math.sign(d) * Math.min(1, Math.abs(d) / h) ** (q.e / 2)); };
const angleX = (q, x) => Math.sign(x) * Math.asin(Math.min(1, Math.abs(x - (q.x || 0)) / q.l) ** (q.e / 2));
// Contour fermé posé sur une coque. Un point = [s, hauteur] (vu de côté), { s, x } (vu de dessus), { s, b } (vu de dessous) ou { s, a } (angle)
function contourSur(C, P, rond) {
  const L = lisse(C, 8), q = (s) => coupe(C, s, L), n = P.length;
  const S = (p) => (Array.isArray(p) ? p[0] : p.s), cle = (p) => (Array.isArray(p) ? 'y' : Object.keys(p).find((k) => k !== 's'));
  const A = (p) => (Array.isArray(p) ? angleY(q(p[0]), p[1]) : p.x !== undefined ? angleX(q(p.s), p.x) : p.b !== undefined ? Math.PI - angleX(q(p.s), p.b) : p.a * RAD);
  const rm = P.reduce((t, p) => { const c = q(S(p)); return t + (c.l + (c.h + c.hb) / 2) / 2 / n; }, 0);
  const plan = (p) => [S(p), A(p) * rm], mel = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const bord = (i) => {
    const a = P[(i + n) % n], b = P[(i + n + 1) % n];
    if (cle(a) !== cle(b)) { const u = plan(a), v = plan(b); return (t) => mel(u, v, t); }
    return Array.isArray(a) ? (t) => plan(mel(a, b, t)) : (t) => plan({ s: lerp(a.s, b.s, t), [cle(a)]: lerp(a[cle(a)], b[cle(a)], t) });
  };
  const B = P.map((_, i) => bord(i)), long = B.map((f) => { const a = f(0), b = f(1); return Math.max(0.01, Math.hypot(a[0] - b[0], a[1] - b[1])); });
  const tour = [];
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n, r = P[i].r ?? rond, c = plan(P[i]), t0 = Math.min(0.45, r / long[j]), t1 = Math.min(0.45, r / long[i]), a = B[j](1 - t0), b = B[i](t1), fin = 1 - Math.min(0.45, (P[(i + 1) % n].r ?? rond) / long[i]);
    for (let k = 0; k <= 5; k++) { const t = k / 5; tour.push([0, 1].map((d) => (1 - t) ** 2 * a[d] + 2 * t * (1 - t) * c[d] + t * t * b[d])); }
    const N = Math.max(2, Math.ceil(long[i] / 0.07));
    for (let k = 1; k < N; k++) tour.push(B[i](lerp(t1, fin, k / N)));
  }
  const point = (s, a) => contour(q(s), a);
  const surface = ([s0, v], dec) => {
    const s = Math.max(C[0].s + 0.004, s0), a = v / rm, p = point(s, a), c = q(s);
    let k = norme(cross(sub(point(s, a + 0.02), point(s, a - 0.02)), sub(point(s + 0.02, a), point(Math.max(C[0].s, s - 0.02), a))));
    if (k[0] * (p[0] - (c.x || 0)) + k[1] * (p[1] - c.y) < 0) k = k.map((x) => -x);
    return [p.map((x, i) => x + k[i] * dec), k];
  };
  let aire = 0; tour.forEach((p, i) => { const r = tour[(i + 1) % tour.length]; aire += p[0] * r[1] - r[0] * p[1]; });
  const ecarte = (d) => tour.map((p, i) => {
    const a = tour[(i + tour.length - 2) % tour.length], b = tour[(i + 2) % tour.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, g = (aire > 0 ? 1 : -1) * d / l;
    return [p[0] + (b[1] - a[1]) * g, p[1] - (b[0] - a[0]) * g];
  });
  return { tour, ecarte, surface };
}
function bandes(mat, rangs) { // rangs de points [position, normale] : une nappe orientée vers l'extérieur
  const m = new Maille();
  for (let i = 0; i + 1 < rangs.length; i++) for (let j = 0; j < rangs[i].length; j++) {
    const k = (j + 1) % rangs[i].length, a = rangs[i][j], b = rangs[i + 1][j], c = rangs[i + 1][k], d = rangs[i][k];
    for (const [p, q, r] of [[a, b, c], [a, c, d]]) {
      const g = cross(sub(q[0], p[0]), sub(r[0], p[0]));
      if (Math.hypot(...g) < 1e-9) continue;
      if (dot(g, p[1]) > 0) m.tri(mat, p[0], q[0], r[0]); else m.tri(mat, p[0], r[0], q[0]);
    }
  }
  return m;
}
// Vitre de n'importe quelle forme, avec son joint noir, qui suit la courbure de la coque
function vitrage(C, P, { rond = 0.07, joint = 0.022, dec = 0.012, mat = 'verre' } = {}) {
  const T = contourSur(C, P, rond), c = T.tour.reduce((t, p) => [t[0] + p[0] / T.tour.length, t[1] + p[1] / T.tour.length], [0, 0]);
  const K = Math.max(4, Math.min(14, Math.ceil(Math.max(...T.tour.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) / 0.09)));
  const m = bandes(mat, Array.from({ length: K + 1 }, (_, i) => T.tour.map((p) => T.surface([lerp(c[0], p[0], Math.max(0.001, i / K)), lerp(c[1], p[1], Math.max(0.001, i / K))], dec))));
  if (joint) m.ajoute(bandes('sombre', [T.ecarte(joint), T.ecarte(joint * 0.4), T.ecarte(-0.012)].map((t) => t.map((p) => T.surface(p, dec * 0.6)))));
  return m;
}
// Contour de porte ou de trappe : un trait fin
function trait(C, P, { rond = 0.09, large = 0.012, mat = 'sombre' } = {}) {
  const T = contourSur(C, P, rond);
  return bandes(mat, [T.ecarte(large / 2), T.ecarte(-large / 2)].map((t) => t.map((p) => T.surface(p, 0.004))));
}
// Tube coudé : points [x, y, s], coudes arrondis (patins, haubans, tuyères)
function tuyau(mat, P, r, { n = 12, coude = 0.16, plat = 1, rayons, ferme = true } = {}) {
  const V = P.map(([x, y, s]) => [x, y, -s]), L = [[V[0], 0]];
  for (let i = 1; i + 1 < V.length; i++) {
    const a = V[i - 1], b = V[i], c = V[i + 1], la = Math.hypot(...sub(a, b)), lc = Math.hypot(...sub(c, b)), d = Math.min(coude, la * 0.48, lc * 0.48);
    const p = b.map((v, k) => v + ((a[k] - v) / la) * d), q = b.map((v, k) => v + ((c[k] - v) / lc) * d);
    for (let j = 0; j <= 6; j++) { const t = j / 6; L.push([b.map((v, k) => (1 - t) ** 2 * p[k] + 2 * t * (1 - t) * v + t * t * q[k]), i - 0.5 + t]); }
  }
  L.push([V[V.length - 1], V.length - 1]);
  let u = null;
  return tube(mat, L.map(([p, t], i) => {
    const d = norme(sub(L[Math.min(L.length - 1, i + 1)][0], L[Math.max(0, i - 1)][0]));
    u = norme(cross(d, u ? cross(u, d) : cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)));
    const v = cross(d, u), k = rayons ? lerp(rayons[Math.floor(t)], rayons[Math.min(rayons.length - 1, Math.floor(t) + 1)], t % 1) : r;
    return Array.from({ length: n }, (_, j) => { const a = (j / n) * 2 * Math.PI; return p.map((w, h) => w + (u[h] * Math.cos(a) * plat + v[h] * Math.sin(a)) * k); });
  }), { debut: ferme, fin: ferme });
}
// Rotor : pales longues et étroites au profil d'aile, vrillées et un peu relevées, sur un vrai moyeu. Pièce à part : elle tourne.
//   corde et pied (début de la partie portante) en mètres ; sens = 1 : tourne à gauche vu de dessus
//   bout : 'droit', 'rond' ou 'fleche' ; tete = { type, r, bielle } ; axe 'x' : rotor de queue
function rotorHelico({ d, pales, corde, pied, bout = 'droit', cone = 2.6, vrille = 9, sens = 1, axe = 'y', tete = {}, rouge = false }) {
  const m = new Maille(), R = d / 2, r0 = tete.r || 0.3, pente = Math.tan(cone * RAD), arriere = axe === 'x', M = tete.mat || 'metal';
  const PROFIL = [[0, 0], [0.04, 0.045], [0.16, 0.075], [0.35, 0.08], [0.65, 0.05], [1, 0.004], [0.65, -0.028], [0.35, -0.045], [0.16, -0.045], [0.04, -0.03]];
  const tour = [], pose = (P, a) => { const c = Math.cos(a), s = Math.sin(a); return P.map(([r, w, e]) => [r * s + w * c, e, r * c - w * s]); };
  const sec = (r, c, { ep = 1, w = 0, dy = 0 } = {}) => {
    const t = -vrille * (r / R - 0.75) * RAD * 0.9, y = Math.max(0, r - r0) * pente + dy;
    return PROFIL.map(([u, h]) => { const W = (0.25 - u) * c - w, E = h * c * ep; return [r, (W * Math.cos(t) - E * Math.sin(t)) * sens, y + E * Math.cos(t) + W * Math.sin(t)]; });
  };
  const bouts = { droit: [[1, 1]], rond: [[0.93, 1], [0.965, 0.9, 0.03], [0.988, 0.66, 0.12], [1, 0.3, 0.3]], fleche: [[0.935, 1], [0.945, 1.02], [1, 0.8, 0.62]] }[bout];
  const sections = [[pied, corde * 0.42, { ep: 2 }], [pied + corde * 0.7, corde, { ep: 1.15 }], ...[0.35, 0.55, 0.75].filter((u) => u * R > pied + corde).map((u) => [u * R, corde]), ...bouts.map(([u, k, w = 0]) => [u * R, corde * k, { w: w * corde }])];
  for (let i = 0; i < pales; i++) {
    const a = (i / pales) * 2 * Math.PI + (arriere ? 0.4 : 0.5), T = (mat, L) => m.ajoute(tube(mat, L.map((s) => pose(s, a))));
    if (rouge) { const k = sections.length, u0 = 0.8; T('pale', [...sections.slice(0, k - bouts.length).filter(([r]) => r < u0 * R), [u0 * R, corde]].map((s) => sec(...s))); T('blanc', [[u0 * R, corde], [(u0 + 0.07) * R, corde]].map((s) => sec(...s))); T('pale', [[(u0 + 0.07) * R, corde], ...sections.slice(k - bouts.length)].map((s) => sec(...s))); }
    else T('pale', sections.map((s) => sec(...s)));
    const boite = (r, l, h, dy = 0) => [[r, -l, h], [r, l, h], [r, l, -h], [r, -l, -h]].map(([q, w, e]) => [q, w, e + Math.max(0, q - r0) * pente + dy]);
    const C = (mat, p, q, rr, n = 10) => { const [A, B] = pose([p, q], a); m.ajoute(cylindre(mat, A, B, rr, n)); };
    const ep = arriere ? corde * 0.16 : corde * 0.17;
    T(M, [boite(r0 * 0.5, ep * 1.5, ep), boite(r0, ep * 1.7, ep), boite(pied + corde * 0.25, ep * 1.25, ep * 0.75)]); // bras de la pale
    if (tete.fourche) { T(M, [boite(r0 * 0.9, ep * 2.1, ep * 1.7), boite(r0 * 1.55, ep * 2.1, ep * 1.7)]); C(M, [r0 * 1.3, 0, -ep * 2.6], [r0 * 1.3, 0, ep * 2.9], ep * 0.8); }
    if (tete.amortisseur) C(M, [r0 * 0.75, corde * 0.42 * sens, 0.02], [pied * 0.96, corde * 0.26 * sens, 0.03], 0.035);
    if (tete.bielle) { // biellette de commande, du plateau tournant au levier de la pale
      const w = corde * 0.5 * sens;
      C(M, [r0 * 1.15, w, -tete.bielle], [r0 * 1.25, w, 0.01], 0.017, 8); C(M, [r0 * 1.25, w, 0.01], [r0 * 1.3, 0, 0.02], 0.022, 8);
    }
    if (tete.croix) { T(M, [boite(0, 0.05, 0.02, 0.17), boite(tete.croix, 0.035, 0.018, 0.17)]); C(M, [tete.croix, 0, 0.11], [tete.croix, 0, 0.25], 0.075, 12); }
    tour.push(a);
  }
  const disque = (mat, prof) => m.ajoute(tube(mat, prof.map(([y, r]) => Array.from({ length: 28 }, (_, j) => { const a = (j / 28) * 2 * Math.PI; return [Math.sin(a) * r, y, Math.cos(a) * r]; }))));
  const h = tete.h || (arriere ? 0.06 : 0.09);
  disque(M, [[-h, r0 * 0.72], [-h * 0.6, r0 * 0.95], [h * 0.6, r0 * 0.95], [h, r0 * 0.7]]);
  if (tete.coiffe) { const [r, H, y = h * 0.8, mat = 'pale'] = tete.coiffe; disque(mat, [[y - 0.02, r * 0.96], [y, r], [y + H * 0.35, r * 0.9], [y + H * 0.72, r * 0.62], [y + H * 0.95, r * 0.28], [y + H, 0.01]]); }
  if (tete.plat) { const [r, y] = tete.plat; disque(M, [[y - 0.05, 0.1], [y - 0.03, r * 0.9], [y, r], [y + 0.03, r * 0.9], [y + 0.05, 0.02]]); disque(M, [[0, 0.1], [y, 0.08]]); }
  if (tete.bielle) disque(M, [[-tete.bielle - 0.05, r0 * 1.0], [-tete.bielle - 0.03, r0 * 1.3], [-tete.bielle + 0.03, r0 * 1.3], [-tete.bielle + 0.05, r0 * 1.0]]);
  for (let j = 0; j < 48; j++) { const p = (t) => [Math.sin(t) * R, (R - r0) * pente * 0.9, Math.cos(t) * R], a = (j / 48) * 2 * Math.PI, b = ((j + 1) / 48) * 2 * Math.PI; m.tri('disque', [0, 0, 0], p(a), p(b)); }
  return arriere ? new Maille().ajoute(m, ([x, y, z]) => [y, z, x]) : m;
}
// Fenestron : la dérive est percée d'un vrai trou, avec son rotor dedans. bord = contour de la dérive [[s, hauteur], …] vu de côté.
function fenestron(m, pieces, { s, y, r, bord, ep = 0.15, mince = 0.03, pales = 10, corde = 0.075, sens = 1 }) {
  const N = 72, R = Array.from({ length: N }, (_, j) => { // rayon jusqu'au bord de la dérive, dans chaque direction
    const a = (j / N) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a); let t = r * 1.05;
    bord.forEach((p, i) => { const q = bord[(i + 1) % bord.length], ex = q[0] - p[0], ey = q[1] - p[1], D = dx * ey - dy * ex; if (Math.abs(D) < 1e-9) return; const px = p[0] - s, py = p[1] - y, u = (px * ey - py * ex) / D, v = (px * dy - py * dx) / D; if (u > 0 && v >= -1e-6 && v <= 1 + 1e-6) t = Math.max(t, u); });
    return [a, t];
  });
  const rang = (u, c) => R.map(([a, t]) => { const k = lerp(r, t, u), g = lerp(ep, mince, Math.min(1, ((k - r) / (r * 1.9)) ** 0.75)) * (u > 0.999 ? 0.35 : 1); return [[c * g, y + Math.sin(a) * k, -(s + Math.cos(a) * k)], [c, 0, 0]]; });
  for (const c of [1, -1]) {
    m.ajoute(bandes('derive', [0, 0.06, 0.16, 0.3, 0.46, 0.64, 0.82, 0.96, 1].map((u) => rang(u, c))));
    m.ajoute(bandes('metal', [[1, 0], [1.05, 0.02], [1.1, 0.004]].map(([k, e]) => Array.from({ length: 48 }, (_, j) => { const a = (j / 48) * 2 * Math.PI; return [[c * (ep * 0.985 + e), y + Math.sin(a) * r * k, -(s + Math.cos(a) * r * k)], [c, 0, 0]]; })))); // lèvre du carénage
  }
  const A = rang(1, 1), B = rang(1, -1);
  for (let j = 0; j < N; j++) { const k = (j + 1) % N, dehors = [0, Math.sin(R[j][0]), -Math.cos(R[j][0])]; for (const T of [[A[j][0], A[k][0], B[k][0]], [A[j][0], B[k][0], B[j][0]]]) { const g = cross(sub(T[1], T[0]), sub(T[2], T[0])); if (dot(g, dehors) > 0) m.tri('derive', ...T); else m.tri('derive', T[0], T[2], T[1]); } }
  for (let j = 0; j < 48; j++) { // intérieur du conduit
    const P = (t, c) => [c * ep, y + Math.sin(t) * r, -(s + Math.cos(t) * r)], a = (j / 48) * 2 * Math.PI, b = ((j + 1) / 48) * 2 * Math.PI;
    for (const T of [[P(a, 1), P(b, 1), P(b, -1)], [P(a, 1), P(b, -1), P(a, -1)]]) { const g = cross(sub(T[1], T[0]), sub(T[2], T[0])); if (g[1] * Math.sin(a) - g[2] * Math.cos(a) < 0) m.tri('conduit', ...T); else m.tri('conduit', T[0], T[2], T[1]); }
  }
  m.ajoute(cylindre('conduit', [-ep * 0.75, y, -s], [ep * 0.1, y, -s], r * 0.3, 20)); // boîte de transmission et ses bras
  for (const a of [0.5, 2.6, 4.7]) m.ajoute(cylindre('conduit', [-ep * 0.5, y + Math.sin(a) * r * 0.2, -(s + Math.cos(a) * r * 0.2)], [-ep * 0.5, y + Math.sin(a) * r, -(s + Math.cos(a) * r)], 0.028, 8));
  pieces.push({ nom: 'rotor_queue', pos: [ep * 0.3, y, -s], maille: rotorHelico({ d: r * 1.96, pales, corde, pied: r * 0.42, cone: 0, vrille: 18, axe: 'x', tete: { r: r * 0.36, h: 0.05 } }), sens, axe: 'x' });
}
// Patins : deux tubes relevés à l'avant, deux arceaux qui passent sous le ventre. a, b : début et fin du patin ; ventre : hauteur d'attache
function patins(m, { x, y, a, b, avant, arriere, ventre, r = 0.04, levee = 0.26, marche, mat = 'pale' }) {
  const p = tuyau(mat, [[x, y + levee, a], [x, y + 0.02, a + levee * 1.3], [x, y, a + levee * 2.4], [x, y, b]], r, { coude: 0.2 });
  for (const s of [avant, arriere]) p.ajoute(tuyau(mat, [[0, ventre, s], [x * 0.5, ventre, s], [x * 0.86, lerp(ventre, y, 0.36), s + 0.02], [x, y, s + 0.04]], r * 0.95, { coude: 0.24 }));
  if (marche) p.ajoute(tuyau(mat, [[x * 0.9, marche, avant - 0.25], [x * 0.9, marche, arriere + 0.2]], r * 0.75, { plat: 1.8 }));
  m.symetrique(p);
}
// Assemblage d'un hélicoptère. Tout est mesuré ; ce qui se répète est ici, ce qui est propre au modèle est dans « extra ».
//   vitres, portes = contours d'un côté ; coques = [matière, sections, des deux côtés ?] ; queue = rotor de queue classique
function helico(o) {
  const m = new Maille(), pieces = [], { C, rotor: R } = o;
  m.ajoute(coque('fuselage', C, { n: 44, pas: 5 }));
  for (const [mat, S, deux, n = 30] of o.coques || []) { const c = coque(mat, S, { n, pas: 5 }); if (deux) m.symetrique(c); else m.ajoute(c); }
  for (const [P, opts] of o.vitres || []) m.symetrique(vitrage(opts?.sur || C, P, opts));
  for (const [P, opts] of o.portes || []) m.symetrique(trait(opts?.sur || C, P, opts));
  // Mât, plateau de commande, puis rotor
  m.ajoute(cylindre('metal', [0, o.socle, -R.s], [0, R.y, -R.s], R.mat || 0.09, 18, (R.mat || 0.09) * 0.85));
  if (R.tete?.bielle) m.ajoute(cylindre('metal', [0, R.y - R.tete.bielle - 0.13, -R.s], [0, R.y - R.tete.bielle - 0.05, -R.s], (R.tete.r || 0.3) * 1.25, 24, (R.tete.r || 0.3) * 1.15));
  pieces.push({ nom: 'rotor', pos: [0, R.y, -R.s], maille: rotorHelico(R), sens: R.sens || 1, axe: 'y', r: R.d / 2 });
  if (o.derive) m.ajoute(derive('derive', o.derive, { n: 14 }));
  for (const q of o.quille || []) m.ajoute(derive('derive', q, { n: 12 }));
  for (const T of o.plans || []) m.symetrique(aile(T.mat || 'stab', T.sections, { n: 12, cambre: 0 }));
  if (o.fenestron) fenestron(m, pieces, o.fenestron);
  const Q = o.queue;
  if (Q) {
    m.ajoute(cylindre('metal', [0, Q.y, -Q.s], [Q.x, Q.y, -Q.s], Q.arbre || 0.055, 14));
    pieces.push({ nom: 'rotor_queue', pos: [Q.x, Q.y, -Q.s], maille: rotorHelico({ cone: 0, vrille: 6, axe: 'x', pied: Q.d * 0.12, tete: { r: Q.d * 0.05, h: 0.05 }, ...Q }), sens: Q.sens || 1, axe: 'x' });
  }
  if (o.patins) patins(m, o.patins); else pieces.push(train(o.train));
  for (const f of o.extra || []) f(m, pieces);
  const sol = o.patins ? o.patins.y - (o.patins.r || 0.04) : o.train.sol, l = Math.max(...C.map((q) => q.l)), F = o.feux || {};
  pieces.push(...feux(F.bout || { x: l, y: 0, s: 3 }, F.queue || [0, C[C.length - 1].y, C[C.length - 1].s + 0.03], F.haut || [o.socle, R.s + 1.2], F.bas || [C[4].y - (C[4].hb ?? C[4].h) - 0.03, C[4].s + 0.6]));
  const D = o.derive || o.contourDerive;
  return { maille: m, pieces, centre: { s: R.s, y: o.centre ?? 0 }, sol, ref: o.ref, plan: planDe(C, { cock: o.cock, der: D, ail: [{ x: 0, s: 3, c: 1 }, { x: 1.2, s: 3, c: 1 }] }) };
}
// Sections données directement en mètres : [s, demi-largeur, haut, bas, rondeur, hauteur du plus large, décalage de côté]
const coupes = (rangs) => rangs.map(([s, l, h, b, e = 2, g, x]) => { const c = g ?? (h + b) / 2; return { s, l, y: c, h: Math.max(0.01, h - c), hb: Math.max(0.01, c - b), e, ...(x ? { x } : {}) }; });
// Petit plan vertical au bout de l'empennage : rangs [hauteur, bord d'attaque, bord de fuite] en pixels du plan P, du haut vers le bas
const bout2 = (P, x, rangs) => new Maille().ajoute(derive('derive', rangs.slice().reverse().map(([y, a, b]) => ({ y: P.Y(y), s: P.S(a), c: P.m(b - a), e: 0.08 })), { n: 10 }), ([px, py, pz]) => [px + x, py, pz]);
const droite = (piece) => new Maille().ajoute(piece, ([x, y, z]) => [-x, y, z], true); // pièce du côté droit seulement

const MODELES = {
  // --- Petits avions à hélice ---
  // Cessna 172 : cotes du plan constructeur de 1956 (Wikimedia Commons), queue en flèche et lunette arrière des versions modernes
  light: () => petit({
    rel: releve(122.4, 150, 1517), ref: { long: 8.28, env: 11 }, centre: { s: 2.6, y: 0 },
    corps: [[186, 0.2, 1505, 1535, 2.2], [192, 0.33, 1498, 1550, 2.6], [206, 0.4, 1493, 1569, 2.9], [240, 0.45, 1486, 1584, 3], [303, 0.5, 1471, 1589, 3.3], [328, 0.525, 1465, 1589, 3.5], [352, 0.545, 1440, 1589, 3.8, 1520], [380, 0.56, 1412, 1589, 4.2, 1515], [430, 0.565, 1407, 1587, 4.4, 1510], [555, 0.535, 1410, 1569, 4.2, 1505], [600, 0.49, 1434, 1561, 3.6], [650, 0.42, 1460, 1553, 3.1], [700, 0.365, 1476, 1545, 2.8], [800, 0.285, 1475, 1529, 2.6], [900, 0.2, 1472, 1513, 2.4], [1000, 0.11, 1468, 1497, 2.2], [1070, 0.03, 1466, 1478]],
    vitres: [[c0(331), c0(380), [382, 1428], [388, 1478], [366, 1478], [342, 1472]], [[409, 1440], [497, 1440], [497, 1479], [401, 1479], [400, 1466]], [[511, 1441], [560, 1441], [577, 1463], [568, 1474], [511, 1477]], [c0(576), c0(662), { s: 655, x: 0.2 }, { s: 588, x: 0.36 }]],
    portes: [[[[396, 1434], [504, 1434], [507, 1553], [394, 1563]]]],
    ailes: [[0, 0.84, 1.86, 1.63, 0.14], [0.55, 0.86, 1.86, 1.63, 0.14], [2.45, 0.92, 1.86, 1.63, 0.14], [5.05, 0.995, 2.02, 1.13, 0.13], [5.33, 1.0, 2.1, 0.95, 0.1], [5.5, 0.975, 2.28, 0.62, 0.06]],
    hauban: [[0.53, -0.42, 2.02], [2.32, 0.83, 2.2]],
    derive: [[0.25, 5.95, 1.62], [0.55, 6.32, 1.36], [1.84, 7.26, 0.87], [1.93, 7.4, 0.7, 0.06]], arete: [[0.3, 4.9, 1.8], [0.45, 5.6, 1], [0.72, 6.42, 0.4]],
    stab: [[0.05, 0.38, 6.3, 1.27, 0.1], [1.55, 0.38, 6.62, 0.86, 0.1], [1.72, 0.38, 6.78, 0.6, 0.05]],
    helice: { d: 1.93, pales: 2, s: 0.27, y: 0, cone: 0.145, bouche: [0.24, 0.02, 0.1, 0.075], sb: 0.33 }, bottes: 5.2, lames: [0.42, -0.5, -0.05],
    train: { fixe: true, sol: -1.2, jambes: [{ x: 0, s: 1.06, haut: -0.55, roue: 0.17, ecart: 0.02 }, { x: 1.1, s: 2.68, haut: -0.7, roue: 0.2, ecart: 0.02 }] },
  }),
  // Piper PA-28 : relevé sur le plan trois vues du manuel (Wikimedia Commons) ; une seule porte, à droite
  pa28: () => petit({
    rel: releve(143.8, 247, 1911), ref: { long: 7.25, env: 10.67 }, centre: { s: 2.6, y: 0 },
    corps: [[317, 0.22, 1896, 1930, 2.2], [323, 0.38, 1887, 1948, 2.7], [342, 0.43, 1883, 1971, 3], [400, 0.48, 1877, 1985, 3.2], [465, 0.525, 1869, 1989, 3.2, 1932], [500, 0.545, 1845, 1990, 3, 1928], [560, 0.56, 1813, 1990, 3, 1922], [620, 0.565, 1804, 1990, 3, 1920], [730, 0.56, 1813, 1989, 3, 1918], [800, 0.53, 1821, 1980, 2.9, 1912], [915, 0.44, 1834, 1962, 2.8, 1905], [1010, 0.35, 1845, 1951, 2.7], [1110, 0.25, 1856, 1938, 2.5], [1190, 0.16, 1865, 1931, 2.4], [1238, 0.07, 1873, 1922, 2.2], [1249, 0.02, 1884, 1910]],
    vitres: [[c0(470), c0(566), [566, 1820], [527, 1883], [500, 1880]], [[575, 1831], [640, 1830], [648, 1838], [648, 1880], [544, 1886]], [[666, 1833], [744, 1841], [742, 1884], [666, 1885]], [[759, 1842], [823, 1851], [822, 1876], [759, 1884]]],
    portes: [[[[560, 1820], [655, 1818], [657, 1935], [535, 1935], [530, 1886]], -1]],
    ailes: [[0, -0.42, 1.8, 2.0, 0.14], [0.57, -0.35, 1.88, 1.9, 0.14], [1.33, -0.26, 2.19, 1.58, 0.15], [2.66, -0.09, 2.19, 1.58, 0.15], [5.1, 0.21, 2.45, 1.1, 0.13], [5.33, 0.24, 2.62, 0.72, 0.07]],
    derive: [[0.25, 5.9, 1.02], [0.6, 6.02, 1.0], [0.97, 6.24, 0.86], [1.52, 6.62, 0.62], [1.58, 6.7, 0.52, 0.06]], arete: [[0.42, 4.4, 2.2], [0.56, 5.4, 1.1], [0.7, 5.85, 0.6], [0.99, 6.25, 0.3]],
    stab: [[0, 0.14, 6.43, 0.78, 0.11], [1.82, 0.14, 6.43, 0.78, 0.11], [1.93, 0.14, 6.52, 0.55, 0.06]],
    helice: { d: 1.88, pales: 2, s: 0.4, y: 0, cone: 0.18, bouche: [0.26, 0, 0.09, 0.075], sb: 0.5 }, bottes: 5.2,
    train: { fixe: true, sol: -1.13, jambes: [{ x: 0, s: 1.04, haut: -0.5, roue: 0.17, ecart: 0.02 }, { x: 1.5, s: 2.92, haut: -0.3, roue: 0.19, ecart: 0.02 }] },
  }),
  // Cirrus SR22 : relevé sur une photo de profil
  legerbas: () => petit({
    rel: releve(112.2, 929, 232), nez: 929, miroir: true, ref: { long: 7.92, env: 11.7 }, centre: { s: 2.8, y: 0 },
    corps: [[886, 0.19, 219, 245, 2.1], [880, 0.33, 213, 255, 2.3], [862, 0.41, 203, 270, 2.5], [830, 0.48, 194, 284, 2.6], [790, 0.545, 186, 293, 2.6], [745, 0.59, 180, 297, 2.6, 246], [718, 0.61, 164, 298, 2.6, 240], [688, 0.63, 148, 299, 2.6, 237], [650, 0.645, 135, 299, 2.5, 234], [600, 0.65, 130, 297, 2.5, 232], [540, 0.62, 134, 292, 2.5, 230], [470, 0.53, 146, 284, 2.4, 226], [400, 0.42, 162, 276, 2.3], [320, 0.3, 177, 268, 2.2], [230, 0.2, 188, 259, 2.1], [150, 0.12, 198, 251], [100, 0.05, 208, 242], [88, 0.02, 217, 236]],
    vitres: [[c0(742, 0.001), c0(668, 0.001), [650, 142], [646, 156], [658, 200], [694, 196], [732, 186]], [[549, 149], [618, 149], [629, 164], [631, 204], [557, 204], [549, 180]], [[[523, 152], [530, 162], [535, 204], [476, 201], [449, 186], [449, 172], [482, 158]], 0.12]],
    portes: [[[[532, 141], [638, 139], [656, 232], [546, 229]]]],
    ailes: [[0, -0.47, 2.25, 1.6, 0.14], [0.6, -0.42, 2.3, 1.52, 0.14], [3.4, -0.18, 2.48, 1.2, 0.14], [5.45, 0.0, 2.68, 0.88, 0.13], [5.72, 0.03, 2.8, 0.66, 0.1], [5.84, 0.04, 2.98, 0.38, 0.06]],
    derive: [[0.05, 6.25, 1.2], [0.5, 6.68, 0.93], [0.91, 6.9, 0.83], [1.45, 7.22, 0.65], [1.64, 7.35, 0.54, 0.07]], arete: [[0.3, 5.2, 2.2], [0.44, 5.95, 1.2], [0.6, 6.5, 0.6], [0.95, 6.92, 0.3]],
    stab: [[0.03, 0.12, 6.45, 1.05, 0.11], [1.85, 0.12, 6.85, 0.64, 0.11], [1.97, 0.12, 6.98, 0.44, 0.06]],
    helice: { d: 1.98, pales: 3, s: 0.27, y: 0, cone: 0.18, bouche: [0.25, -0.02, 0.085, 0.07], sb: 0.45 }, bottes: 5.4,
    train: { fixe: true, sol: -1.25, jambes: [{ x: 0, s: 0.92, haut: -0.5, roue: 0.17, ecart: 0.02 }, { x: 1.5, s: 3.35, haut: -0.35, roue: 0.19, ecart: 0.02 }] },
  }),
  // Beechcraft Bonanza A36 : relevé sur le plan trois vues du manuel (Wikimedia Commons)
  be36: () => petit({
    rel: releve(119.1, 205, 1784), ref: { long: 8.13, env: 10.2 }, centre: { s: 2.9, y: 0 },
    corps: [[246, 0.2, 1769, 1801, 2.2], [251, 0.36, 1764, 1830, 2.6], [268, 0.41, 1760, 1853, 2.9], [320, 0.475, 1751, 1866, 3.2], [386, 0.55, 1745, 1868, 3.2, 1805], [430, 0.57, 1715, 1868, 3.1, 1800], [480, 0.585, 1693, 1867, 3.1, 1795], [540, 0.59, 1690, 1863, 3.1, 1790], [620, 0.585, 1692, 1857, 3, 1785], [700, 0.54, 1702, 1851, 2.9], [770, 0.47, 1709, 1841, 2.8], [880, 0.38, 1720, 1822, 2.6], [1000, 0.26, 1731, 1801, 2.4], [1100, 0.13, 1741, 1783, 2.2], [1142, 0.04, 1750, 1770]],
    vitres: [[c0(392), c0(474), [474, 1701], [434, 1751], [412, 1750]], [[492, 1700], [550, 1699], [550, 1757], [445, 1757], [462, 1728]], [[558, 1703], [622, 1706], [624, 1756], [557, 1757]], [[643, 1712], [692, 1714], [693, 1754], [643, 1755]], [[712, 1720], [763, 1724], [763, 1753], [712, 1753]]],
    portes: [[[[636, 1705], [774, 1717], [774, 1829], [636, 1829]], 1], [[[484, 1696], [554, 1695], [554, 1835], [446, 1835], [440, 1762]], -1]],
    ailes: [[0, -0.47, 1.78, 2.4, 0.15], [0.59, -0.41, 1.88, 2.2, 0.15], [1.16, -0.35, 2.14, 1.89, 0.15], [4.8, 0.03, 2.33, 1.12, 0.12], [5.05, 0.06, 2.4, 0.95, 0.09], [5.11, 0.07, 2.5, 0.75, 0.05]],
    derive: [[0.25, 6.45, 1.35], [0.62, 6.65, 1.28], [0.82, 6.84, 1.13], [1.68, 7.36, 0.73], [1.74, 7.45, 0.6, 0.06]], arete: [[0.5, 5.0, 2.2], [0.61, 5.6, 1.6], [0.64, 6.5, 0.8], [0.86, 6.86, 0.3]],
    stab: [[0.1, 0.3, 6.68, 1.15, 0.1], [1.6, 0.3, 6.86, 0.8, 0.1], [1.83, 0.3, 7.02, 0.5, 0.05]],
    helice: { d: 2.13, pales: 3, s: 0.28, y: 0, cone: 0.15, bouche: [0.25, 0, 0.09, 0.08], sb: 0.39 },
    train: { sol: -1.27, jambes: [{ x: 0, s: 0.56, haut: -0.5, roue: 0.17, ecart: 0.02 }, { x: 1.48, s: 2.94, haut: -0.35, roue: 0.21, ecart: 0.02 }] },
  }),
  // Diamond DA40 : relevé sur une photo de profil
  da40: () => petit({
    rel: releve(104.6, 52, 322), ref: { long: 8.06, env: 11.9 }, centre: { s: 2.7, y: 0 },
    corps: [[98, 0.18, 312, 334, 2], [103, 0.31, 305, 345, 2.2], [118, 0.42, 299, 359, 2.3], [150, 0.5, 293, 370, 2.4], [200, 0.565, 287, 371, 2.4, 332], [228, 0.585, 261, 368, 2.3, 326], [260, 0.6, 245, 365, 2.2, 322], [300, 0.61, 236, 363, 2.2, 318], [345, 0.6, 232, 361, 2.2, 314], [400, 0.55, 235, 356, 2.2, 310], [450, 0.45, 242, 346, 2.2], [500, 0.345, 250, 333, 2.1], [560, 0.25, 260, 317, 2], [630, 0.185, 266, 305, 2], [720, 0.14, 268, 300, 2], [800, 0.07, 272, 296, 2], [812, 0.04, 276, 292]],
    vitres: [[[c0(204, 0.001), c0(329, 0.001), [329, 248], [328, 292], [290, 298], [240, 301], [218, 294]], 0.07], [[[347, 246], [350, 238], [384, 240], [410, 262], [400, 284], [347, 291]], 0.07]],
    ailes: [[0, -0.38, 2.15, 1.35, 0.15], [0.5, -0.33, 2.2, 1.25, 0.15], [3.5, -0.07, 2.36, 1.05, 0.14], [5.55, 0.11, 2.56, 0.76, 0.13]], ailette: { haut: 0.35, angle: 62, rayon: 0.2, bout: 0.45, fleche: 0.9 },
    derive: [[0.3, 6.0, 1.35], [0.55, 6.32, 1.35], [0.83, 6.66, 1.12], [1.72, 6.92, 0.86]], arete: [[0.42, 5.4, 1.4], [0.55, 6.0, 0.8], [0.86, 6.68, 0.3]],
    stab: [[0, 1.72, 6.88, 1.0, 0.11], [1.5, 1.74, 7.12, 0.66, 0.1], [1.66, 1.74, 7.26, 0.45, 0.05]],
    helice: { d: 1.88, pales: 3, s: 0.35, y: 0, cone: 0.16, bouche: [0.23, 0.03, 0.08, 0.06], sb: 0.5 }, bottes: 5, lames: [0.36, -0.42, -0.1],
    extra: [(m) => m.ajoute(derive('derive', [[0.2, 6.75, 1.1], [0.45, 6.6, 1.24]].map(([y, s, c]) => ({ y, s, c, e: 0.08 }))))],
    train: { fixe: true, sol: -1.12, jambes: [{ x: 0, s: 1.08, haut: -0.45, roue: 0.17, ecart: 0.02 }, { x: 1.45, s: 2.95, haut: -0.6, roue: 0.19, ecart: 0.02 }] },
  }),
  // Diamond DA42 : cabine et poutre du DA40, nez pointu et deux moteurs diesel (vérifié sur photo)
  da42: () => petit({
    ref: { long: 8.56, env: 13.4 }, centre: { s: 3.0, y: 0 },
    corps: [[0, 0.03, -0.1, -0.15], [0.1, 0.13, -0.02, -0.23], [0.35, 0.26, 0.08, -0.34], [0.8, 0.4, 0.18, -0.44], [1.4, 0.52, 0.28, -0.49, 2.3], [1.85, 0.565, 0.34, -0.5, 2.4, -0.08], [2.12, 0.585, 0.59, -0.49, 2.3, -0.03], [2.43, 0.6, 0.75, -0.46, 2.2, 0], [2.8, 0.61, 0.83, -0.42, 2.2, 0.04], [3.25, 0.6, 0.86, -0.39, 2.2, 0.08], [3.8, 0.55, 0.83, -0.34, 2.2, 0.11], [4.3, 0.45, 0.76, -0.24, 2.2], [4.8, 0.345, 0.69, -0.11, 2.1], [5.4, 0.25, 0.6, 0.04], [6.2, 0.185, 0.54, 0.15], [7.2, 0.14, 0.52, 0.2], [8.0, 0.07, 0.48, 0.25], [8.12, 0.04, 0.44, 0.29]],
    vitres: [[[c0(1.88, 0.001), c0(3.08, 0.001), [3.09, 0.72], [3.08, 0.28], [2.7, 0.22], [2.22, 0.2], [2.0, 0.26]], 0.07], [[[3.26, 0.74], [3.3, 0.8], [3.62, 0.78], [3.9, 0.58], [3.8, 0.36], [3.26, 0.3]], 0.07]],
    ailes: [[0, -0.4, 2.3, 1.5, 0.15], [0.5, -0.36, 2.35, 1.42, 0.15], [3.5, -0.1, 2.62, 1.12, 0.14], [6.3, 0.14, 2.95, 0.75, 0.13]], ailette: { haut: 0.42, angle: 66, rayon: 0.2, bout: 0.45, fleche: 0.9 },
    nacelles: [{ x: 1.72, rangs: [[1.32, 0.16, 0.1, -0.14], [1.36, 0.28, 0.17, -0.3, 2.2], [1.5, 0.37, 0.22, -0.46, 2.4], [1.9, 0.41, 0.24, -0.53, 2.5], [2.6, 0.4, 0.2, -0.5, 2.5], [3.3, 0.32, 0.08, -0.42, 2.3], [3.9, 0.18, -0.08, -0.3], [4.35, 0.04, -0.18, -0.23]], helice: { d: 1.87, pales: 3, s: 1.18, y: 0, cone: 0.17, bouche: [0.19, -0.27, 0.12, 0.08], sb: 1.44 } }],
    derive: [[0.3, 6.3, 1.38], [0.55, 6.65, 1.37], [0.85, 7.0, 1.12], [1.82, 7.29, 0.86]], arete: [[0.48, 5.6, 1.4], [0.6, 6.3, 0.8], [0.88, 7.02, 0.3]],
    stab: [[0, 1.82, 7.22, 1.05, 0.11], [1.5, 1.84, 7.48, 0.7, 0.1], [1.7, 1.84, 7.62, 0.48, 0.05]],
    extra: [(m) => m.ajoute(derive('derive', [[-0.02, 7.35, 0.75], [0.45, 7.0, 1.2]].map(([y, s, c]) => ({ y, s, c, e: 0.08 }))))],
    train: { sol: -1.35, jambes: [{ x: 0, s: 1.1, haut: -0.45, roue: 0.17, ecart: 0.02 }, { x: 1.7, s: 3.3, haut: -0.4, roue: 0.2, ecart: 0.02 }] },
  }),
  // Beechcraft Baron : relevé sur le plan trois vues du manuel (Wikimedia Commons)
  bipiston: () => petit({
    rel: releve(119.2, 291, 2106, -0.008), ref: { long: 8.53, env: 11.53 }, centre: { s: 3.2, y: 0 },
    corps: [[292, 0.03, 2127, 2134], [298, 0.13, 2115, 2145], [312, 0.24, 2104, 2154], [340, 0.34, 2094, 2167, 2.1], [385, 0.42, 2084, 2178, 2.3], [450, 0.5, 2068, 2189, 2.6], [515, 0.565, 2057, 2193, 2.8, 2120], [548, 0.575, 2026, 2193, 2.9, 2114], [582, 0.58, 2005, 2193, 3, 2108], [660, 0.58, 2004, 2192, 3, 2105], [750, 0.57, 2008, 2181, 2.9, 2100], [835, 0.52, 2018, 2168, 2.8, 2094], [900, 0.45, 2025, 2157, 2.6], [1000, 0.35, 2036, 2139, 2.4], [1110, 0.24, 2046, 2119, 2.2], [1200, 0.13, 2055, 2100], [1250, 0.04, 2062, 2076]],
    vitres: [[c0(523), c0(581), [585, 2014], [541, 2069], [530, 2065]], [[606, 2020], [660, 2019], [660, 2077], [566, 2077], [568, 2052]], [[671, 2020], [738, 2022], [738, 2076], [671, 2077]], [[753, 2027], [852, 2048], [846, 2071], [753, 2073]]],
    portes: [[[[598, 2012], [665, 2011], [665, 2150], [556, 2150], [558, 2080]], -1]],
    ailes: [[0, -0.52, 1.8, 2.55, 0.15], [0.57, -0.46, 1.88, 2.4, 0.15], [1.18, -0.4, 2.12, 2.1, 0.15], [2.3, -0.28, 2.22, 1.83, 0.14], [5.4, 0.04, 2.44, 0.98, 0.12], [5.7, 0.07, 2.5, 0.82, 0.08], [5.76, 0.08, 2.62, 0.6, 0.05]],
    nacelles: [{ x: 1.74, rangs: [[1.02, 0.26, 0.06, -0.22, 2.4], [1.06, 0.4, 0.13, -0.36, 2.9], [1.2, 0.45, 0.17, -0.44, 3.2], [2.1, 0.455, 0.17, -0.47, 3.2], [2.7, 0.41, 0.08, -0.43, 2.9], [3.2, 0.29, -0.06, -0.39, 2.5], [3.62, 0.05, -0.18, -0.3]], helice: { d: 1.98, pales: 3, s: 0.9, y: -0.08, cone: 0.17, bouche: [0.28, 0, 0.09, 0.07], sb: 1.07 } }],
    derive: [[0.35, 6.3, 1.78], [0.75, 6.48, 1.68], [1.07, 6.81, 1.45], [2.06, 7.58, 0.95], [2.13, 7.68, 0.8, 0.06]], arete: [[0.6, 4.5, 2.6], [0.75, 5.0, 2], [0.77, 6.2, 1], [1.1, 6.83, 0.3]],
    stab: [[0.1, 0.38, 6.85, 1.32, 0.1], [1.9, 0.38, 7.1, 0.98, 0.1], [2.08, 0.38, 7.28, 0.62, 0.05]],
    train: { sol: -1.4, jambes: [{ x: 0, s: 0.76, haut: -0.5, roue: 0.18, ecart: 0.02 }, { x: 1.46, s: 2.9, haut: -0.4, roue: 0.24, ecart: 0.02 }] },
  }),
  // Piper Seminole : relevé sur le plan trois vues du manuel (Wikimedia Commons)
  pa44: () => petit({
    rel: releve(98, 261, 1400), ref: { long: 8.41, env: 11.75 }, centre: { s: 3.2, y: 0 },
    corps: [[262, 0.05, 1431, 1441], [270, 0.16, 1420, 1449], [290, 0.28, 1407, 1454, 2.2], [330, 0.4, 1393, 1460, 2.5], [380, 0.5, 1384, 1464, 2.8], [428, 0.57, 1377, 1467, 3, 1430], [470, 0.59, 1350, 1468, 3, 1425], [505, 0.595, 1334, 1468, 3, 1420], [545, 0.595, 1330, 1468, 3, 1418], [640, 0.575, 1336, 1465, 3, 1415], [700, 0.52, 1343, 1458, 2.9, 1410], [800, 0.4, 1356, 1444, 2.6], [900, 0.3, 1368, 1431, 2.3], [1000, 0.18, 1380, 1416, 2.2], [1052, 0.07, 1388, 1409]],
    vitres: [[c0(434), c0(497), [499, 1342], [471, 1386], [450, 1384]], [[513, 1354], [563, 1352], [565, 1384], [493, 1386]], [[574, 1353], [626, 1356], [626, 1384], [574, 1384]], [[640, 1359], [686, 1366], [685, 1388], [640, 1386]]],
    portes: [[[[504, 1344], [569, 1342], [569, 1432], [488, 1432], [484, 1388]], -1]],
    ailes: [[0, -0.44, 1.95, 2.02, 0.14], [0.6, -0.375, 2.06, 1.9, 0.14], [1.33, -0.29, 2.34, 1.62, 0.15], [2.63, -0.15, 2.34, 1.62, 0.15], [5.3, 0.15, 2.6, 1.13, 0.13], [5.74, 0.2, 2.65, 1.02, 0.12], [5.86, 0.22, 2.8, 0.72, 0.06]],
    nacelles: [{ x: 1.96, rangs: [[1.3, 0.13, 0.02, -0.2], [1.42, 0.27, 0.1, -0.3, 2.4], [1.6, 0.38, 0.17, -0.38, 2.7], [2.2, 0.395, 0.2, -0.42, 2.8], [3.2, 0.38, 0.14, -0.4, 2.7], [3.8, 0.27, 0.02, -0.36, 2.4], [4.22, 0.05, -0.12, -0.26]], helice: { d: 1.88, pales: 3, s: 1.2, y: -0.09, cone: 0.13, bouche: [0.2, 0.0, 0.08, 0.05], sb: 1.46 } }],
    derive: [[0.1, 6.5, 1.58], [0.5, 6.75, 1.44], [0.7, 6.96, 1.28], [1.45, 7.4, 0.9], [1.68, 7.55, 0.68, 0.07]], arete: [[0.36, 5.0, 2.2], [0.45, 5.6, 1.6], [0.5, 6.5, 0.8], [0.74, 6.98, 0.3]],
    stab: [[0, 1.52, 7.52, 0.75, 0.11], [1.42, 1.52, 7.52, 0.75, 0.11], [1.52, 1.52, 7.6, 0.54, 0.06]],
    train: { sol: -1.4, jambes: [{ x: 0, s: 0.68, haut: -0.5, roue: 0.19, ecart: 0.02 }, { x: 1.64, s: 3.11, haut: -0.3, roue: 0.22, ecart: 0.02 }] },
  }),
  // TBM 700 à 960 : relevé sur une photo de profil
  tbm: () => petit({
    rel: releve(76.5, 31, 424), ref: { long: 10.7, env: 12.8 }, centre: { s: 4.6, y: 0 },
    corps: [[73, 0.22, 409, 441, 2.1], [79, 0.33, 404, 456, 2.4], [100, 0.395, 400, 467, 2.5], [150, 0.46, 396, 471, 2.5], [200, 0.53, 393, 473, 2.6], [250, 0.585, 389, 474, 2.7, 434], [280, 0.61, 370, 474, 2.7, 428], [308, 0.63, 357, 474, 2.6, 424], [340, 0.64, 351, 474, 2.6, 420], [490, 0.64, 352, 470, 2.6, 418], [560, 0.57, 355, 458, 2.5], [630, 0.44, 358, 440, 2.3], [700, 0.3, 362, 418, 2.2], [760, 0.16, 366, 399], [805, 0.05, 371, 387]],
    vitres: [[c0(254), c0(303), [311, 363], [290, 389], [268, 391]], [[317, 372], [341, 372], [340, 393], [326, 400], [289, 402], [290, 397]], ...[361, 409, 470, 518].map((x) => [[[x, 370], [x + 22, 370], [x + 22, 394], [x, 394]], 0.09])],
    portes: [[[[437, 358], [500, 359], [500, 440], [437, 440]], 1]], por: [],
    ailes: [[0, -0.6, 3.2, 2.15, 0.16], [0.62, -0.53, 3.3, 2.0, 0.16], [3.3, -0.24, 3.6, 1.55, 0.14], [6.05, 0.05, 3.95, 1.05, 0.12]], ailette: { haut: 0.5, angle: 74, rayon: 0.2, bout: 0.45, fleche: 0.8 },
    derive: [[0.6, 7.7, 2.2], [1.23, 8.3, 1.72], [2.64, 9.76, 0.78], [2.72, 9.9, 0.6, 0.06]], arete: [[0.85, 6.6, 2.4], [1.0, 7.4, 1.4], [1.3, 8.38, 0.4]],
    stab: [[0.1, 0.72, 9.1, 1.45, 0.1], [2.3, 0.72, 9.55, 0.95, 0.1], [2.45, 0.72, 9.75, 0.65, 0.05]],
    helice: { d: 2.31, pales: 5, s: 0.42, y: 0, cone: 0.2 },
    extra: [(m) => { // deux gros échappements, entrée d'air sous l'hélice, quilles sous la queue
      for (const c of [1, -1]) m.ajoute(tuyau('metal', [[0.24 * c, -0.02, 0.78], [0.5 * c, 0.0, 0.86], [0.52 * c, -0.02, 1.24]], 0.095, { ferme: false }));
      m.ajoute(ellipsoide('sombre', [0, -0.3, 0.64], [0.15, 0.07, 0.05], { n: 16, p: 6 }));
      m.symetrique(aile('blanc', [{ x: 0.12, y: -0.05, s: 7.35, c: 1.6, e: 0.04, d: -70 }, { x: 0.24, y: -0.42, s: 7.6, c: 1.2, e: 0.04, d: -70 }], { cambre: 0 }));
    }],
    train: { sol: -1.42, jambes: [{ x: 0, s: 1.62, haut: -0.5, roue: 0.18, ecart: 0.02 }, { x: 1.95, s: 4.35, haut: -0.35, roue: 0.24, ecart: 0.02 }] },
  }),
  // Pilatus PC-12 : cotes du constructeur, nez et vitres vérifiés sur photos
  pc12: () => petit({
    ref: { long: 14.4, env: 16.3 }, centre: { s: 5.9, y: 0 },
    corps: [[0.62, 0.26, 0.2, -0.28, 2.1], [0.68, 0.36, 0.27, -0.46, 2.3], [0.9, 0.42, 0.32, -0.6, 2.4], [1.6, 0.52, 0.4, -0.7, 2.5], [2.4, 0.63, 0.48, -0.78, 2.6], [3.1, 0.72, 0.56, -0.83, 2.6, -0.1], [3.45, 0.76, 0.76, -0.85, 2.6, -0.05], [3.85, 0.8, 0.94, -0.86, 2.6, 0], [4.4, 0.825, 1.02, -0.87, 2.6, 0.02], [8.9, 0.825, 1.02, -0.87, 2.6, 0.02], [9.8, 0.74, 1.0, -0.66, 2.5], [11.0, 0.52, 0.94, -0.24, 2.3], [12.2, 0.3, 0.86, 0.18, 2.2], [13.2, 0.12, 0.8, 0.5], [13.5, 0.05, 0.75, 0.6]],
    vitres: [[c0(3.14), c0(3.78), [3.82, 0.82], [3.64, 0.42], [3.4, 0.4]], [[3.94, 0.8], [4.3, 0.72], [4.42, 0.52], [4.4, 0.36], [3.72, 0.38]], ...[5.55, 6.35, 7.15, 7.95].map((s) => [[[s, 0.62], [s + 0.36, 0.62], [s + 0.36, 0.16], [s, 0.16]], 0.17])],
    portes: [[[[4.62, 0.82], [5.24, 0.82], [5.24, -0.55], [4.62, -0.55]], 1], [[[8.5, 0.8], [9.85, 0.8], [9.85, -0.5], [8.5, -0.5]], 1]],
    ailes: [[0, -0.75, 5.0, 2.45, 0.17], [0.8, -0.68, 5.15, 2.2, 0.17], [4.5, -0.35, 5.45, 1.7, 0.15], [7.6, -0.08, 5.78, 1.08, 0.13]], ailette: { haut: 0.8, angle: 72, rayon: 0.3, bout: 0.4, fleche: 0.95 },
    derive: [[0.7, 10.1, 2.95], [1.3, 10.75, 2.5], [2.9, 11.85, 1.75], [3.05, 11.95, 1.65, 0.09]], arete: [[0.95, 8.4, 3], [1.12, 9.6, 1.8], [1.4, 10.85, 0.4]],
    stab: [[0.05, 3.1, 12.1, 1.4, 0.11], [2.4, 3.1, 12.55, 0.9, 0.1], [2.58, 3.1, 12.72, 0.62, 0.05]],
    helice: { d: 2.67, pales: 5, s: 0.5, y: -0.02, cone: 0.21, largeur: 0.1, sabre: 0.08 },
    extra: [(m) => {
      m.ajoute(bulbeDe(11.75, 13.95, 2.94, 3.26, 0.13));
      for (const c of [1, -1]) m.ajoute(tuyau('metal', [[0.26 * c, 0.02, 1.0], [0.58 * c, 0.05, 1.12], [0.62 * c, 0.02, 1.62]], 0.115, { ferme: false }));
      m.ajoute(ellipsoide('sombre', [0, -0.42, 0.72], [0.17, 0.085, 0.06], { n: 16, p: 6 }));
      m.symetrique(aile('blanc', [{ x: 0.1, y: 0.35, s: 11.1, c: 1.7, e: 0.04, d: -65 }, { x: 0.3, y: -0.02, s: 11.4, c: 1.15, e: 0.04, d: -65 }], { cambre: 0 }));
    }],
    train: { sol: -1.95, jambes: [{ x: 0, s: 2.3, haut: -0.7, roue: 0.21, ecart: 0.02 }, { x: 2.25, s: 6.35, haut: -0.55, roue: 0.28, ecart: 0.02 }] },
  }),
  // Cessna 208B Grand Caravan : relevé sur un plan libre (Wikimedia Commons), avec sa soute sous le ventre
  c208: () => petit({
    rel: releve(38.5, 832, 1190), ref: { long: 12.7, env: 15.9 }, centre: { s: 4.9, y: 0 },
    corps: [[847, 0.24, 1181, 1198, 2.2], [850, 0.38, 1178, 1202, 2.5], [860, 0.48, 1175, 1206, 2.7], [880, 0.62, 1171.5, 1212, 2.9], [919, 0.8, 1170, 1216, 3.2, 1198], [932, 0.83, 1162, 1216, 3.4, 1195], [950, 0.86, 1153, 1215.5, 3.8, 1192], [975, 0.87, 1149.5, 1215, 4, 1188], [1070, 0.87, 1149.5, 1214, 4, 1186], [1120, 0.84, 1151, 1212, 3.8, 1184], [1180, 0.66, 1155, 1204, 3.3], [1240, 0.44, 1160, 1193, 2.8], [1290, 0.22, 1164, 1186, 2.4], [1318, 0.05, 1168, 1177]],
    vitres: [[c0(920), c0(948), [954, 1157], [956, 1166], [943, 1178], [934, 1177]], [[967, 1164.5], [980, 1164.5], [980.5, 1179], [958, 1179]], ...[985.5, 1012, 1042, 1075, 1098, 1122, 1147].map((x) => [[[x, 1166], [x + 18, 1166], [x + 18, 1179], [x, 1179]], 0.06])],
    portes: [[[[966, 1160], [983, 1160], [983, 1206], [951, 1206], [951, 1180]]], [[[1097, 1157], [1145, 1158], [1145, 1207], [1097, 1207]], 1]],
    ailes: [[0, 0.94, 4.05, 2.02, 0.16], [0.86, 0.96, 4.06, 2.0, 0.16], [7.6, 1.31, 4.36, 1.3, 0.13], [7.85, 1.32, 4.44, 1.12, 0.1], [7.94, 1.32, 4.6, 0.8, 0.05]],
    hauban: [[0.84, -0.42, 4.5, 0.24], [3.55, 0.98, 4.75, 0.24]],
    derive: [[0.7, 10.7, 1.9], [1.45, 11.12, 1.52], [3.0, 11.97, 0.72], [3.1, 12.05, 0.62, 0.06]], arete: [[0.95, 8.5, 3], [1.2, 9.6, 1.8], [1.55, 11.18, 0.4]],
    stab: [[0.1, 0.72, 10.85, 1.42, 0.1], [3.0, 0.72, 11.15, 0.98, 0.1], [3.15, 0.72, 11.25, 0.8, 0.05]],
    helice: { d: 2.69, pales: 3, s: 0.3, y: 0, cone: 0.17, largeur: 0.11, bouche: [0.2, -0.08, 0.07, 0.09], sb: 0.44 }, lames: [0.6, -0.72, 0],
    extra: [(m) => {
      m.ajoute(coque('fuselage', coupes([[2.5, 0.3, -0.6, -0.72, 3], [2.8, 0.6, -0.5, -1.0, 3.6], [3.4, 0.7, -0.5, -1.1, 3.8], [6.9, 0.7, -0.5, -1.1, 3.8], [8.2, 0.55, -0.4, -0.85, 3.4], [9.2, 0.3, -0.2, -0.42, 3]]), { n: 28 }));
      m.ajoute(tuyau('metal', [[-0.3, -0.42, 1.2], [-0.52, -0.5, 1.35], [-0.6, -0.66, 1.75]], 0.11, { ferme: false })); // échappement à droite
    }],
    train: { fixe: true, sol: -1.58, jambes: [{ x: 0, s: 1.32, haut: -0.6, roue: 0.24, ecart: 0.02 }, { x: 1.78, s: 5.2, haut: -0.7, roue: 0.3, ecart: 0.02 }] },
  }),
  // Twin Otter : relevé sur un plan trois vues libre (Wikimedia Commons)
  twinotter: () => petit({
    rel: releve(27.9, 471, 1062), ref: { long: 15.8, env: 19.8 }, centre: { s: 6.2, y: 0.2 },
    corps: [[471, 0.06, 1067, 1071], [474, 0.24, 1062, 1076], [482, 0.46, 1056, 1080, 2.2], [500, 0.66, 1050, 1084, 2.6], [518, 0.78, 1047, 1087, 2.9], [532, 0.84, 1044.5, 1088, 3.2, 1070], [541, 0.86, 1036, 1088, 3.5, 1068], [554, 0.875, 1029, 1088, 3.8, 1066], [575, 0.88, 1027, 1088, 4, 1064], [700, 0.88, 1030, 1088, 4, 1064], [740, 0.84, 1034, 1083.5, 3.8], [790, 0.62, 1039, 1077, 3.2], [840, 0.38, 1044, 1070, 2.7], [880, 0.2, 1048, 1064, 2.4], [895, 0.06, 1051, 1060]],
    vitres: [[c0(533), c0(549), [555, 1034.5], [551, 1048], [541, 1048]], [[558, 1035], [576, 1035], [576, 1050], [554, 1050]], ...[592, 613, 634, 655, 676, 697].map((x) => [[[x, 1038], [x + 12, 1038], [x + 12, 1051], [x, 1051]], 0.07])],
    portes: [[[[555, 1032], [579, 1032], [579, 1077], [553, 1077]]], [[[679, 1040], [720, 1041], [720, 1081], [679, 1081]], 1]],
    ailes: [[0, 1.2, 5.28, 2.0, 0.17], [0.88, 1.22, 5.28, 2.0, 0.17], [9.5, 1.55, 5.28, 2.0, 0.15], [9.8, 1.57, 5.4, 1.75, 0.09], [9.92, 1.57, 5.6, 1.35, 0.05]],
    hauban: [[0.86, -0.62, 5.95, 0.26], [3.9, 1.22, 5.9, 0.26]],
    nacelles: [{ x: 2.78, rangs: [[3.28, 0.2, 1.05, 0.72], [3.36, 0.3, 1.15, 0.6, 2.4], [3.9, 0.36, 1.24, 0.52, 2.7], [4.8, 0.38, 1.32, 0.54, 2.8], [5.8, 0.36, 1.32, 0.72, 2.6], [6.7, 0.18, 1.24, 0.95], [6.95, 0.04, 1.15, 1.08]], helice: { d: 2.59, pales: 3, s: 3.12, y: 0.9, cone: 0.15, largeur: 0.11 } }],
    derive: [[0.4, 12.0, 3.0, 0.12], [0.85, 12.6, 2.6, 0.12], [3.62, 14.15, 1.55, 0.11], [3.78, 14.4, 1.25, 0.06]], arete: [[0.7, 11.0, 2.4], [0.9, 12.0, 1.4], [1.3, 12.9, 0.4]],
    stab: [[0.1, 1.3, 13.15, 1.52, 0.11], [3.15, 1.3, 13.15, 1.52, 0.11], [3.28, 1.3, 13.3, 1.15, 0.05]], lames: [0.6, -0.8, 0],
    extra: [(m) => { for (const c of [1, -1]) for (const d of [1, -1]) m.ajoute(tuyau('metal', [[2.78 * c + d * 0.25, 0.8, 3.75], [2.78 * c + d * 0.42, 0.8, 3.85], [2.78 * c + d * 0.45, 0.76, 4.25]], 0.09, { ferme: false })); }],
    train: { fixe: true, sol: -1.78, jambes: [{ x: 0, s: 2.0, haut: -0.8, roue: 0.34, ecart: 0.02 }, { x: 1.85, s: 6.4, haut: -0.8, roue: 0.4, ecart: 0.02 }] },
  }),
  // King Air 200 : relevé sur un plan trois vues libre (Wikimedia Commons)
  bimoteur: () => affaires({
    rel: releve(34, 456, 479), nez: 456, immMoteur: false,
    corps: [[456, 488, 493, 0.04], [459, 484.5, 497, 0.17], [468, 479, 502.5, 0.36], [488, 471.5, 507, 0.53], [508, 467.5, 509, 0.64], [528, 464, 510, 0.71], [540, 455, 510.5, 0.735], [553, 449.5, 511, 0.755], [575, 448, 511, 0.765], [690, 449, 505.5, 0.765], [730, 451.5, 501, 0.69], [780, 457, 494, 0.48], [820, 462, 489, 0.3], [856, 467, 482, 0.13]],
    glaces: [[[530, null], [539, 467.5], [549, 456], [543, null]], [[554, 456.5], [566, 456.5], [567.5, 468.5], [550.5, 468.5], [550.5, 463]]],
    ref: { long: 13.34, env: 16.6 }, centre: { s: 5.4, y: -0.1 },
    finVitres: 8.2, hublots: [{ de: 4.18, a: 6.25, y: 0.41, pas: 0.5, l: 0.36, h: 0.36 }, { de: 7.94, a: 8, y: 0.38, pas: 1, l: 0.34, h: 0.26 }], portes: [[6.7, 7.42, -0.62, 0.74]],
    aile: { y: -0.62, diedre: 5, emp: 0, sections: [{ x: 0.75, s: 3.78, c: 2.2, e: 0.17, d: 3 }, { x: 2.57, s: 3.75, c: 2.22, e: 0.16, d: 6 }, { x: 3.7, s: 3.98, c: 1.9, e: 0.15, d: 6 }, { x: 8.0, s: 4.27, c: 0.98, e: 0.12, d: 6 }, { x: 8.3, s: 4.4, c: 0.7, e: 0.07, d: 6 }] },
    turboprops: [{ x: 2.57, avant: 2.3, l: 4.1, lg: 0.8, ht: 0.9, dy: 0.12, helice: 2.44, pales: 4 }],
    derive: { sections: [{ y: 0.35, s: 9.4, c: 2.4 }, { y: 1.1, s: 10.0, c: 2.1 }, { y: 2.45, s: 11.12, c: 1.8 }], arete: [{ y: 0.35, s: 7.5, c: 3.4 }, { y: 0.8, s: 7.5, c: 3.4 }, { y: 1.0, s: 9.3, c: 1.6 }, { y: 1.2, s: 10.05, c: 0.5 }] },
    empennage: stab(2.6, 11.4, 20, [[0.1, 1.55], [2.6, 0.85], [2.8, 0.6, 0.05]], 0),
    bulbe: [11.05, 13.35, 2.46, 2.74, 0.12], antennes: [[5.6, 1, 0.24], [6.3, -1, 0.22]],
    extra: [(m, f, p, surAile) => { // échappements des turbines, de chaque côté des nacelles
      const y = surAile(2.57).y + 0.14;
      for (const c of [1, -1]) for (const d of [1, -1]) m.ajoute(tuyau('metal', [[2.57 * c + d * 0.28, y, 2.0], [2.57 * c + d * 0.5, y + 0.02, 2.08], [2.57 * c + d * 0.54, y, 2.5]], 0.085, { ferme: false }));
      m.ajoute(derive('fuselage', [{ y: -0.75, s: 8.9, c: 0.8, e: 0.05 }, { y: -0.35, s: 8.2, c: 1.9, e: 0.05 }]));
    }],
    train: { sol: -1.85, jambes: [{ x: 0, s: 0.95, haut: -0.6, roue: 0.24, ecart: 0.12 }, { x: 2.57, s: 5.05, haut: -0.45, roue: 0.25, ecart: 0.3 }] },
  }),
  // Planeur : relevé sur le plan libre du Schempp-Hirth Discus (Wikimedia Commons), bouts d'ailes relevés
  glider: () => {
    const R = releve(56.8, 22, 272, 0.03), C = R.C([[22, 0.02, 274, 277], [27, 0.11, 270, 280], [40, 0.2, 264.5, 287], [60, 0.275, 258.5, 292], [85, 0.315, 253.5, 296.5], [108, 0.325, 252, 299], [135, 0.315, 255, 300], [165, 0.25, 264, 300.5], [200, 0.18, 273, 302], [250, 0.13, 283, 304], [300, 0.1, 290, 306], [345, 0.08, 296, 308], [388, 0.035, 299, 309]]);
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 34, pas: 6 }));
    m.symetrique(vitrage(C, R.v([{ s: 47, x: 0.001 }, { s: 127, x: 0.001 }, [126, 262], [121, 273], [90, 275], [60, 274]]), { rond: 0.06, joint: 0.014 }));
    const W = [{ x: 0.2, y: 0.17, s: 1.8, c: 0.92, e: 0.14, d: 3 }, { x: 0.6, y: 0.19, s: 1.8, c: 0.88, e: 0.14, d: 3 }, { x: 3.4, y: 0.35, s: 1.8, c: 0.84, e: 0.14, d: 3 }, { x: 6.05, y: 0.51, s: 2.02, c: 0.6, e: 0.13, d: 4 }, { x: 7.2, y: 0.6, s: 2.3, c: 0.34, e: 0.12, d: 8 }, { x: 7.42, y: 0.66, s: 2.4, c: 0.25, e: 0.11, d: 40 }, { x: 7.5, y: 0.95, s: 2.58, c: 0.13, e: 0.1, d: 75 }];
    m.symetrique(aile('aile', [{ ...W[0], x: 0, y: 0.16 }, ...W]));
    const D = [{ y: -0.42, s: 5.45, c: 1.1, e: 0.1 }, { y: -0.1, s: 5.7, c: 0.86, e: 0.11 }, { y: 0.74, s: 5.92, c: 0.66, e: 0.11 }];
    m.ajoute(derive('derive', D, { n: 12 }));
    m.symetrique(aile('stab', [[0, 5.87, 0.48, 0.11], [1.05, 5.97, 0.33, 0.1], [1.16, 6.05, 0.2, 0.05]].map(([x, s, c, e]) => ({ x, y: 0.76, s, c, e })), { cambre: 0 }));
    m.ajoute(cylindre('noir', [-0.06, -0.47, -1.87], [0.06, -0.47, -1.87], 0.16, 18)).ajoute(cylindre('noir', [-0.03, -0.55, -6.0], [0.03, -0.55, -6.0], 0.07, 12));
    return { maille: m, pieces: feux({ x: 7.45, y: 0.9, s: 2.65 }, [0, 0.4, 6.62], [0.42, 2.2], [-0.5, 2.4]), centre: { s: 2.2, y: 0.05 }, sol: -0.63, ref: { long: 6.6, env: 15 }, plan: planDe(C, { cock: 1.85, der: D, ail: W }) };
  },

  // --- Jets d'affaires ---
  // Jet léger à empennage en T et aile droite (référence : Cessna Citation CJ3, relevé sur une photo de profil)
  citation: () => affaires({
    rel: releve(59.2, 19, 351), nez: 19,
    corps: [[19, 371, 374, 0.05], [30, 363, 383, 0.2], [45, 356, 389, 0.33], [70, 349, 393, 0.48], [100, 342, 396, 0.6], [125, 336, 397, 0.67], [143, 329, 398, 0.71], [165, 313, 398, 0.75], [185, 306, 399, 0.78], [210, 304, 399, 0.8], [260, 304, 399, 0.81], [540, 304, 399, 0.81], [600, 304, 396, 0.76], [660, 306, 385, 0.62], [720, 310, 367, 0.42], [770, 315, 352, 0.25], [812, 322, 340, 0.1]],
    glaces: [[[144, null], [168, 331], [184, 310], [167, null]], [[176, 332], [207, 332], [208, 315], [199, 309], [190, 309]]],
    ref: { long: 15.6, env: 16.3 }, centre: { s: 7.6, y: -0.1 },
    hublots: [{ de: 4.49, a: 7.05, y: 0.47, pas: 0.497, l: 0.24, h: 0.32 }], portes: [[3.65, 4.26, -0.55, 0.72]],
    aile: { y: -0.72, diedre: 4.5, emp: 0, sections: voilure(6.35, 4, [[0.7, 2.75, 0.14, 2], [2.3, 2.15, 0.13, 0.6], [7.9, 1.05, 0.11, -1], [8.15, 0.7, 0.06, -1]]), rails: [[2.6, 1.1, 0.16], [4.4, 1.0, 0.15]], carenage: { y: -0.62, de: 4.7, a: 11, l: 0.95, h: 0.46 } },
    arriere: [{ x: 1.42, y: 0.62, s: 8.3, d: 0.94, l: 2.75 }],
    derive: { sections: deriveDe(10.75, 51, [[0.62, 2.9, 0.1], [0.8, 2.65, 0.1], [2.5, 1.35, 0.1], [2.62, 1.25, 0.08]]), arete: [{ y: 0.6, s: 9.4, c: 3 }, { y: 1.02, s: 11.0, c: 1.4 }] },
    empennage: stab(2.62, 13.05, 17, [[0.1, 1.45], [2.55, 0.85], [2.7, 0.62, 0.05]], 0),
    bulbe: [12.85, 15.0, 2.48, 2.78, 0.11], antennes: [[6.2, 1, 0.26], [5.4, -1, 0.2]],
    train: { sol: -1.5, jambes: [{ x: 0, s: 1.6, haut: -0.55, roue: 0.2, ecart: 0.02 }, { x: 1.85, s: 7.55, haut: -0.45, roue: 0.28, ecart: 0.02 }] },
  }),
  // Citation Excel, Sovereign : aile droite, empennage bas en V ouvert (relevé sur une photo de profil d'un 560XLS)
  c56x: () => affaires({
    rel: releve(58.3, 12, 290, 0.0907), nez: 12,
    corps: [[12, 320, 324, 0.06], [20, 308, 334, 0.24], [35, 297, 342, 0.42], [60, 291, 349, 0.57], [90, 286, 355, 0.69], [115, 283, 359, 0.76], [130, 278, 361, 0.8], [150, 267, 365, 0.84], [180, 257, 369, 0.89], [215, 253, 372, 0.93], [270, 258, 376, 0.95], [560, 284, 396, 0.95], [640, 292, 403, 0.92], [700, 297, 407, 0.82], [765, 304, 398, 0.58], [830, 312, 382, 0.32], [893, 327, 362, 0.09]],
    glaces: [[[126, null], [161, 285], [180, 262], [152, null]], [[168, 286], [189, 287], [196, 266], [186, 264]], [[197, 288], [213, 288], [211, 270], [204, 267]]],
    ref: { long: 15.8, env: 17.2 }, centre: { s: 8.0, y: -0.1 },
    hublots: [{ de: 5.49, a: 8.75, y: 0.48, pas: 0.8, l: 0.27, h: 0.38 }], portes: [[4.39, 5.06, -0.65, 0.86]],
    aile: { y: -0.9, diedre: 4, emp: 0, sections: voilure(6.6, 3, [[0.8, 3.0, 0.14, 2], [2.6, 2.4, 0.13, 0.6], [8.3, 1.05, 0.11, -1], [8.58, 0.7, 0.06, -1]]), rails: [[2.8, 1.2, 0.17], [4.8, 1.1, 0.16]], carenage: { y: -0.8, de: 5.1, a: 12.9, l: 1.12, h: 0.54 } },
    arriere: [{ x: 1.6, y: 0.56, s: 9.35, d: 1.18, l: 3.15 }],
    derive: { sections: deriveDe(12.95, 40, [[0.75, 2.4, 0.1], [1.05, 2.2, 0.1], [3.0, 1.15, 0.1], [3.12, 1.05, 0.07]]), arete: [{ y: 0.85, s: 11.5, c: 3 }, { y: 1.25, s: 13.0, c: 1.4 }] },
    empennage: stab(0.95, 13.35, 20, [[0.15, 1.75], [3.1, 0.95], [3.27, 0.7, 0.05]], 7),
    antennes: [[7.6, 1, 0.26], [5.8, -1, 0.2]],
    extra: [(m) => m.symetrique(aile('fuselage', [{ x: 0.2, y: -0.25, s: 13.0, c: 1.5, e: 0.05, d: -50 }, { x: 0.52, y: -0.62, s: 13.3, c: 1.0, e: 0.05, d: -50 }], { cambre: 0 }))],
    train: { sol: -1.75, jambes: [{ x: 0, s: 1.35, haut: -0.6, roue: 0.22, ecart: 0.02 }, { x: 2.25, s: 8.1, haut: -0.6, roue: 0.29, ecart: 0.02 }] },
  }),
  // Hawker 800 : empennage à mi-dérive, longue arête dorsale carrée (relevé sur une photo de profil)
  h25b: () => affaires({
    rel: releve(57, 22, 336.6, 0.031), nez: 22,
    corps: [[22, 359, 363, 0.05], [35, 348, 373, 0.24], [58, 339, 382, 0.42], [88, 332, 388, 0.58], [108, 327, 391, 0.67], [128, 312, 393, 0.76], [150, 297, 396, 0.85], [175, 289, 398, 0.92], [205, 287, 400, 0.95], [260, 289, 401, 0.965], [540, 297, 408, 0.965], [600, 302, 407, 0.86], [650, 311, 401, 0.66], [700, 326, 391, 0.42], [735, 342, 382, 0.24], [757, 356, 376, 0.12]],
    glaces: [[[113, null], [148, 326], [165, 301], [141, null]], [[165, 325], [189, 324], [189, 303], [174, 302]], [[193, 324], [211, 324], [209, 306], [203, 302], [193, 302]]],
    ref: { long: 15.6, env: 15.7 }, centre: { s: 7.8, y: -0.1 },
    hublots: [{ de: 5.33, a: 8.1, y: 0.32, pas: 0.54, l: 0.25, h: 0.36 }], portes: [[3.62, 4.32, -0.85, 0.52]],
    aile: { y: -1.0, diedre: 2.5, emp: 0.2, sections: voilure(6.3, 21, [[0.8, 3.55, 0.13, 2], [3.0, 2.6, 0.12, 0.6], [7.55, 1.15, 0.1, -1], [7.83, 0.8, 0.06, -1]]), rails: [[2.9, 1.3, 0.17], [4.9, 1.15, 0.16]], carenage: { y: -0.92, de: 4.5, a: 11.4, l: 1.08, h: 0.55 } },
    arriere: [{ x: 1.5, y: 0.1, s: 9.3, d: 1.0, l: 3.2 }],
    derive: { sections: [{ y: 0.0, s: 10.9, c: 1.55, e: 0.08 }, { y: 0.6, s: 10.6, c: 2.35, e: 0.1 }, { y: 1.12, s: 10.95, c: 2.42, e: 0.1 }, { y: 2.95, s: 13.6, c: 1.32, e: 0.1 }, { y: 3.05, s: 13.75, c: 1.18, e: 0.07 }] },
    empennage: stab(2.1, 12.55, 22, [[0.1, 1.7], [2.9, 0.95], [3.05, 0.72, 0.05]], 0),
    antennes: [[7.7, 1, 0.24], [6, -1, 0.2]],
    extra: [(m) => m.ajoute(coque('fuselage', [{ s: 8.85, l: 0.1, h: 0.13, y: 0.98, e: 3.4 }, { s: 9.4, l: 0.11, h: 0.15, y: 0.97, e: 3.4 }, { s: 10.4, l: 0.11, h: 0.22, y: 0.9, e: 3 }, { s: 11.4, l: 0.06, h: 0.2, y: 0.85, e: 2.4 }], { n: 20 })).ajoute(disqueAvant('sombre', 0.075, [0, 1.0, 8.84], 14)),
      (m) => m.ajoute(derive('fuselage', [{ y: -0.72, s: 11.3, c: 0.9, e: 0.05 }, { y: -0.2, s: 10.7, c: 1.9, e: 0.06 }]))],
    train: { sol: -1.9, jambes: [{ x: 0, s: 2.0, haut: -0.7, roue: 0.2, ecart: 0.22 }, { x: 1.35, s: 7.9, haut: -0.7, roue: 0.29, ecart: 0.32 }] },
  }),
  // Jet léger à ailes en flèche et ailettes (référence : Embraer Phenom 300, relevé sur une photo de profil)
  phenom: () => affaires({
    rel: releve(55.2, 899, 294), nez: 899, miroir: true,
    corps: [[899, 347, 351, 0.05], [890, 341, 356, 0.18], [872, 333, 361, 0.34], [845, 320, 363, 0.5], [820, 309, 363, 0.62], [800, 298, 362, 0.69], [782, 282, 361, 0.75], [762, 270, 358, 0.8], [740, 261, 355, 0.83], [700, 251, 350, 0.86], [650, 246, 346, 0.875], [430, 244, 344, 0.875], [380, 243, 342, 0.84], [330, 243, 336, 0.74], [270, 243, 323, 0.56], [205, 246, 303, 0.33], [152, 252, 281, 0.1]],
    glaces: [[[799, null], [768, 293], [752, 273], [777, null]], [[758, 293], [719, 292], [717, 285], [725, 275], [745, 274]]],
    ref: { long: 15.64, env: 15.9 }, centre: { s: 8.0, y: -0.1 },
    hublots: [{ de: 4.55, a: 6.5, y: 0.21, pas: 0.634, l: 0.34, h: 0.37 }, { de: 7.12, a: 7.2, y: 0.23, pas: 1, l: 0.34, h: 0.37 }, { de: 8.15, a: 8.2, y: 0.25, pas: 1, l: 0.34, h: 0.37 }], portes: [[3.42, 4.12, -0.62, 0.72]],
    aile: { y: -0.92, diedre: 2.5, emp: 0.35, sections: voilure(5.95, 26, [[0.8, 3.5, 0.13, 2], [2.6, 2.3, 0.12, 0.6], [7.3, 1.1, 0.1, -1]]), rails: [[2.4, 1.2, 0.17], [4.2, 1.0, 0.15]], ailette: { haut: 0.95, angle: 72, rayon: 0.35, bout: 0.32, fleche: 1.25 }, carenage: { y: -0.75, de: 4.4, a: 11.2, l: 1.02, h: 0.46 } },
    arriere: [{ x: 1.52, y: 0.52, s: 8.95, d: 1.04, l: 2.95 }],
    derive: { sections: deriveDe(11.25, 36, [[0.95, 2.35, 0.1], [1.6, 1.85, 0.1], [2.9, 1.25, 0.1], [3.05, 1.2, 0.08]]), arete: [{ y: 0.8, s: 8.7, c: 4 }, { y: 1.05, s: 9.6, c: 3 }, { y: 1.62, s: 11.65, c: 1.4 }] },
    empennage: stab(3.05, 12.75, 28, [[0.1, 1.6], [2.5, 0.85], [2.65, 0.62, 0.05]], -2),
    bulbe: [12.35, 14.5, 2.78, 3.28, 0.15], antennes: [[7.4, 1, 0.26], [3.6, -1, 0.2]],
    extra: [(m) => m.symetrique(aile('fuselage', [{ x: 0.15, y: 0.0, s: 12.3, c: 1.3, e: 0.05, d: -45 }, { x: 0.55, y: -0.35, s: 12.7, c: 0.8, e: 0.05, d: -45 }], { cambre: 0 }))],
    train: { sol: -1.95, jambes: [{ x: 0, s: 1.65, haut: -0.7, roue: 0.2, ecart: 0.02 }, { x: 1.5, s: 7.95, haut: -0.7, roue: 0.29, ecart: 0.3 }] },
  }),
  // Learjet 35 : réservoirs en bout d'aile (relevé sur le plan trois vues du C-21A, US Air Force, domaine public)
  lj35: () => affaires({
    rel: releve(67.2, 8, 1540), nez: 8,
    corps: [[8, 1579, 1582, 0.03], [20, 1569, 1588, 0.16], [43, 1557, 1590, 0.3], [80, 1546, 1591, 0.47], [118, 1535, 1592, 0.6], [130, 1531, 1593, 0.64], [150, 1515, 1593, 0.69], [168, 1501, 1594, 0.72], [190, 1493, 1594, 0.75], [215, 1488, 1594, 0.77], [260, 1486, 1594, 0.81], [420, 1486, 1594, 0.81], [477, 1485, 1594, 0.77], [540, 1485, 1591, 0.68], [600, 1486, 1583, 0.6], [675, 1489, 1573, 0.53], [790, 1494, 1553, 0.4], [880, 1498, 1539, 0.25], [955, 1501, 1527, 0.08]],
    glaces: [[[132, null, 0.03], [172, 1532], [203, 1524], [213, 1511], [207, 1504], [190, 1501], [165, null, 0.03]]],
    ref: { long: 14.8, env: 12.0 }, centre: { s: 7.4, y: -0.1 },
    hublots: [{ de: 4.55, a: 7.1, y: 0.3, pas: 0.617, l: 0.25, h: 0.32 }], portes: [[3.38, 4.38, -0.78, 0.55]],
    aile: { y: -0.5, diedre: 2.4, emp: 0.35, sections: [{ x: 0.83, s: 6.47, c: 2.52, e: 0.11, v: 2 }, { x: 3.1, s: 7.12, c: 1.95, e: 0.11 }, { x: 4.6, s: 7.58, c: 1.55, e: 0.1 }, { x: 5.42, s: 7.6, c: 1.56, e: 0.1 }], carenage: { y: -0.55, s: 8.0, l: 0.82, h: 0.32, long: 2.4 } },
    arriere: [{ x: 1.22, y: 0.47, s: 8.1, d: 0.94, l: 2.62 }],
    derive: { sections: deriveDe(11.55, 38, [[0.75, 2.35, 0.1], [1.2, 2.25, 0.1], [2.2, 1.75, 0.1], [2.36, 1.55, 0.07]]), arete: [{ y: 0.55, s: 10.1, c: 3 }, { y: 0.95, s: 10.35, c: 2.4 }, { y: 1.22, s: 11.75, c: 1.2 }] },
    empennage: stab(2.15, 12.85, 27, [[0.1, 1.55], [2.0, 0.95], [2.23, 0.62, 0.05]], -1),
    bulbe: [12.6, 14.75, 1.98, 2.36, 0.1], antennes: [[4.6, 1, 0.22], [6.3, -1, 0.2]],
    extra: [(m) => { // réservoirs de bout d'aile, avec leur petite dérive
      const y = -0.33;
      m.symetrique(revolution('fuselage', [[0, 0.02], [0.12, 0.1], [0.4, 0.18], [0.9, 0.245], [1.5, 0.272], [2.4, 0.265], [3.1, 0.21], [3.6, 0.13], [4.0, 0.03]], [5.57, y, 5.66], 20));
      m.symetrique(aile('aile', [{ x: 5.62, y, s: 9.25, c: 0.62, e: 0.06, d: 15 }, { x: 6.02, y: y + 0.08, s: 9.68, c: 0.34, e: 0.06, d: 15 }], { cambre: 0 }));
      m.symetrique(aile('fuselage', [{ x: 0.12, y: -0.1, s: 11.4, c: 1.7, e: 0.05, d: -45 }, { x: 0.45, y: -0.42, s: 12.3, c: 0.8, e: 0.05, d: -45 }], { cambre: 0 }));
    }],
    train: { sol: -1.42, jambes: [{ x: 0, s: 1.7, haut: -0.6, roue: 0.22, ecart: 0.02 }, { x: 1.25, s: 7.9, haut: -0.5, roue: 0.23, ecart: 0.24 }] },
  }),
  // Fuselage fin, nez long et quilles sous la queue (référence : Learjet 45)
  learjet: () => jet({
    nez: [[0, -0.57, -0.64, 0.05], [0.2, -0.42, -0.72, 0.18], [0.39, -0.3, -0.75, 0.28], [0.79, -0.13, -0.785, 0.45], [1.18, 0.03, -0.81, 0.57], [1.5, 0.11, -0.82, 0.645], [1.81, 0.23, -0.825, 0.705], [2.13, 0.42, -0.835, 0.75], [2.44, 0.64, -0.84, 0.79], [2.84, 0.79, -0.84, 0.82], [3.47, 0.84, -0.84, 0.84]],
    vitres: [[[1.82, null, 0.05], [2.68, 0.32], [2.8, 0.6], [2.36, null, 0.05]], [[2.77, 0.33], [3.02, 0.4], [3.07, 0.63], [2.88, 0.615]]],
    L: 17.0, R: 0.84, kn: 1.2, kq: 0.95, ref: { long: 17.6, env: 14.6 }, centre: { s: 9.3, y: -0.1 },
    hublots: [{ de: 4.5, a: 10.4, angle: 70, pas: 0.8, l: 0.32, h: 0.4 }], portes: [[3.24, 3.86, -0.5, 0.62]],
    aile: { y: -0.62, diedre: 3, emp: 0.4, sections: voilure(7.3, 22, [[0.75, 3.1, 0.12, 2], [2.8, 2.1, 0.11, 0.6], [6.7, 1.1, 0.1, -1]]), ailette: { haut: 0.95, angle: 72, rayon: 0.2, bout: 0.4, fleche: 0.9 }, carenage: { y: -0.65, s: 9.0, l: 0.88, h: 0.34, long: 2.6 } },
    arriere: [{ x: 1.5, y: 0.45, s: 11.1, d: 1.0, l: 2.9 }],
    derive: { sections: deriveDe(13.0, 46, [[0.6, 3.0, 0.1], [1.0, 2.7, 0.1], [2.9, 1.6, 0.1], [3.0, 1.45, 0.08]]), arete: [{ y: 0.65, s: 11.8, c: 2.6 }, { y: 1.2, s: 13.6, c: 1.3 }] },
    empennage: stab(2.95, 14.9, 28, [[0.1, 1.5], [2.1, 0.75], [2.2, 0.55, 0.05]], -2),
    extra: [(m) => m.ajoute(bulbeDe(14.6, 16.9, 2.78, 3.14, 0.11)), (m) => m.symetrique(aile('fuselage', [{ x: 0.18, y: 0.1, s: 14.2, c: 2.2, e: 0.04, d: -40 }, { x: 0.8, y: -0.5, s: 15.8, c: 0.8, e: 0.05, d: -40 }], { cambre: 0 }))],
    train: { sol: -1.55, jambes: [{ x: 0, s: 1.85, haut: -0.6, roue: 0.2, ecart: 0.22 }, { x: 1.4, s: 9.9, haut: -0.5, roue: 0.26, ecart: 0.26 }] },
  }),
  // Long-courrier privé à six grands hublots ovales (relevé sur un plan trois vues libre de la famille Gulfstream V)
  gulfstream: () => affaires({
    rel: releve(49.05, 21, 259), nez: 21,
    corps: [[21, 285, 289, 0.05], [35, 276, 297, 0.26], [55, 264, 304, 0.45], [81, 251, 310, 0.63], [106, 240, 314, 0.8], [125, 228, 316, 0.9], [145, 213, 317, 0.99], [165, 204, 317, 1.07], [190, 201, 317, 1.15], [220, 201, 317, 1.19], [860, 201, 317, 1.19], [950, 201, 317, 1.12], [1020, 203, 309, 0.98], [1100, 209, 293, 0.78], [1180, 217, 275, 0.52], [1250, 225, 259, 0.28], [1300, 233, 249, 0.1]],
    glaces: [[[108, null, 0.03], [130, 239], [156, 217], [141, null, 0.03]], [[136, 239], [163, 239], [169, 218], [162, 217]], [[168, 238], [187, 238], [180, 219], [174, 219]]],
    ref: { long: 29.4, env: 28.5 }, centre: { s: 14.9, y: -0.15 },
    hublots: [{ de: 7.56, a: 13.8, y: 0.16, pas: 1.234, l: 0.7, h: 0.53 }], portes: [[4.97, 5.93, -0.85, 0.92]],
    aile: { y: -1.22, diedre: 2, emp: 0.35, sections: [{ x: 1.2, s: 11.0, c: 6.0, e: 0.12, v: 2 }, { x: 4.6, s: 13.0, c: 4.72, e: 0.11, v: 0.6 }, { x: 9, s: 15.55, c: 3.1, e: 0.1, v: 0 }, { x: 13.4, s: 18.15, c: 1.66, e: 0.09, v: -1 }], rails: [[3.4, 2.2, 0.24], [6.3, 1.8, 0.22]], ailette: { haut: 1.65, angle: 75, rayon: 0.42, bout: 0.28, fleche: 1.02 }, carenage: { y: -1.12, de: 9.2, a: 19.6, l: 1.36, h: 0.62 } },
    arriere: [{ x: 2.25, y: 0.67, s: 17.88, d: 1.94, l: 5.5 }],
    derive: { sections: [{ y: 0.75, s: 21.4, c: 4.6, e: 0.1 }, { y: 1.95, s: 22.45, c: 4.0, e: 0.1 }, { y: 3.75, s: 24.05, c: 3.2, e: 0.1 }, { y: 4.0, s: 24.3, c: 3.05, e: 0.1 }], arete: [{ y: 1.0, s: 19.6, c: 5 }, { y: 1.6, s: 21.3, c: 3.2 }, { y: 2.0, s: 22.6, c: 1.4 }] },
    empennage: { y: 4.16, diedre: -0.5, sections: [{ x: 0.12, s: 24.65, c: 3.0 }, { x: 5.1, s: 27.9, c: 1.42 }, { x: 5.36, s: 28.3, c: 1.08, e: 0.05 }] },
    bulbe: [24.0, 28.6, 3.62, 4.62, 0.2], antennes: [[9.4, 1, 0.34], [11.5, -1, 0.3]],
    train: { sol: -2.75, jambes: [{ x: 0, s: 2.33, haut: -1.0, roue: 0.27, ecart: 0.32 }, { x: 2.2, s: 15.95, haut: -0.95, roue: 0.45, ecart: 0.5 }] },
  }),
  // Long-courrier privé à cabine large (référence : Bombardier Global)
  global: () => jet({
    nez: [[0, -0.63, -0.75, 0.07], [0.3, -0.36, -0.89, 0.29], [0.61, -0.16, -0.96, 0.46], [1.22, 0.14, -1.07, 0.72], [1.82, 0.37, -1.16, 0.91], [2.31, 0.51, -1.21, 1.03], [2.79, 0.79, -1.25, 1.13], [3.28, 1.05, -1.27, 1.2], [3.77, 1.21, -1.31, 1.26], [4.38, 1.29, -1.33, 1.3], [5.35, 1.34, -1.34, 1.34]],
    vitres: [[[2.43, null, 0.05], [3.27, 0.57], [3.62, 0.91], [3, null, 0.05]], [[3.39, 0.57], [4.75, 0.52], [4.77, 0.91], [3.77, 0.925]]],
    L: 29.0, R: 1.34, kn: 1.02, ref: { long: 30.3, env: 28.7 }, centre: { s: 15.4, y: -0.15 },
    hublots: [{ de: 7.0, a: 17.7, y: 0.36, pas: 0.82, l: 0.33, h: 0.47 }], portes: [[5.0, 5.9, -0.9, 1.05]],
    aile: { y: -0.95, diedre: 3, emp: 0.45, sections: voilure(10.6, 34, [[1.15, 7.0, 0.12, 2], [4.4, 4.4, 0.11, 0.6], [9, 2.7, 0.1, 0], [13.2, 1.4, 0.09, -1]]), ailette: { haut: 1.45, angle: 72, rayon: 0.4, bout: 0.38, fleche: 0.95 }, carenage: { y: -1.05, de: 9.2, a: 20.8, l: 1.5, h: 0.72 }, rails: [[3.2, 2.4, 0.3], [6, 2, 0.27], [8.8, 1.6, 0.24]] },
    arriere: [{ x: 2.4, y: 0.6, s: 18.6, d: 1.78, l: 5.1 }], antennes: [[8.6, 1, 0.34], [15, 1, 0.3], [10.5, -1, 0.3]],
    derive: { sections: deriveDe(22.2, 42, [[0.95, 5.2, 0.11], [1.5, 4.7, 0.11], [4.9, 3.2, 0.1], [5.1, 2.9, 0.08]]), arete: [{ y: 1.05, s: 20.4, c: 4.6 }, { y: 1.8, s: 23, c: 2.2 }] },
    empennage: stab(5.02, 26.0, 32, [[0.15, 3.0], [4.8, 1.35], [5.0, 1.0, 0.05]], -3),
    extra: [(m) => m.ajoute(bulbeDe(25.5, 29.6, 4.6, 5.32, 0.2))],
    train: { sol: -2.35, jambes: [{ x: 0, s: 4.1, haut: -1.0, roue: 0.27, ecart: 0.34 }, { x: 2.1, s: 16.6, haut: -0.9, roue: 0.44, ecart: 0.5 }] },
  }),
  // Cabine large et courte (référence : Bombardier Challenger 600)
  cl60: () => jet({
    nez: [[0, -0.63, -0.75, 0.07], [0.28, -0.36, -0.89, 0.29], [0.57, -0.16, -0.96, 0.46], [1.14, 0.14, -1.07, 0.72], [1.7, 0.37, -1.16, 0.91], [2.16, 0.51, -1.21, 1.03], [2.61, 0.79, -1.25, 1.13], [3.07, 1.05, -1.27, 1.2], [3.52, 1.21, -1.31, 1.26], [4.09, 1.29, -1.33, 1.3], [5, 1.34, -1.34, 1.34]],
    vitres: [[[2.27, null, 0.05], [3.06, 0.57], [3.38, 0.91], [2.8, null, 0.05]], [[3.17, 0.57], [4.44, 0.52], [4.46, 0.91], [3.52, 0.925]]],
    L: 20.0, R: 1.34, kn: 0.95, kq: 0.85, ref: { long: 20.9, env: 19.6 }, centre: { s: 10.8, y: -0.15 },
    hublots: [{ de: 6.7, a: 11.9, y: 0.32, pas: 0.8, l: 0.32, h: 0.45 }], portes: [[4.85, 5.8, -0.95, 1.05]],
    aile: { y: -0.95, diedre: 2.5, emp: 0.4, sections: voilure(7.4, 27, [[1.15, 5.0, 0.13, 2], [3.6, 3.1, 0.11, 0.6], [9.0, 1.35, 0.1, -1]]), ailette: { haut: 1.1, angle: 72, rayon: 0.3, bout: 0.4, fleche: 0.9 }, carenage: { y: -1.05, de: 6.2, a: 15.0, l: 1.46, h: 0.58 }, rails: [[2.8, 2, 0.28], [5.2, 1.7, 0.25], [7.4, 1.4, 0.2]] },
    arriere: [{ x: 2.3, y: 0.62, s: 12.4, d: 1.55, l: 4.2 }], antennes: [[5.9, 1, 0.32], [9.2, 1, 0.28], [7.5, -1, 0.26]],
    derive: { sections: deriveDe(14.6, 42, [[0.95, 4.4, 0.11], [1.4, 4.0, 0.11], [4.0, 2.6, 0.1], [4.2, 2.4, 0.08]]), arete: [{ y: 1.05, s: 13.2, c: 3.6 }, { y: 1.7, s: 15.4, c: 1.8 }] },
    empennage: stab(4.12, 17.4, 30, [[0.15, 2.3], [3.0, 1.15], [3.15, 0.85, 0.05]], -2),
    extra: [(m) => m.ajoute(bulbeDe(16.95, 20.0, 3.75, 4.4, 0.18))],
    train: { sol: -2.2, jambes: [{ x: 0, s: 2.9, haut: -1.0, roue: 0.23, ecart: 0.3 }, { x: 1.7, s: 11.8, haut: -0.9, roue: 0.36, ecart: 0.42 }] },
  }),
  falcon3: () => falcon(),
  // Falcon 2000 : dérive coiffée d'un long capuchon, empennage bas en V inversé (relevé sur une photo de profil)
  falcon2: () => affaires({
    rel: releve(45, 937, 338), nez: 937, miroir: true,
    corps: [[937, 355, 359, 0.05], [928, 349, 365, 0.24], [912, 342, 371, 0.45], [895, 336, 375, 0.6], [878, 330, 380, 0.74], [862, 324, 383, 0.84], [846, 312, 386, 0.93], [828, 302, 389, 1.02], [805, 295, 391, 1.1], [765, 287, 394, 1.18], [720, 281, 396, 1.24], [670, 279, 397, 1.26], [420, 279, 397, 1.26], [340, 279, 395, 1.2], [280, 282, 385, 1.0], [220, 287, 364, 0.74], [160, 294, 337, 0.42], [115, 302, 316, 0.12]],
    glaces: [[[861, null, 0.03], [835, 322], [818, 304], [834, null, 0.03]], [[830, 322], [808, 321], [805, 304], [814, 303]], [[803, 321], [781, 320], [786, 306], [800, 303]]],
    ref: { long: 20.2, env: 21.4 }, centre: { s: 10.6, y: -0.15 },
    hublots: [{ de: 5.91, a: 9.95, y: 0.35, pas: 0.494, l: 0.27, h: 0.37 }], portes: [[4.2, 5.0, -0.85, 0.95]],
    aile: { y: -1.0, diedre: 3, emp: 0.45, sections: voilure(7.6, 32, [[1.05, 5.4, 0.125, 2], [3.6, 3.2, 0.11, 0.6], [6.6, 2.1, 0.1, 0], [9.7, 1.2, 0.1, -1]]), rails: [[2.8, 1.8, 0.24], [5.2, 1.5, 0.2]], ailette: { haut: 1.3, angle: 76, rayon: 0.45, bout: 0.34, fleche: 0.95 }, carenage: { y: -1.0, de: 6.2, a: 14.8, l: 1.36, h: 0.52 } },
    arriere: [{ x: 2.05, y: 0.64, s: 12.7, d: 1.3, l: 3.5 }],
    derive: { sections: [{ y: 0.7, s: 13.7, c: 3.85, e: 0.1 }, { y: 1.29, s: 14.15, c: 3.45, e: 0.1 }, { y: 1.8, s: 14.85, c: 2.9, e: 0.1 }, { y: 2.44, s: 15.45, c: 2.45, e: 0.1 }, { y: 4.45, s: 16.7, c: 1.55, e: 0.1 }], arete: [{ y: 0.95, s: 12.4, c: 3.6 }, { y: 1.4, s: 14.2, c: 1.6 }] },
    empennage: stab(1.98, 15.55, 38, [[0.15, 2.5], [3.7, 1.1], [3.9, 0.8, 0.05]], -7),
    bulbe: [16.45, 18.5, 4.32, 4.75, 0.14], antennes: [[7, 1, 0.3], [4.6, -1, 0.24]],
    train: { sol: -2.1, jambes: [{ x: 0, s: 3.24, haut: -0.9, roue: 0.23, ecart: 0.28 }, { x: 2.0, s: 10.2, haut: -0.8, roue: 0.35, ecart: 0.44 }] },
  }),

  // Quadriréacteur régional à ailes hautes (référence : BAe 146 / Avro RJ85)
  b146: () => avion({
    ref: { long: 28.6, env: 26.3 }, centre: { s: 13.1, y: 0.4 },
    fuselage: { coupes: [[0, -0.62, -0.84, 0.12], [0.3, -0.33, -1.07, 0.5], [0.7, -0.1, -1.21, 0.8], [1.2, 0.13, -1.34, 1.08], [1.7, 0.31, -1.45, 1.28], [2.1, 0.6, -1.53, 1.42], [2.6, 1.05, -1.62, 1.55], [3.2, 1.47, -1.71, 1.67], [4.2, 1.78, -1.78, 1.77], [19.5, 1.78, -1.78, 1.78], [22, 1.76, -1.3, 1.6], [24.5, 1.65, -0.45, 1.2], [26.4, 1.45, 0.2, 0.75], [27.4, 1.25, 0.55, 0.4]] },
    vitres: [[[1.83, null, 0.05], [2.38, 0.35], [2.75, 0.77], [2.32, null, 0.05]], [[2.5, 0.29], [3.17, 0.14], [3.25, 0.74], [2.92, 0.76]], [[3.31, 0.14], [3.6, 0.16], [3.75, 0.34], [3.74, 0.68], [3.56, 0.76], [3.38, 0.75]]],
    hublots: [{ de: 6.2, a: 19.8, y: 0.5, pas: 0.75 }], portes: [[4.7, 5.52, -0.85, 0.88], [20.4, 21.2, -1.0, 0.9]],
    aile: { y: 1.72, diedre: -3, emp: 0.2, sections: voilure(9.9, 17, [[1.5, 4.5, 0.15, 2], [5, 3.6, 0.13, 0.6], [12.9, 1.6, 0.11, -1], [13.15, 1.1, 0.05, -1]]), rails: [[3], [6.2], [9.4]], carenage: { y: 1.7, s: 12.2, l: 1.4, h: 0.5, long: 4.0 } },
    reacteurs: [{ x: 4.3, d: 1.35, l: 3.2, bas: 1.0, avant: 1.9, type: 'mixte', pales: 28 }, { x: 7.7, d: 1.35, l: 3.2, bas: 0.95, avant: 1.9, type: 'mixte', pales: 28 }],
    derive: { sections: deriveDe(20.9, 34, [[1.4, 5.3, 0.11], [2.2, 4.8, 0.11], [5.7, 3.4, 0.1], [5.9, 3.2, 0.08]]), arete: [{ y: 1.6, s: 19, c: 4 }, { y: 2.6, s: 21.6, c: 2 }] },
    empennage: stab(5.85, 24.6, 20, [[0.2, 2.9], [5.3, 1.5], [5.5, 1.1, 0.05]], -2),
    extra: [(m) => m.symetrique(ellipsoide('fuselage', [1.35, -1.5, 13.2], [0.75, 0.5, 3.0]))],
    train: { sol: -2.75, jambes: [{ x: 0, s: 2.2, haut: -1.3, roue: 0.33, ecart: 0.4 }, { x: 2.3, s: 13.6, haut: -1.4, roue: 0.5, ecart: 0.6 }] },
  }),

  // --- Hélicoptères ---
  // Airbus H135 : mesuré sur le plan libre « Eurocopter EC135 orthographical image » (Wikimedia Commons)
  heli: () => {
    const P = releve(137.5, 285, 350), { S, Y } = P;
    return helico({
      ref: { long: 12.2, env: 10.4 }, cock: S(480),
      C: P.C([[285, 0.16, 376, 398], [293, 0.34, 360, 412], [310, 0.5, 342, 424, 2.1], [340, 0.64, 318, 441, 2.3], [380, 0.74, 293, 463, 2.5], [430, 0.79, 267, 478, 2.7], [485, 0.805, 249, 487, 2.9], [540, 0.81, 224, 489, 2.9], [616, 0.81, 204, 490, 2.9], [750, 0.8, 195, 494, 2.9], [830, 0.79, 195, 486, 2.8], [900, 0.74, 203, 457, 2.7], [955, 0.58, 214, 424, 2.5], [1010, 0.36, 232, 385, 2.4], [1060, 0.22, 247, 338, 2.3], [1110, 0.2, 253, 327], [1350, 0.185, 262, 322], [1420, 0.12, 268, 322], [1470, 0.06, 280, 320]]),
      coques: [['fuselage', P.C([[652, 0.12, 188, 210], [668, 0.3, 170, 212], [697, 0.36, 159, 212, 2.6], [800, 0.34, 149, 212, 2.6], [845, 0.24, 160, 212], [862, 0.08, 188, 208]])]],
      vitres: [
        [P.v([{ s: 288, x: 0.035 }, { s: 498, x: 0.035 }, [516, 257], [480, 270], [440, 300], [388, 374], [366, 388], [290, 388]])], // pare-brise
        [P.v([[295, 397], [374, 397], [378, 404], [352, 447], { s: 345, b: 0.2 }, { s: 300, b: 0.2 }])], // vitre basse
        [P.v([[414, 381], [432, 352], [462, 308], [492, 283], [530, 283], [530, 361]])], [P.v([[548, 283], [657, 284], [657, 360], [562, 367], [548, 360]])], [P.v([[700, 285], [763, 287], [737, 354], [698, 354]])],
      ],
      portes: [[P.v([[384, 408], [440, 312], [494, 273], [537, 273], [537, 438], [405, 438]])], [P.v([[539, 273], [670, 273], [670, 438], [539, 438]])], [P.v([[838, 440], [900, 354], [940, 345], [1050, 345], [905, 450]])]],
      rotor: { d: 10.4, pales: 4, corde: 0.29, pied: 0.85, bout: 'rond', s: 3.2, y: Y(134), mat: 0.15, tete: { r: 0.3, coiffe: [0.42, 0.18, 0.05] } }, socle: Y(165),
      fenestron: { s: S(1548), y: Y(270), r: 0.5, bord: P.v([[1405, 262], [1465, 172], [1533, 72], [1553, 50], [1574, 41], [1681, 41], [1660, 98], [1632, 170], [1632, 188], [1640, 204], [1687, 263], [1687, 292], [1642, 330], [1612, 395], [1590, 410], [1524, 414], [1503, 405], [1476, 351], [1397, 318]]), ep: 0.16 },
      contourDerive: [{ y: Y(318), s: S(1397), c: 1.8 }, { y: Y(262), s: S(1405), c: 2.05 }, { y: Y(172), s: S(1465), c: 1.2 }, { y: Y(72), s: S(1533), c: 1.0 }, { y: Y(41), s: S(1574), c: 0.78 }],
      plans: [{ sections: [{ x: 0, y: Y(287), s: 7.55, c: 0.5, e: 0.13 }, { x: 1.27, y: Y(287), s: 7.55, c: 0.5, e: 0.13 }] }],
      patins: { x: 1.02, y: Y(546), a: S(417), b: S(818), avant: S(497), arriere: S(775), ventre: Y(486), marche: Y(504) },
      extra: [(m) => {
        m.symetrique(bout2(P, 1.29, [[252, 1359, 1404], [297, 1327, 1390], [372, 1376, 1416]]));
        m.symetrique(tuyau('metal', [[0.26, Y(236), S(925)], [0.38, Y(238), S(985)], [0.47, Y(236), S(1030)]], 0.17, { n: 18, ferme: false })).symetrique(disqueArriere('sombre', 0.165, [0.44, Y(237), S(1016)], 18)); // tuyères
      }],
      feux: { bout: { x: 1.31, y: Y(287), s: S(1370) }, queue: [0, Y(275), S(1690)], haut: [Y(38), S(1630)], bas: [Y(495), S(640)] },
    });
  },
  // Airbus H145 / EC145 : proportions prises sur des photos libres (Wikimedia Commons), rotor de queue en haut de la dérive
  h145: () => {
    const C = coupes([[0, 0.12, -0.3, -0.48], [0.06, 0.34, -0.2, -0.6], [0.25, 0.56, -0.05, -0.74, 2.2], [0.6, 0.74, 0.18, -0.88, 2.4, -0.3], [1.0, 0.82, 0.42, -0.95, 2.6, -0.25], [1.5, 0.86, 0.66, -0.98, 2.8, -0.2], [2.0, 0.87, 0.8, -1.0, 3], [2.6, 0.87, 0.84, -1.0, 3.1], [4.2, 0.87, 0.84, -0.98, 3.1], [4.8, 0.84, 0.84, -0.86, 3], [5.3, 0.74, 0.84, -0.5, 2.8], [5.7, 0.55, 0.83, -0.05, 2.6], [6.05, 0.34, 0.8, 0.26, 2.4], [6.6, 0.22, 0.76, 0.34], [8.9, 0.17, 0.74, 0.42], [9.3, 0.08, 0.72, 0.5]]);
    return helico({
      ref: { long: 13, env: 11 }, cock: 1.6, C,
      coques: [['fuselage', coupes([[1.7, 0.15, 0.84, 0.7], [2.0, 0.45, 1.0, 0.6], [2.5, 0.62, 1.2, 0.6, 2.8], [3.2, 0.66, 1.32, 0.6, 2.9], [4.4, 0.66, 1.3, 0.6, 2.9], [5.1, 0.6, 1.2, 0.6, 2.8], [5.4, 0.45, 1.05, 0.65], [5.5, 0.3, 0.95, 0.7]])]],
      vitres: [
        [[{ s: 0.36, x: 0.05 }, { s: 1.62, x: 0.05 }, [1.8, 0.62], [1.42, 0.46], [1.0, 0.02], [0.72, -0.16], [0.42, -0.2]]], // pare-brise
        [[[0.36, -0.28], [0.72, -0.24], [1.02, -0.06], [1.12, -0.36], [0.72, -0.58]]], // vitre basse
        [[[1.12, 0.0], [1.52, 0.42], [1.86, 0.58], [2.02, 0.58], [2.02, -0.2], [1.24, -0.22]]], [[[2.12, 0.58], [3.1, 0.58], [3.1, -0.18], [2.12, -0.2]]], [[[3.2, 0.58], [4.05, 0.58], [4.05, -0.16], [3.2, -0.18]]], [[[4.15, 0.58], [4.95, 0.55], [4.72, -0.05], [4.15, -0.14]], { rond: 0.12 }],
      ],
      portes: [[[[1.0, -0.3], [1.5, 0.52], [1.86, 0.68], [2.07, 0.68], [2.07, -0.8], [1.15, -0.8]]], [[[2.09, 0.68], [3.15, 0.68], [3.15, -0.82], [2.09, -0.82]]]],
      rotor: { d: 11, pales: 4, corde: 0.32, pied: 1.0, bout: 'rond', s: 3.35, y: 1.72, mat: 0.12, tete: { r: 0.26, coiffe: [0.3, 0.12, 0.08], bielle: 0.26, fourche: 1, amortisseur: 1 } }, socle: 1.25,
      derive: [{ y: 0.42, s: 8.55, c: 1.2, e: 0.2 }, { y: 0.8, s: 8.8, c: 1.0, e: 0.2 }, { y: 1.75, s: 9.65, c: 0.62, e: 0.24 }, { y: 1.85, s: 9.78, c: 0.45, e: 0.16 }],
      queue: { d: 1.96, pales: 2, corde: 0.2, x: 0.36, y: 1.62, s: 9.95, rouge: true, tete: { r: 0.1, h: 0.07 } },
      plans: [{ sections: [{ x: 0, y: 0.5, s: 8.25, c: 0.62, e: 0.13 }, { x: 1.55, y: 0.5, s: 8.35, c: 0.56, e: 0.12 }] }],
      patins: { x: 1.15, y: -1.62, a: 0.75, b: 4.7, avant: 1.75, arriere: 3.9, ventre: -1.0, r: 0.045, marche: -1.22 },
      extra: [(m) => {
        m.symetrique(new Maille().ajoute(derive('derive', [{ y: -0.12, s: 9.15, c: 0.55, e: 0.09 }, { y: 0.45, s: 8.55, c: 0.85, e: 0.09 }, { y: 1.35, s: 9.3, c: 0.55, e: 0.09 }]), ([x, y, z]) => [x + 1.57, y, z])); // dérives latérales
        m.symetrique(tuyau('metal', [[0.36, 1.12, 5.1], [0.42, 1.14, 5.45], [0.5, 1.16, 5.72]], 0.17, { n: 18, ferme: false })).symetrique(disqueArriere('sombre', 0.165, [0.47, 1.15, 5.62], 18));
        m.symetrique(vitrage(coupes([[1.7, 0.15, 0.84, 0.7], [2.0, 0.45, 1.0, 0.6], [2.5, 0.62, 1.2, 0.6, 2.8], [3.2, 0.66, 1.32, 0.6, 2.9]]), [{ s: 2.08, x: 0.12 }, { s: 2.08, x: 0.4 }, { s: 2.42, x: 0.48 }, { s: 2.42, x: 0.16 }], { mat: 'sombre', joint: 0, rond: 0.1 })); // prises d'air
        m.ajoute(tuyau('jambe', [[0, 0.42, 9.0], [0, -0.1, 9.55], [0, -0.2, 9.9]], 0.022)); // béquille de queue
      }],
      feux: { bout: { x: 1.6, y: 0.5, s: 8.7 }, queue: [0, 0.6, 10.1], haut: [1.92, 10.0], bas: [-1.04, 3] },
    });
  },
  // Airbus Dauphin : mesuré sur le plan libre « Eurocopter AS365 Dauphin orthographical image » (Wikimedia Commons)
  dauphin: () => {
    const P = releve(81, 863, 890), { S, Y } = P;
    return helico({
      ref: { long: 13.7, env: 11.94 }, cock: S(1010),
      C: P.C([[863, 0.12, 926, 942], [868, 0.28, 918, 948], [880, 0.38, 911, 951], [900, 0.47, 903, 954, 2.2], [922, 0.55, 896, 957, 2.4], [946, 0.64, 888, 960, 2.6], [975, 0.76, 862, 964, 2.7, 918], [1005, 0.87, 836, 967, 2.9, 908], [1030, 0.93, 824, 968, 3, 902], [1060, 0.97, 818, 970, 3.1], [1110, 1.02, 816, 971, 3.2], [1200, 1.03, 818, 971, 3.2], [1250, 0.98, 822, 969, 3.1], [1290, 0.9, 827, 965, 3], [1390, 0.72, 840, 955, 2.8], [1482, 0.56, 848, 941, 2.6], [1560, 0.42, 858, 929, 2.4], [1640, 0.29, 866, 920, 2.2], [1700, 0.2, 872, 920], [1735, 0.1, 878, 916]]),
      coques: [
        ['fuselage', P.C([[1108, 0.2, 800, 820], [1118, 0.42, 798, 834], [1140, 0.55, 789, 845], [1160, 0.68, 783, 850, 2.6], [1225, 0.76, 779, 855, 2.7], [1300, 0.74, 785, 858, 2.6], [1375, 0.6, 793, 860, 2.4], [1420, 0.48, 806, 862], [1482, 0.3, 838, 864]])],
        ['fuselage', P.C([[1160, 0.12, 777, 790], [1170, 0.28, 762, 795], [1200, 0.41, 750, 800, 2.5], [1240, 0.42, 743, 800, 2.5], [1305, 0.35, 756, 800], [1350, 0.24, 773, 800], [1377, 0.1, 788, 800]])],
        ['fuselage', P.C([[1150, 0.2, 783, 811, 2, null, 0.69], [1164, 0.28, 775, 819, 2.3, null, 0.69], [1200, 0.26, 776, 822, 2, null, 0.62], [1250, 0.1, 786, 818, 2, null, 0.5]]), true, 22],
      ],
      vitres: [
        [P.v([{ s: 950, x: 0.05 }, { s: 1003, x: 0.05 }, [1026, 843], [998, 897], [957, 887]])], [P.v([{ s: 1022, x: 0.16 }, { s: 1066, x: 0.16 }, { s: 1066, x: 0.74 }, { s: 1016, x: 0.7 }])],
        [P.v([[1004, 896], [1029, 844], [1058, 843], [1046, 897]])], [P.v([[923, 903], [952, 891], [994, 903], [977, 933], [923, 934]])], [P.v([[1002, 905], [1036, 908], [1029, 933], [986, 933]])],
        [P.v([[1052, 896], [1068, 846], [1147, 847], [1137, 896]])], [P.v([[1155, 892], [1163, 845], [1221, 846], [1214, 893]])],
      ],
      portes: [[P.v([[1034, 940], [1062, 840], [1154, 840], [1133, 940]])], [P.v([[1139, 940], [1160, 840], [1247, 840], [1245, 940]])], [P.v([[1052, 943], [1156, 943], [1156, 966], [1052, 966]])]],
      rotor: { d: 11.94, pales: 4, corde: 0.4, pied: 1.0, bout: 'rond', sens: -1, s: S(1212), y: Y(731), mat: 0.13, tete: { r: 0.3, coiffe: [0.28, 0.13, 0.12, 'metal'], bielle: 0.17, amortisseur: 1 } }, socle: Y(752),
      fenestron: { s: S(1739), y: Y(880), r: 0.55, pales: 11, bord: P.v([[1640, 862], [1680, 846], [1700, 818], [1775, 705], [1785, 699], [1833, 699], [1838, 706], [1801, 822], [1830, 884], [1800, 915], [1760, 935], [1700, 941], [1655, 919]]), ep: 0.17, sens: -1 },
      contourDerive: [{ y: Y(915), s: S(1655), c: 1.75 }, { y: Y(862), s: S(1655), c: 1.95 }, { y: Y(818), s: S(1700), c: 1.27 }, { y: Y(705), s: S(1775), c: 0.78 }, { y: Y(699), s: S(1785), c: 0.6 }],
      plans: [{ sections: [{ x: 0, y: Y(884), s: S(1611), c: 0.65, e: 0.12 }, { x: 1.55, y: Y(884), s: S(1611), c: 0.65, e: 0.12 }] }],
      train: { sol: Y(1003), jambes: [{ x: 0, s: S(958), haut: Y(955), roue: 0.17, ecart: 0.2 }, { x: 0.97, s: S(1264), haut: Y(960), roue: 0.21, ecart: 0.02 }] },
      extra: [(m) => {
        m.symetrique(bout2(P, 1.57, [[843, 1652, 1688], [926, 1580, 1647], [949, 1594, 1636]]));
        m.symetrique(disqueAvant('sombre', 0.18, [0.69, Y(797), S(1149)], 20)); // entrées d'air
        m.symetrique(tuyau('metal', [[0.16, Y(818), S(1360)], [0.2, Y(814), S(1385)], [0.29, Y(811), S(1408)]], 0.17, { n: 18, ferme: false })).symetrique(disqueArriere('sombre', 0.165, [0.27, Y(812), S(1401)], 18));
        m.ajoute(tuyau('jambe', [[0, Y(938), S(1700)], [0, Y(955), S(1722)], [0, Y(957), S(1734)]], 0.025)); // béquille
      }],
      feux: { bout: { x: 1.6, y: Y(884), s: S(1630) }, queue: [0, Y(884), S(1833)], haut: [Y(694), S(1795)], bas: [Y(974), S(1100)] },
    });
  },
  // Airbus Écureuil : dimensions du constructeur, formes prises sur des photos libres (Wikimedia Commons)
  ecureuil: () => helico({
    ref: { long: 12.94, env: 10.69 }, cock: 1.7,
    C: coupes([[0, 0.1, -0.3, -0.42], [0.05, 0.31, -0.18, -0.52], [0.22, 0.56, -0.03, -0.61, 2.2], [0.5, 0.74, 0.1, -0.66, 2.3, -0.28], [0.8, 0.84, 0.24, -0.67, 2.4, -0.24], [1.2, 0.89, 0.52, -0.67, 2.5, -0.2], [1.6, 0.91, 0.74, -0.68, 2.6, -0.15], [2.0, 0.93, 0.86, -0.68, 2.7, -0.1], [2.5, 0.935, 0.9, -0.68, 2.8], [3.2, 0.92, 0.9, -0.66, 2.8], [3.8, 0.84, 0.88, -0.58, 2.6], [4.4, 0.66, 0.86, -0.36, 2.4], [4.9, 0.46, 0.85, -0.12, 2.3], [5.4, 0.32, 0.84, 0.05, 2.2], [6.5, 0.25, 0.82, 0.16], [8, 0.19, 0.8, 0.32], [9.5, 0.13, 0.78, 0.44], [9.95, 0.05, 0.72, 0.52]]),
    coques: [
      ['fuselage', coupes([[2.15, 0.18, 0.94, 0.8], [2.4, 0.36, 1.14, 0.7, 2.6], [2.8, 0.42, 1.27, 0.7, 2.9], [3.6, 0.44, 1.3, 0.7, 3], [4.2, 0.42, 1.24, 0.7, 2.9], [4.55, 0.36, 1.08, 0.7, 2.6], [5.4, 0.18, 0.93, 0.7], [9.2, 0.07, 0.85, 0.7]])], // capot moteur, puis arbre du rotor de queue
    ],
    vitres: [
      [[{ s: 0.76, x: 0.045 }, { s: 1.7, x: 0.045 }, [1.84, 0.63], [1.6, 0.5], [1.24, 0.04], [0.98, 0.0]]], // pare-brise
      [[[0.6, -0.13], [1.2, -0.13], [1.26, -0.3], [1.02, -0.5], [0.72, -0.44]], { rond: 0.16 }], // vitre basse ronde
      [[[1.4, 0.04], [1.68, 0.5], [1.94, 0.66], [2.16, 0.68], [2.16, 0.03]], { rond: 0.1 }], [[[1.4, -0.08], [2.14, -0.09], [2.06, -0.42], [1.5, -0.42]], { rond: 0.1 }],
      [[[2.38, 0.06], [2.38, 0.68], [3.12, 0.68], [3.12, 0.06]], { rond: 0.12 }], [[[3.32, 0.12], [3.32, 0.62], [3.56, 0.6], [3.52, 0.14]], { rond: 0.1 }],
    ],
    portes: [[[[1.3, -0.04], [1.66, 0.6], [1.98, 0.76], [2.26, 0.77], [2.26, -0.52], [1.46, -0.52]], { rond: 0.12 }], [[[2.28, 0.78], [3.22, 0.78], [3.22, -0.52], [2.28, -0.52]], { rond: 0.12 }]],
    rotor: { d: 10.69, pales: 3, corde: 0.35, pied: 1.05, bout: 'droit', sens: -1, s: 3.3, y: 1.76, mat: 0.085, tete: { r: 0.26, plat: [0.32, 0.17], bielle: 0.26, amortisseur: 1, fourche: 1 } }, socle: 1.25,
    derive: [{ y: -0.42, s: 10.12, c: 0.46, e: 0.1 }, { y: 0.45, s: 9.62, c: 0.8, e: 0.12 }, { y: 0.8, s: 9.72, c: 0.76, e: 0.12 }, { y: 2.0, s: 10.45, c: 0.44, e: 0.11 }],
    queue: { d: 1.86, pales: 2, corde: 0.185, x: -0.3, y: 0.62, s: 10.0, rouge: true, tete: { r: 0.08, h: 0.06 } },
    plans: [{ sections: [{ x: 0, y: 0.52, s: 8.62, c: 0.47, e: 0.13 }, { x: 1.26, y: 0.52, s: 8.62, c: 0.47, e: 0.13 }] }],
    patins: { x: 1.1, y: -1.26, a: 0.75, b: 4.3, avant: 1.55, arriere: 3.45, ventre: -0.66, levee: 0.3, marche: -0.98 },
    extra: [(m) => {
      m.ajoute(vitrage(coupes([[2.15, 0.18, 0.94, 0.8], [2.4, 0.36, 1.14, 0.7, 2.6], [2.8, 0.42, 1.27, 0.7, 2.9]]), [{ s: 2.26, x: -0.2 }, { s: 2.26, x: 0.2 }, { s: 2.5, x: 0.26 }, { s: 2.5, x: -0.26 }], { mat: 'sombre', joint: 0, rond: 0.06 })); // grille d'entrée d'air
      m.ajoute(tuyau('metal', [[0, 1.0, 4.35], [0, 1.12, 4.7], [0, 1.24, 5.02]], 0.19, { n: 20, ferme: false, coude: 0.1 })).ajoute(new Maille().ajoute(disqueArriere('sombre', 0.185, [0, 1.2, 4.92], 20)));
      m.ajoute(tuyau('jambe', [[0, -0.4, 10.3], [0, -0.55, 10.4], [0, -0.58, 10.62]], 0.018));
    }],
    feux: { bout: { x: 1.27, y: 0.52, s: 8.85 }, queue: [0, 0.6, 10.45], haut: [2.06, 10.7], bas: [-0.72, 2.6] },
  }),
  // Bell 407 et 206 : mesuré sur le plan libre « Bell 407 orthographical image » (Wikimedia Commons)
  b407: () => {
    const P = releve(85.8, 228, 930), { S, Y } = P;
    return helico({
      ref: { long: 12.7, env: 10.67 }, cock: S(370),
      C: P.C([[228, 0.1, 960, 972], [236, 0.26, 952, 980], [250, 0.38, 946, 985, 2.2], [275, 0.5, 936, 991, 2.4], [300, 0.6, 913, 995, 2.6, 960], [330, 0.68, 890, 998, 2.9, 950], [355, 0.715, 876, 1000, 3.2, 945], [378, 0.725, 871, 1000, 3.4], [440, 0.73, 870, 999, 3.5], [530, 0.73, 872, 996, 3.5], [560, 0.72, 874, 995, 3.4], [640, 0.54, 876, 986, 3], [690, 0.38, 872, 974, 2.7], [720, 0.28, 867, 938, 2.4], [745, 0.22, 863, 909, 2.2], [900, 0.16, 854, 891], [1085, 0.11, 843, 870], [1135, 0.09, 836, 868], [1158, 0.03, 848, 858]]),
      coques: [
        ['fuselage', P.C([[376, 0.15, 864, 878], [395, 0.3, 852, 885, 2.5], [416, 0.4, 842, 892, 2.9], [455, 0.42, 838, 892, 3], [468, 0.42, 826, 892, 3], [530, 0.43, 825, 892, 3], [620, 0.4, 834, 892, 3], [700, 0.28, 846, 888, 2.7], [728, 0.22, 851, 884], [742, 0.12, 860, 880]])],
        ['fuselage', P.C([[451, 0.3, 819, 825, 3], [456, 0.38, 819, 826, 4], [505, 0.38, 822, 829, 4], [520, 0.2, 823, 829, 3]]), false, 24], // plancher du rotor
      ],
      vitres: [
        [P.v([{ s: 278, x: 0.045 }, { s: 374, x: 0.045 }, [378, 879], [334, 948], [297, 945]])], [P.v([[232, 967], [299, 967], [308, 995], { s: 300, b: 0.1 }, { s: 245, b: 0.1 }])], [P.v([{ s: 384, x: 0.46 }, { s: 430, x: 0.5 }, { s: 430, x: 0.68 }, { s: 384, x: 0.66 }]), { rond: 0.05 }],
        [P.v([[361, 942], [390, 888], [431, 889], [412, 942]])], [P.v([[436, 940], [447, 886], [489, 887], [476, 940]])], [P.v([[488, 940], [502, 887], [574, 888], [561, 940]])],
      ],
      portes: [[P.v([[330, 988], [388, 881], [438, 881], [413, 989]])], [P.v([[419, 989], [445, 881], [495, 881], [469, 989]])], [P.v([[471, 989], [497, 882], [580, 883], [562, 970], [533, 986]])]],
      rotor: { d: 10.67, pales: 4, corde: 0.27, pied: 1.1, bout: 'droit', s: S(483), y: Y(760), mat: 0.055, tete: { r: 0.26, coiffe: [0.5, 0.12, 0.05], bielle: 0.5, fourche: 1 } }, socle: Y(822),
      derive: [{ y: Y(936), s: S(1123), c: 0.38, e: 0.1 }, { y: Y(868), s: S(1088), c: 0.55, e: 0.12 }, { y: Y(835), s: S(1092), c: 0.54, e: 0.12 }, { y: Y(745), s: S(1137), c: 0.36, e: 0.1 }],
      queue: { d: 1.65, pales: 2, corde: 0.16, x: 0.28, y: Y(849), s: S(1110), rouge: true, tete: { r: 0.07, h: 0.06 } },
      plans: [{ sections: [{ x: 0, y: Y(864), s: 7.75, c: 0.58, e: 0.13 }, { x: 1.25, y: Y(864), s: 7.75, c: 0.58, e: 0.13 }] }],
      patins: { x: 1.07, y: Y(1029), a: S(348), b: S(618), avant: S(408), arriere: S(585), ventre: Y(996) },
      extra: [(m) => {
        m.symetrique(bout2(P, 1.27, [[828, 921, 943], [866, 892, 931], [910, 923, 952]]));
        m.ajoute(tuyau('metal', [[0, Y(838), S(592)], [0, Y(813), S(592)], [0, Y(812), S(613)]], 0.12, { n: 18, ferme: false, coude: 0.2 })).ajoute(disqueArriere('sombre', 0.115, [0, Y(812), S(607)], 18));
      }],
      feux: { bout: { x: 1.29, y: Y(866), s: S(912) }, queue: [0, Y(853), S(1160)], haut: [Y(740), S(1155)], bas: [Y(1003), S(450)] },
    });
  },
  // Robinson R44 : dimensions du constructeur, formes prises sur des photos libres (Wikimedia Commons)
  r44: () => helico({
    ref: { long: 11.66, env: 10.06 }, cock: 1.25,
    C: coupes([[0, 0.1, -0.28, -0.42], [0.07, 0.27, -0.13, -0.5], [0.28, 0.45, 0.07, -0.6, 2.1, -0.25], [0.6, 0.57, 0.34, -0.66, 2.2, -0.2], [1.0, 0.63, 0.61, -0.69, 2.4, -0.15], [1.4, 0.645, 0.75, -0.7, 2.5, -0.1], [1.9, 0.645, 0.79, -0.7, 2.6, -0.08], [2.5, 0.62, 0.74, -0.68, 2.5, -0.06], [3.0, 0.52, 0.62, -0.6, 2.4], [3.5, 0.36, 0.45, -0.42, 2.2], [3.9, 0.2, 0.31, -0.18], [4.3, 0.12, 0.25, -0.02], [6.5, 0.095, 0.25, 0.06], [8.6, 0.07, 0.25, 0.12], [8.8, 0.03, 0.22, 0.15]]),
    vitres: [
      [[{ s: 0.1, x: 0.025 }, { s: 1.22, x: 0.025 }, [1.34, 0.6], [1.06, 0.36], [0.84, -0.1], [0.5, -0.24], [0.16, -0.25]]],
      [[[1.0, -0.14], [1.16, 0.34], [1.42, 0.58], [1.76, 0.62], [1.76, -0.16]], { rond: 0.1 }], [[[1.9, -0.16], [1.9, 0.62], [2.36, 0.58], [2.66, 0.36], [2.72, -0.1]], { rond: 0.12 }],
    ],
    portes: [[[[0.92, -0.18], [1.1, 0.42], [1.4, 0.67], [1.83, 0.69], [1.83, -0.5], [1.02, -0.48]], { rond: 0.12 }], [[[1.85, 0.69], [2.38, 0.65], [2.74, 0.4], [2.8, -0.2], [2.6, -0.5], [1.85, -0.5]], { rond: 0.12 }]],
    rotor: { d: 10.06, pales: 2, corde: 0.254, pied: 0.72, bout: 'droit', s: 2.32, y: 1.98, mat: 0.05, vrille: 8, cone: 2, tete: { r: 0.2, bielle: 0.2, h: 0.07, fourche: 1 } }, socle: 1.75,
    derive: [{ y: -0.62, s: 8.75, c: 0.34, e: 0.1 }, { y: 0.12, s: 8.42, c: 0.5, e: 0.1 }, { y: 0.35, s: 8.44, c: 0.5, e: 0.1 }, { y: 1.05, s: 8.78, c: 0.34, e: 0.1 }],
    quille: [[{ y: 0.6, s: 1.72, c: 1.35, e: 0.24 }, { y: 0.95, s: 1.9, c: 0.92, e: 0.3 }, { y: 1.35, s: 2.02, c: 0.66, e: 0.36 }, { y: 1.8, s: 2.14, c: 0.42, e: 0.42 }]], // mât caréné, haut et étroit
    queue: { d: 1.47, pales: 2, corde: 0.13, x: 0.24, y: 0.19, s: 8.72, rouge: true, tete: { r: 0.06, h: 0.05 } },
    patins: { x: 1.09, y: -1.28, a: 0.35, b: 3.7, avant: 1.05, arriere: 2.75, ventre: -0.66, r: 0.036, levee: 0.3 },
    extra: [(m) => {
      m.ajoute(new Maille().symetrique(aile('stab', [{ x: 0, y: 0.32, s: 8.5, c: 0.36, e: 0.12 }, { x: 0.62, y: 0.32, s: 8.52, c: 0.34, e: 0.12 }], { cambre: 0 })));
      m.ajoute(tuyau('jambe', [[0, -0.55, 8.95], [0, -0.75, 9.05]], 0.016));
      m.symetrique(ellipsoide('sombre', [0.5, 0.05, 3.12], [0.06, 0.1, 0.16], { n: 14, p: 8 })); // prises d'air du moteur
    }],
    feux: { bout: { x: 0.64, y: 0.1, s: 1.8 }, queue: [0, 0.2, 9.1], haut: [0.3, 5], bas: [-0.73, 2] },
  }),
  // Leonardo AW139 : dimensions du constructeur, formes prises sur des photos libres (Wikimedia Commons)
  a139: () => helico({
    ref: { long: 16.66, env: 13.8 }, cock: 2.1,
    C: coupes([[0, 0.12, -0.42, -0.58], [0.1, 0.36, -0.3, -0.72], [0.4, 0.62, -0.18, -0.86, 2.3], [0.9, 0.84, -0.04, -0.97, 2.5, -0.5], [1.3, 0.96, 0.12, -1.02, 2.7, -0.4], [1.7, 1.04, 0.4, -1.05, 2.9, -0.3], [2.1, 1.08, 0.66, -1.05, 3.1, -0.2], [2.6, 1.1, 0.8, -1.05, 3.3], [3.4, 1.1, 0.84, -1.05, 3.4], [6.2, 1.1, 0.84, -1.05, 3.4], [7.2, 0.96, 0.84, -0.9, 3.1], [8.2, 0.67, 0.84, -0.45, 2.7], [9, 0.43, 0.83, -0.02, 2.4], [9.8, 0.32, 0.82, 0.2, 2.2], [12, 0.22, 0.8, 0.4], [12.7, 0.1, 0.78, 0.5]]),
    coques: [
      ['fuselage', coupes([[2.5, 0.2, 0.86, 0.6], [2.8, 0.55, 1.0, 0.6, 2.6], [3.3, 0.8, 1.16, 0.6, 2.9], [4.2, 0.86, 1.24, 0.6, 3], [6.2, 0.84, 1.24, 0.6, 3], [7.2, 0.62, 1.12, 0.6, 2.7], [8.2, 0.34, 0.95, 0.6]])],
      ['fuselage', coupes([[3.35, 0.12, 1.2, 1.0], [3.6, 0.34, 1.42, 1.0, 2.5], [4.0, 0.42, 1.62, 1.0, 2.7], [4.6, 0.42, 1.7, 1.0, 2.7], [5.4, 0.36, 1.5, 1.0, 2.5], [6.4, 0.2, 1.28, 1.0]])], // pied du mât
      ['fuselage', coupes([[4.95, 0.1, -0.5, -0.8, 2, null, 1.0], [5.5, 0.32, -0.32, -0.96, 2.8, null, 1.1], [6.5, 0.34, -0.32, -0.98, 2.8, null, 1.1], [7.4, 0.22, -0.4, -0.86, 2.5, null, 0.95], [7.9, 0.06, -0.5, -0.7, 2, null, 0.8]]), true, 24], // carénages du train
    ],
    vitres: [
      [[{ s: 1.2, x: 0.05 }, { s: 2.12, x: 0.05 }, [2.26, 0.6], [1.95, 0.02], [1.62, -0.06]]], [[[0.95, -0.34], [1.5, -0.24], [1.62, -0.42], [1.42, -0.74], [1.05, -0.72]], { rond: 0.1 }],
      [[[1.98, -0.14], [2.12, 0.1], [2.36, 0.56], [2.76, 0.58], [2.76, -0.16]]],
      ...[3.12, 4.02, 4.92].map((s) => [[[s, -0.2], [s, 0.56], [s + 0.68, 0.56], [s + 0.68, -0.2]], { rond: 0.14 }]),
    ],
    portes: [[[[1.86, -0.2], [2.3, 0.68], [2.86, 0.69], [2.86, -0.84], [1.9, -0.84]]], [[[3.02, 0.68], [4.76, 0.68], [4.76, -0.88], [3.02, -0.88]]]],
    rotor: { d: 13.8, pales: 5, corde: 0.4, pied: 1.35, bout: 'fleche', s: 4.35, y: 2.05, mat: 0.16, tete: { r: 0.36, coiffe: [0.52, 0.24, 0.1], bielle: 0.24, amortisseur: 1 } }, socle: 1.68,
    derive: [{ y: 0.3, s: 11.5, c: 1.7, e: 0.17 }, { y: 0.9, s: 11.95, c: 1.45, e: 0.17 }, { y: 2.3, s: 13.05, c: 0.85, e: 0.18 }, { y: 2.45, s: 13.25, c: 0.6, e: 0.12 }],
    queue: { d: 2.7, pales: 4, corde: 0.22, x: -0.36, y: 2.2, s: 13.45, rouge: true, tete: { r: 0.12, h: 0.08 } },
    plans: [{ sections: [{ x: 0, y: 0.6, s: 11.3, c: 0.82, e: 0.12 }, { x: 1.75, y: 0.62, s: 11.45, c: 0.62, e: 0.11 }] }],
    train: { sol: -1.62, jambes: [{ x: 0, s: 1.75, haut: -0.95, roue: 0.2, ecart: 0.26 }, { x: 1.25, s: 6.1, haut: -0.8, roue: 0.26, ecart: 0.02 }] },
    extra: [(m) => {
      m.symetrique(tuyau('metal', [[0.4, 1.12, 6.3], [0.58, 1.16, 6.75], [0.82, 1.2, 7.05]], 0.21, { n: 20, ferme: false })).symetrique(disqueArriere('sombre', 0.2, [0.75, 1.19, 6.95], 20)); // tuyères tournées vers l'extérieur
      m.symetrique(vitrage(coupes([[3.3, 0.8, 1.16, 0.6, 2.9], [4.2, 0.86, 1.24, 0.6, 3]]), [[3.5, 0.82], [3.5, 1.04], [3.95, 1.06], [3.95, 0.84]], { mat: 'sombre', joint: 0 })); // entrées d'air
    }],
    feux: { bout: { x: 1.77, y: 0.62, s: 11.75 }, queue: [0, 0.7, 13.4], haut: [2.5, 13.4], bas: [-1.08, 4] },
  }),
  // NH90 (aussi Puma et Caracal) : mesuré sur le plan libre « NHIndustries NH90 orthographical image » (Wikimedia Commons)
  nh90: () => {
    const P = releve(61.3, 863, 925), { S, Y } = P;
    return helico({
      ref: { long: 19.56, env: 16.3 }, cock: S(980),
      C: P.C([[863, 0.1, 962, 978], [870, 0.35, 952, 985], [885, 0.62, 942, 992, 2.3], [900, 0.8, 934, 995, 2.4], [925, 1.0, 919, 999, 2.6, 962], [950, 1.1, 898, 1001, 2.8, 958], [975, 1.18, 877, 1002, 3, 954], [1000, 1.24, 869, 1002, 3.2, 950], [1060, 1.27, 873, 1001, 3.3, 950], [1240, 1.28, 872, 999, 3.3, 945], [1340, 1.24, 866, 998, 3.1], [1390, 1.18, 856, 991, 2.9], [1440, 1.08, 851, 969, 2.7], [1488, 0.97, 851, 938, 2.6], [1523, 0.86, 851, 908, 2.5], [1588, 0.66, 852, 906, 2.4], [1678, 0.38, 853, 903, 2.3], [1720, 0.28, 854, 902], [1790, 0.14, 866, 898], [1816, 0.06, 875, 896]]),
      coques: [
        ['fuselage', P.C([[1008, 0.25, 863, 875], [1025, 0.6, 853, 888], [1060, 0.95, 841, 895, 2.8], [1112, 1.15, 833, 898, 3], [1200, 1.2, 831, 898, 3], [1236, 1.2, 821, 898, 3], [1310, 1.2, 826, 898, 3], [1395, 1.0, 842, 895, 2.8], [1425, 0.75, 849, 890], [1460, 0.3, 852, 880]])],
        ['fuselage', P.C([[1145, 0.12, 828, 845], [1153, 0.38, 814, 845, 2.5], [1215, 0.44, 809, 845, 2.5], [1260, 0.38, 816, 845], [1308, 0.12, 826, 845]])],
        ['carene', P.C([[1298, 0.2, 832, 850, 2, null, 0.8], [1315, 0.34, 826, 856, 2.4, null, 0.8], [1380, 0.34, 827, 857, 2.4, null, 0.82], [1402, 0.26, 830, 850, 2, null, 0.84]]), true, 22], // tuyères
        ['fuselage', P.C([[1238, 0.1, 978, 990, 2, null, 1.25], [1252, 0.36, 968, 1000, 2.5, null, 1.38], [1300, 0.45, 962, 1001, 2.6, null, 1.4], [1360, 0.42, 966, 999, 2.5, null, 1.38], [1400, 0.08, 977, 985, 2, null, 1.2]]), true, 24], // carénages du train
      ],
      vitres: [
        [P.v([{ s: 927, x: 0.04 }, { s: 966, x: 0.04 }, [968, 888], [946, 934]])], [P.v([[954, 941], [973, 887], [1012, 887], [1005, 941]])], [P.v([{ s: 972, x: 0.42 }, { s: 1004, x: 0.42 }, [1005, 883], [973, 883]])], [P.v([[915, 957], [936, 957], [943, 969], [930, 992], [915, 992]])],
        ...[1103, 1177, 1309].map((x) => [P.v([[x, 902], [x + 30, 902], [x + 30, 941], [x, 941]]), { rond: 0.1 }]),
      ],
      portes: [[P.v([[1138, 881], [1240, 881], [1240, 983], [1138, 983]]), { rond: 0.25, large: 0.02 }]],
      rotor: { d: 16.3, pales: 4, corde: 0.65, pied: 1.5, bout: 'fleche', s: S(1198), y: Y(797), mat: 0.2, tete: { r: 0.42, coiffe: [0.68, 0.24, 0.12], bielle: 0.26, amortisseur: 1 } }, socle: Y(812),
      derive: [{ y: Y(895), s: S(1700), c: 1.9, e: 0.15 }, { y: Y(860), s: S(1716), c: 1.55, e: 0.17 }, { y: Y(775), s: S(1790), c: 1.0, e: 0.18 }, { y: Y(768), s: S(1800), c: 0.8, e: 0.1 }],
      queue: { d: 3.2, pales: 4, corde: 0.32, x: 0.62, y: Y(777), s: S(1806), arbre: 0.12, tete: { r: 0.18, h: 0.09 } },
      train: { sol: Y(1025), jambes: [{ x: 0, s: S(919), haut: Y(994), roue: 0.18, ecart: 0.34 }, { x: 1.62, s: S(1298), haut: Y(990), roue: 0.27, ecart: 0.02 }] },
      extra: [(m) => {
        m.ajoute(droite(aile('stab', [{ x: 0.1, y: Y(890), s: 14.8, c: 0.82, e: 0.13 }, { x: 3.45, y: Y(888), s: 14.8, c: 0.82, e: 0.12 }], { cambre: 0 }))); // un seul plan, à droite
        m.symetrique(disqueArriere('sombre', 0.24, [0.84, Y(840), S(1403)], 20));
        m.symetrique(ellipsoide('sombre', [1.0, Y(858), S(1080)], [0.16, 0.12, 0.3], { n: 14, p: 8 })); // entrées d'air
      }],
      feux: { bout: { x: 1.82, y: Y(980), s: S(1300) }, queue: [0, Y(890), S(1822)], haut: [Y(845), S(1500)], bas: [Y(1004), S(1100)] },
    });
  },

  // Avion d'attaque (référence : A-10) : ailes droites, deux réacteurs sur le dos, deux dérives aux bouts de l'empennage
  // A-10 Thunderbolt II : mesuré sur le plan libre « Fairchild Republic A-10 Thunderbolt II 3-view » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe du cône de queue.
  a10: () => {
    const C = [
      { s: 0.2, l: 0.06, h: 0.06, y: -0.45 }, { s: 0.5, l: 0.38, h: 0.44, y: -0.42, e: 2.2 }, { s: 1.0, l: 0.55, h: 0.58, y: -0.36, e: 2.4 },
      { s: 1.6, l: 0.65, h: 0.68, hb: 0.65, y: -0.27, e: 2.6 }, { s: 2.2, l: 0.7, h: 0.7, hb: 0.69, y: -0.2, e: 2.8 },
      { s: 3.5, l: 0.72, h: 0.74, hb: 0.75, y: -0.12, e: 3 }, { s: 5.0, l: 0.72, h: 0.98, hb: 0.84, y: -0.03, e: 3 },
      { s: 7.0, l: 0.72, h: 0.89, hb: 0.85, y: 0, e: 3 }, { s: 9.5, l: 0.7, h: 0.74, hb: 0.77, y: 0, e: 3 },
      { s: 11, l: 0.66, h: 0.65, hb: 0.66, y: 0, e: 2.9 }, { s: 12.5, l: 0.6, h: 0.57, hb: 0.59, y: 0, e: 2.8 },
      { s: 14, l: 0.5, h: 0.45, hb: 0.45, y: 0, e: 2.6 }, { s: 15.5, l: 0.3, h: 0.3, y: 0.03, e: 2.3 }, { s: 16.2, l: 0.05, h: 0.05, y: 0.05 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 40 }));
    m.ajoute(cylindre('grisFonce', [0, -0.5, -0.02], [0, -0.5, -0.5], 0.08, 10)); // canon de 30 mm
    // Verrière en bulle, pare-brise encadré
    const V = [{ s: 1.7, l: 0.08, h: 0.03, hb: 0.02, y: 0.45 }, { s: 2.2, l: 0.36, h: 0.35, hb: 0.04, y: 0.5 }, { s: 2.9, l: 0.44, h: 0.8, hb: 0.05, y: 0.56 }, { s: 3.6, l: 0.45, h: 0.75, hb: 0.05, y: 0.62 }, { s: 4.4, l: 0.4, h: 0.5, hb: 0.05, y: 0.7 }, { s: 5.2, l: 0.15, h: 0.2, hb: 0.04, y: 0.82 }];
    verriere(m, V);
    arceau(m, V, 3.1, { large: 0.1 });
    // Aile droite épaisse : partie centrale à plat, panneaux extérieurs relevés, bouts recourbés vers le bas
    const W = [{ x: 0.6, y: -0.5, s: 6.95, c: 3.0, e: 0.16 }, { x: 2.55, y: -0.5, s: 6.97, c: 2.98, e: 0.16 }, { x: 8.55, y: 0.02, s: 7.63, c: 1.98, e: 0.13, d: 5 }, { x: 8.85, y: -0.06, s: 7.68, c: 1.85, e: 0.12, d: -15 }];
    m.symetrique(aile('aile', W, { n: 11, cambre: 0.015 }));
    for (const c of [1, -1]) {
      // Carénages du train principal sous l'aile
      m.ajoute(coque('fuselage', [{ s: 5.85, x: 2.55 * c, l: 0.05, h: 0.05, y: -0.72 }, { s: 6.3, x: 2.55 * c, l: 0.28, h: 0.28, hb: 0.3, y: -0.78 }, { s: 7.5, x: 2.55 * c, l: 0.32, h: 0.32, hb: 0.4, y: -0.8 }, { s: 9.0, x: 2.55 * c, l: 0.28, h: 0.28, hb: 0.28, y: -0.72 }, { s: 9.9, x: 2.55 * c, l: 0.04, h: 0.04, y: -0.6 }], { n: 18 }));
      // Réacteurs en nacelle au-dessus du fuselage arrière, sur un mât
      m.ajoute(coque('fuselage', [{ s: 9.65, x: 1.49 * c, l: 0.6, h: 0.68, y: 0.76 }, { s: 10.1, x: 1.49 * c, l: 0.64, h: 0.72, y: 0.76 }, { s: 12.2, x: 1.49 * c, l: 0.62, h: 0.68, y: 0.76 }, { s: 13.15, x: 1.49 * c, l: 0.44, h: 0.46, y: 0.76 }], { n: 24 }));
      m.ajoute(coque('sombre', [{ s: 9.64, x: 1.49 * c, l: 0.52, h: 0.6, y: 0.76 }, { s: 9.7, x: 1.49 * c, l: 0.52, h: 0.6, y: 0.76 }], { n: 24 }));
      tuyere(m, 1.49 * c, 0.76, 13.1, 0.44, 0.45);
    }
    m.symetrique(pose(derive('fuselage', [{ y: 0, s: 10.3, c: 2.3, e: 0.06 }, { y: 0.55, s: 10.4, c: 2.1, e: 0.06 }]), { x: 0.5, y: 0.35, roule: 62 }));
    // Empennage en H : plan horizontal rectangulaire et deux dérives à ses bouts
    m.symetrique(aile('stab', [{ x: 0.35, y: 0.08, s: 14.07, c: 1.93, e: 0.09 }, { x: 2.85, y: 0.08, s: 14.07, c: 1.93, e: 0.08 }], { cambre: 0 }));
    const D = deriveDe(13.91, 7.5, [[-0.75, 2.03, 0.09], [1.85, 1.55, 0.08], [2.16, 1.0, 0.07]]);
    m.symetrique(pose(derive('derive', D), { x: 2.85 }));
    const sol = -2.33;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 3.1, haut: -0.85, roue: 0.3, ecart: 0.02 }, { x: 2.55, s: 8.2, haut: -0.85, roue: 0.42, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 8.9, y: -0.08, s: 8.4 }, [0, 0.05, 16.2], [1.0, 7], [-0.85, 8]));
    return { maille: m, pieces, centre: { s: 8.3, y: 0 }, sol, ref: { long: 16.26, env: 17.53 }, plan: planDe(C, { cock: 3.4, der: D, ail: W }) };
  },

  // Grand chasseur à deux dérives droites (référence : F-15)
  // F-15 Eagle (biplace, comme le F-15E) : mesuré sur le plan libre « McDonnell Douglas F-15 Eagle 3-view » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe des tuyères.
  f15: () => {
    const C = [
      { s: 0, l: 0.02, h: 0.02, y: -0.06 }, { s: 0.5, l: 0.38, h: 0.24, y: 0 }, { s: 1.0, l: 0.49, h: 0.375, y: 0.045 },
      { s: 1.5, l: 0.56, h: 0.5, y: 0.07, e: 2.1 }, { s: 2.0, l: 0.62, h: 0.57, y: 0.11, e: 2.1 }, { s: 2.5, l: 0.65, h: 0.645, y: 0.145, e: 2.2 },
      { s: 3.3, l: 0.7, h: 0.68, hb: 0.67, y: 0.15, e: 2.3 }, { s: 4.5, l: 0.74, h: 0.72, hb: 0.72, y: 0.18, e: 2.4 },
      { s: 6.0, l: 0.78, h: 0.8, hb: 0.76, y: 0.2, e: 2.5 }, { s: 7.5, l: 0.8, h: 0.87, hb: 0.83, y: 0.25, e: 2.6 },
      { s: 8.5, l: 0.85, h: 1.02, hb: 0.95, y: 0.35, e: 2.6 }, { s: 10, l: 1.0, h: 0.88, hb: 0.9, y: 0.3, e: 2.8 },
      { s: 12, l: 1.2, h: 0.75, hb: 0.75, y: 0.15, e: 3.2 }, { s: 14, l: 1.3, h: 0.73, hb: 0.7, y: 0.1, e: 3.4 },
      { s: 16, l: 1.3, h: 0.7, hb: 0.68, y: 0.08, e: 3.4 }, { s: 17.5, l: 1.22, h: 0.58, hb: 0.6, y: 0.05, e: 3 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 40 }));
    for (const c of [1, -1]) {
      // Grandes entrées d'air rectangulaires de chaque côté du poste
      m.ajoute(coque('fuselage', [{ s: 5.95, x: 1.17 * c, l: 0.42, h: 0.62, hb: 0.6, y: 0.05, e: 3.5 }, { s: 7.5, x: 1.2 * c, l: 0.45, h: 0.62, hb: 0.62, y: 0.05, e: 3.4 }, { s: 10, x: 1.25 * c, l: 0.5, h: 0.55, hb: 0.62, y: 0.05, e: 3.3 }, { s: 13, x: 1.3 * c, l: 0.5, h: 0.5, hb: 0.6, y: 0.05, e: 3.2 }, { s: 16, x: 1.3 * c, l: 0.45, h: 0.45, hb: 0.55, y: 0.05, e: 3 }, { s: 17.6, x: 1.2 * c, l: 0.32, h: 0.33, hb: 0.42, y: 0.05, e: 2.8 }], { n: 28 }));
      m.ajoute(coque('sombre', [{ s: 5.94, x: 1.17 * c, l: 0.36, h: 0.55, hb: 0.53, y: 0.05, e: 3.5 }, { s: 6.0, x: 1.17 * c, l: 0.36, h: 0.55, hb: 0.53, y: 0.05, e: 3.5 }], { n: 28 }));
      // Poutres arrière qui portent dérives et empennages
      m.ajoute(coque('fuselage', [{ s: 13.5, x: 1.72 * c, l: 0.22, h: 0.04, y: 0.35 }, { s: 15, x: 1.72 * c, l: 0.26, h: 0.26, hb: 0.3, y: 0.3 }, { s: 18.4, x: 1.75 * c, l: 0.24, h: 0.24, hb: 0.28, y: 0.15 }, { s: 19.4, x: 1.75 * c, l: 0.06, h: 0.06, y: 0.1 }], { n: 16 }));
    }
    // Longue verrière biplace
    const V = [{ s: 3.28, l: 0.07, h: 0.03, hb: 0.02, y: 0.83 }, { s: 3.7, l: 0.36, h: 0.42, hb: 0.04, y: 0.86 }, { s: 4.4, l: 0.44, h: 0.68, hb: 0.05, y: 0.9 }, { s: 5.5, l: 0.46, h: 0.82, hb: 0.05, y: 0.96 }, { s: 6.5, l: 0.45, h: 0.74, hb: 0.05, y: 1.02 }, { s: 7.4, l: 0.38, h: 0.5, hb: 0.05, y: 1.08 }, { s: 7.95, l: 0.15, h: 0.25, hb: 0.04, y: 1.15 }];
    verriere(m, V);
    arceau(m, V, 3.95, { large: 0.09 }); arceau(m, V, 6.1, { large: 0.08 });
    // Aile haute (flèche 45°, bout coupé) et empennages horizontaux
    const W = [{ x: 1.5, y: 0.62, s: 8.9, c: 6.3, e: 0.05, d: -1 }, { x: 2.0, y: 0.61, s: 9.45, c: 5.74, e: 0.05, d: -1 }, { x: 4.0, y: 0.58, s: 11.43, c: 3.76, e: 0.045, d: -1 }, { x: 5.75, y: 0.55, s: 13.19, c: 2.47, e: 0.04, d: -1 }, { x: 6.6, y: 0.54, s: 14.05, c: 0.5, e: 0.04, d: -1 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.006 }));
    m.symetrique(aile('stab', [{ x: 1.9, y: -0.12, s: 16.1, c: 2.95, e: 0.04 }, { x: 4.37, y: -0.12, s: 18.45, c: 0.72, e: 0.035 }], { cambre: 0 }));
    // Deux dérives droites, avec leur masse d'équilibrage au sommet
    const D = deriveDe(15.8, 38.9, [[0.83, 2.8, 0.05], [3.74, 0.62, 0.035]]);
    m.symetrique(pose(derive('derive', D), { x: 1.64 }));
    m.symetrique(cylindre('derive', [1.64, 3.74, -17.5], [1.64, 3.74, -18.8], 0.045, 8));
    for (const x of [0.63, -0.63]) tuyere(m, x, 0, 17.45, 0.55, 0.95);
    const sol = -1.89;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 4.6, haut: -0.5, roue: 0.29, ecart: 0.02 }, { x: 1.37, s: 11.6, haut: -0.5, roue: 0.42, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 6.6, y: 0.54, s: 14.3 }, [1.75, 0.1, 19.4], [1.4, 9], [-0.6, 10]));
    return { maille: m, pieces, centre: { s: 11.5, y: 0.2 }, sol, ref: { long: 19.43, env: 13.05 }, plan: planDe(C, { cock: 5.4, der: D, ail: W }) };
  },


  // --- Avions militaires propres ---
  kc135: () => b707({ perche: true }),
  e3: () => long707(true),
  b707: () => long707(false),

  // Transporteur à quatre hélices (référence : Airbus A400M)
  a400: () => avion({
    ref: { long: 45.1, env: 42.4 }, centre: { s: 19.5, y: 0.5 },
    fuselage: { coupes: [[0, -0.15, -0.5, 0.22], [0.15, 0.3, -0.95, 0.75], [0.35, 0.55, -1.2, 1.05], [0.7, 0.85, -1.45, 1.42], [1.1, 1.06, -1.65, 1.7], [1.7, 1.37, -1.88, 2.02], [2.3, 2.02, -2.08, 2.27], [2.8, 2.23, -2.2, 2.43], [3.3, 2.43, -2.33, 2.55], [4.3, 2.55, -2.46, 2.66], [5.9, 2.67, -2.61, 2.74], [8.2, 2.75, -2.75, 2.78], [26, 2.75, -2.75, 2.78], [29, 2.75, -2.2, 2.7], [33, 2.72, -0.9, 2.3], [37, 2.6, 0.45, 1.6], [40.5, 2.35, 1.3, 0.85], [42.5, 2.1, 1.6, 0.3]] },
    vitres: [[[1.4, null, 0.05], [1.67, 1.15], [2.06, 1.85], [2.15, null, 0.05]], [[1.73, 1.15], [2.26, 1.13], [2.36, 1.87], [2.12, 1.86]], [[2.4, 1.15], [2.88, 1.15], [2.93, 1.87], [2.48, 1.87]]], radome: 1.05,
    portes: [[4.8, 6.04, -2.45, -0.35]],
    aile: { y: 2.55, diedre: -2.5, emp: 0, sections: voilure(15.2, 15, [[2.2, 6.6, 0.16, 2], [8, 5.2, 0.14, 0.6], [14.5, 3.9, 0.12, 0], [20.6, 2.5, 0.1, -1], [21.2, 1.7, 0.05, -1]]), carenage: { y: 2.6, s: 18.4, l: 2.5, h: 0.8, long: 6.6 } },
    turboprops: [{ x: 5.6, avant: 3.3, l: 6.6, lg: 1.25, ht: 1.55, dy: -0.4, helice: 5.33, pales: 8, pale: 0.085, sabre: 0.22 }, { x: 11.7, avant: 3.2, l: 6.2, lg: 1.25, ht: 1.5, dy: -0.35, helice: 5.33, pales: 8, pale: 0.085, sabre: 0.22 }],
    derive: { sections: deriveDe(33, 35, [[2.1, 8.6, 0.11], [3.4, 7.6, 0.11], [9.6, 5.1, 0.1], [9.9, 4.9, 0.08]]), arete: [{ y: 2.3, s: 30, c: 6 }, { y: 3.3, s: 33.4, c: 3 }] },
    empennage: stab(9.75, 38.4, 30, [[0.25, 5.2], [8.6, 2.5], [9.2, 1.7, 0.05]], -2),
    extra: [(m) => m.symetrique(ellipsoide('carene', [2.75, -1.95, 19.4], [0.85, 1.0, 6.2])),
      (m) => m.ajoute(cylindre('fuselage', [0.55, 2.47, -3.6], [0.55, 2.3, 0.9], 0.11, 14)).ajoute(cylindre('sombre', [0.55, 2.3, 0.9], [0.55, 2.29, 1.25], 0.07, 12)) // perche de ravitaillement en vol, au-dessus du cockpit
        .ajoute(ellipsoide('fuselage', [0.55, 2.62, 5.6], [0.2, 0.16, 2.6]))],
    train: { sol: -4.15, trappes: 'carene', jambes: [{ x: 0, s: 5.35, haut: -2, roue: 0.46, ecart: 0.62 }, ...[17.2, 18.9, 20.6].map((z) => ({ x: 2.75, s: z, haut: -2, roue: 0.6, ecart: 0.6 }))] },
  }),

  // U-2S : relevé sur une photo de profil libre (Wikimedia Commons)
  u2: () => {
    const nez = 1576, R = releve(38.4, nez, 800), X = (x) => 2 * nez - x;
    const C = R.C([[1576, 0.02, 792, 795], [1570, 0.13, 787, 799], [1545, 0.33, 781, 807], [1500, 0.52, 776.5, 813], [1456, 0.62, 773, 817], [1400, 0.7, 767, 821, 2.1], [1340, 0.8, 765, 825, 2.2], [1250, 0.86, 767, 832, 2.3], [1150, 0.86, 771, 837, 2.3], [1050, 0.78, 775, 838, 2.2], [960, 0.64, 778, 837, 2.1], [900, 0.52, 781, 835], [846, 0.4, 786, 829]].map(([x, ...r]) => [X(x), ...r]));
    const m = new Maille(), L = C[C.length - 1].s;
    m.ajoute(coque('fuselage', C, { n: 36, pas: 5 }));
    // Verrière : pare-brise en deux glaces, puis la partie qui s'ouvre
    const V = coupes([[2.95, 0.06, 0.74, 0.5], [3.2, 0.3, 0.87, 0.4], [3.6, 0.42, 1.07, 0.35], [4.1, 0.46, 1.15, 0.35], [4.7, 0.42, 1.12, 0.35], [5.4, 0.28, 0.99, 0.4], [6.2, 0.06, 0.9, 0.5]]);
    m.ajoute(coque('fuselage', V, { n: 26, pas: 5 }));
    m.symetrique(vitrage(V, [{ s: 3.05, x: 0.03 }, { s: 3.55, x: 0.03 }, { s: 3.62, x: 0.38 }, { s: 3.25, x: 0.29 }], { rond: 0.03, joint: 0.012 }));
    m.ajoute(vitrage(V, [{ s: 3.7, x: 0.41 }, { s: 3.66, x: 0.001 }, { s: 3.7, x: -0.41 }, { s: 4.62, x: -0.38 }, { s: 4.66, x: 0.001 }, { s: 4.62, x: 0.38 }], { rond: 0.05, joint: 0.014 }));
    // Entrées d'air sur les joues, sortie du réacteur
    m.symetrique(coque('fuselage', [{ s: 5.3, x: 0.82, l: 0.27, h: 0.5, y: 0.22, e: 2.4 }, { s: 6.2, x: 0.84, l: 0.33, h: 0.54, y: 0.2, e: 2.4 }, { s: 8, x: 0.76, l: 0.32, h: 0.52, y: 0.15, e: 2.3 }, { s: 10.4, x: 0.6, l: 0.24, h: 0.4, y: 0.1 }], { n: 22 }));
    m.symetrique(ellipsoide('sombre', [0.83, 0.22, 5.3], [0.22, 0.44, 0.03], { n: 20, p: 5 }));
    const W = voilure(8.1, 6, [[0.4, 4.5, 0.13], [9, 2.85, 0.11], [15.2, 1.45, 0.1], [15.7, 0.95, 0.05]]).map((q) => ({ ...q, y: 0.05 + q.x * 0.03 + 0.5 * (q.x / 15.7) ** 2, d: 3 }));
    m.symetrique(aile('aile', W));
    // Nacelles de capteurs sous les ailes, longues et cylindriques
    m.symetrique(coque('carene', [[5.0, 0.05], [5.2, 0.24], [5.7, 0.4], [6.4, 0.47], [10.6, 0.47], [11.8, 0.36], [12.8, 0.12]].map(([s, r]) => ({ s, x: 5.3, l: r, h: r, y: 0.14 })), { n: 24 }));
    const D = [[0.4, 15.3, 19.05], [1.0, 16.9, 19.1], [3.55, 18.3, 19.3], [3.72, 18.45, 19.3, 0.05]].map(([y, a, b, e = 0.1]) => ({ y, s: a, c: b - a, e }));
    m.ajoute(derive('derive', D));
    m.symetrique(aile('stab', voilure(16.7, 10, [[0.1, 2.5, 0.1], [4.9, 1.2, 0.1], [5.05, 0.9, 0.05]]).map((q) => ({ ...q, y: 0.28 })), { cambre: 0 }));
    m.ajoute(cylindre('metal', [0, C[C.length - 1].y, -(L - 0.05)], [0, C[C.length - 1].y, -(L + 0.22)], 0.4, 24)).ajoute(disqueArriere('sombre', 0.34, [0, C[C.length - 1].y, L + 0.23], 20));
    m.ajoute(derive('blanc', [{ y: 0.85, s: 8.1, c: 0.4, e: 0.1 }, { y: 1.35, s: 8.4, c: 0.2, e: 0.1 }]));
    const pieces = [train({ sol: -1.65, jambes: [{ x: 0, s: 8.6, haut: -0.6, roue: 0.32, ecart: 0.25 }, { x: 0, s: 15.3, haut: -0.6, roue: 0.16, ecart: 0.18 }] })];
    pieces.push(...feux({ x: 15.6, y: 1.05, s: 10.2 }, [0, 3.7, 19.3], [0.95, 9], [-1.1, 9]));
    return { maille: m, pieces, centre: { s: 8.9, y: 0.1 }, sol: -1.65, ref: { long: 19.2, env: 31.4 }, plan: planDe(C, { cock: 3.4, der: D, ail: W }) };
  },
  // B-52H : relevé sur un plan libre (Wikimedia Commons). Ailes représentées en vol, donc portées vers le haut
  b52: () => affaires({
    rel: releve(26.2, 1846, 283), nez: 1846, miroir: true, immMoteur: false,
    corps: [[1845, 283, 288, 0.06], [1840, 277, 295, 0.25], [1830, 269, 304, 0.48], [1815, 261, 313, 0.75], [1800, 256, 318, 0.98], [1788, 247, 321, 1.12], [1776, 240, 323, 1.22], [1760, 235, 326, 1.32], [1740, 231, 328, 1.4], [1715, 229, 329, 1.46], [1650, 228, 331, 1.49], [1400, 229.5, 335, 1.49], [1280, 230, 336.5, 1.49], [1030, 232, 338, 1.35], [960, 233, 333, 1.24], [900, 233.5, 326, 1.14], [800, 234, 312, 0.93], [700, 234, 300, 0.68], [620, 234, 295, 0.46], [572, 234.5, 293, 0.32], [567, 236, 291, 0.28]],
    glaces: [[[1799, null], [1783, 257], [1770, 244], [1778, null]], [[1780.5, 257.5], [1765, 257.5], [1765, 245], [1768, 244.5]], [[1762.5, 257.5], [1751.5, 257], [1751.5, 246], [1762.5, 245]], [[1749, 257], [1737, 256], [1739, 248], [1749, 246.5]]],
    ref: { long: 48.5, env: 56.4 }, centre: { s: 21.5, y: 0.4 },
    aile: { y: 1.3, diedre: 0.6, flexion: 0.9, emp: 0.75, plan: [[1.45, 11.4, 21.4, 0.14, 2], [10, 18.05, 26.05, 0.11, 0.6], [19, 24.95, 30.85, 0.1, 0], [27.6, 31.6, 35.4, 0.09, -1], [28.2, 32.6, 35.5, 0.05, -1]] },
    reacteurs: [[9.5, 13.6, 0.42], [10.98, 13.6, 0.42], [17.25, 19.7, 0.8], [18.73, 19.7, 0.8]].map(([x, s, y]) => ({ x, s, y, d: 1.42, l: 4.8, capot: 0.46, pales: 24 })),
    derive: { plan: [[1.7, 37.2, 45.2, 0.09], [3.25, 38.55, 45.5], [8.5, 43.0, 46.35], [8.85, 43.6, 46.3, 0.05]], arete: [[1.75, 36.2, 40], [2.3, 37.7, 40]] },
    empennage: { y: 0.5, diedre: 0, plan: [[0.9, 37.9, 45.6], [7.6, 44.0, 46.2], [7.85, 44.6, 46.2, 0.05]] },
    antennes: [[7.5, 1, 0.3], [34, 1, 0.4], [36, -1, 0.3]],
    extra: [(m, f, p, surAile) => {
      for (const x of [0.62, -0.62]) m.ajoute(ellipsoide('grisFonce', [x, -1.72, 3.35], [0.36, 0.42, 0.8])); // caméras sous le nez
      m.symetrique(ellipsoide('carene', [23.4, surAile(23.4).y - 0.55, surAile(23.4).s + 1.5], [0.42, 0.42, 2.6]));
      for (const y of [1.5, 0.95]) m.ajoute(ellipsoide('grisFonce', [0, y, 49.0], [0.22, 0.22, 0.35])); // antennes en bout de queue
      m.symetrique(ellipsoide('grisFonce', [1.35, -0.1, 3.7], [0.14, 0.16, 0.85]));
    }],
    train: { sol: -3.4, trappes: 'carene', jambes: [{ x: 1.3, s: 12.4, haut: -1.6, roue: 0.68, ecart: 0.8 }, { x: 1.3, s: 28.2, haut: -1.6, roue: 0.68, ecart: 0.8 }] },
  }),
  // B-1B, ailes à 25° : relevé sur un plan libre (Wikimedia Commons), fuselage et ailes fondus l'un dans l'autre
  b1: () => {
    const C = coupes([[0, 0.03, -0.78, -0.84], [1.5, 0.27, -0.42, -1.0], [3.7, 0.6, 0.02, -1.12], [5.7, 0.85, 0.6, -1.25], [7, 1.02, 1.22, -1.32, 2.1], [8.2, 1.17, 1.62, -1.38, 2.1], [9.8, 1.33, 1.8, -1.42, 2.2], [13.8, 1.6, 1.5, -1.45, 2.3], [17, 1.8, 1.25, -1.5, 2.4], [22, 1.95, 1.3, -1.5, 2.6], [27, 1.9, 1.6, -1.5, 2.5], [33, 1.6, 1.58, -1.4, 2.3], [37, 1.38, 1.5, -1.15, 2.1], [41, 0.9, 1.2, -0.75], [43.5, 0.42, 0.65, -0.4], [44.8, 0.05, 0.05, -0.15]]);
    const m = new Maille(), pieces = [];
    m.ajoute(coque('fuselage', C, { n: 40, pas: 5 }));
    for (const P of [[c0(5.95, 0.04), c0(7.2, 0.04), [7.42, 0.98], [6.55, 0.42]], [[6.72, 0.42], [7.58, 0.98], [8.25, 1.08], [8.25, 0.5]], [[8.42, 0.52], [8.42, 1.08], [9.0, 1.05], [9.0, 0.6]]]) m.symetrique(vitrage(C, P, { rond: 0.06, joint: 0.03 }));
    // Emplanture : l'aile naît sur le nez et s'élargit jusqu'au pivot
    m.symetrique(aile('carene', [[0.8, 7.5, 27, 0.07], [1.45, 11, 23.4, 0.09], [2.1, 13.9, 20, 0.105], [3.4, 19.4, 14, 0.13], [4.95, 23.4, 9.6, 0.15], [5.55, 24.3, 8.2, 0.12]].map(([x, s, c, e]) => ({ x, y: 0.15, s, c, e, d: 0 })), { cambre: 0 }));
    const W = voilure(21.6, 25, [[4.6, 5.6, 0.12], [8, 4.7, 0.11], [20.3, 2.1, 0.09], [20.9, 1.4, 0.05]]).map((q) => ({ ...q, y: 0.2 }));
    m.symetrique(aile('aile', W));
    // Deux caissons de deux réacteurs, sous les ailes
    const K = (x, f) => [[24.6, 1.42, 0.62], [25.2, 1.55, 0.72], [28, 1.62, 0.8], [31.5, 1.6, 0.76], [32.6, 1.48, 0.68]].map(([s, l, h]) => ({ s, x, l: l * f, h: h * f, y: -1.75, e: 5 }));
    m.symetrique(coque('carene', K(3.7, 1), { n: 32 }));
    for (const x of [2.95, 4.45]) {
      m.symetrique(coque('sombre', [{ s: 24.56, x, l: 0.6, h: 0.5, y: -1.75, e: 4 }, { s: 24.64, x, l: 0.62, h: 0.52, y: -1.75, e: 4 }], { n: 22 }));
      m.symetrique(tuyau('echappement', [[x, -1.72, 32.3], [x, -1.72, 33.5], [x, -1.72, 34.6]], 0.66, { ferme: false }));
      m.symetrique(new Maille().ajoute(disqueArriere('sombre', 0.6, [0, -1.72, 33.9], 22), ([a, y, z]) => [a + x, y, z]));
    }
    m.symetrique(aile('carene', [{ x: 0.75, y: -0.55, s: 6.3, c: 1.7, e: 0.07, d: -30 }, { x: 1.75, y: -1.1, s: 7.35, c: 0.6, e: 0.06, d: -30 }], { cambre: 0 })); // petites surfaces mobiles du nez
    const D = [[1.2, 36.3, 42.4, 0.08], [2.1, 37.6, 42.5, 0.08], [6.0, 41.8, 43.8, 0.08], [6.2, 42.1, 43.8, 0.05]].map(([y, a, b, e]) => ({ y, s: a, c: b - a, e }));
    m.ajoute(derive('derive', D)).ajoute(derive('derive', [{ y: 1.3, s: 31.5, c: 7, e: 0.04 }, { y: 1.75, s: 34.5, c: 4, e: 0.05 }, { y: 2.2, s: 37.7, c: 1, e: 0.06 }]));
    m.symetrique(aile('stab', [[0.1, 38.7, 43.3], [1.2, 39.5, 43.5], [6.1, 42.9, 44.7], [6.65, 43.7, 45.0, 0.05]].map(([x, a, b, e = 0.08]) => ({ x, y: 2.05, s: a, c: b - a, e })), { cambre: 0 }));
    pieces.push(train({ sol: -4.1, jambes: [{ x: 0, s: 8.2, haut: -1.1, roue: 0.45, ecart: 0.5 }, { x: 1.9, s: 24.6, haut: -1.2, roue: 0.58, ecart: 0.6, essieux: 2 }] }));
    pieces.push(...feux({ x: 20.8, y: 0.22, s: 32 }, [0, 0.0, 44.9], [1.6, 14], [-1.6, 14]));
    return { maille: m, pieces, centre: { s: 24.5, y: 0.1 }, sol: -4.1, ref: { long: 44.8, env: 41.8 }, plan: planDe(C, { cock: 6, der: D, ail: W }) };
  },
  // B-2 : contour en dents de scie relevé sur un plan libre (Wikimedia Commons)
  b2: () => {
    const m = new Maille();
    const P = [[0, 0, 20.26, 0.1], [2.1, 1.43, 18.87, 0.1], [4.1, 2.8, 17.55, 0.1], [5.6, 3.82, 18.47, 0.1], [7.12, 4.86, 19.4, 0.095], [10.3, 7.03, 17.1, 0.1], [13.6, 9.29, 14.75, 0.12], [17.9, 12.2, 17.72, 0.1], [22.15, 15.1, 20.66, 0.085], [24.1, 16.46, 19.24, 0.06], [26.1, 17.8, 17.9, 0.04]];
    m.symetrique(aile('grisFonce', P.map(([x, s, f, e]) => ({ x, y: x * 0.012, s, c: f - s, e, d: 0.7 })), { n: 14, cambre: 0.004 }));
    const K = coupes([[0.8, 0.2, 0.22, -0.2], [1.5, 0.75, 0.62, -0.45], [2.3, 1.2, 1.12, -0.7], [3.2, 1.6, 1.52, -0.95], [4.2, 1.9, 1.76, -1.15], [6, 2.2, 1.85, -1.3], [8.5, 2.3, 1.7, -1.3], [11.5, 2.1, 1.32, -1.1], [14.5, 1.5, 0.82, -0.75], [17.5, 0.7, 0.34, -0.3], [19.2, 0.12, 0.1, -0.08]]);
    m.ajoute(coque('grisFonce', K, { n: 40, pas: 5 }));
    m.symetrique(vitrage(K, [{ s: 1.55, x: 0.04 }, { s: 2.45, x: 0.04 }, { s: 2.85, x: 0.78 }, { s: 2.0, x: 0.8 }], { rond: 0.06, joint: 0.03 }));
    m.symetrique(vitrage(K, [{ s: 2.12, x: 0.88 }, { s: 2.94, x: 0.86 }, { s: 3.95, x: 1.2 }, { s: 3.95, x: 1.55 }], { rond: 0.06, joint: 0.03 }));
    // Réacteurs enterrés dans l'aile : bosses, entrées d'air dentelées et sorties plates sur le dessus
    const B = [[5.75, 1.25, 1.02, 0], [6.3, 1.4, 1.35, 0], [7.5, 1.48, 1.48, 0], [9.5, 1.48, 1.35, 0], [12, 1.42, 1.02, 0], [14.2, 1.36, 0.66, 0], [15.6, 1.25, 0.3, 0]].map(([s, l, h]) => ({ s, x: 4.15, l, h, hb: 0.05, y: 0.05, e: 2.6 }));
    m.symetrique(coque('grisFonce', B, { n: 30 }));
    m.symetrique(coque('sombre', [{ s: 5.62, x: 4.15, l: 1.12, h: 0.78, hb: 0.01, y: 0.12, e: 2.8 }, { s: 5.85, x: 4.15, l: 1.2, h: 0.92, hb: 0.01, y: 0.1, e: 2.8 }], { n: 26 }));
    for (const x of [3.45, 4.15, 4.85]) m.symetrique(new Maille().ajoute(derive('grisFonce', [{ y: 0.2, s: 5.35, c: 0.6, e: 0.3 }, { y: 0.95, s: 5.6, c: 0.4, e: 0.3 }]), ([a, y, z]) => [a + x, y, z]));
    m.symetrique(coque('sombre', [{ s: 14.6, x: 4.15, l: 1.05, h: 0.62, y: 0.02, e: 3 }, { s: 15.4, x: 4.15, l: 1.12, h: 0.42, y: 0.02, e: 3 }, { s: 16.7, x: 4.15, l: 0.75, h: 0.12, y: 0.04, e: 3 }], { n: 24 }));
    const pieces = [train({ sol: -2.95, jambes: [{ x: 0, s: 1.9, haut: -0.4, roue: 0.38, ecart: 0.5 }, { x: 4.6, s: 10.9, haut: -0.4, roue: 0.5, ecart: 0.7, essieux: 2 }] })];
    pieces.push(...feux({ x: 25.8, y: 0.32, s: 18.2 }, [0, 0.05, 20.3], [1.9, 7], [-1.4, 7]));
    return { maille: m, pieces, centre: { s: 10.5, y: 0 }, sol: -2.95, ref: { long: 21, env: 52.4 } };
  },
  // C-17 : relevé sur le plan trois vues du constructeur (Wikimedia Commons)
  cargo4: () => affaires({
    rel: releve(21.75, 247, 1395), nez: 247, immMoteur: false,
    corps: [[247, 1396, 1405, 0.12], [250, 1384, 1414, 0.5], [255, 1375, 1423, 0.86], [264, 1365, 1433, 1.26], [278, 1356, 1440, 1.62], [292, 1349, 1446, 1.95], [310, 1341, 1452, 2.3], [335, 1333, 1458, 2.7], [360, 1328, 1461, 3.0], [385, 1325, 1463, 3.2], [420, 1324, 1464, 3.4], [600, 1323, 1465, 3.42], [780, 1323, 1464, 3.42], [850, 1321, 1454, 3.42], [930, 1317, 1440, 3.42], [1010, 1312, 1421, 3.35], [1080, 1310, 1400, 3.1], [1140, 1312, 1381, 2.6], [1190, 1317, 1366, 1.95], [1240, 1323, 1352, 1.25], [1285, 1329, 1343, 0.55], [1300, 1333, 1339, 0.15]],
    glaces: [[[272, null, 0.05], [298, 1371], [306, 1353], [289, null, 0.05]], [[301, 1372], [321, 1374], [321, 1356], [310, 1353]], [[324.5, 1374], [340, 1373.5], [338, 1358], [324.5, 1356]], [[312, 1349.5], [321, 1348.5], [322, 1343.5], [316, 1344]], [[276, 1393.5], [290, 1395], [291, 1382.5], [277, 1381]]], vitresPlates: 0.6,
    ref: { long: 53, env: 51.8 }, centre: { s: 24, y: 0.6 },
    portes: [[5.7, 6.8, -1.9, -0.4]],
    aile: { y: 3.05, diedre: -4, flexion: 0.7, emp: 0.8, plan: [[3.2, 14.2, 24.6, 0.14, 2], [9.5, 17.75, 25.9, 0.12, 0.6], [17, 21.95, 27.45, 0.11, 0], [24.1, 25.9, 28.95, 0.1, -1]],
      ailette: { haut: 2.6, angle: 75, rayon: 0.55, bout: 0.42, fleche: 0.8 }, rails: [[5.9, 5.5, 0.62], [9.8, 5, 0.58], [12.4, 4.6, 0.55], [16.1, 4.2, 0.5]],
      carenage: { de: 11, a: 28.5, l: 3.0, h: 0.95, y: 2.95 } },
    reacteurs: [{ x: 7.6, s: 10.6, y: 0.42, d: 2.95, l: 6.3, capot: 0.7 }, { x: 14.3, s: 14.6, y: 0.15, d: 2.95, l: 6.3, capot: 0.7 }],
    derive: { plan: [[3.2, 36.6, 45.2, 0.11], [4.7, 37.9, 46.3, 0.11], [10.9, 43.0, 51.5, 0.1], [12.4, 44.2, 52.3, 0.09]], arete: [[3.6, 34.5, 39], [4.2, 36.7, 39], [5.4, 38.4, 39.2]] },
    empennage: { y: 11.6, diedre: -3, plan: [[0.5, 44.9, 50.8], [9.4, 50.2, 52.6], [9.95, 50.9, 52.8, 0.05]] },
    bulbe: [43.6, 53.1, 11.0, 12.75, 0.52],
    extra: [(m) => { // caissons du train principal, de chaque côté du ventre
      m.symetrique(coque('fuselage', [[12.8, 0.1, 0.1, -2.05], [13.4, 0.55, 0.5, -2.05], [14.8, 1.0, 0.95, -2.0], [17, 1.3, 1.35, -1.95], [20, 1.38, 1.45, -1.93], [24.6, 1.36, 1.45, -1.9], [27, 1.1, 1.2, -1.75], [29.2, 0.6, 0.75, -1.5], [30.6, 0.1, 0.15, -1.3]].map(([s, l, h, y]) => ({ s, x: 3.15, l, h, y, e: 2.7 })), { n: 30 }));
    }],
    train: { sol: -3.85, trappes: 'carene', jambes: [{ x: 0, s: 3.4, haut: -2.0, roue: 0.5, ecart: 0.7 }, { x: 3.9, s: 20.9, haut: -2.4, roue: 0.6, ecart: 0.95 }, { x: 3.9, s: 23.3, haut: -2.4, roue: 0.6, ecart: 0.95 }] },
  }),
  // Patrouille maritime (référence : Lockheed P-3 Orion) : ailes basses, quatre hélices, longue pointe à la queue
  p3: () => avion({
    ref: { long: 35.6, env: 30.4 }, centre: { s: 13.6, y: 0 },
    fuselage: { coupes: [[0, -0.32, -0.62, 0.15], [0.3, 0.02, -0.96, 0.55], [0.7, 0.23, -1.14, 0.82], [1.3, 0.43, -1.33, 1.1], [1.9, 0.7, -1.47, 1.3], [2.4, 1.13, -1.55, 1.43], [3, 1.42, -1.63, 1.56], [4, 1.64, -1.72, 1.68], [5.2, 1.73, -1.73, 1.73], [21, 1.73, -1.73, 1.73], [24, 1.73, -1.3, 1.6], [27, 1.7, -0.5, 1.2], [29.5, 1.6, 0.25, 0.7], [31, 1.35, 0.75, 0.3], [31.6, 1.2, 0.85, 0.18]] },
    vitres: [[[1.65, null, 0.05], [2.24, 0.53], [2.57, 0.96], [2.24, null, 0.05]], [[2.35, 0.48], [3.24, 0.42], [3.28, 0.94], [2.7, 0.98]], [[2.78, 1.11], [3.25, 1.12], [3.27, 1.32], [3.08, 1.33]]],
    portes: [[21.5, 22.3, -0.7, 1]], hublots: [{ de: 5.8, a: 18.4, y: 0.5, pas: 4.1, l: 0.38, h: 0.42 }],
    aile: { y: -1.05, diedre: 6, emp: 0, sections: [{ x: 1.6, s: 10.4, c: 5.6, e: 0.15 }, { x: 8.6, s: 11.1, c: 4.1, e: 0.13 }, { x: 14.8, s: 11.75, c: 2.6, e: 0.11 }, { x: 15.2, s: 12.1, c: 1.8, e: 0.06 }], carenage: { de: 9, a: 18, l: 1.75, h: 0.6, y: -1.2 } },
    turboprops: [{ x: 4.5, avant: 3, l: 6.2, lg: 1.05, ht: 1.35, dy: 0.25, helice: 4.11, pales: 4, pale: 0.12 }, { x: 9.6, avant: 2.8, l: 5, lg: 1.05, ht: 1.3, dy: 0.2, helice: 4.11, pales: 4, pale: 0.12 }],
    derive: { plan: [[1.4, 24.2, 30.7], [2.6, 25.2, 30.4], [4.1, 26.7, 30.0], [5.5, 27.4, 29.65], [7.0, 28.0, 29.25], [7.35, 28.35, 29.05, 0.05]], arete: [[1.3, 20.8, 27], [1.9, 23.2, 27], [2.7, 25.3, 27]] }, // relevée sur photo
    empennage: stab(1, 26.6, 16, [[0.5, 3.9], [6.2, 2.1], [6.5, 1.5, 0.05]], 8),
    extra: [(m) => m.ajoute(cylindre('carene', [0, 1.02, -31], [0, 1.1, -35.5], 0.2, 14, 0.12))],
    train: { sol: -3.1, trappes: 'carene', jambes: [{ x: 0, s: 3.6, haut: -1.4, roue: 0.38, ecart: 0.4 }, { x: 4.7, s: 13.6, haut: -0.8, roue: 0.6, ecart: 0.6 }] },
  }),

  // Sikorsky Black Hawk : mesuré sur le plan libre « UH-60 orthographical image » (Wikimedia Commons)
  h60: () => {
    const P = releve(62.7, 201, 385), { S, Y } = P;
    return helico({
      ref: { long: 19.76, env: 16.36 }, cock: S(300),
      C: P.C([[201, 0.08, 400, 413], [212, 0.32, 390, 421, 2.2], [232, 0.56, 379, 427, 2.4], [262, 0.82, 366, 432, 2.7, 408], [285, 0.96, 346, 435, 2.9, 402], [305, 1.05, 330, 436, 3.1, 398], [337, 1.12, 318, 438, 3.4, 392], [380, 1.16, 318, 439, 3.6, 390], [435, 1.17, 320, 439, 3.7, 388], [542, 1.17, 322, 437, 3.7, 388], [600, 1.0, 324, 436, 3.3], [650, 0.68, 326, 434, 2.8], [704, 0.44, 329, 432, 2.6], [800, 0.35, 343, 428, 2.4], [900, 0.27, 359, 425, 2.3], [960, 0.2, 366, 419, 2.2], [1000, 0.14, 367, 413], [1080, 0.04, 390, 402]]),
      coques: [
        ['fuselage', P.C([[336, 0.1, 316, 326], [348, 0.38, 307, 332, 2.4], [390, 0.62, 300, 336, 2.7], [432, 0.74, 293, 338, 2.8], [480, 0.77, 284, 338, 2.9], [583, 0.77, 284, 340, 2.9], [640, 0.66, 298, 342, 2.7], [690, 0.38, 320, 346], [722, 0.12, 335, 348]])],
        ['fuselage', P.C([[459, 0.27, 292, 325, 2.4, null, 0.95], [475, 0.33, 288, 329, 2.7, null, 0.95], [583, 0.34, 288, 330, 2.7, null, 0.95], [605, 0.3, 291, 332, 2.5, null, 0.97], [640, 0.26, 302, 331, 2.3, null, 1.0]]), true, 26], // turbines
        ['fuselage', P.C([[318, 0.04, 424, 430, 2, null, 1.18], [335, 0.14, 418, 436, 2, null, 1.22], [362, 0.08, 424, 436, 2, null, 1.26]]), true, 18], // pied du train
      ],
      vitres: [
        [P.v([{ s: 264, x: 0.31 }, { s: 303, x: 0.31 }, [304, 338], [275, 374]])], [P.v([[281, 375], [312, 337], [336, 337], [336, 375]])],
        [P.v([{ s: 306, x: 0.35 }, { s: 331, x: 0.35 }, { s: 331, x: 0.96 }, { s: 306, x: 0.9 }])], [P.v([[231, 400], [240, 381], [271, 380], [271, 425], [246, 420]]), { rond: 0.18 }],
        ...[372, 393].map((x) => [P.v([[x, 341], [x + 17, 341], [x + 17, 385], [x, 385]]), { rond: 0.06 }]), ...[440, 488].map((x) => [P.v([[x, 341], [x + 42, 341], [x + 42, 385], [x, 385]]), { rond: 0.08 }]),
      ],
      portes: [[P.v([[278, 372], [309, 333], [340, 333], [340, 408], [278, 408]]), { large: 0.018 }], [P.v([[435, 331], [542, 331], [542, 430], [435, 430]]), { large: 0.018 }], [P.v([[368, 334], [415, 334], [415, 390], [368, 390]]), { large: 0.014 }]],
      rotor: { d: 16.36, pales: 4, corde: 0.53, pied: 1.7, bout: 'fleche', vrille: 16, s: 4.45, y: Y(253), mat: 0.2, tete: { mat: 'grisFonce', r: 0.42, bielle: 0.36, croix: 0.75, amortisseur: 1 } }, socle: Y(287),
      derive: [{ y: Y(400), s: S(978), c: 1.63, e: 0.12 }, { y: Y(366), s: S(980), c: 1.82, e: 0.15 }, { y: Y(331), s: S(1009), c: 1.45, e: 0.17 }, { y: Y(243), s: S(1091), c: 0.92, e: 0.2 }, { y: Y(236), s: S(1099), c: 0.7, e: 0.14 }],
      plans: [{ sections: [{ x: 0, y: Y(376), s: 13.05, c: 1.12, e: 0.13 }, { x: 2.15, y: Y(376), s: 13.22, c: 0.8, e: 0.11 }, { x: 2.2, y: Y(376), s: 13.3, c: 0.6, e: 0.07 }] }],
      queue: { d: 3.35, pales: 4, corde: 0.25, x: -0.42, y: Y(246), s: S(1112), arbre: 0.12, tete: { mat: 'grisFonce', r: 0.18, h: 0.1 } },
      train: { fixe: true, sol: Y(468), jambes: [{ x: 1.38, s: S(420), haut: Y(405), roue: 0.33, ecart: 0.02, mat: 'grisFonce' }, { x: 0, s: S(967), haut: Y(415), roue: 0.2, ecart: 0.02, mat: 'grisFonce' }] },
      extra: [(m) => {
        m.ajoute(vitrage(P.C([[201, 0.08, 400, 413], [212, 0.32, 390, 421, 2.2], [232, 0.56, 379, 427, 2.4], [262, 0.82, 366, 432, 2.7, 408], [285, 0.96, 346, 435, 2.9, 402], [305, 1.05, 330, 436, 3.1, 398], [337, 1.12, 318, 438, 3.4, 392]]), P.v([{ s: 263, x: -0.22 }, { s: 263, x: 0.22 }, { s: 303, x: 0.22 }, { s: 303, x: -0.22 }]))); // vitre centrale
        m.symetrique(disqueAvant('sombre', 0.25, [0.95, Y(308), S(458)], 22)).symetrique(disqueArriere('sombre', 0.24, [1.0, Y(317), S(641)], 22));
        m.symetrique(tuyau('fuselage', [[1.0, Y(428), S(325)], [1.34, Y(446), S(410)]], 0.085, { rayons: [0.11, 0.075] })); // bras du train
        m.symetrique(cylindre('metal', [1.18, Y(333), -S(400)], [1.18, Y(333), -S(616)], 0.02, 6)); // rail de la porte coulissante
        m.ajoute(tuyau('fuselage', [[-0.02, Y(255), S(1085)], [-0.02, Y(247), S(1135)]], 0.24, { rayons: [0.24, 0.12], n: 16 })); // boîte du rotor de queue
      }],
      feux: { bout: { x: 1.2, y: Y(400), s: 3.2 }, queue: [0, Y(236), S(1160)], haut: [Y(295), S(560)], bas: [Y(441), S(480)] },
    });
  },

  // Boeing Chinook : mesuré sur le plan libre « Boeing CH-47 Chinook 3-view line drawing » (Wikimedia Commons), redressé de 2,4°
  h47: () => {
    const P = releve(53.8, 828, 985, 0.0427), { S, Y } = P;
    const D = [{ y: Y(930, 1500), s: S(1412), c: 4.62, e: 0.22 }, { y: Y(885, 1500), s: S(1432), c: 4.2, e: 0.24 }, { y: Y(848, 1500), s: S(1449), c: 3.85, e: 0.26 }, { y: Y(828, 1500), s: S(1482), c: 3.2, e: 0.3 }, { y: Y(816, 1500), s: S(1530), c: 2.1, e: 0.4 }];
    return helico({
      ref: { long: 30.1, env: 18.3 }, cock: S(880), centre: 0.3,
      C: P.C([[828, 0.25, 988, 1004], [834, 0.55, 979, 1015, 2.4], [850, 0.86, 969, 1027, 2.6], [874, 1.08, 961, 1034, 3, 1000], [887, 1.15, 938, 1038, 3.2, 990], [900, 1.19, 916, 1041, 3.4, 980], [925, 1.24, 913, 1043, 3.6], [960, 1.27, 913, 1045, 3.8], [1035, 1.28, 915, 1050, 4], [1200, 1.28, 921, 1063, 4], [1410, 1.28, 930, 1074, 4], [1470, 1.28, 932, 1077, 3.9], [1512, 1.27, 935, 1068, 3.7], [1570, 1.22, 938, 1050, 3.4], [1620, 1.12, 945, 1023, 3], [1655, 0.95, 962, 992, 2.6]]),
      coques: [
        ['fuselage', P.C([[899, 0.3, 878, 925, 3], [904, 0.5, 866, 930, 3.2], [955, 0.56, 858, 930, 3.4], [1005, 0.5, 872, 930, 3.2], [1031, 0.36, 882, 930, 3], [1038, 0.24, 890, 925]])], // pylône avant
        ['fuselage', P.C([[1036, 0.3, 910, 930, 3], [1200, 0.32, 914, 935, 3], [1420, 0.32, 924, 945, 3]]), false, 20], // tunnel de transmission
        ['fuselage', P.C([[1036, 0.12, 1000, 1046, 3, null, 1.2], [1052, 0.5, 996, 1056, 3.4, null, 1.34], [1125, 0.66, 998, 1061, 3.6, null, 1.4], [1395, 0.66, 1011, 1073, 3.6, null, 1.4], [1485, 0.6, 1015, 1077, 3.4, null, 1.36], [1510, 0.4, 1022, 1070, 3, null, 1.3], [1520, 0.1, 1036, 1052, 2.6, null, 1.2]]), true, 30], // réservoirs
        ['fuselage', P.C([[1472, 0.44, 908, 956, 2.2, null, 1.28], [1500, 0.44, 910, 956, 2.3, null, 1.28], [1540, 0.36, 922, 952, 2.2, null, 1.28]]), true, 26], // turbines
      ],
      vitres: [
        [P.v([{ s: 874, x: 0.24 }, { s: 897, x: 0.24 }, [900, 936], [886, 964]]), { rond: 0.05 }], [P.v([[889, 972], [905, 940], [917, 940], [903, 975]]), { rond: 0.05 }], [P.v([[906, 976], [920, 942], [930, 942], [938, 957], [928, 976]]), { rond: 0.05 }],
        [P.v([[876, 1010], [890, 978], [927, 980], [911, 1013]]), { rond: 0.05 }], [P.v([[838, 1002], [846, 986], [884, 972], [862, 1024], [844, 1016]]), { rond: 0.1 }], [P.v([[892, 934], [900, 925], [925, 924], [928, 937]]), { rond: 0.05 }],
        ...[[999, 971], [1104, 976], [1211, 982], [1320, 987], [1426, 991]].map(([x, y]) => [P.v(Array.from({ length: 8 }, (_, i) => [x + 17 * Math.cos(i * Math.PI / 4), y + 17 * Math.sin(i * Math.PI / 4)])), { rond: 0.12 }]),
      ],
      portes: [[P.v([[973, 947], [1027, 950], [1025, 996], [971, 993]]), { large: 0.018 }]],
      rotor: { d: 18.29, pales: 3, corde: 0.81, pied: 2.3, bout: 'droit', vrille: 12, s: S(945), y: Y(851, 945), mat: 0.2, tete: { mat: 'grisFonce', r: 0.4, h: 0.14, bielle: 0.24, amortisseur: 1 } }, socle: Y(866, 945),
      derive: D,
      train: { fixe: true, sol: Y(1108, 1145), jambes: [{ x: 1.62, s: S(1145), haut: Y(1055, 1145), roue: 0.31, ecart: 0.4, mat: 'grisFonce' }, { x: 1.72, s: S(1490), haut: Y(1062, 1490), roue: 0.31, ecart: 0.02, sol: Y(1108, 1490), mat: 'grisFonce' }] },
      extra: [(m, pieces) => {
        m.ajoute(vitrage(P.C([[850, 0.86, 969, 1027, 2.6], [874, 1.08, 961, 1034, 3, 1000], [887, 1.15, 938, 1038, 3.2, 990], [900, 1.19, 916, 1041, 3.4, 980], [925, 1.24, 913, 1043, 3.6]]), P.v([{ s: 874, x: -0.19 }, { s: 874, x: 0.19 }, { s: 897, x: 0.19 }, { s: 897, x: -0.19 }]), { rond: 0.05 }));
        const s2 = S(1553), y2 = Y(797, 1553);
        m.ajoute(cylindre('metal', [0, y2 - 0.45, -s2], [0, y2, -s2], 0.2, 18, 0.17));
        pieces.push({ nom: 'rotor', pos: [0, y2, -s2], maille: rotorHelico({ d: 18.29, pales: 3, corde: 0.81, pied: 2.3, vrille: 12, sens: -1, tete: { mat: 'grisFonce', r: 0.4, h: 0.14, bielle: 0.24, amortisseur: 1 } }), sens: -1, axe: 'y', r: 9.15 });
        m.symetrique(revolution('grisFonce', [[0, 0.06], [0.68, 0.55], [0.74, 0.5]], [1.28, Y(933, 1455), S(1436)], 26)); // grille conique devant la turbine
        m.symetrique(revolution('echappement', [[0, 0.33], [0.55, 0.28], [0.55, 0.24]], [1.28, Y(937, 1545), S(1540)], 24, { debut: false, fin: false })).symetrique(disqueArriere('sombre', 0.27, [1.28, Y(937, 1545), S(1562)], 22));
        m.ajoute(cylindre('sombre', [0.28, Y(868, 910), -(S(899))], [0.28, Y(868, 910), -(S(897))], 0.09, 14)); // phare du pylône
      }],
      feux: { bout: { x: 2.08, y: Y(1040, 1200), s: S(1200) }, queue: [0, Y(900, 1650), S(1663)], haut: [Y(908, 1250), S(1250)], bas: [Y(1070, 1300), S(1300)] },
    });
  },

  // Boeing Apache (aussi Tigre) : mesuré sur le plan libre « McDonnell Douglas AH-64 Apache 3-view line drawing » (Wikimedia Commons)
  h64: () => {
    const P = releve(89.7, 220, 380), { S, Y } = P;
    const V = P.C([[342, 0.3, 360, 420, 3], [372, 0.42, 336, 425, 4], [470, 0.46, 293, 425, 5], [500, 0.47, 284, 425, 5], [550, 0.47, 272, 420, 5], [576, 0.46, 270, 400, 5]]);
    return helico({
      ref: { long: 17.73, env: 14.63 }, cock: S(480),
      C: P.C([[283, 0.22, 396, 458], [310, 0.36, 386, 464, 2.6], [345, 0.44, 376, 466, 3], [420, 0.5, 384, 467, 3.2], [500, 0.53, 362, 467, 3.2], [560, 0.55, 330, 466, 3.2], [585, 0.56, 290, 466, 3.2], [612, 0.57, 268, 464, 3.2], [700, 0.58, 262, 460, 3.1], [800, 0.57, 262, 457, 3], [870, 0.52, 284, 455, 2.9], [940, 0.44, 310, 452, 2.7], [1010, 0.36, 332, 448, 2.5], [1200, 0.27, 336, 432, 2.3], [1380, 0.2, 338, 416, 2.2], [1470, 0.14, 344, 408], [1492, 0.05, 362, 398]]),
      coques: [
        ['verre', V, false, 40],
        ['fuselage', P.C([[608, 0.2, 298, 345, 2.4, null, 0.92], [626, 0.32, 284, 353, 2.8, null, 0.95], [700, 0.38, 280, 355, 3, null, 0.96], [890, 0.36, 281, 353, 3, null, 0.96], [900, 0.32, 284, 351, 2.8, null, 0.96]]), true, 28], // turbines
        ['sombre', P.C([[900, 0.3, 285, 349, 3, null, 0.97], [935, 0.27, 287, 345, 3, null, 1.0]]), true, 20], // sorties d'air froid
        ['fuselage', P.C([[316, 0.04, 436, 446, 2, null, 0.44], [345, 0.18, 425, 465, 3, null, 0.56], [480, 0.22, 418, 466, 3.2, null, 0.62], [610, 0.2, 412, 464, 3, null, 0.62], [655, 0.05, 425, 450, 2, null, 0.56]]), true, 22], // soutes électroniques
        ['fuselage', P.C([[548, 0.3, 262, 280], [600, 0.42, 254, 285, 2.8], [780, 0.4, 250, 285, 2.8], [860, 0.25, 275, 300]])],
      ],
      rotor: { d: 14.63, pales: 4, corde: 0.533, pied: 1.35, bout: 'fleche', s: S(668), y: Y(205), mat: 0.16, tete: { mat: 'grisFonce', r: 0.36, bielle: 0.3, amortisseur: 1, fourche: 1 } }, socle: Y(255),
      derive: [{ y: Y(370), s: S(1360), c: 1.6, e: 0.16 }, { y: Y(320), s: S(1393), c: 1.2, e: 0.18 }, { y: Y(165), s: S(1472), c: 1.0, e: 0.18 }, { y: Y(115), s: S(1489), c: 1.0, e: 0.12 }],
      plans: [
        { sections: [{ x: 0, y: Y(343), s: S(1455), c: 1.0, e: 0.11 }, { x: 1.7, y: Y(343), s: S(1458), c: 0.84, e: 0.1 }] },
        { mat: 'fuselage', sections: [{ x: 0.4, y: Y(382), s: S(642), c: 1.25, e: 0.16, d: 2 }, { x: 2.6, y: Y(380), s: S(655), c: 0.95, e: 0.14, d: 2 }] },
      ],
      queue: { d: 2.79, pales: 4, corde: 0.25, x: 0.36, y: Y(165), s: S(1483), arbre: 0.1, tete: { mat: 'grisFonce', r: 0.15, h: 0.1 } },
      train: { fixe: true, sol: Y(551), jambes: [{ x: 1.02, s: S(587), haut: Y(462), roue: 0.33, ecart: 0.02, mat: 'grisFonce' }, { x: 0, s: S(1545), haut: Y(385), roue: 0.2, ecart: 0.02, sol: Y(448), mat: 'grisFonce' }] },
      extra: [(m) => {
        const cadre = (x0, l = 0.03) => arceau(m, V, S(x0), { large: l * 2, ep: 0.012 }); // montants de la verrière
        for (const x of [374, 470, 574]) cadre(x);
        m.symetrique(tuyau('fuselage', [[0.34, Y(338), S(376)], [0.4, Y(297), S(470)], [0.41, Y(276), S(552)]], 0.022, { n: 8 })).symetrique(tuyau('fuselage', [[0.43, Y(404), S(352)], [0.455, Y(372), S(470)], [0.46, Y(346), S(574)]], 0.03, { n: 8 }));
        m.ajoute(cylindre('sombre', [-0.26, Y(434), -S(250)], [0.26, Y(434), -S(250)], 0.31, 26)); // viseurs du nez : deux boules qui tournent
        m.symetrique(cylindre('fuselage', [0.26, Y(434), -S(250)], [0.36, Y(434), -S(250)], 0.31, 26, 0.24)).ajoute(ellipsoide('fuselage', [0, Y(388), S(246)], [0.17, 0.17, 0.2], { n: 18, p: 10 })).ajoute(disqueAvant('verre', 0.1, [0, Y(388), S(228)], 16));
        m.symetrique(disqueAvant('verre', 0.13, [0.14, Y(432), S(222)], 18));
        m.ajoute(cylindre('sombre', [0, Y(508), -S(488)], [0, Y(508), -S(430)], 0.1, 12)).ajoute(cylindre('sombre', [0, Y(508), -S(430)], [0, Y(508), -S(334)], 0.038, 10)).ajoute(cylindre('sombre', [0, Y(465), -S(458)], [0, Y(508), -S(462)], 0.09, 12)); // canon
        m.symetrique(disqueAvant('sombre', 0.24, [0.93, Y(320), S(607)], 20));
        for (const [x, n] of [[1.5, 0], [2.3, 1]]) {
          m.symetrique(aile('fuselage', [{ x: x - 0.04, y: Y(395), s: S(650), c: 0.7, e: 0.1, d: 90 }, { x: x - 0.04, y: Y(420), s: S(650), c: 0.7, e: 0.1, d: 90 }], { cambre: 0 }));
          if (n) m.symetrique(revolution('grisFonce', [[0, 0.2], [0.05, 0.22], [1.55, 0.22], [1.6, 0.18]], [x, Y(445), S(600)], 22)).symetrique(disqueAvant('sombre', 0.19, [x, Y(445), S(599)], 18)); // panier de roquettes
          else for (const [dx, dy] of [[-0.13, 0], [0.13, 0], [-0.13, -0.26], [0.13, -0.26]]) m.symetrique(revolution('grisFonce', [[0, 0.02], [0.08, 0.08], [0.2, 0.09], [1.5, 0.09], [1.52, 0.05]], [x + dx, Y(438) + dy, S(575)], 12)); // missiles
        }
        m.symetrique(tuyau('fuselage', [[0.5, Y(462), S(520)], [1.02, Y(515), S(585)]], 0.07));
        m.ajoute(cylindre('metal', [0, Y(205), -S(668)], [0, Y(178), -S(668)], 0.12, 14)).ajoute(ellipsoide('fuselage', [0, Y(160), S(668)], [0.45, 0.25, 0.45], { n: 26, p: 12 })); // radar au-dessus du rotor
      }],
      feux: { bout: { x: 2.62, y: Y(380), s: S(690) }, queue: [0, Y(112), S(1585)], haut: [Y(246), S(740)], bas: [Y(466), S(700)] },
    });
  },

  // Convertible V-22 Osprey, rotors basculés vers l'avant comme en croisière : mesuré sur le plan libre « Bell Boeing MV-22 Osprey line drawing » (Wikimedia Commons)
  v22: () => {
    const P = releve(36.9, 1024, 350), { S, Y } = P;
    const C = P.C([[1024, 0.12, 362, 383], [1034, 0.42, 352, 388, 2.3], [1050, 0.66, 345, 394, 2.4], [1067, 0.84, 340, 398, 2.6, 372], [1080, 0.98, 327, 400, 2.8, 368], [1094, 1.1, 314, 402, 3, 362], [1118, 1.22, 308, 402, 3.2, 358], [1140, 1.28, 306, 402, 3.4, 356], [1190, 1.3, 303, 402, 3.6], [1290, 1.3, 305, 402, 3.6], [1428, 1.29, 306, 401, 3.5], [1480, 1.25, 311, 381, 3.2], [1540, 1.18, 312, 349, 2.9], [1588, 1.12, 303, 324, 2.7], [1660, 1.02, 304, 319, 2.6]]);
    const m = new Maille(), W = [{ x: 0.9, y: 1.58, s: 5.68, c: 2.56, e: 0.225, d: 3 }, { x: 6.55, y: 1.95, s: 5.2, c: 2.44, e: 0.225, d: 3 }], X = 6.97;
    m.ajoute(coque('fuselage', C, { n: 44, pas: 5 }));
    m.ajoute(coque('fuselage', P.C([[1172, 0.3, 298, 312], [1200, 0.95, 284, 318, 2.8], [1235, 1.22, 272, 325, 3], [1290, 1.24, 267, 328, 3], [1345, 1.12, 283, 325, 2.8], [1415, 0.75, 303, 322], [1445, 0.3, 310, 320]]), { n: 34, pas: 5 })); // carénage de l'aile
    m.symetrique(coque('fuselage', P.C([[1196, 0.1, 368, 390, 2.4, null, 1.2], [1230, 0.48, 358, 399, 2.8, null, 1.3], [1282, 0.8, 354, 401, 3, null, 1.4], [1352, 0.86, 350, 401, 3, null, 1.42], [1410, 0.72, 341, 400, 2.9, null, 1.38], [1462, 0.45, 339, 388, 2.7, null, 1.3], [1492, 0.1, 350, 368, 2.4, null, 1.22]]), { n: 30, pas: 5 })); // réservoirs latéraux
    for (const [V, o] of [
      [P.v([{ s: 1069, x: 0.05 }, { s: 1092, x: 0.05 }, [1093, 326], [1073, 350]]), { rond: 0.06 }], [P.v([[1092, 322], [1131, 322], [1121, 362], [1096, 354]]), { rond: 0.08 }], [P.v([[1056, 367], [1070, 354], [1089, 361], [1074, 375], [1060, 374]]), { rond: 0.06 }],
      [P.v([{ s: 1096, x: 0.3 }, { s: 1128, x: 0.3 }, { s: 1128, x: 0.95 }, { s: 1096, x: 0.85 }]), { rond: 0.06 }], ...[[1212, 337], [1345, 339]].map(([x, y]) => [P.v(Array.from({ length: 8 }, (_, i) => [x + 7 * Math.cos(i * Math.PI / 4), y + 7 * Math.sin(i * Math.PI / 4)])), { rond: 0.08 }]),
    ]) m.symetrique(vitrage(C, V, o));
    m.symetrique(trait(C, P.v([[1150, 324], [1184, 324], [1184, 383], [1150, 383]]), { large: 0.02 }));
    m.symetrique(aile('aile', [{ ...W[0], x: 0 }, ...W], { n: 14 }));
    // Nacelles basculantes : boîte de transmission devant, moteur dessous, tuyère carrée derrière
    m.symetrique(coque('fuselage', coupes([[4.15, 0.46, 2.72, 1.84, 2.4, null, X], [4.3, 0.52, 2.84, 1.72, 2.6, null, X], [5.0, 0.56, 2.86, 1.66, 2.8, null, X], [6.4, 0.55, 2.84, 1.6, 2.8, null, X], [7.4, 0.48, 2.7, 1.5, 2.6, null, X], [8.1, 0.3, 2.42, 1.5, 2.4, null, X]]), { n: 32, pas: 5 }));
    m.symetrique(coque('fuselage', coupes([[4.45, 0.3, 1.8, 1.12, 3, null, X + 0.03], [4.75, 0.5, 1.9, 1.0, 3.2, null, X + 0.03], [6.2, 0.56, 1.95, 0.98, 3.2, null, X + 0.03], [7.6, 0.5, 2.1, 1.05, 3.2, null, X + 0.02], [8.2, 0.45, 2.2, 1.16, 3.6, null, X], [9.0, 0.43, 2.22, 1.2, 4, null, X]]), { n: 32, pas: 5 }));
    m.symetrique(coque('sombre', coupes([[8.9, 0.39, 2.17, 1.25, 4, null, X], [9.02, 0.39, 2.17, 1.25, 4, null, X]]), { n: 24, pas: 1 })).symetrique(coque('sombre', coupes([[4.42, 0.26, 1.72, 1.2, 3, null, X + 0.03], [4.5, 0.26, 1.72, 1.2, 3, null, X + 0.03]]), { n: 20, pas: 1 }));
    const D = [{ y: Y(345), s: S(1598), c: 1.82, e: 0.1 }, { y: Y(316), s: S(1585), c: 2.17, e: 0.1 }, { y: Y(220), s: S(1618), c: 1.27, e: 0.1 }, { y: Y(213), s: S(1624), c: 1.0, e: 0.06 }];
    m.symetrique(new Maille().ajoute(derive('derive', D, { n: 12 }), ([x, y, z]) => [x + 2.7, y, z])); // deux dérives au bout du plan horizontal
    m.symetrique(aile('stab', [{ x: 0, y: Y(312), s: 15.1, c: 2.25, e: 0.15, d: 0 }, { x: 2.7, y: Y(312), s: 15.1, c: 2.25, e: 0.13, d: 0 }], { n: 12, cambre: 0 }));
    m.ajoute(tuyau('fuselage', [[0.42, Y(357), S(1050)], [0.42, Y(359), S(1008)]], 0.09, { rayons: [0.12, 0.07] })).ajoute(ellipsoide('sombre', [0, Y(396), S(1044)], [0.16, 0.16, 0.16], { n: 16, p: 10 })); // perche de ravitaillement et caméra
    const g = (c) => new Maille().ajoute(rotorHelico({ d: 11.6, pales: 3, corde: 0.66, pied: 1.15, cone: 0, vrille: 34, sens: c, tete: { mat: 'grisFonce', r: 0.46, h: 0.2, coiffe: [0.5, 0.75, 0.05] } }), ([x, y, z]) => [x, -z, y]);
    const pieces = [1, -1].map((c) => ({ nom: 'helice', pos: [c * X, 2.28, -3.75], maille: g(-c), sens: c, r: 5.8 }));
    m.symetrique(cylindre('metal', [X, 2.28, -3.8], [X, 2.28, -4.2], 0.36, 20, 0.44));
    pieces.push(train({ sol: Y(425), jambes: [{ x: 0, s: 2.0, haut: Y(395), roue: 0.28, ecart: 0.34, mat: 'grisFonce' }, { x: 1.75, s: 9.4, haut: Y(392), roue: 0.36, ecart: 0.42, mat: 'grisFonce' }] }));
    pieces.push(...feux({ x: 7.5, y: 2.0, s: 6 }, [0, Y(311), S(1664)], [Y(266), S(1290)], [Y(403), S(1250)]));
    return { maille: m, pieces, centre: { s: 6.8, y: 0.4 }, sol: Y(425), ref: { long: 17.5, env: 25.8 }, plan: planDe(C, { cock: S(1118), der: D, ail: W }) };
  },

  // Chasseur européen (référence : Eurofighter Typhoon) : aile delta, plans canard près du nez, prise d'air sous le ventre
  // Eurofighter Typhoon : mesuré sur le plan libre « Eurofighter Typhoon line drawing » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe des tuyères.
  typhoon: () => {
    const C = [
      { s: 0, l: 0.02, h: 0.02, y: 0.03 }, { s: 0.5, l: 0.21, h: 0.2, y: 0.065 }, { s: 1.0, l: 0.35, h: 0.33, y: 0.115 },
      { s: 1.5, l: 0.45, h: 0.43, y: 0.17, e: 2.1 }, { s: 2.2, l: 0.56, h: 0.53, hb: 0.5, y: 0.25, e: 2.2 },
      { s: 3.3, l: 0.7, h: 0.6, hb: 0.52, y: 0.25, e: 2.5 }, { s: 4.5, l: 0.78, h: 0.67, hb: 0.6, y: 0.25, e: 2.6 },
      { s: 5.6, l: 0.86, h: 0.75, hb: 0.85, y: 0.2, e: 2.7 }, { s: 6.4, l: 0.94, h: 1.0, hb: 1.13, y: 0.2, e: 2.8 },
      { s: 8, l: 0.97, h: 0.84, hb: 1.13, y: 0.2, e: 2.9 }, { s: 10, l: 0.97, h: 0.7, hb: 1.12, y: 0.2, e: 2.9 },
      { s: 11.6, l: 0.96, h: 0.6, hb: 1.03, y: 0.2, e: 2.8 }, { s: 13, l: 0.99, h: 0.52, hb: 0.94, y: 0.2, e: 2.7 },
      { s: 14.25, l: 0.97, h: 0.36, hb: 0.82, y: 0.2, e: 2.5 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 40 }));
    // Prise d'air ventrale en « sourire », séparée en deux par une cloison
    const P = [{ s: 4.5, l: 0.82, h: 0.32, hb: 0.36, y: -0.65, e: 3.2 }, { s: 5.5, l: 0.9, h: 0.38, hb: 0.36, y: -0.6, e: 3 }, { s: 7, l: 0.95, h: 0.42, hb: 0.38, y: -0.55, e: 2.9 }, { s: 9.5, l: 0.9, h: 0.35, hb: 0.4, y: -0.53, e: 2.8 }, { s: 11.2, l: 0.7, h: 0.2, hb: 0.3, y: -0.55, e: 2.6 }];
    m.ajoute(coque('fuselage', P, { n: 36 }));
    m.ajoute(coque('sombre', [{ s: 4.49, l: 0.75, h: 0.26, hb: 0.3, y: -0.65, e: 3.2 }, { s: 4.56, l: 0.75, h: 0.26, hb: 0.3, y: -0.65, e: 3.2 }], { n: 36 }));
    m.ajoute(derive('fuselage', [{ y: -0.95, s: 4.5, c: 0.6, e: 0.06 }, { y: -0.33, s: 4.4, c: 0.7, e: 0.06 }]));
    // Verrière (arceau du pare-brise et arceau arrière)
    const V = [{ s: 2.25, l: 0.06, h: 0.03, hb: 0.02, y: 0.78 }, { s: 2.6, l: 0.38, h: 0.18, hb: 0.04, y: 0.79 }, { s: 3.2, l: 0.46, h: 0.45, hb: 0.05, y: 0.83 }, { s: 4.0, l: 0.5, h: 0.66, hb: 0.05, y: 0.88 }, { s: 4.8, l: 0.49, h: 0.6, hb: 0.05, y: 0.93 }, { s: 5.6, l: 0.42, h: 0.44, hb: 0.05, y: 0.98 }, { s: 6.15, l: 0.3, h: 0.27, hb: 0.05, y: 1.0 }];
    verriere(m, V);
    arceau(m, V, 3.62, { large: 0.08 }); arceau(m, V, 6.05, { large: 0.1 });
    // Aile delta (flèche 53°), nacelles de contre-mesures en bout d'aile
    const W = [{ x: 0.6, y: -0.1, s: 5.3, c: 8.8, e: 0.035, d: -1 }, { x: 1.0, y: -0.1, s: 5.72, c: 8.36, e: 0.035, d: -1 }, { x: 1.25, y: -0.105, s: 6.25, c: 7.26, e: 0.04, d: -1 }, { x: 1.6, y: -0.11, s: 6.69, c: 6.37, e: 0.04, d: -1 }, { x: 5.3, y: -0.17, s: 11.47, c: 1.42, e: 0.035, d: -1 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.004 }));
    m.symetrique(revolution('gris', [[0, 0.005], [0.35, 0.08], [0.9, 0.11], [1.9, 0.11], [2.3, 0.06]], [5.46, -0.17, 10.95], 12));
    // Plans canard (monobloc), sous la verrière
    m.symetrique(aile('stab', [{ x: 0.55, y: 0.22, s: 2.5, c: 1.5, e: 0.045, d: -4 }, { x: 1.95, y: 0.12, s: 3.92, c: 0.44, e: 0.04, d: -4 }], { cambre: 0 }));
    // Dérive et son carénage avant
    const D = deriveDe(11.15, 57, [[0.8, 3.5, 0.05], [1.18, 3.1, 0.05], [3.5, 0.63, 0.03]]);
    m.ajoute(derive('derive', D));
    m.ajoute(coque('fuselage', [{ s: 10.7, l: 0.2, h: 0.02, y: 0.86 }, { s: 11.3, l: 0.2, h: 0.32, y: 0.86 }, { s: 12.6, l: 0.19, h: 0.32, y: 0.86 }, { s: 13.0, l: 0.12, h: 0.12, y: 0.86 }], { n: 16 }));
    for (const x of [0.48, -0.48]) tuyere(m, x, 0, 14.2, 0.45, 0.75);
    const sol = -1.75;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 5.4, haut: -0.95, roue: 0.25, ecart: 0.02 }, { x: 1.7, s: 9.6, haut: -0.25, roue: 0.37, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 5.46, y: -0.17, s: 11.6 }, [0, 3.0, 15.4], [1.1, 7.5], [-0.95, 8]));
    return { maille: m, pieces, centre: { s: 9.2, y: 0 }, sol, ref: { long: 15.96, env: 10.95 }, plan: planDe(C, { cock: 4.2, der: D, ail: W }) };
  },


  // Chasseur furtif (référence : F-35 ; aussi F-22)
  // Hauteurs comptées depuis l'axe de la tuyère.
  // F-35A Lightning II : mesuré sur le plan libre « Lockheed Martin F-35A Lightning II 3-view drawing » (Wikimedia Commons) et sur des photos.
  // Hauteurs comptées depuis l'arête de l'entrée d'air. Corps à facettes : une arête vive va du nez à l'aile.
  f35: () => {
    const m = new Maille(), R = (s, pts) => pts.map(([x, y, ds = 0]) => [x, y, s + ds]);
    // Nez, poste de pilotage, puis dos rond du moteur. Points : dos, épaule, flanc haut, arête, flanc bas, angle bas, ventre
    m.ajoute(nappe('fuselage', [
      R(0.02, [[0, -0.19], [0.006, -0.191], [0.012, -0.195], [0.016, -0.2], [0.012, -0.205], [0.006, -0.209], [0, -0.21]]),
      R(0.25, [[0, -0.05], [0.07, -0.065], [0.125, -0.115], [0.15, -0.19], [0.11, -0.27], [0.06, -0.32], [0, -0.335]]),
      R(0.5, [[0, 0.045], [0.12, 0.02], [0.22, -0.06], [0.27, -0.18], [0.2, -0.32], [0.11, -0.41], [0, -0.435]]),
      R(1.0, [[0, 0.2], [0.2, 0.16], [0.36, 0.04], [0.46, -0.15], [0.36, -0.37], [0.2, -0.54], [0, -0.585]]),
      R(1.5, [[0, 0.3], [0.25, 0.25], [0.44, 0.1], [0.54, -0.13], [0.44, -0.4], [0.28, -0.63], [0, -0.69]]),
      R(2.0, [[0, 0.41], [0.29, 0.35], [0.49, 0.17], [0.6, -0.1], [0.5, -0.42], [0.35, -0.7], [0, -0.75]]),
      R(3.0, [[0, 0.45], [0.42, 0.44], [0.6, 0.28], [0.72, -0.02], [0.59, -0.42], [0.42, -0.75], [0, -0.8]]),
      R(4.0, [[0, 0.62], [0.42, 0.6], [0.62, 0.42], [0.85, 0.09], [0.67, -0.4], [0.46, -0.79], [0, -0.84]]),
      R(4.75, [[0, 0.99], [0.26, 0.86], [0.6, 0.57], [1.04, 0.22], [0.76, -0.38], [0.48, -0.82], [0, -0.87]]),
      R(5.5, [[0, 1.0], [0.24, 0.89], [0.55, 0.63], [0.95, 0.3], [0.76, -0.36], [0.48, -0.8], [0, -0.85]]),
      R(6.5, [[0, 0.92], [0.3, 0.84], [0.56, 0.6], [0.78, 0.25], [0.7, -0.35], [0.48, -0.75], [0, -0.8]]),
      R(8.5, [[0, 0.89], [0.33, 0.81], [0.58, 0.56], [0.72, 0.2], [0.68, -0.35], [0.45, -0.7], [0, -0.78]]),
      R(11.0, [[0, 0.82], [0.34, 0.74], [0.59, 0.49], [0.71, 0.12], [0.66, -0.35], [0.42, -0.68], [0, -0.78]]),
      R(12.6, [[0, 0.71], [0.34, 0.62], [0.58, 0.38], [0.69, 0.02], [0.6, -0.36], [0.35, -0.62], [0, -0.72]]),
      R(13.4, [[0, 0.61], [0.33, 0.52], [0.57, 0.28], [0.66, -0.04], [0.57, -0.37], [0.33, -0.61], [0, -0.7]]),
    ], { plis: [3], vifs: [3], pas: 4 }));
    // Tronc : entrées d'air en losange, épaules, flancs rentrants, soutes. L'arête (5e point) mène au bord d'attaque de l'aile
    const LEVRE = [[1.03, 0.235, 4.75], [1.53, -0.02, 4.25], [1.24, -0.74, 4.9], [0.55, -0.76, 5.0]]; // coins de l'entrée d'air
    m.ajoute(nappe('fuselage', [
      [[0, 0.1, 4.8], [0.6, 0.15, 4.8], LEVRE[0], [1.28, 0.108, 4.5], LEVRE[1], [1.43, -0.27, 4.475], [1.29, -0.62, 4.79], LEVRE[2], LEVRE[3], [0, -0.76, 5.0]],
      [[0, 0.25, 5.1], [0.7, 0.3, 5.1], [1.05, 0.34, 5.1], [1.42, 0.17, 4.87], [1.68, -0.01, 4.62], [1.58, -0.34, 4.85], [1.42, -0.76, 5.15], [1.24, -0.9, 5.25], [0.6, -0.91, 5.3], [0, -0.91, 5.3]],
      R(5.8, [[0, 0.35], [0.7, 0.42], [1.1, 0.42], [1.47, 0.24], [1.72, 0], [1.62, -0.37], [1.46, -0.82], [1.22, -0.99], [0.6, -1.0], [0, -1.0]]),
      R(7.1, [[0, 0.35], [0.7, 0.44], [1.12, 0.44], [1.52, 0.28], [1.78, 0.04], [1.64, -0.38], [1.47, -0.85], [1.22, -1.03], [0.6, -1.03], [0, -1.03]]),
      // Sous l'aile, le flanc s'élargit pour loger le train
      R(8.3, [[0, 0.34], [0.72, 0.43], [1.14, 0.42], [1.56, 0.26], [2.2, 0.03], [1.95, -0.3], [1.52, -0.66], [1.21, -1.03], [0.6, -1.03], [0, -1.03]]),
      R(9.3, [[0, 0.33], [0.72, 0.42], [1.14, 0.41], [1.56, 0.26], [2.36, 0.02], [2.12, -0.32], [1.54, -0.62], [1.2, -1.03], [0.6, -1.03], [0, -1.03]]),
      R(10.5, [[0, 0.3], [0.73, 0.38], [1.14, 0.37], [1.54, 0.24], [2.3, 0.02], [2.05, -0.29], [1.42, -0.62], [1.08, -1.02], [0.5, -1.05], [0, -1.07]]),
      R(11.4, [[0, 0.3], [0.74, 0.34], [1.14, 0.34], [1.5, 0.23], [2.05, 0.03], [1.75, -0.25], [1.2, -0.62], [0.88, -0.96], [0.4, -1.13], [0, -1.2]]),
      R(12.4, [[0, 0.22], [0.74, 0.28], [1.12, 0.29], [1.42, 0.2], [1.64, 0.05], [1.42, -0.27], [1.02, -0.6], [0.74, -0.79], [0.34, -0.96], [0, -1.02]]),
      R(13.35, [[0, 0], [0.62, 0.02], [0.92, 0.17], [1.25, 0.15], [1.5, 0.04], [1.32, -0.23], [0.9, -0.45], [0.62, -0.58], [0.3, -0.72], [0, -0.75]]),
    ], { plis: [2, 4, 7], vifs: [4], pas: 5, entre: 3, debut: false }));
    for (const c of [1, -1]) {
      // Conduit noir des entrées d'air, et bosse qui dévie l'air le long du fuselage
      const coin = (d, k) => LEVRE.map(([x, y, s]) => [(x + (0.95 - x) * k) * c, y + (-0.3 - y) * k, -(s + d)]);
      const milieu = (q) => q.flatMap((p, i) => { const n = q[(i + 1) % 4]; return [0, 1, 2, 3].map((k) => p.map((v, d) => lerp(v, n[d], k / 4))); });
      m.ajoute(tube('sombre', [milieu(coin(0.012, 0.012)), milieu(coin(0.5, 0.04)), milieu(coin(1.1, 0.12))], { debut: false, double: true }));
      const bosse = lisse([{ s: 3.75, x: 0.62, y: -0.1, l: 0.05, h: 0.1 }, { s: 4.1, x: 0.7, y: -0.12, l: 0.09, h: 0.25 }, { s: 4.45, x: 0.77, y: -0.14, l: 0.14, h: 0.36 }, { s: 4.8, x: 0.82, y: -0.16, l: 0.22, h: 0.42 }, { s: 5.3, x: 0.83, y: -0.2, l: 0.29, h: 0.44 }, { s: 5.9, x: 0.72, y: -0.2, l: 0.2, h: 0.4 }], 5);
      m.ajoute(tube('fuselage', bosse.map((q) => Array.from({ length: 24 }, (_, k) => { const a = (k / 24) * 2 * Math.PI, u = Math.sin(a) * q.l, v = Math.cos(a) * q.h, t = 27 * RAD; return [(q.x + u * Math.cos(t) + v * Math.sin(t)) * c, q.y - u * Math.sin(t) + v * Math.cos(t), -q.s]; }))));
      // Poutres plates de chaque côté de la tuyère : elles portent les dérives et les empennages
      m.ajoute(coque('fuselage', [{ s: 11.4, x: 1.2 * c, l: 0.42, h: 0.2, hb: 0.3, y: 0.05, e: 2.4 }, { s: 13.0, x: 1.13 * c, l: 0.47, h: 0.21, hb: 0.36, y: 0.05, e: 3 }, { s: 13.5, x: 1.15 * c, l: 0.45, h: 0.18, hb: 0.34, y: 0.05, e: 3 }, { s: 14.0, x: 1.18 * c, l: 0.36, h: 0.13, hb: 0.28, y: 0.03, e: 2.6 }, { s: 14.9, x: 1.2 * c, l: 0.24, h: 0.05, hb: 0.12, y: 0.01, e: 2.4 }, { s: 15.45, x: 1.2 * c, l: 0.1, h: 0.02, hb: 0.03, y: 0 }], { n: 20 }));
    }
    // Caméra à facettes sous le nez
    m.ajoute(coque('verre', [{ s: 1.28, l: 0.03, h: 0.02, y: -0.63 }, { s: 1.6, l: 0.17, h: 0.05, hb: 0.13, y: -0.67 }, { s: 1.95, l: 0.14, h: 0.05, hb: 0.1, y: -0.73 }, { s: 2.15, l: 0.04, h: 0.02, y: -0.75 }], { n: 6, pas: 1 }));
    // Verrière : bulle étroite en haut, large à la base, qui finit en pointe dans le dos
    const V = [{ s: 1.88, l: 0.05, h: 0.02, hb: 0.02, y: 0.37, e: 1.7 }, { s: 2.2, l: 0.36, h: 0.19, hb: 0.05, y: 0.38, e: 1.7 }, { s: 2.6, l: 0.53, h: 0.44, hb: 0.06, y: 0.39, e: 1.65 }, { s: 3.0, l: 0.6, h: 0.65, hb: 0.06, y: 0.4, e: 1.65 }, { s: 3.5, l: 0.6, h: 0.71, hb: 0.06, y: 0.44, e: 1.65 }, { s: 4.0, l: 0.54, h: 0.58, hb: 0.06, y: 0.56, e: 1.7 }, { s: 4.5, l: 0.38, h: 0.38, hb: 0.06, y: 0.71, e: 1.7 }, { s: 4.85, l: 0.12, h: 0.16, hb: 0.05, y: 0.88, e: 1.7 }];
    verriere(m, V);
    // Aile en trapèze, avec le petit plan oblique qui la relie à l'entrée d'air
    const W = [{ x: 1.2, y: 0.04, s: 6.95, c: 5.6, e: 0.03 }, { x: 1.78, y: 0.04, s: 7.12, c: 5.3, e: 0.035 }, { x: 2.2, y: 0.04, s: 7.86, c: 4.46, e: 0.042 }, { x: 2.36, y: 0.04, s: 8.02, c: 4.26, e: 0.044 }, { x: 5.35, y: 0.04, s: 9.99, c: 1.56, e: 0.045 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.004 }));
    m.symetrique(aile('stab', [{ x: 0.98, y: 0.01, s: 12.7, c: 2.94, e: 0.035 }, { x: 1.4, y: 0.02, s: 12.6, c: 2.94, e: 0.035 }, { x: 3.65, y: 0.08, s: 14.1, c: 0.88, e: 0.04 }], { cambre: 0 }));
    // Deux dérives inclinées de 20° vers l'extérieur
    const D = [{ y: 0, s: 11.5, c: 2.27, e: 0.05 }, { y: 2.4, s: 13.5, c: 1.36, e: 0.04 }];
    m.symetrique(pose(derive('derive', D), { x: 1.42, y: 0.15, roule: 20.6 }));
    // Tuyère à pétales dentelés
    const dents = (s, r, d) => Array.from({ length: 30 }, (_, j) => { const a = (j / 30) * 2 * Math.PI; return [Math.sin(a) * r, -0.04 + Math.cos(a) * r, -(s + (j % 2 ? d : 0))]; });
    m.ajoute(tube('grisFonce', [dents(13.28, 0.64, 0), dents(13.62, 0.53, 0), dents(13.98, 0.36, 0.1)], { debut: false, fin: false, double: true }));
    m.ajoute(disqueArriere('sombre', 0.5, [0, -0.04, 13.7], 22));
    const sol = -1.96;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 4.1, haut: -0.8, roue: 0.28, ecart: 0.02 }, { x: 2.0, s: 9.8, haut: -0.35, roue: 0.4, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 5.35, y: 0.05, s: 10.7 }, [1.2, 0.02, 15.5], [0.9, 7], [-1.05, 8]));
    // Profil simplifié, pour la place du pilote et les portes de peinture
    const C = [{ s: 0, l: 0.02, h: 0.02, y: -0.2 }, { s: 1, l: 0.46, h: 0.39, y: -0.19 }, { s: 2, l: 0.6, h: 0.58, y: -0.17 }, { s: 3, l: 0.72, h: 0.62, y: -0.17 }, { s: 4.75, l: 1.04, h: 0.93, y: 0.06 }, { s: 6.5, l: 1.75, h: 0.97, y: -0.05 }, { s: 10.5, l: 1.78, h: 0.95, y: -0.11 }, { s: 13.4, l: 1.5, h: 0.65, y: -0.05 }];
    return { maille: m, pieces, centre: { s: 8.6, y: 0 }, sol, ref: { long: 15.67, env: 10.7 }, plan: planDe(C, { cock: 3.3, der: D.map((q) => ({ ...q, y: q.y * 0.94 + 0.15 })), ail: W }) };
  },
  // Chasseur furtif F-22 : mesuré sur le plan libre « Lockheed Martin F-22A Raptor 3-view line drawing » (Wikimedia Commons) et sur des photos.
  f22: () => {
    const m = new Maille(), R = (s, pts) => pts.map(([x, y, ds = 0]) => [x, y, s + ds]);
    // Nez en losange, poste de pilotage, bosse derrière la verrière. Points : dos, épaule, flanc haut, arête, flanc bas, angle bas, ventre
    m.ajoute(nappe('fuselage', [
      R(0.02, [[0, 0.012], [0.006, 0.01], [0.012, 0.006], [0.016, 0], [0.011, -0.006], [0.006, -0.01], [0, -0.012]]),
      R(0.25, [[0, 0.16], [0.08, 0.14], [0.145, 0.085], [0.19, 0.012], [0.125, -0.07], [0.06, -0.125], [0, -0.135]]),
      R(0.5, [[0, 0.27], [0.13, 0.24], [0.24, 0.145], [0.32, 0.03], [0.21, -0.1], [0.1, -0.2], [0, -0.22]]),
      R(1.0, [[0, 0.41], [0.2, 0.37], [0.37, 0.235], [0.48, 0.06], [0.33, -0.14], [0.16, -0.32], [0, -0.35]]),
      R(1.5, [[0, 0.52], [0.25, 0.47], [0.46, 0.31], [0.59, 0.09], [0.41, -0.16], [0.2, -0.39], [0, -0.42]]),
      R(2.0, [[0, 0.63], [0.29, 0.57], [0.53, 0.37], [0.68, 0.13], [0.48, -0.17], [0.23, -0.44], [0, -0.47]]),
      R(2.6, [[0, 0.77], [0.36, 0.69], [0.61, 0.44], [0.75, 0.17], [0.53, -0.17], [0.25, -0.49], [0, -0.53]]),
      R(3.5, [[0, 0.78], [0.5, 0.79], [0.71, 0.52], [0.83, 0.24], [0.58, -0.17], [0.26, -0.56], [0, -0.6]]),
      R(4.4, [[0, 0.88], [0.54, 0.89], [0.78, 0.59], [0.885, 0.31], [0.61, -0.17], [0.26, -0.61], [0, -0.66]]),
      R(4.95, [[0, 1.05], [0.52, 0.97], [0.8, 0.63], [0.9, 0.38], [0.6, -0.17], [0.25, -0.68], [0, -0.76]]),
      R(5.6, [[0, 1.34], [0.33, 1.23], [0.6, 0.94], [0.8, 0.36], [0.56, -0.17], [0.25, -0.7], [0, -0.79]]),
      R(6.3, [[0, 1.31], [0.32, 1.21], [0.57, 0.95], [0.75, 0.34], [0.54, -0.18], [0.24, -0.7], [0, -0.78]]),
      R(6.9, [[0, 1.14], [0.34, 1.07], [0.57, 0.87], [0.72, 0.3], [0.5, -0.2], [0.2, -0.6], [0, -0.68]]),
      R(7.7, [[0, 1.055], [0.34, 0.99], [0.57, 0.8], [0.68, 0.3], [0.45, -0.2], [0.2, -0.55], [0, -0.64]]),
      R(9.2, [[0, 0.93], [0.3, 0.88], [0.5, 0.7], [0.6, 0.3], [0.4, -0.2], [0.2, -0.5], [0, -0.6]]),
    ], { plis: [3], vifs: [3], pas: 4 }));
    // Tronc : entrées d'air en losange penché, dos bombé, flancs rentrants. L'arête (5e point) mène au bord d'attaque de l'aile
    const LEVRE = [[0.93, 0.4, 4.95], [1.87, 0.26, 5.62], [1.27, -0.62, 6.2], [0.42, -0.55, 5.55]]; // coins de l'entrée d'air
    m.ajoute(nappe('fuselage', [
      [[0, 0.42, 4.95], [0.55, 0.42, 4.95], LEVRE[0], [1.4, 0.33, 5.285], LEVRE[1], [1.67, -0.033, 5.813], [1.47, -0.327, 6.007], LEVRE[2], LEVRE[3], [0, -0.55, 5.55]],
      [[0, 0.6, 5.4], [0.6, 0.58, 5.4], [1.02, 0.47, 5.4], [1.46, 0.365, 5.62], [1.9, 0.27, 5.92], [1.73, -0.045, 6.09], [1.53, -0.36, 6.29], [1.33, -0.67, 6.42], [0.5, -0.7, 6.05], [0, -0.7, 6.05]],
      R(6.5, [[0, 0.8], [0.6, 0.76], [1.03, 0.58], [1.5, 0.405], [1.965, 0.27], [1.79, -0.055], [1.58, -0.385], [1.355, -0.695], [0.58, -0.715], [0, -0.715]]),
      R(7.5, [[0, 0.95], [0.6, 0.9], [1.07, 0.7], [1.55, 0.47], [2.06, 0.288], [1.84, -0.05], [1.62, -0.38], [1.36, -0.69], [0.6, -0.71], [0, -0.71]]),
      R(8.4, [[0, 0.98], [0.6, 0.95], [1.1, 0.79], [1.6, 0.54], [2.15, 0.31], [1.9, -0.04], [1.65, -0.37], [1.36, -0.68], [0.6, -0.7], [0, -0.7]]),
      R(9.6, [[0, 0.96], [0.6, 0.95], [1.1, 0.85], [1.6, 0.67], [2.35, 0.34], [1.95, 0.02], [1.63, -0.31], [1.34, -0.66], [0.6, -0.69], [0, -0.69]]),
      R(11.2, [[0, 0.95], [0.6, 0.95], [1.05, 0.87], [1.55, 0.7], [2.35, 0.34], [1.9, 0.02], [1.6, -0.31], [1.31, -0.63], [0.6, -0.66], [0, -0.66]]),
      R(12.6, [[0, 0.91], [0.5, 0.94], [1.0, 0.87], [1.5, 0.69], [2.25, 0.34], [1.85, 0.02], [1.55, -0.28], [1.26, -0.58], [0.6, -0.61], [0, -0.61]]),
      R(14.0, [[0, 0.78], [0.42, 0.88], [0.92, 0.85], [1.4, 0.66], [2.05, 0.35], [1.72, 0.05], [1.46, -0.23], [1.21, -0.5], [0.6, -0.53], [0, -0.52]]),
      R(15.35, [[0, 0.5], [0.36, 0.69], [0.86, 0.71], [1.27, 0.58], [1.75, 0.36], [1.55, 0.13], [1.38, -0.1], [1.22, -0.34], [0.6, -0.38], [0, -0.36]]),
    ], { plis: [4, 7], vifs: [4], pas: 5, entre: 3, debut: false }));
    for (const c of [1, -1]) {
      // Conduit noir de l'entrée d'air
      const coin = (d, k) => LEVRE.map(([x, y, s]) => [(x + (1.12 - x) * k) * c, y + (-0.13 - y) * k, -(s + d)]);
      const milieu = (q) => q.flatMap((p, i) => { const n = q[(i + 1) % 4]; return [0, 1, 2, 3].map((k) => p.map((v, d) => lerp(v, n[d], k / 4))); });
      m.ajoute(tube('sombre', [milieu(coin(0.02, 0.03)), milieu(coin(0.5, 0.06)), milieu(coin(1.1, 0.14))], { debut: false, double: true }));
      // Paroi intérieure, détachée du fuselage, et fond de la fente qui les sépare
      const [A, , , D] = LEVRE, P = ([x, y, s], dx, ds) => [(x + dx) * c, y, -(s + ds)];
      m.ajoute(tube('fuselage', [[P(A, 0.03, 0), P(D, 0.03, 0), P(D, 0, 0), P(A, 0, 0)], [P(A, 0.05, 1.2), P(D, 0.05, 1.2), P(D, 0, 1.2), P(A, 0, 1.2)]]));
      m.ajoute(tube('sombre', [[P(A, 0.02, 0.45), P(D, 0.02, 0.45)], [P(A, -0.6, 0.45), P(D, -0.35, 0.45)]], { debut: false, fin: false, ferme: false, double: true }));
      // Poutres de chaque côté des tuyères : elles portent les dérives et les empennages
      m.ajoute(coque('fuselage', [{ s: 13.4, x: 1.5 * c, l: 0.4, h: 0.2, hb: 0.35, y: 0.36, e: 2.2 }, { s: 15.3, x: 1.56 * c, l: 0.37, h: 0.19, hb: 0.34, y: 0.35, e: 2.8 }, { s: 16.5, x: 1.57 * c, l: 0.36, h: 0.13, hb: 0.22, y: 0.36, e: 3 }, { s: 17.45, x: 1.57 * c, l: 0.35, h: 0.045, hb: 0.06, y: 0.36, e: 3 }], { n: 20 }));
      // Tuyère plate : deux volets en pointe, au-dessus et au-dessous d'une fente
      const volets = (s, pointe, haut, bas, marge = 0) => { const X = [0.14 + marge, 0.4, 0.67, 0.94, 1.2 - marge], z = (x) => -(s + pointe * (1 - Math.abs(x - 0.67) / 0.53)); return [...X.map((x) => [x * c, haut, z(x)]), ...X.reverse().map((x) => [x * c, bas, z(x)])]; };
      m.ajoute(tube('grisFonce', [volets(15.2, 0, 0.63, -0.33), volets(15.62, 0, 0.6, -0.29), volets(16.33, 0.52, 0.42, 0)], { debut: false, fin: false }));
      m.ajoute(tube('sombre', [volets(16.33, 0.52, 0.42, 0), volets(16.32, 0.5, 0.37, 0.05, 0.05), volets(15.8, 0, 0.4, 0.02, 0.06)], { debut: false, double: true }));
    }
    m.ajoute(coque('fuselage', [{ s: 14.6, l: 0.16, h: 0.3, hb: 0.3, y: 0.2 }, { s: 15.6, l: 0.13, h: 0.24, hb: 0.3, y: 0.18, e: 4 }, { s: 17.45, l: 0.115, h: 0.11, hb: 0.14, y: 0.18, e: 4 }, { s: 17.68, l: 0.06, h: 0.08, hb: 0.1, y: 0.18, e: 4 }], { n: 16 }));
    // Verrière d'une seule pièce, sans montant
    const V = [{ s: 2.56, l: 0.04, h: 0.03, hb: 0.02, y: 0.77, e: 1.9 }, { s: 2.8, l: 0.3, h: 0.19, hb: 0.05, y: 0.76, e: 1.9 }, { s: 3.2, l: 0.43, h: 0.4, hb: 0.06, y: 0.8, e: 1.9 }, { s: 3.6, l: 0.49, h: 0.57, hb: 0.06, y: 0.84, e: 1.9 }, { s: 4.2, l: 0.52, h: 0.65, hb: 0.06, y: 0.9, e: 1.9 }, { s: 4.8, l: 0.49, h: 0.54, hb: 0.06, y: 0.96, e: 1.9 }, { s: 5.25, l: 0.36, h: 0.38, hb: 0.06, y: 1.04, e: 1.9 }, { s: 5.62, l: 0.08, h: 0.12, hb: 0.05, y: 1.23, e: 1.9 }];
    verriere(m, V);
    // Aile en losange tronqué
    const W = [{ x: 1.6, y: 0.35, s: 8.0, c: 7.95, e: 0.032 }, { x: 2.17, y: 0.34, s: 8.5, c: 7.25, e: 0.034 }, { x: 3.0, y: 0.32, s: 9.23, c: 6.22, e: 0.037 }, { x: 5.9, y: 0.17, s: 11.79, c: 2.67, e: 0.042 }, { x: 6.77, y: 0.09, s: 12.56, c: 1.13, e: 0.04 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.004 }));
    // Empennages en hexagone
    m.symetrique(aile('stab', [{ x: 1.2, y: 0.36, s: 14.6, c: 2.8, e: 0.035 }, { x: 1.95, y: 0.36, s: 15.02, c: 3.08, e: 0.035 }, { x: 2.8, y: 0.36, s: 15.74, c: 3.15, e: 0.035 }, { x: 4.42, y: 0.36, s: 17.1, c: 1.3, e: 0.04 }], { cambre: 0 }));
    // Deux grandes dérives inclinées de 27° vers l'extérieur
    const D = [{ y: 0, s: 13.05, c: 4.15, e: 0.045 }, { y: 3.18, s: 14.4, c: 1.3, e: 0.04 }];
    m.symetrique(pose(derive('derive', D), { x: 1.5, y: 0.5, roule: 27 }));
    const sol = -1.68;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 5.75, haut: -0.7, roue: 0.29, ecart: 0.02 }, { x: 1.6, s: 11.85, haut: 0.05, roue: 0.45, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 6.77, y: 0.09, s: 13.1 }, [1.32, 0.36, 17.55], [1.0, 9.5], [-0.74, 9]));
    // Profil simplifié, pour la place du pilote et les portes de peinture
    const C = [{ s: 0, l: 0.02, h: 0.02, y: 0 }, { s: 1, l: 0.48, h: 0.38, y: 0.03 }, { s: 2, l: 0.68, h: 0.55, y: 0.08 }, { s: 3.5, l: 0.83, h: 0.69, y: 0.09 }, { s: 5.6, l: 1.8, h: 1.06, y: 0.27 }, { s: 7, l: 2.0, h: 0.92, y: 0.2 }, { s: 9.6, l: 2.2, h: 0.83, y: 0.13 }, { s: 12.6, l: 2.2, h: 0.77, y: 0.15 }, { s: 15.35, l: 1.7, h: 0.55, y: 0.15 }];
    return { maille: m, pieces, centre: { s: 10.2, y: 0 }, sol, ref: { long: 18.92, env: 13.56 }, plan: planDe(C, { cock: 4.0, der: D.map((q) => ({ ...q, y: q.y * 0.89 + 0.5 })), ail: W }) };
  },
  // Mirage 2000 monoplace : mesuré sur le plan libre « Dassault Mirage 2000C 3-view line drawing » (Wikimedia Commons) et sur des photos.
  mirage2000: () => {
    const m = new Maille(), R = (s, pts) => pts.map(([x, y, ds = 0]) => [x, y, s + ds]);
    // Nez pointu, poste de pilotage, puis arête du dos qui s'enfonce dans le tronc
    const C1 = [
      { s: 0, l: 0.01, h: 0.01, y: 0 }, { s: 0.5, l: 0.135, h: 0.14, y: 0.03 }, { s: 1.0, l: 0.25, h: 0.26, y: 0.07 }, { s: 1.5, l: 0.335, h: 0.35, y: 0.1 },
      { s: 1.95, l: 0.395, h: 0.42, hb: 0.41, y: 0.13 }, { s: 2.4, l: 0.425, h: 0.49, hb: 0.455, y: 0.17, e: 2.05 }, { s: 3.0, l: 0.43, h: 0.55, hb: 0.48, y: 0.2, e: 2.2 },
      { s: 4.0, l: 0.43, h: 0.59, hb: 0.5, y: 0.22, e: 2.3 }, { s: 4.6, l: 0.43, h: 0.72, hb: 0.53, y: 0.25, e: 2.2 }, { s: 4.95, l: 0.43, h: 0.94, hb: 0.61, y: 0.33, e: 2 },
      { s: 6, l: 0.42, h: 0.85, hb: 0.65, y: 0.37 }, { s: 7, l: 0.36, h: 0.76, hb: 0.65, y: 0.4 }, { s: 8.6, l: 0.24, h: 0.67, hb: 0.6, y: 0.4 },
    ];
    m.ajoute(coque('fuselage', C1, { n: 36, pas: 5 }));
    m.ajoute(cylindre('gris', [0, 0.005, 0.32], [0, 0.005, -0.12], 0.012, 8, 0.028)); // sonde du nez
    // Tronc : entrées d'air en demi-lune, taille fine au milieu, puis corps rond du réacteur
    m.ajoute(nappe('fuselage', [
      [[0, 0.62, 4.78], [0.47, 0.725, 4.78], [0.81, 0.605, 4.785], [0.955, 0.3, 4.805], [0.81, 0, 4.825], [0.47, -0.125, 4.83], [0, -0.12, 4.83]],
      R(5.05, [[0, 0.74], [0.47, 0.785], [0.825, 0.62], [0.975, 0.305], [0.82, -0.01], [0.47, -0.16], [0, -0.17]]),
      R(5.5, [[0, 0.86], [0.46, 0.87], [0.83, 0.67], [0.985, 0.32], [0.82, -0.025], [0.46, -0.21], [0, -0.26]]),
      R(6.5, [[0, 1.0], [0.42, 0.98], [0.82, 0.74], [0.985, 0.34], [0.83, -0.03], [0.45, -0.24], [0, -0.29]]),
      R(7.5, [[0, 1.07], [0.39, 1.03], [0.735, 0.79], [0.885, 0.37], [0.76, -0.02], [0.42, -0.25], [0, -0.31]]),
      R(8.5, [[0, 1.085], [0.36, 1.03], [0.665, 0.8], [0.8, 0.39], [0.69, 0], [0.39, -0.25], [0, -0.32]]),
      R(9.5, [[0, 1.085], [0.34, 1.02], [0.625, 0.8], [0.745, 0.41], [0.64, 0.02], [0.36, -0.23], [0, -0.31]]),
      R(10.5, [[0, 1.11], [0.34, 1.04], [0.615, 0.82], [0.73, 0.43], [0.625, 0.04], [0.35, -0.2], [0, -0.28]]),
      R(11.5, [[0, 1.15], [0.34, 1.08], [0.605, 0.86], [0.72, 0.48], [0.61, 0.09], [0.34, -0.15], [0, -0.23]]),
      R(12.6, [[0, 1.17], [0.32, 1.1], [0.56, 0.88], [0.66, 0.52], [0.56, 0.16], [0.31, -0.06], [0, -0.13]]),
      R(13.7, [[0, 1.1], [0.29, 1.02], [0.48, 0.82], [0.555, 0.54], [0.48, 0.26], [0.29, 0.06], [0, -0.02]]),
    ], { pas: 5, entre: 5, debut: false }));
    for (const c of [1, -1]) {
      // Conduit noir en demi-lune, demi-cône mobile (« souris ») et fente le long du fuselage
      const lune = (s, k) => [...Array.from({ length: 15 }, (_, i) => { const a = (90 - (i * 180) / 14) * RAD; return [(0.47 + 0.462 * k * Math.cos(a)) * c, 0.3 + 0.405 * k * Math.sin(a), -(s - 0.024 * Math.sin(a))]; })];
      m.ajoute(tube('sombre', [lune(4.815, 0.985), lune(5.3, 0.95), lune(5.9, 0.85)], { debut: false, double: true }));
      m.ajoute(revolution('grisFonce', [[0, 0.004], [0.5, 0.185], [0.75, 0.22], [1.3, 0.22]], [0.455 * c, 0.3, 4.35], 24, { debut: false }));
      m.ajoute(tube('sombre', [[[0.3 * c, 0.74, -4.95], [0.3 * c, -0.13, -4.95]], [[0.49 * c, 0.74, -4.95], [0.49 * c, -0.13, -4.95]]], { debut: false, fin: false, ferme: false, double: true }));
      // Congé entre l'aile et le tronc : creux, haut au milieu, nul aux deux bouts
      const haut = courbe([[5.75, 0.03], [6.3, 0.15], [7, 0.31], [7.75, 0.44], [8.5, 0.49], [9.5, 0.43], [10.5, 0.3], [11.5, 0.13], [12.3, 0]]), flanc = courbe([[5.75, 0.96], [6.5, 0.97], [7.5, 0.875], [8.5, 0.79], [9.5, 0.735], [10.5, 0.7], [11.5, 0.62], [12.3, 0.5]]);
      const conge = []; for (let i = 0; i <= 26; i++) { const s = 5.75 + (i / 26) * 6.55, h = haut(s), x0 = flanc(s) - 0.015, x2 = x0 + 0.25 + h * 1.5; conge.push(Array.from({ length: 9 }, (_, j) => { const t = j / 8, u = 1 - t; return [(u * u * x0 + 2 * u * t * (x0 + 0.07) + t * t * x2) * c, u * u * h + 2 * u * t * 0.13 + t * t * 0.02, -s]; })); }
      m.ajoute(tube('fuselage', conge, { debut: false, fin: false, ferme: false, double: true }));
      // Carénage au pied des élevons, et petits becs plats sur les entrées d'air
      m.ajoute(coque('fuselage', [{ s: 10.9, x: 0.68 * c, l: 0.06, h: 0.05, y: -0.03 }, { s: 11.6, x: 0.68 * c, l: 0.18, h: 0.1, hb: 0.12, y: -0.03, e: 2.4 }, { s: 12.5, x: 0.66 * c, l: 0.19, h: 0.09, hb: 0.08, y: 0, e: 2.4 }, { s: 13.0, x: 0.48 * c, l: 0.08, h: 0.05, y: 0.08 }], { n: 18 }));
    }
    m.symetrique(aile('stab', [{ x: 0.86, y: 0.54, s: 5.08, c: 0.86, e: 0.05, d: 18 }, { x: 1.12, y: 0.63, s: 5.42, c: 0.5, e: 0.05, d: 18 }], { n: 6, cambre: 0 }));
    // Tuyère du réacteur M53
    m.ajoute(revolution('grisFonce', [[0, 0.553], [0.12, 0.55], [0.4, 0.52], [0.63, 0.475], [0.63, 0.44], [0.1, 0.36]], [0, 0.552, 13.7], 30, { debut: false, fin: false, double: true }));
    m.ajoute(disqueArriere('sombre', 0.42, [0, 0.552, 13.95], 24));
    // Verrière : pare-brise, montant, bulle arrière qui finit dans l'arête du dos
    const V = [{ s: 2.42, l: 0.06, h: 0.03, hb: 0.03, y: 0.66 }, { s: 2.75, l: 0.25, h: 0.17, hb: 0.05, y: 0.67 }, { s: 3.15, l: 0.33, h: 0.36, hb: 0.05, y: 0.69 }, { s: 3.55, l: 0.375, h: 0.55, hb: 0.05, y: 0.7 }, { s: 4.05, l: 0.39, h: 0.61, hb: 0.05, y: 0.71 }, { s: 4.5, l: 0.385, h: 0.585, hb: 0.05, y: 0.73 }, { s: 4.9, l: 0.355, h: 0.53, hb: 0.05, y: 0.75 }];
    verriere(m, V);
    arceau(m, V, 3.58, { large: 0.08, penche: 0.26 });
    arceau(m, V, 4.86, { large: 0.08 });
    // Perche de ravitaillement, à droite devant le pare-brise
    m.ajoute(cylindre('grisFonce', [-0.12, 0.6, -2.62], [-0.16, 1.0, -2.2], 0.05, 10, 0.045));
    m.ajoute(cylindre('grisFonce', [-0.16, 0.99, -2.24], [-0.17, 1.13, -1.72], 0.045, 10, 0.035));
    // Aile delta (flèche 58°) aux bouts arrondis
    const W = [{ x: 0.6, y: 0.0, s: 5.1, c: 7.12, e: 0.036 }, { x: 1.1, y: 0.0, s: 5.8, c: 6.4, e: 0.042 }, { x: 2.0, y: -0.03, s: 7.24, c: 4.88, e: 0.045 }, { x: 4.2, y: -0.155, s: 10.87, c: 1.12, e: 0.045 }, { x: 4.42, y: -0.165, s: 11.2, c: 0.77, e: 0.04 }, { x: 4.52, y: -0.17, s: 11.46, c: 0.5, e: 0.04 }, { x: 4.56, y: -0.172, s: 11.72, c: 0.23, e: 0.04 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.004 }));
    // Dérive : pied arrondi vers l'avant, pointe arrondie, antennes et carénage du parachute
    const D = [{ y: 0.98, s: 9.1, c: 4.35, e: 0.03 }, { y: 1.1, s: 9.5, c: 4.0, e: 0.035 }, { y: 1.18, s: 9.8, c: 3.71, e: 0.039 }, { y: 1.28, s: 10.08, c: 3.45, e: 0.042 }, { y: 1.39, s: 10.32, c: 3.24, e: 0.044 }, { y: 1.52, s: 10.55, c: 3.05, e: 0.045 }, { y: 1.75, s: 10.87, c: 2.78, e: 0.045 }, { y: 2.83, s: 12.3, c: 1.6, e: 0.045 }, { y: 3.3, s: 12.94, c: 1.07, e: 0.045 }, { y: 3.48, s: 13.2, c: 0.84, e: 0.045 }, { y: 3.57, s: 13.4, c: 0.35, e: 0.04 }];
    m.ajoute(derive('derive', D));
    m.ajoute(coque('derive', [{ s: 13.1, l: 0.03, h: 0.04, y: 2.95 }, { s: 13.4, l: 0.075, h: 0.09, y: 2.95 }, { s: 14.05, l: 0.075, h: 0.095, y: 2.95 }], { n: 14 }));
    m.ajoute(coque('derive', [{ s: 12.27, l: 0.05, h: 0.07, y: 2.91 }, { s: 12.6, l: 0.055, h: 0.07, y: 2.91 }, { s: 12.9, l: 0.02, h: 0.02, y: 2.91 }], { n: 12 }));
    m.symetrique(aile('derive', [{ x: 0.02, y: 2.92, s: 12.8, c: 0.8, e: 0.05 }, { x: 0.19, y: 2.92, s: 13.0, c: 0.45, e: 0.05 }], { n: 5, cambre: 0 }));
    m.ajoute(coque('fuselage', [{ s: 11.2, l: 0.03, h: 0.03, y: 1.26 }, { s: 12, l: 0.1, h: 0.08, hb: 0.16, y: 1.29 }, { s: 13.4, l: 0.12, h: 0.1, hb: 0.14, y: 1.29 }, { s: 14.0, l: 0.11, h: 0.1, y: 1.29 }, { s: 14.14, l: 0.05, h: 0.05, y: 1.29 }], { n: 16 }));
    // Carénage sous la queue
    m.ajoute(coque('fuselage', [{ s: 10.9, l: 0.04, h: 0.05, y: -0.25 }, { s: 11.4, l: 0.13, h: 0.1, hb: 0.15, y: -0.24 }, { s: 11.82, l: 0.12, h: 0.1, hb: 0.12, y: -0.2 }], { n: 14 }));
    const sol = -1.51;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 3.9, haut: -0.22, roue: 0.19, ecart: 0.24 }, { x: 1.74, s: 8.95, haut: -0.05, roue: 0.38, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 4.5, y: -0.17, s: 11.6 }, [0, 2.95, 14.08], [1.12, 8], [-0.36, 7.5]));
    const C = [...C1.slice(0, 7), { s: 4.6, l: 0.8, h: 0.8, hb: 0.5, y: 0.25 }, { s: 6.5, l: 0.98, h: 0.8, hb: 0.6, y: 0.35 }, { s: 8.5, l: 0.8, h: 0.7, hb: 0.7, y: 0.39 }, { s: 11.5, l: 0.72, h: 0.67, hb: 0.7, y: 0.48 }, { s: 13.7, l: 0.55, h: 0.56, y: 0.54 }];
    return { maille: m, pieces, centre: { s: 8.6, y: 0.2 }, sol, ref: { long: 14.36, env: 9.13 }, plan: planDe(C, { cock: 4.0, der: D, ail: W }) };
  },



  // Jet d'entraînement à ailes basses (référence : BAE Hawk / T-45 ; aussi Alpha Jet, M-346, L-39)
  // Alpha Jet E (Patrouille de France) : mesuré sur le plan libre « Dassault-Dornier Alpha Jet 3-view » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe du cône de queue.
  alphajet: () => {
    const C = [
      { s: 0, l: 0.06, h: 0.06, y: -0.865 }, { s: 0.12, l: 0.12, h: 0.105, y: -0.865 }, { s: 0.3, l: 0.18, h: 0.17, y: -0.85, e: 2.1 },
      { s: 0.6, l: 0.24, h: 0.26, y: -0.81, e: 2.2 }, { s: 1.0, l: 0.305, h: 0.345, y: -0.765, e: 2.3 }, { s: 1.5, l: 0.38, h: 0.425, y: -0.715, e: 2.4 },
      { s: 2.0, l: 0.44, h: 0.45, y: -0.7, e: 2.5 }, { s: 3.0, l: 0.5, h: 0.515, y: -0.635, e: 2.6 }, { s: 3.5, l: 0.51, h: 0.575, y: -0.575, e: 2.6 },
      { s: 4.0, l: 0.52, h: 0.675, y: -0.475, e: 2.6 }, { s: 4.5, l: 0.53, h: 0.735, y: -0.415, e: 2.6 }, { s: 5.0, l: 0.53, h: 0.8, y: -0.35, e: 2.6 },
      { s: 5.4, l: 0.53, h: 0.875, y: -0.275, e: 2.6 }, { s: 6.5, l: 0.53, h: 0.86, y: -0.29, e: 2.6 }, { s: 7.5, l: 0.53, h: 0.79, y: -0.29, e: 2.6 },
      { s: 8.5, l: 0.52, h: 0.675, y: -0.255, e: 2.5 }, { s: 9.0, l: 0.5, h: 0.57, y: -0.15, e: 2.5 }, { s: 9.5, l: 0.46, h: 0.525, y: -0.125, e: 2.4 },
      { s: 10.0, l: 0.42, h: 0.45, y: -0.09, e: 2.3 }, { s: 10.5, l: 0.37, h: 0.375, y: -0.045, e: 2.2 }, { s: 11.0, l: 0.3, h: 0.29, y: -0.01, e: 2.1 },
      { s: 11.5, l: 0.2, h: 0.15, y: 0 }, { s: 11.75, l: 0.05, h: 0.05, y: 0.02 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 36 }));
    // Deux verrières séparées, la place arrière surélevée
    const V = [{ s: 1.55, l: 0.1, h: 0.03, hb: 0.02, y: -0.3 }, { s: 2.0, l: 0.38, h: 0.3, hb: 0.03, y: -0.26 }, { s: 2.5, l: 0.43, h: 0.55, hb: 0.04, y: -0.21 }, { s: 3.0, l: 0.45, h: 0.67, hb: 0.05, y: -0.14 }, { s: 3.5, l: 0.45, h: 0.65, hb: 0.05, y: -0.02 }, { s: 4.0, l: 0.44, h: 0.51, hb: 0.05, y: 0.16 }, { s: 4.5, l: 0.42, h: 0.39, hb: 0.05, y: 0.28 }, { s: 5.0, l: 0.36, h: 0.24, hb: 0.04, y: 0.42 }, { s: 5.25, l: 0.25, h: 0.08, hb: 0.03, y: 0.54 }];
    verriere(m, V);
    for (const s of [2.4, 3.5, 3.85, 5.12]) arceau(m, V, s, { large: 0.07 });
    for (const c of [1, -1]) {
      // Réacteurs dans des nacelles collées aux flancs, entrées d'air sous la verrière
      m.ajoute(coque('fuselage', [{ s: 4.0, x: 0.72 * c, l: 0.22, h: 0.36, hb: 0.38, y: -0.62, e: 2.3 }, { s: 4.6, x: 0.72 * c, l: 0.33, h: 0.4, hb: 0.4, y: -0.63, e: 2.4 }, { s: 6.0, x: 0.72 * c, l: 0.34, h: 0.38, hb: 0.38, y: -0.64, e: 2.4 }, { s: 7.6, x: 0.7 * c, l: 0.3, h: 0.3, hb: 0.3, y: -0.66, e: 2.3 }, { s: 8.75, x: 0.64 * c, l: 0.2, h: 0.2, hb: 0.2, y: -0.68 }], { n: 22 }));
      m.ajoute(coque('sombre', [{ s: 3.99, x: 0.72 * c, l: 0.18, h: 0.3, hb: 0.32, y: -0.62, e: 2.3 }, { s: 4.05, x: 0.72 * c, l: 0.18, h: 0.3, hb: 0.32, y: -0.62, e: 2.3 }], { n: 20 }));
      tuyere(m, 0.64 * c, -0.68, 8.7, 0.17, 0.2);
    }
    // Aile haute en flèche, en dièdre négatif de 6°
    const W = [{ x: 0.45, y: 0.22, s: 4.6, c: 2.71, e: 0.1 }, { x: 1.0, y: 0.16, s: 4.95, c: 2.5, e: 0.095, d: -6 }, { x: 4.25, y: -0.18, s: 7.0, c: 1.29, e: 0.085, d: -6 }, { x: 4.45, y: -0.2, s: 7.45, c: 0.85, e: 0.08, d: -6 }, { x: 4.55, y: -0.21, s: 7.85, c: 0.45, e: 0.07, d: -6 }];
    m.symetrique(aile('aile', W, { n: 11, cambre: 0.012 }));
    m.symetrique(aile('stab', [{ x: 0.3, y: -0.12, s: 9.85, c: 1.45, e: 0.07 }, { x: 2.0, y: -0.42, s: 10.91, c: 0.85, e: 0.06, d: -10 }, { x: 2.15, y: -0.45, s: 11.2, c: 0.5, e: 0.05, d: -10 }], { cambre: 0 }));
    const D = [{ y: 0.3, s: 8.8, c: 2.55, e: 0.05 }, { y: 0.45, s: 8.85, c: 2.55, e: 0.05 }, { y: 0.5, s: 9.4, c: 2.02, e: 0.06 }, { y: 0.77, s: 9.86, c: 1.65, e: 0.07 }, { y: 2.28, s: 11.32, c: 0.74, e: 0.06 }, { y: 2.37, s: 11.5, c: 0.55, e: 0.05 }];
    m.ajoute(derive('derive', D));
    const sol = -1.82;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 1.85, haut: -1.05, roue: 0.22, ecart: 0.02 }, { x: 1.35, s: 6.53, haut: -0.95, roue: 0.3, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 4.55, y: -0.21, s: 7.9 }, [0, 0.02, 11.78], [0.6, 6.0], [-1.15, 5.5]));
    return { maille: m, pieces, centre: { s: 6.0, y: 0 }, sol, ref: { long: 11.75, env: 9.11 }, plan: planDe(C, { cock: 2.9, der: D, ail: W }) };
  },
  // Avion d'école à réacteur (Hawk et semblables) : silhouette libre « BAe Hawk 100 three-view silhouette » (Wikimedia Commons, domaine public)
  // et photos de Hawk T2 au sol. Hauteurs comptées depuis l'axe de la tuyère. La page remet l'avion à la taille exacte de chaque type.
  jetecole: () => {
    const C = [
      { s: 0, l: 0.04, h: 0.04, y: -0.49 }, { s: 0.15, l: 0.12, h: 0.12, y: -0.5 }, { s: 0.42, l: 0.24, h: 0.27, y: -0.51, e: 2.1 },
      { s: 0.8, l: 0.33, h: 0.38, y: -0.48, e: 2.2 }, { s: 1.2, l: 0.39, h: 0.435, y: -0.435, e: 2.3 }, { s: 1.6, l: 0.44, h: 0.475, y: -0.395, e: 2.4 },
      { s: 2.0, l: 0.49, h: 0.51, y: -0.36, e: 2.5 }, { s: 3.0, l: 0.5, h: 0.56, y: -0.31, e: 2.6 }, { s: 4.0, l: 0.5, h: 0.625, y: -0.245, e: 2.6 },
      { s: 4.8, l: 0.51, h: 0.71, y: -0.16, e: 2.6 }, { s: 5.45, l: 0.52, h: 0.925, y: 0.055, e: 2.6 }, { s: 6.3, l: 0.55, h: 0.92, y: 0.05, e: 2.6 },
      { s: 7.4, l: 0.58, h: 0.85, y: -0.02, e: 2.6 }, { s: 8.2, l: 0.62, h: 0.8, y: -0.07, e: 2.6 }, { s: 8.9, l: 0.59, h: 0.75, y: -0.12, e: 2.5 },
      { s: 9.6, l: 0.54, h: 0.69, y: -0.11, e: 2.4 }, { s: 10.4, l: 0.5, h: 0.56, y: -0.06, e: 2.3 }, { s: 11.1, l: 0.4, h: 0.4, y: -0.02, e: 2.2 },
      { s: 11.6, l: 0.31, h: 0.3, y: 0, e: 2.1 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 36 }));
    // Verrière d'un seul tenant, la place arrière nettement plus haute
    const V = [{ s: 2.25, l: 0.1, h: 0.03, hb: 0.02, y: 0.19 }, { s: 2.6, l: 0.38, h: 0.19, hb: 0.03, y: 0.17 }, { s: 3.0, l: 0.44, h: 0.38, hb: 0.04, y: 0.23 }, { s: 3.5, l: 0.46, h: 0.55, hb: 0.05, y: 0.29 }, { s: 4.0, l: 0.46, h: 0.64, hb: 0.05, y: 0.38 }, { s: 4.6, l: 0.46, h: 0.61, hb: 0.05, y: 0.5 }, { s: 5.1, l: 0.43, h: 0.5, hb: 0.05, y: 0.62 }, { s: 5.45, l: 0.3, h: 0.25, hb: 0.04, y: 0.85 }];
    verriere(m, V);
    for (const s of [2.75, 3.95]) arceau(m, V, s, { large: 0.07 });
    for (const c of [1, -1]) {
      // Entrées d'air en demi-lune sur les flancs, sous la place arrière
      m.ajoute(coque('fuselage', [{ s: 4.6, x: 0.64 * c, l: 0.2, h: 0.34, hb: 0.36, y: -0.2, e: 2.2 }, { s: 5.0, x: 0.66 * c, l: 0.32, h: 0.38, hb: 0.4, y: -0.2 }, { s: 6.0, x: 0.62 * c, l: 0.36, h: 0.36, hb: 0.4, y: -0.25 }, { s: 7.2, x: 0.52 * c, l: 0.32, h: 0.3, hb: 0.35, y: -0.3 }, { s: 8.2, x: 0.4 * c, l: 0.22, h: 0.2, hb: 0.25, y: -0.3 }], { n: 22 }));
      m.ajoute(coque('sombre', [{ s: 4.59, x: 0.66 * c, l: 0.15, h: 0.28, hb: 0.3, y: -0.2, e: 2.2 }, { s: 4.64, x: 0.66 * c, l: 0.15, h: 0.28, hb: 0.3, y: -0.2, e: 2.2 }], { n: 20 }));
    }
    // Aile basse, flèche de 26°, léger dièdre
    const W = [{ x: 0.5, y: -0.55, s: 5.4, c: 2.64, e: 0.11 }, { x: 1.1, y: -0.54, s: 5.66, c: 2.45, e: 0.105 }, { x: 4.55, y: -0.42, s: 7.39, c: 1.11, e: 0.09, d: 2 }, { x: 4.7, y: -0.415, s: 7.48, c: 0.98, e: 0.08, d: 2 }];
    m.symetrique(aile('aile', W, { n: 11, cambre: 0.012 }));
    // Empennage horizontal bas, en dièdre négatif ; petites quilles sous la queue
    m.symetrique(aile('stab', [{ x: 0.4, y: 0.03, s: 10.25, c: 1.47, e: 0.07 }, { x: 2.1, y: -0.27, s: 11.5, c: 0.67, e: 0.06, d: -10 }], { cambre: 0 }));
    m.symetrique(pose(derive('fuselage', [{ y: -0.05, s: 10.15, c: 1.05, e: 0.06 }, { y: 0.32, s: 10.55, c: 0.6, e: 0.05 }]), { x: 0.25, y: -0.48, roule: 155 }));
    const D = [{ y: 0.4, s: 9.2, c: 2.4, e: 0.05 }, { y: 0.75, s: 9.45, c: 2.15, e: 0.06 }, { y: 1.3, s: 9.95, c: 1.65, e: 0.07 }, { y: 2.33, s: 11.0, c: 0.72, e: 0.06 }];
    m.ajoute(derive('derive', D));
    m.ajoute(ellipsoide('fuselage', [0, 1.86, 10.45], [0.09, 0.09, 0.45], { n: 12, p: 8 })); // carénage en obus sur la dérive
    tuyere(m, 0, 0, 11.55, 0.27, 0.25);
    const sol = -1.65;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 2.9, haut: -0.8, roue: 0.22, ecart: 0.02 }, { x: 1.73, s: 7.4, haut: -0.55, roue: 0.3, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 4.7, y: -0.41, s: 7.9 }, [0, 0.2, 11.65], [1.0, 6.3], [-0.87, 6]));
    return { maille: m, pieces, centre: { s: 6.5, y: 0 }, sol, ref: { long: 11.68, env: 9.39 }, plan: planDe(C, { cock: 3.4, der: D, ail: W }) };
  },


  // Jet d'entraînement supersonique (référence : Northrop T-38 ; aussi F-5) : long nez fin, ailes très courtes
  // T-38 Talon (et F-5) : plan libre « Northrop F-5E Tiger II 3-view » (Wikimedia Commons), verrière biplace du T-38 d'après photos.
  // Hauteurs comptées depuis l'axe des tuyères. La page remet l'avion à la taille exacte de chaque type.
  t38: () => {
    const C = [
      { s: 0.5, l: 0.04, h: 0.04, y: -0.5 }, { s: 1.0, l: 0.135, h: 0.105, y: -0.5 }, { s: 1.5, l: 0.265, h: 0.19, y: -0.47 },
      { s: 2.0, l: 0.35, h: 0.26, y: -0.44, e: 2.1 }, { s: 2.5, l: 0.42, h: 0.315, y: -0.395, e: 2.2 }, { s: 3.0, l: 0.46, h: 0.37, y: -0.34, e: 2.3 },
      { s: 3.8, l: 0.49, h: 0.4, hb: 0.41, y: -0.3, e: 2.4 }, { s: 5.0, l: 0.5, h: 0.45, hb: 0.46, y: -0.25, e: 2.5 },
      { s: 6.3, l: 0.52, h: 0.55, hb: 0.6, y: -0.1, e: 2.5 }, { s: 7.5, l: 0.55, h: 0.77, hb: 0.8, y: -0.05, e: 2.6 },
      { s: 9, l: 0.62, h: 0.71, hb: 0.72, y: -0.08, e: 2.7 }, { s: 10.5, l: 0.75, h: 0.56, hb: 0.56, y: -0.04, e: 2.8 },
      { s: 12, l: 0.76, h: 0.5, hb: 0.55, y: 0, e: 2.8 }, { s: 13.6, l: 0.6, h: 0.36, hb: 0.4, y: 0, e: 2.6 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 36 }));
    m.ajoute(cylindre('gris', [0, -0.5, -0.55], [0, -0.5, 0], 0.03, 8, 0.008)); // perche de Pitot
    for (const c of [1, -1]) {
      // Petites entrées d'air en demi-lune sur les flancs
      m.ajoute(coque('fuselage', [{ s: 6.0, x: 0.66 * c, l: 0.2, h: 0.3, hb: 0.32, y: -0.25 }, { s: 7.5, x: 0.68 * c, l: 0.24, h: 0.32, hb: 0.35, y: -0.3 }, { s: 9.5, x: 0.6 * c, l: 0.22, h: 0.25, hb: 0.3, y: -0.3 }, { s: 10.5, x: 0.5 * c, l: 0.12, h: 0.1, hb: 0.15, y: -0.3 }], { n: 20 }));
      m.ajoute(coque('sombre', [{ s: 5.99, x: 0.66 * c, l: 0.15, h: 0.25, hb: 0.27, y: -0.25 }, { s: 6.05, x: 0.66 * c, l: 0.15, h: 0.25, hb: 0.27, y: -0.25 }], { n: 20 }));
    }
    // Deux verrières en tandem, la place arrière surélevée
    const V = [{ s: 3.9, l: 0.06, h: 0.03, hb: 0.02, y: 0.08 }, { s: 4.3, l: 0.3, h: 0.32, hb: 0.04, y: 0.12 }, { s: 4.9, l: 0.36, h: 0.55, hb: 0.05, y: 0.17 }, { s: 5.5, l: 0.37, h: 0.6, hb: 0.05, y: 0.22 }, { s: 6.0, l: 0.36, h: 0.6, hb: 0.05, y: 0.27 }, { s: 6.5, l: 0.3, h: 0.43, hb: 0.05, y: 0.33 }, { s: 7.0, l: 0.15, h: 0.12, hb: 0.04, y: 0.6 }];
    verriere(m, V);
    for (const s of [4.35, 5.3, 6.55]) arceau(m, V, s, { large: 0.07 });
    // Aile basse et mince (flèche 28°), petite extension d'emplanture
    const W = [{ x: 0.45, y: -0.45, s: 6.2, c: 4.46, e: 0.035 }, { x: 1.0, y: -0.45, s: 7.0, c: 3.66, e: 0.04 }, { x: 1.5, y: -0.45, s: 8.15, c: 2.48, e: 0.048 }, { x: 3.87, y: -0.45, s: 9.43, c: 0.95, e: 0.048 }];
    m.symetrique(aile('aile', W, { n: 11, cambre: 0.006 }));
    m.symetrique(aile('stab', [{ x: 0.55, y: -0.3, s: 11.97, c: 1.58, e: 0.04 }, { x: 2.11, y: -0.3, s: 12.9, c: 0.57, e: 0.035 }], { cambre: 0 }));
    const D = deriveDe(11.15, 35, [[0.55, 2.75, 0.05], [2.39, 0.75, 0.04]]);
    m.ajoute(derive('derive', D));
    m.ajoute(coque('fuselage', [{ s: 10.3, l: 0.15, h: 0.02, y: 0.52 }, { s: 11.2, l: 0.14, h: 0.2, y: 0.52 }, { s: 12, l: 0.1, h: 0.1, y: 0.55 }], { n: 14 }));
    for (const x of [0.29, -0.29]) tuyere(m, x, 0, 13.55, 0.3, 0.85);
    const sol = -1.5;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 3.4, haut: -0.7, roue: 0.2, ecart: 0.02 }, { x: 1.65, s: 8.6, haut: -0.5, roue: 0.3, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 3.87, y: -0.45, s: 9.9 }, [0, 0.1, 14.3], [0.75, 7.5], [-0.75, 8]));
    return { maille: m, pieces, centre: { s: 8.3, y: 0 }, sol, ref: { long: 14.45, env: 7.75 }, plan: planDe(C, { cock: 5.0, der: D, ail: W }) };
  },


  // Drone de surveillance (référence : RQ-4 Global Hawk ; aussi MQ-9) : pas de vitres, ailes très longues, queue en V
  drone: () => {
    const C = [{ s: 0, l: 0.1, h: 0.1, y: 0 }, { s: 0.5, l: 0.5, h: 0.6, hb: 0.45, y: 0.05 }, { s: 1.6, l: 0.72, h: 0.95, hb: 0.6, y: 0.05 }, { s: 3.2, l: 0.72, h: 0.85, hb: 0.65, y: 0 }, { s: 5.5, l: 0.68, h: 0.6, hb: 0.6, y: 0 }, { s: 9, l: 0.6, h: 0.5, y: 0.05 }, { s: 12, l: 0.35, h: 0.3, y: 0.2 }, { s: 13.2, l: 0.12, h: 0.12, y: 0.28 }];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 32 }));
    m.ajoute(coque('carene', [{ s: 7.2, l: 0.3, h: 0.4, y: 0.75 }, { s: 8, l: 0.5, h: 0.5, y: 0.75 }, { s: 10.5, l: 0.5, h: 0.48, y: 0.75 }, { s: 12.6, l: 0.36, h: 0.34, y: 0.78 }], { n: 26 }));
    m.ajoute(coque('sombre', [{ s: 7.17, l: 0.24, h: 0.32, y: 0.78 }, { s: 7.25, l: 0.24, h: 0.32, y: 0.78 }], { n: 22 })).ajoute(disqueArriere('sombre', 0.32, [0, 0.78, 12.63], 20));
    const W = [{ x: 0.5, y: -0.3, s: 6.2, c: 2.1, e: 0.15, d: 1 }, { x: 10, y: -0.1, s: 7.1, c: 1.3, e: 0.14, d: 2 }, { x: 19.6, y: 0.25, s: 8.0, c: 0.75, e: 0.12, d: 3 }, { x: 19.9, y: 0.27, s: 8.2, c: 0.45, e: 0.06, d: 3 }];
    m.symetrique(aile('aile', [{ ...W[0], x: 0 }, ...W], { n: 13 }));
    m.symetrique(aile('derive', [{ x: 0.3, y: 0.3, s: 11.0, c: 1.7, e: 0.1, d: 40 }, { x: 2.6, y: 2.2, s: 12.2, c: 0.95, e: 0.1, d: 40 }], { cambre: 0 }));
    const pieces = [train({ sol: -1.6, jambes: [{ x: 0, s: 3.6, haut: -0.5, roue: 0.25, ecart: 0.2 }, { x: 1.6, s: 7.8, haut: -0.3, roue: 0.32, ecart: 0.2 }] })];
    pieces.push(...feux({ x: 19.9, y: 0.3, s: 8.4 }, [0, 0.3, 13.4], [1.3, 8], [-0.7, 6]));
    return { maille: m, pieces, centre: { s: 7.2, y: 0 }, sol: -1.6, ref: { long: 14.5, env: 39.9 }, plan: planDe(C, { cock: 1.6, der: [{ y: 0.3, s: 11, c: 1.7 }, { y: 2.2, s: 12.2, c: 0.95 }], ail: W }) };
  },

  ...Object.fromEntries(Object.entries(LIGNES).map(([nom, o]) => [nom, () => avion(o)])),


  // Challenger 300/350 : nez court, grandes vitres, gros carénage sous l'aile (mesuré sur photos)
  bizjet: () => avion({
    ref: { long: 20.9, env: 21 }, centre: { s: 10.9, y: -0.15 }, immMoteur: true,
    fuselage: { coupes: [[0, -0.45, -0.56, 0.06], [0.2, -0.22, -0.74, 0.28], [0.45, -0.06, -0.85, 0.46], [0.9, 0.13, -0.97, 0.7], [1.35, 0.3, -1.04, 0.86], [1.8, 0.58, -1.08, 0.97], [2.3, 0.86, -1.11, 1.05], [2.8, 1.02, -1.13, 1.1], [3.4, 1.11, -1.14, 1.13], [4.2, 1.14, -1.14, 1.14], [12.8, 1.14, -1.14, 1.14], [14.2, 1.13, -1.04, 1.08], [15.6, 1.1, -0.8, 0.93], [17, 1.04, -0.46, 0.72], [18.3, 0.92, -0.08, 0.46], [19.2, 0.78, 0.18, 0.24], [19.6, 0.66, 0.34, 0.13]] },
    vitres: [[[1.4, null, 0.03], [2.0, 0.3], [2.55, 0.8], [2.12, null, 0.03]], [[2.12, 0.29], [3.42, 0.34], [3.36, 0.52], [3.08, 0.74], [2.66, 0.81]]],
    hublots: [{ de: 6.3, a: 11.5, y: 0.36, pas: 0.85, l: 0.31, h: 0.46 }], portes: [[4.35, 5.2, -0.8, 0.86]],
    aile: { y: -0.95, diedre: 3, emp: 0.4,
      sections: voilure(7.9, 28, [[0.95, 5.0, 0.125, 2], [3.5, 3.0, 0.11, 0.6], [6.4, 2.05, 0.1, 0], [9.5, 1.2, 0.1, -1]]), rails: [[2.6, 1.9, 0.26], [4.7, 1.6, 0.24], [6.9, 1.35, 0.2]],
      ailette: { haut: 1.2, angle: 74, rayon: 0.35, bout: 0.34, fleche: 0.95 },
      carenage: { y: -0.86, de: 5.6, a: 15.2, l: 1.3, h: 0.68 } },
    arriere: [{ x: 2.0, y: 0.42, s: 12.5, d: 1.42, l: 3.9 }],
    derive: { sections: deriveDe(14.9, 40, [[0.7, 4.0, 0.11], [1.3, 3.3, 0.11], [3.5, 2.35, 0.1], [3.75, 2.1, 0.08]]), arete: [{ y: 0.9, s: 13.2, c: 4 }, { y: 1.55, s: 15.4, c: 1.8 }] },
    empennage: stab(3.72, 17.75, 31, [[0.15, 2.2], [3.5, 1.05], [3.65, 0.8, 0.05]], -2),
    extra: [(m) => m.ajoute(bulbeDe(17.2, 20.1, 3.4, 4.05, 0.17))], antennes: [[5.3, 1, 0.3], [10.4, 1, 0.26], [6.0, -1, 0.24]],
    train: { sol: -2.05, jambes: [{ x: 0, s: 2.9, haut: -0.8, roue: 0.22, ecart: 0.28 }, { x: 1.6, s: 11.2, haut: -0.7, roue: 0.34, ecart: 0.42 }] },
  }),


  // C-130 Hercules : relevé sur un plan trois vues libre du C-130J (Wikimedia Commons)
  turboprop4: () => affaires({
    rel: releve(32.8, 981, 715.7, -0.01), nez: 981, miroir: true, immMoteur: false, cadre: 0.022, joint: 0.01, essuie: null,
    corps: [[981, 726, 731, 0.06], [976, 718, 742, 0.3], [966, 712, 750, 0.5], [950, 706, 758, 0.7], [935, 702, 763, 0.88], [924, 690, 767, 1.1], [913, 678, 770, 1.36], [902, 667, 772, 1.58], [889, 657, 775, 1.8], [873, 650, 778, 1.94], [850, 646, 781, 2.05], [815, 645, 783, 2.13], [403, 641, 778, 2.13], [370, 641, 767, 2.13], [300, 640, 736, 2.13], [230, 640, 705, 2.0], [170, 639, 678, 1.62], [110, 637, 663, 1.05], [50, 637, 655, 0.5], [6, 640, 645, 0.12]],
    glaces: [[[915, null, 0.02], [910, 686], [899, 669], [903, null, 0.02]], [[907, 687], [896, 687], [889, 672], [897, 669]], [[894, 687], [882, 687], [880, 672], [887, 672]], [[880, 687], [869, 687], [869, 672], [878, 672]], [[867, 687], [856, 687], [856, 672], [867, 672]],
      [[886, 669], [876, 669], [873, 661], [880, 660]], [[874, 669], [857, 669], [859, 661], [871, 661]], [[922, 699], [915, 700], [908, 691], [914, 689]], [[907, 702], [894, 702], [894, 725], [907, 725]]],
    ref: { long: 29.8, env: 40.4 }, centre: { s: 12.6, y: 0.5 }, portes: [[3.3, 4.1, -1.95, -0.1], [16.2, 17.15, -1.45, 0.62]],
    aile: { y: 1.9, diedre: 1.4, emp: 0, sections: [{ x: 1.5, s: 10.55, c: 5.0, e: 0.18, v: 2 }, { x: 6.1, s: 10.65, c: 4.9, e: 0.17, v: 1 }, { x: 19.6, s: 11.05, c: 2.78, e: 0.12, v: -1 }],
      bout: [{ x: 20.0, dy: 0.02, s: 11.35, c: 2.2, e: 0.1 }, { x: 20.2, dy: 0.03, s: 11.8, c: 1.3, e: 0.08 }], carenage: { y: 1.88, de: 8.9, a: 16.6, l: 1.75, h: 0.56 } },
    turboprops: [{ x: 4.95, avant: 2.55, l: 5.6, lg: 1.0, ht: 1.3, dy: -0.42, helice: 4.11, pales: 6, sabre: 0.12 }, { x: 10.2, avant: 2.55, l: 5.4, lg: 1.0, ht: 1.3, dy: -0.36, helice: 4.11, pales: 6, sabre: 0.12 }],
    derive: { sections: [{ y: 1.9, s: 22.4, c: 6.6, e: 0.09 }, { y: 3.05, s: 23.3, c: 5.55, e: 0.1 }, { y: 8.2, s: 26.0, c: 2.15, e: 0.1 }, { y: 8.72, s: 26.45, c: 1.6, e: 0.09 }, { y: 8.9, s: 27.0, c: 0.95, e: 0.07 }], arete: [{ y: 1.85, s: 18.6, c: 7 }, { y: 2.25, s: 20.8, c: 4.6 }, { y: 2.65, s: 22.4, c: 3 }, { y: 3.15, s: 23.45, c: 2 }] },
    empennage: stab(1.95, 24.1, 11.5, [[0.4, 4.7], [7.8, 2.0], [8.05, 1.5, 0.05]], 0),
    antennes: [[7.0, 1, 0.4], [9.5, -1, 0.35]],
    extra: [(m, f) => { // longues nacelles du train, collées aux flancs, et trois hublots ronds
      for (const s of [5.34, 6.43, 7.5]) { const [x, y] = f.point(s, 102 * RAD); for (const c of [1, -1]) m.ajoute(ellipsoide('cadre', [c * (x - 0.015), y, s], [0.03, 0.215, 0.215], { n: 20, p: 6 })).ajoute(ellipsoide('verre', [c * (x - 0.005), y, s], [0.035, 0.18, 0.18], { n: 20, p: 6 })); }
      const P = (c) => [[9.0, 0.08, 0.1, -0.95], [9.25, 0.42, 0.5, -0.95], [9.9, 0.66, 0.84, -0.94], [10.9, 0.72, 0.93, -0.92], [15.0, 0.72, 0.93, -0.92], [15.8, 0.62, 0.8, -0.8], [16.25, 0.5, 0.62, -0.68]].map(([s, l, h, y]) => ({ s, l, h, y, x: 1.75 * c, e: 3.2 }));
      m.ajoute(coque('fuselage', P(1), { n: 28 })).ajoute(coque('fuselage', P(-1), { n: 28 }));
    }],
    train: { sol: -2.78, trappes: 'carene', jambes: [{ x: 0, s: 3.96, haut: -1.5, roue: 0.48, ecart: 0.34 }, { x: 2.1, s: 11.9, haut: -1.3, roue: 0.7, ecart: 0.02 }, { x: 2.1, s: 13.45, haut: -1.3, roue: 0.7, ecart: 0.02 }] },
  }),


  // Pilatus PC-21 : relevé sur photos (vue de dessous et de trois quarts), longueur 11,23 m, envergure 9,11 m
  trainer: () => {
    const C = coupes([[0.78, 0.27, 0.27, -0.33], [1.1, 0.34, 0.35, -0.48, 2.1], [1.8, 0.42, 0.44, -0.58, 2.3], [2.8, 0.48, 0.52, -0.64, 2.4], [4.2, 0.5, 0.63, -0.66, 2.4], [5.6, 0.49, 0.7, -0.64, 2.4], [6.7, 0.43, 0.76, -0.55, 2.3], [7.7, 0.34, 0.7, -0.4, 2.2], [8.9, 0.23, 0.58, -0.2, 2.1], [10.0, 0.14, 0.46, -0.03], [10.9, 0.06, 0.36, 0.1], [11.05, 0.02, 0.28, 0.17]]);
    const V = [{ s: 2.72, l: 0.05, h: 0.03, hb: 0.03, y: 0.5 }, { s: 3.1, l: 0.29, h: 0.24, hb: 0.05, y: 0.52 }, { s: 3.65, l: 0.38, h: 0.47, hb: 0.05, y: 0.56 }, { s: 4.4, l: 0.41, h: 0.6, hb: 0.05, y: 0.6 }, { s: 5.2, l: 0.41, h: 0.64, hb: 0.05, y: 0.64 }, { s: 5.9, l: 0.36, h: 0.54, hb: 0.05, y: 0.68 }, { s: 6.6, l: 0.24, h: 0.3, hb: 0.05, y: 0.72 }, { s: 7.05, l: 0.05, h: 0.06, hb: 0.03, y: 0.74 }];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 36, pas: 5 }));
    verriere(m, V);
    for (const s of [3.45, 4.75]) arceau(m, V, s, { large: s < 4 ? 0.05 : 0.07 });
    // Gros échappements courbés de la turbine et entrée d'air sous l'hélice
    for (const c of [1, -1]) m.ajoute(tuyau('metal', [[0.26 * c, 0.12, 1.15], [0.46 * c, 0.16, 1.3], [0.52 * c, 0.15, 1.85]], 0.1, { ferme: false }));
    m.ajoute(coque('fuselage', coupes([[0.84, 0.15, -0.26, -0.55, 2.6], [1.2, 0.17, -0.3, -0.62, 2.6], [1.9, 0.16, -0.35, -0.66, 2.4], [2.6, 0.06, -0.55, -0.64]]), { n: 20 }));
    m.ajoute(coque('sombre', coupes([[0.83, 0.12, -0.3, -0.52, 2.6], [0.87, 0.12, -0.3, -0.52, 2.6]]), { n: 20 }));
    const W = [{ x: 0.45, y: -0.5, s: 3.55, c: 2.15, e: 0.14, d: 5 }, { x: 4.1, y: -0.18, s: 4.28, c: 1.36, e: 0.12, d: 5 }, { x: 4.42, y: -0.15, s: 4.45, c: 1.15, e: 0.1, d: 5 }, { x: 4.56, y: -0.14, s: 4.75, c: 0.75, e: 0.07, d: 5 }];
    m.symetrique(aile('aile', [{ ...W[0], x: 0, y: -0.54 }, ...W], { n: 13 }));
    m.symetrique(aile('aile', [{ x: 0.3, y: -0.52, s: 3.1, c: 2.7, e: 0.1, d: 5 }, { x: 0.8, y: -0.47, s: 3.66, c: 2.04, e: 0.13, d: 5 }], { n: 9 })); // raccord d'emplanture
    const D = [{ y: 0.3, s: 8.9, c: 2.2, e: 0.1 }, { y: 0.75, s: 9.15, c: 1.9, e: 0.1 }, { y: 2.2, s: 9.85, c: 1.05, e: 0.1 }, { y: 2.3, s: 9.98, c: 0.9, e: 0.06 }];
    m.ajoute(derive('derive', D, { n: 12 }));
    m.ajoute(derive('derive', [{ y: 0.5, s: 7.5, c: 2.2, e: 0.05 }, { y: 0.8, s: 8.6, c: 1.4, e: 0.05 }, { y: 1.15, s: 9.35, c: 0.5, e: 0.05 }]));
    m.ajoute(derive('fuselage', [{ y: -0.42, s: 9.75, c: 0.95, e: 0.05 }, { y: 0.05, s: 9.0, c: 1.9, e: 0.06 }]));
    m.symetrique(aile('stab', [{ x: 0, y: 0.32, s: 9.55, c: 1.45, e: 0.1 }, { x: 1.8, y: 0.32, s: 10.15, c: 0.82, e: 0.1 }, { x: 1.95, y: 0.32, s: 10.3, c: 0.62, e: 0.06 }], { cambre: 0 }));
    m.ajoute(cylindre('blanc', [0, 0.72, -7.35], [0, 1.0, -7.55], 0.016, 6));
    const sol = -1.62;
    const pieces = [{ nom: 'helice', pos: [0, -0.02, -0.62], maille: helice({ d: 2.39, pales: 5, cone: 0.24, largeur: 0.105, sabre: 0.1 }), sens: 1, r: 2.39 / 2 }];
    pieces.push(train({ sol, jambes: [{ x: 0, s: 2.0, haut: -0.5, roue: 0.21, ecart: 0.02 }, { x: 1.25, s: 5.0, haut: -0.42, roue: 0.29, ecart: 0.02 }] }));
    pieces.push(...feux({ x: 4.56, y: -0.14, s: 5.1 }, [0, 2.2, 11.0], [1.3, 5.3], [-0.72, 4.6]));
    return { maille: m, pieces, centre: { s: 4.9, y: 0.1 }, sol, ref: { long: 11.2, env: 9.1 }, plan: planDe(C, { cock: 3.6, der: D, ail: W }) };
  },

  // Avion de chasse classique (référence : F-16)
  // F-16 : mesuré sur le plan trois vues libre « Lockheed F-16A Fighting Falcon 3-view line drawing » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe de la tuyère ; aile et « strakes » (bords d'attaque prolongés) dans le plan y = 0.
  fighter: () => {
    const C = [
      { s: 0.4, l: 0.03, h: 0.03, y: -0.27 }, { s: 1.0, l: 0.25, h: 0.2, y: -0.2 }, { s: 1.5, l: 0.39, h: 0.31, y: -0.13 },
      { s: 2.25, l: 0.5, h: 0.41, hb: 0.44, y: -0.03, e: 2.1 }, { s: 3.0, l: 0.55, h: 0.56, hb: 0.4, y: 0, e: 2.4 },
      { s: 4.2, l: 0.58, h: 0.64, hb: 0.36, y: 0, e: 2.7 }, { s: 5.5, l: 0.62, h: 0.75, hb: 0.5, y: 0, e: 2.7 },
      { s: 6.7, l: 0.66, h: 0.88, hb: 0.8, y: 0, e: 2.6 }, { s: 8.2, l: 0.68, h: 0.79, hb: 0.9, y: 0, e: 2.6 },
      { s: 10.4, l: 0.66, h: 0.8, hb: 0.88, y: 0, e: 2.5 }, { s: 12.2, l: 0.63, h: 0.73, hb: 0.8, y: 0, e: 2.3 },
      { s: 13.95, l: 0.58, h: 0.6, hb: 0.62, y: 0, e: 2.1 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 40 }));
    m.ajoute(cylindre('gris', [0, -0.27, -0.42], [0, -0.3, 0], 0.03, 8, 0.008)); // perche de Pitot
    // Raccord arrondi entre le corps et l'aile (fuselage « mélangé »)
    m.ajoute(coque('fuselage', [{ s: 2.6, l: 0.5, h: 0.1, y: 0 }, { s: 4, l: 0.74, h: 0.2, hb: 0.16, y: 0 }, { s: 6.5, l: 1.02, h: 0.34, hb: 0.2, y: 0 }, { s: 9, l: 1.1, h: 0.4, hb: 0.24, y: 0 }, { s: 11.5, l: 1.02, h: 0.3, hb: 0.2, y: 0 }, { s: 13.6, l: 0.8, h: 0.12, y: 0 }], { n: 32 }));
    // Prise d'air sous le ventre (bouche en « sourire »), puis le conduit qui se fond dans le ventre
    const P = [{ s: 4.5, l: 0.5, h: 0.3, hb: 0.36, y: -0.63, e: 2.7 }, { s: 5.6, l: 0.53, h: 0.36, hb: 0.38, y: -0.58, e: 2.7 }, { s: 7.2, l: 0.56, h: 0.4, hb: 0.38, y: -0.55, e: 2.6 }, { s: 9.5, l: 0.55, h: 0.3, hb: 0.36, y: -0.55, e: 2.5 }, { s: 11, l: 0.4, h: 0.1, hb: 0.16, y: -0.6 }];
    m.ajoute(coque('fuselage', P, { n: 32 }));
    m.ajoute(coque('sombre', [{ s: 4.49, l: 0.44, h: 0.24, hb: 0.3, y: -0.63, e: 2.7 }, { s: 4.56, l: 0.44, h: 0.24, hb: 0.3, y: -0.63, e: 2.7 }], { n: 32 }));
    // Verrière d'une seule pièce, arceau derrière le siège
    const V = [{ s: 2.88, l: 0.05, h: 0.03, hb: 0.02, y: 0.53 }, { s: 3.2, l: 0.3, h: 0.24, hb: 0.04, y: 0.56 }, { s: 3.8, l: 0.42, h: 0.5, hb: 0.05, y: 0.62 }, { s: 4.5, l: 0.46, h: 0.54, hb: 0.05, y: 0.68 }, { s: 5.2, l: 0.44, h: 0.48, hb: 0.05, y: 0.73 }, { s: 5.8, l: 0.3, h: 0.31, hb: 0.05, y: 0.79 }, { s: 6.4, l: 0.04, h: 0.05, hb: 0.02, y: 0.86 }];
    verriere(m, V);
    arceau(m, V, 5.15, { large: 0.09 });
    // Aile trapézoïdale (flèche 40°) prolongée vers l'avant par les « strakes »
    const W = [{ x: 0.5, y: 0, s: 2.8, c: 8.44, e: 0.03 }, { x: 0.75, y: 0, s: 3.52, c: 7.72, e: 0.02 }, { x: 1.0, y: 0, s: 5.42, c: 5.82, e: 0.025 }, { x: 1.25, y: 0, s: 6.29, c: 4.95, e: 0.03 }, { x: 1.5, y: 0, s: 7.34, c: 3.9, e: 0.04 }, { x: 4.77, y: 0, s: 9.96, c: 1.28, e: 0.04 }];
    m.symetrique(aile('aile', W, { n: 11, cambre: 0 }));
    m.symetrique(aile('aile', [{ x: 0.5, y: 0, s: 11, c: 3.73, e: 0.03 }, { x: 1.11, y: 0, s: 11.2, c: 3.53, e: 0.02 }], { n: 7, cambre: 0 })); // flancs plats à l'arrière (aérofreins)
    // Empennage horizontal monobloc (dièdre négatif) et dérive
    m.symetrique(aile('stab', [{ x: 1.0, y: 0.02, s: 12.4, c: 2.65, e: 0.04, d: -10 }, { x: 2.75, y: -0.29, s: 13.98, c: 0.98, e: 0.035, d: -10 }, { x: 2.93, y: -0.32, s: 14.22, c: 0.72, e: 0.03, d: -10 }], { cambre: 0 }));
    const D = deriveDe(11.3, 48.5, [[0.7, 3.15, 0.05], [1.21, 2.65, 0.05], [3.4, 1.12, 0.035]]);
    m.ajoute(derive('derive', D));
    m.ajoute(coque('fuselage', [{ s: 9.4, l: 0.3, h: 0.02, y: 0.78 }, { s: 10.4, l: 0.3, h: 0.17, y: 0.78 }, { s: 11.5, l: 0.28, h: 0.38, y: 0.78 }, { s: 12.6, l: 0.25, h: 0.44, hb: 0.3, y: 0.8 }, { s: 14.45, l: 0.22, h: 0.42, hb: 0.25, y: 0.8 }, { s: 14.52, l: 0.06, h: 0.06, y: 0.98 }], { n: 20 })); // arête dorsale et logement du parachute
    m.symetrique(pose(derive('aile', [{ y: 0, s: 10.9, c: 1.45, e: 0.05 }, { y: 0.66, s: 11.3, c: 1.0, e: 0.05 }]), { x: 0.5, y: -0.7, roule: 165 })); // quilles ventrales
    tuyere(m, 0, 0, 13.92, 0.58, 1.15);
    // Rails et missiles en bout d'aile
    m.symetrique(aile('gris', [{ x: 4.76, y: 0, s: 9.9, c: 1.4, e: 0.05 }, { x: 4.9, y: -0.02, s: 9.95, c: 1.3, e: 0.06 }], { n: 5, cambre: 0 }));
    m.symetrique(cylindre('blanc', [4.92, -0.03, -8.9], [4.92, -0.03, -12.0], 0.07, 10));
    m.symetrique(cylindre('blanc', [4.92, -0.03, -8.9], [4.92, -0.03, -8.55], 0.07, 10, 0.01));
    const sol = -1.8;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 5.45, haut: -0.9, roue: 0.24, ecart: 0.02 }, { x: 1.18, s: 9.55, haut: -0.25, roue: 0.35, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 4.77, y: 0, s: 10.4 }, [0, 1.0, 14.6], [0.8, 8], [-0.95, 7.5]));
    return { maille: m, pieces, centre: { s: 8.7, y: 0 }, sol, ref: { long: 15.06, env: 9.96 }, plan: planDe(C, { cock: 4.4, der: D, ail: W }) };
  },


  // Chasseur à deux dérives (référence : Boeing F/A-18)
  // F/A-18 Hornet : mesuré sur le plan libre « McDonnell Douglas F-A-18 Hornet 3-view line drawing » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe des tuyères.
  fighter2: () => {
    const C = [
      { s: 0, l: 0.02, h: 0.02, y: -0.07 }, { s: 0.5, l: 0.28, h: 0.28, y: -0.05 }, { s: 1.0, l: 0.42, h: 0.42, y: -0.02 },
      { s: 1.5, l: 0.51, h: 0.52, y: 0.03, e: 2.1 }, { s: 2.2, l: 0.57, h: 0.6, y: 0.1, e: 2.2 }, { s: 3.0, l: 0.6, h: 0.71, y: 0.16, e: 2.3 },
      { s: 4.0, l: 0.62, h: 0.75, y: 0.2, e: 2.4 }, { s: 5.5, l: 0.64, h: 0.8, y: 0.25, e: 2.5 },
      { s: 6.6, l: 0.7, h: 1.03, hb: 0.9, y: 0.3, e: 2.6 }, { s: 8, l: 0.8, h: 0.98, hb: 0.9, y: 0.25, e: 2.7 },
      { s: 9.5, l: 0.9, h: 0.98, hb: 1.0, y: 0.2, e: 2.8 }, { s: 11, l: 1.05, h: 0.92, hb: 0.9, y: 0.1, e: 2.9 },
      { s: 12.5, l: 1.22, h: 0.82, hb: 0.8, y: 0.05, e: 3 }, { s: 14, l: 1.2, h: 0.68, hb: 0.86, y: 0, e: 3 },
      { s: 15.5, l: 1.0, h: 0.57, hb: 0.65, y: 0, e: 2.8 }, { s: 16.1, l: 0.94, h: 0.46, hb: 0.48, y: 0, e: 2.6 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 40 }));
    for (const c of [1, -1]) {
      // Entrées d'air sous les extensions d'emplanture (LERX)
      m.ajoute(coque('fuselage', [{ s: 6.3, x: 0.95 * c, l: 0.3, h: 0.36, hb: 0.38, y: -0.32, e: 2.4 }, { s: 7.5, x: 0.95 * c, l: 0.33, h: 0.4, hb: 0.4, y: -0.32, e: 2.4 }, { s: 9.5, x: 0.85 * c, l: 0.35, h: 0.4, hb: 0.45, y: -0.35, e: 2.4 }, { s: 11.5, x: 0.7 * c, l: 0.3, h: 0.3, hb: 0.4, y: -0.35, e: 2.4 }], { n: 24 }));
      m.ajoute(coque('sombre', [{ s: 6.29, x: 0.95 * c, l: 0.25, h: 0.31, hb: 0.33, y: -0.32, e: 2.4 }, { s: 6.35, x: 0.95 * c, l: 0.25, h: 0.31, hb: 0.33, y: -0.32, e: 2.4 }], { n: 24 }));
    }
    // Verrière : pare-brise encadré puis bulle
    const V = [{ s: 3.3, l: 0.08, h: 0.03, hb: 0.02, y: 0.9 }, { s: 3.8, l: 0.38, h: 0.28, hb: 0.04, y: 0.93 }, { s: 4.5, l: 0.44, h: 0.5, hb: 0.05, y: 0.97 }, { s: 5.3, l: 0.44, h: 0.52, hb: 0.05, y: 1.02 }, { s: 6.0, l: 0.36, h: 0.37, hb: 0.05, y: 1.06 }, { s: 6.7, l: 0.12, h: 0.18, hb: 0.04, y: 1.12 }];
    verriere(m, V);
    arceau(m, V, 4.3, { large: 0.09 });
    // Grandes extensions d'emplanture (LERX) et aile trapézoïdale (flèche 27°)
    const W = [{ x: 0.6, y: 0.15, s: 3.4, c: 9.2, e: 0.025 }, { x: 0.9, y: 0.15, s: 3.85, c: 8.75, e: 0.02 }, { x: 1.05, y: 0.15, s: 4.6, c: 8.0, e: 0.02 }, { x: 1.15, y: 0.15, s: 6.0, c: 6.6, e: 0.025 }, { x: 1.42, y: 0.15, s: 8.0, c: 4.6, e: 0.04 }, { x: 1.6, y: 0.15, s: 8.8, c: 3.8, e: 0.05 }, { x: 5.4, y: 0.13, s: 10.75, c: 1.6, e: 0.05 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.006 }));
    m.symetrique(aile('gris', [{ x: 5.38, y: 0.13, s: 10.3, c: 2.0, e: 0.05 }, { x: 5.55, y: 0.11, s: 10.35, c: 1.9, e: 0.06 }], { n: 5, cambre: 0 }));
    m.symetrique(cylindre('blanc', [5.62, 0.08, -9.7], [5.62, 0.08, -12.6], 0.065, 10));
    m.symetrique(cylindre('blanc', [5.62, 0.08, -9.7], [5.62, 0.08, -9.4], 0.065, 10, 0.01));
    // Empennages horizontaux et deux dérives inclinées vers l'extérieur
    m.symetrique(aile('stab', [{ x: 1.15, y: 0.02, s: 14.0, c: 2.75, e: 0.04, d: -2 }, { x: 3.29, y: -0.05, s: 16.25, c: 0.82, e: 0.035, d: -2 }], { cambre: 0 }));
    const D = deriveDe(12.25, 41, [[0, 2.75, 0.05], [2.08, 1.05, 0.04]]);
    m.symetrique(pose(derive('derive', D), { x: 0.95, y: 0.72, roule: 20 }));
    for (const x of [0.5, -0.5]) tuyere(m, x, 0, 16.0, 0.42, 0.95);
    const sol = -1.81;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 3.9, haut: -0.5, roue: 0.27, ecart: 0.2 }, { x: 1.55, s: 10.1, haut: -0.55, roue: 0.38, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 5.4, y: 0.13, s: 11.4 }, [0, 0.4, 17], [1.2, 8], [-0.85, 9]));
    return { maille: m, pieces, centre: { s: 9.8, y: 0 }, sol, ref: { long: 17.07, env: 12.31 }, plan: planDe(C, { cock: 4.9, der: D.map((q) => ({ ...q, y: q.y + 0.72 })), ail: W }) };
  },


  // Chasseur à aile delta et plans canard (référence : Dassault Rafale)
  // Dassault Rafale (biplace B) : mesuré sur le plan libre « Dassault Rafale 3-view line drawing » (Wikimedia Commons).
  // Hauteurs comptées depuis l'axe des tuyères.
  delta: () => {
    const C = [
      { s: 0, l: 0.02, h: 0.02, y: -0.28 }, { s: 0.5, l: 0.17, h: 0.145, y: -0.225 }, { s: 1.0, l: 0.3, h: 0.26, y: -0.17 },
      { s: 1.5, l: 0.39, h: 0.36, y: -0.125 }, { s: 2.0, l: 0.48, h: 0.5, hb: 0.49, y: -0.03, e: 2.1 },
      { s: 2.6, l: 0.58, h: 0.52, hb: 0.52, y: -0.04, e: 2.2 }, { s: 3.5, l: 0.68, h: 0.57, hb: 0.58, y: -0.02, e: 2.4 },
      { s: 4.5, l: 0.7, h: 0.65, hb: 0.63, y: 0, e: 2.5 }, { s: 5.5, l: 0.7, h: 0.7, hb: 0.68, y: 0.05, e: 2.6 },
      { s: 6.5, l: 0.76, h: 0.97, hb: 0.85, y: 0.2, e: 2.6 }, { s: 8, l: 0.95, h: 0.81, hb: 0.8, y: 0.05, e: 2.8 },
      { s: 9.5, l: 1.1, h: 0.72, hb: 0.75, y: 0, e: 2.9 }, { s: 11.5, l: 1.2, h: 0.68, hb: 0.67, y: 0, e: 3 },
      { s: 13, l: 1.22, h: 0.58, hb: 0.55, y: 0, e: 3 }, { s: 14.05, l: 1.17, h: 0.45, hb: 0.45, y: 0, e: 2.8 },
    ];
    const m = new Maille();
    m.ajoute(coque('fuselage', C, { n: 40 }));
    // Entrées d'air latérales en « D », sous les plans canard
    for (const c of [1, -1]) {
      const P = [{ s: 5.04, x: 0.8 * c, l: 0.45, h: 0.45, hb: 0.45, y: -0.33, e: 2.6 }, { s: 6.0, x: 0.86 * c, l: 0.5, h: 0.45, hb: 0.45, y: -0.3, e: 2.6 }, { s: 7.5, x: 0.82 * c, l: 0.55, h: 0.4, hb: 0.47, y: -0.28, e: 2.6 }, { s: 9.3, x: 0.72 * c, l: 0.5, h: 0.3, hb: 0.45, y: -0.3, e: 2.6 }];
      m.ajoute(coque('fuselage', P, { n: 28 }));
      m.ajoute(coque('sombre', [{ s: 5.03, x: 0.8 * c, l: 0.38, h: 0.38, hb: 0.38, y: -0.33, e: 2.6 }, { s: 5.09, x: 0.8 * c, l: 0.38, h: 0.38, hb: 0.38, y: -0.33, e: 2.6 }], { n: 28 }));
    }
    // Verrière biplace : pare-brise, arceau entre les deux places, arceau arrière
    const V = [{ s: 2.36, l: 0.06, h: 0.03, hb: 0.02, y: 0.46 }, { s: 2.8, l: 0.36, h: 0.3, hb: 0.04, y: 0.5 }, { s: 3.5, l: 0.44, h: 0.6, hb: 0.05, y: 0.56 }, { s: 4.3, l: 0.46, h: 0.71, hb: 0.05, y: 0.62 }, { s: 5.2, l: 0.46, h: 0.64, hb: 0.05, y: 0.7 }, { s: 5.9, l: 0.4, h: 0.5, hb: 0.05, y: 0.77 }, { s: 6.45, l: 0.22, h: 0.3, hb: 0.05, y: 0.84 }];
    verriere(m, V);
    for (const s of [3.53, 4.98, 6.38]) arceau(m, V, s, { large: 0.08 });
    // Perche de ravitaillement fixe, à droite du pare-brise
    m.ajoute(cylindre('gris', [-0.45, 0.4, -2.62], [-1.13, 1.0, -2.2], 0.05, 10, 0.045));
    m.ajoute(cylindre('gris', [-1.13, 1.0, -2.24], [-1.13, 1.0, -1.72], 0.045, 10, 0.035));
    // Aile delta (flèche 48°), rails et missiles en bout d'aile
    const W = [{ x: 0.9, y: -0.15, s: 6.2, c: 6.8, e: 0.04, d: -3 }, { x: 1.72, y: -0.19, s: 7.05, c: 5.9, e: 0.04, d: -3 }, { x: 1.9, y: -0.2, s: 7.85, c: 5.07, e: 0.04, d: -3 }, { x: 5.2, y: -0.37, s: 11.1, c: 1.57, e: 0.035, d: -3 }];
    m.symetrique(aile('aile', W, { n: 13, cambre: 0.004 }));
    m.symetrique(aile('aile', [{ x: 0.9, y: -0.15, s: 12.5, c: 1.2, e: 0.04 }, { x: 1.52, y: -0.18, s: 12.5, c: 1.2, e: 0.03 }], { n: 5, cambre: 0 }));
    m.symetrique(aile('gris', [{ x: 5.2, y: -0.37, s: 10.9, c: 2.0, e: 0.05 }, { x: 5.3, y: -0.38, s: 10.95, c: 1.95, e: 0.06 }], { n: 5, cambre: 0 }));
    m.symetrique(cylindre('blanc', [5.32, -0.4, -10.6], [5.32, -0.4, -12.95], 0.08, 10));
    m.symetrique(cylindre('blanc', [5.32, -0.4, -10.6], [5.32, -0.4, -10.3], 0.08, 10, 0.01));
    // Plans canard en V léger, posés sur les entrées d'air
    m.symetrique(aile('stab', [{ x: 1.0, y: 0.18, s: 4.95, c: 1.62, e: 0.04, d: 10 }, { x: 2.6, y: 0.46, s: 6.33, c: 0.62, e: 0.04, d: 10 }], { cambre: 0 }));
    // Dérive, son raccord et son carénage de pointe
    const D = deriveDe(10.61, 55, [[0.7, 3.52, 0.05], [2.9, 1.34, 0.04]]);
    m.ajoute(derive('derive', D));
    m.ajoute(coque('fuselage', [{ s: 9.6, l: 0.25, h: 0.02, y: 0.72 }, { s: 10.4, l: 0.24, h: 0.14, y: 0.74 }, { s: 11.2, l: 0.2, h: 0.3, y: 0.76 }, { s: 12.4, l: 0.15, h: 0.3, y: 0.76 }, { s: 13, l: 0.05, h: 0.05, y: 0.8 }], { n: 16 }));
    m.ajoute(revolution('derive', [[0, 0.01], [0.5, 0.12], [1.4, 0.15], [1.85, 0.06]], [0, 2.95, 13.4], 14));
    m.ajoute(coque('fuselage', [{ s: 13.6, l: 0.14, h: 0.16, y: 0.6 }, { s: 14.5, l: 0.12, h: 0.14, y: 0.6 }, { s: 14.6, l: 0.04, h: 0.04, y: 0.6 }], { n: 14 })); // logement du parachute
    for (const x of [0.745, -0.745]) tuyere(m, x, 0, 14.0, 0.42, 0.45);
    const sol = -1.95;
    const pieces = [train({ sol, jambes: [{ x: 0, s: 4.85, haut: -0.6, roue: 0.25, ecart: 0.02 }, { x: 1.35, s: 9.6, haut: -0.45, roue: 0.36, ecart: 0.02 }] })];
    pieces.push(...feux({ x: 5.2, y: -0.37, s: 12.3 }, [0, 2.9, 15.1], [1.1, 7.5], [-0.78, 8]));
    return { maille: m, pieces, centre: { s: 8.8, y: 0 }, sol, ref: { long: 15.27, env: 10.9 }, plan: planDe(C, { cock: 4.3, der: D, ail: W }) };
  },






  // Véhicule d'aéroport (fourgonnette à gyrophare)
  vehicle: () => {
    const C = [{ s: 0, l: 0.78, h: 0.28, y: -0.35, e: 5 }, { s: 0.12, l: 0.88, h: 0.36, y: -0.3, e: 6 }, { s: 1.15, l: 0.92, h: 0.42, y: -0.25, e: 6 }, { s: 1.95, l: 0.9, h: 1.15, hb: 0.5, y: -0.17, e: 6 }, { s: 4.7, l: 0.9, h: 1.17, hb: 0.5, y: -0.17, e: 7 }, { s: 4.85, l: 0.85, h: 1.1, hb: 0.46, y: -0.17, e: 6 }];
    const m = new Maille();
    m.ajoute(coque('jaune', C, { n: 40, pas: 6 }));
    // Pare-brise, vitres des portes, lunette ; portes, phares, calandre et pare-chocs
    m.ajoute(vitrage(C, [{ s: 1.24, x: 0.001 }, { s: 1.86, x: 0.001 }, { s: 1.86, x: -0.7 }, { s: 1.24, x: -0.72 }, { s: 1.24, x: 0.72 }, { s: 1.86, x: 0.7 }].sort((p, q) => Math.atan2(p.x, p.s - 1.55) - Math.atan2(q.x, q.s - 1.55)), { rond: 0.05, joint: 0.02 }));
    for (const [a, b] of [[2.02, 2.82], [2.94, 3.78], [3.9, 4.6]]) m.symetrique(vitrage(C, [[a, 0.72], [b, 0.72], [b, 0.24], [a, 0.24]], { rond: 0.07, joint: 0.018 }));
    for (const [a, b] of [[1.96, 2.88], [2.88, 3.84]]) m.symetrique(trait(C, [[a, 0.8], [b, 0.8], [b, -0.5], [a, -0.5]], { rond: 0.08, large: 0.014 }));
    m.symetrique(ellipsoide('blanc', [0.62, -0.27, 0.03], [0.16, 0.085, 0.05], { n: 18, p: 8 })).ajoute(ellipsoide('sombre', [0, -0.29, 0.0], [0.4, 0.07, 0.04], { n: 20, p: 6 }));
    for (const s of [0.02, 4.84]) m.ajoute(coque('sombre', [{ s: s - 0.07, l: 0.74, h: 0.07, y: -0.55, e: 5 }, { s: s + 0.07, l: 0.84, h: 0.09, y: -0.55, e: 5 }], { n: 20 }));
    for (const x of [0.82, -0.82]) for (const z of [-0.95, -3.95]) {
      m.ajoute(cylindre('sombre', [x - 0.11, -0.72, z], [x + 0.11, -0.72, z], 0.34, 18)).ajoute(cylindre('metal', [x - 0.12, -0.72, z], [x + 0.12, -0.72, z], 0.17, 12));
    }
    m.ajoute(cylindre('jaune', [0, 1.0, -2.6], [0, 1.18, -2.6], 0.1, 12));
    const pieces = [{ nom: 'feu_anticol', pos: [0, 1.22, -2.6] }];
    return { maille: m, pieces, centre: { s: 2.4, y: 0 }, sol: -1.06, ref: { long: 4.85, env: 1.85 } };
  },
};

fs.mkdirSync(SORTIE, { recursive: true });
const choix = process.argv.slice(2);
for (const [nom, f] of Object.entries(MODELES)) if (!choix.length || choix.includes(nom)) ecris(nom, f());
