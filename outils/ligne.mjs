// =====================================================================
//  Avions à réaction et à hélices assemblés à partir de mesures : voilure, carénages, empennage, détails
//  Les mesures de chaque avion sont dans modeles3d.mjs ; les moteurs dans reacteurs.mjs, les trains dans trains.mjs.
//  Aucune dépendance.
// =====================================================================
import { RAD, Maille, lerp, borne, lisser, courbe, fuselage, vitres, parebrise, VITRES, ailette, helice, ellipsoide, feux, lisse, coupe } from './formes.mjs';
import { nappe, bouche, teinte, reacteur, soufflante, pylone, reglages } from './reacteurs.mjs';
import { depose, trains } from './trains.mjs';
import { tige, bille, sonde, tour, place } from './pieces.mjs';

const TAU = 2 * Math.PI;

// Un réacteur de chaque côté (ou un seul au milieu), avec sa soufflante. Comme sur les vrais avions,
// les soufflantes tournent toutes dans le même sens.
export function poseReacteur(m, pieces, e) {
  const E = reglages(e), r = reacteur(e, e.matiere || 'moteur'), maille = soufflante(E);
  if (e.x) m.symetrique(r); else m.ajoute(r);
  for (const x of e.x ? [e.x, -e.x] : [0]) pieces.push({ nom: 'soufflante', pos: [x, e.y, -(e.s + E.sf)], maille, sens: -1, r: E.rf });
}

// ---------------------------------------------------------------------
// Voilure : une suite de profils { x, y, s (bord d'attaque), c (corde), e (épaisseur), d (dièdre), v (vrillage) }
// ---------------------------------------------------------------------
const CORDE = [0, 0.0025, 0.009, 0.021, 0.042, 0.075, 0.125, 0.19, 0.27, 0.36, 0.46, 0.56, 0.66, 0.75, 0.84, 0.92, 1];
// Profil moderne : épais au milieu, dessous creusé vers l'arrière. Rend la boucle, du bord de fuite (dessus) au bord de fuite (dessous)
function profil(q, { cambre = 0.012, xs = CORDE, fuite = 0.0022 } = {}) {
  const ep = (x) => { const u = x - 0.055 * Math.sin(Math.PI * x); return 5 * q.e * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4) + fuite * x; };
  const cam = (x) => cambre * (1.6 * x * (1 - x) + 3.4 * x * x * x * (1 - x)), d = (q.d || 0) * RAD, v = (q.v || 0) * RAD, P = [];
  const place = (x, t) => { const cx = x * q.c, ct = t * q.c, rx = cx * Math.cos(v) + ct * Math.sin(v), rt = ct * Math.cos(v) - cx * Math.sin(v); return [q.x - rt * Math.sin(d), q.y + rt * Math.cos(d), q.s + rx]; };
  for (let i = xs.length - 1; i >= 0; i--) P.push(place(xs[i], cam(xs[i]) + ep(xs[i])));
  for (let i = 1; i < xs.length; i++) P.push(place(xs[i], cam(xs[i]) - ep(xs[i])));
  return P;
}
// bec : part de la corde en métal nu au bord d'attaque ; charniere : position de la gouverne (trait sombre) ; dressee : dérive (x et y échangés)
export function voile(m, mat, secs, { cambre, bec = 0, becMat = 'metal', charniere, xs = CORDE, dressee = false, debut = false, fin = true, col, teintes } = {}) {
  let X = xs.slice(); for (const v of [bec, ...(charniere ? [charniere, charniere + 0.012] : [])]) if (v && !X.some((x) => Math.abs(x - v) < 1e-6)) X.push(v);
  X.sort((a, b) => a - b); X = X.filter((v, i) => !i || v - X[i - 1] > 0.0009);
  const R = secs.map((q) => { const P = profil(dressee ? { ...q, x: q.y, y: 0, d: 0 } : q, { cambre: dressee ? 0 : cambre, xs: X }); return dressee ? P.map(([a, b, s]) => [b, a, s]) : P; }), n = X.length, N = R[0].length;
  const part = (j) => { const u = j < n - 1 ? (X[n - 1 - j] + X[n - 2 - j]) / 2 : j < N - 1 ? (X[j - n + 1] + X[j - n + 2]) / 2 : 1; return u; }, sombre = teinte('#33383e');
  const axe = R.map((r) => r.reduce((t, p) => t.map((v, d) => v + p[d] / N), [0, 0, 0]));
  nappe(m, mat, R, { boucle: true, vers: (p) => { let b = axe[0]; for (const a of axe) if (Math.abs(dressee ? a[1] - p[1] : Math.hypot(a[0] - p[0], a[1] - p[1])) < Math.abs(dressee ? b[1] - p[1] : Math.hypot(b[0] - p[0], b[1] - p[1]))) b = a; return dressee ? [p[0], 0, 0] : [p[0] - b[0], p[1] - b[1], 0]; }, col,
    style: (i, j) => { const u = part(j), q = teintes?.(i, u, j < n - 1); if (q) return q; if (bec && u < bec) return { mat: becMat }; if (charniere && u > charniere && u < charniere + 0.012 && j < N - 1) return { col: sombre }; return {}; } });
  if (fin) bouche(m, mat, R[R.length - 1], 1); // bout fermé : les deux sens sont dessinés, la tranche est trop fine pour qu'on voie la différence
  if (fin) bouche(m, mat, R[R.length - 1], -1);
  if (debut) { bouche(m, mat, R[0], 1); bouche(m, mat, R[0], -1); }
  return m;
}
// Sections resserrées : au plus « pas » mètres entre deux, en gardant celles qui sont données
const serre = (S, pas, f = (q) => q, cle = 'x') => { const out = []; for (let i = 0; i + 1 < S.length; i++) { const n = Math.max(1, Math.ceil(Math.abs(S[i + 1][cle] - S[i][cle]) / pas)); for (let j = 0; j < n; j++) { const q = {}; for (const k of ['x', 'y', 's', 'c', 'e', 'v', 'd']) q[k] = lerp(S[i][k] ?? 0, S[i + 1][k] ?? 0, j / n); out.push(j ? f(q) : S[i]); } } out.push(S[S.length - 1]); return out; };

// Ailette mesurée : points [dx, dy, ds, corde, angle, épaisseur], comptés depuis le bout de l'aile ; courbe douce entre les points
const suite = (bout, points) => {
  const P = [{ x: bout.x, y: bout.y, s: bout.s, c: bout.c, d: bout.d, e: bout.e }, ...points.map(([dx, dy, ds, c, d, e = 0.09]) => ({ x: bout.x + dx, y: bout.y + dy, s: bout.s + ds, c, d, e }))];
  const t = [0]; for (let i = 1; i < P.length; i++) t.push(t[i - 1] + Math.max(0.02, Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y))); const f = {}; for (const k of ['x', 'y', 's', 'c', 'd', 'e']) f[k] = courbe(P.map((q, i) => [t[i], q[k]]));
  const out = []; for (let i = 1; i < P.length; i++) { const n = Math.max(1, Math.ceil((t[i] - t[i - 1]) / 0.22)); for (let j = 1; j <= n; j++) { const u = lerp(t[i - 1], t[i], j / n), q = { v: 0 }; for (const k in f) q[k] = f[k](u); out.push(q); } } return out;
};

// ---------------------------------------------------------------------
// Carénage du ventre, entre les ailes. Sa forme vient de courbes relevées sur des photos, pour une demi-largeur de 2,08 m :
// distance (m) depuis la pointe avant ou arrière → hauteur du bord supérieur, hauteur du dessous et demi-largeur, en fraction du total
// { forme ; de, a : début et fin (m) ; haut, bas : hauteurs extrêmes ; l : demi-largeur ; kav, kar : étire l'avant ou l'arrière }
// ---------------------------------------------------------------------
const CARENAGES = {
  // Airbus : bouts francs et arrondis, deux lobes à l'arrière
  airbus: {
    av: { haut: [[0, 0.46], [0.05, 0.55], [0.2, 0.655], [0.4, 0.72], [0.64, 0.765], [1.0, 0.81], [1.4, 0.845], [2.4, 0.91], [3.6, 1]], bas: [[0, 0.42], [0.08, 0.34], [0.23, 0.268], [0.5, 0.2], [0.8, 0.145], [1.1, 0.075], [1.5, 0.025], [2.1, 0]], l: [[0, 0.66], [0.04, 0.745], [0.13, 0.82], [0.3, 0.89], [0.6, 0.945], [1.05, 0.98], [1.7, 1]], lobe: [[0, 0], [0.4, 0.03], [0.8, 0.04], [1.3, 0.02], [1.9, 0]] },
    ar: { haut: [[0, 0.27], [0.04, 0.31], [0.16, 0.39], [0.6, 0.5], [1.15, 0.59], [1.83, 0.63], [2.9, 0.73], [4.4, 0.9], [6.05, 1]], bas: [[0, 0.265], [0.04, 0.235], [0.2, 0.175], [0.7, 0.1], [1.4, 0.045], [3, 0.008], [4, 0]], l: [[0, 0.48], [0.04, 0.6], [0.16, 0.72], [0.6, 0.86], [1.15, 0.93], [1.83, 0.97], [2.9, 1]], lobe: [[0, 0.12], [0.5, 0.14], [1, 0.12], [1.7, 0.06], [2.6, 0]] },
  },
  // Boeing 737 : court, avec un arrière en demi-lune ; mesuré pour une demi-largeur de 1,96 m
  b737: {
    dome: [0.02, 0.1, 2.2, 1.9], av: { haut: [[0, 0.417], [0.03, 0.5], [0.1, 0.58], [0.3, 0.66], [0.7, 0.76], [1.3, 0.88], [2.2, 1]], bas: [[0, 0.4], [0.03, 0.33], [0.08, 0.27], [0.15, 0.21], [0.27, 0.165], [0.31, 0.125], [0.6, 0.09], [1.2, 0.05], [2.4, 0.015], [3.5, 0]], l: [[0, 0.67], [0.4, 0.68], [0.9, 0.715], [1.5, 0.79], [2.2, 0.88], [3, 0.96], [4, 1]] },
    ar: { haut: [[0, 0.403], [0.01, 0.437], [0.035, 0.465], [0.1, 0.505], [0.22, 0.553], [0.39, 0.61], [0.86, 0.718], [1.38, 0.815], [2.5, 1]], bas: [[0, 0.395], [0.01, 0.36], [0.035, 0.332], [0.08, 0.303], [0.2, 0.258], [0.36, 0.223], [0.66, 0.17], [0.92, 0.14], [1.5, 0.06], [2.3, 0]], l: [[0, 0.67], [0.1, 0.685], [0.39, 0.71], [0.86, 0.76], [1.38, 0.83], [2, 0.9], [3, 0.97], [4, 1]], lobe: [[0, 0.05], [0.5, 0.06], [1, 0.04], [1.8, 0]] },
  },
  // Airbus A330 et A340 : l'avant part du ventre et remonte en courbe jusqu'au bord d'attaque ; arrière arrondi ; mesuré pour une demi-largeur de 3 m
  a330: {
    dome: [0.02, 0.07, 4, 1.1], av: { haut: [[0, 0.145], [0.38, 0.279], [0.69, 0.36], [1.1, 0.478], [1.48, 0.572], [1.94, 0.673], [2.38, 0.754], [2.82, 0.832], [3.26, 0.896], [3.76, 0.943], [4.4, 0.97], [5.1, 0.99], [5.8, 1]], bas: [[0, 0.145], [1.42, 0.135], [2.34, 0.111], [3.1, 0.088], [3.71, 0.064], [5, 0.034], [7, 0]], l: [[0, 0.5], [1, 0.75], [2, 0.87], [3, 0.94], [4, 0.98], [5.5, 1]] },
    ar: { haut: [[0, 0.367], [0.03, 0.404], [0.08, 0.431], [0.28, 0.495], [0.55, 0.556], [0.96, 0.623], [1.44, 0.687], [2.06, 0.747], [3.5, 0.86], [5.5, 0.96], [7, 1]], bas: [[0, 0.353], [0.03, 0.327], [0.15, 0.279], [0.33, 0.246], [0.6, 0.2], [1, 0.165], [1.6, 0.145], [2, 0.125], [3.13, 0.074], [4.25, 0.034], [5.37, 0.007], [7, 0]], l: [[0, 0.62], [0.08, 0.68], [0.28, 0.74], [0.55, 0.78], [0.96, 0.82], [1.44, 0.86], [2.1, 0.89], [3.5, 0.95], [5.5, 1]], lobe: [[0, 0.03], [1, 0.05], [2.5, 0.02], [4, 0]] },
  },
  // Airbus A220 : avant arrondi, arrière en longue pointe ; mesuré pour une demi-largeur de 1,8 m (kav et kar à 1,156)
  a220: {
    av: { haut: [[0, 0.434], [0.04, 0.5], [0.13, 0.56], [0.35, 0.645], [0.85, 0.755], [1.5, 0.85], [2.4, 0.94], [3.7, 1]], bas: [[0, 0.42], [0.04, 0.375], [0.13, 0.33], [0.35, 0.28], [1.03, 0.205], [2.35, 0.14], [4.5, 0.06], [7.5, 0]], l: [[0, 0.65], [0.13, 0.75], [0.35, 0.82], [1, 0.9], [2, 0.97], [3.5, 1]] },
    ar: { haut: [[0, 0.34], [0.15, 0.42], [0.7, 0.55], [1, 0.6], [2.2, 0.78], [3.25, 0.9], [5.5, 1]], bas: [[0, 0.33], [0.2, 0.31], [0.75, 0.235], [1.6, 0.165], [3.35, 0.06], [5.2, 0.01], [6, 0]], l: [[0, 0.62], [0.3, 0.75], [1, 0.87], [2.2, 0.95], [3.5, 1]] },
  },
  // A380 : deux bouts ovales posés sur le flanc bas du fuselage ; distances en mètres pour une demi-largeur de 3,95 m (kav et kar : 0.5266)
  a380: {
    dome: [0.34, 0.36, 4.2, 4.6, 1], av: { haut: [[0, 0.494], [0.03, 0.54], [0.12, 0.59], [0.3, 0.65], [0.55, 0.708], [1.11, 0.803], [1.68, 0.861], [2.83, 0.916], [3.98, 0.951], [6, 1]], bas: [[0, 0.494], [0.03, 0.46], [0.15, 0.428], [0.35, 0.375], [0.63, 0.329], [1.23, 0.277], [1.82, 0.24], [2.76, 0.194], [3.5, 0.165], [6.2, 0.098], [8.7, 0.05], [11.9, 0.014], [14.2, 0]], l: [[0, 0.82], [1, 0.92], [2, 0.97], [4, 1]] },
    ar: { haut: [[0, 0.465], [0.02, 0.49], [0.07, 0.514], [0.32, 0.564], [0.81, 0.639], [1.41, 0.708], [2.61, 0.806], [3.79, 0.873], [4.97, 0.928], [7.33, 1]], bas: [[0, 0.465], [0.02, 0.44], [0.09, 0.41], [0.34, 0.353], [0.75, 0.275], [1.18, 0.234], [1.84, 0.2], [2.95, 0.113], [6.5, 0.04], [9, 0.022], [12, 0]], l: [[0, 0.82], [1, 0.9], [2.6, 0.96], [5, 1]] },
  },
  // Boeing 777 : l'avant monte en courbe jusqu'au bord d'attaque, l'arrière finit en deux lobes ; distances en mètres pour une demi-largeur de 3,42 m (kav et kar : 0.6082)
  b777: {
    dome: [0.05, 0.05, 3, 1.3], av: { haut: [[0, 0.364], [0.02, 0.4], [0.08, 0.433], [0.16, 0.491], [0.35, 0.579], [0.74, 0.661], [1.12, 0.721], [1.56, 0.77], [1.92, 0.809], [2.83, 0.888], [3.72, 0.948], [4.5, 0.991], [5.2, 1]], bas: [[0, 0.364], [0.03, 0.335], [0.2, 0.282], [0.45, 0.203], [0.69, 0.155], [1.03, 0.115], [1.36, 0.085], [1.81, 0.067], [2.42, 0.036], [3.52, 0.02], [5.7, 0]], l: [[0, 0.65], [0.16, 0.76], [0.35, 0.81], [0.74, 0.86], [1.2, 0.905], [1.92, 0.945], [3.2, 0.98], [5, 1]] },
    ar: { haut: [[0, 0.227], [0.02, 0.25], [0.11, 0.3], [0.25, 0.339], [0.59, 0.433], [0.87, 0.5], [1.22, 0.567], [1.62, 0.63], [2.1, 0.712], [3, 0.82], [4.5, 0.93], [6.5, 1]], bas: [[0, 0.227], [0.02, 0.205], [0.15, 0.162], [0.41, 0.125], [0.74, 0.099], [1, 0.087], [1.25, 0.075], [2, 0.063], [3.5, 0.04], [6, 0.01], [8, 0]], l: [[0, 0.5], [0.11, 0.6], [0.25, 0.65], [0.59, 0.735], [0.87, 0.78], [1.22, 0.82], [1.62, 0.86], [2.1, 0.89], [3.5, 0.95], [5.5, 1]] },
  },
  // Boeing 747 : ovale devant, deux gros lobes derrière, dont le creux laisse voir le ventre ; distances en mètres pour une demi-largeur de 3,45 m (kav et kar : 0.6029)
  b747: {
    dome: [0.05, 0.08, 3.5, 2.6], av: { haut: [[0, 0.38], [0.25, 0.496], [0.57, 0.561], [1.08, 0.629], [1.78, 0.709], [2.45, 0.777], [2.95, 0.825], [3.4, 0.89], [4, 0.961], [4.6, 0.994], [5.2, 1]], bas: [[0, 0.38], [0.1, 0.291], [0.33, 0.237], [0.83, 0.184], [1.5, 0.139], [2.4, 0.101], [3.2, 0.077], [4.2, 0.056], [5.6, 0.039], [7.7, 0.021], [10, 0]], l: [[0, 0.62], [0.25, 0.75], [0.57, 0.81], [1.08, 0.86], [1.78, 0.905], [2.95, 0.95], [4, 0.985], [5, 1]] },
    ar: { haut: [[0, 0.226], [0.1, 0.303], [0.29, 0.389], [0.58, 0.466], [1.08, 0.549], [1.72, 0.62], [2.24, 0.671], [3.06, 0.757], [3.62, 0.825], [4.35, 0.911], [5.2, 0.976], [6, 1]], bas: [[0, 0.226], [0.05, 0.19], [0.3, 0.154], [0.6, 0.134], [1.2, 0.11], [2.2, 0.086], [3.5, 0.053], [4.75, 0.027], [7, 0.006], [8, 0]], l: [[0, 0.72], [0.1, 0.78], [0.33, 0.83], [1.04, 0.89], [2.6, 0.925], [4.6, 0.945], [6.2, 0.985], [7, 1]], lobe: [[0, 0.08], [1, 0.07], [2.25, 0.03], [3.4, 0.01], [4.5, 0]] },
  },
  // Boeing 787 : ovale devant et derrière, bords nets ; distances en mètres pour une demi-largeur de 3,12 m (kav et kar : 0.6667)
  b787: {
    dome: [0.04, 0.05, 2.5, 1.8], av: { haut: [[0, 0.262], [0.05, 0.354], [0.1, 0.415], [0.3, 0.492], [0.6, 0.585], [0.86, 0.645], [1.26, 0.735], [1.98, 0.834], [2.4, 0.9], [3.4, 0.965], [4.5, 1]], bas: [[0, 0.262], [0.08, 0.2], [0.3, 0.154], [0.5, 0.114], [0.99, 0.077], [1.6, 0.066], [3, 0.04], [6, 0]], l: [[0, 0.62], [0.2, 0.74], [0.5, 0.82], [0.9, 0.87], [1.5, 0.915], [2.5, 0.95], [4, 0.985], [5.5, 1]] },
    ar: { haut: [[0, 0.246], [0.05, 0.308], [0.2, 0.385], [0.35, 0.43], [0.6, 0.538], [1, 0.63], [1.35, 0.69], [1.7, 0.738], [2.2, 0.815], [3, 0.877], [4.5, 0.954], [6.5, 1]], bas: [[0, 0.246], [0.05, 0.185], [0.2, 0.138], [0.5, 0.1], [1, 0.077], [2, 0.062], [4, 0.032], [7, 0]], l: [[0, 0.5], [0.15, 0.62], [0.4, 0.71], [0.8, 0.79], [1.3, 0.85], [2, 0.9], [3.5, 0.955], [5.5, 1]] },
  },
  // Boeing 757 : avant arrondi qui remonte vers l'aile, arrière en demi-lune ; distances en mètres pour une demi-largeur de 2 m (kav et kar : 1.04)
  b757: {
    dome: [0.03, 0.05, 2.6, 2], av: { haut: [[0, 0.449], [0.05, 0.528], [0.21, 0.631], [0.54, 0.729], [0.98, 0.818], [1.42, 0.893], [1.95, 0.958], [2.4, 0.99], [3, 1]], bas: [[0, 0.449], [0.09, 0.36], [0.43, 0.243], [0.66, 0.205], [1.2, 0.19], [1.64, 0.168], [2.9, 0.112], [3.9, 0.065], [4.9, 0.026], [5.5, 0.014], [7, 0]], l: [[0, 0.66], [0.1, 0.76], [0.3, 0.84], [0.7, 0.9], [1.4, 0.94], [2.5, 0.97], [4, 1]] },
    ar: { haut: [[0, 0.369], [0.03, 0.416], [0.19, 0.481], [0.5, 0.547], [1.2, 0.65], [1.9, 0.748], [2.61, 0.846], [2.84, 0.907], [3.21, 0.967], [3.57, 1]], bas: [[0, 0.369], [0.01, 0.35], [0.16, 0.276], [0.5, 0.21], [0.91, 0.168], [1.27, 0.126], [1.65, 0.089], [2.65, 0.037], [3.7, 0.023], [4.75, 0]], l: [[0, 0.62], [0.05, 0.7], [0.2, 0.77], [0.5, 0.83], [1.2, 0.9], [2.2, 0.95], [3.5, 0.985], [5, 1]] },
  },
  // Boeing 767 : même famille que le 757, lobes plus ronds à l'avant et à l'arrière ; distances en mètres (kav et kar : 1)
  b767: {
    dome: [0.03, 0.05, 2.6, 2], av: { haut: [[0, 0.5], [0.04, 0.58], [0.12, 0.641], [0.57, 0.778], [1.3, 0.893], [2.2, 0.974], [3, 1]], bas: [[0, 0.5], [0.06, 0.444], [0.38, 0.346], [0.75, 0.137], [1.2, 0.09], [1.7, 0.06], [2.9, 0.03], [4.5, 0.01], [6, 0]], l: [[0, 0.82], [0.1, 0.87], [0.4, 0.92], [1, 0.96], [2, 0.985], [3.5, 1]] },
    ar: { haut: [[0, 0.342], [0.04, 0.42], [0.15, 0.491], [0.41, 0.641], [0.83, 0.773], [1.23, 0.86], [1.9, 0.96], [2.45, 1]], bas: [[0, 0.342], [0.03, 0.27], [0.15, 0.18], [0.41, 0.11], [1, 0.06], [2, 0.02], [3, 0]], l: [[0, 0.7], [0.05, 0.75], [0.2, 0.82], [0.5, 0.88], [1.2, 0.94], [2.2, 0.975], [3.5, 1]] },
  },
  // Embraer E-Jet : bouts francs et ronds, comme une demi-lune vue de côté ; distances en mètres pour une demi-largeur de 1,66 m (kav et kar : 1.253)
  ejet: {
    dome: [0.03, 0.05, 2.2, 1.6], av: { haut: [[0, 0.46], [0.05, 0.5], [0.12, 0.54], [0.3, 0.61], [0.62, 0.72], [1.29, 0.88], [2.07, 0.96], [3, 1]], bas: [[0, 0.46], [0.08, 0.38], [0.3, 0.29], [0.6, 0.235], [1.2, 0.17], [2.5, 0.08], [4, 0.02], [5, 0]], l: [[0, 0.76], [0.1, 0.82], [0.4, 0.88], [1, 0.93], [2, 0.97], [3.5, 1]] },
    ar: { haut: [[0, 0.41], [0.04, 0.46], [0.12, 0.55], [0.24, 0.645], [0.55, 0.77], [1.05, 0.877], [2.1, 0.955], [3.25, 1]], bas: [[0, 0.41], [0.04, 0.35], [0.15, 0.29], [0.39, 0.23], [0.8, 0.2], [1.3, 0.16], [2.2, 0.08], [3.3, 0.02], [4.5, 0]], l: [[0, 0.74], [0.1, 0.8], [0.3, 0.86], [1, 0.93], [2.2, 0.97], [3.5, 1]], lobe: [[0, 0.05], [0.6, 0.05], [1.3, 0.03], [2.4, 0]] },
  },
  // Embraer 145 : long ventre bombé sous un fuselage étroit ; distances en mètres pour une demi-largeur de 1,17 m (kav et kar : 1.778)
  erj: {
    dome: [0.02, 0.02, 2.4, 1.6], av: { haut: [[0, 0.5], [0.05, 0.57], [0.12, 0.65], [0.45, 0.79], [0.96, 0.88], [1.72, 0.956], [2.5, 0.985], [3.5, 1]], bas: [[0, 0.45], [0.05, 0.4], [0.9, 0.3], [1.5, 0.21], [2.1, 0.13], [3.4, 0.03], [5, 0]], l: [[0, 0.88], [0.5, 0.94], [1.5, 0.98], [3, 1]] },
    ar: { haut: [[0, 0.4], [0.05, 0.45], [0.39, 0.577], [1.23, 0.766], [1.92, 0.84], [3.5, 0.93], [5, 1]], bas: [[0, 0.4], [0.05, 0.385], [0.9, 0.3], [2.1, 0.2], [3.3, 0.09], [4.6, 0]], l: [[0, 0.88], [0.5, 0.94], [1.5, 0.98], [3, 1]] },
  },
  // MD-80 : grosse bosse autour du bord d'attaque, puis un long carénage plus bas ; distances en mètres pour une demi-largeur de 1,84 m (kav et kar : 1.13)
  md80: {
    dome: [0.03, 0.02, 0.7, 1.6], av: { haut: [[0, 0.53], [0.1, 0.68], [0.28, 0.82], [0.55, 0.93], [0.93, 1], [1.5, 1], [2, 0.97], [3, 0.875], [4.5, 0.85], [6.5, 0.845]], bas: [[0, 0.5], [0.1, 0.38], [0.3, 0.25], [0.8, 0.14], [1.5, 0.1], [3.3, 0.066], [5.4, 0.012], [6.5, 0]], l: [[0, 0.88], [0.3, 0.95], [0.8, 1], [1.6, 1], [2.6, 0.955], [4, 0.935]] },
    ar: { haut: [[0, 0.45], [0.1, 0.5], [0.4, 0.58], [0.7, 0.62], [1.2, 0.72], [1.7, 0.8], [2.2, 0.845], [3.5, 0.86], [4.5, 1]], bas: [[0, 0.43], [0.1, 0.35], [0.4, 0.25], [1, 0.14], [1.7, 0.09], [2.7, 0.04], [3.9, 0]], l: [[0, 0.84], [0.7, 0.9], [1.75, 0.925], [3, 0.935], [4.5, 1]] },
  },
  // Bombardier CRJ : avant arrondi, arrière en fer de lance ; distances en mètres pour une demi-largeur de 1,42 m (kav et kar : 1.465)
  crj: {
    dome: [0.02, 0.02, 2.4, 1.6], av: { haut: [[0, 0.6], [0.05, 0.69], [0.2, 0.78], [0.5, 0.86], [0.9, 0.92], [1.5, 0.965], [2.2, 1]], bas: [[0, 0.6], [0.06, 0.5], [0.4, 0.37], [1.7, 0.26], [3.1, 0.11], [4.7, 0.03], [6.5, 0]], l: [[0, 0.88], [0.5, 0.94], [1.5, 0.98], [3, 1]] },
    ar: { haut: [[0, 0.57], [0.3, 0.63], [0.7, 0.72], [1.75, 0.86], [2.85, 0.955], [4, 0.98], [5.5, 1]], bas: [[0, 0.57], [0.12, 0.48], [0.55, 0.37], [1.4, 0.24], [2.1, 0.15], [2.9, 0.06], [4, 0]], l: [[0, 0.86], [0.7, 0.92], [1.75, 0.97], [3, 1]] },
  },
  // Bombardier Global 7500 : avant arrondi et haut, arrière en fer de lance sous les réacteurs ; distances en mètres pour une demi-largeur de 1,62 m (kav et kar : 1.284)
  global: {
    dome: [0.02, 0.04, 3.9, 2.4], av: { haut: [[0, 0.52], [0.05, 0.6], [0.15, 0.643], [0.34, 0.69], [0.54, 0.745], [0.73, 0.788], [0.92, 0.83], [1.11, 0.867], [1.3, 0.897], [1.49, 0.921], [1.87, 0.963], [2.26, 0.982], [3, 1]], bas: [[0, 0.46], [0.05, 0.41], [0.15, 0.376], [0.34, 0.315], [0.54, 0.273], [0.92, 0.206], [1.3, 0.145], [1.68, 0.097], [2.06, 0.067], [2.6, 0.035], [3.4, 0]], l: [[0, 0.8], [0.3, 0.88], [0.8, 0.94], [1.6, 0.98], [3, 1]] },
    ar: { haut: [[0, 0.515], [0.03, 0.56], [0.18, 0.61], [0.5, 0.67], [1, 0.742], [1.6, 0.82], [2.1, 0.876], [2.5, 0.915], [2.9, 0.945], [3.4, 0.976], [4.1, 1]], bas: [[0, 0.515], [0.04, 0.46], [0.2, 0.43], [0.7, 0.37], [0.93, 0.321], [1.15, 0.273], [1.37, 0.23], [1.6, 0.194], [1.82, 0.164], [2.04, 0.133], [2.26, 0.109], [2.5, 0.091], [2.93, 0.055], [3.38, 0.03], [4.05, 0.012], [5, 0]], l: [[0, 0.72], [0.4, 0.8], [1.2, 0.9], [2.5, 0.97], [4, 1]] },
  },
  // Gulfstream G650 : longue bosse sous le ventre, qui remonte en courbe jusqu'au bord d'attaque ; distances en mètres pour une demi-largeur de 1,68 m (kav et kar : 1.238)
  gulf: {
    dome: [0.02, 0.04, 3.4, 2.6], av: { haut: [[0, 0.41], [0.49, 0.559], [0.82, 0.718], [1.25, 0.882], [2.12, 0.947], [3.43, 0.982], [4.5, 1]], bas: [[0, 0.4], [1.17, 0.353], [1.71, 0.306], [2.35, 0.241], [3.26, 0.141], [4.18, 0.065], [5.09, 0.01], [5.6, 0]], l: [[0, 0.6], [0.5, 0.72], [1, 0.81], [2, 0.9], [3.5, 0.97], [5, 1]] },
    ar: { haut: [[0, 0.36], [0.5, 0.46], [1.2, 0.6], [2.5, 0.82], [4, 1]], bas: [[0, 0.33], [0.49, 0.282], [1.4, 0.176], [2.36, 0.085], [3, 0.043], [4.3, 0.015], [5.6, 0]], l: [[0, 0.5], [0.6, 0.65], [1.5, 0.82], [2.6, 0.93], [4, 1]] },
  },
  // Boeing : l'avant et l'arrière se fondent dans le fuselage, en pointe
  boeing: {
    av: { haut: [[0, 0.16], [0.3, 0.26], [0.8, 0.4], [1.6, 0.6], [2.6, 0.8], [3.8, 0.94], [5, 1]], bas: [[0, 0.13], [0.3, 0.1], [0.8, 0.065], [1.6, 0.025], [2.6, 0]], l: [[0, 0.3], [0.3, 0.52], [0.8, 0.72], [1.6, 0.89], [2.6, 0.97], [3.8, 1]] },
    ar: { haut: [[0, 0.18], [0.3, 0.27], [1, 0.4], [2, 0.55], [3.2, 0.72], [4.8, 0.9], [6.5, 1]], bas: [[0, 0.15], [0.3, 0.12], [1, 0.075], [2, 0.035], [3.2, 0.01], [4.4, 0]], l: [[0, 0.3], [0.3, 0.5], [1, 0.72], [2, 0.87], [3.2, 0.96], [4.8, 1]] },
  },
};
function carenage(f, C) {
  const F = CARENAGES[C.forme || 'airbus'], k = C.l / 2.08, H = C.haut - C.bas, e = 2 / (C.e ?? 2.6), kv = k * (C.kav ?? 1), kr = k * (C.kar ?? 1);
  const c = {}; for (const b of ['av', 'ar']) for (const q of ['haut', 'bas', 'l']) c[b + q] = courbe(F[b][q]);
  const demi = (y, s) => f.point(s, f.angleDe(s, y))[0], lobe = { av: courbe(F.av.lobe || [[0, 0], [1, 0]]), ar: courbe(F.ar.lobe || [[0, 0], [1, 0]]) };
  const section = (s) => {
    const a = (s - C.de) / kv, b = (C.a - s) / kr, haut = C.bas + H * Math.min(c.avhaut(a), c.arhaut(b)), bas = C.bas + H * Math.max(c.avbas(a), c.arbas(b)), l = C.l * Math.min(c.avl(a), c.arl(b));
    const xh = Math.min(demi(haut, s) - 0.012, C.l), ys = lerp(bas, haut, C.flanc ?? 0.5); return { l, haut, ys, bas, xh, creux: H * Math.max(lobe.av(a), lobe.ar(b)) };
  };
  const contour = (s) => {
    const q = section(s), P = []; for (let i = 0; i <= 6; i++) { const t = i / 6; P.push([q.xh + (q.l - q.xh) * (1 - (1 - t) ** 1.9), lerp(q.haut, q.ys, t), s]); }
    for (let i = 1; i <= 14; i++) { const a = (i / 14) * (Math.PI / 2), co = Math.max(0, Math.cos(a)), si = Math.sin(a), r = (co ** (2 / e) + si ** (2 / e)) ** (-e / 2), x = q.l * r * co, v = x / (0.62 * q.l); P.push([x, q.ys - (q.ys - q.bas) * r * si + (v < 1 ? q.creux * (1 - v * v) ** 2 : 0), s]); } // les deux lobes : le milieu remonte
    // Bouts « dome » : le carénage épouse d'abord le fuselage, à peine plus épais, puis prend peu à peu sa forme pleine
    if (F.dome) {
      const da = (s - C.de) / kv, db = (C.a - s) / kr, [ga, gb, la, lb, rond] = F.dome, mele = Math.min(lisser(da / la), lisser(db / lb)), g = Math.min(ga * (rond ? Math.sqrt(borne(da / la, 0, 1)) : lisser(da / la)) + 0.004, gb * Math.sqrt(borne(db / lb, 0, 1)) + 0.004), h = f.angleDe(s, q.haut), bf = f.point(s, Math.PI)[1], sous = q.bas < bf + 0.004, k = sous ? Math.PI : f.angleDe(s, q.bas), n = P.length - 1;
      if (mele < 1) for (let i = 0; i <= n; i++) { const t = i / n, A = lerp(h, k, t), p = f.point(s, A), m = f.normale(s, A), w = i === 0 ? -0.012 : g * (sous ? Math.min(1, 6 * t) ** 0.6 : Math.sin(Math.PI * borne(t, 0, 1)) ** 0.6 - (i === n ? 0.012 / g : 0)); P[i] = [lerp(p[0] + m[0] * w, P[i][0], mele), lerp(p[1] + m[1] * w, P[i][1], mele), s]; }
    }
    P[P.length - 1][0] = 0; return [...P, ...P.slice(0, -1).reverse().map(([x, y, v]) => [-x, y, v])];
  };
  const S = [C.a], L = C.a - C.de; for (const t of [0, 0.02, 0.05, 0.11, 0.21, 0.34, 0.47, 0.68, 0.93, 1.2, 1.5, 2, 2.6, 3.2, 3.8]) if (t * kv < L * 0.6) S.push(C.de + t * kv);
  for (const t of [0.015, 0.04, 0.09, 0.16, 0.28, 0.43, 0.6, 0.85, 1.15, 1.5, 1.83, 2.35, 2.9, 3.6, 4.4, 5.2, 6]) if (t * kr < L * 0.6) S.push(C.a - t * kr);
  S.sort((a, b) => a - b); const T = []; for (const s of S) { if (T.length && s - T[T.length - 1] < 0.006) continue; while (T.length && s - T[T.length - 1] > 0.95) T.push(T[T.length - 1] + 0.75); T.push(s); }
  // Demi-largeur à la hauteur y (0 si le carénage n'y est pas) : sert aux raccords avec l'aile
  const largeur = (y, s) => { if (s < C.de || s > C.a) return 0; const P = contour(s); if (y > P[0][1]) return 0; for (let i = 0; P[i + 1] && P[i][0] >= 0; i++) if (P[i][1] >= y && P[i + 1][1] <= y) return Math.max(0, lerp(P[i][0], P[i + 1][0], P[i][1] === P[i + 1][1] ? 0 : (P[i][1] - y) / (P[i][1] - P[i + 1][1]))); return 0; };
  // Hauteur du dessous à la distance x de l'axe
  const dessous = (x, s) => { const q = section(borne(s, C.de, C.a)), u = borne(Math.abs(x) / q.l, 0, 1), v = u / 0.62; return q.ys - (q.ys - q.bas) * Math.max(0, 1 - u ** (2 / e)) ** (e / 2) + (v < 1 ? q.creux * (1 - v * v) ** 2 : 0); };
  return { R: T.map(contour), largeur, section, dessous };
}

// ---------------------------------------------------------------------
// Avion « classique » : fuselage, ailes, empennage, moteurs. Tout est en mètres.
// ---------------------------------------------------------------------
// Les avions de ligne sont décrits par des mesures relevées sur leurs plans et sur des photos :
//   fuselage.coupes = [[s, haut, bas, demi-largeur], …] ; aile.plan = [[x, bord d'attaque, bord de fuite, épaisseur, vrillage], …]
//   derive.plan et empennage.plan : même principe. vitres = coins [s, hauteur].
// hublots et portes ne sont pas des pièces : leurs positions sont notées dans le fichier, la page les peint.
// Coque faite de sections [s, haut, bas, demi-largeur, arrondi (2 = ovale, plus = carré)], reliées en douceur
function anneaux(mat, secs, x, { n = 40, pas = 5, rep, avant } = {}) {
  const L = lisse(secs.map(([s, h, b, l, e = 2.4]) => ({ s, l, h: (h - b) / 2, y: (h + b) / 2, e })), pas), g = new Maille();
  const R = L.map((q) => Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU, sa = Math.sin(a), ca = Math.cos(a), k = 2 / q.e; return [x + Math.sign(sa) * Math.abs(sa) ** k * q.l, q.y + Math.sign(ca) * Math.abs(ca) ** k * q.h, q.s]; }));
  const cy = L[Math.floor(L.length / 2)].y;
  nappe(g, mat, R, { boucle: true, vers: (p) => [p[0] - x, p[1] - cy, 0], rep }); bouche(g, mat, R[R.length - 1], 1, { rep }); if (avant !== null) bouche(g, avant || mat, R[0], -1, avant ? {} : { rep });
  return g;
}
// Hélice d'avion de ligne : pales vrillées et recourbées, bouts de couleur, cône pointu devant
// pales : [[r / R, corde / R, avance du milieu de la pale / R, calage en degrés, épaisseur / corde], …] ; casserole : [[distance derrière la pointe, rayon], …], zero = distance de la pointe au plan des pales
function heliceLigne({ d, pales = 6, forme = PALE, casserole, zero, couleur = '#17181a', cone = '#17181a', bout = [0.88, '#d8a02c'], calage = 0 }) {
  const m = new Maille(), R = d / 2, noir = teinte(couleur), clair = teinte(bout[1]), tc = teinte(cone), n = 28;
  const g = courbe(casserole), smax = casserole[casserole.length - 1][0], C = Array.from({ length: 15 }, (_, i) => { const s = smax * (i / 14) ** 1.7; return Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU, r = Math.max(0.001, g(s)); return [Math.sin(a) * r, Math.cos(a) * r, s - zero]; }); });
  nappe(m, 'pale', C, { boucle: true, vers: (p) => [p[0], p[1], -0.3], col: tc }); bouche(m, 'pale', C[14], 1, { col: tc });
  const cl = [1, 2, 3, 4].map((k) => courbe(forme.map((q) => [q[0], q[k]]))), r0 = forme[0][0], P = 11, X = Array.from({ length: P }, (_, i) => (1 - Math.cos((i / (P - 1)) * Math.PI)) / 2);
  const rs = [...new Set([...Array.from({ length: 15 }, (_, i) => lerp(r0, 1, i / 14)), bout[0], bout[0] + 0.002])].sort((a, b) => a - b);
  for (let i = 0; i < pales; i++) {
    const a = (i / pales) * TAU, ca = Math.cos(a), sa = Math.sin(a), S = rs.map((r) => {
      const c = cl[0](r) * R, w = cl[1](r) * R, t = (cl[2](r) + calage) * RAD, e = cl[3](r) * c, pt = (u, v) => { const q = w + (0.5 - u) * c * Math.cos(t), z = (0.5 - u) * c * Math.sin(t) + v * Math.cos(t), y = q - v * Math.sin(t); return [r * R * sa - y * ca, r * R * ca + y * sa, -z]; };
      const ep = (u) => e * 0.5 * Math.sqrt(Math.max(0, 1 - Math.abs(2 * u - 0.7) ** 2.2 / (u < 0.35 ? 0.456 : 1.79))); return [...X.map((u) => pt(u, ep(u) + 0.35 * e * Math.sin(Math.PI * u))), ...X.slice(1, -1).reverse().map((u) => pt(u, -ep(u) * 0.7 + 0.35 * e * Math.sin(Math.PI * u)))];
    });
    const g2 = new Maille(); nappe(g2, 'pale', S, { boucle: true, style: (k) => ({ mat: 'pale', col: rs[k] >= bout[0] ? clair : noir }) }); bouche(g2, 'pale', S[S.length - 1], 1, { col: clair }); m.ajoute(g2);
  }
  const D = 40; for (let j = 0; j < D; j++) { const a = (j / D) * TAU, b = ((j + 1) / D) * TAU; m.tri('disque', [0, 0, 0], [Math.sin(a) * R, Math.cos(a) * R, 0], [Math.sin(b) * R, Math.cos(b) * R, 0]); }
  return m;
}
const PALE = [[0.12, 0.085, 0, 66, 0.95], [0.2, 0.1, 0.004, 62, 0.5], [0.33, 0.145, 0.014, 56, 0.2], [0.5, 0.172, 0.022, 49, 0.11], [0.68, 0.168, 0.012, 43, 0.075], [0.82, 0.145, -0.022, 38, 0.06], [0.92, 0.112, -0.066, 35, 0.055], [0.98, 0.07, -0.103, 33, 0.055], [1, 0.03, -0.12, 33, 0.055]];
export function avion(o) {
  const m = new Maille(), pieces = [], grand = o.ref.env > 45, blanc = '#eceeef';
  const f = fuselage({ pas: grand ? 1.1 : 0.75, ...(o.fuselage.coupes && o.vitres ? { ...o.fuselage, vitres: o.vitres, plan: o.vitresPlates, bordPlat: o.masque ? 0.15 : (o.cadre ?? 0.032) + 0.03, creuxBord: o.masque ? 0.07 : (o.cadre ?? 0.032) + 0.008 } : o.fuselage) });
  m.ajoute(f.maille);
  if (o.vitres && o.fuselage.coupes) vitres(m, f, { cadre: o.cadre, joint: o.joint, essuie: o.essuie, masque: o.masque, ronds: o.ronds, lisere: o.lisere });
  else if (o.vitres !== false) parebrise(m, f, o.fuselage.nez, o.vitres || VITRES);

  // --- Aile : sections jusqu'au bout, puis le bout d'aile
  const A = o.aile, E = A.plan ? A.plan[A.plan.length - 1][0] : 1, mAile = A.mat || 'aile', haute = A.y > 0.3, bec = A.bec ?? (mAile === 'aile' && !haute && o.fuselage.coupes ? 0.042 : 0);
  let brut = A.plan ? A.plan.map(([x, a, b, e = 0.11, v = 0]) => ({ x, s: a, c: b - a, e, v })) : A.sections;
  if (A.coupe) { // aile arrêtée avant son bout : une ailette mesurée point par point prend la suite
    const i = brut.findIndex((q) => q.x >= A.coupe), a = brut[i - 1], b = brut[i], k = (A.coupe - a.x) / (b.x - a.x), q = {}; for (const c of ['x', 's', 'c', 'e', 'v']) q[c] = lerp(a[c] ?? 0, b[c] ?? 0, k); brut = [...brut.slice(0, i), q];
  }
  const die = A.diedre ?? 5, fl = A.flexion || 0, [bas0, larg0] = A.racineBasse || [0, 1], hauteur = (x) => A.y + x * Math.tan(die * RAD) + fl * (x / E) ** 2 - bas0 * borne(1 - (x - brut[0].x) / larg0, 0, 1) ** 2, // racineBasse [m, largeur] : le bord d'attaque plonge près du fuselage (A380)
    pente = (x) => die + (fl ? Math.atan((2 * fl * x) / (E * E)) / RAD : 0);
  const sec = brut.map((q) => { const r = { e: 0.11, d: pente(q.x), ...q }; return { ...r, y: q.y ?? hauteur(q.x) }; }), bout = sec[sec.length - 1];
  const fines = serre(sec, grand ? 1.3 : 0.85, (q) => (fl ? { ...q, y: hauteur(q.x), d: pente(q.x) } : q));
  const racine = { ...fines[0], x: fines[0].x * 0.5, y: hauteur(fines[0].x * 0.5), s: fines[0].s - fines[0].x * 0.5 * (A.emp ?? 0.35), c: fines[0].c + fines[0].x * 0.5 * (A.emp ?? 0.35) };
  // Tôle sombre qui comble les becs au-dessus de chaque mât : { x du moteur, demi-largeur }
  const combles = A.comble === 0 ? [] : (o.reacteurs || []).map((e) => [e.x, A.comble ?? 0.17 * e.d]), pres = (x) => combles.some(([c, l]) => Math.abs(x - c) < l);
  for (const [c, l] of combles) for (const x of [c - l, c + l]) { if (fines.some((q) => Math.abs(q.x - x) < 0.03) || x < fines[0].x || x > bout.x) continue; const i = fines.findIndex((q) => q.x > x), a = fines[i - 1], b = fines[i], k = (x - a.x) / (b.x - a.x), q = {}; for (const c2 of ['x', 'y', 's', 'c', 'e', 'v', 'd']) q[c2] = lerp(a[c2] ?? 0, b[c2] ?? 0, k); fines.splice(i, 0, q); }
  const S0 = [racine, ...fines], noirci = teinte('#6b7077');
  const demi = new Maille(); voile(demi, mAile, S0, { cambre: A.cambre, bec, becMat: A.becMat, fin: !A.ailette && !A.bout, teintes: (i, u) => (u < 0.13 && pres((S0[i].x + S0[Math.min(S0.length - 1, i + 1)].x) / 2) ? { col: noirci } : null) });
  const T0 = A.ailette && (A.ailette.points ? suite(bout, A.ailette.points) : ailette(bout, { n: 14, ...A.ailette }));
  if (A.ailette) voile(demi, A.ailette.mat || 'ailette', [bout, ...T0], { cambre: 0.004, bec: bec && A.ailette.bec !== 0 ? bec : 0 });
  if (Array.isArray(A.ailette?.bas)) voile(demi, 'ailette', [{ ...bout, s: bout.s + bout.c * 0.12, c: bout.c * 0.76 }, ...suite(bout, A.ailette.bas)], { cambre: 0, bec: A.ailette.bec !== 0 ? bec : 0 }); // ailette du bas, mesurée point par point
  else if (A.ailette?.bas) { // deuxième ailette, vers le bas (737 MAX, 737 « scimitar »)
    const b = { ...bout, s: bout.s + bout.c * 0.3, c: bout.c * 0.62 }, h = A.ailette.bas;
    voile(demi, 'ailette', [b, { ...b, x: b.x + 0.16, y: b.y - 0.03, s: b.s + 0.16, c: b.c * 0.92, d: -16, e: 0.085 }, { ...b, x: b.x + 0.3, y: b.y - 0.13, s: b.s + 0.34, c: b.c * 0.8, d: -44, e: 0.08 }, { ...b, x: b.x + 0.3 + h * 0.5, y: b.y - 0.13 - h, s: b.s + 0.4 + h * 1.02, c: b.c * 0.26, d: -63, e: 0.07 }], { cambre: 0 });
  }
  const bouts = (A.bout || []).map((q) => ({ e: 0.09, d: bout.d, ...q, y: q.y ?? bout.y + q.dy }));
  const SB = A.bout ? serre([bout, ...bouts], 0.4) : [];
  if (A.bout) voile(demi, A.matBout || mAile, SB, { cambre: 0.006, bec: A.matBout ? 0 : bec, teintes: A.peint ? (i) => (SB[i].x >= A.peint - 1e-6 ? { mat: 'ailette' } : null) : undefined }); // peint : le bout prend la couleur des ailettes à partir de cette distance
  if (A.plaque) { // petite plaque en flèche au bout de l'aile (A320, A310, A380)
    const [h, b2, c] = A.plaque, s0 = bout.s + bout.c * 0.12, p = new Maille();
    if (Array.isArray(h)) voile(p, 'ailette', serre(A.plaque.map(([dy, a, b]) => ({ y: bout.y + dy, s: a, c: b - a, e: Math.min(0.08, 0.1 / (b - a)) })), 0.2, undefined, 'y'), { dressee: true, debut: true }); // plaque mesurée : [[hauteur depuis le bout de l'aile, bord d'attaque, bord de fuite], …]
    else voile(p, 'ailette', serre([{ y: bout.y - b2, s: s0 + c * 0.72, c: c * 0.26, e: 0.05 }, { y: bout.y - b2 * 0.12, s: s0 + c * 0.05, c: c * 0.95, e: 0.05 }, { y: bout.y + h * 0.1, s: s0 + c * 0.05, c: c * 0.95, e: 0.05 }, { y: bout.y + h, s: s0 + c * 0.75, c: c * 0.27, e: 0.05 }], 0.25, undefined, 'y'), { dressee: true, debut: true });
    demi.ajoute(p, ([x, y, z]) => [x + bout.x + 0.03, y, z]);
  }
  m.symetrique(demi);
  // Aile en un point : bord d'attaque, corde, hauteur ; dessus et dessous en (x, s)
  const surAile = (x) => { let i = 0; while (i + 2 < fines.length && fines[i + 1].x < x) i++; const a = fines[i], b = fines[i + 1], k = (x - a.x) / (b.x - a.x); return { x, y: lerp(a.y, b.y, k), s: lerp(a.s, b.s, k), c: lerp(a.c, b.c, k), e: lerp(a.e, b.e, k), v: lerp(a.v || 0, b.v || 0, k), d: lerp(a.d || 0, b.d || 0, k) }; };
  const peauAile = (x, cote) => { const P = profil(surAile(x), { cambre: A.cambre }), n = CORDE.length, L = cote > 0 ? P.slice(0, n).reverse() : P.slice(n - 1), g = courbe(L.map((p, i) => [p[2] + i * 1e-7, p[1]])); return (s) => (s < L[0][2] - 0.02 || s > L[n - 1][2] + 0.02 ? undefined : g(s)); };

  // --- Carénage du ventre et raccords arrondis entre l'aile et le fuselage
  let C = null;
  if (A.carenage) {
    const q = A.carenage;
    if (q.de === undefined) m.ajoute(ellipsoide(q.mat || 'fuselage', [0, q.y, q.s], [q.l, q.h, q.long], { n: 32, p: 20 }));
    else {
      C = carenage(f, { haut: q.haut ?? q.y + 1.25 * q.h, bas: q.bas ?? q.y - q.h * 1.04, ...q }); nappe(m, q.mat || 'fuselage', C.R, { boucle: false, vers: (p) => [p[0], p[1] - (A.y + 0.6), 0], pli: 50 });
      for (const [s0, s1, y0, y1, k = 1, dy = 0, rampe = 0] of q.prises || []) { // prises d'air de la climatisation : ouvertures sombres sur le carénage ; k < 1 : hauteur à l'avant (prise en triangle, pointe devant), dy : le bord du haut descend vers l'arrière, rampe : part grise devant l'ouverture
        const P = (s, y) => [C.largeur(y, s) + 0.014, y - 0.01, s]; m.symetrique(nappe(new Maille(), 'sombre', Array.from({ length: 9 }, (_, i) => Array.from({ length: 6 }, (_, j) => P(lerp(s0, s1, i / 8), y1 - (dy * i) / 8 - (y1 - y0 - dy) * lerp(k, 1, i / 8) * (1 - j / 5)))), { vers: () => [1, -0.5, 0], style: rampe ? (i) => (i < 8 * rampe ? { mat: 'echappement', col: teinte('#8d9196') } : {}) : undefined }));
      }
      for (const [s0, s1, y0, y1, l] of q.ecopes || []) { // écope : petit conduit en relief sur le carénage, ouvert à l'avant : [début, fin, bas, haut, saillie]
        const g = new Maille(), yc = (y0 + y1) / 2, h = (y1 - y0) / 2, R = Array.from({ length: 13 }, (_, i) => { const t = i / 12, k = Math.sqrt(Math.max(0, 1 - t ** 3.2)), s = lerp(s0, s1, t); return Array.from({ length: 11 }, (_, j) => { const a = lerp(-90, 90, j / 10) * RAD, y = yc + Math.sin(a) * h * lerp(0.35, 1, k), d = Math.cos(a) ** 0.6 * l * k; return [C.largeur(y, s) + d + 0.002, y - d * 0.3, s]; }); });
        nappe(g, 'fuselage', R, { vers: () => [1, 0, 0], pli: 60 }); bouche(g, 'sombre', R[0].map(([x, y, s]) => [x - 0.012, y, s + 0.01]), -1); m.symetrique(g);
      }
    }
  }
  // Boeing 737 : les roues rentrent sous le ventre sans trappe. Deux trous ronds, et la roue qui les remplit en vol (la roue est plate, le trou suit la tôle)
  const rentrees = o.roues || (C && A.carenage.roues);
  if (rentrees) {
    const { x: xr, s: sr, r, trou = r * 1.16 } = rentrees, dessous = o.roues ? () => o.roues.y : C.dessous, plat = dessous(xr, sr), disque = (r0, r1, d, n = 36) => [r0, r1].map((q) => Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU, x = xr + Math.sin(a) * q, s = sr + Math.cos(a) * q; return [x, (d > 0.015 ? plat : dessous(x, s)) - d, s]; })), vers = () => [0, -1, 0], w = new Maille();
    m.symetrique(nappe(new Maille(), 'sombre', disque(0.02, trou, 0.012), { boucle: true, vers }));
    for (const [r0, r1, d, c] of [[0.6 * r, r, 0.02, '#26282a'], [0.06, 0.6 * r, 0.026, '#a9adb0'], [0.005, 0.07, 0.03, '#5d6266']]) nappe(w, 'detail', disque(r0, r1, d), { boucle: true, vers, col: teinte(c) });
    pieces.push({ nom: 'rentre', pos: [0, 0, 0], maille: w }, { nom: 'rentre', pos: [0, 0, 0], maille: w, miroir: true });
  }
  const flanc = (y, s) => { let x = 0; if (s > 0 && s < f.L) { const h = f.point(s, 0)[1], b = f.point(s, Math.PI)[1]; if (y < h && y > b) x = f.point(s, f.angleDe(s, y))[0]; } return Math.max(x, C ? C.largeur(y, s) : 0); };
  if (!haute && A.conge !== 0 && o.fuselage.coupes) {
    const w0 = A.conge ?? (grand ? 0.42 : 0.26), r0 = sec[0], s0 = r0.s + 0.012 * r0.c, s1 = r0.s + r0.c, ext = w0 * (A.congeFin ?? 3.2), R = [], n = grand ? 30 : 26, cache = new Map();
    const dessus = (x, s) => { const k = Math.round(x * 200); if (!cache.has(k)) cache.set(k, peauAile(k / 200, 1)); return cache.get(k)(s); };
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = lerp(s0, s1 + ext, t < 0.3 ? t * t / 0.6 + t * 0.5 : t), q = Math.min(s, s1 - 0.01), apres = borne((s - s1) / ext, 0, 1), w = w0 * lerp(0.5, 1.15, lisser((s - s0) / (s1 - s0))) * lisser((s - s0) / (0.16 * r0.c)) * (1 - apres) + 0.012;
      let y0 = dessus(r0.x, q) ?? r0.y; let x0 = flanc(y0 + 0.02, s); for (let k = 0; k < 3; k++) { y0 = dessus(Math.max(x0, r0.x * 0.6), q) ?? y0; x0 = flanc(y0 + 0.02, s); }
      const P1 = [x0 + w, (dessus(x0 + w, q) ?? y0) - 0.006, s], P2 = [flanc(y0 + w, s) - 0.008, y0 + w, s], P0 = [Math.max(x0, P2[0]) - 0.004, y0 - 0.004, s];
      R.push(Array.from({ length: 9 }, (_, j) => { const u = j / 8, a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; return [0, 1, 2].map((d) => a * P1[d] + b * P0[d] + c * P2[d]); }));
    }
    m.symetrique(nappe(new Maille(), 'fuselage', R, { vers: () => [1, 1, 0], pli: 60 }));
  }

  // --- Carénages des rails de volets, sous l'aile : [x, longueur, profondeur, dépassement derrière l'aile, largeur, bout coupé (part de la section), chute du bout (m)]
  for (const [x, l, h, dep, b, coupe = 0.05, chute = 0] of A.rails || []) {
    const w = surAile(x), L = l ?? Math.max(w.c * 0.78, grand ? 3.2 : 2.2), H = h ?? 0.095 * L, D = dep ?? 0.2 * L, B = b ?? H * 0.46, bf = w.s + w.c, d0 = bf + D - L, sous = peauAile(x, -1), yf = sous(bf - 0.03) ?? w.y;
    const yh = (s) => (s < bf - 0.05 ? sous(Math.max(s, w.s + 0.05)) ?? yf : lerp(yf, yf - 0.1 * D, (s - bf) / Math.max(0.1, D)));
    const k = courbe([[0, 0.02], [0.05, 0.2], [0.14, 0.45], [0.28, 0.75], [0.42, 0.95], [0.52, 1], [0.66, 0.93], [0.79, lerp(0.72, 0.8, coupe)], [0.9, lerp(0.41, 0.8, coupe)], [0.97, lerp(0.17, 0.95, coupe)], [1, coupe]]), R = [];
    for (let i = 0; i <= 22; i++) { const u = i / 22, s = d0 + u * L, q = k(u), y = yh(s) - chute * Math.max(0, (u - 0.45) / 0.55) ** 1.4, dessus = u * L > L - D ? 0.3 : 0.12; R.push(Array.from({ length: 16 }, (_, j) => { const a = (j / 16) * TAU, ca = Math.cos(a), sa = Math.sin(a); return [x + Math.sign(sa) * Math.abs(sa) ** 0.85 * B * Math.min(1, q * 1.12), y + (ca > 0 ? ca * H * dessus * q : ca * H * q), s]; })); }
    const g = nappe(new Maille(), 'carene', R, { boucle: true, vers: (p) => [p[0] - x, 0, 0] }); bouche(g, 'carene', R[22], 1); bouche(g, 'carene', R[0], -1); m.symetrique(g);
  }

  // Petites cloisons sous le bord d'attaque : [x, longueur, hauteur]
  for (const [x, l, h] of A.cloisons || []) { const w = surAile(x), g = new Maille(); voile(g, 'carene', [{ y: w.y + 0.02, s: w.s - 0.03, c: l, e: 0.05 }, { y: w.y - h * 0.6, s: w.s - 0.01, c: l * 0.85, e: 0.05 }, { y: w.y - h, s: w.s + l * 0.25, c: l * 0.4, e: 0.05 }], { dressee: true }); m.symetrique(new Maille().ajoute(g, ([a, b, c]) => [a + x, b, c])); }

  // --- Moteurs
  for (const e of o.reacteurs || []) {
    const w = surAile(e.x), q = { ...e, y: e.y ?? w.y - e.bas, s: e.s ?? w.s - e.avant, matiere: undefined };
    poseReacteur(m, pieces, { ...q, matiere: e.matiere }); m.symetrique(pylone({ ...q, mat: e.mat }, w, { mat: A.mat || 'carene' }));
  }
  for (const e of o.arriere || []) { // réacteurs à l'arrière du fuselage, tenus par un mât court
    const q = { type: 'mixte', face: !!o.immMoteur, ...e }; poseReacteur(m, pieces, q);
    const r = f.profil(e.s + e.l / 2).l, R = reglages(q), b = new Maille(), x1 = e.x - R.R * 0.93;
    const [ra, rb] = e.attache || []; // mât mesuré : [début, fin, hauteur, épaisseur] au fuselage, puis au moteur
    voile(b, 'fuselage', ra ? [[r * 0.7, 0], [lerp(r, x1, 0.45), 0.45], [e.x - R.R * (e.large || 1) * 0.8, 1]].map(([x, k]) => { const q = ra.map((v, i) => lerp(v, rb[i], k)); return { x, y: q[2], s: q[0], c: q[1] - q[0], e: q[3], d: 0 }; }) : [{ x: r * 0.7, y: e.y - 0.05, s: e.s + R.lc * 0.2, c: R.lc * 0.72, e: 0.13, d: 0 }, { x: lerp(r, x1, 0.45), y: e.y, s: e.s + R.lc * 0.23, c: R.lc * 0.66, e: 0.12, d: 0 }, { x: e.x - R.R * 0.8, y: e.y, s: e.s + R.lc * 0.27, c: R.lc * 0.58, e: 0.13, d: 0 }], { cambre: 0 }); m.symetrique(b);
  }
  // Grosses bosses du fuselage (logement du train de l'ATR, carénage d'une aile haute…) : [s, haut, bas, demi-largeur, arrondi]
  for (const q of o.coques || []) {
    m.ajoute(anneaux(q.mat || 'fuselage', q.secs, 0, { n: q.n || 56, pas: q.pas || 5 }));
    for (const [s0, s1, y0, y1, k = 1, ovale] of q.taches || []) { // ouvertures sombres de chaque côté : prise d'air (k < 1 : plus étroite devant) ou phare ovale
      const L = lisse(q.secs.map(([s, h, b, l, e = 2.4]) => ({ s, l, h: (h - b) / 2, y: (h + b) / 2, e })), 5), N = 12, R = Array.from({ length: N + 1 }, (_, i) => { const u = i / N, s = lerp(s0, s1, u), c = coupe(null, s, L), f = ovale ? Math.sqrt(Math.max(0.001, 1 - (2 * u - 1) ** 2)) : lerp(k, 1, u), ym = (y0 + y1) / 2 - (ovale ? ovale * (u - 0.5) : 0), d = ((y1 - y0) / 2) * f; return Array.from({ length: 7 }, (_, j) => { const y = ym + d * (j / 3 - 1), t = Math.min(0.9999, Math.abs((y - c.y) / c.h)); return [c.l * (1 - t ** c.e) ** (1 / c.e) + 0.012, y - 0.004, s]; }); });
      m.symetrique(nappe(new Maille(), 'sombre', R, { vers: () => [1, -0.3, 0] }));
    }
  }
  for (const e of (o.turboprops || []).filter((q) => q.secs)) { // turbopropulseur dessiné section par section, comme le fuselage
    const N = new Maille(), a = e.secs[0], z = e.secs[e.secs.length - 1], haut = Math.max(...e.secs.map((q) => q[1])), bas = Math.min(...[...e.secs, ...(e.prise ? e.prise.secs : [])].map((q) => q[2])), rep = { x: e.x, y: bas, s: a[0], l: z[0] - a[0], h: haut - bas };
    N.ajoute(anneaux('moteur', e.secs, e.x, { n: 40, rep, avant: 'sombre' }));
    if (e.prise) { // entrée d'air sous l'hélice : une lèvre arrondie et un trou sombre
      const q = e.prise, [s, h, b, l, ex = 2.4] = q.secs[0]; N.ajoute(anneaux('moteur', q.secs, e.x, { n: 30, rep, avant: null }));
      const bord = (k, ds) => Array.from({ length: 30 }, (_, j) => { const c = (j / 30) * TAU, sa = Math.sin(c), ca = Math.cos(c); return [e.x + Math.sign(sa) * Math.abs(sa) ** (2 / ex) * (l - k), (h + b) / 2 + Math.sign(ca) * Math.abs(ca) ** (2 / ex) * ((h - b) / 2 - k), s + ds]; });
      nappe(N, 'moteur', [bord(0, 0), bord(0.012, -0.018), bord(0.035, -0.02), bord(0.05, 0.02)], { boucle: true, vers: (p) => [p[0] - e.x, p[1] - (h + b) / 2, -1], rep }); nappe(N, 'sombre', [bord(0.05, 0.02), bord(0.06, 0.25)], { boucle: true, vers: (p) => [e.x - p[0], (h + b) / 2 - p[1], 0] }); bouche(N, 'sombre', bord(0.06, 0.25), -1);
    }
    if (e.pot) { // sortie des gaz, sous l'arrière du fuseau : une grande ouverture noire en ovale
      const [s0, s1, ouv, cote] = e.pot, L = lisse(e.secs.map(([s, h, b, l, ex = 2.4]) => ({ s, l, h: (h - b) / 2, y: (h + b) / 2, e: ex })), 6);
      nappe(N, 'sombre', Array.from({ length: 13 }, (_, i) => { const u = i / 12, q = coupe(null, lerp(s0, s1, u), L), an = ouv * RAD * Math.sqrt(Math.max(0.0004, 1 - (1 - Math.min(1, u * 1.6)) ** 2)); return Array.from({ length: 13 }, (_, j) => { const c = (cote === 'haut' ? 0 : Math.PI) + lerp(-an, an, j / 12), sa = Math.sin(c), ca = Math.cos(c); return [e.x + Math.sign(sa) * Math.abs(sa) ** (2 / q.e) * (q.l + 0.008), q.y + Math.sign(ca) * Math.abs(ca) ** (2 / q.e) * (q.h + 0.012), q.s]; }); }), { vers: (p) => [p[0] - e.x, cote === 'haut' ? 1 : -1, 0] });
    }
    m.symetrique(N);
    for (const c of [1, -1]) pieces.push({ nom: 'helice', pos: [c * e.x, e.y, -e.s], maille: heliceLigne(e.helice), sens: 1, r: e.helice.d / 2 });
  }
  for (const e of (o.turboprops || []).filter((q) => !q.secs)) { // turbopropulseurs plus simples
    const w = surAile(e.x), y = w.y + (e.dy ?? -0.1), s0 = w.s - e.avant, N = new Maille(), mat = e.mat || 'moteur', rep = { x: e.x, y: y - e.ht * 0.53, s: s0, l: e.l, h: e.ht * 1.06 };
    const P = e.profil || [[0, 0.4], [0.012, 0.5], [0.05, 0.66], [0.12, 0.82], [0.2, 0.92], [0.32, 0.98], [0.45, 1], [0.58, 0.97], [0.7, 0.88], [0.82, 0.66], [0.92, 0.4], [1, 0.1]], kr = courbe(P), R = [];
    for (let i = 0; i <= 26; i++) { const u = (i / 26) ** 1.25, k = kr(u); R.push(Array.from({ length: 28 }, (_, j) => { const a = (j / 28) * TAU, sa = Math.sin(a), ca = Math.cos(a), ex = 2 / 2.3; return [e.x + Math.sign(sa) * Math.abs(sa) ** ex * (e.lg / 2) * k, y + Math.sign(ca) * Math.abs(ca) ** ex * (e.ht / 2) * k - (1 - k) * e.ht * 0.06, s0 + u * e.l]; })); }
    nappe(N, mat, R, { boucle: true, vers: (p) => [p[0] - e.x, p[1] - y, 0], rep: e.mat ? null : rep }); bouche(N, mat, R[26], 1, { rep: e.mat ? null : rep }); bouche(N, 'sombre', R[0], -1);
    if (!e.mat) { // entrée d'air sous l'hélice, avec sa lèvre, et pot d'échappement
      const ye = y - e.ht * 0.34, H = Array.from({ length: 20 }, (_, j) => { const a = (j / 20) * TAU; return [Math.sin(a), Math.cos(a)]; }), an = (k, s) => H.map(([a, b]) => [e.x + a * e.lg * 0.2 * k, ye + b * e.ht * 0.085 * k, s]);
      nappe(N, 'metal', [an(0.86, s0 + 0.06), an(0.9, s0 - 0.015), an(1.02, s0 - 0.03), an(1.16, s0 + 0.0), an(1.28, s0 + e.l * 0.07)], { boucle: true, vers: (p) => [p[0] - e.x, p[1] - ye, -1] }); bouche(N, 'sombre', an(0.88, s0 + 0.05), -1);
    }
    m.symetrique(N);
    for (const c of [1, -1]) pieces.push({ nom: 'helice', pos: [c * e.x, y, -(s0 - 0.12)], maille: helice({ d: e.helice, pales: e.pales || 6, cone: e.cone || 0.17, largeur: e.pale || 0.1, sabre: e.sabre || 0 }), sens: 1, r: e.helice / 2 });
  }
  if (o.nezHelice) pieces.push({ nom: 'helice', pos: [0, o.nezHelice.y ?? f.profil(0).y, o.nezHelice.s ?? 0.05], maille: helice(o.nezHelice), sens: 1, r: o.nezHelice.d / 2 });

  // --- Empennage
  const V = o.derive, mv = V.mat || 'derive', vs = V.plan ? V.plan.map(([y, a, b, e = 0.1]) => ({ y, s: a, c: b - a, e })) : V.sections.map((q) => ({ e: 0.1, ...q }));
  const SV = serre(vs, 0.8, undefined, 'y'), haut0 = V.arete ? Math.max(...V.arete.map((q) => (Array.isArray(q) ? q[0] : q.y))) + 0.02 : -99; // le métal du bord d'attaque s'arrête en haut de l'arête
  voile(m, mv, SV, { dressee: true, bec: V.bec || 0, teintes: V.bec ? (i) => (SV[Math.min(SV.length - 1, i + 1)].y <= haut0 ? {} : null) : undefined });
  if (V.arete) { // arête en avant de la dérive : son bord d'attaque suit une courbe douce
    const a = V.arete.map((q) => (Array.isArray(q) ? { y: q[0], s: q[1], c: q[2] - q[1], e: 0.05 } : { e: 0.06, ...q })), g = courbe(a.map((q) => [q.y, q.s])), y0 = a[0].y, y1 = a[a.length - 1].y, fin = Math.max(...a.map((q) => q.s + q.c)), n = 9;
    voile(m, mv, Array.from({ length: n + 1 }, (_, i) => { const y = lerp(y0, y1, i / n), s = g(y); return { y, s, c: fin - s, e: Math.min(0.12, ((V.large ?? 0.24) * lerp(1, 0.8, i / n)) / (fin - s)) }; }), { dressee: true, fin: false });
  }
  if (V.conge !== 0 && o.fuselage.coupes && !o.empennageHaut) { // pied de la dérive raccordé en douceur au fuselage
    const a = vs[0], b = vs[1], haut = (s) => f.point(Math.min(s, f.L - 0.01), 0)[1], R = [], w0 = V.conge ?? (grand ? 0.3 : 0.17), n = 20, y1 = haut(a.s + a.c * 0.3), k = borne((y1 - a.y) / (b.y - a.y), 0, 1), s0 = lerp(a.s, b.s, k) + 0.1, s1 = Math.min(lerp(a.s + a.c, b.s + b.c, k) - 0.02, f.L - 0.3);
    for (let i = 0; i <= n; i++) {
      const s = lerp(s0, s1, i / n), w = w0 * Math.sin(Math.PI * lerp(0.08, 0.82, i / n)) ** 0.6, y0 = haut(s), dem = (y) => { const t = borne((y - a.y) / (b.y - a.y), 0, 1), q = { s: lerp(a.s, b.s, t), c: lerp(a.c, b.c, t), e: lerp(a.e, b.e, t) }, u = borne((s - q.s) / q.c, 0.0005, 1), z = u - 0.055 * Math.sin(Math.PI * u); return q.c * 5 * q.e * (0.2969 * Math.sqrt(z) - 0.126 * z - 0.3516 * z * z + 0.2843 * z ** 3 - 0.1036 * z ** 4); };
      const x0 = dem(y0), surF = (x) => { const an = f.angleX(s, Math.max(0.001, x)); return f.point(s, an)[1]; }, P1 = [x0 + w, surF(x0 + w) - 0.004, s], P0 = [x0, surF(x0) - 0.002, s], P2 = [dem(y0 + w) - 0.003, y0 + w, s];
      R.push(Array.from({ length: 7 }, (_, j) => { const u = j / 6, c1 = (1 - u) ** 2, c2 = 2 * u * (1 - u), c3 = u * u; return [0, 1, 2].map((d) => c1 * P1[d] + c2 * P0[d] + c3 * P2[d]); }));
    }
    m.symetrique(nappe(new Maille(), mv, R, { vers: () => [1, 1, 0], pli: 60 }));
  }
  const T = o.empennage, dT = T.diedre ?? 6, tb = T.plan ? T.plan.map(([x, a, b, e = 0.1]) => ({ x, s: a, c: b - a, e })) : T.sections;
  const ts = tb.map((q) => ({ e: 0.09, d: dT, ...q, y: q.y ?? T.y + q.x * Math.tan(dT * RAD) })), plan = new Maille();
  voile(plan, T.mat || 'stab', serre([{ ...ts[0], x: ts[0].x * 0.3, y: T.y }, ...ts], 0.9), { cambre: 0, bec: T.bec ?? bec, becMat: T.becMat, charniere: T.charniere ?? (o.fuselage.coupes ? 0.7 : 0) }); m.symetrique(plan);

  // --- Petits détails : antennes, sondes, mèches antistatiques, feux tournants, sortie du groupe auxiliaire
  const D = [], pose = (piece, c) => D.push({ piece, c }), mD = new Maille();
  for (const [s, cote, h = 0.32] of o.antennes || []) { // antenne radio : une petite lame en flèche
    const y = f.point(s, cote > 0 ? 0 : Math.PI)[1], c = h * 1.35, a = new Maille();
    voile(a, 'detail', [{ y: y - cote * 0.04, s, c, e: 0.09 }, { y: y + cote * h * 0.72, s: s + h * 0.62, c: c * 0.6, e: 0.08 }, { y: y + cote * h * 0.95, s: s + h * 0.86, c: c * 0.42, e: 0.08 }, { y: y + cote * h, s: s + h * 0.98, c: c * 0.26, e: 0.06 }], { dressee: true, col: teinte(blanc) }); m.ajoute(a);
  }
  if (o.satcom) { // bosse de l'antenne satellite, sur le dos : [début, longueur, largeur, hauteur]
    const [s0, l, b, h] = o.satcom, R = []; for (let i = 0; i <= 18; i++) { const t = i / 18, k = Math.sin(Math.PI * t ** 0.72) ** 0.55, s = s0 + t * l; R.push(Array.from({ length: 13 }, (_, j) => { const u = lerp(-1, 1, j / 12), a = f.angleX(s, Math.max(0.001, Math.abs(u) * b * k)), p = f.point(s, a); return [Math.sign(u) * p[0], p[1] - 0.012 + (h * k + 0.012) * Math.max(0, 1 - Math.abs(u) ** 3) ** 0.8, s]; })); }
    nappe(m, 'fuselage', R, { vers: () => [0, 1, 0], pli: 60 });
  }
  if (o.fuselage.coupes && !o.sansDetails) {
    const cock = Math.max(...(o.vitres || [[[3, 0]]]).flat().map((q) => q[0])), R = f.R;
    for (const [s, y, l] of o.sondes || [[cock * 0.62, -0.33 * R, 0.15], [cock * 0.7, -0.44 * R, 0.15]]) { const a = f.angleDe(s, y + f.profil(s).y), p = f.point(s, a), n = f.normale(s, a); for (const g of [1, -1]) pose(sonde([p[0] * g, p[1], s], [n[0] * 0.085 * g, n[1] * 0.085], l, 0.012), '#a7abae'); }
    // Feux rouges tournants, dessus et dessous
    for (const [q, cote] of [[o.gyro ? o.gyro[1] : f.L * 0.45, 1], [f.L * 0.42, -1]]) { const y = cote > 0 ? f.point(q, 0)[1] : Math.min(f.point(q, Math.PI)[1], C ? C.section(borne(q, A.carenage.de, A.carenage.a)).bas : 9); if (!(cote > 0 && haute)) pose(place(tour([[-0.055, 0], [-0.052, 0.03], [-0.02, 0.055], [0.02, 0.06], [0.02, 0]], 14), { y, s: q, tangue: cost(cote) }), '#b8261c'); }
    // Mèches antistatiques au bord de fuite de l'aile et de l'empennage
    const meche = (x, y, s, dy = 0) => { for (const g of [1, -1]) pose(tige([x * g, y, s - 0.02], [x * g, y + dy, s + (grand ? 0.24 : 0.17)], 0.005, 0.004, 4), '#4a4d50'); };
    for (let i = 0; i < 6; i++) { const w = surAile(lerp(E * 0.72, E * 0.985, i / 5)); meche(w.x, w.y - w.c * Math.sin((w.v || 0) * RAD), w.s + w.c * Math.cos((w.v || 0) * RAD)); }
    const t1 = ts[ts.length - 1], t2 = ts[ts.length - 2]; for (let i = 0; i < 4; i++) { const k = lerp(0.55, 0.96, i / 3), q = { x: lerp(ts[0].x, t1.x, k), s: 0 }; const u = borne((q.x - ts[0].x) / (t2.x - ts[0].x), 0, 1); meche(q.x, lerp(ts[0].y, t2.y, u), lerp(ts[0].s + ts[0].c, t2.s + t2.c, u)); }
    const v2 = vs[vs.length - 2] || vs[0], v3 = vs[0]; for (let i = 0; i < 3; i++) { const u = lerp(0.72, 0.97, i / 2), y = lerp(v3.y, v2.y, u), s = lerp(v3.s + v3.c, v2.s + v2.c, u); pose(tige([0, y, s - 0.02], [0, y, s + 0.18], 0.005, 0.004, 4), '#4a4d50'); }
    // Purges sous le ventre : deux petites lames ; [s, hauteur] quand elles sont plus courtes
    for (const q of o.purges || [f.L * 0.27, f.L * 0.68]) { const [s, h = 0.2] = [].concat(q), y = f.point(s, Math.PI)[1], a = new Maille(); voile(a, 'detail', [{ y: y + 0.03, s, c: h, e: 0.12 }, { y: y - h, s: s + h / 2, c: h * 0.65, e: 0.12 }], { dressee: true, col: teinte('#9da2a6') }); m.ajoute(a); }
  }
  depose(mD, 'detail', D); m.ajoute(mD);
  if (o.auxiliaire !== false && o.fuselage.coupes) { // sortie du groupe auxiliaire, au bout de la queue
    const q = f.profil(f.L), r = (k, s) => Array.from({ length: 24 }, (_, j) => { const a = (j / 24) * TAU; return [Math.sin(a) * Math.max(0.04, q.l) * k, q.y + Math.cos(a) * q.h * k, s]; });
    if (o.coneAux) { const n = 9, bout = (s) => { const p = f.profil(s); return Array.from({ length: 32 }, (_, j) => { const a = (j / 32) * TAU; return [Math.sin(a) * p.l * 1.012, p.y + Math.cos(a) * p.h * 1.012, s]; }); }; nappe(m, 'echappement', Array.from({ length: n + 1 }, (_, i) => bout(lerp(f.L - o.coneAux, f.L, i / n))), { boucle: true, vers: (p) => [p[0], p[1] - q.y, 0], col: teinte('#4e5054') }); }
    nappe(m, 'echappement', [r(1.02, f.L - 0.16), r(1.0, f.L + 0.015), r(0.86, f.L + 0.02), r(0.8, f.L - 0.02), r(0.78, f.L - 0.06)], { boucle: true, vers: (p) => [p[0], p[1] - q.y, 0.01], col: teinte('#9a978f') }); bouche(m, 'sombre', r(0.84, f.L + 0.012), 1);
  }

  if (o.apuCote) { // Boeing 777 : trou d'échappement sur le côté gauche du cône : [début, fin, bas, haut] ; la queue finit en lame
    const [s0, s1, y0, y1] = o.apuCote, N = 14, bord = (r, dec) => Array.from({ length: N + 1 }, (_, i) => { const u = i / N, s = lerp(s0, s1, u), b = Math.sqrt(Math.max(0, 1 - borne((0.62 - u) / 0.62, 0, 1) ** 2)); return Array.from({ length: 9 }, (_, j) => { const y = (y0 + y1) / 2 + (j / 4 - 1) * ((y1 - y0) / 2) * b * r, a = f.angleDe(s, y), p = f.point(s, a), n = f.normale(s, a); return [p[0] + n[0] * dec, p[1] + n[1] * dec, s + (r > 1 ? (u - 0.5) * 0.05 : 0)]; }); });
    nappe(m, 'echappement', bord(1.12, 0.006), { vers: () => [1, 0, 0], col: teinte('#8d8a83') }); nappe(m, 'sombre', bord(1, 0.012), { vers: () => [1, 0, 0] });
    bouche(m, 'fuselage', Array.from({ length: 24 }, (_, j) => { const p = f.point(f.L, (j / 24) * TAU); return [p[0], p[1], f.L]; }), 1); // ferme le bout de la queue
  }

  for (const [x, y, s, rx, ry, rs, mat = 'fuselage'] of o.bosses || []) m.symetrique(ellipsoide(mat, [x, y, s], [rx, ry, rs], { n: 20, p: 14 })); // bosses des deux côtés (pied de l'empennage du 787…)
  for (const g of o.extra || []) g(m, f, pieces, surAile);

  // Train d'atterrissage : une pièce par jambe, montrée seulement au sol et en finale.
  if (o.train) pieces.push(...trains(o.train, { ventre: (s) => f.point(s, Math.PI)[1], sous: (x) => peauAile(x, -1) }));
  // Feux de position : bouts d'ailes, queue, dessus et dessous du fuselage
  const boutAile = A.ailette ? T0[T0.length - 1] : A.bout ? bouts[bouts.length - 1] : bout;
  pieces.push(...feux({ x: boutAile.x, y: boutAile.y ?? bout.y, s: boutAile.s + boutAile.c * 0.4 }, [0, f.profil(f.L).y, f.L + 0.05],
    o.gyro ?? [f.point(f.L * 0.45, 0)[1] + 0.12, f.L * 0.45], [f.point(f.L * 0.5, Math.PI)[1] - 0.2, f.L * 0.5]));

  // Plan de peinture : ce que la page doit savoir pour peindre hublots, portes et livrée au bon endroit
  const r2 = (v) => Math.round(v * 100) / 100, prof = [], capot = (e) => reglages(o.arriere ? { type: 'mixte', ...e } : e);
  for (let i = 0; i <= 36; i++) { const s = (i < 14 ? (i / 14) * 0.16 : 0.16 + ((i - 14) / 22) * 0.84) * f.L; prof.push([r2(s), r2(f.point(s, 0)[1]), r2(f.point(s, Math.PI)[1])]); }
  const hub = (o.hublots || []).map((h) => [h.de, h.a, r2(h.y ?? f.point((h.de + h.a) / 2, (h.angle ?? 78) * RAD)[1]), h.l ?? 0.24, h.h ?? 0.35, h.pas ?? 0.53, h.sauf || [], ...(h.liste ? [h.liste.map(r2)] : []), ...(h.liste && h.listeD ? [h.listeD.map(r2)] : [])]); // listeD : hublots du côté droit
  const dessin = {
    L: r2(f.L), prof, hub, por: o.portes || [], ...(o.radome ? { nez: o.radome } : {}), ...(o.arriere ? { arr: o.arriere[0].s } : {}), ...(o.immMoteur ? { imo: 1 } : {}), ...(o.finVitres ? { fin: o.finVitres } : {}), ...(o.porteVitre ? { pf: o.porteVitre } : {}), ...(o.soutes ? { sou: o.soutes } : {}), ...(o.volets ? { vol: o.volets } : {}), ...(o.plaque ? { plq: o.plaque } : {}), cock: o.vitres && o.fuselage.coupes ? r2(Math.max(...o.vitres.flat().map((q) => q[0]))) : r2((o.fuselage.nez || 4) * 0.55),
    der: vs.map((q) => [r2(q.y), r2(q.s), r2(q.s + q.c)]), ail: fines.map((q) => [r2(q.x), r2(q.s), r2(q.s + q.c)]),
    mot: [...(o.reacteurs || []), ...(o.arriere || [])].map((e) => [r2(capot(e).lc), e.d])[0] || (o.turboprops ? (o.turboprops[0].secs ? [r2(o.turboprops[0].secs[o.turboprops[0].secs.length - 1][0] - o.turboprops[0].secs[0][0]), 1.25] : [o.turboprops[0].l, o.turboprops[0].ht]) : undefined),
  };
  const noires = (o.reacteurs || o.arriere || []).some((e) => reglages(e).aubes === 'noires'); // aubes en carbone : sombres et peu brillantes
  return { maille: m, pieces, centre: o.centre, sol: o.train ? o.train.sol : -f.H, ref: o.ref, plan: dessin, ombres: grand ? 5.5 : 3.6,
    matieres: { aube: noires ? { c: [1, 1, 1], m: 0.22, r: 0.42 } : { c: [1, 1, 1], m: 0.55, r: 0.36 }, echappement: { c: [1, 1, 1], m: 0.7, r: 0.42 }, detail: { c: [1, 1, 1], m: 0.1, r: 0.5 }, conduit: { c: [1, 1, 1], m: 0.15, r: 0.55 }, ...((o.turboprops || []).some((e) => e.secs) ? { pale: { c: [1, 1, 1], m: 0.1, r: 0.45 } } : {}) } };
}
const cost = (c) => (c > 0 ? 90 : -90);
