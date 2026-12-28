// =====================================================================
//  Simulateur de vol : le porte-avions
//
//  Navire inventé, posé au large de Nice. Il n'a pas la position d'un vrai bateau : les porte-avions ne la donnent pas.
//  Ses dimensions sont celles d'un porte-avions de 260 m : piste oblique de 198 m, catapulte de 75 m, trois brins d'arrêt.
//  Modèle fait ici, à la main : aucun fichier à charger.
//
//  Repère du navire, en mètres : X vers tribord (la droite), Y vers l'avant depuis la poupe, Z au-dessus de la mer.
//  Repère de la piste oblique : u le long de l'axe depuis la poupe, c vers la droite.
// =====================================================================
'use strict';

window.PORTEAVIONS = (function () {
  const RAD = Math.PI / 180, H = 18, L = 262;
  const CODE = 'PONT', LAT = 43.588, LON = 7.322, CAP = 348.5, BIAIS = 8.5; // le navire marche vers la côte : Nice et les Alpes sont droit devant
  const PISTE = { x: 4, y: 3, L: 198, larg: 21 }, BRINS = [46, 58, 70], VISE = 65, PENTE = 4, CATA = { x: 3.5, y: 172, L: 75 };
  const CONTOUR = [[14, 0], [17, 12], [22, 60], [31, 74], [31, 214], [24, 224], [13, 262], [-9, 262], [-17, 222], [-20, 215], [-37.5, 209], [-37.5, 84], [-30, 66], [-17, 30], [-14, 0]];
  const ILOT = { x0: 20, x1: 30.5, y0: 138, y1: 178, h: 17 };
  const sb = Math.sin(BIAIS * RAD), cb = Math.cos(BIAIS * RAD), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u;
  // De la piste oblique au navire, et retour
  const navire = (u, c) => [PISTE.x - u * sb + c * cb, PISTE.y + u * cb + c * sb];
  const oblique = (X, Y) => { const x = X - PISTE.x, y = Y - PISTE.y; return [-x * sb + y * cb, x * cb + y * sb]; };
  function dedans(X, Y) {
    let d = false;
    for (let i = 0, j = CONTOUR.length - 1; i < CONTOUR.length; j = i++) { const [a, b] = CONTOUR[i], [e, f] = CONTOUR[j]; if (b > Y !== f > Y && X < ((e - a) * (Y - b)) / (f - b) + a) d = !d; }
    return d;
  }
  // Ce que l'avion peut heurter au-dessus du pont : l'îlot et son mât
  const heurte = (X, Y, Z) => (X > ILOT.x0 && X < ILOT.x1 && Y > ILOT.y0 && Y < ILOT.y1 && Z < H + ILOT.h) || (Math.hypot(X - 25, Y - 158) < 3 && Z < H + 34);

  // Fiche d'aéroport, comme celles de pistes.json : le reste du simulateur le traite comme une piste de plus
  function lieu() {
    const R = 6371008.8, cap = (CAP - BIAIS) * RAD, k = PISTE.L / R / RAD, la = LAT + Math.cos(cap) * k, lo = LON + (Math.sin(cap) * k) / Math.cos(LAT * RAD);
    return { code: CODE, iata: '', ville: 'Porte-avions', nom: 'En mer, au large de Nice', pays: '', taille: 1, alt: H, pont: true, bulletin: 'LFMN', lat: (LAT + la) / 2, lon: (LON + lo) / 2, t: ' porte avions en mer au large de nice catapulte appontage ', pistes: [['34', '16', LAT, LON, la, lo, PISTE.larg, 0, 0, 0]] };
  }

  // ---------------------------------------------------------------------
  // Peinture du pont
  // ---------------------------------------------------------------------
  const X0 = -40, LX = 74;
  function pont(k) {
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(LX * k), height: Math.round(L * k) }), x = c.getContext('2d');
    x.fillStyle = '#4a4d4f'; x.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 26000; i++) { const v = 52 + Math.random() * 44; x.fillStyle = `rgba(${v},${v + 1},${v + 3},.3)`; x.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * k * 0.3, 1 + Math.random() * k * 0.5); }
    x.setTransform(k, 0, 0, -k, -X0 * k, L * k); // désormais, en mètres dans le repère du navire
    for (let i = 0; i < 90; i++) { const X = -34 + Math.random() * 62, Y = Math.random() * L, r = 1 + Math.random() * 6, g = x.createRadialGradient(X, Y, 0, X, Y, r); const v = Math.random() > 0.6 ? 90 : 22; g.addColorStop(0, `rgba(${v},${v},${v - 2},.16)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = g; x.fillRect(X - r, Y - r, 2 * r, 2 * r); }
    x.strokeStyle = 'rgba(20,21,23,.28)'; x.lineWidth = 0.07; for (let Y = 12; Y < L; Y += 12) { x.beginPath(); x.moveTo(-40, Y); x.lineTo(34, Y); x.stroke(); } for (let X = -36; X < 34; X += 9) { x.beginPath(); x.moveTo(X, 0); x.lineTo(X, L); x.stroke(); }
    x.fillStyle = 'rgba(16,17,18,.55)'; for (let Y = 3; Y < L; Y += 4) for (let X = -36; X < 32; X += 4) { x.beginPath(); x.arc(X, Y, 0.13, 0, 7); x.fill(); } // points d'attache des avions
    const trait = (P, larg, coul, dash = []) => { x.strokeStyle = coul; x.lineWidth = larg; x.setLineDash(dash); x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); x.setLineDash([]); };
    const o = (u, c0) => navire(u, c0), blanc = '#d9dbd8', w = PISTE.larg / 2;
    // Gomme laissée par les pneus, autour des brins et dans l'axe
    for (let i = 0; i < 70; i++) { const u = 36 + Math.random() * 46, c0 = (Math.random() > 0.5 ? 1 : -1) * (1.35 + Math.random() * 0.8) + (Math.random() - 0.5) * 2.4; trait([o(u, c0), o(u + 8 + Math.random() * 70, c0 * 0.9)], 0.26, 'rgba(14,14,15,.2)'); }
    // Piste oblique
    trait([o(0, -w), o(PISTE.L + 6, -w)], 0.8, blanc); trait([o(0, w), o(PISTE.L + 1, w)], 0.8, blanc);
    trait([o(1, 0), o(PISTE.L, 0)], 0.9, blanc, [9, 5]); trait([o(0, -w), o(0, w)], 0.9, blanc);
    trait([o(6, w + 1.6), o(PISTE.L - 4, w + 1.6)], 0.45, '#c33b2c', [2, 2]); trait([o(8, w + 1.6), o(PISTE.L - 4, w + 1.6)], 0.45, blanc, [2, 2]); // limite à ne pas dépasser pour les avions garés
    // Catapultes : rail entre deux bandes claires, et déflecteur derrière
    const rail = (P, Q) => { trait([P, Q], 1.7, '#6b6f71'); trait([P, Q], 0.95, '#2b2d2f'); trait([P, Q], 0.16, '#8d9193'); };
    rail([CATA.x, CATA.y - 2], [CATA.x, CATA.y + CATA.L + 5]); rail(o(96, -3.4), o(176, -3.4));
    trait([[CATA.x - 6.5, CATA.y - 8], [CATA.x - 6.5, L - 3]], 0.3, '#d8b43a', [3, 3]); trait([[CATA.x + 6.5, CATA.y - 8], [CATA.x + 6.5, L - 3]], 0.3, '#d8b43a', [3, 3]);
    // Ascenseurs
    for (const Y of [84, 109]) { x.strokeStyle = '#d8b43a'; x.lineWidth = 0.35; x.setLineDash([1.6, 1.1]); x.strokeRect(18.5, Y, 12, 19); x.setLineDash([]); x.fillStyle = 'rgba(20,20,22,.12)'; x.fillRect(18.5, Y, 12, 19); }
    // Lettres du navire, à l'avant, lisibles en arrivant
    const ecrit = (t, X, Y, h, coul) => { x.save(); x.translate(X, Y); x.scale(1, -1); x.fillStyle = coul; x.font = `700 ${h}px "IBM Plex Sans", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 0, 0); x.restore(); };
    ecrit('RA', -6.6, 247, 9, blanc); ecrit('1', CATA.x + 3.6, CATA.y - 4, 3, '#d8b43a');
    for (const [X, Y] of [[-12, 214], [15, 214]]) { x.strokeStyle = blanc; x.lineWidth = 0.4; x.beginPath(); x.arc(X, Y, 4.6, 0, 7); x.stroke(); } // hélicoptères
    x.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }

  // ---------------------------------------------------------------------
  // Le navire en 3D
  // ---------------------------------------------------------------------
  function construit(THREE, { p, meteo, mobile, feux }) {
    const g = new THREE.Group(), corps = new THREE.Group(), jette = [], garde = (o) => { jette.push(o); return o; };
    corps.rotation.z = -CAP * RAD; corps.position.set(...(() => { const c = Math.cos(CAP * RAD), s = Math.sin(CAP * RAD); return [-(PISTE.x * c + PISTE.y * s), -(-PISTE.x * s + PISTE.y * c), 0]; })());
    g.add(corps);
    // La brume du moment s'ajoute à la lumière du soleil et du ciel
    const brume = (mat) => {
      if (!meteo) return mat;
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, meteo.partages());
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMeteo;').replace('#include <project_vertex>', '#include <project_vertex>\nvMeteo = (modelMatrix * vec4(transformed, 1.)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${METEO3D.GLSL.REGLAGES} ${METEO3D.GLSL.AIR}\nvarying vec3 vMeteo;`).replace('#include <fog_fragment>', '{ vec3 o = vMeteo + mPhareP; float l = max(length(o), .01); gl_FragColor.rgb = mix(mVoile(o / l), gl_FragColor.rgb, exp(-mTau(o.z, l))); }');
      };
      mat.customProgramCacheKey = () => 'meteo-navire'; mat.fog = false; return mat;
    };

    // ----- Tôles : tout est rassemblé en un seul objet, une couleur par point -----
    const P = [], N = [], C = [], col = new THREE.Color(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vn = new THREE.Vector3();
    const tri = (a, b, c, q) => { va.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); vb.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); vn.crossVectors(va, vb).normalize(); for (const s of [a, b, c]) { P.push(...s); N.push(vn.x, vn.y, vn.z); C.push(q.r, q.g, q.b); } };
    const quad = (a, b, c, d, coul) => { const q = new THREE.Color(coul); tri(a, b, c, q); tri(a, c, d, q); };
    const pose = (geo, m, coul) => { const G = geo.index ? geo.toNonIndexed() : geo, A = G.attributes, n = new THREE.Matrix3().getNormalMatrix(m); col.set(coul); for (let i = 0; i < A.position.count; i++) { va.fromBufferAttribute(A.position, i).applyMatrix4(m); vn.fromBufferAttribute(A.normal, i).applyMatrix3(n).normalize(); P.push(va.x, va.y, va.z); N.push(vn.x, vn.y, vn.z); C.push(col.r, col.g, col.b); } geo.dispose(); if (G !== geo) G.dispose(); };
    const M4 = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    const boite = (x0, x1, y0, y1, z0, z1, coul, rz = 0) => pose(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), M4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, rz), coul);
    const tube = (x, y, z0, z1, r0, r1, coul, n = 10) => pose(new THREE.CylinderGeometry(r1, r0, z1 - z0, n), M4(x, y, (z0 + z1) / 2, Math.PI / 2), coul); // debout
    const boule = (x, y, z, r, coul) => pose(new THREE.SphereGeometry(r, 18, 12), M4(x, y, z), coul);
    const gris = '#878e94', clair = '#9aa1a6', fonce = '#5d6368', noir = '#22262a';

    // Coque : largeur à la flottaison, puis au milieu, puis le bord du pont
    const bord = (Y, cote) => { let v = 0; for (let i = 0, n = CONTOUR.length; i < n; i++) { const [a, b] = CONTOUR[i], [e, f] = CONTOUR[(i + 1) % n]; if ((b <= Y && f >= Y || f <= Y && b >= Y) && b !== f) { const X = a + ((e - a) * (Y - b)) / (f - b); if (cote > 0 ? X > v : X < v) v = X; } } return v; };
    const eau = (Y) => 15.7 * Math.min(1, Math.max(0, (L - 6 - Y) / 78) ** 0.72, 0.72 + Math.max(0, Y - 7) / 90), milieu = (Y) => 16.6 * Math.min(1, Math.max(0, (L - 1 - Y) / 62) ** 0.6, 0.8 + Y / 110), S = [];
    for (let Y = 0; Y <= L; Y += Y > 200 || Y < 30 ? 4 : 8) S.push(Math.min(Y, L)); if (S[S.length - 1] !== L) S.push(L);
    for (let i = 0; i < S.length - 1; i++) for (const c of [1, -1]) {
      const [a, b] = [S[i], S[i + 1]], K = (Y) => [[c * eau(Y), Math.min(Y, L - 6), 0], [c * eau(Y) * 1.005, Math.min(Y, L - 6), 1.3], [c * milieu(Y), Math.min(Y, L - 1), 9.5], [bord(clamp(Y, 0.5, L - 0.5), c) * 0.985, Y, 14.6]], A = K(a), B = K(b), q = c > 0 ? (e, f, h, j, k) => quad(e, f, h, j, k) : (e, f, h, j, k) => quad(j, h, f, e, k);
      q(A[0], B[0], B[1], A[1], noir); q(A[1], B[1], B[2], A[2], gris); q(A[2], B[2], B[3], A[3], '#7b8288');
    }
    for (const z of [[0, 1.3], [1.3, 9.5], [9.5, 14.6]]) { const l = (h) => (h > 14 ? 13.9 : h > 9 ? milieu(0) : eau(0)); quad([l(z[0]), 0, z[0]], [l(z[1]), 0, z[1]], [-l(z[1]), 0, z[1]], [-l(z[0]), 0, z[0]], z[0] ? '#80878d' : noir); }
    for (let i = 0; i < CONTOUR.length; i++) { const [a, b] = CONTOUR[i], [e, f] = CONTOUR[(i + 1) % CONTOUR.length]; quad([a, b, 14.6], [e, f, 14.6], [e, f, H], [a, b, H], clair); quad([a, b, H - 0.5], [e, f, H - 0.5], [e, f, H - 0.35], [a, b, H - 0.35], fonce); }
    boite(-0.6, 0.6, -0.12, 0.1, 2, H, '#d9dbd8'); // ligne blanche verticale à la poupe : elle prolonge l'axe
    for (const [Y, l] of [[40, 9], [96, 14], [150, 18], [196, 10]]) { boite(-34, -28, Y, Y + l, 9, 14.6, '#737a80'); boite(24, 29, Y + 6, Y + 6 + l * 0.8, 9.4, 14.6, '#737a80'); }
    for (const Y of [88, 113]) boite(31, 31.5, Y, Y + 12, 8.5, 14.2, noir); // ouvertures du hangar
    for (let Y = 20; Y < 250; Y += 9) for (const c of [1, -1]) if (Math.abs(bord(Y, c)) > 5) boite(Math.min(bord(Y, c), bord(Y, c) + c * 1.1), Math.max(bord(Y, c), bord(Y, c) + c * 1.1), Y, Y + 7.5, H - 1.15, H - 1.05, '#6c7277'); // filets au bord du pont

    // Îlot
    const { x0, x1, y0, y1 } = ILOT;
    boite(x0, x1, y0, y1, H, H + 6.4, gris); boite(x0 + 0.6, x1 - 0.4, y0 + 3, y1 - 5, H + 6.4, H + 10.6, clair); boite(x0 - 1, x1 + 0.4, y1 - 17, y1 - 4.5, H + 10.6, H + 14.2, gris); boite(x0 + 1, x1 - 1.5, y0 + 6, y1 - 18, H + 10.6, H + 13, gris);
    boite(x0 - 1.12, x1 + 0.52, y1 - 16.6, y1 - 4.38, H + 12, H + 13.1, '#12181d'); boite(x0 + 0.48, x1 - 0.28, y1 - 13, y1 - 4.9, H + 8.4, H + 9.4, '#12181d'); boite(x0 + 0.9, x1 - 1.4, y0 + 5.9, y0 + 14, H + 11.3, H + 12.1, '#12181d'); // vitres des passerelles
    boite(x0 - 0.6, x1 + 0.2, y1 - 17.4, y1 - 4.2, H + 14.2, H + 14.5, fonce);
    for (let i = 0; i < 9; i++) boite(x0 - 0.06, x0 + 0.02, y0 + 3 + i * 3.8, y0 + 3.9 + i * 3.8, H + 0.1, H + 2.2, i % 3 ? '#6c7277' : '#3a3f44'); // portes
    for (const z of [2.6, 5]) for (let Y = y0 + 1.5; Y < y1 - 2; Y += 3.1) if (Math.random() < 0.72) boite(x0 - 0.05, x0 + 0.02, Y, Y + 0.62, H + z, H + z + 0.62, '#1a2127'); // hublots
    for (const [a, b, z, l] of [[y0 + 0.4, y1 - 0.4, 6.4, 0.9], [y0 + 3, y1 - 5, 10.6, 0.8]]) { boite(x0 - l, x0 + 0.3, a, b, H + z - 0.12, H + z, fonce); for (let Y = a; Y < b; Y += 1.6) boite(x0 - l, x0 - l + 0.05, Y, Y + 0.05, H + z, H + z + 1.05, '#c3c8cb'); for (const h of [0.55, 1.05]) boite(x0 - l, x0 - l + 0.05, a, b, H + z + h - 0.04, H + z + h, '#c3c8cb'); } // coursives et garde-corps
    for (let i = 0; i < 7; i++) { const Y = y0 + 2 + Math.random() * (y1 - y0 - 6), h = 1 + Math.random() * 3; boite(x0 - 0.35, x0 + 0.02, Y, Y + 0.5 + Math.random() * 1.6, H + h, H + h + 0.5 + Math.random() * 0.9, i % 2 ? '#7a8187' : '#9aa1a6'); } // coffrets
    for (const [Y, l] of [[y0 + 14, 5.6], [y0 + 27, 5.6]]) for (let z = 0.4; z < l; z += 0.42) boite(x0 - 0.22, x0 - 0.17, Y, Y + 0.5, H + z, H + z + 0.05, '#c3c8cb'); // échelles
    boite(23, 28.5, y0 + 9, y0 + 17, H + 13, H + 18.5, '#4a5055'); boite(23.4, 28.1, y0 + 9.4, y0 + 16.6, H + 18.5, H + 18.7, '#16191c'); // cheminée
    tube(25, 158, H + 13, H + 27, 1.5, 0.8, clair, 8); tube(25, 158, H + 27, H + 36, 0.45, 0.14, clair, 6); // mât
    for (const [z, l] of [[19, 5.5], [23, 4.4], [27, 3.2]]) { boite(25 - l, 25 + l, 157.8, 158.2, H + z, H + z + 0.35, fonce); boite(24.8, 25.2, 158 - l * 0.6, 158 + l * 0.6, H + z, H + z + 0.35, fonce); }
    boule(25.2, 171.5, H + 17.2, 2.5, '#c9ced2'); boule(22.4, 149, H + 14.6, 1.5, '#c9ced2'); boule(28.4, 146.5, H + 14.4, 1.3, '#c9ced2'); boule(25, 141, H + 9, 1.7, '#c9ced2');
    for (const [X, Y] of [[21, 176], [29.6, 175], [21.2, 141]]) tube(X, Y, H + 10, H + 21, 0.09, 0.04, '#d5d8da', 5);
    // Matériel du pont : grue, tracteurs jaunes, chariots
    boite(27, 29.5, 188, 192, H, H + 3.4, '#c9a32b'); boite(27.9, 28.6, 178.5, 190, H + 3.4, H + 4, '#c9a32b', 0.1);
    for (const [X, Y, r] of [[16.5, 131, 0.3], [18.2, 183, 1.2], [-15, 226, 0.6], [23, 72, 0]]) { boite(X - 0.9, X + 0.9, Y - 1.7, Y + 1.7, H + 0.3, H + 1.1, '#cfae2e', r); boite(X - 0.7, X + 0.7, Y - 0.2, Y + 1.2, H + 1.1, H + 1.5, '#2a2d30', r); }
    // Marins : gilets de couleur selon leur métier, comme sur un vrai pont
    const marin = (X, Y, coul, bras = 0) => { boite(X - 0.17, X + 0.17, Y - 0.12, Y + 0.12, H, H + 0.85, '#1f2b3d'); boite(X - 0.24, X + 0.24, Y - 0.14, Y + 0.14, H + 0.85, H + 1.5, coul); boule(X, Y, H + 1.66, 0.16, coul); if (bras) { boite(X - 0.8, X - 0.24, Y - 0.06, Y + 0.06, H + 1.36, H + 1.48, coul); boite(X + 0.24, X + 0.8, Y - 0.06, Y + 0.06, H + 1.36, H + 1.48, coul); } };
    marin(CATA.x + 8.5, CATA.y + 9, '#e2c02c', 1); marin(CATA.x + 9.6, CATA.y + 7.6, '#e2c02c'); marin(CATA.x - 8.5, CATA.y + 3, '#3c9a4b'); marin(CATA.x - 9.4, CATA.y + 1.6, '#3c9a4b'); marin(CATA.x + 9, CATA.y - 6, '#c23b2e'); marin(17.5, 127, '#2f62b5'); marin(18.6, 128.4, '#7b4b2a'); marin(-31.5, 70, '#e8e8e6', 1); marin(-32.4, 71.6, '#e8e8e6'); marin(19, 100, '#3c9a4b'); marin(16.8, 186, '#2f62b5');
    // Optique d'appontage, à bâbord
    const [ox, oy] = [-33.6, 66]; boite(ox - 3.4, ox + 3.4, oy - 0.3, oy + 0.5, H + 1.1, H + 1.5, fonce); boite(ox - 0.6, ox + 0.6, oy - 0.3, oy + 0.5, H + 0.2, H + 3.2, noir); boite(ox - 4, ox + 4, oy - 1, oy + 5, H - 0.6, H, fonce);

    const Gt = garde(new THREE.BufferGeometry()); Gt.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); Gt.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); Gt.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    const toles = new THREE.Mesh(Gt, garde(brume(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12, side: THREE.DoubleSide })))); corps.add(toles);

    // ----- Pont peint -----
    const image = garde(new THREE.CanvasTexture(pont(mobile ? 8 : 15))); image.colorSpace = THREE.SRGBColorSpace; image.anisotropy = 12;
    const forme = new THREE.Shape(CONTOUR.map(([X, Y]) => new THREE.Vector2(X, Y))), Gp = garde(new THREE.ShapeGeometry(forme)), uv = Gp.attributes.uv, po = Gp.attributes.position;
    for (let i = 0; i < po.count; i++) uv.setXY(i, (po.getX(i) - X0) / LX, po.getY(i) / L);
    const dessus = new THREE.Mesh(Gp, garde(brume(new THREE.MeshStandardMaterial({ map: image, roughness: 0.86, metalness: 0.02 })))); dessus.position.z = H + 0.01; dessus.receiveShadow = true; corps.add(dessus);

    // Lettres sur la tour
    const lettres = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), xl = lettres.getContext('2d'); xl.fillStyle = '#e3e5e2'; xl.font = '700 118px "IBM Plex Sans", system-ui, sans-serif'; xl.textAlign = 'center'; xl.textBaseline = 'middle'; xl.fillText('RA', 128, 70);
    const tl = garde(new THREE.CanvasTexture(lettres)); tl.colorSpace = THREE.SRGBColorSpace; tl.anisotropy = 8;
    const nom = new THREE.Mesh(garde(new THREE.PlaneGeometry(6, 3)), garde(brume(new THREE.MeshStandardMaterial({ map: tl, transparent: true, roughness: 0.7 })))); nom.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0))); // lisible depuis la piste nom.position.set(x0 + 0.52, y1 - 24, H + 8.7); corps.add(nom);

    // ----- Pièces qui bougent : radars, déflecteur, brins -----
    const piece = (w, l, h, coul, rug = 0.6) => new THREE.Mesh(garde(new THREE.BoxGeometry(w, l, h)), garde(brume(new THREE.MeshStandardMaterial({ color: coul, roughness: rug }))));
    const radar = piece(6.4, 0.5, 1.9, '#6d747a'), radar2 = piece(3.6, 0.35, 0.8, '#8c9399'); radar.position.set(25, 158, H + 22); radar2.position.set(25, 171.5, H + 20.4); corps.add(radar, radar2);
    const volet = new THREE.Group(), plaque = piece(9.6, 0.25, 4.4, '#5b5a57', 0.85); plaque.position.z = 2.2; volet.add(plaque); volet.position.set(CATA.x, CATA.y - 11, H + 0.02); volet.rotation.x = Math.PI / 2; corps.add(volet);
    const cable = garde(new THREE.CylinderGeometry(0.045, 0.045, 1, 6).rotateX(Math.PI / 2)), acier = garde(brume(new THREE.MeshStandardMaterial({ color: '#b9bcbd', roughness: 0.5, metalness: 0.5 }))), haut = new THREE.Vector3(0, 0, 1);
    const brins = BRINS.map((u) => [-1, 1].map((c) => { const m = new THREE.Mesh(cable, acier); m.frustumCulled = false; corps.add(m); return { m, u, c }; }));
    const tends = ({ m, u, c }, vers) => { const [a, b] = navire(u, c * (PISTE.larg / 2 + 2)), d = va.set(vers[0] - a, vers[1] - b, vers[2] - (H + 0.12)); m.position.set((a + vers[0]) / 2, (b + vers[1]) / 2, (H + 0.12 + vers[2]) / 2); m.scale.z = d.length(); m.quaternion.setFromUnitVectors(haut, d.normalize()); };
    const repos = (i) => { const [X, Y] = navire(BRINS[i], 0); for (const b of brins[i]) tends(b, [X, Y, H + 0.12]); };
    [0, 1, 2].forEach(repos);

    // ----- Lumières : piste, bords, et l'optique (boule orange entre deux rangées vertes) -----
    const F = { p: [], c: [], t: [] }, feu = (X, Y, Z, c, t) => { F.p.push(X, Y, Z); F.c.push(...c); F.t.push(t); }, w = PISTE.larg / 2;
    for (let u = 0; u <= PISTE.L; u += 9) { feu(...navire(u, 0), H + 0.12, [1, 0.95, 0.85], -0.42); for (const c of [-w, w]) feu(...navire(u, c), H + 0.12, [1, 0.94, 0.8], -0.5); }
    for (let i = -4; i <= 4; i++) feu(...navire(0, (i / 4) * w), H + 0.15, [0.2, 1, 0.5], -0.6);
    for (let i = 1; i <= 5; i++) feu(0, -0.2, H - 1 - i * 2.4, [1, 0.25, 0.15], -0.7); // ligne rouge à la poupe
    for (const [X, Y, Z] of [[25, 158, H + 36.4], [25, 141, H + 11]]) feu(X, Y, Z, [1, 0.25, 0.2], -0.8);
    for (const c of [-1, 1]) for (let i = 1; i <= 4; i++) feu(ox + c * (0.8 + i * 0.75), oy - 0.5, H + 1.7, [0.15, 1, 0.45], 1.6);
    const iBoule = F.t.length; feu(ox, oy - 0.5, H + 1.7, [1, 0.62, 0.1], 2.4);
    const Gf = garde(new THREE.BufferGeometry()); Gf.setAttribute('position', new THREE.Float32BufferAttribute(F.p, 3)); Gf.setAttribute('color', new THREE.Float32BufferAttribute(F.c, 3)); Gf.setAttribute('t', new THREE.Float32BufferAttribute(F.t, 1));
    garde(feux); const pts = new THREE.Points(Gf, feux); pts.frustumCulled = false; pts.renderOrder = -7; corps.add(pts);

    // ----- Sillage et écume : le navire avance -----
    const us = { t: { value: 0 }, lum: { value: 1 } }, Ge = garde(new THREE.PlaneGeometry(260, 1500)), me = garde(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: us,
      vertexShader: 'varying vec2 q; varying float d; void main() { q = position.xy + vec2(0., -470.); vec4 e = modelViewMatrix * vec4(position, 1.); d = -e.z; gl_Position = projectionMatrix * e; }',
      fragmentShader: `uniform float t, lum; varying vec2 q; varying float d;
        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main() { float y = q.y, x = abs(q.x), a = 0.; vec2 s = vec2(q.x, y + t * 10.); float b = n(s * .16) * .5 + n(s * .41 + 9.) * .3 + n(s * 1.1 + 3.) * .2;
          if (y < 6.) { float r = 6. - y, l = 14. + r * .05; a = smoothstep(l * 1.15, l * .55, x) * exp(-r / 420.) * smoothstep(.3, .62, b) * .95 + smoothstep(l, 0., x) * exp(-r / 700.) * .22; }
          float bord = 15.8 * min(1., min(pow(max(0., (256. - y) / 78.), .72), .72 + max(0., y - 7.) / 90.)); if (y > -4. && y < 262.) a = max(a, smoothstep(7. + 5. * smoothstep(120., 255., y), 0., x - bord) * smoothstep(.36, .62, b + .1 * smoothstep(200., 256., y)) * .9);
          float v = abs(x - 14. - (252. - y) * .16); if (y < 252. && y > -700.) a = max(a, smoothstep(5. + (252. - y) * .02, 0., v) * smoothstep(.42, .66, b) * exp(-(252. - y) / 330.) * .75);
          gl_FragColor = vec4(vec3(.93, .97, 1.) * lum, a * smoothstep(9000., 2500., d)); }` }));
    const ecume = new THREE.Mesh(Ge, me); ecume.position.set(0, -470, 0.25); ecume.renderOrder = -8; ecume.frustumCulled = false; corps.add(ecume);

    g.traverse((o) => o.layers.set(2)); // dessiné à part (voir suivi3d.js)
    let leve = 0, pris = -1; const gares = [];
    return {
      g, jette,
      // Avions garés : des copies d'un modèle déjà chargé, posées sur le pont. pattes : hauteur du centre au-dessus des roues
      gare(root, pattes, places = [[23.5, 90, -52], [24, 116, -52], [23, 200, -128], [-26, 96, 62]]) {
        for (const [X, Y, a] of places) { const o = new THREE.Group(); o.matrixAutoUpdate = false; const s = Math.sin(a * RAD), c = Math.cos(a * RAD); o.matrix.makeBasis(new THREE.Vector3(-c, s, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(s, c, 0)).setPosition(X, Y, H + pattes); o.add(root.clone(true)); o.traverse((q) => q.layers.set(2)); corps.add(o); gares.push(o); }
      },
      // angle : pente de l'avion vers la piste, en degrés ; brin : { i, X, Y, Z } quand la crosse a pris un câble
      maj(dt, { angle = PENTE, visible = false, brin = null, catapulte = false, nuit = 0, loin = 0 }) {
        us.t.value += dt; us.lum.value = lerp(1, 0.06, nuit);
        radar.rotation.z += dt * 1.5; radar2.rotation.z -= dt * 2.6;
        leve = lerp(leve, catapulte ? 1 : 0, 1 - Math.exp(-dt / 0.6)); volet.rotation.x = lerp(Math.PI / 2 - 0.02, 0.72, leve);
        for (const o of gares) o.visible = loin < 4500;
        const A = Gf.attributes, e = clamp((angle - PENTE) / 0.75, -1.25, 1.25); A.position.setZ(iBoule, H + 1.7 + e * 1.35); const bas = e < -0.9; A.color.setXYZ(iBoule, visible ? 1 : 0, visible ? (bas ? 0.12 : 0.62) : 0, visible ? 0.1 : 0); A.position.needsUpdate = A.color.needsUpdate = true;
        if (brin) { pris = brin.i; for (const b of brins[pris]) tends(b, [brin.X, brin.Y, brin.Z]); } else if (pris >= 0) { repos(pris); pris = -1; }
      },
    };
  }

  return { CODE, H, CAP, BIAIS, PISTE, BRINS, VISE, PENTE, CATA, lieu, navire, oblique, dedans, heurte, construit };
})();
