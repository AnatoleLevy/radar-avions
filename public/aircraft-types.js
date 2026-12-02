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
};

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
