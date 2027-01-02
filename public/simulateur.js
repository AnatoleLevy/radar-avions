// =====================================================================
//  Simulateur de vol (« Piloter », adresse « ?pilote »)
//
//  On choisit un avion et une piste, puis on décolle, on vole au-dessus du vrai relief et on se pose.
//   - vol.js       : le modèle de vol (forces, rotations, moteurs, vent, roues) ;
//   - suivi3d.js   : l'image (carte, relief, ciel, avion, cockpit), la même que « Suivre cet avion » ;
//   - flotte.js    : la liste des avions, la même que celle du hangar ;
//   - gouvernes.js : les pièces de l'avion qui bougent (volets, ailerons, ailes souples…) ;
//   - meteo3d.js   : le temps qu'il fait et l'heure (nuages, pluie, neige, brume, orage, nuit) ;
//   - sensations.js: vapeur sur les ailes, cône du mur du son, fumée des pneus, embruns ;
//   - porteavions.js : le navire au large de Nice, avec sa catapulte et ses brins d'arrêt ;
//   - duel.js      : le duel aérien, un adversaire mené par l'ordinateur ;
//   - patrouille.js, patrouille3d.js : voler en formation avec sept autres Alpha Jet ;
//   - pannes.js    : les pannes et les oiseaux, au choix ou par surprise ;
//   - chocs.js     : la physique d'un accident : ce qui s'écrase, ce qui casse, ce qui glisse ;
//   - accident.js  : l'accident à l'écran, avant la carte de fin ;
//   - pistes.json  : les pistes et leurs deux bouts (OurAirports, domaine public), chargé à l'ouverture.
//  Ici : l'écran de choix, les commandes, les pistes dessinées, les instruments, les sons et les conseils.
//  Le vent et le ciel sont ceux du dernier bulletin de l'aéroport (METAR), demandé à notre serveur. Rien d'autre ne quitte l'appareil, et le vol simulé n'apparaît jamais sur la carte en direct.
// =====================================================================
'use strict';

window.SIMULATEUR = (function () {
  const RAD = Math.PI / 180, { KT, FT } = VOL, O = Suivi3D.outils;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const doux = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const ecart = (de, a) => ((((a - de) % 360) + 540) % 360) - 180;
  const plat = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const attends = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  const tactile = () => matchMedia('(pointer: coarse)').matches;
  const touche = (clavier, doigt) => (tactile() ? doigt : clavier);

  // ---------------------------------------------------------------------
  // Choix, gardés dans le navigateur
  // ---------------------------------------------------------------------
  const choix = { avion: 'narrow', peinture: '', aero: 'LFMN', bout: '', mode: 'sol', niveau: 0, vent: 'reel', temps: 'reel', heure: 'reel', aide: true, libre: true, cale: true, inverse: false, son: true, panne: '' };
  try { Object.assign(choix, JSON.parse(localStorage.getItem('radar-simu') || '{}')); } catch { /* choix illisibles : valeurs de départ */ }
  // Un défi impose le ciel, l'heure et le vent : les choix de la personne sont mis de côté, puis rendus
  let avantDefi = null, defi = null; // defi : le défi en cours (defis.js)
  function reglesDefi(d) {
    if (d) { avantDefi ??= { temps: choix.temps, heure: choix.heure, vent: choix.vent }; Object.assign(choix, { temps: d.temps, heure: d.heure, vent: d.vent }); } else if (avantDefi) { Object.assign(choix, avantDefi); avantDefi = null; }
  }
  const garde = () => { try { localStorage.setItem('radar-simu', JSON.stringify({ ...choix, ...avantDefi })); } catch { /* navigation privée */ } };

  const AVIONS = FLOTTE.FLEET.filter((p) => VOL.fiche(p.id)); // sans les hélicoptères, le planeur et le drone : ils volent autrement
  const VEDETTES = 'narrow a350 b777 jumbo4 b747 turboprop g7500 light tbm delta f22 a400'.split(' ');
  const LIEUX = 'LFMN PONT LFPG LFKJ LSGG LFHM LOWI LPMA TNCM EGLC KJFK KSFO VHHH VNLK VQPR FMEE NTAA'.split(' ');
  // Sens habituel ou le plus beau ; ailleurs : la plus longue piste. En pente (Megève, Lukla) : on se pose en montant, on décolle en descendant
  const SENS = { LFMN: '04L', LSGG: '22', LOWI: '26', LPMA: '05', TNCM: '10', EGLC: '27', KJFK: '04L', KSFO: '28R', VHHH: '07R', VQPR: '15', NTAA: '04', LFKJ: '02' };

  // ---------------------------------------------------------------------
  // Aéroports : [code, IATA, ville, nom, pays, taille, altitude, pistes]
  // ---------------------------------------------------------------------
  let aeros = null, parCode = null;
  async function chargePistes() {
    if (aeros) return;
    const [r] = await Promise.all([fetch('pistes.json'), window.PORTEAVIONS || AVIONS3D.loadScript('porteavions.js').catch(() => {}), window.ALTIPORT || AVIONS3D.loadScript('altiport.js').catch(() => {}), window.PANNES || AVIONS3D.loadScript('pannes.js').catch(() => {}), window.ACCIDENT || AVIONS3D.loadScript('chocs.js').then(() => AVIONS3D.loadScript('accident.js')).catch(() => {}), window.DEFIS || AVIONS3D.loadScript('defis.js').catch(() => {}), window.DUEL || AVIONS3D.loadScript('duel.js').catch(() => {}), window.PATROUILLE3D || AVIONS3D.loadScript('patrouille.js').then(() => AVIONS3D.loadScript('patrouille3d.js')).catch(() => {})]);
    if (!r.ok) throw new Error(`pistes.json : ${r.status}`);
    const d = await r.json();
    aeros = d.aeroports.map((a) => ({ code: a[0], iata: a[1], ville: a[2], nom: a[3], pays: a[4], taille: a[5], alt: a[6], pistes: a[7], lat: (a[7][0][2] + a[7][0][4]) / 2, lon: (a[7][0][3] + a[7][0][5]) / 2, t: ` ${plat(a[2])} ${plat(a[3])} ` }));
    if (window.PORTEAVIONS) aeros.push(PORTEAVIONS.lieu());
    parCode = new Map(aeros.map((a) => [a.code, a]));
  }
  function cherche(texte) {
    const q = plat(texte);
    if (!q) return [];
    const note = (a) => {
      const code = a.iata.toLowerCase() === q || a.code.toLowerCase() === q ? 60 : 0;
      const nom = a.t.startsWith(` ${q} `) ? 40 : a.t.startsWith(` ${q}`) ? 30 : a.t.includes(` ${q}`) ? 15 : 0;
      return code || nom ? code + nom + a.taille * 6 + Math.min(4, longueur(a.pistes[0]) / 1000) : 0;
    };
    return aeros.map((a) => [note(a), a]).filter(([n]) => n).sort((x, y) => y[0] - x[0]).slice(0, 7).map(([, a]) => a);
  }
  const metres = (la1, lo1, la2, lo2) => { const e = (lo2 - lo1) * RAD * Math.cos(((la1 + la2) / 2) * RAD), n = (la2 - la1) * RAD; return Math.hypot(e, n) * 6371008.8; };
  // Longueur confortable, en mètres : de quoi accélérer jusqu'au décollage ou s'arrêter, avec de la marge
  function pisteMini(F) {
    const L = VOL.fiche(F.id, true), V = (L.vr + 10) * KT, acc = 9.81 * (VOL.pousseeMax(L, V / 480, 1, V * 0.7, true) / L.W - 0.035), pose = F.vref * KT;
    return Math.round((Math.max((V * V) / (2 * Math.max(acc, 0.5)), (pose * pose) / 6 + 250) * 1.25) / 50) * 50;
  }
  const longueur = (p) => metres(p[2], p[3], p[4], p[5]);
  const capDe = (la1, lo1, la2, lo2) => (Math.atan2((lo2 - lo1) * Math.cos(((la1 + la2) / 2) * RAD), la2 - la1) / RAD + 360) % 360;
  // Les bouts de piste d'un aéroport, du plus long au plus court : [{ nom, i, sens, L, cap }]
  const bouts = (a) => a.pistes.flatMap((p, i) => (a.pont ? [0] : [0, 1]).map((sens) => ({ nom: p[sens], i, sens, L: longueur(p), cap: (capDe(p[2], p[3], p[4], p[5]) + 180 * sens) % 360 })));
  const DESCEND = { LFHM: '33', VNLK: '24', LFLJ: '04' }; // pistes en pente : le bout d'où l'on décolle
  const boutDe = (a, nom) => { const L = bouts(a); return L.find((b) => b.nom === nom) || L.find((b) => b.nom === ((choix.mode === 'sol' && DESCEND[a.code]) || SENS[a.code])) || L[0]; };

  // ---------------------------------------------------------------------
  // Vent : celui du dernier bulletin de l'aéroport, ou un vent choisi. { dir (d'où il vient), vit et raf (nœuds), turb (m/s) }
  // ---------------------------------------------------------------------
  const VENTS = [['reel', 'Réel'], ['calme', 'Calme'], ['fort', 'Fort']];
  const TEMPS = [['reel', 'Réelle'], ['beau', 'Beau temps'], ['nuages', 'Nuages'], ['pluie', 'Pluie'], ['orage', 'Orage'], ['brouillard', 'Brouillard'], ['neige', 'Neige'], ['hiver', 'Soleil d\'hiver']], MOMENTS = [['reel', 'Réelle'], ['jour', 'Jour'], ['soir', 'Coucher'], ['nuit', 'Nuit']];
  // Dernier bulletin de l'aéroport (METAR), demandé à notre serveur. « null » s'il n'y en a pas. Aucun avion reçu : le serveur se réveille, on l'attend plus longtemps
  async function bulletin(code) {
    try { const r = await fetch(`${API}/api/metar?icao=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(lastData ? 4500 : 15000) }); return r.ok ? (await r.json()).metar || null : null; } catch { return null; }
  }
  // Ce qu'on voit : nuages, pluie, brume. Choisi par la personne, ou lu dans le bulletin
  const cielDe = (m) => (choix.temps === 'reel' ? METEO3D.lis(m) || METEO3D.choisi('beau') : METEO3D.choisi(choix.temps));
  // Adhérence des pneus : piste sèche 1, mouillée 0,76, neige damée par grand froid 0,72, neige qui tombe 0,5
  const adherence = (c) => (c.blanc ? (c.neige ? 0.5 : 0.72) : c.mouille > 0.5 ? 0.76 : 1);
  async function meteoDe(a, axe) {
    const m = choix.vent === 'reel' || choix.temps === 'reel' ? await bulletin(a.bulletin || a.code) : null, ciel = cielDe(m), T = (o) => ({ ...o, mu: adherence(ciel), ciel, bulletin: Boolean(m) });
    // Un porte-avions se met face au vent et avance : sur le pont, il souffle toujours de l'avant, plus fort qu'autour
    if (a.pont) { const v = ventDe(m, axe), nat = Math.min(v.vit, 22); return T({ ...v, dir: axe + (choix.vent === 'fort' ? 9 : 0), vit: 18 + nat, raf: 18 + nat + (v.raf - v.vit) * 0.5, turb: v.turb * 0.6, nom: 'Vent sur le pont' }); }
    return T(ventDe(m, axe));
  }
  function ventDe(m, axe) {
    if (depart?.defi?.souffle) { const [cote, vit, raf, turb] = depart.defi.souffle; return { dir: (axe + cote + 360) % 360, vit, raf, turb, nom: vit > 17 ? 'Vent fort' : 'Vent' }; } // un défi peut choisir son vent
    if (choix.vent === 'fort') return { dir: (axe + (Math.random() > 0.5 ? 55 : -55) + 360) % 360, vit: 24, raf: 36, turb: 0.5, nom: 'Vent fort' };
    if (choix.vent === 'reel') {
      if (m && Number.isFinite(m.wspd)) {
        const vit = Math.min(m.wspd, 45), raf = clamp(m.wgst || 0, vit, 60), orage = /TS|SQ/.test(m.wxString || ''), averse = /SH/.test(m.wxString || '');
        return { dir: Number.isFinite(+m.wdir) ? +m.wdir : Math.random() * 360, vit, raf, turb: 0.1 + (orage ? 0.9 : averse ? 0.4 : 0), nom: 'Vent réel' };
      }
      return { dir: 0, vit: 0, raf: 0, turb: 0.1, nom: 'Pas de bulletin météo : air calme' };
    }
    return { dir: 0, vit: 0, raf: 0, turb: 0, nom: 'Air calme' };
  }

  // =====================================================================
  // Pistes en 3D
  // =====================================================================
  let decors = new Map(); // code d'aéroport -> { a, pistes: [...] }
  const h12 = (x, y) => O.groundAt(x, y, O.DEM_FIN);

  function creePiste(p) {
    const ax = O.mercX(p[3]), ay = O.mercY(p[2]), bx = O.mercX(p[5]), by = O.mercY(p[4]), s = O.perMetre((p[2] + p[4]) / 2);
    const e = (bx - ax) / s, n = -(by - ay) / s, L = Math.hypot(e, n), dir = [e / L, n / L];
    return { noms: [p[0], p[1]], ax, ay, s, L, dir, droite: [dir[1], -dir[0]], axe: (Math.atan2(e, n) / RAD + 360) % 360, larg: p[6], seuils: [p[7], p[8]], herbe: Boolean(p[9]), k: null, groupe: null };
  }
  // Point de la carte à u mètres du premier bout, c mètres à droite de l'axe
  const point = (p, u, c = 0) => [p.ax + (p.dir[0] * u + p.droite[0] * c) * p.s, p.ay - (p.dir[1] * u + p.droite[1] * c) * p.s];
  const local = (p, x, y) => { const e = (x - p.ax) / p.s, n = -(y - p.ay) / p.s; return [e * p.dir[0] + n * p.dir[1], e * p.droite[0] + n * p.droite[1]]; };

  // Profil : le relief mesuré par satellite est bosselé (bâtiments, arbres). Une vraie piste est lisse :
  // on fait passer une courbe douce au milieu des mesures, et l'avion roule dessus.
  function profil(p, secours = null) {
    if (p.k) return true;
    let P = [];
    for (let i = 0; i <= 40; i++) {
      const u = (i / 40) * p.L, H = [-0.4, 0, 0.4].map((c) => h12(...point(p, u, c * p.larg)));
      if (H.some((h) => h == null)) { if (secours == null) return false; P = null; break; }
      P.push([(i / 40) * 2 - 1, Math.min(...H)]);
    }
    if (!P) { p.k = [secours, 0, 0, 0]; return true; }
    for (let tour = 0; tour < 3; tour++) {
      p.k = moindres(P);
      const reste = P.filter(([t, h]) => Math.abs(h - cubique(p.k, t)) < 2.5);
      if (reste.length === P.length || reste.length < 20) break;
      P = reste;
    }
    return true;
  }
  const cubique = (k, t) => k[0] + t * (k[1] + t * (k[2] + t * k[3]));
  function moindres(P) { // courbe du 3e degré la plus proche des points
    const M = Array.from({ length: 4 }, (_, i) => [...Array.from({ length: 4 }, (__, j) => P.reduce((s, [t]) => s + t ** (i + j), 0)), P.reduce((s, [t, h]) => s + h * t ** i, 0)]);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let c = i; c < 5; c++) M[j][c] -= f * M[i][c]; }
    return M.map((l, i) => l[4] / l[i]);
  }
  const hauteur = (p, u) => cubique(p.k, clamp(u / p.L, 0, 1) * 2 - 1);
  const pentePiste = (p, u) => (u < 0 || u > p.L ? 0 : (hauteur(p, Math.min(p.L, u + 5)) - hauteur(p, Math.max(0, u - 5))) / (Math.min(p.L, u + 5) - Math.max(0, u - 5)));

  // Ce que vol.js demande : la hauteur et la pente du sol sous l'avion
  const monde = {
    bouge(v, est, nord) { const s = O.perMetre(O.latOf(v.y)); v.x += est * s; v.y = clamp(v.y - nord * s, 0.02, 0.98); },
    sol(x, y) {
      const fin = h12(x, y); let h0 = fin ?? O.groundAt(x, y) ?? dernierSol;
      dernierSol = h0;
      const d = 14 * O.perMetre(O.latOf(y)), g = (a, b) => (h12(a, b) ?? h0);
      const eau = h0 === 0 || Boolean(ville?.eau(x, y));
      if (eau && h0 < 6) h0 = 0; // l'eau est plate : le relief garde parfois la bosse d'un quai ou d'un bateau
      let r = { h: h0, pente: fin == null || eau ? [0, 0] : [(g(x + d, y) - g(x - d, y)) / 28, (g(x, y - d) - g(x, y + d)) / 28], piste: null, eau, proche: false };
      for (const { pistes } of decors.values()) for (const p of pistes) {
        if (!p.k) continue;
        if (p.pont) { const q = solPont(p, x, y); if (q) return q; continue; }
        const [u, c] = local(p, x, y), bord = Math.abs(c) - p.larg / 2;
        if (u < -400 || u > p.L + 400 || bord > 60) continue;
        const du = clamp(u, 0, p.L), pp = pentePiste(p, du);
        Object.assign(r, { proche: true, hPiste: hauteur(p, du), pentePiste: [p.dir[0] * pp, p.dir[1] * pp] });
        if (u < -60 || u > p.L + 60) continue;
        let h = hauteur(p, u), pente = [p.dir[0] * pentePiste(p, u), p.dir[1] * pentePiste(p, u)]; const k = clamp((bord - 5) / 50, 0, 1), k2 = clamp((Math.max(-u, u - p.L) - 5) / 50, 0, 1);
        if (k2 > 0) { h = lerp(h, h0, k2); pente = pente.map((q, i) => lerp(q, r.pente[i], k2)); } // après le bout, on rejoint le vrai terrain, sans marche
        if (bord <= 5) { // sur la piste : axe et écart, dans le sens où l'on roule
          const envers = Math.abs(ecart(p.axe, vol?.cap ?? p.axe)) > 90;
          return { h, pente, piste: { p, u, sens: envers ? 1 : 0, axe: envers ? (p.axe + 180) % 360 : p.axe, cote: envers ? -c : c }, eau: false, proche: true, hPiste: h, pentePiste: pente };
        }
        r = { ...r, h: lerp(h, r.h, k), pente: pente.map((q, i) => lerp(q, r.pente[i], k)), eau: r.eau && k > 0.9 };
      }
      return r;
    },
    forces: (v, Fo, dt) => forcesPont(v, Fo, dt),
  };
  let dernierSol = 0;
  // Hauteur du sol, lissée près des pistes : pour les voies de circulation
  function lisse(x, y) {
    let h = h12(x, y); if (h == null) return null;
    for (const { pistes } of decors.values()) for (const p of pistes) {
      if (!p.k || p.pont) continue;
      const [u, c] = local(p, x, y), bord = Math.max(Math.abs(c) - p.larg / 2, -u, u - p.L);
      if (bord < 260) h = lerp(hauteur(p, u), h, clamp((bord - 20) / 240, 0, 1));
    }
    return h;
  }

  // Là où les bâtiments sont dessinés à la main, ceux de la carte ne le sont pas
  const zones = () => { const a = window.ALTIPORT && aeros?.find((q) => q.code === ALTIPORT.CODE), p = a && creePiste(a.pistes[0]); return p ? [ALTIPORT.ZONE.map(([u, c]) => point(p, u, c))] : []; };
  const surPiste = (x, y) => { for (const { pistes } of decors.values()) for (const p of pistes) { const [u, c] = local(p, x, y); if (u > 0 && u < p.L && Math.abs(c) < p.larg / 2) return p.dir; } return null; };

  // ---------------------------------------------------------------------
  // Porte-avions : le pont, la catapulte et les brins d'arrêt
  // ---------------------------------------------------------------------
  const CROSSE = new Set(['delta', 'fighter2']); // Rafale et F/A-18 : ils existent en version marine
  const DOS = 4.4; // la crosse touche le pont à cette distance derrière le centre de l'avion
  let porte = null; // le navire en 3D, quand il est dessiné
  function solPont(p, x, y) {
    const [u, c] = local(p, x, y); if (Math.abs(u - 100) > 260 || Math.abs(c) > 90) return null;
    const N = PORTEAVIONS, [X, Y] = N.navire(u, c); if (!N.dedans(X, Y)) return null;
    const lance = Boolean(vol?.cata);
    return { h: N.H, pente: [0, 0], piste: { p, u, sens: 0, axe: lance ? N.CAP : p.axe, cote: lance ? X - N.CATA.x : c }, eau: false, proche: true, pont: true, hPiste: N.H, pentePiste: [0, 0] };
  }
  const lePont = () => decors.get('PONT')?.pistes[0] || null;
  // Appelé par vol.js à chaque pas de calcul
  function forcesPont(v, Fo, dt) {
    if (v.cata?.etat === 'tire') { // le chariot tire l'avion : 75 m pour dépasser sa vitesse de décollage
      const { cata } = v, d = [Math.sin(PORTEAVIONS.CAP * RAD), Math.cos(PORTEAVIONS.CAP * RAD)], F = Fo[0] * d[0] + Fo[1] * d[1], plus = Math.max(0, v.a.m * cata.A * Math.min(1, 0.4 + cata.t * 4) - F);
      Fo[0] += d[0] * plus; Fo[1] += d[1] * plus; cata.t += dt; cata.d += v.vsol * dt;
      if (cata.d > PORTEAVIONS.CATA.L || v.vsol > cata.V * 1.02) { v.cata = null; v.lance = true; }
      return;
    }
    if (v.brin) { // le câble freine de plus en plus fort, puis l'avion s'arrête net
      const { brin } = v; brin.d += v.vsol * dt;
      if (v.vsol < 1.4) { v.bloque = true; v.vel[0] = v.vel[1] = 0; return; }
      const f = (v.a.m * brin.A * Math.min(1, 0.3 + brin.d / 14)) / v.vsol; Fo[0] -= v.vel[0] * f; Fo[1] -= v.vel[1] * f; return;
    }
    const p = CROSSE.has(depart?.modele) && v.trainK > 0.9 && !v.cata && v.vsol > 18 ? lePont() : null; if (!p) { v.uCrosse = null; return; }
    const [u, c] = local(p, v.x, v.y), uc = u - DOS, avant = v.uCrosse; v.uCrosse = uc;
    if (avant == null || uc < 0 || uc > 90 || Math.abs(c) > p.larg / 2 + 1 || v.z - v.a.pattes - PORTEAVIONS.H > 0.75 || Math.abs(ecart(v.cap, p.axe)) > 25) return;
    const i = PORTEAVIONS.BRINS.findIndex((b) => avant < b && uc >= b);
    if (i >= 0) v.brin = { i, d: 0, A: (v.vsol * v.vsol) / (2 * 78), neuf: true, cote: c, vi: v.vi };
  }
  // Ce que fait le pont autour de l'avion : compte à rebours, vapeur, remise des gaz
  function viePont(dt) {
    const v = vol, { cata, brin } = v, N = window.PORTEAVIONS;
    if (cata && cata.etat !== 'tire') {
      v.bloque = true;
      if (v.gaz > 0.85 && v.N > 0.82) { if (cata.etat === 'pret') { cata.etat = 'compte'; cata.t = 0; bruits.coup(320, 0.5, 1.2); } cata.t += dt; if (cata.t > 1.7) { Object.assign(cata, { etat: 'tire', t: 0, d: 0 }); v.bloque = v.cale = false; bruits.coup(420, 2, 2.1); v.secoue = 0.8; } } else if (cata.etat === 'compte') cata.etat = 'pret';
    }
    if (effets && cata) { const k = cata.etat === 'tire' ? 2 : Math.random() < (cata.etat === 'compte' ? 0.5 : 0.12) ? 1 : 0, F = v.ax[0]; for (let i = 0; i < k; i++) { const d = cata.etat === 'tire' ? -Math.random() * v.vsol * 0.05 : Math.random() * 26 - 6; effets.grain([F[0] * d + Math.random() - 0.5, F[1] * d + Math.random() - 0.5, 0.15 - v.a.pattes], [(Math.random() - 0.5) * 2 - F[0] * 7, (Math.random() - 0.5) * 2 - F[1] * 7, 0.6 + Math.random() * 1.4], 1.4 + Math.random() * 1.4, 0.3, 2.4, [0.9, 0.92, 0.94], 0.2); } }
    if (brin?.neuf) { brin.neuf = false; v.gaz = Math.min(v.gaz, 1); bruits.coup(1500, 1.2, 0.9); v.secoue = 1; dis(`Brin n° ${brin.i + 1} accroché !`, 4); }
    if (brin && v.gaz > 0 && brin.d > 25) v.gaz = Math.max(0, v.gaz - dt * 1.6); // l'avion est tenu : le pilote coupe les gaz
    // Aucun brin pris : on remet les gaz et on repart. Avec l'aide, elle le fait elle-même
    if (v.sol && !brin && !cata && v.sous.pont && CROSSE.has(depart?.modele) && v.vsol > 30 && (v.uCrosse ?? 0) > N.BRINS[2] + 1 && !v.rate) { v.rate = true; if (choix.aide) { v.gaz = 1; v.frein = false; } dis(choix.aide ? 'Aucun brin accroché : gaz à fond, on repart !' : 'Aucun brin accroché : gaz à fond, vite !', 5); }
    if (!v.sol && v.h > 25) v.rate = false;
  }
  // La crosse : une barre rayée sous la queue, qui descend avec le train quand le navire est proche
  let crosse = null;
  function creeCrosse(THREE) {
    if (!CROSSE.has(vue.model)) return null;
    const l = 2.7, c = Object.assign(document.createElement('canvas'), { width: 4, height: 64 }), x = c.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#e9e9e6' : '#26282b'; x.fillRect(0, i * 8, 4, 8); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.CylinderGeometry(0.06, 0.075, l, 10).translate(0, -l / 2, 0), mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), pied = new THREE.BoxGeometry(0.22, 0.16, 0.34).translate(0, -l, 0), g = new THREE.Group();
    g.add(new THREE.Mesh(geo, mat), new THREE.Mesh(pied, mat)); g.position.set(0, -0.42, 1.95 - DOS); vue.root.add(g);
    return { g, l, k: 0, jette: [geo, mat, pied, t] };
  }
  function placeCrosse(dt) {
    if (!crosse) return;
    const p = lePont(), [u, c] = p ? local(p, vol.x, vol.y) : [0, 0], pres = p && !vol.cata && Math.hypot(u, c) < 9000 && (Boolean(vol.brin) || (u < 120 && Math.abs(ecart(vol.cap, p.axe)) < 50)), veut = vol.trainK > 0.5 && pres && !(vol.bloque && vol.brin) ? 1 : 0;
    crosse.k = lerp(crosse.k, veut, part(dt, 0.5)); crosse.g.visible = crosse.k > 0.03;
    const bas = Math.acos(clamp((vol.a.pattes - 0.42 - 0.06) / crosse.l, 0.2, 1)); crosse.g.rotation.x = lerp(Math.PI / 2, bas, crosse.k); // couchée sous la queue, puis baissée jusqu'au pont
  }

  // Lumières de piste
  function matFeux(THREE) {
    const beau = temps?.pret() ? temps : null;
    return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...(beau ? beau.partages() : {}), px: { value: 0.001 } }, vertexColors: true,
      // La nuit, les lumières ressortent ; dans la brume, elles percent plus loin que le sol. « nuit » : feux qui ne s'allument que dans le noir ou la brume
      vertexShader: `attribute float t; uniform float px; varying vec3 v; varying float a; ${beau ? `${METEO3D.GLSL.REGLAGES.replace(/precision[^;]*;/g, '')} ${METEO3D.GLSL.AIR}` : ''}
        void main() { vec4 q = modelViewMatrix * vec4(position, 1.); float d = max(-q.z, 1.), T = abs(t), b = 0., n = 0.; gl_Position = projectionMatrix * q; v = color; a = clamp(1.3 - d / 16000., .25, 1.);
          ${beau ? 'vec3 o = (modelMatrix * vec4(position, 1.)).xyz + mPhareP; b = mTau(o.z, length(o)); n = clamp(mNuit + .35 * smoothstep(1., 4., mAir.x * 1000.), 0., 1.); a *= exp(-b * .38) * (1. + .35 * n); if (T < 1.5) { float j = clamp(mNuit * 1.6 + smoothstep(.4, 2., mAir.x * 1000.), 0., 1.); a *= mix(.55 * smoothstep(5000., 1500., d), 1., j); T *= mix(.4, 1., j); }'  : ''}
          if (t < 0.) a *= n; gl_PointSize = clamp(T * 1.6 / (px * d), 2.4 + T, 16. + T * 6.) * (1. + .3 * n + .8 * smoothstep(.6, 3., b)); }`,
      fragmentShader: 'varying vec3 v; varying float a; void main() { float r = length(gl_PointCoord - .5) * 2., f = smoothstep(1., .1, r); if (f < .02) discard; gl_FragColor = vec4(v * (.75 + .9 * smoothstep(.5, 0., r)), f * a); }' });
  }

  // Dessin d'une piste : bitume, peinture, numéros et lumières, posés sur le profil
  function dessinePiste(THREE, p) {
    const g = new THREE.Group(), jette = [], w = p.larg / 2, dur = !p.herbe, beau = temps?.pret() ? temps : null; // beau : la météo éclaire et embrume la piste comme le sol
    const pos = (u, c, dz = 0) => [p.dir[0] * u + p.droite[0] * c, p.dir[1] * u + p.droite[1] * c, hauteur(p, u) + dz];
    const bande = (B, u0, u1, c0, c1, coul, a0 = 1, a1 = a0) => { // rectangle qui suit la pente
      const n = Math.max(1, Math.ceil(Math.abs(u1 - u0) / 60)), i0 = B.p.length / 3;
      for (let i = 0; i <= n; i++) { const u = lerp(u0, u1, i / n), a = lerp(a0, a1, i / n); B.p.push(...pos(u, c0), ...pos(u, c1)); B.c.push(...coul, a, ...coul, a); B.uv.push(0, u / 60, 1, u / 60); }
      for (let i = 0; i < n; i++) { const k = i0 + i * 2; B.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    };
    const maille = (B, mat, ordre) => {
      const G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 4)); G.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); G.setIndex(B.i);
      const m = new THREE.Mesh(G, mat); m.renderOrder = ordre; m.frustumCulled = false; g.add(m); jette.push(G, mat);
    };
    const vide = () => ({ p: [], c: [], uv: [], i: [] }), mat = (o) => { const q = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o }); return beau ? beau.habille(q) : q; };
    const fond = vide(), marques = vide(), blanc = [0.86, 0.87, 0.86], noir = [0.02, 0.02, 0.022];
    if (dur) {
      bande(fond, 0, p.L, -w, w, [1, 1, 1], 0.97);
      const t = new THREE.CanvasTexture(bitume()); t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; jette.push(t);
      maille(fond, mat({ map: t }), -12);
    } else { bande(fond, 0, p.L, -w, w, [0.36, 0.42, 0.2], 0.35); maille(fond, mat({}), -12); }
    const bords = [[0, 1, p.seuils[0]], [p.L, -1, p.seuils[1]]];
    if (dur) {
      const de = p.seuils[0], a = p.L - p.seuils[1], trait = clamp(p.larg / 50, 0.45, 0.9);
      for (const c of [-1, 1]) bande(marques, 0, p.L, c * (w - 1.4) - trait / 2, c * (w - 1.4) + trait / 2, blanc, 0.85);
      for (let u = de + 90; u < a - 90; u += 50) bande(marques, u, Math.min(u + 30, a - 80), -trait / 2, trait / 2, blanc, 0.9);
      for (const [u0, s, seuil] of bords) {
        const T = (d) => u0 + s * (seuil + d), n = p.larg >= 55 ? 8 : p.larg >= 40 ? 6 : p.larg >= 28 ? 4 : 2, l = (w - 3) / (n + 0.5);
        for (let i = 0; i < n; i++) for (const c of [-1, 1]) bande(marques, T(6), T(p.L > 1400 ? 36 : 22), c * (l * (i + 0.6)), c * (l * (i + 0.6) + l * 0.58), blanc, 0.92);
        if (p.L > 1400) {
          for (const c of [-1, 1]) bande(marques, T(300), T(345), c * w * 0.28, c * w * 0.28 + c * Math.min(8, w * 0.26), blanc, 0.92); // zone où l'on vise
          for (const [d, k] of [[150, 3], [450, 2], [600, 2], [750, 1]]) if (d < p.L * 0.42) for (let i = 0; i < k; i++) for (const c of [-1, 1]) bande(marques, T(d), T(d + 22), c * (w * 0.28 + i * 3.2), c * (w * 0.28 + i * 3.2 + 1.8), blanc, 0.88);
        }
        for (let d = seuil - 40; d > 10; d -= 60) for (const c of [-1, 1]) bande(marques, u0 + s * d, u0 + s * (d + 22), c * 2.4 - 0.4, c * 0.4 - 0.4 + 0.8, blanc, 0.8); // seuil décalé : flèches
        const g0 = Math.min(p.L * 0.12, 180), g1 = Math.min(p.L * 0.36, 850), m = (g0 + g1) / 2; // gomme laissée par les pneus
        for (const c of [-1, 1]) { bande(marques, T(g0), T(m), c * w * 0.1, c * w * 0.34, noir, 0, 0.42); bande(marques, T(m), T(g1), c * w * 0.1, c * w * 0.34, noir, 0.42, 0); }
      }
    } else for (let u = 0; u <= p.L + 1; u += p.L / Math.round(p.L / 90)) for (const c of [-1, 1]) bande(marques, u - 1.5, u + 1.5, c * w - 0.6, c * w + 0.6, blanc, 0.95);
    maille(marques, mat({}), -11);
    // Numéros, lisibles en arrivant
    if (dur) bords.forEach(([u0, s, seuil], i) => {
      const t = new THREE.CanvasTexture(numero(p.noms[i])); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const H = clamp(p.larg * 0.42, 7, 20), d = u0 + s * (seuil + (p.L > 1400 ? 42 : 25)), B = vide(), q = H * 0.5, i0 = [pos(d, -s * q), pos(d, s * q), pos(d + s * H * 1.5, -s * q), pos(d + s * H * 1.5, s * q)];
      B.p.push(...i0.flat()); B.uv.push(0, 0, 1, 0, 0, 1, 1, 1); B.c.push(...Array(4).fill([1, 1, 1, 0.92]).flat()); B.i.push(0, 1, 2, 1, 3, 2);
      jette.push(t); maille(B, mat({ map: t }), -10);
    });
    // Lumières : bords blancs, entrée verte, bout rouge, rampe d'approche et PAPI (4 feux qui disent si l'on est trop haut ou trop bas)
    const F = { p: [], c: [], t: [] }, feu = (q, c, t) => { F.p.push(...q); F.c.push(...c); F.t.push(t); };
    if (dur) {
      for (let u = 0; u <= p.L + 1; u += p.L / Math.round(p.L / 60)) for (const c of [-1, 1]) feu(pos(u, c * (w + 1.5), 0.5), u < p.seuils[0] || u > p.L - p.seuils[1] ? [1, 0.55, 0.2] : [1, 0.93, 0.75], 0.7);
      for (const [u0, s, seuil] of bords) {
        if (p.L > 1700) for (let d = seuil + 15; d < p.L / 2; d += 30) { const reste = p.L - d; feu(pos(u0 + s * d, 0, 0.3), [1, 0.95, 0.85], reste < 900 ? 0.5 : -0.5); if (d < seuil + 900) for (const c of [-1, 1]) for (const e of [9, 11.5]) feu(pos(u0 + s * d, c * e, 0.3), [1, 0.94, 0.82], -0.45); } // axe et zone de toucher, la nuit
        for (let i = -6; i <= 6; i++) feu(pos(u0 + s * seuil, (i / 6) * w, 0.4), [0.15, 1, 0.45], 0.8);
        if (p.L < 1600) continue;
        const sol0 = hauteur(p, u0);
        for (let d = 60; d <= 720; d += 60) for (const c of d === 300 ? [-12, -8, -4, 0, 4, 8, 12] : [-2, 0, 2]) { const [x, y] = point(p, u0 - s * d, c); feu([p.dir[0] * (u0 - s * d) + p.droite[0] * c, p.dir[1] * (u0 - s * d) + p.droite[1] * c, Math.max(sol0 - 8, h12(x, y) ?? sol0) + 1.5], [1, 0.96, 0.85], 0.9); }
      }
    }
    p.papi = [];
    bords.forEach(([u0, s, seuil], sens) => { for (let i = 0; i < 4; i++) { p.papi.push({ sens, i, k: F.t.length }); feu(pos(u0 + s * (seuil + vise(p)), -s * (w + 12 + i * 8), 0.8), [1, 1, 1], 2); } });
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.Float32BufferAttribute(F.p, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(F.c, 3)); G.setAttribute('t', new THREE.Float32BufferAttribute(F.t, 1));
    const M = matFeux(THREE);
    const pts = new THREE.Points(G, M); pts.frustumCulled = false; pts.renderOrder = -9; g.add(pts); jette.push(G, M);
    g.traverse((o) => o.layers.set(1)); // dessinées avant les nuages (voir suivi3d.js)
    Object.assign(p, { groupe: g, feux: M, geoFeux: G, jette });
    return g;
  }
  const plane = () => Boolean(depart?.defi?.panne || (panne && vol?.panne)); // plus de moteur : l'approche se fait en planant, donc plus raide et plus près
  const pente = (p) => (p.pont ? PORTEAVIONS.PENTE : plane() ? 7 : 3); // pente d'approche, en degrés
  const vise = (p) => (p.pont ? PORTEAVIONS.VISE : p.L > 1800 ? 300 : p.L > 1000 ? 180 : 70); // où l'on vise, en mètres après l'entrée de piste
  let imgBitume = null;
  function bitume() {
    if (imgBitume) return imgBitume;
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 512 }), x = c.getContext('2d');
    x.fillStyle = '#4b4e51'; x.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 9000; i++) { const v = 58 + Math.random() * 46; x.fillStyle = `rgba(${v},${v + 2},${v + 4},.35)`; x.fillRect(Math.random() * 256, Math.random() * 512, 1 + Math.random() * 1.6, 1 + Math.random() * 4); }
    for (let i = 0; i < 26; i++) { const v = Math.random() > 0.5 ? 30 : 120, X = Math.random() * 256; x.fillStyle = `rgba(${v},${v},${v},.05)`; x.fillRect(X, 0, 4 + Math.random() * 26, 512); }
    x.strokeStyle = 'rgba(25,26,28,.4)'; x.lineWidth = 1; for (const X of [64, 128, 192]) { x.beginPath(); x.moveTo(X, 0); x.lineTo(X, 512); x.stroke(); }
    return (imgBitume = c);
  }
  function numero(nom) {
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 384 }), x = c.getContext('2d'), [, n, l] = /^(\d+)(\w?)/.exec(nom);
    x.fillStyle = '#e4e6e4'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 210px "IBM Plex Sans", system-ui, sans-serif'; x.fillText(n, 128, l ? 270 : 200, 240);
    if (l) { x.font = '700 150px "IBM Plex Sans", system-ui, sans-serif'; x.fillText(l, 128, 96); }
    return c;
  }

  // Couloir d'approche : des cadres à traverser, sur la pente de 3°
  function dessineCouloir(THREE, p, sens) {
    const g = new THREE.Group(), s = sens ? -1 : 1, u0 = (sens ? p.L : 0) + s * (p.seuils[sens] + vise(p)), z0 = hauteur(p, u0), coul = new THREE.Color('#37d6ff');
    for (let d = 700; d <= 9100; d += 700) {
      const r = O.makeRibbon(THREE, 1.5), l = (p.pont ? 11 : 26) + d * 0.016, h = (p.pont ? 7 : 13) + d * 0.008, z = z0 + d * Math.tan(pente(p) * RAD) + vol.a.pattes, u = u0 - s * d;
      const q = (c, dz) => ({ x: p.dir[0] * u + p.droite[0] * c, y: p.dir[1] * u + p.droite[1] * c, z: z + dz, c: coul, a: 0.85 });
      r.setPoints([q(-l, -h), q(l, -h), q(l, h), q(-l, h), q(-l, -h)]);
      r.renderOrder = -5;
      g.add(r);
    }
    return g;
  }
  function jetteGroupe(g) { g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); g.removeFromParent(); }

  // Aéroports proches : leurs pistes apparaissent quand on approche, et s'effacent derrière
  function decor(a) {
    let d = decors.get(a.code);
    if (!d) { d = { a, pistes: a.pistes.map(creePiste) }; if (a.pont) for (const p of d.pistes) Object.assign(p, { pont: true, k: [PORTEAVIONS.H, 0, 0, 0] }); if (window.ALTIPORT?.CODE === a.code) d.pistes[0].altiport = true; decors.set(a.code, d); }
    return d;
  }
  // Renvoie « true » s'il reste des pistes à dessiner : pendant le vol, une seule à la fois, pour que l'image ne se fige pas
  function majDecors() {
    if (!vue) return false;
    let faites = 0, reste = false;
    const lat = O.latOf(vol.y), lon = O.lonOf(vol.x);
    const pres = aeros.filter((a) => Math.abs(a.lat - lat) < 0.16).map((a) => [metres(lat, lon, a.lat, a.lon), a]).filter(([d]) => d < 16000).sort((a, b) => a[0] - b[0]).slice(0, 3);
    for (const [, a] of pres) decor(a);
    for (const [code, d] of decors) {
      if (d.a !== cible?.a && metres(lat, lon, d.a.lat, d.a.lon) > 26000) { for (const p of d.pistes) if (p.groupe) { jetteGroupe(p.groupe); for (const j of p.jette) j.dispose(); if (p.pont) porte = null; } decors.delete(code); continue; }
      for (const p of d.pistes) {
        if (!p.groupe && profil(p)) {
          if (faites && enVol) { reste = true; continue; }
          vue.scene.add((p.pont ? dessinePont : p.altiport ? dessineAltiport : dessinePiste)(vue.THREE, p)); faites++;
        }
        if (p.groupe) p.cache = masque(p);
        if (p.groupe && p.altiport) finitAltiport(p);
      }
    }
    return reste;
  }
  // Megève : piste, parking et bâtiments mesurés sur place (altiport.js)
  const petitEcran = () => Math.min(innerWidth, innerHeight) < 600;
  function hautPres(p, u, c) { // altitude du sol autour de la piste : lisse sur la piste, puis celle du relief
    const h = h12(...point(p, u, c)); return h == null ? null : lerp(hauteur(p, u), h, clamp((Math.max(Math.abs(c) - p.larg / 2, -u, u - p.L) - 5) / 50, 0, 1));
  }
  function dessineAltiport(THREE, p) {
    const S = ALTIPORT.sol(THREE, { p, O, meteo: temps?.pret() ? temps : null, haut: (u, c) => hautPres(p, u, c), mobile: petitEcran() }), M = matFeux(THREE), G = new THREE.BufferGeometry(), P = [], C = [], T = [];
    // En vrai, il n'y a pas de lumières et l'altiport ferme la nuit. On en ajoute quelques-unes, visibles seulement dans le noir ou la brume
    for (let u = p.seuils[0]; u <= p.L + 1; u += 45.2) for (const c of [-10.5, 10.5]) { P.push(p.dir[0] * u + p.droite[0] * c, p.dir[1] * u + p.droite[1] * c, hauteur(p, u) + 0.5); C.push(1, 0.93, 0.75); T.push(-0.7); }
    G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setAttribute('t', new THREE.Float32BufferAttribute(T, 1));
    const feux = new THREE.Points(G, M); feux.frustumCulled = false; feux.renderOrder = -9; S.g.add(feux); S.jette.push(G, M); S.g.traverse((o) => o.layers.set(1));
    const credit = Object.assign(document.createElement('span'), { innerHTML: ` | ${ALTIPORT.COPIE}` }); document.querySelector('.v3d-attrib')?.append(credit); S.jette.push({ dispose: () => credit.remove() });
    Object.assign(p, { groupe: S.g, feux: M, geoFeux: G, jette: S.jette, papi: [], alti: { pose: S.pose, posee: false, b: null } });
    return S.g;
  }
  function finitAltiport(p) { // les bâtiments attendent que tout le relief soit là
    const { alti } = p; if (!alti.posee) alti.posee = alti.pose();
    if (!alti.posee || alti.b || !ville || !temps?.pret()) return;
    const b = (alti.b = ALTIPORT.construit(vue.THREE, { p, ville, haut: (u, c) => hautPres(p, u, c), mobile: petitEcran() })), lache = trafic?.gare(b.avions.map((q) => { const [x, y] = point(p, q.u, q.c); return { ...q, x, y }; }));
    p.jette.push({ dispose() { lache?.(); for (const j of b.jette) j.dispose(); alti.b = null; } });
  }
  function dessinePont(THREE, p) {
    const M = matFeux(THREE); for (const l of [vue.sun, vue.hemi]) { l.layers.enable(1); l.layers.enable(2); } // le navire est dessiné à part : les lumières doivent l'éclairer aussi
    porte = PORTEAVIONS.construit(THREE, { p, meteo: temps?.pret() ? temps : null, mobile: Math.min(innerWidth, innerHeight) < 600, feux: M });
    if (vue.copie) porte.gare(vue.copie, vol.a.pattes);
    Object.assign(p, { groupe: porte.g, feux: M, jette: porte.jette, papi: [] });
    return porte.g;
  }
  // Une montagne entre l'avion et la piste ? Alors on ne dessine pas la piste (elle se verrait à travers)
  function masque(p) {
    const [x, y] = point(p, p.L / 2), z = hauteur(p, p.L / 2), d = Math.hypot(x - vol.x, y - vol.y) / O.perMetre(O.latOf(vol.y));
    if (d > 8000 && (vol.z - z) / d < 0.02) return true; // rasante et lointaine : elle flotterait au-dessus de l'horizon
    for (let i = 1; i < 14; i++) { const k = i / 14, h = O.groundAt(lerp(vol.x, x, k), lerp(vol.y, y, k)); if (h != null && h > lerp(vol.z, z, k) + 25) return true; }
    return false;
  }
  function placeDecors() {
    const s = O.perMetre(O.latOf(vol.y));
    const place = (g, p) => { g.position.set((p.ax - vol.x) / s, -(p.ay - vol.y) / s, -vol.z); g.scale.set(p.s / s, p.s / s, 1); };
    for (const { pistes } of decors.values()) for (const p of pistes) {
      if (!p.groupe) continue;
      p.groupe.visible = !p.cache;
      place(p.groupe, p);
      p.feux.uniforms.px.value = O.pixel() / Math.min(devicePixelRatio || 1, 2);
      if (p.pont) { placePont(p); continue; }
      if (p.alti?.b) { place(p.alti.b.g, p); p.alti.b.maj(depart?.meteo); }
      const C = p.geoFeux.attributes.color, [u, c] = local(p, vol.x, vol.y);
      for (const f of p.papi) { // blanc : trop haut pour ce feu ; rouge : trop bas
        const s0 = f.sens ? -1 : 1, d = s0 * ((f.sens ? p.L : 0) + s0 * (p.seuils[f.sens] + vise(p)) - u), a = Math.atan2(vol.z - vol.a.pattes - hauteur(p, f.sens ? p.L : 0), Math.hypot(d, c)) / RAD, on = d > 0;
        const haut = a > [3.5, 3.17, 2.83, 2.5][f.i];
        C.setXYZ(f.k, on ? 1 : 0, on && haut ? 1 : 0, on && haut ? 0.95 : on ? 0.08 : 0);
      }
      C.needsUpdate = true;
    }
    if (couloir) {
      place(couloir.g, couloir.p);
      const [u] = local(couloir.p, vol.x, vol.y), s0 = couloir.sens ? -1 : 1, d = s0 * ((couloir.sens ? couloir.p.L : 0) - u);
      couloir.g.visible = !couloir.p.cache && !vol.sol;
      couloir.g.children.forEach((r, i) => { const di = 700 * (i + 1) - vise(couloir.p); r.visible = d > di + 40; r.material.uniforms.px.value = O.pixel(); });
    }
  }

  function placePont(p) {
    const [u, c] = local(p, vol.x, vol.y), N = PORTEAVIONS, d = N.VISE - u, { brin } = vol, fige = pause || attente;
    const q = brin ? N.navire(u - DOS, c) : null;
    porte.maj(fige ? 0 : 1 / 60, { angle: Math.atan2(vol.z - vol.a.pattes - N.H, Math.max(1, d)) / RAD, visible: d > 0 && Math.abs(c) < d * 0.6 + 20, brin: brin && !brin.fini ? { i: brin.i, X: q[0], Y: q[1], Z: N.H + 0.14 } : null, catapulte: Boolean(vol.cata), nuit: temps?.pret() ? temps.ici.nuit : 0, loin: Math.hypot(d, c) });
  }

  // Piste visée : sert au guide, à la flèche et aux conseils
  let cible = null, couloir = null;
  function viser(a, p, sens) {
    if (couloir) { jetteGroupe(couloir.g); couloir = null; }
    cible = a ? { a, p, sens } : null;
  }
  function guide() { // touche L : la piste la plus pratique autour de l'avion
    if (cible?.montre) { viser(null); return dis('Guide d\'atterrissage arrêté.', 3); }
    const lat = O.latOf(vol.y), lon = O.lonOf(vol.x), besoin = pisteMini(vol.a);
    const L = aeros.filter((a) => Math.abs(a.lat - lat) < 3).map((a) => [metres(lat, lon, a.lat, a.lon), a]).filter(([d, a]) => d < 150000 && (a.pont ? CROSSE.has(depart.modele) : a.pistes.some((p) => longueur(p) >= besoin))).sort((x, y) => x[0] - y[0]);
    if (!L.length) return dis('Aucune piste assez longue à moins de 150 km.', 5);
    const a = L[0][1], d = decor(a), p = d.pistes.find((q) => q.pont || q.L >= besoin);
    // Le bout le plus en face : l'avion doit arriver de l'extérieur de la piste
    const note = [0, 1].map((s) => { const [x, y] = point(p, s ? p.L : 0), vers = Math.atan2((x - vol.x) * 1, -(y - vol.y)) / RAD; return Math.abs(ecart(vers, s ? p.axe + 180 : p.axe)); });
    const sens = p.pont || note[0] <= note[1] ? 0 : 1;
    viser(a, p, sens); cible.montre = true;
    dis(`Guide vers ${p.pont ? 'le porte-avions' : `la piste ${p.noms[sens]} de ${a.ville}`}. Suis la flèche, puis passe dans les cadres bleus.`, 7);
  }
  // Où l'on est par rapport à la piste visée
  function versPiste() {
    if (!cible?.p.k) return null;
    const { p, sens } = cible, s = sens ? -1 : 1, [u, c] = local(p, vol.x, vol.y), seuil = (sens ? p.L : 0) + s * p.seuils[sens], u0 = seuil + s * vise(p);
    const d = s * (u0 - u), h = vol.z - vol.a.pattes - hauteur(p, u0), axe = sens ? (p.axe + 180) % 360 : p.axe;
    // En face de la piste : viser la piste. Sinon, faire le tour : s'éloigner jusqu'à un point dans l'axe, puis revenir
    const loin = Math.hypot(d, c), tourne = Math.abs(ecart(vol.cap, axe)), angle = Math.atan2(h, Math.max(1, d)) / RAD, D = plane() ? 1500 : Math.min(9000, 3500 + vol.a.vref * 35);
    const enFace = d > 0 && Math.abs(c) < d * 0.28 && tourne < 70 && (angle < (plane() ? 16 : 7) || d < 700) || d > -p.L * 0.5 && d <= 0 && h < 45 && tourne < 30 && Math.abs(c) < p.larg * 1.5, assez = d > D * (tourne < 90 ? 0.45 : 0.8);
    const [tx, ty] = enFace && (d < 1500 || Math.abs(c) < 40) ? point(p, u0) : point(p, u0 - s * (enFace || assez ? d * 0.6 : D));
    const cap = Math.atan2(tx - vol.x, -(ty - vol.y)) / RAD;
    return { p, d, cote: s * c, h, axe, loin, enFace, angle: angle - pente(p) + 3, bonne: hauteur(p, u0) + D * Math.tan(pente(p) * RAD), tourne: ecart(vol.cap, cap), seuil: s * (seuil - u) };
  }

  // =====================================================================
  // Le vol
  // =====================================================================
  let vol = null, vue = null, ui = null, depart = null, tour = 0, pause = false, attente = false, bilan = null, lent = 0, fixe = false, ouvert = false, enVol = false; // enVol : le voile de départ est levé
  const tenu = { x: 0, y: 0 };
  let pieds = false, compense = false; // la personne se sert-elle du palonnier, du compensateur ?
  const touches = new Set(), doigt = { x: 0, y: 0, on: false, frein: false };

  // Flamme de la postcombustion des chasseurs : elle s'allume au-delà de 90 % de régime, comme la poussée dans vol.js
  // Tuyères : [écart à l'axe (un par réacteur d'un même côté), hauteur, distance derrière le centre, rayon], en mètres, d'après les plans d'outils/chasse/
  // et d'outils/modeles3d.mjs (B-1). Celles du F-22 sont plates : [demi-largeur, demi-hauteur] au lieu du rayon. Si un modèle change, vérifier ici
  const TUYERES = { delta: [0.738, 0.115, 5.39, 0.33], fighter2: [0.5, -0.155, 6.8, 0.33], f15: [0.7, -0.33, 7.04, 0.44], mirage2000: [0, 0.432, 5.86, 0.44], fighter: [0, 0.01, 5.76, 0.4], typhoon: [0.5, 0.09, 5.62, 0.3], f35: [0, -0.04, 5.16, 0.42], f22: [0.715, -0.13, 5.66, [0.5, 0.185]], t38: [0.238, -0.068, 5.75, 0.18], b1: [[2.95, 4.45], -1.65, 9.65, 0.5] };
  let flamme = null, FL = 0;
  function creeFlamme(THREE, modele, a, root) {
    const q = TUYERES[modele]; if (!q || !a.Tpc) return null;
    const [x, y, z, taille] = q, [A, B] = [taille].flat().length > 1 ? taille : [taille, taille], plat = A !== B, R = (A + B) / 2, carre = plat ? 0.4 : 1; // carre : 1 pour un rond, plus petit pour un rectangle aux coins ronds
    const places = [x].flat().flatMap((e) => (e ? [e, -e] : [0])), g = new THREE.Group(), l = R * 15, geo = new THREE.CylinderGeometry(1, 1, 1, 24, 24, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 }, nuit: { value: 0 }, R: { value: R }, AB: { value: [A, B] }, carre: { value: carre }, l: { value: l } },
      vertexShader: `uniform float R, l, k, t, carre; uniform vec2 AB; varying float u; varying vec3 n, d;
        void main() { u = -position.z; vec2 r = mix(AB, vec2(R), u) * mix(.92, .12, pow(u, 1.25)) * (1. + .1 * sin(u * 34.) * (1. - u) + .05 * sin(t * 61. + u * 40.)); vec2 p = sign(position.xy) * pow(abs(position.xy), vec2(mix(carre, 1., u))); vec4 q = modelViewMatrix * vec4(p * r, -u * l * (.55 + .45 * k) * (1. + .05 * sin(t * 47.)), 1.);
          n = normalize(normalMatrix * vec3(position.xy / mix(AB, vec2(R), u), 0.)); d = normalize(q.xyz); gl_Position = projectionMatrix * q; }`,
      fragmentShader: `uniform float k, t, nuit; varying float u; varying vec3 n, d;
        void main() { float c = pow(abs(dot(normalize(n), d)), 1.4), choc = pow(.5 + .5 * cos(u * 34.), 3.) * smoothstep(.75, .1, u);
          vec3 f = mix(vec3(.55, .6, 1.), vec3(1., .5, .2), smoothstep(.02, .4, u)) + vec3(1., .75, .45) * choc * 1.3;
          gl_FragColor = vec4(f * c * pow(1. - u, 1.5) * smoothstep(0., .1, k) * (.5 + .5 * k) * mix(.75, 1.15, nuit), 1.); }` });
    for (const e of places) { const m = new THREE.Mesh(geo, mat); m.position.set(e, y, -z); m.frustumCulled = false; m.renderOrder = 6; g.add(m); }
    // Lueur au fond de la tuyère, visible de derrière
    const fond = new THREE.CircleGeometry(1, 24).rotateY(Math.PI), rouge = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    fond.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: fond.attributes.position.count }, (_, i) => (i ? [0.62, 0.16, 0.04] : [1, 0.8, 0.5])).flat(), 3)); // plus clair au centre
    { const P = fond.attributes.position, coin = (v) => Math.sign(v) * Math.abs(v) ** carre; for (let i = 0; i < P.count; i++) P.setXY(i, coin(P.getX(i)) * A * 0.95, coin(P.getY(i)) * B * 0.95); }
    for (const e of places) { const m = new THREE.Mesh(fond, rouge); m.position.set(e, y, -z + (plat ? 0.5 : 0.05)); m.renderOrder = 5; g.add(m); }
    root.add(g);
    return { g, mat, rouge, jette: [geo, mat, fond, rouge] };
  }
  function brule(dt) {
    if (flamme === null && vue.root) flamme = creeFlamme(vue.THREE, vue.model, vol.a, vue.root) || false;
    if (!flamme) return;
    FL = pause ? FL : lerp(FL, clamp((vol.N - 0.9) / 0.1, 0, 1), part(dt, 0.12));
    regleFlamme(flamme, FL);
  }
  function regleFlamme(f, k) {
    f.g.visible = k > 0.01; f.rouge.opacity = k * 0.9;
    if (f === flamme) for (const o of f.g.children) o.visible = !vol.ko.moteurs || (vol.ko.moteurs.length < 2 ? vol.ko.moteurs[0] : vol.ko.moteurs[Math.floor(((vol.ko.moteurs.length - 1) * (1 - Math.sign(o.position.x))) / 2)]) > 0.6; // un réacteur mort n'a plus de flamme
    const u = f.mat.uniforms; u.k.value = k; u.t.value = pause ? 0 : performance.now() / 1000 % 60; u.nuit.value = temps?.pret() ? temps.ici.nuit ?? 0 : 0;
  }

  const pilote = {
    fiche: {},
    debut(pose, view) {
      vue = view; flamme = null; FL = 0; sang = passe = 0; haut = null; ailleurs = null; if (EXT !== 'suite') EXT = 'suite';
      fixe = vol.a.fixe = !view.gear.length;
      vol.a.pattes = view.legs;
      if (vol.sol) vol.z = monde.sol(vol.x, vol.y).h + vol.a.pattes;
      pose.hdg = vol.cap;
      view.copie = CROSSE.has(view.model) ? view.root.clone(true) : null; crosse = creeCrosse(view.THREE); // copie : les avions garés sur le porte-avions
      pieces = window.GOUVERNES?.monte(view.THREE, view, vol.a);
      if (temps?.pret()) { temps.averse(view.scene); regleTemps(true); }
      if (ville && window.TRAFIC && temps?.pret()) trafic = TRAFIC.cree(view.THREE, view.L3, { O, ville, meteo: temps, mobile: Math.min(innerWidth, innerHeight) < 600, sol: lisse, sauf: depart.direct ? depart.hex : '' });
      effets = window.SENSATIONS?.cree(view.THREE, view, { O, mobile: Math.min(innerWidth, innerHeight) < 600 }) || null;
      braises = window.SENSATIONS?.cree(view.THREE, { scene: view.scene, m: view.m }, { O, mobile: Math.min(innerWidth, innerHeight) < 600, seul: true, nb: Math.min(innerWidth, innerHeight) < 600 ? 1800 : 6000 }) || null;
      dessin = window.PANNES?.dessine({ THREE: view.THREE, view, a: vol.a, grains: braises, tuyeres: vol.a.Tpc || vol.a.g > 5 ? TUYERES[view.model] : null }) || null;
      montrePose(pose, 0);
    },
    avance(dt, pose) {
      if (!vol) return;
      commandes(dt);
      if (!pause && !attente && !bilan?.arret) {
        const n = Math.max(1, Math.ceil(dt * 120));
        for (let i = 0; i < n; i++) VOL.pas(vol, dt / n);
        evenements(); leconVirage(dt); leconFranc(dt); if (defi) suisDefi(dt); if (duel && !bilan?.arret) suisDuel(dt); if (pat && !bilan?.arret) suisPat(dt); if (panne && !bilan?.arret) suisPanne(dt);
      }
      if (accident) suisAccident(dt);
      montrePose(pose, dt);
      if (!pause && !attente && !bilan?.arret) viePont(dt);
      brule(dt); corps(dt); placeCrosse(dt);
      effets?.maj(vol, dt, { fige: pause || attente || Boolean(bilan?.arret), nuit: temps?.pret() ? temps.ici.nuit : 0, humide: temps?.pret() ? clamp(temps.ici.pluie + temps.ici.dans + temps.ici.couvre * 0.45, 0, 1) : 0 });
      if (!accident) { const fige = pause || attente || Boolean(bilan?.arret), nuit = temps?.pret() ? temps.ici.nuit : 0; braises?.maj(vol, dt, { fige, nuit }); dessin?.maj(panne, vol, dt, { fige, nuit }); } // pendant un accident, accident.js s'en charge
      placeDecors(); if (defi?.anneaux && !defi.g && vue.scene) vue.scene.add(DEFIS.dessine(vue.THREE, defi));
      defi?.place?.(vol, temps?.pret() ? temps.ici.nuit : 0);
      const t = performance.now();
      ville?.place(vol, dt, O.pixel()); trafic?.place(vol, dt, O.taille()); if (duel) animeLui(dt); pat?.vue.souffle(vol, dt, { fige: pause || attente || Boolean(bilan?.arret), nuit: 0, coupe: pat.coupe });
      if (t - lent > 700) { ville?.maj({ x: vol.x, y: vol.y, h: vol.h, cap: vol.sol ? vol.cap : vol.route }); lent = majDecors() ? t - 600 : t; if (cible?.montre && !couloir && cible.p.k) { couloir = { p: cible.p, sens: cible.sens, g: dessineCouloir(vue.THREE, cible.p, cible.sens) }; vue.scene.add(couloir.g); } relief(); placeDecors(); } // placés tout de suite : une piste toute neuve apparaîtrait une image sur l'avion
      if (!ditTrafic && !duel && !pat && vol.h > 350 && t > dit.fin && !attente) { ditTrafic = true; const n = trafic?.combien() || 0; if (n) dis(n > 1 ? `Autour de toi : ${n} vrais avions, en direct.` : 'Autour de toi : un vrai avion, en direct.', 6); }
      instruments(t);
      bruits.maj();
    },
    // Météo visible (meteo3d.js) : créée avec la vue, puis tenue à jour après chaque mouvement de caméra
    meteo(THREE) {
      temps = METEO3D.cree(THREE, { mobile: Math.min(innerWidth, innerHeight) < 600 });
      temps.tonnerre((d) => setTimeout(() => bruits.tonnerre(d), Math.min(9000, d / 0.34)));
      ville = window.VILLE ? VILLE.cree(THREE, { O, meteo: temps, mobile: Math.min(innerWidth, innerHeight) < 600, photo: BASEMAPS.satellite.layers[0].url, sol: lisse, piste: surPiste, sauf: zones() }) : null;
      return temps;
    },
    cache() { // écran tactile : hauteurs prises par les valeurs, en haut, et par les boutons, en bas (ailleurs, ils s'effacent)
      if (!ui || matchMedia('(hover: hover) and (pointer: fine) and (min-width: 761px) and (min-height: 481px)').matches) return [0, 0]; // même règle que simulateur.css
      const r = ui.r.getBoundingClientRect(), q = (s) => ui.r.querySelector(s).getBoundingClientRect(), a = q('.sm-vals').bottom - r.top, b = r.bottom - q('.sm-cmds').top;
      return a + b < r.height * 0.7 ? [a, b] : [0, 0];
    },
    voisins: () => { const L = trafic?.voisins() || null; if (pat) return [...(L || []), ...pat.vue.autres.map(({ v }) => ({ nom: 'PATROUILLE', e: v.r[0], n: v.r[1], dh: v.r[2] / FT, vs: (v.vz / FT) * 60, cap: v.cap }))]; if (!duel) return L; const { lui, E } = duel; return [...(L || []), { nom: 'ADVERSAIRE', e: E.r[0], n: E.r[1], dh: E.r[2] / FT, vs: (lui.vz / FT) * 60, cap: lui.cap }]; }, // vrais avions autour, pour le radar du cockpit
    image: (camera) => (pat ? reperePat(camera) : repereDuel(camera)),
    ville: () => ville, // immeubles, aérogares et arbres (ville.js)
    // Ce que font les commandes du poste de pilotage (cockpit.js) et les voyants
    commandes(poste) {
      const v = vol, { a } = v, t = performance.now(), un = (q) => clamp(q, -1, 1);
      // Minimanche électrique (Airbus, chasseurs) : il ne bouge que sous la main du pilote. Ailleurs, le volant est relié aux gouvernes : il bouge aussi quand l'aide les règle
      const relie = poste !== 'airbus' && poste !== 'chasse', al = attente || pause || bilan?.arret ? '' : alerte(), rouge = Boolean(al) && (danger || v.plein || v.tropLent || v.vi > a.vmax), bas = v.z < 3048;
      return {
        roulis: un(relie && !v.sol ? v.da + v.sx * 0.3 : v.sx), tangage: un(relie ? (v.de - v.tr) * 1.2 + v.sy * 0.5 : v.sy), lacet: un(v.sol ? v.braque * 1.6 + v.dr : relie ? v.dr * 1.6 : v.sp),
        roue: v.sol ? un(v.braque) : 0, vibre: relie && v.tropLent && !pause ? Math.sin(t * 0.085) : 0, trim: v.tr,
        gaz: poste === 'airbus' && (v.auto || v.plein) ? 0.72 : v.gaz, inverse: v.inverse, // Airbus : vitesse automatique, les manettes restent dans leur cran
        noir: Boolean(panne?.noir), vies: v.ko.moteurs, volets: v.volets, train: v.train || fixe ? 1 : 0, aero: v.sol ? (poste === 'airbus' ? 0 : v.aero) : v.aero > 0.02 ? (v.aero / 0.6) * (poste === 'airbus' ? 1 : 0.75) : relie && a.aero && v.trainK > 0.5 ? 0.25 : 0,
        freins: v.sol ? v.freinK : 0, parc: v.cale ? 1 : 0, auto: v.auto || 0, phares: bas ? 1 : 0, eclats: v.sol && !v.sous.piste ? 0 : 1, feux: 1, roulage: v.sol ? 1 : 0, ceintures: bas || v.secoue > 0.3 ? 1 : 0,
        N: v.N, gazN: v.plein ? 1 : v.gaz, pc: Boolean(a.Tpc && v.N > 0.9), moteurs: a.moteurs, helice: !a.wn ? 0 : a.famille === 'leger' ? 1 : 2, voletsK: v.voletsK, aeroK: v.aero, message: al,
        feux: { alarme: rouge && t % 640 < 400, attention: Boolean(al) && (poste !== 'airbus' || !rouge), aide: v.aide && !v.sol, auto: Boolean(v.auto), decel: v.sol && v.frein && v.V > 15, pente: tropBas },
      };
    },
    phare() { const [F, , H] = vol.ax || VOL.axes(vol); return { phare: [0, 1, 2].map((i) => F[i] * 0.997 - H[i] * 0.07), phareK: vol.trainK > 0.5 || vol.h < 900 ? 1 : 0 }; },
    apres(dt) { suisTemps(dt); },
    pluie: () => ({ k: temps?.pret() ? temps.ici.pluie : 0, v: Math.hypot(...vol.vel), fige: pause || attente }), // gouttes sur les vitres
    axes: () => VOL.axes(vol),
    assiette: () => vol.th,
    vers: () => (vol.sol || vol.vsol < 20 ? vol.cap : vol.route), // en vol, la caméra regarde où l'avion va : par vent de travers, on le voit voler en crabe
    // Avion de combat : la caméra regarde un peu vers le nez, qui part avant la trajectoire. Le paysage bouge dès qu'on touche au manche
    sens: () => (vol.V > 25 && !vol.sol ? versNez.k > 0.01 ? vol.f.map((q, i) => lerp(q, vol.ax[0][i], versNez.k)) : vol.f : vol.vsol > 6 ? [vol.vel[0] / vol.vsol, vol.vel[1] / vol.vsol, 0] : [Math.sin(vol.cap * RAD), Math.cos(vol.cap * RAD), 0]),
    champ: () => (FOV = lerp(FOV, (duel ? 45 : pat ? 46 : 37) + 9 * doux(130, 330, vol.V) + 3 * FL, 0.04)), // plus on va vite, plus le champ s'élargit
    penche: () => (vol.sol ? 0.16 : pat ? 0.9 : vol.a.g > 5 ? lerp(0.24, 0.78, doux(1.4, 6, Math.abs(vol.n))) : lerp(0.16, 0.4, doux(1.05, 2, Math.abs(vol.n)))), // l'horizon penche avec l'avion, surtout quand il serre son virage
    degage: () => (duel ? (duel.taille?.serre ? [0.08, 4, 1.3] : [0.21, 3, 1.2]) : pat ? [0.1, 2, 1.25, -24] : null), // duel : l'avion est plus bas dans l'image, pour voir l'adversaire dans le viseur. Patrouille : la caméra est un peu à droite, et regarde vers les autres
    regime: () => Math.max(vol.N, vol.inverse * 0.75),
    tete: () => TETE.p.map((q, i) => q + secousse[i] * 0.005), recule: () => recule.map((q, i) => q + secousse[i] * O.taille() * 0.003),
    camera: (dt) => camera(dt), reprend: () => { if (EXT !== 'suite') { EXT = 'suite'; marqueVue(); } },
    train: () => (fixe ? 1 : vol.trainK),
    vue: () => marqueVue(),
    habille: null,
    fin() { /* tout est rangé par quitte() */ },
  };
  // Ce que sent le pilote : sa tête part en arrière à l'accélération, s'enfonce dans le siège en virage, avance au freinage.
  // Et vue de dehors, la caméra a un peu de retard quand l'avion accélère ou change de route.
  // Le temps qu'il fait autour de l'avion : lumière, nuages traversés (ils secouent), pluie, piste mouillée
  let temps = null, ville = null, trafic = null, ditTrafic = false, turb0 = 0, cielVu = null, coup = [0, 0, 0], oeilA = null;
  function suisTemps(dt) {
    if (!temps?.pret() || !vol || !vue) return;
    const s = O.perMetre(O.latOf(vol.y)), fige = pause || attente, ici = temps.avance(dt, { x: vol.x, y: vol.y, s, z: vol.z, lat: O.latOf(vol.y), lon: O.lonOf(vol.x), vent: fige ? null : vol.vent }); // en pause, le temps choisi change quand même derrière le menu
    vue.sunLoin = O.taille() * 1.5;
    temps.eclaire(vue, O.distance());
    vol.meteo.turb = turb0 + ici.dans * (cielVu?.orage ? 1.9 : cielVu?.couches.some((c) => c.c >= 1) ? 0.35 : 0.8); // dans un nuage, l'air monte et descend
    // Vitesse de la caméra : celle de l'avion, plus ses propres mouvements
    const e = O.oeil(), v = dt > 0 && oeilA ? e.map((q, i) => clamp((q - oeilA[i]) / dt, -60, 60)) : [0, 0, 0]; oeilA = e; coup = coup.map((q, i) => lerp(q, v[i], part(dt, 0.2)));
    temps.tombe(fige ? 0 : dt, { x: e[0], y: e[1], z: e[2] }, vol.vel.map((q, i) => q + coup[i]), vol.vent, O.pixel());
  }
  function regleTemps(vite) { // au départ, et quand la personne change la météo ou l'heure pendant la pause
    if (!temps?.pret() || !vol) return;
    const c = depart.meteo?.ciel || METEO3D.choisi(choix.temps === 'reel' ? 'beau' : choix.temps);
    cielVu = c; turb0 = depart.meteo?.turb ?? vol.meteo.turb ?? 0; if (c.orage && choix.temps === 'orage') turb0 = Math.max(turb0, 0.6);
    vol.meteo.mu = adherence(c);
    temps.regle(c, depart.a?.alt ?? Math.max(0, vol.sous.h), choix.heure, vite); oeilA = null;
  }
  async function changeTemps() { // pendant la pause
    const d = depart, m = choix.temps === 'reel' ? await bulletin(d.a?.bulletin || d.a?.code || prochePort()?.code || '') : null;
    if (d !== depart || !vol) return;
    d.meteo = { ...(d.meteo || { turb: turb0 }), ciel: cielDe(m) }; regleTemps(false);
  }
  const motsDuCiel = (c) => METEO3D.decris(c, (h) => vAlt(Math.round(h / FT / 100) * 100)[0]);
  const prochePort = () => { const lat = O.latOf(vol.y), lon = O.lonOf(vol.x); return aeros.filter((a) => a.taille >= 2 && Math.abs(a.lat - lat) < 1).map((a) => [metres(lat, lon, a.lat, a.lon), a]).filter(([d]) => d < 90000).sort((x, y) => x[0] - y[0])[0]?.[1] || null; };
  let pieces = null; // gouvernes.js : volets, ailerons, amortisseurs…
  const TETE = { p: [0, 0, 0], v: [0, 0, 0] }, recule = [0, 0, 0], versNez = { k: 0 };
  function sensations(dt) {
    if (!dt) { TETE.p.fill(0); TETE.v.fill(0); recule.fill(0); return; }
    const veut = [vol.gy * 0.05, clamp(1 - vol.g, -4, 2) * 0.028, -clamp(vol.gx, -1, 1.5) * 0.06], n = Math.max(1, Math.ceil(dt * 60)), h = dt / n;
    for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) { TETE.v[i] += ((veut[i] - TETE.p[i]) * 90 - TETE.v[i] * 13) * h; TETE.p[i] = clamp(TETE.p[i] + TETE.v[i] * h, -0.12, 0.12); }
    versNez.k += ((vol.franc && vol.a.g > 5 ? 0.4 : 0) - versNez.k) * part(dt, 0.6);
    const [F, R, U] = vol.ax, k = 0.22 * 9.81;
    for (let i = 0; i < 3; i++) recule[i] += (-k * (vol.gx * F[i] + vol.gy * R[i] + vol.g * U[i] - (i === 2 ? 1 : 0)) - recule[i]) * part(dt, 0.45);
    const l = Math.hypot(...recule), max = O.taille() * 0.3; if (l > max) for (let i = 0; i < 3; i++) recule[i] *= max / l;
  }
  // L'image tremble un peu quand l'avion force : virage serré, décrochage, mur du son, vol très bas et très vite, postcombustion au décollage.
  // Des ondes lentes et petites (quelques pixels au plus) : un tirage au hasard à chaque image ferait sauter tout l'écran
  const secousse = [0, 0, 0]; let effets = null, sang = 0, passe = 0, force = 0;
  function tremble(dt) {
    const M = vol.mach, k = pause || attente || bilan?.arret ? 0 : Math.min(1, 0.7 * vol.secoue + (vol.sol ? FL * 0.35 * doux(0, 40, vol.V + 20) : 0.6 * Math.max(doux(4.2, 8.8, Math.abs(vol.n)), vol.a.g > 5 ? 0.7 * doux(0.55, 0.85, ((vol.al - vol.al0) * vol.a.cla) / (1.1 * vol.clm)) : 0) + 0.5 * doux(0.93, 0.98, M) * (1 - doux(1.0, 1.04, M)) + 0.22 * (1 - doux(40, 160, vol.h)) * doux(140, 280, vol.V)));
    force = lerp(force, k, part(dt, k > force ? 0.08 : 0.25));
    const t = performance.now() / 1000;
    for (let i = 0; i < 3; i++) secousse[i] = force * (Math.sin(t * 26 + i * 2.1) * 0.6 + Math.sin(t * 41 + i * 4.7) * 0.4) * (0.75 + 0.25 * Math.sin(t * 3.1 + i));
  }
  // Ce que supporte le corps : au-delà de 6 g environ (4 g sans combinaison), le sang quitte la tête et l'image devient sombre par les bords.
  // Tête en bas, il y monte : voile rouge. Tout revient en deux secondes quand on relâche le manche
  function corps(dt) {
    tremble(dt);
    const tient = vol.a.famille === 'chasse' ? 6.4 : 4.2, g = vol.g, veut = pause || bilan?.arret ? 0 : g > tient ? clamp((g - tient) / 2.7, 0, 1) : g < -1.3 ? -clamp((-1.3 - g) / 1.8, 0, 1) : 0;
    sang = lerp(sang, veut, part(dt, Math.abs(veut) > Math.abs(sang) ? 2.4 : 0.8));
    // Vu de dehors, rien : ce n'est pas l'œil du pilote. Dedans, seuls les bords s'assombrissent : on doit toujours voir où l'on va
    const f = O.mode() === 'dehors' ? 0 : Math.abs(sang);
    if (ui) { ui.voile.style.opacity = f < 0.02 ? 0 : Math.min(0.72, f); ui.voile.style.setProperty('--r', `${Math.round(lerp(120, 88, f))}%`); ui.voile.classList.toggle('rouge', sang < 0); }
    // Mur du son : le bang s'entend dehors ; dedans, on ne sent qu'une petite secousse
    if (vol.mach > 1.005 && !passe && !pause) { passe = 1; vol.secoue = Math.max(vol.secoue, 0.55); if (O.mode() === 'dehors') bruits.bang(); dis(`Mur du son franchi : Mach 1, ${vSpeed(vol.vsol / KT)[0]}.`, 5); } else if (vol.mach < 0.96) passe = 0;
  }

  // ---------------------------------------------------------------------
  // Caméras de dehors. « suite » : derrière l'avion. « queue » : en haut de la dérive, elle penche avec lui.
  // « passage » : quelqu'un au sol ou en l'air le regarde passer. « tour » : depuis la tour de contrôle la plus proche.
  // ---------------------------------------------------------------------
  let FOV = 37, EXT = 'suite', haut = null, ailleurs = null, doppler = 1, loinVu = 0;
  const VUES = { suite: 'Extérieur', cockpit: 'Cockpit', hublot: 'Hublot', queue: 'Dérive', passage: 'Passage', tour: 'Tour', duel: 'Adversaire' };
  const vueNow = () => (O.mode() === 'dehors' ? EXT : O.mode());
  // Le point le plus haut de l'avion : le bout de la dérive
  function dessus() {
    const v = new vue.THREE.Vector3(), inv = new vue.THREE.Matrix4(), m = new vue.THREE.Matrix4(); let b = [0, -1e9, 0], nez = 0;
    vue.root.updateWorldMatrix(true, true); inv.copy(vue.root.matrixWorld).invert();
    vue.root.traverse((o) => { const P = o.isMesh && o.geometry?.attributes.position; if (!P || !o.visible || /helice|rotor|disque/i.test(o.name)) return; m.multiplyMatrices(inv, o.matrixWorld); const k = Math.max(1, Math.floor(P.count / 4000)); for (let i = 0; i < P.count; i += k) { v.fromBufferAttribute(P, i).applyMatrix4(m); nez = Math.max(nez, v.z); if (v.y > b[1]) b = [0, v.y, v.z]; } });
    return { b, nez };
  }
  const versScene = (l, h, f) => { const [L, U, F] = VOL.axes(vol); return [0, 1, 2].map((i) => L[i] * l + U[i] * h + F[i] * f); };
  // Un point d'observation, là où l'avion passera dans trois secondes
  function posteGuet() {
    const s = O.perMetre(O.latOf(vol.y)), V = Math.max(vol.V, 14), t = vol.sol ? 4.5 : 3.4, av = clamp(V * t, 70, 1300), rate = clamp(ecart(vol.capAvant ?? vol.cap, vol.cap), -30, 30), route = ((vol.vsol > 8 ? vol.route : vol.cap) + rate * t * 0.5) * RAD;
    const f = [Math.sin(route), Math.cos(route)], c = (Math.random() > 0.5 ? 1 : -1) * (O.taille() * 0.85 + V * 0.1);
    const x = vol.x + (f[0] * av + f[1] * c) * s, y = vol.y - (f[1] * av - f[0] * c) * s, sol = monde.sol(x, y).h, z = vol.sol ? sol + 1.8 : Math.max(sol + 2, vol.z + vol.vz * t + (Math.random() - 0.65) * O.taille());
    return { x, y, z, sol, av, passe: false };
  }
  // La tour de contrôle : à côté de la piste la plus longue de l'aéroport le plus proche
  function tourDe() {
    const lat = O.latOf(vol.y), lon = O.lonOf(vol.x); let b = null;
    for (const { a, pistes } of decors.values()) { const p = pistes.filter((q) => q.k).sort((q, r) => r.L - q.L)[0]; if (!p) continue; const d = metres(lat, lon, a.lat, a.lon); if (d < 14000 && (!b || d < b.d)) b = { d, p, a }; }
    if (!b) return null;
    if (b.p.pont) { const N = PORTEAVIONS, [x, y] = point(b.p, ...N.oblique(17.5, 166)); return { x, y, z: N.H + 15, sol: 0, fixe: true }; } // la passerelle du navire
    const c = Math.min(260, b.p.larg / 2 + 130 + b.p.L * 0.04), [x, y] = point(b.p, b.p.L * 0.42, ecart(b.p.axe, 0) > 0 ? c : -c), sol = lisse(x, y) ?? hauteur(b.p, b.p.L * 0.42);
    return { x, y, z: sol + 42, sol, fixe: true };
  }
  function camera(dt) {
    if (accident) return accident.camera();
    if (EXT === 'suite' || O.mode() !== 'dehors' || !vue?.root) { ailleurs = null; doppler = 1; loinVu = 0; return null; }
    if (EXT === 'queue') {
      haut ||= dessus(); const l = haut.nez - haut.b[2], k = O.taille();
      const p = versScene(0, haut.b[1] + 0.25 + k * 0.012, haut.b[2] - 0.2), vers = versScene(0, -0.16, 1).map((q, i) => q + secousse[i] * 0.003);
      doppler = 1; loinVu = 0; void l;
      return { pos: p, fwd: vers, up: versScene(0, 1, 0), fov: 58 };
    }
    if (EXT === 'duel') return cameraLui(dt);
    const s = O.perMetre(O.latOf(vol.y)), ici = (q) => [(q.x - vol.x) / s, -(q.y - vol.y) / s, q.z - vol.z];
    if (EXT === 'tour') { if (!ailleurs?.fixe) ailleurs = tourDe(); if (!ailleurs) { EXT = 'passage'; marqueVue(); } }
    if (EXT === 'passage') {
      let p = ailleurs && !ailleurs.fixe ? ici(ailleurs) : null; const d = p ? Math.hypot(...p) : 0, fuit = p ? p[0] * vol.vel[0] + p[1] * vol.vel[1] + p[2] * vol.vel[2] < 0 : false;
      if (!p || (fuit && d > Math.max(ailleurs.av * 0.95, 110)) || d > ailleurs.av * 1.6 + 60) { ailleurs = posteGuet(); }
    }
    const pos = ici(ailleurs), d = Math.max(1, Math.hypot(...pos)), vers = pos.map((q) => -q / d), rel = -(vers[0] * vol.vel[0] + vers[1] * vol.vel[1] + vers[2] * vol.vel[2]);
    doppler = clamp(340 / Math.max(120, 340 - rel), 0.6, 1.7); loinVu = d;
    const veut = clamp((2 * Math.atan((O.taille() * 1.35) / d)) / RAD, EXT === 'tour' ? 5 : 12, 52); ailleurs.fov = ailleurs.fov ? lerp(ailleurs.fov, veut, part(dt, 0.25)) : veut;
    const t = performance.now() / 1000, main = 0.0016 * Math.min(1, ailleurs.fov / 25); // image tenue à la main
    return { pos, fwd: [vers[0] + Math.sin(t * 1.7) * main, vers[1] + Math.cos(t * 1.3) * main, vers[2] + Math.sin(t * 2.1) * main], up: [0, 0, 1], fov: ailleurs.fov, sol: ailleurs.sol };
  }

  function montrePose(pose, dt) {
    if (dt > 0) vol.capAvant = lerp(vol.cap - ecart(vol.capHier ?? vol.cap, vol.cap) / dt, vol.capAvant ?? vol.cap, 0.9), vol.capHier = vol.cap;
    sensations(dt); pieces?.maj(vol, dt);
    const avant = pose.hdg;
    pose.x = vol.x; pose.y = vol.y; pose.lat = O.latOf(vol.y); pose.lon = O.lonOf(vol.x);
    pose.z = vol.z;
    pose.floor = vol.sous.h; pose.height = Math.max(0, vol.h);
    pose.alt = vol.z / FT; pose.off = 0;
    pose.hdg += ecart(pose.hdg, vol.cap);
    pose.rate = dt > 0 ? lerp(pose.rate || 0, (pose.hdg - avant) / dt, part(dt, 0.6)) : 0;
    pose.roll = vol.roulis; pose.vs = (vol.vz / FT) * 60;
    pose.gs = vol.vsol / KT; pose.vi = panne?.viVu ?? vol.vi;
    pose.ground = vol.sol; pose.air = vol.sol ? 0 : 1; pose.guess = false;
  }

  // Manette de jeu ou joystick branché à l'ordinateur. Le navigateur ne le montre qu'après un premier appui.
  // Manette : manche à gauche, gâchettes pour les gaz, A : freins, B : train, X et LB : volets, Y : vue, RB : vitesse automatique, croix : guide et volets, appui sur un manche : tonneau
  // Joystick : axes 0 et 1, torsion pour le palonnier, dernier axe pour les gaz, gâchette pour les freins
  const M = { on: false, x: 0, y: 0, p: 0, g: 0, frein: false, avant: [], cran: null };
  const mou = (v, z = 0.1) => (Math.abs(v) < z ? 0 : Math.sign(v) * ((Math.abs(v) - z) / (1 - z)) ** 1.5);
  function manette() {
    let G = null; try { G = [...(navigator.getGamepads?.() || [])].find((q) => q?.connected && q.axes.length >= 2) || null; } catch { /* manettes interdites sur cette page */ }
    if (!G) { M.on = false; M.x = M.y = M.p = M.g = 0; M.frein = false; return; }
    const std = G.mapping === 'standard', b = G.buttons.map((q) => q.value > 0.5), neuf = (i) => b[i] && !M.avant[i], A = G.axes;
    if (!M.on) { M.on = true; dis(std ? 'Manette de jeu reconnue : manche à gauche, gâchettes pour les gaz.' : 'Joystick reconnu : à toi de piloter.', 5); }
    M.x = mou(A[0]); M.y = mou(A[1]); M.p = mou(std ? A[2] || 0 : A[5] ?? A[2] ?? 0, 0.16);
    if (std) {
      M.g = (G.buttons[7]?.value || 0) - (G.buttons[6]?.value || 0); if (Math.abs(M.g) < 0.06) M.g = 0; M.frein = b[0];
      if (attente && (b.some(Boolean) || M.x || M.y)) partez();
      else if (b.some((q, i) => neuf(i))) { if (neuf(9)) mettrePause(!pause); else if (!pause && !bilan?.arret) { if (neuf(1)) train(); if (neuf(2) || neuf(13)) volets(1); if (neuf(4) || neuf(12)) volets(-1); if (neuf(3)) changeVue(); if (neuf(5)) vitesseAuto(); if (neuf(14) || neuf(15)) guide(); if (neuf(10) || neuf(11)) tonneau(); } }
    } else {
      const c = A.length > 3 ? A[A.length > 6 ? 6 : 3] : null; M.g = 0; M.frein = b[0]; // manette des gaz : une position, pas un mouvement
      if (c != null) { if (M.cran != null && Math.abs(c - M.cran) > 0.015) { vol.auto = null; vol.gaz = clamp((1 - c) / 2, 0, 1); M.cran = c; } M.cran ??= c; }
      if (attente && b.some(Boolean)) partez(); else if (!pause) { if (neuf(1)) train(); if (neuf(2)) volets(1); if (neuf(3)) volets(-1); if (neuf(4)) changeVue(); if (neuf(5)) guide(); }
    }
    M.avant = b;
  }
  // Manche : clavier (doucement) ou manche tactile
  function commandes(dt) {
    const k = (...c) => c.some((q) => touches.has(q)), bas = (k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0);
    let x = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0), y = choix.inverse ? bas : -bas;
    manette();
    if (doigt.on) { x = doigt.x; y = choix.inverse ? doigt.y : -doigt.y; }
    const analogue = doigt.on || M.on && Boolean(M.x || M.y); if (analogue && !doigt.on) { x = M.x; y = M.y; } // sur une manette, tirer vers soi fait monter, comme sur un avion
    // Sans l'aide, une touche tapée donne un petit coup de manche ; il faut la garder pour aller jusqu'au bout
    // Un chasseur lancé à pleine vitesse répond très fort : là aussi, un petit appui donne un petit mouvement
    if (!analogue && choix.aide && vol.a.g > 5) { tenu.y = y ? tenu.y + dt : 0; y *= vol.franc ? clamp(0.45 + tenu.y * 2.2, 0, 1) : clamp((y > 0 ? clamp(60 / Math.max(vol.V, 1), 0.2, 1) : 0.75) + tenu.y * 1.1, 0, 1);
      tenu.x = x ? (Math.sign(x) === tenu.cote ? tenu.x + dt : 0) : 0; tenu.cote = Math.sign(x); if (vol.franc) x *= clamp((vol.a.g > 5 ? 0.3 : 0.55) + tenu.x * 1.8, 0, 1); else if (vol.trainK < 0.5 && x * vol.roulis > -25) x *= clamp(0.4 + tenu.x * 2.4, 0, 1); }
    if (!analogue && !choix.aide) { tenu.x = x ? tenu.x + dt : 0; tenu.y = y ? tenu.y + dt : 0; x *= clamp(0.35 + tenu.x * 0.8, 0, 1); y *= clamp(0.35 + tenu.y * 0.65, 0, 1); }
    const vite = part(dt, analogue ? 0.05 : choix.aide ? 0.12 : 0.15);
    vol.sx += (x - vol.sx) * (vol.franc && !x ? part(dt, 0.05) : vite); vol.sy += (y - vol.sy) * (vol.franc && !y && vol.a.g > 5 ? part(dt, 0.06) : vite);
    if (!x && Math.abs(vol.sx) < 0.03) vol.sx = 0;
    if (!y && Math.abs(vol.sy) < 0.03) vol.sy = 0;
    const g = (k('KeyW', 'PageUp', 'NumpadAdd') ? 1 : 0) - (k('KeyS', 'PageDown', 'NumpadSubtract') ? 1 : 0) || M.g;
    if (pat && !pause && !attente && !bilan?.arret && callePat(g, dt)) { /* en patrouille, les flèches et les gaz déplacent l'avion dans la formation */ }
    else if (g && !pause) { vol.auto = null; vol.gaz = clamp(vol.gaz + g * dt * 0.6, 0, 1); }
    // Palonnier : la direction. Tant qu'on n'y touche pas, l'avion garde tout seul le nez dans le vent de sa route
    const pied = (k('KeyX', 'NumpadDecimal', 'NumpadEnter') ? 1 : 0) - (k('KeyZ', 'Numpad0') ? 1 : 0) || M.p;
    if (pied) pieds = true;
    vol.sp += (pied - vol.sp) * part(dt, 0.18); if (!pied && Math.abs(vol.sp) < 0.03) vol.sp = 0;
    vol.piedsAuto = !pieds;
    const comp = (k('KeyI') ? 1 : 0) - (k('KeyK') ? 1 : 0); // compensateur
    if (comp) { vol.tr = clamp(vol.tr + comp * dt * 0.09, -0.6, 0.9); compense = true; }
    vol.frein = k('Space') || doigt.frein || M.frein || Boolean(pat?.frein);
    vol.aide = choix.aide || calePat(); vol.libre = choix.libre || calePat();
    const q = choix.aide && cible?.montre && !vol.sol ? versPiste() : null; // aligné, ou presque : l'aide garde l'axe de la piste
    // Dans les cadres bleus et sans toucher au manche, l'aide garde la bonne pente jusqu'à l'entrée de la piste (jusqu'au pont pour le porte-avions)
    const surPente = q?.enFace && vol.trainK > 0.5 && (q.p.pont ? q.d > 12 : q.d > 130 && q.d < 14000 && Math.abs(q.cote) < 40 + q.d * 0.05 && q.angle > 2.3 && q.angle < 3.9);
    vol.penteV = surPente ? -(q.p.pont ? clamp(q.angle + 1 + (q.angle - 3) * 1.5, 0.5, 8) : pente(q.p) + clamp((q.angle - 3) * 2.5, -1.3, 1.3)) : null;
    vol.axe = q?.enFace && Math.abs(q.cote) < 60 + q.d * 0.008 && Math.abs(ecart(vol.route, q.axe)) < 25 ? { cap: q.axe, cote: q.cote } : null;
  }
  const actions = {
    f: () => volets(1), d: () => volets(-1), g: () => train(), a: () => vitesseAuto(), l: () => guide(), c: () => changeVue(), t: () => tonneau(), e: () => aPlat(), v: () => regarde(), m: () => coupeSon(), p: () => mettrePause(!pause), r: () => lance(depart), b: () => versLui(), h: () => coupeFumee(), j: () => secours(),
  };
  // Un tour complet sur lui-même, du côté où il penche ou de la flèche appuyée. En contrôle total : tous les avions, partout
  function tonneau() {
    if (vol.franc) {
      if (vol.tonneau) return;
      if (vol.h < 150 || vol.ve < vol.vs * 1.4) dis(vol.h < 150 ? 'Tonneau très bas : attention au sol !' : 'Tonneau à petite vitesse : l\'avion va descendre.', 3);
      const dos = Math.abs(vol.roulis) > 120; vol.tourne = 0; vol.pretT = vol.remet = false; vol.tT = 0; vol.avantT = Math.abs(vol.roulis) < 25 ? 0 : dos ? 180 : vol.roulis;
      vol.tonneau = Math.sign(vol.sx) || (Math.abs(vol.roulis) > 8 && !dos ? Math.sign(vol.roulis) : 1); return;
    }
    if (choix.libre && !vol.sol && vol.aide) return dis(`Rentre d'abord le train${touche(' : G', '')}, ou prends un peu de hauteur.`, 3);
    if (vol.a.g < 5) return dis('Le tonneau, c\'est pour les avions de combat !', 3);
    if (vol.sol || vol.tonneau) return;
    if (!vol.aide) return dis(`Sans l'aide, à toi de faire le tonneau : maintiens ${touche('→', 'le manche à droite')}.`, 4);
    if (vol.trainK > 0.5) return dis('Rentre d\'abord le train.', 3);
    if (vol.h < 150 || vol.ve < vol.vs * 1.5) return dis(vol.h < 150 ? 'Trop bas pour un tonneau : monte un peu.' : 'Trop lent pour un tonneau : accélère.', 3);
    vol.tourne = 0; vol.tonneau = Math.sign(vol.sx) || (Math.abs(vol.roulis) > 8 ? Math.sign(vol.roulis) : 1);
  }
  // Remettre l'avion à plat, d'où qu'il parte
  function aPlat() {
    if (vol.sol) return;
    if (!vol.franc) return dis(vol.aide ? 'Lâche le manche : l\'aide remet l\'avion à plat.' : 'Sans l\'aide, à toi de le remettre à plat.', 3);
    vol.remet = true; vol.remetT = 0; vol.tonneau = 0; dis('L\'avion se remet à plat. Touche au manche pour reprendre la main.', 3);
  }
  // Contrôle total : les gestes à connaître, une seule fois, et un rappel quand l'aide de décollage retient encore l'avion
  const leconLibre = { dit: 0, retient: 0, dos: 0, vire: 0, t: 0 };
  function leconFranc(dt) {
    if (vol.sol || !choix.libre || performance.now() < leconLibre.t) return;
    const note = (k, m, s) => { leconLibre[k]++; leconLibre.t = performance.now() + s * 1000 + 6000; dis(m, s); };
    if (!vol.franc) { leconLibre.tenu = Math.abs(vol.sx) > 0.9 && Math.abs(vol.roulis) > vol.a.bank * 0.9 ? (leconLibre.tenu || 0) + dt : 0; if (leconLibre.tenu > 0.8 && !fixe && vol.train && vol.aide && leconLibre.retient < 3) note('retient', `Rentre le train${touche(' (G)', '')} pour avoir le contrôle total`, 4); return; }
    if (defi || duel || pat) return;
    if (vol.a.g > 5 && !leconLibre.dit && vol.h > 200) return note('dit', `Contrôle total : garde ${touche('→', 'le manche à droite')} pour un tonneau, ${touche(choix.inverse ? '↓' : '↑', 'tire')} pour un looping, les deux pour une barrique`, 8);
    if (vol.a.g > 5 && leconLibre.dit && !leconLibre.vire && !vol.vire && !vol.tonneau && !vol.remet && Math.abs(vol.sx) < 0.1 && Math.abs(vol.roulis) > 30 && Math.abs(vol.roulis) < 100 && vol.h > 200) { leconLibre.penche = (leconLibre.penche || 0) + dt; if (leconLibre.penche > 1.5) return note('vire', Math.abs(vol.roulis) < 55 ? `Pour virer serré : penche-toi presque sur la tranche, puis garde ${touche(choix.inverse ? '↓' : '↑', 'le manche tiré')}. Peu penché, tirer fait surtout monter` : `Garde ${touche(choix.inverse ? '↓' : '↑', 'le manche tiré')} pour serrer le virage. Si tu ne tires pas, le nez descend`, 6); }
    if (Math.abs(vol.roulis) > 100 && Math.abs(vol.sx) < 0.1 && Math.abs(vol.sy) < 0.1 && !vol.tonneau && !vol.remet && leconLibre.dos < 2) { leconLibre.surDos = (leconLibre.surDos || 0) + dt; if (leconLibre.surDos > 2.5) { leconLibre.surDos = 0; note('dos', `Tu voles sur le dos. ${touche('E', 'Le bouton « À plat »')} remet l'avion à l'endroit`, 5); } } else leconLibre.surDos = 0;
  }
  // Première fois qu'on vire en avion de combat : deux conseils, au bon moment
  const lecon = { serre: 0, reste: 0, t: 0, lache: 0 };
  function leconVirage(dt) {
    if (pat || !choix.aide || choix.libre || vol.a.g < 5 || vol.sol || !vol.penche || defi?.anneaux && vol.h < 60) { lecon.lache = 0; return; }
    if (vol.sy > 0.3) lecon.serre = 9; // déjà trouvé
    lecon.lache = vol.sensV ? 0 : lecon.lache + dt; const libre = performance.now() > lecon.t; if (!libre) return;
    if (vol.sensV && vol.tVire > 1.8 && vol.sy < 0.1 && lecon.serre < 2) { lecon.serre++; lecon.t = performance.now() + 15000; dis(`Pour serrer encore plus le virage, ${touche(`ajoute ${choix.inverse ? '↓' : '↑'}`, 'tire aussi le manche')}`, 4); }
    else if (lecon.lache > 1.3 && lecon.reste < 3) { lecon.reste++; lecon.t = performance.now() + 12000; dis(`L'avion reste penché, comme un vrai. Pour le remettre à plat : ${touche(vol.roulis > 0 ? '←' : '→', `manche à ${vol.roulis > 0 ? 'gauche' : 'droite'}`)}`, 4.5); }
  }
  function volets(s) {
    const v = clamp(vol.volets + s, 0, 2);
    if (v === vol.volets) return;
    vol.volets = v; if (vol.ko.volets) dis('Les volets sont bloqués : ils ne bougent plus.', 3);
    if (vol.auto) vol.auto = v === 2 ? vApproche() : Math.min(vol.auto, vol.a.vfe[v] - 10);
    bruits.clic();
  }
  const vApproche = () => Math.round(vol.a.vref * (vol.ko.volets ? vol.vs / vol.a.vs[2] : 1) + 5 + clamp((vol.meteo.raf - vol.meteo.vit) / 2, 0, 10)); // rafales : on garde un peu de vitesse en plus
  function train() {
    if (fixe) return dis('Le train de cet avion est fixe : il reste toujours sorti.', 3);
    if (vol.sol) return dis('Le train ne rentre pas quand l\'avion est posé.', 3);
    if (vol.ko.secours) return dis('Sorti par son poids, le train ne peut plus rentrer.', 3);
    vol.train = !vol.train; bruits.clic();
  }
  function vitesseAuto() {
    if (vol.sol) return dis('La vitesse automatique marche seulement en vol.', 3);
    if (panne?.viVu != null || panne?.noir) return dis('La vitesse automatique ne marche plus.', 3);
    vol.auto = vol.auto ? null : Math.round(clamp(vol.vi, (vol.vs / KT) * 1.2, vol.a.vmax * 0.95));
    dis(vol.auto ? `Vitesse automatique : ${vSpeed(vol.auto)[0]}. Les gaz se règlent tout seuls.` : 'Vitesse automatique coupée : à toi de régler les gaz.', 4);
  }
  let ditRadar = false;
  function regarde() {
    if (!O.prochain()) return;
    const radar = O.prochain() === 'Radar'; O.regarde(); marqueVue();
    if (radar && !ditRadar) { ditRadar = true; dis('Radar : les vrais avions autour de toi, en direct. Touche-le pour changer sa portée.', 6); }
  }
  const vues = () => ['suite', ...(O.places() ? ['cockpit'] : []), ...(O.places()?.hublot ? ['hublot'] : []), 'queue', 'passage', ...(tourDe() ? ['tour'] : []), ...(duel ? ['duel'] : [])];
  function changeVue() { const L = vues(); choisitVue(L[(L.indexOf(vueNow()) + 1) % L.length]); }
  function choisitVue(k) {
    if (!vues().includes(k)) return dis(k === 'duel' ? 'Cette vue sert pendant un duel.' : k === 'tour' ? 'Pas de tour de contrôle près d\'ici.' : 'Cette vue n\'existe pas pour cet avion.', 3);
    ailleurs = null;
    if (k === 'cockpit' || k === 'hublot') { EXT = 'suite'; return O.setMode(k); }
    EXT = k; O.setMode('dehors'); marqueVue();
  }

  // Le nez, la queue ou un bout d'aile dans un immeuble ?
  function heurte() {
    const p = vol.z < 60 && lePont(); if (p) { const [u, c] = local(p, vol.x, vol.y); if (PORTEAVIONS.heurte(...PORTEAVIONS.navire(u, c), vol.z)) { vol.fini = 'ilot'; return false; } }
    if (!ville || vol.sous.piste || vol.h > 700) return false;
    const s = O.perMetre(O.latOf(vol.y)), [F, R] = vol.ax || VOL.axes(vol), l = O.taille() * 0.44;
    return [[0, 0], [l, 0], [-l, 0], [0, l], [0, -l]].some(([f, r]) => ville.touche(vol.x + (F[0] * f + R[0] * r) * s, vol.y - (F[1] * f + R[1] * r) * s, vol.z + F[2] * f + R[2] * r - 0.5));
  }

  // Ce qui se passe pendant le vol
  function evenements() {

    if (vol.decolle) { vol.decolle = false; vol.vole = true; bilan = null; if (ui) ui.bilan.hidden = true; }
    if (vol.amerri && vol.sol) { // l'avion glisse sur l'eau : une gerbe au contact, puis un sillage
      const neuf = !vol.contact.vu, k = clamp(vol.V / 60, 0, 1), bas = [0, 0, vol.sous.h - vol.z], F = vol.ax[0]; if (neuf) { vol.contact.vu = true; bruits.coup(700, 1.3, 1.6); }
      // L'eau part en deux rideaux, des deux côtés du fuselage et sous les moteurs
      const R = vol.ax[1], jet = (c, f, d, n, haut, force, suit) => effets?.gerbe([F[0] * f + R[0] * c * d, F[1] * f + R[1] * c * d, bas[2]], n, { v: 2.6, haut, vie: 1.3, r0: 0.35, r1: 2.6, teinte: [0.93, 0.965, 1], force, avance: [...[0, 1].map((q) => vol.vel[q] * suit + R[q] * c * (5 + 9 * Math.random()) * k), 0] });
      for (const c of [-1, 1]) {
        if (neuf) for (let q = 0; q < 26; q++) jet(c, -9 + 0.7 * q, 1.6 + 4 * Math.random(), 7, 4 + 9 * Math.random(), 0.34, 0.45 + 0.4 * Math.random());
        else if (Math.random() < k * 1.2) jet(c, -7 + 9 * Math.random(), 1.6 + 4.5 * Math.random(), 8, 1.5 + 7 * k * Math.random(), 0.26, 0.5);
      }
    }
    if (vol.posee && vol.contact && !vol.contact.vu) { vol.contact.vu = true; bruits.pneus(clamp(vol.contact.descente / 3, 0.25, 1)); effets?.pneus(vol, clamp(vol.contact.descente / 3, 0.3, 1)); note(); }
    if (!vol.fini && !bilan?.arret && heurte()) vol.fini = 'immeuble';
    if (vol.brin && vol.bloque && !vol.brin.fini) { vol.brin.fini = true; vol.posee = true; bilan = noteBrin(); }
    if (vol.fini && !bilan?.arret) return termine(vol.fini);
    if (bilan && !bilan.montre && vol.sol && vol.V < 1.5 && !defi) { bilan.montre = true; montreBilan(); }
  }
  // Note de l'atterrissage : douceur, précision ; cinq étoiles seulement sans l'aide
  function note() {
    const c = vol.contact, piste = c.piste && decors.size ? c.piste : null, p = piste?.p;
    if (p?.pont && CROSSE.has(depart.modele)) return; // noté quand un brin a arrêté l'avion
    const s = piste?.sens ? -1 : 1, seuil = p ? s * (piste.u - ((piste.sens ? p.L : 0) + s * p.seuils[piste.sens])) : null;
    let n = c.descente < 1 ? 5 : c.descente < 1.7 ? 4 : c.descente < 2.7 ? 3 : c.descente < 4 ? 2 : 1;
    if (c.rebonds) n--;
    if (!piste) n = 1; else { if (Math.abs(piste.cote) > p.larg / 4) n--; if (seuil < 0 || seuil > Math.max(900, p.L * 0.4)) n--; }
    if (choix.aide) n = Math.min(n, 4);
    bilan = { n: clamp(n, 1, 5), c, p, seuil, cote: piste?.cote ?? null, bout: p ? p.noms[piste.sens] : '' };
  }
  // Appontage : le brin n° 2 est le meilleur, comme sur un vrai porte-avions
  function noteBrin() {
    const { brin, contact: c } = vol; let n = brin.i === 1 ? 5 : 4;
    if (Math.abs(brin.cote) > 2) n--; if (Math.abs(brin.cote) > 4.5) n--; if ((c?.descente || 0) > 6) n--;
    if (choix.aide) n = Math.min(n, 4);
    return { n: clamp(n, 1, 5), c: c || { descente: 0, vi: brin.vi }, p: lePont(), pont: brin, cote: brin.cote };
  }
  const FINS = {
    navire: ['Tu as touché la coque', 'Tu arrivais trop bas derrière le navire. Garde la boule orange entre les deux rangées vertes.'],
    ilot: ['Tu as touché la tour du navire', 'L\'îlot est à droite de la piste oblique. Reste bien dans l\'axe.'],
    dur: ['Contact trop dur', 'L\'avion descendait trop vite en touchant le sol. Avant la piste, réduis les gaz et relève un peu le nez.'],
    'ventre-dur': ['Le train était rentré', 'Il faut le sortir avant de se poser, et arriver tout doucement.'],
    aile: ['Une aile a touché le sol', 'L\'avion penchait encore. Remets-le bien à plat avant de te poser.'],
    nez: ['Le nez a touché en premier', 'Les roues arrière doivent se poser d\'abord : lève un peu le nez juste avant de toucher.'],
    relief: ['Le relief était là', 'Garde de la hauteur près des montagnes, et surveille la case « Hauteur ».'],
    'hors-piste': ['À côté de la piste', 'Un avion lourd ne peut se poser que sur une piste.'],
    immeuble: ['Tu as touché un bâtiment', 'Les immeubles sont à leur vraie hauteur. Passe au-dessus des villes avec de la marge.'],
    eau: ['Tu es dans l\'eau', 'Cet avion ne flotte pas longtemps ! Garde un peu de hauteur au-dessus de l\'eau.'],
    collision: ['Collision en vol', 'Vous vous êtes touchés. Vise un peu derrière lui, et écarte-toi quand il grossit trop vite.'],
    'eau-dure': ['Trop brutal', 'L\'avion s\'est cassé en touchant l\'eau. Arrive plus doucement, ailes à plat et train rentré.'],
  };
  function termine(raison) {
    if (raison === 'amerri') return defi ? finDefi() : montreAmerri();
    bilan = { arret: true };
    if (window.ACCIDENT && vue?.root && !accident) { // l'accident se joue d'abord ; la carte de fin vient après
      try { O.setMode('dehors'); accident = ACCIDENT.cree({ THREE: vue.THREE, vue, O, vol, raison, sol: monde.sol, grains: braises, moteurs: dessin?.sorties || [], bruits, pont: raison === 'navire', toit: (x, y) => ville?.toit(x, y) ?? -Infinity, mobile: Math.min(innerWidth, innerHeight) < 600 }); accident.raison = raison === 'relief' && accident.mer ? 'eau' : raison; ui.r.classList.add('accident'); marqueVue(); return; } catch (e) { console.warn('Animation de l\'accident impossible :', e); finiAccident(); }
    }
    bruits.choc(); carteFin(raison);
  }
  // L'animation de l'accident (accident.js), puis la carte de fin. La fumée continue de monter derrière la carte
  let accident = null;
  function suisAccident(dt) {
    if (pause) return; accident.pas(dt, temps?.pret() ? temps.ici.nuit : 0);
    if (!accident.vu && (accident.fini || accident.passe)) { accident.vu = true; ui.r.classList.replace('accident', 'epave'); carteFin(accident.raison); }
  }
  function finiAccident() { if (accident) { accident.jette(); braises?.vide(); } accident = null; ui?.r.classList.remove('accident', 'epave'); }
  function passeAccident() { if (accident && accident.t > 0.5) accident.passe = true; }
  function carteFin(raison) {
    const [t, d] = FINS[raison === 'eau' && defi?.d.sorte === 'eau' ? 'eau-dure' : raison] || FINS.dur, c = vol.contact;
    if (defi) return finDefi(t, d);
    if (duel) return finDuel(t, d);
    if (pat) return raison === 'collision' ? finPat('Collision en patrouille', 'Tu as touché un équipier. Fais de petits gestes, et si tu as un doute, recule d\'abord.') : finPat(t, d);
    ui.bilan.innerHTML = `<h2>${t}</h2><p>${d}</p>${c ? `<p class="sm-petit">Descente au contact : ${nf1.format(c.descente)} m/s. Au-delà de 5,5 m/s, le train casse.</p>` : ''}
      <div class="sm-choix"><button type="button" class="sm-oui" data-a="recommence">Recommencer</button><button type="button" data-a="choisir">Changer d'avion ou de lieu</button><button type="button" data-a="quitte">Quitter</button></div>`;
    ui.bilan.hidden = false; ui.bilan.querySelector('button').focus({ preventScroll: true });
  }
  function montreAmerri() {
    const c = vol.contact; bilan = { arret: true };
    ui.bilan.innerHTML = `<h2>Amerrissage réussi</h2><p>L'avion flotte assez longtemps pour que tout le monde sorte sur les ailes.</p>${ditPanne()}<dl><div><dt>Descente au contact</dt><dd>${nf1.format(c.descente)} m/s</dd></div><div><dt>Vitesse</dt><dd>${vSpeed(c.vi)[0]}</dd></div></dl>
      <div class="sm-choix"><button type="button" class="sm-oui" data-a="recommence">Recommencer</button><button type="button" data-a="choisir">Changer d'avion ou de lieu</button></div>`;
    ui.bilan.hidden = false; ui.bilan.querySelector('button').focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------
  // Pannes (pannes.js) : en vol libre seulement
  // ---------------------------------------------------------------------
  let panne = null, dessin = null, braises = null, cloche = 0; // dessin : fumée, flammes et oiseaux ; braises : les grains dont ils sont faits, et ceux des accidents
  const motsPanne = { touche, vitesse: (kt) => vKt(kt), haut: (m) => vAlt(Math.round(m / FT / 100) * 100)[0] };
  function armePanne() { panne = window.PANNES && choix.panne && !depart.defi && !depart.duel && !depart.pat ? PANNES.neuve(choix.panne, vol) : null; }
  function declenche(id) { // pendant la pause : tout réparer, puis la panne choisie, deux secondes après la reprise
    PANNES.repare(vol); panne = id ? PANNES.neuve(id, vol, id === 'surprise' ? undefined : 2) : null; choix.panne = id; garde();
  }
  function joueSignes(S) {
    for (const q of S) {
      if (q.son) bruits.panne(q.son); if (q.dit) dis(q.dit, q.s || 4); if (q.plumes) dessin?.plumes(q.plumes, vol);
      if (q.pneu) { const p = dessin?.scene(vol, (q.pneu === 1 ? -1 : 1) * vol.a.roues[1][0], -vol.a.pattes * 0.9, vol.a.roues[1][1]); if (p) braises?.gerbe(p, 40, { v: 9, haut: 7, vie: 1.2, r0: 0.2, r1: 1.2, teinte: [0.16, 0.16, 0.17], force: 0.8, avance: [vol.vel[0] * 0.5, vol.vel[1] * 0.5, 1] }); }
    }
  }
  function suisPanne(dt) {
    joueSignes(PANNES.pas(panne, vol, dt));
    if (panne.feu && !panne.action && performance.now() - cloche > 2600) { cloche = performance.now(); bruits.panne('cloche'); } // la cloche d'incendie sonne tant qu'on n'a rien fait
    if (ui) ui.brume.style.opacity = O.mode() === 'dehors' ? 0 : (panne.brume * 0.85).toFixed(2);
  }
  function secours() { if (panne && !bilan?.arret) joueSignes(PANNES.agit(panne, vol)); }
  const ditPanne = () => { const t = panne && PANNES.resume(panne, vol); return t ? `<p class="sm-petit">${esc(t)}</p>` : ''; };

  // ---------------------------------------------------------------------
  // Défis (defis.js)
  // ---------------------------------------------------------------------
  function suisDefi(dt) {
    if (defi.fini || bilan?.arret) return;
    const { sorte } = defi.d;
    if (sorte === 'pose') { if (bilan && vol.sol && vol.V < 6) finDefi(); return; }
    if (sorte === 'eau') { if (vol.sol && !vol.amerri && vol.V < 6) finDefi('Pas dans l\'eau', 'Bien joué, l\'avion est entier. Mais ce défi se gagne en se posant sur le fleuve.'); return; }
    const signe = DEFIS.pas(defi, vol, dt);
    if (signe === 'passé') bruits.ding(740 + defi.passes * 45); else if (signe === 'raté') { bruits.coup(300, 0.5, 0.4); dis('Anneau raté. Continue vers le suivant !', 2.5); } else if (signe === 'fin') finDefi();
  }
  const etoiles3 = (n) => `<div class="sm-etoiles" role="img" aria-label="${n} étoile${n > 1 ? 's' : ''} sur 3">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</div>`;
  // Carte de fin : les trois buts, atteints ou non. « rate » : pourquoi le défi s'est arrêté
  function finDefi(rate, pourquoi) {
    const p = bilan?.p, bonne = p && decors.get(defi.d.aero)?.pistes.includes(p), c = vol.contact;
    const { n, buts, record } = DEFIS.juge(defi, rate ? { passes: 0, ras: 0, monte: false } : { piste: Boolean(bonne), ...(bonne ? { cote: bilan.cote ?? 99, seuil: bilan.seuil ?? -1, brin: bilan.pont?.i ?? null } : {}), ...(c && (bonne || vol.amerri) ? { descente: Math.max(0, c.descente), roulis: c.roulis } : {}), amerri: Boolean(vol.amerri) });
    defi.fini = true; bilan = { arret: true };
    if (n) { bruits.ding(880); setTimeout(() => bruits.ding(1174), 140); if (n === 3) setTimeout(() => bruits.ding(1480), 280); }
    const b = (a, t, on) => `<button type="button" ${on ? 'class="sm-oui"' : ''} data-a="${a}">${t}</button>`, suite = DEFIS.suivant(defi.d), dur = DEFIS.plusDur(defi.d), nomNiveau = (d) => DEFIS.NIVEAUX[d.niveau].toLowerCase();
    // Trois étoiles : on propose d'abord le même défi en plus dur ; sinon, d'abord le défi suivant
    const parfait = n === 3 && Boolean(dur), choixApres = [b('suivant', `Défi suivant : ${esc(suite.nom)}${suite.niveau !== defi.d.niveau ? `, niveau ${nomNiveau(suite)}` : ''}`, !parfait), ...(dur ? [b('plusdur', `Le même, niveau ${nomNiveau(dur)}`, parfait)] : [])]; if (parfait) choixApres.reverse();
    ui.bilan.innerHTML = `${etoiles3(n)}<h2>${rate ? esc(rate) : ['Pas cette fois', 'Défi réussi', 'Très beau vol', 'Défi parfait'][n]}</h2>${pourquoi ? `<p>${esc(pourquoi)}</p>` : ''}
      <ul class="sm-buts">${buts.map((q) => `<li class="${q.ok ? 'on' : ''}"><i>★</i><span>${esc(q.t)}</span>${!rate && q.v ? `<b>${esc(q.v)}</b>` : ''}</li>`).join('')}</ul>${n && record ? '<p class="sm-petit">C\'est ton meilleur résultat sur ce défi.</p>' : ''}
      <div class="sm-choix">${n ? choixApres.join('') + b('recommence', 'Recommencer') : b('recommence', 'Recommencer', true)}${b('choisir', 'Tous les défis')}</div>`;
    ui.bilan.hidden = false; ui.bilan.querySelector('button').focus({ preventScroll: true });
  }
  function autreDefi(d) { choix.niveau = d.niveau; garde(); lanceDefi(d.id, d.niveau); }
  const niveauVu = () => (DEFIS.NIVEAUX[choix.niveau] ? choix.niveau : 0);
  function lanceDefi(id, n = 0) {
    const D = window.DEFIS?.prends(id, n), a = D && parCode?.get(D.aero); if (!a) return;
    const p = avionDe(D.avion), peinture = D.peinture || p.paint;
    lance({ modele: p.id, nom: p.name, type: p.type, shape: SHAPES.shapeOf({ t: p.type }), peinture, habille: habilleur(p, peinture), a, bout: boutDe(a, D.bout), choisi: Boolean(D.bout), mode: D.mode, defi: D });
  }

  // ---------------------------------------------------------------------
  // Duel aérien (duel.js) : l'adversaire vole avec la même physique que nous ; ici, son départ, son image, le viseur et la fin
  // ---------------------------------------------------------------------
  let duel = null, regardLui = 0, avantLui = 'suite'; // duel : { E (l'état, dans duel.js), lui (son vol), p (sa fiche), vu (l'avion dessiné), effets, flamme }
  const ecartLui = () => { const s = O.perMetre(O.latOf(vol.y)), { lui } = duel; return [(lui.x - vol.x) / s, -(lui.y - vol.y) / s, lui.z - vol.z]; };
  const motsDuel = () => ({ tire: touche(choix.inverse ? 'garde ↓' : 'garde ↑', 'tire le manche'), pousse: touche(choix.inverse ? 'garde ↑' : 'garde ↓', 'pousse le manche'), gauche: touche('penche avec ←', 'penche à gauche'), droite: touche('penche avec →', 'penche à droite'), ralentis: touche('réduis les gaz (S)', 'réduis les gaz'), accelere: touche('gaz à fond (Z)', 'gaz à fond') });
  function lanceDuel(c) {
    choix.duel = c = { ...duelChoisi(), ...c }; garde();
    const p = avionDe(c.mien), l = DUEL.LIEUX.find((q) => q.id === c.lieu), a = parCode?.get(l.aero); if (!a) return;
    lance({ modele: p.id, nom: p.name, type: p.type, shape: SHAPES.shapeOf({ t: p.type }), peinture: p.paint, habille: habilleur(p, p.paint), a, bout: boutDe(a, ''), choisi: true, mode: 'vol', duel: { ...c, debut: l.debut } });
  }
  function creeDuel({ duel: c }) {
    if (!trafic) throw new Error('les autres avions ne peuvent pas être dessinés ici');
    const N = DUEL.NIVEAUX[c.niveau], p = avionDe(c.adverse), s = O.perMetre(O.latOf(vol.y)), q = vol.cap * RAD, cote = Math.random() > 0.5 ? 1 : -1;
    const [av, a, tourne] = N.derriere ? [1300, 60 * cote, 10 * cote] : [5200, 250 * cote, 180]; // droit devant, ou face à face
    const lui = VOL.cree(p.id, { x: vol.x + (Math.sin(q) * av + Math.cos(q) * a) * s, y: vol.y - (Math.cos(q) * av - Math.sin(q) * a) * s, z: vol.z + (N.derriere ? 0 : 80), cap: (vol.cap + tourne + 360) % 360, vitesse: vol.V, train: false, gaz: 0.8, aide: true, libre: true }, monde);
    const vu = trafic.mene({ nom: p.id, vol: lui, devant: vue.scene, spec: TYPES[p.type] || AIRCRAFT_SIZES[p.type] || null, habits: (gltf) => { const { livery } = peinsAvion(vue.THREE, gltf, p, p.paint, 3072, 0.7); return { livery, colors: { derive: CATS.military.color, ...livery?.couleurs } }; } });
    duel = { E: DUEL.commence(c.niveau, vol, lui), lui, p, vu, effets: null, flamme: null, k: 0, t: 0, bip: 0, haut: [0, 0, 1], taille: null }; duel.E.r = ecartLui(); duel.E.d = Math.hypot(...duel.E.r);
    ui.b('lui').hidden = false;
  }
  function finiDuel() {
    if (!duel) return;
    duel.effets?.jette(); if (duel.flamme) { duel.flamme.g.removeFromParent(); for (const j of duel.flamme.jette) j.dispose(); }
    trafic?.renvoie(duel.vu); duel = null; if (EXT === 'duel') EXT = 'suite'; if (ui) { ui.b('lui').hidden = true; ui.duel.hidden = true; }
  }
  function annonceDuel() {
    const { E, p } = duel, { N } = E;
    return `<b>Duel contre un ${esc(p.name)}</b><small>Niveau ${N.nom.toLowerCase()}</small><ul class="sm-buts"><li class="on"><i>★</i><span>Garde-le dans le cercle, à moins de ${nf0.format(N.portee)} m</span></li><li class="on"><i>★</i><span>${DUEL.TOUCHES} touches pour gagner</span></li><li class="on"><i>★</i><span>${touche('Garde B', 'Touche « Adversaire »')} pour voir où il est</span></li></ul><span>${touche('Appuie sur une touche', 'Touche l\'écran')} pour commencer</span>`;
  }
  // Une montagne entre les deux avions ?
  function montagneEntre() { const { lui } = duel; for (let i = 1; i < 12; i++) { const u = i / 12, h = lisse(lerp(vol.x, lui.x, u), lerp(vol.y, lui.y, u)); if (h != null && h > lerp(vol.z, lui.z, u) + 3) return true; } return false; }
  function suisDuel(dt) {
    const { E, lui } = duel, n = Math.max(1, Math.ceil(dt * 30)), pas = dt / n, s = O.perMetre(O.latOf(lui.y)), devant = (m) => { const V = Math.max(lui.V, 1); return lisse(lui.x + (lui.vel[0] / V) * m * s, lui.y - (lui.vel[1] / V) * m * s) ?? lui.sous.h; };
    let signe = '';
    for (let i = 0; i < n && !signe && !lui.fini; i++) { signe = DUEL.pas(E, ecartLui(), devant, pas); for (let j = 0; j < 4; j++) VOL.pas(lui, pas / 4); }
    if ((duel.t += dt) > 0.15) { duel.t = 0; E.cache = montagneEntre(); }
    // Se sont-ils touchés entre les deux images ? Face à face, ils se rapprochent de 8 m par image : on cherche le point le plus proche du trajet
    const r1 = ecartLui(), r0 = duel.r0 || r1, m = r1.map((q, i) => q - r0[i]), u = clamp(-(r0[0] * m[0] + r0[1] * m[1] + r0[2] * m[2]) / Math.max(m[0] ** 2 + m[1] ** 2 + m[2] ** 2, 1e-6), 0, 1); duel.r0 = r1;
    if (Math.hypot(...r0.map((q, i) => q + m[i] * u)) < (O.taille() + (duel.vu.long || 15)) * 0.36) { vol.fini = 'collision'; return termine('collision'); }
    if (lui.fini) { E.fini = 'gagné'; return finDuel('Il a touché le sol', 'En te suivant, ton adversaire est descendu trop bas. La victoire est pour toi.'); }
    if (signe === 'touche') { bruits.ding(880, 0.2); setTimeout(() => bruits.ding(1318, 0.2), 110); dis(`Touché ! ${E.pour} à ${E.contre}`, 2.6); }
    else if (signe === 'touché') { bruits.coup(420, 1.1, 0.5); leurres(effets, vol, 26); dis(`Il t'a eu : ${E.pour} à ${E.contre}. Vire serré pour le faire passer devant !`, 3.6); }
    else if (signe) return finDuel();
    if (E.vu?.on && !E.repos && (duel.bip -= dt) < 0) { duel.bip = lerp(0.3, 0.07, E.verrou); bruits.ding(lerp(620, 1100, E.verrou), 0.07, 0.09); } // le bip s'accélère jusqu'à la touche
  }
  // Leurres : des fusées éclairantes lâchées pour dégager
  function leurres(ef, v, n) { const [F, R] = v.ax; for (let i = 0; i < n; i++) { const c = i % 2 ? 1 : -1, w = 8 + Math.random() * 14; ef?.grain([-F[0] * i * 0.9 - R[0] * c, -F[1] * i * 0.9 - R[1] * c, -F[2] * i * 0.9], [v.vel[0] * 0.35 + R[0] * c * w, v.vel[1] * 0.35 + R[1] * c * w, v.vel[2] * 0.35 - 6 - Math.random() * 10], 1.6 + Math.random(), 0.9, 0.35, [1, 0.86, 0.5], 1); } }
  // L'adversaire à l'image : flamme, vapeur dans les virages, un léger filet de fumée pour le retrouver, leurres quand il dégage
  function animeLui(dt) {
    const { vu, lui, E } = duel, fige = pause || attente || Boolean(bilan?.arret); if (vu.etat !== 'pret') return;
    if (!duel.effets) { duel.effets = window.SENSATIONS?.cree(vue.THREE, { scene: vu.g, root: vu.avion, size: vu.demi * 2, longueur: vu.long, m: vue.m }, { O, mobile: false }) || null; duel.flamme = creeFlamme(vue.THREE, duel.p.id, lui.a, vu.avion); }
    const nuit = temps?.pret() ? temps.ici.nuit : 0; duel.k = fige ? duel.k : lerp(duel.k, clamp((lui.N - 0.9) / 0.1, 0, 1), part(dt, 0.12)); if (duel.flamme) regleFlamme(duel.flamme, duel.k);
    duel.effets?.maj(lui, dt, { fige, nuit, humide: 0 }); if (fige || !dt) return;
    const F = lui.ax[0], l = vu.long * 0.5, n = Math.min(12, Math.ceil((lui.V * dt) / 5)); for (let i = 0; i < n; i++) { const m = l + (i / n) * lui.V * dt; duel.effets?.grain([-F[0] * m, -F[1] * m, -F[2] * m], [0, 0, 0], 4.5, 0.7, 5, [0.8, 0.82, 0.86], 0.2); }
    if (E.C.casse > E.C.t && (duel.leurre = (duel.leurre ?? 0) - dt) < 0) { duel.leurre = 0.5; if (E.C.casse - E.C.t > 2.5) leurres(duel.effets, lui, 6); }
  }
  // Où un point de la scène tombe-t-il sur l'image ? k : taille, en pixels, d'un mètre vu à un mètre
  function projette(camera, W, H) {
    const P = camera.projectionMatrix.elements, M = camera.matrix.elements;
    return { k: P[5] * H * 0.5, voit: (p) => { const q = [p[0] - M[12], p[1] - M[13], p[2] - M[14]], sur = (i) => q[0] * M[i] + q[1] * M[i + 1] + q[2] * M[i + 2], x = sur(0), y = sur(4), z = -sur(8); return { x, y, z, X: (((P[0] * x) / z - P[8]) * 0.5 + 0.5) * W, Y: (0.5 - ((P[5] * y) / z - P[9]) * 0.5) * H }; } };
  }
  // Le viseur (la zone où il faut le tenir, à sa vraie taille), un cadre autour de l'adversaire, et une flèche quand il sort de l'image
  function repereDuel(camera) {
    if (!ui?.duel || !duel) return;
    const r = ui.duel, on = enVol && !attente && !bilan?.arret; r.hidden = !on; if (!on) return;
    const { E, vu } = duel, t = performance.now(); if (!duel.taille || t - duel.taille.t > 600) duel.taille = { t, W: ui.r.clientWidth, H: ui.r.clientHeight, serre: pilote.cache()[1] > 0 }; // serre : sur un téléphone, les boutons prennent le bas de l'image
    const { W, H } = duel.taille, { voit, k } = projette(camera, W, H), met = (el, s) => { if (el.style.transform !== s) el.style.transform = s; };
    const [viseur, cadre, vers] = r.children, r0 = ecartLui(), d = Math.hypot(...r0), q = voit(r0), etat = E.repos ? '' : E.vu?.on ? 'tient' : E.vu?.bonne && !E.cache ? 'portee' : '';
    if (r.dataset.etat !== etat) r.dataset.etat = etat;
    const nez = voit(vol.ax[0].map((c) => c * Math.max(d, 300))), montre = nez.z > 0 && !/passage|tour|hublot/.test(vueNow()); viseur.style.visibility = montre ? '' : 'hidden';
    if (montre) { met(viseur, `translate(${nez.X.toFixed(1)}px, ${nez.Y.toFixed(1)}px) translate(-50%, -50%)`); const l = `${(2 * k * Math.tan(E.N.cone * RAD) * (50 / 48)).toFixed(0)}px`; if (viseur.style.width !== l) viseur.style.width = viseur.style.height = l; const tour = Math.PI * parseFloat(l) * 0.96; viseur.children[1].style.strokeDasharray = `${(E.verrou * tour).toFixed(1)}px ${tour.toFixed(1)}px`; }
    const dans = q.z > 0 && q.X > 24 && q.X < W - 24 && q.Y > 70 && q.Y < H - 40, loin = DUEL.metres(d); cadre.style.visibility = dans ? '' : 'hidden'; vers.style.visibility = dans ? 'hidden' : '';
    if (dans) { const l = clamp((k * (vu.demi || 6) * 2.6) / q.z, 30, 260).toFixed(0); met(cadre, `translate(${q.X.toFixed(1)}px, ${q.Y.toFixed(1)}px)`); if (cadre.firstElementChild.style.width !== `${l}px`) cadre.firstElementChild.style.width = cadre.firstElementChild.style.height = `${l}px`; texte(cadre.lastElementChild, E.cache ? 'caché' : loin); }
    else { const a = Math.atan2(q.x, q.y), g = Math.min(W, H) * 0.34; met(vers, `translate(${(W / 2 + Math.sin(a) * Math.min(g * 1.5, W / 2 - 60)).toFixed(1)}px, ${(H / 2 - Math.cos(a) * g).toFixed(1)}px)`); met(vers.firstElementChild, `rotate(${(a / RAD).toFixed(0)}deg)`); texte(vers.lastElementChild, loin); }
  }
  // Vue « Adversaire » : notre avion devant, l'autre au fond. Touche B gardée : un coup d'œil ; appuyée une fois : la vue reste
  function versLui() { if (!duel) return; if (EXT === 'duel' && O.mode() === 'dehors') return choisitVue(avantLui); avantLui = vueNow() === 'duel' ? 'suite' : vueNow(); regardLui = performance.now(); choisitVue('duel'); }
  function cameraLui(dt) {
    if (!duel) { EXT = 'suite'; return null; }
    const r = ecartLui(), d = Math.hypot(...r) || 1, u = r.map((q) => q / d), sur = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; let h = duel.haut.map((q, i) => lerp(q, i === 2 ? 1 : 0, part(dt, 0.8)));
    const c = sur(h, u); h = h.map((q, i) => q - c * u[i]); const l = Math.hypot(...h); h = l > 0.02 ? h.map((q) => q / l) : vol.ax[1]; duel.haut = h;
    const T = O.taille(), pos = u.map((q, i) => -q * T * 2.1 + h[i] * T * 0.5), v = r.map((q, i) => q - pos[i]), n = Math.hypot(...v); doppler = 1; loinVu = 0;
    if (vol.z + pos[2] < vol.sous.h + 3) pos[2] = vol.sous.h + 3 - vol.z;
    return { pos, fwd: v.map((q, i) => q / n - h[i] * 0.06), up: h, fov: 46 };
  }
  // Carte de fin. « pourquoi » : le duel s'est arrêté autrement (chute, collision)
  function finDuel(titre, pourquoi) {
    const { E, p } = duel; if (!E.fini) E.fini = 'perdu';
    const g = E.fini === 'gagné', record = DUEL.note(E), suite = g && E.niveau < DUEL.NIVEAUX.length - 1, b = (a, t, on) => `<button type="button" ${on ? 'class="sm-oui"' : ''} data-a="${a}">${t}</button>`;
    bilan = { arret: true }; if (g) { bruits.ding(880); setTimeout(() => bruits.ding(1174), 140); setTimeout(() => bruits.ding(1480), 280); } else if (E.fini === 'perdu' && !titre) bruits.coup(300, 0.9, 0.7);
    const l = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
    ui.bilan.innerHTML = `<h2>${titre || (g ? 'Duel gagné !' : E.fini === 'nul' ? 'Égalité' : 'Il a été le plus fort')}</h2><p>${pourquoi || (g ? `Tu as battu le ${esc(p.name)}, niveau ${E.N.nom.toLowerCase()}.${record ? ' C\'est ton meilleur temps.' : ''}` : E.fini === 'nul' ? 'Personne n\'a marqué assez de touches avant la fin du temps.' : 'Un truc de pilote : dans un virage serré, ralentis un peu. À vitesse moyenne, ton avion tourne bien plus court.')}</p>
      <dl>${l('Touches', `${E.pour} à ${E.contre}`)}${l('Durée', DUEL.temps(E.t))}${l('Temps dans ton viseur', `${nf0.format(E.tenu)} s`)}${l('Virage le plus fort', `${nf1.format(E.gMax)} g`)}</dl>
      <div class="sm-choix">${suite ? b('autreduel', `Niveau ${DUEL.NIVEAUX[E.niveau + 1].nom.toLowerCase()}`, true) : ''}${b('recommence', 'Revanche', !suite)}${b('choisir', 'Changer de duel')}</div>`;
    ui.bilan.hidden = false; ui.bilan.querySelector('button').focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------
  // Patrouille (patrouille.js, patrouille3d.js) : voler en formation avec sept autres Alpha Jet ; ici, le départ, les commandes et la fin
  // ---------------------------------------------------------------------
  let pat = null; // { D (l'état, dans patrouille.js), vue (les avions, la fumée, les repères), coupe (ta fumée éteinte), taille }
  const patChoisie = () => { const c = choix.patrouille || {}; return { niveau: PATROUILLE.NIVEAUX[c.niveau] ? c.niveau : 0, lieu: PATROUILLE.LIEUX.some((l) => l.id === c.lieu) ? c.lieu : 'azur' }; };
  const motsPat = () => { const h = choix.inverse ? ['↑', '↓'] : ['↓', '↑'], m = choix.inverse ? ['haut', 'bas'] : ['bas', 'haut']; return { avance: touche('tape Z', 'pousse un peu les gaz'), recule: touche('tape S', 'baisse un peu les gaz'), descend: touche(`tape ${h[0]}`, `manche un peu vers le ${m[0]}`), monte: touche(`tape ${h[1]}`, `manche un peu vers le ${m[1]}`), gauche: touche('tape ←', 'manche un peu à gauche'), droite: touche('tape →', 'manche un peu à droite') }; };
  function lancePat(c) {
    choix.patrouille = c = { ...patChoisie(), ...c }; garde();
    const p = avionDe(PATROUILLE.MODELE), lieu = PATROUILLE.LIEUX.find((q) => q.id === c.lieu), a = parCode?.get(lieu.aero); if (!a) return;
    const W = PATROUILLE.pose(PATROUILLE.voie(c.niveau), lieu), e = PATROUILLE.etat(W, PATROUILLE.TOI, 0), s = O.perMetre(lieu.passe.lat), f = e.f, k = [-210, -12]; // tu arrives par derrière, un peu plus bas
    const x = O.mercX(lieu.passe.lon) + (e.p[0] + f[0] * k[0]) * s, y = O.mercY(lieu.passe.lat) - (e.p[1] + f[1] * k[0]) * s, z = e.p[2] + k[1];
    lance({ modele: p.id, nom: p.name, type: p.type, shape: SHAPES.shapeOf({ t: p.type }), peinture: PATROUILLE.PEINTURE, habille: habilleur(p, PATROUILLE.PEINTURE), a, bout: boutDe(a, ''), choisi: true, mode: 'vol', pat: { ...c, lieu, W, debut: { lat: O.latOf(y), lon: O.lonOf(x), z, cap: e.cap, vi: ((W.N.V + 6) * Math.sqrt(VOL.densite(z))) / KT } } });
  }
  function creePat({ pat: { niveau, lieu, W } }) {
    if (!trafic) throw new Error('les autres avions ne peuvent pas être dessinés ici');
    const p = avionDe(PATROUILLE.MODELE), D = PATROUILLE.commence(niveau, vol); D.W = PATROUILLE.neuve(W); D.cale = choix.cale; vol.auto = null;
    const habits = (gltf) => { const { livery } = peinsAvion(vue.THREE, gltf, p, PATROUILLE.PEINTURE, 3072, 0.7); return { livery, colors: { derive: CATS.military.color, ...livery?.couleurs } }; };
    pat = { D, coupe: false, taille: null, vue: PATROUILLE3D.cree({ THREE: vue.THREE, vue, trafic, O, D, lieu, habits, spec: TYPES[p.type] || AIRCRAFT_SIZES[p.type] || null, mobile: Math.min(innerWidth, innerHeight) < 600 }) };
    PATROUILLE.pas(D, pat.vue.ici(vol), 0); pat.vue.place(vol); ui.pat.hidden = false; ui.pat.lastElementChild.outerHTML = PATROUILLE3D.JAUGE(D.N.r1, D.N.r2); ui.b('fumee').hidden = false; marqueFumee();
  }
  function finiPat() { if (!pat) return; pat.vue.jette(); pat = null; if (vol) vol.ordre = null; if (ui) { ui.pat.hidden = true; ui.b('fumee').hidden = true; } }
  function annoncePat() {
    const { N } = pat.D;
    return `<b>Patrouille</b><small>Niveau ${N.nom.toLowerCase()}</small><ul class="sm-buts"><li class="on"><i>★</i><span>Rejoins le rond : c'est ta place, au bout à droite</span></li><li class="on"><i>★</i><span>Restes-y : plus tu y passes de temps, plus tu as d'étoiles</span></li><li class="on"><i>★</i><span>${!choix.cale ? 'Tu pilotes tout toi-même' : `L'avion suit le meneur. ${touche('Les flèches, Z et S', 'Le manche et les gaz')} le déplacent dans la formation`}</span></li></ul><span>${touche('Appuie sur une touche', 'Touche l\'écran')} pour commencer</span>`;
  }
  // Calé sur le meneur ? Alors le manche et les gaz déplacent l'avion dans la formation, et patrouille.js donne les ordres
  function callePat(g, dt) { const { D } = pat; D.cale = choix.cale; const ok = PATROUILLE.suis(D, [vol.sx, clamp(g, -1, 1), vol.sy], Math.min(dt, 0.05)); pat.frein = ok && Boolean(D.frein); return ok; }
  function suisPat(dt) {
    const { D, vue: v } = pat, signes = PATROUILLE.pas(D, v.ici(vol), dt); v.place(vol);
    for (const q of signes) {
      if (q.dit) { bruits.ding(587, 0.1, 0.1); dis(`Le meneur : « ${q.dit} »`, 3.6); }
      else if (q.allume) { bruits.coup(900, 0.25, 0.8); }
      else if (q.eclate) dis('Éclatement ! Chacun part de son côté', 4);
      else if (q.fin) return finPat();
    }
    const fini = D.t > D.W.fin; pat.pres = !fini && v.contact(vol, 1.25);
    if (D.niveau && !fini && v.contact(vol, 0.8)) { vol.fini = 'collision'; termine('collision'); } // en Facile, on ne se touche pas : l'alerte suffit
  }
  function coupeFumee() { if (!pat) return; pat.coupe = !pat.coupe; marqueFumee(); dis(pat.coupe ? 'Ta fumée est coupée.' : 'Ta fumée est rallumée.', 2); }
  const marqueFumee = () => { ui.b('fumee').classList.toggle('muet', pat.coupe); };
  function reperePat(camera) {
    const r = ui.pat, on = enVol && !attente && !bilan?.arret; r.hidden = !on; if (!on) return;
    const t = performance.now(); if (!pat.taille || t - pat.taille.t > 600) pat.taille = { t, W: ui.r.clientWidth, H: ui.r.clientHeight };
    const { W, H } = pat.taille; pat.vue.repere(r, { ...projette(camera, W, H), W, H, dehors: O.mode() === 'dehors' });
  }
  // Carte de fin. « pourquoi » : le vol s'est arrêté autrement (chute, collision)
  function finPat(titre, pourquoi) {
    const { D } = pat, p = PATROUILLE.note100(D), rate = Boolean(titre), n = rate ? 0 : PATROUILLE.etoiles(p), record = !rate && PATROUILLE.garde(D), suite = n > 1 && D.niveau < PATROUILLE.NIVEAUX.length - 1, b = (a, t, on) => `<button type="button" ${on ? 'class="sm-oui"' : ''} data-a="${a}">${t}</button>`, l = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
    D.fini = 'fin'; bilan = { arret: true }; if (n) { bruits.ding(880); setTimeout(() => bruits.ding(1174), 140); if (n === 3) setTimeout(() => bruits.ding(1480), 280); }
    ui.bilan.innerHTML = `${etoiles3(n)}<h2>${titre || ['Encore un entraînement', 'Tu as tenu ta place', 'Belle patrouille', 'Parfaitement en place'][n]}</h2><p>${pourquoi || `Niveau ${D.N.nom.toLowerCase()}.${record ? ' C\'est ton meilleur résultat.' : n < 3 ? ` ${PATROUILLE.SEUILS[n]} % en place pour ${n ? 'l\'étoile suivante' : 'une étoile'}.` : ''}${n < 2 ? ' Un truc de pilote : de petits coups sur les touches, et attends de voir l\'effet.' : ''}`}</p>
      <dl>${l('En place', `${p} %`)}${l('Temps au plus près', `${nf0.format(D.place)} s sur ${nf0.format(D.temps)}`)}${l('Plus grand écart', D.temps > 1 ? PATROUILLE.metres(D.pire) : '—')}</dl>
      <div class="sm-choix">${suite ? b('autrepat', `Niveau ${PATROUILLE.NIVEAUX[D.niveau + 1].nom.toLowerCase()}`, true) : ''}${b('recommence', 'Recommencer', !suite)}${b('choisir', 'Changer de niveau ou de lieu')}</div>`;
    ui.bilan.hidden = false; ui.bilan.querySelector('button').focus({ preventScroll: true });
  }

  function montreBilan() {
    const { n, c, p, seuil, cote, bout, pont } = bilan, mot = ['', 'Aïe, ça a secoué', 'Un peu dur', 'Bon atterrissage', 'Très bel atterrissage', 'Atterrissage parfait'][n], ventre = vol.trainK < 0.5 && !fixe;
    ui.bilan.innerHTML = `<div class="sm-etoiles" role="img" aria-label="${n} étoiles sur 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</div><h2>${pont ? ['', 'Appontage limite', 'Appontage brutal', 'Bon appontage', 'Très bel appontage', 'Appontage parfait'][n] : p ? ventre ? 'Posé sur le ventre' : mot : 'Posé en dehors d\'une piste'}</h2>
      <dl><div><dt>Descente au contact</dt><dd>${nf1.format(Math.max(0, c.descente))} m/s</dd></div><div><dt>Vitesse</dt><dd>${vSpeed(c.vi)[0]}</dd></div>${c.rebonds ? `<div><dt>Rebonds</dt><dd>${c.rebonds}</dd></div>` : ''}
      ${pont ? `<div><dt>Brin accroché</dt><dd>n° ${pont.i + 1} sur 3</dd></div><div><dt>Écart avec l'axe</dt><dd>${nf1.format(Math.abs(cote))} m</dd></div>` : p ? `<div><dt>Après le début de la piste ${esc(bout)}</dt><dd>${nf0.format(seuil)} m</dd></div><div><dt>Écart avec l'axe</dt><dd>${nf0.format(Math.abs(cote))} m</dd></div>` : ''}</dl>
      ${choix.aide && n === 4 ? '<p class="sm-petit">La cinquième étoile se gagne sans l\'aide au pilotage.</p>' : ''}${ditPanne()}
      <div class="sm-choix"><button type="button" class="sm-oui" data-a="repars">Redécoller</button><button type="button" data-a="recommence">Recommencer</button><button type="button" data-a="choisir">Changer d'avion ou de lieu</button></div>`;
    ui.bilan.hidden = false;
  }

  // Relief devant l'avion dans les 25 prochaines secondes ?
  let danger = false;
  function relief() {
    danger = false;
    if (vol.sol) return;
    // Près d'une piste, train sorti : descendre est normal, seule une vraie butte compte
    const q = versPiste(), pose = vol.trainK > 0.5 && (vol.sous.proche || (q && q.loin < 9000));
    if (pose && q?.enFace) return;
    const s = O.perMetre(O.latOf(vol.y));
    if (ville && !pose && vol.h < 700) for (let d = 60; d <= vol.V * 9; d += 28) if (ville.touche(vol.x + vol.f[0] * d * s, vol.y - vol.f[1] * d * s, vol.z + vol.f[2] * d - 12)) { danger = 'immeuble'; return; }
    const devant = defi && (defi.anneaux || defi.d.sorte === 'ras') ? 7 // ces défis se jouent tout près du sol
      : vol.franc && vol.a.g > 5 ? clamp(3 + (Math.abs(vol.roulis) > 90 ? 1 : 0) + (Math.abs(vol.gamma) * RAD * vol.V) / (9.81 * (vol.a.g * 0.6 - 1)), 6, 25) // en voltige : le temps qu'il faut vraiment pour redresser
      : 25;
    for (let t = 4; t <= devant; t += 3) { const d = vol.V * t, h = O.groundAt(vol.x + vol.f[0] * d * s, vol.y - vol.f[1] * d * s); if (h != null && (pose ? vol.z - vol.a.pattes < h + 15 && h > vol.sous.h + 15 : vol.z + vol.f[2] * d < h + Math.min(40, vol.h * 0.4))) { danger = true; return; } }
  }

  // Conseils : un seul à la fois, selon le moment du vol
  let dit = { t: '', fin: 0 };
  const dis = (t, s = 5) => { dit = { t, s, fin: performance.now() + s * 1000 }; };
  const vKt = (kt) => vSpeed(kt)[0];
  function conseil() {
    if (performance.now() < dit.fin) return dit.t;
    if (duel) return DUEL.conseil(duel.E, motsDuel());
    if (pat) return PATROUILLE.conseil(pat.D, motsPat());
    const cp = panne && PANNES.conseil(panne, vol, motsPanne); if (cp) return cp;
    const { a } = vol, direct = !choix.aide && !a.fbw, haut = touche(choix.inverse ? '↓' : '↑', choix.inverse ? 'le manche vers le bas' : 'le manche vers le haut');
    if (vol.cata) return vol.cata.etat === 'pret' ? `Mets les gaz à fond : ${touche('maintiens Z', 'pousse la manette de gauche vers le haut')}. La catapulte part toute seule` : vol.cata.etat === 'compte' ? 'Accroche-toi : la catapulte va partir' : '';
    if (vol.brin) return '';
    if (vol.amerri) return '';
    if (vol.panne && !vol.sol && plane()) { // planer jusqu'à la piste : la hauteur qui reste, comparée à la distance
      const q = versPiste(), p = q ? Math.atan2(q.h, Math.max(q.loin, 1)) / RAD : 7;
      if (vol.h < 12) return choix.aide ? 'Laisse l\'avion se poser, garde-le bien au milieu' : 'Lève doucement le nez pour arrondir';
      if (vol.vi < a.vref * 0.88) return `Baisse un peu le nez : garde plus de ${vKt(a.vref * 0.92)}`;
      if (p < 6) return 'Tu es bas : va tout droit vers la piste, sans volets';
      if (p > 9.5) return vol.h > 350 && !q?.enFace ? 'Tu as de la marge : fais un détour avant de t\'aligner' : `Trop haut : sors les volets${touche(' : F', '')}, ou zigzague un peu`;
      return q?.enFace ? 'Bonne hauteur. Suis les cadres bleus' : 'Bonne hauteur : suis la flèche vers la piste';
    }
    if (vol.panne && panne && !vol.sol && !(vol.sous.eau && vol.h < 420)) return vol.vi < a.vref * 1.05 ? `Baisse un peu le nez : garde plus de ${vKt(a.vref * 1.1)}` : `Tu planes. ${touche('Appuie sur L', 'Touche « Atterrir »')} : la flèche te mène à la piste la plus proche`;
    if (vol.panne && !vol.sol) {
      if (vol.train && !fixe) return `Rentre le train${touche(' : G', '')} : sur l'eau, il ferait basculer l'avion`;
      if (vol.h < 60) return choix.aide ? 'Ailes bien à plat, et laisse l\'avion se poser' : 'Lève doucement le nez, ailes bien à plat';
      if (vol.vi < a.vref * 1.12) return `Baisse un peu le nez : garde plus de ${vKt(a.vref * 1.15)}`;
      if (vol.h < 420 && vol.volets < 1) return `Sors un cran de volets${touche(' : F', '')}`;
      if (vol.h < 420) return 'Vise le milieu de l\'eau, ailes bien à plat';
      return `Plus de moteurs : l'avion plane. ${panne ? 'Vise l\'eau calme' : 'Suis le fleuve'}, autour de ${vKt((Math.round((a.vref * 1.35 * KT * 3.6) / 10) * 10) / KT / 3.6)}`;
    }
    if (defi && !defi.d.parcours && defi.d.sorte === 'monte' && vol.vole && !vol.train && !vol.volets) return vol.gaz < 0.95 ? `Gaz à fond${touche(' : maintiens Z', '')}` : '';
    if (defi && (defi.anneaux || defi.d.sorte === 'ras')) return '';
    if (vol.sol && vol.posee) return vol.V > 12 ? `Posé ! Freine : ${touche('maintiens Espace', 'garde le doigt sur Freins')}` : '';
    if (vol.sol) {
      if (vol.V < 2 && vol.gaz < 0.5) return `Mets les gaz à fond : ${touche('maintiens Z', 'pousse la manette de gauche vers le haut')}`;
      if (vol.vi < a.vr * 0.9) return vol.gaz > 0.5 ? `${a.mono && !choix.aide ? 'L\'hélice tire l\'avion à gauche : garde l\'axe' : 'Garde l\'axe'} avec ${touche('← →', 'le manche')}. On décolle à ${vKt(a.vr)}` : '';
      if (vol.rotation) return 'Le nez se lève : l\'avion va décoller';
      return `Lève le nez : ${touche(`maintiens ${haut}`, haut)}`;
    }
    const q = versPiste();
    if (cible?.montre && q) {
      if (q.enFace && q.d < 14000) {
        if (!vol.train && !fixe) return `Sors le train d'atterrissage${touche(' : G', '')}`;
        if (vol.volets < 1) return `Sors les volets${touche(' : F', '')}`;
        if (vol.volets < 2 && q.d < 8000) return `Encore un cran de volets${touche(' : F', '')}`;
        if (!vol.auto && vol.vi > a.vref + 24 && q.d < 9000) return `Trop vite : réduis les gaz${touche(' (S)', '')}. Vise ${vKt(vApproche())}`;
        if (vol.h < 12) return q.p.pont ? 'Garde la même pente jusqu\'au pont, sans arrondir' : choix.aide ? 'Laisse l\'avion se poser, garde-le bien au milieu' : `Coupe les gaz et lève doucement le nez`;
        if (Math.abs(q.cote) > 25 + q.d * 0.018) return `${q.p.pont ? 'Le pont' : 'La piste'} est plus à ${q.cote > 0 ? 'gauche' : 'droite'}${vol.axe ? ' : l\'aide t\'y ramène' : ` : tourne un peu${touche(q.cote > 0 ? ' avec ←' : ' avec →', '')}`}`;
        if (q.angle > 3.7) return 'Trop haut : descends un peu plus';
        if (q.angle < 2.4 && q.d > 900) return 'Trop bas : remonte un peu';
        return q.d > 2500 ? 'Bien aligné. Garde cette pente' : 'Parfait, continue comme ça';
      }
      return `Suis la flèche vers ${cible.p.pont ? 'le porte-avions' : `la piste ${esc(cible.p.noms[cible.sens])}`}. ${Math.abs(vol.z - q.bonne) > 250 ? `${vol.z > q.bonne ? 'Descends' : 'Monte'} vers ${vAlt(Math.round(q.bonne / FT / 100) * 100)[0]} d'altitude` : vol.vi > a.vref * 1.8 ? 'Tu peux ralentir' : ''}`;
    }
    if (vol.vole && vol.train && !fixe && vol.h > 15 && vol.vz > 0.5) return `Ça monte ! Rentre le train${touche(' : G', '')}`;
    if (vol.volets && vol.vole && vol.vi > a.vref * 1.25) return `Rentre les volets${touche(' : D', '')}`;
    if (vol.vole && vol.h > 60 && !vol.dit && !defi) { vol.dit = true; dis(`Tu voles ! Pour te poser, ${touche('appuie sur L', 'touche « Atterrir »')} : un guide te montre la piste.`, 9); }
    if (direct && vol.vole && !compense && vol.h > 100 && Math.abs(vol.sy) > 0.15 && touche(true, false)) return `Tu dois ${vol.sy > 0 ? 'tirer' : 'pousser'} sans arrêt ? Règle le compensateur : ${vol.sy > 0 ? 'I' : 'K'}`;
    return '';
  }
  function alerte() {
    if (attente) return '';
    if (vol.queue > 0) { if (!vol.queueVue) { vol.queueVue = performance.now(); bruits.coup(700, 0.6, 0.7); } if (performance.now() - vol.queueVue < 4000) return 'La queue a frotté la piste : lève le nez moins haut'; }
    if (vol.sol) return panne?.id === 'pneu' ? PANNES.alerte(panne, vol) : '';
    if (danger && !vol.panne) return danger === 'immeuble' ? 'Immeuble ! Monte' : 'Relief ! Monte';
    if (duel?.E.menace > 0.04) return 'Il te vise ! Vire serré';
    if (pat?.pres) return 'Trop près ! Écarte-toi';
    const ap = panne && PANNES.alerte(panne, vol); if (ap) return ap;
    if (vol.plein) return 'Trop lent : gaz à fond automatiques';
    if (vol.tropLent) return 'Décrochage ! Baisse le nez, mets les gaz';
    if (vol.vi > vol.a.vfe[vol.volets]) return 'Trop vite pour les volets';
    if (vol.vi > vol.a.vmax * 1.01 || vol.mach > vol.a.mach * 1.01) return 'Trop vite : réduis les gaz';
    if (vol.aide === false && !vol.libre && Math.abs(vol.roulis) > 50 && !/chasse|ecole|leger/.test(vol.a.famille)) return 'L\'avion penche trop';
    return '';
  }

  // =====================================================================
  // Instruments et boutons, posés sur l'image
  // =====================================================================
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    vue: svg('<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>'), son: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z"/><path class="on" d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'),
    pause: svg('<path d="M9 6v12M15 6v12"/>'), plat: svg('<path d="M2.500 13h6.500M15 13h6.500M9 13a3 3 0 0 1 6 0M12 10V6.500"/>'), manche: svg('<path d="M12 15V8.500M6 19.500a6 4.500 0 0 1 12 0z"/><circle cx="12" cy="6" r="2.600"/>'), fleche: svg('<path d="M12 4l6 15-6-4-6 4z"/>'), fumee: svg('<path d="M3 12h5M3 7.500h3M3 16.500h3"/><circle cx="13" cy="12" r="3.500"/><path class="on" d="M15 8a3.500 3.500 0 1 1 3.500 6.500A3.200 3.200 0 0 1 14.500 17"/>'), cible: svg('<circle cx="12" cy="12" r="6.5"/><path d="M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5"/>'),
  };
  function creeUi() {
    const r = document.createElement('div');
    r.id = 'sm';
    r.innerHTML = `
      <div class="sm-brume"></div><div class="sm-voile"></div>
      <div class="sm-duel" aria-hidden="true" hidden><svg class="sd-viseur" viewBox="-50 -50 100 100"><circle r="48"/><circle class="tient" r="48" transform="rotate(-90)"/><path d="M-4 0h8M0-4v8"/></svg><div class="sd-lui"><i></i><b></b></div><div class="sd-vers">${IC.fleche}<b></b></div></div>
      <div class="sm-duel sm-pat" aria-hidden="true" hidden><svg class="sd-viseur" viewBox="-50 -50 100 100"><circle r="48"/><path d="M-50 0h9M41 0h9M0-50v9M0 41v9"/></svg><div class="sd-vers">${IC.fleche}<b></b></div><i></i></div>
      <div class="sm-haut">
        <div class="sm-vals">
          <div><span>Vitesse</span><b data-v="vi"></b><small data-s="vi"></small></div><div><span>Altitude</span><b data-v="alt"></b><small data-s="alt"></small></div>
          <div><span>Hauteur</span><b data-v="h"></b><small>sous l'avion</small></div><div><span>Cap</span><b data-v="cap"></b><small data-s="cap"></small></div><div><span data-l="vz">Montée</span><b data-v="vz"></b><small data-s="vz"></small></div>
          <div class="sm-vent"><span>Vent</span><b data-v="vent"></b><small data-s="vent"></small></div><div class="sm-n"><span>Gaz</span><b data-v="gaz"></b><small data-s="gaz"></small></div>
        </div>
        <div class="sm-piste" hidden><i>${IC.fleche}</i><b></b><span></span></div>
        <p class="sm-alerte" role="alert" hidden></p>
        <p class="sm-conseil" role="status" hidden></p>
        <button type="button" class="sm-secours" data-a="secours" hidden><b></b><kbd>J</kbd></button>
      </div>
      <div class="sm-outils"><button type="button" data-a="plat" title="Remettre l'avion à plat (E)" hidden>${IC.plat}<span>À plat</span></button><button type="button" data-a="lui" title="Regarder l'adversaire (B)" hidden>${IC.cible}<span>Adversaire</span></button><button type="button" data-a="fumee" title="Allumer ou couper ta fumée (H)" hidden>${IC.fumee}<span>Fumée</span></button><button type="button" data-a="regard" title="Regarder les commandes, puis devant (V)" hidden>${IC.manche}<span></span></button><button type="button" data-a="vue" title="Changer de vue (C)">${IC.vue}<span>Extérieur</span></button><button type="button" data-a="son" title="Son (M)" aria-label="Son">${IC.son}</button><button type="button" data-a="pause" title="Pause (P)" aria-label="Pause">${IC.pause}</button></div>
      <div class="sm-gauche">
        <div class="sm-gaz" role="slider" tabindex="-1" aria-label="Gaz" aria-valuemin="0" aria-valuemax="100"><i></i><u></u><b></b><span>Gaz</span></div>
        <canvas class="sm-horizon" width="260" height="260" aria-hidden="true"></canvas>
      </div>
      <div class="sm-cmds">
        <button type="button" data-a="auto"><b>Vitesse auto</b><small></small><kbd>A</kbd></button>
        <div class="sm-volets"><b>Volets</b><small></small><button type="button" data-a="vmoins" aria-label="Rentrer les volets">−<kbd>D</kbd></button><button type="button" data-a="vplus" aria-label="Sortir les volets">+<kbd>F</kbd></button></div>
        <button type="button" data-a="train"><b>Train</b><small></small><kbd>G</kbd></button>
        <button type="button" data-a="frein"><b>Freins</b><small></small><kbd>Espace</kbd></button>
        <button type="button" data-a="guide"><b>Atterrir</b><small></small><kbd>L</kbd></button>
      </div>
      <div class="sm-manche" aria-hidden="true"><i></i></div>
      <button type="button" class="sm-pret" hidden></button>
      <button type="button" class="sm-passe" data-a="passe">Passer<kbd>Espace</kbd></button>
      <section class="sm-carte sm-bilan" hidden></section>
      <section class="sm-carte sm-pause" hidden></section>
      <p class="sm-simule">Simulateur : ce vol n'est pas réel</p>`;
    O.racine().append(r); hVu = '';
    const q = (s) => r.querySelector(s);
    ui = { r, val: (k) => q(`[data-v="${k}"]`), sub: (k) => q(`[data-s="${k}"]`), voile: q('.sm-voile'), piste: q('.sm-piste'), alerte: q('.sm-alerte'), conseil: q('.sm-conseil'), secours: q('.sm-secours'), brume: q('.sm-brume'), gaz: q('.sm-gaz'), horizon: q('.sm-horizon'), manche: q('.sm-manche'), pret: q('.sm-pret'),
      bilan: q('.sm-bilan'), pause: q('.sm-pause'), b: (a) => q(`[data-a="${a}"]`), duel: q('.sm-duel'), pat: q('.sm-pat'), vols: q('.sm-volets small'), vz: q('[data-l="vz"]') };
    const faire = { fumee: coupeFumee, secours: () => secours(), passe: passeAccident, autrepat: () => lancePat({ niveau: Math.min(depart.pat.niveau + 1, PATROUILLE.NIVEAUX.length - 1) }), lui: () => versLui(), autreduel: () => lanceDuel({ ...depart.duel, niveau: Math.min(depart.duel.niveau + 1, DUEL.NIVEAUX.length - 1) }), plat: aPlat, vue: changeVue, regard: regarde, son: coupeSon, pause: () => mettrePause(true), auto: vitesseAuto, vmoins: () => volets(-1), vplus: () => volets(1), train, guide, recommence: () => lance(depart), choisir: () => { quitte(true); ouvre(); }, quitte: () => quitte(), suivant: () => autreDefi(DEFIS.suivant(defi.d)), plusdur: () => autreDefi(DEFIS.plusDur(defi.d)), reprends: () => mettrePause(false), repars: () => { bilan = null; ui.bilan.hidden = true; vol.volets = 1; demiTour(); } };
    r.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && faire[b.dataset.a]) { faire[b.dataset.a](); if (e.detail) b.blur(); } });
    r.addEventListener('input', (e) => { const c = e.target.dataset.o; if (c) { choix[c] = e.target.checked; garde(); } });
    ui.pause.addEventListener('click', (e) => { const k = e.target.closest('[data-k]'); if (k) { declenche(k.dataset.k); marquePannes(ui.pause); return; } const b = e.target.closest('[data-t], [data-h]'); if (b && prendsTemps(b)) { marqueTemps(ui.pause); changeTemps(); } });
    ui.pret.addEventListener('click', partez);
    // Frein : tant que le doigt ou la souris reste dessus
    const f = ui.b('frein'), bas = (v) => (e) => { e.preventDefault(); doigt.frein = v; f.classList.toggle('on', v); };
    f.addEventListener('pointerdown', bas(true)); for (const t of ['pointerup', 'pointerleave', 'pointercancel']) f.addEventListener(t, bas(false));
    // Manette des gaz
    const regle = (e) => { const b = ui.gaz.getBoundingClientRect(); vol.auto = null; vol.gaz = clamp((b.bottom - 8 - e.clientY) / (b.height - 16), 0, 1); if (vol.gaz > 0.96) vol.gaz = 1; if (vol.gaz < 0.04) vol.gaz = 0; };
    ui.gaz.addEventListener('pointerdown', (e) => { ui.gaz.setPointerCapture(e.pointerId); regle(e); });
    ui.gaz.addEventListener('pointermove', (e) => { if (ui.gaz.hasPointerCapture(e.pointerId)) regle(e); });
    // Manche tactile
    const m = ui.manche, bouge = (e) => { const b = m.getBoundingClientRect(), R = b.width / 2; let x = (e.clientX - b.left - R) / (R * 0.72), y = (e.clientY - b.top - R) / (R * 0.72); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const z = (k) => (Math.abs(k) < 0.08 ? 0 : k); Object.assign(doigt, { x: z(x), y: z(y), on: true }); m.firstElementChild.style.transform = `translate(${x * 36}%, ${y * 36}%)`; if (attente) partez(); };
    m.addEventListener('pointerdown', (e) => { m.setPointerCapture(e.pointerId); bouge(e); });
    m.addEventListener('pointermove', (e) => { if (m.hasPointerCapture(e.pointerId)) bouge(e); });
    for (const t of ['pointerup', 'pointercancel']) m.addEventListener(t, () => { Object.assign(doigt, { x: 0, y: 0, on: false }); m.firstElementChild.style.transform = ''; });
  }
  // Après l'arrêt : l'avion est replacé au bout de la piste, prêt à repartir
  function demiTour() {
    const { piste } = vol.sous; vol.posee = vol.arrondi = false; vol.contact = null; vol.rebonds = 0; vol.gaz = 0; vol.vole = false; vol.dit = false; vol.train = true; viser(null); PANNES?.repare(vol); armePanne(); // un mécanicien est passé
    if (!piste) return;
    if (piste.p.pont) { place(piste.p, 0, 'sol'); return dis(vol.cata ? 'L\'avion est revenu sur la catapulte.' : 'L\'avion est revenu au début du pont.', 4); }
    const { p, sens } = piste, reste = sens ? piste.u : p.L - piste.u;
    if (((hauteur(p, p.L) - hauteur(p, 0)) / p.L) * (sens ? -1 : 1) > 0.04) { place(p, 1 - sens, 'sol'); return dis('Piste en pente : tu repars dans l\'autre sens, en descendant.', 5); }
    if (reste > vol.a.vref * 14) return dis('Il reste assez de piste devant toi : mets les gaz !', 5);
    place(p, sens, 'sol'); dis('L\'avion est revenu au début de la piste.', 4);
  }

  const texte = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  // Comme dans un cockpit, l'écran reste dégagé : boutons et manette s'effacent quand la souris ne bouge plus
  // (sur un écran tactile, ils restent toujours là : voir simulateur.css)
  let instr = 0, vif = 0;
  const reveille = (ms) => { vif = Math.max(vif, performance.now() + ms); ui?.r.classList.remove('calme'); };
  addEventListener('pointermove', (e) => { if (ouvert && e.movementX ** 2 + e.movementY ** 2 > 2) reveille(3200); });
  addEventListener('pointerdown', () => { if (ouvert) reveille(3200); });
  function instruments(t) {
    if (!ui) return;
    horizon();
    if (t - instr < 90) return;
    instr = t;
    const mets = (k, [a, b]) => { texte(ui.val(k), a); if (ui.sub(k)) texte(ui.sub(k), b || ' '); };
    const sec = panne && !bilan?.arret ? PANNES.bouton(panne, vol) : ''; if (ui.secours.hidden === Boolean(sec)) ui.secours.hidden = !sec; if (sec) texte(ui.secours.firstElementChild, sec);
    ui.r.classList.toggle('noir', Boolean(panne?.noir)); // panne électrique : plus de chiffres
    mets('vi', vSpeed(Math.max(0, panne?.viVu ?? vol.vi)));
    mets('alt', vAlt(Math.round(vol.z / FT / 10) * 10));
    texte(ui.val('h'), vol.sol ? 'Au sol' : vAlt(Math.max(0, vol.h) / FT)[0]);
    mets('cap', vHeading(vol.cap));
    const fpm = Math.round((vol.vz / FT) * 6) * 10, vs = vol.sol || Math.abs(fpm) < 60 ? 0 : fpm;
    mets('vz', vVRate(Math.abs(vs)).map((q) => q.replace('+', '').replace(/(\d{2}),\d/, '$1'))); // au-delà de 10 km/h, sans décimale
    texte(ui.vz, vs < 0 ? 'Descente' : vs > 0 ? 'Montée' : 'En palier');
    // Vent là où se trouve l'avion, et d'où il souffle par rapport au nez
    const { e, n } = vol.vent, fort = Math.hypot(e, n) / KT, dou = ecart(vol.cap, Math.atan2(-e, -n) / RAD), cote = Math.abs(dou) < 35 ? 'de face' : Math.abs(dou) > 145 ? 'de dos' : dou > 0 ? 'de droite' : 'de gauche';
    mets('vent', fort < 1 ? ['Calme', ''] : [vSpeed(Math.round(fort))[0], cote]);
    const g = Math.round(vol.gaz * 100);
    ui.gaz.style.setProperty('--g', vol.gaz); ui.gaz.style.setProperty('--n', vol.N); ui.gaz.setAttribute('aria-valuenow', g); texte(ui.gaz.querySelector('b'), `${vol.plein ? 100 : g} %`);
    mets('gaz', [`${vol.plein ? 100 : g} %`, vol.sol || vol.volets || vol.trainK > 0.5 ? [vol.volets ? `volets ${vol.volets}` : '', vol.trainK > 0.98 && !fixe ? 'train sorti' : ''].filter(Boolean).join(', ') : vol.a.g > 5 ? `${nf1.format(vol.g)} g` : '']); // avion de combat : ce que sent le pilote
    ui.r.classList.toggle('calme', t > vif && !pause && !attente && !bilan?.montre && !bilan?.arret);
    texte(ui.vols, vol.ko.volets ? 'Bloqués' : ['Rentrés', 'Décollage', 'Atterrissage'][vol.volets]);
    const T = ui.b('train'); T.hidden = fixe; texte(T.children[1], vol.trainK > 0.98 ? 'Sorti' : vol.ko.train && panne?.essaye ? 'Bloqué' : vol.trainK < 0.02 ? 'Rentré' : 'En route…'); T.classList.toggle('on', vol.trainK > 0.98);
    const A = ui.b('auto'); texte(A.children[1], vol.auto ? vKt(vol.auto) : 'Non'); A.classList.toggle('on', Boolean(vol.auto));
    const F = ui.b('frein'); texte(F.children[0], vol.sol || vol.a.aero === 0 ? 'Freins' : 'Aérofreins'); texte(F.children[1], vol.frein ? 'Serrés' : 'Libres'); F.classList.toggle('on', vol.frein); if (!vol.sol && vol.a.aero !== 0) texte(F.children[1], vol.frein ? 'Sortis' : 'Rentrés');
    ui.b('plat').hidden = Boolean(duel) || Boolean(pat?.D.suit) || !vol.franc || (Math.abs(vol.roulis) < 12 && Math.abs(vol.gamma) < 25);
    const L = ui.b('guide'); texte(L.children[1], cible?.montre ? 'Guide allumé' : 'Guide'); L.classList.toggle('on', Boolean(cible?.montre));
    const c = bilan?.montre || bilan?.arret || pause || attente ? '' : conseil(), al = pause || bilan?.arret ? '' : alerte();
    ui.conseil.hidden = !c || Boolean(al); texte(ui.conseil, c);
    ui.alerte.hidden = !al; texte(ui.alerte, al);
    bruits.alarme(Boolean(al) && !attente && (danger || vol.tropLent || vol.plein || duel?.E.menace > 0.04 || pat?.pres || panne?.phase === 'vol' || (panne?.id === 'cabine' && panne.phase === 'la')));
    const q = cible?.montre && !vol.sol ? versPiste() : null, bd = (defi || duel || pat) && !q && !bilan?.arret && !attente ? (duel ? DUEL.bandeau(duel.E) : pat ? PATROUILLE.bandeau(pat.D) : DEFIS.bandeau(defi, vol)) : null;
    ui.piste.hidden = !q && !bd; tropBas = false; ui.piste.firstElementChild.hidden = Boolean(bd && bd.cap == null); ui.piste.classList.toggle('actif', Boolean(bd?.actif));
    if (bd) { if (bd.cap != null) ui.piste.firstElementChild.style.transform = `rotate(${Math.round(ecart(vol.cap, bd.cap))}deg)`; texte(ui.piste.children[1], bd.titre); texte(ui.piste.children[2], bd.texte); }
    if (q) {
      ui.piste.firstElementChild.style.transform = `rotate(${Math.round(q.tourne)}deg)`;
      texte(ui.piste.children[1], cible.p.pont ? 'Porte-avions' : `Piste ${cible.p.noms[cible.sens]} · ${cible.a.ville}`);
      const km = nf1.format(q.loin / 1000);
      tropBas = q.enFace && q.angle < 2.3 && vol.h < 300;
      texte(ui.piste.children[2], `${km} km${q.enFace ? ` · ${q.angle > 3.5 ? 'trop haut' : q.angle < 2.5 ? 'trop bas' : 'bonne pente'}` : ` · cap de la piste ${String(Math.round(q.axe)).padStart(3, '0')}°`}`);
    }
  }
  // Petit horizon : l'aile de l'avion ne bouge pas, c'est le ciel et la terre qui penchent
  let hVu = '', tropBas = false;
  function horizon() {
    const c = ui.horizon, vu = `${vol.roulis.toFixed(1)}/${vol.th.toFixed(1)}`;
    if (vu === hVu || O.mode() !== 'dehors') return; // rien n'a bougé, ou horizon caché
    hVu = vu;
    const x = c.getContext('2d'), R = 130, k = 4.2, a = -vol.roulis * RAD;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 260, 260); x.save(); x.beginPath(); x.arc(R, R, R - 3, 0, 7); x.clip();
    x.translate(R, R); x.rotate(a); const y = clamp(vol.th, -60, 60) * k;
    x.fillStyle = '#3b8fdc'; x.fillRect(-300, -600, 600, 600 + y); x.fillStyle = '#7d5530'; x.fillRect(-300, y, 600, 600);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(-300, y); x.lineTo(300, y); x.stroke();
    x.lineWidth = 2; x.font = '600 17px "IBM Plex Mono", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let d = -60; d <= 60; d += 5) { const yy = y - d * k; if (!d || Math.abs(yy) > 88) continue; const l = d % 10 ? 12 : 26; x.beginPath(); x.moveTo(-l, yy); x.lineTo(l, yy); x.stroke(); if (d % 10 === 0) { x.fillText(Math.abs(d), l + 16, yy); x.fillText(Math.abs(d), -l - 16, yy); } }
    for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { x.save(); x.rotate(d * RAD); x.beginPath(); x.moveTo(0, -R + 6); x.lineTo(0, -R + (d % 30 ? 14 : 20)); x.stroke(); x.restore(); }
    x.restore(); x.save(); x.translate(R, R);
    x.fillStyle = '#f4c430'; x.beginPath(); x.moveTo(0, -R + 24); x.lineTo(-8, -R + 38); x.lineTo(8, -R + 38); x.fill();
    x.strokeStyle = '#111'; x.lineWidth = 9; const aile = () => { x.beginPath(); x.moveTo(-62, 0); x.lineTo(-24, 0); x.lineTo(-24, 9); x.moveTo(62, 0); x.lineTo(24, 0); x.lineTo(24, 9); x.moveTo(-3, 0); x.lineTo(3, 0); x.stroke(); };
    aile(); x.strokeStyle = '#f4c430'; x.lineWidth = 5; aile();
    x.strokeStyle = 'rgba(10,12,15,.9)'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, R - 3, 0, 7); x.stroke(); x.restore();
  }
  function marqueVue() { if (ui) { const p = O.prochain(); ui.b('regard').hidden = !p; if (p) texte(ui.b('regard').querySelector('span'), p); texte(ui.b('vue').querySelector('span'), VUES[vueNow()]); } ui?.r.classList.toggle('dedans', O.mode() !== 'dehors'); }

  // Pause : reprendre, réglages, aide-mémoire des touches
  const TOUCHES = [['↑ ↓', 'Monter, descendre. Garde ↑ : looping'], ['← →', 'Pencher. Garde la flèche : tonneau'], ['← → puis ↑', 'Virage serré, jusqu\'à 9 g en avion de combat'], ['→ et ↑', 'Ensemble : barrique (« barrel roll »)'], ['T', 'Tonneau tout seul'], ['E', 'Remettre l\'avion à plat'], ['Z / S', 'Plus ou moins de gaz'], ['W / X', 'Palonnier : nez à gauche, à droite'], ['I / K', 'Compensateur : nez plus haut, plus bas'], ['F / D', 'Sortir, rentrer les volets'], ['G', 'Train d\'atterrissage'], ['Espace', 'Freins, aérofreins en vol'], ['A', 'Vitesse automatique'], ['L', 'Guide d\'atterrissage'], ['J', 'Pendant une panne : réagir'], ['B', 'Pendant un duel : regarder l\'adversaire'], ['H', 'En patrouille : ta fumée'], ['C ou 1 à 6', 'Changer de vue : extérieur, cockpit, hublot, dérive, passage, tour'], ['V', 'Dans le cockpit : regarder les commandes'], ['M', 'Son'], ['R', 'Recommencer'], ['P', 'Pause']];
  const listeTouches = () => `<dl class="sm-touches">${TOUCHES.map(([k, t]) => `<div><dt>${k}</dt><dd>${t}</dd></div>`).join('')}</dl>`;
  const bascule = (o, t, d) => `<label class="switch"><input type="checkbox" data-o="${o}" ${choix[o] ? 'checked' : ''}><i></i><span>${t}<small>${d}</small></span></label>`;
  const reglageManche = () => bascule('inverse', 'Comme un vrai manche', touche('↓ pour monter, ↑ pour descendre', 'Tirer vers le bas pour monter'));
  const reglages = () => bascule('libre', 'Contrôle total', 'Aucune limite : tonneaux, loopings, vol sur le dos. Lâche tout, l\'avion garde sa position. Éteint, il se remet à plat tout seul') + bascule('aide', 'Aide au pilotage', 'Elle guide le décollage et l\'atterrissage, et garde l\'axe de la piste. Sans elle, l\'avion réagit comme le vrai') + reglageManche();
  const reglageCale = () => bascule('cale', 'Calé sur le meneur', 'L\'avion vire et monte avec lui, tu le déplaces dans la formation. Éteint, tu pilotes tout toi-même : très difficile');
  function mettrePause(on) {
    if (!vol || bilan?.arret) return;
    pause = on; touches.clear();
    ui.pause.hidden = !on;
    if (!on) return;
    ui.pause.innerHTML = `<h2>Pause</h2><div class="sm-choix"><button type="button" class="sm-oui" data-a="reprends">Reprendre</button><button type="button" data-a="recommence">Recommencer</button><button type="button" data-a="choisir">${defi ? 'Tous les défis' : duel ? 'Changer de duel' : pat ? 'Changer de niveau ou de lieu' : 'Changer d\'avion ou de lieu'}</button><button type="button" data-a="quitte">Quitter</button></div>${defi || duel || pat ? '' : choixTemps() + choixPanne()}${pat ? reglageCale() + reglageManche() : reglages()}${tactile() ? '' : listeTouches()}`;
    marqueTemps(ui.pause); marquePannes(ui.pause);
    ui.pause.querySelector('button').focus({ preventScroll: true });
  }
  function partez() {
    if (!enVol) return; // le décor charge encore : une touche appuyée trop tôt ne lance pas le vol derrière l'écran d'attente
    if (attente && dit.t) dit.fin = performance.now() + dit.s * 1000; // le message du départ (la météo) reste lisible une fois le vol commencé
    attente = false; if (ui) ui.pret.hidden = true;
  }

  // =====================================================================
  // Sons, fabriqués par le navigateur : aucun fichier
  // =====================================================================
  const bruits = (() => {
    let c = null, N = null;
    function ouvre() {
      if (c || !(window.AudioContext || window.webkitAudioContext)) return;
      try {
        c = new (window.AudioContext || window.webkitAudioContext)();
        const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const G = (v = 0) => Object.assign(c.createGain(), {}) && (() => { const g = c.createGain(); g.gain.value = v; return g; })();
        const F = (type, f, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
        const souffle = (...suite) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; suite.reduce((a, z) => (a.connect(z), z), s); s.start(); };
        const ton = (type, ...suite) => { const o = c.createOscillator(); o.type = type; suite.reduce((a, z) => (a.connect(z), z), o); o.start(); return o; };
        const sortie = G(0); sortie.connect(c.destination);
        N = { sortie, rug: F('lowpass', 300), rugG: G(), ventF: F('bandpass', 1100, 0.5), ventG: G(), roulF: F('lowpass', 130), roulG: G(), sifG: G(), sifF: F('bandpass', 900, 1.2), hel: F('lowpass', 420), helG: G(), alG: G(), chocF: F('lowpass', 900), chocG: G(), pluF: F('bandpass', 3400, 0.4), pluG: G(), tonF: F('lowpass', 110), tonG: G() };
        souffle(N.rug, N.rugG, sortie); souffle(N.ventF, N.ventG, sortie); souffle(N.roulF, N.roulG, sortie); souffle(N.chocF, N.chocG, sortie); souffle(N.pluF, N.pluG, sortie); souffle(N.tonF, N.tonG, sortie);
        N.sif = [ton('sawtooth', N.sifF, N.sifG, sortie), ton('triangle', N.sifF)]; N.helO = [ton('sawtooth', N.hel, N.helG, sortie), ton('square', N.hel)]; N.al = ton('square', N.alG, sortie); N.al.frequency.value = 760;
      } catch (e) { console.warn('Son impossible :', e); c = null; }
    }
    const vers = (p, v, t = 0.12) => p.setTargetAtTime(v, c.currentTime, t);
    let sonne = false;
    return {
      ouvre() { ouvre(); c?.resume?.(); },
      maj() {
        if (!N || c.state !== 'running') return;
        const muet = !choix.son || pause || attente || (bilan?.arret && !(accident && accident.t < 12)), dedans = O.mode() !== 'dehors', n = Math.max(vol.N * lerp(0.4, 1, vol.vie), vol.inverse * 0.8) + 0.16 * vol.ko.vibre * Math.sin(performance.now() / 47), h = vol.a.helice, chasse = vol.a.famille === 'chasse';
        vers(N.sortie.gain, muet ? 0 : dedans ? 0.32 : 0.5 * (loinVu ? clamp(1.5 - Math.log10(Math.max(loinVu, 30) / 30) * 0.85, 0.05, 1.5) : 1), 0.06);
        vers(N.rug.frequency, doppler * (h ? 180 : 260) + doppler * n * (chasse ? 1500 : 760) * (dedans ? 0.5 : 1)); vers(N.rugG.gain, (h ? 0.18 : 0.42) * (0.18 + n * (chasse ? 1.5 : 1)));
        N.sif.forEach((o, i) => vers(o.frequency, doppler * (240 + n * 760) * (i ? 1.52 : 1))); vers(N.sifF.frequency, 500 + n * 1300); vers(N.sifG.gain, h ? 0 : 0.035 * (0.35 + n));
        const tr = doppler * (vol.a.famille === 'leger' ? 58 + n * 42 : 78 + n * 22); vers(N.helO[0].frequency, tr); vers(N.helO[1].frequency, tr * 2.01); vers(N.helG.gain, h ? 0.16 * (0.35 + n) : 0);
        vers(N.ventG.gain, 0.3 * Math.min(1.2, vol.vi / vol.a.vmax) ** 1.7 + 0.14 * vol.aero + 0.16 * Math.min(1, vol.secoue) * (vol.sol ? 0 : 1)); vers(N.ventF.frequency, 700 + vol.vi * 2.4);
        const il = temps?.ici; vers(N.pluG.gain, il ? il.pluie * (dedans ? 0.34 : 0.13) * (0.5 + Math.min(1, vol.vi / 200)) : 0); vers(N.pluF.frequency, dedans ? 2300 : 4200);
        vers(N.roulG.gain, vol.sol ? Math.min(0.9, vol.V / 70) * (vol.sous.piste ? 0.8 : 1.5) : 0);
      },
      tonnerre(d) { // d : distance de l'éclair, en mètres. Plus il est loin, plus c'est sourd et long
        if (!N || !choix.son || pause || attente) return;
        const g = N.tonG.gain, t = c.currentTime, k = clamp(1.6 - d / 7000, 0.35, 1.5); g.cancelScheduledValues(t); g.setValueAtTime(0.001, t); N.tonF.frequency.setValueAtTime(clamp(420 - d / 25, 90, 400), t);
        for (let i = 0, q = t; i < 5; i++) { q += 0.12 + Math.random() * 0.5; g.linearRampToValueAtTime(k * (1.2 - i * 0.2) * (0.5 + Math.random() * 0.6), q); } g.exponentialRampToValueAtTime(0.001, t + 6.5);
      },
      alarme(on) { if (!N || on === sonne) { if (N && on) N.alG.gain.setTargetAtTime(Math.floor(performance.now() / 260) % 2 ? 0.05 : 0, c.currentTime, 0.01); return; } sonne = on; if (!on) vers(N.alG.gain, 0, 0.02); },
      coup(f, v, t) { if (!N || !choix.son) return; N.chocF.frequency.setValueAtTime(f, c.currentTime); N.chocG.gain.cancelScheduledValues(c.currentTime); N.chocG.gain.setValueAtTime(v, c.currentTime); N.chocG.gain.exponentialRampToValueAtTime(0.001, c.currentTime + t); },
      bang() { this.coup(160, 2.2, 1.5); setTimeout(() => this.coup(120, 1.6, 1.8), 130); },
      ding(f, v = 0.16, d = 0.6) { // anneau passé, étoile gagnée
        if (!N || !choix.son) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
        o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + 0.05);
      },
      // Sons des pannes (pannes.js)
      panne(q) {
        const suite = (...L) => L.forEach(([t, f]) => setTimeout(f, t));
        if (q === 'rate') this.coup(300, 0.7, 0.5); else if (q === 'boum') suite([0, () => this.coup(240, 1.9, 0.5)], [260, () => this.coup(200, 1.4, 0.5)], [620, () => this.coup(220, 1.1, 0.6)]);
        else if (q === 'cloche') suite(...[0, 1, 2, 3, 4, 5].map((i) => [i * 170, () => this.ding(i % 2 ? 1040 : 1240, 0.11, 0.35)])); else if (q === 'ding') suite([0, () => this.ding(660, 0.14, 0.7)], [240, () => this.ding(520, 0.14, 0.9)]);
        else if (q === 'bien') suite([0, () => this.ding(660, 0.12, 0.5)], [150, () => this.ding(880, 0.12, 0.7)]); else if (q === 'pneu') this.coup(1500, 2.2, 0.45); else if (q === 'souffle') setTimeout(() => this.coup(3800, 0.9, 2.6), 90);
        else if (q === 'oiseau') this.coup(380, 1.3, 0.2); else if (q === 'coupe') suite([0, () => this.coup(700, 0.4, 0.25)], [90, () => this.ding(420, 0.08, 0.5)]); else this.clic();
      },
      pneus(k) { this.coup(2600, 0.5 * k, 0.35); }, choc() { this.coup(500, 1.2, 0.9); }, clic() { this.coup(1800, 0.09, 0.06); },
      ferme() { c?.close().catch(() => {}); c = N = null; sonne = false; },
    };
  })();
  function coupeSon() { choix.son = !choix.son; garde(); ui.b('son').classList.toggle('muet', !choix.son); dis(choix.son ? 'Son remis.' : 'Son coupé.', 2); }

  // =====================================================================
  // Départ
  // =====================================================================
  // Attend qu'une condition soit vraie, sans bloquer la page
  async function jusqua(ok, ms) { const fin = performance.now() + ms; for (;;) { const r = ok(); if (r) return r; if (performance.now() > fin) return null; await attends(90); } }

  // Longueur de l'approche : la plus longue qui passe au-dessus du relief
  async function finale(p, sens, a) {
    const s = sens ? -1 : 1, u0 = (sens ? p.L : 0) + s * (p.seuils[sens] + vise(p)), z0 = hauteur(p, u0), max = a.famille === 'leger' ? 3600 : p.pont ? 5000 : 7400;
    const pts = Array.from({ length: Math.floor(max / 400) }, (_, i) => (i + 1) * 400), sol = (d) => O.groundAt(...point(p, u0 - s * d));
    await jusqua(() => pts.every((d) => sol(d) != null), 5000);
    let bon = 1600;
    for (const d of pts) { if (d > 1200 && (sol(d) ?? 0) > z0 + d * Math.tan(pente(p) * RAD) - 45) break; bon = Math.max(bon, d); }
    return bon;
  }
  // Pose l'avion au début de la piste, sur l'approche ou en l'air
  function place(p, sens, mode, D = 6000) {
    const s = sens ? -1 : 1, bout = sens ? p.L : 0, axe = sens ? (p.axe + 180) % 360 : p.axe, F = VOL.fiche(depart.modele), air = depart.meteo;
    const au = (u, c) => point(p, u, c);
    let o; const { debut } = depart.defi || depart.duel || depart.pat || {};
    if (debut) o = { x: O.mercX(debut.lon), y: O.mercY(debut.lat), z: debut.z, cap: debut.cap, vitesse: debut.vi, volets: 0, train: false, gaz: 0.4 };
    else if (mode === 'sol' && p.pont) { const N = PORTEAVIONS, k = CROSSE.has(depart.modele), [x, y] = au(...(k ? N.oblique(N.CATA.x, N.CATA.y) : [14, 0])); o = { x, y, z: N.H + 3, cap: k ? N.CAP : p.axe, sol: true, volets: 1, catapulte: k }; }
    else if (mode === 'sol') { const [x, y] = au(bout + s * Math.min(p.L * 0.1, 12 + (O.taille() || 38) * 0.75), 0); o = { x, y, z: hauteur(p, bout) + 3, cap: axe, sol: true, volets: 1 }; }
    else if (mode === 'approche') {
      const u0 = bout + s * (p.seuils[sens] + vise(p)), c = (Math.random() > 0.5 ? 1 : -1) * (p.pont ? 40 : Math.min(170, D * 0.03)), [x, y] = au(u0 - s * D, s * c);
      o = { x, y, z: hauteur(p, u0) + D * Math.tan(pente(p) * RAD) + (p.pont ? 4 : 18), cap: axe, vitesse: F.vref + 5 + clamp((air.raf - air.vit) / 2, 0, 10), pente: -3, volets: 2, gaz: 0.3 };
    } else { const [x, y] = au(bout - s * 5000, 0), petit = F.famille === 'leger' || F.famille === 'rapide'; o = { x, y, z: Math.max(hauteur(p, bout), (O.groundAt(x, y) ?? 0)) + (petit ? 900 : 2200), cap: axe, vitesse: F.vref * (F.famille === 'chasse' ? 3.3 : F.famille === 'ecole' ? 2.3 : 1.7), volets: 0, train: false, gaz: 0.4 }; }
    const pattes = vol?.a.pattes ?? null;
    vol = null; pieds = compense = false;
    if (o.vitesse) o.vitesse *= KT / Math.sqrt(VOL.densite(o.z)); // vitesse lue au cadran -> vitesse vraie
    const v = VOL.cree(depart.modele, { ...o, pattes, fixe, aide: choix.aide || calePat(), libre: choix.libre || calePat(), meteo: air }, monde);
    if (mode !== 'sol') v.auto = Math.round(o.vitesse * Math.sqrt(VOL.densite(o.z)) / KT);
    if (v.sol) v.z = hauteur(p, bout) + v.a.pattes;
    if (o.catapulte) { const { L } = PORTEAVIONS.CATA, V = Math.max(v.a.vr * 1.14, v.a.vref * 1.16) * KT - air.vit * KT * 0.95; v.cata = { etat: 'pret', t: 0, d: 0, V, A: (V * V) / (2 * L) }; v.bloque = true; } // vitesse au bout du rail : de quoi voler, vent de face compris
    if (depart.defi?.sorte === 'eau' || depart.defi?.panne) { v.panne = true; v.auto = null; v.N = v.gaz = 0; }
    vol = v;
  }

  const calePat = () => Boolean(depart?.pat && choix.cale); // patrouille, calé sur le meneur : les commandes électriques servent à suivre
  function finiDefi() { if (defi?.g) defi.jette(); defi = null; finiDuel(); finiPat(); finiAccident(); panne = null; }
  // Prépare et ouvre la vue. d : { modele, nom, type, shape, peinture, a, bout, mode } ou { ..., direct } pour un avion suivi
  async function lance(d) {
    if (!d) return;
    finiDefi(); reglesDefi(d.defi || (d.duel || d.pat ? { temps: 'beau', heure: 'jour', vent: 'calme' } : null));
    const my = ++tour, relance = ouvert && depart && d.modele === depart.modele && d.peinture === depart.peinture;
    // Après un accident, l'ancien vol reste arrêté jusqu'au nouveau : sinon, il rouvre la fenêtre de fin pendant le chargement
    depart = d; pause = enVol = false; bilan = vol?.fini ? { arret: true } : null; touches.clear(); danger = false; dit = { t: '', fin: 0 };
    bruits.ouvre();
    if (ui) { ui.bilan.hidden = ui.pause.hidden = true; ui.pret.hidden = true; }
    voile('Préparation du vol…');
    try {
      await Promise.all([chargePistes(), window.GOUVERNES || AVIONS3D.loadScript('gouvernes.js'), window.METEO3D || AVIONS3D.loadScript('meteo3d.js'), window.VILLE || AVIONS3D.loadScript('ville.js'), window.TRAFIC || AVIONS3D.loadScript('trafic.js'), window.SENSATIONS || AVIONS3D.loadScript('sensations.js')]);
      if (my !== tour) return;
      viser(null);
      if (d.direct) {
        const e = d.direct, F = VOL.fiche(d.modele), V = Math.max(e.gs * KT, F.vref * 1.15 * KT);
        fixe = false; pieds = compense = false;
        vol = VOL.cree(d.modele, { x: O.mercX(e.lon), y: O.mercY(e.lat), z: e.z, cap: ((e.hdg % 360) + 360) % 360, vitesse: V, pente: clamp(Math.asin(clamp((e.vs * FT) / 60 / V, -0.3, 0.3)) / RAD, -10, 14), roulis: clamp(e.roll, -30, 30), volets: 0, train: false, gaz: 0.5, aide: choix.aide, libre: choix.libre, meteo: { turb: 0.08 } }, monde);
        vol.auto = Math.round(clamp(vol.vi, F.vref * 1.1, F.vmax * 0.95));
        if (!relance) choix.temps = choix.heure = 'reel'; // un vrai avion vole dans le vrai temps : bulletin de l'aéroport le plus proche
        d.meteo = { turb: 0.08, ciel: METEO3D.choisi(choix.temps === 'reel' ? 'beau' : choix.temps) };
        const port = prochePort();
        if (choix.temps === 'reel' && port) bulletin(port.code).then((m) => { if (my === tour && m && vol) { d.meteo.ciel = METEO3D.lis(m); regleTemps(false); jusqua(() => enVol, 9000).then(() => { if (my === tour) dis(`Météo de ${port.ville} : ${motsDuCiel(d.meteo.ciel)}`, 8); }); } });
        if (vol.vi < F.vref * 1.35) { vol.volets = vol.voletsK = vol.vi < F.vref * 1.15 ? 2 : 1; if (e.height != null && e.height < 700) { vol.train = true; vol.trainK = 1; } }
      } else {
        const dec = decor(d.a), p = dec.pistes[d.bout.i];
        await jusqua(() => profil(p), 9000) || profil(p, d.a.alt);
        if (my !== tour) return;
        let { sens } = d.bout;
        // Piste en forte pente : on se pose en montant, on décolle en descendant
        const montee = (hauteur(p, p.L) - hauteur(p, 0)) / p.L;
        if (Math.abs(montee) > 0.04 && !d.choisi) sens = (montee > 0) === (d.mode === 'approche') ? 0 : 1;
        // Vent : un nouveau bulletin à chaque départ. On décolle et on se pose face au vent, sauf si la personne a choisi son bout de piste
        const axe0 = p.axe + 180 * sens; d.meteo = await meteoDe(d.a, axe0);
        if (my !== tour) return;
        if (!d.choisi && !SENS[d.a.code] && Math.abs(montee) < 0.02 && Math.cos((d.meteo.dir - axe0) * RAD) * d.meteo.vit < -3) sens = 1 - sens;
        const D = d.mode === 'approche' ? await finale(p, sens, VOL.fiche(d.modele)) : 0;
        if (my !== tour) return;
        place(p, sens, d.mode, D);
        if (d.mode === 'approche' || d.defi?.sorte === 'pose') { viser(d.a, p, sens); cible.montre = true; }
      }
      bilan = null;
      const lat = O.latOf(vol.y), lon = O.lonOf(vol.x);
      if (!relance) {
        if (ouvert) ferme3D();
        pilote.fiche = { nom: d.nom, type: d.type, immat: '', simule: true };
        pilote.habille = d.habille;
        const ac = { ...d.ac, hex: 'simulateur', lat, lon, alt_baro: vol.sol ? 'ground' : Math.round(vol.z / FT), gs: vol.vsol / KT, track: vol.cap };
        await Suivi3D.open({ hex: d.hex || 'simulateur', ac, shape: d.shape, posTime: Date.now(), history: { trail: [] } }, { pilote, modele: d.modele });
        if (my !== tour) return;
        ouvert = true;
        document.body.classList.add('simu-on');
        if (!ui) creeUi(); else if (!ui.r.isConnected) O.racine().append(ui.r);
        ui.b('son').classList.toggle('muet', !choix.son);
        marqueVue();
      } else { for (const { pistes } of decors.values()) for (const p of pistes) p.cache = false; O.recentre(); regleTemps(true); }
      lent = 0; if (d.defi) defi = DEFIS.commence(d.defi, O); if (d.duel) creeDuel(d); if (d.pat) creePat(d); armePanne();
      attente = !vol.sol || Boolean(defi);
      ferme();
      // Laisse les photos du sol et le relief arriver, puis attend le pilote si l'avion est déjà en l'air.
      // On interroge les deux sources : juste après l'ouverture, « areTilesLoaded » répond oui alors que rien n'est encore demandé
      const m = vue.m, sources = [...vue.groundIds, 'relief'];
      if (relance) await attends(150); // l'avion vient d'être replacé : la carte doit d'abord le suivre
      await jusqua(() => sources.every((id) => m.getSource(id) && m.isSourceLoaded(id)), 5000);
      if (my !== tour) return;
      if (ville) { lent = 0; await jusqua(() => ville.pret(), 5000); if (my !== tour) return; ville.commence(); } // les immeubles les plus proches
      if (duel) { await jusqua(() => duel?.vu.peint || duel?.vu.etat === 'rate', 12000); if (my !== tour) return; if (duel.vu.etat === 'rate') throw new Error('modèle de l\'adversaire'); }
      if (pat) { await jusqua(() => pat?.vue.pret(), 15000); if (my !== tour) return; if (pat.vue.rate()) throw new Error('modèle des équipiers'); }
      voile(null); enVol = true; vif = 0; reveille(9000); ditTrafic = false;
      const vu = d.meteo?.nom && d.meteo.ciel ? motsDuCiel(d.meteo.ciel) : '', phrase = vu ? `${vu[0].toUpperCase()}${vu.slice(1)}. ` : '';
      if (duel || pat) dit.t = ''; else if (d.meteo?.nom && (d.meteo.vit >= 3 || (choix.vent === 'reel' && !d.meteo.vit))) dis(phrase + (d.meteo.vit >= 3 ? `${d.meteo.nom} : ${vSpeed(d.meteo.vit)[0]}, vient ${duQuoi(d.meteo.dir)}${d.meteo.raf > d.meteo.vit + 4 ? `, rafales à ${vSpeed(d.meteo.raf)[0]}` : ''}` : `${d.meteo.nom}`), 8); else if (phrase) dis(phrase, 6);
      if (defi) { ui.pret.hidden = false; ui.pret.innerHTML = `<b>${esc(defi.d.nom)}</b><small>Niveau ${DEFIS.NIVEAUX[defi.d.niveau].toLowerCase()}</small><ul class="sm-buts">${defi.d.buts.map((q) => `<li class="on"><i>★</i><span>${esc(q.t)}</span></li>`).join('')}</ul><span>${touche('Appuie sur une touche', 'Touche l\'écran')} pour commencer</span>`; } else if (duel) { ui.pret.hidden = false; ui.pret.innerHTML = annonceDuel(); } else if (pat) { ui.pret.hidden = false; ui.pret.innerHTML = annoncePat(); } else if (attente) { ui.pret.hidden = false; ui.pret.innerHTML = `<b>${d.direct ? `${esc(d.nom)} : à toi les commandes` : d.mode === 'approche' ? 'Tu es en approche' : 'Tu es en vol'}</b><span>${touche('Appuie sur une touche', 'Touche l\'écran')} pour commencer</span>`; }
    } catch (e) {
      console.warn('Simulateur impossible :', e);
      if (my !== tour) return;
      voile(null); quitte(true);
      noteToast('warn', '<b>Le simulateur n\'a pas pu se charger.</b>', 'Vérifie ta connexion, puis réessaie.');
    }
  }
  let elVoile = null;
  function voile(t) {
    if (!elVoile) { elVoile = document.createElement('div'); elVoile.id = 'sm-voile'; elVoile.setAttribute('role', 'status'); document.body.append(elVoile); }
    elVoile.hidden = !t; if (t) elVoile.innerHTML = `<i></i><p>${esc(t)}</p>`;
  }

  function ferme3D() {
    if (defi?.g) defi.jette(); finiDuel(); finiPat(); finiAccident();
    for (const { pistes } of decors.values()) for (const p of pistes) if (p.groupe) { jetteGroupe(p.groupe); for (const j of p.jette) j.dispose(); p.groupe = null; if (p.pont) porte = null; }
    if (couloir) { jetteGroupe(couloir.g); couloir = null; }
    if (flamme) for (const j of flamme.jette) j.dispose();
    if (crosse) for (const j of crosse.jette) j.dispose(); crosse = null;
    trafic?.jette(); ville?.jette(); effets?.jette(); dessin?.jette(); braises?.jette(); effets = dessin = braises = null; flamme = vue = temps = ville = trafic = null; ouvert = false;
    Suivi3D.close();
  }
  function quitte(silence) {
    tour++;
    if (ouvert) ferme3D(); finiDefi(); reglesDefi(null);
    decors.clear(); viser(null); vol = null; pause = attente = false; bilan = null; touches.clear();
    if (ui) { ui.bilan.hidden = ui.pause.hidden = ui.pret.hidden = true; }
    bruits.ferme(); voile(null);
    document.body.classList.remove('simu-on');
    if (silence !== true) { ferme(); adresse(false); simuFini(); }
  }

  // Clavier : ici avant le reste du site, pour que les flèches ne tournent pas la caméra
  const jeu = () => ouvert && vol;
  addEventListener('keydown', (e) => {
    if (!jeu() || page && !page.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase(), carte = pause || (bilan?.arret && (!accident || accident.vu)) || bilan?.montre;
    if (carte && (k === 'enter' || k === ' ' || k === 'tab')) { if (k === ' ' && !e.target.closest?.('button')) e.preventDefault(); return; } // boutons de la carte affichée
    e.stopImmediatePropagation();
    if (accident && !accident.vu && (k === 'enter' || k === ' ' || k === 'escape')) { e.preventDefault(); return passeAccident(); }
    if (k === 'escape') { e.preventDefault(); if (bilan?.arret) quitte(); else mettrePause(!pause); return; }
    const tenue = /^(Arrow|Page|Space|Key[WSZXIK]$|Numpad(Add|Subtract|0|Decimal|Enter)$)/.test(e.code); // touches que l'on maintient
    if (attente) { e.preventDefault(); if (k === 'p') mettrePause(true); else { partez(); if (tenue && !attente) touches.add(e.code); } return; } // la touche qui lance le vol agit tout de suite si on la garde enfoncée
    if (tenue) { e.preventDefault(); touches.add(e.code); return; }
    if (/^Digit[1-6]$/.test(e.code)) { e.preventDefault(); if (!pause) choisitVue(Object.keys(VUES)[e.code[5] - 1]); return; }
    if (actions[k] && !e.repeat) { e.preventDefault(); if (/^[afdgle]$/.test(k)) reveille(2600); if (!pause || k === 'p' || k === 'r') actions[k](); }
  }, true);
  addEventListener('keyup', (e) => { touches.delete(e.code); if (e.code === 'KeyB' && regardLui && performance.now() - regardLui > 350 && EXT === 'duel') choisitVue(avantLui); if (e.code === 'KeyB') regardLui = 0; }, true); // B gardée : un simple coup d'œil
  addEventListener('blur', () => touches.clear());
  document.addEventListener('visibilitychange', () => { if (document.hidden && jeu() && !bilan?.arret && !attente) mettrePause(true); });

  // =====================================================================
  // Écran de choix
  // =====================================================================
  let page = null, avance = 0, choisi = false; // choisi : la personne a pris elle-même un bout de piste
  const avionDe = (id) => AVIONS.find((p) => p.id === id) || AVIONS.find((p) => p.id === 'narrow');
  function creePage() {
    page = document.createElement('section');
    page.id = 'simu'; page.hidden = true; page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-labelledby', 'simu-titre');
    page.innerHTML = `<div class="su">
      <header><div><h1 id="simu-titre">Simulateur de vol</h1><p>Décolle, survole le vrai relief et pose-toi. Ton vol reste sur ton appareil : il n'apparaît pas sur la carte.</p></div><button type="button" class="su-x" aria-label="Fermer">${ICON_CLOSE}</button></header>
      <div class="v3d-seg su-mode su-onglets" role="group" aria-label="Que veux-tu faire ?"><button type="button" data-g="libre">Vol libre</button><button type="button" data-g="defis">Défis</button><button type="button" data-g="duel">Duel</button><button type="button" data-g="pat">Patrouille</button></div>
      <section class="su-defis" hidden></section>
      <div class="su-corps">
        <section><h2>Ton avion</h2><div class="su-avions" role="group" aria-label="Avions proposés"></div>
          <label class="su-champ"><span>Tous les avions</span><select id="su-avion"></select></label></section>
        <section><h2>Ta piste</h2>
          <div class="su-cherche"><input id="su-q" type="search" placeholder="Ville, aéroport ou code" aria-label="Chercher un aéroport" autocomplete="off" spellcheck="false"><div class="su-liste" hidden></div></div>
          <div class="su-lieux" role="group" aria-label="Aéroports proposés"></div>
          <label class="su-champ"><span id="su-ou"></span><select id="su-bout"></select></label>
          <div class="v3d-seg su-mode" role="group" aria-label="Départ"><button type="button" data-m="sol">Décoller</button><button type="button" data-m="approche">Se poser</button><button type="button" data-m="vol">Déjà en vol</button></div>
          <p class="su-note" role="status"></p></section>
        <section class="su-meteo"><h2>Météo et heure</h2><div class="su-ciel">
          ${choixTemps('Ciel')}
          <div class="su-vent"><span id="su-vent">Vent</span><div class="v3d-seg su-mode" role="group" aria-labelledby="su-vent">${VENTS.map(([k, t]) => `<button type="button" data-w="${k}">${t}</button>`).join('')}</div></div>${choixPanne()}</div></section>
        <section class="su-regl"><h2>Pilotage</h2><div class="su-opts"></div>${listeTouches()}</section>
      </div>
      <section class="su-duel" hidden></section><section class="su-duel su-pat" hidden></section>
      <footer><button type="button" class="su-go">Aux commandes</button></footer></div>`;
    document.body.append(page);
    const q = (s) => page.querySelector(s);
    q('.su-avions').innerHTML = VEDETTES.map((id) => { const p = avionDe(id); return `<button type="button" data-id="${id}"><span class="ic">${SHAPES.svgOf(SHAPES.shapeOf({ t: p.type }))}</span><b>${esc(p.name.replace(/^(Airbus|Boeing|Bombardier|Daher|Cessna(?= 172)) /, (m, n) => (n === 'Cessna' ? m : '')))}</b></button>`; }).join('');
    q('#su-avion').innerHTML = FLOTTE.FAMILLES.map(([c]) => [c, AVIONS.filter((p) => p.cat === c)]).filter(([, L]) => L.length).map(([c, L]) => `<optgroup label="${esc(c)}">${L.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
    page.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('su-x')) return quitte();
      if (b.classList.contains('su-go')) return ongletVu() === 'duel' ? lanceDuel(choix.duel) : ongletVu() === 'pat' ? lancePat(choix.patrouille) : aller();
      if (b.dataset.defi) return lanceDefi(b.dataset.defi, niveauVu());
      if (b.dataset.g) choix.onglet = b.dataset.g;
      else if (b.dataset.du) { const [k, x] = b.dataset.du.split(':'); choix.duel = { ...duelChoisi(), [k]: k === 'niveau' ? +x : x }; }
      else if (b.dataset.pa) { const [k, x] = b.dataset.pa.split(':'); choix.patrouille = { ...patChoisie(), [k]: k === 'niveau' ? +x : x }; }
      else if (b.dataset.niv) choix.niveau = +b.dataset.niv;
      else if (b.dataset.id) { choix.avion = b.dataset.id; choix.peinture = ''; }
      else if (b.dataset.c) { choix.aero = b.dataset.c; choix.bout = ''; choisi = false; q('#su-q').value = ''; q('.su-liste').hidden = true; }
      else if (b.dataset.m) { choix.mode = b.dataset.m; if (!choisi) choix.bout = ''; }
      else if (b.dataset.k != null) choix.panne = b.dataset.k; else if (b.dataset.w) choix.vent = b.dataset.w; else prendsTemps(b);
      garde(); remplis();
    });
    page.addEventListener('change', (e) => {
      if (e.target.id === 'su-avion') { choix.avion = e.target.value; choix.peinture = ''; } else if (e.target.id === 'su-bout') { choix.bout = e.target.value; choisi = true; } else if (e.target.dataset.o) choix[e.target.dataset.o] = e.target.checked;
      garde(); remplis();
    });
    q('#su-q').addEventListener('input', (e) => {
      const L = cherche(e.target.value), l = q('.su-liste');
      l.hidden = !e.target.value.trim();
      l.innerHTML = L.length ? L.map((a) => `<button type="button" data-c="${a.code}"><b>${esc(a.ville)}</b><small>${esc(a.nom)} · ${esc(countryName(a.pays))}</small><i>${esc(a.iata || a.code)}</i></button>`).join('') : '<p>Aucun aéroport trouvé.</p>';
    });
    q('#su-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = q('.su-liste button'); if (b && !q('.su-liste').hidden) { e.preventDefault(); b.click(); } } });
    page.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (!q('.su-liste').hidden) q('.su-liste').hidden = true; else quitte(); } });
  }
  // Pannes : pareil. Sur l'écran de choix, la panne arrivera pendant le vol ; pendant la pause, elle arrive tout de suite
  const choixPanne = () => '<div class="su-vent su-k" hidden></div>'; // rempli par marquePannes : pannes.js arrive un peu après l'écran de choix
  const boutonsPanne = () => `<span>Panne</span><div class="su-lieux su-temps su-pannes" role="group" aria-label="Panne">${[['', 'Aucune'], ['surprise', 'Surprise'], ...PANNES.LISTE.map((p) => [p.id, p.nom])].map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div><small class="su-dit"></small>`;
  function marquePannes(r) {
    const c = r.querySelector('.su-k'); if (!c || !window.PANNES) return; if (c.hidden) { c.hidden = false; c.innerHTML = boutonsPanne(); } const L = c.querySelectorAll('[data-k]'); const jeu = r !== page, F = jeu ? vol : { a: VOL.fiche(choix.avion) }, vu = jeu ? (panne ? panne.sur ? 'surprise' : panne.id : '') : choix.panne; let dit = '';
    for (const b of L) { const { k } = b.dataset, on = k === vu, non = k && k !== 'surprise' ? PANNES.jamais(k, F) : ''; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.disabled = Boolean(non); b.title = non; if (on && non) dit = `${non}.`; }
    if (!dit && vu) { const quand = vu !== 'surprise' && jeu && PANNES.attend(vu, vol); dit = vu === 'surprise' ? 'Une panne au hasard, quand tu ne t\'y attends pas.' : jeu && panne.phase !== 'attend' ? '' : quand ? `Elle arrivera ${quand}.` : jeu ? 'Elle arrive dès que tu reprends.' : 'Elle arrivera pendant le vol.'; }
    texte(r.querySelector('.su-dit'), dit);
  }
  // Météo et heure : les mêmes boutons sur l'écran de choix et pendant la pause
  const choixTemps = (nom = 'Météo') => `<div class="su-vent"><span>${nom}</span><div class="su-lieux su-temps" role="group" aria-label="Météo">${TEMPS.map(([k, t]) => `<button type="button" data-t="${k}">${t}</button>`).join('')}</div></div>
          <div class="su-vent"><span>Heure</span><div class="v3d-seg su-mode" role="group" aria-label="Heure">${MOMENTS.map(([k, t]) => `<button type="button" data-h="${k}">${t}</button>`).join('')}</div></div>`;
  function prendsTemps(b) { if (b.dataset.t) choix.temps = b.dataset.t; else if (b.dataset.h) choix.heure = b.dataset.h; else return false; garde(); return true; }
  function marqueTemps(r) { for (const b of r.querySelectorAll('[data-t], [data-h]')) { const on = b.dataset.t ? b.dataset.t === choix.temps : b.dataset.h === choix.heure; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
  function remplis() {
    const q = (s) => page.querySelector(s), p = avionDe(choix.avion), a = parCode?.get(choix.aero) || parCode?.get('LFMN');
    for (const b of page.querySelectorAll('.su-avions button')) { b.classList.toggle('on', b.dataset.id === p.id); b.setAttribute('aria-pressed', b.dataset.id === p.id); }
    q('#su-avion').value = p.id;
    q('.su-regl .su-opts').innerHTML = reglages();
    marqueTemps(page); marquePannes(page); onglets();
    for (const b of page.querySelectorAll('.su-mode [data-w], .su-mode [data-m]')) { const on = b.dataset.w ? b.dataset.w === choix.vent : b.dataset.m === choix.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    if (!a) return;
    q('.su-lieux').innerHTML = [...(LIEUX.includes(a.code) ? [] : [a.code]), ...LIEUX].map((c) => parCode.get(c)).filter(Boolean).map((l) => `<button type="button" data-c="${l.code}" class="${l === a ? 'on' : ''}" aria-pressed="${l === a}">${esc(l.ville)}</button>`).join('');
    texte(q('#su-ou'), a.pont ? 'Pont du porte-avions' : `Piste de ${a.ville}`);
    const b = boutDe(a, choix.bout), F = VOL.fiche(p.id), besoin = pisteMini(F);
    q('#su-bout').innerHTML = bouts(a).map((o) => `<option value="${esc(o.nom)}" ${o === b || o.nom === b.nom ? 'selected' : ''}>${esc(o.nom)} · vers ${versQuoi(o.cap)} · ${nf0.format(o.L)} m</option>`).join('');
    const court = choix.mode !== 'vol' && b.L < besoin;
    clearTimeout(avance);
    avance = setTimeout(() => { if (!page.hidden) { Suivi3D.preload(p.id); const r = creePiste(a.pistes[b.i]); for (const u of [0, r.L / 2, r.L]) h12(...point(r, u)); } }, 350); // pendant que la personne choisit, on prend de l'avance
    q('.su-note').textContent = a.pont ? (CROSSE.has(p.id) ? 'Navire inventé, posé au large de Nice. Catapulte au départ, brins d\'arrêt à l\'arrivée.' : 'Cet avion n\'a pas de crosse pour s\'arrêter sur 200 m. Prends le Rafale ou le F/A-18 pour la catapulte et les brins.') : court ? `Piste courte pour cet avion : il lui faut environ ${nf0.format(besoin)} m. Tu peux essayer quand même.` : '';
  }
  const ongletVu = () => (choix.onglet === 'defis' && window.DEFIS ? 'defis' : choix.onglet === 'duel' && window.DUEL ? 'duel' : choix.onglet === 'pat' && window.PATROUILLE3D ? 'pat' : 'libre');
  // Onglet du duel : les deux avions, le niveau et le lieu
  function duelChoisi() {
    const c = choix.duel || {}, bon = (id, d) => (DUEL.AVIONS.includes(id) ? id : d);
    return { mien: bon(c.mien, 'delta'), adverse: bon(c.adverse, 'fighter'), niveau: DUEL.NIVEAUX[c.niveau] ? c.niveau : 0, lieu: DUEL.LIEUX.some((l) => l.id === c.lieu) ? c.lieu : 'azur' };
  }
  function pageDuel(r) {
    const c = duelChoisi(), T = DUEL.lis(), bouton = (k, x, on, t) => `<button type="button" data-du="${k}:${x}" class="${on ? 'on' : ''}" aria-pressed="${on}">${t}</button>`;
    const avions = (k) => `<div class="su-avions" role="group" aria-label="${k === 'mien' ? 'Ton avion' : 'Son avion'}">${DUEL.AVIONS.map((id) => { const p = avionDe(id); return bouton(k, id, c[k] === id, `<span class="ic">${SHAPES.svgOf(SHAPES.shapeOf({ t: p.type }))}</span><b>${esc(p.name.replace(/^Eurofighter /, ''))}</b>`); }).join('')}</div>`;
    const pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`, fait = (i) => (T[i] ? pl(T[i].g, 'gagné') : 'à jouer'), N = DUEL.NIVEAUX[c.niveau], R = T[c.niveau], suite = R ? ` ${pl(R.g, 'duel gagné').replace('duel gagnés', 'duels gagnés')}, ${pl(R.p, 'perdu')}${R.t ? ` ; meilleur temps : ${DUEL.temps(R.t)}` : ''}.` : '';
    r.innerHTML = `<p class="su-total">Reste derrière lui et garde-le dans ton viseur. Chaque fois que tu y arrives, tu marques une touche ; lui aussi peut te viser. Le premier à ${DUEL.TOUCHES} touches gagne. C'est un duel d'entraînement : les tirs sont simulés.</p>
      <div class="v3d-seg su-mode su-niveaux" role="group" aria-label="Niveau">${DUEL.NIVEAUX.map((n, i) => bouton('niveau', i, i === c.niveau, `${n.nom}<small>${fait(i)}</small>`)).join('')}</div><p class="su-nv">${esc(N.texte)}${suite}</p>
      <div class="su-deux"><section><h2>Ton avion</h2>${avions('mien')}</section><section><h2>Son avion</h2>${avions('adverse')}</section></div>
      <h2>Où ?</h2><div class="su-lieux" role="group" aria-label="Lieu">${DUEL.LIEUX.map((l) => bouton('lieu', l.id, l.id === c.lieu, esc(l.nom))).join('')}</div><div class="su-opts">${reglages()}</div>`;
  }
  // Onglet de la patrouille : le niveau et le lieu
  function pagePat(r) {
    const c = patChoisie(), T = PATROUILLE.lisNotes(), N = PATROUILLE.NIVEAUX[c.niveau], R = T[c.niveau], bouton = (k, x, on, t) => `<button type="button" data-pa="${k}:${x}" class="${on ? 'on' : ''}" aria-pressed="${on}">${t}</button>`, et = (i) => { const n = T[i] ? PATROUILLE.etoiles(T[i].p) : 0; return T[i] ? `${'★'.repeat(n)}${'☆'.repeat(3 - n)} ${T[i].p} %` : 'à voler'; };
    r.innerHTML = `<p class="su-total">Huit Alpha Jet, comme la Patrouille de France. Sept sont menés par l'ordinateur ; le huitième, au bout à droite, c'est toi. Garde ta place dans les virages : tes étoiles dépendent du temps que tu y passes. Les figures sont simplifiées.</p>
      <div class="v3d-seg su-mode su-niveaux" role="group" aria-label="Niveau">${PATROUILLE.NIVEAUX.map((n, i) => bouton('niveau', i, i === c.niveau, `${n.nom}<small>${et(i)}</small>`)).join('')}</div><p class="su-nv">${esc(N.texte)}${R ? ` ${R.n} vol${R.n > 1 ? 's' : ''}, meilleur résultat : ${R.p} % en place.` : ''}</p>
      <h2>Où ?</h2><div class="su-lieux" role="group" aria-label="Lieu">${PATROUILLE.LIEUX.map((l) => bouton('lieu', l.id, l.id === c.lieu, esc(l.nom))).join('')}</div><div class="su-opts">${reglageCale()}${reglageManche()}</div>`;
  }
  // Onglet des défis : les cartes, avec les étoiles déjà gagnées
  function onglets() {
    const q = (s) => page.querySelector(s), vu = ongletVu(), on = vu === 'defis';
    for (const b of page.querySelectorAll('[data-g]')) { const o = b.dataset.g === vu; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); }
    q('.su-onglets').hidden = !window.DEFIS; q('.su-defis').hidden = !on; q('.su-duel').hidden = vu !== 'duel'; q('.su-pat').hidden = vu !== 'pat'; page.querySelector('[data-g="pat"]').hidden = !window.PATROUILLE3D; q('.su-corps').hidden = vu !== 'libre'; q('.su footer').hidden = on;
    texte(q('.su-go'), vu === 'duel' ? 'Commencer le duel' : vu === 'pat' ? 'Rejoindre la patrouille' : 'Aux commandes');
    if (vu === 'duel') return pageDuel(q('.su-duel'));
    if (vu === 'pat') return pagePat(q('.su-pat'));
    if (!on) return;
    const r = DEFIS.lis(), n = niveauVu(), T = DEFIS.TOUS[n], carte = (d) => { const p = avionDe(d.avion), { e = 0, t } = r[d.cle] || {}; return `<button type="button" data-defi="${d.id}"><span class="ic">${SHAPES.svgOf(SHAPES.shapeOf({ t: p.type }))}</span><b>${esc(d.nom)}</b><i aria-label="${e} étoile${e > 1 ? 's' : ''} sur 3">${[1, 2, 3].map((i) => `<u class="${i <= e ? 'on' : ''}">★</u>`).join('')}</i><small>${esc(d.lieu)} · ${esc(p.name.replace(/^(Airbus|Boeing|Daher) /, ''))}</small><span class="su-dt">${esc(d.texte)}</span>${t ? `<small class="su-rec">Meilleur temps : ${DEFIS.temps(t)}</small>` : ''}</button>`; };
    const tout = DEFIS.total(), niveau = (nom, i) => { const k = DEFIS.total(i); return `<button type="button" data-niv="${i}" class="${i === n ? 'on' : ''}" aria-pressed="${i === n}">${nom}<small aria-label="${k} étoile${k > 1 ? 's' : ''} sur ${DEFIS.TOUS[i].length * 3}">★ ${k}/${DEFIS.TOUS[i].length * 3}</small></button>`; };
    q('.su-defis').innerHTML = `<div class="v3d-seg su-mode su-niveaux" role="group" aria-label="Niveau">${DEFIS.NIVEAUX.map(niveau).join('')}</div><p class="su-total"><b>${tout}</b> étoile${tout > 1 ? 's' : ''} sur ${DEFIS.TOUS.flat().length * 3}. ${['Chaque défi a trois buts, un par étoile.', 'Les mêmes défis, avec plus de vent, d\'autres avions et d\'autres parcours.', 'Panne, nuit, orage, brouillard : le même défi, dans les pires conditions.'][n]}</p><div class="su-cartes">${T.map(carte).join('')}</div><div class="su-opts">${reglages()}</div>`;
  }
  const duQuoi = (c) => ['du nord', 'du nord-est', 'de l\'est', 'du sud-est', 'du sud', 'du sud-ouest', 'de l\'ouest', 'du nord-ouest'][Math.round(c / 45) % 8];
  const versQuoi = (c) => ['le nord', 'le nord-est', 'l\'est', 'le sud-est', 'le sud', 'le sud-ouest', 'l\'ouest', 'le nord-ouest'][Math.round(c / 45) % 8];
  // Peinture et mesures : comme au hangar
  function peinsAvion(THREE, gltf, p, peinture, maxi, net) {
    const mil = peinture.startsWith('m-') || p.kinds === 'm', cargo = !mil && window.LIVREES?.fret(peinture), plan = gltf.scene.children[0]?.userData.plan;
    let livery = null;
    if (window.LIVREES && plan?.prof) { try { livery = LIVREES.peins(THREE, plan, { ...FLOTTE.orderFor(p, peinture), cargo }, { maxi, net }); } catch (e) { console.warn('Peinture impossible :', e); } }
    return { mil, cargo, livery };
  }
  function habilleur(p, peinture) {
    return (THREE, gltf) => {
      const petit = Math.min(innerWidth, innerHeight) < 600, { mil, cargo, livery } = peinsAvion(THREE, gltf, p, peinture, petit ? 3072 : 6144, petit ? 0.7 : 1);
      return AVIONS3D.dress(THREE, gltf, { nom: p.id, cat: mil ? 'military' : cargo ? 'cargo' : 'airline', livery, spec: TYPES[p.type] || AIRCRAFT_SIZES[p.type] || null, colors: { ...(mil ? {} : { gris: '#f2f4f7' }), ...livery?.couleurs } });
    };
  }
  function aller() {
    if (!parCode) return;
    const p = avionDe(choix.avion), a = parCode.get(choix.aero) || parCode.get('LFMN'), peinture = choix.peinture || p.paint;
    lance({ modele: p.id, nom: p.name, type: p.type, shape: SHAPES.shapeOf({ t: p.type }), peinture, habille: habilleur(p, peinture), a, bout: boutDe(a, choix.bout), choisi, mode: choix.mode });
  }
  async function ouvre({ avion, peinture } = {}) {
    if (!page) creePage();
    if (avion && AVIONS.some((p) => p.id === avion)) { choix.avion = avion; choix.peinture = /^[\w+-]{1,16}$/.test(peinture || '') ? peinture : ''; }
    page.hidden = false; document.body.classList.add('simu-page'); adresse(true); remplis();
    page.querySelector('.su-go').disabled = !parCode;
    try { await chargePistes(); } catch (e) { console.warn(e); page.querySelector('.su-note').textContent = 'La liste des pistes n\'a pas pu se charger. Vérifie ta connexion, puis rouvre le simulateur.'; return; }
    if (page.hidden) return;
    remplis(); page.querySelector('.su-go').disabled = false;
    page.querySelector('.su-go').focus({ preventScroll: true });
    Suivi3D.preload();
  }
  function ferme() { if (page) page.hidden = true; document.body.classList.remove('simu-page'); }
  function adresse(on) { const u = new URL(location.href); if (on === u.searchParams.has('pilote') && !u.searchParams.get('pilote')) return; u.searchParams.delete('peinture'); if (on) u.searchParams.set('pilote', ''); else u.searchParams.delete('pilote'); history.replaceState(null, '', u.href.replace(/([?&]pilote)=(?=&|$)/, '$1')); }

  // Prendre les commandes d'un avion suivi en direct, là où il est
  const pilotable = (p) => Boolean(VOL.fiche(Suivi3D.modelFor(p)));
  function reprends(p, etat) {
    const modele = Suivi3D.modelFor(p), nom = callsignOf(p.ac) || p.ac.r || 'cet avion';
    lance({ modele, nom, type: SHAPES.typeTrusted(p.ac) ? p.ac.t : '', shape: p.shape, peinture: `direct-${p.hex}`, habille: null, hex: p.hex, ac: p.ac, direct: etat, mode: 'direct' });
  }

  return { ouvre, reprends, pilotable, quitte, actif: () => ouvert || Boolean(page && !page.hidden), vol: () => vol, etat: () => ({ cible: cible && versPiste(), decors, bilan, attente, pause, ville, trafic, carte: vue?.m, defi, duel, pat, panne, vue, braises, accident }) };
})();
