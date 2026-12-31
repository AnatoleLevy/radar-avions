// =====================================================================
//  Radar Avions — petit serveur local
//  1) Il affiche la page web (dossier "public").
//  2) Il relaie les demandes de données ADS-B vers adsb.fi / adsb.lol /
//     airplanes.live, car ces sites n'autorisent pas les appels directs
//     depuis un navigateur (pas d'en-tête CORS).
//  Aucune dépendance : il suffit d'avoir Node.js (version 18 ou plus).
// =====================================================================

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const OCEAN = require('./public/ocean.js'); // positions estimées au-dessus de l'Atlantique
const ORBITE = require('./public/iss.js'); // station spatiale

// Adresse du site : http://radar-avions.localhost (le nom en « .localhost »
// désigne toujours cet ordinateur, sans rien installer). Pour le changer :
// SITE_NAME=mon-radar node server.js  ->  http://mon-radar.localhost
const SITE_NAME = (process.env.SITE_NAME || 'radar-avions').toLowerCase().replace(/[^a-z0-9-]/g, '');
// Port 80 = pas de « :8080 » dans l'adresse. S'il est occupé ou interdit,
// le serveur se rabat automatiquement sur le port 8080.
const PORT = Number(process.env.PORT) || 80;
const FALLBACK_PORT = 8080;
// Sur Mac, le port 80 n'est autorisé sans mot de passe que si le serveur écoute
// sur toutes les connexions. Les visiteurs extérieurs sont donc refusés plus bas,
// sauf si ALLOW_LAN=1 (pour ouvrir le site à ton téléphone sur le même Wi-Fi).
const HOST = process.env.HOST || ((process.env.RENDER || process.env.HOSTED === '1') ? '0.0.0.0' : '::');
const ALLOW_LAN = process.env.ALLOW_LAN === '1';
const PUBLIC_DIR = path.join(__dirname, 'public');

const isLocalAddress = (a = '') => a === '::1' || a.startsWith('127.') || a.startsWith('::ffff:127.');

// Version en ligne (hébergeur comme Render, qui définit RENDER=true tout seul,
// ou HOSTED=1 ailleurs) : le site accepte les visiteurs d'Internet.
const ONLINE = Boolean(process.env.RENDER) || process.env.HOSTED === '1';
// Copies de la page hébergées ailleurs (outils/copie-rapide.sh) : elles seules peuvent demander les avions à ce serveur depuis leur adresse
const COPIES = (process.env.COPIES || 'https://anatolelevy.github.io').split(',');
// Code d'accès facultatif (fortement conseillé en ligne) : ACCESS_CODE=...
// Sans le bon code, la page demande de le saisir une fois, puis s'en souvient.
// Le code est comparé sans tenir compte des majuscules, des accents ni des espaces
// en trop (l'iPad met souvent une majuscule au début ou une espace à la fin).
const normCode = (c) => String(c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .trim().replace(/\s+/g, ' ').toLowerCase();
const ACCESS_CODE = normCode(process.env.ACCESS_CODE);
const crypto = require('crypto');
const ACCESS_TOKEN = ACCESS_CODE ? crypto.createHash('sha256').update('radar-avions|' + ACCESS_CODE).digest('hex').slice(0, 32) : '';
const hasAccess = (req) => !ACCESS_CODE || (req.headers.cookie || '').split(/;\s*/).includes(`radar_acces=${ACCESS_TOKEN}`);
const sameCode = (a) => {
  const x = crypto.createHash('sha256').update(normCode(a)).digest();
  const y = crypto.createHash('sha256').update(ACCESS_CODE).digest();
  return crypto.timingSafeEqual(x, y);
};

function loginPage(res, error, locked) {
  res.writeHead(error ? 401 : 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Radar Avions</title><meta name="theme-color" content="#15181c"><link rel="apple-touch-icon" href="/icon-180.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#15181c;color:#e8eaed;font:16px -apple-system,system-ui,sans-serif}
form{background:#1f2328;border:1px solid #2e343b;border-radius:14px;padding:28px;width:min(320px,86vw)}h1{font-size:20px;margin:0 0 6px}
p{color:#9aa0a6;font-size:14px;margin:0 0 16px}input{box-sizing:border-box;width:100%;font-size:17px;padding:12px;border-radius:9px;border:1px solid #3a414a;background:#15181c;color:#fff}
button{margin-top:12px;width:100%;font-size:17px;font-weight:600;padding:12px;border:0;border-radius:9px;background:#f4c430;color:#15181c}
.e{color:#ff8a7a}</style></head><body><form method="post" action="/acces"><h1>✈️ Radar Avions</h1>
<p class="${error ? 'e' : ''}">${locked ? 'Trop d\'essais ratés : attendez 15 minutes avant de réessayer.' : error ? 'Code incorrect, réessayez. Les majuscules et les accents ne comptent pas.' : 'Entrez votre code d\'accès. Il ne sera demandé qu\'une fois sur cet appareil.'}</p>
<input id="c" name="code" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" autofocus required>
<label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px;color:#9aa0a6"><input type="checkbox" style="width:auto" onchange="document.getElementById('c').type=this.checked?'text':'password'">Afficher le code</label>
<button>Entrer</button></form></body></html>`);
}

// Petit anti-acharnement : 10 essais ratés par adresse et par 15 minutes
const loginFails = new Map();

// Écart minimum entre deux requêtes vers les sources (tous sites confondus).
// 1100 ms = jamais plus d'une requête par seconde.
const MIN_GAP_MS = 1100;
const UPSTREAM_TIMEOUT_MS = 8000;
// Une source en panne est mise de côté pendant ce temps avant d'être réessayée.
const SOURCE_COOLDOWN_MS = 60000;
// Les sources acceptent un rayon de 250 milles nautiques au maximum.
const MAX_DIST_NM = 250;

// Les sources, dans l'ordre de préférence. Champs testés le 30/11/2026 :
// les trois renvoient un tableau "ac" au format "readsb" (hex, flight, r, t,
// alt_baro, alt_geom, gs, track, baro_rate, geom_rate, squawk, emergency...).
const ALL_SOURCES = [
  {
    id: 'adsbfi',
    name: 'adsb.fi',
    url: (lat, lon, d) => `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${d}`,
    hexUrl: (hex) => `https://opendata.adsb.fi/api/v2/hex/${hex}`,
    sqkUrl: (sqk) => `https://opendata.adsb.fi/api/v2/sqk/${sqk}`,
    milUrl: () => `https://opendata.adsb.fi/api/v2/mil`,
  },
  {
    id: 'adsblol',
    name: 'adsb.lol',
    url: (lat, lon, d) => `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${d}`,
    hexUrl: (hex) => `https://api.adsb.lol/v2/hex/${hex}`,
    sqkUrl: (sqk) => `https://api.adsb.lol/v2/sqk/${sqk}`,
    milUrl: () => `https://api.adsb.lol/v2/mil`,
  },
  {
    // Attention : en novembre 2026, airplanes.live répond "403" et demande
    // un accord préalable par e-mail. On le garde en dernier recours.
    id: 'airplaneslive',
    name: 'airplanes.live',
    url: (lat, lon, d) => `https://api.airplanes.live/v2/point/${lat}/${lon}/${d}`,
    hexUrl: (hex) => `https://api.airplanes.live/v2/hex/${hex}`,
    sqkUrl: (sqk) => `https://api.airplanes.live/v2/squawk/${sqk}`,
    milUrl: () => `https://api.airplanes.live/v2/mil`,
  },
];

// Pour tester le basculement : DISABLE_SOURCES=adsbfi node server.js
// (fait comme si adsb.fi était en panne). Liste séparée par des virgules.
const DISABLED = (process.env.DISABLE_SOURCES || '').split(',').map((s) => s.trim()).filter(Boolean);
const SOURCES = ALL_SOURCES.map((s) =>
  DISABLED.includes(s.id) ? { ...s, url: () => 'http://127.0.0.1:9/panne-simulee', hexUrl: () => 'http://127.0.0.1:9/panne-simulee', sqkUrl: () => 'http://127.0.0.1:9/panne-simulee', milUrl: () => 'http://127.0.0.1:9/panne-simulee' } : s
);

// ---------------------------------------------------------------------
// Enregistrement des trajets
// Les sources gratuites ne fournissent pas l'historique d'un vol : le serveur
// garde donc lui-même en mémoire les positions de chaque avion qu'il voit
// passer (jusqu'à TRAIL_KEEP_H heures). Tout est perdu quand le serveur s'arrête.
// ---------------------------------------------------------------------
const TRAIL_KEEP_H = 12;
const TRAIL_MAX_POINTS = 3000;   // 12 h à un point toutes les 15 s
const TRAIL_MIN_GAP_S = 15;       // au plus un point toutes les 15 s par avion (économie de mémoire)
const TRAIL_MAX_AIRCRAFT = ONLINE ? 6000 : 20000; // en ligne : mémoire plus petite (512 Mo chez Render gratuit). Au-delà, on oublie les avions vus il y a le plus longtemps
const trails = new Map(); // hex -> { pts: [[lat, lon, altFt|null, auSol 0/1, temps s]], last: ms }

function recordPositions(list, fetchedAt) {
  for (const ac of list) {
    if (!ac.hex || typeof ac.lat !== 'number' || typeof ac.lon !== 'number') continue;
    const age = Number(ac.seen_pos) || 0;
    if (age > 60) continue;
    noteOcean(ac, fetchedAt - age * 1000);
    const hex = ac.hex.toLowerCase();
    const t = Math.round(fetchedAt / 1000 - age);
    const ground = ac.alt_baro === 'ground' ? 1 : 0;
    const alt = ground ? 0 : typeof ac.alt_baro === 'number' ? ac.alt_baro : typeof ac.alt_geom === 'number' ? ac.alt_geom : null;
    let tr = trails.get(hex);
    if (!tr) { tr = { pts: [], last: 0, meta: null }; trails.set(hex, tr); }
    tr.last = Date.now();
    // Identité de l'avion (pour le replay) : on garde la plus récente
    tr.meta = { flight: ac.flight, r: ac.r, t: ac.t, desc: ac.desc, category: ac.category, dbFlags: ac.dbFlags };
    const alertCode = ['7500', '7600', '7700'].includes(ac.squawk) ? Number(ac.squawk) : 0;
    const prev = tr.pts[tr.pts.length - 1];
    if (prev && (t <= prev[4] || (prev[0] === ac.lat && prev[1] === ac.lon))) continue;
    // Économie de mémoire : au plus un point toutes les 15 s (sauf si le code d'urgence change)
    if (prev && t - prev[4] < TRAIL_MIN_GAP_S && (prev[6] || 0) === alertCode) continue;
    // Point = [lat, lon, altitude ft, au sol, heure (s), cap (°), code d'urgence ou 0]
    tr.pts.push([ac.lat, ac.lon, alt, ground, t, typeof ac.track === 'number' ? Math.round(ac.track) : null, alertCode]);
    if (tr.pts.length > TRAIL_MAX_POINTS) tr.pts.splice(0, tr.pts.length - TRAIL_MAX_POINTS);
  }
}

// ---------------------------------------------------------------------
// Fiche d'un appareil (constructeur, modèle exact, propriétaire, pays)
// Sources gratuites sans clé : adsbdb.com, puis hexdb.io en secours.
// Les réponses sont gardées 24 h en mémoire : un avion = une seule demande.
// ---------------------------------------------------------------------
const infoCache = new Map(); // hex -> { at, value }
const metarCache = new Map(); // code OACI -> { at, value } (météo des aéroports)
const INFO_TTL_MS = 24 * 3600 * 1000;
const hostLast = {};
async function politeFetch(url) {
  const host = new URL(url).host; // au plus une demande toutes les 1,1 s par site
  const wait = (hostLast[host] || 0) + MIN_GAP_MS - Date.now();
  hostLast[host] = Date.now() + Math.max(0, wait);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'radar-avions-perso/1.0', Accept: 'application/json' } });
  } finally {
    clearTimeout(timer);
  }
}

async function aircraftInfo(hex) {
  const hit = infoCache.get(hex);
  if (hit && Date.now() - hit.at < INFO_TTL_MS) return hit.value;
  let value = null;
  try {
    const r = await politeFetch(`https://api.adsbdb.com/v0/aircraft/${hex}`);
    const d = await r.json().catch(() => null);
    const a = d && d.response && d.response.aircraft;
    if (a) value = {
      source: 'adsbdb.com', manufacturer: a.manufacturer, model: a.type, typecode: a.icao_type,
      registration: a.registration, owner: a.registered_owner, ownerCountry: a.registered_owner_country_name,
      ownerCountryIso: a.registered_owner_country_iso_name, operatorCode: a.registered_owner_operator_flag_code,
    };
  } catch { /* on tente la source suivante */ }
  if (!value) {
    try {
      const r = await politeFetch(`https://hexdb.io/api/v1/aircraft/${hex}`);
      const a = r.ok ? await r.json().catch(() => null) : null;
      if (a && (a.Registration || a.Type)) value = {
        source: 'hexdb.io', manufacturer: a.Manufacturer, model: a.Type, typecode: a.ICAOTypeCode,
        registration: a.Registration, owner: a.RegisteredOwners, operatorCode: a.OperatorFlagCode,
      };
    } catch { /* aucune source n'a répondu */ }
  }
  const result = value ? { ok: true, ...value } : { ok: true, unknown: true };
  infoCache.set(hex, { at: Date.now(), value: result });
  if (infoCache.size > 5000) infoCache.delete(infoCache.keys().next().value);
  return result;
}

// Ménage toutes les 10 minutes : on oublie les avions disparus depuis longtemps
setInterval(() => {
  const limit = Date.now() - TRAIL_KEEP_H * 3600 * 1000;
  // Trop d'avions en mémoire : on retire ceux vus il y a le plus longtemps
  if (trails.size > TRAIL_MAX_AIRCRAFT) {
    const oldest = [...trails.entries()].sort((a, b) => a[1].last - b[1].last).slice(0, trails.size - TRAIL_MAX_AIRCRAFT);
    for (const [hex] of oldest) trails.delete(hex);
  }
  for (const [hex, tr] of trails) {
    if (tr.last < limit) trails.delete(hex);
    else {
      const cut = tr.pts.findIndex((p) => p[4] * 1000 >= limit);
      if (cut > 0) tr.pts.splice(0, cut);
    }
  }
}, 10 * 60 * 1000).unref();

const sourceState = Object.fromEntries(
  SOURCES.map((s) => [s.id, { downUntil: 0, fails: 0, lastError: null, lastOk: null }])
);

// Erreur HTTP, avec le délai d'attente demandé par la source (s'il y en a un)
function httpError(res) {
  const err = new Error(`HTTP ${res.status}`);
  err.status = res.status;
  const after = Number(res.headers.get('retry-after'));
  const reset = Number(String(res.headers.get('x-ratelimit-remaining') || '').split(',')[0]) === 0 && res.headers.get('x-ratelimit-remaining')
    ? Number(res.headers.get('x-ratelimit-reset')) : 0;
  err.waitMs = Math.max(after > 0 ? after : 0, reset > 0 ? reset : 0) * 1000;
  return err;
}

// Combien de temps laisser une source tranquille après un échec :
//  - 429 « trop de demandes » : quelques secondes, puis de plus en plus (30 s au plus).
//    Chez Render, l'adresse Internet est partagée avec d'autres sites : ce refus
//    arrive même quand nous respectons la limite, et il ne dure pas ;
//  - 401 / 403 « accès refusé » : une heure, cela ne changera pas tout seul ;
//  - panne ou lenteur : 1 minute, puis de plus en plus (10 min au plus).
function pauseSource(st, err) {
  st.fails++;
  const grow = 2 ** Math.min(st.fails - 1, 6);
  const ms = err.status === 429 ? Math.min(30000, 3000 * grow)
    : err.status === 401 || err.status === 403 ? 3600000
    : Math.min(600000, SOURCE_COOLDOWN_MS * grow);
  st.lastError = err.message;
  st.downUntil = Date.now() + Math.max(ms, Math.min(err.waitMs || 0, 3600000));
}

// ---------------------------------------------------------------------
// File d'attente : garantit au plus 1 requête par seconde vers l'extérieur
// ---------------------------------------------------------------------
let lastUpstreamAt = 0;
let queue = Promise.resolve();

function throttled(fn) {
  const run = queue.then(async () => {
    const wait = lastUpstreamAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastUpstreamAt = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

async function fetchSource(source, lat, lon, dist, hex, sqk, mil) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const url = mil ? source.milUrl() : hex ? source.hexUrl(hex) : sqk ? source.sqkUrl(sqk) : source.url(lat, lon, dist);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'radar-avions-perso/1.0', Accept: 'application/json' },
    });
    if (!res.ok) throw httpError(res);
    const data = await res.json();
    const list = Array.isArray(data.ac) ? data.ac : Array.isArray(data.aircraft) ? data.aircraft : null;
    if (!list) throw new Error('réponse inattendue (pas de liste "ac")');
    // "now" est en secondes chez adsb.fi et en millisecondes chez adsb.lol
    let now = Number(data.now) || Date.now();
    if (now < 1e12) now *= 1000;
    return { aircraft: list, now };
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('délai dépassé');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Petit cache : deux demandes identiques à moins de 2 s => une seule requête
const cache = new Map();
const CACHE_MS = 2000;

const pending = new Map(); // demandes identiques en cours => on partage la réponse

function getAircraft(lat, lon, dist) {
  const key = `${lat},${lon},${dist}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.value);
  if (pending.has(key)) return pending.get(key);
  const p = fetchWithFallback(key, lat, lon, dist).finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

// ---------------------------------------------------------------------
// Urgences dans le monde entier : avions en squawk 7700, 7600 ou 7500
// (3 demandes toutes les 30 s au plus, réponse partagée entre tous les onglets)
// ---------------------------------------------------------------------
const ALERT_CODES = ['7700', '7600', '7500'];
const ALERTS_TTL_MS = ONLINE ? 60000 : 30000; // en ligne : moitié moins de demandes
let alertsCache = null;
let alertsPending = null;
const alertParts = new Map(); // dernière bonne réponse pour chaque code

async function getAlerts() {
  if (alertsCache && Date.now() - alertsCache.at < ALERTS_TTL_MS) return alertsCache.value;
  if (alertsPending) return alertsPending;
  alertsPending = (async () => {
    const aircraft = [];
    const errors = [];
    let source = null;
    for (const code of ALERT_CODES) {
      const r = await fetchWithFallback(`sqk:${code}`, null, null, null, null, code);
      if (r.ok) { alertParts.set(code, { at: Date.now(), list: r.aircraft }); source = source || r.source; }
      else errors.push(`${code} : ${r.error}`);
      // Source saturée : on garde la dernière liste connue (3 min au plus), pour
      // qu'une urgence en cours ne disparaisse pas de la carte
      const part = alertParts.get(code);
      if (part && Date.now() - part.at < 3 * 60000) {
        const age = (Date.now() - part.at) / 1000;
        aircraft.push(...(r.ok ? part.list : part.list.map((ac) => ({ ...ac, seen_pos: (Number(ac.seen_pos) || 0) + age }))));
      }
    }
    const value = { ok: errors.length < ALERT_CODES.length, source, fetchedAt: Date.now(), aircraft, errors };
    alertsCache = { at: Date.now(), value };
    return value;
  })().finally(() => { alertsPending = null; });
  return alertsPending;
}

// ---------------------------------------------------------------------
// Avions militaires du monde entier (pour le classement « À la une »)
// Une seule demande par minute au plus, réponse partagée entre les onglets.
// ---------------------------------------------------------------------
const MIL_TTL_MS = 60000;
let milCache = null;
let milPending = null;
async function getMilitary() {
  if (milCache && Date.now() - milCache.at < MIL_TTL_MS) return milCache.value;
  if (milPending) return milPending;
  milPending = fetchWithFallback('mil', null, null, null, null, null, true)
    .then((value) => {
      if (value.ok) { milCache = { at: Date.now(), value }; return value; }
      // Source saturée : on garde la dernière liste connue (5 min au plus)
      return milCache && Date.now() - milCache.at < 5 * 60000 ? milCache.value : value;
    })
    .finally(() => { milPending = null; });
  return milPending;
}

// ---------------------------------------------------------------------
// Vols spéciaux (pour « À la une ») : vols de Noël SANTA, NASA, chasseurs d'ouragans,
// avion Zéro-G, avions historiques… adsb.fi permet de chercher plusieurs indicatifs ou
// immatriculations d'un coup : 3 demandes toutes les 3 minutes au plus.
// ---------------------------------------------------------------------
const SPECIAL_CALLSIGNS = ['SANTA', 'SANTA1', 'SANTA01', ...[1, 2, 3, 4, 5].flatMap((d) => [1, 2, 3, 4].map((u) => `SANTA${d}${u}`))];
const SPECIAL_REGS = ['N941NA', 'N806NA', 'N809NA', 'N926NA', 'N927NA', 'N928NA', 'N42RF', 'N43RF', 'N49RF',
  'F-WNOV', 'F-RARF', 'N529B', 'G-BEDF', 'PA474', 'N1A', 'N2A', 'N3A'];
// Avions officiels des pays (codes hex, vérifiés sur adsbdb.com) : même liste que STATE_HEX dans app.js
const STATE_HEX = '4bd24b,4b8c2e,4bd2b2,010230,87c002,87c003,800585,800c3d,3ea12c,3e854f,33fff9,33ffc1,33ffaf,43c6f9,407a3f,e400d9,7cf9c9,7cf85c,7cf85d,00aec9,485920,710333,89636e,70604b,894082,064051,8a0002,48d980,48d982,601861,600bc4,600be8,018047,7386c0,6830a5,020130,0ac3a8,06a0a2,06a2c3,06a001';
const SPECIAL_TTL_MS = 3 * 60000;
let specialCache = null;
let specialPending = null;
const specialParts = new Map(); // dernière bonne réponse de chaque recherche
function getSpecial() {
  if (specialCache && Date.now() - specialCache.at < SPECIAL_TTL_MS) return specialCache.value;
  if (specialPending) return specialPending;
  specialPending = (async () => {
    const aircraft = [], errors = [];
    for (const q of [`callsign/${SPECIAL_CALLSIGNS.join(',')}`, `registration/${SPECIAL_REGS.join(',')}`, `hex/${STATE_HEX}`]) {
      try {
        const st = sourceState.adsbfi;
        const res = await throttled(() => {
          if (st.downUntil > Date.now()) throw new Error(`${st.lastError} (en pause)`);
          return politeFetch(`https://opendata.adsb.fi/api/v2/${q}`);
        });
        if (!res.ok) { const err = httpError(res); if (res.status === 429) pauseSource(st, err); throw err; }
        const d = await res.json();
        specialParts.set(q, { at: Date.now(), list: d.ac || d.aircraft || [] });
      } catch (e) { errors.push(e.name === 'AbortError' ? 'délai dépassé' : e.message); }
      // En cas d'échec, on garde la dernière réponse connue (10 min au plus)
      const part = specialParts.get(q);
      if (part && Date.now() - part.at < 10 * 60000) aircraft.push(...part.list);
    }
    const value = { ok: errors.length < 3, source: 'adsb.fi', fetchedAt: Date.now(), aircraft, errors };
    // Un échec : on réessaie au bout de 30 s au lieu de 3 minutes
    specialCache = { at: Date.now() - (errors.length ? SPECIAL_TTL_MS - 30000 : 0), value };
    return value;
  })().finally(() => { specialPending = null; });
  return specialPending;
}

// ---------------------------------------------------------------------
// Avions civils rares du monde entier (pour « À la une »)
// adsb.lol est la seule source gratuite qui permet de chercher un TYPE d'avion
// partout dans le monde (/v2/type/A388). Elle autorise 500 requêtes par jour :
// on ne demande donc ces types que si quelqu'un ouvre « À la une », au plus
// une fois toutes les 20 minutes, et jamais plus de 250 requêtes par jour.
// ---------------------------------------------------------------------
const NOTABLE_CIVIL_TYPES = ['A124', 'B779', 'C919', 'DC3']; // sans aucun 747 (trop courants)…
// … sauf les 747-8 présidentiels : on demande les 747-8 et on ne garde que ceux de l'émir du
// Qatar (Qatar Amiri Flight : indicatif QAF…, immatriculation A7-H…). Ceux des États-Unis
// (VC-25) sont des avions militaires : ils arrivent déjà par la liste militaire.
const NOTABLE_VIP_747 = ['B748'];
const isStateB747 = (ac) => /^QAF/i.test(String(ac.flight || '').trim()) || /^A7-H/i.test(String(ac.r || ''));
const NOTABLE_TTL_MS = 20 * 60000;
const NOTABLE_DAILY_MAX = 250;
let notableCache = { at: 0, aircraft: [], errors: [] };
let notablePending = null;
const notableBudget = { day: '', used: 0, remaining: null };

function refreshNotable() {
  if (notablePending) return notablePending;
  notablePending = (async () => {
    const today = new Date().toISOString().slice(0, 10);
    if (notableBudget.day !== today) { notableBudget.day = today; notableBudget.used = 0; }
    const aircraft = [];
    const errors = [];
    for (const type of [...NOTABLE_CIVIL_TYPES, ...NOTABLE_VIP_747]) {
      // On garde une bonne marge pour le secours d'adsb.lol (zone affichée, urgences)
      if (notableBudget.used >= NOTABLE_DAILY_MAX || (notableBudget.remaining !== null && notableBudget.remaining < 150)) {
        errors.push('quota du jour atteint'); break;
      }
      notableBudget.used++;
      try {
        const res = await throttled(() => politeFetch(`https://api.adsb.lol/v2/type/${type}`));
        const rem = Number(String(res.headers.get('x-ratelimit-remaining') || '').split(',')[0]);
        if (Number.isFinite(rem)) notableBudget.remaining = rem;
        if (!res.ok) { errors.push(`${type} : HTTP ${res.status}`); continue; }
        const d = await res.json();
        for (const ac of d.ac || d.aircraft || []) {
          if (NOTABLE_VIP_747.includes(type) && !isStateB747(ac)) continue; // 747 de ligne : ignoré
          aircraft.push(ac);
        }
      } catch (e) { errors.push(`${type} : ${e.name === 'AbortError' ? 'délai dépassé' : e.message}`); }
    }
    notableCache = { at: Date.now(), aircraft, errors, source: 'adsb.lol' };
  })().finally(() => { notablePending = null; });
  return notablePending;
}

// ---------------------------------------------------------------------
// Retards et fermetures officiels des aéroports des États-Unis (FAA, gratuit, sans clé)
// https://nasstatus.faa.gov : arrêts des décollages, programmes de retards,
// retards à l'arrivée / au départ, fermetures. Mis en cache 5 minutes.
// (Il n'existe pas d'équivalent ouvert et gratuit pour l'Europe.)
// ---------------------------------------------------------------------
const FAA_TTL_MS = 5 * 60000;
let faaCache = null;
let faaPending = null;
const xmlTag = (blk, tag) => { const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(blk); return m ? m[1].trim() : null; };
function parseFaa(xml) {
  const items = [];
  for (const blk of xml.match(/<Delay_type>[\s\S]*?<\/Delay_type>/g) || []) {
    const name = xmlTag(blk, 'Name') || '';
    const entries = blk.match(/<(Ground_Delay|Program|Delay|Airport)>[\s\S]*?<\/\1>/g) || [];
    for (const e of entries) {
      const arpt = xmlTag(e, 'ARPT');
      if (!arpt) continue;
      const item = { name, arpt: arpt.toUpperCase(), reason: xmlTag(e, 'Reason'), avg: xmlTag(e, 'Avg'), max: xmlTag(e, 'Max'),
        endTime: xmlTag(e, 'End_Time'), start: xmlTag(e, 'Start'), reopen: xmlTag(e, 'Reopen'), dirs: [] };
      for (const ad of e.match(/<Arrival_Departure[\s\S]*?<\/Arrival_Departure>/g) || []) {
        const type = (/Type="([^"]+)"/.exec(ad) || [])[1] || '';
        item.dirs.push({ type, min: xmlTag(ad, 'Min'), max: xmlTag(ad, 'Max'), trend: xmlTag(ad, 'Trend') });
      }
      items.push(item);
    }
  }
  return items;
}
async function getFaa() {
  if (faaCache && Date.now() - faaCache.at < FAA_TTL_MS) return faaCache.value;
  if (faaPending) return faaPending;
  faaPending = (async () => {
    try {
      const res = await politeFetch('https://nasstatus.faa.gov/api/airport-status-information');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const value = { ok: true, updated: xmlTag(xml, 'Update_Time'), items: parseFaa(xml) };
      faaCache = { at: Date.now(), value };
      return value;
    } catch (e) {
      return { ok: false, error: e.name === 'AbortError' ? 'délai dépassé' : e.message, items: [] };
    }
  })().finally(() => { faaPending = null; });
  return faaPending;
}

// ---------------------------------------------------------------------
// Actualités des grands aéroports (grèves, fermetures, annulations en masse…)
// Une tâche planifiée de Claude cherche ces actualités sur le web toutes les 5 heures
// et les publie dans le fichier airport-news.json de la branche « infos-aeroports »
// du dépôt GitHub. Le serveur relit ce fichier au plus toutes les 10 minutes.
// ---------------------------------------------------------------------
const NEWS_URL = process.env.AIRPORT_NEWS_URL
  || 'https://raw.githubusercontent.com/AnatoleLevy/radar-avions/infos-aeroports/airport-news.json';
const NEWS_TTL_MS = 10 * 60000;
let newsCache = null;
let newsPending = null;
async function getAirportNews() {
  if (newsCache && Date.now() - newsCache.at < NEWS_TTL_MS) return newsCache.value;
  if (newsPending) return newsPending;
  newsPending = (async () => {
    try {
      const res = await politeFetch(NEWS_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      const value = { ok: true, updated: d.updated || null, airports: d.airports && typeof d.airports === 'object' ? d.airports : {} };
      newsCache = { at: Date.now(), value };
      return value;
    } catch (e) {
      // En cas d'échec, on garde la dernière version connue
      return newsCache ? newsCache.value : { ok: false, error: e.name === 'AbortError' ? 'délai dépassé' : e.message, airports: {} };
    }
  })().finally(() => { newsPending = null; });
  return newsPending;
}

// Un seul avion, par son code hex (pour continuer à suivre un avion sorti de l'écran)
function getOneAircraft(hex) {
  const key = `hex:${hex}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.value);
  if (pending.has(key)) return pending.get(key);
  const p = fetchWithFallback(key, null, null, null, hex).finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

const RETRY_WAIT_MAX_MS = 7000; // on attend au plus 7 s qu'une source en pause revienne

async function fetchWithFallback(key, lat, lon, dist, hex, sqk, mil) {
  const attempts = [];
  const tryHealthy = async () => {
    for (const source of SOURCES) {
      const st = sourceState[source.id];
      if (st.downUntil > Date.now()) continue;
      try {
        const r = await throttled(() => {
          // La source a pu être mise en pause pendant l'attente dans la file
          if (st.downUntil > Date.now()) throw Object.assign(new Error(st.lastError), { paused: true });
          return fetchSource(source, lat, lon, dist, hex, sqk, mil);
        });
        recordPositions(r.aircraft, Date.now());
        if (dist) oceanAbsents(r.aircraft, Number(lat), Number(lon), dist);
        Object.assign(st, { downUntil: 0, fails: 0, lastError: null, lastOk: Date.now() });
        attempts.push({ source: source.name, ok: true });
        const value = {
          ok: true,
          source: source.name,
          sourceId: source.id,
          fallback: source.id !== SOURCES[0].id,
          now: r.now,
          fetchedAt: Date.now(),
          aircraft: r.aircraft,
          attempts,
        };
        cache.set(key, { at: Date.now(), value });
        if (cache.size > 50) cache.delete(cache.keys().next().value);
        return value;
      } catch (err) {
        if (err.paused) continue;
        pauseSource(st, err);
        attempts.push({ source: source.name, ok: false, error: err.message });
        console.warn(`[${new Date().toLocaleTimeString('fr-FR')}] ${source.name} en échec : ${err.message}`);
      }
    }
    return null;
  };

  let value = await tryHealthy();
  if (value) return value;
  // Tout est en pause. Si une source revient dans quelques secondes, on l'attend
  // et on réessaie une seule fois, au lieu d'annoncer une panne.
  const soonest = () => Math.min(...SOURCES.map((s) => sourceState[s.id].downUntil)) - Date.now();
  const wait = soonest();
  if (wait <= RETRY_WAIT_MAX_MS) {
    await new Promise((r) => setTimeout(r, Math.max(0, wait) + 50));
    value = await tryHealthy();
    if (value) return value;
  }
  return {
    ok: false,
    error: 'Aucune source de données ne répond.',
    retryInMs: Math.max(1000, soonest()),
    attempts: SOURCES.map((s) => ({ source: s.name, ok: false, error: sourceState[s.id].lastError || 'en attente' })),
  };
}

// ---------------------------------------------------------------------
// Traversées de l'Atlantique : positions estimées (calcul dans public/ocean.js)
// Aucune source gratuite ne voit le plein océan. Le serveur surveille donc les côtes, retient
// la dernière position des avions qui partent au large, et la page prolonge leur route.
// ---------------------------------------------------------------------
// Chaque point est revu toutes les 10 minutes ; toutes les 4 minutes au début, pour remplir l'océan plus vite
const guetTourMs = () => (process.uptime() < 45 * 60 ? 4 : 10) * 60000;
const GUET_VEILLE_MS = 6 * 3600 * 1000; // la surveillance s'arrête 6 h après la dernière visite
const GUETS = [[53.5, -12], [48.5, -54], [49, -9], [44.5, -60], [41.5, -68], [58.5, -9], [37, -72.5], [39, -12], [44, -11], [54, -57],
  [63.5, -20], [31, -16], [17, -60], [28, -77], [15.5, -19], [-5, -34], [8, -57]].map(([lat, lon]) => ({ lat, lon, at: 0 }));
const oceanVus = new Map();    // hex -> dernière position utile
const oceanRoutes = new Map(); // indicatif -> { at, orig, dest } (dest absent : route inconnue)
const oceanFile = new Set();   // indicatifs dont la route reste à chercher
let oceanAntennes = [];
try { oceanAntennes = OCEAN.antennes(JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'airports.json'), 'utf8')).airports); } catch { /* sans la liste, pas d'estimation */ }
let derniereVisite = 0;
let guetEnCours = false, guetAt = 0, guetPause = 0;

// Appelé pour chaque avion reçu : garde ceux qui volent en croisière près de l'Atlantique
function noteOcean(ac, at) {
  if (ac.lon < -100 || ac.lon > 15 || ac.lat < -36 || ac.lat > 70) return;
  const hex = ac.hex.toLowerCase(), vu = oceanVus.get(hex);
  if (vu && vu.at >= at) return;
  const loin = OCEAN.dansOcean(ac.lat, ac.lon);
  const utile = typeof ac.alt_baro === 'number' && ac.alt_baro >= 24000 && ac.gs >= 250 && typeof ac.track === 'number' && hex[0] !== '~'
    && (loin || GUETS.some((g) => Math.abs(g.lat - ac.lat) < 5 && OCEAN.chemin(g.lat, g.lon, ac.lat, ac.lon).nm < MAX_DIST_NM));
  if (!utile) { if (vu) oceanVus.delete(hex); return; }
  const v = { hex, flight: String(ac.flight || '').trim(), r: ac.r, t: ac.t, desc: ac.desc, category: ac.category, dbFlags: ac.dbFlags,
    lat: ac.lat, lon: ac.lon, alt: ac.alt_baro, gs: ac.gs, track: ac.track, monte: Math.abs(ac.baro_rate || 0) > 500, at: Math.round(at), loin, cherche: false, absent: 0 };
  oceanVus.set(hex, v);
  // Il se dirige vers le large : on cherche sa destination habituelle
  if (/^[A-Z]{3}\d/.test(v.flight) && !oceanRoutes.has(v.flight)) {
    const [la, lo] = OCEAN.avance(v.lat, v.lon, v.track, 300);
    if (loin || OCEAN.dansOcean(la, lo)) { oceanFile.add(v.flight); chercheRoutes(); }
  }
}

// Une zone vient d'être relue : un avion estimé tout près d'une antenne, mais absent, a atterri ou changé de route
function oceanAbsents(list, lat, lon, dist) {
  const recus = new Set(list.map((ac) => String(ac.hex || '').toLowerCase())), now = Date.now();
  for (const [hex, v] of oceanVus) {
    if (recus.has(hex) || now - v.at < 120000) continue;
    const e = OCEAN.estime(avecRoute(v), now);
    if (!e) continue; // oubliOcean s'en charge
    if (OCEAN.chemin(lat, lon, e.lat, e.lon).nm > dist * 0.95) continue;
    v.cherche = true; // on a regardé là où il devrait être, sans le trouver
    if (OCEAN.antenneKm(oceanAntennes, e.lat, e.lon) < 200 && ++v.absent > 1) oceanVus.delete(hex);
  }
}

// Après une heure sans nouvelle, oublie ceux qui devraient être arrivés, ou qui ne survolent pas l'océan
function oubliOcean() {
  const now = Date.now();
  for (const [hex, v] of oceanVus) {
    if (now - v.at < 3600000) continue;
    const e = OCEAN.estime(avecRoute(v), now);
    if (!e || (!OCEAN.dansOcean(e.lat, e.lon) && OCEAN.antenneKm(oceanAntennes, e.lat, e.lon) < 400)) oceanVus.delete(hex);
  }
  for (const [cs, q] of oceanRoutes) if (now - q.at > INFO_TTL_MS) oceanRoutes.delete(cs);
}

function avecRoute(v) {
  const r = oceanRoutes.get(v.flight);
  return { ...v, dest: r && r.dest && OCEAN.routeCredible(v, r.orig, r.dest) ? r.dest : null };
}

// Routes habituelles (adsbdb.com), une par une ; chaque réponse est gardée 24 h
let routesEnCours = false;
async function chercheRoutes() {
  if (routesEnCours) return;
  routesEnCours = true;
  try {
    while (oceanFile.size) {
      const cs = oceanFile.values().next().value;
      oceanFile.delete(cs);
      try {
        const res = await politeFetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`);
        const f = (await res.json().catch(() => null))?.response?.flightroute;
        const ap = (a) => ({ lat: Number(a.latitude), lon: Number(a.longitude), code: a.iata_code || a.icao_code, ville: a.municipality || a.name });
        if (f && f.origin && f.destination) oceanRoutes.set(cs, { at: Date.now(), orig: ap(f.origin), dest: ap(f.destination) });
        else if (res.ok || res.status === 404) oceanRoutes.set(cs, { at: Date.now() });
        else await new Promise((ok) => setTimeout(ok, 10000)); // service occupé : on souffle un peu
      } catch { /* le prochain passage de l'avion relancera la recherche */ }
    }
  } finally { routesEnCours = false; }
}

// Avions actuellement au large, avec de quoi calculer leur position (résultat gardé 15 s pour tous les visiteurs)
let oceanPret = { at: 0, aircraft: [] };
function getOcean() {
  const now = Date.now(), aircraft = [];
  const reponse = () => ({ ok: true, now, aircraft: oceanPret.aircraft, guets: GUETS.filter((g) => g.at).length, surveilles: GUETS.length });
  if (now - oceanPret.at < 15000) return reponse();
  for (const [hex, v] of oceanVus) {
    const age = now - v.at;
    if (age > OCEAN.MAX_H * 3600000) { oceanVus.delete(hex); continue; }
    if (age < OCEAN.SILENCE_S * 1000) continue;
    const q = avecRoute(v);
    if (!q.dest && !v.loin) continue; // sans destination, seulement s'il était déjà au large
    const e = OCEAN.estime(q, now);
    if (!e || !OCEAN.dansOcean(e.lat, e.lon) || OCEAN.antenneKm(oceanAntennes, e.lat, e.lon) < OCEAN.MONTRE_KM) continue;
    // Zone surveillée : il est peut-être capté, mais pas encore relu. On attend de l'avoir cherché sans le trouver.
    if (!v.cherche && GUETS.some((g) => OCEAN.chemin(g.lat, g.lon, e.lat, e.lon).nm < MAX_DIST_NM * 0.95)) continue;
    const { loin, absent, cherche, ...reste } = q;
    aircraft.push(reste);
  }
  oceanPret = { at: now, aircraft };
  return reponse();
}

// Surveillance des côtes : une demande à la fois, quand les visiteurs n'attendent rien
async function guette() {
  const now = Date.now();
  if (guetEnCours || !oceanAntennes.length || now - derniereVisite > GUET_VEILLE_MS || now < guetPause) return;
  const source = SOURCES.find((s) => sourceState[s.id].downUntil <= now); // adsb.fi, ou le secours s'il refuse
  if (!source) return;
  const g = GUETS.reduce((a, b) => (b.at < a.at ? b : a));
  const tour = guetTourMs();
  if (now - g.at < tour) return;
  // La file est occupée par un visiteur : on passe quand même toutes les 15 s si le point a trop attendu
  if (now - lastUpstreamAt < 2500 && (now - g.at < tour * 1.5 || now - guetAt < 15000)) return;
  guetEnCours = true;
  guetAt = now;
  oubliOcean();
  try {
    const r = await throttled(() => fetchSource(source, g.lat, g.lon, MAX_DIST_NM));
    recordPositions(r.aircraft, Date.now());
    oceanAbsents(r.aircraft, g.lat, g.lon, MAX_DIST_NM);
    g.at = Date.now();
    Object.assign(sourceState[source.id], { downUntil: 0, fails: 0, lastError: null, lastOk: Date.now() });
  } catch (err) { // source occupée : on la laisse souffler, et les visiteurs passent d'abord
    pauseSource(sourceState[source.id], err);
    guetPause = Date.now() + 15000;
  }
  finally { guetEnCours = false; }
}
setInterval(guette, 4000).unref();

// ---------------------------------------------------------------------
// Station spatiale (ISS) : son orbite officielle, relue toutes les 6 heures au plus
// (celestrak.org demande de ne pas la redemander plus d'une fois toutes les 2 heures)
// ---------------------------------------------------------------------
const ISS_TTL_MS = 6 * 3600 * 1000;
let issOrbite = null;     // { at, source, orbite }
let issEssai = 0;         // après un échec, on attend 10 minutes
let issDemande = null;
async function lisOrbiteIss() {
  try {
    const r = await politeFetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=csv');
    const orbite = r.ok ? ORBITE.lisCsv(await r.text()) : null;
    if (orbite) return { at: Date.now(), source: 'celestrak.org', orbite };
  } catch { /* secours juste en dessous */ }
  try {
    const d = await (await politeFetch('https://api.wheretheiss.at/v1/satellites/25544/tles')).json();
    const orbite = ORBITE.lisTle(d.line1, d.line2);
    if (orbite) return { at: Date.now(), source: 'wheretheiss.at', orbite };
  } catch { /* on garde l'orbite précédente */ }
  return null;
}
async function getIss() {
  const now = Date.now();
  if ((!issOrbite || now - issOrbite.at > ISS_TTL_MS) && (issDemande || now - issEssai > 600000)) {
    if (!issDemande) { issEssai = now; issDemande = lisOrbiteIss().finally(() => { issDemande = null; }); }
    issOrbite = (await issDemande) || issOrbite;
  }
  if (!issOrbite || Date.now() - issOrbite.orbite.epoque > 7 * 86400000) return { ok: false, error: 'Orbite de la station indisponible.' };
  return { ok: true, now: Date.now(), source: issOrbite.source, orbite: issOrbite.orbite };
}

// ---------------------------------------------------------------------
// Serveur web
// ---------------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', // modèles 3D des avions
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

// Lien partagé (« /?avion=…&vol=AFR123 ») : le numéro de vol passe dans le titre de l'aperçu affiché par les
// messageries. Il vient de l'adresse, donc on n'en garde que les lettres, les chiffres et le tiret.
function sharedTitle(html, url) {
  const vol = String(url.searchParams.get('vol') || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
  if (!vol || !url.searchParams.get('avion')) return html;
  return String(html).replace(/(<meta property="og:title" content=")[^"]*/, (_, debut) => `${debut}${vol} en direct et en 3D · Radar Avions`);
}

const packed = new Map(); // derniers modèles 3D compressés, gardés en mémoire pour ne pas refaire le travail
const server = http.createServer(async (req, res) => {
  // Site privé : seules les connexions venant de cet ordinateur sont acceptées
  if (!ONLINE && !ALLOW_LAN && !isLocalAddress(req.socket.remoteAddress)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Accès réservé à l\'ordinateur qui fait tourner Radar Avions.');
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) { res.setHeader('Vary', 'Origin'); if (COPIES.includes(req.headers.origin)) res.setHeader('Access-Control-Allow-Origin', req.headers.origin); }

  // Code d'accès (seulement si ACCESS_CODE est défini)
  if (ACCESS_CODE) {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (url.pathname === '/acces' && req.method === 'POST') {
      const f = loginFails.get(ip);
      if (f && f.n >= 10 && Date.now() - f.at < 15 * 60000) return loginPage(res, true, true);
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 2000) break; }
      const code = new URLSearchParams(body).get('code') || '';
      if (!sameCode(code)) {
        const g = f && Date.now() - f.at < 15 * 60000 ? f : { n: 0, at: Date.now() };
        g.n++; loginFails.set(ip, g);
        return loginPage(res, true);
      }
      loginFails.delete(ip);
      res.writeHead(303, {
        Location: '/',
        'Set-Cookie': `radar_acces=${ACCESS_TOKEN}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${ONLINE ? '; Secure' : ''}`,
      });
      return res.end();
    }
    const open = ['/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/apercu.jpg'].includes(url.pathname);
    if (!open && !hasAccess(req)) {
      if (url.pathname.startsWith('/api/')) return sendJson(res, 401, { ok: false, error: 'Code d\'accès requis : rechargez la page.' });
      return loginPage(res, false);
    }
  }

  if (url.pathname.startsWith('/api/')) derniereVisite = Date.now();
  // Avions au milieu de l'Atlantique (positions estimées) : /api/ocean
  if (url.pathname === '/api/ocean') return sendJson(res, 200, getOcean());
  // Orbite de la station spatiale : /api/iss
  if (url.pathname === '/api/iss') return sendJson(res, 200, await getIss());

  if (url.pathname === '/api/aircraft') {
    const lat = Number(url.searchParams.get('lat'));
    const lon = Number(url.searchParams.get('lon'));
    let dist = Number(url.searchParams.get('dist'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return sendJson(res, 400, { ok: false, error: 'Paramètres lat/lon invalides.' });
    }
    if (!Number.isFinite(dist) || dist <= 0) dist = 100;
    dist = Math.min(MAX_DIST_NM, Math.max(1, Math.round(dist)));
    try {
      const result = await getAircraft(lat.toFixed(2), lon.toFixed(2), dist);
      return sendJson(res, result.ok ? 200 : 502, result);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // Un avion précis : /api/aircraft/hex?hex=3c6712
  if (url.pathname === '/api/aircraft/hex') {
    const hex = String(url.searchParams.get('hex') || '').toLowerCase();
    if (!/^~?[0-9a-f]{6}$/.test(hex)) return sendJson(res, 400, { ok: false, error: 'Code hex invalide.' });
    try {
      const result = await getOneAircraft(hex);
      return sendJson(res, result.ok ? 200 : 502, result);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // Météo d'un aéroport (METAR), source aviationweather.gov (service public américain) :
  // /api/metar?icao=LFPG — gardée 10 minutes en mémoire par aéroport
  if (url.pathname === '/api/metar') {
    const icao = String(url.searchParams.get('icao') || '').toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(icao)) return sendJson(res, 400, { ok: false, error: 'Code OACI invalide.' });
    const hit = metarCache.get(icao);
    if (hit && Date.now() - hit.at < 600000) return sendJson(res, 200, hit.value);
    try {
      const r = await politeFetch(`https://aviationweather.gov/api/data/metar?ids=${icao}&format=json`);
      const d = r.ok ? await r.json().catch(() => []) : [];
      const value = { ok: true, metar: Array.isArray(d) && d[0] ? d[0] : null };
      metarCache.set(icao, { at: Date.now(), value });
      if (metarCache.size > 500) metarCache.delete(metarCache.keys().next().value);
      return sendJson(res, 200, value);
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: 'Service météo injoignable.' });
    }
  }

  // Avions militaires du monde entier : /api/military
  if (url.pathname === '/api/faa') {
    return sendJson(res, 200, await getFaa());
  }

  if (url.pathname === '/api/airport-news') {
    return sendJson(res, 200, await getAirportNews());
  }

  if (url.pathname === '/api/notable') {
    const stale = Date.now() - notableCache.at > NOTABLE_TTL_MS;
    if (stale) refreshNotable(); // en arrière-plan : la réponse part tout de suite
    return sendJson(res, 200, { ok: true, source: 'adsb.lol', fetchedAt: notableCache.at || null,
      refreshing: Boolean(notablePending), aircraft: notableCache.aircraft, errors: notableCache.errors });
  }

  if (url.pathname === '/api/special') {
    return sendJson(res, 200, await getSpecial());
  }

  if (url.pathname === '/api/military') {
    const result = await getMilitary();
    return sendJson(res, result.ok ? 200 : 502, result);
  }

  // Urgences dans le monde entier : /api/alerts
  if (url.pathname === '/api/alerts') {
    const result = await getAlerts();
    return sendJson(res, result.ok ? 200 : 502, result);
  }

  // Fiche d'un appareil : /api/aircraft-info?hex=3c6712
  if (url.pathname === '/api/aircraft-info') {
    const hex = String(url.searchParams.get('hex') || '').toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(hex)) return sendJson(res, 400, { ok: false, error: 'Code hex invalide.' });
    return sendJson(res, 200, await aircraftInfo(hex));
  }

  // Replay : trajets enregistrés dans une zone et une période
  // /api/playback?s=..&w=..&n=..&e=..&from=..&to=..  (heures en secondes)
  if (url.pathname === '/api/playback') {
    const q = (k) => (url.searchParams.has(k) ? Number(url.searchParams.get(k)) : NaN);
    const [s, w, n, e] = [q('s'), q('w'), q('n'), q('e')];
    if (![s, w, n, e].every(Number.isFinite)) return sendJson(res, 400, { ok: false, error: 'Zone invalide.' });
    let oldest = Infinity;
    for (const tr of trails.values()) if (tr.pts.length && tr.pts[0][4] < oldest) oldest = tr.pts[0][4];
    const now = Math.round(Date.now() / 1000);
    const from = Number.isFinite(q('from')) ? q('from') : oldest;
    const to = Number.isFinite(q('to')) ? q('to') : now;
    const inBox = (p) => p[0] >= s && p[0] <= n && p[1] >= w && p[1] <= e;
    const aircraft = [];
    for (const [hex, tr] of trails) {
      const pts = tr.pts.filter((p) => p[4] >= from && p[4] <= to);
      if (pts.length && pts.some(inBox)) aircraft.push({ hex, meta: tr.meta, pts });
    }
    return sendJson(res, 200, {
      ok: true, oldest: Number.isFinite(oldest) ? oldest : now, now, from, to, aircraft,
    });
  }

  // Trajet enregistré d'un avion : /api/trail?hex=3c6712
  if (url.pathname === '/api/trail') {
    const hex = String(url.searchParams.get('hex') || '').toLowerCase();
    if (!/^~?[0-9a-f]{6}$/.test(hex)) return sendJson(res, 400, { ok: false, error: 'Code hex invalide.' });
    const tr = trails.get(hex);
    return sendJson(res, 200, { ok: true, hex, points: tr ? tr.pts : [], keepHours: TRAIL_KEEP_H });
  }

  if (url.pathname === '/api/status') {
    return sendJson(res, 200, {
      ok: true,
      sources: SOURCES.map((s) => ({ name: s.name, ...sourceState[s.id] })),
    });
  }

  // Fichiers de la page web
  let filePath = decodeURIComponent(url.pathname);
  if (filePath === '/') filePath = '/index.html';
  const full = path.normalize(path.join(PUBLIC_DIR, filePath));
  if (!full.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('Interdit');
  }
  fs.readFile(full, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Page introuvable');
    }
    if (full === path.join(PUBLIC_DIR, 'index.html')) data = sharedTitle(data, url);
    const glb = full.endsWith('.glb'); // modèles 3D : gardés un jour par le navigateur, et envoyés compressés (deux fois plus légers)
    const head = { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': glb ? 'max-age=86400' : 'no-cache' };
    const key = crypto.createHash('sha1').update(data).digest('hex');
    head.ETag = `"${key}"`; // le navigateur a déjà ce fichier et il n'a pas changé : on ne le renvoie pas
    if (String(req.headers['if-none-match'] || '').includes(key)) { res.writeHead(304, head); return res.end(); }
    if (!glb || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { res.writeHead(200, head); return res.end(data); }
    const send = (small) => { res.writeHead(200, { ...head, Vary: 'Accept-Encoding', ...(small ? { 'Content-Encoding': 'gzip' } : {}) }); res.end(small || data); };
    if (packed.has(key)) return send(packed.get(key));
    zlib.gzip(data, { level: 6 }, (e, small) => {
      if (!e) { packed.set(key, small); if (packed.size > 24) packed.delete(packed.keys().next().value); }
      send(e ? null : small);
    });
  });
});

// ---------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------
const siteUrl = (port) => `http://${SITE_NAME}.localhost${port === 80 ? '' : `:${port}`}`;

// Ouvre le navigateur (seulement si OPEN_BROWSER=1, ce que font les lanceurs)
function openBrowser(url) {
  if (process.env.OPEN_BROWSER !== '1') return;
  const { spawn } = require('child_process');
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { /* tant pis */ }
}

// Radar Avions tourne-t-il déjà à cette adresse ?
async function alreadyRunning(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(1500) });
    const d = await r.json();
    return Boolean(d && d.ok && Array.isArray(d.sources));
  } catch { return false; }
}

function start(port, host, attempt = 0) {
  server.once('error', async (err) => {
    // Pas d'IPv6 sur cette machine : on écoute en IPv4
    if ((err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL') && host === '::') return start(port, '0.0.0.0', attempt);
    if (err.code === 'EADDRINUSE' && await alreadyRunning(port)) {
      console.log(`\n✈️  Radar Avions tourne déjà : ${siteUrl(port)}\n`);
      openBrowser(siteUrl(port));
      return process.exit(0);
    }
    // Port 80 occupé ou interdit (par exemple sous Linux) : on passe au port 8080
    if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && port !== FALLBACK_PORT && !process.env.PORT && attempt === 0) {
      console.warn(`\nℹ️  Le port ${port} n'est pas disponible (${err.code}) : utilisation du port ${FALLBACK_PORT}.`);
      return start(FALLBACK_PORT, host, attempt + 1);
    }
    if (err.code === 'EADDRINUSE') console.error(`\n❌ Le port ${port} est déjà utilisé par un autre programme.\n`);
    else if (err.code === 'EACCES') console.error(`\n❌ Le port ${port} demande des droits administrateur. Essaie : PORT=8080 node server.js\n`);
    else console.error('❌ Erreur du serveur :', err.message);
    process.exit(1);
  });
  server.listen(port, host, () => {
    if (ONLINE) {
      console.log(`\n✈️  Radar Avions est lancé en ligne (port ${port}).`);
      console.log(ACCESS_CODE ? '   🔒 Code d\'accès activé.' : '   ⚠️  Aucun code d\'accès (ACCESS_CODE) : le site est ouvert à tous.');
      return;
    }
    const url = siteUrl(port);
    console.log('\n✈️  Radar Avions est lancé !');
    console.log(`   Adresse : ${url}`);
    console.log(`   (fonctionne aussi : http://localhost${port === 80 ? '' : `:${port}`})`);
    if (ALLOW_LAN) console.log('   ⚠️  Ouvert aux autres appareils du réseau (ALLOW_LAN=1).');
    console.log('   Pour arrêter : ferme cette fenêtre ou appuie sur Ctrl + C.\n');
    openBrowser(url);
  });
}

start(PORT, HOST);
