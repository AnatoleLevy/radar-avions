// =====================================================================
//  Simulateur de vol : ce que l'air, l'eau et la vitesse laissent voir autour de l'avion
//
//   - vapeur sur les ailes et filets blancs aux bouts d'ailes quand on tire fort sur le manche ;
//   - cône de vapeur près de la vitesse du son ;
//   - fumée des pneus au toucher, eau soulevée sur une piste mouillée, embruns au ras de la mer ;
//   - vapeur de la catapulte et gerbe d'eau (porte-avions, amerrissage) ;
//   - la fumée bleu, blanc, rouge d'une patrouille (patrouille3d.js).
//
//  Repère de la scène : l'avion est au centre ; x vers l'est, y vers le nord, z vers le haut, en mètres.
//  Repère de l'avion (view.root) : x vers la gauche, y vers le haut, z vers l'avant.
//  Tout est calculé par la carte graphique : chaque grain connaît son départ, sa vitesse et son heure de naissance.
// =====================================================================
'use strict';

window.SENSATIONS = (function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const alea = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const BRUIT = `float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float nu(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
    float fum(vec2 p) { return nu(p) * .55 + nu(p * 2.1 + 7.) * .3 + nu(p * 4.3 + 3.) * .15; }`;

  // Dessus de l'aile, relevé sur le modèle 3D : pour plusieurs distances au fuselage, le bord avant, le bord arrière et la hauteur
  function aile(THREE, root, envergure) {
    const N = 12, B = Array.from({ length: N }, () => ({ av: -1e9, ar: 1e9, y: -1e9 })), v = new THREE.Vector3(), inv = new THREE.Matrix4(); let bout = 0;
    root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert();
    const m = new THREE.Matrix4(), pas = [];
    root.traverse((o) => { if (o.isMesh && o.geometry?.attributes.position && !/helice|disque|feu|ombre/i.test(o.name)) pas.push(o); });
    const lit = (f) => { for (const o of pas) { m.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, k = Math.max(1, Math.floor(P.count / 6000)); for (let i = 0; i < P.count; i += k) f(v.fromBufferAttribute(P, i).applyMatrix4(m)); } };
    lit((q) => { if (Math.abs(q.x) > bout && Math.abs(q.x) < envergure * 0.75) bout = Math.abs(q.x); });
    lit((q) => { const b = B[Math.floor((Math.abs(q.x) / bout) * N * 0.999)]; if (!b) return; b.av = Math.max(b.av, q.z); b.ar = Math.min(b.ar, q.z); b.y = Math.max(b.y, q.y); });
    const L = B.map((b, i) => ({ ...b, x: ((i + 0.5) / N) * bout })).filter((b, i) => i >= 2 && b.av > b.ar); // les deux premières tranches sont dans le fuselage
    const fin = L[L.length - 1] || { av: 0, ar: -1, y: 0 };
    return { bout, L, bord: [bout, fin.y - 0.05, (fin.av + fin.ar) / 2] };
  }

  // nb : nombre de grains ; seul : seulement les grains, sans la vapeur des ailes (fumée d'une patrouille, accident)
  function cree(THREE, view, { O, mobile, nb, seul }) {
    const scene = view.scene, root = view.root, jette = [];
    const garde = (...L) => { jette.push(...L); return L[0]; };
    const lum = { value: 1 }, px = { value: 0.001 }, heure = { value: 0 };
    let ancre = null, t = 0; // point fixe du monde auquel les grains et les filets sont accrochés

    // ----- Grains : fumée, embruns, vapeur -----
    const NB = nb || (mobile ? 500 : 1400), g = new THREE.BufferGeometry(), A = {};
    for (const [n, k] of [['position', 3], ['vit', 3], ['nait', 4], ['teinte', 4]]) { A[n] = new THREE.BufferAttribute(new Float32Array(NB * k), k); A[n].setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, A[n]); }
    A.nait.array.fill(-1e6);
    // nait : heure de naissance, durée, taille au départ, taille à la fin. teinte : couleur et force.
    // Force + 2 : une flamme. Elle éclaire aussi la nuit, passe du jaune au rouge, puis devient fumée, de la couleur donnée (blanc : elle s'éteint sans fumée)
    // Force + 4 : une fumée chaude. Elle garde sa vitesse et monte en colonne, au lieu de s'arrêter vite dans l'air
    // Chaque grain compte comme s'il était un peu plus près de l'œil : sinon, le sol ou la mer le coupe en ligne droite
    const matG = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: heure, px, lum },
      vertexShader: `attribute vec3 vit; attribute vec4 nait, teinte; uniform float t, px; varying vec4 c; varying float u, s, e, f, l;
        void main() { float a = t - nait.x; l = step(3.5, teinte.a); float fr = mix(1.6, .13, l); u = a / nait.y; e = smoothstep(0., min(.08 * nait.y, ${seul ? '.05' : '.2'}), a); vec3 p = position + vit * (1. - exp(-a * fr)) / fr; vec4 q = modelViewMatrix * vec4(p, 1.);
          float r = mix(nait.z, nait.w, sqrt(clamp(u, 0., 1.))); c = teinte; c.a -= 4. * l; f = step(1.5, c.a); c.a -= 2. * f; s = fract(nait.x * 7.31 + position.x);
          gl_Position = u < 0. || u > 1. ? vec4(2., 2., 2., 1.) : projectionMatrix * q; ${seul ? 'if (u >= 0. && u <= 1.) { vec4 w = projectionMatrix * vec4(q.xy, min(q.z + .9 * r, -.3), 1.); gl_Position.z = w.z / w.w * gl_Position.w; }' : ''} if (f > .5 && nait.w < .3) l = -1.; gl_PointSize = clamp(2. * r / (max(-q.z, .3) * px), l < 0. ? 2.6 : 1., 500.); }`, // l = -1 : flamme minuscule, donc une étincelle
      fragmentShader: `uniform float lum; varying vec4 c; varying float u, s, e, f, l; ${BRUIT}
        void main() { vec2 p = gl_PointCoord * 2. - 1.; float d = dot(p, p); if (d > 1.) discard; if (l < -.5) { gl_FragColor = vec4(mix(vec3(1., .96, .78), vec3(1., .5, .1), u * u), (1. - d * d) * (1. - u * u)); return; } float n = fum(p * 1.7 + s * 40.);
          vec3 g = mix(mix(vec3(1., .93, .68), vec3(1., .5, .12), smoothstep(.0, .3, u + .25 * (n - .5))), vec3(.85, .2, .03), smoothstep(.25, .5, u)); g = mix(g * (.75 + .6 * n), c.rgb * lum * (.7 + .5 * n), smoothstep(.35, .62, u + .35 * (.5 - n)) * step(.01, 1. - c.r));
          gl_FragColor = vec4(mix(c.rgb * lum * (.82 + .3 * n), g, f), c.a * (1. - d) * smoothstep(.15, .7, n + .35 * (1. - d)) * e * (1. - u) * mix(1. - u, 1., max(f * .6, l * .7))); }`,
    });
    const grains = new THREE.Points(g, matG); grains.frustumCulled = false; grains.renderOrder = 7; scene.add(grains); garde(g, matG);
    let k = 0, sale = 0; // sale : grains à envoyer à la carte graphique
    // p : position dans la scène (l'avion est à zéro) ; v : vitesse en m/s ; vie en secondes ; tailles en mètres
    function grain(p, v, vie, r0, r1, teinte, force) {
      if (!ancre) return;
      const o = grains.position, i = k++ % NB;
      A.position.setXYZ(i, p[0] - o.x, p[1] - o.y, p[2] - o.z); A.vit.setXYZ(i, ...v); A.nait.setXYZW(i, t, vie, r0, r1); A.teinte.setXYZW(i, ...teinte, force); sale++;
    }

    // Gerbe : n grains lancés en rond autour d'un point
    function gerbe(p, n, { v = 10, haut = 6, vie = 2, r0 = 0.6, r1 = 4, teinte = [1, 1, 1], force = 0.6, avance = [0, 0, 0] } = {}) {
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, q = v * Math.sqrt(Math.random()); grain([p[0] + alea(0.6), p[1] + alea(0.6), p[2]], [Math.cos(a) * q + avance[0], Math.sin(a) * q + avance[1], haut * Math.random() + avance[2]], vie * (0.6 + Math.random() * 0.6), r0, r1 * (0.7 + Math.random() * 0.6), teinte, force); }
    }
    // Le temps passe ; le point d'accroche recule quand l'avion avance. Trop loin, on repart de l'avion
    function avance(v, dt, { fige, nuit = 0 }, suite = []) {
      const s = O.perMetre(O.latOf(v.y)); t += fige ? 0 : dt; heure.value = t; lum.value = lerp(1, 0.05, nuit); px.value = O.pixel() / view.m.getPixelRatio(); let neuf = false;
      if (!ancre || Math.hypot(ancre.x - v.x, ancre.y - v.y) / s > 15000 || Math.abs(ancre.z - v.z) > 12000) { ancre = { x: v.x, y: v.y, z: v.z }; A.nait.array.fill(-1e6); sale = NB + 1; neuf = true; }
      for (const o of [grains, ...suite]) o.position.set((ancre.x - v.x) / s, -(ancre.y - v.y) / s, ancre.z - v.z);
      return neuf;
    }
    const envoie = () => { // seulement les grains nouveaux, sauf quand la file vient de repartir du début
      if (!sale) return; const fin = k % NB || NB, tout = sale > fin;
      for (const n in A) { const a = A[n]; a.clearUpdateRanges(); if (!tout) a.addUpdateRange((fin - sale) * a.itemSize, sale * a.itemSize); a.needsUpdate = true; } sale = 0;
    };
    if (seul) return { grain, gerbe, maj(v, dt, o) { envoie(); avance(v, dt, o); }, vide() { ancre = null; }, jette() { for (const j of jette) j.dispose(); grains.removeFromParent(); } };

    // ----- Vapeur sur les ailes : une nappe de grains qui coule du bord avant vers l'arrière -----
    const W = aile(THREE, root, view.size || 60), NV = mobile ? 90 : 240, pv = new Float32Array(NV * 3), qv = new Float32Array(NV * 3), gv = new THREE.BufferGeometry();
    for (let i = 0; i < NV; i++) {
      const f = Math.random() * Math.max(0, W.L.length - 1), a = W.L[Math.floor(f)], b = W.L[Math.min(W.L.length - 1, Math.floor(f) + 1)], u = f % 1; if (!a) break;
      const av = lerp(a.av, b.av, u), ar = lerp(a.ar, b.ar, u), c = av - ar;
      pv.set([(i % 2 ? 1 : -1) * lerp(a.x, b.x, u), Math.min(a.y, b.y) + 0.1, av - c * (0.08 + Math.random() * 0.35)], i * 3); qv.set([c, Math.random(), 0.7 + Math.random() * 0.6], i * 3);
    }
    gv.setAttribute('position', new THREE.BufferAttribute(pv, 3)); gv.setAttribute('q', new THREE.BufferAttribute(qv, 3));
    const uv = { t: heure, px, lum, k: { value: 0 } };
    const matV = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: uv,
      vertexShader: `attribute vec3 q; uniform float t, px, k; varying float a, s;
        void main() { float u = fract(t * 3.1 * q.z + q.y); s = fract(q.y * 17.3 + floor(t * 3.1 * q.z + q.y) * .37); vec3 p = position; p.z -= u * q.x * (.5 + .35 * k); p.y += u * u * q.x * .05;
          float r = q.x * mix(.1, .24, u) * (.7 + .6 * k); vec4 e = modelViewMatrix * vec4(p, 1.); a = k * smoothstep(0., .2, u) * (1. - u) * smoothstep(1. - k * 1.15, 1.05 - k * .6, s);
          gl_Position = projectionMatrix * e; gl_PointSize = clamp(2. * r / (max(-e.z, .3) * px), 1., 500.); }`,
      fragmentShader: `uniform float lum; varying float a, s; ${BRUIT}
        void main() { vec2 p = gl_PointCoord * 2. - 1.; float d = dot(p, p); if (d > 1. || a < .01) discard; float n = fum(p * 1.4 + s * 60.); gl_FragColor = vec4(vec3(.96, .98, 1.) * lum, a * .6 * (1. - d) * smoothstep(.1, .75, n + .3)); }`,
    });
    const vapeur = new THREE.Points(gv, matV); vapeur.frustumCulled = false; vapeur.renderOrder = 6; vapeur.visible = false; root.add(vapeur); garde(gv, matV);

    // ----- Cône de vapeur, près de la vitesse du son -----
    const lg = view.longueur || W.bout * 2, gc = garde(new THREE.CylinderGeometry(1, 0.16, 1, 48, 10, true).rotateX(-Math.PI / 2)), uc = { t: heure, lum, k: { value: 0 } };
    const matC = garde(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: uc,
      vertexShader: 'varying vec3 p; varying float f, e; void main() { p = position; vec4 q = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); f = abs(dot(n, normalize(q.xyz))); e = abs(dot(normalize((modelViewMatrix * vec4(0., 0., 1., 0.)).xyz), normalize(q.xyz))); gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform float t, k, lum; varying vec3 p; varying float f, e; ${BRUIT}
        void main() { float u = .5 - p.z, an = atan(p.y, p.x), n = fum(vec2(an * 2.2, u * 3. - t * 9.)); float v = u + (n - .5) * .5, a = smoothstep(0., .6, u) * (1. - smoothstep(.62, 1., v)) * (1. - smoothstep(.94, 1., u)) * (1. - .55 * e * e); gl_FragColor = vec4(vec3(.97, .98, 1.) * lum, k * a * (.35 + .5 * n) * (1.15 - .6 * f)); }`,
    }));
    const cone = new THREE.Mesh(gc, matC); cone.scale.set(W.bout * 0.98, W.bout * 0.72, lg * 0.34); cone.position.set(0, 0, W.bord[2] + lg * 0.02); cone.frustumCulled = false; cone.renderOrder = 6; cone.visible = false; root.add(cone);

    // ----- Filets blancs aux bouts d'ailes -----
    const NF = mobile ? 50 : 110, DUREE = 2.6;
    const matF = garde(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: heure, px, lum },
      vertexShader: `attribute vec3 suite; attribute vec3 d; uniform float t, px; varying float a, c;
        void main() { vec4 q = modelViewMatrix * vec4(position, 1.); vec3 T = (modelViewMatrix * vec4(suite, 0.)).xyz; float age = (t - d.y) / ${DUREE.toFixed(1)}; vec3 n = normalize(cross(T, q.xyz) + 1e-6); float r = max(.05 + age * .5, -q.z * px * .7);
          q.xyz += n * d.x * r; c = d.x; a = d.z * (1. - smoothstep(.0, 1., age)) * min(1., .16 / r + .35); gl_Position = projectionMatrix * q; }`,
      fragmentShader: 'uniform float lum; varying float a, c; void main() { if (a < .004) discard; gl_FragColor = vec4(vec3(1.) * lum, a * (1. - c * c)); }',
    }));
    const filets = [1, -1].map((cote) => {
      const geo = garde(new THREE.BufferGeometry()), at = {}, idx = [];
      for (const n of ['position', 'suite', 'd']) { at[n] = new THREE.BufferAttribute(new Float32Array(NF * 2 * 3), 3); at[n].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, at[n]); }
      for (let i = 0; i < NF - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geo.setIndex(idx); const m = new THREE.Mesh(geo, matF); m.frustumCulled = false; m.renderOrder = 6; m.visible = false; scene.add(m);
      return { cote, at, m, P: [] };
    });
    // Le plus récent en tête ; P : { p: point accroché au monde, n: heure, a: force }
    function file(f, p, a) {
      const o = f.m.position, q = [p[0] - o.x, p[1] - o.y, p[2] - o.z], d = f.P[0];
      if (!d || t - d.n > 0.024) f.P.unshift({ p: q, n: t, a }); else Object.assign(d, { p: q });
      if (f.P.length > NF) f.P.length = NF;
      while (f.P.length && t - f.P[f.P.length - 1].n > DUREE) f.P.pop();
      f.m.visible = f.P.some((x) => x.a > 0.01); if (!f.m.visible) return;
      for (let i = 0; i < NF; i++) {
        const x = f.P[Math.min(i, f.P.length - 1)], y = f.P[Math.min(i + 1, f.P.length - 1)], z = f.P[Math.max(0, Math.min(i, f.P.length - 1) - 1)], T = [0, 1, 2].map((j) => z.p[j] - y.p[j]);
        for (const [j, s] of [[0, -1], [1, 1]]) { f.at.position.setXYZ(i * 2 + j, ...x.p); f.at.suite.setXYZ(i * 2 + j, ...T); f.at.d.setXYZ(i * 2 + j, s, x.n, i < f.P.length ? x.a : 0); }
      }
      for (const n in f.at) f.at[n].needsUpdate = true;
    }

    let kv = 0, kc = 0, reste = 0;
    const monde = (v, x, y, z) => { const [F, R, U] = v.ax; return [0, 1, 2].map((i) => -R[i] * x + U[i] * y + F[i] * z); }; // du repère de l'avion à la scène
    return {
      grain,
      gerbe,
      maj(v, dt, { fige, nuit = 0, humide = 0 }) {
        if (avance(v, dt, { fige, nuit }, filets.map((f) => f.m))) for (const f of filets) f.P.length = 0;
        if (fige || !dt) return;
        const chasse = v.a.g > 5, bas = 1 - doux(3000, 7500, v.z), charge = Math.abs(v.n), g0 = chasse ? 4.4 : v.a.g * 0.72, // l'air sec d'altitude ne fait presque pas de vapeur
          porte = doux(250, 700, (charge * v.a.m) / v.a.S); // kilos portés par mètre carré d'aile : un petit avion léger n'en porte jamais assez pour faire de la vapeur
        kv = lerp(kv, v.sol ? 0 : porte * doux(g0, g0 * 1.75, charge) * bas * (0.75 + 0.25 * humide), part(dt, 0.12)); uv.k.value = kv; vapeur.visible = kv > 0.02;
        const pres = v.a.cdw || v.a.mach > 0.93 ? doux(0.925, 0.975, v.mach) * (1 - doux(1.01, 1.06, v.mach)) * (1 - doux(4000, 11000, v.z)) : 0;
        kc = lerp(kc, pres, part(dt, 0.2)); uc.k.value = kc; cone.visible = kc > 0.02;
        const kf = v.sol ? 0 : Math.max(porte * doux(g0 * 0.62, g0 * 1.2, charge) * bas, humide > 0.4 && v.voletsK > 0.9 && v.vi < v.a.vref * 1.5 ? 0.35 * humide * porte : 0);
        for (const f of filets) file(f, monde(v, f.cote * W.bord[0], W.bord[1], W.bord[2]), kf * 0.75);
        // Eau soulevée par les roues sur une piste mouillée, embruns au ras de la mer
        reste = Math.min(reste + dt * 60, 6);
        while (reste >= 1) {
          reste--;
          if (v.sol && v.sous.piste && v.meteo.mu < 0.8 && v.V > 14) for (const c of [1, -1]) { const p = monde(v, c * v.a.roues[1][0], 0, v.a.roues[1][1]); p[2] = v.sous.h - v.z + 0.2; grain(p, [v.vel[0] * 0.45 + alea(2), v.vel[1] * 0.45 + alea(2), 1.5 + v.V * 0.04 * Math.random()], 0.7 + Math.random() * 0.7, 0.3, 1.4 + v.V * 0.03, [0.86, 0.9, 0.95], 0.22 * doux(14, 60, v.V)); }
          const ras = v.sous.eau && !v.sous.piste && !v.sol ? (1 - doux(12, 38, v.h)) * doux(80, 190, v.V) : 0;
          if (ras > 0.03) for (const c of [1, -1]) { const q = v.V * 0.12; grain([-v.f[0] * q * 3 + v.f[1] * c * (3 + Math.random() * 4), -v.f[1] * q * 3 - v.f[0] * c * (3 + Math.random() * 4), v.sous.h - v.z + 0.4], [v.f[0] * 14 + v.f[1] * c * 7 + alea(3), v.f[1] * 14 - v.f[0] * c * 7 + alea(3), 3 + Math.random() * 7], 1.2 + Math.random(), 0.8, 7, [0.93, 0.96, 1], 0.42 * ras); }
        }
        envoie();
      },
      // Les pneus brûlent en touchant la piste
      pneus(v, force) {
        for (const c of [1, -1]) for (let i = 0; i < 26 * force + 6; i++) { const p = monde(v, c * v.a.roues[1][0] + alea(0.4), 0, v.a.roues[1][1] - i * 0.12); p[2] = v.sous.h - v.z + 0.25; grain(p, [v.vel[0] * 0.3 * Math.random() + alea(1.4), v.vel[1] * 0.3 * Math.random() + alea(1.4), 0.4 + Math.random() * 1.5], 1.3 + Math.random() * 1.4, 0.35, 2.6 + force * 1.6, [0.78, 0.79, 0.82], 0.34 + 0.2 * force); }
      },
      force: () => ({ vapeur: kv, cone: kc }),
      jette() { for (const j of jette) j.dispose(); for (const o of [grains, vapeur, cone, ...filets.map((f) => f.m)]) o.removeFromParent(); },
    };
  }
  return { cree };
})();
