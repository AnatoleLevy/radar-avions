// =====================================================================
//  Écoute du contrôle aérien (ATC)
//  - atc-antennes.json : les antennes radio publiques, reliées toutes seules aux aéroports proches.
//  - airports-atc.json : les pages LiveATC et les flux directs des grands aéroports (voir README).
//  - Aucun flux n'est rediffusé ni enregistré : le site ouvre la page de la source
//    (LiveATC interdit d'intégrer ses flux ailleurs) ou lit un flux « direct »
//    dont le propriétaire autorise l'écoute sur un autre site.
//  Ce fichier est chargé avant app.js, qui appelle atcInit() quand la carte est prête.
// =====================================================================
'use strict';

const ATC_MESSAGE = 'L\'audio ATC est diffusé par fréquence. Tu entendras cet avion seulement s\'il parle sur cette fréquence en ce moment.';
const ATC_NEAR_KM = 300;      // au-delà, l'aéroport le plus proche n'a plus de rapport avec l'avion
const ATC_ANT_KM = 150;       // plus loin, une antenne n'entend presque plus les avions à l'approche
const ATC_ANT_CLOSE_KM = 60;  // en dessous, elle a des chances d'entendre aussi la tour
const ATC_TIMEOUT_MS = 15000; // un flux qui ne démarre pas en 15 s est considéré hors ligne
const ATC_SDR_LINKS = [
  ['Carte des récepteurs (receiverbook.de)', 'https://www.receiverbook.de/map?type=&band=fr-vhf'],
  ['Liste WebSDR (websdr.org)', 'http://www.websdr.org/'],
];
const ICON_HEADSET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2"/><rect x="3.5" y="13" width="4" height="6" rx="1.5"/><rect x="16.5" y="13" width="4" height="6" rx="1.5"/><path d="M18.5 19c0 1.7-1.8 2.5-4.5 2.5"/></svg>';

const ICON_MIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';

const atcByIcao = new Map(); // code OACI -> aéroport ATC (fichier, ou créé car une antenne est proche)
let atcList = [];
let atcLayer = null;
let atcFrom = null;          // avion d'où l'on vient (bouton « Écouter l'ATC » de sa fiche)

const atcLiveUrl = (icao) => `https://www.liveatc.net/search/?icao=${encodeURIComponent(icao)}`;
// Une écoute est confirmée : flux direct, antenne publique proche ou page LiveATC active
const atcListen = (e) => e.couverture === 'oui' || e.ant.length > 0 || e.flux.some((f) => f.type === 'direct');
const atcOkUrl = (u) => /^https?:\/\//i.test(String(u || ''));
const atcSite = (u) => {
  const h = new URL(u).hostname.replace(/^www\./, '');
  return h === 'liveatc.net' ? 'LiveATC' : h;
};

// ---------------------------------------------------------------------
// Données et calque
// ---------------------------------------------------------------------
async function atcInit(airportsReady) {
  map.createPane('atc');
  map.getPane('atc').style.zIndex = 595; // au-dessus des avions dessinés en vue large, sinon ils cachent les marqueurs
  atcLayer = L.layerGroup();

  const AtcControl = L.Control.extend({
    options: { position: 'bottomright' },
    onAdd() {
      const wrap = L.DomUtil.create('div', 'leaflet-bar');
      const btn = L.DomUtil.create('button', 'atc-btn', wrap);
      btn.type = 'button';
      btn.title = 'Écoute du contrôle aérien : afficher ou masquer les aéroports ATC';
      btn.setAttribute('aria-label', 'Calque ATC');
      btn.textContent = 'ATC';
      L.DomEvent.disableClickPropagation(wrap);
      btn.addEventListener('click', () => atcShow(!settings.atc));
      return wrap;
    },
  });
  map.addControl(new AtcControl());
  $('f-atc').addEventListener('change', (e) => atcShow(e.target.checked));
  els.panelStatic.addEventListener('click', atcPanelClick);
  els.panelStatic.addEventListener('input', (e) => { if (e.target.id === 'atc-vol') atcSetVolume(Number(e.target.value)); });
  els.panelLive.addEventListener('click', (e) => { if (e.target.closest('#atc-from-plane')) atcFromPlane(); });
  atcShow(settings.atc);

  try {
    const get = async (url) => { const res = await fetch(url); if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); };
    const [d, antennas] = await Promise.all([get('airports-atc.json'),
      get('atc-antennes.json').catch(() => ({ antennes: [] })), airportsReady]);
    const ants = (antennas.antennes || []).filter((x) => atcOkUrl(x.url) && isNum(x.lat) && isNum(x.lon) && Array.isArray(x.profils));
    for (const e of d.airports || []) {
      if (!e.icao || !isNum(e.latitude) || !isNum(e.longitude) || atcByIcao.has(e.icao)) continue;
      e.flux = (e.flux || []).filter((f) => atcOkUrl(f.url));
      e.ant = atcAntennasNear(e.latitude, e.longitude, atcFreqs(atcAirport(e), e), ants);
      atcByIcao.set(e.icao, e);
    }
    // Les autres aéroports de la carte, s'ils ont une antenne assez proche
    const banned = new Set((d.airports || []).filter((e) => e.couverture === 'interdit').map((e) => e.pays));
    for (const a of airportList) {
      if (atcByIcao.has(a[0])) continue;
      const ant = atcAntennasNear(a[5], a[6], atcFreqs(a), ants);
      if (ant.length) {
        atcByIcao.set(a[0], { icao: a[0], iata: a[1], nom: a[2], ville: (a[3] || '').split(/[(/,]/)[0].trim(), pays: a[4], latitude: a[5], longitude: a[6],
          couverture: banned.has(a[4]) ? 'interdit' : 'inconnue', flux: [], ant });
      }
    }
    atcList = [...atcByIcao.values()];
    for (const e of atcList) {
      const cls = atcListen(e) ? 'yes' : e.couverture === 'interdit' ? 'no' : '';
      L.marker([e.latitude, e.longitude], {
        pane: 'atc', title: `ATC · ${e.iata || e.icao} · ${e.ville || e.nom}`, alt: `ATC ${e.icao}`,
        icon: L.divIcon({ className: `atc-pin ${cls}`, html: ICON_HEADSET, iconSize: [26, 26], iconAnchor: [13, 32] }),
      }).on('click', () => { atcFrom = null; openAirport(atcAirport(e)); }).addTo(atcLayer);
    }
    if (selectedAirport) atcRender();
    if (selectedHex) renderLive();
  } catch {
    if (settings.atc) showToast('warn', '<b>Liste des aéroports ATC indisponible.</b>', 'Recharge la page pour réessayer. Le reste du site fonctionne.');
  }
}

// Fréquences utiles d'un aéroport : [nom, MHz]. Celles de airports-atc.json, sinon OurAirports
const ATC_KINDS = [['ATIS', ['ATIS'], 1], ['Clairance', ['CLD', 'DEL'], 1], ['Sol', ['GND'], 2], ['Tour', ['TWR'], 2], ['Approche', ['APP', 'ARR'], 2], ['Départ', ['DEP'], 1]];
function atcFreqs(a, e) {
  const own = ((e && e.flux) || []).filter((f) => isNum(f.frequence)).map((f) => [f.nom, f.frequence]);
  if (own.length) return own;
  return ATC_KINDS.flatMap(([nom, types, max]) => [...new Set((a[12] || []).filter(([t, , mhz]) => types.includes(t) && mhz > 117.9 && mhz < 137).map((f) => f[2]))]
    .slice(0, max).map((mhz) => [nom, mhz]));
}

// Les 3 antennes les plus proches qui captent au moins une fréquence de l'aéroport.
// De loin, le sol et la tour sont inaudibles : on ne garde que ce que disent les avions en vol.
function atcAntennasNear(lat, lon, freqs, ants) {
  const out = [];
  for (const x of ants) {
    if (Math.abs(x.lat - lat) > 1.4) continue;
    const km = kmBetween([lat, lon], [x.lat, x.lon]);
    if (km > ATC_ANT_KM) continue;
    const list = freqs.filter(([nom, mhz]) => atcProfile(x, mhz) && (km <= ATC_ANT_CLOSE_KM || /tour|approche|départ/i.test(nom)));
    if (list.length) out.push({ ...x, km, list });
  }
  return out.sort((p, q) => p.km - q.km).slice(0, 3);
}

function atcShow(on) {
  settings.atc = on;
  localStorage.setItem('radar-atc', on ? '1' : '0');
  if (on) atcLayer.addTo(map); else map.removeLayer(atcLayer);
  document.body.classList.toggle('atc-on', on);
  $('f-atc').checked = on;
  document.querySelector('.atc-btn').setAttribute('aria-pressed', String(on));
}

// L'aéroport au format de airports.json (même fiche que les autres aéroports).
// Un aéroport ajouté seulement dans airports-atc.json a une fiche plus simple.
function atcAirport(e) {
  return airportList.find((a) => a[0] === e.icao)
    || [e.icao, e.iata || '', e.nom || e.icao, e.ville || '', e.pays || '', e.latitude, e.longitude, null, '', '', '', [], []];
}

// Ouvre la fiche d'un aéroport et y amène la carte
function atcGoTo(a) {
  openAirport(a);
  const ll = L.latLng(a[5], a[6]);
  const far = !map.getBounds().pad(0.5).contains(ll);
  const zoom = far ? Math.max(8, Math.min(map.getZoom(), 11)) : Math.max(8, map.getZoom());
  const target = centerAbovePanel(ll, zoom);
  if (far || zoom !== map.getZoom()) map.flyTo(target, zoom, { duration: 1.2 }); else map.panTo(target);
}

// ---------------------------------------------------------------------
// Bloc « Écouter la radio » de la fiche d'aéroport
// ---------------------------------------------------------------------
const atcLink = (url, label, cls = '') => `<a class="atc-open ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
const atcMhz = (f) => (isNum(f.frequence) ? `${f.frequence.toFixed(3).replace('.', ',')} MHz` : '');
// Une page https ne peut pas lire un flux http : on propose alors le lien
const atcPlayable = (f) => f.type === 'direct' && !(location.protocol === 'https:' && /^http:/i.test(f.url));

function atcHtml(a) {
  const e = atcByIcao.get(a[0]);
  const flux = e ? e.flux : [];
  const antennas = e ? e.ant : [];
  const direct = flux.filter(atcPlayable);
  const pages = flux.filter((f) => !atcPlayable(f));
  let html = `<h3 class="ap-h">Écouter la radio (ATC)</h3><div class="ap-box atc-box">`;
  if (atcFrom) {
    html += `<p class="atc-note"><b>${esc(atcFrom.name)}</b> · ${esc(atcFrom.why)}.<br>${ATC_MESSAGE}</p>
      <button type="button" class="link" id="atc-back">← Revenir au vol ${esc(atcFrom.name)}</button>`;
  }

  // 1. Flux lus directement ici
  if (direct.length) {
    html += direct.map((f) => {
      const on = atcPlayer.url === f.url && ['loading', 'playing'].includes(atcPlayer.state);
      return `<div class="atc-row"><button type="button" class="rp-btn atc-play" data-url="${esc(f.url)}" aria-label="${on ? 'Pause' : 'Écouter'} ${esc(f.nom)}">${on ? ICON_PAUSE : ICON_PLAY}</button>
        <span>${esc(f.nom)}</span><b class="mono">${atcMhz(f)}</b></div>`;
    }).join('');
    if (atcCanSetVolume) {
      html += `<label class="atc-vol"><span>Volume</span><input id="atc-vol" type="range" min="0" max="1" step="0.05" value="${atcPlayer.volume}" aria-label="Volume" /></label>`;
    }
    const cur = direct.find((f) => f.url === atcPlayer.url);
    if (cur && atcPlayer.state === 'loading') html += '<div class="muted" role="status">Connexion au flux…</div>';
    if (cur && atcPlayer.state === 'playing') html += '<div class="ap-ok" role="status">En écoute. Un silence est normal : personne ne parle en continu.</div>';
    if (cur && atcPlayer.state === 'error') {
      html += `<div class="atc-err" role="alert">${esc(atcPlayer.error)}</div>${atcLink(cur.url, `Écouter sur ${esc(atcSite(cur.url))}`)}`;
    }
  }

  // 2. Antennes publiques proches : chaque fréquence ouvre l'antenne, déjà réglée
  for (const s of antennas) {
    html += `<div class="atc-ant"><b>${esc(s.nom)}</b> <small>antenne à ${kmTxt(s.km)}</small>
      ${s.km > ATC_ANT_CLOSE_KM ? '<p class="ap-src">Loin de l\'aéroport : on n\'entend que les avions en vol, pas la tour.</p>' : ''}
      <ul class="atc-freqs">${s.list.map(([nom, mhz]) => {
        const prof = atcProfile(s, mhz)[0];
        return `<li><a href="${esc(atcTune(s, mhz))}" target="_blank" rel="noopener noreferrer"${atcFrameOk(s) ? ` data-ant="${esc(s.url)}" data-mhz="${mhz}" data-nom="${esc(nom)}"` : ''}>
          <span>${esc(nom)}${prof ? `<small>profil « ${esc(prof)} »</small>` : ''}</span><b class="mono">${mhz.toFixed(3).replace('.', ',')} MHz</b>${ICON_PLAY}</a></li>`;
      }).join('')}</ul></div>`;
  }
  if (antennas.length) {
    html += `<div class="atc-help"><b>Comment écouter</b><ol>
        <li>Touche une fréquence : l'antenne s'ouvre ${antennas.some(atcFrameOk) ? 'dans une fenêtre, sans quitter le site' : 'dans un nouvel onglet, car son propriétaire ou ton navigateur n\'autorise pas la fenêtre'}. Touche-la pour activer le son.</li>
        ${antennas.some((s) => s.modele === 'openwebrx') ? '<li>Si elle affiche une autre fréquence, choisis dans son menu le profil indiqué, puis touche de nouveau la fréquence.</li>' : ''}
      </ol></div>
      <div class="ap-src">Antennes de passionnés, gratuites et partagées : changer de profil le change pour tous ceux qui écoutent. De loin, on entend bien les avions, mais souvent mal la tour et le sol. Dans certains pays, cette écoute est réglementée.</div>`;
  }

  // 3. Fréquences et pages externes, regroupées par page
  const byUrl = new Map();
  for (const f of pages) byUrl.set(f.url, (byUrl.get(f.url) || []).concat(f));
  if (!byUrl.size && !direct.length) byUrl.set(atcLiveUrl(a[0]), []);
  const cover = e && e.couverture;
  for (const [url, list] of byUrl) {
    const withFreq = list.filter((f) => isNum(f.frequence));
    const freqs = !withFreq.length || antennas.length ? '' : `<ul class="atc-freqs">${withFreq.map((f) => `<li><span>${esc(f.nom)}</span><b class="mono">${atcMhz(f)}</b></li>`).join('')}</ul>`;
    const live = atcSite(url) === 'LiveATC';
    if (live && cover === 'interdit' && antennas.length) continue;
    if (live && cover === 'interdit') {
      html += `<p>Selon LiveATC, diffuser la radio des avions est interdit dans ce pays : il n'y a pas de flux pour cet aéroport.</p>${atcLink(url, 'Voir la page LiveATC', 'plain')}`;
    } else if (live && antennas.length) {
      html += atcLink(url, cover === 'oui' ? 'Ou écouter sur LiveATC' : 'Ou chercher sur LiveATC', 'plain');
    } else if (live && cover !== 'oui') {
      html += `${atcLink(url, 'Chercher sur LiveATC')}<div class="ap-src">Présence d'un flux non vérifiée pour cet aéroport : la page LiveATC le dira.</div>`;
    } else {
      html += `${atcLink(url, `Écouter sur ${esc(atcSite(url))}`)}<div class="ap-src">S'ouvre dans un nouvel onglet${live ? ' : LiveATC n\'autorise pas la lecture de ses flux sur un autre site' : ''}.</div>`;
    }
    html += freqs;
  }

  // 4. Aucune antenne connue à proximité : les cartes de récepteurs, en secours
  if (!antennas.length && !direct.length && cover !== 'oui') {
    html += `<div class="atc-sdr"><b>Récepteurs radio publics</b>
      <p>Aucune antenne publique connue à moins de ${kmTxt(ATC_ANT_KM)}. Tu peux chercher sur ces cartes :</p>
      ${ATC_SDR_LINKS.map(([t, u]) => atcLink(u, t, 'plain')).join('')}
      <div class="ap-src">Conseil : choisis la bande aviation (118 à 137 MHz), en mode AM, puis entre une fréquence de l'aéroport. Écouter ces fréquences est réglementé dans certains pays : renseigne-toi sur les règles du tien.</div></div>`;
  }
  return `${html}</div>`;
}

// Profil de l'antenne (morceau de bande) qui contient cette fréquence, le plus centré possible
function atcProfile(s, mhz) {
  return s.profils.filter(([, lo, hi]) => mhz >= lo && mhz <= hi)
    .sort((a, b) => Math.abs((a[1] + a[2]) / 2 - mhz) - Math.abs((b[1] + b[2]) / 2 - mhz))[0] || null;
}
// Adresse de l'antenne réglée sur la fréquence : chaque logiciel a sa façon de faire
function atcTune(s, mhz) {
  if (s.modele === 'websdr') return `${s.url}?tune=${Math.round(mhz * 1000)}am`;
  if (s.modele === 'kiwisdr') return `${s.url}?f=${Math.round(mhz * 1000)}am`;
  return `${s.url}#freq=${Math.round(mhz * 1e6)},mod=am`;
}

function atcRender() {
  const box = document.getElementById('ap-atc');
  if (box && selectedAirport) box.innerHTML = atcHtml(selectedAirport);
}

function atcPanelClick(e) {
  const ant = e.target.closest('a[data-ant]');
  if (ant && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    const entry = atcByIcao.get(selectedAirport && selectedAirport[0]);
    const s = entry && entry.ant.find((x) => x.url === ant.dataset.ant);
    if (s) { e.preventDefault(); atcOpenFrame(entry, s, ant.dataset.nom, Number(ant.dataset.mhz)); }
    return;
  }
  const play = e.target.closest('.atc-play');
  if (play) { atcToggle(play.dataset.url); return; }
  if (e.target.closest('#atc-back')) atcBack();
}

// ---------------------------------------------------------------------
// Fenêtre d'écoute : la page de l'antenne, telle quelle, dans un cadre du site.
// Rien n'est relayé ni enregistré. Les antennes qui refusent d'être affichées sur un
// autre site ont "fenetre": false dans atc-antennes.json ; une page https (version en
// ligne) ne peut pas non plus afficher une antenne en http : on ouvre alors un onglet.
// ---------------------------------------------------------------------
const atcFrameOk = (s) => s.fenetre !== false && !(location.protocol === 'https:' && /^http:/i.test(s.url));
let atcWin = null; // { el, frame, base, url }

function atcOpenFrame(entry, s, nom, mhz) {
  atcStop(); // un seul son à la fois
  atcRender();
  const url = atcTune(s, mhz);
  const prof = atcProfile(s, mhz);
  if (!atcWin) {
    const el = document.createElement('section');
    el.id = 'atc-win';
    el.setAttribute('aria-label', 'Écoute de la radio');
    el.innerHTML = `<header><div><b id="atc-win-title"></b><small id="atc-win-sub"></small></div>
      <button type="button" class="close" id="atc-win-min" aria-label="Réduire ou agrandir">${ICON_MIN}</button>
      <button type="button" class="close" id="atc-win-close" aria-label="Arrêter l'écoute">${ICON_CLOSE}</button></header>
      <div class="atc-win-body"><div id="atc-win-help"></div>
      <div class="atc-win-act"><button type="button" class="atc-open" id="atc-win-tune"></button><a class="atc-open plain" id="atc-win-tab" target="_blank" rel="noopener noreferrer">Onglet</a></div></div>`;
    const box = document.createElement('div');
    box.className = 'atc-win-view';
    el.appendChild(box);
    document.body.appendChild(el);
    new ResizeObserver(atcFitFrame).observe(box);
    atcWin = { box, el, frame: null, base: null, url: null };
    $('atc-win-close').addEventListener('click', atcCloseFrame);
    $('atc-win-min').addEventListener('click', () => el.classList.toggle('min'));
    $('atc-win-tune').addEventListener('click', () => atcTuneFrame());
  }
  atcWin.el.classList.remove('min');
  atcWin.url = url;
  $('atc-win-title').textContent = `${entry.ville || entry.nom} · ${nom} · ${mhz.toFixed(3).replace('.', ',')} MHz`;
  $('atc-win-sub').textContent = s.nom;
  // Étapes affichées au-dessus de l'antenne (texte simple, échappé)
  const help = `<ol><li>Clique dans l'antenne pour activer le son.</li>${prof && prof[0]
    ? `<li>Si elle n'affiche pas <b>${mhz.toFixed(3).replace('.', ',')}</b> : dans son menu déroulant, choisis <b>${esc(prof[0])}</b>, puis touche « Régler ».</li>` : ''}
    <li>${/atis/i.test(nom) ? 'Une voix automatique parle sans arrêt : idéal pour vérifier le son.' : 'Un silence est normal. Pour vérifier le son, essaie la ligne ATIS, qui parle sans arrêt.'}</li></ol>`;
  $('atc-win-help').innerHTML = help;
  $('atc-win-tune').textContent = `Régler sur ${mhz.toFixed(3).replace('.', ',')} MHz`;
  $('atc-win-tab').href = url;
  if (atcWin.base === s.url && s.modele === 'openwebrx') { atcTuneFrame(); return; }
  if (atcWin.frame) atcWin.frame.remove();
  const fr = document.createElement('iframe');
  fr.title = `Antenne ${s.nom}`;
  fr.allow = 'autoplay';
  fr.referrerPolicy = 'no-referrer';
  fr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups'); // ne peut pas remplacer notre page
  const late = setTimeout(() => {
    if (atcWin && atcWin.frame === fr) $('atc-win-help').textContent = 'Cette antenne est lente ou hors ligne. Si rien n\'apparaît, essaie une autre antenne ou le bouton « Onglet ».';
  }, ATC_TIMEOUT_MS);
  fr.addEventListener('load', () => {
    clearTimeout(late);
    if (atcWin && atcWin.frame === fr && atcWin.url === url) $('atc-win-help').innerHTML = help;
  });
  fr.src = url;
  atcWin.box.appendChild(fr);
  atcWin.frame = fr;
  atcFitFrame();
  atcWin.base = s.url;
}
// La page d'une antenne est prévue pour un grand écran : dans une petite fenêtre, son menu
// (profils) sortirait du cadre. On l'affiche donc en plus petit, pour tout voir.
function atcFitFrame() {
  if (!atcWin || !atcWin.frame) return;
  const w = atcWin.box.clientWidth, h = atcWin.box.clientHeight;
  if (!w || !h) return; // fenêtre réduite : le son continue
  const k = Math.min(1, Math.max(0.5, h / 860));
  Object.assign(atcWin.frame.style, { width: `${w / k}px`, height: `${h / k}px`, transform: `scale(${k})` });
}
// Même antenne : on change seulement la fréquence, sans recharger ni couper le son
function atcTuneFrame() {
  if (atcWin && atcWin.frame) atcWin.frame.contentWindow.location.replace(atcWin.url);
}
function atcCloseFrame() {
  if (!atcWin) return;
  atcWin.el.remove(); // retirer le cadre coupe le son et la connexion
  atcWin = null;
}

// ---------------------------------------------------------------------
// Lecteur : un seul élément audio, donc un seul flux à la fois
// ---------------------------------------------------------------------
const atcPlayer = {
  audio: null, url: null, state: 'idle', error: '', timer: null,
  volume: Math.min(1, Math.max(0, Number(localStorage.getItem('radar-atcVolume') ?? 0.8) || 0)),
};
// Sur iPhone et iPad, le volume se règle seulement avec les boutons de l'appareil
const atcCanSetVolume = (() => { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; })();

function atcSetVolume(v) {
  atcPlayer.volume = v;
  if (atcPlayer.audio) atcPlayer.audio.volume = v;
  localStorage.setItem('radar-atcVolume', String(v));
}

function atcState(state, error = '') {
  clearTimeout(atcPlayer.timer);
  atcPlayer.state = state;
  atcPlayer.error = error;
  if (state === 'loading') atcPlayer.timer = setTimeout(() => atcFail('Ce flux ne répond pas : il est sans doute hors ligne.'), ATC_TIMEOUT_MS);
  atcRender();
}

// Coupe le son et la connexion (un direct mis en pause reprendrait sinon en retard)
function atcRelease() {
  const a = atcPlayer.audio;
  atcPlayer.audio = null;
  if (a) { a.pause(); a.removeAttribute('src'); a.load(); }
}
function atcFail(msg) { atcRelease(); atcState('error', msg); }
function atcStop() {
  atcRelease();
  clearTimeout(atcPlayer.timer);
  Object.assign(atcPlayer, { url: null, state: 'idle', error: '' });
}

function atcToggle(url) {
  if (atcPlayer.url === url && ['loading', 'playing'].includes(atcPlayer.state)) { atcRelease(); atcState('paused'); return; }
  atcRelease(); // lancer un flux arrête le précédent
  atcCloseFrame();
  if (!navigator.onLine) { atcPlayer.url = url; atcState('error', 'Pas de connexion Internet.'); return; }
  const a = new Audio();
  atcPlayer.audio = a;
  atcPlayer.url = url;
  a.volume = atcPlayer.volume;
  const mine = (fn) => () => { if (atcPlayer.audio === a) fn(); }; // ignore les messages d'un ancien flux
  a.addEventListener('playing', mine(() => atcState('playing')));
  a.addEventListener('waiting', mine(() => atcState('loading')));
  a.addEventListener('ended', mine(() => atcFail('Le flux s\'est arrêté.')));
  a.addEventListener('error', mine(() => atcFail('Flux hors ligne ou bloqué par sa source : il ne peut pas être lu ici.')));
  atcState('loading');
  a.src = url;
  a.play().catch((err) => {
    if (atcPlayer.audio !== a || err.name === 'AbortError') return;
    atcFail(err.name === 'NotAllowedError' ? 'Le navigateur a bloqué le son. Touche encore une fois le bouton de lecture.'
      : 'Flux hors ligne ou bloqué par sa source : il ne peut pas être lu ici.');
  });
}

// ---------------------------------------------------------------------
// Depuis la fiche d'un avion
// ---------------------------------------------------------------------
// Aéroport le plus pertinent : destination ou départ du vol (le plus proche des deux),
// sinon l'aéroport ATC le plus proche. kmBetween utilise la formule de Haversine.
// On évite si possible les pays sans aucun flux.
function atcTargetFor(p) {
  if (!atcList.length) return null;
  const pos = [p.lat, p.lon];
  const at = (e, why) => ({ e, km: kmBetween(pos, [e.latitude, e.longitude]), why });
  const open = (x) => x.e.couverture !== 'interdit' || atcListen(x.e);
  const r = routeCache.get(callsignOf(p.ac));
  const ends = r && !r.error && routeGeo(p, r).plausible
    ? [[r.destination, 'destination'], [r.origin, 'départ']].filter(([x]) => atcByIcao.has(x.icao_code))
      .map(([x, w]) => at(atcByIcao.get(x.icao_code), `${w} habituelle du vol`.replace('départ habituelle', 'départ habituel'))).sort((x, y) => x.km - y.km)
    : [];
  const near = atcList.map((e) => at(e, 'aéroport ATC le plus proche')).sort((x, y) => x.km - y.km);
  return ends.find(open) || (!ends.length ? null : near.find((x) => open(x) && x.km < ATC_NEAR_KM)) || ends[0]
    || near.find((x) => open(x) && x.km < ATC_NEAR_KM) || near[0];
}

function atcPlaneHtml(p) {
  const t = atcTargetFor(p);
  if (!t) return '';
  return `<div class="fp-atc"><button type="button" class="atc-open" id="atc-from-plane">${ICON_HEADSET}<span>Écouter l'ATC · ${esc(t.e.iata || t.e.icao)}</span></button>
    <div class="ap-src">${esc(t.e.ville || t.e.nom)}, ${esc(t.why)} (à ${kmTxt(t.km)}). ${ATC_MESSAGE}</div></div>`;
}

function atcFromPlane() {
  const p = selectedHex && planes.get(selectedHex);
  const t = p && atcTargetFor(p);
  if (!t) return;
  atcFrom = { hex: p.hex, ac: p.ac, at: p.posTime || Date.now(), name: callsignOf(p.ac) || p.ac.r || p.hex.toUpperCase(),
    why: `${t.e.ville || t.e.nom} : ${t.why}` };
  atcGoTo(atcAirport(t.e));
}

function atcBack() {
  const f = atcFrom;
  if (!f) return;
  const p = planes.get(f.hex) || ingest(f.ac, f.at);
  closeAirport();
  if (!p) { showToast('warn', `<b>Le vol ${esc(f.name)} n'est plus reçu.</b>`); return; }
  applyFilters();
  select(p.hex);
  const zoom = map.getZoom();
  const target = centerAbovePanel(L.latLng(p.dispLat, p.dispLon), zoom);
  if (map.getBounds().contains([p.dispLat, p.dispLon])) map.panTo(target); else map.flyTo(target, zoom, { duration: 1.2 });
}

// ---------------------------------------------------------------------
// Recherche d'un aéroport : code OACI ou IATA, nom, ville (avec ou sans accents)
// ---------------------------------------------------------------------
const atcPlain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
let atcIndex = null;
function airportMatches(q) {
  q = atcPlain(q);
  if (q.length < 2) return [];
  const size = airportList.length + atcList.length;
  if (!atcIndex || atcIndex.size !== size) {
    const all = airportList.concat(atcList.filter((e) => !airportList.some((a) => a[0] === e.icao)).map(atcAirport));
    atcIndex = { size, rows: all.map((a) => {
      const e = atcByIcao.get(a[0]);
      return { a, atc: Boolean(e), codes: [a[0], a[1]], text: [e && e.ville, a[3], a[2], e && e.nom].map(atcPlain).filter(Boolean) };
    }) };
  }
  const score = (r) => (r.codes.includes(q) ? 100 : r.text.some((t) => t === q) ? 80 : r.text.some((t) => t.startsWith(q)) ? 60
    : r.codes.some((c) => c && c.startsWith(q)) ? 50 : r.text.some((t) => ` ${t}`.includes(` ${q}`)) ? 40 : 0);
  return atcIndex.rows.map((r) => ({ a: r.a, atc: r.atc, s: score(r) && score(r) + (r.atc ? 5 : 0) })).filter((r) => r.s)
    .sort((x, y) => y.s - x.s || x.a[2].localeCompare(y.a[2])).slice(0, 6);
}
