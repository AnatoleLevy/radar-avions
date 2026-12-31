// =====================================================================
//  Station spatiale internationale (ISS)
//  Le serveur donne l'orbite officielle (celestrak.org, relue toutes les 6 heures) ;
//  la page calcule elle-même où se trouve la station, seconde par seconde.
//  1) ORBITE : le calcul (modèle SGP4 simplifié pour les orbites basses).
//  2) L'affichage : icône, trajectoire, fiche et prochains passages (utilise app.js).
// =====================================================================
const ORBITE = (() => {
  const RAD = Math.PI / 180, TOUR = 2 * Math.PI, JOUR_MS = 86400000;
  const RE = 6378.135, KE = 0.0743669161331734, J2 = 0.001082616, J3 = -0.00000253881, J4 = -0.00000165597; // Terre, modèle WGS72
  const reste = (a, b) => ((a % b) + b) % b;

  // Orbite prête à l'emploi, depuis les éléments publiés (angles en degrés, tours par jour)
  function prepare(o) {
    const e = o.e, inc = o.inc * RAD, n = (o.n * TOUR) / 1440; // radians par minute
    const c = Math.cos(inc), s = Math.sin(inc), c2 = c * c, b2 = 1 - e * e, b = Math.sqrt(b2), k2 = J2 / 2;
    const a1 = (KE / n) ** (2 / 3), x = (1.5 * k2 * (3 * c2 - 1)) / (b * b2);
    const d1 = x / (a1 * a1), a0 = a1 * (1 - d1 * (1 / 3 + d1 * (1 + (134 / 81) * d1))), d0 = x / (a0 * a0);
    const n0 = n / (1 + d0), a = a0 / (1 - d0), p2 = 1 / (a * a * b2 * b2);
    const t1 = 3 * k2 * p2 * n0, t2 = t1 * k2 * p2, t3 = 1.25 * (-3 / 8) * J4 * p2 * p2 * n0;
    return {
      e, inc, c, s, c2, k2, n0, a, epoque: o.epoque, n: o.n,
      m0: o.m * RAD, w0: o.w * RAD, o0: o.node * RAD,
      mp: n0 + 0.5 * t1 * b * (3 * c2 - 1) + 0.0625 * t2 * b * (13 - 78 * c2 + 137 * c2 * c2),
      wp: -0.5 * t1 * (1 - 5 * c2) + 0.0625 * t2 * (7 - 114 * c2 + 395 * c2 * c2) + t3 * (3 - 36 * c2 + 49 * c2 * c2),
      op: -t1 * c + (0.5 * t2 * (4 - 19 * c2) + 2 * t3 * (3 - 7 * c2)) * c,
      frein: ((o.ndot || 0) * TOUR) / (1440 * 1440), // la station descend un peu : elle tourne de plus en plus vite
    };
  }

  // Position dans l'espace (km, axes liés aux étoiles) à l'instant ms
  function espace(q, ms) {
    const t = (ms - q.epoque) / 60000, u0 = q.frein * t * t;
    const a = q.a * (1 - (4 / 3) * ((q.frein * t) / q.n0)), w = q.w0 + q.wp * t, noeud = q.o0 + q.op * t, m = q.m0 + q.mp * t + u0;
    const p = 1 / (a * (1 - q.e * q.e)), h3 = (-0.5 * J3 * q.s) / J2;
    const ax = q.e * Math.cos(w), ay = q.e * Math.sin(w) + p * h3;
    const L = reste(m + w + (p * h3 * ax * (3 + 5 * q.c)) / (2 * (1 + q.c)), TOUR);
    let E = L;
    for (let i = 0; i < 8; i++) {
      const f = (L - ay * Math.cos(E) + ax * Math.sin(E) - E) / (1 - Math.cos(E) * ax - Math.sin(E) * ay);
      E += f;
      if (Math.abs(f) < 1e-11) break;
    }
    const sE = Math.sin(E), cE = Math.cos(E), eC = ax * cE + ay * sE, eS = ax * sE - ay * cE;
    const l2 = ax * ax + ay * ay, pl = a * (1 - l2), r = a * (1 - eC), bl = Math.sqrt(1 - l2), g = eS / (1 + bl);
    const u = Math.atan2((a / r) * (sE - ay - ax * g), (a / r) * (cE - ax + ay * g)), s2 = Math.sin(2 * u), k = Math.cos(2 * u);
    const t1 = q.k2 / pl, t2 = t1 / pl;
    const rk = r * (1 - 1.5 * t2 * bl * (3 * q.c2 - 1)) + 0.5 * t1 * (1 - q.c2) * k;
    const uk = u - 0.25 * t2 * (7 * q.c2 - 1) * s2, ok = noeud + 1.5 * t2 * q.c * s2, ik = q.inc + 1.5 * t2 * q.c * q.s * k;
    const su = Math.sin(uk), cu = Math.cos(uk), so = Math.sin(ok), co = Math.cos(ok), ci = Math.cos(ik);
    return [RE * rk * (co * cu - so * su * ci), RE * rk * (so * cu + co * su * ci), RE * rk * su * Math.sin(ik)];
  }

  // Rotation de la Terre à l'instant ms (radians)
  function terre(ms) {
    const d = ms / JOUR_MS + 2440587.5 - 2451545;
    return reste((280.46061837 + 360.98564736629 * d) * RAD, TOUR);
  }
  // Direction du Soleil (vecteur unité, mêmes axes)
  function soleil(ms) {
    const d = ms / JOUR_MS + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * RAD;
    const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, i = (23.439 - 0.00000036 * d) * RAD;
    return [Math.cos(l), Math.cos(i) * Math.sin(l), Math.sin(i) * Math.sin(l)];
  }
  // Lieu où le Soleil est au zénith (degrés)
  function zenith(ms) {
    const s = soleil(ms);
    return { lat: Math.asin(s[2]) / RAD, lon: reste((Math.atan2(s[1], s[0]) - terre(ms)) / RAD + 180, 360) - 180 };
  }
  const point = (v, w) => v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
  // La station est-elle éclairée, ou dans l'ombre de la Terre ?
  function eclairee(v, ms) {
    const d = point(v, soleil(ms));
    return d > 0 || point(v, v) - d * d > 6371 * 6371;
  }

  // Point survolé, altitude (km), vitesse (km/h) et éclairage à l'instant ms
  function position(q, ms) {
    const v = espace(q, ms), w = espace(q, ms + 500), A = 6378.137, F = 1 / 298.257223563, e2 = F * (2 - F);
    const r = Math.hypot(v[0], v[1]);
    let lat = Math.atan2(v[2], r), N = A;
    for (let i = 0; i < 5; i++) { N = A / Math.sqrt(1 - e2 * Math.sin(lat) ** 2); lat = Math.atan2(v[2] + N * e2 * Math.sin(lat), r); }
    const lon = reste((Math.atan2(v[1], v[0]) - terre(ms)) / RAD + 180, 360) - 180;
    return { lat: lat / RAD, lon, alt: r / Math.cos(lat) - N, vitesse: Math.hypot(w[0] - v[0], w[1] - v[1], w[2] - v[2]) * 7200, soleil: eclairee(v, ms) };
  }

  // Vue depuis un lieu : hauteur au-dessus de l'horizon et direction (degrés), et hauteur du Soleil
  function lieu(lat, lon) {
    const la = lat * RAD, A = 6378.137, e2 = 0.00669437999, N = A / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
    return (q, ms) => {
      const o = lon * RAD + terre(ms), haut = [Math.cos(la) * Math.cos(o), Math.cos(la) * Math.sin(o), Math.sin(la)];
      const est = [-Math.sin(o), Math.cos(o), 0], nord = [-Math.sin(la) * Math.cos(o), -Math.sin(la) * Math.sin(o), Math.cos(la)];
      const v = espace(q, ms), d = [v[0] - N * haut[0], v[1] - N * haut[1], v[2] - N * (1 - e2) * haut[2]];
      return {
        hauteur: Math.asin(point(d, haut) / Math.hypot(...d)) / RAD,
        cap: reste(Math.atan2(point(d, est), point(d, nord)) / RAD, 360),
        soleil: Math.asin(point(soleil(ms), haut)) / RAD,
        eclairee: eclairee(v, ms),
      };
    };
  }

  // Prochains passages visibles à l'œil nu : station éclairée, ciel sombre, à plus de 10° de hauteur
  function passages(q, lat, lon, debut, jours = 5, max = 5) {
    const vue = lieu(lat, lon), out = [], fin = debut + jours * JOUR_MS;
    let p = null;
    for (let t = debut; t < fin && out.length < max; ) {
      const x = vue(q, t);
      if (x.hauteur > 10 && x.eclairee && x.soleil < -6) {
        if (!p) p = { debut: t, capDebut: x.cap, max: -90 };
        if (x.hauteur > p.max) Object.assign(p, { max: x.hauteur, sommet: t, capMax: x.cap });
        p.fin = t; p.capFin = x.cap;
      } else if (p) { if (p.fin - p.debut >= 60000) out.push(p); p = null; }
      t += x.hauteur > -5 ? 10000 : 60000; // pas à pas quand elle approche de l'horizon
    }
    return out;
  }

  // Éléments publiés : « csv » de celestrak.org, ou les deux lignes classiques (TLE)
  function lisCsv(txt) {
    const [cles, vals] = String(txt).trim().split(/\r?\n/).map((l) => l.split(','));
    const v = Object.fromEntries((cles || []).map((k, i) => [k.trim(), (vals || [])[i]])), x = (k) => Number(v[k]);
    return valide({ epoque: Date.parse(`${v.EPOCH}Z`), n: x('MEAN_MOTION'), e: x('ECCENTRICITY'), inc: x('INCLINATION'), node: x('RA_OF_ASC_NODE'),
      w: x('ARG_OF_PERICENTER'), m: x('MEAN_ANOMALY'), ndot: x('MEAN_MOTION_DOT') });
  }
  function lisTle(l1, l2) {
    const an = Number(l1.slice(18, 20)), x = (a, b) => Number(l2.slice(a, b));
    return valide({ epoque: Date.UTC(an < 57 ? 2000 + an : 1900 + an, 0, 1) + (Number(l1.slice(20, 32)) - 1) * JOUR_MS, n: x(52, 63), e: Number(`0.${l2.slice(26, 33)}`),
      inc: x(8, 16), node: x(17, 25), w: x(34, 42), m: x(43, 51), ndot: Number(l1.slice(33, 43).replace(/\s/g, '')) });
  }
  // Une orbite de station : tous les nombres présents, et des valeurs plausibles. Sinon, rien.
  function valide(o) {
    return Object.values(o).every(Number.isFinite) && o.n > 14.5 && o.n < 16.5 && o.e >= 0 && o.e < 0.05 && Math.abs(o.inc - 51.6) < 1 ? o : null;
  }

  return { prepare, position, passages, lieu, zenith, lisCsv, lisTle, valide };
})();
if (typeof module === 'object' && module.exports) module.exports = ORBITE;

// =====================================================================
//  Affichage (dans la page seulement ; utilise les fonctions de app.js)
// =====================================================================
const ISS_NOM = 'Station spatiale internationale';
const ISS_PHOTO = 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/59/The_station_pictured_from_the_SpaceX_Crew_Dragon_5.jpg/960px-The_station_pictured_from_the_SpaceX_Crew_Dragon_5.jpg';
const ISS_PHOTO_LIEN = 'https://commons.wikimedia.org/wiki/File:The_station_pictured_from_the_SpaceX_Crew_Dragon_5.jpg';
// La station vue de dessus : la poutre, les huit grands panneaux solaires, les radiateurs et les modules
const ISS_SVG = (() => {
  const panneau = (x, y) => `<path d="M${x} ${y}h7v15h-7zM${x + 3.5} ${y}v15M${x} ${y + 5}h7M${x} ${y + 10}h7"/>`;
  const ailes = [1, 11, 46, 56].map((x) => panneau(x, 2) + panneau(x, 25)).join('');
  return `<svg viewBox="0 0 64 42" aria-hidden="true"><g class="i-ombre">${ailes}<path d="M2 19h60v4H2zM28 7h8v28h-8zM22 25h4v9h-4zM38 25h4v9h-4z"/></g>
    <g class="i-ailes">${ailes}</g><path class="i-corps" d="M2 19.5h60v3H2zM22 25h4v9h-4zM38 25h4v9h-4zM29 8.5q0-2 3-2t3 2V33q0 2-3 2t-3-2zM25 28h14v3H25z"/></svg>`;
})();

const iss = { orbite: null, source: '', luAt: 0, decalage: 0, essai: 0, ouvert: false, marqueur: null, lignes: null, tracerAt: 0, depuis: null, passages: null, suivi: false, panAt: 0 };
const issHeure = () => Date.now() + iss.decalage; // heure du serveur, si l'horloge de l'appareil est décalée
const issMaintenant = () => ORBITE.position(iss.orbite, issHeure());

async function issCharge() {
  if (iss.orbite && Date.now() - iss.luAt < 6 * 3600000) return;
  if (Date.now() - iss.essai < 60000) return;
  iss.essai = Date.now();
  let o = null;
  try {
    const d = await (await fetch(`${API}/api/iss`, { cache: 'no-store' })).json();
    if (d.ok && ORBITE.valide(d.orbite)) { o = d.orbite; iss.source = d.source; iss.decalage = Math.abs(d.now - Date.now()) > 2000 ? d.now - Date.now() : 0; }
  } catch { /* serveur plus ancien ou occupé : lecture directe, juste en dessous */ }
  if (!o) {
    try {
      const d = await (await fetch('https://api.wheretheiss.at/v1/satellites/25544/tles')).json();
      o = ORBITE.lisTle(d.line1, d.line2);
      iss.source = 'wheretheiss.at';
    } catch { /* on réessaiera dans une minute */ }
  }
  if (!o) return;
  iss.orbite = ORBITE.prepare(o);
  iss.luAt = Date.now();
  iss.passages = null;
  issBouge();
}

// Longitude la plus proche du centre de la carte (la carte se répète de gauche à droite)
const issLon = (lon) => lon + 360 * Math.round((map.getCenter().lng - lon) / 360);

function issBouge() {
  if (!iss.orbite || document.hidden) return;
  const visible = (settings.iss || iss.ouvert) && !replay.active && !following && !carnetOn();
  if (!visible) { if (iss.marqueur) { iss.marqueur.remove(); iss.marqueur = null; } if (iss.lignes) { iss.lignes.remove(); iss.lignes = null; } return; }
  const x = issMaintenant(), ll = [x.lat, issLon(x.lon)], globe = globeOn(); // sur le globe, globe.js la dessine à sa vraie altitude
  if (globe) { iss.marqueur?.remove(); iss.lignes?.remove(); iss.marqueur = iss.lignes = null; }
  else if (!iss.marqueur) {
    iss.marqueur = L.marker(ll, {
      icon: L.divIcon({ className: 'iss-icon', html: `${ISS_SVG}<b>ISS</b>`, iconSize: [52, 34], iconAnchor: [26, 17] }),
      zIndexOffset: 5000, title: ISS_NOM, alt: ISS_NOM, keyboard: false,
    }).addTo(map);
    iss.marqueur.on('click', () => issOuvre(false));
  } else iss.marqueur.setLatLng(ll);
  iss.marqueur?.getElement()?.classList.toggle('choisie', iss.ouvert);
  if (!iss.ouvert) { if (iss.lignes) { iss.lignes.remove(); iss.lignes = null; } return; }
  if (!globe && (!iss.lignes || Date.now() - iss.tracerAt > 5000)) issTrace(ll);
  if (Date.now() - (iss.ficheAt || 0) > 1000) issFicheVivante(x);
  const c = map.getCenter();
  // Passée de l'autre côté de la ligne de changement de date : la carte revient sur le monde principal, où sont les avions
  if (Math.abs(c.lng) > 180 && Date.now() > iss.panAt) map.setView(c.wrap(), map.getZoom(), { animate: false });
  else if (iss.suivi && !mapZooming && Date.now() > iss.panAt) {
    iss.panAt = Date.now() + 1000;
    const y = ORBITE.position(iss.orbite, issHeure() + 1000); // où elle sera à la fin du mouvement
    map.panTo(centerAbovePanel(L.latLng(y.lat, issLon(y.lon)), map.getZoom()), { animate: true, duration: 1, easeLinearity: 1, noMoveStart: true });
  }
}

// Trajectoire au sol : la demi-heure passée en trait plein, le tour à venir en pointillés
function issTrace(ll) {
  iss.tracerAt = Date.now();
  if (iss.lignes) iss.lignes.remove();
  const t0 = issHeure();
  const trace = (de, a) => {
    const out = [ll];
    for (let s = de; Math.abs(s) <= Math.abs(a); s += Math.sign(a) * 30) {
      const p = ORBITE.position(iss.orbite, t0 + s * 1000), avant = out[out.length - 1][1];
      out.push([p.lat, p.lon + 360 * Math.round((avant - p.lon) / 360)]); // pas de saut à la ligne de changement de date
    }
    return out;
  };
  const color = effectiveTheme() === 'light' ? '#0b6fae' : '#7fd4ff', base = { color, interactive: false, lineCap: 'round' };
  iss.lignes = L.layerGroup([
    L.polyline(trace(-30, -1800), { ...base, weight: 3, opacity: 0.8 }),
    L.polyline(trace(30, 5580), { ...base, weight: 2, opacity: 0.75, dashArray: '4 7' }),
  ]).addTo(map);
}

// Grand aéroport le plus proche : [distance en km, aéroport]
function issVille(lat, lon) {
  let m = Infinity, a = null;
  for (const x of airportList) { const d = kmBetween([lat, lon], [x[5], x[6]]); if (d < m) { m = d; a = x; } }
  return a ? [m, a] : null;
}
const issVilleNom = (a) => (a[3] || a[2]).split(' (')[0];

function issOuvre(vole = true) {
  if (!iss.orbite) {
    issCharge().then(() => { if (iss.orbite) issOuvre(vole); else noteToast('warn', '<b>La station spatiale ne répond pas.</b>', 'Son orbite n\'a pas pu être lue. Réessaie dans une minute.'); });
    return;
  }
  toggleFeatured(false);
  toggleSettings(false);
  els.results.hidden = true;
  if (!iss.ouvert) { // passages calculés depuis l'endroit que l'on regardait, s'il y a une ville tout près
    const c = map.getCenter().wrap(), v = map.getZoom() >= 6 && issVille(c.lat, c.lng);
    if (!iss.depuis || !iss.depuis.moi) {
      const [la, lo] = v && v[0] < 150 ? [c.lat, c.lng] : [Number(CFG.startLat) || 48.85, Number(CFG.startLon) || 2.35];
      iss.depuis = { lat: la, lon: lo };
      iss.passages = null;
    }
  }
  atcStop();
  if (selectedHex) deselect();
  if (selectedAirport) closeAirport();
  window.CARNET?.ferme(true);
  iss.ouvert = true;
  els.panel.hidden = false;
  els.panel.scrollTop = 0;
  document.body.classList.add('panel-open');
  issFiche();
  iss.ficheAt = 0;
  issBouge();
  if (vole) issSuit(true);
}
// Suivre : la carte va jusqu'à la station, puis la garde au milieu
function issSuit(on) {
  iss.suivi = on;
  const b = $('iss-suivi');
  if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Arrêter le suivi' : 'Suivre la station'; }
  if (!on) return;
  const x = ORBITE.position(iss.orbite, issHeure() + 1300), z = map.getZoom();
  const zoom = globeOn() ? Math.min(z, 3) : z >= 3 && z <= 7 ? z : Math.max(map.getMinZoom(), 3.5); // globe : d'assez loin pour voir son orbite
  iss.panAt = Date.now() + 1500;
  map.flyTo(centerAbovePanel(L.latLng(x.lat, issLon(x.lon)), zoom), zoom, { duration: 1.2 });
}
// garde : une autre fiche va prendre la place, le panneau reste ouvert
function issFerme(garde = false) {
  if (!iss.ouvert) return;
  iss.ouvert = false;
  iss.suivi = false;
  issBouge();
  if (garde) return;
  els.panel.hidden = true;
  document.body.classList.remove('panel-open');
}

function issFiche() {
  els.panelStatic.innerHTML = `
    <div class="fp-head">
      <div class="fp-id">
        <div class="fp-callsign">ISS</div>
        <div class="fp-airline"><span>${ISS_NOM}</span></div>
        <div class="fp-tags"><span class="tag accent">En orbite</span><span class="tag" id="iss-lumiere"></span></div>
      </div>
      <button class="close" id="iss-close" type="button" aria-label="Fermer la fiche">${ICON_CLOSE}</button>
    </div>
    <div class="fp-actions"><button class="follow" id="iss-suivi" type="button" aria-pressed="false" title="Garder la station au milieu de la carte">${ICON_LOCATE}<span>Suivre la station</span></button></div>
    <figure class="fp-photo"><img src="${ISS_PHOTO}" alt="La Station spatiale internationale photographiée depuis un vaisseau Crew Dragon">
      <figcaption>© NASA (domaine public) · <a href="${ISS_PHOTO_LIEN}" target="_blank" rel="noopener">Wikimedia Commons</a></figcaption></figure>`;
  const img = els.panelStatic.querySelector('.fp-photo img');
  if (img.complete) img.classList.add('loaded'); else img.addEventListener('load', () => img.classList.add('loaded'));
  $('iss-close').addEventListener('click', () => issFerme());
  $('iss-suivi').addEventListener('click', () => issSuit(!iss.suivi));
  els.panelLive.innerHTML = `
    <div class="fp-grid" id="iss-tuiles"></div>
    <h3 class="ap-h">La voir passer</h3><div class="ap-box" id="iss-passages"></div>
    <h3 class="ap-h">Présentation</h3><div class="ap-box">
      <p>La station est en orbite depuis 1998, et des astronautes y vivent sans interruption depuis novembre 2000. Elle fait le tour de la Terre en une heure et demie environ : plus de 15 fois par jour.</p>
      <div class="ap-links"><a href="https://fr.wikipedia.org/wiki/Station_spatiale_internationale" target="_blank" rel="noopener">Wikipédia ↗</a><a href="https://www.nasa.gov/spot-the-station/" target="_blank" rel="noopener">NASA : la voir passer (en anglais) ↗</a></div></div>
    <div class="fp-foot">Position calculée par le site d'après l'orbite publiée par ${esc(iss.source)} (${new Date(iss.orbite.epoque).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })})</div>`;
  issPassages();
}

function issFicheVivante(x) {
  iss.ficheAt = Date.now();
  const box = $('iss-tuiles'), v = issVille(x.lat, x.lon);
  if (!box) return;
  box.innerHTML = `${tile('Altitude', metric() ? [`${nf0.format(x.alt)} km`, `${nf0.format(x.alt / 1.852)} NM`] : [`${nf0.format(x.alt / 1.852)} NM`, `${nf0.format(x.alt)} km`])}
    ${tile('Vitesse', vSpeed(x.vitesse / 1.852))}
    ${tile('Un tour de Terre', [`${nf0.format(1440 / iss.orbite.n)} min`, `${nf1.format(iss.orbite.n)} tours par jour`])}
    ${tile('Au plus près de', v ? [esc(issVilleNom(v[1])), `${esc(countryName(v[1][4]))} · ${kmTxt(v[0])}`] : ['—', ''])}`;
  $('iss-lumiere').textContent = x.soleil ? 'Au soleil' : 'Dans l\'ombre de la Terre';
}

// Prochains passages visibles à l'œil nu depuis un lieu
const ISS_DIR = ['au nord', 'au nord-est', 'à l\'est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l\'ouest', 'au nord-ouest'];
const issDir = (c) => ISS_DIR[Math.round(c / 45) % 8];
function issPassages() {
  const box = $('iss-passages');
  if (!box || !iss.depuis) return;
  const { lat, lon, moi } = iss.depuis;
  if (!iss.passages) iss.passages = ORBITE.passages(iss.orbite, lat, lon, issHeure());
  const v = issVille(lat, lon);
  const ou = moi ? 'ta position' : v && v[0] < 150 ? `la région de ${esc(issVilleNom(v[1]))}` : 'le centre de ta carte';
  const quand = (t) => new Date(t).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const liste = iss.passages.map((p) => `<li><b>${quand(p.debut)} à ${hhmm(p.debut)}</b><span>${Math.max(1, Math.round((p.fin - p.debut) / 60000))} min · apparaît ${issDir(p.capDebut)}, ${p.max > 60 ? 'passe très haut' : p.max > 30 ? 'passe assez haut' : 'reste bas'} (${Math.round(p.max)}°) ${issDir(p.capMax)}, disparaît ${issDir(p.capFin)}</span></li>`).join('');
  box.innerHTML = `<p>À l'œil nu, c'est un point très brillant qui traverse le ciel en silence, sans clignoter. Passages visibles depuis <b>${ou}</b> dans les 5 prochains jours, si le ciel est dégagé :</p>
    ${liste ? `<ul class="iss-liste">${liste}</ul>` : '<p><b>Aucun passage visible.</b> Elle passe en plein jour, ou dans l\'ombre de la Terre.</p>'}
    <button type="button" class="iss-moi" id="iss-moi">${ICON_LOCATE}<span>${moi ? 'Actualiser ma position' : 'Calculer depuis ma position'}</span></button>
    <p class="ap-src">Calcul fait dans ton navigateur : ta position n'est envoyée nulle part. Heures de ton appareil, à une minute près environ.</p>`;
  $('iss-moi').addEventListener('click', issMoi);
}
function issMoi() {
  if (!('geolocation' in navigator) || !window.isSecureContext) return noteToast('warn', '<b>Localisation indisponible ici.</b>', 'Elle demande une adresse http://localhost ou https://.');
  $('iss-moi').classList.add('busy');
  navigator.geolocation.getCurrentPosition((pos) => {
    iss.depuis = { lat: pos.coords.latitude, lon: pos.coords.longitude, moi: true };
    iss.passages = null;
    issPassages();
  }, (err) => {
    $('iss-moi')?.classList.remove('busy');
    noteToast('warn', `<b>${err.code === 1 ? 'Accès à la position refusé.' : 'Position introuvable pour le moment.'}</b>`, 'Autre solution : ferme cette fiche, centre la carte sur ta ville, puis rouvre la station.');
  }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
}

// Ligne dans « À la une », et résultat de recherche
function issLigne() {
  if (!iss.orbite) return '';
  const x = issMaintenant(), v = issVille(x.lat, x.lon);
  return `<button type="button" class="feat iss-feat" data-iss="1"><span class="iss-mini">${ISS_SVG}</span><span class="feat-main">
    <span class="feat-top"><b>ISS</b><small>${ISS_NOM}</small></span>
    <span class="feat-where">${v ? `à ${kmTxt(v[0])} de ${esc(issVilleNom(v[1]))}, ${esc(countryName(v[1][4]))} · ` : ''}${nf0.format(x.vitesse)} km/h</span></span></button>`;
}
function issRecherche(q) {
  const t = q.trim().toLowerCase();
  if (t.length < 3 || !['iss', 'station spatiale', 'spatiale', 'space station', 'nasa'].some((m) => m.startsWith(t))) return '';
  return `<button type="button" data-iss="1"><span class="r-cs">ISS</span><span class="r-alt">en orbite</span><span class="r-sub">${ISS_NOM}</span></button>`;
}

function issDemarre() {
  const box = document.getElementById('f-iss');
  box.checked = settings.iss;
  box.addEventListener('change', () => { settings.iss = box.checked; localStorage.setItem('radar-iss', box.checked ? '1' : '0'); issBouge(); });
  setTimeout(issCharge, 1500); // après le premier chargement des avions
  setInterval(issCharge, 60000); // ne redemande l'orbite que toutes les 6 heures
  setInterval(issBouge, 250);
  map.on('moveend', () => { if (!iss.suivi) issBouge(); });
  map.on('dragstart', () => { if (iss.suivi) issSuit(false); }); // on reprend la main
}
