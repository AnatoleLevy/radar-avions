// =====================================================================
//  Caractéristiques TYPIQUES des modèles d'avions courants
//  (valeurs arrondies du constructeur pour le modèle, pas pour un appareil
//  précis : le nombre de places dépend de chaque compagnie).
//  len = longueur (m), span = envergure (m), seats = places typiques,
//  range = autonomie (km), since = année de mise en service du modèle.
// =====================================================================
'use strict';

window.AIRCRAFT_TYPES = {
  // Airbus monocouloirs
  A318: { name: 'Airbus A318', len: 31.4, span: 34.1, engines: '2 réacteurs', seats: '107–132', range: 5700, since: 2003 },
  A319: { name: 'Airbus A319', len: 33.8, span: 35.8, engines: '2 réacteurs', seats: '124–156', range: 6900, since: 1996 },
  A320: { name: 'Airbus A320', len: 37.6, span: 35.8, engines: '2 réacteurs', seats: '150–180', range: 6100, since: 1988 },
  A321: { name: 'Airbus A321', len: 44.5, span: 35.8, engines: '2 réacteurs', seats: '185–220', range: 5900, since: 1994 },
  A19N: { name: 'Airbus A319neo', len: 33.8, span: 35.8, engines: '2 réacteurs', seats: '140–160', range: 6800, since: 2019 },
  A20N: { name: 'Airbus A320neo', len: 37.6, span: 35.8, engines: '2 réacteurs', seats: '165–194', range: 6300, since: 2016 },
  A21N: { name: 'Airbus A321neo', len: 44.5, span: 35.8, engines: '2 réacteurs', seats: '180–244', range: 7400, since: 2017 },
  BCS1: { name: 'Airbus A220-100', len: 35.0, span: 35.1, engines: '2 réacteurs', seats: '100–135', range: 6700, since: 2016 },
  BCS3: { name: 'Airbus A220-300', len: 38.7, span: 35.1, engines: '2 réacteurs', seats: '120–160', range: 6300, since: 2016 },
  // Airbus gros porteurs
  A332: { name: 'Airbus A330-200', len: 58.8, span: 60.3, engines: '2 réacteurs', seats: '220–270', range: 13400, since: 1998 },
  A333: { name: 'Airbus A330-300', len: 63.7, span: 60.3, engines: '2 réacteurs', seats: '250–300', range: 11700, since: 1994 },
  A339: { name: 'Airbus A330-900', len: 63.7, span: 64.0, engines: '2 réacteurs', seats: '260–300', range: 13300, since: 2018 },
  A343: { name: 'Airbus A340-300', len: 63.7, span: 60.3, engines: '4 réacteurs', seats: '250–300', range: 13500, since: 1993 },
  A346: { name: 'Airbus A340-600', len: 75.4, span: 63.5, engines: '4 réacteurs', seats: '320–380', range: 14400, since: 2002 },
  A359: { name: 'Airbus A350-900', len: 66.8, span: 64.8, engines: '2 réacteurs', seats: '300–350', range: 15000, since: 2015 },
  A35K: { name: 'Airbus A350-1000', len: 73.8, span: 64.8, engines: '2 réacteurs', seats: '350–410', range: 16100, since: 2018 },
  A388: { name: 'Airbus A380-800', len: 72.7, span: 79.8, engines: '4 réacteurs', seats: '480–575', range: 14800, since: 2007 },
  // Boeing
  B737: { name: 'Boeing 737-700', len: 33.6, span: 34.3, engines: '2 réacteurs', seats: '126–149', range: 6000, since: 1998 },
  B738: { name: 'Boeing 737-800', len: 39.5, span: 35.8, engines: '2 réacteurs', seats: '162–189', range: 5400, since: 1998 },
  B739: { name: 'Boeing 737-900', len: 42.1, span: 35.8, engines: '2 réacteurs', seats: '178–220', range: 5000, since: 2001 },
  B38M: { name: 'Boeing 737 MAX 8', len: 39.5, span: 35.9, engines: '2 réacteurs', seats: '162–200', range: 6500, since: 2017 },
  B39M: { name: 'Boeing 737 MAX 9', len: 42.2, span: 35.9, engines: '2 réacteurs', seats: '178–220', range: 6500, since: 2018 },
  B752: { name: 'Boeing 757-200', len: 47.3, span: 38.1, engines: '2 réacteurs', seats: '180–230', range: 7200, since: 1983 },
  B763: { name: 'Boeing 767-300', len: 54.9, span: 47.6, engines: '2 réacteurs', seats: '210–270', range: 11000, since: 1986 },
  B772: { name: 'Boeing 777-200', len: 63.7, span: 60.9, engines: '2 réacteurs', seats: '300–370', range: 13000, since: 1995 },
  B77W: { name: 'Boeing 777-300ER', len: 73.9, span: 64.8, engines: '2 réacteurs', seats: '360–400', range: 13600, since: 2004 },
  B788: { name: 'Boeing 787-8', len: 56.7, span: 60.1, engines: '2 réacteurs', seats: '240', range: 13500, since: 2011 },
  B789: { name: 'Boeing 787-9', len: 62.8, span: 60.1, engines: '2 réacteurs', seats: '290', range: 14000, since: 2014 },
  B78X: { name: 'Boeing 787-10', len: 68.3, span: 60.1, engines: '2 réacteurs', seats: '330', range: 11700, since: 2018 },
  B744: { name: 'Boeing 747-400', len: 70.7, span: 64.4, engines: '4 réacteurs', seats: '400–420', range: 13400, since: 1989 },
  B748: { name: 'Boeing 747-8', len: 76.3, span: 68.4, engines: '4 réacteurs', seats: '410–470', range: 14300, since: 2011 },
  // Jets régionaux et avions à hélices
  E170: { name: 'Embraer 170', len: 29.9, span: 26.0, engines: '2 réacteurs', seats: '70–78', range: 3900, since: 2004 },
  E190: { name: 'Embraer 190', len: 36.2, span: 28.7, engines: '2 réacteurs', seats: '96–114', range: 4500, since: 2005 },
  E195: { name: 'Embraer 195', len: 38.7, span: 28.7, engines: '2 réacteurs', seats: '100–124', range: 4200, since: 2006 },
  E290: { name: 'Embraer 190-E2', len: 36.3, span: 33.7, engines: '2 réacteurs', seats: '97–114', range: 5300, since: 2018 },
  E295: { name: 'Embraer 195-E2', len: 41.5, span: 35.1, engines: '2 réacteurs', seats: '120–146', range: 4800, since: 2019 },
  CRJ9: { name: 'Bombardier CRJ900', len: 36.2, span: 24.9, engines: '2 réacteurs', seats: '76–90', range: 2900, since: 2003 },
  AT45: { name: 'ATR 42-500', len: 22.7, span: 24.6, engines: '2 turbopropulseurs', seats: '48–50', range: 1300, since: 1995 },
  AT46: { name: 'ATR 42-600', len: 22.7, span: 24.6, engines: '2 turbopropulseurs', seats: '48–50', range: 1300, since: 2012 },
  AT75: { name: 'ATR 72-500', len: 27.2, span: 27.1, engines: '2 turbopropulseurs', seats: '68–74', range: 1500, since: 1997 },
  AT76: { name: 'ATR 72-600', len: 27.2, span: 27.1, engines: '2 turbopropulseurs', seats: '68–78', range: 1500, since: 2011 },
  DH8D: { name: 'De Havilland Dash 8-400', len: 32.8, span: 28.4, engines: '2 turbopropulseurs', seats: '68–90', range: 2000, since: 2000 },
  // Jets d'affaires long-courriers (autonomie avec 8 passagers, à la vitesse la plus économique)
  // Le Global 8000 est un Global 7500 amélioré : les autorités lui donnent le même modèle (BD-700-2A12), donc le même code sur la carte
  GL7T: { name: 'Bombardier Global 7500 ou 8000', len: 33.8, span: 31.7, engines: '2 réacteurs', seats: '8–19', range: 14260, since: 2018 },
  GL8T: { name: 'Bombardier Global 8000', len: 33.8, span: 31.7, engines: '2 réacteurs', seats: '8–19', range: 14800, since: 2025 },
  GLF6: { name: 'Gulfstream G650', len: 30.4, span: 30.4, engines: '2 réacteurs', seats: '8–19', range: 13000, since: 2012 },
  GA7C: { name: 'Gulfstream G700', len: 33.5, span: 31.4, engines: '2 réacteurs', seats: '8–19', range: 14350, since: 2024 },
  GA8C: { name: 'Gulfstream G800', len: 30.4, span: 31.4, engines: '2 réacteurs', seats: '8–19', range: 15190, since: 2025 },
};

// Longueur et envergure (en mètres, arrondies) d'autres types. Elles servent seulement à dessiner
// l'avion à la bonne taille dans la vue en 3D. Hélicoptères : longueur hors tout et diamètre du rotor.
window.AIRCRAFT_SIZES = Object.fromEntries(`
  A306 54.1 44.8, A30B 53.6 44.8, A310 46.7 43.9, A337 63.1 60.3, A3ST 56.2 44.8, A342 59.4 60.3, A345 67.9 63.5,
  B703 46.6 44.4, B712 37.8 28.4, B721 40.6 32.9, B722 46.7 32.9, B732 30.5 28.4, B733 33.4 28.9, B734 36.4 28.9, B735 31 28.9, B736 31.2 34.3,
  B37M 35.6 35.9, B3XM 43.8 35.9, B753 54.4 38.1, B762 48.5 47.6, B764 61.4 51.9, B741 70.7 59.6, B742 70.7 59.6, B743 70.7 59.6, B74S 56.3 59.6,
  BLCF 71.7 64.4, B773 73.9 60.9, B77L 63.7 64.8, B778 70.9 71.8, B779 76.7 71.8, MD11 61.6 52, DC10 55.6 50.4, L101 54.2 47.3,
  MD81 45.1 32.9, MD82 45.1 32.9, MD83 45.1 32.9, MD88 45.1 32.9, MD87 39.8 32.9, MD90 46.5 32.9, E135 26.3 20, E35L 26.3 21.2, E145 29.9 20,
  E75L 31.7 28.7, E75S 31.7 26, CRJ1 26.8 21.2, CRJ2 26.8 21.2, CRJ7 32.3 23.2, CRJX 39.1 26.2, F70 30.9 28.1, F100 35.5 28.1, SU95 29.9 27.8,
  A148 29.1 28.9, C919 38.9 35.8, AJ27 33.5 27.3, T204 46.1 41.8, IL96 55.3 60.1, IL62 53.1 43.2, IL76 46.6 50.5, A124 69.1 73.3,
  C17 53 51.8, C5M 75.5 67.9, K35R 41.5 39.9, E3TF 46.6 44.4, E3CF 46.6 44.4, B461 26.2 26.3, B462 28.6 26.3, B463 31 26.3, RJ70 26.2 26.3, RJ85 28.6 26.3, RJ1H 31 26.3,
  AT43 22.7 24.6, AT44 22.7 24.6, AT72 27.2 27.1, AT73 27.2 27.1, DH8A 22.3 25.9, DH8B 22.3 25.9, DH8C 25.7 27.4, SF34 19.7 21.4, SB20 27.3 24.8,
  JS31 14.4 15.9, JS32 14.4 15.9, JS41 19.3 18.3, D228 16.6 17, D328 21.1 21, J328 21.1 21, F27 25.1 29, F50 25.2 29, L410 14.4 20, DHC6 15.8 19.8, DHC7 24.5 28.4,
  B190 17.6 17.7, C208 12.7 15.9, C212 16.2 20.3, CN35 21.4 25.8, C295 24.5 25.8, C27J 22.7 28.7, AN24 23.5 29.2, AN26 23.8 29.2, AN12 33.1 38, E120 20 19.8, E110 15.1 15.3, ATP 26 30.6,
  A400 45.1 42.4, C130 29.8 40.4, C30J 29.8 40.4, C160 32.4 40, P3 35.6 30.4, L188 31.9 30.2, ATL2 31.6 37.4,
  C25A 14.5 15.2, C25B 15.6 16.3, C25C 16.3 15.5, C510 12.4 13.2, C525 13 14.3, C550 14.4 15.9, C560 14.9 15.9, C56X 16 17.2, C650 16.9 16.3, C680 19.4 19.3, C68A 19 22,
  C700 22.3 21, C750 22 19.4, CL30 20.9 19.5, CL35 20.9 21, CL60 20.9 19.6, GLEX 30.3 28.7, GL5T 29.5 28.7, GLF2 24.4 21, GLF3 25.3 23.7, GLF4 26.9 23.7, GLF5 29.4 28.5,
  G280 20.4 19.2, G150 17.3 16.9, F2TH 20.2 21.4, F900 20.2 21.4, FA50 18.5 18.9, FA7X 23.4 26.2, FA8X 24.5 26.3, FA6X 25.7 25.9, FA20 17.2 16.3, FA10 13.9 13.1,
  E50P 12.8 12.3, E55P 15.6 15.9, E545 19.7 21.5, E550 20.7 21.5, LJ35 14.8 12, LJ45 17.6 14.6, LJ60 17.9 13.4, LJ75 17.7 15.5, H25B 15.6 15.7, HDJT 13 12.1, PC24 16.8 17, BE40 14.8 13.3, SF50 9.4 11.8,
  BE20 13.4 16.6, BE30 13.4 16.6, B350 14.2 17.7, BE9L 10.8 15.3, P180 14.4 14, SW3 18.1 17.4, SW4 18.1 17.4, C421 11.1 12.5, C414 11.1 12.5, C404 12 14.1, C310 9.7 11.3, C340 10.5 11.6,
  PA31 9.9 12.4, PA34 8.7 11.9, PA44 8.4 11.8, DA42 8.6 13.4, DA62 9.2 14.6, BE58 9.1 11.5, BN2P 10.9 14.9, P68 9.6 12,
  PC12 14.4 16.3, PC6T 10.9 15.9, TBM7 10.6 12.7, TBM8 10.6 12.7, TBM9 10.7 12.8, C150 7.3 10.2, C152 7.3 10.2, C172 8.3 11, C182 8.8 11, C206 8.6 11, C210 8.6 11.2,
  P28A 7.3 10.8, PA46 8.8 13.1, P46T 9 13.1, SR20 7.9 11.7, SR22 7.9 11.7, S22T 7.9 11.7, DA40 8.1 11.9, DV20 7.2 10.8, DR40 7 8.7, BE36 8.4 10.2,
  C162 6.9 9.1, C170 7.6 11, C175 8 11, C177 8.4 10.8, C77R 8.4 10.8, C180 7.9 11, C185 7.8 11, C205 8.5 11.1, T206 8.6 11, C207 9.8 10.9, T210 8.6 11.2, P210 8.6 11.8, C72R 8.3 11, C82R 8.8 11, C82S 8.8 11, C82T 8.8 11, GLST 6.1 9.1, PA18 6.9 10.7, PA22 6.3 8.9, J3 6.8 10.7,
  P28B 7.5 10.8, P28R 7.5 10.8, P28T 8.3 10.8, PA32 8.4 11, P32R 8.5 11, P32T 8.9 11, AA1 5.9 7.5, AA5 6.7 9.6, BE23 7.8 10, BE24 7.8 10, PA38 7 10.4, TB20 7.7 10, TB10 7.6 10, TB9 7.6 10, COL4 7.7 11, COL3 7.7 11, LNC4 7.6 9.2, SIRA 6.6 9, PIAT 6.9 8.2,
  BE33 8.1 10.2, BE35 8 10.2, BT36 8.4 11.5, M20P 7.5 11, M20T 8.2 11, M20J 7.5 11, PA24 7.6 11, DA20 7.2 10.9, DA50 9.2 13.4, BE55 8.8 11.5, BE60 10.3 12, BE76 8.9 11.6, BE95 7.9 11.5, C303 9.3 11.9, C337 9.1 11.6, C335 10.5 11.6, C402 11.1 13.5, PA23 9.5 11.3, PA27 9.5 11.3, PA30 7.7 11, AEST 10.6 11.2,
  KODI 10.4 13.7, EPIC 10.9 13.1, DHC2 9.2 14.6, DHC3 12.8 17.7, GA8 9 12.4, M28 13.1 22.1, BN2T 10.9 14.9, BE10 12.2 14, BE9T 10.8 15.3, BE99 13.6 14, C441 11.9 15, C425 10.9 13.4, PAY1 10.6 13, PAY2 11 13, PAY3 13.2 14.5, AC90 13.5 15.9, MU2 12 11.9, E121 12.3 14.5,
  C500 13.3 14.4, C501 13.3 14.4, C551 14.4 15.9, C25M 16.3 15.5, PRM1 14 13.6, EA50 10.1 11.4, C55B 14.9 15.9, GL6T 30.3 28.7, GA5C 27.8 27.4, GA6C 29.3 29.9, GA4C 26.3 26.5, G200 18.9 17.7, GALX 18.9 17.7, ASTR 16.9 16.6, LJ31 14.8 13.3, LJ40 16.9 14.6, LJ55 16.8 13.4, LJ70 17.1 15.5, CL64 20.9 19.6, FA5X 25.2 25.9,
  A119 13 10.8, B505 12.9 11.5, B427 13 11.3, H500 9.4 8.1, MD52 9.8 8.3, EXPL 11.8 10.3, GAZL 12 10.5, SA34 12 10.5, R66 11.7 10.1, G2CA 8.3 7.2, B212 17.4 14.6, B222 15.2 12.8, UH1 17.4 14.6, LYNX 15.2 12.8, WILD 15.2 12.8, A189 17.6 14.6, EC25 19.5 16.2, H160 15.7 13.4, B429 13.1 11, EN28 8.9 9.8, S300 9.4 8.2, U2 19.2 31.4, B1 44.8 41.8, B2 21 52.4, B52 48.5 56.4,
  K35E 41.5 39.9, K35T 41.5 39.9, R135 41.5 39.9, C135 41.5 39.9, E6 46.6 45.2, B703 46.6 44.4, B707 44.1 39.9, E8 46.6 44.4, K46 50.5 48.1, KC46 50.5 48.1, E737 33.6 35.8,
  H64 17.7 14.6, TIGR 15.8 13, EC65 15.8 13, S70 19.8 16.4, PUMA 18.2 15, SA33 18.2 15, EH10 22.8 18.6, H53 26.9 22, H53S 30.2 24.1, MI8 25.2 21.3, MI17 25.2 21.3, CH47 30.1 18.3, V22 17.5 25.8,
  Q4 14.5 39.9, Q9 11 20.1, HRON 14 26, BTB2 6.5 12, A10 16.3 17.5, F14 19.1 19.5, F18 17.1 12.3, FA18 18.3 13.6, F5 14.4 8.1, M2000 14.4 9.1, MIR4 23.5 11.9, GRIF 14.1 8.4, J39 14.1 8.4, SB39 14.1 8.4,
  SU27 21.9 14.7, SU30 21.9 14.7, SU35 21.9 15.3, MG29 17.3 11.4, TORN 16.7 13.9, T45 12 9.4, ALPH 11.8 9.1, M345 9.8 8.5, L39 12.1 9.5, L159 12.7 9.5, K8 11.6 9.6, MB339 11 10.9,
  F16 15 10, F15 19.4 13.1, F18H 17.1 12.3, F18S 18.3 13.6, F35 15.7 10.7, F22 18.9 13.6, EUFI 16 11, RFAL 15.3 10.9, MIR2 14.4 9.1, TOR 16.7 13.9, HAWK 11.9 9.4, M346 11.5 9.7, T38 14.1 7.7, AJET 11.8 9.1,
  PC21 11.2 9.1, PC7 9.8 10.4, PC9 10.2 10.1, TEX2 10.2 10.2,
  EC35 12.2 10.2, EC45 13.6 11, A139 16.7 13.8, AS50 12.9 10.7, EC30 12.6 10.7, A109 13 11, A169 14.7 12.1, EC75 18.1 14.8, S76 16 13.4, S92 20.9 17.2, H60 19.8 16.4, R44 11.7 10.1, R22 8.8 7.7,
  B06 11.8 10.2, B407 12.6 10.7, B412 17.1 14, B429 13.1 11, NH90 19.6 16.3, AS65 13.7 11.9, AS32 18.7 15.6, EC55 14.3 12.6, EC20 11.5 10, H47 30.1 18.3
`.trim().split(/,\s*/).map((l) => { const [type, len, span] = l.split(' '); return [type, { len: Number(len), span: Number(span) }]; }));

// Préfixe d'immatriculation -> pays (codes de nationalité de l'OACI).
// Sert quand la base de données ne précise pas le pays d'immatriculation.
window.REG_PREFIXES = [
  ['F-', 'France'], ['G-', 'Royaume-Uni'], ['D-', 'Allemagne'], ['EC-', 'Espagne'], ['EI-', 'Irlande'],
  ['HB-', 'Suisse'], ['OO-', 'Belgique'], ['PH-', 'Pays-Bas'], ['I-', 'Italie'], ['CS-', 'Portugal'],
  ['LX-', 'Luxembourg'], ['OE-', 'Autriche'], ['SE-', 'Suède'], ['LN-', 'Norvège'], ['OY-', 'Danemark'],
  ['OH-', 'Finlande'], ['TF-', 'Islande'], ['SP-', 'Pologne'], ['OK-', 'Tchéquie'], ['OM-', 'Slovaquie'],
  ['HA-', 'Hongrie'], ['YR-', 'Roumanie'], ['LZ-', 'Bulgarie'], ['SX-', 'Grèce'], ['TC-', 'Turquie'],
  ['9H-', 'Malte'], ['5B-', 'Chypre'], ['9A-', 'Croatie'], ['S5-', 'Slovénie'], ['YU-', 'Serbie'],
  ['YL-', 'Lettonie'], ['LY-', 'Lituanie'], ['ES-', 'Estonie'], ['UR-', 'Ukraine'], ['RA-', 'Russie'],
  ['M-', 'Île de Man'], ['2-', 'Guernesey'], ['VP-B', 'Bermudes'], ['VQ-B', 'Bermudes'], ['VP-C', 'Îles Caïmans'],
  ['4X-', 'Israël'], ['A6-', 'Émirats arabes unis'], ['A7-', 'Qatar'], ['HZ-', 'Arabie saoudite'], ['A4O-', 'Oman'],
  ['A9C-', 'Bahreïn'], ['9K-', 'Koweït'], ['JY-', 'Jordanie'], ['OD-', 'Liban'], ['SU-', 'Égypte'],
  ['CN-', 'Maroc'], ['7T-', 'Algérie'], ['TS-', 'Tunisie'], ['ET-', 'Éthiopie'], ['5Y-', 'Kenya'], ['ZS-', 'Afrique du Sud'],
  ['C-', 'Canada'], ['XA-', 'Mexique'], ['XB-', 'Mexique'], ['PP-', 'Brésil'], ['PR-', 'Brésil'], ['PS-', 'Brésil'],
  ['PT-', 'Brésil'], ['LV-', 'Argentine'], ['CC-', 'Chili'], ['HK-', 'Colombie'], ['JA', 'Japon'], ['HL', 'Corée du Sud'],
  ['B-', 'Chine, Taïwan, Hong Kong ou Macao'], ['VT-', 'Inde'], ['9V-', 'Singapour'], ['9M-', 'Malaisie'], ['HS-', 'Thaïlande'],
  ['PK-', 'Indonésie'], ['RP-', 'Philippines'], ['VN-', 'Viêt Nam'], ['VH-', 'Australie'], ['ZK-', 'Nouvelle-Zélande'],
  ['N', 'États-Unis'],
];
