// =====================================================================
//  Livrées spéciales : de vrais avions décorés, reconnus par leur immatriculation.
//
//  Le suivi en 3D les peint tout seul ; le hangar les propose dans sa liste.
//  Les motifs sont redessinés à la main, en simplifié, d'après des photos récentes.
//  Une compagnie peut repeindre un avion du jour au lendemain : il suffit alors
//  d'enlever sa ligne dans LISTE pour qu'il retrouve sa peinture normale.
//
//  Chargé avec livrees.js, qui prête ses outils de dessin (voir « Pinceau » là-bas).
// =====================================================================
window.SPECIALES = (() => {
  // immatriculation | dessin | compagnie | modèle du hangar | type exact | nom
  const LISTE = `
    D-ABPU | LH100 | DLH | b789 | B789 | 100 ans de Lufthansa
    D-ABYN | LH100 | DLH | b748 | B748 | 100 ans de Lufthansa
    D-AIMH | LH100 | DLH | jumbo4 | A388 | 100 ans de Lufthansa
    D-AIXL | LH100 | DLH | a350 | A359 | 100 ans de Lufthansa
    D-AING | LH100 | DLH | a20n | A20N | 100 ans de Lufthansa
    D-ABYT | LHRETRO | DLH | b748 | B748 | Lufthansa rétro
    D-AICH | CONDOR | CFG | narrow | A320 | Condor rétro
    N735AT | FLAGSHIP | AAL | b777 | B77W | American « Flagship »
    N840NN | AA100 | AAL | b738 | B738 | 100 ans d'American
    N905NN | ASTROJET | AAL | b738 | B738 | American « Astrojet »
    N915NN | TWA | AAL | b738 | B738 | TWA rétro
    N916NN | RENO | AAL | b738 | B738 | Reno Air rétro
    N917NN | AIRCAL | AAL | b738 | B738 | AirCal rétro
    N578UW | USAIR | AAL | a321 | A321 | US Airways rétro
    N579UW | ALLEGHENY | AAL | a321 | A321 | Allegheny rétro
    N580UW | AWE | AAL | a321 | A321 | America West rétro
    N581UW | PIEDMONT | AAL | a321 | A321 | Piedmont rétro
    N582UW | PSA | AAL | a321 | A321 | PSA rétro
    N91007 | UA250 | UAL | b78x | B78X | 250 ans des États-Unis
    N78285 | UA250 | UAL | b738 | B738 | 250 ans des États-Unis
    N75435 | CONTINENTAL | UAL | b739 | B739 | Continental rétro
    N845MH | ROSE | DAL | b763 | B764 | Ruban rose de Delta
    B-LRJ | LAITUE | CPA | a350 | A359 | 80 ans de Cathay Pacific
    LN-RKR | SAS80 | SAS | wide | A333 | 80 ans de SAS
    OY-KBO | SASRETRO | SAS | a319 | A319 | SAS rétro
    PH-BVA | ORANGE | KLM | b777 | B77W | KLM « Orange Pride »
    PH-BKA | KLM100 | KLM | b78x | B78X | 100 ans de KLM
    JA381A | TORTUEB | ANA | jumbo4 | A388 | Tortue bleue d'ANA
    JA382A | TORTUEV | ANA | jumbo4 | A388 | Tortue verte d'ANA
    JA383A | TORTUEO | ANA | jumbo4 | A388 | Tortue orange d'ANA
    ZK-NZE | FOUGERE | ANZ | b789 | B789 | Air New Zealand tout en noir
    ZK-OKQ | FOUGERE | ANZ | b777 | B77W | Air New Zealand tout en noir
    N955WN | ARIZONA | SWA | b737 | B737 | Southwest « Arizona One »
    N230WN | COLORADO | SWA | b737 | B737 | Southwest « Colorado One »
    N214WN | MARYLAND | SWA | b737 | B737 | Southwest « Maryland One »
    N8620H | TENNESSEE | SWA | b738 | B738 | Southwest « Tennessee One »
    N500WR | FREEDOM | SWA | b738 | B738 | Southwest « Freedom One »
    N711HK | DESERT | SWA | b737 | B737 | Southwest rétro
    N265AK | HONNEUR | ASA | b739 | B739 | Alaska : hommage aux militaires
    N763JB | JBRETRO | JBU | narrow | A320 | JetBlue rétro
    N615JB | POMPIERS | JBU | narrow | A320 | Pompiers de New York
    N531JL | POLICE | JBU | narrow | A320 | Police de New York
    N775JB | RUBAN | JBU | narrow | A320 | JetBlue : anciens combattants
    C-GNBN | TCA | ACA | a220 | BCS3 | Trans-Canada Air Lines rétro
    TF-FIR | GLACIER | ICE | b752 | B752 | Glacier Vatnajökull
    TF-FIU | AURORE | ICE | b752 | B752 | Aurore boréale
    OE-LBO | AUTRICHE | AUA | narrow | A320 | Austrian rétro
    G-EUPJ | BEA | BAW | a319 | A319 | BEA rétro
    CS-TOV | TAPRETRO | TAP | wide | A333 | TAP rétro
    SP-LSC | POLOGNE | LOT | b789 | B789 | Indépendance de la Pologne
    SP-LVD | POLOGNE | LOT | b38m | B38M | Indépendance de la Pologne
    TC-JNC | TURQUIE | THY | a332 | A332 | Turkish Airlines rétro
    4X-EDF | ELAL | ELY | b789 | B789 | El Al rétro
    A9C-FG | GOLFE | GFA | b789 | B789 | Gulf Air rétro
    A6-BLV | GRANDPRIX | ETD | b789 | B789 | Grand Prix d'Abou Dabi
    PK-GIK | GARUDA | GIA | b777 | B77W | Garuda rétro
    VH-XZP | QANTAS | QFA | b738 | B738 | Qantas rétro
    B-18918 | CARBONE | CAL | a350 | A359 | China Airlines et Airbus
    PR-AYV | BRESIL | AZU | e190 | E195 | Drapeau du Brésil
    F-GTAE | SKYTEAM | AFR | a321 | A321 | SkyTeam
    PH-EZX | SKYTEAM | KLM | e190 | E190 | SkyTeam
    PH-BXO | SKYTEAM | KLM | b739 | B739 | SkyTeam
    VN-A327 | SKYTEAM | HVN | a321 | A321 | SkyTeam
    YR-BGF | SKYTEAM | ROT | b737 | B737 | SkyTeam
    HL7783 | SKYTEAM | KAL | b777 | B77W | SkyTeam
    B-5908 | SKYTEAM | CES | a332 | A332 | SkyTeam
    HZ-ASF | SKYTEAM | SVA | narrow | A320 | SkyTeam
    D-AIUA | STAR | DLH | narrow | A320 | Star Alliance
    D-AIGN | STAR | DLH | quad4 | A343 | Star Alliance
    HB-IJM | STAR | SWR | narrow | A320 | Star Alliance
    OO-SNC | STAR | BEL | narrow | A320 | Star Alliance
    CS-TOH | STAR | TAP | a332 | A332 | Star Alliance
    TC-JRB | STAR | THY | a321 | A321 | Star Alliance
    TC-LNB | STAR | THY | a332 | A332 | Star Alliance
    SX-DVQ | STAR | AEE | narrow | A320 | Star Alliance
    N26210 | STAR | UAL | b738 | B738 | Star Alliance
    N76516 | STAR | UAL | b738 | B738 | Star Alliance
    N653UA | STAR | UAL | b763 | B763 | Star Alliance
    N77022 | STAR | UAL | b772 | B772 | Star Alliance
    C-GHLM | STAR | ACA | wide | A333 | Star Alliance
    N454AV | STAR | AVA | narrow | A320 | Star Alliance
    JA614A | STAR | ANA | b763 | B763 | Star Alliance
    JA872A | STAR | ANA | b789 | B789 | Star Alliance
    B-16701 | STAR | EVA | b777 | B77W | Star Alliance
    ET-ATG | STAR | ETH | b788 | B788 | Star Alliance
    9V-SWI | STARBLANC | SIA | b777 | B77W | Star Alliance
    ZK-OYB | STARNOIR | ANZ | a21n | A21N | Star Alliance, version noire
    A7-BAA | ONE:QTR | QTR | b777 | B77W | oneworld
    A7-BAB | ONE:QTR | QTR | b777 | B77W | oneworld
    OH-LWB | ONE:FIN | FIN | a350 | A359 | oneworld
    OH-LKN | ONE:FIN | FIN | e190 | E190 | oneworld
    EC-NFZ | ONE:IBE | IBE | a20n | A20N | oneworld
    N791AN | ONE:AAL | AAL | b772 | B772 | oneworld
    N796AN | ONE:AAL | AAL | b772 | B772 | oneworld
    N919NN | ONE:AAL | AAL | b738 | B738 | oneworld
    N487AS | ONE:ASA | ASA | b739 | B739 | oneworld
    VH-EBV | ONE:QFA | QFA | a332 | A332 | oneworld
    JA732J | ONE:JAL | JAL | b777 | B77W | oneworld
    B-KQI | ONE:CPA | CPA | b777 | B77W | oneworld
    4R-ALH | ONE:ALK | ALK | a332 | A332 | oneworld
    F-TERR | PATROUILLE | | alphajet | AJET | Patrouille de France
    XX242 | ARROWS | | jetecole | HAWK | Red Arrows
    165667 | ANGELS | | fighter2 | F18S | Blue Angels
    92-3898 | THUNDER | | fighter | F16 | Thunderbirds`;
  const regs = new Map(LISTE.trim().split('\n').map((l) => {
    const [immat, dessin, cie, modele, type, nom] = l.split('|').map((t) => t.trim());
    return [immat, { immat, dessin, cie, modele, type, nom: nom.replace('« ', '«\u00a0').replace(' »', '\u00a0»') }]; // guillemets jamais seuls en bout de ligne
  }));
  // Patrouilles acrobatiques : tous leurs avions portent la même peinture.
  // Les Hawk britanniques immatriculés XX… ne volent plus que chez les Red Arrows.
  const EQUIPES = [[/^F-?(TER|UHR)[A-Z]$/, 'F-TERR', /^AJET$/], [/^XX\d{3}$/, 'XX242', /^HAWK$/]];
  const INDICATIFS = [[/^REDARR/, 'XX242', /^HAWK$/], [/^(TBIRD|THNDRBRD)\d*$/, '92-3898', /^F16/], [/^(BLUANG|BLUEANG)/, '165667', /^F(18|A18)/]];
  // Livrée spéciale d'un avion, ou null. L'indicatif et le type servent seulement aux patrouilles.
  function trouve(immat, indicatif, type) {
    const r = String(immat || '').toUpperCase().trim();
    if (regs.has(r)) return regs.get(r);
    const e = EQUIPES.find(([q, , t]) => q.test(r) && t.test(type || '')) || INDICATIFS.find(([q, , t]) => q.test(String(indicatif || '').trim()) && t.test(type || ''));
    return e ? { ...regs.get(e[1]), immat: r } : null;
  }

  // -------------------------------------------------------------------
  // Dessins. Mêmes repères que dans livrees.js : d.fus [f, h], d.der et d.haut [u, v].
  // -------------------------------------------------------------------
  function dessins({ W, LIV, mot, titre, queue, vague, bande, etoile, feuille, kangourou }) {
    const LOIN = 1.6, SERIF = 'Georgia, "Times New Roman", serif', NOIR = '#17181a', SCRIPT = '"Snell Roundhand", "Segoe Script", "Brush Script MT", cursive';
    const fuselage = (d) => d.zone === 'fuselage';
    // Hauteur h (repère de d.fus) d'un point situé à k rayons au-dessus de la ligne des hublots
    const hub = (d, k) => { const y = (d.G.hub.length ? d.G.yh : 0) + k * d.G.R; return y >= 0 ? y / d.G.H : -y / d.G.B; };
    // Filet couché le long des hublots, entre a et b (en rayons), de f0 à f1
    const filet = (d, c, a, b, f0 = -0.1, f1 = LOIN) => d.fus(c, [[f0, hub(d, a)], [f1, hub(d, a)], [f1, hub(d, b)], [f0, hub(d, b)]]);
    // Image posée sur le fuselage : centre f, hauteur k (en rayons, depuis les hublots), taille t (en rayons)
    const pose = (d, im, f, k, t, angle, sens) => {
      if (!im || !fuselage(d)) return;
      const h = t * d.G.R; d.pose(im, f * d.G.L, (d.G.hub.length ? d.G.yh : 0) + k * d.G.R, (h * im.width) / im.height, h, sens, angle);
    };
    // Chiffre ou texte rangé dans la bande libre au-dessus des hublots, centré en f, de taille t (en rayons) au plus
    const auDessus = (d, im, f, t) => {
      if (!im || !fuselage(d)) return;
      const { G } = d, y0 = (G.hub.length ? G.yh + G.dh : G.R * 0.1) + 0.06, y1 = G.y2 && G.hub.some((r) => r[2] > G.y2 && r[1] > (f - 0.06) * G.L) ? G.y2 : G.H * 0.88;
      const h = Math.min(t * G.R, y1 - y0); d.pose(im, f * G.L, (y0 + y1) / 2, (h * im.width) / im.height, h);
    };
    // Nom au-dessus (ou sur toute la hauteur) du fuselage, entre de et a : même règle que les autres livrées
    const nom = (d, im, o) => titre(d, im, o);
    // Ruban : trait épais qui passe par des points du fuselage ou de la dérive (courbe de Bézier)
    const ruban = (d, M, c, e, [p0, ...S], bout = 'round') => {
      const { x } = d; x.strokeStyle = c; x.lineWidth = e; x.lineCap = bout; x.lineJoin = 'round'; x.beginPath(); x.moveTo(...M(p0));
      for (let i = 0; i + 2 < S.length; i += 3) x.bezierCurveTo(...M(S[i]), ...M(S[i + 1]), ...M(S[i + 2]));
      x.stroke();
    };
    const hd = (d) => d.G.yt - d.G.yb; // hauteur de la dérive
    const texteDer = (d, im, u, v, h, angle) => { if (d.zone === 'derive') d.emb(im, u, v, h, 'lu', angle); };
    const suisse = { gras: 700, police: '"Helvetica Neue", Helvetica, Arial, sans-serif' };
    const american = (d, a = 0.34) => nom(d, d.logo(0, 0.475, '#36495a') || mot('American', '#36495a'), { pos: 'haut', k: 0.8, a });

    // Image dessinée à la main, à poser comme un logo (y vers le bas)
    const image = (w, h, f) => { const im = Object.assign(document.createElement('canvas'), { width: w, height: h }); f(im.getContext('2d')); return im; };
    const trait = (x, c, e, ...chemins) => { x.strokeStyle = c; x.lineWidth = e; x.lineCap = x.lineJoin = 'round'; for (const p of chemins) x.stroke(new Path2D(p)); };

    const D = {};
    // --- Lufthansa ---
    D.LH100 = { // fuselage bleu nuit, traversé par les ailes blanches de la grue
      moteur: W, ailette: W, stab: '#05164d', imm: W, base: '#05164d',
      p(d) {
        const B = '#05164d'; d.fond(B); d.derive(B);
        d.fus(W, [[0.13, 0.62], [0.2, 0.8], [0.3, 0.74], [0.37, 0.6], [0.44, 0.72], [0.52, 1.1], [0.55, 2], [0.71, 2], [0.7, 0.9], [0.675, 0.1], [0.63, -0.8], [0.6, -2], [0.39, -2], [0.355, -0.8], [0.3, -0.1], [0.22, 0.4]], 0.09);
        d.emb(d.logo(0, 0.175, W), 0.52, 0.5, 0.52);
        pose(d, d.logo(0.28, 1, W) || mot('Lufthansa', W), 0.155, -0.52, 0.2);
        if (d.cote === 'g') auDessus(d, mot('100', '#e8ecf3', { gras: 700 }), 0.75, 0.86);
        else { auDessus(d, mot('1926', '#e8ecf3', { gras: 700 }), 0.755, 0.6); auDessus(d, mot('2026', '#b4bccb', { gras: 700 }), 0.645, 0.6); }
      },
    };
    D.LHRETRO = { // peinture des années 1960
      moteur: '#c3c8cd', ailette: W, imm: '#0b1d4a', base: W,
      p(d) {
        const B = '#152a63'; d.fond(W); d.ventre('#c3c8cd', -0.3); filet(d, B, -0.2, 0.2);
        d.fus('#15181c', [[-0.1, 2], [0.012, 2], [0.012, -2], [-0.1, -2]]);
        d.derive(B); d.disque('#f9b000', [0.52, 0.5], 0.27); d.emb(d.logo(0, 0.175, B), 0.52, 0.5, 0.5);
        nom(d, d.logo(0.28, 1, B), { pos: 'haut', k: 0.7, a: 0.32 });
      },
    };
    D.CONDOR = {
      moteur: '#c9ced3', ailette: W, imm: '#1b5fa8', base: W,
      p(d) {
        const B = '#1c74b8'; d.fond(W); d.ventre('#c9ced3', -0.25);
        filet(d, B, -0.22, 0.2); filet(d, W, -0.12, -0.06); filet(d, B, 0.27, 0.31);
        d.fus('#15181c', [[-0.1, 2], [0.03, 2], [0.03, -2], [-0.1, -2]]);
        for (const v of [0.12, 0.2, 0.74, 0.82]) d.haut(B, [[-0.6, v], [1.6, v], [1.6, v + 0.035], [-0.6, v + 0.035]]);
        d.haut(B, [[0.16, 0.62], [0.46, 0.34], [0.86, 0.66], [0.62, 0.62], [0.48, 0.48], [0.36, 0.62]]);
        nom(d, mot('Condor · FLUGDIENST', '#1b4f8f', { police: SERIF, ital: true, gras: 700, esp: 0.03 }), { pos: 'haut', k: 0.62, de: 0.24, a: 0.58 });
      },
    };
    // --- American et ses anciennes compagnies ---
    const metal = ['#eceff1', '#c2c8cd', [0, 1], [0, -1]];
    D.FLAGSHIP = {
      moteur: '#d9dde0', ailette: '#e8542a', stab: '#e8542a', imm: '#36495a', base: '#dfe3e6',
      p(d) {
        const O = '#e8542a'; d.fond(metal); d.derive('#f1f3f4');
        // Éclair orange sous les hublots, cassé derrière le nom
        const l = [[-0.1, -0.34], [0.32, -0.34], [0.36, -0.12], [0.98, -0.12], [1.1, 0.05]];
        d.fus(O, [...l, ...[...l].reverse().map(([f, h]) => [f - 0.005, h - 0.1])]); d.fus('#24324a', [...l.map(([f, h]) => [f, h - 0.12]), ...[...l].reverse().map(([f, h]) => [f - 0.005, h - 0.15])]);
        d.para(O, -0.5, 0.13, 0, 1.3); d.haut(O, [[0.76, -0.1], [0.7, 1.2], [1.6, 1.2], [1.6, -0.1]]);
        texteDer(d, mot(d.immat || 'N735AT', '#24324a', { gras: 700 }), 0.42, 0.84, 0.05);
        nom(d, mot('Flagship', '#24324a', { ital: true, gras: 800, esp: 0.06 }), { pos: 'haut', k: 0.95, de: 0.32, a: 0.62 });
        const { G } = d;
        if (fuselage(d)) { const c = [G.L * 0.82, G.yh - G.R * 0.05], r = G.R * 0.62; d.rond('#24324a', c, r); d.rond('#f1f3f4', c, r * 0.86); d.rond('#24324a', c, r * 0.8); }
        pose(d, d.logo(0.42, 0.475) || mot('AA', W), 0.82, -0.05, 0.62);
        pose(d, mot('AMERICAN AIRLINES', '#24324a', { gras: 700, esp: 0.06 }), 0.17, 0.5, 0.17);
      },
    };
    D.AA100 = {
      moteur: '#c3c9cf', ailette: '#c3c9cf', imm: '#36495a', base: '#c3c9cf',
      p(d) {
        LIV.AAL.p(d);
        if (fuselage(d)) { const { x, G } = d; x.strokeStyle = 'rgba(255,255,255,.75)'; for (const [f, r] of [[0.7, 0.9], [0.76, 0.9], [0.82, 0.9]]) { x.lineWidth = G.R * 0.15; x.beginPath(); x.ellipse(f * G.L, G.yh * 0.4, G.R * r * 1.25, G.R * r * 0.62, 0.35, 0, 7); x.stroke(); } }
        // « 100 » : un trait gris, puis deux ronds faits d'une moitié bleue et d'une moitié rouge
        const { G, x } = d; if (!fuselage(d)) return;
        const s = (n) => (d.cote === 'g' ? 0.145 + n : 0.265 - n) * G.L, y = G.yh + G.R * 0.05, r = G.R * 0.36, m = d.cote === 'g' ? 1 : -1;
        x.fillStyle = '#8d979f'; x.beginPath(); x.moveTo(s(0) - m * r * 0.5, y + r * 0.55); x.lineTo(s(0) + m * r * 0.05, y + r * 1.18); x.lineTo(s(0) + m * r * 0.4, y + r * 1.18); x.lineTo(s(0) + m * r * 0.4, y - r * 1.18); x.lineTo(s(0) - m * r * 0.02, y - r * 1.18); x.lineTo(s(0) - m * r * 0.02, y + r * 0.6); x.fill();
        [[0.045, '#8d979f', '#0f2c5f'], [0.045 + (r * 2.1) / G.L, '#c8102e', '#8d979f']].forEach(([n, a, b]) => {
          x.lineWidth = r * 0.42; x.strokeStyle = a; x.beginPath(); x.ellipse(s(n), y, r * 0.84, r * 0.97, 0, Math.PI * 0.2, Math.PI * 1.2); x.stroke(); x.strokeStyle = b; x.beginPath(); x.ellipse(s(n), y, r * 0.84, r * 0.97, 0, Math.PI * 1.2, Math.PI * 2.2); x.stroke();
        });
        nom(d, d.logo(0, 0.475, '#36495a') || mot('American', '#36495a'), { pos: 'plein', k: 0.7, de: 0.29, a: 0.5, dy: 0.1 });
      },
    };
    D.ASTROJET = {
      moteur: '#c6cbd0', ailette: '#c6cbd0', imm: '#36495a', base: '#c6cbd0',
      p(d) {
        const O = '#e2512b'; d.fond(['#d9dde0', '#aeb5bb', [0, 1], [0, -1]]); d.derive('#f1f3f4');
        const l = [[0.02, 0.3], [0.17, 0.3], [0.2, 0.02], [0.96, 0.02], [1.05, 0.1]];
        d.fus(O, [...l, ...[...l].reverse().map(([f, h]) => [f - 0.008, h - 0.13])]); d.fus(W, [...l.map(([f, h]) => [f - 0.008, h - 0.14]), ...[...l].reverse().map(([f, h]) => [f - 0.012, h - 0.18])]);
        d.disque(O, [0.52, 0.52], 0.235); d.disque('#f1f3f4', [0.52, 0.52], 0.195); texteDer(d, mot('AA', '#24324a', { gras: 800 }), 0.52, 0.52, 0.17);
        pose(d, mot('ASTROJET', '#24324a', { ital: true, gras: 800, esp: 0.04 }), 0.88, 0.32, 0.24); pose(d, mot('ASTROJET', '#24324a', { ital: true, gras: 800, esp: 0.04 }), 0.085, 0.02, 0.17);
        american(d);
      },
    };
    D.TWA = {
      moteur: W, ailette: W, imm: '#36495a', base: W,
      p(d) {
        const R = '#c8202f'; d.fond(W);
        // Deux filets rouges partis du nez, qui s'élargissent vers la queue
        d.fus(R, [[-0.1, 0.02], [0.1, 0], [1.1, 0.14], [1.1, -0.22], [0.1, -0.14], [-0.1, -0.12]]); d.fus(R, [[-0.1, -0.2], [0.1, -0.22], [1.1, -0.34], [1.1, -1.2], [0.6, -0.72], [0.1, -0.36], [-0.1, -0.34]]);
        d.derive(W); d.haut(R, [[-0.6, 0.3], [1.6, 0.3], [1.6, 0.78], [-0.6, 0.78]]); texteDer(d, mot('TWA', W, { gras: 900, ital: true }), 0.54, 0.54, 0.24);
        american(d);
      },
    };
    D.RENO = {
      moteur: '#dfe3e6', ailette: W, imm: W, base: W,
      p(d) {
        const V = '#0f7a6c'; d.fond(W); d.ventre('#d5dadd', -0.4);
        d.fus(V, [[-0.1, -0.2], [0.5, -0.24], [0.72, -0.1], [0.8, 0.2], [0.85, 1.4], [LOIN, 1.4], [LOIN, -2], [0.8, -2], [0.7, -0.7], [0.5, -0.4], [-0.1, -0.3]]);
        d.derive(W); d.haut(V, [[-0.7, -0.3], [-0.7, 0.5], [0.0, 0.52], [0.12, 0.6], [0.24, 0.5], [0.38, 0.62], [0.5, 0.52], [0.62, 0.63], [0.76, 0.5], [0.9, 0.6], [1.6, 0.48], [1.6, -0.3]]);
        american(d);
      },
    };
    D.AIRCAL = {
      moteur: W, ailette: W, imm: '#4a2a63', base: W,
      p(d) {
        const C = ['#f3b02c', '#ee7a2b', '#d12a6a', '#7c2a7a', '#4a2a63']; d.fond(W); d.ventre('#cfd4d8', -0.42);
        C.forEach((c, i) => { const y = 0.2 - i * 0.12; d.fus(c, [[-0.1, hub(d, y)], [0.76, hub(d, y)], [0.9, hub(d, y + 0.45)], [1.1, hub(d, y + 1.5)], [1.1, hub(d, y + 1.32)], [0.92, hub(d, y + 0.3)], [0.78, hub(d, y - 0.125)], [-0.1, hub(d, y - 0.125)]]); });
        d.derive(W); C.forEach((c, i) => d.haut(c, [[-0.7, 0.18 - i * 0.1], [1.6, 0.6 - i * 0.1], [1.6, 0.49 - i * 0.1], [-0.7, 0.07 - i * 0.1]]));
        texteDer(d, mot('AirCal', '#4a2a63', { gras: 900, ital: true }), 0.55, 0.68, 0.17, -0.28); american(d);
      },
    };
    D.USAIR = {
      moteur: '#1b2a4a', ailette: '#c8202f', imm: W, base: W,
      p(d) {
        const B = '#1b2a4a'; d.fond(W); d.fus(B, [[-0.1, -0.5], [0.12, -0.4], [0.6, -0.36], [0.9, -0.16], [1.1, 0.02], [1.1, -2], [-0.1, -2]]); bande(d, '#c8202f', [[-0.1, -0.42], [0.12, -0.32], [0.6, -0.28], [0.9, -0.08], [1.1, 0.1]], 0.05);
        d.derive(B); d.haut('#c8202f', [[-0.6, 0.9], [1.6, 0.9], [1.6, 1.3], [-0.6, 1.3]]);
        for (let i = 0; i < 6; i++) d.haut('#b9c3d3', [[0.3 + (i < 3 ? 0.22 : 0), 0.66 - i * 0.065], [0.86, 0.68 - i * 0.065], [0.86, 0.645 - i * 0.065], [0.3 + (i < 3 ? 0.22 : 0), 0.625 - i * 0.065]]);
        d.haut('#b9c3d3', [[0.26, 0.68], [0.48, 0.68], [0.48, 0.49], [0.26, 0.49]]); american(d);
      },
    };
    D.ALLEGHENY = {
      moteur: '#cfd4d8', ailette: W, imm: '#1b2a4a', base: W,
      p(d) {
        const B = '#1d3565', R = '#d0202e'; d.fond(W); d.ventre('#cfd4d8', -0.35); filet(d, B, -0.26, 0.22, -0.1, 0.8); d.fus(B, [[0.795, hub(d, 0.22)], [1.1, hub(d, -0.05)], [1.1, -2], [0.86, -2], [0.795, hub(d, -0.26)]]);
        d.derive(W); d.haut(R, [[0.06, 0.32], [0.6, 0.4], [0.98, 0.52], [0.62, 0.5], [0.34, 0.45]]); d.haut(R, [[0.2, 0.5], [0.62, 0.53], [0.9, 0.62], [0.6, 0.6]]); texteDer(d, mot('ALLEGHENY', R, { gras: 900, ital: true }), 0.55, 0.24, 0.08);
        american(d);
      },
    };
    D.AWE = {
      moteur: '#17464f', ailette: '#c8402f', imm: '#17464f', base: W,
      p(d) {
        const T = '#17464f'; d.fond('#eef1f2'); d.ventre(T, -0.4, ['#c8402f', 0.05]); d.fus(T, [[0.86, -2], [0.94, 0.2], [1, 1.4], [LOIN, 1.4], [LOIN, -2]]); d.derive(['#17464f', '#2d7f86', [0, 0], [0.8, 1]]);
        if (d.zone === 'derive') { const [s, y] = d.G.F([0.54, 0.52]), r = hd(d) * 0.25, { x } = d; x.strokeStyle = '#d8402c'; x.lineWidth = r * 0.34; x.lineJoin = 'miter'; x.beginPath(); [[-1, 0.8], [-0.5, -0.8], [0, 0.45], [0.5, -0.8], [1, 0.8]].forEach(([a, b], i) => (i ? x.lineTo(s + a * r, y + b * r) : x.moveTo(s + a * r, y + b * r))); x.stroke(); x.lineWidth = r * 0.16; x.beginPath(); x.arc(s, y, r * 1.12, 0.5, 2.64); x.stroke(); }
        american(d);
      },
    };
    D.PIEDMONT = {
      moteur: '#cfd4d8', ailette: W, imm: '#1f6fc0', base: W,
      p(d) {
        const B = '#2277c9', C = '#5fb0ea'; d.fond(W); d.ventre('#cfd4d8', -0.4); filet(d, B, -0.24, 0.2); filet(d, C, 0.26, 0.34); filet(d, C, -0.38, -0.3);
        d.derive(W); d.haut(B, [[0.3, 0.5], [0.52, 0.84], [0.56, 0.62], [0.86, 0.6], [0.6, 0.52], [0.52, 0.44], [0.47, 0.52]]); d.haut(C, [[0.36, 0.5], [0.5, 0.72], [0.5, 0.56]]);
        texteDer(d, mot('PIEDMONT', B, { gras: 900 }), 0.57, 0.34, 0.07); d.haut(B, [[-0.6, 0.14], [1.6, 0.14], [1.6, 0.2], [-0.6, 0.2]]); american(d);
      },
    };
    D.PSA = {
      moteur: W, ailette: W, imm: W, base: W,
      p(d) {
        const C = ['#f59a2c', '#e8542a', '#b5302a']; d.fond(W);
        C.forEach((c, i) => { const y = 0.24 - i * 0.2; d.fus(c, [[-0.1, hub(d, y)], [0.74, hub(d, y)], [0.88, hub(d, y - 0.12)], [1.1, hub(d, y - 0.1)], [1.1, hub(d, y - 0.5)], [0.86, hub(d, y - 0.42)], [0.74, hub(d, y - 0.21)], [-0.1, hub(d, y - 0.21)]]); });
        d.derive(W); C.forEach((c, i) => d.haut(c, [[-0.5 + i * 0.2, -0.3], [0.05 + i * 0.13, 0.45], [0.2 + i * 0.1, 0.96 - i * 0.05], [1.6, 0.98 - i * 0.06], [1.6, 0.9 - i * 0.06], [0.36 + i * 0.1, 0.88 - i * 0.05], [0.2 + i * 0.13, 0.42], [-0.3 + i * 0.2, -0.3]]));
        texteDer(d, mot('PSA', '#b5302a', { gras: 900, ital: true }), 0.7, 0.4, 0.13); american(d);
        // Le célèbre sourire, sous le nez
        if (fuselage(d)) { const { x, G } = d; x.strokeStyle = '#15181c'; x.lineWidth = G.R * 0.05; x.beginPath(); x.moveTo(G.L * 0.004, G.B * 0.35); x.quadraticCurveTo(G.L * 0.025, G.B * 0.62, G.L * 0.05, G.B * 0.22); x.stroke(); }
      },
    };
    // --- United ---
    D.UA250 = {
      moteur: '#1b3fc4', ailette: '#1b3fc4', stab: '#c6cbd1', imm: W, base: '#1b3fc4',
      p(d) {
        const B = '#1b3fc4', R = '#d42a35'; d.fond(['#2148d4', '#1a37ad', [0, 1], [0, -1]]);
        const pas = 0.034; for (let i = 0; i < 6; i++) { const f = 0.42 + i * pas; d.fus(i % 2 ? R : W, [[f, -2], [f + 0.1, 2], [f + 0.1 + pas, 2], [f + pas, -2]]); }
        if (fuselage(d)) { const { G } = d; let n = 5; const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; for (let i = 0; i < 46; i++) { const f = 0.66 + rnd() * 0.24, y = G.B * 0.8 + rnd() * (G.H * 0.8 - G.B * 0.8); if (Math.abs(y - G.yh) < 0.32) continue; etoile(d.x, W, f * G.L, y, G.R * (0.05 + rnd() * 0.07)); } }
        d.derive([B, '#3f86dd', [0.3, 0.55], [0.5, 1.05]]);
        if (d.zone === 'derive') { // globe : cercles et ellipses
          const { x } = d, [s, y] = d.G.F([0.6, 0.2]), r = hd(d) * 0.44; x.save(); x.translate(s, y); x.rotate(0.5); x.beginPath(); x.arc(0, 0, r, 0, 7); x.fillStyle = '#2458cf'; x.fill(); x.clip();
          x.strokeStyle = '#a9dcfa'; for (let i = 0; i < 7; i++) { x.lineWidth = r * (0.075 - i * 0.004); x.beginPath(); x.ellipse(0, 0, r * Math.sin((i * Math.PI) / 13), r, 0, 0, 7); x.stroke(); }
          for (let i = -4; i <= 4; i++) { const v = Math.sin((i * Math.PI) / 10); x.lineWidth = r * 0.06; x.beginPath(); x.ellipse(0, v * r * 0.96, r * Math.sqrt(1 - v * v), r * 0.2, 0, 0, Math.PI); x.stroke(); } x.restore();
        }
        nom(d, d.logo(0, 0.73, W) || mot('UNITED', W), { pos: 'plein', k: 0.5, a: 0.4, dy: 0.2 });
      },
    };
    D.CONTINENTAL = {
      moteur: '#d3d8dc', ailette: W, imm: '#1f3c7d', base: W,
      p(d) {
        const B = '#1f3c7d', R = '#c8303a'; d.fond(W); d.ventre('#d3d8dc', -0.28); filet(d, R, 0.24, 0.29); filet(d, R, -0.3, -0.25); filet(d, R, -0.4, -0.37);
        d.derive(W); d.haut(B, [[-0.6, 0.52], [1.6, 0.52], [1.6, 0.76], [-0.6, 0.76]]); d.haut(R, [[-0.6, 0.47], [1.6, 0.47], [1.6, 0.5], [-0.6, 0.5]]); texteDer(d, mot('Continental', W, { police: SERIF, ital: true, gras: 700 }), 0.53, 0.645, 0.12);
        nom(d, mot('CONTINENTAL AIRLINES', B, { police: SERIF, gras: 700, esp: 0.05 }), { pos: 'haut', k: 0.52, de: 0.2, a: 0.62 });
        if (fuselage(d)) { const { G } = d, s = G.L * 0.075, y = G.yh * 0.2; d.fus(B, [[0.055, hub(d, -0.1)], [0.095, hub(d, -0.1)], [0.075, hub(d, -0.5)]]); etoile(d.x, W, s, y - G.R * 0.12, G.R * 0.09); }
      },
    };
    // --- Delta : lutte contre le cancer du sein ---
    D.ROSE = {
      moteur: '#0b1f41', imm: '#0b1f41', base: W,
      p(d) {
        const P = '#e3184f'; LIV.DAL.p(d); d.fus(W, [[-0.1, -0.55], [0.9, -0.55], [0.9, -2], [-0.1, -2]]);
        d.fus(P, [[0.34, -2], [0.45, 2], [0.53, 2], [0.42, -2]]); d.fus(P, [[0.56, 2], [0.62, 0.7], [0.75, 0.1], [0.92, -0.05], [0.92, -0.42], [0.72, -0.3], [0.56, 0.35], [0.48, 2]]);
        if (fuselage(d)) { const M = d.G.C, e = d.G.R * 0.3; ruban(d, M, P, e, [[0.235, -0.95], [0.29, -0.2], [0.35, 0.72], [0.315, 0.78], [0.275, 0.84], [0.262, 0.1], [0.36, -0.75]], 'butt'); ruban(d, M, '#f0668c', e * 0.2, [[0.24, -0.9], [0.295, -0.2], [0.345, 0.6], [0.315, 0.68]], 'butt'); }
        nom(d, d.logo(0, 1, '#0b1f41'), { pos: 'haut', k: 0.6, a: 0.25 }); pose(d, mot('BCRF', '#0b1f41', { gras: 600 }), 0.15, -0.55, 0.16);
      },
    };
    // --- Cathay Pacific : la « feuille de laitue » ---
    D.LAITUE = {
      moteur: '#0b6b52', ailette: '#0b7a5a', imm: '#0b6b52', base: W, aile(z) { z('#0b7a5a', 0.93, 1.05, -0.1, 1.1); },
      p(d) {
        const V = '#0f7f5f'; d.fond(W); d.ventre('#d8dcdf', -0.62);
        d.fus(V, [[-0.1, 0.46], [0.03, 0.42], [0.1, hub(d, 0.3)], [0.8, hub(d, 0.28)], [0.94, hub(d, 0.1)], [0.8, hub(d, -0.22)], [0.12, hub(d, -0.42)], [0.04, -0.52], [-0.1, -0.6]]);
        filet(d, W, -0.16, -0.12, 0.12, 0.86); filet(d, V, 0.36, 0.39, 0.13, 0.8);
        d.derive(W); for (const v of [0.06, 0.38, 0.7]) d.haut(V, [[-0.7, v - 0.07], [1.6, v + 0.07], [1.6, v + 0.24], [-0.7, v + 0.1]]);
        nom(d, mot('CATHAY PACIFIC', '#c8303a', { gras: 800, esp: 0.05 }), { pos: 'haut', k: 0.52, a: 0.42 }); pose(d, mot('80', V, { gras: 700 }), 0.7, -0.5, 0.56);
      },
    };
    // --- SAS ---
    D.SAS80 = {
      moteur: '#1a2f9c', ailette: '#1a2f9c', stab: '#c6cbd1', imm: W, base: '#1a2f9c',
      p(d) {
        const B = '#1a2f9c'; d.fond(B); d.derive(B);
        [['#e8502e', 0.05], ['#f4f6f8', 0.012], ['#e8502e', 0.02], [B, 0.008], ['#f0a03c', 0.018], ['#f4f6f8', 0.008], ['#e8502e', 0.012]].reduce((f, [c, e]) => { d.fus(c, [[f, -2], [f + 0.05, 2], [f + e + 0.05, 2], [f + e, -2]]); return f + e; }, 0.35);
        nom(d, d.logo(0, 1, W) || mot('SAS', W, { gras: 900, ital: true }), { pos: 'plein', k: 0.92, a: 0.32, dy: 0.05 }); texteDer(d, mot('80', W, { gras: 300 }), 0.55, 0.48, 0.42); texteDer(d, mot('Celebrating', W, { gras: 500 }), 0.55, 0.78, 0.05);
      },
    };
    D.SASRETRO = {
      moteur: W, ailette: W, imm: '#1b2a63', base: W, surMoteur: ['SAS', '#1b2a63', { gras: 900, ital: true }],
      p(d) {
        const B = '#1b2a63'; d.fond(W); d.ventre('#d5d9dd', -0.5); filet(d, B, -0.18, 0.18); filet(d, '#c8303a', -0.27, -0.22); filet(d, W, -0.03, 0.01, 0.8, 0.9); d.derive(W);
        texteDer(d, d.logo(0, 1, B) || mot('SAS', B, { gras: 900, ital: true }), 0.52, 0.42, 0.24); nom(d, mot('SCANDINAVIAN AIRLINES SYSTEM', B, { gras: 800, ital: true, esp: 0.04 }), { pos: 'haut', k: 0.55, de: 0.2, a: 0.64 });
        if (fuselage(d)) { const { G } = d; ['#c8202f', '#1c3f94', '#f3c11b'].forEach((c, i) => { d.x.fillStyle = c; d.x.fillRect(G.L * 0.85 + i * G.R * 0.26, G.yh + G.R * 0.26, G.R * 0.2, G.R * 0.14); }); }
      },
    };
    // --- KLM ---
    D.ORANGE = { // avant orange, qui passe au bleu derrière l'aile
      moteur: W, ailette: W, imm: W, base: '#0e9bd8',
      p(d) {
        LIV.KLM.p(d); const l = [[-0.1, -0.24], [0.1, -0.22], [0.27, -0.16], [0.37, 0.22], [0.45, 0.75], [0.52, 2]];
        d.fus('#0b3d7f', [...l.map(([f, h]) => [f + 0.045, h]), [-0.1, 2]]); d.fus(W, [...l.map(([f, h]) => [f + 0.027, h]), [-0.1, 2]]); d.fus('#c8202f', [...l.map(([f, h]) => [f + 0.012, h]), [-0.1, 2]]);
        d.fus(['#f7941d', '#ee6a1a', [0, 1], [0.4, 0]], [...l, [-0.1, 2]]); nom(d, d.logo(0, 0.36, W) || mot('KLM', W), { pos: 'haut', k: 1, a: 0.3 });
      },
    };
    D.KLM100 = {
      moteur: W, ailette: W, imm: W, base: '#0e9bd8',
      p(d) {
        LIV.KLM.p(d); auDessus(d, image(560, 240, (x) => trait(x, W, 26, 'M18 66L70 24V218', 'M314 120A92 100 0 1 1 130 120A92 100 0 1 1 314 120Z', 'M530 120A92 100 0 1 1 346 120A92 100 0 1 1 530 120Z')), 0.2, 0.6); auDessus(d, d.logo(0, 0.36, W), 0.255, 0.42);
        if (fuselage(d)) for (const [c, k] of [['#c8202f', 0], [W, -0.09], ['#0b3d7f', -0.18]]) ruban(d, ([f, h]) => { const [s, y] = d.G.C([f, h]); return [s, y + k * d.G.R]; }, c, d.G.R * 0.085, [[0.145, -0.02], [0.19, -0.26], [0.235, 0.22], [0.285, -0.02]], 'butt');
      },
    };
    // --- ANA : les trois tortues de Hawaï (dessin simplifié) ---
    const tortue = (fond, bas, peau, ecaille, trait, moteur) => ({
      moteur, ailette: W, imm: '#13448f', base: bas, stab: '#c6cbd1', logo: 'NH',
      p(d) {
        d.fond(bas); d.derive(bas === W ? W : ['#f3a36b', '#f7d9c4', [0, 0], [0.8, 1]]); d.emb(d.logo(0, 0.68, '#13448f') || mot('ANA', '#13448f', { gras: 900, ital: true }), 0.53, 0.5, 0.2, 'lu', -0.62);
        if (!fuselage(d)) return;
        const { x, G } = d, P = (f, h) => G.C([f, h]), F = (c, pts, l = 0.12) => d.fus(c, pts, l);
        // Eau, plus claire vers le bas
        F([fond, bas, [0, 0.9], [0, -0.75]], [[-0.1, 2], [0.56, 2], [0.53, 0.2], [0.42, -0.45], [0.2, -0.7], [-0.1, -0.6]]);
        // Tête : peau unie, œil et sourire
        F(peau, [[-0.1, 1.5], [0.12, 1.5], [0.165, 0.5], [0.15, -0.15], [0.09, -0.5], [-0.1, -0.55]]);
        x.strokeStyle = trait; x.lineWidth = G.R * 0.035; x.lineCap = 'round';
        const L = (...S) => { x.beginPath(); S.forEach(([f, h], i) => (i ? x.lineTo(...P(f, h)) : x.moveTo(...P(f, h)))); x.stroke(); };
        L([0.03, 0.85], [0.075, 0.62], [0.13, 0.82]); L([0.075, 0.62], [0.09, 0.2], [0.155, 0.12]); L([0.09, 0.2], [0.07, -0.05]);
        const o = P(0.048, 0.16), r = G.R * 0.15; d.rond('#f4f6f8', o, r * 1.25); d.rond('#15181c', o, r); d.rond('#f4f6f8', [o[0] - r * 0.3, o[1] + r * 0.35], r * 0.3);
        x.lineWidth = G.R * 0.045; x.beginPath(); x.moveTo(...P(0.012, -0.18)); x.quadraticCurveTo(...P(0.05, -0.5), ...P(0.1, -0.2)); x.stroke();
        // Carapace et ses écailles
        const carapace = (f0, f1, h0, h1) => {
          const q = ([a, b]) => [f0 + (f1 - f0) * a, h0 + (h1 - h0) * b];
          F(ecaille, [[0, 0.45], [0.12, 0.85], [0.4, 1.02], [0.75, 0.95], [1, 0.5], [0.8, 0.12], [0.45, 0], [0.12, 0.12]].map(q)); x.lineWidth = G.R * 0.05; x.strokeStyle = bas === W ? W : '#f7d9c4';
          for (const S of [[[0.02, 0.5], [0.2, 0.5], [0.32, 0.75], [0.52, 0.78], [0.66, 0.52], [0.98, 0.5]], [[0.2, 0.5], [0.32, 0.25], [0.52, 0.24], [0.66, 0.52]], [[0.32, 0.75], [0.27, 0.98]], [[0.52, 0.78], [0.6, 1]], [[0.32, 0.25], [0.27, 0.03]], [[0.52, 0.24], [0.6, 0.02]]]) L(...S.map(q));
        };
        carapace(0.175, 0.5, -0.35, 1.05);
        // Nageoire avant, avec ses taches
        F(peau, [[0.14, 0.1], [0.2, 0.2], [0.26, -0.15], [0.33, -0.75], [0.36, -1.3], [0.28, -1.2], [0.2, -0.6]], 0.14); for (const [f, h] of [[0.19, -0.05], [0.215, -0.25], [0.235, -0.45], [0.26, -0.6], [0.285, -0.8]]) d.rond(ecaille, P(f, h), G.R * 0.09);
        // Les petits, vers la queue
        for (const [f0, f1, a, b] of [[0.575, 0.69, -0.3, 0.55], [0.74, 0.815, 0.05, 0.6]]) { const w = f1 - f0, m = (a + b) / 2; F(peau, [[f0 - w * 0.24, m], [f0 - w * 0.05, m + 0.12], [f0, m], [f0 - w * 0.05, m - 0.12]], 0.16); F(peau, [[f0 + w * 0.2, a + 0.1], [f0 + w * 0.32, a - 0.3], [f0 + w * 0.5, a - 0.25], [f0 + w * 0.4, a + 0.1]], 0.12); carapace(f0, f1, a, b); }
      },
    });
    D.TORTUEB = tortue('#4fb0e4', W, '#a9daf2', '#2a86cf', '#1b4f9c', W);
    D.TORTUEV = tortue('#2f9c96', '#f3b58a', '#74c2b4', '#167a80', '#0b4a55', '#f0a070');
    D.TORTUEO = tortue('#f08a4a', W, '#f7b68a', '#e8692c', '#8a3a1c', W);
    // --- Air New Zealand ---
    const fougere = (d, c) => { // fougère argentée, du ventre jusqu'au pied de la dérive
      if (!fuselage(d)) return;
      const { x, G } = d, a = G.C([0.595, -0.95]), k = [G.L * 0.8, G.B * 0.35], b = G.C([0.94, 1.05]), N = 13;
      const Q = (t) => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * k[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * k[1] + t * t * b[1]];
      const foliole = (s, y, u, v, e) => { // pétale allongé, de (s, y) vers (s + u, y + v), plus large vers le bout
        x.beginPath(); x.moveTo(s - e * 0.35, y); x.bezierCurveTo(s + u * 0.35 - e * 0.9, y + v * 0.4, s + u - e * 1.35, y + v * 0.95, s + u, y + v); x.bezierCurveTo(s + u + e * 1.1, y + v * 0.98, s + u * 0.45 + e, y + v * 0.45, s + e * 0.5, y); x.fill();
      };
      x.strokeStyle = x.fillStyle = c; x.lineWidth = G.R * 0.1; x.beginPath(); for (let i = 0; i <= 30; i++) x.lineTo(...Q(i / 30)); x.stroke();
      for (let i = 0; i < N; i++) {
        const t = 0.02 + (i / N) * 0.95, [s, y] = Q(t), fin = 1 - t, e = G.R * (0.075 + 0.1 * fin);
        foliole(s, y, -G.R * 0.18, Math.max(G.R * 0.28, Math.min(G.H * 0.8 - y, G.R * (0.5 + 1.35 * fin))), e);
        if (i > 1) foliole(s + e, y, G.R * 0.3 * (0.4 + fin), -G.R * (0.18 + 0.62 * fin), e * 0.9);
      }
    };
    D.FOUGERE = {
      moteur: W, ailette: '#0d0e10', stab: '#c6cbd1', imm: W, base: '#0d0e10',
      p(d) { d.fond('#0d0e10'); d.derive('#0d0e10'); fougere(d, W); d.emb(d.logo(0.84, 1, W), 0.55, 0.55, 0.62); nom(d, d.logo(0, 0.82, W) || mot('AIR NEW ZEALAND', W), { pos: 'haut', k: 0.95, a: 0.36 }); },
    };
    // --- Southwest : drapeaux des États américains ---
    const swa = (d) => { d.derive('#f9b612'); d.haut('#d5152e', [[0.22, -0.3], [0.62, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.haut('#2b47b0', [[0.1, -0.3], [0.34, 0.12], [0.8, 0.42], [1.5, 0.62], [1.5, -0.3]]); d.haut('#c9ced4', [[-0.6, -0.3], [0.02, -0.3], [0.2, 0.06], [0.12, 0.08], [-0.6, -0.1]]); d.emb(d.logo(0, 0.84, W) || mot('Southwest', W, suisse), 0.62, 0.15, 0.09); };
    D.ARIZONA = {
      moteur: '#d5152e', ailette: '#d5152e', imm: W, base: '#2b47b0',
      p(d) {
        const B = '#2140a8', R = '#d5152e', J = '#f9b612'; d.fond(B);
        if (fuselage(d)) { const { x, G } = d, [s, y] = G.C([0.21, 0.1]); // rayons du soleil couchant
          for (let i = 0; i < 13; i++) { const a = (-9 + i * 9.2) * Math.PI / 180, b = a + 9.4 * Math.PI / 180; x.fillStyle = i % 2 ? J : R; x.beginPath(); x.moveTo(s, y); x.lineTo(s + Math.cos(a) * 80, y + Math.sin(a) * 80); x.lineTo(s + Math.cos(b) * 80, y + Math.sin(b) * 80); x.fill(); }
          d.fus(R, [[0.5, -2], [0.62, -0.7], [0.74, 0.1], [0.84, 0.5], [0.9, 2], [LOIN, 2], [LOIN, -2]]); etoile(x, '#c9732e', s, y, G.R * 0.82); }
        swa(d);
      },
    };
    D.COLORADO = {
      moteur: '#2140a8', ailette: '#f4f6f8', imm: W, base: '#2140a8',
      p(d) {
        const B = '#2140a8'; d.fond(B); d.fus(W, [[-0.1, 0.35], [0.05, 0.34], [0.12, 0.42], [0.75, 0.42], [0.96, 0.6], [0.96, -0.02], [0.75, -0.3], [0.06, -0.42], [0.05, -2], [-0.1, -2]]);
        if (fuselage(d)) { const { x, G } = d, c = [G.L * 0.22, G.H * 0.02], r = G.R * 1.18; x.fillStyle = '#d5152e'; x.beginPath(); x.moveTo(...c); x.arc(...c, r, 0.45, Math.PI * 2 - 0.45); x.fill(); x.beginPath(); x.moveTo(c[0], c[1]); x.arc(...c, r, 0.42, 5.86); x.fill(); d.rond('#f9b612', c, r * 0.52); }
        swa(d);
      },
    };
    D.MARYLAND = {
      moteur: '#d5152e', ailette: '#f4f6f8', imm: NOIR, base: W,
      p(d) {
        const R = '#d5152e', J = '#f9b612'; d.fond(W);
        if (fuselage(d)) {
          const { x, G } = d, S = (f) => f * G.L, m = [S(0.21), G.H * 0.05], r = G.R;
          const croix = (c) => { x.fillStyle = c; x.fillRect(m[0] - r * 1.25, m[1] - r * 0.17, r * 2.5, r * 0.34); x.fillRect(m[0] - r * 0.17, m[1] - r * 0.85, r * 0.34, r * 1.7); for (const [a, b] of [[1.25, 0], [1.05, 0.24], [1.05, -0.24], [-1.25, 0], [-1.05, 0.24], [-1.05, -0.24], [0, 0.85], [0.24, 0.66], [-0.24, 0.66], [0, -0.85], [0.24, -0.66], [-0.24, -0.66]]) d.rond(c, [m[0] + a * r, m[1] + b * r], r * 0.2); };
          for (const [a, b, fond, dessus] of [[-1, 1, W, R], [1, 1, R, W], [-1, -1, R, W], [1, -1, W, R]]) { x.save(); x.beginPath(); x.rect(a < 0 ? -9 : m[0], b < 0 ? m[1] - 30 : m[1], a < 0 ? m[0] + 9 : S(0.42) - m[0], 30); x.clip(); x.fillStyle = fond; x.fillRect(-9, -40, 200, 80); croix(dessus); x.restore(); }
          // Pals jaunes et noirs, inversés le long d'une diagonale
          const pals = (k) => { for (let i = 0; i < 8; i++) { x.fillStyle = (i + k) % 2 ? NOIR : J; x.fillRect(S(0.42 + i * 0.072), -40, S(0.073), 80); } };
          pals(0); x.save(); x.beginPath(); x.moveTo(S(0.42), G.H * 1.3); x.lineTo(S(0.58), G.H * 1.3); x.lineTo(S(0.98), G.B * 1.3); x.lineTo(S(0.8), G.B * 1.3); x.clip(); pals(1); x.restore();
        }
        swa(d);
      },
    };
    D.TENNESSEE = {
      moteur: '#2140a8', ailette: '#f4f6f8', imm: W, base: '#d5152e',
      p(d) {
        d.fond('#d5152e'); if (fuselage(d)) { const { x, G } = d, c = [G.L * 0.31, G.H * 0.02], r = G.R; x.fillStyle = W; x.beginPath(); x.ellipse(...c, r * 2.05, r * 1.42, 0, 0, 7); x.fill(); x.fillStyle = '#2140a8'; x.beginPath(); x.ellipse(...c, r * 1.88, r * 1.3, 0, 0, 7); x.fill(); for (const [a, b, q] of [[-0.75, 0.2, 0.62], [0.55, 0.5, 0.55], [0.35, -0.5, 0.55]]) { x.save(); x.translate(c[0] + a * r, c[1] + b * r); x.rotate(a * 0.3); etoile(x, W, 0, 0, q * r); x.restore(); } }
        swa(d);
      },
    };
    D.FREEDOM = {
      moteur: '#14275c', ailette: '#c8202f', imm: W, base: '#14275c',
      p(d) {
        const B = '#14275c', R = '#c8202f'; d.fond(W);
        if (fuselage(d)) {
          const { x, G } = d, n = 7, e = (G.H - G.B) / n, onde = (s) => Math.sin((s / G.L) * 15) * e * 0.7;
          for (let i = -2; i < n + 2; i += 2) { x.fillStyle = R; x.beginPath(); for (let s = 0; s <= G.L; s += G.L / 80) x.lineTo(s, G.B + i * e + onde(s)); for (let s = G.L; s >= 0; s -= G.L / 80) x.lineTo(s, G.B + (i + 1) * e + onde(s)); x.fill(); }
          d.fus(B, [[-0.1, 2], [0.36, 2], [0.375, 0.6], [0.355, 0], [0.38, -0.7], [0.4, -2], [-0.1, -2]]);
          for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) { const f = 0.075 + i * 0.028, y = G.B * 0.62 + (j + (i % 2) / 2) * (G.H - G.B * 0.62) * 0.27; if (y < G.H * 0.95) etoile(x, W, f * G.L, y, G.R * 0.135); }
        }
        d.derive(R); d.haut(W, [[-0.6, 0.28], [0.3, 0.44], [1.6, 0.86], [1.6, 0.58], [0.4, 0.22], [-0.6, 0.0]]); d.haut(B, [[-0.6, 0.12], [0.35, 0.3], [1.6, 0.66], [1.6, -0.3], [-0.6, -0.3]]); d.emb(d.logo(0, 0.84, W) || mot('Southwest', W, suisse), 0.6, 0.17, 0.09);
      },
    };
    D.DESERT = {
      moteur: '#c79a45', ailette: '#c79a45', stab: '#c79a45', imm: '#7a2a18', base: '#c79a45',
      p(d) {
        const O = '#ee6a1f', R = '#cf2a1e'; d.fond('#cba04c'); d.fus(R, [[-0.1, -0.16], [0.6, -0.18], [0.78, 0], [0.9, 0.6], [0.94, 2], [LOIN, 2], [LOIN, -2], [-0.1, -2]]); bande(d, O, [[-0.1, -0.08], [0.6, -0.1], [0.76, 0.08], [0.88, 0.68], [0.92, 2]], 0.12); bande(d, W, [[-0.1, -0.05], [0.6, -0.07], [0.75, 0.11], [0.87, 0.7], [0.91, 2]], 0.03);
        d.derive(O); d.haut(R, [[0.36, -0.3], [0.62, 1.3], [1.6, 1.3], [1.6, -0.3]]); d.haut('#cba04c', [[-0.6, -0.3], [-0.25, -0.3], [0.05, 0.3], [-0.6, 0.3]]); texteDer(d, mot('SOUTHWEST', W, { gras: 700, esp: 0.04 }), 0.34, 0.52, 0.12, -0.85);
      },
    };
    // --- Alaska ---
    D.HONNEUR = {
      moteur: '#16326e', ailette: '#c8202f', imm: W, base: W,
      p(d) {
        const B = '#16326e'; LIV.ASA.p(d); d.fus('#f1ede4', [[-0.1, -2], [LOIN, -2], [LOIN, 2], [-0.1, 2]]);
        d.fus(B, [[0.24, -2], [0.34, -0.6], [0.5, 0.25], [0.6, 0.62], [0.78, 2], [LOIN, 2], [LOIN, -2]], 0.06); for (const [c, o] of [['#c8202f', 0.03], [W, 0.018]]) { const l = [[0.24, -2], [0.34, -0.6], [0.5, 0.25], [0.6, 0.62], [0.78, 2]]; d.fus(c, [...l.map(([f, h]) => [f - o, h]), ...[...l].reverse().map(([f, h]) => [f - o + 0.012, h])]); }
        nom(d, mot('HONORING THOSE WHO SERVE', B, { gras: 700, police: SERIF, esp: 0.03 }), { pos: 'haut', k: 0.4, a: 0.42 }); pose(d, d.logo(0, 1, '#b9ab8f'), 0.25, -0.52, 0.42);
        if (fuselage(d)) { const c = d.G.C([0.095, -0.15]), r = d.G.R * 0.16; d.rond(B, c, r); etoile(d.x, W, ...c, r * 0.8); }
      },
    };
    // --- JetBlue ---
    const jb = (d, c = W) => nom(d, d.logo(0, 1, c) || mot('jetBlue', c, { gras: 700 }), { pos: 'plein', k: 0.62, dy: 0.15, a: 0.34 });
    D.JBRETRO = {
      moteur: '#e9dcc0', ailette: '#1d2f57', imm: '#1d2f57', base: '#efe6d2',
      p(d) {
        const B = '#1d2f57', O = '#f0a030'; d.fond('#efe6d2'); filet(d, B, -0.2, 0.22); filet(d, O, -0.52, -0.24); d.fus(O, [[-0.1, 0.1], [0.02, 0.1], [0.05, hub(d, -0.24)], [0.05, hub(d, -0.52)], [-0.1, -0.5]]);
        d.derive(B); for (const [t, u, v, h] of [['je', 0.62, 0.8, 0.2], ['jet', 0.55, 0.62, 0.2], ['Blue', 0.55, 0.42, 0.2], ['t Bl', 0.5, 0.22, 0.2], ['ue', 0.5, 0.04, 0.2]]) texteDer(d, mot(t, '#e9dcc0', { gras: 700 }), u, v, h);
        nom(d, mot('JETBLUE AIRWAYS', '#7a5a34', { gras: 700, esp: 0.08 }), { pos: 'haut', k: 0.55, de: 0.17, a: 0.44 });
      },
    };
    D.POMPIERS = {
      moteur: '#b5182b', ailette: '#b5182b', imm: W, base: '#b5182b',
      p(d) {
        const R = '#b5182b', J = '#f3b81f', B = '#1b2f6b'; d.fond(R); filet(d, '#d5a0a5', -0.62, -0.56, 0.5, 0.96); filet(d, W, -0.72, -0.66, 0.5, 0.96); d.derive(R);
        // Écusson des pompiers : octogone bordé de jaune, avec la ville en silhouette
        d.emb(image(200, 240, (x) => {
          const oct = (e, c) => { x.fillStyle = c; x.beginPath(); [[60, 0], [140, 0], [200, 60], [200, 175], [100, 240], [0, 175], [0, 60]].forEach(([a, b]) => x.lineTo(100 + (a - 100) * e, 118 + (b - 118) * e)); x.fill(); };
          oct(1, J); oct(0.9, B); x.textAlign = 'center'; x.fillStyle = J; x.font = '800 23px Helvetica, Arial, sans-serif'; x.fillText('FIRE DEPT', 100, 50); x.fillStyle = W; x.font = '700 17px Helvetica, Arial, sans-serif'; x.fillText('CITY OF NEW YORK', 100, 74, 164);
          x.fillStyle = '#c9ced4'; for (const [a, h, w] of [[28, 42, 16], [46, 62, 14], [62, 84, 18], [84, 58, 14], [102, 74, 16], [120, 50, 16], [138, 66, 14], [154, 40, 16]]) x.fillRect(a, 172 - h, w, h);
          x.fillStyle = R; x.fillRect(26, 172, 148, 7); x.fillStyle = W; x.font = '900 34px Helvetica, Arial, sans-serif'; x.fillText('NY', 100, 210);
        }), 0.54, 0.4, 0.62); jb(d);
      },
    };
    D.POLICE = {
      moteur: '#14307f', ailette: '#2f9e5f', imm: W, base: '#1c3fae',
      p(d) {
        const B = '#1c3fae', V = '#1f8a55'; d.fond(B); d.fus(W, [[0.72, -2], [0.78, -0.4], [0.82, 0.02], [LOIN, 0.02], [LOIN, -2]]); d.fus(V, [[0.76, -2], [0.8, -0.5], [0.815, -0.28], [LOIN, -0.28], [LOIN, -0.62], [0.8, -0.62]]); d.fus(V, [[0.77, -2], [0.79, -0.9], [LOIN, -0.9], [LOIN, -2]]);
        d.derive(B); if (d.zone === 'derive') for (let i = 0; i < 24; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / 24) * 0.42, [s, y] = d.G.F([0.52 + Math.cos(a) * r * 0.85, 0.52 + Math.sin(a) * r]); etoile(d.x, W, s, y, hd(d) * 0.03); } jb(d);
      },
    };
    D.RUBAN = {
      moteur: '#12256b', ailette: '#f6d02f', imm: W, base: '#1550d0',
      p(d) {
        const J = '#f6d02f'; d.fond('#1550d0'); d.fus(J, [[0.3, -2], [0.42, -0.86], [0.66, -0.52], [0.86, -0.12], [LOIN, 0.1], [LOIN, -2]]); d.fus('#1550d0', [[0.9, 2], [0.93, 0.35], [LOIN, 0.4], [LOIN, 2]]); d.derive('#1550d0');
        if (d.zone === 'derive') { const e = hd(d) * 0.15; ruban(d, d.G.F, J, e, [[-0.5, -0.05], [0.2, 0.0], [0.95, 0.35], [0.86, 0.68], [0.76, 0.95], [0.34, 0.9], [0.26, 0.62], [0.2, 0.35], [0.7, 0.05], [1.4, -0.05]], 'butt'); } jb(d);
        auDessus(d, mot('250', W, { gras: 900 }), 0.7, 0.4); for (let i = 0; i < 4; i++) d.fus(i % 2 ? W : '#e2303a', [[0.632 + i * 0.004, hub(d, 0.56 - i * 0.09)], [0.665, hub(d, 0.56 - i * 0.09)], [0.665, hub(d, 0.48 - i * 0.09)], [0.636 + i * 0.004, hub(d, 0.48 - i * 0.09)]]);
      },
    };
    // --- Air Canada : l'ancien nom, Trans-Canada Air Lines ---
    D.TCA = {
      moteur: '#4d555c', ailette: '#b7bcc1', stab: '#b7bcc1', imm: '#4d555c', base: '#b7bcc1',
      p(d) {
        const R = '#c8303a'; d.fond(['#cfd3d6', '#a3a9ae', [0, 1], [0, -1]]); d.fus(R, [[0.045, hub(d, 0)], [0.1, hub(d, 0.2)], [0.86, hub(d, 0.18)], [0.93, hub(d, 0)], [0.86, hub(d, -0.18)], [0.1, hub(d, -0.2)]]); filet(d, W, 0.23, 0.26, 0.1, 0.86); filet(d, W, -0.26, -0.23, 0.1, 0.86); d.derive('#b7bcc1');
        if (d.zone === 'derive') { const [s, y] = d.G.F([0.54, 0.5]), r = hd(d) * 0.21; d.rond('#e2a94e', [s, y], r); feuille(d.x, R, s, y + r * 0.05, r * 1.12); d.emb(mot('TCA', W, { gras: 800 }), 0.54, 0.5, 0.075); }
        nom(d, mot('TRANS-CANADA AIR LINES', R, { gras: 800, esp: 0.1, ital: true }), { pos: 'haut', k: 0.55, de: 0.2, a: 0.62 }); pose(d, d.logo(0, 1, '#3b4249'), 0.24, -0.5, 0.24);
      },
    };
    // --- Icelandair ---
    const islande = (d) => { d.derive('#0b1f5c'); const J = '#f7a823'; for (const [v, e] of [[0.6, 0.15], [0.42, 0.13]]) d.haut(J, [[0.14, v - 0.02], [0.4, v + 0.06], [0.62, v], [0.94, v + 0.08], [0.9, v - e + 0.06], [0.6, v - e], [0.4, v - e + 0.05], [0.2, v - e]], 0.16); d.emb(mot('ICELANDAIR', W, { gras: 700, ital: true }), 0.55, 0.14, 0.055); };
    D.GLACIER = {
      moteur: '#f7a823', ailette: '#0b1f5c', imm: W, base: '#4fa6dc',
      p(d) {
        d.fond(['#2f86c9', '#a9dcf2', [0, 1], [0, -0.7]]);
        if (fuselage(d)) { const { x, G } = d; let n = 11; const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; const C = ['#d9f1fb', '#8ccbeb', '#5fb2e0', '#f4fbff', '#3b93cf', '#b9e3f5'];
          for (let i = 0; i < 150; i++) { const f = 0.05 + rnd() * 0.85, y = G.B + rnd() * (G.R * 1.25 + G.R * 0.5 * Math.sin(f * 9)), w = G.R * (0.2 + rnd() * 0.75), h = G.R * (0.1 + rnd() * 0.35); x.globalAlpha = 0.35 + rnd() * 0.5; x.fillStyle = C[(rnd() * 6) | 0]; x.beginPath(); x.moveTo(f * G.L - w, y); x.lineTo(f * G.L - w * 0.2, y + h); x.lineTo(f * G.L + w * 0.7, y + h * 0.5); x.lineTo(f * G.L + w * 0.3, y - h * 0.4); x.fill(); } x.globalAlpha = 1; }
        queue(d, '#0b1f5c', 0.97, 0.88); islande(d); nom(d, mot('ICELANDAIR', W, { gras: 700, ital: true }), { pos: 'haut', k: 0.75, a: 0.36 });
      },
    };
    D.AURORE = {
      moteur: '#f7a823', ailette: '#0b1f5c', imm: W, base: '#0b2a55',
      p(d) {
        d.fond(['#0a1f4a', '#0d5f78', [0, 1], [0, -0.8]]);
        if (fuselage(d)) { const { x, G } = d; x.save(); x.globalCompositeOperation = 'lighter'; // rideaux de lumière
          for (let i = 0; i < 110; i++) { const f = 0.06 + (i / 110) * 0.78, s = f * G.L, y = G.B * 0.55 + Math.sin(f * 17) * G.R * 0.42, h = G.R * (1.0 + 0.55 * Math.sin(f * 41) + 0.3 * Math.sin(f * 97)), k = Math.sin(((f - 0.06) / 0.78) * Math.PI) ** 0.6, g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(40,220,150,0)'); g.addColorStop(0.18, `rgba(70,240,150,${0.46 * k})`); g.addColorStop(1, 'rgba(20,150,170,0)'); x.fillStyle = g; x.fillRect(s, y, G.L * 0.016, h); }
          x.restore(); }
        islande(d); nom(d, mot('ICELANDAIR', W, { gras: 700, ital: true }), { pos: 'haut', k: 0.75, a: 0.36 });
      },
    };
    // --- Europe ---
    D.AUTRICHE = {
      moteur: W, ailette: W, imm: '#444', base: W,
      p(d) {
        const R = '#d81e2c'; d.fond(W); d.ventre('#d5d9dc', -0.6); d.derive(R); d.haut(W, [[-0.6, 0.3], [1.6, 0.3], [1.6, 0.62], [-0.6, 0.62]]); d.der(W, [[-0.9, -0.4], [1.6, -0.4], [1.6, 0], [-0.9, 0]]);
        d.fus(R, [[0.152, hub(d, 0)], [0.2, hub(d, 0.62)], [0.232, hub(d, 0.62)], [0.205, hub(d, 0.12)], [0.225, hub(d, 0.04)], [0.205, hub(d, -0.06)], [0.232, hub(d, -0.62)], [0.2, hub(d, -0.62)]]); nom(d, mot('AUSTRIAN', R, { gras: 800, ital: true }), { pos: 'haut', k: 0.85, de: 0.25, a: 0.44 });
      },
    };
    D.BEA = {
      moteur: W, ailette: '#c8202f', imm: W, base: W,
      p(d) {
        const R = '#c8202f'; d.fond(W); d.ventre('#b9bec2', -0.32); filet(d, NOIR, -0.24, 0.22); d.fus(NOIR, [[-0.1, 2], [0.035, 2], [0.07, hub(d, 0.22)], [0.07, hub(d, -0.24)], [0.03, -2], [-0.1, -2]]);
        d.derive(W); d.haut(R, [[0.24, 0.36], [0.24, 0.72], [0.86, 0.72], [0.86, 0.36]]); texteDer(d, mot('BEA', W, { gras: 900 }), 0.55, 0.54, 0.16); d.haut(NOIR, [[-0.6, 0.93], [1.6, 0.93], [1.6, 1.3], [-0.6, 1.3]]);
        for (const f of [0.115, 0.8]) { if (fuselage(d)) d.fus(R, [[f - 0.017, hub(d, 0.16)], [f + 0.017, hub(d, 0.16)], [f + 0.017, hub(d, -0.18)], [f - 0.017, hub(d, -0.18)]]); pose(d, mot('BEA', W, { gras: 900 }), f, -0.01, 0.17); }
      },
    };
    D.TAPRETRO = {
      moteur: W, ailette: '#c8202f', imm: '#c8202f', base: W,
      p(d) {
        const R = '#c8202f'; d.fond(W); d.ventre('#d5d9dc', -0.45); filet(d, R, -0.36, -0.22, 0.04); d.fus(R, [[-0.1, 0.05], [0.02, 0.05], [0.055, hub(d, -0.22)], [0.12, hub(d, -0.3)], [0.055, -0.5], [-0.1, -0.6]]); d.derive(W); d.haut(R, [[-0.6, 0.0], [1.6, 0.0], [1.6, 0.07], [-0.6, 0.07]]);
        texteDer(d, mot('TAP', R, { gras: 900, ital: true }), 0.52, 0.5, 0.26); d.haut('#1f8f8a', [[0.2, 0.7], [0.6, 0.84], [0.95, 0.76], [0.66, 0.77], [0.55, 0.7], [0.44, 0.76]]);
        nom(d, mot('TRANSPORTES AÉREOS PORTUGUESES', R, { gras: 800, esp: 0.06 }), { pos: 'haut', k: 0.45, de: 0.22, a: 0.68 });
      },
    };
    D.POLOGNE = {
      moteur: W, ailette: '#11397e', imm: '#11397e', base: W,
      p(d) {
        LIV.LOT.p(d); const R = '#cf2338';
        // Carte de la Pologne, puis un ruban rouge qui ondule jusqu'à la queue
        d.fus(R, [[0.115, 0.5], [0.145, 0.62], [0.165, 0.55], [0.19, 0.6], [0.2, 0.2], [0.195, -0.12], [0.205, -0.32], [0.18, -0.45], [0.16, -0.36], [0.135, -0.24], [0.12, -0.08], [0.112, 0.2]], 0.06);
        d.fus(R, [[0.19, 0.3], [0.3, 0.05], [0.42, 0.28], [0.55, 0.02], [0.68, 0.18], [0.82, -0.1], [0.95, 0.1], [0.95, -1.4], [0.8, -1.3], [0.68, -0.5], [0.55, -0.3], [0.42, 0.02], [0.3, -0.22], [0.19, 0.0]], 0.13);
        d.fus(W, [[0.22, 0.1], [0.3, -0.02], [0.42, 0.18], [0.55, -0.08], [0.68, 0.08], [0.86, -0.22], [0.68, -0.02], [0.55, -0.16], [0.42, 0.1], [0.3, -0.1]], 0.13);
        nom(d, d.logo(0, 1, '#11397e'), { pos: 'haut', k: 0.75, de: 0.205, a: 0.34 }); pose(d, mot('DUMNI Z NIEPODLEGŁEJ POLSKI', W, { gras: 800 }), 0.735, -0.62, 0.15);
      },
    };
    D.TURQUIE = {
      moteur: '#cfd4d8', ailette: '#c8202f', imm: '#c8202f', base: W,
      p(d) {
        const R = '#c8202f'; d.fond(W); d.ventre('#cfd4d8', -0.3); filet(d, R, 0.22, 0.32, 0.03); filet(d, R, -0.34, -0.24, 0.03); d.fus(R, [[-0.1, hub(d, 0.32)], [0.03, hub(d, 0.32)], [0.075, hub(d, 0)], [0.03, hub(d, -0.34)], [-0.1, hub(d, -0.34)]]);
        d.derive(W); for (const v of [0.02, 0.2, 0.38, 0.56, 0.74]) d.haut(R, [[-0.7, v], [1.6, v], [1.6, v + 0.09], [-0.7, v + 0.09]]); d.disque(W, [0.5, 0.48], 0.2); d.disque(R, [0.5, 0.48], 0.175); d.emb(d.logo(0.835, 1, W), 0.5, 0.48, 0.26, 'g');
        nom(d, mot('THY TÜRK HAVA YOLLARI – TURKISH AIRLINES', NOIR, { gras: 900 }), { pos: 'haut', k: 0.46, de: 0.17, a: 0.66 });
      },
    };
    // --- Moyen-Orient et Asie ---
    D.ELAL = {
      moteur: W, ailette: W, imm: '#1c46b8', base: W,
      p(d) {
        const B = '#1c46b8'; d.fond(W); d.ventre('#cdd2d7', -0.42); filet(d, B, -0.3, -0.18, 0.02); d.fus(B, [[0.0, hub(d, -0.18)], [0.5, hub(d, 0.22)], [1.1, hub(d, 0.34)], [1.1, hub(d, -0.18)]]); d.derive(B); d.haut(W, [[-0.6, 0.72], [1.6, 0.72], [1.6, 0.95], [-0.6, 0.95]]);
        if (d.zone === 'derive') { const [s, y] = d.G.F([0.53, 0.835]); etoile(d.x, B, s, y, hd(d) * 0.075, 6, 0.577); etoile(d.x, W, s, y, hd(d) * 0.045, 6, 0.577); }
        nom(d, mot('EL AL · אל על', B, { gras: 900 }), { pos: 'haut', k: 0.7, a: 0.34 });
      },
    };
    D.GOLFE = {
      moteur: W, ailette: W, imm: '#5a2a1c', base: W, logo: 'GF',
      p(d) {
        const V = '#1f8a4c', R = '#c8303a', M = '#6b2a20', O = '#c39a45'; d.fond(W);
        [[V, 0], [R, -0.13], [M, -0.26]].forEach(([c, o]) => d.fus(c, [[-0.1, 0.16 + o], [0.03, 0.12 + o], [0.12, -0.08 + o], [0.22, -0.34 + o], [0.34, -0.95 + o], [0.31, -0.98 + o], [0.2, -0.46 + o], [0.11, -0.2 + o], [0.03, 0 + o], [-0.1, 0.03 + o]], 0.08));
        d.derive(W); for (const [c, u0, u1, v] of [[R, 0.72, 1.6, 0.44], [V, 0.4, 0.66, 0.5], [O, 0.08, 0.34, 0.55]]) d.haut(c, [[u0, v + 0.03], [u0 - 0.04, 1.3], [u1 - 0.04, 1.3], [u1, v]]); d.emb(d.logo(0, 0.44, O), 0.56, 0.27, 0.44);
        nom(d, mot('GULF AIR', O, { gras: 800, police: SERIF, esp: 0.04 }), { pos: 'plein', k: 0.36, dy: 0.42, a: 0.36 });
      },
    };
    D.GRANDPRIX = {
      moteur: '#b9bec4', ailette: '#b9bec4', imm: '#24272b', base: '#c9cdd2',
      p(d) {
        const R = '#e8402c'; d.fond('#c9cdd2'); const C = ['#8f979f', '#dfe4e8', '#5f7f9f', '#b4c3d1', '#eef2f5', '#7c98b3', '#a9b4bd'];
        for (let i = -1; i < 6; i++) for (let j = -2; j < 8; j++) for (const k of [0, 1]) { const u = i / 4, v = j / 6, q = (i * 5 + j * 3 + k * 2 + 77) % 7; d.haut(C[q], k ? [[u, v], [u + 0.25, v], [u + 0.25, v + 1 / 6]] : [[u, v], [u, v + 1 / 6], [u + 0.25, v + 1 / 6]]); }
        // Deux traînées rouges qui filent vers l'arrière
        d.fus(R, [[0.12, -0.52], [0.2, -0.12], [0.62, -0.02], [0.86, 0.1], [0.86, -0.1], [0.6, -0.28], [0.3, -0.62]]); d.fus(R, [[0.36, 2], [0.42, 0.9], [0.6, 0.72], [0.8, 0.6], [0.9, 0.5], [0.93, 0.8], [0.93, 2]]);
        for (let i = 0; i < 4; i++) d.fus('#c9cdd2', [[0.3 + i * 0.1, -0.1 - i * 0.01], [0.36 + i * 0.1, -0.09 - i * 0.01], [0.345 + i * 0.1, -0.16], [0.285 + i * 0.1, -0.17]]);
        nom(d, mot('ETIHAD', '#24272b', { gras: 600, esp: 0.08 }), { pos: 'plein', k: 0.38, dy: 0.42, a: 0.36 }); pose(d, mot('ABU DHABI GRAND PRIX', W, { gras: 800, ital: true, esp: 0.03 }), 0.25, -0.45, 0.17);
      },
    };
    D.GARUDA = {
      moteur: W, ailette: W, imm: '#c8303a', base: W,
      p(d) {
        const R = '#d23a35'; d.fond(W); d.ventre('#e3e0d8', -0.55); d.fus(R, [[-0.1, hub(d, 0.06)], [0.04, hub(d, 0.2)], [0.88, hub(d, 0.2)], [1, hub(d, 0)], [0.88, hub(d, -0.24)], [0.05, hub(d, -0.26)], [-0.1, hub(d, -0.2)]]); filet(d, W, -0.19, -0.15, 0.05, 0.9);
        d.derive(W); d.haut(R, [[-0.6, 0.72], [1.6, 0.72], [1.6, 0.9], [-0.6, 0.9]]); d.haut(R, [[-0.6, 0.04], [1.6, 0.04], [1.6, 0.1], [-0.6, 0.1]]); texteDer(d, mot('GIA', R, { gras: 800 }), 0.53, 0.4, 0.2);
        nom(d, mot('Indonesian Airways', R, { gras: 700, police: SERIF }), { pos: 'haut', k: 0.72, de: 0.2, a: 0.5 });
      },
    };
    D.QANTAS = {
      moteur: W, ailette: '#e0261c', imm: '#8a4a1c', base: W,
      p(d) {
        const O = '#d98a2b', R = '#e0261c'; d.fond(W); d.ventre('#d5d9dc', -0.45); filet(d, O, -0.24, 0.2); filet(d, '#8a4a1c', 0.24, 0.28); filet(d, '#8a4a1c', -0.32, -0.28); d.derive(R);
        d.der(R, [[-0.9, -0.2], [-0.2, 0.05], [1.4, 0.05], [1.4, -0.12]]); d.emb(kangourou(W, true), 0.52, 0.5, 0.66, 'g');
        nom(d, mot('QANTAS', R, { gras: 800, ital: true }), { pos: 'haut', k: 0.75, a: 0.24 }); nom(d, mot('AUSTRALIA', O, { gras: 800, ital: true }), { pos: 'haut', k: 0.5, de: 0.27, a: 0.42 });
      },
    };
    D.CARBONE = { // fibres de carbone tressées, comme dans la structure de l'A350
      moteur: W, ailette: '#3a4fa8', imm: '#24358a', base: W,
      p(d) {
        const A = ['#24358a', '#3f5cc0', '#7f93dc', '#1a2560']; LIV.CAL.p(d); d.fus(W, [[-0.1, -2], [LOIN, -2], [LOIN, 2], [-0.1, 2]]);
        if (fuselage(d)) { const { x, G } = d, c = G.R * 0.34; for (let i = 0; i * c < G.L * 0.36; i++) for (let j = -12; j < 14; j++) { const s = G.L * 0.52 + i * c, y = G.B + j * c * 0.62 + (i % 2) * c * 0.31, bord = (s / G.L - 0.52) / 0.14 - 0.35 * (y / G.R); if (bord < ((i * 7 + j * 13) % 10 + 10) % 10 / 10 || s > G.L * 0.86) continue; x.fillStyle = A[((i + j * 2) % 4 + 4) % 4]; x.beginPath(); x.moveTo(s, y); x.lineTo(s + c * 0.9, y + c * 0.3); x.lineTo(s + c * 0.9, y + c * 0.8); x.lineTo(s, y + c * 0.5); x.fill(); } }
        d.derive('#ead9ee'); d.emb(d.logo(0, 0.2, '#e0447c'), 0.54, 0.5, 0.46); nom(d, d.logo(0.22, 1, '#24358a'), { pos: 'haut', k: 0.7, a: 0.28 }); nom(d, mot('AIRBUS', '#24358a', { gras: 800 }), { pos: 'haut', k: 0.6, de: 0.32, a: 0.44 });
      },
    };
    D.BRESIL = {
      moteur: '#12306b', ailette: '#12306b', stab: '#c6cbd1', imm: W, base: '#12306b',
      p(d) {
        const B = '#122a66', V = '#1fa04a', J = '#f7d21f'; d.fond(B); d.fus(V, [[0.17, 2], [0.13, 0.4], [0.17, -0.5], [0.24, -2], [0.72, -2], [0.78, -0.3], [0.8, 0.5], [0.78, 2]]);
        d.fus(J, [[0.15, -0.1], [0.34, 1.7], [0.44, 1.7], [0.62, 0], [0.44, -1.7], [0.34, -1.7]]);
        if (fuselage(d)) { const { x, G } = d, c = [G.L * 0.385, 0], r = G.R * 1.32; x.save(); x.beginPath(); x.arc(...c, r, 0, 7); x.clip(); x.fillStyle = B; x.fillRect(0, -20, G.L, 40); x.strokeStyle = W; x.lineWidth = G.R * 0.3; x.beginPath(); x.ellipse(c[0], c[1] - G.R * 1.05, r * 1.5, G.R * 1.4, 0, 0.3, 2.84); x.stroke(); x.restore(); for (const [a, b] of [[-0.6, -0.5], [-0.2, -0.72], [0.25, -0.55], [0.6, -0.4], [0.05, -0.35], [0.4, 0.85], [-0.7, -0.15]]) etoile(x, W, c[0] + a * r * 0.8, c[1] + b * r * 0.8, G.R * 0.07); }
        d.derive(B); const K = ['#4aa3df', '#1fa04a', '#f7d21f', '#8ccbeb', '#2b6fc0', '#9ccf5a']; for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) if (!((i === 0 || i === 3) && (j === 0 || j === 4)) && (i * 3 + j) % 7) d.haut(K[(i * 2 + j * 3) % 6], [[0.26 + i * 0.14, 0.36 + j * 0.085], [0.39 + i * 0.14, 0.36 + j * 0.085], [0.39 + i * 0.14, 0.44 + j * 0.085], [0.26 + i * 0.14, 0.44 + j * 0.085]]);
        pose(d, d.logo(0, 0.64, W) || mot('Azul', W, { gras: 700 }), 0.1, -0.42, 0.34);
      },
    };
    // --- Alliances ---
    const petitNom = (d, f = 0.13, k = -0.5, t = 0.22) => pose(d, d.logo(0, 1) || null, f, k, t);
    const rubanSky = (c, e = 15) => image(420, 200, (x) => trait(x, c, e, // trois vagues, prises dans une boucle
      'M62 188C128 190 152 145 182 98C208 56 232 14 300 12', 'M116 188C172 188 196 145 224 100C248 62 272 34 326 32', 'M170 186C214 184 236 146 264 104C284 74 306 54 350 53',
      'M250 14C205 16 190 62 150 88C104 116 12 118 12 82C12 48 118 58 186 88', 'M226 100C296 138 408 148 408 104C408 66 340 72 276 92'));
    const emblemeSky = (c) => image(260, 260, (x) => {
      x.drawImage(rubanSky(c, 20), 62, 112, 150, 72); trait(x, c, 9, 'M52 118A92 92 0 1 0 208 104'); x.fillStyle = c; x.font = '600 38px Helvetica, Arial, sans-serif'; x.textAlign = 'center';
      [...'SKYTEAM'].forEach((l, i) => { const a = -1.08 + i * 0.335; x.save(); x.translate(135, 146); x.rotate(a); x.fillText(l, 0, -92); x.restore(); });
    });
    D.SKYTEAM = {
      moteur: '#c6cbd1', ailette: '#0b1f4b', stab: '#c6cbd1', imm: '#0b1f4b', base: '#c6cbd1',
      p(d) {
        const B = '#0b1f4b'; d.fond(['#d6dade', '#b9bfc6', [0, 1], [0, -1]]); d.derive(B); d.emb(emblemeSky(W), 0.55, 0.5, 0.56);
        pose(d, rubanSky(B), 0.715, d.G.hub.length ? -0.12 : 0, 1.7);
        nom(d, mot('SKYTEAM', B, { gras: 400, esp: 0.1 }), { pos: 'haut', k: 0.7, a: 0.32 }); petitNom(d, 0.17);
      },
    };
    // Étoile de Star Alliance : cinq pointes séparées, un côté clair et un côté gris
    const emblemeStar = (d, c, ombre) => { if (d.zone !== 'derive') return; const [s, y] = d.G.F([0.55, 0.5]), r = hd(d) * 0.3, { x } = d; for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5 + 0.12; x.save(); x.translate(s, y); x.rotate(-a); for (const [q, m] of [[c, -1], [ombre, 1]]) { x.fillStyle = q; x.beginPath(); x.moveTo(0, r); x.lineTo(m * r * 0.23, r * 0.36); x.lineTo(0, r * 0.27); x.fill(); } x.restore(); } };
    const star = (fond, derive, lettres, etoiles, ombre) => ({
      moteur: W, ailette: fond === W ? W : fond, imm: lettres, base: fond,
      p(d) { d.fond(fond); d.derive(derive); if (fond === W && derive !== W) queue(d, derive, 0.98, 0.93); emblemeStar(d, etoiles, ombre); nom(d, mot('STAR ALLIANCE', lettres, { gras: 300, esp: 0.05, police: '"Helvetica Neue", "Segoe UI Light", Helvetica, Arial, sans-serif' }), { pos: 'plein', k: 0.5, dy: 0.22, a: 0.56 }); pose(d, fond === W ? d.logo(0, 1) : d.logo(0, 0.82, W), 0.175, -0.55, 0.2); },
    });
    D.STAR = star(W, NOIR, NOIR, '#f4f6f8', '#aeb5bb'); D.STARBLANC = star(W, W, NOIR, NOIR, '#6d747b'); D.STARNOIR = star('#0d0e10', '#0d0e10', W, '#f4f6f8', '#aeb5bb');
    // oneworld : la peinture de la compagnie, avec le grand nom « oneworld » (« one » en gras)
    function oneworld(c) {
      const px = 160, im = document.createElement('canvas'), x = im.getContext('2d'), A = `800 ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`, B = `300 ${px}px "Helvetica Neue", "Segoe UI Light", Helvetica, Arial, sans-serif`;
      x.font = A; const a = x.measureText('one').width; x.font = B; const b = x.measureText('world').width; im.width = Math.ceil(a + b + 8); im.height = 132;
      x.fillStyle = c; x.font = A; x.fillText('one', 2, 126); x.font = B; x.fillText('world', 2 + a, 126); return im;
    }
    const one = (code) => { const l = LIV[code]; return l && {
      ...l, t: null,
      p(d) { l.p(d); nom(d, oneworld('#2b2c83'), { pos: 'plein', k: 0.6, dy: 0.2, a: 0.4 }); pose(d, code === 'JAL' ? mot('JAPAN AIRLINES', NOIR, { gras: 700 }) : d.logo(0, code === 'AAL' ? 0.475 : 1), 0.17, -0.55, 0.2); if (fuselage(d)) { const c = d.G.C([0.062, 0.12]), r = d.G.R * 0.17; d.rond('#2b2c83', c, r); d.rond('#7f86c9', [c[0] - r * 0.25, c[1] + r * 0.3], r * 0.45); } },
    }; };
    // --- Patrouilles acrobatiques ---
    const jet = (o) => ({ sobre: true, aveugle: true, t: null, ...o });
    D.PATROUILLE = jet({
      gris: '#1f45b5', stab: '#1f45b5', imm: false, base: '#1f45b5',
      aile(z, dessus) { if (dessus) { z(W, 0.86, 1.05, -0.1, 1.1); z('#d0202e', 0.93, 1.05, -0.1, 1.1); } else { z(W, 0.3, 0.62, -0.1, 1.1); z('#d0202e', 0.62, 1.05, -0.1, 1.1); } },
      p(d) {
        const B = '#1f45b5', R = '#d0202e'; d.fond(B);
        d.fus(W, [[0.4, 0.62], [0.52, 0.52], [0.72, 0.5], [0.84, 0.72], [0.8, 2], [0.36, 2]]); // dos blanc, derrière la verrière
        // Filet rouge sous le nez, puis large bande rouge bordée de blanc à partir de l'entrée d'air
        d.fus(W, [[-0.1, -0.44], [0.31, -0.6], [0.29, -0.2], [0.33, -0.2], [0.36, -0.46], [0.62, -0.38], [0.8, -0.16], [0.82, -0.3], [0.72, -1.05], [0.34, -1.05], [0.33, -0.76], [-0.1, -0.6]]);
        d.fus(R, [[-0.1, -0.49], [0.32, -0.65], [0.33, -0.7], [-0.1, -0.55]]); d.fus(R, [[0.35, -0.55], [0.62, -0.46], [0.785, -0.25], [0.7, -1], [0.35, -1]]);
        d.derive(B); d.para(W, 0.3, 0.62, -0.05, 1.3); d.para(R, 0.62, 2, -0.05, 1.3); d.haut(W, [[-0.6, 0.9], [1.6, 0.9], [1.6, 1.4], [-0.6, 1.4]]); texteDer(d, mot('1', W, { gras: 700 }), 0.76, 0.5, 0.24);
        if (fuselage(d)) d.rond('#e2b23c', d.G.C([0.2, 0.05]), d.G.R * 0.16);
      },
    });
    D.ARROWS = jet({
      gris: '#d3202b', stab: '#d3202b', imm: W, base: '#d3202b', cocarde: ['GB', 0.62, 0.02, 0.26],
      aile(z, dessus) { if (!dessus) { z(W, 0.05, 1.05, 0.02, 0.2); } },
      p(d) {
        const R = '#d3202b', B = '#1b2c66'; d.fond(R);
        d.fus(W, [[-0.1, -0.08], [0.1, -0.1], [0.56, -0.12], [0.7, 0.05], [0.8, 0.6], [0.88, 2], [0.95, 2], [0.86, 0.45], [0.75, -0.14], [0.6, -0.32], [0.1, -0.26], [-0.1, -0.2]]);
        d.derive(R); d.para(W, -0.06, 0.2); d.haut(B, [[0.3, -0.2], [0.42, 0.42], [1.6, 0.42], [1.6, -0.2]]); d.haut(B, [[0.46, 0.6], [0.56, 1.3], [1.6, 1.3], [1.6, 0.6]]); d.haut(W, [[0.2, 0.42], [1.6, 0.42], [1.6, 0.62], [0.2, 0.62]]); d.haut(R, [[0.2, 0.47], [1.6, 0.47], [1.6, 0.57], [0.2, 0.57]]);
        for (const [a, b] of [[[0.3, 0.42], [1.2, -0.05]], [[0.45, 0.62], [1.2, 1.02]]]) { const e = 0.09; d.haut(W, [[a[0], a[1] - e], [a[0], a[1] + e], [b[0], b[1] + e], [b[0], b[1] - e]]); d.haut(R, [[a[0], a[1] - e * 0.4], [a[0], a[1] + e * 0.4], [b[0], b[1] + e * 0.4], [b[0], b[1] - e * 0.4]]); }
        if (fuselage(d)) { const m = mot('ROYAL AIR FORCE', W, { gras: 700 }), h = d.G.R * 0.17; d.pose(m, d.G.L * 0.47, d.G.H * 0.06, (h * m.width) / m.height, h); }
      },
    });
    D.ANGELS = jet({
      gris: '#14308f', stab: '#14308f', imm: false, base: '#14308f',
      aile(z, dessus) { z('#f6c21c', 0.94, 1.05, -0.1, 1.1); if (!dessus) z('#f6c21c', 0.3, 0.42, 0.2, 0.7); },
      p(d) {
        const B = '#14308f', J = '#f6c21c'; d.fond(B); d.fus(J, [[0.3, 0.86], [0.45, 0.62], [0.85, 0.5], [0.85, 0.44], [0.45, 0.54], [0.3, 0.74]]); d.derive(B); d.haut(J, [[-0.6, 0.86], [1.6, 0.86], [1.6, 1.4], [-0.6, 1.4]]); texteDer(d, mot('4', J, { gras: 800, ital: true }), 0.5, 0.48, 0.36);
        if (fuselage(d)) { const { G } = d, met = (t, o, f, h, k) => { const m = mot(t, J, o), e = G.R * k, [s, y] = G.C([f, h]); d.pose(m, s, y, (e * m.width) / m.height, e); }; met('Blue Angels', { police: SCRIPT, gras: 700 }, 0.285, 0.3, 0.3); met('U.S. NAVY', { gras: 800 }, 0.72, 0.2, 0.3); d.rond(J, G.C([0.2, -0.02]), G.R * 0.16); d.rond(B, G.C([0.2, -0.02]), G.R * 0.11); }
      },
    });
    D.THUNDER = jet({
      gris: '#eef1f3', stab: '#eef1f3', imm: false, base: '#eef1f3', cocarde: ['US', 0.66, 0.05, 0.2],
      aile(z, dessus) { const B = '#1b2a4a', R = '#b5202e'; z(R, 0.95, 1.05, -0.1, 1.1); z(B, 0.88, 0.92, -0.1, 1.1); z(R, 0.82, 0.85, -0.1, 1.1); if (!dessus) z(B, -0.1, 0.72, -0.1, 0.85); },
      p(d) {
        const B = '#1b2a4a', R = '#c0202e'; d.fond('#eef1f3'); d.fus(R, [[-0.1, 2], [0.085, 2], [0.065, 0], [0.05, -2], [-0.1, -2]]);
        d.fus(B, [[0.155, 2], [0.215, 2], [0.15, 0.1], [0.13, -0.2], [0.36, -0.5], [0.36, -2], [0.08, -2], [0.095, -0.1]]); // bande en biais, puis tout le ventre
        d.fus(B, [[0.8, -2], [0.86, -0.5], [0.94, -0.1], [1.1, 0], [1.1, -2]]); d.fus(R, [[0.62, 2], [0.66, 0.8], [0.8, 0.62], [0.95, 0.5], [0.95, 2]]);
        // Dérive : festons blancs semés d'étoiles, sur un bord d'attaque rouge
        d.derive(R); if (d.zone === 'derive') {
          const F = d.G.F, r = hd(d); for (const [u, v, k] of [[0.98, 0.3, 0.24], [0.92, 0.56, 0.23], [0.98, 0.82, 0.21]]) d.rond('#eef1f3', F([u, v]), r * k); d.haut('#eef1f3', [[0.8, 0.12], [0.72, 0.9], [1.6, 0.9], [1.6, 0.12]]);
          for (const [u, v] of [[0.6, 0.25], [0.86, 0.2], [0.62, 0.47], [0.9, 0.42], [0.58, 0.66], [0.9, 0.76], [0.66, 0.86]]) etoile(d.x, B, ...F([u, v]), r * 0.036);
          const c = F([0.78, 0.6]); d.rond(B, c, r * 0.085); d.rond('#eef1f3', c, r * 0.068); d.rond(R, c, r * 0.05); d.haut(R, [[-0.6, 0.94], [1.6, 0.94], [1.6, 1.4], [-0.6, 1.4]]);
        }
        if (fuselage(d)) { const m = mot('UNITED STATES AIR FORCE', B, { gras: 700 }), h = d.G.R * 0.15; d.pose(m, d.G.L * 0.47, d.G.H * 0.2, (h * m.width) / m.height, h); }
      },
    });
    return (id) => (id.startsWith('ONE:') ? one(id.slice(4)) : D[id]);
  }

  return { regs, trouve, dessins };
})();
