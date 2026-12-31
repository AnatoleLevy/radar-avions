// =====================================================================
//  La Terre en globe 3D (bouton « globe » à droite de la carte)
//
//  Chargé seulement au premier clic, avec MapLibre GL JS (libre, gratuit, sans clé),
//  déjà utilisé par le suivi en 3D.
//
//  Comment ça marche :
//   - Le globe se pose par-dessus la carte normale (Leaflet), qui reste ouverte dessous
//     et continue de demander les avions. Tant qu'il est affiché, il répond à sa place
//     quand la page demande « quel est le centre ? », « que voit-on ? » ou « va là-bas » :
//     recherche, fiches, filtres et compteur marchent donc sans changement.
//   - Les avions sont dessinés par MapLibre, avec les mêmes silhouettes que la carte.
//   - La nuit, les lumières des villes (image de la NASA) et l'atmosphère sont calculées
//     pour chaque point de l'écran, d'après la vraie position du Soleil.
//   - La station spatiale tourne à sa vraie altitude, au-dessus de tout.
//   - Les étoiles sont un décor : elles ne sont pas à leur vraie place.
// =====================================================================
'use strict';

window.GLOBE = (function () {
  const RAD = Math.PI / 180, RAYON_KM = 6371.0088;
  const ZMIN = 0.2, ZMAX = 9;   // plus près, la carte à plat est plus pratique
  const VITESSE = 5;            // rotation automatique, en degrés par seconde
  const NASA = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=VIIRS_Black_Marble&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90&FORMAT=image/jpeg';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const point = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Direction d'un lieu, vue du centre de la Terre (mêmes axes que MapLibre)
  const dir = (lat, lon) => { const c = Math.cos(lat * RAD); return [Math.sin(lon * RAD) * c, Math.sin(lat * RAD), Math.cos(lon * RAD) * c]; };
  const angle = (a, b) => Math.acos(clamp(point(a, b), -1, 1)) / RAD;

  const opts = { nuit: true, fond: 'satellite' };
  try { Object.assign(opts, JSON.parse(localStorage.getItem('radar-globe') || '{}')); } catch { /* réglages illisibles : valeurs par défaut */ }
  const garde = () => localStorage.setItem('radar-globe', JSON.stringify(opts));

  const ICONES = {
    carte: '<path d="M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.5v13M15 6.5v13"/>',
    tourne: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3.5v4h-4"/>',
    nuit: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
    fond: '<path d="M12 4l8 4.5-8 4.5-8-4.5zM4 12.5l8 4.5 8-4.5M4 16l8 4.5 8-4.5"/>',
    plus: '<path d="M12 6v12M6 12h12"/>', moins: '<path d="M6 12h12"/>',
  };
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

  let phase = 'off';      // 'off' | 'charge' | 'on'
  let session = 0;        // change à chaque ouverture et fermeture : les réponses en retard sont ignorées
  let m = null, ui = null, depart = null;
  let M = null, cam = null; // projection de la dernière image dessinée, et place de la caméra (rayon de la Terre = 1)
  let vue = null;         // partie visible, recalculée quand la vue change
  let tourne = false, enVol = false, raf = 0, tAvant = 0, tDessin = 0, tAvions = 0, tSync = 0, attente = 0;
  let imageNuit = null;   // gardée d'une ouverture à l'autre
  let orbite = null;      // trajectoire de la station : { at, points }

  // =====================================================================
  // Petits calculs
  // =====================================================================
  // Inverse d'une matrice 4 × 4 rangée par colonnes (null si impossible)
  function inverse(a) {
    const l = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => a[c * 4 + r]).concat([0, 1, 2, 3].map((c) => Number(c === r))));
    for (let c = 0; c < 4; c++) {
      let p = c;
      for (let r = c + 1; r < 4; r++) if (Math.abs(l[r][c]) > Math.abs(l[p][c])) p = r;
      if (!l[p][c]) return null;
      [l[c], l[p]] = [l[p], l[c]];
      const d = l[c][c];
      for (let k = 0; k < 8; k++) l[c][k] /= d;
      for (let r = 0; r < 4; r++) if (r !== c) { const f = l[r][c]; for (let k = 0; k < 8; k++) l[r][k] -= f * l[c][k]; }
    }
    const out = new Float32Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = l[r][4 + c];
    out.camera = [0, 1, 2].map((r) => l[r][6] / l[3][6]); // le point d'où partent tous les rayons
    return out;
  }
  // Direction du Soleil dans les axes du globe
  const soleil = () => { const s = ORBITE.zenith(issHeure()); return dir(s.lat, s.lon); };

  // Point de l'espace -> pixel ; w = 1 pour un point, 0 pour une direction (étoiles, Soleil)
  function pixel(v, w = 1) {
    if (!M) return null;
    const c = (i) => M[i] * v[0] + M[4 + i] * v[1] + M[8 + i] * v[2] + M[12 + i] * w, k = c(3);
    return k > 0 ? [((c(0) / k + 1) / 2) * ui.w, ((1 - c(1) / k) / 2) * ui.h] : null;
  }
  // Un point (en rayons de la Terre) est-il caché par la planète ?
  function cache(v) {
    const d = [v[0] - cam[0], v[1] - cam[1], v[2] - cam[2]], n = Math.hypot(...d), b = point(cam, d) / n, h2 = point(cam, cam) - b * b;
    return b < 0 && h2 < 1 && -b - Math.sqrt(1 - h2) < n - 1e-4;
  }
  const place = (lat, lon, altKm = 0) => {
    const k = 1 + altKm / RAYON_KM, v = dir(lat, lon).map((x) => x * k);
    return cache(v) ? null : pixel(v);
  };

  // =====================================================================
  // Le globe répond à la place de la carte à plat
  // =====================================================================
  // Partie visible : un cercle autour du centre, dont le rayon est mesuré sur les bords de l'écran
  function visible() {
    if (vue) return vue;
    const c = m.getCenter(), n = dir(c.lat, c.lng);
    let r = 1;
    for (const [x, y] of [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]) {
      const p = m.unproject([x * ui.w, y * ui.h]); // hors du globe : le point de l'horizon le plus proche
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) r = Math.max(r, angle(n, dir(p.lat, p.lng)));
    }
    r = Math.min(r + 0.5, 89);
    const pole = Math.abs(c.lat) + r >= 90, dLon = pole ? 180 : Math.asin(Math.min(1, Math.sin(r * RAD) / Math.cos(c.lat * RAD))) / RAD;
    const b = L.latLngBounds([Math.max(-90, c.lat - r), c.lng - dLon], [Math.min(90, c.lat + r), c.lng + dLon]);
    b.contains = (ll) => { const q = L.latLng(ll); return angle(n, dir(q.lat, q.lng)) <= r; };
    vue = { c, n, r, b };
    return vue;
  }
  const REPONSES = {
    getCenter: () => L.latLng(visible().c.lat, visible().c.lng),
    getZoom: () => m.getZoom() + 1, // les images de Leaflet font 256 pixels, celles de MapLibre 512
    getBounds: () => visible().b,
    flyTo: (ll, z, o) => va(ll, z, o), setView: (ll, z, o) => va(ll, z, o), panTo: (ll, o) => va(ll, null, o),
    panBy: () => map, setZoom: () => map,
    _enforcingBounds: true, // la carte cachée ne doit pas se recentrer toute seule
  };

  // Place prise par la fiche : à gauche sur un grand écran, en bas sur un téléphone
  const marge = () => {
    const ouverte = !els.panel.hidden, large = innerWidth > 760;
    return { top: 0, right: 0, left: ouverte && large ? 370 : 0, bottom: ouverte && !large ? Math.round(ui.h * (els.panel.classList.contains('mini') ? 0.12 : 0.5)) : 0 };
  };
  function va(ll, z, o = {}) {
    const p = L.latLng(ll), duree = (o?.duration ?? 0.8) * 1000, c = { center: [p.lng, p.lat], padding: marge() };
    if (Number.isFinite(z)) c.zoom = clamp(z - 1, ZMIN, ZMAX);
    fait(false);
    enVol = true;
    if (o?.easeLinearity === 1) m.easeTo({ ...c, duration: duree, easing: (t) => t }); // suivi régulier
    else if ('zoom' in c) m.flyTo({ ...c, duration: Math.max(1400, duree) });
    else m.easeTo({ ...c, duration: duree });
    return map;
  }

  // =====================================================================
  // Avions, trajets et aéroports
  // =====================================================================
  const points = (features) => ({ type: 'FeatureCollection', features });
  const lieu = (lat, lon, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties });

  const copie = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function icone(shape, couleur, creux) {
    const id = `${shape}|${couleur}|${creux ? HOLLOW_FILL() : ''}`;
    if (!m.hasImage(id)) {
      const c = planeSprite(shape, couleur, creux);
      copie.canvas.width = c.width; copie.canvas.height = c.height;
      copie.drawImage(c, 0, 0);
      m.addImage(id, copie.getImageData(0, 0, c.width, c.height), { pixelRatio: c.width / c.box });
    }
    return id;
  }
  function poseAvions() {
    if (phase !== 'on') return;
    tAvions = performance.now();
    const out = [];
    for (const p of planes.values()) {
      if (!p.shown) continue;
      const choisi = p.hex === selectedHex, alerte = hasAlert(p.ac), est = isEst(p.ac);
      const couleur = choisi && !alerte && settings.colorMode === 'uniform' && opts.fond === 'satellite' ? '#ffffff' : markerColor(p);
      out.push(lieu(p.dispLat, p.dispLon, {
        h: p.hex, i: icone(p.shape, couleur, est), r: headingOf(p.ac), t: (isGround(p.ac) ? 0.8 : 1) * (choisi || alerte ? 1.35 : 1),
        o: p.lost ? 0.4 : p.ac.approx && !est ? 0.75 : 1, z: choisi ? 2 : alerte ? 1 : 0,
      }));
    }
    m.getSource('avions').setData(points(out));
    m.getSource('trajets').setData(points(trajets()));
  }
  // Appelé par la page dès que la liste change ; regroupé pour ne pas tout redessiner dix fois de suite
  function avions() {
    if (phase !== 'on' || attente) return;
    attente = setTimeout(() => { attente = 0; poseAvions(); }, Math.max(0, 250 - (performance.now() - tAvions)));
  }

  // Trajets déjà dessinés sur la carte à plat, repris tels quels ; les longues lignes suivent la courbe de la Terre
  function trajets() {
    const out = [];
    for (const g of [trailLayer, routeLayer, myPosLayer]) {
      g?.eachLayer((l) => {
        const s = l.options;
        if (l instanceof L.CircleMarker) {
          if (!(l instanceof L.Circle)) { const q = l.getLatLng(); out.push(lieu(q.lat, q.lng, { c: s.fillColor, r: s.radius, b: s.color })); }
          return;
        }
        if (!(l instanceof L.Polyline)) return;
        const pts = l.getLatLngs(), c = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const suite = a && a.distanceTo(b) > 200000 ? greatCircle([a.lat, a.lng], [b.lat, b.lng], 64).slice(1) : [[b.lat, b.lng]];
          for (const [lat, lon] of suite) { // pas de saut à la ligne de changement de date
            const avant = c.length ? c[c.length - 1][0] : lon;
            c.push([lon + 360 * Math.round((avant - lon) / 360), lat]);
          }
        }
        if (c.length > 1) out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { c: s.color, e: s.weight, o: s.opacity, tirets: Boolean(s.dashArray) } });
      });
    }
    return out;
  }

  // Carnet de vols (carnet.js) : ses trajets et ses aéroports, tant qu'il est ouvert
  let ports = [];
  function poseCarnet() {
    if (phase !== 'on') return;
    const t = window.CARNET?.traces(), sombre = opts.fond === 'satellite' || effectiveTheme() === 'dark', c = sombre ? '#ffd23f' : '#b45309', fort = sombre ? '#ffffff' : '#15181c';
    ports = t ? t.ports : [];
    m.getSource('carnet').setData(points(t ? [
      ...t.lignes.map((l) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l.pts.map(([la, lo]) => [lo, la]) }, properties: { c: l.choisi ? fort : c, e: (l.choisi ? 3 : 2) + Math.min(l.n - 1, 4) * 0.5, z: l.choisi ? 1 : 0 } })),
      ...ports.map((p) => lieu(p.lat, p.lon, {})),
    ] : []));
    m.triggerRepaint();
  }

  const zoomVers = (...paires) => ['interpolate', ['linear'], ['zoom'], ...paires];
  function couches() {
    m.addSource('avions', { type: 'geojson', data: points([]) });
    m.addSource('trajets', { type: 'geojson', data: points([]) });
    m.addSource('aeroports', { type: 'geojson', data: points([]) });
    const ligne = (id, tirets) => ({
      id, type: 'line', source: 'trajets', filter: ['all', ['==', ['geometry-type'], 'LineString'], [tirets ? '==' : '!=', ['get', 'tirets'], true]],
      layout: { 'line-cap': tirets ? 'butt' : 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'c'], 'line-width': ['get', 'e'], 'line-opacity': ['get', 'o'], ...(tirets && { 'line-dasharray': [2, 2.5] }) },
    });
    m.addLayer(coucheCiel());
    m.addLayer({
      id: 'aeroports', type: 'circle', source: 'aeroports', minzoom: 2.6,
      paint: { 'circle-radius': zoomVers(2.6, 1, 6, TOUCH ? 4.5 : 3.5), 'circle-color': '#ffffff', 'circle-stroke-color': '#1b1f24', 'circle-stroke-width': zoomVers(2.6, 0.4, 6, 1.5), 'circle-pitch-alignment': 'map' },
    });
    const carnet = (id, paint) => ({ id, type: 'line', source: 'carnet', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'z'] }, paint: { 'line-color': ['get', 'c'], ...paint } });
    m.addSource('carnet', { type: 'geojson', data: points([]), tolerance: 0.1 });
    m.addLayer(carnet('carnet-halo', { 'line-width': 10, 'line-opacity': 0.18, 'line-blur': 4 }));
    m.addLayer(carnet('carnet', { 'line-width': ['get', 'e'] }));
    m.addLayer({ id: 'carnet-bouts', type: 'circle', source: 'carnet', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#ffffff', 'circle-stroke-color': '#15181c', 'circle-stroke-width': 1.5 } });
    m.addLayer(ligne('trajets', false));
    m.addLayer(ligne('trajets-tirets', true));
    m.addLayer({
      id: 'bouts', type: 'circle', source: 'trajets', filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'c'], 'circle-stroke-color': ['get', 'b'], 'circle-stroke-width': 2 },
    });
    m.addLayer({
      id: 'avions', type: 'symbol', source: 'avions',
      layout: {
        'icon-image': ['get', 'i'], 'icon-rotate': ['get', 'r'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map',
        'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'z'],
        'icon-size': zoomVers(0, ['*', 0.13, ['get', 't']], 1.5, ['*', 0.2, ['get', 't']], 3, ['*', 0.4, ['get', 't']], 5, ['*', 0.75, ['get', 't']], 7, ['get', 't']),
      },
      paint: { 'icon-opacity': ['get', 'o'] },
    });
    poseFond();
    poseAeroports();
  }
  function poseAeroports() {
    if (phase !== 'off') m?.getSource('aeroports')?.setData(points(settings.airports && !carnetOn() ? airportList.map((a) => lieu(a[5], a[6], { a: a[0] })) : []));
  }

  // Fond : photos satellite (noms de pays et de villes par-dessus la nuit), ou le plan choisi dans les réglages
  const defFond = () => (opts.fond === 'satellite' ? BASEMAPS.satellite : settings.basemap === 'satellite' ? BASEMAPS.osmfr : BASEMAPS[settings.basemap] || BASEMAPS.osmfr);
  function poseFond() {
    const def = defFond(), sat = opts.fond === 'satellite';
    for (const id of ui.fond || []) { m.removeLayer(id); m.removeSource(id); }
    ui.fond = Suivi3D.couchesFond(def).map(({ id, source, paint }, i) => {
      m.addSource(id, source);
      const noms = sat && i > 0;
      m.addLayer({ id, type: 'raster', source: id, paint: noms ? { ...paint, 'raster-opacity': zoomVers(1.2, 0, 2.2, 0.9) } : paint }, noms ? 'aeroports' : 'ciel-nuit');
      return id;
    });
    ui.attrib.innerHTML = `<a href="https://maplibre.org">MapLibre</a> | ${def.attribution}${opts.nuit ? ' | Nuit : <a href="https://nasa-gibs.github.io/gibs-api-docs/">NASA GIBS</a>' : ''} | <span></span>`;
    mentions();
  }
  const mentions = () => { const s = ui.attrib.lastElementChild; if (s.innerHTML !== sourceAttribution) s.innerHTML = sourceAttribution; };

  // =====================================================================
  // Nuit, lumières des villes et atmosphère
  // =====================================================================
  // Pour chaque pixel : où le regard touche-t-il la Terre, et quelle est là-bas la hauteur du Soleil ?
  function coucheCiel() {
    let prog, u, vao, tex = null;
    const compile = (gl, type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    return {
      id: 'ciel-nuit', type: 'custom', renderingMode: '2d',
      onAdd(_, gl) {
        prog = gl.createProgram();
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, `#version 300 es
          out vec2 p; void main() { p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`));
        gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
          precision highp float;
          uniform mat4 inv; uniform vec3 cam, sol; uniform float nuit, villes, finesse; uniform sampler2D lumieres;
          in vec2 p; out vec4 c;
          void main() {
            vec4 a = inv * vec4(p, 1., 1.);
            vec3 d = normalize(a.xyz / a.w - cam);
            float b = dot(cam, d), h2 = dot(cam, cam) - b * b, h = sqrt(max(h2, 0.));
            if (b > 0.) { c = vec4(0.); return; }
            float bord = clamp((1. - h) / max(fwidth(h), 1e-6) + .5, 0., 1.);
            vec3 n = normalize(cam + (-b - sqrt(max(1. - h2, 0.))) * d);
            float e = dot(n, sol);
            // Halo bleu autour de la planète, plus fort du côté du jour
            float jour = smoothstep(-.3, .25, e);
            float halo = exp(-max(h - 1., 0.) * finesse) * mix(.1, .85, jour);
            vec4 dehors = vec4(vec3(.34, .6, 1.) * halo, halo * .55);
            // Sur la Terre : voile bleu vers l'horizon, puis la nuit et ses villes
            float voile = pow(1. - abs(dot(n, d)), 3.5) * mix(.12, .6, jour);
            float k = nuit * (1. - smoothstep(-.2, .06, e)); // du coucher du Soleil à la nuit noire
            vec2 uv = vec2(atan(n.x, n.z) / 6.2831853 + .5, .5 - asin(clamp(n.y, -1., 1.)) / 3.1415927);
            vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= round(dx.x); dy.x -= round(dy.x); // sans couture à 180°
            vec3 l = textureGrad(lumieres, uv, dx, dy).rgb;
            float v = clamp((l.r + l.g) * .5 - l.b * .66, 0., 1.) * 4. * villes * k; // les villes sont jaunes, les terres bleutées
            vec3 rgb = mix(vec3(.008, .018, .055) * k * .84, vec3(.4, .64, 1.) * voile, voile) + vec3(1., .78, .46) * v;
            float al = max(k * .84, voile);
            // Lueur orange à la limite du jour et de la nuit
            float soir = nuit * exp(-pow((e + .02) / .05, 2.)) * .1;
            c = mix(dehors, vec4(rgb + vec3(1., .5, .2) * soir, al), bord);
          }`));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.warn('Globe, nuit :', gl.getProgramInfoLog(prog));
        u = Object.fromEntries(['inv', 'cam', 'sol', 'nuit', 'villes', 'finesse', 'lumieres'].map((n) => [n, gl.getUniformLocation(prog, n)]));
        vao = gl.createVertexArray();
      },
      render(gl, args) {
        const inv = inverse(args.defaultProjectionData.mainMatrix);
        if (!inv || !gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        M = Array.from(args.defaultProjectionData.mainMatrix);
        cam = inv.camera;
        gl.activeTexture(gl.TEXTURE0);
        if (!tex) { tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        if (imageNuit && !tex.pleine) {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imageNuit);
          gl.generateMipmap(gl.TEXTURE_2D);
          tex.pleine = true;
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, tex.pleine ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const z = m.getZoom();
        gl.useProgram(prog);
        gl.uniformMatrix4fv(u.inv, false, inv);
        gl.uniform3fv(u.cam, cam);
        gl.uniform3fv(u.sol, soleil());
        gl.uniform1f(u.nuit, opts.nuit ? (opts.fond === 'satellite' ? 1 : 0.7) : 0);
        gl.uniform1f(u.villes, clamp((7 - z) / 2, 0, 1)); // de très près, l'image serait floue
        gl.uniform1f(u.finesse, 26 * 2 ** clamp(z - 1.5, 0, 3));
        gl.uniform1i(u.lumieres, 0);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
      },
    };
  }
  function chargeNuit() {
    if (imageNuit || !opts.nuit) return;
    const grand = Math.min(innerWidth, innerHeight) > 600, i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => { imageNuit = i; m?.triggerRepaint(); };
    i.src = `${NASA}&WIDTH=${grand ? 4096 : 2048}&HEIGHT=${grand ? 2048 : 1024}`; // sans elle, la nuit reste simplement sombre
  }

  // =====================================================================
  // Étoiles et Soleil (derrière), station spatiale (devant)
  // =====================================================================
  const ETOILES = (() => {
    let g = 7;
    const alea = () => { g = (g * 16807) % 2147483647; return g / 2147483647; };
    return Array.from({ length: 6000 }, () => {
      const y = alea() * 2 - 1, a = alea() * 2 * Math.PI, r = Math.sqrt(1 - y * y);
      return { v: [r * Math.cos(a), y, r * Math.sin(a)], t: 0.35 + 1.1 * alea() ** 9, o: 0.12 + 0.75 * alea() ** 2 };
    });
  })();
  function dessineCiel() {
    const x = ui.ciel;
    x.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    x.clearRect(0, 0, ui.w, ui.h);
    x.fillStyle = '#fff';
    for (const e of ETOILES) {
      const q = pixel(e.v, 0);
      if (!q || q[0] < 0 || q[1] < 0 || q[0] > ui.w || q[1] > ui.h) continue;
      x.globalAlpha = e.o;
      x.beginPath(); x.arc(q[0], q[1], e.t, 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    const s = pixel(soleil(), 0);
    if (!s) return;
    const d = x.createRadialGradient(s[0], s[1], 0, s[0], s[1], 150);
    for (const [k, c] of [[0, '#fff'], [0.07, '#fffbe8'], [0.1, 'rgba(255,240,190,.5)'], [0.35, 'rgba(255,215,140,.12)'], [1, 'rgba(255,200,120,0)']]) d.addColorStop(k, c);
    x.fillStyle = d;
    x.fillRect(s[0] - 150, s[1] - 150, 300, 300);
  }

  const imgIss = new Image();
  imgIss.src = `data:image/svg+xml,${encodeURIComponent(ISS_SVG.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="168" ')
    .replace('<g ', '<style>.i-ombre path{fill:#0e1013;stroke:#0e1013;stroke-width:3;stroke-linejoin:round}.i-ailes path{fill:#d9962f;stroke:#6b430d;stroke-width:.7}.i-corps{fill:#f4f6f8}</style><g '))}`;
  let pxIss = null; // place de la station à l'écran, pour le clic
  function dessineDessus() {
    const x = ui.dessus;
    x.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    x.clearRect(0, 0, ui.w, ui.h);
    pxIss = null;
    if (!M) return;
    // Nom de l'avion choisi, et cercle autour des urgences
    for (const p of planes.values()) {
      const choisi = p.hex === selectedHex;
      if (!p.shown || !(choisi || hasAlert(p.ac))) continue;
      const q = place(p.dispLat, p.dispLon);
      if (!q) continue;
      x.strokeStyle = hasAlert(p.ac) ? ALERT_COLOR : '#ffffff';
      x.lineWidth = 2;
      x.beginPath(); x.arc(q[0], q[1], hasAlert(p.ac) ? 14 + 4 * Math.sin(performance.now() / 250) : 15, 0, 7); x.stroke();
      if (choisi || m.getZoom() > 3.5) etiquette(x, callsignOf(p.ac) || p.ac.r || p.hex.toUpperCase(), q[0], q[1] + 21);
    }
    const pris = [];
    for (const p of ports) { // codes des aéroports du carnet, les plus visités d'abord, sans se chevaucher
      const q = place(p.lat, p.lon);
      if (!q || pris.some((o) => Math.abs(o[0] - q[0]) < 36 && Math.abs(o[1] - q[1]) < 19)) continue;
      pris.push(q);
      etiquette(x, p.l[0], q[0], q[1] + 7);
    }
    if (!iss.orbite || !(settings.iss || iss.ouvert) || following || carnetOn()) return;
    const t0 = issHeure();
    if (!orbite || orbite.de !== iss.orbite || t0 - orbite.at > 20000) {
      const pts = [];
      for (let s = -1800; s <= 5580; s += 30) { const e = ORBITE.position(iss.orbite, t0 + s * 1000); pts.push([e.lat, e.lon, e.alt]); }
      orbite = { at: t0, de: iss.orbite, pts };
    }
    const e = ORBITE.position(iss.orbite, t0), ici = [e.lat, e.lon, e.alt], n = 60 + Math.floor((t0 - orbite.at) / 30000);
    const force = iss.ouvert ? 1 : 0.55;
    const trace = (pts) => {
      x.beginPath();
      let leve = true;
      for (const q of pts.map((a) => place(...a))) { if (!q) leve = true; else if (leve) { x.moveTo(...q); leve = false; } else x.lineTo(...q); }
      x.stroke();
    };
    x.lineCap = 'round';
    x.strokeStyle = '#7fd4ff';
    x.globalAlpha = 0.85 * force; x.lineWidth = 2.5; trace([...orbite.pts.slice(0, n), ici]);
    x.globalAlpha = 0.7 * force; x.lineWidth = 1.6; x.setLineDash([4, 6]); trace([ici, ...orbite.pts.slice(n + 1)]);
    x.setLineDash([]);
    const q = place(...ici), sol = place(e.lat, e.lon);
    x.globalAlpha = 1;
    if (!q) return;
    if (sol) { // le fil jusqu'au point survolé aide à voir qu'elle est loin au-dessus
      x.globalAlpha = 0.5; x.lineWidth = 1; x.beginPath(); x.moveTo(...sol); x.lineTo(...q); x.stroke();
      x.beginPath(); x.arc(sol[0], sol[1], 2, 0, 7); x.fillStyle = '#7fd4ff'; x.fill(); x.globalAlpha = 1;
    }
    const l = iss.ouvert ? 50 : 38, h = (l * 42) / 64;
    if (imgIss.complete) x.drawImage(imgIss, q[0] - l / 2, q[1] - h / 2, l, h);
    etiquette(x, 'ISS', q[0], q[1] + h / 2 + 2);
    pxIss = q;
  }
  function etiquette(x, texte, cx, haut) {
    x.font = '600 11px "IBM Plex Mono", ui-monospace, monospace';
    const l = x.measureText(texte).width + 10;
    x.fillStyle = 'rgba(14,16,19,.82)';
    x.beginPath(); x.roundRect(cx - l / 2, haut, l, 16, 4); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(texte, cx, haut + 8.5);
  }

  // =====================================================================
  // Animation
  // =====================================================================
  function image(ts) {
    raf = requestAnimationFrame(image);
    const dt = Math.min(0.1, (ts - tAvant) / 1000);
    tAvant = ts;
    if (tourne) {
      const c = m.getCenter();
      m.jumpTo({ center: [c.lng - VITESSE * dt, c.lat] });
      if (ts - tSync > 3000) { tSync = ts; map.fire('moveend'); } // les zones devant nous passent en premier
    } else if (ts - tDessin > 100) dessineDessus(); // la station avance même quand le globe est immobile
    if (ts - tAvions > (m.getZoom() > 5 ? 1000 : 2500)) { poseAvions(); mentions(); m.triggerRepaint(); }
  }
  function fait(on) { // rotation automatique
    tourne = on;
    if (on) { map.fire('dragstart'); tSync = 0; } // arrête le suivi en cours
    else if (ui) vue = null;
    ui?.boutons.tourne.classList.toggle('on', on);
    ui?.boutons.tourne.setAttribute('aria-pressed', String(on));
  }

  // =====================================================================
  // Page et gestes
  // =====================================================================
  function construit() {
    const root = Object.assign(document.createElement('section'), { id: 'globe', hidden: true });
    root.setAttribute('aria-label', 'La Terre en globe 3D');
    const b = (id, titre, d) => `<button type="button" data-b="${id}" title="${titre}" aria-label="${titre}">${svg(d)}</button>`;
    root.innerHTML = `<canvas></canvas><div class="globe-carte"></div><canvas></canvas><div class="globe-bulle plane-tip" hidden></div>
      <div class="globe-ctl"><div class="leaflet-bar">${b('carte', 'Revenir à la carte à plat', ICONES.carte)}</div>
        <div class="leaflet-bar">${b('tourne', 'Faire tourner la Terre', ICONES.tourne)}${b('nuit', 'Jour et nuit', ICONES.nuit)}${b('fond', 'Photos satellite ou plan', ICONES.fond)}</div>
        <div class="leaflet-bar carnet-ctl">${b('carnet', 'Mon carnet : les vols que j\'ai pris', '')}</div>
        <div class="leaflet-bar">${b('moi', 'Ma position', '')}</div>
        <div class="leaflet-bar">${b('plus', 'Zoomer', ICONES.plus)}${b('moins', 'Dézoomer', ICONES.moins)}</div></div>
      <div class="v3d-attrib"></div>`;
    document.body.append(root);
    const [c1, c2] = root.querySelectorAll('canvas');
    ui = { root, carte: root.querySelector('.globe-carte'), ciel: c1.getContext('2d'), dessus: c2.getContext('2d'), bulle: root.querySelector('.globe-bulle'), attrib: root.querySelector('.v3d-attrib'), boutons: {} };
    for (const e of root.querySelectorAll('[data-b]')) ui.boutons[e.dataset.b] = e;
    ui.boutons.moi.innerHTML = ICON_LOCATE;
    ui.boutons.carnet.innerHTML = ICON_CARNET;
    ui.boutons.moi.classList.add('locate-btn');
    const clic = {
      carte: () => ferme(), tourne: () => fait(!tourne), moi: () => locateMe(ui.boutons.moi), carnet: () => ouvreCarnet(),
      plus: () => m.zoomTo(Math.min(ZMAX, m.getZoom() + 1)), moins: () => m.zoomTo(Math.max(ZMIN, m.getZoom() - 1)),
      nuit: () => { opts.nuit = !opts.nuit; garde(); chargeNuit(); poseFond(); etats(); },
      fond: () => { opts.fond = opts.fond === 'satellite' ? 'plan' : 'satellite'; garde(); poseFond(); poseAvions(); poseCarnet(); etats(); },
    };
    root.querySelector('.globe-ctl').addEventListener('click', (e) => { const x = e.target.closest('[data-b]'); if (x && phase === 'on') clic[x.dataset.b](); });
    // La fiche s'ouvre ou se ferme : le globe se décale pour rester visible
    new MutationObserver(() => { if (phase === 'on' && !enVol) m.easeTo({ padding: marge(), duration: 500 }); }).observe(els.panel, { attributes: true, attributeFilter: ['hidden'] });
    addEventListener('resize', mesure);
  }
  function etats() {
    for (const [k, on] of [['nuit', opts.nuit], ['fond', opts.fond === 'satellite']]) { ui.boutons[k].classList.toggle('on', on); ui.boutons[k].setAttribute('aria-pressed', String(on)); }
  }
  function mesure() {
    if (phase === 'off') return;
    const r = ui.root.getBoundingClientRect();
    Object.assign(ui, { w: r.width, h: r.height, dpr: Math.min(devicePixelRatio || 1, 2) });
    for (const x of [ui.ciel, ui.dessus]) { x.canvas.width = Math.round(ui.w * ui.dpr); x.canvas.height = Math.round(ui.h * ui.dpr); }
    vue = null;
    if (M) { dessineCiel(); dessineDessus(); }
  }

  // Ce qu'il y a sous le pointeur : la station, un avion ou un aéroport
  function sous(pt) {
    if (pxIss && Math.hypot(pxIss[0] - pt.x, pxIss[1] - pt.y) < 26) return { iss: true };
    const r = TOUCH ? 14 : 6, boite = [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]];
    let mieux = null, dMin = Infinity;
    for (const f of m.queryRenderedFeatures(boite, { layers: ['avions', 'aeroports'] })) {
      const q = m.project(f.geometry.coordinates), d = Math.hypot(q.x - pt.x, q.y - pt.y) + (f.layer.id === 'aeroports' ? 6 : 0);
      if (d < dMin) { dMin = d; mieux = f.properties; }
    }
    if (mieux?.h) return planes.has(mieux.h) ? { p: planes.get(mieux.h) } : null;
    const a = mieux && airportList.find((x) => x[0] === mieux.a);
    return a ? { a } : null;
  }
  function gestes() {
    m.dragPan.enable({ maxSpeed: 700, deceleration: 2600, linearity: 0.3 }); // moins d'élan que d'habitude : un geste vif ferait un demi-tour de Terre
    m.on('render', () => { dessineCiel(); dessineDessus(); });
    m.on('move', () => { vue = null; });
    m.on('moveend', () => { vue = null; if (tourne) return; enVol = false; map.fire('moveend'); });
    m.on('dragstart', () => { map.fire('dragstart'); }); // on reprend la main : le suivi s'arrête
    for (const t of ['mousedown', 'touchstart', 'wheel']) m.on(t, () => { enVol = false; if (tourne) { fait(false); map.fire('moveend'); } });
    m.on('click', (e) => {
      const x = sous(e.point);
      ui.bulle.hidden = true;
      if (!x) return fermeFiche();
      if (x.iss) return issOuvre(false);
      if (x.p) return select(x.p.hex);
      atcFrom = null;
      return openAirport(x.a);
    });
    m.on('mousemove', (e) => {
      if (TOUCH) return;
      const x = tourne || m.isMoving() ? null : sous(e.point);
      m.getCanvas().style.cursor = x ? 'pointer' : '';
      ui.bulle.hidden = !x;
      if (!x) return;
      ui.bulle.innerHTML = x.iss ? `<b>ISS</b><span>${ISS_NOM}</span>` : x.a ? `<b>${esc(x.a[1] || x.a[0])}</b><span>${esc(x.a[2])}</span>`
        : `<b>${esc(callsignOf(x.p.ac) || x.p.ac.r || x.p.hex.toUpperCase())}</b><span>${esc(x.p.ac.t || '')} ${tipEnd(x.p.ac)}</span>`;
      ui.bulle.style.transform = `translate(${e.point.x}px, ${e.point.y - 16}px) translate(-50%, -100%)`;
    });
    m.on('mouseout', () => { ui.bulle.hidden = true; });
  }

  // =====================================================================
  // Ouvrir et fermer
  // =====================================================================
  async function ouvre({ anime = true } = {}) {
    if (phase !== 'off') return;
    phase = 'charge';
    const my = ++session;
    try {
      const maplibre = await Promise.race([Suivi3D.loadMap(), new Promise((_, non) => { setTimeout(() => non(new Error('trop long')), 25000); })]);
      if (my !== session) return;
      if (!ui) construit();
      ui.root.hidden = false;
      document.body.classList.add('globe-on');
      mesure();
      chargeNuit();
      const c = map.getCenter().wrap();
      // De quoi voir toute la planète, avec un peu de ciel autour
      const entier = clamp(Math.log2((1.04 * Math.PI * Math.min(ui.w, ui.h) * Math.cos(Math.min(60, Math.abs(c.lat)) * RAD)) / 512), ZMIN, 3);
      m = new maplibre.Map({
        container: ui.carte, attributionControl: false, minZoom: ZMIN, maxZoom: ZMAX, maxPitch: 70, fadeDuration: 0,
        center: anime ? [c.lng - 70, c.lat * 0.4] : [c.lng, c.lat], zoom: anime ? Math.max(ZMIN, entier - 0.9) : entier, pixelRatio: Math.min(devicePixelRatio || 1, 2),
        style: { version: 8, projection: { type: 'globe' }, sources: {}, layers: [] }, canvasContextAttributes: { antialias: true },
      });
      m.on('error', (e) => { if (!/tile|fetch|status|decod/i.test(String(e.error?.message))) console.warn('Globe :', e.error); });
      await new Promise((ok) => { m.once('style.load', ok); });
      if (my !== session) return;
      couches();
      gestes();
      etats();
      phase = 'on';
      if (baseGroup) map.removeLayer(baseGroup); // la carte cachée ne télécharge plus d'images
      Object.assign(map, REPONSES);
      depart = null;
      applyFilters();
      issBouge();
      semeMonde();
      window.CARNET?.dessine();
      raf = requestAnimationFrame(image);
      const but = { center: [c.lng, c.lat], zoom: entier, padding: marge() };
      if (anime) { enVol = true; m.easeTo({ ...but, duration: 2600, easing: (t) => 1 - (1 - t) ** 3 }); } else { m.jumpTo(but); }
      depart = { c, z: entier };
    } catch (e) {
      if (my === session) ferme();
      throw e;
    }
  }

  function ferme() {
    if (phase === 'off') return;
    const allume = phase === 'on', fin = allume && { c: m.getCenter(), z: m.getZoom() };
    session++;
    phase = 'off';
    cancelAnimationFrame(raf);
    clearTimeout(attente);
    attente = 0; enVol = false; M = cam = vue = pxIss = null; ports = [];
    if (ui) { fait(false); ui.root.hidden = true; ui.fond = null; ui.bulle.hidden = true; }
    document.body.classList.remove('globe-on');
    m?.remove();
    m = null;
    if (!allume) return;
    for (const k of Object.keys(REPONSES)) delete map[k];
    baseGroup?.addTo(map);
    // Globe déplacé : la carte à plat reprend au même endroit. Sinon, elle retrouve sa place d'avant
    const bouge = Math.abs(fin.z - depart.z) > 0.3 || angle(dir(fin.c.lat, fin.c.lng), dir(depart.c.lat, depart.c.lng)) > 3;
    if (bouge) map.setView([clamp(fin.c.lat, -80, 80), fin.c.lng], Math.max(map.getMinZoom(), Math.round((fin.z + 1) * 2) / 2), { animate: false, reset: true });
    else map.fire('moveend');
    issBouge();
    window.CARNET?.dessine();
  }

  return { ouvre, ferme, avions, actif: () => phase === 'on', refait: () => { if (phase === 'on') { poseFond(); poseAeroports(); poseAvions(); poseCarnet(); } },
    carnet: poseCarnet, decale: () => { if (phase === 'on') m.easeTo({ padding: marge(), duration: 300 }); } };
})();
