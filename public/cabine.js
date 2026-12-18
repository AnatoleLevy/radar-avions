// =====================================================================
//  Cabine des passagers pour le suivi 3D, vue d'un siège près d'un hublot.
//  Chargée seulement avec la vue 3D. Le cockpit, lui, est dans cockpit.js.
//
//  C'est un intérieur « type », construit ici avec des formes simples.
//
//  Repère, en mètres : x vers la gauche de l'avion, y vers le haut, z vers l'avant.
// =====================================================================
'use strict';

window.CABINE = (function () {
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const mix = (p, q, u) => p.map((v, i) => lerp(v, q[i], u));

  // ---------------------------------------------------------------------
  // Atelier : assemble des formes en un seul objet. L'éclairage est calculé une fois et gardé dans
  // la couleur des points : lampes = [x, y, z, force, portée], amb = lumière ambiante.
  // ---------------------------------------------------------------------
  function atelier(THREE, oeil, lampes, amb) {
    const P = [], C = [], jetables = [], groupe = new THREE.Group();
    const c = new THREE.Color(), p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(), E = new THREE.Vector3(...oeil);
    const api = {
      groupe,
      geo(g, couleur, m, force = 1) {
        if (!g.attributes.normal) g.computeVertexNormals();
        if (m) g.applyMatrix4(m);
        const h = g.index ? g.toNonIndexed() : g, A = h.attributes.position, N = h.attributes.normal;
        for (let i = 0; i < A.count; i++) {
          p.fromBufferAttribute(A, i); n.fromBufferAttribute(N, i);
          if (n.dot(d.copy(E).sub(p)) < 0) n.negate(); // la face vue est celle tournée vers l'œil
          let l = amb;
          for (const [x, y, z, k, r] of lampes) { d.set(x, y, z).sub(p); const D = d.length() || 1; l += (k * Math.max(0, n.dot(d) / D)) / (1 + (D / r) ** 2); }
          l *= force * lerp(0.55, 1, clamp((p.y + 1) / 0.9, 0, 1)); // plus sombre vers le plancher
          c.set(couleur).multiplyScalar(l);
          P.push(p.x, p.y, p.z); C.push(c.r, c.g, c.b);
        }
        g.dispose(); if (h !== g) h.dispose();
        return api;
      },
      // Surface tendue entre quatre coins
      nappe(a, b, c2, d2, couleur, { n: nu = 5, m: nv = 5, force } = {}) { return api.grille((u, v) => mix(mix(a, b, u), mix(d2, c2, u), v), nu, nv, couleur, force); },
      grille(f, nu, nv, couleur, force) {
        const pos = [], idx = [];
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...f(i / nu, j / nv));
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
        return api.geo(maille(THREE, pos, idx), couleur, null, force);
      },
      // Bande entre deux contours fermés de même nombre de points
      anneau(A, B, couleur, force) {
        const k = A.length, pos = [...A.flat(), ...B.flat()], idx = [];
        for (let i = 0; i < k; i++) { const j = (i + 1) % k; idx.push(i, j, k + j, i, k + j, k + i); }
        return api.geo(maille(THREE, pos, idx), couleur, null, force);
      },
      boite(x, y, z, l, h, e, couleur, { rx = 0, rz = 0, force } = {}) {
        return api.geo(new THREE.BoxGeometry(l, h, e, 3, 3, 3), couleur, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z), force);
      },
      // Bloc aux bords arrondis (sièges)
      coussin(x, y, z, l, h, e, r, couleur, { rx = 0 } = {}) {
        const s = new THREE.Shape(), a = l / 2 - r * 0.4, b = h / 2 - r * 0.4, q = r;
        s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.quadraticCurveTo(a, -b, a, -b + q); s.lineTo(a, b - q); s.quadraticCurveTo(a, b, a - q, b); s.lineTo(-a + q, b); s.quadraticCurveTo(-a, b, -a, b - q); s.lineTo(-a, -b + q); s.quadraticCurveTo(-a, -b, -a + q, -b);
        const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, e - r * 0.8), bevelEnabled: true, bevelSize: r * 0.4, bevelThickness: r * 0.4, bevelSegments: 4, curveSegments: 6 });
        g.translate(0, 0, -(e - r * 0.8) / 2);
        return api.geo(g, couleur, new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z));
      },
      fini() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true }), o = new THREE.Mesh(g, mat); // « transparent » : dessiné après les feux et les hélices, que l'aile et le moteur cachent
        o.frustumCulled = false; groupe.add(o); jetables.push(g, mat);
        // L'intérieur se dessine par-dessus le modèle 3D : rien de l'avion ne peut traverser la cabine
        groupe.traverse((m) => { m.renderOrder += 1000; });
        o.renderOrder = 999;
        o.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); };
        return groupe;
      },
      jette() { for (const j of jetables) j.dispose(); },
    };
    return api;
  }
  function maille(THREE, pos, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  const toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c.getContext('2d'); };

  // ---------------------------------------------------------------------
  // Cabine, vue d'un siège côté fenêtre. Origine : centre du hublot, sur la paroi ; x vers l'extérieur
  // a, b : demi-largeur et demi-hauteur de la vitre ; pas : écart entre deux hublots
  // ---------------------------------------------------------------------
  function cabine(THREE, { a, b, pas, petit, avance }) {
    const D = 0.42, oeil = [-D, 0.07, -avance];
    const A = atelier(THREE, oeil, [[-1.0, 0.7, 0.1, 0.55, 1.6], [0.28, 0.12, 0, 0.8, 0.22], [0.28, 0.12, pas, 0.8, 0.22], [0.28, 0.12, -pas, 0.8, 0.22]], petit ? 0.42 : 0.5);
    const mur = petit ? '#b9b2a6' : '#e9e6df', Y0 = petit ? -0.3 : -0.34, Y1 = petit ? 0.3 : 0.4, e = petit ? 5 : 3.4;
    const courbe = (y) => -(y > 0 ? 0.42 * y * y : 0.12 * y * y); // la paroi se penche vers l'intérieur
    const ovale = (c, s, p, q) => { const r = (Math.abs(c / p) ** e + Math.abs(s / q) ** e) ** (-1 / e); return [c * r, s * r]; };
    const N = petit ? 1 : 4, joint = '#23262a';
    const bord = []; // contour d'une case : points réguliers, coins compris
    for (const [p, q, n] of [[[pas / 2, Y0], [pas / 2, Y1], 18], [[pas / 2, Y1], [-pas / 2, Y1], 16], [[-pas / 2, Y1], [-pas / 2, Y0], 18], [[-pas / 2, Y0], [pas / 2, Y0], 16]]) for (let i = 0; i < n; i++) bord.push(mix(p, q, i / n));
    const tour = (p, q, x) => bord.map(([z, y]) => { const l = Math.hypot(z, y), [u, v] = ovale(z / l, y / l, p, q); return [x + courbe(v), v, u]; });
    const marge = petit ? 0.02 : 0.03;
    for (let k = -N; k <= N; k++) {
      const Z = (P) => P.map(([x, y, z]) => [x, y, z + k * pas]);
      const O = tour(a + marge, b + marge * 1.15, 0); // ouverture dans la paroi
      const anneau = (t) => O.map((p, i) => { const [z, y] = bord[i], q = mix([p[2], p[1]], [z, y], t); return [courbe(q[1]) - 0.011 * Math.exp(-((t / 0.14) ** 2)), q[1], q[0]]; });
      const pasT = [0, 0.05, 0.12, 0.22, 0.4, 0.65, 1];
      for (let i = 0; i + 1 < pasT.length; i++) A.anneau(Z(anneau(pasT[i])), Z(anneau(pasT[i + 1])), mur);
      // Embrasure : du bord de la paroi jusqu'à la vitre
      const prof = petit ? [[1, -0.011], [0.5, 0.016], [0.15, 0.04]] : [[1, -0.011], [0.72, 0.004], [0.42, 0.03], [0.2, 0.055], [0.1, 0.075]];
      const R = prof.map(([m, x]) => Z(tour(a + marge * m, b + marge * 1.15 * m, x)));
      for (let i = 0; i + 1 < R.length; i++) A.anneau(R[i], R[i + 1], mur, 0.98 - i * 0.07);
      const fond = prof[prof.length - 1][1];
      A.anneau(R[R.length - 1], Z(tour(a, b, fond + 0.004)), joint).anneau(Z(tour(a, b, fond + 0.004)), Z(tour(a - 0.004, b - 0.004, fond + 0.012)), joint);
      // Store : un peu baissé, différemment selon les places
      if (!petit) {
        const part2 = k === 0 ? 0.1 : [0.3, 0.12, 0.55, 0.16][(Math.abs(k) * 3 + (k > 0 ? 1 : 0)) % 4], yS = b - 2 * b * part2, pos = [], idx = [];
        const C = tour(a + 0.012, b + 0.014, 0.05).filter((p) => p[1] - 0 > yS - 1e-6).sort((p, q) => q[2] - p[2]);
        const z1 = Math.max(...C.map((p) => p[2])), z0 = Math.min(...C.map((p) => p[2]));
        for (let i = 0; i <= 24; i++) { const z = lerp(z0, z1, i / 24), c = Math.abs(z / (a + 0.012)), h = (b + 0.014) * Math.max(0, 1 - c ** e) ** (1 / e); pos.push(0.05, yS, z + k * pas, 0.05, Math.max(yS, h), z + k * pas); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2); }
        A.geo(maille(THREE, pos, idx), '#dedbd3', null, 0.8);
        A.boite(0.046, yS + 0.004, k * pas, 0.01, 0.012, (z1 - z0) * 0.98, '#cfccc4').boite(0.04, yS + 0.006, k * pas, 0.008, 0.01, 0.05, '#b9b6ae');
      }
      if (!petit && k % 2 === 0) A.nappe([-0.002 + courbe(Y0), Y0, (k + 0.5) * pas], [-0.002 + courbe(Y0), Y0, (k + 0.5) * pas + 0.004], [-0.002 + courbe(Y1), Y1, (k + 0.5) * pas + 0.004], [-0.002 + courbe(Y1), Y1, (k + 0.5) * pas], '#b5b1a8', { m: 12, n: 1 }); // joint entre deux panneaux
    }
    const zA = -(N + 0.5) * pas, zB = (N + 0.5) * pas;
    // Vers le haut : la paroi rejoint le coffre à bagages. Vers le bas : habillage plus sombre, puis plancher
    A.grille((u, v) => { const y = lerp(Y1, Y1 + 0.3, v); return [courbe(y) - 0.9 * Math.max(0, y - Y1) ** 2, y, lerp(zA, zB, u)]; }, 20, 8, mur);
    const xh = courbe(Y1 + 0.3) - 0.081;
    A.nappe([xh, Y1 + 0.3, zA], [xh, Y1 + 0.3, zB], [xh - 0.75, Y1 + 0.34, zB], [xh - 0.75, Y1 + 0.34, zA], petit ? mur : '#d9d6cf', { n: 16, m: 6 });
    A.grille((u, v) => { const y = lerp(Y0, Y0 - 0.12, v); return [courbe(y), y, lerp(zA, zB, u)]; }, 20, 3, mur);
    A.grille((u, v) => { const y = lerp(Y0 - 0.12, -0.95, v); return [courbe(Y0 - 0.12) - 0.012 * Math.min(1, v * 6) - 0.05 * v, y, lerp(zA, zB, u)]; }, 20, 6, petit ? '#7d766b' : '#8b929b');
    // Reste de la cabine, qu'on aperçoit en tournant la tête : plancher, plafond, paroi d'en face, cloisons
    const loin = petit ? -1.15 : -2.9, haut = Y1 + 0.34, M = petit ? mur : '#d3d0c8';
    A.nappe([0.1, -0.95, zA], [0.1, -0.95, zB], [loin, -0.95, zB], [loin, -0.95, zA], '#3a3f47', { n: 10, m: 8 });
    A.nappe([xh - 0.74, haut, zA], [xh - 0.74, haut, zB], [loin, haut, zB], [loin, haut, zA], M, { n: 10, m: 8 });
    A.nappe([loin, haut, zA], [loin, haut, zB], [loin, -0.95, zB], [loin, -0.95, zA], M, { n: 10, m: 8 });
    for (const z of [zA, zB]) A.nappe([0.1, haut, z], [loin, haut, z], [loin, -0.95, z], [0.1, -0.95, z], M, { n: 8, m: 8 });
    // Dossier du siège de devant et accoudoir
    const tissu = petit ? '#5d5348' : '#31456b', z0 = petit ? 0.6 : 0.56;
    A.coussin(-0.33, petit ? -0.34 : -0.3, z0, 0.47, petit ? 0.78 : 0.92, 0.13, 0.1, tissu, { rx: 0.16 });
    if (!petit) for (const x of [-0.33, -0.82, -1.31]) { // rangée de devant : dossier, appuie-tête, tablette
      if (x < -0.5) A.coussin(x, -0.3, z0, 0.47, 0.92, 0.13, 0.1, tissu, { rx: 0.16 });
      A.coussin(x, 0.06, z0 - 0.055, 0.3, 0.2, 0.05, 0.05, '#e7e9ec', { rx: 0.16 }).coussin(x, -0.26, z0 - 0.06, 0.4, 0.27, 0.03, 0.03, '#b9bcc0', { rx: 0.16 }).boite(x, -0.135, z0 - 0.095, 0.05, 0.02, 0.015, '#6d7278');
    }
    A.coussin(-0.06, petit ? -0.4 : -0.36, 0.05, 0.05, 0.45, 0.05, 0.03, '#3a3f47', { rx: Math.PI / 2 });
    // Vitre : reflets très légers, et le petit trou du bas qu'ont les vrais hublots
    const x = toile(256, 384), g = x.createLinearGradient(0, 0, 256, 384);
    g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(0.35, 'rgba(255,255,255,.02)'); g.addColorStop(0.6, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(255,255,255,.02)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 384);
    for (let i = 0; i < 26; i++) { const r = (n) => (Math.sin(i * 91.7 + n * 47.3) * 43758.5) % 1; x.strokeStyle = `rgba(255,255,255,${0.04 + 0.06 * Math.abs(r(1))})`; x.lineWidth = 0.8; x.beginPath(); const px = Math.abs(r(2)) * 256, py = Math.abs(r(3)) * 384; x.moveTo(px, py); x.lineTo(px + r(4) * 40, py + r(5) * 40); x.stroke(); }
    if (!petit) { const h = x.createRadialGradient(128, 346, 1, 128, 346, 16); h.addColorStop(0, 'rgba(240,246,252,.4)'); h.addColorStop(1, 'rgba(240,246,252,0)'); x.fillStyle = h; x.fillRect(108, 326, 40, 40); x.fillStyle = 'rgba(30,34,40,.75)'; x.beginPath(); x.arc(128, 346, 2.6, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(x.canvas); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide }), pl = new THREE.PlaneGeometry(2 * a, 2 * b);
    for (let k = -N; k <= N; k++) { const o = new THREE.Mesh(pl, mat); o.rotation.y = -Math.PI / 2; o.position.set(petit ? 0.05 : 0.086, 0, k * pas); o.frustumCulled = false; o.renderOrder = 5; A.groupe.add(o); }
    const lacet = Math.atan2(avance, D) / RAD;
    return { A, oeil, extra: [t, mat, pl], regard: [90 - lacet, -8], bornes: [72, -50, 45], champ: petit ? 62 : 54 };
  }

  // ---------------------------------------------------------------------
  // Renvoie { groupe, oeil, regard, bornes, champ, maj(), jette() }
  // ---------------------------------------------------------------------
  function construit(THREE, o) {
    const c = cabine(THREE, o), groupe = c.A.fini();
    return { groupe, oeil: c.oeil, regard: c.regard, bornes: c.bornes, champ: c.champ, maj() {}, jette() { c.A.jette(); for (const j of c.extra) j.dispose(); } };
  }
  return { construit };
})();
