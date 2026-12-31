// =====================================================================
//  Radar Avions — programme principal de la page
// =====================================================================
'use strict';

const CFG = window.RADAR_CONFIG || {};
const AIRLINES = window.AIRLINES || {};
const SHAPES = window.PLANE_SHAPES;
const REFRESH_MS = Math.min(10, Math.max(5, Number(CFG.refreshSeconds) || 6)) * 1000;
const API = (CFG.apiBase || '').replace(/\/$/, '');
const MIN_CLIENT_GAP_MS = 1200; // jamais plus d'une demande par seconde
const MAX_DIST_NM = 250;
const FT_TO_M = 0.3048;
const KT_TO_KMH = 1.852;
const FPM_TO_KMH = 0.018288; // pieds par minute -> km/h
const PLANE_COLOR = '#f4c430';
// Avion choisi : blanc sur carte sombre, bleu nuit sur carte claire (le rouge est réservé aux urgences)
const selectColor = () => (document.documentElement.dataset.theme === 'light' ? '#14213d' : '#ffffff');
const ALERT_COLOR = '#ff2a2a';  // squawk 7500 / 7600 / 7700 ou urgence déclarée
const GROUND_COLOR = '#9aa0a6';

// ---------------------------------------------------------------------
// Éléments de la page
// ---------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const els = {
  map: $('map'), search: $('search'), results: $('search-results'), counter: $('counter'),
  status: $('status'), statusText: $('status-text'), toast: $('toast'),
  btnSettings: $('btn-settings'), settings: $('settings'), filterDot: $('filter-dot'),
  panel: $('panel'), panelStatic: $('panel-static'), panelLive: $('panel-live'), legend: $('legend'),
  fMin: $('f-min'), fMax: $('f-max'), fUnit: $('f-unit'), fAir: $('f-air'), fGround: $('f-ground'), fReset: $('f-reset'),
};

// ---------------------------------------------------------------------
// Réglages mémorisés dans le navigateur
// ---------------------------------------------------------------------
const settings = {
  units: localStorage.getItem('radar-units') || (CFG.defaultUnits === 'aero' ? 'aero' : 'metric'),
  // Apparence : 'dark', 'light' ou 'auto' (suit l'ordinateur). Reprend l'ancien réglage « carte claire » s'il existe.
  theme: localStorage.getItem('radar-theme')
    || (localStorage.getItem('radar-mapStyle') === 'light' ? 'light' : null)
    || (['dark', 'light', 'auto'].includes(CFG.theme) ? CFG.theme : CFG.mapStyle === 'light' ? 'light' : 'dark'),
  colorMode: localStorage.getItem('radar-colorMode') || (['altitude', 'category'].includes(CFG.colorMode) ? CFG.colorMode : 'uniform'),
  // Fond de carte choisi (voir BASEMAPS plus bas)
  basemap: localStorage.getItem('radar-basemap') || CFG.basemap || 'osmfr',
  // Points des aéroports sur la carte (affichés par défaut)
  airports: localStorage.getItem('radar-airports') !== '0',
  // Calque des aéroports dont on peut écouter la radio (masqué par défaut)
  atc: localStorage.getItem('radar-atc') === '1',
  // Avions au milieu de l'Atlantique, à une position estimée (affichés par défaut)
  ocean: localStorage.getItem('radar-ocean') !== '0',
  // Station spatiale internationale (affichée par défaut)
  iss: localStorage.getItem('radar-iss') !== '0',
};

// ---------------------------------------------------------------------
// Carte Leaflet + tuiles OpenStreetMap
// ---------------------------------------------------------------------
const map = L.map('map', {
  worldCopyJump: true, zoomControl: false,
  // Zoom plus progressif à la molette et au pincement (demi-niveaux)
  zoomSnap: 0.5, wheelPxPerZoomLevel: 90, wheelDebounceTime: 25,
  // On ne sort pas du monde en haut et en bas (pôles) ; de gauche à droite, la carte fait le tour.
  maxBounds: [[-85.05, -540], [85.05, 540]], maxBoundsViscosity: 1,
}).setView(
  [Number(CFG.startLat) || 48.85, Number(CFG.startLon) || 2.35],
  Number(CFG.startZoom) || 9
);
// Limite de dézoom : le plus petit zoom où le monde entier remplit encore la
// hauteur de l'écran (pas de bandes vides au-dessus et en dessous).
function updateMinZoom() {
  const h = map.getSize().y || window.innerHeight;
  const z = Math.max(1, Math.ceil(Math.log2(h / 256) * 2) / 2); // demi-niveaux, comme le zoom
  map.setMinZoom(z);
  if (map.getZoom() < z) map.setZoom(z);
}
updateMinZoom();
map.on('resize', updateMinZoom);
// ---------------------------------------------------------------------
// Fonds de carte (tous gratuits et sans clé). Chaque fond : une ou deux couches
// (le fond, puis éventuellement les noms par-dessus), sa mention obligatoire,
// son zoom maximal réel (au-delà, l'image est agrandie) et sa couleur de fond.
// ---------------------------------------------------------------------
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const OSM_COPY = '&copy; <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a>';
const BASEMAPS = {
  osmfr: {
    name: 'Plan en français', note: 'OSM France · assombri en mode sombre', fr: true, darkFilter: true, bg: '#f2efe9',
    layers: [{ url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', subdomains: 'abc', maxNativeZoom: 19 }],
    attribution: `${OSM_COPY}, fond <a href="https://www.openstreetmap.fr">OSM France</a>`,
  },
  'esri-dark': {
    name: 'Gris foncé', note: 'Esri · sobre, style radar', bg: '#262626',
    layers: [
      { url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 16 },
      { url: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 16 },
    ],
    attribution: 'Fond &copy; <a href="https://www.esri.com">Esri</a> et ses fournisseurs',
  },
  'esri-light': {
    name: 'Gris clair', note: 'Esri · très épuré', bg: '#e6e6e6',
    layers: [
      { url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 16 },
      { url: `${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 16 },
    ],
    attribution: 'Fond &copy; <a href="https://www.esri.com">Esri</a> et ses fournisseurs',
  },
  satellite: {
    name: 'Satellite', note: 'Esri · photos du monde entier', bg: '#0b0d10',
    layers: [
      { url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 19 },
      { url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 19 },
    ],
    attribution: 'Images &copy; <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics et autres',
  },
  ign: {
    name: 'Plan IGN', note: 'carte officielle française', fr: true, bg: '#f4f1ea',
    layers: [{ url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png', maxNativeZoom: 19 }],
    attribution: '&copy; <a href="https://www.ign.fr">IGN</a> – Géoplateforme',
  },
  hot: {
    name: 'Humanitaire', note: 'OSM France · coloré', bg: '#f2efe9',
    layers: [{ url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', subdomains: 'abc', maxNativeZoom: 19 }],
    attribution: `${OSM_COPY}, style Humanitarian OSM Team, hébergé par OSM France`,
  },
  topo: {
    name: 'Relief', note: 'OpenTopoMap · montagnes et forêts', bg: '#f2efe9',
    layers: [{ url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', subdomains: 'abc', maxNativeZoom: 17 }],
    attribution: `${OSM_COPY}, relief SRTM, style <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)`,
  },
};
// Secours si le fond choisi ne répond plus
const BASEMAP_FALLBACK = {
  name: 'OpenStreetMap', darkFilter: true, bg: '#f2efe9',
  layers: [{ url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxNativeZoom: 19 }],
  attribution: OSM_COPY,
};

let baseGroup = null;
let baseDef = null;       // fond réellement affiché (peut être le secours)
let baseId = null;        // fond choisi
let baseErrors = 0;
let baseLoads = 0;

function showBasemap(def) {
  if (baseGroup) map.removeLayer(baseGroup);
  baseErrors = 0;
  baseLoads = 0;
  baseDef = def;
  baseGroup = L.layerGroup();
  def.layers.forEach((l, i) => {
    const t = L.tileLayer(l.url, {
      subdomains: l.subdomains || 'abc', maxZoom: 19, maxNativeZoom: l.maxNativeZoom || 19,
      attribution: i === 0 ? def.attribution : '',
      keepBuffer: 4,            // garde plus de tuiles autour de l'écran : moins de vide en glissant
      updateWhenZooming: false, // ne charge les tuiles qu'à la fin du zoom (zoom plus fluide)
    });
    t.on('tileload', () => { baseLoads++; });
    t.on('tileerror', onBasemapError);
    baseGroup.addLayer(t);
  });
  baseGroup.addTo(map);
}

function setBasemap(id) {
  baseId = BASEMAPS[id] ? id : 'osmfr';
  showBasemap(BASEMAPS[baseId]);
}

// Beaucoup d'erreurs et presque aucune réussite : le serveur du fond est en panne
function onBasemapError() {
  baseErrors++;
  if (baseDef === BASEMAP_FALLBACK || baseErrors < 8 || baseErrors <= baseLoads * 2) return;
  const failed = baseDef.name;
  showBasemap(BASEMAP_FALLBACK);
  applyMapLook();
  showToast('warn', `<b>Fond « ${esc(failed)} » indisponible pour le moment.</b>`, 'Affichage de la carte OpenStreetMap habituelle à la place.');
  toastHoldUntil = Date.now() + 8000;
  toastTimer = setTimeout(() => hideToast(true), 8000);
}

// Assombrissement (seulement pour les fonds clairs prévus pour) et couleur de fond
function applyMapLook() {
  const dark = document.documentElement.dataset.theme === 'dark' && Boolean(baseDef && baseDef.darkFilter);
  els.map.classList.toggle('dark', dark);
  els.map.style.background = dark ? '' : (baseDef && baseDef.bg) || '';
}

setBasemap(settings.basemap);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(map);

const trailLayer = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);
let liveTrailLine = null;
let sourceAttribution = '';

function setSourceAttribution(name) {
  const links = {
    'adsb.fi': '<a href="https://adsb.fi">adsb.fi</a>',
    'adsb.lol': '<a href="https://adsb.lol">adsb.lol</a> (ODbL)',
    'airplanes.live': '<a href="https://airplanes.live">airplanes.live</a>',
  };
  const html = `Avions : ${links[name] || name} · Routes : <a href="https://www.adsbdb.com">adsbdb</a> · Photos : <a href="https://www.planespotters.net">planespotters</a>`;
  if (html === sourceAttribution) return;
  if (sourceAttribution) map.attributionControl.removeAttribution(sourceAttribution);
  map.attributionControl.addAttribution(html);
  sourceAttribution = html;
}
setSourceAttribution('adsb.fi');

// ---------------------------------------------------------------------
// État
// ---------------------------------------------------------------------
const planes = new Map();  // hex -> avion affiché
const trails = new Map();  // hex -> { trail, lastSeen } (garde la trace même hors zone)
let selectedHex = null;
let selectedAirport = null; // aéroport dont la fiche est ouverte
const filters = {
  minFt: null, maxFt: null, air: true, ground: true,
  cats: new Set(['airline', 'cargo', 'military', 'private', 'heli', 'other']), // catégories affichées
  airlines: new Set(), // compagnies choisies (vide = toutes)
};
let lastData = null;
const openSections = new Set(['aircraft', 'flight']);

// ---------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const nf4 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Indicatif nettoyé (certains avions envoient « @@@@@@@@ » quand il est vide)
const callsignOf = (ac) => (ac.flight || '').replace(/@/g, '').trim();
const isGround = (ac) => ac.alt_baro === 'ground';
const altFt = (ac) => (isGround(ac) ? 0 : isNum(ac.alt_baro) ? ac.alt_baro : isNum(ac.alt_geom) ? ac.alt_geom : null);
const headingOf = (ac) => [ac.track, ac.true_heading, ac.mag_heading, ac.nav_heading].find(isNum) ?? 0;
const metric = () => settings.units === 'metric';

function airlineOf(callsign) {
  const m = /^([A-Z]{3})\d/.exec(callsign || '');
  return m ? AIRLINES[m[1]] || null : null;
}

// Couleur selon l'altitude (pieds) : orange en bas -> vert -> bleu -> violet en haut
const ALT_STOPS = [[0, 15], [2000, 30], [6000, 55], [10000, 110], [20000, 175], [30000, 220], [40000, 285]];
function altColor(ft, ground) {
  if (ground) return GROUND_COLOR;
  if (!isNum(ft)) return '#9aa0a6';
  let h = ALT_STOPS[ALT_STOPS.length - 1][1];
  for (let i = 1; i < ALT_STOPS.length; i++) {
    const [a0, h0] = ALT_STOPS[i - 1];
    const [a1, h1] = ALT_STOPS[i];
    if (ft <= a1) { h = h0 + (h1 - h0) * Math.max(0, (ft - a0) / (a1 - a0)); break; }
  }
  return `hsl(${Math.round(h)}, 80%, 55%)`;
}

// Valeurs dans les deux systèmes d'unités : [principale, secondaire]
const vAlt = (ft) => (isNum(ft) ? (metric() ? [`${nf0.format(ft * FT_TO_M)} m`, `${nf0.format(ft)} ft`] : [`${nf0.format(ft)} ft`, `${nf0.format(ft * FT_TO_M)} m`]) : ['—', '']);
const vSpeed = (kt) => (isNum(kt) ? (metric() ? [`${nf0.format(kt * KT_TO_KMH)} km/h`, `${nf0.format(kt)} kt`] : [`${nf0.format(kt)} kt`, `${nf0.format(kt * KT_TO_KMH)} km/h`]) : ['—', '']);
function vVRate(fpm) {
  if (!isNum(fpm)) return ['—', ''];
  const sign = fpm > 0 ? '+' : fpm < 0 ? '−' : '';
  const a = Math.abs(fpm);
  return metric() ? [`${sign}${nf1.format(a * FPM_TO_KMH)} km/h`, `${sign}${nf0.format(a)} ft/min`] : [`${sign}${nf0.format(a)} ft/min`, `${sign}${nf1.format(a * FPM_TO_KMH)} km/h`];
}
const dual = ([a, b]) => (b ? `${a} <small>${b}</small>` : a);
const CARDINALS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const cardinal = (d) => CARDINALS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
const vHeading = (d) => (isNum(d) ? [`${String(Math.round(d) % 360).padStart(3, '0')}°`, cardinal(d)] : ['—', '']);
const altShort = (ft, ground) => (ground ? 'au sol' : !isNum(ft) ? '' : metric() ? `${nf0.format(ft * FT_TO_M)} m` : `${nf0.format(ft)} ft`);
const kmTxt = (km) => (metric() ? `${nf0.format(km)} km` : `${nf0.format(km / 1.852)} NM`);

const SQUAWKS = { '7500': 'Détournement', '7600': 'Panne radio', '7700': 'Urgence', '7000': 'VFR (Europe)', '1200': 'VFR (États-Unis)', '2000': 'Par défaut' };
const EMERGENCIES = { general: 'Urgence générale', lifeguard: 'Urgence médicale', minfuel: 'Carburant minimum', nordo: 'Panne radio', unlawful: 'Intervention illicite', downed: 'Avion en détresse', reserved: 'Code réservé' };

// ---------------------------------------------------------------------
// Explication courte d'une urgence. ATTENTION : l'ADS-B ne transmet que le
// code (et parfois le type d'urgence choisi par le pilote), jamais la cause
// précise. On explique donc le code et on décrit ce que montrent les données,
// sans rien inventer.
// ---------------------------------------------------------------------
const SQUAWK_INFO = {
  '7700': {
    title: 'Urgence générale',
    text: 'Le pilote signale un problème sérieux à bord et demande la priorité aux contrôleurs aériens.',
    causes: 'Causes fréquentes : malaise d\'un passager, problème technique (moteur, pressurisation, train d\'atterrissage), fumée en cabine, collision avec un oiseau. Beaucoup se terminent par un atterrissage normal.',
  },
  '7600': {
    title: 'Panne de radio',
    text: 'L\'équipage ne peut plus parler aux contrôleurs. Il suit alors une procédure fixée à l\'avance (route et altitude prévues).',
    causes: 'Souvent une panne d\'équipement ou une mauvaise fréquence radio ; la situation est en général sans danger pour les passagers.',
  },
  '7500': {
    title: 'Détournement',
    text: 'Code signalant une intervention illicite à bord (détournement).',
    causes: 'Ce code est extrêmement rare. Une erreur de saisie du pilote (7500 au lieu d\'un autre code) arrive parfois et est vite corrigée.',
  },
};
const EMERGENCY_INFO = {
  general: 'Le type d\'urgence n\'est pas précisé par l\'avion.',
  lifeguard: 'L\'avion indique une urgence médicale (passager malade ou vol sanitaire).',
  minfuel: 'L\'avion indique qu\'il a peu de carburant et doit atterrir rapidement.',
  nordo: 'L\'avion confirme une panne de radio.',
  unlawful: 'L\'avion indique une intervention illicite à bord.',
  downed: 'L\'avion indique être en détresse.',
};
const alertSince = new Map(); // hex -> heure à laquelle le code d'urgence a été vu pour la première fois

// Cap (en degrés) pour aller d'un point à un autre
function bearing(a, b) {
  const r = Math.PI / 180;
  const y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
const angleDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

// Ce que montrent les données de vol (indices, pas des certitudes)
function alertClues(p) {
  const ac = p.ac;
  const clues = [];
  const ground = isGround(ac);
  if (ground) clues.push('L\'avion est au sol : il a déjà atterri, ou l\'urgence est traitée à l\'aéroport.');
  else if (isNum(ac.alt_baro) && ac.alt_baro < 300 && (!isNum(ac.gs) || ac.gs < 50)) {
    clues.push('Altitude quasi nulle et vitesse faible ou inconnue : l\'avion est très probablement au sol.');
  }
  if (/^F-W/i.test(ac.r || '')) {
    clues.push('Immatriculation F-W… : avion d\'essai ou de livraison (souvent Airbus à Toulouse). Pendant les essais, un code d\'urgence est parfois affiché volontairement, sans réel danger.');
  }
  const vr = isNum(ac.baro_rate) ? ac.baro_rate : ac.geom_rate;
  if (!ground && isNum(vr) && vr < -1500) {
    const rate = metric() ? `${nf0.format(Math.abs(vr) * FT_TO_M)} m par minute` : `${nf0.format(Math.abs(vr))} ft par minute`;
    clues.push(`Descente rapide : environ ${rate}.`);
  }
  // Altitude perdue sur les 20 dernières minutes enregistrées
  const now = Date.now() / 1000;
  const recent = p.history.trail.filter((pt) => isNum(pt[4]) && now - pt[4] < 1200 && isNum(pt[2]));
  const alt = altFt(ac);
  if (!ground && recent.length && isNum(alt)) {
    const maxPt = recent.reduce((m, pt) => (pt[2] > m[2] ? pt : m));
    const lost = maxPt[2] - alt;
    if (lost > 8000) clues.push(`A perdu ${vAlt(lost)[0]} d'altitude en ${Math.max(1, Math.round((now - maxPt[4]) / 60))} min.`);
  }
  // Demi-tour ou déroutement, si la route habituelle est connue
  const r = routeCache.get(callsignOf(ac));
  if (!ground && r && !r.error && isNum(ac.track)) {
    const pos = [p.lat, p.lon];
    const o = [r.origin.latitude, r.origin.longitude];
    const d = [r.destination.latitude, r.destination.longitude];
    const toOrigin = angleDiff(ac.track, bearing(pos, o));
    const toDest = angleDiff(ac.track, bearing(pos, d));
    const fromOrigin = kmBetween(o, pos);
    const toDestKm = kmBetween(pos, d);
    const oCode = esc(r.origin.iata_code || r.origin.icao_code);
    const dCode = esc(r.destination.iata_code || r.destination.icao_code);
    // La route vient d'une base « habituelle » : elle peut être inversée ou différente aujourd'hui.
    // On ne parle de demi-tour que si l'avion est encore dans la première moitié du trajet.
    const reversed = toOrigin < 60 && toDest > 120 && toDestKm < fromOrigin;
    if (reversed) clues.push(`La route habituelle connue (${oCode} → ${dCode}) ne correspond pas à la direction de l'avion : aujourd'hui, il fait sans doute le trajet inverse ou un autre vol.`);
    else if (fromOrigin > 30 && toOrigin < 35 && toDest > 90) clues.push(`Se dirige vers son aéroport de départ (${oCode}) : probable demi-tour.`);
    else if (toDest < 45) clues.push(`Continue vers sa destination prévue (${dCode}).`);
    else if (toDest > 90 && toOrigin > 90) clues.push(`Ne se dirige ni vers ${oCode} ni vers ${dCode} : possible déroutement vers un autre aéroport.`);
    else clues.push(`Pas exactement en direction de ${dCode}, ce qui est courant : les avions suivent des couloirs aériens qui ne sont pas en ligne droite.`);
  }
  const since = alertSince.get(p.hex);
  if (since) clues.push(`Code repéré par l'application depuis ${new Date(since).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`);
  return clues;
}

// Recherche de la raison d'une urgence : presse et messages publics récents (la radio ne
// peut pas être transcrite de façon fiable). Numéros de vol, immatriculation et date.
function alertSearchHtml(p) {
  if (SIMU && p.hex === simuHex) return '<p class="fa-note">Simulation : ce vol n\'est pas vraiment en urgence, il n\'y a rien à chercher.</p>';
  const ac = p.ac;
  const cs = callsignOf(ac);
  const route = routeCache.get(cs);
  const ids = [...new Set([cs, route && route.callsign_iata, ac.r].filter(Boolean))];
  if (!ids.length) return '<p class="fa-note">Cet avion n\'émet ni numéro de vol ni immatriculation : impossible de chercher la raison.</p>';
  const names = ids.map((x) => `"${x}"`).join(' OR ');
  const since = new Date((alertSince.get(p.hex) || Date.now()) - 86400000).toISOString().slice(0, 10);
  const news = `https://www.google.com/search?tbm=nws&q=${encodeURIComponent(`(${names}) after:${since}`)}`;
  const posts = `https://x.com/search?f=live&q=${encodeURIComponent(`(${names}) since:${since}`)}`;
  return `<div class="fa-search"><a class="atc-open" href="${esc(news)}" target="_blank" rel="noopener noreferrer">Chercher la raison</a>
      <a class="atc-open plain" href="${esc(posts)}" target="_blank" rel="noopener noreferrer">Voir sur X</a></div>
    <p class="fa-note">L'avion ne transmet pas la cause. La presse ou la compagnie la publie souvent de quelques minutes à quelques heures plus tard. Sur X, les messages ne sont pas vérifiés.</p>`;
}

function alertExplanationHtml(p) {
  const ac = p.ac;
  const info = SQUAWK_INFO[ac.squawk];
  const em = realEmergency(ac);
  const title = info ? `Squawk ${ac.squawk} · ${info.title}` : `Urgence déclarée · ${EMERGENCIES[em] || em}`;
  const lines = [];
  if (info) lines.push(info.text);
  if (em && EMERGENCY_INFO[em] && !(em === 'nordo' && ac.squawk === '7600')) lines.push(EMERGENCY_INFO[em]);
  const clues = alertClues(p);
  return `<div class="fp-alert">
    <div class="fa-title">${esc(title)}</div>
    ${lines.map((l) => `<p>${esc(l)}</p>`).join('')}
    ${clues.length ? `<div class="fa-sub">Ce que montrent les données</div><ul>${clues.map((c) => `<li>${c}</li>`).join('')}</ul>` : ''}
    ${info ? `<p class="fa-causes">${esc(info.causes)}</p>` : ''}
    ${alertSearchHtml(p)}
  </div>`;
}

const hhmm = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dureeTxt = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
// Écart probable avec l'avion réel (km), d'après de vraies traversées du 22/12/2026 : environ 35 km par heure
// sans nouvelle quand la destination est connue ; sans elle, l'avion peut tourner et l'écart grandit plus vite.
const estErreur = (v) => Math.max(20, Math.round(((Date.now() - v.at) / 3600000) * (v.dest ? 35 : 100) / 10) * 10);
function estHtml(v) {
  return `<div class="fp-approx"><div class="fa-title">Position estimée</div>
    <p>Cet avion vole au large, là où les antennes gratuites ne captent presque rien. Dernière position reçue à ${hhmm(v.at)}, il y a ${dureeTxt(Date.now() - v.at)}.</p>
    <p>Depuis, le site prolonge sa route ${v.dest ? `vers ${esc(v.dest.ville || v.dest.code)}, sa destination habituelle` : 'tout droit, car sa destination est inconnue'}. Écart probable avec l'avion réel : environ ${estErreur(v)} km, parfois bien plus.</p></div>`;
}
function approxHtml(ac) {
  const how = ac.approx === 'last'
    ? `C'est sa dernière position GPS connue, vieille d'environ ${Math.max(1, Math.round((ac.approxAge || 0) / 60))} min : il a pu parcourir plus de 100 km depuis.`
    : 'Elle est estimée d\'après les antennes qui captent l\'avion en ce moment : l\'erreur peut dépasser 100 km.';
  return `<div class="fp-approx"><div class="fa-title">Position approximative</div>
    <p>Cet avion n'émet pas sa position GPS (c'est fréquent pour les avions militaires et gouvernementaux). On reçoit seulement son code, son indicatif et son altitude. ${how}</p>
    <p>Ni vitesse ni cap : impossible de suivre sa route avec précision. Le trait éventuel sur la carte montre seulement les moments où sa position GPS a été reçue.</p></div>`;
}

// Résumé d'une ligne (pour le message d'alerte)
function alertOneLiner(ac) {
  const info = SQUAWK_INFO[ac.squawk];
  if (info) return info.text;
  const em = realEmergency(ac);
  return (em && EMERGENCY_INFO[em]) || 'Urgence déclarée par l\'avion.';
}
const CATEGORIES = { A0: 'Non précisée', A1: 'Léger (< 7 t)', A2: 'Petit (7–34 t)', A3: 'Gros (34–136 t)', A4: 'Gros, forte turbulence', A5: 'Très gros (> 136 t)', A6: 'Haute performance', A7: 'Hélicoptère', B1: 'Planeur', B2: 'Ballon', B3: 'Parachutiste', B4: 'ULM', B6: 'Drone', B7: 'Engin spatial', C1: 'Véhicule d\'urgence', C2: 'Véhicule de service', C3: 'Obstacle' };
const MSG_TYPES = { adsb_icao: 'ADS-B', adsb_icao_nt: 'ADS-B (non transpondeur)', adsr_icao: 'ADS-R', tisb_icao: 'TIS-B', tisb_trackfile: 'TIS-B', tisb_other: 'TIS-B', adsc: 'ADS-C (satellite)', mlat: 'MLAT', mode_s: 'Mode S', adsb_other: 'ADS-B anonyme', adsr_other: 'ADS-R anonyme', other: 'Autre', unknown: 'Inconnu' };
// Urgence = squawk 7500/7600/7700, ou type d'urgence choisi par le pilote
// (« reserved » est une valeur technique inutilisée : ce n'est pas une urgence)
const realEmergency = (ac) => (ac.emergency && !['none', 'reserved'].includes(ac.emergency) ? ac.emergency : null);
const hasAlert = (ac) => Boolean(realEmergency(ac)) || ['7500', '7600', '7700'].includes(ac.squawk);

// ---------------------------------------------------------------------
// Catégories : ligne, cargo, militaire, affaires/privé, hélicoptère, autre
// ---------------------------------------------------------------------
const CATS = {
  airline: { label: 'Ligne (passagers)', short: 'Ligne', color: '#f4c430' },
  cargo: { label: 'Cargo', short: 'Cargo', color: '#c38bff' },
  military: { label: 'Militaire', short: 'Militaire', color: '#7fd36b' },
  private: { label: 'Affaires et privé', short: 'Affaires, privé', color: '#5ec8f2' },
  heli: { label: 'Hélicoptères', short: 'Hélicoptères', color: '#ff9f43' },
  other: { label: 'Autres / inconnus', short: 'Autres', color: '#9aa0a6' },
};
// Compagnies uniquement cargo (préfixe de l'indicatif)
const CARGO_OPS = new Set(['FDX', 'UPS', 'CLX', 'GEC', 'BOX', 'BCS', 'DHK', 'DAE', 'ABR', 'TAY', 'NPT', 'SWT', 'CKS', 'GTI', 'ABW', 'CAO', 'CKK', 'MPH', 'ICV', 'AHK', 'BBD']);
// Indicatifs d'armées de l'air (en plus du drapeau « militaire » fourni par adsb.fi)
const MIL_OPS = new Set(['CTM', 'FAF', 'RCH', 'RRR', 'GAF', 'IAM', 'BAF', 'CFC', 'ASY', 'AME', 'PLF', 'NAF', 'SUI']);
// Exploitants d'avions d'affaires (classés « Affaires et privé », pas « Ligne »)
const BIZ_OPS = new Set(['NJE', 'EJA', 'VJT', 'AHO', 'SYB', 'TAG', 'LXJ']);
const AIRLINER_SHAPES = new Set(['narrow', 'wide', 'jumbo4', 'b747', 'b777', 'a350', 'quad4', 'tri', 'rearjet', 'turboprop']);

const tipEnd = (ac) => (ac.approx === 'est' ? 'position estimée' : altShort(altFt(ac), isGround(ac)));
const airlineCode = (ac) => { const m = /^([A-Z]{3})\d/.exec(callsignOf(ac)); return m ? m[1] : null; };

function categoryOf(ac) {
  const code = airlineCode(ac);
  const shape = SHAPES.shapeOf(ac);
  if ((isNum(ac.dbFlags) && ac.dbFlags & 1) || MIL_OPS.has(code) || ['fighter', 'b52', 'b1', 'b2', 'u2'].includes(shape)) return 'military';
  if (shape === 'heli') return 'heli';
  if (shape === 'vehicle') return 'other';
  if ((code && CARGO_OPS.has(code)) || /cargo|freight/i.test(ac.ownOp || '')) return 'cargo';
  if (code && BIZ_OPS.has(code)) return 'private';
  if (['bizjet', 'light', 'glider', 'trainer'].includes(shape)) return 'private';
  if (code && AIRLINER_SHAPES.has(shape)) return 'airline';
  if (!code && shape === 'turboprop') return 'private'; // bimoteur à hélices sans compagnie
  return 'other';
}

// Nom d'une compagnie à partir de son préfixe (liste locale, sinon route connue)
function airlineName(code) {
  if (AIRLINES[code]) return AIRLINES[code];
  for (const [cs, r] of routeCache) if (cs.startsWith(code) && r.airline && r.airline.name) return r.airline.name;
  return code;
}

const ICON_CARNET = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="8" width="16" height="11.5" rx="2"/><path d="M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2M4 13h16M12 11.8v2.4"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const ICON_SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.8 7.4L12 3.2l4.2 4.2"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>';
const ICON_LOCATE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>';

// ---------------------------------------------------------------------
// Icônes des avions (silhouettes dans shapes.js)
// ---------------------------------------------------------------------
function makeIcon(shape) {
  const s = SHAPES.size(shape);
  return L.divIcon({
    className: 'plane-icon',
    html: `<div class="plane" style="width:${s}px;height:${s}px">${SHAPES.svgOf(shape)}</div><div class="lbl"></div>`,
    iconSize: [s, s],
    iconAnchor: [s / 2, s / 2],
  });
}

// Logo de la compagnie (service gratuit pics.avs.io, à partir du code IATA à 2 lettres)
const AIRLINE_IATA = window.AIRLINE_IATA || {};
function iataOf(cs) {
  const m = /^([A-Z]{3})\d/.exec(cs || '');
  if (!m) return null;
  const r = routeCache.get(cs);
  return (r && r.airline && r.airline.iata) || AIRLINE_IATA[m[1]] || null;
}
const logoUrl = (iata) => `https://pics.avs.io/200/60/${encodeURIComponent(iata)}.png`;

// Texte court de l'urgence : « 7700 · Urgence », « 7600 · Panne radio »…
function alertText(ac) {
  if (['7500', '7600', '7700'].includes(ac.squawk)) return { code: ac.squawk, label: SQUAWKS[ac.squawk] };
  if (realEmergency(ac)) return { code: 'SOS', label: EMERGENCIES[ac.emergency] || 'Urgence' };
  return null;
}

// Étiquette au-dessus de l'avion : alerte d'urgence, sinon logo, sinon numéro de vol
function labelHtml(ac) {
  const cs = callsignOf(ac);
  const text = esc(cs || ac.r || '');
  const al = alertText(ac);
  if (al) return `<i>${esc(al.code)}</i><em>${esc(al.label)}</em>${text ? `<b>${text}</b>` : ''}`;
  const iata = iataOf(cs);
  if (iata) return `<img src="${logoUrl(iata)}" alt="${esc(airlineOf(cs) || '')}" onerror="this.parentNode.classList.add('nologo')"><b>${text}</b>`;
  return text ? `<b>${text}</b>` : '';
}

function updateLabel(p, el) {
  const cs = callsignOf(p.ac);
  const key = `${cs}|${iataOf(cs)}|${p.ac.r || ''}|${p.ac.squawk || ''}|${p.ac.emergency || ''}`;
  if (key === p.lblKey) return;
  p.lblKey = key;
  const lbl = el.querySelector('.lbl');
  if (!lbl) return;
  const html = labelHtml(p.ac);
  lbl.className = 'lbl' + (hasAlert(p.ac) ? ' alert' : html.startsWith('<img') ? ' logo' : ' txt') + (html ? '' : ' empty');
  lbl.innerHTML = html;
}

function createMarker(p) {
  p.shape = SHAPES.shapeOf(p.ac);
  p.marker = L.marker([p.dispLat, p.dispLon], { icon: makeIcon(p.shape), keyboard: false, riseOnHover: true });
  p.marker.on('click', (e) => { L.DomEvent.stopPropagation(e); select(p.hex); });
  p.marker.bindTooltip(() => {
    const ac = p.ac;
    return `<b>${esc(callsignOf(ac) || ac.r || ac.hex.toUpperCase())}</b><span>${esc(ac.t || '')} ${tipEnd(ac)}</span>`;
  }, { direction: 'top', offset: [0, -SHAPES.size(p.shape) / 2], className: 'plane-tip' });
  p.shown = false; // passe les filtres (visible)
  p.dom = false;   // icône HTML présente sur la carte (sinon dessinée sur le canvas)
  p.styleKey = '';
}

// ---------------------------------------------------------------------
// Beaucoup d'avions à l'écran : on les dessine tous sur UNE seule image (canvas)
// au lieu de milliers d'éléments séparés (28 éléments HTML par avion), bien plus
// fluide. L'avion choisi et les urgences restent des icônes HTML (animations,
// étiquette). Sous 300 avions visibles, tout redevient HTML (logos des compagnies).
// ---------------------------------------------------------------------
const CANVAS_ON = 400, CANVAS_OFF = 300;
let canvasMode = false;
map.createPane('planeCanvas');
map.getPane('planeCanvas').style.zIndex = 590; // au-dessus des aéroports, sous les icônes HTML
map.getPane('planeCanvas').style.pointerEvents = 'none';

// Image toute prête d'un avion (forme + couleur), réutilisée pour tous les avions pareils
const spriteCache = new Map();
// creux : silhouette vide, pour les positions estimées
const HOLLOW_FILL = () => (document.documentElement.dataset.theme === 'light' ? '#ffffff' : '#15181c');
function planeSprite(shape, color, creux = false) {
  const dpr = window.devicePixelRatio || 1;
  const key = `${shape}|${color}|${dpr}|${creux ? HOLLOW_FILL() : ''}`;
  let c = spriteCache.get(key);
  if (c) return c;
  if (spriteCache.size > 800) spriteCache.clear();
  const s = SHAPES.size(shape), pad = 3;
  c = document.createElement('canvas');
  c.width = c.height = Math.ceil((s + pad * 2) * dpr);
  c.box = s + pad * 2;
  const x = c.getContext('2d');
  x.scale(dpr, dpr);
  x.translate(pad, pad);
  x.scale(s / 64, s / 64);
  const paths = SHAPES.pathsOf(shape).map((d) => new Path2D(d));
  // Contour sombre avec une petite ombre, puis la couleur par-dessus (comme les icônes HTML)
  x.shadowColor = 'rgba(0,0,0,.45)';
  x.shadowOffsetY = dpr;
  x.shadowBlur = dpr;
  x.fillStyle = x.strokeStyle = creux ? color : '#0e1013';
  x.lineWidth = creux ? 5 : 2.8;
  x.lineJoin = 'round';
  for (const p of paths) { x.fill(p); x.stroke(p); }
  x.shadowColor = 'transparent';
  x.fillStyle = creux ? HOLLOW_FILL() : color;
  for (const p of paths) x.fill(p);
  spriteCache.set(key, c);
  return c;
}

const PlaneCanvas = L.Layer.extend({
  onAdd(m) {
    this._c = L.DomUtil.create('canvas', 'plane-canvas leaflet-zoom-animated', m.getPane('planeCanvas'));
    this._ctx = this._c.getContext('2d');
    this.hits = [];
    m.on('moveend viewreset resize', this._reset, this);
    m.on('move', this._onMove, this);
    m.on('zoomanim', this._anim, this);
    m.on('zoomstart', this._zs, this);
    m.on('zoomend moveend', this._ze, this);
    this._reset();
  },
  onRemove(m) {
    m.off('moveend viewreset resize', this._reset, this);
    m.off('move', this._onMove, this);
    m.off('zoomanim', this._anim, this);
    m.off('zoomstart', this._zs, this);
    m.off('zoomend moveend', this._ze, this);
    L.DomUtil.remove(this._c);
  },
  // Pendant un glissement, on redessine au plus une fois par image
  _zs() { this._zooming = true; },
  _ze() { this._zooming = false; },
  _onMove() {
    const m = this._map;
    if (m._animatingZoom) return; // zoom animé en CSS : c'est _anim qui s'en occupe
    // Vol vers un avion (flyTo) ou pincement : la carte change à chaque image. On redessine
    // tout de suite, sinon les avions restent collés à l'écran et semblent voyager avec elle
    if (this._zooming) { this._reset(); return; }
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; if (this._map && !this._map._animatingZoom) this._reset(); });
  },
  _reset() {
    const m = this._map, size = m.getSize(), dpr = window.devicePixelRatio || 1;
    this._origin = m.containerPointToLayerPoint([0, 0]).round();
    L.DomUtil.setPosition(this._c, this._origin);
    this._zoom = m.getZoom();
    this._center = m.getCenter();
    if (this._w !== size.x || this._h !== size.y || this._dpr !== dpr) {
      this._w = size.x; this._h = size.y; this._dpr = dpr;
      this._c.width = Math.round(size.x * dpr);
      this._c.height = Math.round(size.y * dpr);
      this._c.style.width = `${size.x}px`;
      this._c.style.height = `${size.y}px`;
    }
    this.draw();
  },
  // Animation de zoom : on agrandit l'image en attendant de la redessiner
  _anim(e) {
    const m = this._map, scale = m.getZoomScale(e.zoom, this._zoom);
    const offset = m.getSize().multiplyBy(-0.5 * scale).add(m.project(this._center, e.zoom)).subtract(m._getNewPixelOrigin(e.center, e.zoom));
    L.DomUtil.setTransform(this._c, offset, scale);
  },
  draw() {
    if (!this._map) return;
    const ctx = this._ctx, dpr = this._dpr, o = this._origin, m = this._map;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this._c.width, this._c.height);
    this.hits = [];
    if (!canvasMode || replay.active || globeOn()) return;
    const fade = els.map.classList.contains('stale') ? 0.45 : 1;
    for (const p of planes.values()) {
      if (!p.shown || p.dom) continue;
      const pt = m.latLngToLayerPoint([p.dispLat, p.dispLon]);
      const x = pt.x - o.x, y = pt.y - o.y;
      if (x < -30 || y < -30 || x > this._w + 30 || y > this._h + 30) continue;
      const color = markerColor(p);
      const spr = planeSprite(p.shape, color, isEst(p.ac));
      const sc = isGround(p.ac) ? 0.85 : 1;
      const rad = (headingOf(p.ac) * Math.PI) / 180;
      const cos = Math.cos(rad) * sc * dpr, sin = Math.sin(rad) * sc * dpr;
      ctx.globalAlpha = (p.lost ? 0.4 : p.ac.approx && !isEst(p.ac) ? 0.75 : 1) * fade;
      ctx.setTransform(cos, sin, -sin, cos, x * dpr, y * dpr);
      ctx.drawImage(spr, -spr.box / 2, -spr.box / 2, spr.box, spr.box);
      const r = (SHAPES.size(p.shape) / 2) * sc;
      if (p.ac.approx && !isEst(p.ac)) { // position approximative : cercle en pointillés
        ctx.setTransform(dpr, 0, 0, dpr, x * dpr, y * dpr);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      this.hits.push({ x, y, r, p });
    }
    ctx.globalAlpha = 1;
  },
  // Avion sous le pointeur (ou le doigt)
  hit(containerPoint) {
    if (!this._origin || !this.hits.length) return null;
    const lp = this._map.containerPointToLayerPoint(containerPoint);
    const x = lp.x - this._origin.x, y = lp.y - this._origin.y;
    const extra = TOUCH ? 10 : 3;
    let best = null, bestD = Infinity;
    for (const h of this.hits) {
      const d = (h.x - x) ** 2 + (h.y - y) ** 2;
      if (d < bestD && d <= (h.r + extra) ** 2) { best = h.p; bestD = d; }
    }
    return best;
  },
});
const planeLayer = new PlaneCanvas().addTo(map);

// Survol et clic des avions dessinés sur le canvas
const canvasTip = L.tooltip({ direction: 'top', className: 'plane-tip' });
let hoverPlane = null;
map.on('mousemove', (e) => {
  const p = canvasMode && !planeLayer._zooming ? planeLayer.hit(e.containerPoint) : null;
  if (p === hoverPlane) { if (p) canvasTip.setLatLng([p.dispLat, p.dispLon]); return; }
  hoverPlane = p;
  els.map.classList.toggle('plane-hover', !!p);
  if (!p) { canvasTip.remove(); return; }
  const ac = p.ac;
  canvasTip.options.offset = [0, -SHAPES.size(p.shape) / 2];
  canvasTip.setLatLng([p.dispLat, p.dispLon])
    .setContent(`<b>${esc(callsignOf(ac) || ac.r || ac.hex.toUpperCase())}</b><span>${esc(ac.t || '')} ${tipEnd(ac)}</span>`)
    .addTo(map);
});
map.on('mouseout zoomstart', () => { hoverPlane = null; canvasTip.remove(); els.map.classList.remove('plane-hover'); });
map.on('click', (e) => {
  if (!canvasMode) return;
  const p = planeLayer.hit(e.containerPoint);
  if (!p) return;
  e.planeHit = true; // empêche la fermeture de la fiche (voir plus bas)
  hoverPlane = null; canvasTip.remove();
  select(p.hex);
});

// Position estimée au-dessus de l'océan : silhouette creuse grise, dans tous les modes de couleur
const isEst = (ac) => ac.approx === 'est';
// La Terre en globe 3D (globe.js, chargé au premier clic) est-elle affichée par-dessus la carte ?
const globeOn = () => Boolean(window.GLOBE?.actif());
const carnetOn = () => Boolean(window.CARNET?.ouvert());
const EST_COLOR = () => (document.documentElement.dataset.theme === 'light' ? '#6b7785' : '#b4bfcc');
function markerColor(p) {
  const ac = p.ac;
  if (hasAlert(ac)) return ALERT_COLOR; // l'urgence passe avant tout, dans tous les modes
  if (isEst(ac) && p.hex !== selectedHex) return EST_COLOR();
  if (settings.colorMode === 'altitude') return altColor(altFt(ac), isGround(ac));
  if (settings.colorMode === 'category') return CATS[categoryOf(ac)].color;
  if (p.hex === selectedHex) return selectColor();
  return isGround(ac) ? GROUND_COLOR : PLANE_COLOR;
}

// Met à jour couleur, orientation et état de l'icône (seulement si quelque chose a changé)
function styleMarker(p) {
  if (!p.marker) return;
  const ac = p.ac;
  const shape = SHAPES.shapeOf(ac);
  if (shape !== p.shape) { // le type d'appareil est parfois connu après coup
    p.shape = shape;
    p.marker.setIcon(makeIcon(shape));
    p.styleKey = '';
    p.lblKey = '';
  }
  const el = p.marker.getElement();
  if (!el) return;
  updateLabel(p, el);
  el.classList.toggle('is-selected', p.hex === selectedHex);
  const alert = hasAlert(ac);
  el.classList.toggle('is-alert', alert);
  // Au premier plan : l'avion choisi, puis les avions en urgence
  const z = p.hex === selectedHex ? 20000 : alert ? 10000 : 0;
  if (p.zOffset !== z) { p.zOffset = z; p.marker.setZIndexOffset(z); }
  const color = markerColor(p);
  const rot = Math.round(headingOf(ac));
  const cls = ['plane', ac.approx && 'approx', isEst(ac) && 'estimated', isGround(ac) && 'ground', p.hex === selectedHex && 'selected', settings.colorMode !== 'uniform' && 'alt-mode', hasAlert(ac) && 'emergency', p.lost && 'lost'].filter(Boolean).join(' ');
  const key = `${color}|${rot}|${cls}`;
  if (key === p.styleKey) return;
  p.styleKey = key;
  const div = el.firstChild;
  div.className = cls;
  div.style.color = color;
  const svg = div.firstChild;
  const prev = p.rotation ?? rot; // on tourne par le plus court chemin
  p.rotation = prev + ((((rot - (prev % 360)) % 360) + 540) % 360) - 180;
  svg.style.transform = `rotate(${p.rotation}deg)`;
}

function restyleAll() {
  for (const p of planes.values()) { p.styleKey = ''; styleMarker(p); }
  planeLayer.draw();
}

// ---------------------------------------------------------------------
// Récupération des données (zone visible seulement)
// ---------------------------------------------------------------------
let refreshTimer = null;
let inFlight = false;
let lastRequestAt = 0;
let failures = 0;

function scheduleRefresh(ms) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, ms);
}

async function refresh() {
  if (document.hidden || inFlight || replay.active || Suivi3D.active() || carnetOn()) return; // en pause pendant le replay, le suivi en 3D et la lecture du carnet
  const since = Date.now() - lastRequestAt;
  if (since < MIN_CLIENT_GAP_MS) return scheduleRefresh(MIN_CLIENT_GAP_MS - since);

  inFlight = true;
  lastRequestAt = Date.now();
  map.invalidateSize();
  const c = map.getCenter();
  const b = map.getBounds();
  let radiusNm = Math.max(c.distanceTo(b.getNorthEast()), c.distanceTo(b.getSouthWest())) / 1852;
  if (map.getSize().x < 50 || map.getSize().y < 50) radiusNm = 100; // carte pas encore dessinée
  // Vue plus large qu'un cercle de 250 NM : on interroge la zone visible morceau par morceau
  const zone = radiusNm > MAX_DIST_NM ? nextZone(b, c) : null;
  const dist = zone ? MAX_DIST_NM : Math.min(MAX_DIST_NM, Math.ceil(radiusNm * 1.05) + 2);
  const qLat = zone ? zone.lat : c.lat;
  const lon = zone ? zone.lon : L.Util.wrapNum(c.lng, [-180, 180], true);
  if (!lastData) setStatus('loading', 'connexion');
  const reveil = lastData || IS_LOCAL ? 0 : setTimeout(annonceReveil, 3000);

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 35000);
    let res;
    try {
      res = await fetch(`${API}/api/aircraft?lat=${qLat.toFixed(3)}&lon=${lon.toFixed(3)}&dist=${dist}`, { signal: ctrl.signal, cache: 'no-store' });
    } finally {
      clearTimeout(timer);
    }
    let data;
    try { data = await res.json(); } catch { throw { kind: 'server' }; }
    if (!data.ok) throw { kind: 'sources', data };
    failures = 0;
    if (errorShown) { errorShown = false; hideToast(); }
    if (zone) applyZoneData(zone, data, b);
    else applyData(data, globeOn() && { c: L.latLng(qLat, lon), m: dist * 1852 * 0.98 });
  } catch (err) {
    failures++;
    handleError(err);
  } finally {
    clearTimeout(reveil);
    inFlight = false;
    scheduleRefresh(failures ? retryDelay(failures) : zone ? ZONE_GAP_MS : REFRESH_MS);
  }
}

// ---------------------------------------------------------------------
// Vue large : la carte est découpée en zones de 250 NM (le maximum des sources),
// interrogées l'une après l'autre (jamais plus d'une demande par seconde).
// Les zones proches d'une terre d'abord, puis le large, puis le plein océan (là où les
// antennes ne captent presque rien) ; à égalité, la plus proche du centre. Une zone vide
// n'est revérifiée que toutes les 5 minutes, ou toutes les 20 minutes en plein océan.
// ---------------------------------------------------------------------
const ZONE_GAP_MS = 1300;
const ZONE_R_KM = MAX_DIST_NM * 1.852 * 0.99; // petite marge pour ne laisser aucun trou
const ZONE_DLAT = ZONE_R_KM / 111.2;           // hauteur d'une bande de zones (en degrés)
const ZONE_EMPTY_RETRY_MS = 5 * 60000;
const ZONE_OCEAN_RETRY_MS = 20 * 60000;
const zones = new Map(); // "ligne:colonne" -> { lat, lon, at, count }
let globeTour = false;
let zoneCycle = { visible: 0, done: 0, ocean: 0, shownToast: false };

// Chaque zone couvre un rectangle de R de haut et √3·R de large : son cercle de rayon R
// (250 NM) contient tout le rectangle, donc toute la carte est couverte.
function zoneRow(i) {
  const lat = i * ZONE_DLAT;
  const edge = Math.max(0, Math.abs(lat) - ZONE_DLAT / 2); // bord le plus large de la bande (côté équateur)
  const n = Math.max(1, Math.ceil(360 / ((Math.sqrt(3) * ZONE_R_KM) / (111.2 * Math.cos((edge * Math.PI) / 180)))));
  return { lat, n, dLon: 360 / n };
}

function visibleZones(b) {
  const out = [];
  const south = Math.max(-85, b.getSouth()), north = Math.min(85, b.getNorth());
  const west = b.getWest(), east = Math.min(b.getEast(), west + 360);
  for (let i = Math.floor(south / ZONE_DLAT + 0.5); i <= Math.floor(north / ZONE_DLAT + 0.5); i++) {
    const row = zoneRow(i);
    const seen = new Set();
    for (let j = Math.floor(west / row.dLon + 0.5); j <= Math.floor(east / row.dLon + 0.5); j++) {
      const col = ((j % row.n) + row.n) % row.n;
      if (seen.has(col)) continue;
      seen.add(col);
      const key = `${i}:${col}`;
      let z = zones.get(key);
      if (!z) { z = { key, lat: row.lat, lon: L.Util.wrapNum(col * row.dLon, [-180, 180], true), at: 0, count: -1 }; zones.set(key, z); }
      if (globeOn() && !b.contains([z.lat, z.lon])) continue; // de l'autre côté du globe
      z.viewLon = j * row.dLon; // longitude « dépliée » (pour mesurer la distance au centre)
      out.push(z);
    }
  }
  return out;
}

// Distance d'un point à l'aéroport le plus proche (km) : dit si l'on est près d'une terre
function landKm(lat, lon) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const a of airportList) {
    const dy = a[5] - lat, dx = (((a[6] - lon + 540) % 360) - 180) * k, d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best) * 111.2;
}
// 0 : un aéroport dans la zone ; 1 : au large, encore à portée d'antennes ; 2 : plein océan
function zoneRank(z) {
  if (z.rank === undefined) {
    if (!airportList.length) return 0; // liste pas encore chargée
    const km = landKm(z.lat, z.lon);
    z.rank = km < ZONE_R_KM ? 0 : km < ZONE_R_KM * 1.8 ? 1 : 2;
  }
  return z.rank;
}
// Nombre de grands aéroports dans la zone : sur le globe, les régions chargées passent d'abord
function zoneTrafic(z) {
  if (z.trafic === undefined) {
    if (!airportList.length) return 0;
    const c = L.latLng(z.lat, z.lon);
    z.trafic = airportList.filter((a) => Math.abs(a[5] - z.lat) < 5 && c.distanceTo([a[5], a[6]]) < ZONE_R_KM * 1000).length;
  }
  return z.trafic;
}

function nextZone(b, c) {
  const list = visibleZones(b);
  const now = Date.now();
  const loin = (z) => (z.lat - c.lat) ** 2 + ((z.viewLon - c.lng) * Math.cos((c.lat * Math.PI) / 180)) ** 2;
  const dist = globeOn() && map.getZoom() < 5 ? (z) => loin(z) / (1 + zoneTrafic(z)) ** 3 : loin;
  zoneCycle.visible = list.length;
  zoneCycle.done = list.filter((z) => z.at).length;
  zoneCycle.ocean = list.filter((z) => zoneRank(z) === 2).length;
  // Globe entier : des centaines de zones. Une demande sur deux revoit les avions déjà affichés, pour qu'ils restent à jour
  if (globeOn() && list.length > 150 && (globeTour = !globeTour)) {
    const vieux = list.filter((z) => z.count > 0 && now - z.at > 3 * 60000);
    if (vieux.length) return vieux.reduce((a, z) => (z.at < a.at ? z : a));
  }
  // 1) zones jamais chargées : les terres d'abord, en partant du centre
  const fresh = list.filter((z) => !z.at);
  if (fresh.length) return fresh.reduce((a, z) => (zoneRank(z) - zoneRank(a) || dist(z) - dist(a)) < 0 ? z : a);
  // 2) sinon la zone la moins récemment mise à jour (une zone vide attend plus longtemps)
  const due = (z) => z.at + (z.count !== 0 ? 0 : zoneRank(z) === 2 ? ZONE_OCEAN_RETRY_MS : ZONE_EMPTY_RETRY_MS);
  const best = list.reduce((a, z) => (due(z) < due(a) ? z : a));
  // Que des zones vides revues récemment : on repasse quand même sur la plus ancienne
  return due(best) <= now ? best : list.reduce((a, z) => (z.at < a.at ? z : a));
}

// Retire un avion qui n'est plus reçu (sauf cas particuliers)
function dropMissing(hex, p) {
  if (isEst(p.ac)) return; // position estimée : c'est applyOcean qui décide
  if (isWatchedAlert(hex)) return; // urgence : la surveillance mondiale le garde affiché
  // Avion silencieux ajouté depuis la liste militaire (absent de la recherche par zone)
  if (approxSeen.has(hex) && Date.now() - approxSeen.get(hex) < FEATURED_POLL_MS * 2.5 && p.ac.approx) return;
  if (hex === selectedHex && Suivi3D.active()) return; // suivi en 3D : suivi3d.js demande l'avion lui-même
  if (hex === selectedHex && (following || Date.now() - p.lastSeenAt < 120000)) {
    // L'avion choisi est sorti de la zone : on le demande directement. S'il est suivi, on garde
    // sa dernière position aussi longtemps que dure le suivi
    if (following && !p.lost) lostToast(p);
    p.lost = true;
    styleMarker(p);
    fetchSelected(hex);
    return;
  }
  removePlane(hex, p);
}
function removePlane(hex, p) {
  if (hex === selectedHex) deselect();
  p.marker.remove();
  planes.delete(hex);
  lastAreaSeen.delete(hex);
}

const OCEAN_NOTE = 'En plein océan, aucune antenne gratuite ne capte les avions. Dans l\'Atlantique, les silhouettes grises et creuses ont une position estimée.';
const ZONE_STALE_MS = 10 * 60000;
function applyZoneData(zone, data, b) {
  lastData = data;
  els.map.classList.remove('stale');
  const now = Date.now();
  const seen = new Set();
  for (const ac of data.aircraft) {
    const p = ingest(ac, data.fetchedAt);
    if (p) { seen.add(p.hex); lastAreaSeen.add(p.hex); }
  }
  zone.at = now;
  zone.count = seen.size;
  // L'avion choisi est suivi en continu (demande directe toutes les ~6 s), sinon son
  // trajet aurait des trous entre deux passages sur sa zone
  if (selectedHex && !seen.has(selectedHex)) fetchSelected(selectedHex);
  // Avions disparus : ceux qui devraient être dans ce cercle mais n'y sont plus,
  // ceux qui ne sont plus à l'écran, et ceux qu'aucune zone n'a revus depuis 10 min
  const center = L.latLng(zone.lat, zone.lon);
  const rM = MAX_DIST_NM * 1852 * 0.98;
  const far = b.pad(0.5);
  for (const [hex, p] of planes) {
    if (seen.has(hex)) continue;
    const age = now - p.lastSeenAt;
    const inZone = age > 2000 && center.distanceTo([p.lat, L.Util.wrapNum(p.lon, [zone.lon - 180, zone.lon + 180], true)]) < rM;
    const offView = !globeOn() && age > 60000 && !far.contains([p.lat, p.lon]) && !far.contains([p.lat, p.lon + 360]) && !far.contains([p.lat, p.lon - 360]);
    if (inZone || offView || age > ZONE_STALE_MS) dropMissing(hex, p);
  }
  for (const [hex, h] of trails) if (!planes.has(hex) && now - h.lastSeen > 900000) trails.delete(hex);

  setSourceAttribution(data.source);
  const progress = zoneCycle.done < zoneCycle.visible ? ` · zones ${zoneCycle.done + 1}/${zoneCycle.visible}` : '';
  if (data.fallback) setStatus('fallback', `${data.source} · secours${progress}`, data.attempts);
  else setStatus('ok', `${data.source}${progress}`, data.attempts);
  if (progress && !zoneCycle.shownToast) {
    zoneCycle.shownToast = true;
    const large = zoneCycle.ocean >= zoneCycle.visible / 4; // une bonne part de la vue est en plein océan
    const sec = Math.round(((zoneCycle.visible - zoneCycle.done - (large ? zoneCycle.ocean : 0)) * ZONE_GAP_MS) / 1000);
    const duree = sec < 90 ? `${Math.max(5, sec)} s` : `${Math.round(sec / 60)} min`;
    if (globeOn()) {
      showToast('info', 'Les avions arrivent zone par zone, les régions les plus fréquentées d\'abord.', `Fais glisser pour tourner la Terre, ${TOUCH ? 'pince' : 'utilise la molette'} pour zoomer. Touche un avion pour ouvrir sa fiche.`);
      toastTimer = setTimeout(hideToast, 10000); // le chargement dure plusieurs minutes : le message n'attend pas la fin
    } else showToast('info', large ? 'Les avions arrivent zone par zone, les côtes d\'abord.' : 'Vue large : les avions arrivent zone par zone.',
      large ? `Environ ${duree} pour les côtes. ${OCEAN_NOTE}`
        : `${zoneCycle.visible} zones à interroger, une à la fois (environ ${duree}). Zoome pour des mises à jour plus rapides.`);
  } else if (!progress && zoneCycle.shownToast) {
    zoneCycle.shownToast = false;
    hideToast();
  }
  applyFilters();
  if (selectedHex) { renderLive(); drawTrail(); }
  if (!els.results.hidden) renderSearchResults();
}

const retryDelay = (n) => Math.min(30000, 4000 * n); // 4 s, 8 s, 12 s… 30 s au plus
const IS_LOCAL = /^(localhost|127\.0\.0\.1|.*\.localhost)$/.test(location.hostname);
let errorShown = false; // un message de panne est affiché : à retirer dès que les données reviennent
// La page est là (gardée par le navigateur ou copiée ailleurs, voir sw.js), mais le serveur gratuit dormait : il met une douzaine de secondes à repartir
function annonceReveil() {
  setStatus('loading', 'réveil du serveur');
  if (!els.toast.hidden) return; // un lien partagé affiche déjà son message
  errorShown = true;
  showToast('info', '<b>Les avions arrivent.</b>', 'Personne n\'était passé depuis un moment : le serveur gratuit se réveille. Il lui faut environ 15 secondes.');
}
const QUIET_FAIL_MS = 60000; // coupure courte : pas de message d'erreur, les avions restent affichés

function handleError(err) {
  const retry = Math.round(retryDelay(failures) / 1000);
  const sources = err && err.kind === 'sources';
  const detail = sources ? (err.data.attempts || []).map((a) => `${esc(a.source)} : ${esc(a.error || 'ok')}`).join(' · ') : '';
  // Coupure de quelques secondes : on garde la carte telle quelle et on réessaie sans alarmer
  if (navigator.onLine && lastData && Date.now() - lastData.fetchedAt < QUIET_FAIL_MS) {
    setStatus('fallback', 'nouvel essai…', sources ? err.data.attempts : null);
    return;
  }
  els.map.classList.add('stale');
  errorShown = true;
  const old = lastData ? `Positions affichées : ${new Date(lastData.fetchedAt).toLocaleTimeString('fr-FR')}. ` : '';
  if (!navigator.onLine) {
    setStatus('error', 'hors ligne');
    showToast('error', '<b>Pas de connexion Internet.</b>', `${old}Reprise automatique au retour du réseau.`);
  } else if (sources) {
    const busy = (err.data.attempts || []).some((a) => /429/.test(a.error || ''));
    setStatus('error', busy ? 'sources saturées' : 'sources en panne');
    showToast('error', busy ? '<b>Les sources de données gratuites sont saturées.</b>' : '<b>Aucune source de données ne répond.</b>',
      `${busy ? 'Elles reçoivent trop de demandes en ce moment.<br>' : ''}${detail}<br>${old}Nouvel essai dans ${retry} s.`);
  } else if (IS_LOCAL) {
    setStatus('error', 'serveur arrêté');
    showToast('error', '<b>Le serveur du Mac ne répond pas.</b>', `${old}Nouvel essai dans ${retry} s.`);
  } else {
    setStatus('error', 'site en réveil');
    showToast('error', '<b>Le site se réveille ou ne répond pas.</b>', `Après 15 minutes sans visite, il peut mettre environ une minute à repartir. ${old}Nouvel essai dans ${retry} s.`);
  }
}

// Intègre les données d'un avion (crée son icône au besoin, prolonge sa trace)
// Un point de trace = [lat, lon, altitude ft, au sol 0/1, heure en secondes]
// Mode démonstration : adresse terminée par ?simu=7700 (ou 7600 / 7500).
// Un vrai avion en vol reçoit un FAUX code d'urgence, uniquement dans cette page.
const SIMU = (() => { const c = new URLSearchParams(location.search).get('simu'); return ['7500', '7600', '7700'].includes(c) ? c : null; })();
let simuHex = null;

// Avions « silencieux » (souvent militaires ou gouvernementaux, comme Air Force One) :
// ils n'émettent pas leur position GPS, seulement leur code et leur altitude.
// adsb.fi fournit alors une position APPROXIMATIVE :
//  - rr_lat/rr_lon : estimée d'après les antennes qui entendent l'avion en ce moment
//    (précision grossière, de l'ordre de 100 km) ;
//  - lastPosition : la dernière position GPS connue (si elle a moins de 10 minutes).
function withApprox(ac) {
  if (!ac || isNum(ac.lat) || !(ac.seen == null || ac.seen < 60)) return ac;
  if (isNum(ac.rr_lat) && isNum(ac.rr_lon)) return { ...ac, lat: ac.rr_lat, lon: ac.rr_lon, seen_pos: 0, approx: 'rr' };
  const lp = ac.lastPosition;
  if (lp && isNum(lp.lat) && isNum(lp.lon) && isNum(lp.seen_pos) && lp.seen_pos < 600) {
    return { ...ac, lat: lp.lat, lon: lp.lon, seen_pos: 0, approx: 'last', approxAge: lp.seen_pos };
  }
  return ac;
}
const approxSeen = new Map(); // hex -> heure où l'avion silencieux a été vu (liste militaire)

function ingest(ac, fetchedAt) {
  ac = withApprox(ac);
  if (!ac.hex || !isNum(ac.lat) || !isNum(ac.lon)) return null;
  if (isNum(ac.seen_pos) && ac.seen_pos > 60) return null; // position trop ancienne
  const hex = ac.hex.toLowerCase();
  if (SIMU && !hasAlert(ac)) {
    if (!simuHex && !isGround(ac) && altFt(ac) > 15000 && (ac.flight || '').trim()) {
      simuHex = hex;
      setTimeout(() => {
        const sp = planes.get(simuHex);
        if (!sp) return;
        const a = alertText(sp.ac);
        toastHoldUntil = Date.now() + 15000;
        showToast('error', `<b>SIMULATION · ${esc(callsignOf(sp.ac) || hex.toUpperCase())} · squawk ${esc(a.code)} ${esc(a.label)}</b>`,
          `Faux code ajouté pour la démonstration : cet avion vole normalement. Retirez « ?simu=${SIMU} » de l'adresse pour revenir à la normale.`);
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => hideToast(true), 15000);
      }, 300);
    }
    if (hex === simuHex) ac = { ...ac, squawk: SIMU };
  }
  const posTime = fetchedAt - (ac.seen_pos || 0) * 1000;
  let p = planes.get(hex);
  if (!p) {
    let h = trails.get(hex);
    if (!h) { h = { trail: [] }; trails.set(hex, h); }
    p = { hex, dispLat: ac.lat, dispLon: ac.lon, history: h, ac };
    planes.set(hex, p);
    createMarker(p);
  }
  if (isEst(p.ac) && !isEst(ac)) p.posTime = 0; // recapté : la vraie position remplace toujours l'estimation
  const bascule = p.ac && isEst(p.ac) !== isEst(ac) && hex === selectedHex; // estimé puis capté, ou l'inverse
  p.ac = ac;
  if (bascule) setTimeout(() => { if (selectedHex === hex) { renderStatic(); renderLive(); drawTrail(); } }, 0);
  // Heure à laquelle le code d'urgence est apparu (pour l'explication)
  if (hasAlert(ac)) { if (!alertSince.has(hex)) alertSince.set(hex, Date.now()); } else alertSince.delete(hex);
  p.lost = false;
  p.lastSeenAt = Date.now();
  p.history.lastSeen = Date.now();
  if (ac.approx) { p.lat = ac.lat; p.lon = ac.lon; p.posTime = posTime; }
  else if (!p.posTime || posTime >= p.posTime) {
    p.lat = ac.lat; p.lon = ac.lon; p.posTime = posTime;
    const t = p.history.trail;
    const last = t[t.length - 1];
    if (!last || last[0] !== ac.lat || last[1] !== ac.lon) {
      t.push([ac.lat, ac.lon, altFt(ac), isGround(ac) ? 1 : 0, Math.round(posTime / 1000)]);
      if (t.length > 4000) t.shift();
    }
  }
  styleMarker(p);
  return p;
}

// Avion choisi hors de la zone affichée : on le demande à part (au plus 1 fois par cycle)
let selFetchAt = 0;
async function fetchSelected(hex) {
  if (Date.now() - selFetchAt < REFRESH_MS - 500) return;
  selFetchAt = Date.now();
  try {
    const res = await fetch(`${API}/api/aircraft/hex?hex=${encodeURIComponent(hex)}`, { cache: 'no-store' });
    const d = await res.json();
    const ac = d.ok && Array.isArray(d.aircraft) ? d.aircraft[0] : null;
    if (!ac || selectedHex !== hex || !planes.has(hex)) return;
    const p = ingest(ac, d.fetchedAt);
    if (p && p.shown) { renderLive(); drawTrail(); }
  } catch { /* on réessaiera au prochain cycle */ }
}

// Suivi en 3D : suivi3d.js demande lui-même l'avion suivi. Sa réponse met à jour la fiche et la trace.
function ingestFollowed(hex, d, fresh) {
  const ac = (d.aircraft || []).find((a) => a.hex && a.hex.toLowerCase() === hex);
  const p = ac && ingest(ac, d.fetchedAt);
  if (lastData) lastData = { ...lastData, source: d.source, fetchedAt: d.fetchedAt };
  if (errorShown) { errorShown = false; hideToast(); }
  setSourceAttribution(d.source);
  setStatus(d.fallback ? 'fallback' : 'ok', d.fallback ? `${d.source} · secours` : d.source, d.attempts);
  if (p && fresh) renderLive();
}
const followedSourceDown = () => setStatus('fallback', 'nouvel essai…');

// Trajet enregistré par le serveur (depuis qu'il a vu l'avion pour la première fois)
async function loadTrail(p) {
  try {
    const res = await fetch(`${API}/api/trail?hex=${encodeURIComponent(p.hex)}`, { cache: 'no-store' });
    const d = await res.json();
    if (!d.ok || !Array.isArray(d.points) || !d.points.length) return;
    // Fusion avec ce que la page a déjà vu, triée par heure, sans doublons
    const all = d.points.concat(p.history.trail).filter((pt) => isNum(pt[4])).sort((a, b) => a[4] - b[4]);
    const merged = [];
    for (const pt of all) {
      const last = merged[merged.length - 1];
      if (last && pt[4] - last[4] < 2) continue;
      merged.push(pt);
    }
    p.history.trail.length = 0;
    p.history.trail.push(...merged.slice(-4000));
    if (selectedHex === p.hex) { drawTrail(); renderLive(); }
  } catch { /* la trace locale suffit */ }
}

// ---------------------------------------------------------------------
// Surveillance des urgences dans le monde entier (toutes les 30 s)
// ---------------------------------------------------------------------
const ALERT_POLL_MS = 30000;
const watchedAlerts = new Map(); // hex -> heure de la dernière détection
let lastAreaSeen = new Set();
const isWatchedAlert = (hex) => watchedAlerts.has(hex) && Date.now() - watchedAlerts.get(hex) < ALERT_POLL_MS * 2.5;

function handleAlerts(data) {
  const now = Date.now();
  const current = new Set();
  const fresh = [];
  for (const ac of data.aircraft || []) {
    const p = ingest(ac, data.fetchedAt || now);
    if (!p || !hasAlert(p.ac)) continue;
    current.add(p.hex);
    if (!watchedAlerts.has(p.hex)) fresh.push(p);
    watchedAlerts.set(p.hex, now);
  }
  // Urgences terminées : on retire les avions qui ne sont pas dans la zone affichée
  for (const hex of [...watchedAlerts.keys()]) {
    if (current.has(hex)) continue;
    watchedAlerts.delete(hex);
    const p = planes.get(hex);
    if (p && !lastAreaSeen.has(hex) && hex !== selectedHex) { p.marker.remove(); planes.delete(hex); }
  }
  applyFilters();
  // Prévenir quand une nouvelle urgence apparaît
  if (fresh.length) {
    const p = fresh[0];
    const a = alertText(p.ac);
    const more = fresh.length > 1 ? ` (et ${fresh.length - 1} autre${fresh.length > 2 ? 's' : ''})` : '';
    toastHoldUntil = Date.now() + 12000;
    showToast('error', `<b>Nouvelle urgence : ${esc(callsignOf(p.ac) || p.ac.r || p.hex.toUpperCase())} · squawk ${esc(a.code)} ${esc(a.label)}${more}</b>`, `${esc(alertOneLiner(p.ac))} Clique sur le bouton rouge en haut de l'écran pour en savoir plus.`);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hideToast(true), 12000);
  }
}

async function pollAlerts() {
  if (!document.hidden) {
    try {
      const res = await fetch(`${API}/api/alerts`, { cache: 'no-store' });
      const d = await res.json();
      if (d && d.ok && Array.isArray(d.aircraft)) handleAlerts(d); // panne : on garde les urgences affichées
    } catch { /* on réessaiera au prochain tour */ }
  }
  setTimeout(pollAlerts, ALERT_POLL_MS);
}

// ---------------------------------------------------------------------
// « À la une » : vols remarquables du moment.
// Classement CALCULÉ PAR L'APPLICATION à partir des données ouvertes : ce n'est
// pas le nombre de personnes qui suivent un vol (donnée propre à d'autres sites).
// Sources : urgences et avions militaires du monde entier + avions de la zone affichée.
// ---------------------------------------------------------------------
const FEATURED_POLL_MS = 60000;
let militaryList = [];
let militaryAt = 0;

// Types remarquables : [points, raison]
const NOTABLE_TYPES = {
  U2: [92, 'Avion espion U-2 Dragon Lady, capable de voler à plus de 20 km d\'altitude'],
  F117: [92, 'Avion furtif F-117 Nighthawk'],
  T160: [90, 'Bombardier russe Tu-160'],
  T95: [88, 'Bombardier russe Tu-95 à hélices'],
  B2: [90, 'Bombardier furtif B-2 Spirit'],
  B52: [85, 'Bombardier stratégique B-52'],
  B1: [85, 'Bombardier B-1 Lancer'],
  R135: [80, 'Avion espion RC-135 (renseignement électronique)'],
  Q4: [80, 'Drone de surveillance RQ-4 Global Hawk'],
  GLHK: [80, 'Drone de surveillance RQ-4 Global Hawk'],
  E3TF: [70, 'Avion radar AWACS (E-3 Sentry)'],
  E3CF: [70, 'Avion radar AWACS (E-3 Sentry)'],
  E6: [70, 'Avion de commandement E-6 Mercury'],
  E737: [65, 'Avion radar E-7 Wedgetail'],
  A124: [70, 'Antonov An-124, l\'un des plus gros avions cargo du monde'],
  AN22: [70, 'Antonov An-22, géant à hélices très rare'],
  C5M: [55, 'C-5 Galaxy, l\'un des plus gros avions militaires'],
  P8: [55, 'Avion de patrouille maritime P-8 Poseidon'],
  K35R: [55, 'Avion ravitailleur en vol KC-135'],
  K46: [55, 'Avion ravitailleur en vol KC-46'],
  KC46: [55, 'Avion ravitailleur en vol KC-46'],
  V22: [50, 'Convertible V-22 Osprey, mi-avion mi-hélicoptère'],
  C17: [45, 'Avion de transport stratégique C-17'],
  A400: [35, 'Avion de transport militaire A400M'],
  C30J: [25, 'Avion de transport C-130 Hercules'],
  C130: [25, 'Avion de transport C-130 Hercules'],
  // Avions civils remarquables (ceux qui attirent le plus de curieux)
  B779: [65, 'Boeing 777-9 (777X) en vols d\'essai, pas encore en service'],
  DC3: [55, 'Douglas DC-3, avion de légende des années 1930'],
  C919: [45, 'COMAC C919, le nouvel avion de ligne chinois, rare en dehors de la Chine'],
};
// Avions présidentiels américains (immatriculations militaires connues)
const PRESIDENTIAL = {
  '82-8000': 'VC-25A, avion présidentiel américain (« Air Force One » quand le président est à bord)',
  '92-9000': 'VC-25A, avion présidentiel américain (« Air Force One » quand le président est à bord)',
  '25-33000': 'Boeing 747-8 présidentiel américain (« Air Force One » quand le président est à bord)',
};
// Avions militaires reconnus par leur nom complet (leur code est celui d'un avion ordinaire)
const NOTABLE_DESC = [
  [/EA-37B/i, 75, 'Avion de guerre électronique EA-37B, très récent'],
  [/ATHENA/i, 70, 'Avion espion ATHENA de l\'armée américaine'],
  [/WC-130J/i, 72, 'Chasseur d\'ouragans de l\'US Air Force (WC-130J)'],
  [/KC-46/i, 55, 'Avion ravitailleur en vol KC-46'],
];
const BIG_SHAPES = new Set(['narrow', 'wide', 'b777', 'a350', 'b747', 'jumbo4', 'quad4', 'tri', 'turboprop4', 'b52', 'b1', 'b2']);

// Avions officiels (chefs d'État, gouvernements) : code hex -> pays. Vérifiés sur adsbdb.com le 13/12/2026.
const STATE_HEX = {
  '4bd24b': 'TR', '4b8c2e': 'TR', '4bd2b2': 'TR', '010230': 'EG', '87c002': 'JP', '87c003': 'JP', '800585': 'IN', '800c3d': 'IN', '3ea12c': 'DE',
  '3e854f': 'DE', '33fff9': 'IT', '33ffc1': 'IT', '33ffaf': 'IT', '43c6f9': 'GB', '407a3f': 'GB', 'e400d9': 'BR', '7cf9c9': 'AU', '7cf85c': 'AU',
  '7cf85d': 'AU', '00aec9': 'ZA', '485920': 'NL', '710333': 'SA', '89636e': 'AE', '70604b': 'KW', '894082': 'BH', '064051': 'NG', '8a0002': 'ID',
  '48d980': 'PL', '48d982': 'PL', '601861': 'TM', '600bc4': 'AZ', '600be8': 'AZ', '018047': 'LY', '7386c0': 'IL', '6830a5': 'KZ', '020130': 'MA',
  '0ac3a8': 'CO', '06a0a2': 'QA', '06a2c3': 'QA', '06a001': 'QA',
};
const STATE_REGS = { '10+01': 'DE', '10+02': 'DE', '10+03': 'DE', 330002: 'CA', 22001: 'KR', 'ARG-01': 'AR', 'F-RARF': 'FR', '5N-FGA': 'NG', 'A6-PFA': 'AE' };
const STATE_SHAPES = new Set(['wide', 'b777', 'a350', 'b747', 'jumbo4', 'quad4', 'tri', 'narrow', 'rearjet', 'bizjet']);
// Nom de pays anglais (champ « propriétaire ») -> français
let enCountries = null;
function countryFromEnglish(name) {
  if (!enCountries) {
    enCountries = new Map();
    try {
      const en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
      for (let i = 65; i < 91; i++) for (let j = 65; j < 91; j++) {
        const code = String.fromCharCode(i, j), n = en.of(code);
        if (n && !enCountries.has(n.toLowerCase())) enCountries.set(n.toLowerCase(), code);
      }
    } catch { /* navigateur ancien : on garde le nom anglais */ }
  }
  const code = enCountries.get(name.toLowerCase());
  return code ? countryName(code) : name;
}
// Pays d'un avion officiel (texte français), ou null
function stateOf(ac) {
  const cs = callsignOf(ac), reg = String(ac.r || '').toUpperCase(), hex = String(ac.hex || '').toLowerCase();
  if (cs === 'AF1' || cs === 'AF2' || PRESIDENTIAL[reg]) return countryName('US');
  const code = STATE_HEX[hex] || (Object.hasOwn(STATE_REGS, reg) && STATE_REGS[reg]);
  if (code) return countryName(code);
  if (/^A7-H/.test(reg) || /^QAF/.test(cs)) return countryName('QA');
  if (/^IRL\d/.test(cs) && STATE_SHAPES.has(SHAPES.shapeOf(ac))) return countryName('IE');
  if (/^RSD\d/.test(cs)) return countryName('RU');
  const own = /^(?:Government|Republic|State|Kingdom) of (?:the )?([\w' -]+)/i.exec(ac.ownOp || '');
  return own && STATE_SHAPES.has(SHAPES.shapeOf(ac)) ? countryFromEnglish(own[1].trim()) : null;
}
// Transport de hauts responsables américains (ministres, généraux…)
const isUsVip = (ac) => (isNum(ac.dbFlags) && ac.dbFlags & 1) && (/^(SAM|SPAR|EXEC)\d/.test(callsignOf(ac)) || /\bC-(32[AB]|37[AB]|40[BC])\b/i.test(ac.desc || ''));

// Vols spéciaux reconnus par leur immatriculation ou leur indicatif : [points, raison]
const SPECIAL_REGS = {
  N941NA: [85, 'Super Guppy de la NASA, avion-cargo géant pour fusées'],
  N806NA: [80, 'ER-2 de la NASA, avion scientifique de très haute altitude'],
  N809NA: [80, 'ER-2 de la NASA, avion scientifique de très haute altitude'],
  N926NA: [75, 'WB-57 de la NASA, avion scientifique de haute altitude'],
  N927NA: [75, 'WB-57 de la NASA, avion scientifique de haute altitude'],
  N928NA: [75, 'WB-57 de la NASA, avion scientifique de haute altitude'],
  N42RF: [75, 'Chasseur d\'ouragans de la NOAA (WP-3D Orion)'],
  N43RF: [75, 'Chasseur d\'ouragans de la NOAA (WP-3D Orion)'],
  N49RF: [70, 'Chasseur d\'ouragans de la NOAA (Gulfstream IV)'],
  'F-WNOV': [75, 'Airbus A310 Zéro-G : vol en apesanteur'],
  N529B: [85, 'Bombardier historique B-29 « FIFI »'],
  'G-BEDF': [85, 'Bombardier historique B-17 « Sally B »'],
  PA474: [85, 'Bombardier historique Lancaster de la Royal Air Force'],
  N1A: [60, 'Dirigeable Goodyear'], N2A: [60, 'Dirigeable Goodyear'], N3A: [60, 'Dirigeable Goodyear'],
};
function specialFlight(ac) {
  const cs = callsignOf(ac).toUpperCase();
  if (/^SANTA\d*$/.test(cs)) {
    const drop = /^C(130|30J)$/i.test(ac.t || '') || (isNum(ac.dbFlags) && ac.dbFlags & 1);
    return [97, drop && new Date().getMonth() === 11 ? 'Père Noël : sans doute l\'opération Christmas Drop, largage de cadeaux sur les îles du Pacifique' : 'Vol spécial de Noël'];
  }
  const reg = String(ac.r || '').toUpperCase();
  if (Object.hasOwn(SPECIAL_REGS, reg)) return SPECIAL_REGS[reg];
  if (/^NASA\d/.test(cs)) return [65, 'Vol de la NASA'];
  if (/^REDARR[O0]W/.test(cs)) return [75, 'Red Arrows, la patrouille acrobatique britannique'];
  if (/^JANET\d/.test(cs)) return [65, 'Vol « Janet », la mystérieuse navette des bases secrètes américaines'];
  if (isUsVip(ac)) return [58, 'Transport de hauts responsables américains (ministres, généraux…)'];
  return null;
}

// 747 « ordinaire » (toutes versions, civiles et militaires) : jamais dans « À la une ».
// Seuls restent les avions officiels des pays (États-Unis, Qatar, Turquie, Égypte…).
function isPlain747(ac) {
  if (!/^(B74|BLCF|BSCA|E4$)/i.test(String(ac.t || '')) && !/\b747|E-4B/i.test(ac.desc || '')) return false;
  return !(stateOf(ac) || /VC-25/i.test(ac.desc || ''));
}

function notability(ac) {
  const reasons = [];
  let score = 0;
  const mil = isNum(ac.dbFlags) && ac.dbFlags & 1;
  const shape = SHAPES.shapeOf(ac);
  const ground = isGround(ac);
  if (hasAlert(ac)) {
    const a = alertText(ac);
    score += 100;
    const info = SQUAWK_INFO[ac.squawk];
    reasons.push(`Urgence ${a.code} : ${(info ? info.title : a.label).toLowerCase()}`);
  }
  const cs0 = callsignOf(ac);
  const reg = String(ac.r || '').toUpperCase();
  const state = stateOf(ac);
  const sf = specialFlight(ac);
  const special = cs0 === 'AF1' || cs0 === 'AF2' || Boolean(state) || Boolean(sf) || /E-4B/i.test(ac.desc || '');
  if (cs0 === 'AF1' || cs0 === 'AF2') {
    score += 98; reasons.push(cs0 === 'AF1' ? 'Air Force One : le président des États-Unis est à bord' : 'Air Force Two : le vice-président des États-Unis est à bord');
  } else if (PRESIDENTIAL[reg]) { score += 70; reasons.push(PRESIDENTIAL[reg]); }
  else if (state) { score += shape === 'bizjet' || shape === 'rearjet' ? 72 : 82; reasons.push(`Avion officiel : ${state}`); }
  else if (sf) { score += sf[0]; reasons.push(sf[1]); }
  else if (/E-4B/i.test(ac.desc || '')) { score += 80; reasons.push('Boeing E-4B « Nightwatch », poste de commandement volant américain'); }
  const t = SHAPES.typeTrusted(ac) ? String(ac.t || '').toUpperCase() : ''; // type périmé : on l'ignore
  if (special) { /* déjà décrit plus haut */ }
  else if (mil && NOTABLE_DESC.some(([re]) => re.test(ac.desc || ''))) {
    const [, pts, why] = NOTABLE_DESC.find(([re]) => re.test(ac.desc || ''));
    score += pts; reasons.push(why);
  } else if (mil && t === 'A332') { score += 55; reasons.push('Avion ravitailleur en vol A330 MRTT'); }
  else if (t === 'C919' && ac.lat > 18 && ac.lat < 54 && ac.lon > 73 && ac.lon < 135) { /* courant en Chine : pas remarquable */ }
  else if (NOTABLE_TYPES[t]) { score += NOTABLE_TYPES[t][0]; reasons.push(NOTABLE_TYPES[t][1]); }
  else if (shape === 'fighter') { score += 40; reasons.push('Avion de chasse ou d\'entraînement militaire'); }
  else if (mil) { score += 15; reasons.push('Avion militaire'); }
  const alt = altFt(ac);
  if (!ground && BIG_SHAPES.has(shape) && isNum(alt) && alt < 1500 && isNum(ac.gs) && ac.gs > 150) {
    score += 20; reasons.push('vol à très basse altitude');
  }
  if (!ground && mil && isNum(ac.gs) && ac.gs > 550) { score += 10; reasons.push('très rapide'); }
  if (ground) score -= 30; // un avion posé au sol intéresse moins
  if (ac.approx) reasons.push('position approximative');
  return { score, reasons };
}

// Position décrite par rapport au centre de la carte : « à 850 km au nord-est »
const DIRS = ['au nord', 'au nord-est', 'à l\'est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l\'ouest', 'au nord-ouest'];
function whereFrom(ac) {
  const c = map.getCenter();
  const km = kmBetween([c.lat, c.lng], [ac.lat, ac.lon]);
  if (km < 25) return 'dans la zone affichée';
  const dir = DIRS[Math.round(bearing([c.lat, c.lng], [ac.lat, ac.lon]) / 45) % 8];
  return `à ${kmTxt(km)} ${dir}`;
}

function featuredFlights() {
  const byHex = new Map();
  const add = (acIn, fetchedAt) => {
    let ac = acIn;
    ac = withApprox(ac);
    if (!ac || !ac.hex || !isNum(ac.lat) || !isNum(ac.lon)) return;
    if (isNum(ac.seen_pos) && ac.seen_pos > 60) return;
    if (SHAPES.shapeOf(ac) === 'vehicle') return;
    const hex = ac.hex.toLowerCase();
    if (isPlain747(ac) && !hasAlert(ac)) return; // aucun 747, sauf présidentiel ou en urgence
    const n = notability(ac);
    if (n.score < 25) return; // seulement les vols vraiment remarquables
    byHex.set(hex, { hex, ac, fetchedAt, ...n });
  };
  for (const ac of militaryList) add(ac, militaryAt);
  // Positions des avions civils rares : âge réel = celui de la liste (jusqu'à 20 min)
  for (const ac of notableList) if (Date.now() - notableAt < 25 * 60000) add(ac, notableAt);
  if (Date.now() - specialAt < 5 * 60000) for (const ac of specialList) add(ac, specialAt);
  for (const p of planes.values()) if (!isEst(p.ac)) add(p.ac, p.posTime || Date.now()); // données les plus récentes en dernier
  // Liste variée : au plus 2 avions du même type (sauf les urgences, toujours gardées)
  // et un mélange : 6 places pour les avions civils, 6 pour les militaires
  // (si un groupe en a moins, l'autre complète). Les urgences passent toujours.
  const all = [...byHex.values()].sort((a, b) => b.score - a.score);
  // Avions officiels : leur propre partie, jusqu'à 14 (un sommet peut en réunir beaucoup)
  const officials = all.filter((f) => !hasAlert(f.ac) && (stateOf(f.ac) || isUsVip(f.ac))).slice(0, 14).map((f) => ({ ...f, official: true }));
  const taken = new Set(officials.map((f) => f.hex));
  const perType = {};
  const varied = [...byHex.values()].sort((a, b) => b.score - a.score).filter((f) => {
    if (hasAlert(f.ac) || specialFlight(f.ac)) return true;
    const t = f.ac.t || '?';
    perType[t] = (perType[t] || 0) + 1;
    return perType[t] <= 2;
  });
  const alerts = varied.filter((f) => hasAlert(f.ac));
  const rest = varied.filter((f) => !hasAlert(f.ac) && !taken.has(f.hex));
  const mil = rest.filter((f) => categoryOf(f.ac) === 'military');
  const civ = rest.filter((f) => categoryOf(f.ac) !== 'military');
  const room = Math.max(0, 12 - alerts.length);
  const nCiv = Math.min(civ.length, Math.max(Math.ceil(room / 2), room - mil.length));
  const picked = civ.slice(0, nCiv).concat(mil.slice(0, room - nCiv));
  return alerts.concat(officials, picked.sort((a, b) => b.score - a.score));
}

const featuredBtn = document.getElementById('btn-featured');
const featuredBox = document.getElementById('featured');
let featuredCache = [];

function renderFeatured() {
  if (!featuredBox || featuredBox.hidden) return;
  featuredCache = featuredFlights();
  const list = featuredCache.length ? featuredCache.map((f, i) => {
    const ac = f.ac;
    const name = callsignOf(ac) || ac.r || f.hex.toUpperCase();
    const type = !SHAPES.typeTrusted(ac) ? 'type incertain' : ac.desc || (TYPES[ac.t] && TYPES[ac.t].name) || ac.t || 'type inconnu';
    const prev = featuredCache[i - 1];
    const head = f.official && !(prev && prev.official) ? '<h5 class="feat-h">Avions officiels</h5>'
      : !f.official && !hasAlert(ac) && prev && prev.official ? '<h5 class="feat-h">Autres vols remarquables</h5>' : '';
    return `${head}<button type="button" class="feat${hasAlert(ac) ? ' alert' : ''}" data-hex="${esc(f.hex)}">
      <span class="feat-rank">${i + 1}</span>
      <span class="feat-main">
        <span class="feat-top"><b>${esc(name)}</b><small>${esc(type)}</small></span>
        <span class="feat-why">${esc(f.reasons[0])}${f.reasons.length > 1 ? ` · ${esc(f.reasons.slice(1).join(' · '))}` : ''}</span>
        <span class="feat-where">${esc([whereFrom(ac), isGround(ac) ? 'au sol' : altShort(altFt(ac), false)].filter(Boolean).join(' · '))}</span>
      </span>
    </button>`;
  }).join('') : '<div class="feat-empty">Aucun vol remarquable repéré pour le moment.</div>';
  featuredBox.innerHTML = `<h4>À la une</h4>${issLigne()}${list}
    <p class="feat-note">Classement calculé par Radar Avions avec les données ouvertes : urgences, avions officiels des pays, vols spéciaux (Noël, NASA, avions historiques…), avions militaires et avions civils rares (An-124, 777X, DC-3…) du monde entier, plus les avions remarquables de la zone affichée. Positions des avions civils rares mises à jour toutes les 20 minutes. Un avion officiel ne transporte pas forcément un chef d'État. Ce n'est pas le nombre de personnes qui suivent le vol.</p>`;
}

function toggleFeatured(open) {
  if (!featuredBox) return;
  const willOpen = open ?? featuredBox.hidden;
  featuredBox.hidden = !willOpen;
  featuredBtn.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) { toggleSettings(false); renderFeatured(); pollMilitary(true); pollNotable(); pollSpecial(); }
}

// Aller à un vol de la liste : on l'ajoute à la carte s'il est loin, puis on « vole » jusqu'à lui
function goToFeatured(hex) {
  const f = featuredCache.find((x) => x.hex === hex);
  if (!f) return;
  const p = ingest(f.ac, f.fetchedAt || Date.now());
  if (!p) return;
  toggleFeatured(false);
  applyFilters();
  select(p.hex);
  const ll = L.latLng(p.dispLat, p.dispLon);
  const far = !map.getBounds().pad(0.5).contains(ll);
  const zoom = far ? Math.max(7, Math.min(map.getZoom(), 9)) : map.getZoom();
  const target = centerAbovePanel(ll, zoom);
  if (far) map.flyTo(target, zoom, { duration: 1.5 }); else map.panTo(target);
}

// Avions civils rares du monde entier (An-124, 777X, C919, DC-3), demandés seulement
// quand « À la une » est ouvert (la source limite le nombre de demandes par jour)
let notableList = [];
let notableAt = 0;
let notableTimer = null;
async function pollNotable() {
  clearTimeout(notableTimer);
  if (!featuredBox || featuredBox.hidden) return;
  try {
    const res = await fetch(`${API}/api/notable`, { cache: 'no-store' });
    const d = await res.json();
    if (d && Array.isArray(d.aircraft)) { notableList = d.aircraft; notableAt = d.fetchedAt || Date.now(); renderFeatured(); }
    notableTimer = setTimeout(pollNotable, d && d.refreshing ? 8000 : 120000);
  } catch { notableTimer = setTimeout(pollNotable, 30000); }
}

// Vols spéciaux (SANTA, NASA, avions historiques…), cherchés dans le monde entier
let specialList = [];
let specialAt = 0;
let specialTimer = null;
async function pollSpecial() {
  clearTimeout(specialTimer);
  if (!featuredBox || featuredBox.hidden) return;
  try {
    const d = await (await fetch(`${API}/api/special`, { cache: 'no-store' })).json();
    if (d.ok) { specialList = d.aircraft; specialAt = d.fetchedAt; renderFeatured(); }
  } catch { /* on réessaiera */ }
  specialTimer = setTimeout(pollSpecial, 3 * 60000);
}

async function pollMilitary(once) {
  if (!document.hidden && Date.now() - militaryAt > FEATURED_POLL_MS - 2000) {
    try {
      const res = await fetch(`${API}/api/military`, { cache: 'no-store' });
      const d = await res.json();
      if (d && Array.isArray(d.aircraft)) {
        militaryList = d.aircraft; militaryAt = d.fetchedAt || Date.now(); renderFeatured();
        if (!replay.active) {
          const view = map.getBounds().pad(0.3);
          for (const raw of d.aircraft) {
            const ac = withApprox(raw);
            if (!globeOn() && (!ac.approx || !view.contains([ac.lat, ac.lon]))) continue;
            const p = ingest(ac, militaryAt);
            if (p && ac.approx) approxSeen.set(p.hex, Date.now());
          }
          applyFilters();
        }
      }
    } catch { /* on réessaiera */ }
  }
  if (!once) setTimeout(() => pollMilitary(), FEATURED_POLL_MS);
}

if (featuredBtn) {
  featuredBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFeatured(); });
  featuredBox.addEventListener('click', (e) => {
    if (e.target.closest('[data-iss]')) { issOuvre(); return; }
    const b = e.target.closest('[data-hex]');
    if (b) goToFeatured(b.dataset.hex);
  });
}

// Avions au milieu de l'Atlantique : le serveur donne leur dernière position reçue, la page
// calcule où ils devraient être (ocean.js). Un avion vraiment reçu passe toujours avant.
const OCEAN_POLL_MS = 45000;
let oceanTimer = null;
let oceanAt = 0;
async function pollOcean() {
  clearTimeout(oceanTimer);
  oceanTimer = setTimeout(pollOcean, OCEAN_POLL_MS);
  const b = map.getBounds();
  if (document.hidden || replay.active || Suivi3D.active() || !settings.ocean) return;
  if (b.getNorth() < -36 || b.getSouth() > 68 || b.getEast() < -82 || b.getWest() > 20) return; // l'Atlantique n'est pas à l'écran
  oceanAt = Date.now();
  try {
    const d = await (await fetch(`${API}/api/ocean`, { cache: 'no-store' })).json();
    if (!d.ok || !Array.isArray(d.aircraft) || replay.active) return;
    const decalage = Date.now() - d.now; // horloge de l'appareil en avance ou en retard sur le serveur
    applyOcean(d.aircraft.map((v) => ({ ...v, at: v.at + decalage })));
  } catch { /* serveur plus ancien ou occupé : la carte fonctionne sans */ }
}
function applyOcean(list) {
  const now = Date.now(), vus = new Set();
  for (const v of list) {
    const p = planes.get(v.hex);
    if (p && !isEst(p.ac) && (hasAlert(p.ac) || now - p.lastSeenAt < OCEAN.SILENCE_S * 1000)) continue;
    const e = OCEAN.estime(v, now);
    if (!e) continue;
    vus.add(v.hex);
    ingest({ hex: v.hex, flight: v.flight, r: v.r, t: v.t, desc: v.desc, category: v.category, dbFlags: v.dbFlags,
      alt_baro: v.alt, gs: v.gs, track: e.cap, lat: e.lat, lon: e.lon, seen_pos: 0, approx: 'est', est: v }, now);
  }
  for (const [hex, p] of planes) if (isEst(p.ac) && !vus.has(hex)) removePlane(hex, p); // arrivé près d'une côte, ou oublié
  applyFilters();
  if (selectedHex && vus.has(selectedHex)) { renderLive(); drawTrail(); }
}
function setOcean(on) {
  settings.ocean = on;
  localStorage.setItem('radar-ocean', on ? '1' : '0');
  document.getElementById('f-ocean').checked = on;
  applyFilters();
  if (on) pollOcean();
}
document.getElementById('f-ocean').checked = settings.ocean;
document.getElementById('f-ocean').addEventListener('change', (e) => setOcean(e.target.checked));
map.on('moveend', () => { if (Date.now() - oceanAt > 15000) { clearTimeout(oceanTimer); oceanTimer = setTimeout(pollOcean, 600); } });

// cercle : sur le globe, seule la zone demandée est renouvelée ; ailleurs, les avions déjà reçus restent affichés
function applyData(data, cercle) {
  lastData = data;
  els.map.classList.remove('stale');
  const seen = new Set();

  for (const ac of data.aircraft) {
    const p = ingest(ac, data.fetchedAt);
    if (p) seen.add(p.hex);
  }

  lastAreaSeen = seen;
  for (const [hex, p] of planes) {
    if (seen.has(hex) || (cercle && cercle.c.distanceTo([p.lat, p.lon]) > cercle.m && Date.now() - p.lastSeenAt < ZONE_STALE_MS)) continue;
    dropMissing(hex, p);
  }
  for (const [hex, h] of trails) if (!planes.has(hex) && Date.now() - h.lastSeen > 900000) trails.delete(hex);

  setSourceAttribution(data.source);
  if (data.fallback) setStatus('fallback', `${data.source} · secours`, data.attempts);
  else setStatus('ok', data.source, data.attempts);

  zoneCycle.shownToast = false;
  if (!data.aircraft.length) showToast('info', 'Aucun avion capté dans cette zone pour le moment.', zoneRank({ lat: map.getCenter().lat, lon: L.Util.wrapNum(map.getCenter().lng, [-180, 180], true) }) ? OCEAN_NOTE
    : 'Les sources gratuites dépendent d\'antennes de bénévoles : certaines régions (Arabie saoudite, Afrique, océans…) en ont très peu.');
  else hideToast();

  applyFilters();
  if (selectedHex) { renderLive(); drawTrail(); }
  if (!els.results.hidden) renderSearchResults();
  renderFeatured(); // liste « À la une » à jour si elle est ouverte
  if (selectedAirport) renderAirportLive(); // activité de l'aéroport à jour
}

// ---------------------------------------------------------------------
// État de la source et messages
// ---------------------------------------------------------------------
function setStatus(state, text, attempts) {
  els.status.className = `source ${state}`;
  els.statusText.textContent = text;
  let title = `Source des données : ${text}`;
  if (attempts && attempts.length) title += '\n' + attempts.map((a) => `${a.source} : ${a.ok ? 'OK' : a.error}`).join('\n');
  if (lastData) title += `\nMise à jour : ${new Date(lastData.fetchedAt).toLocaleTimeString('fr-FR')}`;
  els.status.title = title;
}
els.status.addEventListener('click', () => {
  showToast('info', `<b>${esc(els.statusText.textContent)}</b>`, esc(els.status.title).split('\n').slice(1).join('<br>'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
});

let toastTimer = null;
function showToast(type, title, detail) {
  clearTimeout(toastTimer);
  els.toast.className = type;
  els.toast.innerHTML = `<div>${title}${detail ? `<small>${detail}</small>` : ''}</div>`;
  els.toast.hidden = false;
}
// Un message d'urgence reste affiché au moins 12 s, même si les données se mettent à jour
let toastHoldUntil = 0;
function hideToast(force) {
  if (!force && Date.now() < toastHoldUntil) return;
  els.toast.hidden = true;
}

// ---------------------------------------------------------------------
// Animation fluide : on prolonge la trajectoire entre deux mises à jour
// ---------------------------------------------------------------------
function targetPos(p, now) {
  const ac = p.ac;
  if (isEst(ac)) { const e = OCEAN.estime(ac.est, now); return e ? [e.lat, e.lon] : [p.lat, p.lon]; }
  if (p.lost || isGround(ac) || !isNum(ac.gs) || ac.gs < 30 || !isNum(ac.track)) return [p.lat, p.lon];
  const sec = Math.min(90, Math.max(0, (now - p.posTime) / 1000)); // vue large : une zone peut attendre plus longtemps sa mise à jour
  const distNm = (ac.gs * sec) / 3600;
  const rad = (ac.track * Math.PI) / 180;
  return [p.lat + (distNm * Math.cos(rad)) / 60, p.lon + (distNm * Math.sin(rad)) / (60 * Math.cos((p.lat * Math.PI) / 180))];
}

let mapZooming = false;
map.on('zoomstart', () => { mapZooming = true; });
map.on('zoomend moveend', () => { mapZooming = false; }); // moveend : un vol interrompu ne signale pas la fin du zoom
let lastFrame = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  if (ts - lastFrame < 50) return; // ~20 images par seconde
  const dt = lastFrame ? Math.min(500, ts - lastFrame) : 50;
  lastFrame = ts;
  if (mapZooming || Suivi3D.visible()) return; // pendant l'animation de zoom, on laisse la carte travailler seule
  if (replay.active) { replayFrame(dt, ts); return; } // pendant le replay, seule la lecture du passé est animée
  const now = Date.now();
  const k = 1 - Math.exp(-dt / 400);
  const view = map.getBounds().pad(0.3);
  for (const p of planes.values()) {
    if (!p.shown) continue;
    const [tLat, tLon] = targetPos(p, now);
    const dLat = tLat - p.dispLat;
    const dLon = tLon - p.dispLon;
    if (Math.abs(dLat) > 0.08 || Math.abs(dLon) > 0.12) { p.dispLat = tLat; p.dispLon = tLon; }
    else { p.dispLat += dLat * k; p.dispLon += dLon * k; }
    if (Math.abs(dLat) + Math.abs(dLon) < 1e-7) continue;
    if (!p.dom) continue; // dessiné sur le canvas (redessiné une fois pour tous, plus bas)
    if (p.hex !== selectedHex && !view.contains([p.dispLat, p.dispLon])) continue;
    p.marker.setLatLng([p.dispLat, p.dispLon]);
  }
  if (canvasMode) planeLayer.draw();
  const sel = selectedHex && planes.get(selectedHex);
  if (sel && liveTrailLine) {
    const t = sel.history.trail;
    // Position approximative : on ne relie pas le dernier point GPS à une position estimée
    if (isEst(sel.ac)) liveTrailLine.setLatLngs(estPath(sel));
    else if (sel.ac.approx) liveTrailLine.setLatLngs([]);
    else if (t.length) liveTrailLine.setLatLngs([[t[t.length - 1][0], t[t.length - 1][1]], [sel.dispLat, sel.dispLon]]);
  }
  // Suivi : recentrage doux une fois par seconde
  if (sel && following && ts - followPanAt > 1000) {
    followPanAt = ts;
    map.panTo(followTarget(sel), { animate: true, duration: 1, easeLinearity: 1, noMoveStart: true });
  }
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------
// Filtres et compteur
// ---------------------------------------------------------------------
function passesFilters(p) {
  if (isEst(p.ac) && !settings.ocean) return false;
  const ground = isGround(p.ac);
  if (ground && !filters.ground) return false;
  if (!ground && !filters.air) return false;
  const alt = altFt(p.ac);
  if (filters.minFt != null && (alt == null || alt < filters.minFt)) return false;
  if (filters.maxFt != null && alt != null && alt > filters.maxFt) return false;
  if (!filters.cats.has(categoryOf(p.ac))) return false;
  if (filters.airlines.size && !filters.airlines.has(airlineCode(p.ac))) return false;
  return true;
}

function applyFilters() {
  if (replay.active) { updateCounter(); return; } // pendant le replay, les avions en direct restent cachés
  const b = map.getBounds();
  let n = 0;
  for (const p of planes.values()) {
    // Suivi en cours : seul l'avion suivi reste sur la carte. Carnet de vols ouvert : pas d'avions en direct.
    // Sinon, une urgence n'est jamais masquée
    p.shown = p.hex === selectedHex || (!following && (hasAlert(p.ac) || (!carnetOn() && passesFilters(p))));
    if (p.shown && b.contains([p.dispLat, p.dispLon])) n++;
  }
  // Beaucoup d'avions visibles : dessin sur canvas (seuils différents pour ne pas basculer sans arrêt)
  canvasMode = canvasMode ? n > CANVAS_OFF : n > CANVAS_ON;
  const near = b.pad(0.5);
  for (const p of planes.values()) {
    // Icône HTML seulement près de l'écran : inutile d'en créer des milliers pour des avions invisibles
    const dom = p.shown && !globeOn() && (p.hex === selectedHex || hasAlert(p.ac) || (!canvasMode && near.contains([p.dispLat, p.dispLon])));
    if (dom && !p.dom) {
      p.marker.setLatLng([p.dispLat, p.dispLon]).addTo(map);
      p.dom = true;
      p.styleKey = '';
      styleMarker(p);
    } else if (!dom && p.dom) {
      p.marker.remove();
      p.dom = false;
    }
  }
  planeLayer.draw();
  window.GLOBE?.avions();
  const active = filters.minFt != null || filters.maxFt != null || !filters.air || !filters.ground
    || filters.cats.size < Object.keys(CATS).length || filters.airlines.size > 0;
  els.filterDot.hidden = !active;
  updateCounter();
  if (!els.settings.hidden) renderClassFilters(); // compteurs à jour dans le menu ouvert
}

// Bouton rouge dans la barre du haut quand un avion est en urgence
const alertsBtn = document.getElementById('alerts');
let alertIndex = 0;
function alertPlanes() {
  return [...planes.values()].filter((p) => hasAlert(p.ac)).sort((a, b) => a.hex.localeCompare(b.hex));
}
function updateAlerts() {
  const list = alertPlanes();
  alertsBtn.hidden = !list.length;
  // Le titre de l'onglet signale aussi les urgences (visible même dans un autre onglet)
  const title = list.length ? `(${list.length} urgence${list.length > 1 ? 's' : ''}) Radar Avions` : 'Radar Avions';
  if (document.title !== title) document.title = title;
  if (!list.length) return;
  const codes = [...new Set(list.map((p) => alertText(p.ac).code))].join(' · ');
  alertsBtn.querySelector('span').textContent = list.length === 1 ? `Urgence ${codes}` : `${list.length} urgences · ${codes}`;
  alertsBtn.title = list.map((p) => { const a = alertText(p.ac); return `${callsignOf(p.ac) || p.ac.r || p.hex.toUpperCase()} : ${a.code} ${a.label}`; }).join('\n');
}
alertsBtn.addEventListener('click', () => {
  const list = alertPlanes();
  if (!list.length) return;
  const p = list[alertIndex++ % list.length];
  els.results.hidden = true;
  select(p.hex);
  // L'avion peut être à l'autre bout du monde : on « vole » jusqu'à lui,
  // en le plaçant dans la partie visible (au-dessus de la fiche sur téléphone)
  const ll = L.latLng(p.dispLat, p.dispLon);
  const far = !map.getBounds().pad(0.5).contains(ll);
  const zoom = far ? Math.max(7, Math.min(map.getZoom(), 9)) : map.getZoom();
  const target = centerAbovePanel(ll, zoom);
  if (far) map.flyTo(target, zoom, { duration: 1.5 });
  else map.panTo(target);
});

// Centre de carte qui garde un point visible : sur téléphone, la fiche couvre
// le bas de l'écran, on place donc le point dans le quart haut
function centerAbovePanel(ll, zoom) {
  if (globeOn()) return ll; // le globe se décale lui-même
  if (window.innerWidth > 760 || els.panel.hidden) return ll;
  const h = map.getSize().y;
  return map.unproject(map.project(ll, zoom).add([0, h * 0.25]), zoom);
}

// ---------------------------------------------------------------------
// Cadre en bas à gauche : nombre d'avions par catégorie dans la zone affichée
// ---------------------------------------------------------------------
const statsBox = document.getElementById('stats');
const statsRows = document.getElementById('stats-rows');
const statsTotal = document.getElementById('stats-total');
const statsHead = document.getElementById('stats-head');
let statsKey = '';

function updateStats(bounds) {
  const count = Object.fromEntries(Object.keys(CATS).map((c) => [c, 0]));
  let alerts = 0;
  let total = 0;
  let est = 0; // positions estimées : comptées à part, jamais avec les avions reçus
  for (const p of planes.values()) {
    if (!bounds.contains([p.dispLat, p.dispLon])) continue;
    if (isEst(p.ac)) { est++; continue; }
    total++;
    count[categoryOf(p.ac)]++;
    if (hasAlert(p.ac)) alerts++;
  }
  // On ne redessine que si quelque chose a changé
  const key = `${total}|${alerts}|${est}|${settings.ocean}|${Object.values(count).join(',')}|${[...filters.cats].join(',')}`;
  if (key === statsKey) return;
  statsKey = key;
  statsTotal.textContent = nf0.format(total);
  const max = Math.max(1, ...Object.values(count));
  let html = alerts ? `<button type="button" class="stat-row alert" data-stat="alerts"><i style="background:${ALERT_COLOR}"></i><span>Urgences</span><b>${alerts}</b><span class="bar"><em style="width:100%;background:${ALERT_COLOR}"></em></span></button>` : '';
  html += Object.entries(CATS).map(([id, c]) => {
    const off = !filters.cats.has(id);
    const cls = `stat-row${off ? ' off' : ''}${count[id] ? '' : ' zero'}`;
    return `<button type="button" class="${cls}" data-stat="${id}" title="${off ? 'Afficher' : 'Masquer'} : ${esc(c.label)}">
      <i style="background:${c.color}"></i><span>${esc(c.short)}</span><b>${count[id]}</b>
      <span class="bar"><em style="width:${(count[id] / max) * 100}%;background:${c.color}"></em></span>
    </button>`;
  }).join('');
  if (est || !settings.ocean) html += `<button type="button" class="stat-row${settings.ocean ? '' : ' off'}" data-stat="est" title="${settings.ocean ? 'Masquer' : 'Afficher'} : avions au milieu de l'Atlantique, position estimée">
      <i class="hollow" style="color:${EST_COLOR()}"></i><span>Estimés</span><b>${est}</b><span class="bar"></span></button>`;
  statsRows.innerHTML = html;
}

// Clic sur une catégorie : la masquer / l'afficher. Clic sur « Urgences » : y aller.
statsRows.addEventListener('click', (e) => {
  const b = e.target.closest('[data-stat]');
  if (!b) return;
  const id = b.dataset.stat;
  if (id === 'alerts') { alertsBtn.click(); return; }
  if (id === 'est') { setOcean(!settings.ocean); return; }
  if (filters.cats.has(id)) filters.cats.delete(id); else filters.cats.add(id);
  applyFilters();
});
// Replier / déplier le cadre (mémorisé)
function setStatsCollapsed(c) {
  statsBox.classList.toggle('collapsed', c);
  statsHead.setAttribute('aria-expanded', String(!c));
  localStorage.setItem('radar-statsCollapsed', c ? '1' : '0');
}
statsHead.addEventListener('click', () => setStatsCollapsed(!statsBox.classList.contains('collapsed')));
setStatsCollapsed(localStorage.getItem('radar-statsCollapsed') === '1');

function updateCounter() {
  const b = map.getBounds();
  let n = 0;
  for (const p of planes.values()) if (p.shown && !isEst(p.ac) && b.contains([p.dispLat, p.dispLon])) n++;
  els.counter.querySelector('b').textContent = nf0.format(n);
  els.counter.querySelector('span').textContent = n > 1 ? ' avions' : ' avion';
  updateAlerts();
  updateStats(b);
  // Étiquettes (logos) seulement quand la carte n'est pas trop chargée
  els.map.classList.toggle('labels-on', map.getZoom() >= 10 || n <= 25);
  let recus = 0;
  for (const p of planes.values()) if (!isEst(p.ac)) recus++;
  els.counter.title = `${n} avion(s) visible(s) sur la carte · ${recus} reçu(s) dans la zone interrogée`;
}

function readFilterInputs() {
  const toFt = (v) => (v === '' || !isFinite(Number(v)) ? null : metric() ? Number(v) / FT_TO_M : Number(v));
  filters.minFt = toFt(els.fMin.value);
  filters.maxFt = toFt(els.fMax.value);
  filters.air = els.fAir.checked;
  filters.ground = els.fGround.checked;
  applyFilters();
}
[els.fMin, els.fMax].forEach((i) => i.addEventListener('input', readFilterInputs));
[els.fAir, els.fGround].forEach((i) => i.addEventListener('change', readFilterInputs));
els.fReset.addEventListener('click', () => {
  els.fMin.value = ''; els.fMax.value = ''; els.fAir.checked = true; els.fGround.checked = true;
  Object.keys(CATS).forEach((c) => filters.cats.add(c));
  filters.airlines.clear();
  readFilterInputs();
});

// ---------------------------------------------------------------------
// Classement : catégories (avec nombre d'avions) et compagnies présentes
// ---------------------------------------------------------------------
const catsBox = document.getElementById('cats');
const airlinesBox = document.getElementById('airlines');
const airSearch = document.getElementById('air-search');
const airClear = document.getElementById('air-clear');

function renderClassFilters() {
  // Nombre d'avions reçus par catégorie et par compagnie
  const catCount = Object.fromEntries(Object.keys(CATS).map((c) => [c, 0]));
  const airCount = new Map();
  for (const p of planes.values()) {
    if (isEst(p.ac)) continue;
    const cat = categoryOf(p.ac);
    catCount[cat]++;
    const code = airlineCode(p.ac);
    if (code && (cat === 'airline' || cat === 'cargo')) airCount.set(code, (airCount.get(code) || 0) + 1);
  }
  catsBox.innerHTML = Object.entries(CATS).map(([id, c]) => `
    <button type="button" class="cat${filters.cats.has(id) ? ' on' : ''}" data-cat="${id}" aria-pressed="${filters.cats.has(id)}">
      <i style="background:${c.color}"></i><span>${esc(c.label)}</span><b>${catCount[id]}</b>
    </button>`).join('');

  // Compagnies : celles choisies d'abord, puis par nombre d'avions
  const q = airSearch.value.trim().toUpperCase();
  for (const code of filters.airlines) if (!airCount.has(code)) airCount.set(code, 0);
  const list = [...airCount.entries()]
    .map(([code, n]) => ({ code, n, name: airlineName(code) }))
    .filter((a) => !q || a.code.includes(q) || a.name.toUpperCase().includes(q))
    .sort((a, b) => (filters.airlines.has(b.code) - filters.airlines.has(a.code)) || b.n - a.n || a.name.localeCompare(b.name));
  airlinesBox.innerHTML = list.length ? list.slice(0, 60).map((a) => {
    const iata = AIRLINE_IATA[a.code];
    const on = filters.airlines.has(a.code);
    return `<button type="button" class="air${on ? ' on' : ''}" data-air="${a.code}" aria-pressed="${on}">
      <span class="check"></span>
      ${iata ? `<img src="${logoUrl(iata)}" alt="" onerror="this.remove()">` : ''}
      <span class="name">${esc(a.name)}</span><small>${a.code}</small><b>${a.n}</b>
    </button>`;
  }).join('') : '<div class="air-empty">Aucune compagnie dans la zone affichée.</div>';
  airClear.hidden = !filters.airlines.size;
}

catsBox.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  const c = b.dataset.cat;
  if (filters.cats.has(c)) filters.cats.delete(c); else filters.cats.add(c);
  applyFilters();
});
document.getElementById('cat-all').addEventListener('click', () => {
  Object.keys(CATS).forEach((c) => filters.cats.add(c));
  applyFilters();
});
airlinesBox.addEventListener('click', (e) => {
  const b = e.target.closest('[data-air]');
  if (!b) return;
  const c = b.dataset.air;
  if (filters.airlines.has(c)) filters.airlines.delete(c); else filters.airlines.add(c);
  applyFilters();
});
airClear.addEventListener('click', () => { filters.airlines.clear(); applyFilters(); });
airSearch.addEventListener('input', renderClassFilters);

// ---------------------------------------------------------------------
// Menu des réglages
// ---------------------------------------------------------------------
function toggleSettings(open) {
  const willOpen = open ?? els.settings.hidden;
  els.settings.hidden = !willOpen;
  els.btnSettings.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) { renderClassFilters(); toggleFeatured(false); }
}
els.btnSettings.addEventListener('click', (e) => { e.stopPropagation(); toggleSettings(); });
document.addEventListener('click', (e) => {
  // composedPath : le chemin du clic tel qu'il était au moment du clic (même si la liste a été redessinée depuis)
  const path = e.composedPath();
  if (!els.settings.hidden && !path.includes(els.settings) && !path.includes(els.btnSettings)) toggleSettings(false);
  if (featuredBox && !featuredBox.hidden && !path.includes(featuredBox) && !path.includes(featuredBtn)) toggleFeatured(false);
  if (!e.target.closest('.search')) els.results.hidden = true;
});

function setSetting(name, value) {
  if (settings[name] === value) return;
  const prevUnits = settings.units;
  settings[name] = value;
  localStorage.setItem(`radar-${name}`, value);
  if (name === 'units' && prevUnits !== value) {
    // On convertit les valeurs déjà saisies dans les filtres
    const conv = (inp, ft) => { if (ft != null) inp.value = Math.round(value === 'metric' ? ft * FT_TO_M : ft); };
    conv(els.fMin, filters.minFt);
    conv(els.fMax, filters.maxFt);
  }
  applySettings();
}

// ---------------------------------------------------------------------
// Choix du fond de carte (menu Réglages), avec une vignette d'aperçu
// ---------------------------------------------------------------------
// Vignette : le morceau de carte qui contient la région parisienne (zoom 8)
const thumbUrl = (url) => url.replace('{s}', 'a').replace('{z}', '8').replace('{x}', '129').replace('{y}', '88').replace('{r}', '');
const basemapsBox = document.getElementById('basemaps');
function renderBasemapChoices() {
  if (!basemapsBox) return;
  const darkUi = document.documentElement.dataset.theme === 'dark';
  basemapsBox.innerHTML = Object.entries(BASEMAPS).map(([id, b]) => `
    <button type="button" class="basemap${id === baseId ? ' on' : ''}" data-base="${id}" aria-pressed="${id === baseId}" title="${esc(b.note)}">
      <span class="thumb${b.darkFilter && darkUi ? ' dark-filter' : ''}" style="background:${b.bg}">
        ${b.layers.map((l) => `<img src="${thumbUrl(l.url)}" alt="" loading="lazy">`).join('')}
        ${b.fr ? '<em>FR</em>' : ''}
      </span>
      <span class="bm-name">${esc(b.name)}</span>
    </button>`).join('');
}
if (basemapsBox) {
  basemapsBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-base]');
    if (b) setSetting('basemap', b.dataset.base);
  });
}

// Thème réellement affiché : en mode Auto, celui de l'ordinateur ou du téléphone
const systemLight = window.matchMedia('(prefers-color-scheme: light)');
function effectiveTheme() {
  if (settings.theme === 'auto') return systemLight.matches ? 'light' : 'dark';
  return settings.theme === 'light' ? 'light' : 'dark';
}
// En mode Auto, on suit le changement clair / sombre de l'ordinateur en direct
systemLight.addEventListener('change', () => { if (settings.theme === 'auto') applySettings(); });

function applySettings() {
  document.querySelectorAll('.seg').forEach((seg) => {
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.value === settings[seg.dataset.setting]));
  });
  // Apparence : interface et carte basculent ensemble
  const theme = effectiveTheme();
  document.documentElement.dataset.theme = theme;
  restyleAirports();
  if (baseId !== settings.basemap) setBasemap(settings.basemap);
  applyMapLook();
  renderBasemapChoices();
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#15181c' : '#f5f6f8';
  els.fUnit.textContent = metric() ? 'm' : 'ft';
  els.fMin.step = els.fMax.step = metric() ? 100 : 500;
  // Légende des altitudes
  const stops = [];
  for (let ft = 0; ft <= 42000; ft += 2000) stops.push(`${altColor(ft)} ${(ft / 42000) * 100}%`);
  els.legend.querySelector('.legend-bar').style.background = `linear-gradient(to right, ${stops.join(',')})`;
  const ticks = metric() ? ['0', '3 km', '6 km', '9 km', '12 km'] : ['0', '10k', '20k', '30k', '40k ft'];
  els.legend.querySelector('.legend-ticks').innerHTML = ticks.map((t) => `<span>${t}</span>`).join('');
  updateLegend();
  restyleAll();
  if (selectedHex) { renderStatic(); renderLive(); }
  Suivi3D.refreshLook();
  window.GLOBE?.refait();
  window.CARNET?.dessine();
}
document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (b) setSetting(seg.dataset.setting, b.dataset.value);
  });
});

// La légende n'apparaît que lorsqu'elle sert : couleurs par altitude ou par
// catégorie, ou trace de l'avion choisi (toujours colorée selon l'altitude)
function updateLegend() {
  const showAlt = settings.colorMode === 'altitude' || Boolean(selectedHex);
  const showCats = settings.colorMode === 'category';
  els.legend.querySelector('.legend-bar').hidden = !showAlt;
  els.legend.querySelector('.legend-ticks').hidden = !showAlt;
  const cats = els.legend.querySelector('.legend-cats');
  cats.hidden = !showCats;
  if (showCats) cats.innerHTML = Object.values(CATS).map((c) => `<span><i style="background:${c.color}"></i>${esc(c.label)}</span>`).join('');
  els.legend.hidden = !(showAlt || showCats);
}

// ---------------------------------------------------------------------
// Sélection d'un avion
// ---------------------------------------------------------------------
function select(hex) {
  if (selectedHex === hex) return;
  if (following) setFollow(false); // on suivait un autre avion
  atcStop();
  selectedAirport = null; // ouvrir un vol ferme la fiche d'aéroport
  issFerme(true);
  window.CARNET?.ferme(true);
  atcFrom = null;
  const prev = selectedHex && planes.get(selectedHex);
  selectedHex = hex;
  if (prev) { prev.styleKey = ''; styleMarker(prev); }
  const p = planes.get(hex);
  if (!p) return;
  applyFilters();
  p.styleKey = '';
  styleMarker(p);
  els.panel.hidden = false;
  els.panel.scrollTop = 0;
  document.body.classList.add('panel-open');
  updateLegend();
  renderStatic();
  renderLive();
  drawTrail();
  loadTrail(p);
  loadRoute(p);
  loadPhoto(p);
  loadInfo(p);
  // Sur téléphone, la fiche couvre le bas de l'écran : on remonte l'avion
  if (window.innerWidth <= 760 && !globeOn()) {
    const pt = map.latLngToContainerPoint([p.dispLat, p.dispLon]);
    const h = map.getSize().y;
    if (pt.y > h * 0.35) map.panBy([0, pt.y - h * 0.22]);
  }
}

// ---------------------------------------------------------------------
// « Suivre cet avion » : les autres avions sont masqués et une vue en 3D accompagne
// l'avion (suivi3d.js). Pendant qu'elle se charge, ou si la 3D est impossible sur cet
// appareil, la carte normale reste centrée sur l'avion.
// ---------------------------------------------------------------------
let following = false;
let followPanAt = 0;
// Point sur lequel centrer la carte : l'avion lui-même, sauf sur téléphone où
// la fiche couvre le bas de l'écran (on garde alors l'avion dans le quart haut)
function followTarget(p) {
  const ll = L.latLng(p.dispLat, p.dispLon);
  if (globeOn() || window.innerWidth > 760 || els.panel.hidden) return ll;
  const h = map.getSize().y;
  return map.containerPointToLatLng(map.latLngToContainerPoint(ll).add([0, h * 0.25]));
}
const followLabel = () => (following ? 'Arrêter le suivi' : 'Suivre cet avion');
const followTitle = () => (following ? 'Revenir à la carte normale, avec tous les avions'
  : 'Vue en 3D qui accompagne l\'avion (les autres avions sont masqués)');
function setFollow(on) {
  if (on === following) return;
  following = on;
  const b = $('panel-follow');
  if (b) {
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('span').textContent = followLabel();
    b.title = followTitle();
  }
  const p = selectedHex && planes.get(selectedHex);
  if (on && p) {
    map.panTo(followTarget(p));
    start3D(p);
  } else if (!on) {
    stop3D(p);
    clearShared();
  }
  applyFilters(); // pendant le suivi, les autres avions sont masqués
}

function start3D(p) {
  const why = isEst(p.ac) ? 'Pas de vue 3D : la position de cet avion est estimée'
    : p.ac.approx ? 'Cet avion n\'émet pas sa position exacte'
    : !Suivi3D.supported() ? 'Ce navigateur ne sait pas afficher la 3D' : null;
  if (why) return no3D(why);
  showToast('info', '<b>Chargement de la vue 3D…</b>');
  const loaded = () => {
    if (els.toast.className === 'info') hideToast(true); // sauf si une urgence s'est affichée entre-temps
    if (globeOn() && Suivi3D.visible()) { globeRetour = true; GLOBE.ferme(); } // on y reviendra à la fin du suivi
  };
  Suivi3D.open(p).then(loaded).catch((e) => {
    console.warn('Vue 3D impossible :', e);
    Suivi3D.close();
    if (!following) return;
    no3D('La vue 3D n\'a pas pu se charger');
    scheduleRefresh(0);
  });
}
function no3D(why) {
  showToast('warn', `<b>${why}.</b>`, 'L\'avion est suivi sur la carte normale.');
  toastHoldUntil = Date.now() + 7000;
  toastTimer = setTimeout(() => hideToast(true), 7000);
}
// Retour à la carte normale, centrée sur l'avion, puis mise à jour de tous les avions
function stop3D(p) {
  if (!Suivi3D.active()) return;
  Suivi3D.close();
  if (p) {
    [p.dispLat, p.dispLon] = targetPos(p, Date.now());
    p.marker.setLatLng([p.dispLat, p.dispLon]);
    map.setView(followTarget(p), map.getZoom(), { animate: false });
    drawTrail();
  }
  if (globeRetour) ouvreGlobe(false); else scheduleRefresh(0);
}
function lostToast(p) {
  showToast('warn', `<b>Signal perdu : ${esc(callsignOf(p.ac) || p.hex.toUpperCase())} n'est plus capté.</b>`,
    `La carte garde sa dernière position, reçue à ${new Date(p.posTime).toLocaleTimeString('fr-FR')}.`);
  toastHoldUntil = Date.now() + 10000;
  toastTimer = setTimeout(() => hideToast(true), 10000);
}
map.on('dragstart', () => { if (following) setFollow(false); }); // on reprend la main

// ---------------------------------------------------------------------
// « Partager » : un lien « ?avion=code&vol=numéro » qui ouvre directement l'avion en 3D.
// Le code hex désigne l'appareil ; le numéro de vol sert seulement aux messages.
// ---------------------------------------------------------------------
const shareName = (ac) => callsignOf(ac) || ac.r || ac.hex.toUpperCase();
function shareUrl(p) {
  const site = location.protocol === 'https:' ? location.origin + location.pathname.replace(/[^/]*$/, '') : CFG.siteUrl || location.origin;
  const vol = shareName(p.ac).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
  return `${site.replace(/\/+$/, '')}/?avion=${p.hex}${vol ? `&vol=${vol}` : ''}`;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* navigateur ancien ou accès refusé */ }
  const t = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* le lien sera affiché */ }
  t.remove();
  return ok;
}
function noteToast(type, title, detail, ms = 7000) {
  showToast(type, title, detail);
  toastHoldUntil = Date.now() + ms;
  toastTimer = setTimeout(() => hideToast(true), ms);
}
async function sharePlane() {
  const p = selectedHex && planes.get(selectedHex);
  if (!p) return;
  if (isEst(p.ac)) return noteToast('warn', '<b>Pas de lien pour le moment.</b>', 'La position de cet avion est estimée. Le partage remarchera quand une antenne le captera.');
  const url = shareUrl(p);
  const name = shareName(p.ac);
  // Téléphone et tablette : la fenêtre de partage de l'appareil (WhatsApp, Messages, Instagram…)
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: `${name} · Radar Avions`, text: `${name} en direct et en 3D`, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; } // partage annulé
  }
  if (await copyText(url)) noteToast('info', '<b>Lien copié.</b>', `Il ouvre ${esc(name)} directement en 3D, tant que l'avion est capté.`);
  else noteToast('warn', '<b>Copie impossible ici.</b>', `Voici le lien : <span class="share-url">${esc(url)}</span>`, 20000);
}

const SHARED = (() => {
  const q = new URLSearchParams(location.search);
  const hex = (q.get('avion') || '').trim().toLowerCase();
  const vol = (q.get('vol') || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
  return /^~?[0-9a-f]{6}$/.test(hex) ? { hex, vol } : null;
})();
// Suivi terminé : l'adresse redevient normale, pour qu'un rechargement ne rouvre pas l'avion
function clearShared() {
  const q = new URLSearchParams(location.search);
  if (!q.has('avion')) return;
  q.delete('avion');
  q.delete('vol');
  history.replaceState(null, '', location.pathname + (String(q) ? `?${q}` : '') + location.hash);
}
async function openShared() {
  if (!SHARED) return;
  const { hex, vol } = SHARED;
  Suivi3D.preload(); // la 3D se charge pendant qu'on cherche l'avion
  showToast('info', `<b>Recherche de ${esc(vol || 'l\'avion partagé')}…</b>`);
  let p = null;
  let answered = false;
  for (let i = 0; i < 4 && !answered; i++) {
    if (i) await new Promise((r) => setTimeout(r, 3000)); // source occupée : on redemande
    try {
      const res = await fetch(`${API}/api/aircraft/hex?hex=${encodeURIComponent(hex)}`, { cache: 'no-store' });
      const d = await res.json();
      answered = Boolean(d.ok);
      const ac = answered && (d.aircraft || []).find((a) => a.hex && a.hex.toLowerCase() === hex);
      if (ac) p = ingest(ac, d.fetchedAt);
    } catch { /* on réessaie */ }
    if (selectedHex || selectedAirport) return; // le visiteur a déjà choisi autre chose
  }
  if (!p) {
    clearShared();
    if (!answered) return noteToast('warn', '<b>Les données des avions ne répondent pas.</b>', 'Le lien reste bon : il suffit de le rouvrir dans une minute.', 12000);
    return noteToast('warn', `<b>${esc(vol || 'Cet avion')} n'est plus capté.</b>`, 'Il a sans doute atterri, ou il survole une région sans antenne. La carte montre les autres avions.', 12000);
  }
  map.setView([p.dispLat, p.dispLon], 9, { animate: false });
  applyFilters();
  select(p.hex);
  setFollow(true);
  const now = callsignOf(p.ac);
  if (vol && now && vol !== now && vol !== String(p.ac.r || '').toUpperCase()) {
    noteToast('warn', `<b>Cet avion fait maintenant un autre vol : ${esc(now)}.</b>`, `Le lien avait été partagé pendant le vol ${esc(vol)}.`, 9000);
  }
}

function deselect() {
  setFollow(false);
  const prev = selectedHex && planes.get(selectedHex);
  selectedHex = null;
  if (prev) { prev.styleKey = ''; styleMarker(prev); }
  els.panel.hidden = true;
  document.body.classList.remove('panel-open');
  trailLayer.clearLayers();
  routeLayer.clearLayers();
  liveTrailLine = null;
  updateLegend();
  applyFilters();
}
const fermeFiche = () => { if (selectedHex) deselect(); else if (selectedAirport) closeAirport(); else issFerme(); }; // le carnet de vols reste ouvert : on regarde ses trajets
map.on('click', (e) => { if (!e.planeHit) fermeFiche(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!els.settings.hidden) toggleSettings(false);
  else if (following && document.activeElement !== els.search) setFollow(false);
  else if (selectedHex && document.activeElement !== els.search) deselect();
  else if (selectedAirport && document.activeElement !== els.search) closeAirport();
  else if (carnetOn()) CARNET.recule();
  else if (document.activeElement !== els.search) issFerme();
});

// Points d'un arc de grand cercle (le plus court chemin sur la Terre)
function greatCircle(a, b, n = 48) {
  const rad = Math.PI / 180;
  const [la1, lo1, la2, lo2] = [a[0] * rad, a[1] * rad, b[0] * rad, b[1] * rad];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2));
  if (!d) return [a, b];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
    const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
    const z = A * Math.sin(la1) + B * Math.sin(la2);
    out.push([Math.atan2(z, Math.hypot(x, y)) / rad, Math.atan2(y, x) / rad]);
  }
  return out;
}

// Le début du vol n'a pas été enregistré : on l'estime depuis l'aéroport de départ
function estimatedStart(p) {
  const r = routeCache.get(callsignOf(p.ac));
  const t = p.history.trail;
  if (!r || r.error || !t.length || !routeGeo(p, r).plausible) return null;
  const o = [r.origin.latitude, r.origin.longitude];
  const first = [t[0][0], t[0][1]];
  if (t[0][3] || kmBetween(o, first) < 25) return null; // trajet déjà complet depuis le départ
  return greatCircle(o, first);
}

function trailInfo(p) {
  const t = p.history.trail.filter((pt) => isNum(pt[4]));
  if (!t.length) return '';
  const start = new Date(t[0][4] * 1000);
  const mins = Math.round((Date.now() / 1000 - t[0][4]) / 60);
  const dur = mins >= 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}` : `${mins} min`;
  const est = estimatedStart(p);
  return `<div class="fp-trail"><span class="sw solid"></span>Trajet enregistré depuis ${start.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (${dur})${est ? '<br><span class="sw dash"></span>Début estimé depuis l\'aéroport de départ' : ''}</div>`;
}

function drawTrail() {
  trailLayer.clearLayers();
  liveTrailLine = null;
  const p = selectedHex && planes.get(selectedHex);
  if (!p) return;
  const t = p.history.trail;
  // Début estimé : de l'aéroport de départ au premier point enregistré
  const est = estimatedStart(p);
  if (est) {
    L.polyline(est, { color: '#c9ced4', weight: 2, opacity: 0.55, dashArray: '2 6', interactive: false, lineCap: 'round' }).addTo(trailLayer);
  }
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1], b = t[i];
    const gap = isNum(a[4]) && isNum(b[4]) && b[4] - a[4] > 300; // plus de 5 min sans données
    L.polyline([[a[0], a[1]], [b[0], b[1]]], gap
      ? { color: '#9aa0a6', weight: 2, opacity: 0.6, dashArray: '3 6', interactive: false, lineCap: 'round' }
      : { color: altColor(b[2], b[3]), weight: 3, opacity: 0.95, interactive: false, lineCap: 'round' }
    ).addTo(trailLayer);
  }
  if (isEst(p.ac)) {
    liveTrailLine = L.polyline(estPath(p), { color: EST_COLOR(), weight: 2, opacity: 0.9, dashArray: '3 6', interactive: false, lineCap: 'round' }).addTo(trailLayer);
  } else if (t.length) {
    const last = t[t.length - 1];
    liveTrailLine = L.polyline([[last[0], last[1]], [p.dispLat, p.dispLon]], {
      color: altColor(last[2], last[3]), weight: 3, opacity: 0.95, interactive: false, lineCap: 'round',
    }).addTo(trailLayer);
  }
}
// Chemin estimé, de la dernière position reçue jusqu'à maintenant
function estPath(p) {
  const v = p.ac.est, now = Date.now(), out = [];
  for (let i = 0; i <= 12; i++) { const e = OCEAN.estime(v, v.at + ((now - v.at) * i) / 12); if (e) out.push([e.lat, e.lon]); }
  return out;
}

// ---------------------------------------------------------------------
// Fiche de vol : partie fixe (en-tête + photo) et partie vivante
// ---------------------------------------------------------------------
const photoCache = new Map();

function renderStatic() {
  const p = selectedHex && planes.get(selectedHex);
  if (!p) return;
  const ac = p.ac;
  const cs = callsignOf(ac);
  const route = routeCache.get(cs);
  const airline = (route && route.airline && route.airline.name) || airlineOf(cs) || ac.ownOp || '';
  const iata = route && route.callsign_iata && route.callsign_iata !== cs ? route.callsign_iata : '';
  const tags = [];
  if (ac.t) tags.push(SHAPES.typeTrusted(ac) ? `<span class="tag accent" title="${esc(ac.desc || '')}">${esc(ac.t)}</span>`
    : `<span class="tag" title="Type donné par la base de données, sans doute périmé">${esc(ac.t)} ?</span>`);
  if (ac.r) tags.push(`<span class="tag">${esc(ac.r)}</span>`);
  const age = ageOf(ac);
  if (age) tags.push(`<span class="tag" title="Construit en ${age.year}">${age.text}</span>`);
  const cat = categoryOf(ac);
  if (cat !== 'airline') tags.push(`<span class="tag cat-tag"><i style="background:${CATS[cat].color}"></i>${esc(CATS[cat].label)}</span>`);
  if (hasAlert(ac)) tags.push('<span class="tag danger">Urgence</span>');
  if (isEst(ac)) tags.push('<span class="tag est">Position estimée</span>');

  els.panelStatic.innerHTML = `
    <div class="fp-head">
      <div class="fp-id">
        <div class="fp-callsign">${esc(cs || ac.r || ac.hex.toUpperCase())}${iata ? `<small>${esc(iata)}</small>` : ''}</div>
        <div class="fp-airline">${iataOf(cs) ? `<img class="fp-logo" src="${logoUrl(iataOf(cs))}" alt="" onerror="this.remove()">` : ''}<span>${esc(airline || (ac.desc && SHAPES.typeTrusted(ac) ? ac.desc : /^F-W/i.test(ac.r || '') ? 'Avion d\'essai ou de livraison' : 'Compagnie inconnue'))}</span></div>
        <div class="fp-tags">${tags.join('')}</div>
      </div>
      <button class="close" id="panel-close" type="button" aria-label="Fermer la fiche">${ICON_CLOSE}</button>
    </div>
    <div class="fp-actions">
      <button class="follow${following ? ' on' : ''}" id="panel-follow" type="button" aria-pressed="${following}" title="${esc(followTitle())}">${ICON_LOCATE}<span>${followLabel()}</span></button>
      <button class="fp-share" id="panel-share" type="button" title="Partager un lien qui ouvre cet avion en 3D">${ICON_SHARE}<span>Partager</span></button>
      <button class="fp-share fp-carnet" id="panel-carnet" type="button" title="J'ai pris ce vol : l'ajouter à mon carnet" aria-label="Ajouter ce vol à mon carnet">${ICON_CARNET}</button>
    </div>
    <figure class="fp-photo" id="fp-photo">${photoHtml(p)}</figure>`;
  $('panel-close').addEventListener('click', deselect);
  $('panel-follow').addEventListener('click', () => setFollow(!following));
  $('panel-share').addEventListener('click', sharePlane);
  $('panel-carnet').addEventListener('click', () => ouvreCarnet({ avion: planes.get(selectedHex) }));
  $('panel-follow').addEventListener('pointerenter', Suivi3D.preload, { once: true }); // la 3D commence à se charger
  const img = els.panelStatic.querySelector('.fp-photo img');
  if (img) {
    if (img.complete) img.classList.add('loaded');
    else img.addEventListener('load', () => img.classList.add('loaded'));
  }
}

function photoHtml(p) {
  const ph = photoCache.get(p.hex);
  const silhouette = `<div class="ph-plane">${SHAPES.svgOf(p.shape)}</div>`;
  if (!ph || ph.loading) {
    return `<div class="placeholder">${silhouette}</div>`;
  }
  if (!ph.src) return `<div class="placeholder">${silhouette}<span>Pas de photo de cet appareil</span></div>`;
  return `<a href="${esc(ph.link)}" target="_blank" rel="noopener"><img src="${esc(ph.src)}" alt="Photo de l'appareil ${esc(p.ac.r || '')}" /></a>
    <figcaption>© ${esc(ph.photographer)} · <a href="${esc(ph.link)}" target="_blank" rel="noopener">planespotters.net</a></figcaption>`;
}

async function loadPhoto(p) {
  if (photoCache.has(p.hex)) return;
  photoCache.set(p.hex, { loading: true });
  const box = $('fp-photo');
  if (box) box.classList.add('loading');
  try {
    const res = await fetch(`https://api.planespotters.net/pub/photos/hex/${encodeURIComponent(p.hex)}`);
    const data = await res.json();
    const ph = data && Array.isArray(data.photos) && data.photos[0];
    photoCache.set(p.hex, ph ? {
      src: (ph.thumbnail_large || ph.thumbnail || {}).src, link: ph.link, photographer: ph.photographer || 'inconnu',
    } : { src: null });
  } catch {
    photoCache.delete(p.hex); // on réessaiera au prochain clic
    photoCache.set(p.hex, { src: null });
    setTimeout(() => photoCache.delete(p.hex), 60000);
  }
  if (selectedHex === p.hex) renderStatic();
}

// ---------------------------------------------------------------------
// Informations sur l'appareil : âge, propriétaire, pays, caractéristiques
// ---------------------------------------------------------------------
const TYPES = window.AIRCRAFT_TYPES || {};
const REG_PREFIXES = (window.REG_PREFIXES || []).slice().sort((a, b) => b[0].length - a[0].length);
const infoCache = new Map(); // hex -> fiche (ou { loading: true })

// Âge : seulement si l'année de construction est connue (sinon rien n'est inventé)
function ageOf(ac) {
  const y = Number(ac.year);
  const now = new Date().getFullYear();
  if (!Number.isInteger(y) || y < 1900 || y > now) return null;
  const n = now - y;
  return { year: y, years: n, text: n === 0 ? 'neuf' : n === 1 ? '1 an' : `${n} ans` };
}

function countryOfReg(reg) {
  if (!reg) return null;
  const r = reg.toUpperCase();
  const hit = REG_PREFIXES.find(([pre]) => r.startsWith(pre));
  return hit ? hit[1] : null;
}

async function loadInfo(p) {
  if (infoCache.has(p.hex)) return;
  infoCache.set(p.hex, { loading: true });
  try {
    const res = await fetch(`${API}/api/aircraft-info?hex=${encodeURIComponent(p.hex)}`);
    infoCache.set(p.hex, await res.json());
  } catch {
    infoCache.delete(p.hex); // on réessaiera au prochain clic
    return;
  }
  if (selectedHex === p.hex) renderLive();
}

// Une fiche de base de données est-elle bien celle de CET avion ?
// Les codes hex sont parfois réattribués : si l'immatriculation ou le type
// diffèrent de ce que l'avion émet lui-même, la fiche est périmée.
function infoMatches(ac, info) {
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (ac.r && info.registration && norm(ac.r) !== norm(info.registration)) return false;
  if (ac.t && info.typecode && norm(ac.t) !== norm(info.typecode)) return false;
  return true;
}

function aircraftHtml(p) {
  const ac = p.ac;
  const raw = infoCache.get(p.hex) || {};
  const stale = raw.source && !infoMatches(ac, raw);
  const info = stale ? {} : raw;
  const trusted = SHAPES.typeTrusted(ac);
  const spec = trusted ? TYPES[ac.t] || TYPES[info.typecode] : null;
  const age = ageOf(ac);
  const country = countryOfReg(ac.r || info.registration) || info.ownerCountry;
  const manufacturer = info.manufacturer || (ac.desc ? ac.desc.split(' ')[0] : '');
  const model = !trusted ? `Incertain <small>la base indique ${esc(ac.desc || ac.t)}, peut-être à tort</small>`
    : info.model ? `${esc(info.manufacturer || '')} ${esc(info.model)}`.trim() : spec ? esc(spec.name) : esc(ac.desc || ac.t || '—');
  const owner = info.owner || ac.ownOp;

  const showCode = trusted && ac.t && !model.toUpperCase().includes(ac.t.toUpperCase());
  let html = `<dl class="rows">
    ${row('Modèle', `${model}${showCode ? ` <small>${esc(ac.t)}</small>` : ''}`)}
    ${manufacturer && !info.model && !spec && !model.toUpperCase().startsWith(manufacturer.toUpperCase()) ? row('Constructeur', esc(manufacturer)) : ''}
    ${row('Immatriculation', esc(ac.r || info.registration || '—'))}
    ${row('Âge', age ? `${age.text} <small>construit en ${age.year}</small>` : '<small>non disponible</small>')}
    ${row('Propriétaire', owner ? esc(owner) : raw.loading ? '<small>recherche…</small>' : '<small>inconnu</small>')}
    ${country ? row('Pays d\'immatriculation', esc(country)) : ''}
    ${row('Silhouette', esc(SHAPES.label(p.shape)))}
    ${ac.category ? row('Catégorie', `${esc(CATEGORIES[ac.category] || ac.category)} <small>${esc(ac.category)}</small>`) : ''}
    ${row('Usage', `<span class="cat-dot" style="background:${CATS[categoryOf(ac)].color}"></span>${esc(CATS[categoryOf(ac)].label)}`)}
    ${row('Code hex', esc(ac.hex.toUpperCase()))}
  </dl>`;
  if (spec) {
    html += `<div class="spec">
      <div class="spec-title">${esc(spec.name)} · caractéristiques typiques du modèle</div>
      <dl class="rows">
        ${row('En service depuis', String(spec.since))}
        ${row('Places', `${esc(spec.seats)} <small>selon la compagnie</small>`)}
        ${row('Moteurs', esc(spec.engines))}
        ${row('Longueur', metric() ? `${nf1.format(spec.len)} m` : `${nf0.format(spec.len / FT_TO_M)} ft`)}
        ${row('Envergure', metric() ? `${nf1.format(spec.span)} m` : `${nf0.format(spec.span / FT_TO_M)} ft`)}
        ${row('Autonomie', kmTxt(spec.range))}
      </dl>
    </div>`;
  }
  // Liens vers des fiches détaillées (âge précis, historique) sur d'autres sites
  const reg = ac.r || info.registration;
  if (reg) {
    const q = encodeURIComponent(reg);
    html += `<div class="ext-links">
      <span>Âge précis et historique de l'appareil :</span>
      <a href="https://www.planespotters.net/search?q=${q}" target="_blank" rel="noopener">planespotters.net ↗</a>
      <a href="https://www.flightradar24.com/data/aircraft/${encodeURIComponent(reg.toLowerCase())}" target="_blank" rel="noopener">Flightradar24 ↗</a>
    </div>`;
  }
  const src = ['adsb.fi'];
  if (info.source) src.push(info.source);
  html += `<div class="spec-note">Sources : ${src.join(', ')}.${stale ? ` La fiche de ${esc(raw.source)} décrit un autre appareil (code réattribué) : elle a été ignorée.` : ''} L'âge n'est connu que pour certains pays (registres publics, surtout États-Unis, Canada, Australie).</div>`;
  return html;
}

function tile(label, [main, sub], cls = '') {
  return `<div class="tile"><div class="k">${label}</div><div class="v ${cls}">${main}</div><div class="s">${sub || '&nbsp;'}</div></div>`;
}
const row = (label, value) => `<dt>${label}</dt><dd>${value}</dd>`;
function section(id, title, body) {
  return `<details class="fp-sec" data-sec="${id}"${openSections.has(id) ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
}

function renderLive() {
  const p = selectedHex && planes.get(selectedHex);
  if (!p) return;
  const ac = p.ac;
  const ground = isGround(ac);
  const vr = isNum(ac.baro_rate) ? ac.baro_rate : ac.geom_rate;
  const vrCls = !isNum(vr) ? '' : vr > 250 ? 'up' : vr < -250 ? 'down' : '';
  let html = '';
  if (isEst(ac)) {
    const v = ac.est;
    els.panelLive.innerHTML = `${estHtml(v)}${routeHtml(p)}<div class="fp-grid">
      ${tile('Dernière altitude', vAlt(v.alt))}
      ${tile('Dernière vitesse', vSpeed(v.gs))}
      ${tile('Cap estimé', vHeading(ac.track))}
      ${tile('Dernier signal', [hhmm(v.at), `il y a ${dureeTxt(Date.now() - v.at)}`])}
    </div>${section('aircraft', 'Appareil', aircraftHtml(p))}
    <div class="fp-foot">Dernier signal reçu à ${hhmm(v.at)} · position calculée par le site</div>`;
    return;
  }
  if (ac.approx) html += approxHtml(ac);
  if (hasAlert(ac)) html += alertExplanationHtml(p);
  if (p.lost) {
    const s = Math.round((Date.now() - (p.posTime || p.lastSeenAt)) / 1000);
    html += `<div class="fp-lost">Plus de position depuis ${s < 120 ? `${s} s` : `${Math.round(s / 60)} min`} : avion hors de la zone ou signal perdu. Dernière position connue.</div>`;
  }
  html += routeHtml(p);
  html += atcPlaneHtml(p);
  html += trailInfo(p);
  html += `<div class="fp-grid">
    ${tile('Altitude', ground ? ['Au sol', ''] : vAlt(isNum(ac.alt_baro) ? ac.alt_baro : ac.alt_geom))}
    ${tile('Vitesse sol', vSpeed(ac.gs))}
    ${tile('Vitesse verticale', vVRate(vr), vrCls)}
    ${tile('Cap', vHeading(ac.track ?? ac.true_heading))}
    ${tile('Squawk', [esc(ac.squawk || '—'), SQUAWKS[ac.squawk] || ''], ['7500', '7600', '7700'].includes(ac.squawk) ? 'danger' : '')}
    ${tile('Alt. GPS', vAlt(ac.alt_geom))}
  </div>`;

  html += section('aircraft', 'Appareil', aircraftHtml(p));

  html += section('flight', 'Données de vol', `<dl class="rows">
    ${row('Altitude baro', ground ? 'au sol' : dual(vAlt(isNum(ac.alt_baro) ? ac.alt_baro : null)))}
    ${row('Altitude GPS', dual(vAlt(ac.alt_geom)))}
    ${isNum(ac.ias) ? row('Vitesse indiquée', dual(vSpeed(ac.ias))) : ''}
    ${isNum(ac.tas) ? row('Vitesse vraie', dual(vSpeed(ac.tas))) : ''}
    ${isNum(ac.mach) ? row('Mach', ac.mach.toFixed(3)) : ''}
    ${row('Taux baro', dual(vVRate(ac.baro_rate)))}
    ${isNum(ac.geom_rate) ? row('Taux GPS', dual(vVRate(ac.geom_rate))) : ''}
    ${isNum(ac.true_heading) ? row('Cap vrai', dual(vHeading(ac.true_heading))) : ''}
    ${isNum(ac.mag_heading) ? row('Cap magnétique', dual(vHeading(ac.mag_heading))) : ''}
    ${isNum(ac.roll) ? row('Inclinaison', `${nf1.format(ac.roll)}°`) : ''}
  </dl>`);

  html += section('position', 'Position et signal', `<dl class="rows">
    ${row('Latitude', isNum(ac.lat) ? nf4.format(ac.lat) : '—')}
    ${row('Longitude', isNum(ac.lon) ? nf4.format(ac.lon) : '—')}
    ${row('Position reçue', isNum(ac.seen_pos) ? `il y a ${nf1.format(ac.seen_pos)} s` : '—')}
    ${row('Urgence', realEmergency(ac) ? esc(EMERGENCIES[ac.emergency] || ac.emergency) : 'aucune')}
    ${row('Signal', esc(MSG_TYPES[ac.type] || ac.type || '—'))}
    ${isNum(ac.messages) ? row('Messages', nf0.format(ac.messages)) : ''}
    ${isNum(ac.rssi) ? row('Puissance', `${nf1.format(ac.rssi)} dBFS`) : ''}
  </dl>`);

  if (isNum(ac.nav_altitude_mcp) || isNum(ac.nav_heading) || isNum(ac.nav_qnh)) {
    html += section('autopilot', 'Pilote automatique', `<dl class="rows">
      ${isNum(ac.nav_altitude_mcp) ? row('Altitude sélectionnée', dual(vAlt(ac.nav_altitude_mcp))) : ''}
      ${isNum(ac.nav_altitude_fms) ? row('Altitude FMS', dual(vAlt(ac.nav_altitude_fms))) : ''}
      ${isNum(ac.nav_heading) ? row('Cap sélectionné', dual(vHeading(ac.nav_heading))) : ''}
      ${isNum(ac.nav_qnh) ? row('QNH', `${nf1.format(ac.nav_qnh)} hPa`) : ''}
      ${Array.isArray(ac.nav_modes) && ac.nav_modes.length ? row('Modes', esc(ac.nav_modes.join(', '))) : ''}
    </dl>`);
  }
  if (isNum(ac.ws) || isNum(ac.oat)) {
    html += section('weather', 'Météo à bord', `<dl class="rows">
      ${isNum(ac.ws) ? row('Vent', `${dual(vSpeed(ac.ws))}${isNum(ac.wd) ? ` <small>du ${nf0.format(ac.wd)}°</small>` : ''}`) : ''}
      ${isNum(ac.oat) ? row('Température', `${nf0.format(ac.oat)} °C`) : ''}
      ${isNum(ac.tat) ? row('Température totale', `${nf0.format(ac.tat)} °C`) : ''}
    </dl>`);
  }
  const keys = Object.keys(ac).sort();
  html += section('raw', `Données brutes · ${keys.length}`, `<table class="raw">${keys.map((k) => {
    const v = ac[k];
    return `<tr><td>${esc(k)}</td><td>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</td></tr>`;
  }).join('')}</table>`);
  html += `<div class="fp-foot">Source ${esc(lastData ? lastData.source : '—')} · mis à jour à ${lastData ? new Date(lastData.fetchedAt).toLocaleTimeString('fr-FR') : '—'}</div>`;

  els.panelLive.innerHTML = html;
}
// On retient quelles sections sont ouvertes entre deux mises à jour
els.panelLive.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!d.dataset || !d.dataset.sec) return;
  if (d.open) openSections.add(d.dataset.sec); else openSections.delete(d.dataset.sec);
}, true);

// ---------------------------------------------------------------------
// Route (départ / arrivée) via adsbdb.com — gratuit, sans clé
// ---------------------------------------------------------------------
const routeCache = new Map();
const kmBetween = (a, b) => L.latLng(a).distanceTo(L.latLng(b)) / 1000;

function routeGeo(p, r) {
  const o = [r.origin.latitude, r.origin.longitude];
  const d = [r.destination.latitude, r.destination.longitude];
  const pos = [p.lat, p.lon];
  const flown = kmBetween(o, pos);
  const left = kmBetween(pos, d);
  const total = kmBetween(o, d);
  return { o, d, flown, left, progress: flown / (flown + left), plausible: flown + left < total * 1.4 + 300 };
}

function routeHtml(p) {
  const cs = callsignOf(p.ac);
  if (!cs) return '<div class="fp-route empty">Pas d\'indicatif de vol : route inconnue.</div>';
  const r = routeCache.get(cs);
  if (!r) return '<div class="fp-route empty">Recherche de la route…</div>';
  if (r.error) return `<div class="fp-route empty">${esc(r.error)}</div>`;
  const g = routeGeo(p, r);
  const o = r.origin, d = r.destination;
  const pct = Math.max(0, Math.min(100, g.progress * 100));
  return `<div class="fp-route">
    <div class="ends">
      <div class="ap"><div class="code">${esc(o.iata_code || o.icao_code)}</div><div class="city" title="${esc(o.name)}">${esc(o.municipality || o.name)}</div></div>
      <div class="ap to"><div class="code">${esc(d.iata_code || d.icao_code)}</div><div class="city" title="${esc(d.name)}">${esc(d.municipality || d.name)}</div></div>
    </div>
    ${g.plausible ? `<div class="bar"><div class="done" style="width:${pct}%"></div><div class="bar-plane" style="left:${pct}%">${SHAPES.svgOf('narrow')}</div></div>
    <div class="meta"><span>${kmTxt(g.flown)} parcourus</span><span>${kmTxt(g.left)} restants</span></div>` : ''}
    <div class="note${g.plausible ? '' : ' warn'}">${g.plausible
      ? 'Route habituelle de ce vol selon adsbdb.com, base communautaire : elle peut être inexacte.'
      : 'La position de l\'avion ne correspond pas à cette route : l\'information est probablement périmée.'}</div>
  </div>`;
}

async function loadRoute(p) {
  routeLayer.clearLayers();
  const cs = callsignOf(p.ac);
  if (!cs || routeCache.has(cs)) { drawRoute(p); return; }
  try {
    const res = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`);
    const data = await res.json().catch(() => ({}));
    const fr = data && data.response && data.response.flightroute;
    if (fr && fr.origin && fr.destination) routeCache.set(cs, fr);
    else if (res.ok || res.status === 404) routeCache.set(cs, { error: 'Route inconnue pour cet indicatif.' });
    else throw new Error(`HTTP ${res.status}`);
  } catch {
    if (selectedHex === p.hex) routeCache.set(cs, { error: 'Service de routes injoignable pour le moment.' });
    setTimeout(() => routeCache.delete(cs), 30000); // on réessaiera plus tard
  }
  if (selectedHex === p.hex) { renderStatic(); renderLive(); drawRoute(p); drawTrail(); }
}

function drawRoute(p) {
  routeLayer.clearLayers();
  const r = routeCache.get(callsignOf(p.ac));
  if (!r || r.error) return;
  const g = routeGeo(p, r);
  if (!g.plausible) return;
  L.polyline([[p.lat, p.lon], g.d], { color: '#c9ced4', weight: 1.5, dashArray: '4 6', opacity: 0.7, interactive: false }).addTo(routeLayer);
  for (const [pt, ap, label] of [[g.o, r.origin, 'Départ'], [g.d, r.destination, 'Arrivée']]) {
    L.circleMarker(pt, { radius: 4, color: '#15181c', weight: 2, fillColor: '#e8eaed', fillOpacity: 1 })
      .bindTooltip(`${label} · ${esc(ap.name)}`, { className: 'plane-tip' })
      .addTo(routeLayer);
  }
}

// ---------------------------------------------------------------------
// Recherche
// ---------------------------------------------------------------------
function searchMatches(q) {
  q = q.trim().toUpperCase().replace(/\s+/g, '');
  if (!q) return [];
  const out = [];
  for (const p of planes.values()) {
    const ac = p.ac;
    const fields = [callsignOf(ac), ac.r, ac.r && ac.r.replace(/-/g, ''), ac.t, ac.desc, ac.hex];
    if (fields.some((f) => f && String(f).toUpperCase().replace(/\s+/g, '').includes(q))) out.push(p);
  }
  return out.sort((a, b) => (callsignOf(a.ac) || 'ZZZ').localeCompare(callsignOf(b.ac) || 'ZZZ')).slice(0, 12);
}

function renderSearchResults() {
  const q = els.search.value;
  if (!q.trim()) { els.results.hidden = true; return; }
  const list = searchMatches(q);
  const airports = airportMatches(q);
  const apHtml = airports.map(({ a, atc }) => `<button type="button" data-icao="${esc(a[0])}">
          <span class="r-cs">${esc(a[1] || a[0])}</span>
          <span class="r-alt">${atc ? 'ATC' : 'aéroport'}</span>
          <span class="r-sub">${esc([a[0], atc ? atcByIcao.get(a[0]).ville : (a[3] || '').split(' (')[0], a[2]].filter(Boolean).join(' · '))}</span>
        </button>`).join('');
  const planesHtml = list.map((p) => {
        const ac = p.ac;
        const cs = callsignOf(ac);
        return `<button type="button" data-hex="${esc(p.hex)}">
          <span class="r-cs">${esc(cs || ac.r || ac.hex.toUpperCase())}</span>
          <span class="r-alt">${isEst(ac) ? 'estimé' : altShort(altFt(ac), isGround(ac))}</span>
          <span class="r-sub">${esc([ac.t, ac.r, airlineOf(cs)].filter(Boolean).join(' · '))}</span>
        </button>`;
      }).join('');
  // Un code exact (CDG, KJFK) ou un nom de ville : l'aéroport d'abord
  const apFirst = airports.length && airports[0].s >= 60;
  els.results.innerHTML = (issRecherche(q) + (apFirst ? apHtml + planesHtml : planesHtml + apHtml))
    || '<div class="empty">Aucun avion dans la zone affichée, ni aucun aéroport, ne correspond.</div>';
  els.results.hidden = false;
}

function goTo(hex) {
  const p = planes.get(hex);
  if (!p) return;
  els.results.hidden = true;
  els.search.blur();
  select(hex);
  map.panTo([p.dispLat, p.dispLon]);
}
els.search.addEventListener('input', renderSearchResults);
els.search.addEventListener('focus', renderSearchResults);
els.search.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const first = els.results.querySelector('button');
    if (first) first.click();
  } else if (e.key === 'Escape') {
    els.search.value = '';
    els.results.hidden = true;
  }
});
els.results.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.hex) { goTo(b.dataset.hex); return; }
  if (b.dataset.iss) { els.search.blur(); issOuvre(); return; }
  const hit = airportMatches(els.search.value).find((x) => x.a[0] === b.dataset.icao);
  if (!hit) return;
  els.results.hidden = true;
  els.search.blur();
  atcFrom = null;
  atcGoTo(hit.a);
});

// ---------------------------------------------------------------------
// Bouton « ma position »
// ---------------------------------------------------------------------
let myPosLayer = null;
const LocateControl = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd() {
    const wrap = L.DomUtil.create('div', 'leaflet-bar');
    const btn = L.DomUtil.create('button', 'locate-btn', wrap);
    btn.type = 'button';
    btn.title = 'Ma position';
    btn.setAttribute('aria-label', 'Centrer la carte sur ma position');
    btn.innerHTML = ICON_LOCATE;
    L.DomEvent.disableClickPropagation(wrap);
    btn.addEventListener('click', () => locateMe(btn));
    return wrap;
  },
});
map.addControl(new LocateControl());

// ---------------------------------------------------------------------
// Replay des vols passés. Rejoue ce que le serveur a lui-même enregistré
// (12 h maximum, depuis son dernier lancement), pour la zone affichée.
// Pendant le replay, les données en direct sont mises en pause.
// ---------------------------------------------------------------------
const ICON_CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/><path d="M4 4.5v3.5h3.5"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" stroke="none"/></svg>';
const SPEEDS = [10, 60, 300];
const replay = {
  active: false, playing: false, speed: 60, t: 0, from: 0, to: 0,
  data: [], markers: new Map(), layer: L.layerGroup(), loaded: null, loading: false,
};
const rp = {
  bar: document.getElementById('replay-bar'), play: document.getElementById('rp-play'), time: document.getElementById('rp-time'),
  slider: document.getElementById('rp-slider'), speed: document.getElementById('rp-speed'), exit: document.getElementById('rp-exit'),
};

const ReplayControl = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd() {
    const wrap = L.DomUtil.create('div', 'leaflet-bar');
    const btn = L.DomUtil.create('button', 'replay-btn', wrap);
    btn.type = 'button';
    btn.title = 'Replay : revoir les vols passés';
    btn.setAttribute('aria-label', 'Replay des vols passés');
    btn.innerHTML = ICON_CLOCK;
    L.DomEvent.disableClickPropagation(wrap);
    btn.addEventListener('click', () => (replay.active ? exitReplay() : enterReplay()));
    return wrap;
  },
});
map.addControl(new ReplayControl());

// ---------------------------------------------------------------------
// La Terre en globe 3D (globe.js) : bouton, ouverture et avions du monde entier
// ---------------------------------------------------------------------
const ICON_GLOBE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 4.8 5 11.2 0 16M12 4c-5 4.8-5 11.2 0 16"/></svg>';
let globeRetour = false; // le globe était ouvert avant le suivi en 3D
const GlobeControl = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd() {
    const wrap = L.DomUtil.create('div', 'leaflet-bar');
    const btn = L.DomUtil.create('button', 'globe-btn', wrap);
    btn.type = 'button';
    btn.title = 'La Terre en globe 3D';
    btn.setAttribute('aria-label', 'La Terre en globe 3D');
    btn.innerHTML = ICON_GLOBE;
    L.DomEvent.disableClickPropagation(wrap);
    btn.addEventListener('click', () => ouvreGlobe());
    btn.addEventListener('pointerenter', () => { if (Suivi3D.supported()) Suivi3D.loadMap().catch(() => {}); }, { once: true });
    return wrap;
  },
});
map.addControl(new GlobeControl());

async function ouvreGlobe(anime = true) {
  globeRetour = false;
  if (!Suivi3D.supported()) return noteToast('warn', '<b>Le globe est impossible ici.</b>', 'Ce navigateur ne sait pas afficher la 3D.');
  if (replay.active) exitReplay();
  try {
    if (!window.GLOBE) await AVIONS3D.loadScript('globe.js');
    await GLOBE.ouvre({ anime });
  } catch (e) {
    console.warn('Globe impossible :', e);
    noteToast('warn', '<b>Le globe n\'a pas pu se charger.</b>', 'Vérifie ta connexion, puis réessaie.');
  }
}
// Des avions partout tout de suite : les avions militaires du monde entier, déjà reçus pour « À la une ».
// Les autres arrivent zone par zone, comme sur la carte.
function semeMonde() {
  // Zones déjà demandées, mais dont les avions ont été oubliés depuis (carte à plat zoomée) : à redemander
  for (const z of zones.values()) {
    if (z.count > 0 && ![...planes.values()].some((p) => Math.abs(p.lat - z.lat) < 3 && Math.abs(p.lon - z.lon) < 4)) z.at = 0;
  }
  if (Date.now() - militaryAt < 3 * 60000) for (const ac of militaryList) ingest(ac, militaryAt);
  applyFilters();
}

// ---------------------------------------------------------------------
// Mon carnet de vols (carnet.js), chargé au premier clic.
// Bouton dans la barre du haut sur ordinateur, à droite de la carte sur téléphone
// ---------------------------------------------------------------------
const CarnetControl = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd() {
    const wrap = L.DomUtil.create('div', 'leaflet-bar carnet-ctl');
    const btn = L.DomUtil.create('button', '', wrap);
    btn.type = 'button';
    btn.title = 'Mon carnet : les vols que j\'ai pris';
    btn.setAttribute('aria-label', 'Mon carnet de vols');
    btn.innerHTML = ICON_CARNET;
    L.DomEvent.disableClickPropagation(wrap);
    btn.addEventListener('click', () => ouvreCarnet());
    return wrap;
  },
});
map.addControl(new CarnetControl());
document.getElementById('btn-carnet').addEventListener('click', () => ouvreCarnet());
document.getElementById('lien-carnet').addEventListener('click', (e) => { e.preventDefault(); ouvreCarnet({ silence: true }); });
// Simulateur de vol (simulateur.js) : chargé seulement quand on l'ouvre
const ICON_PILOTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4.500a2 2 0 0 1 4 0V11a2 2 0 0 1-4 0zM12 13v4M5 20.500c0-2 1.500-3.500 3.500-3.500h7c2 0 3.500 1.500 3.500 3.500z"/></svg>';
const SimuControl = L.Control.extend({ // sur téléphone, la barre du haut n'a plus de place
  options: { position: 'bottomright' },
  onAdd() {
    const wrap = L.DomUtil.create('div', 'leaflet-bar carnet-ctl');
    const btn = L.DomUtil.create('button', '', wrap);
    btn.type = 'button';
    btn.title = 'Simulateur de vol';
    btn.setAttribute('aria-label', 'Simulateur de vol');
    btn.innerHTML = ICON_PILOTE;
    L.DomEvent.disableClickPropagation(wrap);
    btn.addEventListener('click', () => ouvreSimu());
    return wrap;
  },
});
map.addControl(new SimuControl());
document.getElementById('btn-simu').addEventListener('click', () => ouvreSimu());
document.getElementById('lien-simu').addEventListener('click', (e) => { e.preventDefault(); toggleSettings(false); ouvreSimu(); });
async function chargeSimu() {
  if (!Suivi3D.supported()) { noteToast('warn', '<b>Le simulateur est impossible ici.</b>', 'Ce navigateur ne sait pas afficher la 3D.'); return false; }
  if (!window.SIMULATEUR) {
    if (!document.getElementById('simu-css')) await new Promise((ok) => { document.head.append(Object.assign(document.createElement('link'), { id: 'simu-css', rel: 'stylesheet', href: 'simulateur.css', onload: ok, onerror: ok })); });
    for (const f of ['vol.js', 'flotte.js', 'simulateur.js']) await AVIONS3D.loadScript(f);
  }
  if (!window.SIMULATEUR) noteToast('warn', '<b>Le simulateur n\'a pas pu se charger.</b>', 'Vérifie ta connexion, puis réessaie.');
  return Boolean(window.SIMULATEUR);
}
async function ouvreSimu(o) {
  if (!(await chargeSimu())) return;
  globeRetour = false;
  if (following) setFollow(false);
  if (globeOn()) GLOBE.ferme();
  if (carnetOn()) CARNET.ferme();
  SIMULATEUR.ouvre(o);
}
// Pendant le suivi en 3D : prendre les commandes de l'avion, là où il est à cet instant
async function prendsCommandes() {
  const p = selectedHex && planes.get(selectedHex);
  if (!p || !(await chargeSimu())) return;
  const etat = Suivi3D.etat();
  if (!etat || p.hex !== selectedHex) return;
  if (etat.ground) return noteToast('info', '<b>Cet avion est au sol.</b>', 'Attends qu\'il décolle, ou choisis une piste avec le bouton « Piloter ».');
  globeRetour = false;
  setFollow(false);
  SIMULATEUR.reprends(p, etat);
}
// Retour du simulateur : la carte repart
function simuFini() { map.invalidateSize(); scheduleRefresh(0); }

async function ouvreCarnet(o) {
  if (!window.CARNET) await AVIONS3D.loadScript('carnet.js');
  if (!window.CARNET) return noteToast('warn', '<b>Le carnet n\'a pas pu se charger.</b>', 'Vérifie ta connexion, puis réessaie.');
  CARNET.ouvre(o);
}

async function loadReplay() {
  if (replay.loading) return;
  replay.loading = true;
  const b = map.getBounds().pad(0.3);
  try {
    const res = await fetch(`${API}/api/playback?s=${b.getSouth().toFixed(3)}&w=${b.getWest().toFixed(3)}&n=${b.getNorth().toFixed(3)}&e=${b.getEast().toFixed(3)}`, { cache: 'no-store' });
    const d = await res.json();
    replay.data = (d.aircraft || []).filter((a) => a.pts.length).map((a) => ({ ...a, ac: { hex: a.hex, ...(a.meta || {}) } }));
    replay.from = d.oldest;
    replay.to = d.now;
    replay.loaded = b;
    rp.slider.min = replay.from;
    rp.slider.max = replay.to;
    // On retire les avions qui ne sont plus dans les données chargées
    const keep = new Set(replay.data.map((a) => a.hex));
    for (const [hex, m] of replay.markers) if (!keep.has(hex)) { replay.layer.removeLayer(m.marker); replay.markers.delete(hex); }
  } catch {
    showToast('error', '<b>Impossible de charger l\'historique.</b>', 'Le serveur local ne répond pas.');
  }
  replay.loading = false;
}

async function enterReplay() {
  replay.active = true;
  clearTimeout(refreshTimer);
  deselect();
  toggleFeatured(false);
  toggleSettings(false);
  for (const p of planes.values()) { if (p.dom) p.marker.remove(); p.dom = false; p.shown = false; }
  document.body.classList.add('replay-on');
  rp.bar.hidden = false;
  replay.layer.addTo(map);
  await loadReplay();
  if (!replay.data.length || replay.to - replay.from < 60) {
    showToast('info', '<b>Pas encore assez d\'historique ici.</b>', 'Le serveur enregistre les vols depuis son lancement (12 h maximum). Laisse-le tourner un moment, puis réessaie.');
    toastHoldUntil = Date.now() + 7000;
    toastTimer = setTimeout(() => hideToast(true), 7000);
  }
  // On commence 30 minutes en arrière (ou au début de l'historique)
  replay.t = Math.max(replay.from, replay.to - 1800);
  replay.playing = true;
  updateReplayUi();
  renderReplay();
}

function exitReplay() {
  replay.active = false;
  replay.playing = false;
  replay.layer.clearLayers();
  map.removeLayer(replay.layer);
  replay.markers.clear();
  replay.data = [];
  rp.bar.hidden = true;
  document.body.classList.remove('replay-on');
  applyFilters();
  scheduleRefresh(0);
}

// Position d'un avion à l'instant t : interpolation entre les deux points enregistrés autour
function replayState(a, t) {
  const pts = a.pts;
  if (t < pts[0][4] || t > pts[pts.length - 1][4] + 30) return null;
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid][4] <= t) lo = mid; else hi = mid - 1; }
  const p = pts[lo];
  const q = pts[lo + 1];
  if (!q) return { lat: p[0], lon: p[1], alt: p[2], ground: p[3], track: p[5], alert: p[6] };
  if (q[4] - p[4] > 300) return t - p[4] < 30 ? { lat: p[0], lon: p[1], alt: p[2], ground: p[3], track: p[5], alert: p[6] } : null; // trou de données
  const k = (t - p[4]) / (q[4] - p[4]);
  const track = isNum(p[5]) ? p[5] : bearing([p[0], p[1]], [q[0], q[1]]);
  return {
    lat: p[0] + (q[0] - p[0]) * k, lon: p[1] + (q[1] - p[1]) * k,
    alt: isNum(p[2]) && isNum(q[2]) ? p[2] + (q[2] - p[2]) * k : p[2],
    ground: p[3], track, alert: p[6],
  };
}

function replayColor(a, st) {
  if (st.alert) return ALERT_COLOR;
  if (settings.colorMode === 'altitude') return altColor(st.alt, st.ground);
  if (settings.colorMode === 'category') return CATS[categoryOf(a.ac)].color;
  return st.ground ? GROUND_COLOR : PLANE_COLOR;
}

function renderReplay() {
  const view = map.getBounds().pad(0.2);
  for (const a of replay.data) {
    const st = replayState(a, replay.t);
    let m = replay.markers.get(a.hex);
    if (!st || !view.contains([st.lat, st.lon])) {
      if (m && m.visible) { replay.layer.removeLayer(m.marker); m.visible = false; }
      continue;
    }
    if (!m) {
      const shape = SHAPES.shapeOf(a.ac);
      const marker = L.marker([st.lat, st.lon], { icon: makeIcon(shape), keyboard: false, interactive: true });
      marker.bindTooltip(() => {
        const s = replayState(a, replay.t) || st;
        const name = callsignOf(a.ac) || a.ac.r || a.hex.toUpperCase();
        return `<b>${esc(name)}</b><span>${esc(a.ac.t || '')} ${altShort(s.alt, s.ground)}${s.alert ? ` · squawk ${s.alert}` : ''}</span>`;
      }, { direction: 'top', offset: [0, -SHAPES.size(shape) / 2], className: 'plane-tip' });
      m = { marker, visible: false, key: '' };
      replay.markers.set(a.hex, m);
    }
    if (!m.visible) { replay.layer.addLayer(m.marker); m.visible = true; m.key = ''; }
    m.marker.setLatLng([st.lat, st.lon]);
    const el = m.marker.getElement();
    if (!el) continue;
    const color = replayColor(a, st);
    const rot = Math.round(isNum(st.track) ? st.track : 0);
    const key = `${color}|${rot}|${st.ground}|${st.alert}`;
    if (key === m.key) continue;
    m.key = key;
    const div = el.firstChild;
    div.className = ['plane', st.ground && 'ground', st.alert && 'emergency'].filter(Boolean).join(' ');
    div.style.color = color;
    div.firstChild.style.transform = `rotate(${rot}deg)`;
  }
}

function updateReplayUi() {
  rp.play.innerHTML = replay.playing ? ICON_PAUSE : ICON_PLAY;
  rp.speed.textContent = `×${replay.speed}`;
  rp.slider.value = Math.round(replay.t);
  const d = new Date(replay.t * 1000);
  const ago = Math.round((Date.now() / 1000 - replay.t) / 60);
  rp.time.textContent = `${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}${ago >= 1 ? ` · −${ago} min` : ''}`;
}

// Appelé par l'animation (environ 20 fois par seconde)
let replayUiAt = 0;
function replayFrame(dtMs, ts) {
  if (!replay.active) return;
  if (replay.playing) {
    replay.t += (dtMs / 1000) * replay.speed;
    if (replay.t >= replay.to) { replay.t = replay.to; replay.playing = false; updateReplayUi(); }
  }
  renderReplay();
  if (ts - replayUiAt > 200) { replayUiAt = ts; updateReplayUi(); }
}

rp.play.addEventListener('click', () => {
  if (!replay.playing && replay.t >= replay.to - 1) replay.t = Math.max(replay.from, replay.to - 1800); // relancer depuis 30 min avant
  replay.playing = !replay.playing;
  updateReplayUi();
});
rp.slider.addEventListener('input', () => { replay.t = Number(rp.slider.value); renderReplay(); updateReplayUi(); });
rp.speed.addEventListener('click', () => {
  replay.speed = SPEEDS[(SPEEDS.indexOf(replay.speed) + 1) % SPEEDS.length];
  updateReplayUi();
});
rp.exit.addEventListener('click', exitReplay);
// Carte déplacée hors de la zone chargée : on recharge l'historique de la nouvelle zone
map.on('moveend', () => {
  if (replay.active && replay.loaded && !replay.loaded.contains(map.getBounds())) loadReplay();
});

function locateMe(btn) {
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    showToast('warn', '<b>Localisation indisponible ici.</b>', 'Elle demande une adresse http://localhost ou https://.');
    return;
  }
  btn.classList.add('busy');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      btn.classList.remove('busy');
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (myPosLayer) myPosLayer.remove();
      myPosLayer = L.layerGroup([
        L.circle(ll, { radius: pos.coords.accuracy, color: '#6cb6ff', weight: 1, fillOpacity: 0.08, interactive: false }),
        L.circleMarker(ll, { radius: 6, color: '#fff', weight: 2, fillColor: '#3d8bfd', fillOpacity: 1 }).bindTooltip('Vous êtes ici', { className: 'plane-tip' }),
      ]).addTo(map);
      map.setView(ll, Math.max(map.getZoom(), 9));
    },
    (err) => {
      btn.classList.remove('busy');
      const msg = err.code === 1 ? 'Accès à la position refusé. Tu peux l\'autoriser dans les réglages du navigateur.'
        : err.code === 3 ? 'La localisation a pris trop de temps. Réessaie.'
        : 'Position introuvable pour le moment.';
      showToast('warn', `<b>${msg}</b>`);
      toastTimer = setTimeout(hideToast, 7000);
    },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
  );
}

// ---------------------------------------------------------------------
// Événements généraux
// ---------------------------------------------------------------------
let moveTimer = null;
map.on('moveend', () => {
  applyFilters(); // recompte les avions visibles (canvas ou icônes) et met à jour le compteur
  renderFeatured();
  clearTimeout(moveTimer);
  if (following || iss.suivi) return; // le suivi recentre la carte chaque seconde : le rythme normal suffit
  moveTimer = setTimeout(() => scheduleRefresh(0), 700);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRefresh(0); });
window.addEventListener('online', () => { hideToast(); scheduleRefresh(0); });
window.addEventListener('offline', () => handleError({ kind: 'offline' }));

// ---------------------------------------------------------------------
// Aéroports : un petit point pour chacun des grands aéroports du monde
// (liste OurAirports, domaine public, préparée dans public/airports.json)
// ---------------------------------------------------------------------
map.createPane('airports');
map.getPane('airports').style.zIndex = 450; // au-dessus de la carte, sous les avions
const airportLayer = L.layerGroup();
const countryName = (() => {
  try { const dn = new Intl.DisplayNames(['fr'], { type: 'region' }); return (c) => { try { return dn.of(c); } catch { return c; } }; }
  catch { return (c) => c; }
})();

// ---------------------------------------------------------------------
// Fiche complète d'un aéroport (dans le panneau de gauche, comme les vols)
// Un aéroport = [OACI, IATA, nom, ville, pays, lat, lon, altitude ft, région,
//                site officiel, lien Wikipédia, pistes, fréquences]
// ---------------------------------------------------------------------
const metarClient = new Map(); // code OACI -> { at, metar }
const wikiCache = new Map();   // lien Wikipédia -> { extract, url, lang }
const FREQ_FR = {
  ATIS: 'Informations automatiques (ATIS)', TWR: 'Tour de contrôle', GND: 'Sol', APP: 'Approche', DEP: 'Départ',
  CLD: 'Autorisations', DEL: 'Autorisations', CTR: 'Contrôle régional', UNIC: 'Unicom', AFIS: 'Information de vol',
  FSS: 'Information de vol', PFLT: 'Pré-vol', RMP: 'Aire de trafic', APRON: 'Aire de trafic', OPS: 'Opérations',
  ARR: 'Arrivées', RDO: 'Radio', CNTR: 'Contrôle régional', AWOS: 'Météo automatique', ASOS: 'Météo automatique',
};
const CLOUD_FR = {
  FEW: 'quelques nuages', SCT: 'nuages épars', BKN: 'nuageux', OVC: 'ciel couvert', SKC: 'ciel dégagé',
  CLR: 'ciel dégagé', NSC: 'pas de nuages significatifs', NCD: 'pas de nuages', CAVOK: 'ciel dégagé', VV: 'ciel invisible (brouillard)',
};
const FLTCAT_FR = {
  VFR: 'Bonnes conditions (vol à vue)', MVFR: 'Conditions moyennes',
  IFR: 'Conditions dégradées (vol aux instruments)', LIFR: 'Conditions très dégradées',
};
const ftToLen = (ft) => (isNum(ft) ? dual(metric() ? [`${nf0.format(ft * FT_TO_M)} m`, `${nf0.format(ft)} ft`] : [`${nf0.format(ft)} ft`, `${nf0.format(ft * FT_TO_M)} m`]) : '—');

function openAirport(a) {
  atcStop();
  if (selectedHex) deselect();
  toggleFeatured(false);
  toggleSettings(false);
  issFerme(true);
  window.CARNET?.ferme(true);
  selectedAirport = a;
  els.panel.hidden = false;
  els.panel.scrollTop = 0;
  document.body.classList.add('panel-open');
  renderAirportStatic();
  renderAirportLive();
  loadMetar(a);
  loadWiki(a);
  loadFaa();
  loadNews();
  pollAirportTraffic();
  // Sur téléphone, la fiche couvre le bas de l'écran : on remonte l'aéroport
  if (window.innerWidth <= 760) map.panTo(centerAbovePanel(L.latLng(a[5], a[6]), map.getZoom()));
}

function closeAirport() {
  atcStop();
  atcFrom = null;
  selectedAirport = null;
  clearTimeout(apTraffic.timer);
  els.panel.hidden = true;
  document.body.classList.remove('panel-open');
}

function renderAirportStatic() {
  const a = selectedAirport;
  if (!a) return;
  const [icao, iata, name, city, country, lat, lon, elev] = a;
  els.panelStatic.innerHTML = `
    <div class="fp-head">
      <div class="fp-id">
        <div class="fp-callsign">${esc(iata || icao)}${iata ? `<small>${esc(icao)}</small>` : ''}</div>
        <div class="fp-airline"><span>${esc(name)}</span></div>
        <div class="fp-tags">
          <span class="tag">${esc(city ? `${city.split(' (')[0]}, ` : '')}${esc(countryName(country))}</span>
          ${isNum(elev) ? `<span class="tag">altitude ${vAlt(elev)[0]}</span>` : ''}
        </div>
      </div>
      <button class="follow" id="ap-zoom" type="button" title="Zoomer sur l'aéroport">${ICON_LOCATE}<span>Zoomer</span></button>
      <button class="close" id="ap-close" type="button" aria-label="Fermer la fiche">${ICON_CLOSE}</button>
    </div>
    <div id="ap-atc">${atcHtml(a)}</div>
    <div id="ap-metar">${metarHtml(a)}</div>
    <div id="ap-wiki">${wikiHtml(a)}</div>`;
  document.getElementById('ap-close').addEventListener('click', closeAirport);
  document.getElementById('ap-zoom').addEventListener('click', () => map.setView(centerAbovePanel(L.latLng(lat, lon), 12), 12));
}

// --- Météo en direct (METAR) ---
async function loadMetar(a) {
  const icao = a[0];
  const hit = metarClient.get(icao);
  if (hit && Date.now() - hit.at < 600000) return;
  metarClient.set(icao, { at: Date.now(), loading: true });
  try {
    const res = await fetch(`${API}/api/metar?icao=${encodeURIComponent(icao)}`);
    const d = await res.json();
    metarClient.set(icao, { at: Date.now(), metar: d.ok ? d.metar : null, error: !d.ok });
  } catch {
    metarClient.set(icao, { at: Date.now() - 540000, metar: null, error: true }); // on réessaiera dans 1 min
  }
  if (selectedAirport && selectedAirport[0] === icao) {
    const box = document.getElementById('ap-metar');
    if (box) box.innerHTML = metarHtml(a);
    renderAirportLive(); // les perturbations dépendent de la météo
  }
}

function metarHtml(a) {
  const m = metarClient.get(a[0]);
  const title = '<h3 class="ap-h">Météo en direct</h3>';
  if (!m || m.loading) return `${title}<div class="ap-box muted">Chargement de la météo…</div>`;
  if (!m.metar) return `${title}<div class="ap-box muted">${m.error ? 'Service météo injoignable pour le moment.' : 'Pas de bulletin météo publié pour cet aéroport.'}</div>`;
  const w = m.metar;
  const obs = new Date(w.obsTime * 1000);
  const ago = Math.round((Date.now() - obs) / 60000);
  // Vent
  let wind = '—';
  if (isNum(w.wspd)) {
    if (w.wspd === 0) wind = 'calme';
    else {
      const dir = w.wdir === 'VRB' || !isNum(w.wdir) ? 'variable' : `du ${cardinal(w.wdir)} (${w.wdir}°)`;
      const sp = metric() ? `${nf0.format(w.wspd * KT_TO_KMH)} km/h` : `${w.wspd} kt`;
      const gust = isNum(w.wgst) ? `, rafales ${metric() ? `${nf0.format(w.wgst * KT_TO_KMH)} km/h` : `${w.wgst} kt`}` : '';
      wind = `${sp} ${dir}${gust}`;
    }
  }
  // Visibilité (donnée en miles terrestres)
  let vis = '—';
  if (w.visib === '6+' || w.visib === '10+') vis = '10 km ou plus';
  else if (isNum(Number(w.visib))) vis = `${nf1.format(Number(w.visib) * 1.609)} km`;
  // Nuages
  const clouds = Array.isArray(w.clouds) && w.clouds.length
    ? w.clouds.map((c) => `${CLOUD_FR[c.cover] || c.cover}${isNum(c.base) ? ` à ${metric() ? `${nf0.format(c.base * FT_TO_M)} m` : `${nf0.format(c.base)} ft`}` : ''}`).join(', ')
    : (CLOUD_FR[w.cover] || 'ciel dégagé');
  const cat = FLTCAT_FR[w.fltCat];
  return `${title}
    <div class="ap-box">
      ${cat ? `<div class="ap-cat cat-${esc(w.fltCat)}">${esc(cat)}</div>` : ''}
      <dl class="rows ap-rows">
        ${isNum(w.temp) ? row('Température', `${w.temp} °C${isNum(w.dewp) ? ` <small>point de rosée ${w.dewp} °C</small>` : ''}`) : ''}
        ${row('Vent', esc(wind))}
        ${row('Visibilité', esc(vis))}
        ${row('Nuages', esc(clouds))}
        ${isNum(w.altim) ? row('Pression', `${nf0.format(w.altim)} hPa`) : ''}
      </dl>
      <div class="ap-raw" title="Bulletin brut (METAR)">${esc(w.rawOb || '')}</div>
      <div class="ap-src">Observé à ${obs.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${ago >= 0 ? ` (il y a ${ago} min)` : ''} · source aviationweather.gov</div>
    </div>`;
}

// --- Présentation tirée de Wikipédia (en français quand l'article existe) ---
async function loadWiki(a) {
  const link = a[10];
  if (!link || wikiCache.has(link)) return;
  wikiCache.set(link, { loading: true });
  try {
    const m = /^https?:\/\/(\w+)\.wikipedia\.org\/wiki\/(.+)$/.exec(link);
    if (!m) throw new Error('lien inattendu');
    let lang = m[1];
    let title = decodeURIComponent(m[2]);
    if (lang !== 'fr') {
      // Titre de l'article français correspondant
      const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=fr&redirects=1&format=json&origin=*&titles=${encodeURIComponent(title)}`);
      const d = await r.json();
      const page = Object.values((d.query && d.query.pages) || {})[0];
      const fr = page && page.langlinks && page.langlinks[0] && page.langlinks[0]['*'];
      if (fr) { lang = 'fr'; title = fr; }
    }
    const s = await (await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`)).json();
    // Court extrait : les deux premières phrases au plus
    const sentences = (s.extract || '').match(/[^.!?]+[.!?]+(\s|$)/g) || [];
    const extract = sentences.slice(0, 2).join('').trim().slice(0, 320);
    wikiCache.set(link, { extract: lang === 'fr' ? extract : '', url: (s.content_urls && s.content_urls.desktop && s.content_urls.desktop.page) || link, lang });
  } catch {
    wikiCache.set(link, { extract: '', url: link, lang: 'en' });
  }
  if (selectedAirport && selectedAirport[10] === link) {
    const box = document.getElementById('ap-wiki');
    if (box) box.innerHTML = wikiHtml(a);
  }
}

function wikiHtml(a) {
  const [, , , , , , , , , home, link] = a;
  const w = link ? wikiCache.get(link) : null;
  const links = [];
  if (home) links.push(`<a href="${esc(home)}" target="_blank" rel="noopener">Site officiel ↗</a>`);
  if (w && w.url) links.push(`<a href="${esc(w.url)}" target="_blank" rel="noopener">Wikipédia${w.lang === 'fr' ? '' : ' (en anglais)'} ↗</a>`);
  else if (link) links.push(`<a href="${esc(link)}" target="_blank" rel="noopener">Wikipédia ↗</a>`);
  const text = w && w.loading ? '<p class="muted">Chargement de la présentation…</p>'
    : w && w.extract ? `<p>${esc(w.extract)}</p><p class="ap-src">Extrait de Wikipédia (licence CC BY-SA)</p>` : '';
  if (!text && !links.length) return '';
  return `<h3 class="ap-h">Présentation</h3><div class="ap-box">${text}${links.length ? `<div class="ap-links">${links.join('')}</div>` : ''}</div>`;
}

// --- Activité en direct, pistes, fréquences ---
// ---------------------------------------------------------------------
// Trafic autour de l'aéroport choisi : demandé à part (rayon de 40 milles, environ
// 75 km), toutes les 15 secondes, même si l'aéroport n'est pas dans la zone affichée.
// ---------------------------------------------------------------------
const AP_POLL_MS = 15000;
const apTraffic = { icao: null, list: [], at: 0, hist: new Map(), timer: null, error: false, loading: false };

async function pollAirportTraffic() {
  clearTimeout(apTraffic.timer);
  const a = selectedAirport;
  if (!a) return;
  if (apTraffic.icao !== a[0]) { apTraffic.icao = a[0]; apTraffic.list = []; apTraffic.hist.clear(); apTraffic.at = 0; apTraffic.loading = true; }
  if (!document.hidden) {
    try {
      const res = await fetch(`${API}/api/aircraft?lat=${a[5].toFixed(3)}&lon=${a[6].toFixed(3)}&dist=40`, { cache: 'no-store' });
      const d = await res.json();
      if (selectedAirport !== a) return;
      apTraffic.loading = false;
      apTraffic.error = !(d.ok && Array.isArray(d.aircraft));
      if (!apTraffic.error) {
        apTraffic.list = d.aircraft.filter((ac) => ac.hex && isNum(ac.lat) && isNum(ac.lon) && !(isNum(ac.seen_pos) && ac.seen_pos > 60));
        apTraffic.at = d.fetchedAt || Date.now();
        // Historique des caps (15 dernières minutes) pour repérer les circuits d'attente
        const now = Date.now() / 1000;
        for (const ac of apTraffic.list) {
          if (!isNum(ac.track)) continue;
          const hx = ac.hex.toLowerCase();
          const h = apTraffic.hist.get(hx) || [];
          h.push([now, ac.track]);
          while (h.length && now - h[0][0] > 900) h.shift();
          apTraffic.hist.set(hx, h);
        }
        lookupApRoutes(a);
      }
      renderAirportLive();
    } catch {
      apTraffic.loading = false; apTraffic.error = true;
      if (selectedAirport === a) renderAirportLive();
    }
  }
  if (selectedAirport === a) apTraffic.timer = setTimeout(pollAirportTraffic, AP_POLL_MS);
}

// Routes des vols proches (provenance / destination), au plus 8 nouvelles à la fois,
// une demande toutes les 1,2 s pour rester poli avec le service gratuit adsbdb
let apRoutesBusy = false;
async function lookupApRoutes(a) {
  if (apRoutesBusy) return;
  apRoutesBusy = true;
  try {
    const todo = apTraffic.list
      .filter((ac) => { const cs = callsignOf(ac); return cs && /^[A-Z]{3}\d/.test(cs) && !routeCache.has(cs); })
      .sort((x, y) => kmBetween([a[5], a[6]], [x.lat, x.lon]) - kmBetween([a[5], a[6]], [y.lat, y.lon]))
      .slice(0, 8);
    for (const ac of todo) {
      if (selectedAirport !== a) break;
      const cs = callsignOf(ac);
      try {
        const res = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`);
        const data = await res.json().catch(() => ({}));
        const fr = data && data.response && data.response.flightroute;
        if (fr && fr.origin && fr.destination) routeCache.set(cs, fr);
        else if (res.ok || res.status === 404) routeCache.set(cs, { error: 'Route inconnue pour cet indicatif.' });
      } catch { /* on réessaiera au prochain tour */ }
      await new Promise((r) => setTimeout(r, 1200));
    }
    if (selectedAirport === a && todo.length) renderAirportLive();
  } finally { apRoutesBusy = false; }
}

// Circuit d'attente : l'avion a tourné de plus d'un tour complet en 10 minutes
function isHolding(hex, ac) {
  const h = apTraffic.hist.get(hex);
  if (!h || h.length < 6 || isGround(ac)) return false;
  const now = Date.now() / 1000;
  let turn = 0;
  for (let i = 1; i < h.length; i++) {
    if (now - h[i - 1][0] > 600) continue;
    turn += angleDiff(h[i][1], h[i - 1][1]);
  }
  const alt = altFt(ac);
  return turn > 330 && isNum(alt) && alt > 2500;
}

function airportActivity(a) {
  const [icao, , , , , lat, lon, elev] = a;
  const out = { ground: [], arr: [], dep: [], near: [], hold: [], alerts: [] };
  // Toutes les sources : trafic de l'aéroport + avions déjà sur la carte
  const all = new Map();
  if (apTraffic.icao === icao) for (const ac of apTraffic.list) all.set(ac.hex.toLowerCase(), ac);
  for (const p of planes.values()) if (!all.has(p.hex) && !p.ac.approx) all.set(p.hex, { ...p.ac, lat: p.lat, lon: p.lon });
  for (const [hex, ac] of all) {
    const d = kmBetween([lat, lon], [ac.lat, ac.lon]);
    if (d > 110) continue;
    if (hasAlert(ac)) out.alerts.push({ ac, hex, d });
    if (d > 75) continue;
    const r = routeCache.get(callsignOf(ac));
    const route = r && !r.error ? r : null;
    const toHere = Boolean(route && route.destination && route.destination.icao_code === icao);
    const fromHere = Boolean(route && route.origin && route.origin.icao_code === icao);
    const alt = altFt(ac);
    const vr = isNum(ac.baro_rate) ? ac.baro_rate : ac.geom_rate;
    const e = { ac, hex, d, route, toHere, fromHere };
    const lowAndSlow = isNum(alt) && isNum(elev) && alt < elev + 250 && isNum(ac.gs) && ac.gs < 50;
    if (isGround(ac) || lowAndSlow) { if (d < 6) { e.taxi = isNum(ac.gs) && ac.gs > 5; out.ground.push(e); } continue; }
    if (isHolding(hex, ac)) out.hold.push(e);
    const descending = isNum(vr) && vr < -300;
    const climbing = isNum(vr) && vr > 300;
    const low = isNum(alt) && alt < 12000;
    if (toHere && !(climbing && d < 30)) out.arr.push(e);
    else if (fromHere && !(descending && d < 30)) out.dep.push(e);
    else if (!route && low && d < 60 && descending) out.arr.push(e);
    else if (!route && low && d < 60 && climbing) out.dep.push(e);
    else if (d < 30) out.near.push(e);
  }
  for (const k in out) out[k].sort((x, y) => x.d - y.d);
  return out;
}

// ---------- Actualités des aéroports (cherchées par Claude toutes les 5 heures) ----------
let newsData = null;
let newsAt = 0;
async function loadNews() {
  if (Date.now() - newsAt < 5 * 60000) return;
  newsAt = Date.now();
  try {
    const res = await fetch(`${API}/api/airport-news`, { cache: 'no-store' });
    newsData = await res.json();
  } catch { newsData = null; }
  if (selectedAirport) renderAirportLive();
}
const NEWS_MAX_AGE_H = 36; // une actualité plus ancienne n'est plus affichée
function airportNewsHtml(a) {
  if (!newsData || !newsData.ok) return '';
  const now = Date.now();
  const items = (newsData.airports[a[0]] || []).filter((n) => {
    if (!n || !n.title || !/^https:\/\//.test(n.url || '')) return false;
    const t = Date.parse(n.date), end = Date.parse(n.end), start = Date.parse(n.start);
    // Perturbation annoncée (grève prévue…) : affichée jusqu'à sa fin, si elle commence dans moins de 14 jours
    if (isFinite(end)) return end > now && (!isFinite(start) || start - now < 14 * 86400000);
    return !isFinite(t) || now - t < NEWS_MAX_AGE_H * 3600000;
  });
  if (!items.length) return '';
  const when = (d) => { const t = Date.parse(d); return isFinite(t) ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : esc(d || ''); };
  const day = (d) => new Date(Date.parse(d)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const period = (n) => {
    const st = Date.parse(n.start), en = Date.parse(n.end);
    if (!isFinite(en)) return '';
    if (isFinite(st) && st > now) return `<span class="news-when">Prévu ${day(n.start) === day(n.end) ? `le ${day(n.start)}` : `du ${day(n.start)} au ${day(n.end)}`}</span> `;
    return `<span class="news-when">En cours, jusqu'au ${day(n.end)}</span> `;
  };
  let host = '';
  return `<h3 class="ap-h">Actualités</h3><div class="ap-box ap-news"><ul>${items.slice(0, 5).map((n) => {
    try { host = new URL(n.url).hostname.replace(/^www\./, ''); } catch { host = ''; }
    return `<li class="sev-${n.severity === 2 ? 2 : 1}">${period(n)}<b>${esc(n.title)}</b>${n.summary ? `<br>${esc(n.summary)}` : ''}<br><small>${when(n.date)} · <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.source || host)}</a></small></li>`;
  }).join('')}</ul><div class="ap-src">Actualités trouvées sur le web par une recherche automatique de Claude, toutes les 5 heures environ${newsData.updated ? ` (dernière : ${when(newsData.updated)})` : ''}. Elles peuvent être incomplètes ou déjà dépassées : vérifiez auprès de l'aéroport ou de la compagnie.</div></div>`;
}

// ---------- Perturbations ----------
let faaData = null;
let faaAt = 0;
async function loadFaa() {
  if (Date.now() - faaAt < 4 * 60000) return;
  faaAt = Date.now();
  try {
    const res = await fetch(`${API}/api/faa`, { cache: 'no-store' });
    faaData = await res.json();
  } catch { faaData = { ok: false, items: [] }; }
  if (selectedAirport) renderAirportLive();
}
const FAA_CAUSES = { WX: 'météo', VOL: 'trafic très chargé', EQ: 'panne d\'équipement', RWY: 'piste fermée ou en travaux', TM: 'régulation du trafic', STAFF: 'manque de personnel', OTHER: 'autre raison' };
const FAA_WORDS = [[/thunderstorms?/gi, 'orages'], [/low ceilings?/gi, 'nuages bas'], [/low visibility/gi, 'faible visibilité'], [/wind/gi, 'vent'],
  [/snow(\/ice)?/gi, 'neige'], [/ice/gi, 'glace'], [/fog/gi, 'brouillard'], [/rain/gi, 'pluie'], [/volume/gi, 'trafic'], [/runway/gi, 'piste'],
  [/construction/gi, 'travaux'], [/equipment/gi, 'équipement'], [/staffing/gi, 'personnel']];
function faaReason(r) {
  if (!r) return '';
  const m = /^([A-Z]+):\s*(.*)$/.exec(r.trim());
  let txt = m ? m[2] : r;
  for (const [re, fr] of FAA_WORDS) txt = txt.replace(re, fr);
  const cause = m ? FAA_CAUSES[m[1]] || m[1] : '';
  return m ? `${cause}${txt && !cause.toLowerCase().includes(txt.toLowerCase()) ? ` (${txt})` : ''}` : txt;
}
const faaDur = (t) => String(t || '').replace(/(\d+)\s*hours?/i, '$1 h').replace(/\s*and\s*/i, ' ').replace(/(\d+)\s*minutes?/i, '$1 min').trim();

// Liste des perturbations : [gravité (2 = forte, 1 = moyenne, 0 = info), texte]
function airportDisruptions(a, act) {
  const list = [];
  // 1. Annonces officielles de la FAA (aéroports des États-Unis seulement)
  if (a[4] === 'US' && faaData && faaData.ok) {
    const code = (a[1] || a[0].replace(/^K/, '')).toUpperCase();
    for (const it of faaData.items.filter((x) => x.arpt === code)) {
      const why = faaReason(it.reason);
      if (/ground stop/i.test(it.name)) list.push([2, `<b>Arrêt des décollages vers cet aéroport</b> (« ground stop ») : ${esc(why)}${it.endTime ? `, jusqu'à ${esc(it.endTime)} environ` : ''}.`]);
      else if (/ground delay/i.test(it.name)) list.push([2, `<b>Retards imposés au départ des vols vers cet aéroport</b> : ${esc(why)}. Retard moyen ${esc(faaDur(it.avg))}${it.max ? `, jusqu'à ${esc(faaDur(it.max))}` : ''}.`]);
      else if (/arrival\/departure/i.test(it.name)) {
        for (const dd of it.dirs) {
          const kind = /arr/i.test(dd.type) ? 'à l\'arrivée' : 'au départ';
          const trend = /increas/i.test(dd.trend || '') ? ', en hausse' : /decreas/i.test(dd.trend || '') ? ', en baisse' : '';
          list.push([1, `<b>Retards ${kind}</b> : ${esc(faaDur(dd.min))} à ${esc(faaDur(dd.max))}${trend} · ${esc(why)}.`]);
        }
      } else if (/closure/i.test(it.name) && /AD AP CLSD(?! TO)/.test(it.reason || '')) {
        list.push([1, `<b>Fermeture annoncée</b> (avis officiel) : du ${esc(it.start || '?')} au ${esc(it.reopen || '?')} (heures UTC). <small>${esc((it.reason || '').slice(0, 90))}</small>`]);
      } else if (!/closure/i.test(it.name)) list.push([1, `<b>${esc(it.name)}</b> : ${esc(why)}.`]);
    }
  }
  // 2. Météo (bulletin METAR de l'aéroport)
  const m = metarClient.get(a[0]);
  const w = m && m.metar;
  if (w) {
    const wx = String(w.wxString || '');
    if (/TS/.test(wx)) list.push([2, '<b>Orage</b> sur l\'aéroport : décollages et atterrissages souvent suspendus quelques minutes, retards probables.']);
    if (/GR|GS/.test(wx)) list.push([2, '<b>Grêle</b> signalée.']);
    if (/FZ/.test(wx)) list.push([2, '<b>Pluie ou brouillard givrant</b> : dégivrage des avions et pistes glissantes, retards probables.']);
    if (/SN|SG|PL/.test(wx)) list.push([/\+SN|SN.*SN/.test(wx) ? 2 : 1, '<b>Neige</b> : déneigement des pistes et dégivrage des avions, retards possibles.']);
    if (/FG/.test(wx) && !/FZ/.test(wx) && !/(MI|BC|PR)FG/.test(wx)) list.push([1, '<b>Brouillard</b> : procédures par faible visibilité, moins d\'atterrissages par heure.']);
    else {
      const vis = w.visib === '6+' || w.visib === '10+' ? 99 : Number(w.visib) * 1.609;
      if (isNum(vis) && vis < 1.5) list.push([1, `<b>Visibilité réduite</b> (${nf1.format(vis)} km) : moins d'atterrissages par heure.`]);
    }
    const kmh = (kt) => (metric() ? `${nf0.format(kt * KT_TO_KMH)} km/h` : `${kt} kt`);
    if ((isNum(w.wgst) && w.wgst >= 40) || (isNum(w.wspd) && w.wspd >= 30)) list.push([2, `<b>Vent fort</b> (${kmh(w.wspd)}${isNum(w.wgst) ? `, rafales ${kmh(w.wgst)}` : ''}) : atterrissages difficiles, remises des gaz et déroutements possibles.`]);
    else if ((isNum(w.wgst) && w.wgst >= 30) || (isNum(w.wspd) && w.wspd >= 22)) list.push([1, `<b>Vent soutenu</b> (${kmh(w.wspd)}${isNum(w.wgst) ? `, rafales ${kmh(w.wgst)}` : ''}) : approches plus délicates.`]);
    if (w.fltCat === 'LIFR' && !list.some((x) => /Brouillard|Visibilité/.test(x[1]))) list.push([1, '<b>Nuages très bas</b> : seuls les atterrissages aux instruments sont possibles.']);
  }
  // 3. Ce que montre le trafic
  if (act.hold.length >= 2) list.push([2, `<b>${act.hold.length} avions en circuit d'attente</b> près de l'aéroport : signe de retards à l'arrivée.`]);
  else if (act.hold.length === 1) list.push([1, `<b>1 avion en circuit d'attente</b> près de l'aéroport (${esc(callsignOf(act.hold[0].ac) || act.hold[0].hex.toUpperCase())}).`]);
  for (const x of act.alerts.slice(0, 3)) {
    const at = alertText(x.ac);
    list.push([2, `<b>Avion en urgence à ${kmTxt(x.d)}</b> : ${esc(callsignOf(x.ac) || x.ac.r || x.hex.toUpperCase())}, squawk ${esc(at.code)} (${esc(at.label.toLowerCase())}). Les pistes peuvent être réservées pour lui.`]);
  }
  return list.sort((x, y) => y[0] - x[0]);
}

function apFlightRow(e, st) {
  const ac = e.ac;
  const r = e.route;
  const other = r ? (st === 'arr' ? r.origin : st === 'dep' ? r.destination : null) : null;
  const otherTxt = other ? `${st === 'arr' ? 'de' : 'vers'} ${esc(other.municipality || other.name || other.iata_code || '')} <small>${esc(other.iata_code || other.icao_code || '')}</small>` : '';
  const label = { arr: 'Arrivée', dep: 'Départ', gnd: e.taxi ? 'Roule' : 'Au sol', hold: 'Attente' }[st];
  const elev = selectedAirport ? selectedAirport[7] : 0;
  const alt = altFt(ac);
  const altTxt = isNum(alt) && isNum(elev) && alt < elev + 150 ? (st === 'dep' ? 'décolle' : 'atterrit') : altShort(alt, false);
  const where = st === 'gnd' ? '' : `${altTxt} · ${kmTxt(e.d)}`;
  return `<button type="button" class="ap-flight" data-hex="${esc(e.hex)}">
    <span class="apf-st st-${st}">${label}</span>
    <b>${esc(callsignOf(ac) || ac.r || e.hex.toUpperCase())}</b>
    <small>${esc(ac.t || '')}</small>
    <span class="apf-d">${otherTxt ? `${otherTxt}${where ? ' · ' : ''}` : ''}${where}</span>
  </button>`;
}

function apSection(title, items, st, empty) {
  const MAX = 6;
  const more = items.length - MAX;
  return `<div class="ap-sub">${title} <span>${items.length}</span></div>`
    + (items.length ? `<div class="ap-flights">${items.slice(0, MAX).map((e) => apFlightRow(e, st)).join('')}</div>${more > 0 ? `<div class="ap-more">+ ${more} autre${more > 1 ? 's' : ''}</div>` : ''}`
      : `<div class="ap-box muted small">${empty}</div>`);
}

function renderAirportLive() {
  const a = selectedAirport;
  if (!a) return;
  const runways = a[11] || [];
  const freqs = a[12] || [];
  const act = airportActivity(a);
  // Perturbations
  const dis = airportDisruptions(a, act);
  let html = `<h3 class="ap-h">Perturbations</h3><div class="ap-box ap-pert">`;
  const us = a[4] === 'US';
  // Très peu d'avions captés autour : région mal couverte par les antennes de bénévoles
  const seenCount = act.ground.length + act.arr.length + act.dep.length + act.near.length;
  const weak = apTraffic.icao === a[0] && !apTraffic.loading && !apTraffic.error && seenCount <= 3;
  if (weak) dis.push([1, `<b>Très peu d'avions captés ici</b> (${seenCount}) : les antennes de bénévoles sont rares dans cette région. Le trafic affiché est incomplet et ne permet pas de repérer les perturbations.`]);
  html += dis.length
    ? `<ul>${dis.map(([sev, t]) => `<li class="sev-${sev}">${t}</li>`).join('')}</ul>`
    : us
      ? `<div class="ap-ok">Aucune perturbation repérée pour le moment.</div>`
      // Hors des États-Unis : on ne connaît ni les annulations ni les retards officiels
      : `<div class="ap-ok">Rien d'anormal dans la météo ni dans le trafic capté.</div>`;
  html += us
    ? `<div class="ap-src">D'après les avis officiels de la FAA (aviation civile américaine), la météo de l'aéroport et le trafic autour.</div></div>`
    : `<div class="ap-src"><b>Annulations et retards inconnus</b> : hors des États-Unis, aucune source gratuite et ouverte ne les publie. Seuls la météo et le trafic capté sont analysés. Pour les annulations, consultez le site de l'aéroport ou de la compagnie.</div></div>`;
  html += airportNewsHtml(a);
  // Trafic
  html += '<h3 class="ap-h">Trafic en direct</h3>';
  if (apTraffic.icao === a[0] && apTraffic.loading) html += '<div class="ap-box muted">Recherche des avions autour de l\'aéroport…</div>';
  else {
    if (apTraffic.icao === a[0] && apTraffic.error) html += '<div class="ap-box muted">Trafic autour de l\'aéroport momentanément indisponible : seuls les avions déjà affichés sont comptés.</div>';
    html += `<div class="fp-grid ap-grid">
        ${tile('Arrivées', [String(act.arr.length), 'en approche'])}
        ${tile('Départs', [String(act.dep.length), 'viennent de décoller'])}
        ${tile('Au sol', [String(act.ground.length), act.ground.some((e) => e.taxi) ? `dont ${act.ground.filter((e) => e.taxi).length} qui roulent` : 'sur l\'aéroport'])}
        ${tile('En attente', [String(act.hold.length), 'circuit d\'attente'], act.hold.length >= 2 ? 'danger' : '')}
      </div>`;
    html += apSection('Arrivées', act.arr, 'arr', 'Aucune arrivée repérée dans les 75 km.');
    html += apSection('Départs', act.dep, 'dep', 'Aucun départ repéré dans les 75 km.');
    html += apSection('Au sol', act.ground, 'gnd', 'Aucun avion au sol capté. Au sol, les avions sont souvent mal reçus par les antennes : ce chiffre est souvent sous-estimé.');
    html += `<div class="ap-src">Avions dans un rayon d'environ 75 km, mis à jour toutes les 15 secondes. Arrivée ou départ : d'après la route habituelle du vol quand elle est connue, sinon d'après la descente ou la montée.</div>`;
  }
  if (runways.length) {
    html += `<h3 class="ap-h">Pistes · ${runways.length}</h3><dl class="rows ap-rows ap-pad">${runways.map(([n, len, wid, surf, lit]) =>
      row(`<b class="mono">${esc(n || '?')}</b>`, `${ftToLen(len)}${surf ? ` <small>${esc(surf)}${lit ? ', éclairée' : ''}</small>` : ''}`)).join('')}</dl>`;
  }
  if (freqs.length) {
    html += `<h3 class="ap-h">Fréquences radio</h3><dl class="rows ap-rows ap-pad">${freqs.map(([t, desc, mhz]) =>
      row(`${esc(FREQ_FR[t] || t)}${desc ? `<br><small>${esc(desc)}</small>` : ''}`, `${mhz.toFixed(3).replace('.', ',')} MHz`)).join('')}</dl>`;
  }
  html += `<div class="fp-foot">Pistes et fréquences : OurAirports (domaine public). Code OACI ${esc(a[0])} · ${nf4.format(a[5])}, ${nf4.format(a[6])}</div>`;
  els.panelLive.innerHTML = html;
}

// Clic sur un vol de la liste d'activité : on ouvre sa fiche
els.panelLive.addEventListener('click', (e) => {
  const b = e.target.closest('.ap-flight[data-hex]');
  if (!b) return;
  const hex = b.dataset.hex;
  let p = planes.get(hex);
  if (!p) {
    const ac = apTraffic.list.find((x) => x.hex.toLowerCase() === hex);
    if (ac) p = ingest(ac, apTraffic.at || Date.now());
  }
  if (!p) return;
  closeAirport();
  applyFilters();
  select(p.hex);
  const ll = L.latLng(p.dispLat, p.dispLon);
  if (!map.getBounds().contains(ll)) map.setView(centerAbovePanel(ll, Math.max(map.getZoom(), 9)), Math.max(map.getZoom(), 9));
});

// Les 1 174 points sont dessinés d'un seul bloc (« canvas ») au lieu de 1 174 éléments
// séparés : le zoom et le déplacement de la carte restent fluides, même sur iPad.
// Sur écran tactile, la zone qu'on peut toucher autour de chaque point est plus large.
const TOUCH = matchMedia('(pointer: coarse)').matches;
const AP_R = TOUCH ? 4.5 : 3.5;
const apRenderer = L.canvas({ pane: 'airports', padding: 0.2, tolerance: TOUCH ? 10 : 3 });
const apStyle = () => (document.documentElement.dataset.theme === 'light'
  ? { color: '#ffffff', fillColor: '#14213d' } : { color: '#1b1f24', fillColor: '#ffffff' });
function restyleAirports() {
  if (typeof airportLayer === 'undefined') return;
  const st = apStyle();
  airportLayer.eachLayer((d) => d.setStyle(st));
}
let airportList = [];
// Une seule bulle partagée pour le nom complet au survol
const apHoverTip = L.tooltip({ direction: 'right', offset: [6, 0], className: 'ap-label hover', pane: 'airports' });

async function loadAirports() {
  try {
    const res = await fetch('airports.json');
    const d = await res.json();
    airportList = d.airports || [];
    const st = apStyle();
    for (const a of airportList) {
      const [icao, iata, name, , , lat, lon] = a;
      const dot = L.circleMarker([lat, lon], { renderer: apRenderer, radius: AP_R, weight: 1.5, fillOpacity: 1, ...st, bubblingMouseEvents: false });
      dot.on('mouseover', () => {
        dot.setRadius(AP_R + 1.5);
        apHoverTip.setLatLng([lat, lon]).setContent(`${esc(iata || icao)} · ${esc(name)}`);
        map.openTooltip(apHoverTip);
      });
      dot.on('mouseout', () => { dot.setRadius(AP_R); map.closeTooltip(apHoverTip); });
      dot.on('click', () => { map.closeTooltip(apHoverTip); atcFrom = null; openAirport(a); }); // fiche complète dans le panneau de gauche
      airportLayer.addLayer(dot);
    }
    applyAirports();
  } catch { /* liste indisponible : la carte fonctionne sans */ }
}

// Codes des aéroports (CDG, ORY…) : seulement à partir du zoom 7, et seulement
// pour les aéroports visibles à l'écran (recalculé quand la carte s'arrête)
const apLabelLayer = L.layerGroup();
const apLabelCache = new Map(); // code OACI -> marqueur d'étiquette
function updateAirportLabels() {
  if (!settings.airports || map.getZoom() < 7 || !airportList.length) { apLabelLayer.clearLayers(); return; }
  const view = map.getBounds().pad(0.2);
  const keep = new Set();
  for (const a of airportList) {
    if (!view.contains([a[5], a[6]])) continue;
    keep.add(a[0]);
    let m = apLabelCache.get(a[0]);
    if (!m) {
      m = L.marker([a[5], a[6]], { pane: 'airports', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'ap-code', html: esc(a[1] || a[0]), iconSize: null, iconAnchor: [-7, 7] }) });
      apLabelCache.set(a[0], m);
    }
    if (!apLabelLayer.hasLayer(m)) apLabelLayer.addLayer(m);
  }
  for (const [code, m] of apLabelCache) if (!keep.has(code) && apLabelLayer.hasLayer(m)) apLabelLayer.removeLayer(m);
}

function applyAirports() {
  if (settings.airports) { airportLayer.addTo(map); apLabelLayer.addTo(map); }
  else { map.removeLayer(airportLayer); map.removeLayer(apLabelLayer); }
  updateAirportLabels();
  const box = document.getElementById('f-airports');
  if (box) box.checked = settings.airports;
  window.GLOBE?.refait();
}
map.on('moveend', updateAirportLabels);
document.getElementById('f-airports').addEventListener('change', (e) => {
  settings.airports = e.target.checked;
  localStorage.setItem('radar-airports', e.target.checked ? '1' : '0');
  applyAirports();
});

applySettings();
refresh();
openShared(); // lien partagé : l'avion s'ouvre directement en 3D
atcInit(loadAirports()); // écoute du contrôle aérien (atc.js)
issDemarre(); // station spatiale (iss.js)
if (new URLSearchParams(location.search).has('globe')) ouvreGlobe(); // adresse « ?globe » : le globe s'ouvre tout seul
if (new URLSearchParams(location.search).has('carnet')) ouvreCarnet(); // adresse « ?carnet »
if (new URLSearchParams(location.search).has('pilote')) { // adresse « ?pilote », ou « ?pilote=a350&peinture=KLM » depuis le hangar
  const q = new URLSearchParams(location.search);
  ouvreSimu({ avion: q.get('pilote'), peinture: q.get('peinture') });
}
setTimeout(pollAlerts, 2500); // après le premier chargement de la carte
setTimeout(() => pollMilitary(), 4000); // vols remarquables (« À la une »)

// Ouverture rapide (sw.js) : en ligne, le navigateur garde la page pour l'afficher tout de suite la prochaine fois
if (location.protocol === 'https:' && 'serviceWorker' in navigator) window.addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), 2000));
