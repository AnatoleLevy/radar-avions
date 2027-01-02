'use strict';
/* =====================================================================
   Simulateur de vol : ce qui arrive à l'avion dans un accident

   Les mouvements, la casse et l'écrasement sont calculés par chocs.js. Ici, on les montre :
   - le modèle 3D est coupé d'avance aux endroits où un avion se casse, triangle par triangle ; les morceaux restent joints tant que rien ne casse ;
   - la tôle qui touche le sol se froisse pour de bon : ses points sont repoussés ;
   - flammes, fumée, poussière, gerbes d'eau et étincelles sont des grains de sensations.js ; le feu part quand un réservoir s'ouvre ;
   - l'avion laisse un sillon dans la terre, ou des traces sur la piste.
   Aucune personne n'est montrée.

   Repère : mètres vers l'est, le nord et le haut, autour du point de l'accident (hauteur : au-dessus de la mer).
   Repère de l'avion : x vers la gauche, y vers le haut, z vers l'avant.
   ===================================================================== */
window.ACCIDENT = (() => {
  const G = 9.80665, DEG = 180 / Math.PI;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, part = (dt, tau) => 1 - Math.exp(-dt / tau), alea = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const plus = (a, k, b) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], long = (a) => Math.hypot(a[0], a[1], a[2]), norme = (a) => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  // ---------------------------------------------------------------------
  // Couper le modèle 3D
  //  plans : [nom du morceau qui part, fonction positive du côté qui reste, condition, morceau voisin]. moteurs, trains : ce qui part entier
  // ---------------------------------------------------------------------
  function mesures(THREE, root) { // longueur, demi-largeur du fuselage et des ailes, lues sur le modèle
    const inv = new THREE.Matrix4(), m = new THREE.Matrix4(), L = []; root.updateWorldMatrix(true, true); inv.copy(root.parent.matrixWorld).invert();
    root.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry?.attributes.normal || o.material.isShaderMaterial || o.material.name === 'flou' || cache(o, root)) return; m.multiplyMatrices(inv, o.matrixWorld); L.push({ o, M: m.clone() }); });
    let nez = -1e9, bout = 1e9, aile = 0; const v = new THREE.Vector3(), lit = (f) => { for (const { o, M } of L) { const P = o.geometry.attributes.position, k = Math.max(1, Math.floor(P.count / 3000)); for (let i = 0; i < P.count; i += k) f(v.fromBufferAttribute(P, i).applyMatrix4(M)); } };
    lit((q) => { nez = Math.max(nez, q.z); bout = Math.min(bout, q.z); aile = Math.max(aile, Math.abs(q.x)); });
    const l = nez - bout; let r = 0; lit((q) => { if (q.z > nez - l * 0.28 && q.z < nez - l * 0.06) r = Math.max(r, Math.abs(q.x)); });
    return { L, nez, bout, aile, l, r: clamp(r, l * 0.035, l * 0.075) };
  }
  const cache = (o, root) => { for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return true; return false; };

  function plansDe(T, { combat, petit }) { // où un avion se casse : derrière le poste de pilotage, devant et derrière l'aile, devant la queue, à la racine et au bout des ailes
    const { l, r, nez, bout, aile } = T, dent = r * 0.3, bosse = (x, y) => { const o = Math.atan2(y, x); return dent * (0.45 * Math.sin(o * 3 + 1.3) + 0.3 * Math.sin(o * 8 + 2 * Math.sin(o * 2)) + 0.35 * Math.sin(o * 21 + 3 * Math.sin(o * 5))); }; // le métal se déchire : la coupe n'est pas droite
    const [n, a, d, q] = combat ? [0.2, 0.37, 0.34, 0.2] : petit ? [0.2, 0.33, 0.45, 0.27] : [0.14, 0.34, 0.4, 0.24], zn = nez - l * n, za = nez - l * a, zd = bout + l * d, zq = bout + l * q, xr = Math.min(r * (combat ? 1.5 : 1.7), aile * 0.4), xb = aile * 0.68, devant = (z) => z > zq - 0.5;
    return { xr, xb, plans: [
      ['queue', (x, y, z) => z - zq + bosse(x, y), null, 'arriere'], ['nez', (x, y, z) => zn - z + bosse(x, y), null, 'avant'],
      ['boutG', (x, y, z) => xb - x + 0.5 * dent * Math.sin(z * 2.3), devant, 'gauche'], ['boutD', (x, y, z) => xb + x + 0.5 * dent * Math.sin(z * 2.9), devant, 'droite'],
      ['gauche', (x, y, z) => xr - x + 0.5 * dent * Math.sin(z * 3.1), devant, 'corps'], ['droite', (x, y, z) => xr + x + 0.5 * dent * Math.sin(z * 2.7), devant, 'corps'],
      ['avant', (x, y, z) => za - z + bosse(y, x), null, 'corps'], ['arriere', (x, y, z) => z - zd + bosse(-x, y), null, 'corps'],
    ] };
  }
  const ZERO = [0, 0, 0], lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)], hache = (x, y, z) => { let h = (Math.round(x * 500) * 73856093) ^ (Math.round(y * 500) * 19349663) ^ (Math.round(z * 500) * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  function coupe(THREE, T, plans, moteurs, trains) {
    const sortie = new Map(), prend = (nom) => { let q = sortie.get(nom); if (!q) sortie.set(nom, (q = { nom, parts: [], bords: [], P: [], aire: 0, C: [0, 0, 0] })); return q; };
    for (const { o, M } of T.L) {
      const train = trains.findIndex((g) => { for (let p = o; p; p = p.parent) if (p === g) return true; return false; });
      const geo = o.geometry, A = geo.attributes, n = A.position.count, v = new THREE.Vector3(), X = new Float32Array(n * 3), idx = geo.index, nt = (idx ? idx.count : n) / 3;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(M); X[i * 3] = v.x; X[i * 3 + 1] = v.y; X[i * 3 + 2] = v.z; }
      if (train >= 0) { const q = prend(`train${train}`); q.parts.push({ o, M, geo }); for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 60))) q.P.push([X[i * 3], X[i * 3 + 1], X[i * 3 + 2]]); continue; }
      const noms = Object.keys(A), ajout = noms.map(() => []), XA = [], listes = new Map(), D = plans.map((p) => { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = p[1](X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); return d; });
      const xyz = (i) => (i < n ? [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]] : XA[i - n]), val = (k, i, c) => (i < n ? A[noms[k]].getComponent(i, c) : ajout[k][(i - n) * A[noms[k]].itemSize + c]);
      const entre = (i, j, u) => { const id = n + XA.length, a = xyz(i), b = xyz(j); XA.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]); noms.forEach((_, k) => { const s = A[noms[k]].itemSize, V = []; for (let c = 0; c < s; c++) V.push(lerp(val(k, i, c), val(k, j, c), u)); ajout[k].push(...V); }); return id; };
      const pose = (nom, P) => { let q = listes.get(nom); if (!q) listes.set(nom, (q = [])); for (let i = 1; i < P.length - 1; i++) q.push(P[0], P[i], P[i + 1]); };
      for (let t = 0; t < nt; t++) {
        let P = [0, 1, 2].map((c) => (idx ? idx.getX(t * 3 + c) : t * 3 + c)); const C = [0, 1, 2].map((c) => (X[P[0] * 3 + c] + X[P[1] * 3 + c] + X[P[2] * 3 + c]) / 3);
        const mot = moteurs.find((e) => Math.abs(C[0] - e.x) < e.r * 1.35 && Math.abs(C[1] - e.y) < e.r * 1.4 && C[2] < e.avant && C[2] > e.arriere); if (mot) { pose(mot.nom, P); continue; }
        for (let k = 0; k < plans.length && P.length; k++) {
          const [nom, f, si, voisin] = plans[k]; if (si && !si(C[2])) continue;
          const d = P.map((i) => (i < n ? D[k][i] : f(...XA[i - n]))); if (d.every((q) => q >= 0)) continue; if (d.every((q) => q < 0)) { pose(nom, P); P = []; break; }
          const reste = [], part2 = [], bord = [];
          for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; (d[i] >= 0 ? reste : part2).push(P[i]); if ((d[i] >= 0) !== (d[j] >= 0)) { const id = entre(P[i], P[j], d[i] / (d[i] - d[j])); reste.push(id); part2.push(id); bord.push(XA[id - n]); } }
          pose(nom, part2); if (bord.length === 2) { prend(nom).bords.push([voisin, ...bord]); prend(voisin).bords.push([nom, ...bord]); } P = reste;
        }
        if (P.length) pose('corps', P);
      }
      // Chaque morceau a ses propres points : il peut se froisser sans toucher à ses voisins
      const ou = new Int32Array(n + XA.length).fill(-1), I4 = new THREE.Matrix4().copy(M).invert().elements;
      for (const [nom, I] of listes) {
        const garde = [], J = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) { const a = I[i]; if (ou[a] < 0) { ou[a] = garde.length; garde.push(a); } J[i] = ou[a]; }
        const g = new THREE.BufferGeometry(), N = garde.length, x = new Float32Array(N * 3), h = new Float32Array(N), q = prend(nom);
        noms.forEach((cle, k) => { const a = A[cle], s = a.itemSize, F = new Float32Array(N * s), direct = !a.isInterleavedBufferAttribute && !a.normalized && a.array; for (let i = 0; i < N; i++) { const id = garde[i]; for (let c = 0; c < s; c++) F[i * s + c] = id < n ? (direct ? direct[id * s + c] : a.getComponent(id, c)) : ajout[k][(id - n) * s + c]; } g.setAttribute(cle, new THREE.BufferAttribute(F, s)); });
        for (let i = 0; i < N; i++) { const p = garde[i] < n ? null : XA[garde[i] - n], a = garde[i] * 3; x[i * 3] = p ? p[0] : X[a]; x[i * 3 + 1] = p ? p[1] : X[a + 1]; x[i * 3 + 2] = p ? p[2] : X[a + 2]; h[i] = hache(x[i * 3], x[i * 3 + 1], x[i * 3 + 2]); ou[garde[i]] = -1; }
        g.setIndex(new THREE.BufferAttribute(J, 1)); q.parts.push({ o, M, geo: g, x, h, inv: I4, neuf: true });
        for (let i = 0; i < N; i += Math.max(1, Math.floor(N / 260))) q.P.push([x[i * 3], x[i * 3 + 1], x[i * 3 + 2]]);
        for (let i = 0, k = 3 * Math.max(1, Math.floor(I.length / 2400)); i < I.length; i += k) { const [a, b, c] = [xyz(I[i]), xyz(I[i + 1]), xyz(I[i + 2])], aire = (long(croix(plus(b, -1, a), plus(c, -1, a))) * k) / 6; q.aire += aire; for (let j = 0; j < 3; j++) q.C[j] += (aire * (a[j] + b[j] + c[j])) / 3; } // le centre de gravité : celui de la tôle
      }
    }
    return [...sortie.values()].filter((q) => q.P.length);
  }

  // Bouche l'ouverture d'une coupe : un fond sombre, un peu en creux, aux bords déchirés. Il reste caché tant que rien n'est cassé
  function bouchon(THREE, q, voisin, mat, creux) {
    const B = q.bords.filter((b) => b[0] === voisin), P = [], C = [], c = [0, 0, 0]; if (B.length < 6) return null; for (const [, a, b] of B) for (let i = 0; i < 3; i++) c[i] += (a[i] + b[i]) / (2 * B.length);
    const fond = plus(c, creux, norme(plus(q.centre, -1, c)));
    for (const [, a, b] of B) { const l = 0.02 + 0.06 * Math.random(); P.push(...a, ...b, ...fond); C.push(l, l, l * 0.95, l, l, l * 0.95, 0.004, 0.004, 0.004); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.visible = false; m.frustumCulled = false; return { m, c };
  }

  // =====================================================================
  // L'accident. raison : celle de vol.js ou du simulateur ; moteurs : d'où sortent les gaz (pannes.js) ; grains : fumée et flammes
  // =====================================================================
  function cree({ THREE, vue, O, vol, raison, sol: solDe, grains: g, moteurs = [], bruits, pont = null, toit = null, mobile = false }) {
    const { a } = vol, s0 = O.perMetre(O.latOf(vol.y)), X0 = vol.x, Y0 = vol.y, root = vue.root, scene = vue.scene; root.visible = true; g?.maj(vol, 0, { fige: false });
    const T = mesures(THREE, root), [F, R, U] = vol.ax, combat = a.famille === 'chasse' || a.famille === 'ecole', petit = a.famille === 'leger' || a.famille === 'rapide', taille = Math.max(T.l, T.aile * 2);
    // Le sol autour de l'accident. Contre la coque d'un navire, c'est la mer qui compte, pas le pont
    const sol = (e, n) => (pont ? { h: 0, pente: [0, 0], eau: true, piste: null } : solDe(X0 + e * s0, Y0 - n * s0)), S0 = sol(0, 0), n0 = norme([-S0.pente[0], -S0.pente[1], 1]), mou = (S) => !S.eau && !S.piste && !S.toit, ville = toit && ((e, n) => toit(X0 + e * s0, Y0 - n * s0));
    // Un porte-avions tout près ? Pour le calcul, c'est un immeuble posé sur la mer : on peut être sur le pont, ou contre la coque
    let navire = false; if ((S0.eau || S0.pont) && !pont) for (let e = -450; e <= 450 && !navire; e += 30) for (let n = -450; n <= 450; n += 30) if (sol(e, n).pont) { navire = true; break; }
    const toitDe = navire ? (e, n) => { const S = sol(e, n); return S.pont ? S.h : -Infinity; } : ville, solB = navire ? (e, n) => { const S = sol(e, n); return S.pont ? { h: 0, pente: [0, 0], eau: true, piste: null } : S; } : sol;
    const enAir = raison === 'collision' || raison === 'feu', choc = /immeuble|ilot|navire/.test(raison), mer = Boolean(S0.eau && !S0.piste) && !choc && !enAir;
    // Au contact, le simulateur a pu déjà effacer la vitesse de chute : on la remet
    let v0 = vol.vel.slice(); { const vn = dot(v0, n0), d = vol.contact && !vol.sol && !enAir && !choc ? vol.contact.descente : 0; if (d > -vn) v0 = plus(v0, -(d + vn), n0); }
    const V = long(v0), chute = Math.max(0, -dot(v0, n0)), route = Math.hypot(v0[0], v0[1]) > 3 ? norme([v0[0], v0[1], 0]) : norme([F[0], F[1], 0]);

    // ----- Les sections de l'avion -----
    const { plans, xr, xb } = plansDe(T, { combat, petit }), pods = moteurs.filter((e) => e.o && /^soufflante/.test(e.o.name) && Math.abs(e.x) > T.r * 1.15).map((e, i) => { const z = e.o.position.z * root.scale.z; return { nom: `moteur${i}`, x: e.x, y: e.y, r: e.r, avant: z + e.r * 0.9, arriere: z - e.r * 4.6 }; });
    const pieces = coupe(THREE, T, plans, pods, a.fixe || vol.trainK > 0.5 ? vue.gear.slice() : []), noir = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }), jetables = [noir], par = new Map();
    for (const q of pieces) {
      q.centre = q.aire ? q.C.map((x) => x / q.aire) : null; const joints = {}, grp = new THREE.Group(); q.fonds = {};
      for (const voisin of new Set(q.bords.map((b) => b[0]))) { const b = bouchon(THREE, q, voisin, noir, T.r * (/gauche|droite|bout/.test(q.nom) ? 0.1 : 0.55)); if (!b) continue; joints[voisin] = b.c; q.fonds[voisin] = b.m; grp.add(b.m); jetables.push(b.m.geometry); }
      for (const e of q.parts) { const c = new THREE.Mesh(e.geo, e.o.material); c.matrixAutoUpdate = false; c.matrix.copy(e.M); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; c.renderOrder = e.o.renderOrder; grp.add(c); if (e.neuf) jetables.push(e.geo); }
      grp.matrixAutoUpdate = false; scene.add(grp); const s = CHOCS.section(q.nom, q.P, { centre: q.centre, aire: q.aire, joints }); Object.assign(s, { g: grp, parts: q.parts, fonds: q.fonds, allume: 0, carb: 0, tole: 0, trace: null }); par.set(q.nom, s);
    }
    const tous = [...par.values()], corps = par.get('corps'), av = CHOCS.prepare(tous, { m: a.m, l: T.l, r: T.r, b: T.aile * 2, S: a.S, famille: a.famille });
    const dir = route.slice(0, 2), nezAv = plus([0, 0, vol.z], T.nez, F), plan = pont || raison === 'ilot' ? { p: [nezAv[0] + dir[0] * 0.3, nezAv[1] + dir[1] * 0.3], n: [-dir[0], -dir[1], 0], large: pont ? 70 : 9, haut: pont ? 19 : S0.h + 45 } : null;
    const P = CHOCS.cree(av, { ax: [R.map((x) => -x), U.slice(), F.slice()], p: [0, 0, vol.z], v: v0, w: [0, 1, 2].map((i) => vol.w[0] * F[i] + vol.w[1] * R[i] - vol.w[2] * U[i]), sol: plan ? sol : solB, toit: plan ? null : toitDe, plan, vent: [vol.vent.e || 0, vol.vent.n || 0, 0], charge: vol.n || 1, vole: !vol.sol });
    if (!enAir && !plan) P.recule();
    // Kérosène : surtout dans les ailes. Un avion de combat en a aussi dans le fuselage
    { const c = a.m * (combat ? 0.2 : petit ? 0.08 : 0.14), part2 = combat ? { corps: 0.6, gauche: 0.2, droite: 0.2 } : { corps: 0.16, gauche: 0.4, droite: 0.4, boutG: 0.02, boutD: 0.02 }; for (const n in part2) if (par.get(n)) par.get(n).carb = c * part2[n]; }
    const cote = vol.roulis > 0 ? 'droite' : 'gauche';
    if (enAir) { const bout = par.get(cote === 'droite' ? 'boutD' : 'boutG'), q = Math.random() < 0.55 || raison === 'feu' ? par.get(cote) : bout || par.get(cote); const l = P.liens.find((k) => k.a === q); if (l) P.casse(l, 'collision'); if (!combat && Math.random() < 0.35) { const k = P.liens.find((x) => x.a.nom === 'queue'); if (k) P.casse(k, 'collision'); } }
    root.visible = false;

    // ----- Petits morceaux de tôle : ils partent quand quelque chose casse -----
    const NE = mobile ? 50 : 130, tole = new THREE.BufferGeometry(); tole.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.3, 0.5, 0.06, -0.4, 0.1, -0.05, 0.5, 0.5, 0.06, -0.4, 0.62, 0.22, 0.3, 0.1, -0.05, 0.5], 3)); tole.computeVertexNormals();
    const matT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide }), eclats = new THREE.InstancedMesh(tole, matT, NE), teinte = new THREE.Color(), E = []; jetables.push(tole, matT, eclats); eclats.frustumCulled = false; eclats.castShadow = true; eclats.count = 0; scene.add(eclats);
    for (let i = 0; i < NE; i++) { const l = Math.random(); eclats.setColorAt(i, teinte.setScalar(l < 0.45 ? 0.75 : l < 0.75 ? 0.3 : 0.05)); }
    let nE = 0;
    function seme(p, v, n, eclate) { // eclate : vitesse à laquelle ils s'écartent, m/s
      for (; n > 0; n--) { const i = nE++ % NE, u = Math.random(); E[i] = { p: plus(p, 1, [alea(T.r * 0.7), alea(T.r * 0.7), alea(T.r * 0.5)]), v: [v[0] * (0.35 + 0.75 * u) + alea(eclate), v[1] * (0.35 + 0.75 * u) + alea(eclate), Math.max(0, v[2]) * 0.5 + Math.random() * eclate], r: new THREE.Euler(alea(3), alea(3), alea(3)), w: [alea(14), alea(14), alea(14)], k: (0.2 + Math.random() ** 2) * clamp(T.r, 0.5, 2) * 0.6, pose: false }; }
      eclats.count = Math.min(NE, nE);
    }

    // ----- Le sol près de l'épave : il cache ce qui s'enfonce ou coule, et porte la trace -----
    const N = mobile ? 24 : 40;
    function fait(cx, cy) {
      const W = taille * 2.2 + 60, P = new Float32Array((N + 1) ** 2 * 3), I = []; let i = 0;
      for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { const e = (x / N - 0.5) * 2 * W, n = (y / N - 0.5) * 2 * W; P.set([e, n, sol(cx + e, cy + n).h - 0.05], i); i += 3; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * (N + 1) + x; I.push(q, q + 1, q + N + 2, q, q + N + 2, q + N + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); return { g, cx, cy, W };
    }
    const creux = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), UT = { k: { value: 0 }, r: { value: 1 }, eau: { value: 0 }, lum: { value: 1 }, c: { value: new THREE.Vector2() }, t: { value: 0 }, dir: { value: new THREE.Vector2(0, 1) }, lg: { value: 1 } };
    const trace = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: UT,
      vertexShader: 'uniform vec2 c; varying vec2 q; void main() { q = position.xy - c; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0., 0., .07), 1.); }',
      fragmentShader: `uniform float k, r, eau, lum, t, lg; uniform vec2 dir; varying vec2 q;
        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float nu(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main() { vec2 p = vec2(dot(q, vec2(dir.y, -dir.x)), dot(q, dir)); p.y = p.y > 0. ? max(0., p.y - lg) : p.y; float d = length(p) / r, n = nu(q * .35) * .5 + nu(q * 1.1 + 3.) * .3 + nu(q * 3.3) * .2;
          if (eau > .5) { float m = smoothstep(1.05, .3, d + (n - .5) * .9), e = nu(q * .55 + t * .12) * .5 + nu(q * 1.7 - t * .18) * .3 + nu(q * 4.6 + t * .3) * .2; gl_FragColor = vec4(vec3(.86, .92, .95) * lum, m * smoothstep(.34, .74, e + .22 * (1. - d)) * .62 * k); }
          else gl_FragColor = vec4(vec3(.045, .04, .035) * lum, smoothstep(1., .35, d + (n - .5) * .8) * (.55 + .4 * n) * k); }` }); jetables.push(creux, trace);
    const sols = [];
    function poseSol(cx, cy) { const q = fait(cx, cy); q.a = new THREE.Mesh(q.g, creux); q.a.renderOrder = -20; q.a.frustumCulled = false; scene.add(q.a); q.tache = sols.length === 0; if (q.tache) { q.b = new THREE.Mesh(q.g, trace); q.b.renderOrder = -19; q.b.frustumCulled = false; scene.add(q.b); } sols.push(q); if (sols.length > 5) { const k = sols.splice(1, 1)[0]; k.a.removeFromParent(); k.g.dispose(); } }

    // ----- Les sillons : chaque morceau qui frotte laisse une bande derrière lui -----
    const NS = mobile ? 400 : 1100, gs = new THREE.BufferGeometry(), sp = new THREE.BufferAttribute(new Float32Array(NS * 18), 3), sc = new THREE.BufferAttribute(new Float32Array(NS * 24), 4); { const I = new Uint16Array(NS * 12); for (let i = 0; i < NS; i++) I.set([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4].map((k) => i * 6 + k), i * 12); gs.setIndex(new THREE.BufferAttribute(I, 1)); gs.setAttribute('position', sp); gs.setAttribute('color', sc); gs.setDrawRange(0, 0); }
    const matS = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), sillons = new THREE.Mesh(gs, matS); sillons.frustumCulled = false; sillons.renderOrder = -18; scene.add(sillons); jetables.push(gs, matS); let nS = 0;
    function sillon(q) { // sombre au milieu, fondu sur les bords
      if (!q.bas || q.frotte < 1.5 || q.sol.eau) { q.trace = null; return; }
      const dur = !mou(q.sol), x = q.bas[0], y = q.bas[1], h = (q.sol.toit ? q.sol.h : sol(x, y).h) + 0.09, d = q.trace, l = d ? Math.hypot(x - d.x, y - d.y) : 0; if (!d) { q.trace = { x, y, h, R: null }; return; } if (l < 1) return; if (l > 14 || Math.abs(h - d.h) > l * 0.6 + 0.3) { q.trace = null; return; }
      const nx = -(y - d.y) / l, ny = (x - d.x) / l, w0 = clamp(CHOCS.coque(q.nom) ? T.r * (dur ? 0.35 : 0.75) : q.nom.startsWith('moteur') ? q.t[0] * 0.35 : 0.35, 0.12, 2.6) * (0.75 + 0.5 * Math.random()), w = d.w ? lerp(d.w, w0, 0.25) : w0, rang = (a, b, c) => [[a + nx * w, b + ny * w, c], [a, b, c], [a - nx * w, b - ny * w, c]], A = rang(x, y, h), A0 = d.R || rang(d.x, d.y, d.h), i = nS++ % NS, k1 = dur ? 0.28 + 0.3 * Math.random() : 0.6 + 0.3 * Math.random(), c = dur ? [0.035, 0.035, 0.035] : [0.07, 0.048, 0.03];
      [...A0, ...A].forEach((p, k) => { sp.setXYZ(i * 6 + k, ...p); sc.setXYZW(i * 6 + k, ...c, k % 3 === 1 ? (k < 3 ? d.k ?? k1 : k1) : 0); }); sp.needsUpdate = sc.needsUpdate = true; gs.setDrawRange(0, Math.min(NS, nS) * 12); q.trace = { x, y, h, R: A, w, k: k1 };
    }

    // ----- Une ombre par morceau : celle de l'avion entier serait fausse dès qu'il se casse -----
    const ombreAvion = vue.shadow, ombres = []; ombreAvion?.removeFromParent();
    { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }).getContext('2d'); c.filter = 'blur(5px)'; c.fillRect(14, 14, 36, 36); const tex = new THREE.CanvasTexture(c.canvas), geo = new THREE.PlaneGeometry(1.7, 1.7); jetables.push(tex, geo);
      for (const q of tous) if (!q.jambe) { const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = -17; scene.add(m); jetables.push(mat); ombres.push({ q, m }); } }
    const mO = new THREE.Matrix4(), vO = [0, 1, 2].map(() => new THREE.Vector3());
    function ombre({ q, m }) { // le rectangle que le morceau couvre vu de dessus, décalé selon le soleil et couché sur le sol
      const X = q.B.ax, n = q.sol.n, bas = q.p[2] - q.sol.h, so = vue.sun.position, k = clamp(1 - bas / 350, 0, 1) * (bas < -1.5 ? 0 : 1); m.visible = k > 0.02; if (!m.visible) return;
      let a = 0, l = 0; for (let i = 0; i < 3; i++) { const h = Math.hypot(X[i][0], X[i][1]) * q.t[i]; if (h > l) { l = h; a = i; } } const d = norme([X[a][0], X[a][1], 0]), u = norme(plus(d, -dot(d, n), n)), v = croix(n, u), large = (w) => dot(w, X[0]) ** 2 * q.t[0] + dot(w, X[1]) ** 2 * q.t[1] * 0.5 + dot(w, X[2]) ** 2 * q.t[2], mince = q.nom === 'queue' ? 0.45 : CHOCS.aile(q.nom) ? 0.6 : 1;
      const x = q.p[0] - ici[0] - (bas * so.x) / so.z, y = q.p[1] - ici[1] - (bas * so.y) / so.z; mO.makeBasis(vO[0].set(...u).multiplyScalar(large(u)), vO[1].set(...v).multiplyScalar(large(v) * mince), vO[2].set(...n)).setPosition(x, y, q.sol.h - ici[2] + 0.12); m.matrix.copy(mO); m.matrixWorldNeedsUpdate = true; m.material.opacity = 0.55 * k * (vue.direct ?? 1);
    }

    // ----- La tôle se froisse : ce qui passe sous le sol est repoussé, et s'étale -----
    function froisse(q) {
      const f = q.face, B = q.B; if (!f || !q.plie) return; let nb, lim;
      if (f.eau) { nb = f.N.map((x) => -x); let m = -1e9; for (const k of q.pts) m = Math.max(m, dot(f.N, k.q)); lim = -m; }
      else { nb = [dot(B.ax[0], f.n), dot(B.ax[1], f.n), dot(B.ax[2], f.n)]; const o = P.pointe(B, ZERO), s = f.mur ? [q.murs?.[0].p[0] ?? 0, q.murs?.[0].p[1] ?? 0, 0] : [q.p[0], q.p[1], q.sol.h]; if (f.mur && !q.murs) return; lim = -dot(plus(o, -1, s), f.n) - f.tient; }
      q.tole += q.plie; const ep = Math.min(0.42 * T.r, 0.05 + 0.3 * q.tole), onde = Math.min(0.1 * T.r, 0.16 * q.plie), haut = 1.1 * T.r, k0 = 7 / T.r, [cx, cy, cz] = q.c;
      for (const e of q.parts) {
        if (!e.x) continue; const { x, h, inv } = e, pos = e.geo.attributes.position, nor = e.geo.attributes.normal, A = pos.array, Nn = nor?.array; let touche = false;
        for (let i = 0, j = 0; i < h.length; i++, j += 3) {
          const s = x[j] * nb[0] + x[j + 1] * nb[1] + x[j + 2] * nb[2] - lim, u = h[i], bord = ep * u * u; if (s > bord + haut) continue;
          const dx = x[j] - cx, dy = x[j + 1] - cy, dz = x[j + 2] - cz, dn = dx * nb[0] + dy * nb[1] + dz * nb[2], lx = dx - dn * nb[0], ly = dy - dn * nb[1], lz = dz - dn * nb[2], l = Math.hypot(lx, ly, lz) || 1, sous = bord - s, k = sous > 0 ? Math.min(sous, T.r) * (0.08 + 0.34 * ((u * 7.31) % 1)) : onde * Math.sin(s * k0 + u * 2.5) * (1 - (s - bord) / haut), d = sous > 0 ? sous : 0;
          x[j] += nb[0] * d + (lx / l) * k; x[j + 1] += nb[1] * d + (ly / l) * k; x[j + 2] += nb[2] * d + (lz / l) * k; touche = true;
          A[j] = inv[0] * x[j] + inv[4] * x[j + 1] + inv[8] * x[j + 2] + inv[12]; A[j + 1] = inv[1] * x[j] + inv[5] * x[j + 1] + inv[9] * x[j + 2] + inv[13]; A[j + 2] = inv[2] * x[j] + inv[6] * x[j + 1] + inv[10] * x[j + 2] + inv[14];
          if (Nn && d > 0.01) { const r = ((u * 13.7) % 1) - 0.5, r2 = ((u * 31.1) % 1) - 0.5; Nn[j] += r * 0.5; Nn[j + 1] += r2 * 0.5; Nn[j + 2] += (r - r2) * 0.4; const m = Math.hypot(Nn[j], Nn[j + 1], Nn[j + 2]) || 1; Nn[j] /= m; Nn[j + 1] /= m; Nn[j + 2] /= m; }
        }
        if (touche) { pos.needsUpdate = true; if (nor) nor.needsUpdate = true; }
      }
    }

    // ----- Feu, fumée, poussière, eau -----
    let t = 0, ici = [0, 0, vol.z], fumee = 0, dernier = 0, feux = [], foyers = [], brule = false, bang = -9, racle = -9; const vers = (p) => [p[0] - ici[0], p[1] - ici[1], p[2] - ici[2]], vent = [vol.vent.e || 0, vol.vent.n || 0], NOIR = [0.07, 0.064, 0.06], EAU = [0.93, 0.965, 1], tx = clamp(taille / 34, 0.35, 1.5);
    // Trop de fumée à l'écran bloquerait la carte graphique : on compte la surface des grains en vie, et les plus gros se font plus rares quand elle dépasse la limite
    let pese = 0, tranche = 0, explose = false; const morts = new Map(), limite = (mobile ? 4 : 8) * Math.max(26, taille * 1.25 + 16) ** 2;
    const grain = (p, v, vie, r0, r1, teinte2, f) => { const a = r1 * r1; if (r1 > 2.5 && !explose && pese > limite * 0.5 && Math.random() < (pese / limite - 0.5) * 2) return; pese += a; const k = Math.ceil((t + vie) * 4); morts.set(k, (morts.get(k) || 0) + a); g.grain(p, v, vie, r0, r1, teinte2, f); };
    const combien = (n) => Math.round(n * (mobile ? 0.45 : 1)), terre = [0.5, 0.44, 0.35], beton = [0.5, 0.5, 0.5], bois = (S) => (S?.piste || S?.toit ? beton : terre), semis = new Map();
    const debit = (cle, d, dt) => { const q = (semis.get(cle) || 0) + d * (mobile ? 0.5 : 1) * dt, n = Math.floor(q); semis.set(cle, q - n); return n; };
    const son = (f, v, d, delai = 0) => { if (!bruits) return; bang = t; if (delai) setTimeout(() => bruits.coup(f, v, d), delai); else bruits.coup(f, v, d); };
    // Boule de feu : le kérosène dispersé brûle d'un coup. Son rayon vient de la masse (racine cubique) ; elle monte en roulant et devient fumée
    function boule(p, masse, elan) {
      const r = clamp(2.1 * Math.cbrt(masse), 1.8, 23); fumee = fumee || t; dernier = t; brule = true; UT.c.value.set(p[0] - (sols[0]?.cx || 0), p[1] - (sols[0]?.cy || 0)); UT.r.value = r * 1.15; if (!g) return r; const q = vers(p), d1 = clamp(1.25 - pese / limite, 0.3, 1); explose = true;
      for (let i = combien(6); i > 0; i--) grain(q.map((x) => x + alea(r * 0.2)), [elan[0] * 0.4, elan[1] * 0.4, 3], 0.14 + Math.random() * 0.1, r * 0.45, r * 0.85, [1, 1, 1], 2.95);
      for (let i = combien(66 * d1); i > 0; i--) { const d = norme([alea(), alea(), Math.random() * 1.1 - 0.1]), v = r * (0.45 + 1.15 * Math.random()); grain(q.map((x, j) => x + d[j] * r * 0.25 * Math.random()), [d[0] * v + elan[0] * 0.7, d[1] * v + elan[1] * 0.7, d[2] * v * 0.85 + 1.5 + r * 0.22 * Math.random()], 1.3 + Math.random() * 1.9, r * 0.1, r * (0.26 + 0.3 * Math.random()), NOIR, 2.9); }
      const monte = 0.75 * Math.sqrt(G * r); for (let i = combien(26 * d1); i > 0; i--) { const u = Math.random() * 6.283, d = r * 0.5 * Math.sqrt(Math.random()); grain([q[0] + Math.cos(u) * d, q[1] + Math.sin(u) * d, q[2] + r * 0.3 * Math.random()], [Math.cos(u) * r * 0.16 + elan[0] * 0.12 + vent[0], Math.sin(u) * r * 0.16 + elan[1] * 0.12 + vent[1], monte * (0.55 + 0.75 * Math.random())], 2.2 + Math.random() * 2.6, r * 0.2, r * (0.45 + 0.35 * Math.random()), NOIR, 6.86); } // elle est plus légère que l'air : elle monte
      for (let i = combien(50); i > 0; i--) { const d = norme([alea(), alea(), Math.random()]), v = r * (1.3 + 2.2 * Math.random()); grain(q, [d[0] * v + elan[0] * 0.8, d[1] * v + elan[1] * 0.8, d[2] * v], 0.5 + Math.random() * 0.9, 0.16, 0.06, [1, 1, 1], 2.98); } // étincelles
      explose = false;
      secoue = Math.max(secoue, clamp(r / 16, 0.3, 1)); son(170, clamp(r / 6, 0.9, 3), 2.3); son(120, clamp(r / 9, 0.5, 2), 2.8, 330); return r;
    }
    function poussiere(p, r, n, elan, c = terre, f = 0.5) { if (!g) return; const q = vers(p); for (let i = combien(n); i > 0; i--) { const u = Math.random() * 6.283, v = r * (0.4 + 1.2 * Math.random()), e = 0.15 + 0.5 * Math.random(); grain([q[0] + Math.cos(u) * r * 0.2, q[1] + Math.sin(u) * r * 0.2, q[2] + 0.3], [Math.cos(u) * v + elan[0] * e, Math.sin(u) * v + elan[1] * e, 1 + Math.random() * r * 0.5], 1.6 + Math.random() * 2.2, r * 0.07, r * (0.25 + 0.25 * Math.random()), c, f); } }
    function gerbe(p, k, elan, etale = 0) { // eau : une colonne blanche au milieu, et une couronne autour. etale : sur quelle longueur l'avion est entré dans l'eau
      if (!g) return; const q = vers(p); q[2] = sol(p[0], p[1]).h - ici[2];
      for (let i = combien((90 + etale * 2.2) * k); i > 0; i--) { const u = Math.random() * 6.283, v = 13 * k * Math.sqrt(Math.random()), w = Math.random(), h = (0.45 + 0.55 * Math.abs(Math.sin(w * 7 + k * 9))) * (1 - 0.45 * w), x = [route[0] * w * etale + alea(1.5 + etale * 0.07), route[1] * w * etale + alea(1.5 + etale * 0.07)]; grain([q[0] + x[0], q[1] + x[1], q[2]], [Math.cos(u) * v * 0.45 + elan[0] * 0.25, Math.sin(u) * v * 0.45 + elan[1] * 0.25, (6 + 32 * Math.random() * h) * k], 1.6 + Math.random() * 1.5, 0.5 * k + 0.2, (2.6 + 4 * Math.random()) * k, EAU, 0.66); }
      for (let i = combien(80 * k); i > 0; i--) { const u = Math.random() * 6.283, v = (16 + 16 * Math.random()) * k; grain([q[0], q[1], q[2] + 0.2], [Math.cos(u) * v + elan[0] * 0.3, Math.sin(u) * v + elan[1] * 0.3, 3 + 8 * k * Math.random()], 1.1 + Math.random() * 1.2, 0.5 * k, (2 + 3 * Math.random()) * k, EAU, 0.6); }
    }
    const allumeFeu = (q, part3, delai) => { const m = q.carb * part3; if (m < 4) return; q.carb -= m; feux.push({ t: t + delai, q, m }); };

    // ----- Ce qui vient de casser -----
    const grand = (q) => CHOCS.coque(q.nom) || CHOCS.aile(q.nom), solide = () => P.faits.filter((f) => f.type === 'broye' ? f.a.nom === 'corps' : grand(f.a) && !f.a.nom.startsWith('bout')).length; let lus = 0;
    function lit(f) {
      const q = f.a, v = f.v, Vf = long(v), eau = q.sol?.eau && q.p[2] < q.sol.h + T.r * 2, k = clamp(Vf / 90, 0.12, 1);
      if (f.type === 'casse') {
        for (const [x, y] of [[f.a, f.b], [f.b, f.a]]) if (x.fonds[y.nom]) x.fonds[y.nom].visible = true;
        if (!grand(q)) { seme(f.p, v, combien(3), 3 + Vf * 0.05); if (q.nom.startsWith('moteur') && !eau && Vf > 20) { q.allume = petit ? 0 : 0.15; son(900, 0.9, 0.5); } return; }
        dernier = t; seme(f.p, v, combien(7 + 6 * k), 3 + Vf * 0.1); if (!eau && !enAir) poussiere(f.p, T.r * (1 + k), 14, v, bois(q.sol), 0.4); if (t - bang > 0.12) son(CHOCS.aile(q.nom) ? 620 : 380, 1.2 + k, 0.9); secoue = Math.max(secoue, 0.35 + 0.3 * k);
        const reservoir = CHOCS.aile(q.nom) ? q.carb ? q : f.b : q.nom === 'corps' || f.b.nom === 'corps' ? corps : null, chance2 = petit ? 0.3 : combat ? 0.8 : 1;
        if (reservoir && (CHOCS.aile(q.nom) || combat) && Vf > 24 && Math.random() < chance2) { if (!eau) allumeFeu(reservoir, (q.nom.startsWith('bout') ? 0.03 : 0.22) * k, 0.04 + 0.3 * Math.random()); else if (Vf > 85) allumeFeu(reservoir, 0.04, 0.05); }
      } else { // une section entièrement écrasée
        dernier = t; seme(f.p, v, combien(10 + 8 * k), 4 + Vf * 0.16); if (!eau) { poussiere(f.p, T.r * 2.2, 30, v, bois(q.sol)); if (q.carb) allumeFeu(q, 0.75 * k, 0.02 + 0.08 * Math.random()); } if (t - bang > 0.1) son(260, 2.2, 1.2);
      }
    }

    poseSol(0, 0); UT.dir.value.set(route[0], route[1]); UT.eau.value = S0.eau && !S0.piste ? 1 : 0; UT.r.value = T.r * 3;

    // ----- La caméra : un peu en avant et sur le côté, là où le terrain ne cache rien. Elle suit l'épave des yeux, puis tourne lentement -----
    const etroit = clamp((innerWidth / innerHeight) * 1.15, 0.5, 1); // téléphone tenu debout : on recule, sinon l'avion dépasse des deux côtés
    const D = (clamp(taille * 1.25 + 16, 26, 95) * (enAir ? 1.15 : 1)) / Math.sqrt(etroit), droite = [route[1], -route[0], 0], bas0 = [0, 0, choc || enAir ? vol.z : Math.min(vol.z, S0.h + 1)], Vh = Math.hypot(v0[0], v0[1]);
    const cache2 = (c, b) => { let h = 0; for (const u of [0.25, 0.5, 0.75, 1]) { const x = lerp(b[0], c[0], u), y = lerp(b[1], c[1], u); h = Math.max(h, Math.max(sol(x, y).h, toitDe && u > 0.3 ? toitDe(x, y) : -1e9) + 2 - lerp(b[2] + 2, c[2], u)); } return h; };
    const cam = { s: 1, f: 0.3, a: 0 }, essaie = (s, f) => [droite[0] * s * D * 0.86 + route[0] * D * f, droite[1] * s * D * 0.86 + route[1] * D * f, bas0[2] + D * 0.24];
    { let m = 1e9; for (const [s, f] of [[1, 0.3], [-1, 0.3], [1, -0.4], [-1, -0.4]]) { const h = Math.max(0, cache2(essaie(s, f), bas0)) + (f < 0 ? 6 : 0); if (h < m - 0.5) { m = h; cam.s = s; cam.f = f; } } } // de profil et un peu devant ; face à une montagne, un peu derrière
    let oeil = essaie(cam.s, cam.f), vise = [0, 0, bas0[2] + 1], secoue = clamp((chute + (choc ? V : 0)) / 25, 0.15, 1);
    if (!choc) for (const k of [1, 0.6, 0.3]) { const e = plus(oeil, k * clamp(Vh * 0.45, 0, 60), route); if (cache2(e, bas0) <= 0) { oeil = e; break; } }
    oeil[2] += Math.max(0, cache2(oeil, bas0));

    // ----- Le temps passe -----
    let calme = 0, large = 0, frappe = enAir ? 0 : 1, lumiere = 0, dernierSol = ZERO; const mE = new THREE.Matrix4(), pE = new THREE.Vector3(), qE = new THREE.Quaternion(), kE = new THREE.Vector3(), plonge = new Set();
    function pas(dt) {
      if (!dt) return; t += dt; for (; tranche <= t * 4; tranche++) { pese -= morts.get(tranche) || 0; morts.delete(tranche); } P.pas(Math.min(dt, 0.05)); for (; lus < P.faits.length; lus++) lit(P.faits[lus]);
      // L'avion suivi par la carte, c'est la section du milieu
      const B0 = corps.B, p = P.pointe(B0, ZERO); ici = p; ici[2] = Math.max(p[2], corps.sol.h - 0.5); // sous le sol ou sous l'eau, la carte n'afficherait plus rien
      vol.x = X0 + p[0] * s0; vol.y = Y0 - p[1] * s0; vol.z = p[2]; vol.vel = corps.v.slice(); vol.V = long(corps.v); vol.vsol = Math.hypot(corps.v[0], corps.v[1]); vol.vz = corps.v[2]; vol.ax = [B0.ax[2], B0.ax[0].map((q) => -q), B0.ax[1]]; vol.N = 0; vol.vi = vol.ta = vol.V / 0.514; vol.ve = vol.V; vol.mach = 0; vol.n = vol.g = 1; vol.secoue = 0; vol.w = [0, 0, 0]; vol.sous = solDe(vol.x, vol.y); vol.h = Math.max(0, p[2] - corps.sol.h);
      const [f, r, u] = vol.ax; vol.th = Math.asin(clamp(f[2], -1, 1)) * DEG; vol.roulis = Math.atan2(-r[2], u[2]) * DEG; if (Math.hypot(f[0], f[1]) > 0.12) vol.cap = (Math.atan2(f[0], f[1]) * DEG + 360) % 360; vol.sol = corps.frotte > 0.5 && !corps.sol.eau;
      g?.maj(vol, dt, { fige: false, nuit: lumiere });
      if (!frappe && tous.some((q) => q.B === corps.B && (q.contact || q.eau > 0.1))) { frappe = 1; dernier = t; const b = corps.p; poseSol(b[0], b[1]); const s = sols[sols.length - 1]; if (!s.b) { s.b = new THREE.Mesh(s.g, trace); s.b.renderOrder = -19; s.b.frustumCulled = false; scene.add(s.b); } UT.c.value.set(0, 0); UT.eau.value = corps.sol.eau ? 1 : 0; fumee = t; if (!corps.sol.eau) for (const q of tous) if (q.B === corps.B && q.carb) allumeFeu(q, 0.5, 0.05 + 0.2 * Math.random()); }
      // Le kérosène prend feu. Deux réservoirs ouverts presque ensemble font une seule boule
      for (const e of feux.filter((x) => x.t <= t)) { if (e.fait) continue; let m = e.m; for (const k of feux) if (k !== e && !k.fait && k.t < t + 0.12 && long(plus(k.q.p, -1, e.q.p)) < T.l * 0.5) { m += k.m; k.fait = true; k.q.allume = Math.max(k.q.allume, clamp(0.4 + k.m / 900, 0.4, 1)); } e.fait = true; const o = e.q.p.slice(); o[2] = Math.max(o[2], e.q.sol.h + 1); boule(o, m, e.q.v); e.q.allume = Math.max(e.q.allume, clamp(0.4 + m / 900, 0.4, 1)); if (!e.q.sol.eau && e.q.p[2] - e.q.sol.h < T.l * 0.4 && foyers.length < 4 && m > 30) foyers.push({ p: [o[0] + e.q.v[0] * 0.12, o[1] + e.q.v[1] * 0.12, e.q.sol.h + 0.2], k: clamp(0.35 + m / 1400, 0.35, 1.2), r: clamp(0.55 * Math.cbrt(m), 1.2, 7), t }); if (!enAir && corps.B === e.q.B) corps.allume = Math.max(corps.allume, 0.5); } feux = feux.filter((x) => !x.fait);
      const dec = lerp(1, 0.07, lumiere); UT.lum.value = dec; UT.t.value = t; matS.color.setScalar(dec); let frotteMax = 0; const fument = new Set(tous.filter((q) => q.allume > 0.03).sort((x, y) => y.allume * y.m - x.allume * x.m).slice(0, Math.max(1, 4 - foyers.length)));
      for (const q of tous) {
        const B = q.B, V2 = long(q.v), b = q.bas && vers(q.bas), fort = clamp(q.m / (a.m * 0.3), 0.12, 1), demi = CHOCS.coque(q.nom) ? T.r : 0.6 * tx, eau = q.sol.eau; froisse(q); if (!q.jambe || q.B.S.length < 3) sillon(q); frotteMax = Math.max(frotteMax, eau ? 0 : q.frotte * fort);
        if (g && b && !eau && q.choc > 2.5) { // le choc soulève la terre : plus il est fort, plus elle part haut, et vers l'avant
          const k = clamp(q.choc / 45, 0.05, 1); for (let i = debit(`c${q.nom}`, 520 * k * (0.3 + fort), dt); i > 0; i--) { const u2 = Math.random() * 6.283, v = q.choc * (0.1 + 0.3 * Math.random()); grain([b[0] + Math.cos(u2) * demi, b[1] + Math.sin(u2) * demi, b[2] + 0.2], [Math.cos(u2) * v + q.v[0] * (0.2 + 0.5 * Math.random()), Math.sin(u2) * v + q.v[1] * (0.2 + 0.5 * Math.random()), 1.5 + v * 1.3 * Math.random()], 1.4 + Math.random() * 2.4, 0.5 * tx, (2 + 5 * k + 2.5 * Math.random()) * tx, q.sol.piste || q.sol.toit ? beton : Math.random() < 0.5 ? terre : [0.3, 0.25, 0.19], 0.55); }
          if (t - bang > 0.25 && q.choc > 4) { son(520, clamp(q.choc / 9, 0.6, 2.4), 0.9); secoue = Math.max(secoue, clamp(q.choc / 20, 0.2, 0.9)); }
        }
        if (g && b && q.frotte > 5 && !eau) { // il racle : étincelles sur la piste, poussière et terre ailleurs
          const k = clamp(q.frotte / 45, 0.1, 1), dur = q.sol.piste || q.sol.toit; if (dur) for (let i = debit(`e${q.nom}`, 190 * k * fort, dt); i > 0; i--) { const re = -dt * Math.random(); grain([b[0] + alea(demi * 0.5) + q.v[0] * re, b[1] + alea(demi * 0.5) + q.v[1] * re, b[2] + 0.1], [q.v[0] * (0.35 + 0.5 * Math.random()) + alea(3), q.v[1] * (0.35 + 0.5 * Math.random()) + alea(3), 0.6 + Math.random() * 4.2], 0.25 + Math.random() * 0.55, 0.09, 0.05, [1, 1, 1], 2.95); }
          for (let i = debit(`p${q.nom}`, (dur ? 22 : 75) * (0.3 + k) * (0.4 + fort), dt); i > 0; i--) { const re = -dt * Math.random(); grain([b[0] + alea(demi) + q.v[0] * re, b[1] + alea(demi) + q.v[1] * re, b[2] + 0.3], [q.v[0] * 0.25 + alea(3), q.v[1] * 0.25 + alea(3), 0.8 + Math.random() * (dur ? 1.5 : 6 * k + 1)], 1.5 + Math.random() * 1.8, 0.5 * tx, (2.5 + 3 * Math.random()) * tx, bois(q.sol), dur ? 0.26 : 0.5); }
        }
        if (eau && q.eau > 0.02) {
          if (q.choc > 7 && !plonge.has(q) && plonge.size < 5) { const dejaPres = [...plonge].some((x) => t - x.tPlonge < 0.5 && long(plus(x.p, -1, q.p)) < T.l * 0.35); plonge.add(q); q.tPlonge = t; if (!dejaPres) { gerbe(q.bas || q.p, clamp(0.25 + q.choc / 42 + V2 / 260, 0.3, 1.7) * clamp(tx, 0.5, 1.2) * (0.5 + 0.5 * fort), q.v, V2 > 60 ? T.l * 0.3 : 0); son(620, clamp(q.choc / 9, 0.8, 2), 1.9); son(300, 0.9, 2.4, 260); dernier = t; secoue = Math.max(secoue, clamp(q.choc / 30, 0.25, 1)); } }
          if (g && V2 > 2.5) { // l'eau s'ouvre en deux rideaux, de chaque côté
            const k = clamp(V2 / 45, 0.05, 1), d = norme([q.v[1], -q.v[0], 0]), c = b || vers(q.p); for (let i = debit(`o${q.nom}`, 210 * k * (0.35 + fort), dt); i > 0; i--) { const s = Math.random() < 0.5 ? -1 : 1, w = V2 * (0.12 + 0.28 * Math.random()), re = -dt * Math.random(); grain([c[0] + d[0] * s * demi * 0.8 + q.v[0] * re + alea(tx), c[1] + d[1] * s * demi * 0.8 + q.v[1] * re + alea(tx), q.sol.h - ici[2] + 0.2], [q.v[0] * 0.45 + d[0] * s * w, q.v[1] * 0.45 + d[1] * s * w, 1.5 + V2 * 0.24 * Math.random()], 0.8 + Math.random() * 1.1, 0.35 * tx, (1.2 + 3 * k + 1.5 * Math.random()) * tx, EAU, 0.55); }
          }
        }
        if (q.eau > 0.35) q.allume = Math.max(0, q.allume - dt * 0.8);
        if (g && q.allume > 0.03) { // il brûle : des flammes, et une fumée noire qui monte avec le vent
          const k = q.allume * tx * (0.45 + 0.55 * fort), c = vers(q.p), vit = V2 > 12 ? 0.84 : 0.15, l = [q.t[0] * 0.2, q.t[2] * 0.2].map((x) => Math.min(x, 3.5)); c[2] = Math.max(c[2], q.sol.h - ici[2] + 0.3);
          for (let i = debit(`f${q.nom}`, 46 * (0.4 + k) + V2 * 0.5, dt); i > 0; i--) { const e = alea(l[0]), h = alea(l[1]), re = -dt * Math.random(); grain([0, 1, 2].map((j) => c[j] + B.ax[0][j] * e + B.ax[2][j] * h + q.v[j] * re + (j === 2 ? 0.2 : 0)), [q.v[0] * vit + alea(1) + vent[0] * 0.3, q.v[1] * vit + alea(1) + vent[1] * 0.3, q.v[2] * vit * (V2 > 12 ? 1 : 0) + 2.5 + Math.random() * 4.5 * k], 0.5 + Math.random() * 0.7, 0.9 * k + 0.25, (0.9 + 1.5 * Math.random()) * k + 0.2, [1, 1, 1], 2.72); }
          if (fument.has(q)) for (let i = debit(`s${q.nom}`, 13 * (0.35 + k) + V2 * 1.2, dt); i > 0; i--) { const re = -dt * Math.random(); grain([c[0] + alea(1) + q.v[0] * re, c[1] + alea(1) + q.v[1] * re, c[2] + 1.2 * k + q.v[2] * re], [q.v[0] * 0.06 + vent[0] * 0.9 + alea(0.7), q.v[1] * 0.06 + vent[1] * 0.9 + alea(0.7), 3.5 + Math.random() * 4.5 * (0.5 + k)], 6 + Math.random() * 7, 1.1 * k + 0.4 + V2 * 0.02, (5 + 7 * Math.random()) * (0.35 + k * 0.75), NOIR, 4.6); }
        }
        const X = B.ax, o = P.pointe(B, ZERO); q.g.matrix.set(X[0][0], X[1][0], X[2][0], o[0] - ici[0], X[0][1], X[1][1], X[2][1], o[1] - ici[1], X[0][2], X[1][2], X[2][2], o[2] - ici[2], 0, 0, 0, 1); q.g.matrixWorldNeedsUpdate = true;
      }
      for (const [n, e] of foyers.entries()) { // le kérosène répandu brûle sur place : des flammes hautes et une colonne noire
        if (!g) break; const k = e.k * tx * (1 - 0.35 * doux(6, 25, t - e.t)) * doux(0, 0.5, t - e.t), c = vers(e.p), au = () => { const u = Math.random() * 6.283, d = e.r * Math.sqrt(Math.random()); return [Math.cos(u) * d, Math.sin(u) * d]; };
        for (let i = debit(`F${n}`, 60 * (0.3 + k), dt); i > 0; i--) { const [x, y] = au(); grain([c[0] + x, c[1] + y, c[2]], [alea(0.8) - x * 0.25 + vent[0] * 0.4, alea(0.8) - y * 0.25 + vent[1] * 0.4, 3 + Math.random() * 6 * k], 0.6 + Math.random() * 0.9, 0.9 * k + 0.3, (1.3 + 2 * Math.random()) * k + 0.3, [1, 1, 1], 2.78); }
        for (let i = debit(`S${n}`, (foyers.length > 2 ? 10 : 15) * (0.35 + k), dt); i > 0; i--) { const [x, y] = au(); grain([c[0] + x * 0.6, c[1] + y * 0.6, c[2] + 2.5 * k], [vent[0] * 0.9 + alea(0.8), vent[1] * 0.9 + alea(0.8), 4 + Math.random() * 5 * (0.5 + k)], 7 + Math.random() * 7, 1.5 * k + 0.4, (6 + 8 * Math.random()) * (0.35 + k * 0.75), NOIR, 4.68); }
      }
      if (frotteMax > 5 && t - bang > 0.5 && t - racle > 0.3) { racle = t; bruits?.coup(1500 + 700 * Math.random(), clamp(frotteMax / 90, 0.08, 0.5), 0.55); } // la tôle qui racle
      E.forEach((e, i) => {
        if (!e.pose) { e.v[2] -= G * dt; const k = 1 - 0.35 * dt; for (let j = 0; j < 3; j++) { e.v[j] *= k; e.p[j] += e.v[j] * dt; } e.r.x += e.w[0] * dt; e.r.y += e.w[1] * dt; e.r.z += e.w[2] * dt; const S = sol(e.p[0], e.p[1]); if (e.p[2] < S.h + 0.04) { if (S.eau && !S.piste) { e.k *= 0.97; e.v = [e.v[0] * 0.8, e.v[1] * 0.8, -0.3]; if (e.p[2] < S.h - 1.5) e.pose = true; } else { e.p[2] = S.h + 0.04; if (Math.abs(e.v[2]) < 1.2) { e.pose = long(e.v) < 1.5; e.v = [e.v[0] * 0.86, e.v[1] * 0.86, 0]; e.w = e.w.map((q) => q * 0.7); } else { e.v = [e.v[0] * 0.7, e.v[1] * 0.7, -e.v[2] * 0.3]; e.w = e.w.map((q) => q * 0.7); } } } }
        eclats.setMatrixAt(i, mE.compose(pE.set(e.p[0] - ici[0], e.p[1] - ici[1], e.p[2] - ici[2]), qE.setFromEuler(e.r), kE.setScalar(e.k)));
      }); eclats.instanceMatrix.needsUpdate = true;
      ombres.forEach(ombre);
      const c0 = corps.p, der = sols[sols.length - 1]; if (frappe && Math.max(Math.abs(c0[0] - der.cx), Math.abs(c0[1] - der.cy)) > der.W * 0.55) poseSol(c0[0] + corps.v[0] * 0.5, c0[1] + corps.v[1] * 0.5);
      for (const q of sols) { q.a.position.set(q.cx - ici[0], q.cy - ici[1], -ici[2]); q.b?.position.copy(q.a.position); } sillons.position.set(-ici[0], -ici[1], -ici[2]);
      const age = t - (enAir || brule ? fumee || 1e9 : 0); UT.k.value = pont ? 0 : UT.eau.value ? doux(0, 0.6, age) * (1 - 0.6 * doux(6, 14, age)) : brule ? doux(0, 0.35, age) * 0.9 : 0; if (UT.eau.value) UT.r.value = T.aile * (0.6 + 0.9 * (1 - Math.exp(-Math.max(0, age) / 1.6))); UT.lg.value = UT.eau.value ? Math.max(0.01, Math.min(taille * 1.6, Math.max(0, corps.p[0] * route[0] + corps.p[1] * route[1]))) : 0.01;
      const lw = long(B0.w); calme = (long(corps.v) < 1.6 && lw < 0.5) || (corps.eau > 0.2 && long(corps.v) < 3) ? calme + dt : 0;
      // Caméra
      secoue *= Math.exp(-dt / 0.45); cam.a += dt * 0.07 * cam.s; const vx = clamp(long(corps.v) / 40, 0, 1), bz = Math.max(corps.p[2], corps.sol.h - 1); large = lerp(large, corps.broye && foyers.length ? 1 : 0, part(dt, 0.8)); const cf = foyers[0]?.p || corps.p, b = lerp3(corps.p, cf, 0.55 * large); for (let i = 0; i < 3; i++) vise[i] += ((i === 2 ? bz + 1 : b[i]) + corps.v[i] * 0.12 - vise[i]) * part(dt, 0.16);
      const ca = Math.cos(cam.a), sa = Math.sin(cam.a), o = essaie(cam.s, cam.f), ou = [o[0] * ca - o[1] * sa + b[0], o[0] * sa + o[1] * ca + b[1], bz + D * (enAir && !frappe ? 0.16 : 0.24)], tc = enAir && !frappe ? 0.5 : lerp(1.5, 0.95, vx);
      for (let i = 0; i < 3; i++) oeil[i] += (ou[i] - oeil[i]) * part(dt, tc); if (enAir && !frappe) for (let i = 0; i < 3; i++) oeil[i] += corps.v[i] * dt * 0.82;
      const hc = cache2(oeil, vise); if (hc > 0) oeil[2] += hc * part(dt, 0.25); oeil[2] = Math.max(oeil[2], sol(oeil[0], oeil[1]).h + 2.2, toitDe ? toitDe(oeil[0], oeil[1]) + 2.2 : -1e9);
    }
    function camera() {
      const p = vers(oeil), v = norme([vise[0] - oeil[0], vise[1] - oeil[1], vise[2] - oeil[2]]), q = performance.now() / 1000, k = 0.012 * secoue + 0.0011, loin = long([vise[0] - oeil[0], vise[1] - oeil[1], vise[2] - oeil[2]]);
      return { pos: p, fwd: [v[0] + k * Math.sin(q * 31), v[1] + k * Math.cos(q * 37), v[2] + k * Math.sin(q * 43)], up: [0, 0, 1], fov: clamp(2 * Math.atan((taille * 0.62 + 5) / loin / etroit) * DEG, 16, etroit < 1 ? 68 : 48), sol: sol(oeil[0], oeil[1]).h };
    }
    return {
      pas: (dt, nuit = 0) => { lumiere = nuit; pas(dt); }, camera, mer, tous, physique: P, get t() { return t; },
      get grave() { const n = solide(); return corps.broye || n > 3 ? 2 : n ? 1 : 0; }, // 2 : l'avion est détruit ; 1 : il a perdu des morceaux ; 0 : il reste entier
      // Le moment de montrer la carte de fin : quand tout s'est calmé, ou au bout d'un moment
      get fini() { return enAir ? (frappe ? t - fumee > 5.5 : t > 16) : (calme > 1.6 && t > (mer ? 6.5 : 4.5) && t - dernier > 2.5) || (corps.broye && t > 6.5 && t - dernier > 4) || t > 14; },
      jette() { root.visible = true; if (ombreAvion) vue.marks.add(ombreAvion); for (const o of ombres) o.m.removeFromParent(); for (const q of tous) q.g.removeFromParent(); for (const q of sols) { q.a.removeFromParent(); q.b?.removeFromParent(); q.g.dispose(); } eclats.removeFromParent(); sillons.removeFromParent(); for (const j of jetables) j.dispose(); },
    };
  }
  return { cree };
})();
