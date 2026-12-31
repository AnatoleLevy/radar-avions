// =====================================================================
//  Les vrais avions autour du simulateur
//
//  Ce sont les avions suivis en direct par le site, à leur vraie place, à leur vraie hauteur et avec la peinture de
//  leur compagnie. Rien n'est inventé : sans avion capté autour de toi, le ciel est vide.
//  Une demande toutes les 5 secondes, à la place de celles de la carte, qui est en pause pendant un vol.
//  Au loin, on ne voit que leurs feux ; les plus proches ont leur modèle 3D.
//
//  Ils sont dessinés avec les immeubles (ville.js) : un immeuble ou une colline peut donc les cacher.
//  Pendant un duel (duel.js), l'adversaire est dessiné ici aussi : c'est le seul avion qui n'est pas un vrai.
// =====================================================================
'use strict';

window.TRAFIC = (function () {
  const RAD = Math.PI / 180, FT = 0.3048, KT = 0.514444;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u;
  const ecart = (a, b) => ((b - a + 540) % 360) - 180;
  const RETARD = 7000; // on montre les avions avec 7 s de retard : leur trajet entre deux positions est alors connu
  const RAYON = 42, CADENCE = 5000; // milles marins (la portée du radar du cockpit) ; millisecondes
  const VUE = 46000; // mètres : plus loin, un avion n'est plus que sur le radar

  // ville : objet de ville.js ; O : outils de suivi3d.js ; sol(x, y) : hauteur du sol ; sauf : avion à ne pas montrer (celui que l'on pilote)
  function cree(THREE, L3, { O, ville, meteo, mobile = false, sol, sauf = '' }) {
    const { LUMIERE, communs, scene } = ville.atelier, avions = new Map(), formes = new Map(), max = mobile ? 3 : 8, peints = mobile ? 2 : 6;
    let fini = false, minuterie = 0, encours = false, qnh = 1013.25, dernierPeint = 0, vol = null, vus = 0, reponse = false;

    // -------------------------------------------------------------------
    // Positions en direct
    // -------------------------------------------------------------------
    async function demande() {
      clearTimeout(minuterie);
      if (fini) return;
      if (vol && !document.hidden && !encours) {
        encours = true;
        try {
          const r = await fetch(`${API}/api/aircraft?lat=${O.latOf(vol.y).toFixed(2)}&lon=${O.lonOf(vol.x).toFixed(2)}&dist=${RAYON}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }), d = await r.json();
          if (d.ok && !fini) recoit(d);
        } catch { /* on réessaie dans 5 s ; les avions déjà vus s'effacent d'eux-mêmes */ } finally { encours = false; }
      }
      if (!fini) minuterie = setTimeout(demande, CADENCE);
    }
    function recoit(d) {
      reponse = true;
      const heure = Math.abs(d.now - d.fetchedAt) < 15000 ? d.now : d.fetchedAt, Q = [];
      for (const ac of d.aircraft || []) {
        if (!ac.hex || ac.hex === sauf || !Number.isFinite(ac.lat) || !Number.isFinite(ac.lon) || ac.seen_pos > 30) continue;
        if (SHAPES.shapeOf(ac) === 'vehicle') continue;
        if (ac.nav_qnh > 950 && ac.nav_qnh < 1050 && ac.alt_baro < 10000) Q.push(ac.nav_qnh); // pression réglée à bord par les avions qui arrivent ou qui partent
        let a = avions.get(ac.hex);
        if (!a) avions.set(ac.hex, (a = { hex: ac.hex, S: [], g: null, etat: 'loin', vu: 0, train: 0 }));
        a.ac = ac; a.vu = Date.now();
        const auSol = ac.alt_baro === 'ground', s = { t: heure - (ac.seen_pos || 0) * 1000, x: O.mercX(ac.lon), y: O.mercY(ac.lat), alt: auSol ? null : Number(ac.alt_baro ?? ac.alt_geom), gs: (ac.gs || 0) * KT, vs: ((ac.baro_rate ?? ac.geom_rate ?? 0) * FT) / 60, roll: Number.isFinite(ac.roll) ? ac.roll : null, sol: auSol, cap: ac.true_heading ?? ac.track ?? null };
        const z = a.S[a.S.length - 1];
        if (!auSol && !Number.isFinite(s.alt)) continue;
        if (z && s.t <= z.t + 200) continue; // même position que la fois d'avant
        if (s.cap == null) s.cap = z ? (Math.hypot(s.x - z.x, s.y - z.y) / O.perMetre(ac.lat) > 8 ? (Math.atan2(s.x - z.x, z.y - s.y) / RAD + 360) % 360 : z.cap) : 0;
        a.S.push(s); if (a.S.length > 6) a.S.shift();
      }
      if (Q.length) { Q.sort((a, b) => a - b); qnh = Q[Q.length >> 1]; }
    }

    // Où était cet avion à l'instant t ? Une courbe passe par ses positions connues, à la bonne vitesse
    function pose(a, t) {
      const { S } = a, z = S[S.length - 1]; let i = S.length - 1;
      const v = (q) => { const k = q.gs * O.perMetre(O.latOf(q.y)) / 1000, c = q.cap * RAD; return [Math.sin(c) * k, -Math.cos(c) * k]; };
      if (S.length === 1 || t >= z.t) {
        const d = clamp(t - z.t, -20000, 14000), [vx, vy] = z.sol && z.gs < 1 ? [0, 0] : v(z);
        return { x: z.x + vx * d, y: z.y + vy * d, alt: z.alt == null ? null : z.alt + (z.vs / FT) * (d / 1000), cap: z.cap, vs: z.vs, gs: z.gs, roll: z.roll || 0, sol: z.sol };
      }
      while (i > 1 && S[i - 1].t > t) i--;
      const p = S[i - 1], q = S[i], T = q.t - p.t, u = clamp((t - p.t) / T, 0, 1), u2 = u * u, u3 = u2 * u, D = Math.hypot(q.x - p.x, q.y - p.y);
      const tan = (w) => { const l = Math.hypot(...w) * T, f = l > 2 * D ? (2 * D) / (l || 1) : 1; return [w[0] * T * f, w[1] * T * f]; }, m0 = tan(v(p)), m1 = tan(v(q));
      const h = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, 3 * u2 - 2 * u3, u3 - u2];
      return { x: h[0] * p.x + h[1] * m0[0] + h[2] * q.x + h[3] * m1[0], y: h[0] * p.y + h[1] * m0[1] + h[2] * q.y + h[3] * m1[1], alt: p.alt == null || q.alt == null ? q.alt ?? p.alt : lerp(p.alt, q.alt, u), cap: p.cap + ecart(p.cap, q.cap) * u, vs: lerp(p.vs, q.vs, u), gs: lerp(p.gs, q.gs, u), roll: lerp(p.roll || 0, q.roll || 0, u), sol: u < 0.5 ? p.sol : q.sol, mi: p.sol !== q.sol ? (p.sol ? u : 1 - u) : null };
    }

    // -------------------------------------------------------------------
    // Modèles : chaque avion est fondu en quelques morceaux, un par matière
    // -------------------------------------------------------------------
    function fond(gltf) { // { corps, sorti, rentre } : géométries, avec une matière par groupe
      const parts = { corps: new Map(), sorti: new Map(), rentre: new Map() }, V = new THREE.Vector3(), N = new THREE.Matrix3(), racine = gltf.scene.clone(true);
      racine.updateMatrixWorld(true);
      racine.traverse((o) => {
        if (!o.isMesh || !o.geometry.index) return;
        let ou = 'corps'; for (let q = o; q; q = q.parent) { if (/^option_/.test(q.name)) return; if (/^train_/.test(q.name)) ou = 'sorti'; else if (/^rentre_/.test(q.name)) ou = 'rentre'; }
        const L = parts[ou], n = o.material.name; if (!L.has(n)) L.set(n, { mat: o.material, M: [] }); L.get(n).M.push(o);
      });
      const colle = (L) => {
        if (!L.size) return null;
        const nv = [...L.values()].flatMap((l) => l.M).reduce((s, o) => s + o.geometry.attributes.position.count, 0), ni = [...L.values()].flatMap((l) => l.M).reduce((s, o) => s + o.geometry.index.count, 0);
        const P = new Float32Array(nv * 3), Q = new Int8Array(nv * 4), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4).fill(255), I = new Uint32Array(ni), G = new THREE.BufferGeometry(), noms = []; let v = 0, i = 0;
        for (const [nom, { mat, M }] of L) {
          const d = i;
          for (const o of M) {
            const A = o.geometry.attributes, X = o.geometry.index; N.getNormalMatrix(o.matrixWorld);
            for (let k = 0; k < A.position.count; k++) {
              V.fromBufferAttribute(A.position, k).applyMatrix4(o.matrixWorld); P.set([V.x, V.y, V.z], (v + k) * 3);
              if (A.normal) { V.fromBufferAttribute(A.normal, k).applyMatrix3(N).normalize(); Q[(v + k) * 4] = V.x * 127; Q[(v + k) * 4 + 1] = V.y * 127; Q[(v + k) * 4 + 2] = V.z * 127; }
              if (A.uv) { U[(v + k) * 2] = A.uv.getX(k); U[(v + k) * 2 + 1] = A.uv.getY(k); }
              if (A.color) for (let c = 0; c < 3; c++) C[(v + k) * 4 + c] = clamp(A.color.getComponent(k, c), 0, 1) * 255;
            }
            for (let k = 0; k < X.count; k++) I[i++] = v + X.getX(k);
            v += A.position.count;
          }
          G.addGroup(d, i - d, noms.length); noms.push([nom, mat]);
        }
        G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); G.setIndex(new THREE.BufferAttribute(I, 1));
        G.computeBoundingSphere();
        return { G, noms };
      };
      const base = (racine.children[0] || racine).userData;
      return { corps: colle(parts.corps), sorti: colle(parts.sorti), rentre: colle(parts.rentre), base };
    }
    const forme = (nom) => { if (!formes.has(nom)) { const j = AVIONS3D.loadModel(L3, nom).then((gltf) => ({ gltf, ...fond(gltf) })); j.catch(() => formes.delete(nom)); formes.set(nom, j); } return formes.get(nom); };

    const matiere = (verre) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...communs, uC: { value: new THREE.Color(1, 1, 1) }, uI: { value: null }, uA: { value: 0 }, uV: { value: verre ? 1 : 0 } },
      vertexShader: `attribute vec4 aCol; uniform vec3 mPhareP; varying vec3 vO, vN, vC; varying vec2 vU;
        void main() { vec4 w = modelMatrix * vec4(position, 1.); vO = w.xyz + mPhareP; vN = mat3(modelMatrix) * normal; vC = aCol.rgb; vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LUMIERE} uniform vec3 uC; uniform sampler2D uI; uniform float uA, uV; varying vec3 vO, vN, vC; varying vec2 vU;
        void main() {
          float L = max(length(vO), .01); mCache(L - 8.); mPlat = 0.; vec3 d = vO / L, N = normalize(vN); if (dot(N, d) > 0.) N = -N;
          vec3 R = reflect(d, N), ciel = mCielVers(vec3(R.xy, abs(R.z))), c = (uA > .5 ? pow(texture(uI, vU).rgb, vec3(.4545)) : uC) * pow(vC, vec3(.4545)); float s = max(dot(N, mSoleil), 0.) * uDirect, f = pow(1. - abs(dot(d, N)), 4.);
          c *= .56 + .46 * s + .12 * (N.z * .5 + .5) + .12 * (1. - uDirect); c = mix(c, mix(vec3(.07, .09, .11), ciel, .35), uV); c = mix(c, ciel, .05 + .3 * f);
          c += mLueurC * pow(max(dot(R, mSoleil), 0.), 90.) * uDirect * .7; vec3 nuit = uV * vec3(1., .85, .6) * .35 * smoothstep(.3, .8, mNuit);
          gl_FragColor = vec4(mSolAir(c, vO) + nuit * exp(-mTau(vO.z, L)), 1.); }` });

    async function monte(a) {
      a.etat = 'attend';
      const p = a.vol ? null : { hex: a.hex, ac: a.ac, shape: SHAPES.shapeOf(a.ac) }, nom = a.vol ? a.nom : Suivi3D.modelFor(p);
      try {
        const F = await forme(nom); if (fini || !(a.vol ? menes.has(a) : avions.has(a.hex))) return;
        const { cat, spec } = a.vol ? { cat: 'military', spec: a.spec } : O.peinture(THREE, F.gltf, p, false), base = F.base, kl = spec && base.longueur ? spec.len / base.longueur : 1, kw = spec && base.envergure ? spec.span / base.envergure : 1, kh = (kl + kw) / 2;
        const g = new THREE.Group(), avion = new THREE.Group(); g.add(avion); avion.matrixAutoUpdate = false; avion.scale.set(kw, kh, kl);
        const mats = new Map(), sorte = ([n, m]) => { if (!mats.has(n)) { const q = matiere(n === 'verre' || n === 'cadre'); q.uniforms.uC.value.copy(m.color).convertLinearToSRGB(); mats.set(n, q); } return mats.get(n); };
        const maille = (f) => { if (!f) return null; const m = new THREE.Mesh(f.G, f.noms.map(sorte)); m.renderOrder = 2; avion.add(m); return m; };
        Object.assign(a, { etat: 'pret', g, avion, mats, corps: maille(F.corps), sorti: maille(F.sorti), rentre: maille(F.rentre), k: [kw, kh, kl], pattes: -(base.sol || -3) * kh, demi: ((base.envergure || 34) * kw) / 2, long: (base.longueur || 38) * kl, peint: null, cat, F, p });
        a.ombre = new THREE.Mesh(GO, ombre()); a.ombre.material.uniforms.uT.value = [a.demi, a.long / 2, Math.max(1, a.long * 0.045)]; a.ombre.renderOrder = -4; a.ombre.frustumCulled = false; g.add(a.ombre);
        teinte(a, { derive: CATS[cat].color, ...(cat === 'military' ? {} : { gris: '#f2f4f7' }) });
        g.visible = false; scene.add(g); // caché jusqu'à sa mise en place : sinon il apparaît, le temps d'une image, en plein sur notre avion
      } catch { a.etat = 'rate'; }
    }
    function teinte(a, couleurs, images = {}) {
      for (const [n, m] of a.mats) { if (couleurs[n]) m.uniforms.uC.value.set(couleurs[n]).convertLinearToSRGB(); if (images[n]) { m.uniforms.uI.value = images[n]; m.uniforms.uA.value = 1; } }
    }
    function peint(a) { // peinture de la compagnie : une à la fois, c'est le plus long
      const { livery, colors } = a.vol ? a.habits(a.F.gltf) : O.peinture(THREE, a.F.gltf, a.p, true);
      a.peint = livery || { jette() {} }; teinte(a, colors, livery?.images);
    }
    function demonte(a) { a.g?.removeFromParent(); for (const m of a.mats?.values() || []) m.dispose(); a.peint?.jette?.(); a.ombre?.material.dispose(); Object.assign(a, { ombre: null, g: null, avion: null, mats: null, peint: null, etat: 'loin' }); }

    // -------------------------------------------------------------------
    // Avion mené par le simulateur (l'adversaire d'un duel) : { nom (modèle), vol (vol.js), spec, habits(gltf), devant (scène dessinée après les nuages) }. Sa place et ses axes viennent
    // de son vol, image par image. Rend l'objet dessiné : g (centré sur lui), avion (son modèle), dx, dy, dz (écarts avec nous, en mètres)
    // -------------------------------------------------------------------
    const menes = new Set();
    function mene(o) { const a = { hex: 'a1', etat: 'loin', g: null, haut: 9999, ...o }; menes.add(a); return a; }
    function renvoie(a) { if (menes.delete(a) && a.g) demonte(a); }

    // -------------------------------------------------------------------
    // Avions garés d'un aéroport dessiné à la main (altiport.js) : [{ nom, x, y, z (sol), cap, couleurs }]. Rend de quoi les enlever
    // -------------------------------------------------------------------
    const gares = new Set();
    function gare(L) {
      const moi = L.map((q) => {
        const o = { q, g: null, mats: new Map(), ombre: null }; gares.add(o);
        forme(q.nom).then((F) => {
          if (fini || !gares.has(o)) return;
          const g = new THREE.Group(), base = F.base, sorte = ([n, m]) => { if (!o.mats.has(n)) { const w = matiere(n === 'verre' || n === 'cadre'); if (q.couleurs[n]) w.uniforms.uC.value.set(q.couleurs[n]).convertLinearToSRGB(); else w.uniforms.uC.value.copy(m.color).convertLinearToSRGB(); w.visible = n !== 'disque'; o.mats.set(n, w); } return o.mats.get(n); };
          for (const f of [F.corps, F.sorti]) if (f) { const m = new THREE.Mesh(f.G, f.noms.map(sorte)); m.renderOrder = 2; g.add(m); }
          g.matrixAutoUpdate = false; o.pattes = -(base.sol || -1.2);
          o.ombre = new THREE.Mesh(GO, ombre()); o.ombre.material.uniforms.uT.value = [(base.envergure || 10) / 2, (base.longueur || 8) / 2, 0.6]; o.ombre.renderOrder = -3; o.ombre.frustumCulled = false; o.g = g; g.visible = o.ombre.visible = false; scene.add(g, o.ombre);
        }).catch(() => gares.delete(o));
        return o;
      });
      return () => { for (const o of moi) { gares.delete(o); o.g?.removeFromParent(); o.ombre?.removeFromParent(); o.ombre?.material.dispose(); for (const m of o.mats.values()) m.dispose(); } };
    }
    function placeGares(moi, s) {
      for (const { q, g, ombre: b, pattes } of gares) {
        if (!g) continue;
        const c = q.cap * RAD, dx = (q.x - moi.x) / s, dy = -(q.y - moi.y) / s, dz = q.z - moi.z; g.visible = b.visible = Math.hypot(dx, dy) < 6000;
        g.matrix.makeBasis(X.set(-Math.cos(c), Math.sin(c), 0), Y.set(0, 0, 1), Z.set(Math.sin(c), Math.cos(c), 0)).setPosition(dx, dy, dz + pattes); g.matrixWorldNeedsUpdate = true;
        b.position.set(dx, dy, dz + 0.12); b.rotation.z = -c;
      }
    }

    // -------------------------------------------------------------------
    // Feux : rouge à gauche, vert à droite, éclats blancs, gyrophare rouge, phares à l'approche
    // -------------------------------------------------------------------
    const NF = 6, GF = new THREE.BufferGeometry(), PF = new Float32Array(200 * NF * 3), CF = new Float32Array(200 * NF * 4);
    GF.setAttribute('position', new THREE.BufferAttribute(PF, 3).setUsage(THREE.DynamicDrawUsage)); GF.setAttribute('aC', new THREE.BufferAttribute(CF, 4).setUsage(THREE.DynamicDrawUsage));
    const MF = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: communs,
      vertexShader: `attribute vec4 aC; uniform float px; varying vec3 v, vO; varying float a; ${ville.atelier.AIRV}
        void main() { vO = position + mPhareP; float d = length(vO); v = aC.rgb; a = exp(-mTau(vO.z, d) * .55) * step(.01, aC.w); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); gl_PointSize = clamp(aC.w / (px * d), 2.4, 26.) * step(.01, aC.w); if (a < .02) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `${LUMIERE} varying vec3 v, vO; varying float a; void main() { mCache(length(vO) - 12.); float r = length(gl_PointCoord - .5) * 2., f = exp(-r * r * 5.) * (1. - smoothstep(.8, 1., r)); if (f < .02) discard; gl_FragColor = vec4(v * (.5 + smoothstep(.45, 0., r)), f * a); }` });
    const feux = new THREE.Points(GF, MF); feux.frustumCulled = false; feux.renderOrder = 6; scene.add(feux);

    // Ombre au sol : la silhouette de l'avion (fuselage, ailes en flèche, empennage), plus floue quand il est haut
    const GO = new THREE.PlaneGeometry(1, 1), ombre = () => new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...communs, uT: { value: [17, 18, 2] }, uH: { value: 0 } },
      vertexShader: 'uniform vec3 mPhareP, uT; uniform float uH; varying vec2 q; varying vec3 vO; void main() { q = position.xy * 2. * (max(uT.x, uT.y) + 4. + uH * .1); vec4 w = modelMatrix * vec4(q, 0., 1.); vO = w.xyz + mPhareP; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${LUMIERE} uniform vec3 uT; uniform float uH; varying vec2 q; varying vec3 vO;
        float trait(vec2 p, vec2 a, vec2 b, float r0, float r1) { vec2 d = b - a; float k = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return length(p - a - d * k) - mix(r0, r1, k); }
        void main() {
          mCache(length(vO) - 5.); vec2 p = vec2(abs(q.x), q.y); float e = uT.x, l = uT.y, d = trait(p, vec2(0., l * .92), vec2(0., -l * .85), uT.z, uT.z * .4);
          d = min(d, trait(p, vec2(0., l * .12), vec2(e, -l * .22), e * .17, e * .03)); d = min(d, trait(p, vec2(0., -l * .84), vec2(e * .36, -l * .98), e * .07, e * .03));
          float a = (.2 + .4 * uDirect) * smoothstep(1.2 + uH * .09, -1. - uH * .04, d) * smoothstep(420., 120., uH) * (1. - mNuit * .5); if (a < .01) discard; gl_FragColor = vec4(mSolAir(vec3(.03), vO), a); }` });

    // -------------------------------------------------------------------
    // À chaque image
    // -------------------------------------------------------------------
    const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), H = new THREE.Vector3(0, 0, 1), W = new THREE.Vector3();
    function place(moi, dt, taille) {
      const premier = !vol; vol = moi; if (premier) demande();
      const t = Date.now() - RETARD, s = O.perMetre(O.latOf(moi.y)), L = [], maintenant = Date.now(), nuit = meteo.ici.nuit; placeGares(moi, s);
      for (const [hex, a] of avions) {
        if (maintenant - a.vu > 45000 || !a.S.length) { if (a.g) demonte(a); avions.delete(hex); continue; }
        const q = pose(a, t); let dx = (q.x - moi.x) / s, dy = -(q.y - moi.y) / s;
        const h = q.sol && q.mi == null ? null : q.alt * FT + (qnh - 1013.25) * 8.23, pattes = a.pattes || 3.5;
        if (Math.hypot(dx, dy) > VUE) { if (a.g) demonte(a); Object.assign(a, { q, d: Infinity, dx, dy, dz: h == null ? 0 : h - moi.z, z: null }); continue; }
        const terre = h == null || h < 5500 ? sol(q.x, q.y) : null;
        let z = h == null ? (terre ?? 0) + pattes : terre == null ? h : Math.max(h, terre + pattes); if (q.mi != null) z = lerp((terre ?? 0) + pattes, z, clamp(q.mi, 0, 1));
        a.z = a.z == null || Math.abs(z - a.z) > 300 ? z : a.z + (z - a.z) * (1 - Math.exp(-dt / 0.7)); z = a.z; // les altitudes arrivent par marches de 8 m
        const dz = z - moi.z, d = Math.hypot(dx, dy, dz);
        Object.assign(a, { q, d, dx, dy, dz, haut: terre == null ? 9999 : z - pattes - terre });
        if (d < (taille + (a.demi || 18)) * 0.9 || couvert(z)) a.d = Infinity; // jamais dans notre avion ; et caché par les nuages
        L.push(a);
      }
      vus = L.filter((a) => a.d < VUE).length;
      for (const a of menes) { const v = a.vol, dx = (v.x - moi.x) / s, dy = -(v.y - moi.y) / s, dz = v.z - moi.z; L.push(Object.assign(a, { dx, dy, dz, d: Math.hypot(dx, dy, dz), haut: v.h, q: { cap: v.cap, vs: v.vz, gs: v.V, roll: v.roulis, sol: false } })); }
      L.sort((a, b) => a.d - b.d);
      let n = 0;
      L.forEach((a, i) => {
        const pres = a.vol || (i < max && a.d < 14000);
        if (pres && a.etat === 'loin') monte(a);
        if (a.g && !a.vol && (i >= max + 2 || a.d > 16000)) demonte(a);
        if (a.g) a.g.visible = Number.isFinite(a.d);
        if (!Number.isFinite(a.d)) return;
        const { q } = a, c = q.cap * RAD, vsol = Math.max(q.gs, 1), th = q.sol ? 0 : clamp(Math.atan2(q.vs, vsol) + (a.haut < 900 && q.vs < 0 ? 0.085 : 0.035), -0.2, 0.3), r = (q.roll || 0) * RAD; // en approche, le nez est un peu relevé
        Z.set(Math.sin(c) * Math.cos(th), Math.cos(c) * Math.cos(th), Math.sin(th)); X.crossVectors(H, Z).normalize(); Y.crossVectors(Z, X); // axes du modèle : gauche, haut, avant
        const x0 = X.clone(), y0 = Y.clone(); X.copy(x0).multiplyScalar(Math.cos(r)).addScaledVector(y0, Math.sin(r)); Y.copy(y0).multiplyScalar(Math.cos(r)).addScaledVector(x0, -Math.sin(r));
        if (a.vol) { const [F, R, U] = a.vol.ax; Z.set(...F); Y.set(...U); X.set(-R[0], -R[1], -R[2]); }
        if (a.avion) {
          if (a.vol) { const S = derriere(a.vol.z) ? scene : a.devant; if (a.g.parent !== S) S.add(a.g); }
          a.g.position.set(a.dx, a.dy, a.dz); M.makeBasis(X, Y, Z); a.avion.matrix.copy(M).scale(W.set(...a.k)); a.avion.matrixWorldNeedsUpdate = true;
          const h = Math.max(0, a.haut), S = communs.mSoleil.value, k = h / Math.max(S[2], 0.2); a.ombre.visible = h < 420;
          a.ombre.position.set(-S[0] * k, -S[1] * k, -h - a.pattes + 0.15); a.ombre.rotation.z = -c; a.ombre.material.uniforms.uH.value = h;
          const bas = a.vol ? a.vol.trainK > 0.5 : q.sol || a.haut < 750; if (a.sorti) a.sorti.visible = bas; if (a.rentre) a.rentre.visible = !bas;
          if (!a.peint && (a.vol || (a.d < 6000 && i < peints && performance.now() - dernierPeint > 1500))) { dernierPeint = performance.now(); peint(a); }
        }
        if (n + NF > 200 * NF) return;
        const e = a.demi || 17, l = a.long || 37, T = performance.now() / 1000 + (parseInt(a.hex, 16) % 97) / 37, bout = (k, u, v, w, C, R) => { PF.set([a.dx + X.x * u + Y.x * v + Z.x * w, a.dy + X.y * u + Y.y * v + Z.y * w, a.dz + X.z * u + Y.z * v + Z.z * w], (n + k) * 3); CF.set([...C, R], (n + k) * 4); };
        const jour = 0.35 + 0.65 * nuit, eclat = T % 1.15 < 0.05 || (T % 1.15 > 0.16 && T % 1.15 < 0.21) ? 1 : 0, vers = -(a.dx * Z.x + a.dy * Z.y + a.dz * Z.z) / a.d, phare = !q.sol && a.haut < 3000 && vers > 0.5 ? (vers - 0.5) * 2 : 0;
        bout(0, e, 0.4, -l * 0.08, [1, 0.1, 0.08], 1.6 * jour); bout(1, -e, 0.4, -l * 0.08, [0.1, 1, 0.35], 1.6 * jour);
        bout(2, e, 0.5, -l * 0.1, [1, 1, 1], q.sol && q.gs < 15 ? 0 : eclat * 5); bout(3, -e, 0.5, -l * 0.1, [1, 1, 1], q.sol && q.gs < 15 ? 0 : eclat * 5);
        bout(4, 0, l * 0.07, 0, [1, 0.12, 0.05], q.gs > 0.5 || !q.sol ? 2.6 * clamp(Math.sin(T * 5.4) * 3 - 2, 0, 1) : 0); bout(5, 0, -0.6, l * 0.32, [1, 0.97, 0.88], phare * 11);
        n += NF;
      });
      GF.setDrawRange(0, n); GF.attributes.position.needsUpdate = GF.attributes.aC.needsUpdate = true;
    }
    // De l'autre côté d'une couche de nuages, elle passe devant lui ; du même côté que nous, il se dessine par-dessus
    function derriere(z) {
      const { mNa, mNb, mMa, mMb, mOeil } = communs, moi = mOeil.value[2];
      return [[mNa.value, mMa.value], [mNb.value, mMb.value]].some(([n, m]) => m[3] > 0 && (moi > (n[0] + n[1]) / 2 ? z < n[0] : z > n[1]));
    }
    // Sous une couche de nuages épaisse, on ne voit pas les avions qui sont au-dessus (et inversement)
    function couvert(z) {
      const { mNa, mNb, mMa, mMb, mOeil } = communs, moi = mOeil.value[2];
      return [[mNa.value, mMa.value], [mNb.value, mMb.value]].some(([n, m]) => m[3] > 0 && m[0] > 0.55 && ((moi < n[0] && z > (n[0] + n[1]) / 2) || (moi > n[1] && z < (n[0] + n[1]) / 2)));
    }
    function jette() { fini = true; clearTimeout(minuterie); for (const a of [...avions.values(), ...menes]) if (a.g) demonte(a); avions.clear(); menes.clear(); for (const j of formes.values()) j.then((f) => { for (const k of ['corps', 'sorti', 'rentre']) f[k]?.G.dispose(); }).catch(() => {}); formes.clear(); GF.dispose(); MF.dispose(); GO.dispose(); feux.removeFromParent(); }
    // Pour le radar du cockpit : tous les avions en vol captés autour, même cachés par les nuages. Écarts en mètres et en pieds
    const voisins = () => (reponse ? [...avions.values()].filter((a) => a.q && !a.q.sol && a.dx != null).map((a) => ({ nom: callsignOf(a.ac) || a.ac.r || '', e: a.dx, n: a.dy, dh: a.dz / FT, vs: a.q.vs / FT * 60, cap: a.q.cap })) : null);
    return { place, gare, mene, renvoie, jette, voisins, combien: () => vus, liste: () => [...avions.values()].filter((a) => Number.isFinite(a.d)).sort((a, b) => a.d - b.d).map((a) => ({ hex: a.hex, nom: callsignOf(a.ac) || a.ac.r || a.hex, type: a.ac.t || '', d: a.d, dx: a.dx, dy: a.dy, dz: a.dz, vs: a.q.vs, sol: a.q.sol, etat: a.etat, peint: Boolean(a.peint) })) };
  }
  return { cree };
})();
