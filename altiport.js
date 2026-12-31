// =====================================================================
//  Simulateur de vol : l'altiport de Megève
//
//  La piste, ses marques, le tarmac, les héliports, les bâtiments et le télésiège sont à leur vraie place, à leur vraie taille :
//   - contours mesurés sur la photo aérienne de l'IGN et dans OpenStreetMap ; hauteurs des bâtiments : BD TOPO de l'IGN ;
//   - autour de la piste, le sol est la photo aérienne de l'IGN (20 cm par point, gratuite, sans clé, Licence Ouverte).
//  Inventés : les façades, les voitures, les clients de la terrasse, les avions garés et les balises de l'hiver.
//  L'hiver, la piste est damée et non déneigée, comme le demande sa fiche officielle.
//
//  Repère de la piste, en mètres : u le long de l'axe depuis le bas (bout 15), c vers la droite en montant, z en altitude.
// =====================================================================
'use strict';

window.ALTIPORT = (function () {
  const CODE = 'LFHM', RAD = Math.PI / 180, L = 651, W = 8.7, SEUIL = 109; // W : de l'axe au milieu de la ligne blanche
  const COPIE = 'altiport de Megève : photo <a href="https://geoservices.ign.fr/bdortho">IGN</a>';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, doux = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const PHOTO = { u0: -70, u1: 790, c0: -95, c1: 125 }, BANDE = { u0: -6, u1: 657, c0: -22.4, c1: 22.4 }, PLACE = { u0: 536, u1: 724, c0: -56, c1: 114 };
  const ZONE = [[-70, -92], [760, -92], [760, 122], [-70, 122]]; // ici, les bâtiments sont ceux de ce fichier
  // Bord du goudron, mesuré tout autour du parking
  const TARMAC = [[536, 17], [553, 18], [568, 19.5], [578, 18.6], [594, 20], [603, 21.4], [608, 26.6], [606, 33.4], [599.6, 43], [597.4, 54.3], [598, 62.4], [601.3, 68.7], [595.6, 80], [593.3, 102.4], [593.2, 110], [603, 108.5], [640, 106], [668, 104], [690, 88], [712, 74], [720, 56], [700, 21], [664, 20], [659.5, 17.8], [662, -10], [664.3, -19], [663.8, -26], [652, -27], [650, -30], [636.5, -30], [636, -47], [631, -49.5], [613.4, -50.7], [597.7, -47.1], [593.4, -39.7], [600.8, -37.1], [607, -30.3], [603, -21.9], [590.8, -19.1], [575, -18.7], [536, -18.6]];
  const HELIPORTS = [{ P: [[577.7, 53.1], [565.8, 52], [566.8, 41.5], [578.7, 42.5]], o: [572.6, 47.4] }, { P: [[552.4, 51.3], [541.5, 50.7], [542.1, 40.1], [553, 40.7]], o: [546.8, 45.4] }];
  const PYLONES = [[965, 118.6], [981.4, 140.3], [1058.7, 242.7], [1101, 298.7], [1171, 391.4], [1256.3, 504.4], [1330.4, 602.6], [1389.5, 681], [1512.1, 843.3], [1570.3, 920.4]]; // télésiège de Radaz
  // Tirage au hasard, toujours le même
  const des = (g) => () => { g = (g * 16807) % 2147483647; return (g - 1) / 2147483646; };

  // ---------------------------------------------------------------------
  // Peinture de la piste et du parking
  // ---------------------------------------------------------------------
  const toile = (Z, w, h) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), kx = w / (Z.u1 - Z.u0), ky = h / (Z.c1 - Z.c0);
    x.setTransform(kx, 0, 0, ky, -Z.u0 * kx, -Z.c0 * ky); // désormais, on dessine en mètres : u vers la droite, c vers le bas
    return { c, x, kx, ky };
  };
  const trace = (x, P) => { x.beginPath(); P.forEach(([u, c], i) => (i ? x.lineTo(u, c) : x.moveTo(u, c))); };
  function grain(x, h, Z, n, a, b, alpha, l = 1.2) { for (let i = 0; i < n; i++) { const v = Math.round(lerp(a, b, h())); x.fillStyle = `rgba(${v},${v + 1},${v + 5},${alpha})`; x.fillRect(lerp(Z.u0, Z.u1, h()), lerp(Z.c0, Z.c1, h()), 0.1 + h() * l, 0.08 + h() * 0.16); } }
  function fissures(x, h, n, zone) {
    for (let i = 0; i < n; i++) {
      let [u, c] = zone(h), a = h() * 6.3; x.strokeStyle = `rgba(28,29,34,${0.2 + h() * 0.3})`; x.lineWidth = 0.05 + h() * 0.06; x.beginPath(); x.moveTo(u, c);
      for (let k = 0; k < 5 + h() * 9; k++) { a += (h() - 0.5) * 1.1; u += Math.cos(a) * 1.3; c += Math.sin(a) * 0.9; x.lineTo(u, c); } x.stroke();
    }
  }
  function peintPiste(mobile) {
    const h = des(1964), { c: image, x } = toile(BANDE, mobile ? 4096 : 8192, mobile ? 256 : 512), blanc = '#e9eae6', jaune = '#d9c14e';
    // Accotements gris clair, au bord un peu rongé par l'herbe
    const bord = (P, u) => { let i = 0; while (i < P.length - 2 && u > P[i + 1][0]) i++; const [a, b] = [P[i], P[i + 1]]; return lerp(a[1], b[1], clamp((u - a[0]) / (b[0] - a[0]), 0, 1)); };
    const D = [[-3, 12.2], [57, 13.4], [118, 13.8], [192, 14], [330, 15.6], [540, 17], [560, 19], [660, 21]], G = [[-3, 12.2], [15, 12.6], [63, 12], [108, 14.6], [203, 13.8], [330, 15.6], [556, 18.6], [660, 21]], cote = (P, s) => { const Q = []; for (let u = -2; u <= 655; u += 1.1) Q.push([u, s * (bord(P, u) + (h() - 0.5) * 0.22 + 0.3 * Math.sin(u * 0.31 + s) * Math.sin(u * 0.083))]); return Q; };
    trace(x, [...cote(D, 1), ...cote(G, -1).reverse()]); x.closePath(); x.save(); x.clip();
    x.fillStyle = '#8b8d92'; x.fillRect(-6, -23, 670, 46); grain(x, h, BANDE, 26000, 92, 176, 0.12); x.fillStyle = '#9b9b9a'; x.fillRect(-6, -13, 29.4, 26); // début : une dalle plus claire
    for (let i = 0; i < 60; i++) { const u = h() * 650, c = (h() > 0.5 ? 1 : -1) * (10 + h() * 8), r = 1 + h() * 4, v = h() > 0.5 ? 60 : 170; const g = x.createRadialGradient(u, c, 0, u, c, r); g.addColorStop(0, `rgba(${v},${v},${v},.2)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = g; x.fillRect(u - r, c - r, 2 * r, 2 * r); }
    // La piste, plus foncée : bandes d'enrobé, traces de pneus, fissures
    x.fillStyle = '#5d5f67'; x.fillRect(23.4, -9.1, L - 23.4, 18.2);
    for (let i = 0; i < 15000; i++) { const v = Math.round(62 + h() * 62); x.fillStyle = `rgba(${v},${v + 1},${v + 6},.13)`; x.fillRect(23.4 + h() * 626, -9 + h() * 17.8, 0.15 + h() * 2.4, 0.08 + h() * 0.2); }
    for (const c of [-6, -3, 0, 3, 6]) { x.fillStyle = 'rgba(38,39,45,.4)'; x.fillRect(23.4, c - 0.05, L - 23.4, 0.1); }
    for (let i = 0; i < 46; i++) { const u = 116 + h() * 130, l = 9 + h() * 46, c = (h() > 0.5 ? 1 : -1) * (0.9 + h() * 1.3) + (h() - 0.5) * 2.4; x.fillStyle = `rgba(22,22,25,${0.08 + h() * 0.13})`; x.fillRect(u, c, l, 0.16 + h() * 0.16); }
    fissures(x, h, 130, (q) => [23 + q() * 625, -18 + q() * 36]);
    x.restore();
    // Marques : seuil décalé (deux chevrons jaunes), barre, quatre bandes, « 15 », axe. En haut, une simple ligne : il n'y a pas de « 33 »
    x.fillStyle = blanc; const r = (u0, u1, c0, c1) => x.fillRect(u0, c0, u1 - u0, c1 - c0);
    for (const s of [-1, 1]) r(23.4, L, s * W - 0.26, s * W + 0.26); r(L - 0.6, L, -W, W); r(108, 109.5, -W, W);
    for (const c of [-6, -2.6, 2.55, 5.95]) r(115.5, 130.3, c - 0.55, c + 0.55);
    r(133.2, 142.8, -2.1, -1.2); r(141.6, 142.8, 0.4, 3.7); r(137.6, 138.8, 0.4, 3.7); r(133.2, 134.4, 0.4, 3.7); r(138.6, 142.6, 0.4, 1.35); r(133.6, 138.6, 2.75, 3.7);
    for (let u = 160.2; u < 640; u += 55) r(u, Math.min(u + 33, 640), -0.24, 0.24);
    x.strokeStyle = jaune; x.lineWidth = 1; for (const u of [38, 78]) { trace(x, [[u, 7.7], [u + 9.6, 0.2], [u, -7.7]]); x.stroke(); }
    // Peinture usée
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(93,95,103,${0.12 + h() * 0.3})`; x.fillRect(23.4 + h() * 627, -9 + h() * 18, 0.1 + h() * 0.7, 0.06 + h() * 0.1); }
    return image;
  }
  function peintPlace(mobile) {
    const h = des(1473), k = mobile ? 0.5 : 1, { c: image, x } = toile(PLACE, 2048 * k, 1852 * k), jaune = '#dcc33f', blanc = '#e4e5e2';
    const beton = (P, coul) => { trace(x, P); x.closePath(); x.fillStyle = coul; x.fill(); };
    beton([[568.2, 39.1], [569.2, 28.6], [572.7, 20.1], [583.1, 15.6], [586, 19], [576, 22.4], [571.8, 29.5], [571, 41]], '#8d8f92'); beton([[553, 45], [566, 46.4], [566, 48], [553, 46.8]], '#8d8f92');
    for (const { P, o: [u, c] } of HELIPORTS) { beton(P, '#96989a'); x.strokeStyle = jaune; x.lineWidth = 0.5; x.beginPath(); x.arc(u, c, 3.7, 0, 7); x.stroke(); x.strokeStyle = blanc; x.lineWidth = 0.3; trace(x, [[u - 0.4, c - 3.5], [u + 0.4, c + 3.5]]); x.stroke(); }
    trace(x, TARMAC); x.closePath(); x.save(); x.clip();
    x.fillStyle = '#85878b'; x.fillRect(530, -60, 200, 180); grain(x, h, PLACE, 26000, 88, 164, 0.12, 0.9);
    x.fillStyle = 'rgba(150,150,148,.5)'; x.fillRect(660, 20, 70, 90); x.fillRect(590, 66, 24, 50);
    for (let i = 0; i < 34; i++) { const c = -48 + i * 4.6; x.strokeStyle = 'rgba(48,49,54,.22)'; x.lineWidth = 0.09; trace(x, [[592, c], [728, c + 3]]); x.stroke(); } // joints de l'enrobé
    for (let i = 0; i < 70; i++) { const u = 596 + h() * 110, c = -46 + h() * 140, q = 0.4 + h() * 2.6, g = x.createRadialGradient(u, c, 0, u, c, q); g.addColorStop(0, 'rgba(34,34,37,.26)'); g.addColorStop(1, 'rgba(34,34,37,0)'); x.fillStyle = g; x.fillRect(u - q, c - q, 2 * q, 2 * q); } // taches d'huile
    fissures(x, h, 60, (q) => [596 + q() * 112, -46 + q() * 146]);
    x.restore();
    x.fillStyle = blanc; x.fillRect(606.7, 25.1, 50.4, 0.5);
    for (const [u0, u1, c, s] of [[604, 651.3, 17.35, 1], [604.8, 635.8, -24.1, -1]]) { x.fillStyle = jaune; x.fillRect(u0, c + s * 0.2, u1 - u0, 0.24); for (let u = u0; u < u1 - 0.7; u += 1.7) x.fillRect(u, c - 0.32, 0.95, 0.4); } // limite à ne pas franchir sans regarder la piste
    return image;
  }

  // ---------------------------------------------------------------------
  // Le sol : photo de l'IGN, parking, piste. O : outils de suivi3d.js ; haut(u, c) : altitude du sol, ou null
  // ---------------------------------------------------------------------
  function habille(mat, meteo, genre) { // genre : 0 photo, 1 parking, 2 piste
    if (!meteo) return mat;
    const { REGLAGES, AIR, NUAGE, SOL, GRAIN } = METEO3D.GLSL;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, meteo.partages());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aUC; varying vec3 vMeteo; varying vec2 vUC;').replace('#include <project_vertex>', '#include <project_vertex>\nvMeteo = (modelMatrix * vec4(transformed, 1.)).xyz; vUC = aUC;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${REGLAGES} ${AIR} ${NUAGE} float mPlat = 1.; ${SOL.replace('q += mVilles(c, o, L) * mNuit * mSolP.w * terre;', ';').replace('if (mSolP.y > 0.)', 'if (mSolP.y > 0. && mPlat > .5)')} ${GRAIN}\nvarying vec3 vMeteo; varying vec2 vUC;
        // Neige damée : le peigne de la dameuse, ses passages côte à côte, les traces de pneus et de skis
        vec3 aNeige(vec2 q, float w) {
          float n = textureLod(mBruit, vec3(q / vec2(90., 7.), .3), 0.).g, m = textureLod(mBruit, vec3(q.yx / 11., .7), 0.).b, k = clamp(1.4 - w * 9., 0., 1.);
          float passe = floor((q.y + 1.5) / 4.4), dans = abs(fract((q.y + 1.5) / 4.4) - .5) * 2.; vec3 c = vec3(.86, .895, .945) * (.95 + .05 * mod(passe, 2.) + .1 * (n - .5));
          c *= 1. - .07 * k * (.5 + .5 * sin(q.y * 42.)) - .09 * smoothstep(.93, 1., dans) - .1 * (m - .5);
          float t = textureLod(mBruit, vec3(q.x / 260., q.y / 1.9, .11), 0.).g; return c * (1. - .16 * smoothstep(.56, .78, t) * smoothstep(7., 1., abs(q.y)));
        }`).replace('#include <fog_fragment>', `{ vec3 o = vMeteo + mPhareP, c = gl_FragColor.rgb; float w = max(fwidth(vUC.x), fwidth(vUC.y)); vec3 tn = mNeige(o, 0., 1.) * 1.1;
          ${genre ? 'c *= 1. + (textureLod(mBruit, vec3(vUC / 23., .6), 0.).g - .5) * .22 + clamp(1.3 - w * 9., 0., 1.) * ((textureLod(mBruit, vec3(vUC / 1.7, .15), 0.).b - .5) * .3 + (textureLod(mBruit, vec3(vUC / .37, .45), 0.).b - .5) * .42 * clamp(1.3 - w * 40., 0., 1.)); // gravillons du goudron' : ''}
          ${genre === 0 ? 'c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), -.12) * vec3(1.06, 1.07, .98); c = mGrainSol(c, o);' : genre === 1 ? 'if (mSolP.y > 0.) { float n = textureLod(mBruit, vec3(vUC / 34., .4), 0.).g, f = smoothstep(.5, .66, n); c = mix(c, mix(aNeige(vUC.yx * vec2(1., .7), w) * tn, c * .5 + vec3(.34, .36, .40), .34 * f), mSolP.y); } mPlat = 0.;'
          : 'if (mSolP.y > 0.) { float a = abs(vUC.y), b = smoothstep(10.2, 11.6, a) * smoothstep(14.4, 12.6, a); vec3 q = aNeige(vUC, w); q = mix(q, vec3(.96, .97, .99), smoothstep(10.6, 11.4, a)); q *= 1. - .2 * smoothstep(9.4, 10.3, a) * smoothstep(11.2, 10.5, a) - .1 * b * textureLod(mBruit, vec3(vUC / 5., .2), 0.).g; c = mix(c, q * tn, mSolP.y); gl_FragColor.a *= mix(1., smoothstep(15.5, 13.5, a), mSolP.y); } mPlat = 0.;'}
          gl_FragColor.rgb = mSolAir(c, o); }`);
    };
    mat.customProgramCacheKey = () => `altiport-${genre}`; mat.fog = false; return mat;
  }

  function sol(THREE, { p, O, meteo, haut, mobile }) {
    const g = new THREE.Group(), jette = [], nappes = [];
    const nappe = (Z, pas, dz, ordre, mat, fondu, rogne) => {
      const nu = Math.round((Z.u1 - Z.u0) / pas[0]), nc = Math.round((Z.c1 - Z.c0) / pas[1]), P = [], C = [], T = [], Q = [], I = [];
      for (let j = 0; j <= nc; j++) for (let i = 0; i <= nu; i++) {
        const u = lerp(Z.u0, Z.u1, i / nu), c = lerp(Z.c0, Z.c1, j / nc); Q.push(u, c); P.push(p.dir[0] * u + p.droite[0] * c, p.dir[1] * u + p.droite[1] * c, 0);
        const b = fondu ? Math.min(u - Z.u0, Z.u1 - u, c - Z.c0, Z.c1 - c) : 99; C.push(1, 1, 1, doux(0, fondu || 1, b)); T.push(...(rogne ? rogne(u, c) : [i / nu, 1 - j / nc]));
        if (i < nu && j < nc) { const k = j * (nu + 1) + i; I.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1); }
      }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); G.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); G.setAttribute('aUC', new THREE.Float32BufferAttribute(Q, 2)); G.setIndex(I);
      const m = new THREE.Mesh(G, mat); m.renderOrder = ordre; m.frustumCulled = false; g.add(m); jette.push(G, mat); nappes.push({ G, Q, dz }); return m;
    };
    const matiere = (genre, map) => { const q = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, map }); return meteo ? habille(q, meteo, genre) : q; };
    const texture = (image) => { const t = new THREE.CanvasTexture(image); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 12; jette.push(t); return t; };
    nappe(PLACE, [6, 6], 0.03, -13, matiere(1, texture(peintPlace(mobile))));
    nappe(BANDE, [10, 3.2], 0.05, -12, matiere(2, texture(peintPiste(mobile))));

    // Photo de l'IGN, demandée une seule fois ; en attendant, ou sans elle, on voit la photo du fond de carte
    const R = 40075016.686, X = (x) => (x - 0.5) * R, Y = (y) => (0.5 - y) * R, coin = (u, c) => [p.ax + (p.dir[0] * u + p.droite[0] * c) * p.s, p.ay - (p.dir[1] * u + p.droite[1] * c) * p.s];
    const B = [[PHOTO.u0, PHOTO.c0], [PHOTO.u1, PHOTO.c0], [PHOTO.u0, PHOTO.c1], [PHOTO.u1, PHOTO.c1]].map(([u, c]) => { const [x, y] = coin(u, c); return [X(x), Y(y)]; }), x0 = Math.min(...B.map((q) => q[0])), x1 = Math.max(...B.map((q) => q[0])), y0 = Math.min(...B.map((q) => q[1])), y1 = Math.max(...B.map((q) => q[1]));
    const fin = (1 / (R * p.s)) * (mobile ? 2 : 4), wi = Math.round((x1 - x0) * fin), hi = Math.round((y1 - y0) * fin), im = new Image(); let mort = false;
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (mort) return; const t = new THREE.Texture(im); Object.assign(t, { colorSpace: THREE.SRGBColorSpace, anisotropy: 12, needsUpdate: true }); jette.push(t);
      const m = nappe(PHOTO, [10, 10], 0, -14, matiere(0, t), 34, (u, c) => { const [x, y] = coin(u, c); return [(X(x) - x0) / (x1 - x0), (Y(y) - y0) / (y1 - y0)]; }); m.layers.set(1); pose();
    };
    im.src = `https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=HR.ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg&BBOX=${x0.toFixed(1)},${y0.toFixed(1)},${x1.toFixed(1)},${y1.toFixed(1)}&WIDTH=${wi}&HEIGHT=${hi}`;
    jette.push({ dispose() { mort = true; im.onload = null; im.src = ''; } });

    // Pose les nappes sur le relief ; faux tant qu'une partie du relief n'est pas arrivée
    function pose() {
      let tout = true;
      for (const { G, Q, dz } of nappes) { const A = G.attributes.position; for (let i = 0; i < A.count; i++) { const z = haut(Q[i * 2], Q[i * 2 + 1]); if (z == null) tout = false; A.setZ(i, (z ?? haut(clamp(Q[i * 2], 0, L), 0) ?? 0) + dz); } A.needsUpdate = true; }
      return tout;
    }
    return { g, jette, pose };
  }

  // ---------------------------------------------------------------------
  // Les bâtiments et tout ce qui les entoure
  // ---------------------------------------------------------------------
  // Matières : 0 lisse, 1 bois, 2 vitre, 3 tôle nervurée, 4 pierre, 5 lisse et sans neige, 6 bardeaux, 7 neige, 8 seulement l'hiver, 9 vitre de voiture
  function construit(THREE, { p, ville, haut, mobile }) {
    const { LUMIERE, communs, scene } = ville.atelier, g = new THREE.Group(), jette = [], P = [], N = [], C = [], T = [], U = [], ombres = [], h = des(77);
    const rvb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255), E = (q) => [p.dir[0] * q[0] + p.droite[0] * q[1], p.dir[1] * q[0] + p.droite[1] * q[1], q[2]];
    // Une face plane, en (u, c, z). leve : points soulevés par l'épaisseur de neige
    function face(Q, coul, t = 0, { uv = null, leve = null } = {}) {
      const V = Q.map(E), a = V[0], e = V[1].map((v, i) => v - a[i]), f = V[V.length - 1].map((v, i) => v - a[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, k = typeof coul === 'string' ? rvb(coul) : coul, le = Math.hypot(...e) || 1, ex = e.map((v) => v / le), nn = n.map((v) => v / l), ey = [nn[1] * ex[2] - nn[2] * ex[1], nn[2] * ex[0] - nn[0] * ex[2], nn[0] * ex[1] - nn[1] * ex[0]];
      for (let i = 1; i + 1 < V.length; i++) for (const j of [0, i, i + 1]) { P.push(...V[j]); N.push(...nn); C.push(...k); T.push(t, leve?.[j] || 0); const d = V[j].map((v, q) => v - a[q]); U.push(...(uv ? uv[j] : [d[0] * ex[0] + d[1] * ex[1] + d[2] * ex[2], d[0] * ey[0] + d[1] * ey[1] + d[2] * ey[2]])); }
    }
    const mur = (a, b, z0, z1, coul, t) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); face([[...a, z0], [...b, z0], [...b, z1], [...a, z1]], coul, t, { uv: [[0, 0], [l, 0], [l, z1 - z0], [0, z1 - z0]] }); };
    // Une ouverture posée sur un mur : de s0 à s1 mètres le long de a vers b
    function baie(a, b, s0, s1, z0, z1, { cadre = '#e8e4da', verre = '#1d262c', t = 2, m = 0.1, dehors = 0.05, volets = '', croise = 0 } = {}) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [d[1], -d[0]], q = (s, e) => [a[0] + d[0] * s + n[0] * e, a[1] + d[1] * s + n[1] * e];
      if (cadre) mur(q(s0 - m, dehors), q(s1 + m, dehors), z0 - m, z1 + m, cadre, 5); mur(q(s0, dehors + 0.03), q(s1, dehors + 0.03), z0, z1, verre, t);
      for (let i = 1; i < croise; i++) { const s = lerp(s0, s1, i / croise); mur(q(s - 0.04, dehors + 0.05), q(s + 0.04, dehors + 0.05), z0, z1, cadre, 5); }
      if (volets) for (const [x, y] of [[s0 - m - 0.55, s0 - m - 0.04], [s1 + m + 0.04, s1 + m + 0.55]]) mur(q(x, dehors + 0.04), q(y, dehors + 0.04), z0 - 0.05, z1 + 0.05, volets, 1);
    }
    function boite([u, c, z], cap, x0, x1, y0, y1, z0, z1, coul, t = 0, leve = false) { // x vers l'avant de l'objet, y vers sa droite
      const a = cap * RAD, q = (x, y, w) => [u + x * Math.cos(a) - y * Math.sin(a), c + x * Math.sin(a) + y * Math.cos(a), z + w], B = [q(x0, y0, z0), q(x1, y0, z0), q(x1, y1, z0), q(x0, y1, z0)], H = [q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1)];
      face(H, coul, t); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face([B[i], B[j], H[j], H[i]], coul, t); }
      if (leve) { const s = H.map((v) => [v[0], v[1], v[2] + 0.02]); face(s, '#f2f5fa', 7, { leve: [0.6, 0.6, 0.6, 0.6] }); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face([s[i], s[j], s[j], s[i]], '#dfe6f0', 7, { leve: [0, 0, 0.6, 0.6] }); } }
    }
    // Bâtiment à toit en pente (faîte de la face p0-p3 à la face p1-p2) ou à toit plat (f = 0). Rend ses murs, pour y percer des ouvertures
    function maison({ P: Q, h: e, f = 0, murs, t = 0, toit, tt = 3, deb = 0.5, rive = '#4a4d50', socle = 0, z: zz }) {
      const mid = Q.reduce((s, q) => [s[0] + q[0] / Q.length, s[1] + q[1] / Q.length], [0, 0]), z = zz ?? haut(...mid) ?? 1470, z1 = z + e, n = Q.length;
      let s = 0; for (let i = 0; i < n; i++) { const a = Q[i], b = Q[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } const R = s > 0 ? Q : [Q[1], Q[0], Q[3], Q[2]]; // même sens pour tous
      for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; mur(a, b, z - 3, z + socle, '#8d8a83', 4); mur(a, b, z + socle, z1, murs, t); }
      ombres.push({ B: R, z, h: e + (f - e > 0 ? (f - e) * 0.5 : 0) });
      if (!f) {
        const G = R.map(([u, c]) => { const d = Math.hypot(u - mid[0], c - mid[1]); return [u + ((u - mid[0]) / d) * deb, c + ((c - mid[1]) / d) * deb]; }), T3 = THREE.ShapeUtils.triangulateShape(G.map((q) => new THREE.Vector2(...q)), []);
        for (const w of T3) { face(w.map((i) => [...G[i], z1 + 0.35]), toit, tt); face(w.map((i) => [...G[i], z1 + 0.37]), '#f2f5fa', 7, { leve: [1, 1, 1] }); }
        for (let i = 0; i < n; i++) { const a = G[i], b = G[(i + 1) % n]; mur(a, b, z1 - 0.1, z1 + 0.35, rive, 0); face([[...a, z1 + 0.35], [...b, z1 + 0.35], [...b, z1 + 0.37], [...a, z1 + 0.37]], '#e3e9f2', 7, { leve: [0, 0, 1, 1] }); }
        return { z, z1, R };
      }
      const [a, b, c, d] = R, m0 = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], m1 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], lf = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]), F = [(m1[0] - m0[0]) / lf, (m1[1] - m0[1]) / lf], lt = Math.hypot(d[0] - a[0], d[1] - a[1]) / 2, S = [(d[0] - m0[0]) / lt, (d[1] - m0[1]) / lt], pe = (f - e) / lt, zf = z + f;
      for (const [q, r, m] of [[b, c, m1], [d, a, m0]]) { const l = Math.hypot(r[0] - q[0], r[1] - q[1]); face([[...q, z1], [...r, z1], [...m, zf]], murs, t, { uv: [[0, e - socle], [l, e - socle], [l / 2, f - socle]] }); }
      const coin = (q, sf, ss, dz) => [q[0] + F[0] * sf * deb + S[0] * ss * deb, q[1] + F[1] * sf * deb + S[1] * ss * deb, (ss ? z1 - pe * deb : zf) + dz], ep = 0.26;
      for (const [q0, q1, ss] of [[a, b, -1], [d, c, 1]]) {
        const A = (dz) => coin(q0, -1, ss, dz), B = (dz) => coin(q1, 1, ss, dz), M1 = (dz) => coin(m1, 1, 0, dz), M0 = (dz) => coin(m0, -1, 0, dz);
        face([A(ep), B(ep), M1(ep), M0(ep)], toit, tt); face([A(0), B(0), M1(0), M0(0)], rive, 1); face([A(0), B(0), B(ep), A(ep)], rive, 0); face([B(0), M1(0), M1(ep), B(ep)], rive, 0); face([A(0), M0(0), M0(ep), A(ep)], rive, 0);
        const k = ep + 0.02; face([A(k), B(k), M1(k), M0(k)], '#f2f5fa', 7, { leve: [1, 1, 1, 1] }); face([A(k), B(k), B(k), A(k)], '#e6ecf5', 7, { leve: [0, 0, 1, 1] }); face([B(k), M1(k), M1(k), B(k)], '#e3e9f2', 7, { leve: [0, 0, 1, 1] }); face([A(k), M0(k), M0(k), A(k)], '#e3e9f2', 7, { leve: [0, 0, 1, 1] });
      }
      return { z, z1, zf, R };
    }
    const largeur = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Mur le plus tourné vers un point : la porte d'un hangar regarde le tarmac
    const vers = (R, q) => { let m = null; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length], l = largeur(a, b), n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], o = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.hypot(q[0] - o[0], q[1] - o[1]), s = ((q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1]) / d; if (l > 3 && (!m || s > m.s)) m = { a, b, s, l }; } return m; };
    const porteHangar = (m, z, ht, coul, n) => { const e = m.l * 0.08, w = (m.l - 2 * e) / n; for (let i = 0; i < n; i++) { baie(m.a, m.b, e + i * w + 0.05, e + (i + 1) * w - 0.05, z, z + ht, { cadre: '#3f4448', verre: coul, t: 3, m: 0.05 }); baie(m.a, m.b, e + i * w + w * 0.15, e + (i + 1) * w - w * 0.15, z + ht * 0.66, z + ht * 0.84, { cadre: '', dehors: 0.1 }); } };

    // ----- Le chalet-restaurant et sa terrasse, tournés vers la piste -----
    const bois = '#7a5233', boisClair = '#9a6b42', crepi = '#e6dfd0', ardoise = '#4b4a4d';
    const ch = maison({ P: [[653.2, -36], [653.2, -52.4], [665, -52.4], [665, -36]], h: 3.5, f: 5.9, murs: bois, t: 1, toit: ardoise, tt: 6, deb: 1.5, rive: '#5a3b24', socle: 1 });
    const an = maison({ P: [[653.4, -28.6], [653.4, -36], [665, -36], [665, -28.6]], h: 3.1, f: 4.3, murs: crepi, t: 0, toit: '#66706c', tt: 3, deb: 0.7, rive: '#5a3b24', socle: 0.5, z: ch.z });
    { // baies vitrées vers la terrasse et vers la piste, fenêtres à volets derrière, pignon vitré, cheminée
      const t = vers(ch.R, [630, -44]), d = vers(ch.R, [680, -44]), v = vers(an.R, [630, -32]), w = vers(an.R, [656, 0]);
      for (let i = 0; i < 4; i++) baie(t.a, t.b, 1 + i * 3.8, 4.2 + i * 3.8, ch.z + 0.5, ch.z + 2.9, { cadre: '#5a3b24', croise: 3 });
      for (const s of [2.5, 6.5, 10.5]) baie(d.a, d.b, s, s + 1.2, ch.z + 1.4, ch.z + 2.6, { volets: '#8a2f23' });
      baie(v.a, v.b, 0.8, 3.2, an.z + 0.4, an.z + 2.5, { cadre: '#5a3b24', croise: 2 }); baie(v.a, v.b, 4.4, 5.5, an.z, an.z + 2.2, { verre: '#6d4427', t: 1, cadre: '#5a3b24' });
      baie(w.a, w.b, 1, 5.4, an.z + 0.7, an.z + 2.6, { cadre: '#5a3b24', croise: 4 }); baie(w.a, w.b, 7.2, 10.6, an.z + 0.7, an.z + 2.6, { cadre: '#5a3b24', croise: 3 });
      boite([661.6, -47, ch.z], 0, -0.45, 0.45, -0.45, 0.45, 3.5, 7, '#9a9186', 4); boite([661.6, -47, ch.z], 0, -0.6, 0.6, -0.6, 0.6, 7, 7.15, '#55514c', 0, true);
      // Antenne et mât, sur l'annexe : c'est de là que l'on parle aux avions
      boite([663, -30.5, an.z], 0, -0.04, 0.04, -0.04, 0.04, 3, 9.5, '#c9ccce', 5); boite([663, -30.5, an.z], 0, -0.7, 0.7, -0.03, 0.03, 8.4, 8.5, '#c9ccce', 5);
      // Terrasse : plancher, garde-corps, parasols blancs, tables et clients
      const zt = Math.max(ch.z + 0.1, (haut(643, -36) ?? ch.z) + 0.35), Z = [643, -36, zt]; boite(Z, 0, -6.4, 9.6, -7.6, 7.6, -1.6, 0, '#8f6b48', 1);
      for (const [x0, x1, y0, y1] of [[-6.4, 9.4, 7.5, 7.6], [-6.4, -6.3, -7.6, 7.6], [-6.4, 6, -7.6, -7.5]]) { boite(Z, 0, x0, x1, y0, y1, 0.95, 1.05, '#6b4529', 5); boite(Z, 0, x0, x1, y0, y1, 0.5, 0.56, '#6b4529', 5); const n = Math.round(Math.max(x1 - x0, y1 - y0) / 1.5); for (let i = 0; i <= n; i++) { const x = lerp(x0, x1 - 0.1, i / n), y = lerp(y0, y1 - 0.1, i / n); boite(Z, 0, x, x + 0.1, y, y + 0.1, 0, 1, '#6b4529', 5); } }
      for (const x of [-3.6, 0.2]) for (const y of [-0.8, -4.2]) { // vus de la photo : quatre grands parasols carrés
        boite(Z, 0, x - 0.04, x + 0.04, y - 0.04, y + 0.04, 0, 2.9, '#8a6a48', 5); const o = [Z[0] + x, Z[1] + y, zt + 3.1], k = [[-1.65, -1.65], [1.65, -1.65], [1.65, 1.65], [-1.65, 1.65]].map(([a, b]) => [o[0] + a, o[1] + b, zt + 2.35]); for (let i = 0; i < 4; i++) face([k[i], k[(i + 1) % 4], o], '#f4f1ea', 5);
      }
      for (const x of [-3.6, 0.2, 4.2]) for (const y of [4.6, 1.8, -0.8, -4.2]) { boite(Z, 0, x - 0.45, x + 0.45, y - 0.45, y + 0.45, 0.68, 0.74, '#c9a77c', 1); boite(Z, 0, x - 0.05, x + 0.05, y - 0.05, y + 0.05, 0, 0.68, '#3b3d3f', 5); for (const [a, b] of [[-0.9, 0], [0.9, 0], [0, 0.9]]) if (h() < 0.7) { boite(Z, 0, x + a - 0.2, x + a + 0.2, y + b - 0.2, y + b + 0.2, 0.36, 0.44, '#7c5636', 1); if (h() < 0.6) passant([Z[0] + x + a, Z[1] + y + b, zt - 0.42], h() * 360); } }
    }
    function passant(o, cap) { const coul = ['#b8352b', '#2c5f9e', '#e0b13a', '#3e7f58', '#f0efe9', '#39424b', '#d4703a'][Math.floor(h() * 7)]; boite(o, cap, -0.13, 0.13, -0.2, 0.2, 0, 0.82, '#2f3944', 5); boite(o, cap, -0.15, 0.15, -0.25, 0.25, 0.82, 1.45, coul, 5); boite(o, cap, -0.11, 0.11, -0.1, 0.1, 1.48, 1.75, h() < 0.5 ? '#c99a7a' : '#7a5a45', 5); boite(o, cap, -0.13, 0.13, -0.12, 0.12, 1.66, 1.8, ['#3a2a20', '#1f2226', '#a8322a'][Math.floor(h() * 3)], 5); }
    for (const [u, c, a] of [[616, -30, 40], [617.2, -30.6, 220], [634, 60, 120], [655.6, 41, 10], [598, 96, 80], [649, -24, 300]]) passant([u, c, haut(u, c) ?? 1470], a);

    // ----- Petit chalet au bord du parking, cabane technique, hangar du bas -----
    const petit = maison({ P: [[595.3, -43.4], [590.9, -50.4], [586.2, -47.5], [590.6, -40.5]], h: 2.6, f: 4.3, murs: bois, t: 1, toit: '#56483f', tt: 6, deb: 0.7, rive: '#4a3222', socle: 0.5 }); { const m = vers(petit.R, [612, -38]); baie(m.a, m.b, m.l * 0.3, m.l * 0.3 + 1, petit.z, petit.z + 2, { verre: '#6d4427', t: 1, cadre: '#4a3222' }); }
    maison({ P: [[462.8, -66.4], [468.7, -66.4], [468.7, -74.4], [462.8, -74.4]], h: 2.9, murs: '#cfcabd', toit: '#a59f93', tt: 0, deb: 0.2 });
    const bas = maison({ P: [[167.2, 52.5], [167.2, 40.2], [181.7, 39.4], [181.7, 51.8]], h: 4.6, f: 6.8, murs: '#8d9498', t: 3, toit: '#a9b7c0', deb: 0.6, rive: '#6e787e' }); { const m = vers(bas.R, [160, 46]); porteHangar(m, bas.z, 3.8, '#b3bbbf', 3); }

    // ----- Les trois hangars -----
    const A = maison({ P: [[614.8, 78.6], [614.8, 102.4], [636.4, 102.6], [636.4, 79.4]].map((q) => q), h: 7.4, f: 9.8, murs: '#6d7378', t: 3, toit: '#565c62', deb: 0.7, rive: '#3e4347', z: haut(612, 82) }); { const m = vers(A.R, [625, 40]); porteHangar(m, A.z, 5.6, '#a4abb0', 4); }
    maison({ P: [[618.4, 74.4], [634, 75.2], [634.2, 78.9], [618.4, 78.6]], h: 4.4, murs: '#7b8186', t: 3, toit: '#5a6066', deb: 0.25, z: A.z });
    const Bt = maison({ P: [[646, 86.9], [660.2, 71.9], [674.9, 85.6], [661.1, 100.5]].reverse(), h: 6.3, f: 8.8, murs: '#747c84', t: 3, toit: '#66727e', deb: 0.7, rive: '#454c53' }); { const m = vers(Bt.R, [640, 60]); porteHangar(m, Bt.z, 4.8, '#a8302a', 3); }
    const Ch = maison({ P: [[661.7, 24.4], [696, 27.4], [693.6, 52.4], [659.3, 50]], h: 6.8, f: 9.2, murs: '#9ba39a', t: 3, toit: '#b9c8b8', deb: 0.8, rive: '#7f887e', z: haut(657, 38) }); { const m = vers(Ch.R, [630, 34]); porteHangar(m, Ch.z, 5.4, '#c7cdc6', 5); }
    maison({ P: [[696, 31.6], [715.6, 33.2], [713.8, 54.1], [694.2, 52.4]], h: 5, murs: '#b9b2a4', toit: '#6b4f48', tt: 0, deb: 0.35, z: Ch.z - 0.4 });
    const Eh = maison({ P: [[671.5, 50.8], [691.8, 52.4], [690.5, 69.4], [670.1, 67.8]], h: 4.6, murs: '#c3bcae', toit: '#8b7f73', tt: 0, deb: 0.35, z: Ch.z - 0.3 }); { const m = vers(Eh.R, [660, 62]); for (let i = 0; i < 4; i++) baie(m.a, m.b, 1.4 + i * 4, 3.4 + i * 4, Eh.z + 1.2, Eh.z + 2.6, { croise: 2 }); }
    for (let i = 0; i < 5; i++) boite([678, 62.8 - i * 0.42, Eh.z], 4, -6.4, 6, -0.14, 0.14, 4.98, 5.24, '#e9eae8', 0); // canons à neige rangés sur le toit : de longs tubes clairs sur la photo
    maison({ P: [[660, 52.2], [667.6, 52.8], [667.2, 57], [659.7, 56.4]], h: 2.6, murs: '#a7a294', toit: '#8f8b80', tt: 0, deb: 0.2, z: Ch.z });

    // ----- Dameuses rouges, voitures, barrières -----
    const chenille = ([u, c], cap) => { const o = [u, c, haut(u, c) ?? 1470]; for (const s of [-1, 1]) { boite(o, cap, -2.5, 2.4, s * 1.45 - 0.62, s * 1.45 + 0.62, 0.05, 0.95, '#23262a', 5); boite(o, cap, -2.1, 2, s * 1.45 - 0.64, s * 1.45 + 0.64, 0.3, 0.62, '#4a4e52', 5); } boite(o, cap, -2.3, 1.5, -1.15, 1.15, 0.7, 1.5, '#c4271f', 0); boite(o, cap, -0.4, 1.4, -1.1, 1.1, 1.5, 2.75, '#1b2429', 9); boite(o, cap, -0.5, 1.5, -1.15, 1.15, 2.75, 2.9, '#c4271f', 0); boite(o, cap, 2.9, 3.25, -2.2, 2.2, 0.1, 1.15, '#a81f19', 0); for (const y of [-0.8, 0.8]) boite(o, cap, 1.4, 3, y - 0.09, y + 0.09, 0.5, 0.7, '#2b2e31', 5); boite(o, cap, -3.8, -2.6, -2.1, 2.1, 0.15, 0.7, '#2b2e31', 5); boite(o, cap, -0.1, 0.25, -0.12, 0.12, 2.9, 3.1, '#f0a020', 5); };
    chenille([667.5, 69.6], 132); chenille([672.6, 74.4], 132); chenille([697, 61], 20);
    const voiture = (u, c, cap, coul) => { const o = [u, c, haut(u, c) ?? 1470]; boite(o, cap, -2.1, 2.1, -0.88, 0.88, 0.32, 0.88, coul, 5); boite(o, cap, -1.95, 1, -0.76, 0.76, 0.88, 1.42, '#1c2328', 9); boite(o, cap, -1.75, 0.7, -0.72, 0.72, 1.42, 1.48, coul, 5); for (const x of [-1.3, 1.3]) for (const y of [-0.8, 0.8]) boite(o, cap, x - 0.33, x + 0.33, y - 0.12, y + 0.12, 0, 0.64, '#191b1d', 5); boite(o, cap, 2.08, 2.13, -0.75, 0.75, 0.55, 0.72, '#e8eaea', 5); boite(o, cap, -2.13, -2.08, -0.75, 0.75, 0.58, 0.74, '#8a1712', 5); };
    [[643.5, -51.6, 95, '#c8ccd0'], [646.4, -51.8, 92, '#3b434c'], [649.4, -52, 90, '#7f2a25'], [634.6, -51.4, 40, '#dfe1e2'], [642.7, -64.8, 70, '#e6e7e8'], [645.9, -65.6, 70, '#20252b'], [627.2, -61.7, 8, '#30507a'], [661, 58.7, 150, '#eceded'], [666.4, 59.6, 175, '#59616a']].forEach((q) => voiture(...q));
    for (const [u0, c0, u1, c1] of [[595, -44.6, 606, -50.2], [606, -50.2, 620, -51.2], [620, -51.2, 632, -50.6]]) { const n = Math.round(Math.hypot(u1 - u0, c1 - c0) / 2.4); for (let i = 0; i < n; i++) { const a = [lerp(u0, u1, i / n), lerp(c0, c1, i / n)], b = [lerp(u0, u1, (i + 1) / n), lerp(c0, c1, (i + 1) / n)], za = haut(...a) ?? 1470, zb = haut(...b) ?? 1470; boite([...a, za], 0, -0.07, 0.07, -0.07, 0.07, 0, 1.1, '#6f4d30', 5); for (const z of [0.45, 0.95]) face([[...a, za + z], [...b, zb + z], [...b, zb + z + 0.12], [...a, za + z + 0.12]], '#80593a', 1); } }

    // ----- L'hiver : balises orange de chaque côté de la piste damée -----
    for (let u = 0; u <= L + 1; u += 50) for (const s of [-1, 1]) if (u < 600 || s < 0) { const c = s * 12.4, o = [Math.min(u, L), c, haut(u, c) ?? 1470]; boite(o, 0, -0.05, 0.05, -0.05, 0.05, 0, 1.5, '#e8561e', 8); boite(o, 0, -0.06, 0.06, -0.42, 0.42, 0.75, 1.5, '#f0601f', 8); }

    // ----- Télésiège de Radaz : vrais emplacements des pylônes, hauteur et sièges estimés -----
    const pyl = PYLONES.map(([u, c]) => { const z = haut(u, c); return z == null ? null : [u, c, z]; }), dirT = Math.atan2(PYLONES[9][1] - PYLONES[0][1], PYLONES[9][0] - PYLONES[0][0]) / RAD;
    pyl.forEach((o, i) => { if (!o) return; const H = i && i < 9 ? 9 : 5; boite(o, dirT, -0.4, 0.4, -0.4, 0.4, -1, H, '#8f979c', 0); boite(o, dirT, -0.35, 0.35, -2.9, 2.9, H - 0.2, H + 0.25, '#7d858a', 0); if (!i || i === 9) { boite(o, dirT, -4, 4, -3.6, 3.6, H, H + 1.5, '#a8302a', 0, true); for (const s of [-3, 3]) boite(o, dirT, s - 0.3, s + 0.3, -0.5, 0.5, 0, H, '#70777c', 0); } });
    for (let i = 0; i + 1 < pyl.length; i++) { const a = pyl[i], b = pyl[i + 1]; if (!a || !b) continue; const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], ha = i ? 9 : 5, hb = i + 1 < 9 ? 9 : 5, q = (t, s) => [lerp(a[0], b[0], t) - d[1] * s, lerp(a[1], b[1], t) + d[0] * s, lerp(a[2] + ha, b[2] + hb, t) - l * 0.035 * 4 * t * (1 - t)];
      for (const s of [-2.8, 2.8]) for (let k = 0; k < 6; k++) { const x = q(k / 6, s), y = q((k + 1) / 6, s); face([x, y, [y[0], y[1], y[2] + 0.07], [x[0], x[1], x[2] + 0.07]], '#33373a', 5); }
      if (!mobile) for (let t = 12 / l; t < 1; t += 24 / l) for (const s of [-2.8, 2.8]) { const o = q(t, s); boite([o[0], o[1], o[2]], dirT, -0.04, 0.04, -0.04, 0.04, -2.6, 0, '#5a6165', 5); boite([o[0], o[1], o[2]], dirT, -0.3, 0.3, -1.05, 1.05, -3, -2.75, '#2b3034', 5); boite([o[0], o[1], o[2]], dirT, -0.32, -0.24, -1.05, 1.05, -2.75, -2.2, '#2b3034', 5); } }

    const matiere = (manche) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...communs, uVent: { value: 0 } },
      vertexShader: `attribute vec3 aCol; attribute vec2 aT; uniform vec3 mPhareP; uniform vec4 mSolP; uniform float uTemps, uVent; varying vec3 vO, vN, vC; varying vec2 vU; flat varying float vT;
        void main() { vec3 p = position; p.z += aT.y * .5 * mSolP.y; ${manche ? 'p.yz += vec2(sin(uTemps * 7. - p.x * 2.6), cos(uTemps * 5.3 - p.x * 2.1)) * .05 * p.x * (.3 + uVent);' : ''} vec4 w = modelMatrix * vec4(p, 1.); vO = w.xyz + mPhareP; vN = mat3(modelMatrix) * normal; vC = aCol; vU = uv; vT = aT.x; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LUMIERE} varying vec3 vO, vN, vC; varying vec2 vU; flat varying float vT;
        float hh(float n) { return fract(sin(n * 91.7) * 43758.5); }
        void main() {
          float L = max(length(vO), .01), t = floor(vT + .5); if (t > 6.5 && t < 8.5 && mSolP.y < .06) discard; mCache(L - 1.); mPlat = 0.;
          vec3 d = vO / L, N = normalize(vN); if (dot(N, d) > 0.) N = -N; vec3 R = reflect(d, N), ciel = mCielVers(vec3(R.xy, abs(R.z))), c = vC, feu = vec3(0.); vec2 w = fwidth(vU) * 1.2 + 1e-4;
          if (t > .5 && t < 1.5) { float q = vU.y / .17, i = floor(q), k = clamp(1.5 - w.y * 9., 0., 1.); c *= mix(.92, .8 + .3 * hh(i + floor(vU.x / 3.1 + hh(i) * 5.) * 17.), k) * (1. - .45 * k * smoothstep(.12 + w.y * 6., 0., fract(q))); c *= .94 + .12 * textureLod(mBruit, vec3(vU.x / 1.7, vU.y / .09, .3), 0.).g; }
          else if ((t > 1.5 && t < 2.5) || t > 8.5) { c = mix(c, ciel, .24 + .5 * pow(1. - abs(dot(d, N)), 3.)); feu = vec3(1., .76, .44) * smoothstep(.12, .6, mNuit) * .95 * step(t, 5.); }
          else if (t > 2.5 && t < 3.5) { float k = clamp(1.4 - w.x * 4., 0., 1.); c *= 1. - .2 * k * smoothstep(.34, .1, abs(fract(vU.x / .34) - .5)); c *= .95 + .1 * textureLod(mBruit, vec3(vU / 9., .6), 0.).g; }
          else if (t > 3.5 && t < 4.5) { vec2 q = vec2(vU.x / .55 + .5 * mod(floor(vU.y / .3), 2.), vU.y / .3), i = floor(q), f = fract(q); float k = clamp(1.5 - w.y * 5., 0., 1.); c *= mix(.95, .74 + .42 * hh(i.x * 7. + i.y * 31.), k) * (1. - .3 * k * (1. - smoothstep(0., .14, min(min(f.x, 1. - f.x) * 1.6, min(f.y, 1. - f.y))))); }
          else if (t > 5.5 && t < 6.5) { vec2 q = vec2(vU.x / .3 + .5 * mod(floor(vU.y / .24), 2.), vU.y / .24), i = floor(q); float k = clamp(1.5 - w.y * 7., 0., 1.); c *= mix(.95, .8 + .34 * hh(i.x * 3. + i.y * 57.), k) * (1. - .3 * k * smoothstep(.16, 0., fract(q.y))); }
          float s = max(dot(N, mSoleil), 0.) * uDirect; if (t < 4.5 && (t < 1.5 || t > 2.5)) c = mix(c, vec3(.93, .95, .985), mSolP.y * smoothstep(.55, .9, N.z)); // la neige tient sur le plat
          c *= .56 + .48 * s + .13 * (N.z * .5 + .5) + .12 * (1. - uDirect); if (t > .5 && t < 4.5 && abs(N.z) < .3) c *= .82 + .18 * smoothstep(0., 2.2, vU.y);
          c += mLueurC * pow(max(dot(R, mSoleil), 0.), 120.) * uDirect * ((t > 1.5 && t < 2.5) || t > 8.5 ? .9 : 0.);
          gl_FragColor = vec4(mSolAir(c, vO) + feu * exp(-mTau(vO.z, L)), 1.); }` });
    const maille = (mat, ordre) => {
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('aCol', new THREE.Float32BufferAttribute(C, 3)); G.setAttribute('aT', new THREE.Float32BufferAttribute(T, 2)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      const m = new THREE.Mesh(G, mat); m.renderOrder = ordre; m.frustumCulled = false; jette.push(G, mat); return m;
    };
    // Manche à air : un mât, et une manche rayée qui se couche dans le vent
    const zm = haut(173.5, -37.2) ?? 1440; boite([173.5, -37.2, zm], 0, -0.06, 0.06, -0.06, 0.06, -1, 6.2, '#d9dcdd', 5);
    g.add(maille(matiere(false), 2)); for (const q of [P, N, C, T, U]) q.length = 0;
    const manche = new THREE.Group(), tours = 12;
    for (let i = 0; i < 5; i++) for (let k = 0; k < tours; k++) { const a0 = (k / tours) * 2 * Math.PI, a1 = ((k + 1) / tours) * 2 * Math.PI, x0 = i * 0.62, x1 = x0 + 0.62, r = (x) => 0.42 - x * 0.075, q = (x, a) => [x, Math.cos(a) * r(x), Math.sin(a) * r(x)], V = [q(x0, a0), q(x1, a0), q(x1, a1), q(x0, a1)], m = (a0 + a1) / 2; for (const j of [0, 1, 2, 0, 2, 3]) { P.push(...V[j]); N.push(0, Math.cos(m), Math.sin(m)); C.push(...(i % 2 ? [0.94, 0.94, 0.92] : [0.93, 0.36, 0.1])); T.push(5, 0); U.push(0, 0); } }
    const tissu = matiere(true); manche.add(maille(tissu, 2)); manche.position.set(...E([173.5, -37.2, zm + 6.05])); g.add(manche);

    // Ombres des bâtiments : leur silhouette, couchée au sol à l'opposé du soleil
    const NO = 12, Go = new THREE.BufferGeometry(), Po = new Float32Array(ombres.length * NO * 9); Go.setAttribute('position', new THREE.BufferAttribute(Po, 3).setUsage(THREE.DynamicDrawUsage));
    const Mo = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...communs },
      vertexShader: 'uniform vec3 mPhareP; varying vec3 vO; void main() { vec4 w = modelMatrix * vec4(position, 1.); vO = w.xyz + mPhareP; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${LUMIERE} varying vec3 vO; void main() { mCache(length(vO) - 5.); mPlat = 0.; float a = (.12 + .42 * uDirect) * smoothstep(.05, .22, mSoleil.z) * (1. - mNuit); if (a < .02) discard; gl_FragColor = vec4(mSolAir(vec3(.05, .07, .12), vO), a); }` });
    const mo = new THREE.Mesh(Go, Mo); mo.renderOrder = -4; mo.frustumCulled = false; g.add(mo); jette.push(Go, Mo);
    let vu = null;
    function couche(S) {
      if (vu && Math.hypot(S[0] - vu[0], S[1] - vu[1], S[2] - vu[2]) < 0.01) return; vu = [...S]; let n = 0;
      const k = -1 / Math.max(S[2], 0.18), du = (S[0] * p.dir[0] + S[1] * p.dir[1]) * k, dc = (S[0] * p.droite[0] + S[1] * p.droite[1]) * k;
      for (const o of ombres) {
        const Q = [...o.B, ...o.B.map(([u, c]) => [u + du * o.h, c + dc * o.h])].sort((a, b) => a[0] - b[0] || a[1] - b[1]), t = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), demi = (L) => { const r = []; for (const q of L) { while (r.length > 1 && t(r[r.length - 2], r[r.length - 1], q) <= 0) r.pop(); r.push(q); } r.pop(); return r; };
        const H = [...demi(Q), ...demi([...Q].reverse())].map(([u, c]) => E([u, c, (haut(u, c) ?? o.z) + 0.12]));
        for (let i = 1; i < NO + 1; i++) { const f = i + 1 < H.length ? [H[0], H[i], H[i + 1]] : [H[0], H[0], H[0]]; for (const q of f) { Po[n++] = q[0]; Po[n++] = q[1]; Po[n++] = q[2]; } }
      }
      Go.attributes.position.needsUpdate = true;
    }
    scene.add(g);
    jette.push({ dispose() { g.removeFromParent(); } });
    return {
      g, jette,
      // Avions garés (voir trafic.js) : place et cap relevés sur la photo ; modèles proches, peintures simples
      avions: [
        { nom: 'pa28', u: 612.6, c: -42.4, cap: 63, couleurs: { fuselage: '#f3f4f2', aile: '#f3f4f2', stab: '#f3f4f2', derive: '#b52b2b' } },
        { nom: 'pa28', u: 659, c: -14.6, cap: -127, couleurs: { fuselage: '#f0f1ef', aile: '#f0f1ef', stab: '#f0f1ef', derive: '#8c2330' } },
        { nom: 'light', u: 629.4, c: 65.4, cap: -60, couleurs: { fuselage: '#e8641b', aile: '#ea6a1f', stab: '#ea6a1f', derive: '#e8641b' } },
        { nom: 'ecureuil', u: 599.6, c: 104, cap: -150, couleurs: { fuselage: '#e9ebec', derive: '#2a5a94' } },
      ].map((q) => ({ ...q, z: haut(q.u, q.c) ?? 1470 })),
      // vent : { dir (d'où il vient), vit (nœuds) }
      maj(vent) {
        couche(communs.mSoleil.value); const f = clamp((vent?.vit || 0) / 15, 0, 1), a = (90 - ((vent?.dir || 0) + 180)) * RAD;
        manche.rotation.set(0, lerp(1.35, 0.04, f ** 0.7), a, 'ZYX'); tissu.uniforms.uVent.value = f;
      },
    };
  }

  return { CODE, COPIE, ZONE, sol, construit };
})();
