// =====================================================================
//  Traînée de condensation pour le suivi 3D : les lignes blanches que laissent les moteurs.
//  Chargée seulement avec la vue 3D (suivi3d.js). Sans ce fichier, la vue marche, sans traînée.
//
//  Elle se forme quand l'air est très froid : la vapeur d'eau des moteurs gèle aussitôt.
//  La température est celle que l'avion transmet ; sinon, la température habituelle à son altitude.
//  La traînée est donc une estimation : l'humidité de l'air, qui compte aussi, n'est pas connue.
//
//  Repère, en mètres, centré sur l'avion : x vers l'est, y vers le nord, z vers le haut.
// =====================================================================
'use strict';

window.TRAINEE = (function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

  const SEUIL = -40;      // °C : plus chaud, pas de traînée
  const LONGUEUR = 14000; // mètres, dans un air bien froid
  const N = 96;           // points par ligne, serrés près de l'avion
  const TOUR = 65536;     // le motif des volutes se répète à cette distance (mètres)

  // Température habituelle de l'air à une altitude donnée (atmosphère standard), altitude en pieds
  const usuelle = (ft) => Math.max(-56.5, 15 - 1.98 * (ft / 1000));
  // 0 = pas de traînée, 1 = traînée bien formée
  const force = (temp) => doux(SEUIL, SEUIL - 6, temp);

  // Une ligne par moteur. Deux moteurs côte à côte (B-52…) n'en font qu'une.
  function lignes(moteurs) {
    const L = [];
    for (const m of moteurs.slice().sort((a, b) => a.x - b.x)) if (!L.length || m.x - L[L.length - 1].x > 2.5 || L[L.length - 1].x * m.x < 0) L.push(m);
    return L;
  }

  function construit(THREE, { moteurs, envergure, queue }) {
    const L = lignes(moteurs), n = L.length * N * 2, idx = [];
    const tab = (k) => new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    const A = { position: tab(3), avant: tab(3), apres: tab(3), infos: tab(4), bord: new THREE.BufferAttribute(new Float32Array(n * 2), 2) };
    L.forEach((_, l) => {
      for (let i = 0; i < N; i++) {
        const j = (l * N + i) * 2;
        A.bord.setXY(j, -1, l * 7.3); A.bord.setXY(j + 1, 1, l * 7.3);
        if (i) idx.push(j - 2, j - 1, j, j - 1, j + 1, j);
      }
    });
    const geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(A)) geo.setAttribute(k, a);
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { px: { value: 0.001 }, nuit: { value: 0 } },
      // Ruban toujours tourné vers l'œil ; infos = demi-largeur, opacité, place dans le motif, distance à l'avion
      vertexShader: `
        attribute vec3 avant, apres; attribute vec4 infos; attribute vec2 bord;
        uniform float px; varying float vA, vU, vD, vHaut; varying vec2 vBord;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vec3 d = (modelViewMatrix * vec4(apres, 1.0)).xyz - (modelViewMatrix * vec4(avant, 1.0)).xyz;
          vec3 c = normalize(cross(d, p.xyz) + vec3(1e-9));
          float loin = length(p.xyz), mini = 0.9 * px * loin, w = max(infos.x, mini);
          p.xyz += c * bord.x * w;
          vA = infos.y * mix(1.0, sqrt(infos.x / w), 0.8) * smoothstep(6.0, 45.0, loin);
          vU = infos.z; vD = infos.w; vBord = bord;
          vHaut = dot(c * bord.x, (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform float nuit; varying float vA, vU, vD, vHaut; varying vec2 vBord;
        float alea(vec2 p) { p = vec2(mod(p.x, 1024.0), p.y); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float bruit(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(alea(i), alea(i + vec2(1, 0)), f.x), mix(alea(i + vec2(0, 1)), alea(i + vec2(1, 1)), f.x), f.y);
        }
        // Volutes d'une taille donnée, en mètres ; effacées quand elles deviennent plus petites qu'un pixel
        float volutes(float taille, float v) { float u = vU / taille; return mix(0.5, bruit(vec2(u, v * 1.6 + vBord.y * 5.0 + taille)), 1.0 - smoothstep(0.25, 0.9, fwidth(u))); }
        void main() {
          if (vA < 0.004) discard;
          float v = vBord.x, petit = volutes(8.0, v), moyen = volutes(32.0, v), grand = volutes(128.0, v);
          float b = mix(mix(petit, moyen, 0.5), mix(moyen, grand, 0.6), smoothstep(150.0, 1800.0, vD));
          float r = abs(v) + (b - 0.5) * 0.75;
          float a = vA * smoothstep(0.98, 0.12, r) * (0.72 + 0.5 * b) * (1.0 - smoothstep(0.86, 1.0, abs(v)));
          if (a < 0.004) discard;
          vec3 teinte = mix(vec3(0.62, 0.70, 0.82), vec3(1.0), clamp(0.72 + 0.4 * vHaut + 0.35 * (b - 0.5), 0.0, 1.0));
          gl_FragColor = vec4(teinte * mix(1.0, 0.42, nuit), min(a, 0.94));
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -0.5; // avant les vitres et les disques flous des moteurs
    mesh.visible = false;

    // Distances des points derrière l'avion : le début juste après la queue, puis de plus en plus espacés
    const debut = Math.max(6, queue * 0.95), D = Array.from({ length: N }, (_, i) => debut * Math.pow(LONGUEUR / debut, i / (N - 1)));
    const demi = 0.39 * envergure; // les tourbillons des ailes rassemblent les lignes en deux
    const P = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, f: 0, gx: 0, gy: 0 }));

    // chemin : points du trajet, de l'avion vers l'arrière { x, y, z, f } (f = force à cet endroit)
    // axes : gauche et haut de l'avion ; odo : distance parcourue depuis l'ouverture, pour que les volutes restent sur place
    function maj(chemin, [gauche, haut], odo) {
      const n2 = chemin.length;
      let total = 0;
      chemin.forEach((q, i) => { if (i) total += Math.max(0.01, Math.hypot(q.x - chemin[i - 1].x, q.y - chemin[i - 1].y)); q.d = total; });
      mesh.visible = n2 > 1 && total > debut && chemin.some((q) => q.f > 0.01);
      if (!mesh.visible) return;
      const pente = (i, k) => { const a = chemin[Math.max(0, i - 1)], b = chemin[Math.min(n2 - 1, i + 1)]; return (b[k] - a[k]) / (b.d - a.d); };
      const bout = Math.min(total, LONGUEUR);
      for (let j = 0, i = 1; j < N; j++) {
        const d = Math.min(D[j], total), p = P[j];
        while (i < n2 - 1 && chemin[i].d < d) i++;
        const a = chemin[i - 1], b = chemin[i], l = b.d - a.d, u = clamp((d - a.d) / l, 0, 1), u2 = u * u, u3 = u2 * u;
        // Courbe douce qui passe par les points enregistrés
        for (const k of ['x', 'y', 'z']) p[k] = (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * l * pente(i - 1, k) + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * l * pente(i, k);
        p.f = lerp(a.f, b.f, u);
        p.d = d;
      }
      P.forEach((p, j) => { const a = P[Math.max(0, j - 1)], b = P[Math.min(N - 1, j + 1)], h = Math.hypot(a.x - b.x, a.y - b.y); if (h > 0.01) { p.gx = -(a.y - b.y) / h; p.gy = (a.x - b.x) / h; } else if (j) { p.gx = P[j - 1].gx; p.gy = P[j - 1].gy; } });
      const base = odo % TOUR;
      L.forEach((m, l) => {
        const but = Math.abs(m.x) < 0.5 ? 0 : Math.sign(m.x) * demi;
        for (let j = 0; j < N; j++) {
          const p = P[j], { d } = p, e = lerp(m.x, but, doux(60, 900, d)), pres = 1 - doux(30, 400, d);
          const gx = lerp(p.gx, gauche.x, pres), gy = lerp(p.gy, gauche.y, pres), gz = gauche.z * pres;
          const x = p.x + gx * e + haut.x * m.y * pres, y = p.y + gy * e + haut.y * m.y * pres, z = p.z + gz * e + haut.z * m.y * pres - Math.min(90, 0.009 * d);
          const o = (l * N + j) * 2;
          const large = m.r * 0.75 + 0.02 * Math.pow(d, 0.86);
          const op = p.f * doux(debut, debut + 34, d) * (1 - doux(bout * 0.35, bout, d)) * lerp(0.95, 0.7, doux(500, 6000, d)) * (D[j] > total ? 0 : 1);
          for (const k of [o, o + 1]) { A.position.setXYZ(k, x, y, z); A.infos.setXYZW(k, large, op, base - d, d); }
        }
        for (let j = 0; j < N; j++) {
          const o = (l * N + j) * 2, a = (l * N + Math.max(0, j - 1)) * 2, b = (l * N + Math.min(N - 1, j + 1)) * 2;
          for (const k of [o, o + 1]) { A.avant.copyAt(k, A.position, a); A.apres.copyAt(k, A.position, b); }
        }
      });
      for (const k of ['position', 'avant', 'apres', 'infos']) A[k].needsUpdate = true;
    }
    return { mesh, maj, uniforms: mat.uniforms, jette() { geo.dispose(); mat.dispose(); } };
  }

  return { construit, force, usuelle, SEUIL, LONGUEUR };
})();
