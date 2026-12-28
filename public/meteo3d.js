// =====================================================================
//  Météo visible du simulateur : nuages, brume, pluie, neige, orage, et l'heure (jour, soir, nuit)
//
//  - Le ciel, les nuages et la brume sont calculés par la carte graphique, sans aucune image à télécharger.
//    Un seul fichier vient d'ailleurs, et seulement la nuit : les lumières des villes vues par satellite (NASA Black Marble, libre).
//  - Le sol est celui de MapLibre : on ajoute quelques lignes à son programme de dessin (brume, ombre des nuages, nuit, neige).
//    Si une autre version de MapLibre ne les accepte pas, le sol garde son dessin normal et tout le reste marche.
//  - Les nuages sont de vrais volumes : on peut voler dedans, dessous et au-dessus. Le bulletin donne leur base et leur
//    quantité ; leur épaisseur et leur forme sont estimées.
//
//  Repère : mètres, x vers l'est, y vers le nord, z = altitude. L'œil est au centre des calculs.
// =====================================================================
'use strict';

window.METEO3D = (function () {
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const part = (dt, tau) => 1 - Math.exp(-dt / tau), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), mele = (a, b, u) => a.map((v, i) => lerp(v, b[i], u)), fois = (a, k) => a.map((v) => v * k);
  const FT = 0.3048;

  // ---------------------------------------------------------------------
  // Le temps qu'il fait. { couches: [{ base (m au-dessus de la piste), c (part du ciel couverte), haut (épaisseur, m), nappe (0 boules, 1 couche) }],
  //   vis (m), pluie, neige (0 à 1), orage, mouille, blanc (neige au sol) }
  // ---------------------------------------------------------------------
  const BEAU = { couches: [], vis: 45000, pluie: 0, neige: 0, orage: false, mouille: 0, blanc: 0, haze: 1800 };
  const CHOIX = {
    beau: { couches: [{ base: 1500, c: 0.1, haut: 750, nappe: 0 }, { base: 9000, c: 0.3 }] },
    nuages: { couches: [{ base: 750, c: 0.5, haut: 900, nappe: 0.25 }, { base: 3400, c: 0.3, haut: 350, nappe: 0.8 }], vis: 25000 },
    pluie: { couches: [{ base: 480, c: 1, haut: 2300, nappe: 1 }], vis: 7500, haze: 550, pluie: 0.8, mouille: 1 },
    brouillard: { couches: [], vis: 800, haze: 75 },
    neige: { couches: [{ base: 420, c: 1, haut: 1600, nappe: 1 }], vis: 2600, haze: 420, neige: 0.8, blanc: 0.85, mouille: 0.4 },
    hiver: { couches: [{ base: 2300, c: 0.08, haut: 500, nappe: 0 }, { base: 9000, c: 0.22 }], vis: 60000, blanc: 0.97 }, // grand soleil sur la neige
    orage: { couches: [{ base: 650, c: 0.78, haut: 5200, nappe: 0.1 }, { base: 3600, c: 0.6, haut: 700, nappe: 1 }], vis: 7000, haze: 650, pluie: 1, orage: true, mouille: 1 },
  };
  const PART = { FEW: 0.14, SCT: 0.36, BKN: 0.72, OVC: 1, OVX: 1, VV: 1 };
  // Lit un bulletin (METAR) : nuages, visibilité, pluie, neige, orage. Rien n'est ajouté à ce qu'il dit, sauf l'épaisseur des nuages
  function lis(m) {
    if (!m) return null;
    const brut = String(m.rawOb || ''), w = `${m.wxString || ''} `, dehors = brut.split(/ (RMK|TEMPO|BECMG|NOSIG) /)[0];
    const fort = /\+\w*(RA|SN|DZ|GR|PL)/.test(w), faible = /-\w*(RA|SN|DZ|GR|PL)/.test(w), force = fort ? 1 : faible ? 0.35 : 0.65;
    const orage = /TS/.test(w), averse = /SH/.test(w), neige = /SN|SG|PL|GS/.test(w) ? force : 0, pluie = /RA|DZ|GR|UP/.test(w) ? force * (/DZ/.test(w) && !/RA/.test(w) ? 0.45 : 1) : 0;
    const metres = / (\d{4})(NDV)?( |$)/.exec(dehors), milles = parseFloat(m.visib);
    let vis = /CAVOK/.test(dehors) ? 9999 : metres ? +metres[1] : Number.isFinite(milles) ? milles * 1609 : 9999;
    if (vis >= 9600) vis = pluie || neige ? 14000 : 45000; // « 10 km ou plus » : on voit loin
    const couches = (Array.isArray(m.clouds) ? m.clouds : []).filter((c) => PART[c.cover]).map((c) => {
      const b = Math.max(40, (c.base ?? (m.vertVis || 1) * 100) * FT), q = PART[c.cover], cb = orage && b < 2500 || new RegExp(`${String(Math.round((c.base || 0) / 100)).padStart(3, '0')}(CB|TCU)`).test(brut);
      return { base: b, c: q, nappe: cb ? 0.1 : q >= 1 ? 1 : q > 0.6 ? 0.45 : b > 2500 ? 0.8 : 0,
        haut: cb ? 5000 : b > 2500 ? 380 : (pluie || neige) && q > 0.6 ? 2000 : q >= 1 ? 800 : q > 0.6 ? 700 : 600 };
    });
    const froid = Number.isFinite(m.temp) && m.temp <= 0;
    return { ...BEAU, couches, vis, pluie, neige, orage, averse, mouille: pluie ? 1 : neige ? 0.4 : 0, blanc: neige && froid ? 0.75 : 0, haze: vis < 1500 ? 80 : vis < 9000 ? 450 : vis < 20000 ? 800 : 1800 }; // haze : épaisseur de la brume, qui reste près du sol
  }
  const choisi = (k) => ({ ...BEAU, ...CHOIX[k] });
  // En mots, pour la personne
  function decris(t, hauteur) {
    if (!t) return '';
    const c = [...t.couches].filter((q) => q.base < 6000).sort((a, b) => b.c - a.c)[0], L = [];
    L.push(!c ? (t.vis < 1500 ? '' : 'ciel clair') : `${c.c >= 1 ? 'ciel couvert' : c.c > 0.6 ? 'ciel très nuageux' : c.c > 0.3 ? 'nuages épars' : 'quelques nuages'} à ${hauteur(c.base)}`);
    if (t.orage) L.push('orage'); else if (t.neige) L.push('neige'); else if (t.pluie) L.push(t.pluie < 0.4 ? 'pluie faible' : 'pluie');
    if (t.blanc && !t.neige) L.push('neige au sol');
    if (t.vis < 1000) L.push('brouillard'); else if (t.vis < 5000) L.push('brume');
    return L.filter(Boolean).join(', ');
  }

  // ---------------------------------------------------------------------
  // Soleil et lune, vus d'un lieu à une heure donnée (formules simplifiées, à 1° près)
  // ---------------------------------------------------------------------
  function astres(ms, lat, lon) {
    const d = ms / 86400000 - 10957.5, obl = 23.439 * RAD, la = lat * RAD;
    const vers = (l, b) => {
      const dec = Math.asin(Math.sin(b) * Math.cos(obl) + Math.cos(b) * Math.sin(obl) * Math.sin(l)), ra = Math.atan2(Math.sin(l) * Math.cos(obl) - Math.tan(b) * Math.sin(obl), Math.cos(l));
      const H = (280.46061837 + 360.98564736629 * d + lon) * RAD - ra;
      return [-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(H), Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)];
    };
    const g = (357.529 + 0.98560028 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.22935 * d) * RAD;
    return { soleil: vers((280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, 0), lune: vers((218.316 + 13.176396 * d + 6.289 * Math.sin(M)) * RAD, 5.128 * Math.sin(F) * RAD) };
  }
  const direction = (haut, az) => [Math.sin(az * RAD) * Math.cos(haut * RAD), Math.cos(az * RAD) * Math.cos(haut * RAD), Math.sin(haut * RAD)];
  function heure(k, lat, lon) {
    const sud = lat < 0;
    if (k === 'jour') return { soleil: direction(44, sud ? 35 : 145), lune: direction(-30, 0) };
    if (k === 'soir') return { soleil: direction(3.4, sud ? 285 : 252), lune: direction(24, 95) };
    if (k === 'nuit') return { soleil: direction(-34, 330), lune: direction(36, sud ? 40 : 140) };
    return astres(Date.now(), lat, lon);
  }

  // Couleurs du ciel selon la hauteur du soleil, en degrés :
  // [hauteur, haut du ciel, bas du ciel, horizon, lueur du côté du soleil, lumière au sol, soleil sur les nuages, nuages éclairés par le ciel, dessous des nuages]
  const HEURES = [
    [25, '#4a8fd4', '#dcebf7', '#d3e2ee', '#fff6e4', [1, 1, 1], [0.62, 0.6, 0.56], [0.52, 0.58, 0.66], [0.5, 0.55, 0.62]],
    [9, '#4685cb', '#e3e6e6', '#d6dcdf', '#ffeac0', [0.93, 0.88, 0.8], [0.66, 0.57, 0.44], [0.46, 0.52, 0.6], [0.43, 0.47, 0.54]],
    [3, '#3d6aa6', '#dcc6b4', '#c3b7b3', '#ffb866', [0.7, 0.58, 0.5], [0.72, 0.45, 0.24], [0.34, 0.37, 0.48], [0.33, 0.33, 0.42]],
    [-0.5, '#2c4a7c', '#a48a94', '#8c8490', '#ff8847', [0.42, 0.37, 0.4], [0.5, 0.22, 0.12], [0.23, 0.26, 0.38], [0.22, 0.22, 0.31]],
    [-5, '#172a4e', '#56536e', '#454a63', '#c4694f', [0.2, 0.21, 0.29], [0.1, 0.05, 0.05], [0.11, 0.14, 0.22], [0.1, 0.11, 0.17]],
    [-10, '#0c1730', '#232f4b', '#1e2a43', '#403a50', [0.125, 0.148, 0.22], [0.02, 0.02, 0.03], [0.068, 0.088, 0.138], [0.058, 0.071, 0.11]],
    [-16, '#070d1d', '#182439', '#162236', '#182439', [0.1, 0.122, 0.185], [0, 0, 0], [0.056, 0.073, 0.118], [0.048, 0.06, 0.094]],
  ].map((l) => l.map((v) => (typeof v === 'string' ? rgb(v) : v)));
  function couleurs(h) {
    let i = 0; while (i < HEURES.length - 2 && h < HEURES[i + 1][0]) i++;
    const a = HEURES[i], b = HEURES[i + 1], u = clamp((h - a[0]) / (b[0] - a[0]), 0, 1), [, haut, bas, brume, lueur, sol, nSol, nHaut, nBas] = a.map((v, j) => (j ? mele(v, b[j], u) : 0));
    return { haut, bas, brume, lueur, sol, nSol, nHaut, nBas };
  }

  // =====================================================================
  // Programmes de la carte graphique
  // =====================================================================
  // Réglages communs. Chacun est un objet { value }, partagé entre nos programmes, celui du sol et ceux de Three.js
  const REGLAGES = `
    precision highp float; precision highp int; precision highp sampler3D;
    uniform vec3 mR, mU, mF, mOeil, mSoleil, mHautC, mBasC, mBrumeC, mLueurC, mLum, mPhareP, mPhareD;
    uniform vec4 mK, mAir, mNa, mNb, mMa, mMb, mVilleP, mSolP;
    uniform vec2 mTaille, mDer;
    uniform float mPx, mNuit, mPhare, mPixel;
    uniform highp sampler3D mBruit; uniform sampler2D mVille;`;
  const TYPES = { mR: 3, mU: 3, mF: 3, mOeil: 3, mSoleil: 3, mHautC: 3, mBasC: 3, mBrumeC: 3, mLueurC: 3, mLum: 3, mPhareP: 3, mPhareD: 3, mK: 4, mAir: 4, mNa: 4, mNb: 4, mMa: 4, mMb: 4, mVilleP: 4, mSolP: 4, mTaille: 2, mDer: 2, mPx: 1, mNuit: 1, mPhare: 1, mPixel: 1 };
  // mAir : densité de la brume, son épaisseur, densité du voile lointain, altitude de la piste
  // mNa, mNb : base, sommet, seuil, taille des nuages ; mMa, mMb : nappe, densité, détail, présence
  // mSolP : force des ombres de nuages, neige au sol, sol mouillé, présence des lumières de villes
  const AIR = `
    float mColonne(float z0, float dz, float L, float H) { float a = dz / H, f = abs(a) < 1e-3 ? 1. : (1. - exp(-clamp(a, -30., 30.))) / a; return L * exp(min(-z0 / H, 1.)) * f; }
    float mTau(float dz, float L) { float z = mOeil.z - mAir.w; return mAir.x * mColonne(z, dz, L, mAir.y) + mAir.z * mColonne(z, dz, L, 1800.); }
    vec3 mVoile(vec3 d) { float s = max(dot(d, mSoleil), 0.), a = .5 + .5 * dot(normalize(d.xy + 1e-5), normalize(mSoleil.xy + 1e-5)); return mix(mBrumeC, mLueurC, clamp(.62 * a * a * a * a * exp(-abs(d.z) * 3.) * smoothstep(.45, .02, mSoleil.z) + .3 * pow(s, 24.), 0., 1.)); }`;
  // Densité d'un nuage en un point. La même formule est écrite plus bas en JavaScript (dense) : les garder identiques
  const NUAGE = `
    float mDense(vec3 P, vec4 L, vec4 M, bool fin) {
      float h = (P.z - L.x) / (L.y - L.x); if (h <= 0. || h >= 1.) return 0.;
      vec2 q = P.xy + mDer;
      float g = textureLod(mBruit, vec3(q / (L.w * 5.3), .21), 0.).b, s = textureLod(mBruit, vec3(q, P.z) / L.w, 0.).r;
      float boule = smoothstep(0., .1, h) * (1. - smoothstep(.2, 1., h)), couche = smoothstep(0., .22, h) * (1. - smoothstep(.62, 1., h));
      float w = mix(.2, .38, M.x), d = (s * (1. - w) + g * w - (1. - mix(boule, couche, M.x)) * mix(.42, .3, M.x) - L.z) * mix(9., 6., M.x);
      if (d <= 0.) return 0.;
      if (fin) d -= textureLod(mBruit, vec3(q, P.z) / (L.w * .19) + .13, 0.).g * M.z * (1.3 - min(d, 1.));
      return clamp(d, 0., 1.);
    }`;
  // De près, la photo aérienne est floue : on lui rend du grain (herbe, terre, goudron). Il s'efface avec la distance
  const GRAIN = `
    float mBrin(vec2 P, float pas, float flou) { float w = smoothstep(.055, .012, flou / pas); if (w <= 0.) return 0.; vec3 q = vec3(P / pas, .37); return (textureLod(mBruit, q, 0.).g - textureLod(mBruit, q + vec3(.47, .31, .5), 0.).g) * w; }
    // La mer : des vagues poussées par le vent, le reflet du ciel et celui du soleil
    vec3 mMer(vec3 c, vec3 o, float L, float f) {
      vec2 P = mOeil.xy + o.xy + mDer * .12, n = vec2(mBrin(P, 130., f), mBrin(P.yx + 33., 130., f)) * .09 + vec2(mBrin(P, 31., f), mBrin(P.yx + 7., 31., f)) * .16 + vec2(mBrin(P, 7.3, f), mBrin(P.yx + 3., 7.3, f)) * .22;
      vec3 d = o / L, N = normalize(vec3(n, 1.)), R = reflect(d, N); float k = smoothstep(200., 9000., L); R.z = abs(R.z); float t = 1. - clamp((R.z + .2 * k) / .42, 0., 1.);
      vec3 ciel = mix(mHautC, mBasC, t * t), lum = max(mLum, vec3(.12)); float F = min(.02 + .98 * pow(1. - max(dot(-d, N), 0.), 5.), .5);
      return mix(c, ciel / lum, F * .8) + mLueurC / lum * pow(clamp(dot(R, mSoleil), 0., 1.), mix(420., 45., k)) * mix(1.1, .38, smoothstep(300., 3500., L)) * clamp(mSolP.x * 1.8, 0., 1.);
    }
    vec3 mGrainSol(vec3 c, vec3 o) {
      float L = length(o), f = L * mPixel * min(L / max(abs(o.z), .5), 14.), mer = step(abs(mOeil.z + o.z), 1.5) * smoothstep(1., 1.25, mBleu < 0. ? c.b / max(c.r, .02) : mBleu);
      mEau = mer; if (mer > 0.) c = mix(c, mMer(c, o, L, f), mer);
      if (L > 1600. || mer > .9) return c;
      vec2 P = mOeil.xy + o.xy;
      float vert = smoothstep(-.01, .07, c.g - max(c.r, c.b)), l = dot(c, vec3(.3, .59, .11)), n = mBrin(P, 47., f) * .22 + mBrin(P.yx, 11., f) * .38 + mBrin(P, 2.7, f) * .55 + mBrin(P.yx, .8, f) * .5;
      c *= 1. + n * mix(.4, 1.6, vert) * smoothstep(1600., 500., L);
      return c + vec3(.05, .04, -.01) * vert * mBrin(P + 19., 29., f) * l * 6.;
    }`;
  // Le sol : lumière du moment, ombre des nuages, neige, lumières de villes, phares, puis la brume. c : couleur de la photo, o : du regard au sol (m)
  const SOL = `
    float mEau = 0.; // 1 : ce point est la mer (réglé par mGrainSol)
    float mBleu = -1.; // bleu de la photo autour du point, comparé au rouge : la photo est faite de petits carreaux de couleur, qui se verraient sur l'eau d'un fleuve. Un point très sombre à l'altitude zéro compte aussi comme de l'eau
    float mAlea(vec2 p) { uvec2 q = uvec2(ivec2(p) + 1048576) * uvec2(1597334673u, 3812015801u); return float((q.x ^ q.y) * 1597334673u) / 4294967295.; }
    vec3 mVilles(vec3 c, vec3 o, float L) {
      vec3 b = texture(mVille, mVilleP.xy + vec2(o.x, -o.y) * mVilleP.zw).rgb; float I = smoothstep(.12, .8, dot(b, vec3(.34, .4, .26)));
      if (I <= .002) return vec3(0.);
      float l = dot(c, vec3(.3, .59, .11)), gris = 1. - clamp((max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) * 3.2, 0., 1.), rue = smoothstep(.2, .62, l) * gris;
      float pas = 42. * exp2(max(0., ceil(log2(L * mPixel * 4.2 / 42.)))); vec2 g = (mOeil.xy + o.xy) / pas, id = floor(g), f = g - id - .5;
      float h = mAlea(id), r = max(.035, L * mPixel * 1.25 / pas); vec2 dec = vec2(mAlea(id + 71.), mAlea(id + 139.)) * .76 - .38;
      float pt = smoothstep(400., 1600., L) * step(1. - I * mix(.3, .95, max(rue, smoothstep(2500., 7000., L))), h) * smoothstep(r * 1.7, r * .3, length(f - dec));
      vec3 t = mix(vec3(1., .66, .32), vec3(1., .93, .8), step(.62, fract(h * 37.)));
      return t * pt * (.5 + 1.1 * rue) * (.7 + .9 * I) + vec3(1., .7, .4) * I * (.045 + .27 * rue * mix(.4, 1., smoothstep(300., 2500., L)) + .2 * smoothstep(9000., 40000., L));
    }
    float mOmbreDe(vec3 P, vec4 L, vec4 M) { float z = mix(L.x, L.y, .3); vec3 Q = vec3(P.xy + mSoleil.xy / max(mSoleil.z, .16) * (z - P.z), z); return z > P.z ? mDense(Q, L, M, false) * M.w : 0.; }
    // Couleur de la neige : dorée au soleil, bleue à l'ombre, selon la pente. clair : 0 dans une ombre de la photo, 1 en pleine lumière
    vec3 mNeige(vec3 o, float L, float clair) {
      vec3 N = cross(dFdx(o), dFdy(o)); N *= sign(N.z) / max(length(N), 1e-6); float s = max(dot(N, mSoleil), 0.) / max(mSoleil.z, .12), soleil = clamp(mSolP.x * 2.4, 0., 1.) * (1. - mNuit);
      s = mix(1., clamp(s, 0., 1.4), .7 * smoothstep(250., 1500., L)); vec3 q = mOeil + o; // de près, la pente change d'un triangle du relief à l'autre : on ne la regarde que de loin
      float n = textureLod(mBruit, vec3(q.xy / 46., .35), 0.).g + .6 * textureLod(mBruit, vec3((q.x + q.y * .4) / 9., (q.y - q.x * .4) / 21., .8), 0.).g * smoothstep(900., 200., L); s = s * mix(.45, 1., clair) - .34 * clamp(n - .62, 0., 1.) * smoothstep(3000., 600., L); return mix(vec3(.9, .93, .97) * mix(.72, .92, clair), mix(vec3(.56, .67, .85), vec3(.945, .955, .975), smoothstep(.1, 1.05, s)), soleil);
    }
    vec3 mSolAir(vec3 c, vec3 o) {
      float L = max(length(o), .01); vec3 P = mOeil + o; float l = dot(c, vec3(.3, .59, .11)), terre = 1. - max(mEau, step(abs(P.z), 1.5) * smoothstep(1., 1.25, mBleu < 0. ? c.b / max(c.r, .02) : mBleu)); // la mer : altitude zéro et photo bleue
      if (mSolP.y > 0.) { float q = smoothstep(1500., 4500., L); c = mix(c, mNeige(o, L, smoothstep(.04, .3, l)) * (.93 + .16 * l), mSolP.y * smoothstep(mix(.0, .05, q), mix(.13, .27, q), l) * terre); }
      c *= 1. - .17 * mSolP.z * (1. - mSolP.y);
      vec3 q = c * mLum;
      if (mSolP.x > 0. && L < 45000.) { float s = 0.; if (mMa.w > 0.) s = mOmbreDe(P, mNa, mMa); if (mMb.w > 0.) s = max(s, mOmbreDe(P, mNb, mMb)); q *= 1. - mSolP.x * s * smoothstep(45000., 30000., L) * mix(.4, 1., terre); }
      if (mNuit > 0. && mSolP.w > 0.) q += mVilles(c, o, L) * mNuit * mSolP.w * terre;
      if (mPhare > 0.) { vec3 a = o - mPhareP; float r = length(a), k = dot(a, mPhareD) / max(r, .1); q += (c * .9 + .05) * vec3(1., .96, .88) * mPhare * (smoothstep(.87, .99, k) * 1.5 + .22 * smoothstep(.2, .9, k)) / (1. + r * r / 16000.); }
      return mix(mVoile(o / L), q, exp(-mTau(o.z, L)));
    }`;
  // Pour les matériaux de Three.js posés au sol (pistes) : mêmes couleurs que le sol autour
  const PLEIN = `#version 300 es
    out vec2 uv; void main() { uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
  const RAYON = 'vec3 mRayon(vec2 u) { vec2 p = u * 2. - 1.; return mF + mR * (p.x - mK.x) * mK.z + mU * (p.y - mK.y) * mK.w; }';

  // Ciel : dégradé, soleil, lune, étoiles et nuages très hauts
  const CIEL = `#version 300 es
    ${REGLAGES} ${AIR} ${RAYON}
    uniform vec4 mHauts; uniform vec3 mLune, mLuneC; uniform vec2 mCielT; uniform float mDirect; in vec2 uv; out vec4 c;
    float mA3(vec3 p) { uvec3 q = uvec3(ivec3(p) + 4096) * uvec3(1597334673u, 3812015801u, 2798796415u); return float((q.x ^ q.y ^ q.z) * 1597334673u) / 4294967295.; }
    void main() {
      vec3 d = normalize(mRayon(uv)); float e = asin(clamp(d.z, -1., 1.)), t = 1. - clamp(e / .42, 0., 1.), s = dot(d, mSoleil);
      vec3 v = mVoile(d); float cote = .5 + .5 * dot(normalize(d.xy + 1e-5), normalize(mSoleil.xy + 1e-5));
      vec3 bas = mix(mBasC, mLueurC, clamp(cote * cote * cote * smoothstep(.45, .02, mSoleil.z) * (1. - smoothstep(0., .5, e)), 0., 1.) * .8), q = mix(mHautC, bas, t * t);
      if (mNuit > 0. && e > 0.) {
        vec3 g = d * 170., id = floor(g), f = g - id - .5; float h = mA3(id);
        q += vec3(.9, .95, 1.) * step(.984, h) * smoothstep(.46, .05, length(f - (fract(h * vec3(911., 577., 313.)) - .5) * .4)) * (.35 + .9 * fract(h * 7919.)) * mNuit * smoothstep(.02, .25, e);
        float m = dot(d, mLune), r = .0105; q += mLuneC * (.10 * pow(max(m, 0.), 900.) + .05 * pow(max(m, 0.), 60.)) * mNuit;
        if (m > cos(r)) { vec3 n = d - mLune * m; float z = sqrt(max(0., 1. - dot(n, n) / (r * r))); vec3 N = normalize(n / r - mLune * z); q = mix(q, mLuneC * (.05 + .95 * smoothstep(-.05, .25, dot(N, mSoleil))), smoothstep(cos(r), cos(r * .86), m)); }
      }
      if (mHauts.y > 0. && d.z > .015 && mOeil.z < mHauts.x) {
        vec2 P = mOeil.xy + mDer + d.xy / d.z * (mHauts.x - mOeil.z); vec2 R = vec2(P.x * .8 + P.y * .6, P.y * .8 - P.x * .6);
        float n = textureLod(mBruit, vec3(R / vec2(61000., 19000.), .37), 0.).b * .55 + textureLod(mBruit, vec3(R / vec2(23000., 5200.), .71), 0.).b * .3 + textureLod(mBruit, vec3(R / vec2(7000., 2300.), .13), 0.).g * .15;
        q = mix(q, mHauts.z * vec3(1., .99, .97) * mix(vec3(1.), mLueurC, smoothstep(.3, .0, mSoleil.z) * .6), smoothstep(mHauts.y, mHauts.y + .26, n) * .62 * smoothstep(.015, .16, d.z) * mHauts.w);
      }
      q = mix(v, q, exp(-(mCielT.x + mCielT.y) / max(d.z, .012)));
      q = mix(v, q, smoothstep(0., .05, e));
      q += mLueurC * mDirect * (smoothstep(.99990, .99996, s) * 1.6 + .55 * pow(max(s, 0.), 1400.) + .16 * pow(max(s, 0.), 60.)) * smoothstep(-.012, .004, e);
      c = vec4(q + (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .0058)))) - .5) / 255., 1.);
    }`;

  // Distance du relief dans la direction regardée : MapLibre la calcule déjà pour chaque image
  const FOND = `
    uniform sampler2D mProf; uniform vec3 mProj;
    float mFond(vec2 u) { if (mProj.z < .5) return 1e7; float d = dot(texture(mProf, u), vec4(1. / 16777216., 1. / 65536., 1. / 256., 1.)); if (d >= .99999) return 1e7; return mProj.y / (d + mProj.x) * mPx * length(mRayon(u)); }`;
  // Nuages : on avance pas à pas le long du regard et on additionne la lumière reçue. Image petite, lissée d'une image à la suivante
  const NUAGES = `#version 300 es
    ${REGLAGES} ${AIR} ${RAYON} ${NUAGE} ${FOND}
    uniform vec3 mSolN, mHautN, mBasN, hR, hU, hF, hD, mEclairP; uniform vec4 hK; uniform vec2 mGrain; uniform float mEclair, mGarde; uniform sampler2D mHist;
    in vec2 uv; out vec4 c;
    void main() {
      vec3 d = normalize(mRayon(uv)), C = vec3(0.); float fond = mFond(uv), T = 1., tm = 0., pm = 0., tr = 20000.;
      float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + mGrain.x), cs = dot(d, mSoleil);
      float ph = .8 + .55 * pow(max(cs, 0.), 5.) + .9 * pow(max(cs, 0.), 40.);
      for (int k = 0; k < 2; k++) {
        bool a = (k == 0) == (d.z >= 0.); vec4 L = a ? mNa : mNb, M = a ? mMa : mMb;
        if (M.w <= 0. || T < .03) continue;
        float iz = 1. / (abs(d.z) < 1e-4 ? 1e-4 : d.z), ta = (L.x - mOeil.z) * iz, tb = (L.y - mOeil.z) * iz, t0 = max(min(ta, tb), 0.), t1 = min(max(ta, tb), min(fond, t0 + 26000.));
        if (t1 <= t0 || t0 > 120000.) continue;
        if (k == 0 || tr > 19999.) tr = t0 + 250.;
        float loin = smoothstep(120000., 55000., t0), E = t1 - t0, ep = L.y - L.x;
        for (float i = 0.; i < mGrain.y; i++) {
          float x = (i + g) / mGrain.y, t = t0 + E * x * x, ds = E * 2. * x / mGrain.y; vec3 P = mOeil + d * t;
          float n = mDense(P, L, M, t < 30000.); if (n <= 0.) continue;
          float h = (P.z - L.x) / ep, pas = 60. + .05 * ep;
          float om = mDense(P + mSoleil * pas, L, M, false) * pas * 1.5 + mDense(P + mSoleil * pas * 4., L, M, false) * pas * 4.;
          float tau = om * M.y * .55, lu = exp(-tau) + .3 * exp(-tau * .22), bord = 1. - .45 * exp(-n * 5.);
          vec3 q = mSolN * lu * ph * bord + mix(mBasN, mHautN, smoothstep(0., .85, h));
          if (mEclair > 0.) q += vec3(.75, .82, 1.) * mEclair * exp(-length(P.xy - mEclairP.xy) / 2600.);
          q = mix(q, .8 + .2 * (1. - exp(-(q - .8) / .3)), step(.8, q)); // le blanc garde des nuances au lieu de brûler
          float A = (1. - exp(-n * M.y * ds)) * T * loin; C += q * A; tm += t * A; pm += A; T -= A; if (T < .02) break;
        }
      }
      float A = 1. - T; if (pm > .001) { tr = tm / pm; vec3 v = mVoile(d); C = mix(v * A, C, exp(-mTau(d.z * tr, tr) * .9)); }
      c = vec4(C, A);
      vec3 X = hD + d * tr; float z = dot(X, hF);
      if (mGarde > 0. && z > 0.) { vec2 h = vec2(dot(X, hR) / (z * hK.z) + hK.x, dot(X, hU) / (z * hK.w) + hK.y) * .5 + .5; if (h == clamp(h, 0., 1.)) c = mix(c, texture(mHist, h), mGarde); }
    }`;
  // Pose l'image des nuages sur l'écran, sans déborder sur le bord des montagnes
  const POSE = `#version 300 es
    ${REGLAGES} ${RAYON} ${FOND}
    uniform sampler2D mHist; in vec2 uv; out vec4 c;
    void main() {
      c = textureLod(mHist, uv, 0.); if (c.a < .002) discard; // ici, pas de nuage
      vec2 T = vec2(textureSize(mHist, 0)), p = uv * T - .5, f = fract(p); ivec2 i = ivec2(floor(p)), m = ivec2(T) - 1; float z = mFond(uv), S = 0.; c = vec4(0.);
      for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1), q = clamp(i + o, ivec2(0), m); float zi = mFond((vec2(q) + .5) / T), w = mix(1. - f.x, f.x, float(o.x)) * mix(1. - f.y, f.y, float(o.y)) / (.04 + min(abs(log(zi / z)), 4.)); c += texelFetch(mHist, q, 0) * w; S += w; }
      c /= S; if (c.a < .003) discard;
    }`;
  // Gouttes sur le pare-brise du cockpit : elles tiennent à la vitre et filent vers le haut avec la vitesse
  const GOUTTES = `#version 300 es
    ${REGLAGES} ${RAYON}
    uniform vec3 gX, gY, gZ; uniform vec4 gP; in vec2 uv; out vec4 c;
    float h1(vec2 p) { uvec2 q = uvec2(ivec2(p) + 65536) * uvec2(1597334673u, 3812015801u); return float((q.x ^ q.y) * 1597334673u) / 4294967295.; }
    void main() {
      vec3 v = mRayon(uv), a = vec3(dot(v, gX), dot(v, gY), dot(v, gZ)); if (a.z < .05) discard;
      vec2 q = a.xy / a.z; vec3 S = vec3(0.); float A = 0.;
      for (int k = 0; k < 3; k++) {
        float n = k == 0 ? 21. : k == 1 ? 36. : 60., file = k == 0 ? gP.y : gP.y * .35; vec2 g = q * vec2(n, n * mix(1., .42, gP.z)); g.y -= file * (1. + .4 * h1(vec2(floor(g.x), 7.)));
        vec2 id = floor(g), f = g - id - .5; float h = h1(id + float(k) * 91.); if (h > gP.x * (k == 0 ? .28 : .5)) continue;
        float vie = fract(gP.w * (.12 + .25 * h1(id + 5.)) + h * 9.), r = (.16 + .2 * h1(id + 3.)) * smoothstep(0., .08, vie) * smoothstep(1., .7, vie);
        vec2 e = (f - (vec2(h1(id + 11.), h1(id + 17.)) - .5) * .5) / max(r, .001); float l = length(e); if (l > 1.) continue;
        float ba = -e.y, b = smoothstep(1., .72, l); vec3 t = mix(mLum * .22 + mBrumeC * .12, mBrumeC * 1.12, smoothstep(-.5, .7, ba)) + pow(max(0., 1. - length(e - vec2(-.35, .42)) * 2.6), 2.) * mBrumeC * .9;
        float al = b * mix(.2, .62, smoothstep(.25, 1., l)); S = mix(S, t, al); A = A + al * (1. - A);
      }
      if (A < .01) discard; c = vec4(S * min(1., A + .2), A);
    }`;
  // Bruit de base des nuages : un cube de 64 cases de côté, rangé à plat dans une image de 512 sur 512, qui se répète sans raccord
  const BRUIT = `#version 300 es
    precision highp float; precision highp int; in vec2 uv; out vec4 c;
    uvec3 mel(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
    vec3 al(ivec3 p, int f) { return vec3(mel(uvec3((p % f + f) % f) + uint(f) * 57u)) / 4294967295.; }
    float W(vec3 p, int f) { p *= float(f); ivec3 i = ivec3(floor(p)); vec3 r = fract(p); float m = 1.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { ivec3 o = ivec3(x, y, z); vec3 q = vec3(o) + al(i + o, f) - r; m = min(m, dot(q, q)); } return 1. - sqrt(m); }
    float P(vec3 p, int f) { p *= float(f); ivec3 i = ivec3(floor(p)); vec3 r = fract(p), u = r * r * r * (r * (r * 6. - 15.) + 10.); float s = 0.; for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 g = al(i + o, f + 131) * 2. - 1.; g = al(((i + o) % f + f) % f, 4096) * 2. - 1.; vec3 w = mix(1. - u, u, vec3(o)); s += dot(g, r - vec3(o)) * w.x * w.y * w.z; } return s; }
    void main() {
      vec2 g = floor(uv * 512.), t = floor(g / 64.); vec3 p = (vec3(mod(g, 64.), t.x + t.y * 8.) + .5) / 64.;
      float pe = clamp(.5 + .85 * (P(p, 4) + .5 * P(p, 8) + .25 * P(p, 16)), 0., 1.), w = W(p, 4) * .625 + W(p, 8) * .25 + W(p, 16) * .125;
      c = vec4(clamp(pe * (1. - w) + w, 0., 1.), W(p, 6) * .55 + W(p, 12) * .3 + W(p, 20) * .15, clamp(.5 + .95 * (P(p, 3) + .5 * P(p, 6) + .3 * P(p, 12)), 0., 1.), 1.);
    }`;

  // =====================================================================
  // Une vue : tout ce qui est fabriqué ici est rangé par jette()
  // =====================================================================
  function cree(THREE, { mobile = false } = {}) {
    const U = Object.fromEntries(Object.entries(TYPES).map(([k, n]) => [k, { value: n === 1 ? 0 : Array(n).fill(0) }]));
    U.mPx.value = 1; U.mK.value = [0, 0, 1, 1]; U.mAir.value = [0, 1000, 0, 0]; U.mSoleil.value = [0, 0, 1]; U.mLum.value = [1, 1, 1]; U.mNa.value = [0, 1, 9, 4000]; U.mNb.value = [0, 1, 9, 4000];
    let gl = null, bruit = null, bruit3 = null, donnees = null, vao = null, prog = {}, sols = new Map(), petit = null, hist = null, tour = 0, images = 0, ville = null, villeT = null, blanc = null;
    const pos = { e: 0, n: 0, der: [0, 0], x: null }, T = { cible: { ...BEAU }, alt: 0, pret: false }, ici = { dans: 0, direct: 1, couvre: 0, nuit: 0, hauteur: 40, pluie: 0, neige: 0, eclair: 0 };
    let ciel = heure('jour', 45, 0), quand = 'jour', avant = null, eclairs = { force: 0, dans: 6, p: [0, 0, 0] }, auTonnerre = null, chute = null;

    // --- Petits outils WebGL ---------------------------------------------------
    function programme(fs) {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, PLEIN], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return { p, l: new Map() };
    }
    const lieu = (q, n) => { if (!q.l.has(n)) q.l.set(n, gl.getUniformLocation(q.p, n)); return q.l.get(n); };
    const met = (q, n, v) => { const a = lieu(q, n); if (a === null) return; if (typeof v === 'number') gl.uniform1f(a, v); else gl[`uniform${v.length}fv`](a, v); };
    // Textures : numéros hauts, que ni MapLibre ni Three.js n'utilisent
    const PRISES = { mBruit: 12, mVille: 13, mProf: 14, mHist: 15 };
    function communs(q) { for (const n in U) met(q, n, U[n].value); for (const n in PRISES) { const a = lieu(q, n); if (a !== null) gl.uniform1i(a, PRISES[n]); } }
    function prises() { gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_3D, bruit); gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D, villeT || blanc); }
    function plein(q) { gl.useProgram(q.p); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
    function image(w, h, format, type, filtre, src = null) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, src);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filtre], [gl.TEXTURE_MAG_FILTER, filtre], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    const base = () => { gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); };

    // Branchement sur la carte : à appeler avant que le sol soit dessiné une première fois
    function installe(ctx) {
      gl = ctx;
      try {
        vao = gl.createVertexArray();
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE15);
        blanc = image(1, 1, gl.RGBA8, gl.UNSIGNED_BYTE, gl.NEAREST, new Uint8Array(4));
        for (const [n, s] of Object.entries({ ciel: CIEL, nuages: NUAGES, pose: POSE, gouttes: GOUTTES })) prog[n] = programme(s);
        fabriqueBruit();
        const ext = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
        T.fin = ext && gl.getExtension('OES_texture_float_linear') !== undefined ? gl.RGBA16F : gl.RGBA8;
        T.pret = true;
      } catch (e) { console.warn('Météo 3D impossible :', e); T.pret = false; return false; }
      // Le programme du sol de MapLibre : on y glisse notre calcul de lumière et de brume
      const src = gl.shaderSource.bind(gl), att = gl.attachShader.bind(gl), lie = gl.linkProgram.bind(gl), eus = new WeakSet(), aMoi = new WeakSet(), avantMain = 'in vec2 v_texture_pos;void main() {', lecture = 'fragColor=texture(u_texture,vec2(v_texture_pos.x,1.0-v_texture_pos.y));';
      gl.shaderSource = (h, s) => {
        if (s.includes(avantMain) && s.includes(lecture)) { eus.add(h); s = s.replace(avantMain, `in vec2 v_texture_pos;${REGLAGES} ${AIR} ${NUAGE} ${SOL} ${GRAIN} ${RAYON}\nvoid main() {`).replace(lecture, `${lecture} vec3 mO = mRayon(gl_FragCoord.xy / mTaille) * (mPx / gl_FragCoord.w); if (abs(mOeil.z + mO.z) < 1.5) { vec3 mT = fragColor.rgb; vec2 mU = vec2(v_texture_pos.x, 1. - v_texture_pos.y); for (int i = 0; i < 8; i++) { float a = float(i) * 2.4, q = .007 + .0042 * float(i); mT += textureLod(u_texture, clamp(mU + vec2(cos(a), sin(a)) * q, .002, .998), 0.).rgb; } mBleu = mT.b / max(mT.r, .02) + .5 * smoothstep(.17, .11, dot(mT, vec3(.3, .59, .11)) / 9.); } fragColor.rgb = mSolAir(mGrainSol(fragColor.rgb, mO), mO);`); }
        src(h, s);
      };
      gl.attachShader = (p, h) => { if (eus.has(h)) aMoi.add(p); att(p, h); };
      gl.linkProgram = (p) => { lie(p); if (!aMoi.has(p)) return; const q = { p, l: new Map() }, cur = gl.getParameter(gl.CURRENT_PROGRAM); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('Météo au sol impossible :', gl.getProgramInfoLog(p)); return; } sols.set(p, q); gl.useProgram(p); communs(q); gl.useProgram(cur); };
      return true;
    }
    function fabriqueBruit() {
      const q = programme(BRUIT), t = image(512, 512, gl.RGBA8, gl.UNSIGNED_BYTE, gl.NEAREST), f = gl.createFramebuffer(), plat = new Uint8Array(512 * 512 * 4); donnees = new Uint8Array(64 * 64 * 64 * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, 512, 512); base(); plein(q);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 4); gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, plat); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let z = 0; z < 64; z++) for (let y = 0; y < 64; y++) { const o = (((z >> 3) * 64 + y) * 512 + (z & 7) * 64) * 4; donnees.set(plat.subarray(o, o + 256), (z * 64 + y) * 256); }
      gl.deleteTexture(t); gl.deleteFramebuffer(f); gl.deleteProgram(q.p);
      bruit = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, bruit); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 64, 64, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, donnees);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
      bruit3 = new THREE.Data3DTexture(donnees, 64, 64, 64); Object.assign(bruit3, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, needsUpdate: true });
    }

    // --- Densité des nuages, côté JavaScript ------------------------------------
    function lit(x, y, z, k) { // canal k du bruit, lissé, qui se répète
      x = (x - Math.floor(x)) * 64 - 0.5; y = (y - Math.floor(y)) * 64 - 0.5; z = (z - Math.floor(z)) * 64 - 0.5;
      const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z), u = x - i, v = y - j, w = z - l; let s = 0;
      for (let c = 0; c < 8; c++) s += donnees[((((l + (c >> 2)) & 63) * 64 + ((j + ((c >> 1) & 1)) & 63)) * 64 + ((i + (c & 1)) & 63)) * 4 + k] * (c & 1 ? u : 1 - u) * (c & 2 ? v : 1 - v) * (c & 4 ? w : 1 - w);
      return s / 255;
    }
    function dense(x, y, z, L, M) {
      const h = (z - L[0]) / (L[1] - L[0]); if (h <= 0 || h >= 1) return 0;
      const E = L[3], w = lerp(0.2, 0.38, M[0]), v = lit(x / E, y / E, z / E, 0) * (1 - w) + lit(x / (E * 5.3), y / (E * 5.3), 0.21, 2) * w, boule = doux(0, 0.1, h) * (1 - doux(0.2, 1, h)), couche = doux(0, 0.22, h) * (1 - doux(0.62, 1, h));
      return clamp((v - (1 - lerp(boule, couche, M[0])) * lerp(0.42, 0.3, M[0]) - L[2]) * lerp(9, 6, M[0]), 0, 1);
    }
    // Seuil qui couvre la part voulue du ciel : on compte sur une grille de 900 colonnes
    const seuils = new Map();
    function seuilPour(c, L, M) {
      const cle = [c.toFixed(2), Math.round(L[0] / 50), Math.round(L[1] / 50), L[3], M[0]].join('/'); if (seuils.has(cle)) return seuils.get(cle);
      const V = [], w = lerp(0.2, 0.38, M[0]);
      for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) {
        let m = -9; const x = (i / 30) * L[3] * 5.3, y = (j / 30) * L[3] * 5.3, g = lit(x / (L[3] * 5.3), y / (L[3] * 5.3), 0.21, 2) * w;
        for (let k = 1; k < 7; k++) { const h = k / 9, z = lerp(L[0], L[1], h), f = lerp(doux(0, 0.1, h) * (1 - doux(0.2, 1, h)), doux(0, 0.22, h) * (1 - doux(0.62, 1, h)), M[0]); m = Math.max(m, lit(x / L[3], y / L[3], z / L[3], 0) * (1 - w) + g - (1 - f) * lerp(0.42, 0.3, M[0])); }
        V.push(m);
      }
      V.sort((a, b) => b - a); const s = V[Math.floor(c * 899)] - (c >= 0.99 ? 0.09 : 0.05); seuils.set(cle, s); return s; // 0,05 : la frange claire du bord ne compte pas. Ciel couvert : aucun trou, mais un dessus bosselé
    }

    // --- Le temps voulu ---------------------------------------------------------
    // alt : altitude de la piste (m) ; h : 'reel', 'jour', 'soir' ou 'nuit'. En vol, on glisse d'un temps à l'autre
    const vus = { a: null, b: null, air: null, cir: 0.9, pluie: 0, neige: 0, mouille: 0, blanc: 0, noir: 0, villes: 0 };
    function regle(t, alt, h, vite) {
      T.cible = { ...BEAU, ...t }; T.alt = alt; quand = h; T.neuf = true;
      const bas = T.cible.couches.filter((c) => c.base < 6000).sort((a, b) => a.base - b.base), hauts = T.cible.couches.filter((c) => c.base >= 6000);
      let L = bas; if (L.length > 2) { const [p] = L, g = L.slice(1).sort((a, b) => b.c - a.c)[0]; L = [p, g]; } // deux couches au plus : la plus basse et la plus fournie des autres
      if (L.length === 2 && L[0].base + L[0].haut > L[1].base - 100) { if (L[0].haut > 3000) L = [L[0]]; else L = [{ ...L[0], haut: Math.max(180, L[1].base - 100 - L[0].base) }, L[1]]; }
      T.couches = L.map((c) => { const E = c.haut > 3000 ? 9500 : c.nappe > 0.7 ? (c.haut > 500 ? 3600 : 6500) : c.nappe > 0.2 ? 3900 : 2500, l = [alt + c.base, alt + c.base + c.haut, 0, E], m = [c.nappe, c.c >= 1 ? 0.03 : 0.036, c.nappe > 0.7 ? 0.42 : c.nappe > 0.2 ? 0.34 : 0.44, 1]; l[2] = T.pret ? seuilPour(c.c, l, m) : 9; return { l, m, c: c.c }; });
      T.haut = hauts.length ? { z: alt + Math.min(...hauts.map((c) => c.base)), s: lerp(0.62, 0.3, Math.max(...hauts.map((c) => c.c))) } : null;
      if (vite || !vus.air) { vus.a = vus.b = null; vus.air = null; images = 0; }
    }

    // --- Avant chaque image : position, lumière, brume ---------------------------
    // cam : { R, U, F (vecteurs du regard), k (centre et angles), oeil (par rapport à l'avion, m), px (mètres par pixel de carte) }
    function avance(dt, { x, y, s, z, lat, lon, vent }) {
      if (pos.x != null) { pos.e += (x - pos.x) / s; pos.n -= (y - pos.y) / s; }
      pos.x = x; pos.y = y; pos.z = z; Object.assign(pos, { lat, lon, s });
      if (vent) { pos.der[0] -= vent.e * dt; pos.der[1] -= vent.n * dt; } // les nuages avancent avec le vent
      if (T.neuf || performance.now() - (T.vu || 0) > 20000) { ciel = heure(quand, lat, lon); T.vu = performance.now(); T.neuf = false; }
      const C = T.cible, v = vus.air ? part(dt, 2.2) : 1;
      // Couches : chacune glisse vers la nouvelle ; une couche qui disparaît se dissipe
      for (const [k, i] of [['a', 0], ['b', 1]]) {
        const w = T.couches?.[i];
        if (w && !vus[k]) vus[k] = { l: [...w.l], m: [...w.m] }, v < 1 && (vus[k].l[2] = Math.max(w.l[2], 0.75));
        else if (w) { if (vus[k].l[3] !== w.l[3] && v < 1) { vus[k].l[2] += dt * 0.35; if (vus[k].l[2] > 0.9) { vus[k].l = [...w.l]; vus[k].l[2] = 0.75; vus[k].m = [...w.m]; } continue; } vus[k].l = mele(vus[k].l, w.l, v); vus[k].m = mele(vus[k].m, w.m, v); }
        else if (vus[k]) { vus[k].l[2] += dt * 0.12; if (vus[k].l[2] > 1) vus[k] = null; }
      }
      const fine = (3.912 / C.vis) * lerp(1, 0.4, doux(5000, 16000, C.vis)), air = [fine, C.haze, 3.912 / 72000, T.alt]; vus.air = vus.air ? mele(vus.air, air, v) : air;
      vus.cir = lerp(vus.cir, T.haut ? T.haut.s : 0.95, v); if (T.haut) vus.cirZ = T.haut.z;
      for (const k of ['mouille', 'blanc']) vus[k] = lerp(vus[k], C[k], v); vus.noir = lerp(vus.noir, C.orage ? 1 : 0.45 * C.pluie, v); vus.villes = lerp(vus.villes, villeT ? 1 : 0, part(dt, 0.8));
      const sol = T.couches?.[0]?.l[0] ?? 1e5, sous = 1 - doux(sol - 50, sol + 250, z); // au-dessus de la base des nuages, il ne pleut plus
      vus.pluie = lerp(vus.pluie, C.pluie * sous, part(dt, 1)); vus.neige = lerp(vus.neige, C.neige * sous, part(dt, 1));
      // Où est l'avion par rapport aux nuages ?
      let dans = 0, direct = 1, couvre = 0;
      for (const k of ['a', 'b']) { const q = vus[k]; if (!q) continue;
        const X = pos.e + pos.der[0], Y = pos.n + pos.der[1]; dans = Math.max(dans, dense(X, Y, z, q.l, q.m));
        const S = ciel.soleil, zm = lerp(q.l[0], q.l[1], 0.3); if (z < zm) direct *= 1 - 0.97 * dense(X + (S[0] / Math.max(S[2], 0.16)) * (zm - z), Y + (S[1] / Math.max(S[2], 0.16)) * (zm - z), zm, q.l, q.m);
        const cv = T.couches?.[k === 'a' ? 0 : 1]?.c ?? 0; couvre = Math.max(couvre, Math.max(doux(0.55, 1, cv), C.orage ? 0.92 : 0) * (1 - doux(q.l[0], q.l[1], z)));
      }
      direct *= Math.exp(-(vus.air[0] * vus.air[1] * Math.exp(-Math.max(0, z - T.alt) / vus.air[1])) / Math.max(ciel.soleil[2], 0.2)); // le brouillard cache le soleil
      const u = part(dt, 0.35), h0 = Math.asin(clamp(ciel.soleil[2], -1, 1)) / RAD, h = h0 + Math.sqrt(Math.max(0, z)) * 0.022; // en altitude, le soleil se couche un peu plus tard
      ici.dans = lerp(ici.dans, dans, images ? u : 1); ici.direct = lerp(ici.direct, direct * (1 - dans), images ? u : 1); ici.couvre = lerp(ici.couvre, couvre, images ? part(dt, 0.8) : 1);
      ici.hauteur = h; ici.nuit = 1 - doux(-9, 1.5, h); ici.pluie = vus.pluie; ici.neige = vus.neige;
      // Orage : un éclair toutes les 6 à 16 secondes, doux, sans clignotement rapide
      eclairs.force = Math.max(0, eclairs.force - dt * 2.6 * (0.4 + eclairs.force));
      if (C.orage && vent && (eclairs.dans -= dt) < 0) { const a = Math.random() * 6.28, r = 1200 + Math.random() * 7000; Object.assign(eclairs, { dans: 6 + Math.random() * 10, force: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1, p: [pos.e + Math.cos(a) * r, pos.n + Math.sin(a) * r, 0] }); auTonnerre?.(r); }
      ici.eclair = eclairs.force;
      return ici;
    }

    // Réglages de cette image, puis le ciel. Les nuages sont calculés ici et posés plus tard, une fois le sol dessiné
    function dessineCiel(args, cam, carte) {
      if (!T.pret || !vus.air) return false;
      const c = couleurs(ici.hauteur), S = ciel.soleil, g = ici.couvre, L = c.sol, gris = (q, k) => { const l = q[0] * 0.3 + q[1] * 0.59 + q[2] * 0.11; return q.map((v) => lerp(v, l * k, g * 0.85)); };
      const O = cam.oeil, W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, r = (n, v) => { U[n].value = v; }, f = eclairs.force * (T.cible.orage ? 1 : 0), flash = (q, k) => q.map((v, i) => v + k * f * [0.8, 0.87, 1][i]);
      cam.monde = [pos.e + O[0], pos.n + O[1], pos.z + O[2]];
      r('mR', cam.R); r('mU', cam.U); r('mF', cam.F); r('mK', cam.k); r('mOeil', cam.monde); r('mPx', cam.px); r('mTaille', [W, H]); r('mPixel', (2 * cam.k[3]) / H); r('mDer', pos.der);
      r('mSoleil', S); r('mHautC', c.haut); r('mBasC', c.bas); r('mBrumeC', flash(gris(c.brume, 0.86 - 0.24 * vus.noir + 0.08 * vus.blanc), 0.24)); r('mLueurC', mele(c.lueur, U.mBrumeC.value, g * 0.92));
      r('mLum', flash(gris(L, 1).map((v) => v * lerp(1, 0.72 - 0.16 * vus.noir + 0.2 * vus.blanc, g)), 0.32)); r('mNuit', ici.nuit); r('mAir', vus.air);
      const vide = [0, 1, 9, 4000], rien = [0, 0, 0, 0]; r('mNa', vus.a?.l || vide); r('mMa', vus.a?.m || rien); r('mNb', vus.b?.l || vide); r('mMb', vus.b?.m || rien);
      r('mSolP', [0.42 * (1 - g) * doux(0, 9, ici.hauteur), vus.blanc, vus.mouille, vus.villes]);
      r('mPhareP', fois(O, -1)); r('mPhareD', cam.phare); r('mPhare', cam.phareK * Math.max(ici.nuit, 0.25 * g) * 1.1);
      villes(cam.monde);
      const cur = gl.getParameter(gl.FRAMEBUFFER_BINDING); prises();
      const prof = carte?._fboDepthTexture?.texture, P = args.projectionMatrix, proj = [P[10], P[14], prof ? 1 : 0]; cam.proj = proj; cam.prof = prof;
      if (vus.a || vus.b) nuages(c, cam, W, H); else avant = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, cur); gl.viewport(0, 0, W, H); base();
      const q = prog.ciel; gl.useProgram(q.p); communs(q); const jour = 1 - ici.nuit;
      met(q, 'mHauts', [vus.cirZ || 9000, vus.cir < 0.9 ? vus.cir : 0, lerp(0.09, 1, jour), 1]); met(q, 'mLune', ciel.lune); met(q, 'mLuneC', [1, 0.97, 0.9]); met(q, 'mDirect', jour > 0.02 ? 1 - 0.9 * g : 0);
      const zs = cam.monde[2] - T.alt; met(q, 'mCielT', [vus.air[0] * vus.air[1] * Math.exp(-Math.max(0, zs) / vus.air[1]) * lerp(1, 0.35, doux(200, 500, vus.air[1])) * (1 - doux(8000, 20000, T.cible.vis)), 0]);
      plein(q);
      for (const [, s] of sols) { gl.useProgram(s.p); communs(s); }
      gl.useProgram(null);
      return true;
    }
    function nuages(c, cam, W, H) {
      const k = mobile ? 3.4 : Math.max(3, W / (cam.dedans ? 640 : 760)), w = Math.max(64, Math.ceil(W / k)), h = Math.max(64, Math.ceil(H / k));
      if (!petit || petit.w !== w || petit.h !== h) { gl.activeTexture(gl.TEXTURE15); for (const q of petit?.L || []) { gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); }
        petit = { w, h, L: [0, 1].map(() => { const t = image(w, h, T.fin, T.fin === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, gl.LINEAR), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; }) }; avant = null; }
      tour ^= 1; const vers = petit.L[tour], de = petit.L[tour ^ 1], q = prog.nuages, m = cam.monde; hist = vers.t;
      gl.bindFramebuffer(gl.FRAMEBUFFER, vers.f); gl.viewport(0, 0, w, h); base(); gl.useProgram(q.p); communs(q);
      gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, cam.prof || blanc); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, de.t); met(q, 'mProj', cam.proj);
      const sombre = 1 - 0.42 * vus.noir, lune = Math.max(0, ciel.lune[2]) * ici.nuit; // sous la pluie, les nuages sont plus foncés
      met(q, 'mSolN', c.nSol.map((v, i) => v + lune * [0.085, 0.1, 0.14][i])); met(q, 'mHautN', c.nHaut); met(q, 'mBasN', fois(c.nBas, sombre)); met(q, 'mEclair', T.cible.orage ? eclairs.force * 0.8 : 0); met(q, 'mEclairP', eclairs.p);
      if (ici.nuit > 0.6 && ciel.lune[2] > 0.05) met(q, 'mSoleil', ciel.lune);
      images++; met(q, 'mGrain', [(images * 0.618034) % 1, mobile ? 16 : cam.dedans ? 19 : 24]);
      const saut = !avant || Math.hypot(m[0] - avant.m[0], m[1] - avant.m[1], m[2] - avant.m[2]) > 60 || avant.F[0] * cam.F[0] + avant.F[1] * cam.F[1] + avant.F[2] * cam.F[2] < 0.9;
      met(q, 'mGarde', saut ? 0 : eclairs.force > 0.05 ? 0.4 : lerp(0.9, 0.7, ici.dans));
      if (!saut) { met(q, 'hR', avant.R); met(q, 'hU', avant.U); met(q, 'hF', avant.F); met(q, 'hK', avant.k); met(q, 'hD', [m[0] + pos.der[0] - avant.m[0] - avant.d[0], m[1] + pos.der[1] - avant.m[1] - avant.d[1], m[2] - avant.m[2]]); }
      plein(q);
      avant = { R: [...cam.R], U: [...cam.U], F: [...cam.F], k: [...cam.k], m: [...m], d: [...pos.der] };
    }
    function poseNuages(cam) {
      if (!T.pret || !(vus.a || vus.b) || !hist) return;
      const q = prog.pose; base(); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.useProgram(q.p); communs(q); met(q, 'mProj', cam.proj); gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, cam.prof || blanc); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, hist);
      plein(q); gl.disable(gl.BLEND); gl.depthMask(true);
    }
    // axes : gauche, haut, avant de l'avion ; v : vitesse (m/s)
    let filet = 0, age = 0;
    function poseGouttes([l, u, f], v, dt) {
      if (!T.pret || ici.pluie < 0.03) return;
      const q = prog.gouttes, r = doux(15, 75, v); filet = (filet + dt * (0.05 + 5 * r)) % 4096; age = (age + dt) % 1000;
      base(); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.useProgram(q.p); communs(q);
      met(q, 'gX', fois(l, -1)); met(q, 'gY', u); met(q, 'gZ', f); met(q, 'gP', [0.35 + 0.6 * ici.pluie, filet, r, age]); plein(q); gl.disable(gl.BLEND); gl.depthMask(true);
    }

    // --- Lumières des villes, la nuit : 3 × 3 images de la NASA autour de l'avion ----
    function villes() {
      if ((ici.nuit < 0.05 && ciel.soleil[2] > 0.1) || pos.s == null) return; // demandées dès que le soleil est bas
      const n = 256, X = pos.x * n, Y = pos.y * n;
      if ((!ville || Math.abs(X - ville.x - 1.5) > 1 || Math.abs(Y - ville.y - 1.5) > 1) && !(ville?.charge)) {
        const x = Math.floor(X) - 1, y = clamp(Math.floor(Y) - 1, 0, n - 3), neuf = { x, y, charge: true, prete: ville?.prete || false, vx: ville?.vx, vy: ville?.vy }, can = Object.assign(document.createElement('canvas'), { width: 768, height: 768 }), d = can.getContext('2d'); ville = neuf;
        Promise.all(Array.from({ length: 9 }, (_, i) => new Promise((ok) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { d.drawImage(im, (i % 3) * 256, Math.floor(i / 3) * 256); ok(true); }; im.onerror = () => ok(false); im.src = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/8/${y + Math.floor(i / 3)}/${((x + (i % 3)) % n + n) % n}.png`; }))).then((L) => {
          neuf.charge = false; if (!gl || !L.some(Boolean)) return;
          neuf.image = can;
        });
      }
      if (ville?.image) { // envoyée à la carte graphique au début d'une image, jamais au milieu
        gl.activeTexture(gl.TEXTURE13); if (!villeT) villeT = image(1, 1, gl.RGBA8, gl.UNSIGNED_BYTE, gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D, villeT);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, ville.image);
        Object.assign(ville, { image: null, vx: ville.x, vy: ville.y, prete: true });
      }
      if (ville?.prete) { const e = U.mOeil.value[0] - pos.e, o = U.mOeil.value[1] - pos.n, k = (pos.s * n) / 3; U.mVilleP.value = [(X - ville.vx) / 3 + e * k, (Y - ville.vy) / 3 - o * k, k, k]; }
    }

    // --- Pour Three.js ----------------------------------------------------------
    const partages = () => ({ ...U, mBruit: { value: bruit3 }, mVille: { value: null } });
    // Matériau d'une piste : même lumière, même brume et mêmes phares que le sol autour. (Sans les lumières de villes)
    function habille(mat) {
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, partages());
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMeteo;').replace('#include <project_vertex>', '#include <project_vertex>\nvMeteo = (modelMatrix * vec4(transformed, 1.)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${REGLAGES} ${AIR} ${NUAGE} ${SOL.replace('q += mVilles(c, o, L) * mNuit * mSolP.w * terre;', ';')}\nvarying vec3 vMeteo;`).replace('#include <fog_fragment>', 'gl_FragColor.rgb = mSolAir(gl_FragColor.rgb, vMeteo + mPhareP);');
      };
      mat.customProgramCacheKey = () => 'meteo-sol'; mat.fog = false;
      return mat;
    }
    // Lumière de l'avion : soleil ou lune, ciel, reflets, et la brume quand il traverse un nuage
    const coulS = new THREE.Color(), blancN = new THREE.Color('#ffffff');
    function eclaire(view, distance) {
      const c = couleurs(ici.hauteur), n = ici.nuit, S = n > 0.75 ? (ciel.lune[2] > 0.1 ? ciel.lune : direction(40, 140)) : ciel.soleil, d = ici.direct, l = c.sol[0] * 0.3 + c.sol[1] * 0.59 + c.sol[2] * 0.11, m = Math.hypot(S[0], S[1]) || 1, z = Math.max(S[2], 0.12), k = Math.sqrt(1 - z * z) / m;
      view.sun.position.set(S[0] * k, S[1] * k, z).multiplyScalar(view.sunLoin || 60);
      if (n > 0.75) coulS.setRGB(0.62, 0.74, 1); else coulS.setRGB(...mele([1, 0.95, 0.86], c.lueur, 1 - doux(1, 14, ici.hauteur)), THREE.SRGBColorSpace);
      view.sun.color.copy(coulS); view.sun.intensity = (n > 0.75 ? 0.32 * doux(0.75, 1, n) : 2.4 * doux(-2.5, 5, ici.hauteur)) * lerp(0.06, 1, d); view.direct = d * (1 - n);
      view.hemi.color.setRGB(...mele([0.86, 0.92, 1], [0.9, 0.93, 0.96], ici.couvre)); view.hemi.intensity = 0.9 * lerp(0.16, 1, doux(0.1, 0.95, l)) * lerp(1, 1.25, ici.couvre * (1 - n)) + ici.eclair * 0.6;
      view.scene.environmentIntensity = 0.75 * lerp(0.07, 1, doux(0.1, 0.95, l)) * lerp(1, 0.8, ici.couvre);
      view.nuit = n; view.night = n > 0.5;
      const F = view.scene.fog ||= new THREE.FogExp2('#ffffff', 0), b = 0.013 * ici.dans + vus.air[0] * Math.exp(-Math.max(0, pos.z - T.alt) / vus.air[1]), t = b * distance;
      F.density = Math.sqrt(t) / Math.max(distance, 1); F.color.setRGB(...(ici.dans > 0.02 ? mele(U.mBrumeC.value, mele(c.nHaut, blancN.toArray(), 0.35 * (1 - n)), ici.dans) : U.mBrumeC.value), THREE.SRGBColorSpace);
    }
    // Pluie et neige autour de la caméra : des traits d'autant plus couchés que l'avion va vite
    function averse(scene) {
      const N = mobile ? 4000 : 10000, g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('alea', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { dep: { value: new THREE.Vector3() }, vr: { value: new THREE.Vector3() }, oeil: { value: new THREE.Vector3() }, p: { value: new THREE.Vector4() }, coul: { value: new THREE.Color() } },
        vertexShader: `attribute vec4 alea; uniform vec3 dep, vr, oeil; uniform vec4 p; varying vec2 q; varying float a;
          void main() { vec3 B = vec3(p.w); vec3 r = mod(alea.xyz * B - dep, B) - .5 * B; if (p.z > .5) r.xy += .5 * sin(vec2(dep.z * .9, dep.z * .7) + alea.w * 40.);
            vec4 A = viewMatrix * vec4(oeil + r, 1.), Z = viewMatrix * vec4(oeil + r + vr, 1.); float d = max(-A.z, .01), e = max(p.z > .5 ? .016 + .014 * alea.w : .0035, d * p.y * (p.z > .5 ? 1.5 : .75));
            vec3 v = Z.xyz - A.xyz; float l = length(v); vec3 c = normalize(cross(v / max(l, 1e-4), A.xyz)); if (p.z > .5) { v += normalize(v) * e * 2.; }
            q = position.xy; gl_Position = projectionMatrix * vec4(mix(A.xyz, A.xyz + v, position.y) + c * position.x * e, 1.);
            a = step(alea.w, p.x) * smoothstep(2.4, 4., d) * smoothstep(p.w * .5, p.w * .3, length(r)); if (a <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
        fragmentShader: `uniform vec4 p; uniform vec3 coul; varying vec2 q; varying float a; void main() { float b = p.z > .5 ? smoothstep(1., .3, length(vec2(q.x, q.y * 2. - 1.))) * .85 : (1. - abs(q.x)) * smoothstep(0., .25, q.y) * smoothstep(1., .75, q.y) * .5; gl_FragColor = vec4(coul, a * b); }` });
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 900; o.visible = false; scene.add(o);
      chute = { o, g, m, d: new THREE.Vector3() };
    }
    // vit : vitesse de la caméra (m/s, est, nord, haut) ; vent : est, nord
    function tombe(dt, oeil, vit, vent, pixel) {
      if (!chute) return; const neige = ici.neige > ici.pluie, k = Math.max(ici.neige, ici.pluie), { o, m, d } = chute; o.visible = k > 0.02; if (!o.visible) return;
      const rel = [vent.e - vit[0], vent.n - vit[1], -(neige ? 1.6 : 8.5) - vit[2]], B = neige ? 30 : 26, vite = Math.hypot(...rel);
      d.set(...['x', 'y', 'z'].map((q, i) => (d[q] - rel[i] * dt) % (B * 64))); m.uniforms.dep.value.copy(d); m.uniforms.vr.value.set(...rel).multiplyScalar(neige ? 0.006 : Math.min(0.034, 1.5 / vite)); m.uniforms.oeil.value.copy(oeil);
      m.uniforms.p.value.set(0.25 + 0.75 * k, pixel, neige ? 1 : 0, B); const l = U.mBrumeC.value, c = neige ? 1.25 : 1.05; m.uniforms.coul.value.setRGB(...l.map((v) => Math.min(1, v * c + 0.05 + 0.1 * ici.nuit)));
    }

    function jette() {
      if (gl) { for (const q of Object.values(prog)) gl.deleteProgram(q.p); for (const t of [bruit, villeT, blanc]) if (t) gl.deleteTexture(t); for (const q of petit?.L || []) { gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); } gl.deleteVertexArray(vao); }
      bruit3?.dispose(); chute?.g.dispose(); chute?.m.dispose(); gl = null; T.pret = false; sols = new Map();
    }
    return { installe, regle, avance, dessineCiel, poseNuages, poseGouttes, habille, partages, eclaire, averse, tombe, jette, ici, pret: () => T.pret, sols: () => sols.size, tonnerre: (f) => { auTonnerre = f; }, U, temps: () => T };
  }

  return { cree, lis, choisi, decris, GLSL: { REGLAGES, AIR, NUAGE, SOL, GRAIN, RAYON, FOND } };
})();
