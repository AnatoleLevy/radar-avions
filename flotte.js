// =====================================================================
//  La flotte : les avions que l'on peut choisir au hangar (hangar.js) et au simulateur (simulateur.js),
//  et la peinture à demander à livrees.js pour chacun
// =====================================================================
'use strict';

window.FLOTTE = (function () {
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
      g7500 GL8T p VJT = Bombardier Global 8000
      global GLEX p VJT = Bombardier Global 6000
      g800 GA8C p p7 = Gulfstream G800
      g700 GA7C p p8 = Gulfstream G700
      g650 GLF6 p p2 = Gulfstream G650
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
      ec145 EC45 pm p1 = Eurocopter EC145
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
  const ARME_US = { fighter2: 'marine', b707: 'marine', p3: 'marine', v22: 'marine', h60: 'armee', h47: 'armee', h64: 'armee' }; // les autres : armée de l'air
  const airlineName = (code) => (window.AIRLINES?.[code] || code).replace(/ \(.*/, '');

  // Ce que livrees.js doit peindre
  function orderFor(p, id) {
    const base = { code: '', nom: '', immat: '', type: p.type };
    if (/^p\d$/.test(id)) return { ...base, teinte: (p.cat === 'Hélicoptères' ? HELICOS : PRIVEES)[id][1] };
    if (id.startsWith('m-')) { const pays = id.slice(2); return { ...base, militaire: true, pays, arme: pays === 'US' ? ARME_US[p.id] || 'air' : null }; }
    if (/^[es]-/.test(id)) return { ...base, immat: id.slice(2) };
    return { ...base, code: id, nom: airlineName(id) };
  }

  return { FAMILLES, FLEET, PRIVEES, HELICOS, airlineName, orderFor };
})();
