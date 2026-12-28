// =====================================================================
//  Radar Avions - les pièces qui bougent sur l'avion du simulateur : volets, becs, ailerons, profondeur, direction,
//  aérofreins, ailes qui plient et amortisseurs. Tout suit les vrais braquages calculés par vol.js.
//  Les modèles 3D n'ont pas de pièces séparées : on repère les bords de l'aile et des empennages, puis la carte
//  graphique fait tourner ces points autour de leur charnière. Rien n'est ajouté aux fichiers des modèles.
// =====================================================================
(() => {
  'use strict';
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, doux = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  // Pièces : 1 volet, 2 et 3 ailerons (gauche, droit), 4 et 5 profondeur (gauche, droite), 6 direction, 7 bec, 8 et 9 aérofreins (gauche, droit)
  const PIECES = 10;
  // Valeur d'une table [[clé, a, b], …] entre deux lignes
  function lis(T, k, c) {
    if (k <= T[0][0]) return T[0][c];
    for (let i = 1; i < T.length; i++) if (k <= T[i][0]) return lerp(T[i - 1][c], T[i][c], (k - T[i - 1][0]) / (T[i][0] - T[i - 1][0] || 1));
    return T[T.length - 1][c];
  }
  // Moyenne de v par tranche de k : [[k, v], …]
  function tranches(pts, n = 20) {
    if (!pts.length) return null;
    let a = 1e9, b = -1e9; for (const [k] of pts) { a = Math.min(a, k); b = Math.max(b, k); }
    const T = Array.from({ length: n }, () => [0, 0, 0]);
    for (const [k, v] of pts) { const t = T[Math.min(n - 1, Math.floor(((k - a) / (b - a || 1)) * n))]; t[0] += k; t[1] += v; t[2]++; }
    return T.filter((t) => t[2]).map((t) => [t[0] / t[2], t[1] / t[2]]);
  }
  // Suit une surface depuis son bout, tranche après tranche : garde les points dont v reste proche de la tranche d'avant
  function suis(pts, k, v, haut, bas, tol, v0 = null) {
    const n = 11, pas = (haut - bas) / n, garde = [];
    for (let i = 0; i < n; i++) {
      const L = pts.filter((q) => k(q) <= haut * 1.001 - i * pas && k(q) > haut * 1.001 - (i + 1) * pas);
      if (v0 == null) { if (!L.length) continue; const t = L.map(v).sort((a, b) => a - b); v0 = t[t.length >> 1]; }
      const M = L.filter((q) => Math.abs(v(q) - v0) < tol);
      if (M.length) v0 = M.reduce((m, q) => m + v(q), 0) / M.length;
      garde.push(...M);
    }
    return garde;
  }
  const FLEXION = { ligne: 0.045, gros: 0.075, turbo: 0.022, affaires: 0.03, leger: 0.008, rapide: 0.015 }; // course du bout de l'aile, en part de la demi-envergure

  // Repère les pièces d'un modèle. Le résultat est gardé avec sa géométrie : il ne sert qu'une fois par type d'avion
  function repere(THREE, corps, plan, cs, F) {
    const S = corps.scale.x, T = corps.position, chasse = F.famille === 'chasse' || F.famille === 'ecole', { ail, der } = plan, gx = ail[0][0], X = ail[ail.length - 1][0];
    const pts = [];
    corps.traverse((o) => {
      if (!o.isMesh || /^(fuselage|verre|hublot)/.test(o.material.name)) return;
      const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, m = o.material.name;
      for (let i = 0; i < p.count; i++) pts.push({ o, i, m, x: p.getX(i) * S + T.x, y: p.getY(i) * S + T.y, s: cs - (p.getZ(i) * S + T.z), n: n ? n.getY(i) : 0 });
    });
    const corde = (q) => { const a = lis(ail, Math.abs(q.x), 1), b = lis(ail, Math.abs(q.x), 2); return (q.s - a) / (b - a); };
    const sBout = Math.max(...ail.map((a) => a[2])), sAv = Math.min(...ail.map((a) => a[1]));
    const aile = pts.filter((q) => (q.m === 'aile' || (chasse && q.m === 'peau')) && Math.abs(q.x) > gx * 1.04 && Math.abs(q.x) <= X * 1.01);
    for (const q of aile) q.c = corde(q);
    // Hauteur de l'aile le long de l'envergure. Avion de combat : tout est d'un seul tenant, on écarte les dérives et le ventre
    let bord = aile.filter((q) => q.c > 0.6 && q.c < 1.03);
    if (chasse && bord.length) { const h = bord.filter((q) => Math.abs(q.x) > lerp(gx, X, 0.45)).map((q) => q.y).sort((a, b) => a - b), y = h[h.length >> 1] ?? 0; bord = bord.filter((q) => Math.abs(q.y - y) < 0.35); }
    const Y = tranches(bord.map((q) => [Math.abs(q.x), q.y])), nez = tranches(aile.filter((q) => q.c < 0.12 && q.c > -0.05).map((q) => [Math.abs(q.x), q.y]));
    // Empennage horizontal : cordes relevées sur ses propres points
    let stab = pts.filter((q) => q.m === 'stab'), fixeStab = null, delta = false;
    if (chasse) { // empennage tout mobile, relevé du bout vers le fuselage. Rien de large derrière l'aile : c'est une aile delta (les missiles du bout d'aile, eux, dépassent de moins d'un mètre)
      const loin = pts.filter((q) => q.m === 'peau' && q.s > sBout + 1), bx = loin.reduce((m, q) => Math.max(m, Math.abs(q.x)), 0);
      delta = bx < gx * 1.25;
      if (!delta) {
        const y = loin.filter((q) => Math.abs(q.x) > bx * 0.93).map((q) => q.y).sort((a, b) => a - b);
        stab = suis(pts.filter((q) => q.m === 'peau' && q.s > sBout - 0.6), (q) => Math.abs(q.x), (q) => q.y, bx, bx * 0.3, 0.2, y[y.length >> 1]);
        if (stab.length && F.id !== 'a10') { const t = stab.filter((q) => Math.abs(q.x) > bx * 0.5).map((q) => q.s); fixeStab = lerp(Math.min(...t), Math.max(...t), 0.5); }
      }
    }
    const sx = stab.reduce((m, q) => Math.max(m, Math.abs(q.x)), 0), bornes = Array.from({ length: 14 }, () => [1e9, -1e9]);
    for (const q of stab) { const k = Math.min(13, Math.floor((Math.abs(q.x) / sx) * 14)); bornes[k][0] = Math.min(bornes[k][0], q.s); bornes[k][1] = Math.max(bornes[k][1], q.s); }
    const B = bornes.map((b, k) => [((k + 0.5) / 14) * sx, b[0], b[1]]).filter((b) => b[2] > b[1] + 0.05), YS = tranches(stab.map((q) => [Math.abs(q.x), q.y]), 12);
    // Direction : la dérive, ou les deux dérives
    const d0 = der?.[0][0], d1 = der?.[der.length - 1][0], [yb, yh] = [lerp(d0, d1, chasse ? 0.05 : 0.1), lerp(d0, d1, chasse ? 1.03 : 0.93)], chute = (q) => (q.s - lis(der, q.y, 1)) / (lis(der, q.y, 2) - lis(der, q.y, 1));
    let derive = der ? pts.filter((q) => (q.m === 'derive' || (chasse && q.m === 'peau')) && q.y > yb && q.y < yh && (q.c = chute(q)) > 0.67 && q.c < 1.06) : [];
    if (chasse && derive.length) derive = suis(derive, (q) => q.y, (q) => Math.abs(q.x), yh, yb, 0.24);
    const XD = chasse ? tranches(derive.map((q) => [q.y, Math.abs(q.x)]), 8) : null;

    const G = new Map(), pose = (q, k, c, h, e) => { let g = G.get(q.o.geometry); if (!g) G.set(q.o.geometry, (g = { a: new Float32Array(q.o.geometry.attributes.position.count * 4), f: null })); g.a.set([k, c, h, e], q.i * 4); };
    const becs = X > 7 && !F.helice && !chasse;
    if (Y) for (const q of pts) {
      const ax = Math.abs(q.x), e = (ax - gx) / (X - gx), g = q.x > 0; // l'axe x du modèle va vers l'aile gauche
      if (e < 0.02 || e > 0.985 || (chasse && q.m !== 'peau')) continue;
      const a = lis(ail, ax, 1), b = lis(ail, ax, 2), C = b - a, c = (q.s - a) / C, h = q.y - lis(Y, ax, 1), prox = q.m === 'aile' ? 9 : q.m === 'carene' ? 1.3 : chasse ? 0.3 : 0.25;
      if (q.m === 'stab' || q.m === 'derive' || Math.abs(h) > prox) continue;
      if (c > 0.745 && q.s < b + (q.m === 'carene' ? 1.6 : 0.35)) {
        const k = delta ? (e < 0.96 ? (g ? 2 : 3) : 0) : e < 0.735 ? 1 : e < 0.955 ? (g ? 2 : 3) : 0;
        if (k) pose(q, k, (c - 0.745) * C, h, C);
      } else if (becs && q.m === 'aile' && c < 0.1 && e > 0.05 && nez) pose(q, 7, (c - 0.13) * C, q.y - lis(nez, ax, 1), C);
    }
    if (B.length && YS) for (const q of stab) {
      const ax = Math.abs(q.x), a = lis(B, ax, 1), b = lis(B, ax, 2), h = fixeStab ?? lerp(a, b, 0.68);
      if (fixeStab != null) pose(q, q.x > 0 ? 4 : 5, q.s - h, q.y - lis(YS, ax, 1), doux((ax / sx - 0.34) / 0.2)); // près du fuselage, l'empennage se tord un peu : pas de trou
      else if (q.s > h && ax > sx * 0.06 && ax < sx * 0.965) pose(q, q.x > 0 ? 4 : 5, q.s - h, q.y - lis(YS, ax, 1), 1);
    }
    if (B.length && YS && fixeStab == null) for (const q of pts) if (q.m === 'detail') { // mèches et feux du bord de fuite
      const ax = Math.abs(q.x), a = lis(B, ax, 1), b = lis(B, ax, 2), h = lerp(a, b, 0.68);
      if (ax > sx * 0.06 && ax < sx * 0.965 && q.s > h && q.s < b + 0.4 && Math.abs(q.y - lis(YS, ax, 1)) < 0.15) pose(q, q.x > 0 ? 4 : 5, q.s - h, q.y - lis(YS, ax, 1), 1);
    }
    for (const q of derive) { const a = lis(der, q.y, 1), b = lis(der, q.y, 2); pose(q, 6, q.s - lerp(a, b, 0.67), chasse && lis(XD, q.y, 1) > 0.4 ? q.x - Math.sign(q.x) * lis(XD, q.y, 1) : q.x, 0); }
    // Aile qui plie : nul au fuselage, entier au bout. Ce qui est derrière l'aile ne suit pas
    const plie = (x, s) => (s > sAv - 7 && s < sBout + 2 ? clamp((Math.abs(x) - gx) / (X - gx), 0, 1.12) ** 2 : 0);
    if (FLEXION[F.famille]) corps.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position, f = new Float32Array(p.count); let un = false;
      for (let i = 0; i < p.count; i++) if ((f[i] = plie(p.getX(i) * S + T.x, cs - (p.getZ(i) * S + T.z)))) un = true;
      if (!un) return;
      const g = G.get(o.geometry) || { a: new Float32Array(p.count * 4) }; g.f = f; G.set(o.geometry, g);
    });
    for (const [geo, g] of G) { geo.setAttribute('aPiece', new THREE.BufferAttribute(g.a, 4)); geo.setAttribute('aPlie', new THREE.BufferAttribute(g.f || new Float32Array(g.a.length / 4), 1)); }

    // Aérofreins : de vrais panneaux, posés sur le dessus de l'aile
    let panneaux = null;
    if (becs && Y) {
      const haut = aile.filter((q) => q.n > 0.35 && q.c > 0.4 && q.c < 0.95), P = [], A = [], Q = [], I = [];
      const dessus = (x, c) => { let v = 0, w = 0; for (const q of haut) { const d = ((Math.abs(q.x) - x) / X) ** 2 * 400 + ((q.c - c) * 9) ** 2, k = 1 / (d * d + 1e-4); v += q.y * k; w += k; } return v / w; };
      if (haut.length) for (const cote of [1, -1]) for (const [e0, e1] of [[0.1, 0.27], [0.33, 0.415], [0.425, 0.51], [0.52, 0.6], [0.61, 0.69]]) {
        const n = P.length / 3;
        for (const [e, c] of [[e0, 0.6], [e1, 0.6], [e1, 0.735], [e0, 0.735]]) {
          const x = lerp(gx, X, e), a = lis(ail, x, 1), C = lis(ail, x, 2) - a, y = dessus(x, c) + 0.015;
          P.push((cote * x - T.x) / S, (y - T.y) / S, (cs - a - c * C - T.z) / S); A.push(cote > 0 ? 8 : 9, (c - 0.6) * C, 0, C); Q.push(plie(x, a));
        }
        I.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      if (P.length) {
        panneaux = new THREE.BufferGeometry(); panneaux.setIndex(I);
        panneaux.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); panneaux.setAttribute('aPiece', new THREE.Float32BufferAttribute(A, 4)); panneaux.setAttribute('aPlie', new THREE.Float32BufferAttribute(Q, 1));
        panneaux.computeVertexNormals();
      }
    }
    return { plie, panneaux, flexion: (FLEXION[F.famille] || 0) * X, delta, X, becs, tout: fixeStab != null };
  }

  const TETE = `attribute vec4 aPiece; attribute float aPlie; uniform float uAngle[${PIECES}], uSort[${PIECES}], uPlie, uTaille;`;
  const NORMALE = `int gk = int(aPiece.x + .5); float ga = gk > 0 ? uAngle[gk] * (gk == 4 || gk == 5 ? aPiece.w : 1.) : 0., gc = cos(ga), gs = sin(ga);`;
  function branche(mat, U) {
    if (mat.userData.gouvernes) return;
    mat.userData.gouvernes = true;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      const avec = s.vertexShader.includes('#include <beginnormal_vertex>') && !mat.isMeshDepthMaterial;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TETE}`);
      if (avec) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${NORMALE}
        if (gk == 6) objectNormal = vec3(objectNormal.x * gc + objectNormal.z * gs, objectNormal.y, objectNormal.z * gc - objectNormal.x * gs);
        else if (gk > 0) objectNormal = vec3(objectNormal.x, objectNormal.y * gc + objectNormal.z * gs, objectNormal.z * gc - objectNormal.y * gs);`);
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${avec ? '' : NORMALE}
        if (gk > 0) {
          float gr = aPiece.y * gc + aPiece.z * gs - aPiece.y, gh = aPiece.z * gc - aPiece.y * gs - aPiece.z;
          transformed.z -= (gr + uSort[gk] * aPiece.w) / uTaille;
          if (gk == 6) transformed.x += gh / uTaille; else transformed.y += gh / uTaille;
        }
        transformed.y += uPlie * aPlie / uTaille;`);
    };
    mat.customProgramCacheKey = () => 'gouvernes';
    mat.needsUpdate = true;
  }

  // Prépare l'avion affiché. Rend { maj(vol, dt) }, à appeler à chaque image, ou null si le modèle ne s'y prête pas
  function monte(THREE, view, F) {
    const corps = view.root.getObjectByName('corps'); let base = null;
    view.root.traverse((o) => { if (o.userData.plan) base ||= o.userData; });
    const roues = view.gear.map((o) => ({ o, y: o.position.y, i: Math.abs(o.position.x) > 0.25 ? (o.position.x > 0 ? 'g' : 'd') : 'c', avant: false }));
    const milieu = roues.filter((r) => r.i === 'c').sort((a, b) => b.o.position.z - a.o.position.z)[0]; if (milieu) milieu.avant = true;
    const U = { uAngle: { value: new Float32Array(PIECES) }, uSort: { value: new Float32Array(PIECES) }, uPlie: { value: 0 }, uTaille: { value: corps?.scale.x || 1 } };
    let R = null, freins = null; const suit = [];
    if (corps && base?.plan.ail && base.centre) {
      const memo = corps.userData.gouvernes ||= {};
      R = memo.R ||= repere(THREE, corps, base.plan, base.centre[1], F);
      const ombre = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); branche(ombre, U);
      corps.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.aPiece) return; branche(o.material, U); if (o.castShadow) o.customDepthMaterial = ombre; });
      if (R.panneaux) {
        const m = new THREE.MeshStandardMaterial({ name: 'aerofrein', color: view.livery?.couleurs.aerofrein || '#a4abb3', metalness: 0.15, roughness: 0.55, side: THREE.DoubleSide }); branche(m, U);
        freins = new THREE.Mesh(R.panneaux, m); freins.visible = false; freins.frustumCulled = false; freins.receiveShadow = true; corps.add(freins); view.mats.push(m);
      }
      view.mats.push(ombre);
      // Moteurs, hélices et feux accrochés à l'aile : ils montent et descendent avec elle
      if (R.flexion) view.root.traverse((o) => { if (!/^(soufflante|helice|feu)/.test(o.name)) return; const q = R.plie(o.position.x, base.centre[1] - o.position.z); if (q > 0.001) suit.push({ o, y: o.position.y, q }); });
    }
    const gros = F.famille === 'gros' || F.famille === 'ligne', chasse = F.famille === 'chasse' || F.famille === 'ecole', f = R ? clamp(22 / R.X, 0.7, 3) * 2 * Math.PI : 0;
    let plie = null, vite = 0;
    return {
      maj(v, dt) {
        const h = 1 / view.root.scale.y;
        // Amortisseurs : enfoncés au sol, détendus en vol
        for (const r of roues) {
          const c = r.avant ? v.comp[0] : r.i === 'g' ? v.comp[1] : r.i === 'd' ? v.comp[2] : (v.comp[1] + v.comp[2]) / 2;
          r.o.position.y = r.y + clamp(c - 1, -1, 1.2) * v.a.am * h * (r.avant ? 0.8 : 1);
          if (r.avant) r.o.rotation.y = -v.braque * v.trainK;
        }
        if (!R) return;
        const A = U.uAngle.value, K = U.uSort.value, k = v.voletsK, un = Math.min(1, k), deux = Math.max(0, k - 1), sol = v.sol && v.aero > 0.5;
        const tourne = v.da * (chasse ? 20 : 22), leve = v.de * (R.tout ? 16 : R.delta ? 18 : 24);
        A[1] = (chasse ? un * 12 + deux * 10 : gros ? un * 16 + deux * 20 : un * 14 + deux * 22) * RAD; K[1] = chasse || F.famille === 'leger' ? 0 : un * 0.05 + deux * 0.04;
        const droop = gros && F.fbw ? un * 5 + deux * 4 : chasse && !R.delta ? un * 8 + deux * 8 : 0;
        A[2] = (R.delta ? tourne - leve : tourne + droop) * RAD; A[3] = (R.delta ? -tourne - leve : -tourne + droop) * RAD;
        A[4] = (R.tout ? tourne * 0.35 - leve : -leve) * RAD; A[5] = (R.tout ? -tourne * 0.35 - leve : -leve) * RAD;
        A[6] = v.dr * 25 * RAD;
        A[7] = -(un * 18 + deux * 6) * RAD; K[7] = -(un * 0.035 + deux * 0.01);
        // Aérofreins : 25° en vol, 50° au sol. Ils aident aussi les ailerons à incliner l'avion
        const fr = v.aero * (sol ? 50 : 28), aide = v.sol ? 0 : clamp(Math.abs(v.da) - 0.25, 0, 0.75) * 24;
        A[8] = -(fr + (v.da < 0 ? aide : 0)) * RAD; A[9] = -(fr + (v.da > 0 ? aide : 0)) * RAD;
        if (freins) freins.visible = A[8] < -0.01 || A[9] < -0.01;
        // Aile souple : un ressort, tiré vers le haut par la portance et vers le bas par le poids
        if (R.flexion) {
          const veut = R.flexion * clamp(v.nl - 0.65 - 0.35 * v.g, -1.4, 1.8);
          if (plie == null || !dt) { plie = veut; vite = 0; } else { const n = Math.ceil(dt * 120), p = dt / n; for (let i = 0; i < n; i++) { vite += ((veut - plie) * f * f - vite * 0.24 * f) * p; plie += vite * p; } }
          U.uPlie.value = plie;
          for (const s of suit) s.o.position.y = s.y + plie * s.q;
        }
      },
      etat: () => ({ angles: [...U.uAngle.value].map((x) => Math.round(x / RAD)), plie, pieces: R }),
    };
  }
  window.GOUVERNES = { monte };
})();
