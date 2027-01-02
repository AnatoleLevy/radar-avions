// =====================================================================
//  Les immeubles, les aérogares et les arbres du simulateur
//
//  - Forme et hauteur des bâtiments : OpenStreetMap, par OpenFreeMap (gratuit, sans clé ni compte).
//  - Toits et feuillages : leur couleur vient de la photo aérienne, à l'endroit exact du bâtiment ou de l'arbre.
//  - Façades : inventées (fenêtres, matière, lumières allumées la nuit), car aucune source libre ne les donne.
//  - Une hauteur inconnue est estimée. Les arbres sont dans de vrais bois, mais leur place exacte est inventée.
//
//  Les calculs lourds se font à part, dans ville-atelier.js. La lumière, la brume et la nuit viennent de meteo3d.js.
// =====================================================================
'use strict';

window.VILLE = (function () {
  const SOURCE = 'https://tiles.openfreemap.org/planet', Z = 14, NB = 2 ** Z;
  const COPIE = 'immeubles <a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let adresse = null; // l'adresse change à chaque mise à jour des données : on la demande une fois par visite
  const trouve = () => (adresse ||= fetch(SOURCE).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((j) => j.tiles[0]).catch((e) => { adresse = null; throw e; }));

  // O : outils de suivi3d.js ; meteo : objet de meteo3d.js ; photo : adresse de la photo aérienne ; sol(x, y) : hauteur du sol lissée près des pistes ; piste(x, y) : direction de la piste à cet endroit, ou rien ; sauf : contours (points de la carte) où les bâtiments sont dessinés ailleurs
  function cree(THREE, { O, meteo, mobile = false, photo, sol, piste, sauf = [] }) {
    const { REGLAGES, AIR, NUAGE, SOL, RAYON, FOND } = METEO3D.GLSL, sansPrecision = (s) => s.replace(/precision[^;]*;/g, '');
    const scene = new THREE.Scene(), cam = new THREE.Camera(); cam.matrixAutoUpdate = false;
    const communs = { ...meteo.partages(), mProf: { value: new THREE.ExternalTexture(null) }, mProj: { value: [0, 0, 0] }, uDirect: { value: 1 }, uTemps: { value: 0 }, px: { value: 0.001 } };
    const carres = new Map(), attente = new Map(); // « x/y » -> carré ; numéro de demande -> suite à donner
    let atelier = null, numero = 0, panne = 0, fini = false, qualite = 1;

    // Lumière et brume du sol, sans les lumières de villes (les fenêtres les remplacent) ; la neige ne tient que sur les surfaces à plat
    const LUMIERE = `${REGLAGES} ${AIR} ${NUAGE} float mPlat = 1.; ${SOL.replace('q += mVilles(c, o, L) * mNuit * mSolP.w * terre;', ';').replace('if (mSolP.y > 0.)', 'if (mSolP.y > 0. && mPlat > .5)')} ${RAYON} ${FOND}
      uniform float uDirect, uTemps;
      // Une colline est devant ? Rien à dessiner
      void mCache(float L) { if (L > mFond(gl_FragCoord.xy / mTaille) * 1.006 + 3.) discard; }
      vec3 mCielVers(vec3 d) { float t = 1. - clamp(d.z / .42, 0., 1.); return mix(mHautC, mBasC, t * t); }`;

    // -------------------------------------------------------------------
    // Façades et toits
    // -------------------------------------------------------------------
    const HAUT = '\n#define HAUT(b) ((b) <= 128.5 ? (b) : 128. + ((b) - 128.) * 4.)\n'; // hauteur rangée sur un octet par l'atelier
    const murs = () => new THREE.ShaderMaterial({
      uniforms: { ...communs, uL: { value: 1600 }, uPhoto: { value: null }, uPret: { value: 0 }, uMonte: { value: 1 }, uSud: { value: 0 }, uBrique: { value: 0 } },
      vertexShader: `${HAUT} attribute vec4 aN, aS; attribute vec2 aU; uniform vec3 mPhareP; uniform float uL, uMonte;
        varying vec3 vO, vN; varying vec2 vU, vT; flat varying vec4 vS; flat varying float vG;
        void main() {
          vec3 p = position * .1; vec4 w = modelMatrix * vec4(p, 1.); if (uMonte < 1.) w.z -= (1. - uMonte) * (aN.w > .5 ? HAUT(aS.z * 255.) : max(aU.y * .1 - 2., 0.));
          vO = w.xyz + mPhareP; vN = aN.xyz; vU = aU * .1; vT = vec2(p.x, -p.y) / uL; vS = aS; vG = aN.w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LUMIERE} ${HAUT}
        uniform sampler2D uPhoto; uniform float uPret, uSud, uBrique; varying vec3 vO, vN; varying vec2 vU, vT; flat varying vec4 vS; flat varying float vG;
        float bande(float a, float b, float x, float w) { return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
        void main() {
          float L = max(length(vO), .01); mCache(L);
          vec3 d = vO / L, N = normalize(vN), c, feu = vec3(0.); float g = vS.x, k = vS.w, h = HAUT(vS.z * 255.), genre = floor(vS.y * 255. + .5), soleil = max(dot(N, mSoleil), 0.) * uDirect;
          if (vG > 3.5) { // chalet : balcon, rives et dessous du toit, en bois foncé
            mPlat = 0.; float w = fwidth(vU.x) * 5.; c = mix(vec3(.33, .22, .14), vec3(.24, .16, .11), k) * (.85 + .3 * g); if (vU.y < 1.2) c *= 1. - .55 * clamp(1.3 - w, 0., 1.) * step(.62, fract(vU.x * 5.)) * step(.16, vU.y) * step(vU.y, .86);
            c *= .62 + .46 * soleil + .1 * (N.z * .5 + .5) + .14 * (1. - uDirect);
          } else if (vG > 2.5) { // chalet : toit de bardeaux, d'ardoise ou de tôle brune
            float w = fwidth(vU.y) * 2.5; c = mix(vec3(.37, .31, .26), vec3(.34, .345, .36), step(.42, k)); c = mix(c, vec3(.44, .29, .21), step(.84, k)); c *= (.86 + .3 * g) * (1. - .16 * clamp(1.4 - w, 0., 1.) * smoothstep(.3, 0., fract(vU.y * 2.2))) * (.9 + .2 * textureLod(mBruit, vec3(vU / 7., g), 0.).g);
            c *= .84 + .34 * soleil - .1 * (1. - N.z) * uDirect;
          } else if (vG > .5) {
            c = mix(vec3(.55, .54, .52) * (.8 + .4 * k), texture(uPhoto, vT).rgb, uPret * (vG > 1.5 ? 1. : mix(1., .3, smoothstep(35., 70., h)))); // en haut d'une tour, la photo prise de biais tombe à côté
            if (vG > 1.5) c *= .84 + .34 * soleil - .1 * (1. - N.z) * uDirect;
          } else {
            mPlat = 0.; float u = vU.x, v = vU.y - 2.; vec3 R = reflect(d, N), ciel = mCielVers(vec3(R.xy, abs(R.z)));
            float allume = smoothstep(.12, .6, mNuit);
            if (genre < .5) { // pierre, enduit ou brique, et des fenêtres
              vec3 clair = mix(vec3(.80, .76, .68), vec3(.87, .85, .81), smoothstep(.2, .5, g)); clair = mix(clair, vec3(.70, .66, .60), step(.7, g)); clair = mix(clair, vec3(.60, .42, .34), step(.97 - .45 * uBrique, g) * (1. - uSud));
              clair = mix(clair, mix(vec3(.88, .77, .60), vec3(.85, .69, .57), k), uSud * step(.35, k) * step(h, 40.)); clair *= .9 + .2 * fract(g * 13.);
              float eh = 2.9 + .5 * k, lw = 2.2 + 1.5 * fract(g * 7.); vec2 q = vec2(u / lw, v / eh), id = floor(q), f = fract(q), w = fwidth(q) * .6;
              float net = clamp(1.7 - max(w.x, w.y) * 3.4, 0., 1.), a = mix(.2, bande(.31, .69, f.x, w.x) * bande(.24, .82, f.y, w.y), net) * step(.4, v) * smoothstep(h - .2, h - .9, v);
              vec3 vitre = mix(vec3(.13, .15, .18), ciel, .3 + .3 * pow(1. - abs(dot(d, N)), 3.));
              c = clair * (1. - .1 * net * (1. - smoothstep(0., .08 + w.y, f.y))); c = mix(c, vitre, a);
              float r = mAlea(id + floor(vS.xw * 255.) * 3.), on = mix(.3, step(.66, r), net);
              feu = mix(vec3(1., .72, .38), vec3(1., .88, .66), fract(r * 17.)) * a * on * allume * (.75 + .5 * fract(r * 29.));
              if (h > 11.) feu += vec3(1., .82, .55) * allume * .5 * step(.35, fract(id.x * .5 + g)) * bande(.4, 2.6, v, .3); // boutiques
            } else if (genre < 1.5) { // bureaux vitrés
              float eh = 3.7, lw = 1.5 + 1.5 * k; vec2 q = vec2(u / lw, v / eh), id = floor(q), f = fract(q), w = fwidth(q) * .7; float net = clamp(1.7 - max(w.x, w.y) * 2.6, 0., 1.);
              vec3 teinte = mix(mix(vec3(.17, .21, .24), vec3(.26, .35, .43), step(.45, k)), mix(vec3(.42, .41, .39), vec3(.16, .24, .25), step(.55, k)), step(.5, fract(g * 5.))); ciel = mix(ciel, vec3(dot(ciel, vec3(.3, .59, .11))), .45);
              c = mix(teinte, ciel, .26 + .22 * fract(g * 17.) + .45 * pow(1. - abs(dot(d, N)), 3.)); float joint = max(1. - bande(.05, .95, f.x, w.x), 1. - bande(.0, .72, f.y, w.y)); c = mix(c, vec3(.42, .44, .46) * (.7 + .5 * k), mix(.3, joint, net) * .8);
              float r = mAlea(vec2(floor(id.x / 4.), id.y) + floor(vS.xw * 255.) * 3.), on = mix(.26, step(.68, r), net); feu = mix(vec3(1., .86, .62), vec3(.92, .96, 1.), step(.7, fract(r * 13.))) * on * allume * (.3 + .55 * fract(r * 29.)) * mix(.7, 1. - joint, net);
              c += mLueurC * pow(max(dot(R, mSoleil), 0.), 260.) * uDirect * 1.4;
            } else if (genre > 5.5) { // chalet : bas crépi ou en pierre, haut en bois, volets, fenêtres sous le toit
              float haut = genre > 6.5 ? h - abs(u - 100.) * .42 : h, x = genre > 6.5 ? u - 100. + 1.35 : u, lw = 2.7, eh = 2.8, wu = fwidth(u), wv = fwidth(v), pres = clamp(1.5 - max(wu, wv) * 3.2, 0., 1.);
              vec3 crepi = mix(vec3(.86, .83, .76), vec3(.80, .76, .68), g), pierre = vec3(.56, .53, .49) * (.8 + .4 * mAlea(floor(vec2(u / .6 + .5 * mod(floor(v / .35), 2.), v / .35)))), bois = mix(vec3(.52, .35, .21), vec3(.30, .20, .13), smoothstep(.1, .9, k)) * (.85 + .3 * fract(g * 7.));
              bois *= (.94 + .12 * mAlea(vec2(floor(v / .22), floor(u / 4.)))) * (1. - .22 * pres * smoothstep(.3, .0, fract(v / .22)));
              c = mix(mix(crepi, mix(vec3(.55, .52, .48), pierre, pres), step(.68, g)), bois, smoothstep(2.6 - wv, 2.6 + wv, v) * step(3.4, h));
              vec2 q = vec2(x / lw, (v - .1) / eh), id = floor(q), f = fract(q), w = fwidth(q) * .7; float la = .17 + .06 * step(.6, mAlea(id + g * 9.)), dans = step(.3, v) * step(v + eh * (1. - f.y) - .25, haut) * step(.12, mAlea(id * 3. + g * 5.)), fx = abs(f.x - .5);
              float fy = bande(.32, .76, f.y, w.y), vitres = smoothstep(la + w.x, la - w.x, fx) * fy, cadre = smoothstep(la + .035 + w.x, la + .035 - w.x, fx) * bande(.29, .79, f.y, w.y), volet = bande(la + .04, la + .15, fx, w.x) * fy;
              vec3 cv = g < .34 ? vec3(.46, .13, .10) : g < .6 ? vec3(.18, .30, .20) : bois * .72; float net = clamp(1.7 - max(w.x, w.y) * 3., 0., 1.);
              c = mix(c, cv, volet * dans * net * .9); c = mix(c, vec3(.87, .85, .80), cadre * dans * net); vec3 vitre = mix(vec3(.12, .14, .17), ciel, .26 + .3 * pow(1. - abs(dot(d, N)), 3.)); float a = mix(.13, vitres, net) * dans; c = mix(c, vitre, a);
              float r = mAlea(id + floor(vS.xw * 255.) * 3.), on = mix(.4, step(.5, r), net); feu = mix(vec3(1., .70, .36), vec3(1., .84, .58), fract(r * 17.)) * a * on * allume * (.8 + .5 * fract(r * 29.));
              c *= 1. - .3 * smoothstep(1.3, 0., haut - v); // ombre du toit
            } else if (genre > 4.5) { // fer de la tour Eiffel, doré la nuit
              c = vec3(.40, .31, .235); feu = vec3(1., .60, .20) * allume * (.55 + .3 * smoothstep(300., 40., v));
            } else if (genre > 3.5) { // colonne, cheminée, édicule : un mur nu
              c = mix(vec3(.66, .63, .58), vec3(.52, .52, .51), k) * (.92 + .12 * g);
            } else if (genre > 2.5) { // tour de contrôle : béton, et la vigie vitrée tout en haut
              c = vec3(.72, .71, .69) * (.94 + .1 * k); float w = fwidth(v), b = bande(h - 6.5, h - 2.2, v, w + .05), m = bande(.05, .95, fract(u / 2.4), fwidth(u / 2.4) + .01);
              c *= 1. - .12 * bande(h - 9.5, h - 9., v, w + .05); c = mix(c, mix(vec3(.1, .15, .16), ciel, .35), b * mix(.8, m, .7)); feu = vec3(.7, .95, .85) * b * allume * .3;
            } else { // aérogares, hangars, usines : bardage clair et longues baies vitrées
              float wu = fwidth(u), wv = fwidth(v); c = mix(vec3(.74, .75, .76), vec3(.60, .62, .64), step(.6, g)) * (.88 + .2 * k); c *= 1. - .07 * (1. - smoothstep(.0, .12 + wu, fract(u / 1.2) * 1.2)) * clamp(1. - wu * 2., 0., 1.);
              float baie = (h > 14. ? bande(5., min(h - 3., 12.), v, wv + .05) : h > 7. ? bande(2.4, 4.6, v, wv + .05) : 0.) * step(.25, g), m = bande(.06, .94, fract(u / 3.), fwidth(u / 3.) + .01);
              c = mix(c, mix(vec3(.16, .2, .24), ciel, .4), baie * mix(.85, m, clamp(1.5 - wu, 0., 1.))); feu = vec3(1., .92, .76) * baie * allume * .85 * (.6 + .4 * mAlea(vec2(floor(u / 6.), floor(v / 4.)) + g * 99.));
              feu += vec3(1., .85, .6) * allume * .12 * smoothstep(9., 0., v);
            }
            c *= (.60 + .46 * soleil + .1 * uDirect * (1. - soleil)) * (.78 + .22 * smoothstep(-1., 9., v)) + .18 * (1. - uDirect);
          }
          gl_FragColor = vec4(mSolAir(c, vO) + feu * exp(-mTau(vO.z, L) * .75), 1.);
        }`,
    });

    // -------------------------------------------------------------------
    // Arbres : une boule de feuillage un peu bosselée pour les feuillus, des étages de branches pour les sapins
    // -------------------------------------------------------------------
    const boule = (detail) => {
      const ico = new THREE.IcosahedronGeometry(1, detail), p = ico.attributes.position, vus = new Map(), P = [], I = [];
      for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(4)).join(); if (!vus.has(k)) { vus.set(k, P.length / 3); P.push(p.getX(i), p.getY(i), p.getZ(i)); } I.push(vus.get(k)); }
      ico.dispose(); return { P: new Float32Array(P), I };
    };
    // Une couronne en plusieurs touffes plutôt qu'une seule boule. V : direction de la face, touffe par touffe
    const couronne = (T) => { const P = [], I = [], V = []; for (const [x, y, z, r, d] of T) { const b = boule(d), k = P.length / 3; for (let i = 0; i < b.P.length; i += 3) { P.push(b.P[i] * r + x, b.P[i + 1] * r + y, b.P[i + 2] * r + z); V.push(b.P[i] + x * 0.8, b.P[i + 1] + y * 0.8, b.P[i + 2] + z * 0.5); } for (const i of b.I) I.push(i + k); } return { P: new Float32Array(P), V: new Float32Array(V), I }; };
    const boules = [mobile ? couronne([[0, 0, 0, 1, 0]]) : couronne([[0.08, 0.05, 0.28, 0.8, 0], [0.42, -0.3, -0.25, 0.66, 0], [-0.46, 0.1, -0.2, 0.68, 0]]), couronne([[0, 0, 0, 1, 0]])];
    // Sapin : des jupes de branches, de plus en plus étroites. x, y : écart au tronc (1 : le plus large), z : hauteur (0 à 1)
    const sapin = (etages, n) => {
      const P = [], I = [];
      for (let e = 0; e < etages; e++) {
        const u = e / etages, z0 = 0.07 + 0.8 * u, z1 = Math.min(1, z0 + 0.34 - 0.14 * u), r = (1 - u) ** 0.85 + 0.05, k = P.length / 3; P.push(0, 0, z1);
        for (let i = 0; i < 2 * n; i++) { const a = ((i + e * 0.7) / n) * Math.PI, q = r * (i % 2 ? 0.66 : 1); P.push(Math.cos(a) * q, Math.sin(a) * q, z0 + (i % 2 ? 0.035 : -0.02)); I.push(k, k + 1 + i, k + 1 + ((i + 1) % (2 * n))); }
      }
      return { P: new Float32Array(P), I };
    };
    const sapins = [mobile ? sapin(4, 4) : sapin(7, 6), sapin(4, 4)];
    const feuilles = () => new THREE.ShaderMaterial({
      uniforms: { ...communs, uL: { value: 1600 }, uPhoto: { value: null }, uPret: { value: 0 }, uMonte: { value: 1 } },
      vertexShader: `attribute vec4 aA; attribute vec3 aV; uniform vec3 mPhareP; uniform float uL, uMonte; varying vec3 vO, vN, vF; varying float vZ, vR; flat varying vec2 vT; flat varying float vK;
        float al(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        void main() {
          vec3 b = aA.xyz * .1; float e = aA.w * .01, r = al(b), H = 10.5 * e, l = .40 * H * (.85 + .3 * al(b + 3.));
          vec3 q = position * (1. + .3 * (al(position + b) - .5));
          vec4 w = modelMatrix * vec4(b + vec3(q.xy * l, (q.z * .5 + .45) * H * uMonte), 1.); vO = w.xyz + mPhareP; vN = normalize(aV + vec3(0., 0., .15)); vF = b + position * H * .45; vZ = position.z; vR = al(position * 3. + b); vK = r; vT = vec2(b.x, -b.y) / uL;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LUMIERE}
        uniform sampler2D uPhoto; uniform float uPret, uL; varying vec3 vO, vN, vF; varying float vZ, vR; flat varying vec2 vT; flat varying float vK;
        void main() {
          float L = max(length(vO), .01); mCache(L); vec3 N = normalize(vN);
          float net = smoothstep(.09, .02, L * mPixel), f1 = textureLod(mBruit, vF / 9., 0.).g, f2 = textureLod(mBruit, vF.zxy / 3.1, 0.).g; // touffes, puis feuilles
          if (dot(N, -vO / L) < (.62 * f1 + .3 * f2 * net) - .06) discard; // contour découpé
          if (mSolP.y > .3) { vec3 b = vF - vec3(vT * uL * vec2(1., -1.), 0.); float r = length(b.xy) + .4, br = abs(fract(atan(b.y, b.x) * 2.9 + vF.z * .5 + f1 * 1.6) - .5) * r; if (br > .24 + .2 * f2 || mAlea(gl_FragCoord.xy) > mix(.42, .8, net)) discard; } // l'hiver, il ne reste que les branches
          vec3 p = mix(vec3(.2, .25, .13), textureLod(uPhoto, vT, 2.).rgb, uPret); float l = dot(p, vec3(.3, .59, .11));
          vec3 c = mix(p, vec3(.19, .25, .12) * (.6 + 1.6 * l), .45); c = min(c, vec3(.34, .39, .24)) * (.88 + .24 * vK); c = mix(c, mix(vec3(.60, .54, .51), vec3(1., 1., 1.), .5 * smoothstep(.1, .9, N.z)), .95 * mSolP.y); mPlat = 0.;
          c *= .62 + .26 * smoothstep(-.8, .9, vZ) + .5 * max(dot(N, mSoleil), 0.) * uDirect + .14 * (1. - uDirect); c *= (.86 + .28 * vR) * (.5 + .8 * f1 + .45 * f2 * net);
          gl_FragColor = vec4(mSolAir(c, vO), 1.); }`,
    });
    const aiguilles = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      uniforms: { ...communs, uL: { value: 1600 }, uPhoto: { value: null }, uPret: { value: 0 }, uMonte: { value: 1 } },
      vertexShader: `attribute vec4 aA; uniform vec3 mPhareP; uniform float uL, uMonte; varying vec3 vO, vN, vF; varying float vZ, vB; flat varying vec2 vT; flat varying float vK;
        float al(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        void main() {
          vec3 b = aA.xyz * .1; float r = al(b), H = 18. * aA.w * .01, l = H * (.15 + .06 * al(b + 3.)), a = r * 6.283, m = length(position.xy); vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
          vec4 w = modelMatrix * vec4(b + vec3(q * l * (.88 + .24 * al(position + b)), position.z * H * uMonte - .4), 1.); vO = w.xyz + mPhareP; vN = m < .01 ? vec3(0., 0., 1.) : normalize(vec3(q / m * .85, .55)); vF = b + vec3(q * l, position.z * H); vZ = position.z; vB = step(.01, m); vK = r; vT = vec2(b.x, -b.y) / uL;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LUMIERE}
        uniform sampler2D uPhoto; uniform float uPret; varying vec3 vO, vN, vF; varying float vZ, vB; flat varying vec2 vT; flat varying float vK;
        void main() {
          float L = max(length(vO), .01); mCache(L); vec3 N = normalize(vN);
          float net = smoothstep(.09, .02, L * mPixel), f1 = textureLod(mBruit, vF / 5.3, 0.).g, f2 = textureLod(mBruit, vF.zxy / 1.9, 0.).g;
          if (vB > .72 + .5 * f1 - .34 * (1. - f2) * net) discard; // bout des branches, irrégulier
          vec3 p = mix(vec3(.17, .22, .13), textureLod(uPhoto, vT, 2.).rgb, uPret); float l = dot(p, vec3(.3, .59, .11));
          vec3 c = mix(p, vec3(.205, .29, .165) * (.75 + 1.4 * l), .72); c = min(c, vec3(.31, .39, .23)) * (.82 + .36 * vK);
          c *= .42 + .42 * vB + .2 * vZ; c *= (.72 + .28 * smoothstep(.0, .5, vZ)) * (.55 + .75 * f1 + .4 * f2 * net);
          float n = mSolP.y * smoothstep(.5, .96, vB * .62 + .5 * f1 + .3 * (f2 - .5) * net + .12 * vZ) * smoothstep(.0, .14, vZ), so = max(dot(N, mSoleil), 0.) * uDirect; c = mix(c, mix(vec3(.70, .78, .90), vec3(1.12, 1.09, 1.04), so), n * .9); mPlat = 0.; // la neige charge le dessus des branches
          c *= .66 + .52 * max(dot(N, mSoleil), 0.) * uDirect + .1 * N.z + .14 * (1. - uDirect);
          gl_FragColor = vec4(mSolAir(c, vO), 1.); }`,
    });

    // -------------------------------------------------------------------
    // Voies de circulation : ligne jaune, lumières vertes et bleues la nuit ; feux rouges des grandes tours
    // -------------------------------------------------------------------
    const lignes = new THREE.ShaderMaterial({ blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: communs, // dessinées avant les immeubles
      vertexShader: `attribute vec3 aD; uniform vec3 mPhareP; uniform float px; varying vec3 vO; varying float a, s;
        void main() { vec4 w = modelMatrix * vec4(position, 1.); vO = w.xyz + mPhareP; float d = length(vO), l = max(.16, px * d * .55); a = .8 * min(1., .16 / l * 1.6) * smoothstep(3200., 1500., d); s = aD.z; w.xy += aD.xy * aD.z * l; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LUMIERE} varying vec3 vO; varying float a, s; void main() { if (a < .02) discard; mCache(length(vO) - 4.); gl_FragColor = vec4(mSolAir(vec3(.86, .68, .14), vO), a); }` });
    const points = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: communs,
      vertexShader: `attribute vec4 aC; uniform float px, uTemps; varying vec3 v, vO; varying float a; ${sansPrecision(REGLAGES)} ${AIR}
        void main() { vec4 w = modelMatrix * vec4(position, 1.); vO = w.xyz + mPhareP; float d = length(vO), T = abs(aC.w), n = clamp(mNuit + .35 * smoothstep(1., 4., mAir.x * 1000.), 0., 1.);
          a = clamp(1.25 - d / 9000., .2, 1.) * exp(-mTau(vO.z, d) * .4) * n; if (T > 1.5) a *= .35 + .65 * smoothstep(.35, .5, fract(uTemps * .55)) * smoothstep(1., .85, fract(uTemps * .55)); v = aC.rgb;
          gl_Position = projectionMatrix * viewMatrix * w; gl_PointSize = clamp(T * 1.5 / (px * d), 2.2, 13.); if (a < .02) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `${LUMIERE} varying vec3 v, vO; varying float a; void main() { mCache(length(vO) - 6.); float r = length(gl_PointCoord - .5) * 2., f = smoothstep(1., .1, r); if (f < .02) discard; gl_FragColor = vec4(v * (.7 + .9 * smoothstep(.5, 0., r)), f * a); }` });

    function traceVoies(C, voies, balises) {
      const P = [], D = [], I = [], F = [], K = [], h = (x, y) => (sol(C.ax + x * C.s, C.ay - y * C.s) ?? C.zero) - C.zero;
      for (const t of voies) {
        const Q = [];
        for (let i = 0; i + 3 < t.length; i += 2) { const l = Math.hypot(t[i + 2] - t[i], t[i + 3] - t[i + 1]), n = Math.max(1, Math.ceil(l / 30)); for (let k = 0; k < n; k++) Q.push([t[i] + ((t[i + 2] - t[i]) * k) / n, t[i + 1] + ((t[i + 3] - t[i + 1]) * k) / n]); }
        Q.push(t.slice(-2)); if (Q.length < 2) continue;
        let fait = 15, avant = false;
        Q.forEach(([x, y], i) => {
          const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, z = h(x, y) + 0.12, k = P.length / 3;
          P.push(x, y, z, x, y, z); D.push(nx, ny, -1, nx, ny, 1);
          const la = (x, y) => piste(C.ax + x * C.s, C.ay - y * C.s), q = la(x, y), ici = q && Math.abs(q[0] * ny - q[1] * nx) < 0.7, coupe = ici || avant; avant = ici; // sur une piste, seules les bretelles de sortie sont peintes
          if (i && !coupe) I.push(k - 2, k - 1, k, k - 1, k + 1, k);
          if (i) fait += Math.hypot(x - Q[i - 1][0], y - Q[i - 1][1]);
          if (fait >= 28) { fait = 0; if (!ici) { F.push(x, y, z + 0.1); K.push(0.1, 0.95, 0.4, 0.5); } for (const c of [-12, 12]) if (!la(x + nx * c, y + ny * c)) { F.push(x + nx * c, y + ny * c, z + 0.4); K.push(0.15, 0.35, 1, 0.65); } }
        });
      }
      for (let i = 0; i < balises.length; i += 3) { F.push(balises[i], balises[i + 1], balises[i + 2]); K.push(1, 0.12, 0.06, 2.2); }
      const pose = (m, ordre) => { m.frustumCulled = false; m.renderOrder = ordre; C.g.add(m); C.jette.push(m.geometry); };
      if (I.length) { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('aD', new THREE.Float32BufferAttribute(D, 3)); G.setIndex(I); pose(new THREE.Mesh(G, lignes), -5); }
      if (F.length) { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(F, 3)); G.setAttribute('aC', new THREE.Float32BufferAttribute(K, 4)); pose(new THREE.Points(G, points), 5); }
    }

    // -------------------------------------------------------------------
    // Un carré : demandé, fabriqué, montré, puis jeté
    // -------------------------------------------------------------------
    function lance() {
      if (atelier) return atelier;
      atelier = new Worker('ville-atelier.js');
      atelier.onmessage = ({ data }) => { const f = attente.get(data.id); attente.delete(data.id); f?.(data); };
      atelier.onerror = (e) => { console.warn('Immeubles impossibles :', e.message); panne = 99; };
      return atelier;
    }
    const demande = (o) => new Promise((ok) => { const id = ++numero; attente.set(id, ok); lance().postMessage({ id, ...o }, [o.H.buffer]); });

    // Photo aérienne du carré : la même que le sol, assemblée en une seule image
    async function image(x, y, fin) {
      const k = fin ? 4 : 2, z = Z + (fin ? 2 : 1), c = Object.assign(document.createElement('canvas'), { width: 256 * k, height: 256 * k }), d = c.getContext('2d');
      const L = await Promise.all(Array.from({ length: k * k }, (_, i) => new Promise((ok) => {
        const im = new Image(), X = i % k, Y = Math.floor(i / k); im.crossOrigin = 'anonymous';
        im.onload = () => { d.drawImage(im, X * 256, Y * 256, 256, 256); ok(true); }; im.onerror = () => ok(false);
        im.src = photo.replace('{z}', z).replace('{x}', x * k + X).replace('{y}', y * k + Y);
      })));
      if (!L.every(Boolean)) return null;
      const t = new THREE.CanvasTexture(c); Object.assign(t, { colorSpace: THREE.NoColorSpace, flipY: false, anisotropy: 4 });
      return t;
    }

    const N = 25; // points de hauteur du sol par côté
    function hauteurs(C) { // null tant que le relief n'est pas arrivé
      const H = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = O.groundAt((C.x + (i / (N - 1)) * 0.99998 + 0.00001) / NB, (C.y + (j / (N - 1)) * 0.99998 + 0.00001) / NB, O.DEM_FIN); if (h == null) return null; H[j * N + i] = h; }
      return H;
    }
    function vide(C) { C.g?.removeFromParent(); for (const j of C.jette) j.dispose(); C.jette = []; C.g = null; C.v = 0; }
    function jetteCarre(C) { vide(C); C.tex?.dispose(); C.tex = null; C.mort = true; }

    async function charge(C, niveau) {
      const H = hauteurs(C); if (!H) return;
      C.charge = true;
      try {
        const url = (await trouve()).replace('{z}', Z).replace('{x}', ((C.x % NB) + NB) % NB).replace('{y}', C.y);
        const r = await demande({ url, L: C.L, H, n: N, niveau, sauf: sauf.map((t) => t.map(([x, y]) => [(x * NB - C.x) * C.L, -(y * NB - C.y) * C.L])), arbres: Math.round((mobile ? [1200, 500, 0] : [9000, 4000, 1500])[niveau] * qualite) });
        if (C.mort || fini) return;
        if (r.erreur) throw new Error(r.erreur);
        monte(C, r, niveau); panne = 0;
      } catch (e) { if (!C.mort) { C.pause = performance.now() + 15000; if (++panne === 3) console.warn('Immeubles indisponibles :', e.message); } } finally { C.charge = false; }
    }
    function monte(C, r, niveau) {
      const premier = !C.g, monter = premier && C.d > 1500 && ouvert ? 0 : 1;
      vide(C);
      const g = new THREE.Group(), centre = new THREE.Vector3(C.L * 5, -C.L * 5, 400), rayon = C.L * 7.3 + 1500, lat = O.latOf(C.y / NB), lon = O.lonOf(C.x / NB);
      Object.assign(C, { g, niveau, zero: r.zero, hauts: r.hauts, eau: r.eau, cases: r.cases, v: r.P.length / 4, monte: monter, mats: [] });
      const habille = (mat) => { mat.uniforms.uL.value = C.L; mat.uniforms.uPhoto.value = C.tex; mat.uniforms.uPret.value = C.tex ? 1 : 0; mat.uniforms.uMonte.value = monter; C.mats.push(mat); C.jette.push(mat); return mat; };
      if (r.I.length) {
        const G = new THREE.BufferGeometry();
        G.setAttribute('position', new THREE.BufferAttribute(r.P, 4)); G.setAttribute('aN', new THREE.BufferAttribute(Int8Array.from(r.N), 4)); G.setAttribute('aU', new THREE.BufferAttribute(r.U, 2)); G.setAttribute('aS', new THREE.BufferAttribute(r.S, 4, true)); G.setIndex(new THREE.BufferAttribute(r.I, 1));
        G.boundingSphere = new THREE.Sphere(centre, rayon);
        const mat = habille(murs()); mat.uniforms.uSud.value = (lat > 30 && lat < 45.5 && lon > -10 && lon < 30) || (lat > 8 && lat < 33 && lon < -60 && lon > -118) ? 1 : 0; // façades ocre autour de la Méditerranée et au Mexique
        mat.uniforms.uBrique.value = (lat > 49.8 && lat < 56 && lon > -11 && lon < 11) || (lat > 38 && lat < 46 && lon > -80 && lon < -66) ? 1 : 0; // briques des îles Britanniques, de Flandre et du nord-est américain
        const m = new THREE.Mesh(G, mat); m.renderOrder = 0; g.add(m); C.jette.push(G);
      }
      if (r.arbres.length) {
        const froid = clamp((Math.abs(lat) - 47) / 14 + (r.zero - 400) / 900, 0.06, 0.95), S = [], F = [], A = r.arbres; // plus de sapins au nord et en montagne
        for (let i = 0; i < A.length; i += 4) { const k = Math.sin(A[i] * 12.99 + A[i + 1] * 78.23) * 43758.55; (k - Math.floor(k) < froid ? S : F).push(A[i], A[i + 1], A[i + 2], A[i + 3]); }
        for (const [plants, formes, faire] of [[F, boules, feuilles], [S, sapins, aiguilles]]) {
          if (!plants.length) continue;
          const b = formes[niveau ? 1 : 0], G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(b.P, 3)); if (b.V) G.setAttribute('aV', new THREE.BufferAttribute(b.V, 3)); G.setIndex(b.I); G.setAttribute('aA', new THREE.InstancedBufferAttribute(Int16Array.from(plants), 4)); G.instanceCount = plants.length / 4;
          G.boundingSphere = new THREE.Sphere(new THREE.Vector3(C.L / 2, -C.L / 2, 40), C.L * 0.8 + 200);
          const m = new THREE.Mesh(G, habille(faire())); m.renderOrder = 1; g.add(m); C.jette.push(G);
        }
      }
      if (r.voies.length || r.balises.length) traceVoies(C, r.voies, r.balises);
      if (ici) cale(C); // tout de suite à sa place : sinon le quartier apparaît une image entière à la hauteur de l'avion
      scene.add(g);
      const fin = niveau < 2 && !mobile;
      if (!C.tex || (fin && !C.fin)) image(((C.x % NB) + NB) % NB, C.y, fin).then((t) => {
        if (!t) return; if (C.mort || fini) return t.dispose();
        C.tex?.dispose(); C.tex = t; C.fin = fin; for (const m of C.mats) { m.uniforms.uPhoto.value = t; m.uniforms.uPret.value = 1; }
      });
    }

    // -------------------------------------------------------------------
    // Quels carrés montrer ? Les plus proches, surtout devant l'avion. Rien quand on vole haut : la photo suffit
    // -------------------------------------------------------------------
    let ouvert = false; // vrai une fois le vol commencé : les carrés suivants sortent doucement de terre
    function maj({ x, y, h, cap }) {
      if (panne >= 99) return;
      const s = O.perMetre(O.latOf(y)), L = 1 / NB / s, haut = clamp((4200 - h) / 1200, 0, 1), R = (mobile ? 2600 : 6200) * haut * (0.6 + 0.4 * qualite), cx = x * NB, cy = y * NB, veut = [], n = Math.ceil(R / L);
      const fx = Math.sin((cap * Math.PI) / 180), fy = -Math.cos((cap * Math.PI) / 180);
      if (R > 0) for (let j = Math.floor(cy) - n; j <= Math.floor(cy) + n; j++) for (let i = Math.floor(cx) - n; i <= Math.floor(cx) + n; i++) {
        if (j < 0 || j >= NB) continue;
        const dx = i + 0.5 - cx, dy = j + 0.5 - cy, d = Math.hypot(Math.max(0, Math.abs(dx) - 0.5), Math.max(0, Math.abs(dy) - 0.5)) * L, c = (dx * fx + dy * fy) / (Math.hypot(dx, dy) || 1), vu = d / (0.45 + 0.275 * (1 + c));
        if (vu < R) veut.push([vu, d, i, j]);
      }
      veut.sort((a, b) => a[0] - b[0]);
      const garde = new Set(); let total = 0, encours = 0;
      for (const C of carres.values()) if (C.charge) encours++;
      for (const [, d, i, j] of veut) {
        if (total > (mobile ? 5e5 : 2.6e6) * qualite) break; // très grande ville : on garde l'essentiel
        const cle = `${i}/${j}`; garde.add(cle);
        let C = carres.get(cle);
        if (!C) { const la = O.latOf((j + 0.5) / NB), sc = O.perMetre(la); carres.set(cle, (C = { x: i, y: j, ax: i / NB, ay: j / NB, s: sc, L: 1 / NB / sc, jette: [], mats: [], g: null, v: 0, niveau: -1, tex: null, pause: 0 })); }
        C.d = d; total += C.v;
        const dn = d + h * 0.9, [a, b] = mobile ? [300, 1200] : [900, 2900]; let niv = dn < a ? 0 : dn < b ? 1 : 2;
        if (C.niveau >= 0 && niv > C.niveau && dn < [a, b][C.niveau] * 1.35) niv = C.niveau; // pas de va-et-vient à la limite
        if (C.niveau !== niv && !C.charge && encours < 4 && performance.now() > C.pause) { encours++; charge(C, niv); }
      }
      for (const [cle, C] of carres) if (!garde.has(cle)) { jetteCarre(C); carres.delete(cle); }
    }
    const pret = (d = 2500) => panne > 2 || (carres.size > 0 && [...carres.values()].every((C) => C.d > d || C.g)); // les alentours sont-ils arrivés ?

    // Avant chaque image : replacer les carrés autour de l'avion
    let ici = null; // dernière position de l'avion
    function cale(C) { C.g.position.set((C.ax - ici.x) / ici.s, -(C.ay - ici.y) / ici.s, C.zero - ici.z); C.g.scale.set(C.s / ici.s, C.s / ici.s, 1); }
    function place(vol, dt, pixel) {
      ici = { x: vol.x, y: vol.y, z: vol.z, s: O.perMetre(O.latOf(vol.y)) };
      for (const C of carres.values()) {
        if (!C.g) continue;
        cale(C);
        if (C.monte < 1) { C.monte = Math.min(1, C.monte + dt / 1.4); const k = 1 - (1 - C.monte) ** 3; for (const m of C.mats) m.uniforms.uMonte.value = k; }
      }
      communs.mBruit.value ||= meteo.partages().mBruit.value; communs.uDirect.value = meteo.ici.direct * (1 - meteo.ici.nuit); communs.uTemps.value = (communs.uTemps.value + dt) % 3600; communs.px.value = pixel;
    }

    // Sous les nuages, les immeubles se dessinent par-dessus ; au-dessus, ce sont les nuages qui les couvrent
    function sous(z) { const { mNa, mNb, mMa, mMb } = communs; return !((mMa.value[3] > 0 && z > mNa.value[0]) || (mMb.value[3] > 0 && z > mNb.value[0])); }
    function dessine(renderer, camera, regard) {
      if (scene.children.length < 1) return;
      communs.mProf.value.sourceTexture = regard.prof || null; communs.mProj.value = regard.prof ? regard.proj : [0, 0, 0];
      const near = 2, far = 60000; cam.matrix.copy(camera.matrix); cam.matrixWorldNeedsUpdate = true;
      cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrix.elements[10] = (far + near) / (near - far); cam.projectionMatrix.elements[14] = (2 * far * near) / (near - far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      renderer.clearDepth(); renderer.render(scene, cam); renderer.clearDepth();
    }

    // L'avion (ou le bout de son aile) est-il dans un immeuble ?
    // Est-on au-dessus de l'eau ? (mer, lac ou fleuve, d'après la carte ; faux si le carré n'est pas encore là)
    function eau(x, y) {
      const X = x * NB, Y = y * NB, C = carres.get(`${Math.floor(X)}/${Math.floor(Y)}`); if (!C?.eau) return false;
      const n = C.cases; return C.eau[Math.min(n - 1, Math.floor((Y - Math.floor(Y)) * n)) * n + Math.min(n - 1, Math.floor((X - Math.floor(X)) * n))] === 1;
    }
    // La hauteur du toit à cet endroit, au-dessus de la mer (-Infinity s'il n'y a pas d'immeuble)
    function toit(x, y) {
      const X = x * NB, Y = y * NB, C = carres.get(`${Math.floor(X)}/${Math.floor(Y)}`); if (!C?.hauts) return -Infinity;
      const n = C.cases, t = C.hauts[Math.min(n - 1, Math.floor((Y - Math.floor(Y)) * n)) * n + Math.min(n - 1, Math.floor((X - Math.floor(X)) * n))];
      return t > 0 ? C.zero + t / 10 : -Infinity;
    }
    const touche = (x, y, z) => z < toit(x, y);
    function jette() { fini = true; atelier?.terminate(); atelier = null; attente.clear(); for (const C of carres.values()) jetteCarre(C); carres.clear(); lignes.dispose(); points.dispose(); }
    return { atelier: { scene, communs, LUMIERE, AIRV: `${sansPrecision(REGLAGES)} ${AIR}` }, maj, place, dessine, sous, touche, toit, eau, jette, pret, commence: () => { ouvert = true; }, finesse: (q) => { qualite = clamp(q, 0.3, 1); }, etat: () => ({ carres: [...carres.values()].map((C) => [C.x, C.y, C.niveau, C.v, Math.round(C.d), Boolean(C.tex)]), qualite, panne }) };
  }
  return { cree, COPIE };
})();
