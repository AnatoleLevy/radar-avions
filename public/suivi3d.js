// =====================================================================
//  Suivre un avion en 3D (bouton « Suivre cet avion » de la fiche)
//
//  Deux bibliothèques libres, gratuites et sans clé, téléchargées seulement au
//  premier clic :
//   - MapLibre GL JS (licence BSD) : la carte inclinée et le relief ;
//   - Three.js (licence MIT) : l'avion, lu dans un fichier glTF (dossier modeles/).
//
//  Comment ça marche :
//   1. Positions : on demande cet avion toutes les 3 secondes et on garde les
//      positions réellement reçues, chacune avec son heure exacte.
//   2. Mouvement : on rejoue ces positions avec quelques secondes de retard. Il y a
//      ainsi toujours un point d'arrivée connu : l'avion glisse de l'un à l'autre
//      au lieu de sauter.
//   3. Caméra : elle est placée par rapport à l'avion, puis la carte est réglée pour
//      être vue exactement du même endroit. Elle peut aussi être placée dans l'avion : au poste
//      de pilotage ou à un hublot (intérieurs dessinés par cabine.js).
//  Si la 3D est impossible (vieux navigateur, bibliothèques injoignables), le suivi
//  continue sur la carte normale.
//
//  Le simulateur de vol (simulateur.js) se sert de la même vue : il donne un « pilote », qui calcule
//  la position de l'avion à la place des étapes 1 et 2.
// =====================================================================
'use strict';

window.Suivi3D = (function () {
  const MAPLIBRE = 'https://unpkg.com/maplibre-gl@6.22.0/dist/';
  const MAPLIBRE_CSS_HASH = 'sha256-arEplsNTFLFLLV/bChUbxAwgqUo7jvAhKMjoIgLObPI=';
  // Relief : Mapterhorn (données publiques ouvertes, gratuit, sans clé). Les mers y sont à 0.
  const RELIEF_URL = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
  const RELIEF_PX = 512;
  const RELIEF_MAXZOOM = 12; // au-delà, seules certaines régions sont couvertes
  const RELIEF_COPY = 'relief <a href="https://mapterhorn.com/attribution">Mapterhorn</a>';

  const RAD = Math.PI / 180;
  const EARTH_M = 2 * Math.PI * 6371008.8; // tour de la Terre, même valeur que MapLibre
  const KT_MS = 0.514444;                  // nœuds -> mètres par seconde
  const LOAD_TIMEOUT_MS = 25000;           // au-delà, on garde le suivi sur la carte normale
  const LOST_S = 40;                       // sans nouvelle position depuis ce délai : signal perdu
  const FAR_JUMP_M = 4000;                 // l'avion réapparaît plus loin que ça : on repart de là

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const turn = (from, to) => ((((to - from) % 360) + 540) % 360) - 180; // plus court chemin entre deux caps
  const part = (dt, tau) => 1 - Math.exp(-dt / tau);                    // part du chemin à faire en dt secondes

  // La carte utilise la projection de Mercator : x et y vont de 0 à 1 sur le monde entier
  const mercX = (lon) => (lon + 180) / 360;
  const mercY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / Math.PI) / 2;
  const lonOf = (x) => x * 360 - 180;
  const latOf = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
  const perMetre = (lat) => 1 / (EARTH_M * Math.cos(lat * RAD)); // 1 mètre, en unités de carte, à cette latitude

  // ---------------------------------------------------------------------
  // Réglages de la vue, mémorisés dans le navigateur
  // ---------------------------------------------------------------------
  const opts = { k: 1, ground: 'satellite', relief: true, trainee: true };
  try { Object.assign(opts, JSON.parse(localStorage.getItem('radar-3d') || '{}')); } catch { /* réglages illisibles : valeurs par défaut */ }
  const saveOpts = () => localStorage.setItem('radar-3d', JSON.stringify(opts));

  // ---------------------------------------------------------------------
  // État
  // ---------------------------------------------------------------------
  let phase = 'off';   // 'off' | 'loading' (le suivi se fait sur la carte normale) | 'on'
  let session = 0;     // change à chaque ouverture et fermeture : les réponses en retard sont ignorées
  let hex = null;
  let pilote = null;   // simulateur de vol : calcule la position de l'avion à la place des données reçues
  let view = null;     // carte MapLibre + scène Three.js de la session
  let ui = null;       // éléments de la page
  let raf = 0;
  let lastTs = 0;

  // =====================================================================
  // Bibliothèques
  // =====================================================================
  // La carte seule (sert aussi au globe, globe.js)
  function loadMap() {
    if (!document.getElementById('maplibre-css')) {
      const link = document.createElement('link');
      Object.assign(link, { id: 'maplibre-css', rel: 'stylesheet', href: `${MAPLIBRE}maplibre-gl.css`, integrity: MAPLIBRE_CSS_HASH, crossOrigin: '' });
      document.head.append(link);
    }
    return import(`${MAPLIBRE}maplibre-gl.mjs`);
  }
  let libs = null;
  const { loadScript, loadPaint, loadCabin, loadModel, buildLights } = AVIONS3D; // avions3d.js : partagé avec le hangar
  const loadWake = () => window.TRAINEE || loadScript('trainee.js'); // traînée blanche des moteurs
  function loadLibs() {
    if (!libs) {
      libs = (async () => {
        const [maplibre, THREE, gltf] = await Promise.all([
          loadMap(), import('three'), import('three/addons/loaders/GLTFLoader.js'), loadPaint(), loadCabin(), loadWake(),
        ]);
        return { maplibre, THREE, GLTFLoader: gltf.GLTFLoader };
      })();
      libs.catch(() => { libs = null; }); // on réessaiera au prochain clic
    }
    return libs;
  }

  // Le navigateur sait-il afficher la 3D ?
  let canDo = null;
  function supported() {
    if (canDo == null) {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        canDo = Boolean(gl) && HTMLScriptElement.supports('importmap');
        if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch { canDo = false; }
    }
    return canDo;
  }

  // =====================================================================
  // Positions reçues
  // =====================================================================
  const POLL_MS = () => (IS_LOCAL ? 3000 : 5000); // en ligne, plusieurs visiteurs se partagent les sources
  let S = [];             // positions reçues, de la plus ancienne à la plus récente
  let T = 0;              // instant rejoué (heure de la source, en millisecondes)
  let transit = 0;        // plus petit délai constaté entre une position et son arrivée ici
  let lag = 0;            // retard volontaire de la lecture
  let arrivals = [];      // derniers délais et besoins de retard
  let err = null;         // petit écart à effacer en douceur après une correction
  let pollTimer = null;
  let polling = false;
  let okAt = 0;           // dernière réponse correcte
  let misses = 0;         // réponses correctes sans nouvelle position
  let lost = false;
  let outage = false;

  // Écart (en pieds) entre l'altitude affichée, mesurée par la pression de l'air comme sur
  // tous les radars, et la vraie hauteur au-dessus de la mer. Près du sol, le calage de
  // l'altimètre choisi par le pilote (QNH) donne la bonne hauteur ; plus haut, c'est le GPS.
  function altOffset(ac) {
    if (!isNum(ac.alt_baro)) return 0;
    const gps = isNum(ac.alt_geom) ? ac.alt_geom - ac.alt_baro : 0;
    const set = isNum(ac.nav_qnh) && Math.abs(ac.nav_qnh - 1013.25) > 0.4 ? ac.nav_qnh : weatherQnh(ac);
    if (set == null) return gps;
    return lerp(gps, 27.3 * (set - 1013.25), clamp((12000 - ac.alt_baro) / 6000, 0, 1));
  }
  // Avion bas qui ne transmet pas son calage : pression du bulletin météo d'un aéroport proche
  // (les mêmes bulletins que dans les fiches d'aéroport)
  function weatherQnh(ac) {
    if (!(ac.alt_baro < 12000) || !isNum(ac.lat)) return null;
    const near = airportList.map((a) => [(a[5] - ac.lat) ** 2 + ((a[6] - ac.lon) * Math.cos(ac.lat * RAD)) ** 2, a])
      .filter(([d]) => d < 0.8).sort((a, b) => a[0] - b[0]).slice(0, 3); // moins de 100 km environ
    for (const [, a] of near) {
      const w = metarClient.get(a[0]);
      if (!w || Date.now() - w.at > 1800000) { loadMetar(a); return null; } // demandé maintenant, utilisé à la prochaine position
      if (w.loading) return null;
      if (w.metar && isNum(w.metar.altim) && w.metar.altim > 850) return w.metar.altim;
    }
    return null;
  }

  function sampleOf(ac, t) {
    const ground = isGround(ac);
    const prev = S[S.length - 1];
    let x = mercX(ac.lon);
    if (prev) x += Math.round(prev.x - x); // passage de la ligne de changement de date
    return {
      t, x, y: mercY(ac.lat), lat: ac.lat, ground,
      alt: altFt(ac) ?? (prev ? prev.alt : 0), off: ground ? (prev ? prev.off : 0) : altOffset(ac),
      gs: isNum(ac.gs) ? ac.gs : null, hdg: headingOf(ac), roll: isNum(ac.roll) ? ac.roll : null,
      vs: ground ? 0 : isNum(ac.baro_rate) ? ac.baro_rate : isNum(ac.geom_rate) ? ac.geom_rate : 0,
    };
  }

  function addSample(s, arrivedAt) {
    const prev = S[S.length - 1];
    if (prev && s.t < prev.t + 250) return false; // même position que la dernière fois
    const wait = arrivedAt - s.t;
    const cut = prev && s.t - prev.t > 30000; // longue coupure : elle ne compte pas dans le rythme habituel
    if (cut) { arrivals = []; lag = 0; }
    arrivals.push({ wait, need: prev && !cut ? arrivedAt - prev.t : 0 });
    if (arrivals.length > 10) arrivals.shift();
    transit = Math.min(...arrivals.map((a) => a.wait));
    // Retard de lecture : juste assez pour que la position suivante soit déjà là quand on en a besoin
    const want = clamp(Math.max(POLL_MS(), ...arrivals.map((a) => a.need - transit)) + 400, 3000, 14000);
    lag = !lag || want > lag ? want : lerp(lag, want, 0.2);

    if (prev) {
      const gap = Math.hypot(s.x - prev.x, s.y - prev.y) / perMetre(s.lat);
      const speed = Math.max(prev.gs || 0, s.gs || 0, 60) * KT_MS;
      const strange = gap > FAR_JUMP_M && gap > ((s.t - prev.t) / 1000) * speed * 1.6 + 1000; // incohérente avec la précédente
      if (strange || s.t - prev.t > 90000) { S = []; jump(); } // ou trop long trou : on repart de la nouvelle position
    }
    const before = S.length && T ? poseAt(T) : null;
    S.push(s);
    if (S.length > 60) S.shift();
    if (before) {
      // La trajectoire vient de se préciser : on garde l'avion où il est à l'écran et on efface l'écart en douceur
      const after = poseAt(T);
      err.x += before.x - after.x; err.y += before.y - after.y; err.alt += before.alt - after.alt;
      if (Math.hypot(err.x, err.y) / perMetre(s.lat) > FAR_JUMP_M) jump(); // page restée longtemps en arrière-plan
    } else {
      T = arrivedAt - transit - lag;
      pose = null;
    }
    return true;
  }

  async function poll() {
    clearTimeout(pollTimer);
    if (phase === 'off' || pilote || polling || document.hidden) return;
    const my = session;
    const startedAt = Date.now();
    polling = true;
    let next = POLL_MS();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      let d;
      try {
        const res = await fetch(`${API}/api/aircraft/hex?hex=${encodeURIComponent(hex)}`, { cache: 'no-store', signal: ctrl.signal });
        d = await res.json();
      } finally { clearTimeout(timer); }
      if (my !== session) return;
      if (!d.ok) throw new Error('sources');
      onData(d);
      if (lost) next = 10000; // avion perdu : on continue de le chercher, moins souvent
    } catch {
      if (my !== session) return;
      onFail();
      next = 5000;
    } finally {
      polling = false;
      if (phase !== 'off') pollTimer = setTimeout(poll, my === session ? Math.max(1200, next - (Date.now() - startedAt)) : 0);
    }
  }

  function onData(d) {
    const now = Date.now();
    okAt = now;
    if (outage) { outage = false; showMessage(); }
    const ac = (d.aircraft || []).find((a) => a.hex && a.hex.toLowerCase() === hex);
    let added = false;
    if (ac && isNum(ac.lat) && isNum(ac.lon) && !(ac.seen_pos > 60)) {
      const clock = Math.abs(d.now - d.fetchedAt) < 15000 ? d.now : d.fetchedAt; // heure de la source, si elle est crédible
      added = addSample(sampleOf(ac, clock - (ac.seen_pos || 0) * 1000), now);
    }
    ingestFollowed(hex, d, added); // fiche, trace et carte normale à jour
    if (phase === 'on') updateName();
    const age = S.length ? (now - transit - S[S.length - 1].t) / 1000 : (now - openedAt) / 1000;
    misses = added ? 0 : misses + 1;
    if (added && lost) setLost(false);
    else if (!added && !lost && misses >= 3 && age > LOST_S) setLost(true);
    else if (lost) setLost(true); // la durée affichée avance
  }

  function onFail() {
    if (Date.now() - okAt > 15000 && !outage) { outage = true; showMessage(); }
    followedSourceDown(); // pastille de la barre du haut
  }

  function setLost(v) {
    if (v && !lost && pose && S.length) {
      // L'avion avait été prolongé tout droit : il revient doucement à sa dernière position reçue
      const z = S[S.length - 1];
      err = { x: pose.x - z.x, y: pose.y - z.y, alt: pose.alt - z.alt };
      T = z.t;
    }
    lost = v;
    const p = planes.get(hex);
    if (p) p.lost = v;
    if (v && selectedHex === hex) renderLive();
    showMessage(v ? null : 'found');
  }

  // =====================================================================
  // Hauteur du sol, en mètres au-dessus de la mer : lue dans les mêmes tuiles d'altitude que
  // le relief, mais disponible même sous l'avion (hors de l'image) ou quand le relief est coupé
  // =====================================================================
  const DEM_Z = 9;
  const DEM_FIN = 12; // simulateur : la hauteur la plus précise, pour rouler et se poser
  const demTiles = new Map(); // "zoom/x/y" -> image des hauteurs (null pendant le chargement ou en cas d'échec)
  let demLoaded = 0;
  const SEA = 'mer'; // tuile absente (404) : pleine mer, hauteur 0
  // Hauteur au point k d'une tuile. 0 tout rond : la mer ; sous le niveau de la mer (Pays-Bas) : presque 0
  const demAt = (tile, k) => { const i = k * 4, h = tile[i] * 256 + tile[i + 1] + tile[i + 2] / 256 - 32768; return h < 0 ? 0.01 : h; };
  // Mémoire pleine : on oublie la tuile la plus éloignée, jamais celle où l'avion vole
  function farthestDem(x, y) {
    let far = null, max = -1;
    for (const key of demTiles.keys()) { const [z, tx, ty] = key.split('/'), n = 2 ** z, d = Math.hypot((+tx + 0.5) / n - x, (+ty + 0.5) / n - y); if (d > max) { max = d; far = key; } }
    return far;
  }
  function groundAt(x, y, zoom = DEM_Z) {
    const n = 1 << zoom;
    const px = (((x % 1) + 1) % 1) * n, py = clamp(y, 0, 0.999999) * n;
    const tx = Math.floor(px), ty = Math.floor(py), key = `${zoom}/${tx}/${ty}`;
    const tile = demTiles.get(key);
    if (tile === undefined) {
      demTiles.set(key, null);
      if (demTiles.size > 40) demTiles.delete(farthestDem(x, y));
      loadDem(key);
    }
    if (!tile) return null;
    if (tile === SEA) return 0;
    const u = (px - tx) * RELIEF_PX, v = (py - ty) * RELIEF_PX;
    if (zoom === DEM_Z) return demAt(tile, Math.floor(v) * RELIEF_PX + Math.floor(u));
    // Hauteur précise : moyenne des quatre points voisins, pour un sol sans marches
    const i = clamp(Math.floor(u - 0.5), 0, RELIEF_PX - 2), j = clamp(Math.floor(v - 0.5), 0, RELIEF_PX - 2), a = clamp(u - 0.5 - i, 0, 1), b = clamp(v - 0.5 - j, 0, 1), k = j * RELIEF_PX + i;
    return lerp(lerp(demAt(tile, k), demAt(tile, k + 1), a), lerp(demAt(tile, k + RELIEF_PX), demAt(tile, k + RELIEF_PX + 1), a), b);
  }
  async function loadDem(key) {
    let out = SEA;
    try {
      const [z, x, y] = key.split('/');
      const res = await fetch(RELIEF_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      if (res.status !== 404) {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const img = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const c = Object.assign(document.createElement('canvas'), { width: RELIEF_PX, height: RELIEF_PX }).getContext('2d', { willReadFrequently: true });
        c.drawImage(img, 0, 0, RELIEF_PX, RELIEF_PX);
        out = c.getImageData(0, 0, RELIEF_PX, RELIEF_PX).data;
        img.close();
      }
      demTiles.set(key, out);
      demLoaded++;
    } catch { setTimeout(() => demTiles.delete(key), 20000); } // on réessaiera plus tard
  }

  // Hauteur à dessiner pour une altitude réelle. Avec le relief : l'altitude elle-même. Sans relief,
  // la carte est plate, au niveau de la mer : près du sol, on retire la hauteur du terrain, sinon un
  // avion posé à Madrid (600 m) flotterait au-dessus de la piste.
  function drawnHeight(real, ground) {
    if (opts.relief || ground == null) return real;
    return real - ground * clamp(1 - (real - ground - 1500) / 3000, 0, 1);
  }

  // =====================================================================
  // Mouvement : position à n'importe quel instant, entre deux positions reçues
  // =====================================================================
  let pose = null; // ce qui est affiché maintenant

  // Vitesse au point i, en unités de carte par seconde
  function velocity(i) {
    const a = S[i];
    if (a.gs != null && !a.ground) {
      const v = a.gs * KT_MS * perMetre(a.lat);
      return [v * Math.sin(a.hdg * RAD), -v * Math.cos(a.hdg * RAD)];
    }
    const b = S[Math.max(0, i - 1)], c = S[Math.min(S.length - 1, i + 1)];
    const dt = (c.t - b.t) / 1000;
    return dt > 0 ? [(c.x - b.x) / dt, (c.y - b.y) / dt] : [0, 0];
  }

  function poseAt(t) {
    let i = S.length - 1;
    const z = S[i];
    if (t >= z.t || i === 0) {
      // Pas encore de position suivante : on prolonge tout droit, de moins en moins (14 s au plus)
      const d = (t - z.t) / 1000;
      const e = d <= 8 ? Math.max(d, -20) : 8 + 6 * (1 - Math.exp(-(d - 8) / 6));
      const v = velocity(i);
      const moving = z.ground ? 0 : 1;
      return { ...z, x: z.x + v[0] * e, y: z.y + v[1] * e, alt: Math.max(0, z.alt + (Math.abs(z.vs) > 100 ? (z.vs / 60) * e : 0) * moving), air: moving, guess: d > 1.5 };
    }
    while (i > 1 && S[i - 1].t > t) i--;
    const a = S[i - 1], b = S[i];
    const dt = (b.t - a.t) / 1000;
    const u = clamp((t - a.t) / (b.t - a.t), 0, 1);
    // Courbe qui passe par les deux points avec la bonne vitesse et la bonne direction à chacun
    const cx = b.x - a.x, cy = b.y - a.y, len = Math.hypot(cx, cy);
    const tangent = (v) => {
      const l = Math.hypot(v[0], v[1]) * dt;
      const f = l > 2 * len ? (2 * len) / l : 1; // garde-fou : la courbe ne fait jamais de boucle
      return [v[0] * dt * f, v[1] * dt * f];
    };
    const m0 = tangent(velocity(i - 1)), m1 = tangent(velocity(i));
    const u2 = u * u, u3 = u2 * u;
    const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
    return {
      x: h0 * a.x + h1 * m0[0] + h2 * b.x + h3 * m1[0],
      y: h0 * a.y + h1 * m0[1] + h2 * b.y + h3 * m1[1],
      alt: a.ground !== b.ground ? (b.ground ? a.alt : b.alt) : lerp(a.alt, b.alt, u), // posé ou décollage : « air » fait la transition
      off: lerp(a.off, b.off, u),
      gs: a.gs == null || b.gs == null ? b.gs ?? a.gs : lerp(a.gs, b.gs, u),
      hdg: a.hdg + turn(a.hdg, b.hdg) * u,
      vs: lerp(a.vs, b.vs, u),
      roll: a.roll == null || b.roll == null ? b.roll ?? a.roll : lerp(a.roll, b.roll, u),
      air: lerp(a.ground ? 0 : 1, b.ground ? 0 : 1, u * u * (3 - 2 * u)), // 0 = au sol, 1 = en vol, en douceur
      ground: u < 0.5 ? a.ground : b.ground,
      guess: false,
    };
  }

  // L'écart est trop grand pour être effacé en douceur : l'avion passe directement à sa nouvelle position
  function jump() {
    pose = null;
    err = { x: 0, y: 0, alt: 0 };
    if (view) view.jumped = true;
  }

  // Fait avancer l'horloge de lecture, puis calcule ce qu'il faut afficher.
  // real : temps vraiment écoulé (s) ; dt : le même, limité pour que les mouvements restent doux
  function advance(dt, real) {
    if (lost) {
      T = S[S.length - 1].t; // signal perdu : on reste sur la dernière position reçue
    } else {
      T += real * 1000; // au rythme réel, même si l'appareil affiche peu d'images
      const late = Date.now() - transit - lag - T;
      if (Math.abs(late) > 12000) { T += late; jump(); } // signal retrouvé après une coupure
      else T += real * 1000 * clamp(late / 6000, -0.12, 0.2); // on se recale sans que cela se voie
    }
    const q = poseAt(T);
    const fade = Math.exp(-dt / 1.6);
    err.x *= fade; err.y *= fade; err.alt *= fade;
    const x = q.x + err.x, y = q.y + err.y;
    const hold = lost || (q.ground && !(q.gs > 1));
    if (!pose) {
      pose = { x, y, alt: q.alt, off: q.off, hdg: q.hdg, vs: q.vs, gs: q.gs, roll: 0, spin: 0, air: q.air, pitch: 0 };
    }
    const before = pose.hdg;
    Object.assign(pose, { x, y, lat: latOf(y), lon: lonOf(x), ground: q.ground, air: q.air, guess: q.guess && !lost });
    pose.alt += (q.alt + err.alt - pose.alt) * part(dt, 0.6);
    pose.off += (q.off - pose.off) * part(dt, 4);
    pose.gs = q.gs == null ? null : pose.gs == null ? q.gs : pose.gs + (q.gs - pose.gs) * part(dt, 0.6);
    pose.vs += (q.vs - pose.vs) * part(dt, 1);
    pose.hdg += turn(pose.hdg, q.hdg) * part(dt, 0.5);
    // Inclinaison en virage : transmise par l'avion (« roll »), sinon déduite de sa vitesse de virage
    const rate = dt > 0 ? turn(before, pose.hdg) / dt : 0; // degrés par seconde
    pose.rate = (pose.rate || 0) + (rate - (pose.rate || 0)) * part(dt, 0.8);
    const bank = q.roll != null ? q.roll : Math.atan(((pose.gs || 0) * KT_MS * pose.rate * RAD) / 9.81) / RAD;
    pose.roll += ((hold ? 0 : clamp(bank, -60, 60)) * pose.air - pose.roll) * part(dt, 0.7);
  }

  // =====================================================================
  // Caméra
  // =====================================================================
  const SIDES = { arriere: 0, gauche: 90, droite: -90, avant: 180 }; // direction du regard par rapport au cap
  // Vue de départ, pour lire le nom de la compagnie (0 = derrière, 90 = côté gauche) : de trois quarts arrière,
  // ou de trois quarts avant quand l'avion laisse une traînée blanche, pour la voir partir au loin
  const opening = () => (pilote ? 0 : wakeSeen() ? 150 : 60);
  const cam = { az: 0, azTo: 0, angle: 14, angleTo: 14, dist: 0, distTo: 0, hdg: 0, lift: 0 };
  let sizeM = 38; // plus grande dimension de l'avion suivi
  // Vue de près d'un moteur : k passe de 0 (on regarde l'avion) à 1 (on regarde le moteur) ; x, y, z : écart en mètres
  const focus = { on: false, k: 0, x: 0, y: 0, z: 0 };

  // Le zoom va de 0 (loin) à 1 (tout près), de façon régulière pour l'œil
  const distRange = () => [focus.on ? view.engine.r * 3 : sizeM * 1.1, 250000];
  const zoomToDist = (z) => { const [a, b] = distRange(); return b * Math.pow(a / b, z); };
  const distToZoom = (d) => { const [a, b] = distRange(); return Math.log(d / b) / Math.log(a / b); };
  // Distance de départ : l'avion occupe environ 40 % de la place libre (plus sur un écran étroit)
  function startDist() {
    const fov = 36.87 * RAD, w = box.total - box.left, h = box.full - box.top - box.bottom;
    const share = w < 600 ? 0.7 : 0.4;
    return (sizeM / (2 * Math.tan(fov / 2) * share)) * (box.full / Math.min(w, h * 1.6));
  }

  // Place libre à l'écran : la fiche couvre la gauche (ordinateur), les valeurs le haut, les boutons le bas
  let box = { left: 0, top: 0, bottom: 0, full: 800, total: 1200 };
  const pad = { left: 0, top: 0, bottom: 0 }; // rejoint « box » en douceur
  function measure() {
    const r = ui.root.getBoundingClientRect(), phone = innerWidth <= 760;
    if (pilote) { box = { left: 0, top: 0, bottom: 0, full: r.height || innerHeight, total: r.width || innerWidth }; return; }
    const left = !phone && !els.panel.hidden ? Math.round(els.panel.getBoundingClientRect().right) : 0;
    const top = ui.hud.getBoundingClientRect().bottom - r.top;
    const foot = ui.foot.getBoundingClientRect(), ctl = ui.ctl.getBoundingClientRect();
    const low = !ui.ctl.hidden && ctl.bottom <= foot.top + 1 ? ctl : foot; // écran étroit : les réglages sont au-dessus des boutons
    box = { left, top: Math.round(top), bottom: Math.round(r.bottom - low.top), full: r.height || innerHeight, total: r.width || innerWidth };
  }

  // Avion : tourné selon son cap, incliné selon sa montée et ses virages. Axes : gauche, haut, avant.
  function planeAxes(THREE) {
    if (pilote) return pilote.axes().map((a) => new THREE.Vector3(...a));
    const ch = Math.cos(pose.hdg * RAD), sh = Math.sin(pose.hdg * RAD);
    const slope = Math.atan2((pose.vs * FT_TO_M / 60) * opts.k, Math.max(25, (pose.gs || 0) * KT_MS)) * pose.air;
    const th = clamp(slope, -28 * RAD, 28 * RAD), ro = pose.roll * RAD;
    const fwd = new THREE.Vector3(sh * Math.cos(th), ch * Math.cos(th), Math.sin(th));
    const up1 = new THREE.Vector3(-sh * Math.sin(th), -ch * Math.sin(th), Math.cos(th));
    const left0 = new THREE.Vector3(-ch, sh, 0);
    const left = left0.clone().multiplyScalar(Math.cos(ro)).addScaledVector(up1, Math.sin(ro));
    const up = up1.multiplyScalar(Math.cos(ro)).addScaledVector(left0, -Math.sin(ro));
    return [left, up, fwd];
  }
  // Vue de près : de trois quarts avant, le moteur occupe environ un tiers de la hauteur libre
  function lookAtEngine(on) {
    if (!view?.engine) return;
    focus.on = on;
    const deep = view.engine.kind === 'soufflante' && view.engine.z < 0; // réacteur à l'arrière : entrée d'air profonde, on regarde plus en face
    cam.azTo = on ? (view.engine.flat ? 130 : deep ? 167 : 152) : opening();
    cam.angleTo = on && view.engine.flat ? 24 : on ? 6 : 14;
    const narrow = clamp(600 / (box.total - box.left), 1, 1.7); // écran étroit : un peu plus de recul
    cam.distTo = on ? Math.max(view.engine.r * (view.engine.flat ? 4.5 : 9), 3.5) * narrow : startDist();
    syncControls();
  }

  // Hauteur de l'avion à l'écran (mètres au-dessus du niveau de la mer, exagération comprise)
  function placeHeight(dt) {
    if (pilote) return; // le simulateur calcule lui-même la hauteur
    const { m } = view, k = opts.k;
    const dem = groundAt(pose.x, pose.y);
    const real = (pose.alt + pose.off) * FT_TO_M;
    pose.height = dem == null ? null : Math.max(0, real - dem) * pose.air; // hauteur au-dessus du sol (m)
    let here = 0; // hauteur du sol dessiné sous l'avion
    if (opts.relief) {
      here = (m.getTerrain() && m.queryTerrainElevation([pose.lon, pose.lat])) || 0;
      if (dem != null && Math.abs(here - dem * k) > 60 * k) here = dem * k; // relief pas encore chargé ici
    }
    pose.floor = pose.floor == null ? here : pose.floor + (here - pose.floor) * part(dt, 0.4);
    pose.z = Math.max(lerp(pose.floor + view.legs, drawnHeight(real, dem) * k, pose.air), pose.floor + view.legs);
  }

  // MapLibre coupe le sol au loin à une distance qui change avec l'inclinaison de la caméra (4 km parfois) : en virage, l'horizon
  // disparaissait puis revenait d'un coup. Au simulateur, cette distance ne dépend que de la hauteur de l'avion, et change doucement.
  // (réglage interne de MapLibre 6.22 ; s'il disparaît un jour, on garde simplement sa limite habituelle)
  function voisLoin(m, zoom, s, h) {
    const v = m._camera?._state?.view;
    if (!pilote || !v || !('nearFarZOverride' in v)) return;
    const loin = clamp(24000 + Math.max(0, h - 200) * 22, 24000, 80000);
    v.nearFarZOverride = { nearZ: ui.map.clientHeight / 50, farZ: loin * 512 * 2 ** zoom * s };
  }

  function moveCamera(dt) {
    cam.az += turn(cam.az, cam.azTo) * part(dt, 0.35);
    cam.angle += (cam.angleTo - cam.angle) * part(dt, 0.25);
    cam.dist *= Math.pow(cam.distTo / cam.dist, part(dt, 0.25));
    cam.hdg += turn(cam.hdg, pose.hdg) * part(dt, 1.1); // la caméra suit les virages avec un peu de souplesse
    const { m } = view;
    placeHeight(dt);

    // Point regardé : le centre de l'avion, ou un moteur
    focus.k += ((focus.on ? 1 : 0) - focus.k) * part(dt, 0.3);
    if (focus.k < 0.001) focus.k = 0;
    if (view.engine) {
      const [l, u, f] = planeAxes(view.THREE), e = view.engine;
      for (const d of ['x', 'y', 'z']) focus[d] = focus.k * (l[d] * e.x + u[d] * e.y + f[d] * e.z);
    }

    // Angle du regard : jamais de caméra sous une montagne
    const bearing = cam.hdg + cam.az;
    let tilt = (90 - cam.angle) * RAD;
    const s0 = perMetre(pose.lat);
    const px = pose.x + focus.x * s0, py = pose.y - focus.y * s0, pz = pose.z + focus.z;
    const back = cam.dist * Math.sin(tilt);
    const camLon = lonOf(px - back * Math.sin(bearing * RAD) * s0), camLat = latOf(py + back * Math.cos(bearing * RAD) * s0);
    const under = m.getTerrain() ? m.queryTerrainElevation([camLon, camLat]) || 0 : 0;
    const need = clamp((under + Math.max(focus.on ? 0.6 : 3, cam.dist * 0.04) - pz) / cam.dist, -1, 0.98); // sinus de l'angle minimal
    const lift = Math.max(0, Math.asin(need) - cam.angle * RAD);
    cam.lift += (lift - cam.lift) * part(dt, lift > cam.lift ? 0.15 : 0.8);
    tilt = clamp(tilt - cam.lift, 4 * RAD, 86.5 * RAD);

    // La carte MapLibre se règle par le point visé au niveau de la mer : on le calcule pour que
    // son œil tombe exactement sur notre caméra
    const b = bearing * RAD;
    const h = pz + cam.dist * Math.cos(tilt);
    let s = s0, lat = pose.lat, x = px, y = py;
    for (let i = 0; i < 3; i++) {
      x = px + pz * Math.tan(tilt) * Math.sin(b) * s;
      y = clamp(py - pz * Math.tan(tilt) * Math.cos(b) * s, 0.0005, 0.9995);
      lat = latOf(y);
      s = perMetre(lat);
    }
    const eye = (0.5 * ui.map.clientHeight) / Math.tan((m.getVerticalFieldOfView() * RAD) / 2); // distance de l'œil, en pixels
    const zoom = Math.log2(eye / ((h / Math.cos(tilt)) * s * 512));
    Object.assign(view, { tilt, bearing: b, s, eye });
    for (const k of ['left', 'top', 'bottom']) pad[k] += (box[k] - pad[k]) * part(dt, 0.2);
    voisLoin(m, zoom, s, h - under);
    m.jumpTo({ center: [lonOf(x), lat], zoom, bearing, pitch: tilt / RAD, roll: 0, elevation: 0, padding: { ...pad, right: 0 } });
  }

  // =====================================================================
  // Vues depuis l'avion : poste de pilotage et siège près d'un hublot (cockpit.js et cabine.js)
  // =====================================================================
  const FOV_OUT = 36.87; // champ de vision de la vue extérieure, en degrés
  // yaw : regard vers la gauche (+) ou la droite (−) par rapport au nez ; pitch : vers le haut ; fov : champ de vision
  const look = { mode: 'dehors', side: 1, yaw: 0, yawTo: 0, pitch: 0, pitchTo: 0, fov: 60, fovTo: 60, base: 60 };
  const inside = () => look.mode !== 'dehors';
  const placed = () => (inside() || view.libre) && view.in; // caméra donnée par sa position et son regard : dedans, ou caméra du simulateur (passage, tour, dérive)

  async function buildPost() {
    const my = session, { THREE, L3, seats } = view, gltf = await AVIONS3D.loadPost(L3, seats);
    if (my !== session) return;
    const scene = new THREE.Scene(), camera = new THREE.Camera(), room = AVIONS3D.buildRoom(THREE, gltf, view);
    camera.matrixAutoUpdate = false;
    Object.assign(room, { scene, camera });
    scene.add(room.groupe);
    (view.rooms ||= {}).cockpit = room;
  }
  function roomFor(mode) {
    view.rooms ||= {};
    if (mode === 'hublot' && !view.rooms.hublot) {
      const { pos, opts: o } = view.seats.hublot, room = CABINE.construit(view.THREE, o);
      room.pos = pos;
      view.plane.add(room.groupe);
      view.rooms.hublot = room;
    }
    return view.rooms[mode];
  }
  // Écran étroit : champ plus large en hauteur, pour garder assez de vue sur les côtés
  const baseFov = (room) => { const r = (box.total - box.left) / box.full; return r >= 1.1 ? room.champ : Math.min(84, room.champ * lerp(1.32, 1, clamp((r - 0.45) / 0.65, 0, 1))); };
  function lookHome() {
    glance = 0;
    const { regard } = roomFor(look.mode);
    look.yawTo = regard[0] * (look.mode === 'hublot' ? look.side : 1); look.pitchTo = regard[1]; look.fovTo = look.base;
  }
  // Coup d'œil aux commandes du poste, l'une après l'autre, puis retour devant (bouton du simulateur)
  let glance = 0;
  function lookAtControls() {
    const L = look.mode === 'cockpit' ? roomFor('cockpit').regards : [];
    glance = (glance + 1) % (L.length + 1);
    if (!glance) lookHome(); else { const [, yaw, pitch, zoom, ecran] = L[glance - 1]; Object.assign(look, ecran ? versRadar() : { yawTo: yaw, pitchTo: pitch, fovTo: look.base / zoom }); }
    syncControls();
  }
  const nextLook = () => { const L = (look.mode === 'cockpit' && view.rooms?.cockpit?.regards) || []; return L.length ? L[glance]?.[0] || 'Devant' : ''; };
  function lookBy(dyaw, dpitch) {
    const { bornes } = roomFor(look.mode), mid = look.mode === 'hublot' ? 90 * look.side : 0;
    // Au hublot, on tourne la tête moins loin vers l'arrière : son propre siège cacherait tout
    const [avant, , , arriere = avant] = bornes, [de, a] = mid < 0 ? [arriere, avant] : [avant, arriere];
    look.yawTo = clamp(look.yawTo + dyaw, mid - de, mid + a);
    look.pitchTo = clamp(look.pitchTo + dpitch, bornes[1], bornes[2]);
  }
  const fovRange = () => [look.base * 1.25, look.base * 0.3]; // du plus large au plus serré
  const fovBy = (f) => { const [a, b] = fovRange(); look.fovTo = clamp(look.fovTo * f, b, a); };

  // Changement de vue, caché par un bref fondu : la caméra ne traverse pas l'avion
  let cutTimer = null, cuts = 0, postJob = null;
  function setMode(mode, side = 1) {
    if (mode === look.mode && side === look.side) return;
    if (mode !== 'dehors' && (!view.seats || (mode === 'hublot' && !view.seats.hublot))) return;
    const my = session, cut = ++cuts, still = () => my === session && phase === 'on' && cut === cuts;
    clearTimeout(cutTimer);
    ui.cut.textContent = '';
    ui.cut.classList.add('on');
    const ready = mode === 'cockpit' && !view.rooms?.cockpit ? (postJob ||= buildPost().finally(() => { postJob = null; })) : null;
    if (ready) setTimeout(() => { if (still() && !view.rooms?.cockpit && !ui.cut.textContent) ui.cut.textContent = 'Préparation du cockpit…'; }, 500);
    cutTimer = setTimeout(async () => {
      try { await ready; } catch (e) {
        console.warn('Cockpit impossible :', e);
        if (!still()) return;
        ui.cut.textContent = 'Le cockpit n\'a pas pu être chargé. Réessaie dans un instant.';
        cutTimer = setTimeout(() => ui.cut.classList.remove('on'), 2400);
        return;
      }
      if (!still()) return;
      enterMode(mode, side);
      cutTimer = setTimeout(() => ui.cut.classList.remove('on'), 220);
    }, 190);
  }
  function enterMode(mode, side) {
    if (mode !== 'dehors') {
      try { roomFor(mode); } catch (e) { console.warn('Intérieur impossible :', e); view.seats = null; syncControls(); return; }
    }
    Object.assign(look, { mode, side });
    if (focus.on) { lookAtEngine(false); Object.assign(cam, { az: cam.azTo, angle: cam.angleTo, dist: cam.distTo }); } // on quitte le gros plan du moteur
    focus.k = 0;
    const cabin = view.rooms?.hublot;
    if (cabin) { cabin.groupe.visible = mode === 'hublot'; cabin.groupe.scale.x = side; cabin.groupe.position.set(cabin.pos[0] * side, cabin.pos[1], cabin.pos[2]); }
    view.root.visible = !(mode === 'cockpit' && view.rooms.cockpit.own);
    for (const o of view.rooms?.cockpit?.hidden || []) o.visible = mode !== 'cockpit';
    view.trail.visible = !inside() && !pilote;
    view.marks.visible = !inside();
    ui.root.classList.toggle('v3d-in', inside());
    if (inside()) {
      look.base = baseFov(roomFor(mode));
      lookHome();
      Object.assign(look, { yaw: look.yawTo, pitch: look.pitchTo, fov: look.fovTo });
    } else {
      view.m.setVerticalFieldOfView(FOV_OUT);
      cam.hdg = pose.hdg; cam.lift = 0;
    }
    if (mode === 'cockpit') demandeAutour();
    syncControls();
    measure();
    pilote?.vue?.(mode);
  }

  // =====================================================================
  // Radar du cockpit : les avions autour, à leur vraie place
  // =====================================================================
  // La carte est en pause pendant le suivi : quand on est assis au cockpit, on demande donc les avions du coin de temps en temps.
  // Entre deux réponses, chacun avance tout droit à sa vitesse. Dans le simulateur, ce sont ceux de trafic.js
  const PORTEES = [10, 20, 40]; // milles marins
  const radar = { nm: 40, fixe: false, at: 0, recu: 0, avions: [], minuterie: 0 };
  async function demandeAutour() {
    clearTimeout(radar.minuterie);
    if (phase !== 'on' || pilote || look.mode !== 'cockpit') return;
    const my = session;
    if (!document.hidden && !lost && pose) {
      try {
        const res = await fetch(`${API}/api/aircraft?lat=${pose.lat.toFixed(2)}&lon=${(((pose.lon % 360) + 540) % 360 - 180).toFixed(2)}&dist=${PORTEES[2] + 2}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }), d = await res.json();
        if (my !== session) return;
        if (d.ok) {
          const clock = Math.abs(d.now - d.fetchedAt) < 15000 ? d.now : d.fetchedAt;
          radar.recu = Date.now();
          radar.avions = (d.aircraft || []).filter((a) => a.hex && a.hex.toLowerCase() !== hex && isNum(a.lat) && isNum(a.lon) && !(a.seen_pos > 30) && !isGround(a) && altFt(a) != null).map((a) => ({
            t: clock - (a.seen_pos || 0) * 1000, x: mercX(a.lon), y: mercY(a.lat), alt: altFt(a), nom: callsignOf(a) || a.r || '',
            v: isNum(a.gs) ? a.gs * KT_MS : 0, cap: a.track ?? headingOf(a) ?? 0, vs: a.baro_rate ?? a.geom_rate ?? 0,
          }));
        }
      } catch { /* on réessaie plus tard ; sans réponse récente, le radar n'affiche rien */ }
    }
    if (my !== session) return;
    clearTimeout(radar.minuterie);
    radar.minuterie = setTimeout(demandeAutour, IS_LOCAL ? 8000 : 12000);
  }
  // Écarts avec notre avion : e et n en mètres (est, nord), dh en pieds. Comme en vrai, seulement à moins de 9 900 pieds au-dessus ou au-dessous
  function voisins() {
    let L = null;
    if (pilote) L = pilote.voisins?.() || null;
    else if (Date.now() - radar.recu < 45000 && !lost) {
      const M = perMetre(pose.lat), moi = pose.ground ? (groundAt(pose.x, pose.y) || 0) / FT_TO_M : pose.alt; // au sol, l'avion ne transmet pas sa hauteur : celle du terrain
      L = radar.avions.filter((a) => Math.abs(T - a.t) < 60000).map((a) => {
        const s = (T - a.t) / 1000, c = a.cap * RAD, dx = a.x - pose.x;
        return { nom: a.nom, e: (dx - Math.round(dx)) / M + Math.sin(c) * a.v * s, n: (pose.y - a.y) / M + Math.cos(c) * a.v * s, dh: a.alt + (a.vs * s) / 60 - moi, vs: a.vs, cap: a.cap };
      });
    }
    L &&= L.filter((a) => Math.abs(a.dh) < 9900);
    if (L && !radar.fixe && Date.now() - radar.at > 4000) { // portée automatique : la plus petite qui montre au moins trois avions
      const c = pose.hdg * RAD, i = radar.at ? PORTEES.indexOf(radar.nm) : 0;
      const j = PORTEES.findIndex((p, k) => L.filter((a) => Math.hypot(a.e, a.n) < p * 1852 && a.e * Math.sin(c) + a.n * Math.cos(c) > -0.2 * p * 1852).length >= (k < i ? 6 : 3));
      radar.nm = PORTEES[j] || PORTEES[2]; radar.at = Date.now();
    }
    return L;
  }
  // Le radar en gros plan : il remplit la place libre de l'image. Simulateur sur un écran tactile : les boutons restent affichés, on le remonte au-dessus
  function versRadar() {
    const v = look.mode === 'cockpit' && view.rooms?.cockpit?.radar;
    if (!v) return null;
    const cache = pilote?.cache?.() || [0, 0], H = box.full, h = (H - box.top - box.bottom - cache[0] - cache[1]) / H, l = (box.total - box.left) / H;
    const fovTo = Math.max(look.base * 0.2, v[4][0] / (0.92 * h), v[4][1] / (0.88 * l));
    return { yawTo: v[1], pitchTo: v[2] - Math.atan(((cache[1] - cache[0]) / H) * Math.tan((fovTo * RAD) / 2)) / RAD, fovTo };
  }
  const devantRadar = () => { const v = versRadar(); return Boolean(v) && Math.abs(look.yawTo - v.yawTo) < 4 && Math.abs(look.pitchTo - v.pitchTo) < 4 && look.fovTo < v.fovTo * 1.6; };
  function lookAtRadar() {
    const v = versRadar();
    if (!v || devantRadar()) lookHome(); else { Object.assign(look, v); glance = view.rooms.cockpit.regards.length; }
    syncControls(); pilote?.vue?.();
  }
  // Doigt ou souris sur l'écran du radar
  function surRadar(e) {
    const room = look.mode === 'cockpit' && view?.rooms?.cockpit;
    if (!room || !room.vu) return false;
    const r = ui.map.getBoundingClientRect(), p = (z) => new view.THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, z).unproject(room.camera), o = p(-1);
    return room.surRadar(o, p(1).sub(o).normalize());
  }
  function toucheRadar() { // une fois pour le voir de près, puis pour changer sa portée
    const t = performance.now();
    if (!devantRadar()) { lookAtRadar(); radar.pres = t; return; }
    if (t - (radar.pres || 0) < 450) return; // double clic
    radar.fixe = true; radar.nm = PORTEES[(PORTEES.indexOf(radar.nm) + 1) % PORTEES.length];
  }

  // Ce que les écrans du cockpit affichent : seulement des valeurs transmises ou calculées à partir d'elles
  let dataAt = 0, dataSlow = {};
  function cockpitData(ts) {
    if (ts - dataAt > 900) {
      dataAt = ts;
      const M = perMetre(pose.lat), rel = (x, y) => [(x - pose.x) / M, (pose.y - y) / M], far = 42 * 1852;
      const path = [...view.past, ...view.live].map((q) => rel(q.mx, q.my)).filter(([e, n]) => Math.hypot(e, n) < far * 1.3);
      const step = Math.ceil(path.length / 160) || 1, dLat = far / 111000, dLon = dLat / Math.max(0.1, Math.cos(pose.lat * RAD)), ports = [];
      for (const a of airportList) {
        if (Math.abs(a[5] - pose.lat) > dLat || Math.abs(a[6] - pose.lon) > dLon) continue;
        const [e, n] = rel(mercX(a[6]), mercY(a[5]));
        if (Math.hypot(e, n) < far) ports.push([a[0], e, n]);
      }
      const p = planes.get(hex);
      dataSlow = { trace: path.filter((_, i) => i % step === 0), aeroports: ports.sort((a, b) => Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2])).slice(0, 14),
        nom: ui.name.textContent, type: p && SHAPES.typeTrusted(p.ac) ? p.ac.t : '', immat: p && callsignOf(p.ac) ? p.ac.r : '', ...pilote?.fiche };
    }
    const level = pose.ground || Math.abs(pose.vs) < 100;
    const slope = Math.atan2(pose.vs * FT_TO_M / 60, Math.max(25, (pose.gs || 0) * KT_MS)) / RAD * pose.air;
    return { ...dataSlow, voisins, portee: radar.nm, pluie: pilote?.pluie?.(), roulis: pose.roll, assiette: pilote ? pilote.assiette() : clamp(slope, -28, 28), cap: ((pose.hdg % 360) + 360) % 360, alt: pose.ground ? 0 : Math.max(0, pose.alt), vitesse: (pilote ? pose.vi : pose.gs) || 0, vs: level ? 0 : pose.vs, sol: pose.ground, virage: pose.rate || 0, lat: pose.lat, lon: pose.lon, train: view.gearOut, arrete: view.power < 0.01, cmd: pilote?.commandes?.(view.rooms?.cockpit?.poste),
      altTxt: pose.ground ? 'Au sol' : vAlt(Math.round(pose.alt))[0], vitTxt: vSpeed(pilote ? pose.vi : pose.gs)[0], vsTxt: pose.ground ? '—' : vVRate(level ? 0 : Math.round(pose.vs / 10) * 10)[0] };
  }

  function moveInside(dt) {
    look.yaw += (look.yawTo - look.yaw) * part(dt, 0.12);
    look.pitch += (look.pitchTo - look.pitch) * part(dt, 0.12);
    look.fov += (look.fovTo - look.fov) * part(dt, 0.14);
    const { m, THREE } = view, room = roomFor(look.mode);
    placeHeight(dt);
    for (const k of ['left', 'top', 'bottom']) pad[k] += (box[k] - pad[k]) * part(dt, 0.2);
    m.setVerticalFieldOfView(look.fov);
    view.libre = null;

    // Œil et direction du regard : fixés à l'avion, ils s'inclinent avec lui
    const [l, u, f] = planeAxes(THREE), side = look.mode === 'hublot' ? look.side : 1;
    const at = (x, y, z) => new THREE.Vector3().addScaledVector(l, x).addScaledVector(u, y).addScaledVector(f, z);
    const eyeAt = at((room.pos[0] + room.oeil[0]) * side, room.pos[1] + room.oeil[1], room.pos[2] + room.oeil[2]);
    if (pilote) { const t = pilote.tete(); eyeAt.add(at(t[0], t[1], t[2])); } // la tête bouge avec les accélérations
    // Barre du haut ou réglages ouverts en bas : on vise plus haut ou plus bas pour rester au milieu de la place libre
    // (décaler l'image de la carte ferait disparaître le sol au loin)
    const eye = (0.5 * ui.map.clientHeight) / Math.tan((look.fov * RAD) / 2);
    const ya = look.yaw * RAD, pi = look.pitch * RAD + Math.atan((pad.top - pad.bottom) / 2 / eye);
    const fwd = at(Math.sin(ya) * Math.cos(pi), Math.sin(pi), Math.cos(ya) * Math.cos(pi)).normalize();
    const up = at(-Math.sin(ya) * Math.sin(pi), Math.cos(pi), -Math.cos(ya) * Math.sin(pi)).normalize();
    aimMap(eyeAt, fwd, up, eye, pose.floor);
  }
  // Simulateur : caméra posée au bord de la piste, sur une tour ou en haut de la dérive. Positions en mètres autour de l'avion
  function moveFree(dt, c) {
    const { m, THREE } = view, V = (q) => new THREE.Vector3(...q), pos = V(c.pos), fwd = V(c.fwd).normalize();
    placeHeight(dt);
    for (const k of ['left', 'top', 'bottom']) pad[k] = box[k];
    m.setVerticalFieldOfView(c.fov);
    const up = V(c.up).addScaledVector(fwd, -fwd.dot(V(c.up))).normalize();
    view.libre = c;
    if (c.suite) focus.x = focus.y = focus.z = 0;
    aimMap(pos, fwd, up, (0.5 * ui.map.clientHeight) / Math.tan((c.fov * RAD) / 2), c.sol ?? pose.floor);
  }
  // Simulateur : la caméra suit la trajectoire de l'avion. Elle monte, plonge et passe un looping avec lui, puis se remet d'aplomb
  function moveChase(dt) {
    const { m, THREE } = view, V = (q) => new THREE.Vector3(...q), sens = V(pilote.sens()), c = cam.suite;
    if (!c || !view.libre?.suite) cam.suite = { d: sens.clone(), u: new THREE.Vector3(0, 0, 1), dv: new THREE.Vector3(), uv: new THREE.Vector3(), haut: 0 };
    const { d, u, dv, uv } = cam.suite;
    cam.az += turn(cam.az, cam.azTo) * part(dt, 0.35);
    cam.angle += (cam.angleTo - cam.angle) * part(dt, 0.25);
    cam.dist *= Math.pow(cam.distTo / cam.dist, part(dt, 0.25));
    cam.hdg = pilote.vers();
    placeHeight(dt);
    // La caméra a du poids : elle se met à tourner en douceur, puis s'arrête en douceur, comme tenue par un ressort sans rebond (retard : 2 / vif seconde)
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, ressort = (q, vq, but, vif, calme = vif) => { for (let i = 0; i < n; i++) { vq.addScaledVector(but, vif * vif * h).addScaledVector(q, -vif * vif * h).multiplyScalar(1 / (1 + 2 * calme * h)); q.addScaledVector(vq, h); } q.normalize(); vq.addScaledVector(q, -vq.dot(q)); };
    ressort(d, dv, sens, 5.2);
    const [, dessus] = planeAxes(THREE), w = new THREE.Vector3(0, 0, 1).addScaledVector(dessus, (cam.penche = lerp(cam.penche ?? 0.16, pilote.penche?.() ?? 0.16, part(dt, 0.5)))); w.addScaledVector(d, -w.dot(d));
    u.addScaledVector(d, -u.dot(d)).normalize(); const l = w.length(), vif = l > 0.03 ? 3.8 * Math.min(1, l * l) : 0;
    ressort(u, uv, vif ? w.divideScalar(l) : u, vif, Math.max(vif, 2.6));
    // Point regardé : l'avion, ou un de ses moteurs. La caméra a un peu de retard quand l'avion accélère, freine ou tourne
    focus.k += ((focus.on ? 1 : 0) - focus.k) * part(dt, 0.3); if (focus.k < 0.001) focus.k = 0;
    const q = pilote.recule(); let e = [0, 0, 0];
    if (view.engine && focus.k) { const [a, b, f] = planeAxes(THREE), g = view.engine; e = ['x', 'y', 'z'].map((k) => focus.k * (a[k] * g.x + b[k] * g.y + f[k] * g.z)); }
    const vise = new THREE.Vector3(e[0] + q[0], e[1] + q[1], e[2] + q[2]), fov = pilote.champ(), [leve, plus, loin, biais = 0] = pilote.degage?.() || [0, 0, 1], D = (loin * cam.dist * Math.tan((FOV_OUT * RAD) / 2)) / Math.tan((fov * RAD) / 2);
    const az = (cam.az + biais) * RAD, an = (cam.angle + plus) * RAD, look0 = d.clone().multiplyScalar(Math.cos(az)).addScaledVector(new THREE.Vector3().crossVectors(d, u), Math.sin(az));
    const pos = vise.clone().addScaledVector(look0, -D * Math.cos(an)).addScaledVector(u, D * Math.sin(an));
    // Jamais sous le sol ni dans une montagne
    const s0 = perMetre(pose.lat), under = m.getTerrain() ? m.queryTerrainElevation([lonOf(pose.x + pos.x * s0), latOf(pose.y - pos.y * s0)]) || 0 : 0;
    const need = Math.max(0, under + Math.max(focus.on ? 0.6 : 2.5, D * 0.04) - pose.z - pos.z), cs = cam.suite;
    cs.haut += (need - cs.haut) * part(dt, need > cs.haut ? 0.12 : 0.8); pos.z += Math.max(cs.haut, need * 0.98);
    vise.addScaledVector(u, D * leve); // l'avion plus bas dans l'image : le centre reste libre pour le viseur d'un duel
    const vers = vise.sub(pos).normalize(), v2 = u.clone().addScaledVector(vers, -u.dot(vers));
    moveFree(0, { suite: true, pos: pos.toArray(), fwd: vers.toArray(), up: v2.length() > 0.05 ? v2.normalize().toArray() : d.toArray(), fov, sol: under });
  }
  function aimMap(eyeAt, fwd, up, eye, floor) {
    const { m, THREE } = view, right = new THREE.Vector3().crossVectors(fwd, up);
    // Même regard pour la carte : direction, angle et penché (roulis)
    const b = Math.atan2(fwd.x, fwd.y), pitch = Math.acos(clamp(-fwd.z, -1, 1));
    const flat = new THREE.Vector3(Math.cos(b), -Math.sin(b), 0), flatUp = new THREE.Vector3().crossVectors(flat, fwd);
    const roll = Math.atan2(-right.dot(flatUp), right.dot(flat));
    // La carte se règle par un point visé : on en prend un sur la ligne du regard
    const s0 = perMetre(pose.lat), ex = pose.x + eyeAt.x * s0, ey = pose.y - eyeAt.y * s0, ez = pose.z + eyeAt.z;
    const d = clamp((ez - floor) * 1.2, 30, 15000);
    let s = s0, x = ex, y = ey;
    for (let i = 0; i < 3; i++) { x = ex + fwd.x * d * s; y = clamp(ey - fwd.y * d * s, 0.0005, 0.9995); s = perMetre(latOf(y)); }
    Object.assign(view, { tilt: pitch, bearing: b, s, eye, in: { pos: eyeAt, right, up, fwd } });
    voisLoin(m, Math.log2(eye / (d * s * 512)), s, pose.height || 0);
    m.jumpTo({ center: [lonOf(x), latOf(y)], zoom: Math.log2(eye / (d * s * 512)), bearing: b / RAD, pitch: pitch / RAD, roll: roll / RAD, elevation: ez + fwd.z * d, padding: { left: pad.left, right: 0, top: 0, bottom: 0 } });
  }

  // =====================================================================
  // Scène : l'avion, dessiné par Three.js dans la même image que la carte.
  // Repère en mètres, centré sur l'avion : x vers l'est, y vers le nord, z vers le haut.
  // =====================================================================
  // Un modèle par silhouette du site, et des variantes plus ressemblantes selon le type exact :
  // [silhouette du site, modèle 3D, types concernés]
  const VARIANTS = [
    ['quad4', 'cargo4', /^(C17|C5M|IL76|B46\d|RJ\w\w)$/],
    ['jumbo4', 'cargo4', /^(A124|A225|AN22)$/],
    ['tri', 'rearjet', /^(B72\d|TU54)$/],
    ['turboprop4', 'turboprop', /^(C160|ATL2|E2C|E2D)$/],
    ['turboprop', 'light', /^(C208|PC6T)$/],
    ['turboprop', 'bimoteur', /^(A748|ATP|SF34|SB20|JS\d\d|B190|B350|BE\w\w|E1[12]0|SW[2-4]|P180|PA\d\d|C404|F406|C414|C421|C340|C310|DA[46]2)$/],
    ['light', 'legerbas', /^(P28\w?|P32\w?|P46\w?|PA2[458]|PA3\d|PA46|SR2\d|S22T|DR\d\d|DA[24]0|DV20|BE\d\d|M20\w?|TB[1-3]\d|TBM\d|RV\d|PC12|AA5|AT3|WT9|R200|R300|EV97|G115|COL4|CRUZ|SPIT|YK52|CAP\d|EXTR|T28|A210)$/],
    ['fighter', 'delta', /^(EUFI|RFAL|M2000|MIR[24]|GRIF|J39|SB39)$/],
    ['fighter', 'fighter2', /^(F15|F18\w?|FA18|F22|F35|F14|SU[23]\d|MG\d\d)$/],
  ];
  // Avions de ligne : un modèle 3D aux vraies mesures pour chaque version
  const EXACT = new Map(Object.entries({
    a319: 'A318 A319', narrow: 'A320', a321: 'A321', a19n: 'A19N', a20n: 'A20N C919', a21n: 'A21N', a220: 'BCS3', a221: 'BCS1',
    b733: 'B732 B733 B734 B735', b737: 'B736 B737', b738: 'B738 P8 E737', b739: 'B739', b37m: 'B37M', b38m: 'B38M', b39m: 'B39M B3XM',
    b752: 'B752 B753 T204', b763: 'B762 B763 B764 K46 KC46 E767', b772: 'B772', b77l: 'B77L', b777: 'B773 B77W B779 B778', b788: 'B788', b789: 'B789', b78x: 'B78X',
    b747: 'B741 B742 B743 B744 B74D B74R B74S', b748: 'B748', jumbo4: 'A388', tri: 'MD11 DC10', md80: 'MD81 MD82 MD83 MD87 MD88 MD90 B712 DC91 DC93 DC95',
    wide: 'A306 A30B A310 A333', a332: 'A332', a339: 'A338 A339', quad4: 'A342 A343', a346: 'A345 A346', a350: 'A359', a35k: 'A35K',
    e170: 'E170 E75S E75L', e190: 'E190 E195 E290 SU95 AJ27', e295: 'E295', rearjet: 'CRJ7 CRJ9 CRJX F70 F100', crj2: 'CRJ1 CRJ2', e145: 'E135 E145 E45X',
    kc135: 'K35R K35E K35T R135 C135', e3: 'E3TF E3CF', b707: 'E6 B703 B707 E8', a400: 'A400', p3: 'P3 L188', cargo4: 'C17 C5M', b146: 'B461 B462 B463 RJ70 RJ85 RJ1H', turboprop4: 'C130 C30J',
    h60: 'H60 S70', nh90: 'NH90 AS32 PUMA SA33 EH10 H53 H53S MI8 MI17 EC25 S92', h47: 'H47 CH47', h64: 'H64 TIGR', v22: 'V22', drone: 'Q4 Q9 HRON BTB2',
    typhoon: 'EUFI', f35: 'F35', f22: 'F22', delta: 'RFAL GRIF J39 SB39', mirage2000: 'MIR2 M2000 MIR4', fighter: 'F16', a10: 'A10', f15: 'F15 F14 SU27 SU30 SU35 MG29', fighter2: 'F18 F18H F18S FA18', t38: 'T38 F5', alphajet: 'ALPH AJET', jetecole: 'HAWK T45 M346 M345 L39 L159 K8 MB339 TOR TORN',
    light: 'C150 C152 C162 C170 C172 C72R C175 C177 C77R C180 C182 C82R C82S C82T C185 C205 C206 T206 C207 C210 T210 P210 GLST PA18 PA22 J3',
    pa28: 'P28A P28B P28R P28T P28U P28S PA28 PA32 P32R P32T AA1 AA5 DR40 DR30 R200 R300 BE23 BE24 BE19 TOBA TB20 TB10 TB9 TAMP TRIN G115 PA38 PIAT', legerbas: 'SR20 SR22 S22T COL3 COL4 LNC4 EVOT', be36: 'BE33 BE35 BE36 BT36 M20P M20T M20J PA24 PA46 P46T G36 T34P',
    da40: 'DA40 DV20 DA20 AQUI AT3 DA50 SIRA PISI', da42: 'DA42 DA62', bipiston: 'BE55 BE58 BE60 BE76 BE95 C303 C310 C320 C335 C336 C337 C340 C402 C404 C414 C421 PA23 PA27 PA30 PA31 PA34 PA39 AEST P68 AC50 AC56', pa44: 'PA44',
    tbm: 'TBM7 TBM8 TBM9 TBM KODI EPIC E1000', pc12: 'PC12', c208: 'C208 PC6T PC6P K100 DHC2 DHC3 GA8', twinotter: 'DHC6 BN2P BN2T D228 L410 C212 M28 Y12', bimoteur: 'BE10 BE20 BE30 B350 BE9L BE9T BE99 B190 C425 C441 PAY1 PAY2 PAY3 PAY4 P180 SW2 SW3 SW4 E110 E121 AC90 MU2 JS31 JS32 JS41',
    citation: 'C25A C25B C25C C25M C510 C525 C526 BE40 MU30 PRM1 EA50', c56x: 'C500 C501 C550 C551 C55B C560 C56X S550 C680 SBR1 WW24', h25b: 'H25A H25B H25C ASTR G100 G150', phenom: 'E50P E55P HDJT PC24 SF50', lj35: 'LJ23 LJ24 LJ25 LJ28 LJ35', learjet: 'LJ31 LJ40 LJ45 LJ55 LJ60 LJ70 LJ75',
    bizjet: 'C650 C68A C700 C750 CL30 CL35 E545 E550 G200 G280 GALX', gulfstream: 'GLF2 GLF3 GLF4 GLF5 GA4C GA5C GA6C', global: 'GLEX GL5T GL6T', g7500: 'GL7T GL8T', g650: 'GLF6', g700: 'GA7C', g800: 'GA8C', cl60: 'CL60 CL64', falcon3: 'F900 FA50 FA7X FA8X', falcon2: 'F2TH FA10 FA20 FA5X FA6X',
    heli: 'EC20 EC35 EC30 GAZL G2CA', h145: 'EC45', ec145: 'BK17 B105 B429 EXPL', dauphin: 'AS65 EC55 H160 EC65', ecureuil: 'AS50 AS55 ALO2 ALO3 LAMA SA34', b407: 'B06 B06T B407 B427 B505 A119 H500 MD52 MD60', r44: 'R22 R44 R66 EN28 EN48 S300 B47G H269',
    a139: 'A139 A169 A189 A109 S76 EC75 B412 B212 B222 B230 UH1 H1 LYNX WILD',
    turboprop: 'AT72 AT73 AT75 AT76', at45: 'AT43 AT44 AT45 AT46', dh8d: 'DH8A DH8B DH8C DH8D',
  }).flatMap(([nom, types]) => types.split(' ').map((t) => [t, nom])));
  // Le simulateur ne sait pas faire voler ces modèles : hélicoptères, planeurs, drones
  const SANS_PILOTE = /^(heli|h145|ec145|dauphin|ecureuil|b407|r44|a139|nh90|h60|h47|h64|v22|glider|drone|vehicle)$/;
  function modelFor(p) {
    const t = SHAPES.typeTrusted(p.ac) ? String(p.ac.t || '').toUpperCase() : '';
    // Même code pour deux hélicoptères : les EC145 de la Sécurité civile (jusqu'à F-ZBQL ; ensuite ce sont des H145), de la
    // Gendarmerie et de l'armée américaine (UH-72A) n'ont pas le rotor de queue caréné du H145
    if (t === 'EC45' && /^(F-?(ZBP|ZBQ[A-L]|MJB)|[01]\d-?72\d{3})/i.test(p.ac.r || '')) return 'ec145';
    if (EXACT.has(t)) return EXACT.get(t);
    const v = t && VARIANTS.find(([shape, , re]) => shape === p.shape && re.test(t));
    return v ? v[1] : SHAPES.all.includes(p.shape) ? p.shape : 'narrow';
  }

  function buildScene(THREE) {
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    camera.matrixAutoUpdate = false;
    const sky = new THREE.HemisphereLight('#dcebff', '#8d8674', 0.9);
    sky.position.set(0, 0, 1);
    const sun = new THREE.DirectionalLight('#fff2dc', 2.4);
    sun.position.set(-0.45, -0.35, 0.85);
    scene.add(sky, sun, sun.target);
    const plane = new THREE.Group();
    plane.matrixAutoUpdate = false;
    scene.add(plane);
    const marks = new THREE.Group(); // trait vertical et cercle : où se trouve l'avion au-dessus du sol
    scene.add(marks);
    return { scene, camera, plane, sun, marks, hemi: sky };
  }

  // Lumière : le vrai soleil, à cette heure et à cet endroit (formules simplifiées, à 1° près).
  // Très bas ou couché, il est remonté : l'avion doit rester bien visible.
  function placeSun() {
    if (view.meteo?.pret()) return; // au simulateur, la météo (meteo3d.js) règle elle-même la lumière
    const d = Date.now() / 86400000 - 10957.5; // jours depuis le 1er janvier 2000 à midi
    const g = (357.529 + 0.98560028 * d) * RAD;
    const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tiltE = 23.439 * RAD;
    const dec = Math.asin(Math.sin(tiltE) * Math.sin(l)), ra = Math.atan2(Math.cos(tiltE) * Math.sin(l), Math.cos(l));
    const H = (280.46061837 + 360.98564736629 * d + pose.lon) * RAD - ra, la = pose.lat * RAD;
    const x = -Math.cos(dec) * Math.sin(H), y = Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(H);
    const z = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H); // sinus de la hauteur du soleil
    if (z > -0.05) view.sun.position.set(x, y, Math.max(z, 0.4)).normalize();
    else view.sun.position.set(-0.42, -0.33, 0.85);
    view.sun.position.multiplyScalar(sizeM * 1.5); // à distance de l'avion : nécessaire pour calculer son ombre
    view.sun.color.set(z > 0.35 || z < -0.05 ? '#fff2dc' : '#ffe0b4'); // plus chaude quand il est bas
  }

  // Reflets : un ciel clair au-dessus, un sol brun en dessous
  function skyReflection(THREE, renderer) {
    const geo = new THREE.SphereGeometry(10, 24, 24);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const stops = [[-1, '#4b463c'], [-0.08, '#8d8675'], [0.02, '#f3f6fa'], [0.35, '#a9c8ea'], [1, '#5f95d2']];
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getZ(i) / 10;
      let j = 1;
      while (j < stops.length - 1 && h > stops[j][0]) j++;
      const u = clamp((h - stops[j - 1][0]) / (stops[j][0] - stops[j - 1][0]), 0, 1);
      c.set(stops[j - 1][1]).lerp(new THREE.Color(stops[j][1]), u).toArray(col, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const dome = new THREE.Scene();
    dome.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const gen = new THREE.PMREMGenerator(renderer);
    const { texture } = gen.fromScene(dome, 0.02);
    gen.dispose();
    geo.dispose();
    return texture;
  }

  // Ruban coloré d'épaisseur constante à l'écran. Points : { x, y, z } en mètres, couleur, pale.
  function makeRibbon(THREE, width) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { px: { value: 0.001 }, width: { value: width } },
      vertexShader: `
        attribute vec3 before, after; attribute vec4 tint; attribute float side;
        uniform float px, width; varying vec4 vTint; varying float vSide;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vec3 d = (modelViewMatrix * vec4(after, 1.0)).xyz - (modelViewMatrix * vec4(before, 1.0)).xyz;
          vec3 n = cross(d, p.xyz);
          p.xyz += normalize(n + vec3(1e-9)) * side * width * px * max(-p.z, 0.01);
          vTint = tint; vSide = side;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying vec4 vTint; varying float vSide;
        void main() {
          float a = vTint.a * (1.0 - smoothstep(0.55, 1.0, abs(vSide)));
          if (a < 0.01) discard;
          gl_FragColor = vec4(vTint.rgb, a);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    mesh.frustumCulled = false;
    mesh.setPoints = (pts) => {
      const n = pts.length, P = new Float32Array(n * 6), B = new Float32Array(n * 6), A = new Float32Array(n * 6), C = new Float32Array(n * 8), S2 = new Float32Array(n * 2);
      const idx = [];
      pts.forEach((p, i) => {
        const b = pts[Math.max(0, i - 1)], a = pts[Math.min(n - 1, i + 1)];
        for (let k = 0; k < 2; k++) {
          const j = i * 2 + k;
          P.set([p.x, p.y, p.z], j * 3); B.set([b.x, b.y, b.z], j * 3); A.set([a.x, a.y, a.z], j * 3);
          C.set([p.c.r, p.c.g, p.c.b, p.a], j * 4); S2[j] = k ? 1 : -1;
        }
        if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('before', new THREE.BufferAttribute(B, 3));
      g.setAttribute('after', new THREE.BufferAttribute(A, 3)); g.setAttribute('tint', new THREE.BufferAttribute(C, 4)); g.setAttribute('side', new THREE.BufferAttribute(S2, 1));
      g.setIndex(idx);
      mesh.geometry.dispose();
      mesh.geometry = g;
    };
    return mesh;
  }

  // ---------------------------------------------------------------------
  // Trajet en 3D : ce que le site a enregistré avant l'ouverture de la vue (« past »), puis le
  // chemin réellement parcouru à l'écran (« live »). Couleur selon l'altitude, comme sur la carte.
  // ---------------------------------------------------------------------
  function trailPoint(x, y, real, ft, ground, dashed) {
    const c = new view.THREE.Color(dashed ? '#9aa0a6' : altColor(ft, ground));
    return { mx: x, my: y, real, c, a: dashed ? 0.35 : 0.9, ground };
  }
  function buildPast() {
    const p = planes.get(hex);
    if (!p || !S.length) return;
    const first = S[0];
    const off = altOffset(p.ac), altNow = Math.max(1000, altFt(p.ac) || 0);
    const pts = [];
    let prev = null;
    for (const t of p.history.trail) {
      if (t[4] * 1000 > Math.min(first.t, view.startT) - 500) break;
      let x = mercX(t[1]);
      x += Math.round(first.x - x);
      const y = mercY(t[0]);
      const ft = t[2] || 0;
      const real = (ft + off * clamp(ft / altNow, 0, 1)) * FT_TO_M;
      pts.push({ ...trailPoint(x, y, real, ft, t[3], prev && t[4] - prev[4] > 300), past: true });
      prev = t;
    }
    view.past = pts;
    view.pastMark = pastMark(p);
    drawPast();
  }
  // Le trajet d'avant l'ouverture peut arriver après coup (le serveur l'envoie à part)
  const pastMark = (p) => (p.history.trail.length ? `${p.history.trail[0][4]}` : '');
  // Coordonnées dans la scène : mètres autour du point de départ de la vue, hauteur sans exagération
  function place(q) {
    const o = view.origin;
    const dem = q.ground || !opts.relief ? groundAt(q.mx, q.my) : null;
    if (dem == null && (q.ground || !opts.relief)) view.needDem = true;
    q.x = (q.mx - o.x) / o.s;
    q.y = -(q.my - o.y) / o.s;
    q.z = q.ground ? (opts.relief ? dem || 0 : 0) + 2 : drawnHeight(q.real, dem);
    return q;
  }
  function drawPast() {
    view.needDem = false;
    view.demSeen = demLoaded;
    const pts = view.past.map(place);
    if (view.live.length) pts.push(place(view.live[0]));
    view.pastRibbon.setPoints(pts);
    view.pastRibbon.visible = pts.length > 1;
    groundLine('trace-passee', pts);
  }
  // Même trajet, posé à plat sur le sol (dessiné par la carte, il épouse le relief)
  function groundLine(id, pts) {
    if (pilote) return;
    const src = view.m.getSource(id);
    if (src) src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.length > 1 ? pts.map((q) => [lonOf(q.mx), latOf(q.my)]) : [[0, 0], [0, 0]] } });
  }
  let liveAt = 0;
  function growTrail(ts) {
    const o = view.origin;
    const here = trailPoint(pose.x, pose.y, (pose.z - view.legs * (1 - pose.air)) / opts.k, pose.alt, pose.ground, false);
    here.x = (here.mx - o.x) / o.s; here.y = -(here.my - o.y) / o.s; here.z = pose.z / opts.k;
    const live = view.live, last = live[live.length - 1];
    if (view.jumped) { // l'avion a réapparu plus loin : entre les deux, le trajet est inconnu
      view.jumped = false;
      const grey = { c: new view.THREE.Color('#9aa0a6'), a: 0.35 };
      if (last) live.push({ ...last, ...grey }, { ...here, ...grey });
    }
    const moved = last ? Math.hypot(here.x - last.x, here.y - last.y) : 1e9;
    if (!lost && !pose.guess && moved > 8 && ts - liveAt > 450) { // seulement le chemin confirmé par des positions reçues
      liveAt = ts;
      live.push(here);
      if (live.length > 3000) live.splice(0, 1500).forEach((q) => view.past.push(q));
      if (live.length === 1) drawPast();
      groundLine('trace-recente', live);
    }
    if (pilote) return; // au simulateur, ce ruban n'est pas dessiné
    // Le dernier morceau relie le dernier point gardé à l'avion, à chaque image
    const tail = live.slice(-200);
    if (moved > 0.5 || !view.liveRibbon.visible) {
      view.liveRibbon.setPoints([...tail, here]);
      view.liveRibbon.visible = tail.length > 0;
    }
    if (live.length > 200 && live.length % 100 === 0 && view.oldCount !== live.length) {
      view.oldCount = live.length;
      view.oldRibbon.setPoints(live.slice(0, -199));
      view.oldRibbon.visible = true;
    }
    if (view.needDem && view.demSeen !== demLoaded) drawPast();
    const p = planes.get(hex);
    if (p && view.pastMark !== pastMark(p)) buildPast();
  }

  // ---------------------------------------------------------------------
  // Traînée blanche des moteurs (trainee.js) : elle suit le chemin réellement parcouru.
  // ---------------------------------------------------------------------
  function buildWake(THREE) {
    const of = (re) => { const l = []; view.root.traverse((o) => { if (re.test(o.name)) l.push(o); }); return l; };
    const { scale } = view.root, rotor = of(/^rotor/).length;
    const span = of(/^feu_(gauche|droite)/).reduce((a, o) => Math.max(a, Math.abs(o.position.x) * 2), 0) * scale.x || sizeM;
    const tail = -of(/^feu_queue/).reduce((a, o) => Math.min(a, o.position.z), 0) * scale.z || sizeM / 2;
    let engines = of(/^(soufflante|helice)/).map((o) => ({ x: o.position.x * scale.x, y: o.position.y * scale.y, r: Math.min(1.6, o.userData.r || 1) * (/^helice/.test(o.name) ? 0.4 : 1) }));
    if (!engines.length) engines = [{ x: 0, y: 0, r: 0.6 }]; // avions de chasse : réacteurs dans le fuselage
    if (!window.TRAINEE || rotor || /^(glider|vehicle)$/.test(view.model)) return null;
    const wake = TRAINEE.construit(THREE, { moteurs: engines, envergure: span, queue: tail });
    view.scene.add(wake.mesh);
    return Object.assign(wake, { odo: 0, at: null, text: '' });
  }
  // Température de l'air : transmise par l'avion, sinon la température habituelle à cette altitude
  const airTemp = () => {
    const t = planes.get(hex)?.ac.oat;
    return isNum(t) && t > -95 && t < 50 && !pose.ground ? { t, sure: true } : { t: TRAINEE.usuelle(pose.alt), sure: false };
  };
  const wakeSeen = () => Boolean(view?.wake && pose && opts.trainee && !pose.ground && TRAINEE.force(airTemp().t) > 0.3);
  function growWake() {
    const { wake } = view;
    if (!wake) return;
    if (wake.at) { const d = Math.hypot(pose.x - wake.at[0], pose.y - wake.at[1]) / view.s; if (d < 2000) wake.odo += d; }
    wake.at = [pose.x, pose.y];
    const { t } = airTemp(), shift = t - TRAINEE.usuelle(pose.alt); // écart du jour, appliqué aussi aux autres altitudes
    const cold = (q) => (q.ground ? 0 : TRAINEE.force(TRAINEE.usuelle(q.real / FT_TO_M) + shift));
    if (!opts.trainee || look.mode === 'cockpit' || pose.ground) { wake.mesh.visible = false; return; }
    // Du plus récent au plus ancien, jusqu'à un trou dans les données
    const path = [{ x: 0, y: 0, z: 0, f: TRAINEE.force(t) }];
    let total = 0, hole = false;
    const add = (q) => {
      const a = path[path.length - 1], b = { x: (q.mx - pose.x) / view.s, y: -(q.my - pose.y) / view.s, z: q.z * opts.k - pose.z, f: cold(q) };
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 25) return;
      path.push(b); total += d;
    };
    for (const list of [view.live, view.past]) for (let i = list.length - 1; i >= 0 && total < TRAINEE.LONGUEUR && !hole; i--) { hole = list[i].a < 0.5 || list[i].ground; if (list[i].z != null && !list[i].ground) add(list[i]); }
    // Trajet pas encore connu à l'ouverture : un court morceau tout droit derrière l'avion
    if (total < 3000 && !hole) {
      const a = path[path.length - 1], f = planeAxes(view.THREE)[2], d = 3000 - total, l = total > 300 ? -total : 0; // direction du chemin déjà connu, sinon celle de l'avion
      path.push({ x: a.x - (l ? a.x / l : f.x) * d, y: a.y - (l ? a.y / l : f.y) * d, z: a.z - (l ? a.z / l : f.z) * d, f: a.f });
    }
    wake.maj(path, planeAxes(view.THREE), wake.odo);
  }
  function wakeText() {
    if (!view.wake) return;
    const { t, sure } = airTemp(), deg = `${nf0.format(t)}\u00a0°C`, on = !pose.ground && TRAINEE.force(t) > 0.05;
    const txt = pose.ground ? `Elle se forme en vol, dans l'air à moins de ${TRAINEE.SEUIL}\u00a0°C` : on ? (sure ? `Air à ${deg}, mesuré par l'avion` : `Air à ${deg} environ à cette altitude`)
      : `Pas ici : l'air est à ${deg}${sure ? '' : ' environ'}, il faut moins de ${TRAINEE.SEUIL}\u00a0°C`;
    if (txt !== view.wake.text) ui.wake.querySelector('small').textContent = view.wake.text = txt;
  }

  // ---------------------------------------------------------------------
  // Repères : trait jusqu'au sol, cercle sous l'avion, ombre près du sol, feux de position
  // ---------------------------------------------------------------------
  // Ombre : la silhouette du site, vue de dessus, floue
  function shadowTexture(THREE, shape) {
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }).getContext('2d');
    c.filter = 'blur(5px)';
    c.translate(18, 18); c.scale(220 / 64, 220 / 64);
    c.fillStyle = '#000';
    for (const d of SHAPES.pathsOf(shape)) c.fill(new Path2D(d));
    return new THREE.CanvasTexture(c.canvas);
  }
  function buildMarks(THREE, shape) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTexture(THREE, shape), transparent: true, depthWrite: false }));
    line.matrixAutoUpdate = false;
    for (const o of [line, ring, shadow]) { o.frustumCulled = false; o.renderOrder = -1; view.marks.add(o); }
    Object.assign(view, { line, ring, shadow });
  }
  function placeMarks(THREE, D, camDir) {
    const down = pose.z - pose.floor; // hauteur dessinée au-dessus du sol
    const { line, ring, shadow, sun, pxm } = view;
    // Trait et cercle : utiles en vue éloignée ; tout près de l'avion ils gêneraient
    const far = clamp((D / sizeM - 5) / 8, 0, 1) * clamp((down - 60) / 100, 0, 1);
    line.visible = ring.visible = far > 0.01;
    if (line.visible) {
      const w = 1.3 * pxm * D;
      const side = new THREE.Vector3(camDir.y, -camDir.x, 0).normalize();
      line.matrix.makeBasis(side.multiplyScalar(w), new THREE.Vector3(0, 0, down), new THREE.Vector3(0, 0, 0)).setPosition(0, 0, -down / 2);
      line.matrixWorldNeedsUpdate = true;
      line.material.opacity = 0.55 * far;
      ring.position.set(0, 0, -down + 1);
      ring.scale.setScalar(7 * pxm * Math.hypot(D, down * 0.6));
      ring.material.opacity = 0.85 * far;
    }
    // Ombre : décalée selon la direction du soleil, de plus en plus pâle en montant
    const k = clamp(1 - down / 350, 0, 1);
    shadow.visible = k > 0.02;
    if (shadow.visible) {
      const sx = -sun.position.x / sun.position.z, sy = -sun.position.y / sun.position.z;
      shadow.position.set(down * sx, down * sy, -down + 0.15);
      shadow.rotation.z = -pose.hdg * RAD;
      const size = sizeM * 1.16 * (1 + down / 900);
      shadow.scale.set(size, size, 1);
      shadow.material.opacity = 0.5 * k * (view.direct ?? 1);
    }
  }
  function blink(ts, D, grow) {
    // Taille réelle de près, 8 pixels au moins ; vus de loin, ils s'effacent devant l'avion
    const size = Math.max(clamp(sizeM * 0.035, 0.35, 2.2), D * view.pxm * lerp(8, 3, clamp((grow - 1) / 3, 0, 1))) / (grow * view.root.scale.x);
    const t = ts / 1000;
    const flash = (t % 1.1) < 0.05 || ((t % 1.1) > 0.16 && (t % 1.1) < 0.21);
    const eye = placed()?.pos;
    for (const l of view.lights) {
      if (eye && l.sp.getWorldPosition(l.at ||= eye.clone()).distanceTo(eye) < 4) { l.sp.visible = false; continue; } // un feu collé à la vitre éblouirait toute la vue
      const on = l.kind === 'eclat' ? (flash ? 2 : 0) : l.kind === 'anticol' ? ((t % 1.3) < 0.12 ? 1.5 : 0) : 1;
      l.sp.visible = on > 0;
      l.sp.scale.setScalar(size * on);
    }
  }

  // Peinture : compagnie d'après l'indicatif, immatriculation d'après la base des avions
  function paintFor(THREE, root, p, cat) {
    const plan = root.children[0]?.userData.plan;
    if (!window.LIVREES || !plan?.prof) return null;
    const phone = Math.min(innerWidth, innerHeight) < 600;
    const code = airlineCode(p.ac), nom = /airline|cargo/.test(cat) && code ? airlineName(code) : '';
    try {
      return LIVREES.peins(THREE, plan, { code, nom: nom === code ? '' : nom, immat: p.ac.r, indicatif: callsignOf(p.ac), type: p.ac.t, photo: photoCache.get(p.hex)?.link, militaire: cat === 'military', hex: p.hex, etat: STATE_HEX[String(p.hex).toLowerCase()], cargo: cat === 'cargo' }, { maxi: phone ? 3072 : 6144, net: phone ? 0.7 : 1 });
    } catch (e) {
      console.warn('Peinture impossible :', e); // l'avion reste blanc, avec la dérive de la couleur de sa catégorie
      return null;
    }
  }


  // Régime des moteurs (0 à 1). C'est une déduction : les données ne le disent pas.
  function powerNow() {
    if (pilote) return pilote.regime();
    const v = pose.gs || 0;
    if (pose.ground) return v > 50 ? 1 : v > 1 ? 0.3 : 0; // décollage ou atterrissage, roulage, arrêt
    return pose.vs > 300 ? 1 : pose.vs < -300 ? 0.6 : 0.85; // montée, descente, palier
  }


  // Peinture, couleurs et vraie taille d'un avion en direct
  function peinture(THREE, gltf, p, peindre = true) {
    const cat = categoryOf(p.ac), livery = peindre ? paintFor(THREE, gltf.scene, p, cat) : null; // peinture de la compagnie (livrees.js)
    const colors = { derive: CATS[cat].color, ...(cat === 'military' ? {} : { gris: '#f2f4f7' }), ...livery?.couleurs }; // les avions gris sont militaires
    return { cat, livery, colors, spec: SHAPES.typeTrusted(p.ac) ? TYPES[p.ac.t] || AIRCRAFT_SIZES[p.ac.t] : null };
  }

  // Couleurs et taille réelle de l'avion suivi
  function dressModel(THREE, gltf, p, name) {
    if (pilote?.habille) {
      const { sizeM: size, ...dressed } = pilote.habille(THREE, gltf);
      sizeM = size;
      return dressed;
    }
    const { cat, livery, colors, spec } = peinture(THREE, gltf, p);
    const { sizeM: size, ...dressed } = AVIONS3D.dress(THREE, gltf, { nom: name, cat, livery, colors, spec });
    sizeM = size;
    return dressed;
  }

  // L'œil, par rapport à l'avion (m), et la direction du regard : droite, haut, avant
  function regard() {
    const { tilt, bearing: b } = view, IN = placed(), sf = Math.sin(tilt), cf = Math.cos(tilt), sb = Math.sin(b), cb = Math.cos(b);
    const [R, U, F] = IN ? [IN.right, IN.up, IN.fwd].map((q) => q.toArray()) : [[cb, -sb, 0], [cf * sb, cf * cb, sf], [sf * sb, sf * cb, -cf]];
    return { R, U, F, oeil: IN ? IN.pos.toArray() : ['x', 'y', 'z'].map((a, i) => focus[a] - cam.dist * F[i]) };
  }

  function drawScene(gl, args) {
    const { THREE, renderer, scene, camera, plane } = view;
    if (!pose || !pose.z || !renderer) return;
    const { tilt, bearing: b, eye } = view;
    const sf = Math.sin(tilt), cf = Math.cos(tilt), sb = Math.sin(b), cb = Math.cos(b);
    const IN = placed(), D = view.libre ? IN.pos.length() : IN ? sizeM : cam.dist;

    // Caméra : même œil et même objectif que la carte
    if (IN) camera.matrix.makeBasis(IN.right, IN.up, IN.fwd.clone().negate()).setPosition(IN.pos);
    else camera.matrix.makeBasis(new THREE.Vector3(cb, -sb, 0), new THREE.Vector3(cf * sb, cf * cb, sf), new THREE.Vector3(-sf * sb, -sf * cb, cf))
      .setPosition(focus.x - D * sf * sb, focus.y - D * sf * cb, focus.z + D * cf);
    camera.matrixWorldNeedsUpdate = true;
    const w = gl.drawingBufferWidth, hgt = gl.drawingBufferHeight;
    const f = 1 / Math.tan(args.fov / 2), near = view.libre ? Math.max(0.12, (D - sizeM) * 0.15) : IN ? 0.04 : Math.max(0.4, (D - sizeM) * 0.15), far = 4e6;
    camera.projectionMatrix.set(
      (f * hgt) / w, 0, -pad.left / box.total, 0,
      0, f, IN ? 0 : (pad.top - pad.bottom) / box.full, 0,
      0, 0, (far + near) / (near - far), (2 * far * near) / (near - far),
      0, 0, -1, 0);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    pilote?.image?.(camera); // repères posés sur l'image par le simulateur

    const [left, up, fwd] = planeAxes(THREE);
    // Vu de très loin, l'avion garde une taille minimale à l'écran
    const px = (sizeM * eye) / D;
    const grow = inside() ? 1 : Math.max(1, 34 / px);
    plane.matrix.makeBasis(left, up, fwd).scale(new THREE.Vector3(grow, grow, grow));
    plane.matrixWorldNeedsUpdate = true;
    view.sun.castShadow = grow === 1; // de très loin, l'avion est agrandi : l'ombre ne tomberait plus au bon endroit

    // Trajet : la scène est centrée sur l'avion, le trajet sur le point de départ de la vue
    const o = view.origin, ratio = o.s / view.s;
    view.trail.position.set((o.x - pose.x) / view.s, -(o.y - pose.y) / view.s, -pose.z);
    view.trail.scale.set(ratio, ratio, opts.k);
    view.pxm = (2 * Math.tan(args.fov / 2)) / box.full; // taille d'un pixel, en mètres, à 1 mètre de distance
    for (const r of [view.pastRibbon, view.oldRibbon, view.liveRibbon]) r.material.uniforms.px.value = view.pxm;
    if (view.wake) { view.wake.uniforms.px.value = view.pxm; view.wake.uniforms.nuit.value = view.nuit ?? (view.night ? 1 : 0); }
    if (!inside()) placeMarks(THREE, view.libre && !view.libre.suite ? Math.min(D, sizeM * 4) : D, new THREE.Vector3(sf * sb, sf * cb, -cf));
    blink(performance.now(), D, grow);

    gl.depthRange(0, 1);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    renderer.resetState();
    renderer.setViewport(0, 0, w, hgt);
    // Simulateur : les pistes d'abord, puis les nuages par-dessus, puis l'avion
    const { meteo } = view, propre = () => { renderer.resetState(); renderer.setViewport(0, 0, w, hgt); };
    if (meteo?.pret()) {
      const o = renderer.shadowMap, auto = o.autoUpdate; o.autoUpdate = false; // les ombres de l'avion se calculent une seule fois, au second passage
      const ville = view.regard?.monde ? pilote?.ville?.() : null, dessous = ville?.sous(view.regard.monde[2]); // immeubles et arbres (ville.js)
      camera.layers.set(1); if (!dessous) camera.layers.enable(2); renderer.render(scene, camera); // couche 2 : le porte-avions. Sous les nuages, il se dessine après eux, car sa tour dépasse l'horizon
      if (ville && !dessous) ville.dessine(renderer, camera, view.regard);
      renderer.resetState(); meteo.poseNuages(view.regard); propre();
      if (dessous) { camera.layers.set(2); renderer.render(scene, camera); }
      camera.layers.set(0); o.autoUpdate = auto;
      if (ville && dessous) ville.dessine(renderer, camera, view.regard);
    } else { camera.layers.enable(1); camera.layers.enable(2); }
    if (IN && look.mode === 'hublot') { // le soleil entre par le hublot : sa direction dans le repère de la cabine, vue en miroir à droite
      const dir = view.sun.position.clone().normalize(), [l, u, f] = planeAxes(THREE);
      view.rooms.hublot.eclaire(new THREE.Vector3(l.dot(dir) * look.side, u.dot(dir), f.dot(dir)), sunTint(), view.nuit ?? (view.night ? 1 : 0));
    }
    renderer.render(scene, camera);
    if (IN && look.mode === 'cockpit') {
      if (meteo?.pret()) { renderer.resetState(); meteo.poseGouttes(planeAxes(THREE).map((a) => a.toArray()), (pose.gs || 0) * KT_MS, pilote?.pluie?.().fige ? 0 : 1 / 60); propre(); }
      drawPost(gl, w, hgt);
    }
  }

  // Soleil qui entre dans la cabine : caché par les nuages, il n'éclaire presque plus
  const sunTint = () => (view.direct == null ? view.sun.color : (view.tint ||= view.sun.color.clone()).copy(view.sun.color).multiplyScalar(0.05 + 0.95 * view.direct));
  // Cockpit : dessiné par-dessus, dans le repère de l'avion (au centimètre près, même loin de tout), avec sa propre lumière
  function drawPost(gl, w, hgt) {
    const { THREE, renderer, plane, camera, sun } = view, room = view.rooms.cockpit, cam3 = room.camera, near = 0.03, far = 60;
    if (!room.vu) { room.prepare(renderer, room.scene); renderer.resetState(); renderer.setViewport(0, 0, w, hgt); room.vu = true; }
    cam3.matrix.copy(plane.matrix).multiply(new THREE.Matrix4().makeTranslation(...room.pos)).invert().multiply(camera.matrix);
    cam3.matrixWorldNeedsUpdate = true;
    cam3.projectionMatrix.copy(camera.projectionMatrix);
    cam3.projectionMatrix.elements[10] = (far + near) / (near - far);
    cam3.projectionMatrix.elements[14] = (2 * far * near) / (near - far);
    cam3.projectionMatrixInverse.copy(cam3.projectionMatrix).invert();
    const dir = sun.position.clone().normalize(), axes = planeAxes(THREE);
    room.eclaire(new THREE.Vector3(...axes.map((a) => a.dot(dir))), sunTint(), view.nuit ?? (view.night ? 1 : 0));
    const { toneMapping } = renderer;
    renderer.toneMapping = THREE.AgXToneMapping; // rendu proche d'une photo : couleurs douces, soleil jamais brûlé
    renderer.clearDepth();
    renderer.render(room.scene, cam3);
    renderer.toneMapping = toneMapping;
  }

  // Ciel : celui de MapLibre ignore le décalage de l'image (panneaux ouverts), son horizon tombe à côté en virage.
  // Celui-ci part de la vraie direction de chaque pixel. Il est dessiné tout au fond, avant la carte.
  function skyLayer() {
    let prog, at, vao;
    const compile = (gl, type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return sh; };
    return {
      id: 'ciel', type: 'custom', renderingMode: '2d',
      onAdd(_, gl) {
        view.meteo?.installe(gl); // avant le premier dessin du sol
        prog = gl.createProgram();
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, `#version 300 es
          uniform vec3 R, U, F; uniform vec4 k; out vec3 v;
          void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); v = F + R * (p.x - k.x) * k.z + U * (p.y - k.y) * k.w; gl_Position = vec4(p, 0., 1.); }`));
        gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
          precision highp float; uniform vec3 brume, bas, haut; in vec3 v; out vec4 c;
          void main() { float e = asin(normalize(v).z), t = 1. - clamp(e / .42, 0., 1.); vec3 q = mix(haut, bas, t * t);
            c = vec4(mix(brume, q, smoothstep(0., .05, e)), 1.); }`));
        gl.linkProgram(prog);
        at = Object.fromEntries(['R', 'U', 'F', 'k', 'brume', 'bas', 'haut'].map((n) => [n, gl.getUniformLocation(prog, n)]));
        vao = gl.createVertexArray();
      },
      render(gl, args) {
        if (!view?.sky || !gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        const IN = placed(), vers = regard(), { R, U, F } = vers, ty = Math.tan(args.fov / 2);
        const k = [pad.left / box.total, IN ? 0 : (pad.bottom - pad.top) / box.full, (ty * gl.drawingBufferWidth) / gl.drawingBufferHeight, ty];
        if (view.meteo?.pret() && pose?.z) { // simulateur : ciel, nuages et brume du moment (meteo3d.js)
          view.regard = Object.assign(vers, { k, dedans: Boolean(IN), px: 1 / (512 * 2 ** view.m.getZoom() * view.s), ...pilote?.phare?.() });
          if (view.meteo.dessineCiel(args, view.regard, view.m.terrain)) return;
        }
        gl.useProgram(prog);
        gl.uniform3fv(at.R, R); gl.uniform3fv(at.U, U); gl.uniform3fv(at.F, F);
        gl.uniform4fv(at.k, k);
        for (const n of ['brume', 'bas', 'haut']) gl.uniform3fv(at[n], view.sky[n]);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
      },
    };
  }

  // =====================================================================
  // Fond de carte
  // =====================================================================
  // Le fond « Plan » est celui choisi dans les réglages du site
  function groundDef() {
    // Satellite : les photos seulement (les noms, couchés au sol, seraient illisibles vus de biais)
    if (opts.ground === 'satellite') return { ...BASEMAPS.satellite, layers: BASEMAPS.satellite.layers.slice(0, 1) };
    return settings.basemap === 'satellite' ? BASEMAPS.osmfr : BASEMAPS[settings.basemap] || BASEMAPS.osmfr;
  }
  const groundDark = (def) => Boolean(def.darkFilter) && document.documentElement.dataset.theme === 'dark';

  // Un fond de carte du site, sous la forme attendue par MapLibre
  const couchesFond = (def, dark = groundDark(def)) => def.layers.map((l, i) => ({
    id: `fond-${i}`,
    source: {
      type: 'raster', tileSize: 256, maxzoom: l.maxNativeZoom || 19,
      // Photo qui n'existe pas à cette finesse : une erreur (la carte garde alors la photo moins fine) plutôt qu'une image grise « Map data not yet available »
      tiles: (l.url.includes('{s}') ? [...(l.subdomains || 'abc')] : ['']).map((c) => l.url.replace('{s}', c) + (l.url.includes('/World_Imagery/') ? '?blankTile=false' : '')),
    },
    paint: dark ? { 'raster-brightness-min': 1, 'raster-brightness-max': 0, 'raster-hue-rotate': 180, 'raster-saturation': -0.7, 'raster-contrast': -0.14, 'raster-fade-duration': 200 }
      : { 'raster-fade-duration': 200 },
  }));

  // Photos du satellite : deux socles moins fins restent toujours sous la photo nette. Quand l'avion ou la caméra tourne vite,
  // on voit le sol un peu flou pendant un instant, au lieu d'un grand trou blanc.
  const SOCLES = [9, 12];
  function socles(def) {
    if (opts.ground !== 'satellite') return [];
    const [{ source }] = couchesFond(def);
    return SOCLES.map((z) => ({ id: `socle-${z}`, source: { ...source, maxzoom: z }, paint: { 'raster-fade-duration': 0 } }));
  }
  // Au simulateur, ces photos sont aussi demandées d'avance tout autour de l'avion, même derrière : le navigateur les garde,
  // et elles sont prêtes dès qu'on se retourne.
  let autour = { cle: '', vues: new Set() };
  function prevoit() {
    if (!pilote || opts.ground !== 'satellite') return;
    const cle = SOCLES.map((z) => [pose.x, pose.y].map((q) => Math.floor(q * 2 ** z)).join()).join('/');
    if (cle === autour.cle) return;
    autour.cle = cle;
    const photo = couchesFond(groundDef())[0].source.tiles[0], petit = Math.min(innerWidth, innerHeight) < 600;
    // [adresse, finesse, nombre de carrés autour] : les photos, puis le relief, sinon une montagne surgit d'un coup
    for (const [url, z, R] of [[photo, 9, 1], [photo, 12, petit ? 2 : 3], [RELIEF_URL, 9, 1], ...(petit ? [] : [[RELIEF_URL, 11, 1], [RELIEF_URL, 12, 1]])]) {
      const n = 2 ** z, cx = Math.floor(pose.x * n), cy = Math.floor(pose.y * n);
      for (let j = Math.max(0, cy - R); j <= Math.min(n - 1, cy + R); j++) for (let i = cx - R; i <= cx + R; i++) {
        const k = url.replace('{z}', z).replace('{y}', j).replace('{x}', ((i % n) + n) % n); if (autour.vues.has(k)) continue;
        autour.vues.add(k); fetch(k, { priority: 'low' }).then((q) => q.arrayBuffer()).catch(() => autour.vues.delete(k));
      }
    }
  }

  // Sol vu en biais : sans filtrage « anisotrope », les photos paraissent étalées sur les côtés. MapLibre ne le
  // demande pas pour le sol en relief : on l'ajoute à chaque image du sol, au moment où elle est réduite.
  function sharpGround(gl) {
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (!ext) return;
    const reduce = gl.generateMipmap.bind(gl), n = Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
    gl.generateMipmap = (target) => { reduce(target); if (target === gl.TEXTURE_2D) gl.texParameterf(target, ext.TEXTURE_MAX_ANISOTROPY_EXT, n); };
  }

  function applyGround() {
    const { m } = view;
    const def = groundDef(), dark = groundDark(def);
    for (const id of view.groundIds) { m.removeLayer(id); m.removeSource(id); }
    view.groundIds = [];
    autour = { cle: '', vues: new Set() };
    const night = view.night = opts.ground !== 'satellite' && dark;
    const haze = night ? '#2a2f3a' : '#d3e2ee'; // brume de l'horizon, visible aussi là où les images ne sont pas encore arrivées
    m.setPaintProperty('vide', 'background-color', pilote && opts.ground === 'satellite' && opts.relief ? '#55645f' : haze); // au simulateur, la brume s'ajoute par-dessus : une couleur de terrain se voit moins que du blanc
    ui.map.style.backgroundColor = haze; // sinon, fine ligne noire entre la carte et le ciel
    for (const { id, source, paint } of [...socles(def), ...couchesFond(def, dark)]) {
      m.addSource(id, source);
      m.addLayer({ id, type: 'raster', source: id, paint }, 'trace-passee');
      // Simulateur : on vole bas, on demande des photos plus fines entre l'avion et l'horizon (moins sur un téléphone)
      if (pilote && !id.startsWith('socle')) m.setSourceTileLodParams(...(Math.min(innerWidth, innerHeight) < 600 ? [8.5, 4] : [7.5, 5]), id);
      view.groundIds.push(id);
    }
    // Sur un plan clair, un avion blanc se verrait mal : il est assombri
    const pale = opts.ground !== 'satellite' && !dark && parseInt((def.bg || '#000000').slice(1, 3), 16) > 128;
    for (const mat of view.mats) if (/^(fuselage|aile|moteur|gris|derive|stab|ailette|carene)$/.test(mat.name)) mat.color.copy(mat.userData.color).multiplyScalar(!pale ? 1 : view.livery ? 0.72 : 0.35);
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    view.sky = { brume: rgb(night ? '#33415a' : haze), bas: rgb(night ? '#33415a' : '#dcebf7'), haut: rgb(night ? '#0d1422' : '#4a8fd4') };
    m.setSky(night
      ? { 'sky-color': '#0d1422', 'horizon-color': '#33415a', 'fog-color': haze, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75 }
      : { 'sky-color': '#4a8fd4', 'horizon-color': '#dcebf7', 'fog-color': haze, 'sky-horizon-blend': 0.75, 'horizon-fog-blend': 0.6, 'fog-ground-blend': view.meteo?.pret() && !view.sansSol ? 1 : 0.75 }); // au simulateur, la brume est calculée avec la météo
    ui.attrib.innerHTML = `<a href="https://maplibre.org">MapLibre</a> | ${def.attribution}${opts.relief ? `, ${RELIEF_COPY}` : ''} | ${pilote ? `Pistes : OurAirports | ${window.VILLE ? `${VILLE.COPIE[0].toUpperCase()}${VILLE.COPIE.slice(1)} | ` : ''}Villes la nuit : NASA` : 'Avions : '}<span></span>`;
    updateName();
  }

  function applyRelief() {
    const { m } = view;
    if (opts.relief) {
      if (!m.getSource('relief')) m.addSource('relief', { type: 'raster-dem', tiles: [RELIEF_URL], encoding: 'terrarium', tileSize: RELIEF_PX, maxzoom: RELIEF_MAXZOOM });
      m.setTerrain({ source: 'relief', exaggeration: opts.k });
    } else m.setTerrain(null);
  }

  // =====================================================================
  // Interface
  // =====================================================================
  function buildUi() {
    const root = document.createElement('section');
    root.id = 'v3d';
    root.hidden = true;
    root.setAttribute('aria-label', 'Vue 3D de l\'avion suivi');
    root.innerHTML = `
      <div class="v3d-map"></div>
      <div class="v3d-cut"></div>
      <div class="v3d-free">
        <div class="v3d-hud">
          <div class="v3d-id"><b></b><span></span></div>
          <div class="v3d-vals">
            <div><span>Altitude</span><b data-v="alt"></b><small data-s="alt"></small></div>
            <div><span>Vitesse</span><b data-v="gs"></b><small data-s="gs"></small></div>
            <div><span>Cap</span><b data-v="hdg"></b><small data-s="hdg"></small></div>
            <div><span data-l="vs">Montée</span><b data-v="vs"></b><small data-s="vs"></small></div>
          </div>
        </div>
        <div class="v3d-msg" role="status" hidden></div>
        <div class="v3d-foot">
          <button class="v3d-stop" type="button">${ICON_CLOSE}<span>Arrêter le suivi</span></button>
          <button class="v3d-share" type="button" aria-label="Partager cet avion" title="Partager un lien qui ouvre cet avion en 3D">${ICON_SHARE}<span>Partager</span></button>
          <button class="v3d-share v3d-fly" type="button" aria-label="Prendre les commandes" title="Simulateur : prends les commandes de cet avion, là où il est">${ICON_PILOTE}<span>Piloter</span></button>
          <button class="v3d-more" type="button" aria-label="Réglages de la vue" title="Réglages de la vue" aria-controls="v3d-ctl">${ICON_TUNE}</button>
        </div>
      </div>
      <div class="v3d-ctl" id="v3d-ctl">
        <div class="v3d-seg v3d-mode" data-set="mode" role="group" aria-label="Où se placer">
          <button type="button" data-v="dehors">Extérieur</button><button type="button" data-v="cockpit">Cockpit</button><button type="button" data-v="hublot">Hublot</button></div>
        <div class="v3d-seg" data-set="seat" role="group" aria-label="Côté de l'avion">
          <button type="button" data-v="1">Côté gauche</button><button type="button" data-v="-1">Côté droit</button></div>
        <div class="v3d-seg" data-set="side" role="group" aria-label="Point de vue">
          <button type="button" data-v="arriere">Arrière</button><button type="button" data-v="gauche">Gauche</button><button type="button" data-v="droite">Droite</button><button type="button" data-v="avant">Avant</button></div>
        <button class="v3d-engine" type="button" aria-pressed="false"></button>
        <button class="v3d-engine v3d-radar" type="button" aria-pressed="false" hidden></button>
        <label class="v3d-range"><span>Zoom</span><input type="range" min="0" max="1" step="0.001" data-r="zoom"><output></output></label>
        <label class="v3d-range"><span>Angle</span><input type="range" min="4" max="85" step="0.5" data-r="angle"><output></output></label>
        <label class="v3d-range" title="Multiplie la hauteur de l'avion et celle du relief"><span>Altitude</span><input type="range" min="1" max="5" step="0.5" data-r="k"><output></output></label>
        <div class="v3d-row">
          <div class="v3d-seg" data-set="ground" role="group" aria-label="Fond de carte">
            <button type="button" data-v="satellite">Satellite</button><button type="button" data-v="plan">Plan</button></div>
          <label class="switch"><input type="checkbox" data-c="relief"><i></i>Relief</label></div>
        <label class="switch v3d-wake"><input type="checkbox" data-c="trainee"><i></i><span>Traînée blanche<small></small></span></label>
        <p class="v3d-tip"></p>
      </div>
      <div class="v3d-attrib"></div>`;
    document.body.append(root);
    const q = (sel) => root.querySelector(sel);
    ui = {
      root, map: q('.v3d-map'), hud: q('.v3d-hud'), name: q('.v3d-id b'), type: q('.v3d-id span'), msg: q('.v3d-msg'), ctl: q('.v3d-ctl'), foot: q('.v3d-foot'), attrib: q('.v3d-attrib'), cut: q('.v3d-cut'), tip: q('.v3d-tip'), wake: q('.v3d-wake'), seg: (k) => q(`[data-set="${k}"]`), vsLabel: q('[data-l="vs"]'),
      val: (k) => q(`[data-v="${k}"]`), sub: (k) => q(`[data-s="${k}"]`), range: (k) => q(`[data-r="${k}"]`),
    };
    q('.v3d-stop').addEventListener('click', () => setFollow(false));
    q('.v3d-share').addEventListener('click', () => sharePlane());
    ui.fly = q('.v3d-fly');
    ui.fly.addEventListener('click', () => prendsCommandes());
    ui.more = q('.v3d-more');
    ui.engine = q('.v3d-engine');
    ui.engine.addEventListener('click', () => lookAtEngine(!focus.on));
    ui.radar = q('.v3d-radar');
    ui.radar.addEventListener('click', lookAtRadar);
    ui.more.addEventListener('click', () => showControls(ui.ctl.hidden));
    ui.ctl.addEventListener('click', (e) => {
      const b = e.target.closest('.v3d-seg button');
      if (!b) return;
      const { set } = b.parentElement.dataset;
      if (set === 'mode') setMode(b.dataset.v, b.dataset.v === 'hublot' ? look.side : 1);
      else if (set === 'seat') setMode('hublot', Number(b.dataset.v));
      else if (set === 'side') { if (focus.on) lookAtEngine(false); cam.azTo = SIDES[b.dataset.v]; }
      else if (opts.ground !== b.dataset.v) { opts.ground = b.dataset.v; saveOpts(); applyGround(); }
      syncControls();
    });
    ui.ctl.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      if (e.target.dataset.r === 'zoom' && inside()) { const [a, z] = fovRange(); look.fovTo = a * Math.pow(z / a, v); } else if (e.target.dataset.r === 'zoom') cam.distTo = zoomToDist(v);
      else if (e.target.dataset.r === 'angle') cam.angleTo = v;
      else if (e.target.dataset.r === 'k') { opts.k = v; saveOpts(); if (opts.relief) applyRelief(); }
      else if (e.target.dataset.c === 'trainee') { opts.trainee = e.target.checked; saveOpts(); }
      else if (e.target.dataset.c === 'relief') { opts.relief = e.target.checked; saveOpts(); applyRelief(); applyGround(); drawPast(); }
      syncControls();
    });
    bindGestures(ui.map);
  }

  const ICON_TUNE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
  // Réglages ouverts au départ sur un grand écran, repliés sur un petit ; ensuite, le choix est gardé
  function showControls(on, remember = true) {
    ui.ctl.hidden = !on;
    ui.more.setAttribute('aria-expanded', String(on));
    ui.more.classList.toggle('on', on);
    if (remember) { opts.panel = on; saveOpts(); measure(); }
  }

  const lengthTxt = (m) => (metric() ? (m < 1000 ? `${nf0.format(m)} m` : `${nf1.format(m / 1000)} km`) : (m < 1852 ? `${nf0.format(m / FT_TO_M)} ft` : `${nf1.format(m / 1852)} NM`));
  function syncControls() {
    if (!view) return; // clic pendant la fermeture de la vue
    for (const b of ui.ctl.querySelectorAll('.v3d-seg button')) {
      const { v } = b.dataset;
      const on = { mode: () => look.mode === v, seat: () => look.side === Number(v), side: () => !focus.on && Math.abs(turn(cam.azTo, SIDES[v])) < 2, ground: () => opts.ground === v }[b.parentElement.dataset.set]();
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const IN = inside(), noWindow = view.seats && !view.seats.hublot;
    ui.seg('mode').hidden = !view.seats;
    ui.seg('seat').hidden = look.mode !== 'hublot';
    ui.seg('side').hidden = ui.range('angle').parentElement.hidden = IN;
    const hublot = ui.seg('mode').querySelector('[data-v="hublot"]');
    hublot.disabled = Boolean(noWindow); hublot.title = noWindow ? view.seats.why : '';
    const zoomBy = matchMedia('(pointer: coarse)').matches ? 'pince' : 'molette';
    ui.tip.textContent = IN ? `Glisse sur l'image pour regarder autour de toi, ${zoomBy} pour zoomer.${look.mode === 'cockpit' ? ' Le radar montre les vrais avions autour : touche-le pour le voir de près, puis pour changer sa portée.' : ''} Intérieur type : ce n'est pas la copie exacte de cet avion.`
      : `Glisse sur l'image pour tourner autour de l'avion, ${zoomBy} pour zoomer.`;
    ui.engine.hidden = !view.engine || IN;
    if (view.engine) ui.engine.textContent = focus.on ? 'Revenir à l\'avion entier' : `Voir ${{ helice: 'l\'hélice', rotor: 'le rotor' }[view.engine.kind] || 'le moteur'} de près`;
    ui.engine.setAttribute('aria-pressed', String(focus.on));
    const ecran = devantRadar();
    ui.radar.hidden = look.mode !== 'cockpit' || !view.rooms?.cockpit?.radar;
    ui.radar.textContent = ecran ? 'Revenir devant' : 'Voir le radar de près';
    ui.radar.setAttribute('aria-pressed', String(ecran));
    const set = (k, v, text) => { const r = ui.range(k); if (document.activeElement !== r || Math.abs(r.value - v) > 0.02) r.value = v; r.parentElement.querySelector('output').textContent = text; };
    if (IN) { const [a, z] = fovRange(); set('zoom', Math.log(look.fovTo / a) / Math.log(z / a), `× ${nf1.format(Math.tan(look.base * RAD / 2) / Math.tan(look.fovTo * RAD / 2))}`); } else set('zoom', distToZoom(cam.distTo), lengthTxt(cam.distTo));
    set('angle', cam.angleTo, `${Math.round(cam.angleTo)}°`);
    set('k', opts.k, opts.k === 1 ? 'réelle' : `× ${nf1.format(opts.k)}`);
    ui.ctl.querySelector('[data-c="relief"]').checked = opts.relief;
    ui.wake.hidden = !view.wake || look.mode === 'cockpit';
    ui.ctl.querySelector('[data-c="trainee"]').checked = opts.trainee;
  }

  // Souris et doigts : glisser pour tourner autour de l'avion, molette ou pincement pour zoomer
  function bindGestures(el) {
    const fingers = new Map();
    let pinch = 0, tape = null; // tape : début d'un appui bref, sans glisser
    const zoomBy = (f) => { const [a, b] = distRange(); if (inside()) fovBy(f); else cam.distTo = clamp(cam.distTo * f, a, b); syncControls(); };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; tape = fingers.size === 1 ? [e.clientX, e.clientY, e.timeStamp] : null; });
    el.addEventListener('pointermove', (e) => {
      const old = fingers.get(e.pointerId);
      if (!old) { el.style.cursor = surRadar(e) ? 'pointer' : ''; return; }
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 1 && inside()) { // l'image suit le doigt
        const k = look.fov / ui.map.clientHeight;
        lookBy((e.clientX - old[0]) * k, (e.clientY - old[1]) * k);
      } else if (fingers.size === 1) {
        pilote?.reprend?.();
        cam.azTo = turn(0, cam.azTo + (e.clientX - old[0]) * 0.3);
        cam.angleTo = clamp(cam.angleTo + (e.clientY - old[1]) * 0.22, 4, 85);
        syncControls();
      } else if (fingers.size === 2) {
        const [p1, p2] = [...fingers.values()];
        const d = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
        if (pinch) zoomBy(pinch / d);
        pinch = d;
      }
    });
    const end = (e) => { fingers.delete(e.pointerId); pinch = 0; };
    el.addEventListener('pointerup', (e) => { if (tape && e.timeStamp - tape[2] < 400 && Math.hypot(e.clientX - tape[0], e.clientY - tape[1]) < 7 && surRadar(e)) toucheRadar(); tape = null; end(e); });
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.01 : 0.0022))); }, { passive: false });
    el.addEventListener('dblclick', (e) => { if (surRadar(e)) return; if (inside()) { lookHome(); syncControls(); return; } focus.on = false; cam.azTo = opening(); cam.angleTo = 14; cam.distTo = startDist(); syncControls(); });
  }

  let hudAt = 0;
  function updateHud(ts) {
    if (ts - hudAt < 150) return;
    hudAt = ts;
    const put = (k, [a, b]) => { ui.val(k).textContent = a; ui.sub(k).textContent = b || ' '; };
    put('alt', pose.ground ? ['Au sol', ''] : vAlt(Math.round(pose.alt)));
    put('gs', vSpeed(pose.gs));
    put('hdg', vHeading((pose.hdg + 360) % 360));
    const level = pose.ground || Math.abs(pose.vs) < 100;
    put('vs', pose.ground ? ['—', ''] : vVRate(level ? 0 : Math.round(Math.abs(pose.vs) / 10) * 10).map((t) => t.replace('+', '')));
    ui.vsLabel.textContent = level ? (pose.ground ? 'Montée' : 'En palier') : pose.vs > 0 ? 'Montée' : 'Descente';
    wakeText();
    ui.hud.classList.toggle('guess', Boolean(pose.guess || lost)); // valeurs estimées ou anciennes : en plus pâle
  }
  function updateName() {
    const p = planes.get(hex);
    if (!p) return;
    const cs = callsignOf(p.ac);
    ui.name.textContent = cs || p.ac.r || hex.toUpperCase();
    ui.type.textContent = [SHAPES.typeTrusted(p.ac) ? p.ac.t : null, cs ? p.ac.r : null, window.SPECIALES?.trouve(p.ac.r, cs, p.ac.t)?.nom].filter(Boolean).join(' · ');
    ui.attrib.querySelector('span').textContent = lastData ? lastData.source : 'adsb.fi'; // la source peut changer en route
  }

  const hourOf = (ms) => new Date(ms).toLocaleTimeString('fr-FR');
  let msgTimer = null;
  function showMessage(kind) {
    if (!ui) return;
    clearTimeout(msgTimer);
    const last = S[S.length - 1];
    const where = last ? `dernière position reçue à ${hourOf(last.t)}` : 'aucune position reçue';
    let html = '';
    if (lost) {
      const s = Math.round((Date.now() - transit - last.t) / 1000);
      html = `<b>Signal perdu : l'avion n'est plus capté.</b><small>La vue garde sa ${where} (il y a ${s < 120 ? `${s} s` : `${Math.round(s / 60)} min`}). Elle repart toute seule s'il réapparaît.</small>`;
    } else if (outage) {
      html = `<b>Les données n'arrivent plus.</b><small>${navigator.onLine ? 'Les sources gratuites ne répondent pas pour le moment' : 'Pas de connexion Internet'} : la vue garde la ${where}. Nouvel essai automatique.</small>`;
    } else if (kind === 'found') {
      html = '<b>Signal retrouvé.</b>';
      msgTimer = setTimeout(() => showMessage(), 4000);
    }
    ui.msg.innerHTML = html ? `<div>${html}</div>` : '';
    ui.msg.hidden = !html;
    ui.msg.classList.toggle('ok', kind === 'found');
  }

  // =====================================================================
  // Boucle d'affichage, ouverture et fermeture
  // =====================================================================
  function frame(ts) {
    if (phase !== 'on') return;
    raf = requestAnimationFrame(frame);
    const real = lastTs ? (ts - lastTs) / 1000 : 0, dt = Math.min(0.5, real);
    lastTs = ts;
    if (!S.length) return;
    if (pilote) pilote.avance(Math.min(real, 0.1), pose); else advance(dt, real);
    if (inside()) { moveInside(dt); roomFor(look.mode).maj(cockpitData(ts), ts); } else { const c = pilote?.camera?.(dt); if (c) moveFree(dt, c); else if (pilote) moveChase(dt); else moveCamera(dt); }
    pilote?.apres?.(Math.min(real, 0.1));
    if (view.meteo?.pret() && !view.sansSol && ts - view.shownAt > 4000 && !view.meteo.sols()) { view.sansSol = true; applyGround(); } // le sol n'a pas accepté nos lignes : brume habituelle de MapLibre
    if (view.meteo?.pret() && !view.m.repaint) view.m.repaint = true; // redessinée à chaque image : nuages et pluie bougent même quand l'avion est immobile
    prevoit();
    growTrail(ts);
    growWake();
    AVIONS3D.turnEngines(view, powerNow(), dt, inside());
    // Train sorti au sol et en finale. C'est une déduction : les données ne le disent pas.
    const out = pilote ? pilote.train() : pose.air < 0.99 || (pose.height != null && (pose.height < 60 || (pose.height < 500 && pose.vs < 200))) ? 1 : 0;
    view.gearOut += (out - view.gearOut) * part(dt, 0.8);
    foldGear();
    for (const g of view.stowed) g.visible = view.gearOut < 0.25;
    if (ts - slowAt > 60000 || !slowAt) { slowAt = ts; placeSun(); }
    updateHud(ts);
    keepSmooth(ts);
  }

  // Train qui se replie autour de son attache : la roue avant et le train des avions de combat ou des nacelles
  // d'hélice partent vers l'avant, les jambes principales se couchent vers le fuselage
  function foldGear() {
    const nez = view.gear.reduce((m, g) => Math.max(m, g.position.z), -1e9), t = 1 - view.gearOut, fold = t * t * (3 - 2 * t) * 1.5;
    for (const g of view.gear) {
      g.visible = view.gearOut > 0.03;
      const x = g.position.x, forward = Math.abs(x) < 0.25 || view.foldForward || (view.spinning.some((o) => /^helice/.test(o.name) && Math.abs(Math.abs(o.position.x) - Math.abs(x)) < 0.6));
      if (forward || g.position.z === nez) g.rotation.x = -fold; else g.rotation.z = -Math.sign(x) * fold;
    }
  }

  // Appareil trop lent (moins de 28 images par seconde pendant 4 secondes) : la carte est dessinée un
  // peu moins finement. Si cela n'accélère rien (économie d'énergie, fenêtre cachée…), l'image nette revient.
  // Au simulateur, la fluidité compte davantage : on réagit dès 50 images par seconde, plus vite et par petits
  // pas, et la finesse trouvée est gardée pour les vols suivants.
  let slowAt = 0, smooth = null, flightRatio = null;
  const PACE = { suivi: { every: 2000, fps: 28, gain: 1.25, step: 0.7 }, vol: { every: 1000, fps: 50, gain: 1.07, step: 0.84 } };
  const freshSmooth = () => ({ at: 0, n: 0, bad: 0, trial: null, notBefore: pilote ? 2500 : 5000 });
  const sharpest = () => Math.min(devicePixelRatio || 1, 2);
  // Simulateur : nuages et brume se calculent pour chaque point de l'image. Sur un grand écran très fin, on part de 3 millions de points
  const flightStart = () => flightRatio || Math.max(1, Math.sqrt(3e6 / Math.max(1, innerWidth * innerHeight)));
  function keepSmooth(ts) {
    const pace = pilote ? PACE.vol : PACE.suivi;
    smooth.n++;
    if (!smooth.at || ts - smooth.at < pace.every) { smooth.at ||= ts; return; }
    const fps = (smooth.n * 1000) / (ts - smooth.at), { trial } = smooth, ratio = view.m.getPixelRatio();
    smooth.at = ts; smooth.n = 0;
    if (trial) {
      if (++trial.n < 3) return; // le temps que l'image se stabilise
      if (fps < trial.fps * pace.gain) { view.m.setPixelRatio(trial.ratio); smooth.notBefore = ts - view.shownAt + 120000; }
      else if (pilote) flightRatio = ratio;
      smooth.trial = null;
    } else if (ts - view.shownAt > smooth.notBefore) {
      smooth.bad = fps < pace.fps ? smooth.bad + 1 : 0;
      const lowest = Math.max(0.75, sharpest() / 2);
      if (smooth.bad < 2 || ratio <= lowest) return;
      smooth.bad = 0;
      smooth.trial = { ratio, fps, n: 0 };
      view.m.setPixelRatio(Math.max(lowest, ratio * pace.step));
    }
  }

  let openedAt = 0;
  // Renvoie false si la 3D est impossible : le suivi se fait alors sur la carte normale
  // conduite : { pilote, modele } quand c'est le simulateur qui ouvre la vue
  let kept = null; // réglages de la vue, repris après le simulateur
  async function open(p, conduite = null) {
    const my = ++session;
    hex = conduite ? 'simulateur' : p.hex; // le simulateur ne se mélange jamais aux avions en direct
    pilote = conduite?.pilote || null;
    if (pilote) { kept ||= { ...opts }; Object.assign(opts, { k: 1, relief: true, ground: 'satellite' }); }
    phase = 'loading';
    openedAt = Date.now();
    S = []; T = 0; lag = 0; transit = 0; arrivals = []; pose = null; misses = 0; lost = false; outage = false; okAt = Date.now();
    err = { x: 0, y: 0, alt: 0 };
    Object.assign(radar, { nm: 40, fixe: false, at: 0, recu: 0, avions: [] });
    poll();
    const giveUp = new Promise((_, no) => { setTimeout(() => no(new Error('trop long')), LOAD_TIMEOUT_MS); });
    const L3 = await Promise.race([loadLibs(), giveUp]);
    if (my !== session) return true;
    let name = conduite?.modele || modelFor(p);
    const gltf = await Promise.race([loadModel(L3, name).catch(() => { name = 'narrow'; return loadModel(L3, name); }), giveUp]);
    if (my !== session) return true;

    // Compagnies régionales américaines : la photo dit pour qui vole l'avion, on l'attend un court instant
    if (!pilote && window.LIVREES?.partagee(airlineCode(p.ac))) {
      for (let i = 0; i < 20 && (photoCache.get(hex)?.loading || !photoCache.has(hex)); i++) await new Promise((ok) => { setTimeout(ok, 100); });
      if (my !== session) return true;
    }

    if (!ui) buildUi();
    const { THREE, maplibre } = L3;
    if (!S.length) addSample(sampleOf(p.ac, p.posTime), Date.now()); // pas encore de réponse : dernière position connue
    ui.root.hidden = false;
    document.body.classList.add('v3d-on');
    const m = new maplibre.Map({
      container: ui.map, interactive: false, attributionControl: false,
      style: { version: 8, sources: {}, layers: [{ id: 'vide', type: 'background', paint: { 'background-color': '#0b0d10' } }] },
      center: [p.ac.lon, p.ac.lat], zoom: 10, maxPitch: 180, maxZoom: 24, centerClampedToGround: false,
      canvasContextAttributes: { antialias: true }, pixelRatio: Math.min(sharpest(), pilote ? flightStart() : 2), fadeDuration: 200,
    });
    const o = { x: S[0].x, y: S[0].y, s: perMetre(S[0].lat) };
    view = { m, THREE, L3, meteo: pilote?.meteo?.(THREE) || null, ...buildScene(THREE), groundIds: [], tilt: 1, bearing: 0, s: o.s, eye: 1000, pxm: 0.001, origin: o, startT: T, past: [], live: [] };
    Object.assign(view, dressModel(THREE, gltf, p, name));
    // Ombres de l'avion sur lui-même (aile et dérive sur le fuselage)
    const { shadow } = view.sun, half = sizeM * 0.62;
    view.sun.castShadow = true;
    shadow.mapSize.setScalar(Math.min(innerWidth, innerHeight) < 600 ? 1024 : 2048);
    Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.1, far: sizeM * 3 });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.0005;
    shadow.normalBias = 0.05;
    view.plane.add(view.root);
    view.lights = buildLights(THREE, view.root);
    view.trail = new THREE.Group();
    for (const k of ['pastRibbon', 'oldRibbon', 'liveRibbon']) { view[k] = makeRibbon(THREE, 2.2); view[k].visible = false; view.trail.add(view[k]); }
    view.scene.add(view.trail);
    view.trail.visible = !pilote; // au simulateur, le trait passerait dans la caméra
    view.model = name;
    view.foldForward = view.mats.some((m) => m.name === 'peau');
    view.wake = buildWake(THREE);
    buildMarks(THREE, p.shape);
    await new Promise((ok) => { m.once('style.load', ok); });
    if (my !== session) return true;
    m.addLayer(skyLayer(), 'vide');
    m.addLayer({
      id: 'avion', type: 'custom', renderingMode: '3d',
      onAdd(_, gl) {
        sharpGround(gl);
        view.renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
        view.renderer.autoClear = false;
        view.renderer.shadowMap.enabled = true;
        view.renderer.shadowMap.type = THREE.PCFShadowMap;
        view.scene.environment = skyReflection(THREE, view.renderer);
        view.scene.environmentIntensity = 0.75;
      },
      render: drawScene,
    });
    for (const id of ['trace-passee', 'trace-recente']) {
      m.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000000', 'line-width': 3, 'line-opacity': 0.35 } }, 'avion');
    }
    applyGround();
    applyRelief();
    buildPast();
    ui.root.classList.toggle('pilote', Boolean(pilote));
    ui.fly.hidden = SANS_PILOTE.test(name);
    showControls(!pilote && (opts.panel ?? innerWidth > 1040), false);
    advance(0, 0);
    pilote?.debut(pose, view);
    hudAt = 0; updateHud(performance.now()); // valeurs affichées avant de mesurer la place libre
    measure();
    Object.assign(pad, { left: box.left, top: box.top, bottom: box.bottom });
    Object.assign(focus, { on: false, k: 0, x: 0, y: 0, z: 0 });
    Object.assign(look, { mode: 'dehors', side: 1 });
    ui.root.classList.remove('v3d-in'); ui.cut.classList.remove('on'); postJob = null;
    Object.assign(cam, { az: 0, azTo: opening(), angle: pilote ? 9 : 30, angleTo: pilote ? 9 : 14, hdg: headingOf(p.ac), lift: 0 });
    cam.distTo = startDist();
    cam.dist = cam.distTo * (pilote ? 1.6 : 4); // petite entrée en scène : la caméra s'approche
    phase = 'on';
    lastTs = 0; slowAt = 0; smooth = freshSmooth();
    view.shownAt = performance.now();
    syncControls();
    showMessage();
    raf = requestAnimationFrame(frame);
    return true;
  }

  function close() {
    if (phase === 'off') return;
    session++;
    phase = 'off';
    clearTimeout(pollTimer);
    clearTimeout(cutTimer);
    clearTimeout(radar.minuterie);
    cancelAnimationFrame(raf);
    document.body.classList.remove('v3d-on');
    if (ui) { ui.root.hidden = true; ui.root.classList.remove('pilote'); }
    pilote?.fin?.();
    pilote = null;
    if (kept) { Object.assign(opts, kept); kept = null; }
    if (view) {
      for (const mat of view.mats) mat.dispose();
      view.blur?.map.dispose();
      view.livery?.jette();
      view.wake?.jette();
      view.m.repaint = false;
      view.meteo?.jette();
      for (const r of Object.values(view.rooms || {})) r.jette();
      view.sun.shadow.map?.dispose();
      if (view.renderer) view.renderer.dispose();
      view.m.remove();
      view = null;
    }
  }

  // Flèches : tourner autour de l'avion ; + et − : zoomer
  document.addEventListener('keydown', (e) => {
    if (phase !== 'on' || pilote || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea, [contenteditable]')) return;
    const [a, b] = distRange();
    const moves = inside() ? {
      ArrowLeft: () => lookBy(6, 0), ArrowRight: () => lookBy(-6, 0), ArrowUp: () => lookBy(0, 4), ArrowDown: () => lookBy(0, -4), '+': () => fovBy(1 / 1.2), '-': () => fovBy(1.2),
    } : {
      ArrowLeft: () => { cam.azTo = turn(0, cam.azTo + 6); }, ArrowRight: () => { cam.azTo = turn(0, cam.azTo - 6); },
      ArrowUp: () => { cam.angleTo = clamp(cam.angleTo + 3, 4, 85); }, ArrowDown: () => { cam.angleTo = clamp(cam.angleTo - 3, 4, 85); },
      '+': () => { cam.distTo = clamp(cam.distTo / 1.25, a, b); }, '-': () => { cam.distTo = clamp(cam.distTo * 1.25, a, b); },
    };
    const move = moves[e.key === '=' ? '+' : e.key];
    if (!move) return;
    e.preventDefault();
    move();
    syncControls();
  });
  window.addEventListener('resize', () => { if (phase !== 'on') return; measure(); if (inside()) { const r = look.fovTo / look.base; look.base = baseFov(roomFor(look.mode)); look.fovTo = look.base * r; } });
  // Thème, unités ou fond de carte changés dans les réglages du site
  function refreshLook() {
    if (phase !== 'on') return;
    applyGround();
    syncControls();
    showMessage();
    hudAt = 0;
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden && phase !== 'off') poll(); });
  window.addEventListener('online', () => { if (phase !== 'off') poll(); });

  return {
    open, close, supported, refreshLook, loadMap, couchesFond, modelFor,
    // Pour le simulateur : hauteur du sol, changement de vue, ruban de couleur, calculs de carte
    outils: {
      groundAt, DEM_FIN, peinture, setMode, makeRibbon, mercX, mercY, lonOf, latOf, perMetre, pixel: () => view.pxm,
      oeil: () => regard().oeil, distance: () => (view.libre ? view.in.pos.length() : inside() ? sizeM : cam.dist), racine: () => ui.root, places: () => view.seats, mode: () => look.mode, regarde: lookAtControls, prochain: nextLook, taille: () => sizeM, recentre: () => { cam.azTo = 0; cam.angleTo = 9; cam.distTo = startDist(); },
    },
    // Où en est l'avion suivi : le simulateur peut prendre les commandes à cet instant
    etat: () => (phase === 'on' && pose && !pilote && !lost ? { lat: pose.lat, lon: pose.lon, z: pose.z, hdg: pose.hdg, gs: pose.gs || 0, vs: pose.vs, roll: pose.roll, ground: pose.ground, height: pose.height } : null),
    preload: (name) => { if (supported()) loadLibs().then((L3) => typeof name === 'string' && loadModel(L3, name)).catch(() => {}); },
    active: () => phase !== 'off', // le suivi 3D gère lui-même les demandes de positions
    visible: () => phase === 'on', // la vue 3D couvre la carte
  };
})();
