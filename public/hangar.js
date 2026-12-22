// =====================================================================
//  Hangar 3D (hangar.html) : tous les avions du site, posés dans un hangar
//
//  On choisit un avion, on tourne autour, on change sa peinture, on s'assoit dans le cockpit.
//  Les modèles, les peintures et les cockpits sont ceux de la vue « Suivre cet avion » (avions3d.js).
//  Aucune donnée de vol ici : les avions sont garés, leurs écrans n'affichent aucun vol.
// =====================================================================
'use strict';

(function () {
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const plain = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const phone = () => Math.min(innerWidth, innerHeight) < 600;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SHAPES = window.PLANE_SHAPES;

  // ---------------------------------------------------------------------
  // Les avions : « modèle type peintures peinture de départ = nom »
  // type : code OACI (vraies mesures dans aircraft-types.js) ; peintures : c = compagnies, p = privées, m = militaires.
  // Peinture de départ : une compagnie, une armée ou un propriétaire qui utilise ou a utilisé cet avion.
  // ---------------------------------------------------------------------
  const FAMILLES = [
    ['Airbus', `
      a221 BCS1 c SWR = Airbus A220-100
      a220 BCS3 c BTI = Airbus A220-300
      a319 A319 c EZY = Airbus A319
      narrow A320 c AFR = Airbus A320
      a321 A321 c THY = Airbus A321
      a19n A19N c CSN = Airbus A319neo
      a20n A20N c SAS = Airbus A320neo
      a21n A21N c WZZ = Airbus A321neo
      a332 A332 c AFR = Airbus A330-200
      wide A333 c DLH = Airbus A330-300
      a339 A339 c TAP = Airbus A330-900
      quad4 A343 c SWR = Airbus A340-300
      a346 A346 c DLH = Airbus A340-600
      a350 A359 c AFR = Airbus A350-900
      a35k A35K c QTR = Airbus A350-1000
      jumbo4 A388 c UAE = Airbus A380`],
    ['Boeing', `
      b733 B733 c DLH = Boeing 737-300
      b737 B737 c SWA = Boeing 737-700
      b738 B738 c RYR = Boeing 737-800
      b739 B739 c UAL = Boeing 737-900
      b37m B37M c SWA = Boeing 737 MAX 7
      b38m B38M c TUI = Boeing 737 MAX 8
      b39m B39M c ASA = Boeing 737 MAX 9
      b747 B744 c DLH = Boeing 747-400
      b748 B748 c KAL = Boeing 747-8
      b752 B752 c DAL = Boeing 757-200
      b763 B763 c UAL = Boeing 767-300
      b772 B772 c BAW = Boeing 777-200
      b77l B77L c FDX = Boeing 777F
      b777 B77W c AFR = Boeing 777-300ER
      b788 B788 c ANA = Boeing 787-8
      b789 B789 c KLM = Boeing 787-9
      b78x B78X c SIA = Boeing 787-10
      md80 MD82 c AAL = McDonnell Douglas MD-82
      tri MD11 c FDX = McDonnell Douglas MD-11`],
    ['Régionaux', `
      at45 AT45 c HOP = ATR 42
      turboprop AT76 c IBB = ATR 72
      dh8d DH8D c WIF = Dash 8-400
      e145 E145 c UAL = Embraer 145
      e170 E170 c HOP = Embraer 170
      e190 E190 c KLM = Embraer 190
      e295 E295 c KLM = Embraer 195-E2
      crj2 CRJ2 c DAL = Bombardier CRJ200
      rearjet CRJ9 c DLH = Bombardier CRJ900
      b146 RJ85 c DLH = Avro RJ85
      twinotter DHC6 cp p1 = Twin Otter`],
    ['Jets privés', `
      global GLEX p VJT = Bombardier Global 6000
      gulfstream GLF5 p p2 = Gulfstream G550
      falcon3 FA7X p p7 = Falcon 7X
      falcon2 F2TH p p5 = Falcon 2000
      bizjet CL35 p NJE = Challenger 350
      cl60 CL60 p p3 = Challenger 605
      citation C25B p p4 = Citation CJ3
      c56x C56X p NJE = Citation Excel
      phenom E55P p NJE = Phenom 300
      h25b H25B p p6 = Hawker 800
      learjet LJ45 p p8 = Learjet 45
      lj35 LJ35 p p1 = Learjet 35`],
    ['Petits avions', `
      light C172 p p1 = Cessna 172
      pa28 P28A p p6 = Piper PA-28
      legerbas SR22 p p3 = Cirrus SR22
      be36 BE36 p p2 = Beechcraft Bonanza
      da40 DA40 p p4 = Diamond DA40
      da42 DA42 p p5 = Diamond DA42
      pa44 PA44 p p7 = Piper Seminole
      bipiston BE58 p p8 = Beechcraft Baron
      tbm TBM9 p p3 = Daher TBM 900
      pc12 PC12 p p2 = Pilatus PC-12
      c208 C208 cp p6 = Cessna Caravan
      bimoteur BE20 p p1 = Beechcraft King Air 200
      glider GLID p p6 = Planeur`],
    ['Hélicoptères', `
      r44 R44 p p1 = Robinson R44
      ecureuil AS50 p p3 = Airbus H125 Écureuil
      heli EC35 pm p4 = Airbus H135
      h145 EC45 pm p1 = Airbus H145
      dauphin AS65 pm p2 = Airbus Dauphin
      b407 B407 p p5 = Bell 407
      a139 A139 pm p3 = Leonardo AW139
      nh90 NH90 m m-FR = NH90
      h60 H60 m m-US = Black Hawk
      h47 H47 m m-US = Chinook
      h64 H64 m m-US = Apache
      v22 V22 m m-US = V-22 Osprey`],
    ['Militaires', `
      delta RFAL m m-FR = Rafale
      mirage2000 M2000 m m-FR = Mirage 2000
      typhoon EUFI m m-GB = Eurofighter Typhoon
      fighter F16 m m-US = F-16
      fighter2 F18 m m-ES = F/A-18 Hornet
      f15 F15 m m-US = F-15
      f22 F22 m m-US = F-22 Raptor
      f35 F35 m m-US = F-35
      a10 A10 m m-US = A-10
      alphajet AJET m m-FR = Alpha Jet
      jetecole HAWK m m-GB = BAE Hawk
      t38 T38 m m-US = T-38 Talon
      trainer PC21 m m-FR = Pilatus PC-21
      a400 A400 m m-FR = Airbus A400M
      turboprop4 C30J m m-US = C-130J Hercules
      cargo4 C17 m m-US = C-17 Globemaster
      kc135 K35R m m-US = KC-135
      e3 E3TF m m-US = E-3 AWACS
      b707 E6 m m-US = Boeing E-6 Mercury
      p3 P3 m m-DE = P-3 Orion
      b1 B1 m m-US = B-1 Lancer
      b2 B2 m m-US = B-2 Spirit
      b52 B52 m m-US = B-52
      u2 U2 m m-US = U-2
      drone Q4 m m-US = Drone Global Hawk`],
  ];
  const FLEET = FAMILLES.flatMap(([cat, rows]) => rows.trim().split('\n').map((l) => {
    const [left, name] = l.split(' = '), [id, type, kinds, paint] = left.trim().split(/\s+/);
    return { id, type, kinds, paint, name: name.trim(), cat };
  }));

  // Couleurs des avions privés : ce sont les mêmes que sur la carte (« prive » dans livrees.js), rangées ici par nom.
  // Le nombre dit à livrees.js quelles couleurs et quel dessin prendre : reste par 6 = couleurs, (n / 8) % 3 = dessin.
  const PRIVEES = {
    p1: ['Bleu et rouge', 5, '#1b3a6b', '#c8102e'], p2: ['Bleu et or', 72, '#1b3a6b', '#b48a3c'], p3: ['Noir et rouge', 26, '#2b2f36', '#c8102e'], p4: ['Bordeaux et gris', 25, '#7c1230', '#8a9099'],
    p5: ['Bleu canard et gris', 27, '#0a5f73', '#c9ced4'], p6: ['Vert et or', 28, '#234a35', '#b48a3c'], p7: ['Ventre bleu', 12, '#1b3a6b', '#b48a3c'], p8: ['Ventre noir', 8, '#2b2f36', '#c8102e'],
  };
  const HELICOS = { // hélicoptères : souvent peints en entier
    p1: ['Rouge et blanc', 12, '#b3202a', '#f4f6f8'], p2: ['Bleu nuit et gris', 13, '#16233f', '#c9ced4'], p3: ['Noir et or', 8, '#1f2328', '#b48a3c'], p4: ['Jaune et bleu', 9, '#e0b02a', '#1b3a6b'], p5: ['Bleu pétrole et blanc', 10, '#14506b', '#f4f6f8'], p6: ['Blanc et rouge', 11, '#f4f6f8', '#c8102e'],
  };
  const PAYS = { FR: 'France', US: 'États-Unis', GB: 'Royaume-Uni', DE: 'Allemagne', IT: 'Italie', ES: 'Espagne', BE: 'Belgique', NL: 'Pays-Bas', DK: 'Danemark', GR: 'Grèce', PL: 'Pologne', TR: 'Turquie', CH: 'Suisse', CA: 'Canada', JP: 'Japon', IN: 'Inde', IL: 'Israël', AT: 'Autriche', OTAN: 'OTAN' };
  // Armées qui utilisent, ou ont utilisé, chaque avion (parmi celles dont on sait peindre la cocarde)
  const ARMEES = {
    delta: 'FR IN GR', mirage2000: 'FR GR IN', typhoon: 'GB DE IT ES AT', fighter: 'US BE NL DK GR PL TR IL', fighter2: 'ES CH CA US', f15: 'US JP IL', f35: 'US GB IT NL BE DK PL JP IL',
    alphajet: 'FR DE BE', jetecole: 'GB CA IN CH', trainer: 'FR CH ES', a400: 'FR DE GB ES TR BE', turboprop4: 'US GB FR DE IT CA DK IN IL', cargo4: 'US GB CA IN', kc135: 'US FR TR', e3: 'US OTAN GB FR', p3: 'US DE CA JP ES GR NL', drone: 'US JP',
    nh90: 'FR DE IT ES NL BE GR', h60: 'US JP TR PL IL GR AT', h47: 'US GB NL IT ES GR CA JP IN', h64: 'US GB NL GR IL JP IN', v22: 'US JP', heli: 'DE ES CH', h145: 'DE', dauphin: 'FR', a139: 'IT US',
  };
  const ARME_US = { fighter2: 'marine', b707: 'marine', p3: 'marine', v22: 'marine', h60: 'armee', h47: 'armee', h64: 'armee' }; // les autres : armée de l'air
  // Avions d'État : ici l'immatriculation est vraie, et c'est elle qui choisit la peinture.
  // À la fin : type et nom exacts, quand ce n'est pas la version du hangar (Air Force One est un 747-200)
  const ETAT = {
    b747: [['92-9000', 'Air Force One', 'Président des États-Unis', 'B742', 'Boeing VC-25A (747-200)']], b748: [['TC-TRK', 'Turquie', 'Avion présidentiel'], ['10001', 'Corée du Sud', 'Avion présidentiel']],
    a332: [['F-RARF', 'France', 'Avion présidentiel'], ['ZZ336', 'Royaume-Uni', 'Avion du gouvernement']], a350: [['10+03', 'Allemagne', 'Avion du gouvernement']],
    b777: [['80-1111', 'Japon', 'Avion du gouvernement'], ['K7066', 'Inde', 'Avion du gouvernement']], b752: [['98-0001', 'États-Unis (C-32)', 'Avion du vice-président']], falcon3: [['F-RAFA', 'France', 'Avion du gouvernement']],
  };
  // V-22 : le vrai bascule ses hélices vers le haut avant de se poser ; ici elles restent face à l'avant et toucheraient le sol
  const SANS_MOTEUR = { v22: 'Au sol, ses grandes hélices toucheraient le sol. Le vrai les bascule vers le haut.' };
  // Livrées spéciales (speciales.js) : là aussi, de vrais avions. Version exacte, quand le hangar en montre une voisine
  const VERSIONS = { B764: 'Boeing 767-400', E195: 'Embraer 195' };
  const SPECIALES_TOUTES = [...(window.SPECIALES?.regs.values() || [])].map((s) => ({ ...s, id: `s-${s.immat}`, p: FLEET.find((p) => p.id === s.modele) })).filter((s) => s.p);
  const specialOf = (p, id) => (id.startsWith('s-') && SPECIALES_TOUTES.find((s) => s.p === p && s.id === id)) || null;
  const stateOf = (p, id) => {
    const s = specialOf(p, id);
    if (s) return [s.immat, s.nom, '', VERSIONS[s.type] ? s.type : undefined, VERSIONS[s.type]];
    return (id.startsWith('e-') && ETAT[p.id]?.find(([immat]) => immat === id.slice(2))) || [];
  };
  const typeOf = (p) => (p === plane && stateOf(p, paint)[3]) || p.type; // pour l'avion affiché, selon sa peinture
  const airlineName = (code) => (window.AIRLINES?.[code] || code).replace(/ \(.*/, '');
  const COMMUNES = ['ASA787', 'TITAN', 'US2', 'SAM', 'F22', 'VJT', 'NJE']; // livrées qui ne sont pas des compagnies de ligne

  // Peintures proposées pour un avion : [titre, [{ id, name, sub, iata, dots }]]
  function paintsOf(p) {
    const groups = [], heli = p.cat === 'Hélicoptères';
    if (ETAT[p.id]) groups.push(['Avions d\'État', ETAT[p.id].map(([immat, name, sub]) => ({ id: `e-${immat}`, name, sub: `${sub} · ${immat}`, dots: ['#1b3a6b', '#f4f6f8'] }))]);
    const S = SPECIALES_TOUTES.filter((s) => s.p === p);
    if (S.length) groups.push(['Livrées spéciales', S.map((s) => ({ id: s.id, name: s.nom, sub: [s.cie && airlineName(s.cie), s.immat].filter(Boolean).join(' · '), iata: window.AIRLINE_IATA?.[s.cie] }))]);
    if (p.kinds.includes('p')) {
      const L = Object.entries(heli ? HELICOS : PRIVEES).map(([id, [name, , a, b]]) => ({ id, name, dots: [a, b] }));
      if (p.cat === 'Jets privés') L.unshift(...['NJE', 'VJT'].map((id) => ({ id, name: airlineName(id), iata: window.AIRLINE_IATA?.[id] })));
      groups.push(['Couleurs privées', L]);
    }
    if (p.kinds.includes('m')) groups.push([heli && p.kinds.includes('p') ? 'Armées' : 'Pays', (ARMEES[p.id] || 'US').split(' ').map((c) => ({ id: `m-${c}`, name: PAYS[c], roundel: c }))]);
    if (p.kinds.includes('c')) {
      const L = (window.LIVREES?.connues() || []).filter((c) => !COMMUNES.includes(c)).map((id) => ({ id, name: airlineName(id), iata: window.AIRLINE_IATA?.[id] })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      const cargo = (o) => LIVREES.fret(o.id);
      groups.push(['Compagnies', L.filter((o) => !cargo(o))], ['Fret', L.filter(cargo)]);
    }
    return groups;
  }
  function paintName(p, id) { const o = paintsOf(p).flatMap(([, L]) => L).find((q) => q.id === id); return o ? [o.name, o.sub].filter(Boolean).join(' · ') : ''; }
  // Ce que livrees.js doit peindre
  function orderFor(p, id) {
    const base = { code: '', nom: '', immat: '', type: p.type };
    if (/^p\d$/.test(id)) return { ...base, teinte: (p.cat === 'Hélicoptères' ? HELICOS : PRIVEES)[id][1] };
    if (id.startsWith('m-')) { const pays = id.slice(2); return { ...base, militaire: true, pays, arme: pays === 'US' ? ARME_US[p.id] || 'air' : null }; }
    if (/^[es]-/.test(id)) return { ...base, immat: id.slice(2) };
    return { ...base, code: id, nom: airlineName(id) };
  }

  // ---------------------------------------------------------------------
  // État
  // ---------------------------------------------------------------------
  let L3 = null, THREE = null, renderer, scene, camera, key, hall = null;
  let plane = null;    // avion affiché
  let paint = '';      // sa peinture
  let v = null;        // ce que dress() a rendu, et les intérieurs
  let turn = 0;        // change à chaque avion ou peinture : les réponses en retard sont ignorées
  let engines = false, dirty = 3, lastTs = 0;
  const seen = [];     // derniers modèles affichés, gardés en mémoire
  const cam = { az: 35, azTo: 35, el: 7, elTo: 7, d: 60, dTo: 60, t: null, tTo: null, spin: true };
  const look = { mode: 'dehors', yaw: 0, pitch: 0, fov: 60, yawTo: 0, pitchTo: 0, fovTo: 60, base: 60 };
  const inside = () => look.mode !== 'dehors';
  const wake = (n = 3) => { dirty = Math.max(dirty, n); };

  // ---------------------------------------------------------------------
  // Le hangar : sol, murs, toit et dehors, à la taille de l'avion
  // ---------------------------------------------------------------------
  function canvas(w, h, draw) { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(c.getContext('2d'), w, h); return c; }
  function texture(c, u = 1, w = 1) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(u, w); t.anisotropy = 8; return t; }
  const pics = {};
  function drawPics() {
    // Bruit toujours identique, pour que le béton ne change pas d'un avion à l'autre
    let n = 7; const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
    pics.floor = canvas(512, 512, (x, w) => { // quatre dalles de 6 m, sol peint et un peu usé
      x.fillStyle = '#8f979d'; x.fillRect(0, 0, w, w);
      for (let i = 0; i < 260; i++) { const r = 8 + rnd() * 34, a = rnd() * w, b = rnd() * w, g = x.createRadialGradient(a, b, 0, a, b, r), c = rnd() > 0.5 ? '255,255,255' : '70,78,86'; g.addColorStop(0, `rgba(${c},.03)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); }
      x.strokeStyle = 'rgba(66,74,82,.34)'; x.lineWidth = 1.6; for (const p of [0.5, w / 2, w - 0.5]) { x.beginPath(); x.moveTo(p, 0); x.lineTo(p, w); x.moveTo(0, p); x.lineTo(w, p); x.stroke(); }
    });
    pics.wall = canvas(512, 1024, (x, w, h) => { // une travée : bardage, soubassement, poteau et bandeau vitré
      x.fillStyle = '#c3cad0'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 16) { const g = x.createLinearGradient(i, 0, i + 16, 0); g.addColorStop(0, 'rgba(40,50,60,.2)'); g.addColorStop(0.3, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(40,50,60,.03)'); x.fillStyle = g; x.fillRect(i, 0, 16, h); }
      x.fillStyle = '#56616b'; x.fillRect(0, h * 0.83, w, h * 0.17); x.fillStyle = '#e8b51f'; x.fillRect(0, h * 0.823, w, h * 0.008);
      x.fillStyle = '#e9f3fb'; x.fillRect(0, h * 0.13, w, h * 0.13); x.strokeStyle = '#75808a'; x.lineWidth = 5; for (let i = 0; i <= 6; i++) { x.beginPath(); x.moveTo((i * w) / 6, h * 0.13); x.lineTo((i * w) / 6, h * 0.26); x.stroke(); } x.strokeRect(0, h * 0.13, w, h * 0.13);
      const g = x.createLinearGradient(0, 0, 44, 0); g.addColorStop(0, '#5f6a74'); g.addColorStop(0.25, '#8d98a2'); g.addColorStop(0.75, '#7b8690'); g.addColorStop(1, '#4e5862'); x.fillStyle = g; x.fillRect(0, 0, 44, h);
    });
    pics.glass = canvas(64, 128, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, 64, 128); x.fillStyle = '#fff'; x.fillRect(5.5, 17, 58.5, 16); }); // le bandeau vitré éclaire
    pics.roof = canvas(256, 256, (x, w) => { x.fillStyle = '#8b959e'; x.fillRect(0, 0, w, w); for (let i = 0; i < w; i += 32) { x.fillStyle = 'rgba(30,38,46,.22)'; x.fillRect(i, 0, 7, w); x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(i + 9, 0, 6, w); } });
    pics.sign = canvas(2048, 256, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#2b333b'; x.font = '600 190px "IBM Plex Sans", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.letterSpacing = '26px'; x.fillText('RADAR AVIONS', w / 2, h / 2 + 8); });
    pics.far = canvas(4096, 128, (x, w, h) => { // collines et arbres à l'horizon
      for (const [c, base, amp, f] of [['#9fb2bd', 0.42, 0.2, 5], ['#7f9685', 0.62, 0.12, 11], ['#5f7a5e', 0.8, 0.07, 37]]) {
        x.fillStyle = c; x.beginPath(); x.moveTo(0, h);
        for (let i = 0; i <= w; i += 4) { const a = (i / w) * 2 * Math.PI; x.lineTo(i, h * (base - amp * (0.5 * Math.sin(a * f) + 0.3 * Math.sin(a * f * 2 + 1) + 0.2 * Math.sin(a * f * 5 + 2)))); }
        x.lineTo(w, h); x.fill();
      }
    });
  }
  function buildHall(S, tall) {
    const g = new THREE.Group(), trash = [], W = Math.max(36, S * 2.6), L = Math.max(38, S * 2.7), H = Math.max(9.5, tall * 1.7, S * 0.4), bay = Math.max(6, W / 16);
    const std = (o) => { const m = new THREE.MeshStandardMaterial(o); trash.push(m); if (o.map) trash.push(o.map); return m; };
    const basic = (o) => { const m = new THREE.MeshBasicMaterial(o); trash.push(m); if (o.map) trash.push(o.map); return m; };
    const put = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0) => { trash.push(geo); const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, 0, 'YXZ'); g.add(o); return o; };
    const flat = -Math.PI / 2;
    // Dehors
    const sky = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec3 d; void main() { float h = normalize(d).y; vec3 c = mix(vec3(.80, .885, .95), vec3(.33, .56, .84), pow(clamp(h * 1.5, 0., 1.), .62)); gl_FragColor = vec4(pow(c, vec3(2.2)), 1.); \n#include <colorspace_fragment>\n }' });
    trash.push(sky); put(new THREE.SphereGeometry(S * 60, 32, 16), sky).renderOrder = -3;
    const far = texture(pics.far); far.wrapT = THREE.ClampToEdgeWrapping;
    const hills = basic({ map: far, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false });
    put(new THREE.CylinderGeometry(S * 40, S * 40, S * 2.6, 64, 1, true), hills, 0, S * 1.1, 0).renderOrder = -2;
    // L'herbe s'arrête au bord du bâtiment : dessous, on ne doit voir que le reflet de l'avion
    const grass = new THREE.Shape().absarc(0, 0, S * 41, 0, 2 * Math.PI), hole = new THREE.Path().moveTo(-W / 2, -L / 2).lineTo(-W / 2, L / 2).lineTo(W / 2, L / 2).lineTo(W / 2, -L / 2);
    grass.holes.push(hole); put(new THREE.ShapeGeometry(grass, 48), basic({ color: '#86a077', fog: false, depthWrite: false }), 0, -0.02, 0, flat).renderOrder = -1.5;
    put(new THREE.PlaneGeometry(W * 1.9, L * 3), std({ map: texture(pics.floor, (W * 1.9) / 12, (L * 3) / 12), color: '#d9dad2', roughness: 0.95 }), 0, -0.01, L * 2, flat);
    // Sol verni : on devine l'avion dedans
    const floor = put(new THREE.PlaneGeometry(W, L), std({ map: texture(pics.floor, W / 12, L / 12), roughness: 0.34, metalness: 0, transparent: true, opacity: 0.8 }), 0, 0, 0, flat);
    floor.receiveShadow = true; floor.renderOrder = 1;
    const under = put(new THREE.PlaneGeometry(W, L), basic({ color: '#6d747a' }), 0, -Math.max(H, S * 0.5), 0, flat); under.renderOrder = -1;
    const yellow = std({ color: '#e8b51f', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), white = std({ color: '#eef1f3', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const e = clamp(S * 0.006, 0.12, 0.3), line = (w, l, x, z, m = yellow) => { const o = put(new THREE.PlaneGeometry(w, l), m, x, 0.012, z, flat); o.receiveShadow = true; o.renderOrder = 2; };
    line(e, L * 2.4, 0, L * 0.75); for (const s of [-1, 1]) { line(e, L * 0.86, s * W * 0.42, 0, white); line(W * 0.84, e, 0, s * L * 0.43, white); }
    // Murs : on ne les voit que de l'intérieur ; vus de dehors, ils disparaissent et laissent voir l'avion
    const wall = (len) => { const n = Math.max(1, Math.round(len / bay)); const glow = texture(pics.glass, n, 1); trash.push(glow); return std({ map: texture(pics.wall, n, 1), roughness: 0.85, emissiveMap: glow, emissive: '#dcecfa', emissiveIntensity: 0.55 }); };
    put(new THREE.PlaneGeometry(W, H), wall(W), 0, H / 2, -L / 2);
    for (const s of [-1, 1]) { put(new THREE.PlaneGeometry(L, H), wall(L), s * W / 2, H / 2, 0, 0, -s * Math.PI / 2); put(new THREE.PlaneGeometry(W * 0.11, H), wall(W * 0.11), s * W * 0.445, H / 2, L / 2, 0, Math.PI); }
    put(new THREE.PlaneGeometry(W * 0.78, H * 0.1), std({ color: '#7b8690', roughness: 0.8 }), 0, H * 0.95, L / 2, 0, Math.PI); // linteau de la grande porte
    const sw = Math.min(W * 0.5, H * 2.4); put(new THREE.PlaneGeometry(sw, sw / 8), basic({ map: texture(pics.sign), transparent: true }), 0, H * 0.58, -L / 2 + 0.06);
    // Toit, charpente et rampes d'éclairage
    const roof = put(new THREE.PlaneGeometry(W, L), std({ map: texture(pics.roof, W / 8, L / 8), roughness: 0.9 }), 0, H, 0, Math.PI / 2);
    const frame = new THREE.Group(), n = Math.max(4, Math.round(L / (bay * 1.9))), h = H * 0.08, m = Math.round(W / (h * 1.6)), steel = std({ color: '#5b6670', roughness: 0.7 }), box = new THREE.BoxGeometry(1, 1, 1); trash.push(box);
    const bars = new THREE.InstancedMesh(box, steel, (n + 1) * (m + 1)), lamp = basic({ color: '#ffffff' }), lamps = new THREE.InstancedMesh(box, lamp, n * 4); trash.push(bars, lamps);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); let k = 0; const thick = Math.max(0.12, h * 0.09);
    for (let i = 0; i <= n; i++) {
      const z = -L / 2 + (i * L) / n; M.compose(new THREE.Vector3(0, H - h, z), Q.identity(), new THREE.Vector3(W, thick * 1.5, thick * 1.5)); bars.setMatrixAt(k++, M);
      for (let j = 0; j < m; j++) { const w = W / m; M.compose(new THREE.Vector3(-W / 2 + (j + 0.5) * w, H - h / 2, z), Q.setFromAxisAngle(Z, (j % 2 ? 1 : -1) * Math.atan2(h, w)), new THREE.Vector3(Math.hypot(w, h), thick, thick)); bars.setMatrixAt(k++, M); }
    }
    k = 0; for (let i = 0; i < n; i++) for (const x of [-0.33, -0.11, 0.11, 0.33]) { M.compose(new THREE.Vector3(x * W, H - h * 1.15, -L / 2 + ((i + 0.5) * L) / n), Q.identity(), new THREE.Vector3(Math.max(0.35, S * 0.008), 0.12, (L / n) * 0.62)); lamps.setMatrixAt(k++, M); }
    for (const o of [bars, lamps]) { o.frustumCulled = false; frame.add(o); } frame.add(roof); g.add(frame);
    return { g, W, L, H, frame, jette() { for (const q of trash) q.dispose(); } };
  }
  // Reflets sur la peinture : les rampes du plafond et le jour qui entre par la grande porte
  function hallReflection() {
    const box = new THREE.Scene(), add = (w, h, c, k, p, r) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); o.position.set(...p); o.rotation.set(...r); box.add(o); };
    const q = Math.PI / 2;
    add(20, 20, '#a5abb0', 0.62, [0, -3, 0], [q, 0, 0]); add(20, 20, '#97a1aa', 0.5, [0, 5, 0], [q, 0, 0]);
    for (const s of [-1, 1]) { add(20, 8, '#c3cad0', 0.75, [s * 10, 1, 0], [0, q, 0]); add(20, 0.8, '#eef6ff', 2.4, [s * 9.9, 3.4, 0], [0, q, 0]); }
    add(20, 8, '#c3cad0', 0.75, [0, 1, -10], [0, 0, 0]); add(16, 7, '#dcebfa', 2.3, [0, 0.6, 10], [0, 0, 0]);
    for (const x of [-6, -2, 2, 6]) add(0.55, 18, '#ffffff', 7, [x, 4.8, 0], [q, 0, 0]);
    const gen = new THREE.PMREMGenerator(renderer), { texture: t } = gen.fromScene(box, 0.012); gen.dispose();
    box.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    return t;
  }

  async function start() {
    const lib = Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js'), AVIONS3D.loadPaint(), AVIONS3D.loadCabin()]);
    const [three, gltf] = await Promise.race([lib, new Promise((_, no) => { setTimeout(() => no(new Error('trop long')), 30000); })]);
    THREE = three; L3 = { THREE, GLTFLoader: gltf.GLTFLoader };
    renderer = new THREE.WebGLRenderer({ canvas: $('hg-canvas'), antialias: true });
    renderer.autoClear = false;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1000);
    scene.environment = hallReflection(); scene.environmentIntensity = 0.6;
    scene.add(new THREE.HemisphereLight('#f3f7fc', '#a09a8e', 0.85));
    key = new THREE.DirectionalLight('#fff8ec', 1.75); key.castShadow = true; key.shadow.mapSize.setScalar(phone() ? 1024 : 2048); scene.add(key, key.target);
    cam.t = new THREE.Vector3(); cam.tTo = new THREE.Vector3();
    await document.fonts?.load('600 40px "IBM Plex Sans"').catch(() => {});
    drawPics(); measure();
    addEventListener('resize', measure);
    new ResizeObserver(measure).observe($('hg-view')); new ResizeObserver(measure).observe($('hg-card'));
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------
  // Place libre à l'écran, au-dessus de la fiche
  // ---------------------------------------------------------------------
  const box = { w: 1, h: 1, low: 0, right: 0 };
  function measure() {
    const view = $('hg-view'), card = $('hg-card'); if (!renderer || !view.clientWidth) return;
    box.w = view.clientWidth; box.h = view.clientHeight;
    // Peintures ouvertes : à droite de l'avion sur un grand écran, en bas sur un téléphone
    const list = $('hg-paints'), aside = !list.hidden && list.offsetWidth < box.w * 0.6;
    box.right = aside ? list.offsetWidth + 14 : 0; box.low = list.hidden || aside ? box.h - card.offsetTop : list.offsetHeight;
    view.style.setProperty('--right', `${box.right}px`); // la fiche se pousse pour laisser voir les peintures
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(box.w, box.h, false);
    if (v) { const keep = cam.dTo / (v.fit || cam.dTo); v.fit = fitDist(); if (!cam.close) cam.dTo = v.fit * keep; if (inside()) { const r = look.fovTo / look.base; look.base = baseFov(v.rooms[look.mode]); look.fovTo = look.base * r; } }
    wake();
  }
  const FOV = () => (box.w < box.h ? 44 : 34);
  function fitDist() { // distance où l'avion tient dans la place libre, quel que soit l'angle
    const t = Math.tan((FOV() * RAD) / 2), free = Math.max(0.35, (box.h - box.low) / box.h), wide = (box.w - box.right) / box.h;
    return Math.max((v.sizeM * 0.5) / (t * wide), (v.tall * 0.62) / (t * free)) + v.sizeM * 0.2;
  }
  const baseFov = (room) => { const r = box.w / box.h; return r >= 1.1 ? room.champ : Math.min(84, room.champ * lerp(1.32, 1, clamp((r - 0.45) / 0.65, 0, 1))); };

  // ---------------------------------------------------------------------
  // Choix de l'avion et de la peinture
  // ---------------------------------------------------------------------
  let msgTimer;
  function say(text, ms) { clearTimeout(msgTimer); $('hg-msg').hidden = !text; $('hg-msg').textContent = text || ''; if (ms) msgTimer = setTimeout(() => say(''), ms); }

  async function show(p, id = p.paint) {
    const my = ++turn, same = v?.p === p;
    const slow = setTimeout(() => { if (my === turn) say('Chargement de l\'avion…'); }, 350);
    if (inside()) leave(true);
    if (!paintsOf(p).some(([, L]) => L.some((o) => o.id === id))) id = p.paint;
    plane = p; paint = id; fillCard(); markList(); address();
    try {
      const gltf = await AVIONS3D.loadModel(L3, p.id);
      if (my !== turn) return;
      const next = build(p, gltf, id);
      clearThe();
      v = next; scene.add(v.group);
      seen.splice(0, seen.length, ...seen.filter((n) => n !== p.id), p.id);
      while (seen.length > 4) AVIONS3D.forget(seen.shift());
      if (!same) settle();
      fillCard(); renderPaints(); say('');
    } catch (e) {
      console.warn('Avion impossible à afficher :', e);
      if (my === turn) say('Cet avion n\'a pas pu être chargé. Vérifie ta connexion, puis touche-le de nouveau.');
    } finally { clearTimeout(slow); wake(6); }
  }
  function build(p, gltf, id) {
    const mil = id.startsWith('m-') || p.kinds === 'm', cargo = !mil && window.LIVREES?.fret(id), cat = mil ? 'military' : cargo ? 'cargo' : 'airline';
    const plan = gltf.scene.children[0]?.userData.plan; let livery = null;
    if (window.LIVREES && plan?.prof) {
      try { livery = LIVREES.peins(THREE, plan, { ...orderFor(p, id), cargo }, { maxi: phone() ? 3072 : 6144, net: phone() ? 0.7 : 1, change: () => wake() }); } catch (e) { console.warn('Peinture impossible :', e); }
    }
    const spec = window.AIRCRAFT_TYPES[typeOf(p)] || window.AIRCRAFT_SIZES[typeOf(p)] || null;
    const out = AVIONS3D.dress(THREE, gltf, { nom: p.id, cat, livery, spec, colors: { ...(mil ? {} : { gris: '#f2f4f7' }), ...livery?.couleurs } });
    const group = new THREE.Group(), body = new THREE.Group(); body.add(out.root); body.position.y = out.legs;
    for (const g of out.gear) { g.visible = true; g.scale.y = 1; }
    if (SANS_MOTEUR[p.id]) for (const o of out.spinning) { // hélices arrêtées dans la position la plus haute
      const low = (k) => { o.rotation.z = k * 10 * RAD; out.root.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o, true).min.y; };
      const turns = Array.from({ length: 12 }, (_, k) => low(k)); low(turns.indexOf(Math.max(...turns)));
    }
    out.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(out.root), tall = b.max.y + out.legs;
    // Reflet dans le sol : le même avion, à l'envers sous un sol à peine transparent
    const mirror = new THREE.Group(), copy = out.root.clone(true); mirror.add(copy); mirror.scale.y = -1; mirror.position.y = -out.legs; copy.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    group.add(body, mirror);
    const lights = AVIONS3D.buildLights(THREE, out.root); for (const l of lights) l.sp.visible = false;
    return Object.assign(out, { p, group, body, mirror, lights, tall, box: b, rooms: {}, power: null, discs: out.mats.filter((m) => m.name === 'disque') });
  }
  function clearThe() {
    if (!v) return;
    scene.remove(v.group);
    for (const m of v.mats) m.dispose();
    v.blur?.map.dispose(); v.livery?.jette(); v.lights[0]?.sp.material.map.dispose();
    for (const l of v.lights) l.sp.material.dispose();
    v.root.traverse((o) => { if (o.isMesh && o.geometry.type === 'CircleGeometry') o.geometry.dispose(); }); // disques flous, ajoutés à chaque avion
    for (const r of Object.values(v.rooms)) r.jette();
    v = null;
  }
  // Nouvel avion : hangar à sa taille, lumière et caméra recentrées
  function settle() {
    if (hall) { scene.remove(hall.g); hall.jette(); }
    const S = v.sizeM; hall = buildHall(S, v.tall); scene.add(hall.g);
    scene.fog = new THREE.Fog('#c9d6de', S * 5, S * 38);
    key.position.set(S * 0.34, S * 1.15, S * 0.42); key.target.position.set(0, 0, 0);
    const c = key.shadow.camera, half = S * 0.72; Object.assign(c, { left: -half, right: half, top: half, bottom: -half, near: S * 0.1, far: S * 2.4 }); c.updateProjectionMatrix(); key.shadow.bias = -0.0004; key.shadow.normalBias = S * 0.0009;
    v.fit = fitDist(); home(); Object.assign(cam, { az: 35, azTo: 35, el: 7, elTo: 7, spin: !calm.matches }); cam.d = cam.dTo * 1.25; cam.t.copy(cam.tTo);
  }
  function home() { cam.close = false; cam.tTo.set(0, v.tall * 0.42, (v.box.max.z + v.box.min.z) / 2); cam.dTo = v.fit; $('hg-center').hidden = true; wake(); }

  function step(k) {
    const here = (o) => (o.p ? o.p === plane && o.id === paint : o === plane); // un avion, ou une livrée spéciale
    const L = shown.length > 1 && shown.some(here) ? shown : FLEET, i = L.findIndex(here), o = L[(i + k + L.length) % L.length];
    if (o.p) show(o.p, o.id); else show(o);
    document.querySelector('.hg-item[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------------
  // S'asseoir dans l'avion
  // ---------------------------------------------------------------------
  let cut = 0, going = false;
  async function sit(mode) {
    if (!v?.seats || going || look.mode === mode) return;
    const my = turn, n = ++cut, me = v; going = true; say(''); $('hg-cut').classList.add('on');
    const slow = setTimeout(() => say(mode === 'cockpit' ? 'Préparation du cockpit…' : 'Préparation de la cabine…'), 450);
    try {
      await new Promise((ok) => { setTimeout(ok, 190); });
      if (!me.rooms[mode]) {
        if (mode === 'cockpit') {
          const gltf = await AVIONS3D.loadPost(L3, me.seats); if (my !== turn) return;
          const room = AVIONS3D.buildRoom(THREE, gltf, me); room.scene = new THREE.Scene(); room.scene.add(room.groupe); room.camera = new THREE.PerspectiveCamera(60, 1, 0.03, 60); me.rooms.cockpit = room;
        } else {
          const room = CABINE.construit(THREE, me.seats.hublot.opts); room.pos = me.seats.hublot.pos; room.groupe.position.set(...room.pos); me.body.add(room.groupe); me.rooms.hublot = room;
        }
      }
      if (my !== turn || n !== cut) return;
      const room = me.rooms[mode]; look.mode = mode; look.base = baseFov(room);
      Object.assign(look, { yaw: room.regard[0], yawTo: room.regard[0], pitch: room.regard[1], pitchTo: room.regard[1], fov: look.base, fovTo: look.base });
      dressInside(); say('');
    } catch (e) {
      console.warn('Intérieur impossible :', e);
      if (my === turn) say('L\'intérieur n\'a pas pu être chargé. Réessaie dans un instant.', 4000);
    } finally { clearTimeout(slow); going = false; setTimeout(() => $('hg-cut').classList.remove('on'), 120); wake(6); if ($('hg-msg').textContent.startsWith('Préparation')) say(''); }
  }
  function leave(now) {
    if (!inside()) return;
    const go = () => { look.mode = 'dehors'; dressInside(); $('hg-cut').classList.remove('on'); };
    if (now) return go();
    $('hg-cut').classList.add('on'); setTimeout(go, 190);
  }
  function dressInside() {
    const m = look.mode, on = inside(); document.body.classList.toggle('hg-in', on); $('hg-out').hidden = !on; $('hg-center').hidden = on || !cam.close;
    if (on) openPaints(false);
    if (v) {
      if (v.rooms.hublot) v.rooms.hublot.groupe.visible = m === 'hublot';
      v.root.visible = !(m === 'cockpit' && v.rooms.cockpit.own); v.mirror.visible = !on;
      for (const o of v.rooms.cockpit?.hidden || []) o.visible = m !== 'cockpit';
    }
    fillActs(); measure(); wake(6);
  }

  // ---------------------------------------------------------------------
  // Dessin
  // ---------------------------------------------------------------------
  let screenAt = 0;
  const parked = () => ({ hangar: true, trace: [], aeroports: [], nom: plane.name, type: plane.type === 'GLID' ? '' : typeOf(plane), immat: paint.startsWith('e-') ? paint.slice(2) : '', roulis: 0, assiette: 0, cap: 0, alt: 0, vitesse: 0, vs: 0, sol: true, virage: 0, train: 1, arrete: v.power < 0.01, altTxt: 'Au sol', vitTxt: '—', vsTxt: '—' });
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, lastTs ? (ts - lastTs) / 1000 : 0); lastTs = ts;
    if (!v || !hall || document.hidden) return;
    const goal = engines && !SANS_MOTEUR[plane.id] ? 1 : 0, running = goal || v.power > 0.002;
    if (cam.spin && !inside()) cam.azTo += dt * 5;
    const moving = inside() ? Math.abs(look.yaw - look.yawTo) + Math.abs(look.pitch - look.pitchTo) + Math.abs(look.fov - look.fovTo) > 0.01
      : cam.spin || Math.abs(cam.az - cam.azTo) + Math.abs(cam.el - cam.elTo) > 0.01 || Math.abs(cam.d - cam.dTo) > cam.dTo * 0.0005 || cam.t.distanceTo(cam.tTo) > 0.002;
    const tick = inside() && ts - screenAt > 1000; // l'horloge du cockpit avance
    if (!moving && !running && !tick && dirty <= 0) return; // rien ne bouge : on ne redessine pas, la batterie dure plus longtemps
    dirty--;
    AVIONS3D.turnEngines(v, goal, dt, inside()); if (v.power < 0.002) v.power = 0;
    for (const m of v.discs) m.visible = v.power > 0.1; // le disque flou des hélices et des rotors n'existe que s'ils tournent
    if (inside()) aimInside(dt, ts); else aimOutside(dt);
    blink(ts);
    hall.frame.visible = camera.position.y < hall.H * 0.84; // vue d'en haut : la charpente cacherait l'avion
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.clear();
    const room = v.rooms[look.mode];
    if (look.mode === 'hublot') room.eclaire(new THREE.Vector3(0.75, 0.62, 0.3), '#fff6e8', 0);
    renderer.render(scene, camera);
    if (look.mode === 'cockpit') drawPost(room);
  }
  function lens(c, fov, near, far) {
    // Décalage : l'avion reste au milieu de la place libre, au-dessus de la fiche et à gauche des peintures
    c.fov = fov; c.aspect = box.w / box.h; c.near = near; c.far = far;
    c.setViewOffset(box.w, box.h, inside() ? 0 : box.right / 2, box.low / (inside() ? 3 : 2), box.w, box.h);
  }
  function aimOutside(dt) {
    cam.az += (cam.azTo - cam.az) * part(dt, 0.12); cam.el += (cam.elTo - cam.el) * part(dt, 0.12); cam.d += (cam.dTo - cam.d) * part(dt, 0.16); cam.t.lerp(cam.tTo, part(dt, 0.16));
    const e = cam.el * RAD, a = cam.az * RAD;
    camera.position.set(cam.t.x + cam.d * Math.cos(e) * Math.sin(a), Math.max(0.35, cam.t.y + cam.d * Math.sin(e)), cam.t.z + cam.d * Math.cos(e) * Math.cos(a));
    camera.up.set(0, 1, 0); camera.lookAt(cam.t); lens(camera, FOV(), Math.max(0.05, cam.d * 0.02), v.sizeM * 130);
  }
  function aimInside(dt, ts) {
    look.yaw += (look.yawTo - look.yaw) * part(dt, 0.12); look.pitch += (look.pitchTo - look.pitch) * part(dt, 0.12); look.fov += (look.fovTo - look.fov) * part(dt, 0.14);
    const room = v.rooms[look.mode], y = look.yaw * RAD, p = look.pitch * RAD;
    camera.position.set(room.pos[0] + room.oeil[0], room.pos[1] + room.oeil[1] + v.legs, room.pos[2] + room.oeil[2]);
    camera.up.set(0, 1, 0); camera.lookAt(camera.position.x + Math.sin(y) * Math.cos(p), camera.position.y + Math.sin(p), camera.position.z + Math.cos(y) * Math.cos(p));
    lens(camera, look.fov, 0.05, v.sizeM * 130);
    if (ts - screenAt > 1000 || dirty > 0 || v.power > 0) { room.maj(parked(), ts); if (ts - screenAt > 1000) screenAt = ts; }
  }
  // Cockpit : dessiné par-dessus, avec sa propre lumière et un rendu proche d'une photo
  function drawPost(room) {
    if (!room.vu) { room.prepare(renderer, room.scene); room.vu = true; }
    const c = room.camera; c.position.set(...room.oeil); c.quaternion.copy(camera.quaternion); lens(c, look.fov, 0.03, 60);
    room.eclaire(new THREE.Vector3(0.38, 0.62, 0.69).normalize(), '#fff4e2', 0, 0.8);
    renderer.toneMapping = THREE.AgXToneMapping; renderer.clearDepth(); renderer.render(room.scene, c); renderer.toneMapping = THREE.NoToneMapping;
  }
  function blink(ts) {
    const t = ts / 1000, size = clamp(v.sizeM * 0.03, 0.3, 1.8) / v.root.scale.x, flash = (t % 1.1) < 0.05 || ((t % 1.1) > 0.16 && (t % 1.1) < 0.21);
    for (const l of v.lights) { const on = !engines || inside() ? 0 : l.kind === 'eclat' ? (flash ? 1.6 : 0) : l.kind === 'anticol' ? ((t % 1.3) < 0.12 ? 1.4 : 0) : 0.8; l.sp.visible = on > 0; if (on) l.sp.scale.setScalar(size * on); }
  }

  // ---------------------------------------------------------------------
  // Souris, doigts et clavier
  // ---------------------------------------------------------------------
  const zoomTo = (f) => { if (!v) return; if (inside()) look.fovTo = clamp(look.fovTo * f, look.base * 0.3, look.base * 1.25); else cam.dTo = clamp(cam.dTo * f, v.sizeM * (cam.close ? 0.06 : 0.3), v.fit * 1.5); wake(); };
  function turnBy(dx, dy) {
    if (!v) return;
    if (inside()) {
      const { bornes: [avant, bas, haut, arriere = avant] } = v.rooms[look.mode], mid = look.mode === 'hublot' ? 90 : 0, k = look.fov / box.h;
      look.yawTo = clamp(look.yawTo + dx * k, mid - avant, mid + arriere); look.pitchTo = clamp(look.pitchTo + dy * k, bas, haut);
    } else { cam.spin = false; cam.azTo -= dx * 0.32; cam.elTo = clamp(cam.elTo + dy * 0.24, 0.5, 86); }
    wake();
  }
  function slide(dx, dy) { // deux doigts, ou bouton droit : on glisse le long de l'avion
    if (!v || inside()) return;
    const k = (2 * cam.d * Math.tan((FOV() * RAD) / 2)) / box.h, a = cam.az * RAD, half = v.sizeM * 0.55;
    cam.spin = false; cam.close = true; $('hg-center').hidden = false;
    cam.tTo.x = clamp(cam.tTo.x - dx * k * Math.cos(a), -half, half); cam.tTo.z = clamp(cam.tTo.z + dx * k * Math.sin(a), -half, half); cam.tTo.y = clamp(cam.tTo.y + dy * k, 0, v.tall); wake();
  }
  function goNear(x, y) { // double clic : on s'approche de l'endroit touché
    if (!v || inside()) return;
    const r = $('hg-canvas').getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera);
    const hit = ray.intersectObject(v.root, true).find((h) => h.object.isMesh && h.object.visible); if (!hit) return;
    cam.spin = false; cam.close = true; $('hg-center').hidden = false; cam.tTo.copy(hit.point); cam.dTo = Math.min(cam.dTo, Math.max(3.2, v.sizeM * 0.24)); wake();
  }
  function hands() {
    const el = $('hg-canvas'), fingers = new Map(); let gap = 0, mid = null, moved = 0, tap = { at: 0, x: 0, y: 0 };
    const pair = () => { const [a, b] = [...fingers.values()]; return [Math.hypot(a.x - b.x, a.y - b.y), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }]; };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }); moved = 0; if (fingers.size === 2) [gap, mid] = pair(); });
    el.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId); if (!f) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (fingers.size === 2) { const [g, m] = pair(); if (gap > 0 && g > 0) zoomTo(gap / g); slide(m.x - mid.x, m.y - mid.y); gap = g; mid = m; } else if (fingers.size === 1) (f.pan ? slide : turnBy)(dx, dy);
    });
    const up = (e) => {
      if (!fingers.delete(e.pointerId) || e.type !== 'pointerup' || fingers.size) return;
      const now = performance.now(); // double clic ou double toucher
      if (moved < 8 && now - tap.at < 340 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { tap.at = 0; goNear(e.clientX, e.clientY); } else tap = { at: moved < 8 ? now : 0, x: e.clientX, y: e.clientY };
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); cam.spin = false; zoomTo(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.008 : 0.0018))); }, { passive: false });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (!$('hg-paints').hidden) { openPaints(false); $('hg-paint').focus(); } else if ($('hg-list').classList.contains('on')) openList(false); else if (inside()) leave(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input')) return;
      const k = inside() ? 60 : 24, s = inside() ? 1 : -1, act = { ArrowLeft: () => turnBy(s * k, 0), ArrowRight: () => turnBy(-s * k, 0), ArrowUp: () => turnBy(0, k), ArrowDown: () => turnBy(0, -k), '+': () => zoomTo(0.85), '=': () => zoomTo(0.85), '-': () => zoomTo(1.18) }[e.key];
      if (act && !e.target.closest?.('.hg-items')) { e.preventDefault(); act(); }
    });
  }

  // ---------------------------------------------------------------------
  // Liste, fiche et peintures
  // ---------------------------------------------------------------------
  const SPE = 'Livrées spéciales';
  let cat = '', shown = FLEET;
  const num = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  const sizeOf = (p, t = p.type) => { const s = window.AIRCRAFT_TYPES[t] || window.AIRCRAFT_SIZES[t]; return s ? [s.len, s.span] : v?.p === p ? [v.box.max.z - v.box.min.z, v.box.max.x - v.box.min.x] : null; };
  const words = (q) => plain(q).split(/\s+/).filter(Boolean);
  function renderList() {
    const q = words($('hg-q').value);
    // Les livrées spéciales ont leur rubrique ; sinon elles n'apparaissent que dans une recherche
    const extra = cat === SPE || (!cat && q.length) ? SPECIALES_TOUTES.filter((s) => q.every((w) => plain(`${s.nom} ${s.immat} ${s.cie && airlineName(s.cie)} ${s.p.name} livree speciale`).includes(w))) : [];
    shown = [...FLEET.filter((p) => cat !== SPE && (!cat || p.cat === cat) && q.every((w) => plain(`${p.name} ${p.type} ${p.cat}`).includes(w))), ...extra];
    $('hg-cats').innerHTML = [['', 'Tous'], ...(SPECIALES_TOUTES.length ? [[SPE, SPE]] : []), ...FAMILLES.map(([c]) => [c, c])].map(([id, t]) => `<button type="button" data-cat="${esc(id)}" aria-pressed="${id === cat}">${esc(t)}</button>`).join('');
    let last = '';
    $('hg-items').innerHTML = shown.map((p) => {
      if (p.p) { // livrée spéciale
        const t = /^(STAR|ONE:|SKYTEAM)/.test(p.dessin) ? 'Alliances de compagnies' : p.cie ? SPE : 'Patrouilles acrobatiques', h = t === last ? '' : `<h3>${esc(t)}</h3>`; last = t;
        return `${h}<button class="hg-item" type="button" data-id="${p.p.id}" data-paint="${esc(p.id)}"><span class="ic">${SHAPES.svgOf(SHAPES.shapeOf({ t: p.type }))}</span><b>${esc(p.nom)}<small>${esc([p.cie && airlineName(p.cie), VERSIONS[p.type] || p.p.name].filter(Boolean).join(' · '))}</small></b></button>`;
      }
      const head = p.cat === last ? '' : `<h3>${esc(p.cat)}</h3>`, s = sizeOf(p); last = p.cat;
      return `${head}<button class="hg-item" type="button" data-id="${p.id}"><span class="ic">${SHAPES.svgOf(p.cat === 'Hélicoptères' && p.id !== 'v22' ? 'heli' : SHAPES.shapeOf({ t: p.type }))}</span><b>${esc(p.name)}</b>${s ? `<i>${num(s[0])} m</i>` : ''}</button>`;
    }).join('') || '<p class="hg-none">Aucun avion ne correspond.</p>';
    markList();
  }
  function markList() { for (const b of $('hg-items').querySelectorAll('.hg-item')) b.setAttribute('aria-current', b.dataset.id === plane?.id && (!b.dataset.paint || b.dataset.paint === paint)); }
  function fillCard() {
    const p = plane, state = paint.startsWith('e-'), T = !state && window.AIRCRAFT_TYPES[p.type], s = sizeOf(p, typeOf(p)), heli = p.cat === 'Hélicoptères' && p.id !== 'v22';
    $('hg-name').textContent = stateOf(p, paint)[4] || p.name; $('hg-sub').textContent = paintName(p, paint) || '\u00a0';
    const F = [];
    if (s) F.push(['Longueur', `${num(s[0])} m`], [heli ? 'Rotor' : 'Envergure', `${num(s[1])} m`]);
    if (T) F.push(['Places', T.seats], ['Autonomie', `${T.range.toLocaleString('fr-FR')} km`], ['En service', T.since]);
    $('hg-facts').innerHTML = F.map(([k, t]) => `<div><dt>${k}</dt><dd>${esc(t)}</dd></div>`).join('');
    fillActs();
    document.title = `${p.name} — Hangar 3D`;
  }
  function fillActs() {
    const s = v?.p === plane ? v.seats : null, set = (id, ok, why) => { $(id).disabled = !ok; $(id).title = ok ? '' : why; };
    set('hg-cockpit', s, 'Cet avion n\'a pas de cockpit : il est piloté depuis le sol'); set('hg-hublot', s?.hublot, s?.why || 'Cet avion n\'a pas de hublots pour des passagers'); set('hg-engines', !SANS_MOTEUR[plane.id] && (v?.p !== plane || v.spinning.length || v.lights.length), SANS_MOTEUR[plane.id] || 'Cet avion n\'a pas de moteur');
    set('hg-paint', paintsOf(plane).reduce((n, [, L]) => n + L.length, 0) !== 1, 'Cet avion n\'a qu\'une seule peinture');
    $('hg-cockpit').setAttribute('aria-pressed', look.mode === 'cockpit'); $('hg-hublot').setAttribute('aria-pressed', look.mode === 'hublot'); $('hg-engines').setAttribute('aria-pressed', engines);
  }
  // Cocarde du pays, dessinée par livrees.js comme sur l'avion
  const roundels = {};
  function roundel(c) {
    roundels[c] ||= canvas(68, 60, (x) => { x.setTransform(1, 0, 0, -1, 34, 30); LIVREES.cocarde(x, c, 0, 0, c === 'US' ? 15 : 25); }).toDataURL();
    return `<img alt="" src="${roundels[c]}">`;
  }
  function renderPaints() {
    if ($('hg-paints').hidden) return;
    const q = words($('hg-pq').value), groups = paintsOf(plane), many = groups.reduce((s, [, L]) => s + L.length, 0) > 14;
    $('hg-pq').hidden = !many; $('hg-ptitle').hidden = many;
    $('hg-note').textContent = specialOf(plane, paint) ? 'De vrais avions, reconnus à leur immatriculation. Les motifs sont redessinés d\'après des photos, en simplifié. Une compagnie peut repeindre son avion à tout moment.'
      : plane.kinds.includes('c') ? 'Chaque peinture va sur chaque avion, pour le plaisir : certaines associations n\'existent pas en vrai.'
      : plane.kinds === 'm' ? 'Pays qui utilisent cet avion, ou qui l\'ont utilisé.' : 'Couleurs imaginées pour le site : les vrais avions privés sont tous différents.';
    $('hg-pitems').innerHTML = groups.map(([t, L]) => {
      const K = L.filter((o) => q.every((w) => plain(`${o.name} ${o.id}`).includes(w)));
      return K.length ? `<h3>${esc(t)}</h3>` + K.map((o) => {
        const pic = o.dots ? `<span class="lg dots">${o.dots.map((c) => `<s style="background:${c}"></s>`).join('')}</span>` : o.roundel ? `<span class="lg dots">${roundel(o.roundel)}</span>` : o.iata ? `<span class="lg"><img loading="lazy" alt="" src="https://pics.avs.io/200/60/${encodeURIComponent(o.iata)}.png"></span>` : '';
        return `<button class="hg-item" type="button" data-paint="${esc(o.id)}" aria-current="${o.id === paint}">${pic}<b>${esc(o.name)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</b></button>`;
      }).join('') : '';
    }).join('') || '<p class="hg-none">Aucune compagnie ne correspond.</p>';
    for (const im of $('hg-pitems').querySelectorAll('img')) im.addEventListener('error', () => im.parentNode.remove());
  }
  function openPaints(on) {
    if ($('hg-paints').hidden === !on) return;
    $('hg-paints').hidden = !on; $('hg-paint').setAttribute('aria-expanded', on);
    if (on) { $('hg-pq').value = ''; renderPaints(); $('hg-pitems').querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' }); }
    measure();
  }
  function openList(on) { $('hg-list').classList.toggle('on', on); $('hg-open').setAttribute('aria-expanded', on); if (on) document.querySelector('.hg-item[aria-current="true"]')?.scrollIntoView({ block: 'center' }); }
  // L'adresse garde l'avion et la peinture : on peut envoyer le lien
  function address() { history.replaceState(null, '', `?avion=${plane.id}${paint === plane.paint ? '' : `&peinture=${encodeURIComponent(paint)}`}`); }

  function buttons() {
    $('hg-q').addEventListener('input', renderList);
    $('hg-cats').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { cat = b.dataset.cat; renderList(); $('hg-items').scrollTop = 0; } });
    $('hg-items').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { openList(false); show(FLEET.find((p) => p.id === b.dataset.id), b.dataset.paint); } });
    $('hg-pitems').addEventListener('click', (e) => { const b = e.target.closest('[data-paint]'); if (b) show(plane, b.dataset.paint); });
    $('hg-pq').addEventListener('input', renderPaints);
    $('hg-paint').addEventListener('click', () => openPaints($('hg-paints').hidden)); $('hg-pshut').addEventListener('click', () => openPaints(false));
    $('hg-open').addEventListener('click', () => openList(true)); $('hg-shut').addEventListener('click', () => openList(false));
    $('hg-prev').addEventListener('click', () => step(-1)); $('hg-next').addEventListener('click', () => step(1));
    $('hg-cockpit').addEventListener('click', () => (look.mode === 'cockpit' ? leave() : sit('cockpit'))); $('hg-hublot').addEventListener('click', () => (look.mode === 'hublot' ? leave() : sit('hublot')));
    $('hg-engines').addEventListener('click', () => { engines = !engines; fillActs(); wake(); });
    $('hg-out').addEventListener('click', () => leave()); $('hg-center').addEventListener('click', home);
  }

  // ---------------------------------------------------------------------
  // Démarrage
  // ---------------------------------------------------------------------
  const ask = new URLSearchParams(location.search);
  plane = FLEET.find((p) => p.id === ask.get('avion')) || FLEET.find((p) => p.id === 'a350');
  paint = plane.paint;
  renderList(); fillCard(); buttons(); hands(); say('Ouverture du hangar…');
  document.querySelector('.hg-item[aria-current="true"]')?.scrollIntoView({ block: 'center' });
  start().then(() => show(plane, ask.get('peinture') || plane.paint)).catch((e) => {
    console.warn('Hangar impossible :', e);
    say('Le hangar n\'a pas pu s\'ouvrir : ce navigateur n\'affiche pas la 3D, ou la connexion a coupé. Recharge la page pour réessayer.');
  });
  window.HANGAR = { FLEET, show, etat: () => ({ v, cam, look, hall, renderer, camera, scene, plane, paint }) }; // pour les essais
})();
