'use strict';
/* =====================================================================
   Simulateur de vol : ce qui arrive à l'avion dans un accident

   L'animation dépend de ce qui s'est passé : la vitesse, l'angle, et ce qui a été touché (la terre, la piste, la mer, un immeuble, un autre avion).
   Le modèle 3D est coupé pour de bon, triangle par triangle : nez, queue, ailes, moteurs et train deviennent des morceaux séparés. Chacun est un
   solide, avec sa masse et son inertie : il tombe, rebondit, frotte, tourne, flotte ou coule. Flammes, fumée, poussière et gerbes d'eau sont des
   grains de sensations.js. Aucune personne n'est montrée.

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
  //  morceaux : ce qui se détache. { nez, queue, gauche, droite : où couper } en mètres, { moteurs: [numéros] }, { train: vrai }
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

  function coupe(THREE, T, casse, moteurs, trains) {
    const { L, l, r, bout } = T, sortie = new Map(), dent = r * 0.34, zQ = casse.queue ?? bout + l * 0.3;
    const bosse = (x, y) => { const o = Math.atan2(y, x); return dent * (0.45 * Math.sin(o * 3 + 1.3) + 0.3 * Math.sin(o * 8 + 2 * Math.sin(o * 2)) + 0.35 * Math.sin(o * 21 + 3 * Math.sin(o * 5))); }; // le métal se déchire : la coupe n'est pas droite
    const plans = []; // [nom du morceau qui part, fonction positive du côté qui reste, condition]
    if (casse.queue != null) plans.push(['queue', (x, y, z) => z - casse.queue + bosse(x, y)]);
    if (casse.nez != null) plans.push(['nez', (x, y, z) => casse.nez - z + bosse(x, y)]);
    if (casse.avant != null) plans.push(['avant', (x, y, z) => casse.avant - z + bosse(y, x)]);
    if (casse.arriere != null) plans.push(['arriere', (x, y, z) => z - casse.arriere + bosse(-x, y)]);
    for (const [nom, s] of [['boutG', 1], ['boutD', -1]]) if (casse[nom] != null) plans.push([nom, (x, y, z) => casse[nom] - s * x + 0.5 * dent * Math.sin(z * 2.3), (z) => z > zQ - 0.5]);
    if (casse.gauche != null) plans.push(['gauche', (x, y, z) => casse.gauche - x + 0.5 * dent * Math.sin(z * 3.1), (z) => z > zQ - 0.5]);
    if (casse.droite != null) plans.push(['droite', (x, y, z) => casse.droite + x + 0.5 * dent * Math.sin(z * 2.7), (z) => z > zQ - 0.5]);
    const prend = (nom) => { let q = sortie.get(nom); if (!q) sortie.set(nom, (q = { nom, pieces: [], bords: [], P: [] })); return q; };
    for (const { o, M } of L) {
      const train = trains.findIndex((g) => { for (let p = o; p; p = p.parent) if (p === g) return true; return false; });
      const geo = o.geometry, A = geo.attributes, n = A.position.count, v = new THREE.Vector3(), X = new Float32Array(n * 3), idx = geo.index, nt = (idx ? idx.count : n) / 3;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(M); X[i * 3] = v.x; X[i * 3 + 1] = v.y; X[i * 3 + 2] = v.z; }
      if (train < 0 && !plans.length && !moteurs.length) { prend('corps').pieces.push({ o, M, geo }); echantillon(prend('corps').P, X, 200); continue; }
      if (train >= 0) { prend(`train${train}`).pieces.push({ o, M, geo }); echantillon(prend(`train${train}`).P, X, 40); continue; }
      const noms = Object.keys(A), ajout = noms.map(() => []), XA = [], listes = new Map(), D = plans.map((p) => { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = p[1](X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); return d; });
      const xyz = (i) => (i < n ? [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]] : XA[i - n]), val = (k, i, c) => (i < n ? A[noms[k]].getComponent(i, c) : ajout[k][(i - n) * A[noms[k]].itemSize + c]);
      const entre = (i, j, u) => { const id = n + XA.length, a = xyz(i), b = xyz(j); XA.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]); noms.forEach((_, k) => { const s = A[noms[k]].itemSize, V = []; for (let c = 0; c < s; c++) V.push(lerp(val(k, i, c), val(k, j, c), u)); ajout[k].push(...V); }); return id; };
      const pose = (nom, P) => { let q = listes.get(nom); if (!q) listes.set(nom, (q = [])); for (let i = 1; i < P.length - 1; i++) q.push(P[0], P[i], P[i + 1]); };
      for (let t = 0; t < nt; t++) {
        let P = [0, 1, 2].map((c) => (idx ? idx.getX(t * 3 + c) : t * 3 + c)); const C = [0, 1, 2].map((c) => (X[P[0] * 3 + c] + X[P[1] * 3 + c] + X[P[2] * 3 + c]) / 3);
        const mot = moteurs.find((e) => Math.abs(C[0] - e.x) < e.r * 1.35 && Math.abs(C[1] - e.y) < e.r * 1.4 && C[2] < e.avant && C[2] > e.arriere); if (mot) { pose(mot.nom, P); continue; }
        for (let k = 0; k < plans.length && P.length; k++) {
          const [nom, f, si] = plans[k]; if (si && !si(C[2])) continue;
          const d = P.map((i) => (i < n ? D[k][i] : f(...XA[i - n]))); if (d.every((q) => q >= 0)) continue; if (d.every((q) => q < 0)) { pose(nom, P); P = []; break; }
          const reste = [], part2 = [], bord = [];
          for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; (d[i] >= 0 ? reste : part2).push(P[i]); if ((d[i] >= 0) !== (d[j] >= 0)) { const id = entre(P[i], P[j], d[i] / (d[i] - d[j])); reste.push(id); part2.push(id); bord.push(XA[id - n]); } }
          pose(nom, part2); if (bord.length === 2) { prend(nom).bords.push(['corps', ...bord]); prend('corps').bords.push([nom, ...bord]); } P = reste;
        }
        if (P.length) pose('corps', P);
      }
      // Mêmes points pour tous les morceaux, avec ceux de la coupe en plus : seul l'ordre des triangles change
      const neuf = {}; noms.forEach((nom, k) => { const a = A[nom], s = a.itemSize, F = new Float32Array((n + XA.length) * s); for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) F[i * s + c] = a.getComponent(i, c); F.set(ajout[k], n * s); neuf[nom] = new THREE.BufferAttribute(F, s); });
      for (const [nom, I] of listes) { const g = new THREE.BufferGeometry(); for (const k in neuf) g.setAttribute(k, neuf[k]); g.setIndex(I); const q = prend(nom); q.pieces.push({ o, M, geo: g, neuf: true }); for (let i = 0; i < I.length; i += Math.max(3, Math.floor(I.length / 260))) q.P.push(xyz(I[i]));
        for (let i = 0, k = 3 * Math.max(1, Math.floor(I.length / 2400)); i < I.length; i += k) { const [a, b, c] = [xyz(I[i]), xyz(I[i + 1]), xyz(I[i + 2])], aire = (long(croix(plus(b, -1, a), plus(c, -1, a))) * k) / 6; q.aire = (q.aire || 0) + aire; q.C ??= [0, 0, 0]; for (let j = 0; j < 3; j++) q.C[j] += (aire * (a[j] + b[j] + c[j])) / 3; } // le centre de gravité : celui de la tôle
      }
    }
    return [...sortie.values()];
  }
  const echantillon = (P, X, k) => { for (let i = 0; i < X.length / 3; i += Math.max(1, Math.floor(X.length / 3 / k))) P.push([X[i * 3], X[i * 3 + 1], X[i * 3 + 2]]); };

  // Bouche l'ouverture d'une coupe : un fond sombre, un peu en creux, aux bords déchirés
  function bouchon(THREE, q, mat, creux) {
    const P = [], C = [];
    for (const nom of new Set(q.bords.map((b) => b[0]))) {
      const B = q.bords.filter((b) => b[0] === nom), c = [0, 0, 0]; if (B.length < 6) continue; for (const [, a, b] of B) for (let i = 0; i < 3; i++) c[i] += (a[i] + b[i]) / (2 * B.length);
      const vers = norme(plus(q.centre, -1, c)), fond = plus(c, creux, vers);
      for (const [, a, b] of B) { const l = 0.02 + 0.06 * Math.random(); P.push(...a, ...b, ...fond); C.push(l, l, l * 0.95, l, l, l * 0.95, 0.004, 0.004, 0.004); }
    }
    if (!P.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return new THREE.Mesh(g, mat);
  }

  // ---------------------------------------------------------------------
  // Un morceau : un solide qui a une masse, une inertie et quelques points qui touchent le sol
  // ---------------------------------------------------------------------
  function solide(q, masse) {
    const b = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]], c = [0, 0, 0]; for (const p of q.P) for (let i = 0; i < 3; i++) { b[i][0] = Math.min(b[i][0], p[i]); b[i][1] = Math.max(b[i][1], p[i]); c[i] += p[i] / q.P.length; }
    if (q.aire) for (let i = 0; i < 3; i++) c[i] = q.C[i] / q.aire;
    const t = b.map(([a, z]) => Math.max(0.25, z - a)), pts = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) { if (!x && !y && !z) continue; let m = -1e9, k = null; for (const p of q.P) { const d = ((p[0] - c[0]) * x) / t[0] + ((p[1] - c[1]) * y) / t[1] + ((p[2] - c[2]) * z) / t[2]; if (d > m) { m = d; k = p; } } if (k && !pts.includes(k)) pts.push(k); }
    const I = [[1, 2], [0, 2], [0, 1]].map(([i, j]) => (masse / 14) * (t[i] * t[i] + t[j] * t[j]));
    return { nom: q.nom, centre: c, taille: t, pts: pts.map((p) => p.map((x, i) => x - c[i])), m: masse, I, air: 0.6 * ((t[0] * t[2] + t[0] * t[1] + t[1] * t[2]) / 3) / masse, p: [0, 0, 0], v: [0, 0, 0], w: [0, 0, 0], ax: null, frotte: 0, eau: 0, choc: 0, bas: null };
  }
  const monde = (B, q) => [0, 1, 2].map((i) => B.ax[0][i] * q[0] + B.ax[1][i] * q[1] + B.ax[2][i] * q[2]);
  const freineTour = (B, a) => { const o = [0, 0, 0]; for (let i = 0; i < 3; i++) { const k = dot(a, B.ax[i]) / B.I[i]; for (let j = 0; j < 3; j++) o[j] += B.ax[i][j] * k; } return o; }; // moment -> accélération de rotation
  function pousse(B, r, J) { for (let i = 0; i < 3; i++) B.v[i] += J[i] / B.m; const t = freineTour(B, croix(r, J)); for (let i = 0; i < 3; i++) B.w[i] += t[i]; }
  const inertie = (B, r, n) => 1 / (1 / B.m + dot(croix(freineTour(B, croix(r, n)), r), n));
  function avance(B, dt, sol, temps) {
    if (B.sol?.eau && B.p[2] < B.sol.h - 40) return; // déjà loin sous la surface
    const V = long(B.v); B.v[2] -= G * dt; const fr = 1 / (1 + 0.6 * B.air * V * dt); for (let i = 0; i < 3; i++) { B.v[i] *= fr; B.w[i] *= 1 - 0.12 * dt; }
    const S = B.sol = sol(B.p[0], B.p[1]), n = norme([-S.pente[0], -S.pente[1], 1]); let prof = 0, mouille = 0; B.frotte = 0; B.bas = null;
    const R = B.pts.map((q) => monde(B, q));
    for (let tour = 0; tour < (S.eau ? 1 : 2); tour++) for (const r of R) {
      const e = S.h + S.pente[0] * r[0] + S.pente[1] * r[1] - B.p[2] - r[2]; if (e <= 0) continue;
      const vp = plus(B.v, 1, croix(B.w, r)), vn = dot(vp, n);
      if (S.eau) { // l'eau : elle freine fort ce qui va vite, porte le morceau, puis le remplit
        mouille++; const k = B.m / R.length, l = long(vp), porte = lerp(1.9, 0.55, doux(B.coule, B.coule + 7, temps)) * clamp(e / (0.35 * Math.min(...B.taille) + 0.25), 0, 1.25), f = Math.min(0.5, dt * (1.1 + l * 0.13));
        pousse(B, r, [-vp[0] * k * f, -vp[1] * k * f, k * (G * porte * dt - vp[2] * Math.min(0.5, dt * (2.4 + Math.abs(vp[2]) * 0.55)))]);
        if (l > (B.fort || 0)) { B.fort = l; B.bas = plus(B.p, 1, r); } continue;
      }
      if (e > prof) { prof = e; B.bas = plus(B.p, 1, r); } if (vn >= 0) continue;
      const j = (-(1 + (vn < -6 ? 0.1 : 0.04)) * vn * inertie(B, r, n)) / 2.2, vt = plus(vp, -vn, n), lt = long(vt); pousse(B, r, n.map((q) => q * j)); B.choc = Math.max(B.choc, -vn);
      if (lt > 0.05) { const t = vt.map((q) => -q / lt), jt = Math.min(B.adhere * j, (lt * inertie(B, r, t)) / 2); pousse(B, r, t.map((q) => q * jt)); B.frotte = Math.max(B.frotte, lt); }
    }
    if (prof > 0.02) B.p[2] += Math.min(prof * 0.35, 0.25);
    if (mouille) { const k = 1 - Math.min(0.5, dt * 1.6 * (mouille / R.length)); for (let i = 0; i < 3; i++) B.w[i] *= k; B.eau = mouille / R.length; } else { B.eau = 0; if (prof > 0 && long(B.v) < 1.2) for (let i = 0; i < 3; i++) { B.w[i] *= 1 - 4 * dt; B.v[i] *= 1 - 3 * dt; } }
    B.fort = 0; const lw = long(B.w); if (lw > 9) B.w = B.w.map((q) => (q * 9) / lw);
    for (let i = 0; i < 3; i++) B.p[i] += B.v[i] * dt;
    const a = lw * dt; if (a > 1e-7) { const k = norme(B.w), c = Math.cos(a), s = Math.sin(a), t = (u) => { const x = croix(k, u), d = dot(k, u) * (1 - c); return [0, 1, 2].map((i) => u[i] * c + x[i] * s + k[i] * d); }; const Z = norme(t(B.ax[2])), Y0 = t(B.ax[1]), Y = norme(plus(Y0, -dot(Y0, Z), Z)); B.ax = [croix(Y, Z), Y, Z]; }
  }

  // =====================================================================
  // L'accident. raison : celle de vol.js ou du simulateur ; moteurs : d'où sortent les gaz (pannes.js) ; grains : fumée et flammes
  // =====================================================================
  function cree({ THREE, vue, O, vol, raison, sol: solDe, grains, moteurs = [], bruits, pont = null, mur = () => false, mobile = false }) {
    const { a } = vol, s0 = O.perMetre(O.latOf(vol.y)), X0 = vol.x, Y0 = vol.y, root = vue.root; root.visible = true; grains?.maj(vol, 0, { fige: false });
    const T = mesures(THREE, root), [F, R, U] = vol.ax, V = long(vol.vel);
    // Le sol autour de l'accident. Contre la coque d'un navire, c'est la mer qui compte, pas le pont
    const sol = (e, n) => (pont ? { h: 0, pente: [0, 0], eau: true, piste: null } : solDe(X0 + e * s0, Y0 - n * s0)), S0 = sol(0, 0), n0 = norme([-S0.pente[0], -S0.pente[1], 1]);
    const chute = Math.max(0, -dot(vol.vel, n0), raison === 'eau' || !vol.contact ? 0 : vol.contact.descente), combat = a.famille === 'chasse' || a.famille === 'ecole', petit = a.famille === 'leger' || a.famille === 'rapide', enAir = raison === 'collision' || raison === 'feu', choc = /immeuble|ilot|navire/.test(raison), mer = Boolean(S0.eau && !S0.piste) && !choc && !enAir, taille = Math.max(T.l, T.aile * 2);
    // Trois gravités : 2, l'avion se disloque ; 1, il perd des morceaux et glisse ; 0, il reste presque entier
    const grave = choc && V > 25 ? 2 : enAir ? 1 : mer ? (chute > 11 || V > 105 ? 2 : chute > 5 || V > 62 ? 1 : 0) : raison === 'relief' ? (V > 48 || chute > 12 ? 2 : 1) : chute > 15 || (F[2] < -0.3 && V > 50) ? 2 : chute > 6.5 || raison === 'aile' || (V > 50 && (chute > 4.3 || /hors-piste|nez/.test(raison))) ? 1 : 0;
    const feu = !petit || grave === 2 ? (grave === 2 ? 1 : grave && !mer && V > 32 ? 0.5 : 0) : 0, cote = vol.roulis > 0 ? 'droite' : 'gauche', xRacine = T.r * (combat ? 1.5 : 1.7), xMilieu = T.aile * 0.5, casse = {};
    if (grave === 2) { Object.assign(casse, { nez: T.nez - T.l * (combat ? 0.36 : 0.31), gauche: lerp(xRacine, xMilieu, Math.random() * 0.5), droite: lerp(xRacine, xMilieu, Math.random() * 0.5) }); if (!combat || V > 110) casse.queue = T.bout + T.l * (petit || combat ? 0.36 : 0.28); if (V > 85 && !petit && !combat) Object.assign(casse, { avant: T.nez - T.l * 0.46, arriere: T.bout + T.l * 0.41 }); if (V > 75) casse.boutG = casse.boutD = T.aile * 0.68; } // plus le choc est fort, plus il y a de morceaux
    else if (enAir) { casse[cote] = lerp(xRacine, xMilieu, 0.5); if (!combat && Math.random() < 0.5) casse.queue = T.bout + T.l * 0.26; }
    else if (grave === 1) { if (raison === 'aile') casse[cote] = xMilieu; else if (raison !== 'ventre-dur' || V > 60) casse[Math.random() < 0.5 ? 'gauche' : 'droite'] = lerp(xRacine, xMilieu, 0.6 + 0.4 * Math.random()); if (!combat && (chute > 9 || mer)) casse.queue = T.bout + T.l * 0.27; }
    const pods = moteurs.filter((e) => e.o && /^soufflante/.test(e.o.name) && Math.abs(e.x) > T.r * 1.15).map((e, i) => { const z = e.o.position.z * root.scale.z; return { nom: `moteur${i}`, x: e.x, y: e.y, r: e.r, avant: z + e.r * 0.9, arriere: z - e.r * 4.6 }; }).filter(() => grave === 2 || Math.random() < (grave === 1 ? 0.5 : 0.15));
    const trains = a.fixe || vol.trainK > 0.5 ? vue.gear.slice() : [], tientTrain = raison === 'collision' || (raison === 'aile' && grave < 1);
    const pieces = coupe(THREE, T, casse, pods, tientTrain ? [] : trains), noir = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }), jetables = [noir], scene = vue.scene;
    const M = a.m, poids = { corps: 0.5, nez: 0.13, avant: 0.1, arriere: 0.1, queue: 0.1, gauche: 0.1, droite: 0.1, boutG: 0.03, boutD: 0.03 }, groupes = [];
    for (const q of pieces) {
      if (!q.P.length) continue; const masse = M * (poids[q.nom] ?? (q.nom.startsWith('train') ? 0.012 : 0.045)), B = solide(q, masse), g = new THREE.Group(), recule = new THREE.Matrix4().makeTranslation(-B.centre[0], -B.centre[1], -B.centre[2]); q.centre = B.centre;
      for (const { o, M: m, geo, neuf } of q.pieces) { const c = new THREE.Mesh(geo, o.material); c.matrixAutoUpdate = false; c.matrix.multiplyMatrices(recule, m); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; c.renderOrder = o.renderOrder; g.add(c); if (neuf) jetables.push(geo); }
      const b = bouchon(THREE, q, noir, T.r * (/gauche|droite|bout/.test(q.nom) ? 0.1 : 0.55)); if (b) { b.matrixAutoUpdate = false; b.matrix.copy(recule); b.frustumCulled = false; g.add(b); jetables.push(b.geometry); }
      g.matrixAutoUpdate = false; scene.add(g); groupes.push(g); B.g = g; q.B = B;
      // Départ : là où était l'avion, à sa vitesse. Puis le choc écarte les morceaux
      B.ax = [R.map((x) => -x), U.slice(), F.slice()]; const c = monde(B, B.centre); B.p = [c[0], c[1], vol.z + c[2]]; B.w = [0, 1, 2].map((i) => vol.w[0] * F[i] + vol.w[1] * R[i] - vol.w[2] * U[i]); B.v = plus(vol.vel, 1, croix(B.w, c));
      B.adhere = S0.piste ? 0.42 : grave === 2 ? 0.95 : 0.62; B.coule = { corps: 7, queue: 5, nez: 4 }[q.nom] ?? 3.5; B.allume = 0; // la terre molle arrête vite
    }
    const corps = pieces.find((q) => q.nom === 'corps').B, tous = pieces.filter((q) => q.B).map((q) => q.B), P0 = [0, 0, vol.z], k2 = grave === 2 ? 1 : 0.35;
    for (const B of tous) {
      const ecart = plus(B.p, -1, P0), e = norme(ecart), f = B === corps ? 0.25 : 1;
      if (choc) { const vh = Math.hypot(B.v[0], B.v[1]); B.v = [-B.v[0] * (0.03 + 0.1 * Math.random()) + alea(3), -B.v[1] * (0.03 + 0.1 * Math.random()) + alea(3), Math.min(B.v[2], 0) * 0.3 + Math.random() * 0.07 * vh]; } // contre un mur : tout s'arrête, puis retombe devant
      else if (!enAir && grave === 2) { const vn = dot(B.v, n0), garde = (B === corps ? 0.8 : 1) * (mer ? lerp(0.2, 0.45, Math.random()) : lerp(0.32, 0.62, Math.random())) * (1 - 0.35 * doux(0.3, 0.9, -vn / (V || 1))); B.v = plus(B.v, -vn, n0).map((q) => q * garde); B.v = plus(B.v, Math.min(7, Math.max(0, -vn) * 0.1 * Math.random()) + 1 + 2.5 * Math.random(), n0); }
      const d = (grave === 2 ? 3 + 0.03 * V : enAir ? 4 : 1.5) * f; B.v = plus(B.v, d * (0.6 + Math.random() * 0.6), [e[0], e[1], e[2] * 0.4]); B.v[2] += d * 0.2 * Math.random();
      for (let i = 0; i < 3; i++) B.w[i] += alea((B === corps ? 0.5 : B.nom.startsWith('train') || B.nom.startsWith('moteur') ? 5 : 1.7) * k2);
    }
    if (enAir) { corps.w = plus(corps.w, (cote === 'droite' ? 1 : -1) * (combat ? 3.4 : 1.1), F); corps.w[2] += alea(0.3); } // une aile en moins : il part en vrille
    if (grave === 1 && !enAir && !mer) corps.w[2] += (Math.random() < 0.5 ? -1 : 1) * (0.12 + 0.2 * Math.random()); // il ne glisse jamais tout droit
    if (raison === 'aile') corps.w[2] += cote === 'droite' ? -0.35 : 0.35; // l'aile basse accroche : le nez tourne de son côté
    for (const B of tous) if (/gauche|droite|moteur/.test(B.nom) && feu) B.allume = (mer ? 0.25 : grave === 2 ? 1 : 0.55) * (B.nom.startsWith('moteur') ? 0.5 : 0.8); if (feu) corps.allume = mer ? 0.3 : grave === 2 ? 1 : enAir ? 0.7 : 0.45;
    root.visible = false;

    // Petits morceaux de tôle
    const NE = (grave === 2 ? 70 : grave ? 30 : 12) * (mobile ? 0.5 : 1) | 0, tole = new THREE.BufferGeometry(); tole.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.3, 0.5, 0.06, -0.4, 0.1, -0.05, 0.5, 0.5, 0.06, -0.4, 0.62, 0.22, 0.3, 0.1, -0.05, 0.5], 3)); tole.computeVertexNormals();
    const matT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide }), eclats = new THREE.InstancedMesh(tole, matT, NE), teinte = new THREE.Color(), E = []; jetables.push(tole, matT, eclats); eclats.frustumCulled = false; eclats.castShadow = true; scene.add(eclats);
    for (let i = 0; i < NE; i++) { const l = Math.random(); eclats.setColorAt(i, teinte.setScalar(l < 0.45 ? 0.75 : l < 0.75 ? 0.3 : 0.05)); const B = tous[i % tous.length], q = 4 + V * 0.16; E.push({ p: plus(B.p, 1, [alea(T.r), alea(T.r), alea(T.r * 0.5)]), v: [B.v[0] * (0.5 + Math.random() * 0.8) + alea(q), B.v[1] * (0.5 + Math.random() * 0.8) + alea(q), Math.abs(B.v[2]) * 0.4 + Math.random() * q], r: new THREE.Euler(alea(3), alea(3), alea(3)), w: [alea(12), alea(12), alea(12)], k: (0.25 + Math.random() * 0.9) * clamp(T.r, 0.5, 2) * 0.55, pose: false }); }

    // ----- Le sol près de l'accident : il cache ce qui s'enfonce ou coule, et porte la trace -----
    const N = mobile ? 24 : 40; let plaque = null;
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
    function poseSol(cx, cy) { const q = fait(cx, cy); q.a = new THREE.Mesh(q.g, creux); q.b = new THREE.Mesh(q.g, trace); q.a.renderOrder = -20; q.b.renderOrder = -19; q.a.frustumCulled = q.b.frustumCulled = false; scene.add(q.a, q.b); jetables.push(q.g); sols.push(q); }

    // ----- Feu, fumée, poussière, eau -----
    let t = 0, ici = [0, 0, vol.z], fumee = 0; const g = grains, vers = (p) => [p[0] - ici[0], p[1] - ici[1], p[2] - ici[2]], vent = [vol.vent.e || 0, vol.vent.n || 0], NOIR = [0.055, 0.05, 0.048];
    const combien = (n) => Math.round(n * (mobile ? 0.45 : 1)), bois = S0.piste ? [0.5, 0.5, 0.5] : [0.5, 0.44, 0.35];
    function boule(p, r, elan = [0, 0, 0]) { // boule de feu : un éclair, des flammes qui montent en roulant, puis de la fumée noire
      if (!g) return; const q = vers(p);
      for (let i = combien(8); i > 0; i--) g.grain(q.map((x) => x + alea(r * 0.25)), [0, 0, 3], 0.16 + Math.random() * 0.12, r * 0.5, r * 0.95, [1, 1, 1], 2.95);
      for (let i = combien(95); i > 0; i--) { const d = norme([alea(), alea(), Math.random() * 1.1 - 0.1]), v = r * (0.45 + 1.15 * Math.random()); g.grain(q.map((x, j) => x + d[j] * r * 0.25 * Math.random()), [d[0] * v + elan[0] * 0.35, d[1] * v + elan[1] * 0.35, d[2] * v * 0.85 + 1.5 + r * 0.22 * Math.random()], 1.5 + Math.random() * 1.9, r * 0.1, r * (0.26 + 0.3 * Math.random()), NOIR, 2.9); }
      for (let i = combien(26); i > 0; i--) { const d = norme([alea(), alea(), Math.random() * 0.8]); g.grain(q.map((x, j) => x + d[j] * r * 0.3), [d[0] * r * 0.5 + elan[0] * 0.3, d[1] * r * 0.5 + elan[1] * 0.3, 2 + r * 0.3 * Math.random()], 0.7 + Math.random() * 0.7, r * 0.3, r * 0.55, [1, 1, 1], 2.85); } // le cœur, tout en flammes
      for (let i = combien(70); i > 0; i--) { const d = norme([alea(), alea(), Math.random()]), v = r * (1.5 + 2.6 * Math.random()); g.grain(q, [d[0] * v + elan[0] * 0.5, d[1] * v + elan[1] * 0.5, d[2] * v], 0.5 + Math.random() * 0.9, 0.16, 0.06, [1, 1, 1], 2.98); } // étincelles
    }
    function poussiere(p, r, n, elan, c = bois) { if (!g) return; const q = vers(p); for (let i = combien(n); i > 0; i--) { const u = Math.random() * 6.283, v = r * (0.5 + 1.3 * Math.random()); g.grain([q[0] + Math.cos(u) * r * 0.2, q[1] + Math.sin(u) * r * 0.2, q[2] + 0.3], [Math.cos(u) * v + elan[0] * 0.4 * Math.random(), Math.sin(u) * v + elan[1] * 0.4 * Math.random(), 1 + Math.random() * r * 0.35], 1.6 + Math.random() * 2, r * 0.07, r * (0.25 + 0.25 * Math.random()), c, 0.5); } }
    function gerbe(p, k, elan, etale = 0) { // eau : une colonne blanche au milieu, et une couronne autour. etale : sur quelle longueur l'avion est entré dans l'eau
      if (!g) return; const q = vers(p), E2 = [0.93, 0.965, 1]; q[2] = sol(p[0], p[1]).h - ici[2];
      for (let i = combien((90 + etale * 2.2) * k); i > 0; i--) { const u = Math.random() * 6.283, v = 13 * k * Math.sqrt(Math.random()), w = Math.random(), h = (0.45 + 0.55 * Math.abs(Math.sin(w * 7 + k * 9))) * (1 - 0.45 * w), x = [F[0] * w * etale + alea(1.5 + etale * 0.07), F[1] * w * etale + alea(1.5 + etale * 0.07)]; g.grain([q[0] + x[0], q[1] + x[1], q[2]], [Math.cos(u) * v * 0.45 + elan[0] * 0.25, Math.sin(u) * v * 0.45 + elan[1] * 0.25, (6 + 32 * Math.random() * h) * k], 1.6 + Math.random() * 1.5, 0.5 * k + 0.2, (2.6 + 4 * Math.random()) * k, E2, 0.66); }
      for (let i = combien(80 * k); i > 0; i--) { const u = Math.random() * 6.283, v = (16 + 16 * Math.random()) * k; g.grain([q[0], q[1], q[2] + 0.2], [Math.cos(u) * v + elan[0] * 0.3, Math.sin(u) * v + elan[1] * 0.3, 3 + 8 * k * Math.random()], 1.1 + Math.random() * 1.2, 0.5 * k, (2 + 3 * Math.random()) * k, E2, 0.6); }
    }
    const Rb = clamp(taille * 0.34, 4, 17) * (grave === 2 ? 1 : 0.55), bas0 = [0, 0, choc || enAir ? vol.z : Math.min(vol.z, S0.h + 1)];
    const cran = (x) => clamp(x, 0, 1);
    if (mer) { // plus il tape fort, plus l'eau monte ; à grande vitesse, la gerbe s'étire le long de la trajectoire
      const k = clamp(0.3 + chute / 28 + V / 190, 0.35, 1.7) * clamp(taille / 34, 0.55, 1.25); gerbe(bas0, k, vol.vel, grave === 2 ? taille * 0.9 : grave ? taille * 0.3 : 0);
    } else if (!enAir) { poussiere(bas0, Rb * 0.9, 50 + 40 * k2, vol.vel); if (grave === 2) poussiere(bas0, Rb * 1.5, 70, vol.vel.map((q) => q * 1.5)); }
    if (feu && !mer && (grave === 2 || enAir)) boule(grave === 2 && !choc ? plus(bas0, 2, n0) : [0, 0, vol.z], Rb * (enAir ? 0.55 : 1), choc ? [0, 0, 0] : vol.vel); else if (feu && mer && grave === 2 && V > 90) boule(plus(bas0, 3, n0), Rb * 0.32, vol.vel);
    if (bruits) { if (mer) { bruits.coup(620, 2, 1.9); setTimeout(() => bruits.coup(300, 1.1, 2.4), 260); } else if (grave === 2 || enAir) { bruits.coup(170, 3, 2.3); setTimeout(() => bruits.coup(900, 1.4, 0.7), 70); setTimeout(() => bruits.coup(120, 2, 3), 420); } else { bruits.coup(520, 1.9, 0.9); setTimeout(() => bruits.coup(1900, 0.7, 0.7), 160); } }
    if (!enAir) poseSol(0, 0);
    const route = Math.hypot(vol.vel[0], vol.vel[1]) > 3 ? norme([vol.vel[0], vol.vel[1], 0]) : norme([F[0], F[1], 0]); UT.dir.value.set(route[0], route[1]); UT.eau.value = S0.eau && !S0.piste ? 1 : 0;

    // ----- La caméra : un peu en avant et sur le côté, là où le terrain ne cache rien. Elle suit l'épave des yeux, puis tourne lentement -----
    const etroit = clamp((innerWidth / innerHeight) * 1.15, 0.5, 1); // téléphone tenu debout : on recule, sinon l'avion dépasse des deux côtés
    const D = (clamp(taille * 1.25 + 16, 26, 95) * (enAir ? 1.15 : 1)) / Math.sqrt(etroit), droite = [route[1], -route[0], 0];
    const cache2 = (c, b) => { let h = 0; for (const u of [0.25, 0.5, 0.75, 1]) h = Math.max(h, sol(lerp(b[0], c[0], u), lerp(b[1], c[1], u)).h + 2 - lerp(b[2] + 2, c[2], u)); return h; };
    const essaie = (s) => [droite[0] * s * D * 0.86 + route[0] * D * 0.3, droite[1] * s * D * 0.86 + route[1] * D * 0.3, bas0[2] + D * 0.24], cam = { s: 1, a: 0 }; cam.s = cache2(essaie(1), bas0) <= cache2(essaie(-1), bas0) ? 1 : -1;
    let oeil = essaie(cam.s), vise = [0, 0, bas0[2] + 1], secoue = grave === 2 ? 1 : enAir ? 0.7 : 0.5; if (!choc) oeil = plus(oeil, clamp(V * 0.5, 0, 60) * (enAir ? 1 : 0.6), route);

    // ----- Le temps passe -----
    const seme = new Map(); let calme = 0, frappe = enAir ? 0 : 1;
    const par = (cle, debit, dt) => { const q = (seme.get(cle) || 0) + debit * (mobile ? 0.5 : 1) * dt, n = Math.floor(q); seme.set(cle, q - n); return n; };
    function pas(dt) {
      if (!dt) return; t += dt; const n = Math.max(1, Math.ceil(dt * 110)), h = dt / n;
      for (const B of tous) {
        const d = B.p.slice(); B.choc = 0; for (let i = 0; i < n; i++) avance(B, h, sol, t);
        const m = Math.hypot(B.v[0], B.v[1]) > 3 && Boolean(mur(X0 + B.p[0] * s0, Y0 - B.p[1] * s0, B.p[2])); if (m && !B.dans) { B.p = [d[0], d[1], B.p[2]]; B.v = [-0.15 * B.v[0] + alea(2), -0.15 * B.v[1] + alea(2), B.v[2]]; B.w = B.w.map((q) => q * 0.6 + alea(1)); } else B.dans = m; // un immeuble l'arrête
      }
      // L'avion suivi par la carte, c'est le plus gros morceau
      const c = monde(corps, corps.centre), p = plus(corps.p, -1, c); ici = p;
      vol.x = X0 + p[0] * s0; vol.y = Y0 - p[1] * s0; vol.z = p[2]; vol.vel = corps.v.slice(); vol.V = long(corps.v); vol.vsol = Math.hypot(corps.v[0], corps.v[1]); vol.vz = corps.v[2]; vol.ax = [corps.ax[2], corps.ax[0].map((q) => -q), corps.ax[1]]; vol.N = 0; vol.vi = vol.ta = vol.V / 0.514; vol.ve = vol.V; vol.mach = 0; vol.n = vol.g = 1; vol.secoue = 0; vol.w = [0, 0, 0]; vol.sous = corps.sol; vol.h = Math.max(0, p[2] - corps.sol.h);
      const [f, r, u] = vol.ax; vol.th = Math.asin(clamp(f[2], -1, 1)) * DEG; vol.roulis = Math.atan2(-r[2], u[2]) * DEG; if (Math.hypot(f[0], f[1]) > 0.12) vol.cap = (Math.atan2(f[0], f[1]) * DEG + 360) % 360; vol.sol = corps.frotte > 0.5 && !corps.sol.eau;
      g?.maj(vol, dt, { fige: false, nuit: lumiere });
      // Un avion touché en l'air finit par toucher le sol
      if (!frappe && (corps.choc > 3 || corps.eau > 0.2)) { frappe = 1; const b = corps.bas || corps.p; poseSol(b[0], b[1]); UT.c.value.set(0, 0); UT.eau.value = corps.sol.eau && !corps.sol.piste ? 1 : 0; fumee = t; if (corps.sol.eau) { gerbe(b, 0.9, corps.v); bruits?.coup(620, 2, 1.9); } else { boule(b, Rb * 1.3, corps.v); poussiere(b, Rb, 70, corps.v); bruits?.coup(170, 3, 2.3); } secoue = 1; corps.allume = corps.sol.eau ? 0 : 1; }
      const dec = lerp(1, 0.07, lumiere); UT.lum.value = dec; UT.t.value = t;
      for (const B of tous) {
        const V2 = long(B.v), q = B.bas && vers(B.bas), fort = clamp(B.m / (M * 0.4), 0.12, 1), tx = clamp(taille / 34, 0.35, 1.5);
        if (g && q && B.frotte > 5 && !B.sol.eau) { // il racle : étincelles sur la piste, poussière et terre ailleurs
          const k = clamp(B.frotte / 45, 0.1, 1); if (B.sol.piste || B.frotte > 30) for (let i = par(`e${B.nom}`, 170 * k * fort, dt); i > 0; i--) g.grain([q[0] + alea(0.6), q[1] + alea(0.6), q[2] + 0.1], [B.v[0] * (0.4 + 0.5 * Math.random()) + alea(4), B.v[1] * (0.4 + 0.5 * Math.random()) + alea(4), 1 + Math.random() * 5], 0.25 + Math.random() * 0.5, 0.09, 0.05, [1, 1, 1], 2.95);
          for (let i = par(`p${B.nom}`, (B.sol.piste ? 22 : 60) * (0.3 + k) * (0.4 + fort), dt); i > 0; i--) g.grain([q[0] + alea(1.5), q[1] + alea(1.5), q[2] + 0.3], [B.v[0] * 0.25 + alea(3), B.v[1] * 0.25 + alea(3), 0.8 + Math.random() * (B.sol.piste ? 1.5 : 5)], 1.5 + Math.random() * 1.8, 0.5 * tx, (2.5 + 3 * Math.random()) * tx, bois, B.sol.piste ? 0.26 : 0.5);
        }
        if (g && B.eau > 0.02 && V2 > 2.5) { const k = clamp(V2 / 40, 0.06, 1), b = q || vers(B.p); for (let i = par(`o${B.nom}`, 120 * k * (0.4 + fort), dt); i > 0; i--) g.grain([b[0] + alea(2 * tx), b[1] + alea(2 * tx), B.sol.h - ici[2] + 0.2], [B.v[0] * 0.4 + alea(5), B.v[1] * 0.4 + alea(5), 2 + Math.random() * 14 * k], 0.9 + Math.random(), 0.4 * tx, (1.4 + 2.4 * Math.random()) * tx, [0.93, 0.965, 1], 0.55); }
        if (B.eau > 0.35) B.allume = Math.max(0, B.allume - dt * 0.8);
        if (g && B.allume > 0.03) { // il brûle : des flammes, et une fumée noire qui monte avec le vent
          const k = B.allume * tx * (0.45 + 0.55 * fort), b = vers(B.p), vit = V2 > 12 ? 0.84 : 0.15, l = [B.taille[0] * 0.2, B.taille[2] * 0.2].map((x) => Math.min(x, 3.5));
          for (let i = par(`f${B.nom}`, 46 * (0.4 + k) + V2 * 0.5, dt); i > 0; i--) { const d = monde(B, [alea(l[0]), 0, alea(l[1])]), re = -dt * Math.random(); g.grain([0, 1, 2].map((j) => b[j] + d[j] + B.v[j] * re + (j === 2 ? 0.2 : 0)), [B.v[0] * vit + alea(1) + vent[0] * 0.3, B.v[1] * vit + alea(1) + vent[1] * 0.3, B.v[2] * vit * (V2 > 12 ? 1 : 0) + 2.5 + Math.random() * 4.5 * k], 0.5 + Math.random() * 0.7, 0.9 * k + 0.25, (0.9 + 1.5 * Math.random()) * k + 0.2, [1, 1, 1], 2.72); }
          for (let i = par(`s${B.nom}`, 13 * (0.35 + k) + V2 * 0.7, dt); i > 0; i--) { const re = -dt * Math.random(); g.grain([b[0] + alea(1) + B.v[0] * re, b[1] + alea(1) + B.v[1] * re, b[2] + 1.2 * k + B.v[2] * re], [B.v[0] * 0.06 + vent[0] * 0.9 + alea(0.7), B.v[1] * 0.06 + vent[1] * 0.9 + alea(0.7), 3.5 + Math.random() * 4.5 * (0.5 + k)], 6 + Math.random() * 7, 1.1 * k + 0.3 + V2 * 0.008, (5 + 7 * Math.random()) * (0.35 + k * 0.75), NOIR, 4.6); }
        }
        const X = B.ax; B.g.matrix.set(X[0][0], X[1][0], X[2][0], B.p[0] - ici[0], X[0][1], X[1][1], X[2][1], B.p[1] - ici[1], X[0][2], X[1][2], X[2][2], B.p[2] - ici[2], 0, 0, 0, 1); B.g.matrixWorldNeedsUpdate = true;
      }
      E.forEach((e, i) => {
        if (!e.pose) { e.v[2] -= G * dt; const k = 1 - 0.35 * dt; for (let j = 0; j < 3; j++) { e.v[j] *= k; e.p[j] += e.v[j] * dt; } e.r.x += e.w[0] * dt; e.r.y += e.w[1] * dt; e.r.z += e.w[2] * dt; const S = sol(e.p[0], e.p[1]); if (e.p[2] < S.h + 0.04) { if (S.eau && !S.piste) { e.k *= 0.97; e.v = [e.v[0] * 0.8, e.v[1] * 0.8, -0.3]; if (e.p[2] < S.h - 1.5) e.pose = true; } else { e.p[2] = S.h + 0.04; if (Math.abs(e.v[2]) < 1.2) { e.pose = long(e.v) < 1.5; e.v = [e.v[0] * 0.8, e.v[1] * 0.8, 0]; e.w = e.w.map((q) => q * 0.7); } else { e.v = [e.v[0] * 0.65, e.v[1] * 0.65, -e.v[2] * 0.35]; e.w = e.w.map((q) => q * 0.7); } } } }
        eclats.setMatrixAt(i, mE.compose(pE.set(e.p[0] - ici[0], e.p[1] - ici[1], e.p[2] - ici[2]), qE.setFromEuler(e.r), kE.setScalar(e.k)));
      }); eclats.instanceMatrix.needsUpdate = true;
      for (const q of sols) { q.a.position.set(q.cx - ici[0], q.cy - ici[1], -ici[2]); q.b.position.copy(q.a.position); }
      const age = t - (enAir ? fumee || 1e9 : 0); UT.k.value = UT.eau.value ? doux(0, 0.6, age) * (1 - 0.6 * doux(6, 14, age)) : doux(0, 0.35, age) * (feu || grave ? 0.9 : 0.35); UT.r.value = (UT.eau.value ? T.aile * (0.6 + 0.9 * (1 - Math.exp(-Math.max(0, age) / 1.6))) : Rb * 1.25); UT.lg.value = enAir ? 0 : Math.max(0.01, Math.min(taille * 1.6, Math.max(0, corps.p[0] * route[0] + corps.p[1] * route[1]))) * (grave === 2 ? 0.6 : 1);
      if (!mer && !enAir && grave < 2) UT.k.value *= 0.45;
      calme = long(corps.v) < 1.6 && Math.abs(corps.w[0]) + Math.abs(corps.w[1]) + Math.abs(corps.w[2]) < 0.5 || corps.eau > 0.5 && long(corps.v) < 3 ? calme + dt : 0;
      // Caméra
      secoue *= Math.exp(-dt / 0.45); cam.a += dt * 0.07 * cam.s; const b = corps.p, vx = clamp(long(corps.v) / 40, 0, 1); for (let i = 0; i < 3; i++) vise[i] += (b[i] + corps.v[i] * 0.12 + (i === 2 ? 1 : 0) - vise[i]) * part(dt, 0.16);
      const ca = Math.cos(cam.a), sa = Math.sin(cam.a), o = essaie(cam.s), ou = [o[0] * ca - o[1] * sa + b[0], o[0] * sa + o[1] * ca + b[1], b[2] + D * (enAir && !frappe ? 0.16 : 0.24)], tc = enAir && !frappe ? 0.5 : lerp(1.5, 0.95, vx);
      for (let i = 0; i < 3; i++) oeil[i] += (ou[i] - oeil[i]) * part(dt, tc); if (enAir && !frappe) for (let i = 0; i < 3; i++) oeil[i] += corps.v[i] * dt * 0.82;
      const hc = cache2(oeil, vise); if (hc > 0) oeil[2] += hc * part(dt, 0.25); oeil[2] = Math.max(oeil[2], sol(oeil[0], oeil[1]).h + 2.2);
    }
    const mE = new THREE.Matrix4(), pE = new THREE.Vector3(), qE = new THREE.Quaternion(), kE = new THREE.Vector3(); let lumiere = 0;
    function camera() {
      const p = vers(oeil), v = norme([vise[0] - oeil[0], vise[1] - oeil[1], vise[2] - oeil[2]]), q = performance.now() / 1000, k = 0.012 * secoue + 0.0011, loin = long([vise[0] - oeil[0], vise[1] - oeil[1], vise[2] - oeil[2]]);
      return { pos: p, fwd: [v[0] + k * Math.sin(q * 31), v[1] + k * Math.cos(q * 37), v[2] + k * Math.sin(q * 43)], up: [0, 0, 1], fov: clamp(2 * Math.atan((taille * 0.62 + 5) / loin / etroit) * DEG, 16, etroit < 1 ? 68 : 48), sol: sol(oeil[0], oeil[1]).h };
    }
    const duree = enAir ? 15 : grave === 2 ? 6.5 : 9;
    return {
      pas: (dt, nuit = 0) => { lumiere = nuit; pas(dt); }, camera, grave, mer, tous, get t() { return t; },
      // Le moment de montrer la carte de fin : quand tout s'est calmé, ou au bout d'un moment
      get fini() { return t > duree || (frappe && calme > 1.6 && t > (mer ? 5.5 : 4) + (enAir ? fumee - 1.5 : 0)) || (enAir && frappe && t - fumee > 4.5); },
      jette() { root.visible = true; for (const q of groupes) q.removeFromParent(); for (const q of sols) { q.a.removeFromParent(); q.b.removeFromParent(); } eclats.removeFromParent(); for (const j of jetables) j.dispose(); },
    };
  }
  return { cree };
})();
