// =====================================================================
//  Mon carnet de vols : les vols que l'on a pris soi-même.
//  Tout est gardé dans le navigateur (localStorage, clé « radar-carnet »), rien n'est envoyé.
//  Chargé au premier clic (ouvreCarnet dans app.js). Utilise la carte, le panneau et les petites
//  fonctions de app.js ; le globe (globe.js) lui demande les trajets à dessiner.
//
//  Un vol : { id, de, a, an, mois, jour, no, cie, iata, avion, immat, note }
//  de et a : [code, ville, pays, latitude, longitude] ; an, mois et jour valent 0 si on ne sait plus.
// =====================================================================
'use strict';

window.CARNET = (function () {
  const CLE = 'radar-carnet', MAX = 3000, TOUR_TERRE = 40075, RAD = Math.PI / 180;
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const NASA = 'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=VIIRS_Black_Marble&STYLES=&SRS=EPSG:3857&FORMAT=image/jpeg';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICONES = {
    plus: svg('<path d="M12 6v12M6 12h12"/>'), crayon: svg('<path d="M5 19l1-4L16 5l3 3L9 18z"/>'), bas: svg('<path d="M6 9.5l6 6 6-6"/>'),
    image: svg('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4.5 16l4.5-4.5 4 4 2.5-2.5 4 4"/><circle cx="15" cy="9.5" r="1.2"/>'),
    echange: svg('<path d="M7 7h11M15 4l3 3-3 3M17 17H6M9 14l-3 3 3 3"/>'), sauve: svg('<path d="M12 4v10M8 10.5l4 4 4-4M5 19h14"/>'), reprend: svg('<path d="M12 15V5M8 8.5l4-4 4 4M5 19h14"/>'),
  };

  let ouvert = false, ecran = 'liste';
  let choisi = null;      // identifiant du vol montré sur la carte
  let ajoute = null;      // dernier vol ajouté : on propose le retour
  let avant = null;       // vue de la carte avant l'ouverture
  let fiche = null;       // vol en cours de saisie
  let photo = null;       // image à partager : { url, fichier }
  let aeroports = null, chargement = null;
  const calque = L.layerGroup();

  // =====================================================================
  // Mémoire
  // =====================================================================
  const texte = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const entier = (v, a, b) => (Number.isInteger(v) && v >= a && v <= b ? v : 0);
  const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function lieuPropre(x) {
    if (!Array.isArray(x)) return null;
    const [code, ville, pays, lat, lon] = x;
    if (!/^[A-Z0-9]{3,4}$/.test(code) || !/^[A-Z]{2}$/.test(pays)) return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return [code, texte(ville, 60) || code, pays, lat, lon];
  }
  // Un vol relu (mémoire ou fichier de sauvegarde) : seuls les champs connus et plausibles sont gardés
  function volPropre(v) {
    const de = lieuPropre(v?.de), a = lieuPropre(v?.a);
    if (!de || !a || de[0] === a[0]) return null;
    const an = entier(v.an, 1919, new Date().getFullYear()), mois = an && entier(v.mois, 1, 12);
    return {
      id: /^[a-z0-9]{6,24}$/.test(v.id || '') ? v.id : nouvelId(), de, a, an, mois, jour: mois && entier(v.jour, 1, new Date(an, mois, 0).getDate()),
      no: texte(v.no, 10).toUpperCase().replace(/[^A-Z0-9]/g, ''), cie: texte(v.cie, 60), iata: /^[A-Z0-9]{2}$/.test(v.iata) ? v.iata : '',
      avion: texte(v.avion, 60), immat: texte(v.immat, 12).toUpperCase(), note: texte(v.note, 200),
    };
  }
  let vols = [], aSauver = 0;
  function lis() {
    const brut = localStorage.getItem(CLE);
    if (!brut) { vols = []; aSauver = 0; return; }
    try {
      const d = JSON.parse(brut);
      vols = d.vols.map(volPropre).filter(Boolean).slice(0, MAX);
      aSauver = entier(d.aSauver, 0, 1e6);
    } catch { // illisible : on repart de zéro, mais l'ancien contenu reste de côté
      try { localStorage.setItem(`${CLE}-illisible`, brut); } catch { /* mémoire pleine */ }
      vols = []; aSauver = 0;
    }
  }
  function garde() {
    try { localStorage.setItem(CLE, JSON.stringify({ v: 1, aSauver, vols })); return true; } catch {
      noteToast('warn', '<b>Le carnet n\'a pas pu être enregistré.</b>', 'La mémoire de ce navigateur est pleine ou bloquée (navigation privée, par exemple).', 12000);
      return false;
    }
  }
  try { lis(); } catch { /* mémoire du navigateur interdite : le carnet marche jusqu'à la fermeture de la page */ }
  // Carnet modifié dans un autre onglet
  addEventListener('storage', (e) => { if (e.key === CLE) { lis(); if (ouvert && ecran === 'liste') { affiche(); dessine(); } } });

  // =====================================================================
  // Aéroports : tous ceux qui ont un code à trois lettres (aeroports-carnet.json)
  // =====================================================================
  function charge() {
    chargement ||= fetch('aeroports-carnet.json').then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((d) => {
      aeroports = d.aeroports.map((x) => ({ x, code: x[0], seule: atcPlain(x[1].split(' (')[0]), ville: atcPlain(x[1]), nom: atcPlain(x[2]), pays: atcPlain(countryName(x[3])).replace(/ /g, ''), autres: atcPlain(x[7]) }));
    }).catch((e) => { chargement = null; throw e; });
    return chargement;
  }
  const lieuDe = (x) => [x[0], x[1], x[3], x[4], x[5]];
  function cherche(q) {
    q = atcPlain(q);
    if (q.length < 2 || !aeroports) return [];
    const mot = (t) => ` ${t}`.includes(` ${q}`);
    const note = (r) => (r.code === q ? 100 : r.seule === q ? 85 : r.ville.startsWith(q) ? 70 : mot(r.autres) ? 60 : mot(r.ville) ? 55 : mot(r.nom) ? 45
      : r.code.startsWith(q) ? 30 : r.pays.startsWith(q.replace(/ /g, '')) ? 20 : 0);
    return aeroports.map((r) => ({ r, s: note(r) && note(r) + r.x[6] * 3 })).filter((e) => e.s)
      .sort((a, b) => b.s - a.s || a.r.ville.localeCompare(b.r.ville)).slice(0, 7).map((e) => e.r.x);
  }
  // Aéroport donné par adsbdb.com : le nôtre s'il est dans la liste (ville en français), sinon le sien
  function lieuAdsb(o) {
    const code = o?.iata_code || o?.icao_code, r = aeroports?.find((e) => e.code === code);
    return r ? lieuDe(r.x) : lieuPropre([code, o?.municipality || o?.name, o?.country_iso_name, o?.latitude, o?.longitude]);
  }

  // =====================================================================
  // Totaux
  // =====================================================================
  const kmVol = (v) => kmBetween([v.de[3], v.de[4]], [v.a[3], v.a[4]]);
  const heures = (km) => km / 830 + 0.5; // vitesse de croisière courante, plus la montée et la descente
  const villeDe = (l) => l[1].split(' (')[0];
  const dateDe = (v) => (v.an ? [v.jour ? (v.jour === 1 ? '1er' : v.jour) : '', v.mois ? MOIS[v.mois - 1] : '', v.an].filter(Boolean).join(' ') : 'date oubliée');
  const ordre = (v) => v.an * 10000 + v.mois * 100 + v.jour;
  // Un territoire compte avec son pays : La Réunion avec la France, Porto Rico avec les États-Unis…
  const ETAT = Object.fromEntries(Object.entries({ FR: 'RE GP MQ GF YT PF NC PM WF BL MF', US: 'PR VI GU MP AS', GB: 'GI JE GG IM BM KY TC VG AI MS FK SH', NL: 'AW CW SX BQ', DK: 'GL FO', NO: 'SJ', FI: 'AX', AU: 'CX CC NF', NZ: 'CK NU' })
    .flatMap(([k, v]) => v.split(' ').map((x) => [x, k])));
  const pluriel = (n, mot) => `${nf0.format(n)} ${mot}${n > 1 && !/s$/.test(mot) ? 's' : ''}`;
  function bilan() {
    const b = { n: vols.length, km: 0, h: 0, ports: new Map(), pays: new Set(), cies: new Map(), avions: new Map(), long: null, an: 0 };
    const plus = (m, k) => { if (k) m.set(k, (m.get(k) || 0) + 1); };
    for (const v of vols) {
      const km = kmVol(v);
      b.km += km; b.h += heures(km);
      if (!b.long || km > b.long.km) b.long = { v, km };
      if (v.an && (!b.an || v.an < b.an)) b.an = v.an;
      for (const l of [v.de, v.a]) { const e = b.ports.get(l[0]); if (e) e.n++; else b.ports.set(l[0], { l, n: 1 }); b.pays.add(ETAT[l[2]] || l[2]); }
      plus(b.cies, v.cie); plus(b.avions, v.avion);
    }
    return b;
  }
  const premier = (m) => [...m].sort((x, y) => y[1] - x[1])[0];

  // =====================================================================
  // Trajets sur la carte à plat et sur le globe
  // =====================================================================
  // Un trajet par paire d'aéroports, dans les deux sens. Les longitudes se suivent sans saut,
  // et la coupure tombe dans le plus grand espace vide (utile pour l'océan Pacifique).
  function traces() {
    if (!ouvert) return null;
    const lignes = new Map(), ports = new Map();
    for (const v of vols) {
      const [x, y] = v.de[0] < v.a[0] ? [v.de, v.a] : [v.a, v.de], k = `${x[0]}-${y[0]}`;
      if (!lignes.has(k)) lignes.set(k, { x, y, n: 0, choisi: false });
      const l = lignes.get(k);
      l.n++;
      if (v.id === choisi) l.choisi = true;
      for (const p of [x, y]) ports.set(p[0], { l: p, n: (ports.get(p[0])?.n || 0) + 1 });
    }
    const lons = [...ports.values()].map((p) => p.l[4]).sort((a, b) => a - b);
    let trou = -1, centre = 0;
    lons.forEach((l, i) => { const s = i + 1 < lons.length ? lons[i + 1] : lons[0] + 360; if (s - l > trou) { trou = s - l; centre = (l + s) / 2 + 180; } });
    const pres = (lon, ref) => lon + 360 * Math.round((ref - lon) / 360);
    for (const l of lignes.values()) {
      let ref = pres(l.x[4], centre);
      l.pts = greatCircle([l.x[3], l.x[4]], [l.y[3], l.y[4]], 72).map(([la, lo]) => { ref = pres(lo, ref); return [la, ref]; });
      l.km = kmBetween([l.x[3], l.x[4]], [l.y[3], l.y[4]]);
    }
    return { lignes: [...lignes.values()], ports: [...ports.values()].map((p) => ({ ...p, lat: p.l[3], lon: pres(p.l[4], centre) })).sort((a, b) => b.n - a.n) };
  }

  const nomVue = () => (globeOn() ? 'Voir sur la carte à plat' : 'Voir sur le globe 3D');
  function dessine() {
    calque.clearLayers();
    window.GLOBE?.carnet();
    const b = $('cv-globe')?.querySelector('span');
    if (b) b.textContent = nomVue();
    if (!ouvert || globeOn()) { calque.remove(); return; }
    const t = traces(), clair = effectiveTheme() === 'light' && settings.basemap !== 'satellite';
    const c = clair ? '#b45309' : '#ffd23f', fort = clair ? '#15181c' : '#ffffff';
    for (const l of [...t.lignes].sort((a, b) => a.choisi - b.choisi)) {
      L.polyline(l.pts, { color: l.choisi ? fort : c, weight: 9, opacity: 0.16, interactive: false }).addTo(calque);
      L.polyline(l.pts, { color: l.choisi ? fort : c, weight: (l.choisi ? 3 : 2) + Math.min(l.n - 1, 4) * 0.5, opacity: 0.95, bubblingMouseEvents: false })
        .bindTooltip(`${esc(villeDe(l.x))} ↔ ${esc(villeDe(l.y))} · ${pluriel(l.n, 'vol')} · ${kmTxt(l.km)}`, { className: 'plane-tip', sticky: true }).addTo(calque);
    }
    t.ports.forEach((p, i) => {
      L.circleMarker([p.lat, p.lon], { radius: 4.5, color: '#15181c', weight: 1.5, fillColor: '#ffffff', fillOpacity: 1, bubblingMouseEvents: false })
        .bindTooltip(i < 30 ? esc(p.l[0]) : `${esc(p.l[0])} · ${esc(p.l[1])}`, { className: i < 30 ? 'cv-code' : 'plane-tip', permanent: i < 30, direction: 'right', offset: [5, 0] }).addTo(calque);
    });
    calque.addTo(map);
    etiquettes();
  }
  // Codes des aéroports : les plus visités d'abord, et jamais l'un sur l'autre
  function etiquettes() {
    if (!ouvert || globeOn()) return;
    const pris = [];
    calque.eachLayer((l) => {
      const e = l.getTooltip?.()?.options.permanent && l.getTooltip().getElement();
      if (!e) return;
      const q = map.latLngToContainerPoint(l.getLatLng()), libre = !pris.some((o) => Math.abs(o.x - q.x) < 40 && Math.abs(o.y - q.y) < 18);
      e.style.visibility = libre ? '' : 'hidden';
      if (libre) pris.push(q);
    });
  }
  map.on('zoomend', etiquettes);

  // Cadrer un vol, ou tout le carnet, à côté de la fiche
  function cadre(id) {
    const t = traces(), l = id && t?.lignes.find((x) => x.choisi), pts = l ? l.pts : t?.lignes.flatMap((x) => x.pts);
    if (!pts?.length) return;
    const large = innerWidth > 760, mini = els.panel.classList.contains('mini');
    if (globeOn()) {
      const dir = ([la, lo]) => { const c = Math.cos(la * RAD); return [c * Math.cos(lo * RAD), c * Math.sin(lo * RAD), Math.sin(la * RAD)]; };
      const V = pts.map(dir), s = V.reduce((a, v) => a.map((x, i) => x + v[i]), [0, 0, 0]), n = Math.hypot(...s) || 1, m = s.map((x) => x / n);
      const lat = Math.asin(m[2]) / RAD, lon = Math.atan2(m[1], m[0]) / RAD;
      const r = Math.max(...V.map((v) => Math.acos(clamp(v[0] * m[0] + v[1] * m[1] + v[2] * m[2], -1, 1)))); // angle vu du centre de la Terre
      const cote = Math.min(innerWidth - (large ? 370 : 0), (innerHeight - 56) * (large ? 1 : mini ? 0.85 : 0.5));
      const z = Math.log2((0.8 * Math.PI * cote * Math.cos(Math.min(60, Math.abs(lat)) * RAD)) / (512 * Math.sin(clamp(r, 0.06, Math.PI / 2)))); // tout le cercle tient dans 80 % de la place
      map.flyTo([lat, lon], clamp(z, 0.2, 5) + 1, { duration: 1.4 });
      return;
    }
    const h = map.getSize().y;
    map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [large ? 400 : 24, 40], paddingBottomRight: [large ? 70 : 50, large ? 40 : mini ? 130 : Math.round(h * 0.66)], maxZoom: 8, animate: true });
  }

  // =====================================================================
  // Ouvrir et fermer
  // =====================================================================
  function ouvre({ avion, silence } = {}) {
    if (ouvert && !avion) { if (!silence) ferme(); return; }
    const modele = avion && volDeLAvion(avion);
    toggleFeatured(false);
    toggleSettings(false);
    els.results.hidden = true;
    if (replay.active) exitReplay();
    atcStop();
    if (selectedHex) deselect();
    if (selectedAirport) closeAirport();
    issFerme(true);
    if (els.toast.className === 'info') hideToast(true); // message sur le chargement des avions
    lis();
    if (!ouvert) avant = globeOn() ? null : { c: map.getCenter(), z: map.getZoom() };
    ouvert = true;
    ecran = 'liste'; choisi = null; ajoute = null;
    els.panel.classList.remove('mini');
    els.panel.hidden = false;
    document.body.classList.add('panel-open', 'carnet-on');
    affiche();
    dessine();
    applyFilters(); // les avions en direct sont masqués tant que le carnet est ouvert
    issBouge();
    window.GLOBE?.refait();
    cadre();
    charge().catch(() => {}); // prêt pour la première recherche
    if (modele) saisie(modele, 'Repris de la fiche de l\'avion. Vérifie, puis enregistre.');
  }
  // garde : une autre fiche va prendre la place, le panneau reste ouvert
  function ferme(gardePanneau = false) {
    if (!ouvert) return;
    ouvert = false;
    fiche = null;
    oublieImage();
    els.panel.classList.remove('mini', 'haut');
    document.body.classList.remove('carnet-on');
    dessine();
    if (!gardePanneau) {
      els.panel.hidden = true;
      document.body.classList.remove('panel-open');
      if (avant && !globeOn()) map.setView(avant.c, avant.z, { animate: false }); // la carte retrouve sa place
    }
    applyFilters();
    issBouge();
    window.GLOBE?.refait();
    scheduleRefresh(0); // les avions en direct reprennent
  }
  // Touche Échap : du formulaire vers la liste, puis fermeture
  const recule = () => { if (ecran === 'liste') ferme(); else versListe(); };
  function versListe() {
    ecran = 'liste';
    fiche = null;
    oublieImage();
    affiche();
    els.panel.scrollTop = 0;
  }

  // =====================================================================
  // Liste des vols
  // =====================================================================
  const iataDe = (v) => v.iata || (() => { const k = v.cie && Object.keys(AIRLINES).find((c) => AIRLINES[c] === v.cie); return (k && AIRLINE_IATA[k]) || ''; })();
  function affiche() {
    if (!ouvert) return;
    els.panel.classList.toggle('haut', ecran === 'saisie'); // téléphone : toute la hauteur, pour rester au-dessus du clavier
    if (ecran === 'saisie') return afficheSaisie();
    if (ecran === 'image') return afficheImage();
    const b = bilan();
    els.panelStatic.innerHTML = `
      <div class="fp-head">
        <div class="fp-id"><div class="fp-callsign cv-titre">Mon carnet de vols</div><div class="fp-airline"><span>${b.n ? 'Clique sur un vol pour le voir sur la carte' : 'Les vols que tu as pris'}</span></div></div>
        ${b.n ? `<button class="close cv-mini" id="cv-mini" type="button" aria-label="Réduire ou agrandir le carnet">${ICONES.bas}</button>` : ''}
        <button class="close" id="cv-ferme" type="button" aria-label="Fermer le carnet">${ICON_CLOSE}</button>
      </div>
      <div class="fp-actions"><button class="follow" id="cv-ajoute" type="button">${ICONES.plus}<span>Ajouter un vol</span></button>
        ${b.n ? `<button class="fp-share" id="cv-image" type="button" title="Créer une image à partager">${ICONES.image}<span>Image</span></button>` : ''}</div>`;
    const tours = b.km / TOUR_TERRE;
    const records = b.n < 2 ? '' : [
      ['Plus long vol', `${esc(villeDe(b.long.v.de))} → ${esc(villeDe(b.long.v.a))}`, kmTxt(b.long.km)],
      ...[['Aéroport le plus vu', [...b.ports.values()].map((p) => [p.l[1], p.n]), 'passage'], ['Compagnie préférée', b.cies, 'vol'], ['Avion le plus pris', b.avions, 'vol']]
        .map(([nom, m, mot]) => { const x = premier(m); return x && x[1] > 1 ? [nom, esc(x[0]), pluriel(x[1], mot)] : null; }),
    ].filter(Boolean).map(([k, v, d]) => `<div><span>${k}</span><b>${v}</b><small>${d}</small></div>`).join('');
    const annees = new Map();
    for (const v of [...vols].sort((x, y) => ordre(y) - ordre(x))) { if (!annees.has(v.an)) annees.set(v.an, []); annees.get(v.an).push(v); }
    const liste = [...annees].map(([an, vs]) => `<h3 class="ap-h">${an || 'Sans date'} · ${pluriel(vs.length, 'vol')}</h3><div class="cv-vols">${vs.map(ligneVol).join('')}</div>`).join('');
    els.panelLive.innerHTML = `
      ${ajoute ? `<div class="cv-fait"><span>Vol ajouté.</span><button type="button" id="cv-retour">Ajouter le retour</button></div>` : ''}
      ${b.n ? `<div class="fp-grid">
        ${tile('Vols', [nf0.format(b.n), b.an ? `depuis ${b.an}` : ''])}
        ${tile('Distance', [kmTxt(b.km), tours >= 0.1 ? `${nf1.format(tours)} tour${tours >= 2 ? 's' : ''} de Terre` : 'à vol d\'oiseau'])}
        ${tile('Dans les airs', [`≈ ${nf0.format(b.h)} h`, 'd\'après la distance'])}
        ${tile('Aéroports', [nf0.format(b.ports.size), pluriel(b.pays.size, 'pays')])}</div>
        <button type="button" class="iss-moi cv-large" id="cv-globe">${ICON_GLOBE}<span>${nomVue()}</span></button>
        ${records ? `<h3 class="ap-h">Tes records</h3><div class="ap-box cv-records">${records}</div>` : ''}${liste}`
      : `<div class="ap-box cv-vide"><p><b>Note ici tous les vols que tu as pris.</b></p><p>Leurs trajets se dessinent sur la carte et sur le globe, et le site compte tes kilomètres, tes heures de vol et tes pays.</p>
        <p>Tu ne te souviens plus de la date ? L'année suffit, ou rien du tout.</p><p>Pour retrouver tes anciens vols, cherche « carte d'embarquement » ou « billet d'avion » dans tes mails.</p></div>`}
      <h3 class="ap-h">Sauvegarde</h3><div class="ap-box">
        <p>Ton carnet reste dans ce navigateur, sur cet appareil : il n'est envoyé nulle part. Il disparaît si tu effaces les données du navigateur, et un iPhone peut le faire tout seul quand on n'ouvre plus le site. Le fichier de sauvegarde sert aussi à passer d'un appareil à l'autre.</p>
        ${aSauver ? `<p class="cv-alerte">${pluriel(aSauver, 'changement')} pas encore dans une sauvegarde.</p>` : ''}
        <div class="cv-boutons">${b.n ? `<button type="button" class="iss-moi" id="cv-sauve">${ICONES.sauve}<span>Sauvegarder</span></button>` : ''}
          <button type="button" class="iss-moi" id="cv-reprend">${ICONES.reprend}<span>Reprendre une sauvegarde</span></button></div>
        <input type="file" id="cv-fichier" accept=".json,application/json" hidden></div>
      <div class="fp-foot">Distances en ligne directe entre les deux aéroports. Les heures sont une estimation.</div>`;
    const clic = (id, f) => $(id)?.addEventListener('click', f);
    clic('cv-ferme', () => ferme());
    clic('cv-mini', () => { els.panel.classList.toggle('mini'); els.panel.scrollTop = 0; window.GLOBE?.decale(); cadre(choisi); });
    clic('cv-ajoute', () => saisie({}));
    clic('cv-image', versImage);
    clic('cv-retour', () => { const v = ajoute; saisie({ de: v.a, a: v.de, an: v.an, mois: v.mois, cie: v.cie, iata: v.iata }, 'Vol retour : il reste à mettre le jour, si tu t\'en souviens.'); });
    clic('cv-globe', async () => { if (globeOn()) GLOBE.ferme(); else await ouvreGlobe(false); if (ouvert) cadre(choisi); });
    clic('cv-sauve', sauvegarde);
    clic('cv-reprend', () => $('cv-fichier').click());
    $('cv-fichier').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) reprend(f); });
  }
  function ligneVol(v) {
    const infos = [v.an ? dateDe(v) : '', v.no, v.cie, v.avion, v.immat].filter(Boolean).map(esc).join(' · '), logo = iataDe(v);
    return `<div class="cv-vol${v.id === choisi ? ' on' : ''}"><button type="button" class="cv-voir" data-voir="${esc(v.id)}" aria-pressed="${v.id === choisi}">
        <span class="cv-codes">${esc(v.de[0])} <i>→</i> ${esc(v.a[0])}</span><span class="cv-km">${kmTxt(kmVol(v))}</span>
        <span class="cv-villes">${esc(villeDe(v.de))} → ${esc(villeDe(v.a))}</span>${logo ? `<img src="${logoUrl(logo)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        ${infos ? `<span class="cv-infos">${infos}</span>` : ''}${v.note ? `<span class="cv-infos cv-note">${esc(v.note)}</span>` : ''}</button>
      <button type="button" class="cv-modif" data-modif="${esc(v.id)}" aria-label="Modifier ce vol" title="Modifier ou effacer">${ICONES.crayon}</button></div>`;
  }
  els.panelLive.addEventListener('click', (e) => {
    if (!ouvert || ecran !== 'liste') return;
    const b = e.target.closest('[data-voir], [data-modif]');
    if (!b) return;
    if (b.dataset.modif) { const v = vols.find((x) => x.id === b.dataset.modif); if (v) saisie(v); return; }
    choisi = choisi === b.dataset.voir ? null : b.dataset.voir;
    for (const x of els.panelLive.querySelectorAll('.cv-voir')) { const on = x.dataset.voir === choisi; x.parentElement.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }
    dessine();
    cadre(choisi);
  });

  // =====================================================================
  // Ajouter ou modifier un vol
  // =====================================================================
  function volDeLAvion(p) {
    const ac = p.ac, cs = callsignOf(ac), r = routeCache.get(cs), d = new Date(), ok = r && !r.error && routeGeo(p, r).plausible;
    return {
      route: ok ? r : null, no: (r && r.callsign_iata) || cs || '', cie: (r && r.airline && r.airline.name) || airlineOf(cs) || '', iata: iataOf(cs) || '',
      avion: AIRCRAFT_TYPES[ac.t]?.name || (SHAPES.typeTrusted(ac) && ac.t) || '', immat: ac.r || '', an: d.getFullYear(), mois: d.getMonth() + 1, jour: d.getDate(),
    };
  }
  // v : un vol du carnet (il a un id), ou de quoi remplir un nouveau vol
  async function saisie(v, message = '') {
    ecran = 'saisie';
    ajoute = null;
    const moi = fiche = { ...v, message };
    affiche();
    els.panel.classList.remove('mini');
    els.panel.scrollTop = 0;
    try { await charge(); } catch { if (fiche === moi) dis('La liste des aéroports n\'a pas pu se charger. Vérifie ta connexion, puis rouvre le carnet.', true); return; }
    if (fiche === moi && v.route) poseRoute(v.route);
  }
  function poseRoute(r) {
    for (const [cote, o] of [['de', r.origin], ['a', r.destination]]) { const l = lieuAdsb(o); if (l) choisis(cote, l); }
  }
  const dis = (t, mal) => { const m = $('cv-message'); if (m) { m.textContent = t; m.hidden = !t; m.classList.toggle('mal', Boolean(mal)); } };
  function choisis(cote, l) {
    fiche[cote] = l;
    const i = $(`cv-${cote}`);
    i.value = l ? `${l[1]} · ${l[0]}` : '';
    i.classList.toggle('bon', Boolean(l));
    $(`cv-${cote}-liste`).hidden = true;
  }
  function afficheSaisie() {
    const f = fiche, an = new Date().getFullYear();
    const champ = (id, nom, attr = '', val = '') => `<label class="cv-champ"><span>${nom}</span><input id="cv-${id}" class="air-search" type="text" autocomplete="off" spellcheck="false" value="${esc(val)}" ${attr}></label>`;
    const port = (id, nom) => `<div class="cv-champ cv-port"><label for="cv-${id}">${nom}</label><input id="cv-${id}" class="air-search" type="text" autocomplete="off" spellcheck="false" placeholder="Ville ou code"><div class="dropdown" id="cv-${id}-liste" hidden></div></div>`;
    const choix = (n, val, nom) => Array.from({ length: n }, (_, i) => `<option value="${i + 1}"${val === i + 1 ? ' selected' : ''}>${nom(i)}</option>`).join('');
    const liste = (id, noms) => `<datalist id="${id}">${[...new Set(noms)].sort((x, y) => x.localeCompare(y)).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
    els.panelStatic.innerHTML = `
      <div class="fp-head"><div class="fp-id"><div class="fp-callsign cv-titre">${f.id ? 'Modifier ce vol' : 'Ajouter un vol'}</div></div>
        <button class="close" id="cv-ferme" type="button" aria-label="Revenir au carnet">${ICON_CLOSE}</button></div>`;
    els.panelLive.innerHTML = `
      <form id="cv-form" class="cv-form" novalidate>
        <div class="cv-rang">${champ('no', 'Numéro de vol, si tu l\'as', 'placeholder="AF990" maxlength="10" autocapitalize="characters"', f.no)}<button type="button" class="fp-share" id="cv-cherche">Chercher</button></div>
        <p class="cv-message" id="cv-message" role="status" hidden></p>
        ${port('de', 'Départ')}
        <button type="button" class="cv-echange" id="cv-echange" title="Échanger le départ et l'arrivée" aria-label="Échanger le départ et l'arrivée">${ICONES.echange}</button>
        ${port('a', 'Arrivée')}
        <div class="cv-date"><label class="cv-champ"><span>Jour</span><select id="cv-jour" class="air-search"><option value="0">?</option>${choix(31, f.jour, (i) => i + 1)}</select></label>
          <label class="cv-champ"><span>Mois</span><select id="cv-mois" class="air-search"><option value="0">?</option>${choix(12, f.mois, (i) => MOIS[i])}</select></label>
          ${champ('an', 'Année', `inputmode="numeric" maxlength="4" placeholder="${an}"`, f.an || '')}</div>
        ${champ('cie', 'Compagnie', 'list="cv-cies" maxlength="60"', f.cie)}
        <div class="cv-deux">${champ('avion', 'Avion', 'list="cv-avions" maxlength="60" placeholder="Airbus A320"', f.avion)}${champ('immat', 'Immatriculation', 'maxlength="12" placeholder="F-GKXA"', f.immat)}</div>
        ${champ('note', 'Note', 'maxlength="200" placeholder="Siège 12A, vacances à la mer…"', f.note)}
        ${liste('cv-cies', Object.values(AIRLINES))}${liste('cv-avions', Object.values(AIRCRAFT_TYPES).map((t) => t.name))}
        <button type="submit" class="follow">${f.id ? 'Enregistrer' : 'Ajouter au carnet'}</button>
        <div class="cv-boutons"><button type="button" class="iss-moi" id="cv-annule">Annuler</button>${f.id ? '<button type="button" class="iss-moi cv-efface" id="cv-efface">Effacer ce vol</button>' : ''}</div>
        <p class="ap-src">Seuls le départ et l'arrivée sont obligatoires. « Chercher » demande la route de ce numéro à adsbdb.com ; rien d'autre ne quitte ton appareil.</p>
      </form>`;
    for (const c of ['de', 'a']) { champPort(c); if (f[c]) choisis(c, f[c]); }
    if (f.message) dis(f.message);
    $('cv-ferme').addEventListener('click', versListe);
    $('cv-annule').addEventListener('click', versListe);
    $('cv-cherche').addEventListener('click', chercheVol);
    $('cv-no').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); chercheVol(); } });
    $('cv-echange').addEventListener('click', () => { const { de, a } = fiche; choisis('de', a); choisis('a', de); });
    $('cv-form').addEventListener('submit', (e) => { e.preventDefault(); enregistre(); });
    $('cv-efface')?.addEventListener('click', (e) => {
      const b = e.currentTarget;
      if (!b.classList.contains('sur')) { // un deuxième clic confirme
        b.classList.add('sur');
        b.textContent = 'Oui, effacer';
        setTimeout(() => { b.classList.remove('sur'); b.textContent = 'Effacer ce vol'; }, 5000);
        return;
      }
      vols = vols.filter((v) => v.id !== fiche.id);
      if (choisi === fiche.id) choisi = null;
      aSauver++;
      garde();
      versListe();
      dessine();
    });
  }
  // Champ d'aéroport, avec sa liste de propositions
  function champPort(cote) {
    const i = $(`cv-${cote}`), liste = $(`cv-${cote}-liste`);
    let trouves = [];
    const montre = () => {
      trouves = cherche(i.value);
      liste.innerHTML = trouves.map((x, n) => `<button type="button" data-n="${n}" tabindex="-1"><span class="r-cs">${esc(x[1])}</span><span class="r-alt">${esc(x[0])}</span><span class="r-sub">${esc(x[2])} · ${esc(countryName(x[3]))}</span></button>`).join('')
        || '<div class="empty">Aucun aéroport à ce nom. Essaie la grande ville la plus proche, ou le code à trois lettres du billet.</div>';
      liste.hidden = i.value.trim().length < 2 || !aeroports;
    };
    i.addEventListener('input', () => { fiche[cote] = null; i.classList.remove('bon'); montre(); });
    i.addEventListener('focus', () => { if (fiche[cote]) i.select(); else montre(); });
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !liste.hidden) { liste.hidden = true; e.stopPropagation(); }
      if (e.key === 'Enter' && !liste.hidden && trouves[0]) { e.preventDefault(); choisis(cote, lieuDe(trouves[0])); }
    });
    liste.addEventListener('pointerdown', (e) => e.preventDefault()); // le champ garde la main jusqu'au clic
    liste.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) choisis(cote, lieuDe(trouves[b.dataset.n])); });
    i.addEventListener('blur', () => setTimeout(() => { // code exact, ou ville avec un seul aéroport : choisi d'office
      if (!document.contains(i) || document.activeElement === i) return;
      liste.hidden = true;
      if (fiche?.[cote] || !i.value.trim()) return;
      const q = atcPlain(i.value), exacts = cherche(i.value).filter((x) => x[0] === q || atcPlain(x[1]) === q || atcPlain(x[1].split(' (')[0]) === q);
      const bon = exacts.find((x) => x[0] === q) || (exacts.length === 1 && exacts[0]);
      if (bon) choisis(cote, lieuDe(bon));
    }, 150));
  }
  // Route habituelle d'un numéro de vol (adsbdb.com, déjà utilisé pour les fiches d'avions)
  async function chercheVol() {
    const moi = fiche, no = $('cv-no').value.toUpperCase().replace(/[^A-Z0-9]/g, ''), m = /^([A-Z]{3}|[A-Z0-9]{2})0*(\d{1,4}[A-Z]{0,2})$/.exec(no);
    if (!m) return dis('Un numéro de vol ressemble à AF990 ou U24411. Tu peux aussi choisir les aéroports toi-même.', true);
    dis('Recherche…');
    $('cv-cherche').disabled = true;
    let r = null, panne = false;
    try {
      await charge();
      for (const n of new Set([m[1] + m[2], no])) {
        const rep = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(n)}`), d = await rep.json().catch(() => ({}));
        if (!rep.ok && rep.status !== 404) panne = true;
        r = d?.response?.flightroute;
        if (r?.origin && r.destination) break;
        r = null;
      }
    } catch { panne = true; }
    if (fiche !== moi || ecran !== 'saisie') return; // formulaire fermé entre-temps
    $('cv-cherche').disabled = false;
    if (!r) return dis(panne ? 'Le service ne répond pas. Choisis les aéroports toi-même.' : 'Numéro inconnu. Choisis les aéroports toi-même.', true);
    poseRoute(r);
    if (r.airline?.name) { $('cv-cie').value = r.airline.name; fiche.iata = r.airline.iata || ''; fiche.cieIata = r.airline.name; }
    dis('Trouvé. C\'est la route actuelle de ce numéro : vérifie-la si ton vol est ancien.');
  }
  function enregistre() {
    const val = (id) => $(`cv-${id}`).value.trim(), auj = new Date();
    if (!fiche.de || !fiche.a) { $(fiche.de ? 'cv-a' : 'cv-de').focus(); return dis(`Choisis l'aéroport ${fiche.de ? 'd\'arrivée' : 'de départ'} dans la liste qui s'ouvre quand tu écris.`, true); }
    if (fiche.de[0] === fiche.a[0]) return dis('Le départ et l\'arrivée sont le même aéroport.', true);
    const an = Number(val('an')) || 0, mois = Number(val('mois')), jour = Number(val('jour'));
    if (val('an') && !(an >= 1919 && an <= auj.getFullYear())) return dis(`L'année doit être entre 1919 et ${auj.getFullYear()}.`, true);
    if ((mois || jour) && !an) return dis('Ajoute l\'année, ou laisse toute la date vide.', true);
    if (jour && !mois) return dis('Ajoute le mois, ou laisse le jour vide.', true);
    if (jour && jour > new Date(an, mois, 0).getDate()) return dis(`Il n'y a pas de ${jour} ${MOIS[mois - 1]} ${an}.`, true);
    if (an && new Date(an, (mois || 1) - 1, jour || 1) > auj) return dis('Cette date est dans le futur. Tu pourras noter ce vol après l\'avoir pris.', true);
    const cie = val('cie'), v = volPropre({ id: fiche.id, de: fiche.de, a: fiche.a, an, mois, jour, no: val('no'), cie, avion: val('avion'), immat: val('immat'), note: val('note'),
      iata: cie && cie === (fiche.cieIata || fiche.cie) ? fiche.iata : '' });
    const meme = v.jour && vols.find((x) => x.id !== v.id && x.de[0] === v.de[0] && x.a[0] === v.a[0] && ordre(x) === ordre(v) && x.no === v.no);
    if (meme) return dis('Ce vol est déjà dans ton carnet, à la même date.', true);
    if (!fiche.id && vols.length >= MAX) return dis(`Le carnet est plein : ${MAX} vols au maximum.`, true);
    const neuf = !fiche.id;
    vols = neuf ? [...vols, v] : vols.map((x) => (x.id === v.id ? v : x));
    aSauver++;
    garde();
    choisi = v.id;
    ajoute = neuf ? v : null;
    versListe();
    dessine();
    cadre(choisi);
  }

  // =====================================================================
  // Sauvegarde
  // =====================================================================
  function telecharge(blob, nom) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nom });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  function sauvegarde() {
    const d = new Date(), jour = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
    telecharge(new Blob([JSON.stringify({ carnet: 'Radar Avions', v: 1, vols }, null, 1)], { type: 'application/json' }), `carnet-de-vols-${jour}.json`);
    aSauver = 0;
    garde();
    affiche();
    noteToast('info', '<b>Sauvegarde créée.</b>', 'Elle est dans tes téléchargements. Garde ce fichier en lieu sûr.');
  }
  async function reprend(f) {
    let lus = null;
    try { if (f.size < 5e6) lus = JSON.parse(await f.text()).vols.map(volPropre).filter(Boolean); } catch { /* pas une sauvegarde */ }
    if (!lus) return noteToast('warn', '<b>Ce fichier n\'est pas une sauvegarde du carnet.</b>', 'Son nom commence par « carnet-de-vols » et finit par « .json ».');
    // Rien n'est effacé : on ajoute seulement les vols absents
    const ids = new Set(vols.map((v) => v.id)), neufs = lus.filter((v) => !ids.has(v.id) && ids.add(v.id)).slice(0, MAX - vols.length);
    vols = [...vols, ...neufs];
    if (neufs.length && !garde()) return;
    affiche();
    dessine();
    cadre();
    noteToast('info', `<b>${neufs.length ? `${pluriel(neufs.length, 'vol')} ajouté${neufs.length > 1 ? 's' : ''} au carnet.` : 'Tous ces vols sont déjà dans le carnet.'}</b>`);
  }

  // =====================================================================
  // Image à partager : 1080 × 1350, trajets sur la Terre de nuit
  // =====================================================================
  function oublieImage() { if (photo) URL.revokeObjectURL(photo.url); photo = null; }
  async function versImage() {
    ecran = 'image';
    oublieImage();
    affiche();
    els.panel.scrollTop = 0;
    try {
      const blob = await faitImage();
      if (!ouvert || ecran !== 'image') return;
      photo = { url: URL.createObjectURL(blob), blob, fichier: new File([blob], 'mon-carnet-de-vols.jpg', { type: 'image/jpeg' }) };
    } catch (e) {
      console.warn('Image du carnet impossible :', e);
      if (ecran === 'image') versListe();
      return noteToast('warn', '<b>L\'image n\'a pas pu être créée.</b>', 'Réessaie dans un moment.');
    }
    affiche();
  }
  function afficheImage() {
    const partage = photo && window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [photo.fichier] });
    els.panelStatic.innerHTML = `<div class="fp-head"><div class="fp-id"><div class="fp-callsign cv-titre">Image à partager</div></div>
      <button class="close" id="cv-ferme" type="button" aria-label="Revenir au carnet">${ICON_CLOSE}</button></div>`;
    els.panelLive.innerHTML = `<div class="cv-photo">${photo ? `<img src="${photo.url}" alt="Mes trajets en avion sur une image de la Terre de nuit">` : '<span>Création de l\'image…</span>'}</div>
      ${photo ? `<div class="fp-actions">${partage ? `<button class="follow" id="cv-partage" type="button">${ICON_SHARE}<span>Partager</span></button>` : ''}
        <button class="${partage ? 'fp-share' : 'follow'}" id="cv-telecharge" type="button">${ICONES.sauve}<span>Enregistrer</span></button></div>` : ''}
      <div class="fp-foot">L'image est créée sur ton appareil et n'est envoyée à personne. Elle montre tes trajets et tes totaux, sans les dates précises ni les numéros de vol.</div>`;
    $('cv-ferme').addEventListener('click', versListe);
    $('cv-telecharge')?.addEventListener('click', () => telecharge(photo.blob, photo.fichier.name));
    $('cv-partage')?.addEventListener('click', () => navigator.share({ files: [photo.fichier] }).catch(() => { /* partage annulé */ }));
  }
  const chargeImage = (src) => new Promise((ok, non) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => non(new Error('image'));
    i.src = src;
    setTimeout(() => non(new Error('trop long')), 15000);
  });
  async function faitImage() {
    const W = 1080, H = 1350, X = 540, Y = 610, t = traces(), b = bilan();
    const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d');
    await Promise.all(['600 62px "IBM Plex Sans"', '500 46px "IBM Plex Mono"'].map((f) => document.fonts.load(f).catch(() => {})));
    // Projection de Mercator, comptée en degrés
    const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (clamp(lat, -84, 84) * RAD) / 2)) / RAD;
    const pts = t.lignes.flatMap((l) => l.pts), lons = pts.map((p) => p[1]), hauts = pts.map((p) => merc(p[0]));
    const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...hauts), Math.max(...hauts)], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const e = clamp(Math.min(860 / (x1 - x0 || 1), 640 / (y1 - y0 || 1)), W / 360, 70); // pixels par degré
    const px = ([lat, lon]) => [X + (lon - cx) * e, Y - (merc(lat) - cy) * e];
    x.fillStyle = '#04050c';
    x.fillRect(0, 0, W, H);
    // Terre de nuit (NASA) : seulement la région utile, en deux morceaux si elle passe la ligne de changement de date
    const [g, d, bas, haut] = [cx - X / e, cx + (W - X) / e, Math.max(-180, cy - (H - Y) / e), Math.min(180, cy + Y / e)], M = 111319.49;
    await Promise.all([-1, 0, 1].map(async (k) => {
      const a = Math.max(g, -180 + 360 * k), z = Math.min(d, 180 + 360 * k);
      if (z - a < 0.05 || haut <= bas) return;
      const w = Math.round((z - a) * e), h = Math.round((haut - bas) * e), boite = [a - 360 * k, bas, z - 360 * k, haut].map((v) => Math.round(v * M)).join(',');
      const i = await chargeImage(`${NASA}&BBOX=${boite}&WIDTH=${w}&HEIGHT=${h}`).catch(() => null); // sans le fond, les trajets restent lisibles
      if (!i) return;
      const ou = [X + (a - cx) * e, Y - (haut - cy) * e, w + 1, h];
      x.drawImage(i, ...ou);
      x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(i, ...ou); // un peu plus lumineux
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    }));
    const voile = (y, h, de, a) => { const v = x.createLinearGradient(0, y, 0, y + h); v.addColorStop(0, `rgba(4,5,12,${de})`); v.addColorStop(1, `rgba(4,5,12,${a})`); x.fillStyle = v; x.fillRect(0, y, W, h); };
    voile(0, 280, 0.95, 0);
    voile(940, 160, 0, 0.94);
    x.fillStyle = 'rgba(4,5,12,.94)'; x.fillRect(0, 1100, W, H - 1100);
    x.lineCap = x.lineJoin = 'round';
    for (const [l, a, plus] of [[12, 0.16, 2], [3, 1, 0.8]]) {
      for (const s of t.lignes) {
        x.strokeStyle = '#ffd23f'; x.globalAlpha = a; x.lineWidth = l + Math.min(s.n - 1, 5) * plus;
        x.beginPath(); s.pts.forEach((p, i) => (i ? x.lineTo(...px(p)) : x.moveTo(...px(p)))); x.stroke();
      }
    }
    x.globalAlpha = 1;
    x.font = '500 22px "IBM Plex Mono", monospace'; x.textAlign = 'left'; x.textBaseline = 'middle';
    const pris = [];
    for (const p of t.ports) { x.fillStyle = '#fff'; x.beginPath(); x.arc(...px([p.lat, p.lon]), 6, 0, 7); x.fill(); }
    for (const p of t.ports) { // codes des aéroports, tant qu'ils ne se chevauchent pas
      const [u, v] = px([p.lat, p.lon]), l = x.measureText(p.l[0]).width + 12;
      const r = [[u + 10, v - 15], [u - l - 10, v - 15], [u - l / 2, v - 42], [u - l / 2, v + 12]].map(([q, s]) => [q, s, q + l, s + 30])
        .find((n) => n[0] > 4 && n[2] < W - 4 && !pris.some((o) => n[0] < o[2] && n[2] > o[0] && n[1] < o[3] && n[3] > o[1]));
      if (!r) continue;
      pris.push(r);
      x.fillStyle = 'rgba(10,12,18,.78)'; x.beginPath(); x.roundRect(r[0], r[1], l, 30, 6); x.fill();
      x.fillStyle = '#fff'; x.fillText(p.l[0], r[0] + 6, r[1] + 16);
    }
    x.textBaseline = 'alphabetic'; x.textAlign = 'center';
    x.fillStyle = '#fff'; x.font = '600 62px "IBM Plex Sans", sans-serif'; x.fillText('Mon carnet de vols', X, 118);
    if (b.an) { x.fillStyle = '#ffd23f'; x.font = '500 30px "IBM Plex Mono", monospace'; const f = Math.max(...vols.map((v) => v.an)); x.fillText(f > b.an ? `${b.an} – ${f}` : String(b.an), X, 168); }
    const tours = b.km / TOUR_TERRE;
    [[nf0.format(b.n), b.n > 1 ? 'VOLS' : 'VOL'], [nf0.format(metric() ? b.km : b.km / 1.852), metric() ? 'KILOMÈTRES' : 'MILLES NAUTIQUES'], [`≈ ${nf0.format(b.h)} h`, 'DANS LES AIRS'], [nf0.format(b.pays.size), 'PAYS']].forEach(([v, k], i) => {
      const u = 150 + i * 260;
      x.fillStyle = '#fff'; x.font = '500 46px "IBM Plex Mono", monospace'; x.fillText(v, u, 1168);
      x.fillStyle = '#9aa3ad'; x.font = '500 19px "IBM Plex Sans", sans-serif'; x.fillText(k, u, 1204);
    });
    x.fillStyle = '#ffd23f'; x.font = '500 27px "IBM Plex Sans", sans-serif';
    if (tours >= 0.1) x.fillText(tours >= 1 ? `${nf1.format(tours)} fois le tour de la Terre` : `${nf0.format(tours * 100)} % du tour de la Terre`, X, 1258);
    x.fillStyle = '#7d8590'; x.font = '500 21px "IBM Plex Mono", monospace'; x.fillText(`${CFG.siteUrl.replace(/^https?:\/\//, '')} · image de nuit : NASA`, X, 1312);
    return new Promise((ok, non) => { c.toBlob((f) => (f ? ok(f) : non(new Error('toBlob'))), 'image/jpeg', 0.92); });
  }

  return { ouvre, ferme, recule, dessine, traces, ouvert: () => ouvert };
})();
