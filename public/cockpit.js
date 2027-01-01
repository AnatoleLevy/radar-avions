// =====================================================================
//  Postes de pilotage de la vue 3D. Chargé seulement quand on ouvre la vue « Cockpit ».
//
//  Les formes viennent de modeles/cabine-*.glb, fabriqués par outils/cabines3d.mjs avec la lumière du ciel
//  déjà calculée. Ici s'ajoutent : les inscriptions des panneaux, les écrans, et le soleil, qui entre
//  par les vitres et se déplace quand l'avion tourne.
//
//  Les écrans et les cadrans affichent uniquement ce que l'avion transmet (position, altitude, vitesse
//  par rapport au sol, cap, montée) ou l'heure. Ce qui n'est pas transmis reste vide ou en tirets.
//
//  Manche, manettes, leviers et voyants sont des pièces à part. Dans le simulateur, ils suivent le vol : d.cmd
//  (commandes, de simulateur.js) les fait bouger. Quand on suit un vrai avion, personne ne transmet ce que font
//  ses pilotes : tout reste au repos, sauf le levier du train, qui va avec les trois lampes.
//
//  Repère, en mètres : x vers la gauche de l'avion, y vers le haut, z vers l'avant.
// =====================================================================
'use strict';

window.COCKPIT = (function () {
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const toile = (l, h) => { const c = document.createElement('canvas'); c.width = Math.round(l); c.height = Math.round(h); return c.getContext('2d'); };
  const POLICE = '"IBM Plex Sans Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';

  // ---------------------------------------------------------------------
  // Panneau : fond peint, gravures, inscriptions et vis. Mesures en millimètres depuis le centre.
  // ---------------------------------------------------------------------
  function peint(P, taille) {
    const e = Math.min(5, taille / Math.max(P.l, P.h)), x = toile(P.l * e, P.h * e), L = x.canvas.width, H = x.canvas.height, X = (v) => L / 2 + v * e, Y = (v) => H / 2 - v * e;
    x.fillStyle = P.fond; x.fillRect(0, 0, L, H);
    // Bords du panneau : fente sombre et arête claire
    x.strokeStyle = 'rgba(8,10,12,.75)'; x.lineWidth = 1.2 * e; x.strokeRect(0, 0, L, H); x.strokeStyle = 'rgba(255,255,255,.14)'; x.lineWidth = 0.5 * e; x.strokeRect(0.9 * e, 0.9 * e, L - 1.8 * e, H - 1.8 * e);
    const boite = (a, b, l, h, r) => { x.beginPath(); x.roundRect(X(a - l / 2), Y(b + h / 2), l * e, h * e, Math.max(0, r * e)); };
    x.textBaseline = 'middle'; x.lineCap = 'round';
    for (const c of P.d) {
      const [k, a, b] = c;
      if (k === 't') { const t = c[4]; x.font = `600 ${c[3] * 1.12 * e}px ${POLICE}`; x.textAlign = c[6] === 'g' ? 'left' : c[6] === 'd' ? 'right' : 'center'; x.fillStyle = c[5]; x.fillText(t, X(a), Y(b) + 0.06 * c[3] * e); }
      else if (k === 'r') { x.fillStyle = c[5]; boite(a, b, c[3], c[4], c[6]); x.fill(); }
      else if (k === 'b') { x.strokeStyle = c[5]; x.lineWidth = c[6] * e; boite(a, b, c[3], c[4], c[7]); x.stroke(); }
      else if (k === 'l') { x.strokeStyle = c[5]; x.lineWidth = c[6] * e; x.beginPath(); x.moveTo(X(a), Y(b)); x.lineTo(X(c[3]), Y(c[4])); x.stroke(); }
      else if (k === 'c') { x.beginPath(); x.arc(X(a), Y(b), c[3] * e, 0, 7); if (c[5]) { x.strokeStyle = c[4]; x.lineWidth = c[5] * e; x.stroke(); } else { x.fillStyle = c[4]; x.fill(); } }
      else if (k === 'v') { // vis : tête claire, ombre et fente
        const cx = X(a), cy = Y(b), r = 1.9 * e, g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 0, cx, cy, r); g.addColorStop(0, '#b9c0c6'); g.addColorStop(1, '#6d757d');
        x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.arc(cx, cy, r * 1.28, 0, 7); x.fill(); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
        const w = (a * 7.3 + b * 3.1) % 3; x.strokeStyle = '#23282d'; x.lineWidth = 0.55 * e; x.beginPath(); for (const q of [w, w + Math.PI / 2]) { x.moveTo(cx - Math.cos(q) * r * 0.6, cy - Math.sin(q) * r * 0.6); x.lineTo(cx + Math.cos(q) * r * 0.6, cy + Math.sin(q) * r * 0.6); } x.stroke();
      }
    }
    return x.canvas;
  }


  // ---------------------------------------------------------------------
  // Écrans. d : données de l'avion suivi (voir cockpitData dans suivi3d.js)
  // ---------------------------------------------------------------------
  const MONO = '"B612 Mono", "IBM Plex Mono", ui-monospace, Menlo, monospace'; // B612 : police libre dessinée pour les écrans d'avion
  const V = '#37e66b', C = '#35d7f2', B = '#f2f5f7', A = '#ffb02e', J = '#ffe14a', G = '#3b4148';
  const texte = (x, t, px, py, taille, couleur = B, aligne = 'center', gras = 400) => { x.font = `${gras} ${taille}px ${MONO}`; x.fillStyle = couleur; x.textAlign = aligne; x.textBaseline = 'middle'; x.fillText(t, px, py + taille * 0.04); };
  const deux = (v, n = 2) => String(Math.round(v)).padStart(n, '0'), capDe = (h) => ((Math.round(h) % 360) + 360) % 360 || 360;
  const trait = (x, c, e, ...p) => { x.strokeStyle = c; x.lineWidth = e; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
  const noir = (x) => { x.fillStyle = '#020304'; x.fillRect(0, 0, x.canvas.width, x.canvas.height); };
  const heure = () => { const t = new Date(); return [t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds()]; };

  // Horizon artificiel, découpé par la forme déjà tracée dans x. e = pixels par degré
  function horizon(x, cx, cy, r, d, e, coupe, { ciel = '#2c8fe0', terre = '#80501f' } = {}) {
    x.save(); x.beginPath(); coupe(); x.clip(); x.translate(cx, cy); x.rotate(-d.roulis * RAD); x.translate(0, d.assiette * e);
    x.fillStyle = ciel; x.fillRect(-1200, -2000, 2400, 2000); x.fillStyle = terre; x.fillRect(-1200, 0, 2400, 2000);
    trait(x, B, 3, [-1200, 0], [1200, 0]);
    for (let a = -30; a <= 30; a += 2.5) if (a) { const l = (a % 10 ? (a % 5 ? 0.09 : 0.17) : 0.32) * r; trait(x, B, 2.4, [-l, -a * e], [l, -a * e]); }
    for (const a of [-30, -20, -10, 10, 20, 30]) for (const c of [-1, 1]) texte(x, Math.abs(a), c * 0.43 * r, -a * e, 0.125 * r);
    x.restore();
    x.save(); x.translate(cx, cy); for (const a of [-45, -30, -20, -10, 10, 20, 30, 45]) { const s = Math.sin(a * RAD), k = -Math.cos(a * RAD), q = a % 30 ? 1.05 : 1.1; trait(x, B, 2.4, [s * r * 0.9, k * r * 0.9], [s * r * 0.9 * q, k * r * 0.9 * q]); }
    x.fillStyle = J; x.beginPath(); x.moveTo(0, -r * 0.9); x.lineTo(-r * 0.05, -r); x.lineTo(r * 0.05, -r); x.fill(); x.rotate(-d.roulis * RAD); x.strokeStyle = J; x.lineWidth = 2.6; x.beginPath(); x.moveTo(0, -r * 0.89); x.lineTo(-r * 0.055, -r * 0.79); x.lineTo(r * 0.055, -r * 0.79); x.closePath(); x.stroke(); x.restore();
    x.fillStyle = '#000'; x.strokeStyle = J; x.lineWidth = 3; for (const c of [-1, 1]) { x.beginPath(); x.moveTo(cx + c * r * 0.3, cy - 5); x.lineTo(cx + c * r * 0.64, cy - 5); x.lineTo(cx + c * r * 0.64, cy + 5); x.lineTo(cx + c * r * 0.4, cy + 5); x.lineTo(cx + c * r * 0.4, cy + 18); x.lineTo(cx + c * r * 0.3, cy + 18); x.closePath(); x.fill(); x.stroke(); }
    x.beginPath(); x.rect(cx - 5, cy - 5, 10, 10); x.fill(); x.stroke();
  }
  function ruban(x, g, y0, l, h, v, pas, marque, pxU, droite, ecrit = (q) => q) { // échelle verticale graduée
    x.save(); x.beginPath(); x.rect(g, y0, l, h); x.clip(); x.fillStyle = G; x.fillRect(g, y0, l, h); const cy = y0 + h / 2, n = Math.ceil(h / 2 / pxU / pas) + 1, b = Math.round(v / pas);
    for (let i = b - n; i <= b + n; i++) { const q = i * pas, y = cy - (q - v) * pxU; if (q < 0) continue; trait(x, B, 2.4, [droite ? g : g + l, y], [droite ? g + 11 : g + l - 11, y]); if (q % marque === 0) texte(x, ecrit(q), droite ? g + 18 : g + l - 17, y, 21, B, droite ? 'left' : 'right'); }
    x.restore();
  }
  function pfdAirbus(x, d) { // 640 × 640
    noir(x); const cy = 318, r = 168, cx = 300;
    for (const k of [148, 262, 376, 490]) trait(x, B, 2.4, [k, 14], [k, 92]); // bandeau des modes du pilote automatique : non transmis, donc vide
    horizon(x, cx, cy, r, d, 8.2, () => { x.moveTo(cx - 132, cy - 104); x.quadraticCurveTo(cx - 112, cy - r, cx, cy - r); x.quadraticCurveTo(cx + 112, cy - r, cx + 132, cy - 104); x.lineTo(cx + 132, cy + 104); x.quadraticCurveTo(cx + 112, cy + r, cx, cy + r); x.quadraticCurveTo(cx - 112, cy + r, cx - 132, cy + 104); x.closePath(); });
    ruban(x, 34, cy - 168, 86, 336, d.vitesse || 0, 10, 20, 3.1, false, (q) => deux(q, 3)); trait(x, B, 2.6, [120, cy - 168], [120, cy + 168]); for (const s of [-168, 168]) trait(x, B, 2.6, [34, cy + s], [138, cy + s]);
    x.fillStyle = J; x.beginPath(); x.moveTo(122, cy); x.lineTo(142, cy - 10); x.lineTo(142, cy + 10); x.fill(); trait(x, J, 4, [26, cy], [60, cy]);
    texte(x, d.simule ? 'VITESSE' : 'VITESSE SOL', 20, cy + 196, 17, C, 'left'); texte(x, `${Math.round(d.vitesse || 0)} kt`, 20, cy + 222, 25, V, 'left');
    ruban(x, 462, cy - 168, 66, 336, d.alt, 100, 500, 0.34, true, (q) => deux(q / 100, 3)); trait(x, B, 2.6, [528, cy - 168], [528, cy + 168]); for (const s of [-168, 168]) trait(x, B, 2.6, [462, cy + s], [548, cy + s]);
    x.fillStyle = '#000'; x.strokeStyle = J; x.lineWidth = 3; x.beginPath(); x.moveTo(456, cy - 20); x.lineTo(528, cy - 20); x.lineTo(528, cy - 34); x.lineTo(572, cy - 34); x.lineTo(572, cy + 34); x.lineTo(528, cy + 34); x.lineTo(528, cy + 20); x.lineTo(456, cy + 20); x.closePath(); x.fill(); x.stroke();
    texte(x, deux(Math.floor(d.alt / 100), 3), 493, cy, 29, V); x.save(); x.beginPath(); x.rect(530, cy - 32, 40, 64); x.clip(); const z = (d.alt % 100) / 20, z0 = Math.floor(z); for (let i = -2; i <= 3; i++) texte(x, deux((((z0 + i) * 20) % 100 + 100) % 100), 550, cy - (i - (z - z0)) * 26, 22, V); x.restore();
    x.fillStyle = G; x.beginPath(); x.moveTo(586, cy - 150); x.lineTo(606, cy - 150); x.lineTo(628, cy - 70); x.lineTo(628, cy + 70); x.lineTo(606, cy + 150); x.lineTo(586, cy + 150); x.fill(); const yV = (v) => { const a = Math.abs(v) / 1000, k = a < 1 ? a * 62 : a < 2 ? 62 + (a - 1) * 40 : 102 + Math.min(a - 2, 4) * 11; return cy - Math.sign(v) * k; };
    for (const v of [-6000, -2000, -1500, -1000, -500, 500, 1000, 1500, 2000, 6000]) trait(x, B, v % 1000 ? 2 : 3.4, [588, yV(v)], [598, yV(v)]); for (const v of [-6, -2, -1, 1, 2, 6]) texte(x, Math.abs(v), 582, yV(v * 1000), 15, B, 'right'); trait(x, J, 3, [588, cy], [604, cy]); trait(x, V, 4, [634, cy - (cy - yV(d.vs)) * 0.55], [592, yV(d.vs)]);
    if (Math.abs(d.vs) >= 200) { x.fillStyle = '#000'; x.fillRect(606, yV(d.vs) - Math.sign(d.vs) * 16 - 10, 30, 20); texte(x, deux(Math.abs(d.vs) / 100), 621, yV(d.vs) - Math.sign(d.vs) * 16, 18, V); }
    x.save(); x.beginPath(); x.rect(168, 548, 264, 54); x.clip(); x.fillStyle = G; x.fillRect(168, 548, 264, 54); for (let a = Math.floor((d.cap - 26) / 5) * 5; a <= d.cap + 26; a += 5) { const px = cx + (a - d.cap) * 5.4; trait(x, B, 2.4, [px, 548], [px, a % 10 ? 556 : 564]); if (a % 10 === 0) texte(x, deux((capDe(a) / 10) % 36), px, 582, a % 30 ? 18 : 23); } x.restore(); x.strokeStyle = B; x.lineWidth = 2.4; x.strokeRect(168, 548, 264, 58); trait(x, J, 5, [cx, 532], [cx, 560]);
    texte(x, 'ALT', 470, cy + 196, 17, C, 'left'); texte(x, `${Math.round(d.alt / 10) * 10} ft`, 470, cy + 222, 25, V, 'left'); if (d.sol) texte(x, 'AU SOL', cx, 52, 24, V);
  }
  // Carte centrée sur l'avion. boeing : rose blanche et avion en triangle
  function carte(x, d, boeing) { // 640 × 640
    noir(x); const R = 440, cx = 320, cy = 530, portee = d.portee || 40, k = R / (portee * 1852);
    trait(x, B, 0.01, [0, 0], [0, 0]); x.strokeStyle = B; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, R, -Math.PI * 0.835, -Math.PI * 0.165); x.stroke(); x.setLineDash(boeing ? [] : [9, 13]); x.lineWidth = 2; for (const f of [0.25, 0.5, 0.75]) { x.beginPath(); x.arc(cx, cy, R * f, -Math.PI * (f < 0.6 ? 1 : 0.86), -Math.PI * (f < 0.6 ? 0 : 0.14)); if (!boeing || f === 0.5) x.stroke(); } x.setLineDash([]);
    for (const f of [0.5]) for (const s of [-1, 1]) texte(x, portee * f, cx + s * R * f * 0.78, cy - R * f * 0.72, 19, boeing ? B : C);
    for (let a = 0; a < 360; a += 5) { const q = ((((a - d.cap) % 360) + 540) % 360) - 180; if (Math.abs(q) > 59) continue; const s = Math.sin(q * RAD), c = -Math.cos(q * RAD), l = a % 10 ? 10 : 18; trait(x, B, 2.6, [cx + s * R, cy + c * R], [cx + s * (R + l * (boeing ? -1 : 1)), cy + c * (R + l * (boeing ? -1 : 1))]); if (a % 10 === 0) { x.save(); x.translate(cx + s * (R + (boeing ? -36 : 36)), cy + c * (R + (boeing ? -36 : 36))); x.rotate(q * RAD); texte(x, a / 10, 0, 0, a % 30 ? 17 : 24); x.restore(); } }
    const ch = Math.cos(d.cap * RAD), sh = Math.sin(d.cap * RAD), P = ([e, n]) => [cx + (e * ch - n * sh) * k, cy - (e * sh + n * ch) * k];
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip(); const tr = (d.trace || []).map(P); if (tr.length) trait(x, boeing ? '#e85bd6' : V, 3.4, ...tr, [cx, cy]);
    for (const [code, e, n] of d.aeroports || []) { const [a, b] = P([e, n]); if (boeing) { x.strokeStyle = C; x.lineWidth = 2.6; x.beginPath(); x.arc(a, b, 8, 0, 7); x.stroke(); } else { for (let i = 0; i < 4; i++) { const w = (i * Math.PI) / 4; trait(x, '#e85bd6', 2.6, [a - Math.cos(w) * 10, b - Math.sin(w) * 10], [a + Math.cos(w) * 10, b + Math.sin(w) * 10]); } } texte(x, code, a + 15, b + 4, 20, boeing ? C : '#e85bd6', 'left'); }
    x.restore(); voisins(x, d, P, cx, cy, R - (boeing ? 52 : 6)); // rose blanche : ses chiffres sont à l'intérieur du cercle
    if (boeing) { x.strokeStyle = B; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy - 4); x.lineTo(cx - 14, cy + 34); x.lineTo(cx + 14, cy + 34); x.closePath(); x.stroke(); trait(x, B, 2, [cx, cy - 4], [cx, cy - R]); x.fillStyle = '#000'; x.fillRect(cx - 46, 24, 92, 40); x.strokeRect(cx - 40, 26, 80, 36); texte(x, deux(capDe(d.cap), 3), cx, 45, 28, B); texte(x, 'CAP', cx - 78, 45, 20, V); } else { trait(x, J, 5, [cx, cy - 20], [cx, cy + 34]); trait(x, J, 5, [cx - 26, cy], [cx + 26, cy]); trait(x, J, 5, [cx - 11, cy + 27], [cx + 11, cy + 27]); trait(x, J, 5, [cx, cy - R - 14], [cx, cy - R + 14]); }
    texte(x, 'GS', 16, 30, 21, B, 'left'); texte(x, Math.round(d.vitesse || 0), 48, 30, 25, V, 'left'); const p = (d.aeroports || [])[0]; // l'aéroport le plus proche
    if (p) { const D = Math.hypot(p[1], p[2]) / 1852, w = capDe(Math.atan2(p[1], p[2]) / RAD); texte(x, p[0], 622, 30, 24, V, 'right'); texte(x, `${deux(w, 3)}°`, 622, 58, 22, V, 'right'); texte(x, `${D.toFixed(D < 20 ? 1 : 0)} NM`, 622, 86, 22, V, 'right'); }
  }
  // Les avions autour, captés en direct : une flèche tournée vers là où ils vont, pleine quand l'avion est tout près
  // (6 milles et 1 200 pieds). À côté : son nom, et l'écart de hauteur en centaines de pieds, avec ↑ ou ↓ s'il monte ou descend
  function voisins(x, d, P, cx, cy, R) {
    const L = d.voisins?.(); if (!L) return; // sans réponse des antennes, on ne fait pas croire que le ciel est vide
    const vus = L.map((a) => ({ ...a, D: Math.hypot(a.e, a.n), p: P([a.e, a.n]) })).filter(({ p: [a, b] }) => Math.hypot(a - cx, b - cy) < R && b < 600 && a > 8 && a < 632).sort((a, b) => a.D - b.D);
    const pris = [[cx - 30, cy - 24, cx + 30, cy + 40], ...vus.map(({ p: [a, b] }) => [a - 11, b - 11, a + 11, b + 11])];
    const libre = (q) => q[0] > 2 && q[2] < 638 && !pris.some((o) => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]);
    for (const { p: [a, b], cap, dh, D } of vus) {
      x.save(); x.translate(a, b); x.rotate((cap - d.cap) * RAD); x.beginPath(); x.moveTo(0, -14); x.lineTo(10, 11); x.lineTo(0, 5); x.lineTo(-10, 11); x.closePath();
      if (D < 6 * 1852 && Math.abs(dh) < 1200) { x.fillStyle = B; x.fill(); } else { x.fillStyle = '#020304'; x.fill(); } x.strokeStyle = B; x.lineWidth = 2.4; x.stroke(); x.restore();
    }
    for (const { p: [a, b], nom, dh, vs } of vus) { // les plus proches d'abord : quand la place manque, ce sont les autres qui perdent leur étiquette
      const h = Math.round(dh / 100), t = `${h > 0 ? '+' : h < 0 ? '-' : ''}${deux(Math.abs(h))}${vs >= 500 ? '↑' : vs <= -500 ? '↓' : ''}`, l = Math.max(nom.length * 10.2, t.length * 11.4) + 4;
      const g = [a + 15, a - 15 - l].find((g) => libre([g, b - 19, g + l, b + 19])); if (g == null) continue;
      pris.push([g, b - 19, g + l, b + 19]); const cote = g > a ? 'left' : 'right', px = g > a ? g : g + l; x.fillStyle = 'rgba(2,3,4,.82)'; x.fillRect(g - 2, b - 19, l + 2, 38); texte(x, nom, px, b - 9, 17, C, cote); texte(x, t, px, b + 10, 19, B, cote);
    }
    texte(x, `TRAFIC ${vus.length}`, 624, 622, 19, V, 'right');
  }
  function pfdBoeing(x, d) { // 640 × 640
    noir(x); const cx = 300, cy = 300, r = 176; x.fillStyle = G; x.fillRect(176, 14, 250, 30); trait(x, B, 2, [259, 14], [259, 44]); trait(x, B, 2, [343, 14], [343, 44]);
    horizon(x, cx, cy, r, d, 8.2, () => x.roundRect(cx - 148, cy - 172, 296, 344, 34), { ciel: '#1f8ad8', terre: '#8a5a24' });
    ruban(x, 24, 66, 104, 468, d.vitesse || 0, 10, 20, 3.4, false); ruban(x, 464, 66, 104, 468, d.alt, 100, 200, 0.36, true);
    const fen = (g, l, c, t) => { x.fillStyle = '#000'; x.strokeStyle = B; x.lineWidth = 2.6; x.beginPath(); x.rect(g, cy - 30, l, 60); x.fill(); x.stroke(); texte(x, t, g + l / 2, cy + 1, c, B, 'center', 700); }; fen(30, 88, 36, Math.round(d.vitesse || 0)); fen(474, 96, 32, Math.round(d.alt / 10) * 10);
    texte(x, d.simule ? 'VIT' : 'SOL', 76, 46, 20, C); texte(x, `${Math.round(d.vitesse || 0)} kt`, 76, 560, 24, B); texte(x, 'ALT', 516, 46, 20, C); texte(x, 'ft', 516, 560, 24, B);
    x.fillStyle = G; x.beginPath(); x.moveTo(586, 150); x.lineTo(610, 150); x.lineTo(634, 220); x.lineTo(634, 380); x.lineTo(610, 450); x.lineTo(586, 450); x.fill(); const yV = (v) => { const a = Math.abs(v) / 1000, k = a < 1 ? a * 58 : a < 2 ? 58 + (a - 1) * 40 : 98 + Math.min(a - 2, 4) * 11; return cy - Math.sign(v) * k; }; for (const v of [-6, -2, -1, 1, 2, 6]) { trait(x, B, 3, [594, yV(v * 1000)], [602, yV(v * 1000)]); texte(x, Math.abs(v), 614, yV(v * 1000), 15); } trait(x, B, 4, [638, cy - (cy - yV(d.vs)) * 0.5], [594, yV(d.vs)]); if (Math.abs(d.vs) > 400) texte(x, Math.round(Math.abs(d.vs) / 50) * 50, 606, d.vs > 0 ? 132 : 470, 20);
    x.save(); x.beginPath(); x.rect(150, 540, 300, 100); x.clip(); const R = 330, yc = 560 + R; x.fillStyle = G; x.beginPath(); x.arc(cx, yc, R, 0, 7); x.fill(); for (let a = Math.floor((d.cap - 30) / 5) * 5; a <= d.cap + 30; a += 5) { const w = (a - d.cap) * RAD, q = a % 10 ? 10 : 18; trait(x, B, 2.6, [cx + Math.sin(w) * R, yc - Math.cos(w) * R], [cx + Math.sin(w) * (R - q), yc - Math.cos(w) * (R - q)]); if (a % 10 === 0) { x.save(); x.translate(cx + Math.sin(w) * (R - 34), yc - Math.cos(w) * (R - 34)); x.rotate(w); texte(x, (capDe(a) / 10) % 36, 0, 0, a % 30 ? 18 : 25); x.restore(); } } x.restore(); x.strokeStyle = B; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, 560); x.lineTo(cx - 13, 540); x.lineTo(cx + 13, 540); x.closePath(); x.stroke(); texte(x, `${deux(capDe(d.cap), 3)}°`, cx, 622, 24, '#e85bd6'); if (d.sol) texte(x, 'AU SOL', cx, 30, 20, V);
  }
  function rmi(x, d) { // 320 × 320 : rose de cap
    noir(x); x.save(); x.translate(160, 160); x.rotate(-d.cap * RAD); for (let a = 0; a < 360; a += 5) { const w = a * RAD, q = a % 10 ? 8 : 16; trait(x, B, 3, [Math.sin(w) * 142, -Math.cos(w) * 142], [Math.sin(w) * (142 - q), -Math.cos(w) * (142 - q)]); if (a % 30 === 0) { x.save(); x.rotate(w); texte(x, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] || a / 10, 0, -108, 30, B, 'center', 700); x.restore(); } } x.restore(); trait(x, A, 5, [160, 4], [160, 30]); trait(x, B, 5, [160, 108], [160, 212]); trait(x, B, 5, [118, 156], [202, 156]); trait(x, B, 5, [142, 202], [178, 202]);
  }
  function ficheVol(x, d) { // 640 × 640 : quel avion on suit
    noir(x); texte(x, d.nom || '', 320, 74, Math.min(60, 1000 / Math.max(1, (d.nom || '').length)), B, 'center', 700); texte(x, [d.type, d.immat].filter(Boolean).join('   '), 320, 136, 30, C); trait(x, G, 3, [40, 180], [600, 180]);
    [['ALTITUDE', d.altTxt], [d.simule ? 'VITESSE' : 'VITESSE SOL', d.vitTxt], ['MONTÉE', d.vsTxt], ['CAP', d.hangar ? '—' : `${deux(capDe(d.cap), 3)}°`]].forEach(([n, v], i) => { const y = 236 + i * 84; texte(x, n, 44, y, 27, B, 'left'); texte(x, v || '—', 596, y, 38, V, 'right'); trait(x, '#20262b', 2, [40, y + 42], [600, y + 42]); });
    trait(x, G, 3, [40, 572], [600, 572]); texte(x, d.hangar ? 'AU HANGAR' : d.simule ? 'SIMULATEUR' : 'SUIVI EN DIRECT', 320, 604, 24, C);
  }
  // Écran des moteurs, dans le simulateur : poussée, volets, train, aérofreins et messages
  function moteurs(x, d) { // 640 × 640
    const c = d.cmd, n = c.moteurs, r = n > 2 ? 62 : 84, pas = n > 2 ? 150 : 230, tours = (i) => { const q = c.vies ? lerp(0.1, 1, c.vies[i] ?? 1) : 1; return c.helice === 1 ? Math.round(((700 + 2000 * c.N) * q) / 10) * 10 : Math.round((20 + 80 * c.N) * q); };
    noir(x);
    for (let i = 0; i < n; i++) { // un cadran par moteur
      const v = tours(i), k = c.helice === 1 ? v / 2700 : v / 100, cx = 320 + (i - (n - 1) / 2) * pas, cy = 132, a0 = Math.PI * 0.78, a1 = Math.PI * 1.92, a = lerp(a0, a1, clamp(k, 0, 1.04)), g = lerp(a0, a1, clamp(c.helice === 1 ? c.gazN : 0.2 + 0.8 * c.gazN, 0, 1));
      x.lineWidth = 4; x.strokeStyle = B; x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke(); x.strokeStyle = '#ff4a3a'; x.beginPath(); x.arc(cx, cy, r, a1, a1 + 0.16); x.stroke();
      trait(x, C, 4, [cx + Math.cos(g) * (r + 2), cy + Math.sin(g) * (r + 2)], [cx + Math.cos(g) * (r + 15), cy + Math.sin(g) * (r + 15)]); // poussée demandée
      trait(x, V, 6, [cx, cy], [cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4)]); x.strokeStyle = G; x.lineWidth = 3; x.strokeRect(cx - 4, cy + 18, r + 16, 38); texte(x, v, cx + r + 6, cy + 38, 30, V, 'right');
      if (c.inverse > 0.05) texte(x, 'INV', cx, cy - 26, 24, c.inverse > 0.9 ? V : A, 'center', 700); else if (c.pc) texte(x, 'PC', cx, cy - 26, 26, A, 'center', 700);
    }
    texte(x, c.helice === 1 ? 'TOURS PAR MINUTE' : c.helice ? 'COUPLE  %' : 'N1  %', 320, 222, 22, C); texte(x, c.auto ? 'GAZ AUTO' : c.gazN > 0.97 ? 'POUSSÉE MAXI' : c.gazN < 0.03 ? 'RALENTI' : 'GAZ MANUELS', 320, 26, 24, c.auto ? V : B);
    trait(x, G, 3, [30, 250], [610, 250]);
    // Volets : la petite aile et son bout qui descend
    const w = clamp(c.voletsK / 2, 0, 1), an = w * 0.62; x.fillStyle = '#aeb6bd'; x.beginPath(); x.moveTo(96, 312); x.quadraticCurveTo(110, 292, 190, 298); x.lineTo(238, 308); x.lineTo(238, 318); x.lineTo(120, 322); x.closePath(); x.fill();
    x.save(); x.translate(244, 314); x.rotate(an); x.fillStyle = Math.abs(c.voletsK - c.volets) > 0.02 ? A : V; x.beginPath(); x.moveTo(0, -6); x.lineTo(70, 2); x.lineTo(0, 7); x.closePath(); x.fill(); x.restore();
    texte(x, 'VOLETS', 190, 376, 24, B); texte(x, ['RENTRÉS', 'DÉCOLLAGE', 'ATTERRISSAGE'][c.volets], 190, 408, 26, Math.abs(c.voletsK - c.volets) > 0.02 ? A : V);
    // Train : trois jambes
    for (const [tx, ty] of [[470, 288], [430, 328], [510, 328]]) { x.lineWidth = 4; if (d.train > 0.98) { x.strokeStyle = V; x.beginPath(); x.moveTo(tx - 15, ty - 13); x.lineTo(tx + 15, ty - 13); x.lineTo(tx, ty + 14); x.closePath(); x.stroke(); } else { x.strokeStyle = d.train > 0.02 ? '#ff4a3a' : G; x.strokeRect(tx - 14, ty - 12, 28, 24); } }
    texte(x, 'TRAIN', 470, 376, 24, B); texte(x, d.train > 0.98 ? 'SORTI' : d.train < 0.02 ? 'RENTRÉ' : 'EN ROUTE', 470, 408, 26, d.train > 0.98 ? V : d.train < 0.02 ? B : A);
    trait(x, G, 3, [30, 440], [610, 440]);
    const L = []; if (c.message) L.push([c.message.toUpperCase(), c.feux.alarme ? '#ff4a3a' : A]); if (c.aeroK > 0.05) L.push(['AÉROFREINS SORTIS', V]); if (c.freins > 0.1) L.push(['FREINS', V]); if (c.parc) L.push(['FREIN DE PARC', V]); if (c.phares) L.push(['PHARES', V]); if (c.ceintures) L.push(['CEINTURES', V]);
    const col = (t, i) => { texte(x, t[0], 40, 478 + i * 40, t[0].length > 30 ? 23 : 28, t[1], 'left'); }; L.slice(0, 4).forEach(col);
  }
  const fiche = (x, d) => (d.cmd ? moteurs : ficheVol)(x, d);
  // Bouton ou voyant qui s'allume : « feu:clé|ligne 1|ligne 2|couleur »
  const feu = (cle, t1, t2, coul, l, h) => {
    const L = 160, H = Math.max(24, Math.round((L * h) / l));
    return [(x, d) => {
      const on = Boolean(d.cmd?.feux[cle]); if (x.on === on) return false; x.on = on; noir(x); x.fillStyle = '#101214'; x.fillRect(0, 0, L, H);
      const p = Math.min(H * (t2 ? 0.34 : 0.62), (L * 1.5) / Math.max(t1.length, t2?.length || 0)); if (on) { x.shadowColor = coul; x.shadowBlur = 12; } else x.globalAlpha = 0.2;
      texte(x, t1, L / 2, t2 ? H * 0.3 : H / 2, p, coul, 'center', 700); if (t2) texte(x, t2, L / 2, H * 0.7, p, coul, 'center', 700); x.globalAlpha = 1; x.shadowBlur = 0;
      return true;
    }, L, H, 60];
  };
  const coord = (v, p, m) => { const a = Math.abs(v), g = Math.floor(a); return `${v >= 0 ? p : m}${deux(g, p === 'N' ? 2 : 3)}°${((a - g) * 60).toFixed(1).padStart(4, '0')}`; };
  function position(x, d) { // 640 × 640 : où est l'avion
    noir(x); texte(x, 'POSITION', 320, 46, 32, B); trait(x, B, 3, [232, 66], [408, 66]); const [h, m] = heure();
    if (d.lat != null) { texte(x, 'LAT', 60, 138, 28, B, 'left'); texte(x, coord(d.lat, 'N', 'S'), 580, 138, 38, V, 'right'); texte(x, 'LONG', 60, 206, 28, B, 'left'); texte(x, coord(d.lon, 'E', 'W'), 580, 206, 38, V, 'right'); }
    trait(x, G, 3, [40, 254], [600, 254]); texte(x, 'AÉROPORTS PROCHES', 60, 292, 24, B, 'left');
    (d.aeroports || []).slice(0, 3).forEach(([c, e, n], i) => { const y = 344 + i * 52, D = Math.hypot(e, n) / 1852; texte(x, c, 60, y, 32, '#e85bd6', 'left'); texte(x, `${deux(capDe(Math.atan2(e, n) / RAD), 3)}°`, 350, y, 30, V, 'right'); texte(x, `${D.toFixed(0)} NM`, 580, y, 30, V, 'right'); }); if (!(d.aeroports || []).length && !d.hangar) texte(x, 'AUCUN À MOINS DE 42 NM', 320, 372, 26, C);
    trait(x, B, 3, [0, 520], [640, 520]); texte(x, 'UTC', 220, 576, 26, B); texte(x, `${deux(h)} H ${deux(m)}`, 368, 576, 36, V); trait(x, B, 3, [140, 520], [140, 640]); trait(x, B, 3, [500, 520], [500, 640]);
  }
  function isis(x, d) { // 320 × 320 : instrument de secours
    noir(x); horizon(x, 152, 160, 104, d, 4.6, () => x.rect(64, 40, 176, 232)); ruban(x, 6, 40, 56, 232, d.vitesse || 0, 10, 20, 2.1, false); ruban(x, 242, 40, 72, 232, d.alt, 100, 500, 0.25, true, (q) => deux(q / 100, 3));
    x.fillStyle = '#000'; x.strokeStyle = J; x.lineWidth = 2.5; x.beginPath(); x.rect(240, 143, 76, 34); x.fill(); x.stroke(); texte(x, Math.round(d.alt / 10) * 10, 278, 161, 22, V); texte(x, d.simule ? 'VITESSE' : 'VITESSE SOL', 8, 20, 15, C, 'left'); texte(x, 'ALT', 310, 20, 15, C, 'right'); texte(x, `${deux(capDe(d.cap), 3)}°`, 152, 296, 24, V);
  }
  function horloge(x) { const [h, m, s] = heure(); noir(x); x.translate(160, 160); for (let i = 0; i < 60; i++) { const a = i * 6 * RAD, q = i % 5 ? 136 : 128; trait(x, B, i % 5 ? 2 : 4, [Math.sin(a) * q, -Math.cos(a) * q], [Math.sin(a) * 146, -Math.cos(a) * 146]); } const a = s * 6 * RAD; trait(x, B, 3, [0, 0], [Math.sin(a) * 118, -Math.cos(a) * 118]); x.fillStyle = '#050505'; x.fillRect(-72, -62, 144, 46); x.fillRect(-40, 18, 80, 38); texte(x, `${deux(h)}:${deux(m)}`, 0, -38, 42, V); texte(x, deux(s), 0, 38, 32, V); x.resetTransform(); }
  function freins(x, d) { // triple manomètre : pressions non transmises, aiguilles au repos ; dans le simulateur, elles montent quand on freine
    const f = Math.round((d.cmd?.freins || 0) * 40) / 40, acc = d.cmd ? 1 : 0; if (x.vu === f + acc) return false; x.vu = f + acc;
    noir(x); const arc = (cx, cy, r, a, b, c) => { x.strokeStyle = c; x.lineWidth = 9; x.beginPath(); x.arc(cx, cy, r, a, b); x.stroke(); }; arc(160, 120, 78, Math.PI * 1.1, Math.PI * 1.9, B); arc(160, 120, 78, Math.PI * 1.55, Math.PI * 1.8, V); arc(118, 250, 66, Math.PI * 0.7, Math.PI * 1.45, B); arc(202, 250, 66, -Math.PI * 0.45, Math.PI * 0.3, B);
    texte(x, 'ACCU PRESS', 160, 148, 17); texte(x, 'BRAKES', 160, 262, 17); texte(x, 'PSI x1000', 160, 178, 15); const p = Math.PI * (acc ? 1.66 : 1.08), q = Math.PI * lerp(0.77, 1.4, f); trait(x, B, 6, [160, 122], [160 + Math.cos(p) * 72, 122 + Math.sin(p) * 72]); trait(x, B, 5, [146, 250], [118 + Math.cos(q) * 60, 250 + Math.sin(q) * 60]); trait(x, B, 5, [174, 250], [202 - Math.cos(q) * 60, 250 + Math.sin(q) * 60]);
    return true;
  }
  function mcdu(x, d) { // 480 × 380
    noir(x); const l = (i, g, r, cg = B, cr = V, t = 25) => { const y = 34 + i * 27.4; if (g) texte(x, g, 14, y, t, cg, 'left'); if (r) texte(x, r, 466, y, t, cr, 'right'); };
    texte(x, d.hangar ? 'AU HANGAR' : d.simule ? 'SIMULATEUR' : 'SUIVI DU VOL', 240, 26, 27, B); l(1.2, 'N° VOL', 'TYPE', B, B, 19); l(2.1, d.nom || '----', d.type || '----', C, C); l(3.2, 'IMMAT', 'CAP', B, B, 19); l(4.1, d.immat || '----', d.hangar ? '---' : `${deux(capDe(d.cap), 3)}°`, C, V); l(5.2, 'ALTITUDE', d.simule ? 'VITESSE' : 'VITESSE SOL', B, B, 19); l(6.1, d.altTxt || '—', d.vitTxt || '—', V, V);
    const p = (d.aeroports || [])[0]; l(7.2, 'PLUS PROCHE', 'DISTANCE', B, B, 19); l(8.1, p ? p[0] : '----', p ? `${(Math.hypot(p[1], p[2]) / 1852).toFixed(0)} NM` : '----', '#e85bd6', V); const [h, m] = heure(); l(9.3, 'UTC', '', B, B, 19); l(10.2, `${deux(h)}${deux(m)}Z`, '', V); trait(x, B, 2.4, [14, 344], [466, 344]); texte(x, '[                      ]', 240, 362, 22, A);
  }
  function compas(x, d) { // 208 × 120 : rose flottante, cap magnétique remplacé par le cap transmis
    const g = x.createLinearGradient(0, 0, 0, 120); g.addColorStop(0, '#1a1d20'); g.addColorStop(0.5, '#0a0b0c'); g.addColorStop(1, '#16181a'); x.fillStyle = g; x.fillRect(0, 0, 208, 120);
    for (let a = Math.floor((d.cap - 40) / 10) * 10; a <= d.cap + 40; a += 10) { const px = 104 - (a - d.cap) * 2.9; trait(x, '#e9e6d8', a % 30 ? 2 : 3.4, [px, 70], [px, a % 30 ? 86 : 94]); const q = ((a % 360) + 360) % 360; if (q % 30 === 0) texte(x, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[q] || q / 10, px, 46, 30, '#e9e6d8', 'center', 700); } trait(x, '#ff5a3c', 3, [104, 10], [104, 110]);
  }
  const train = (x, d) => { x.fillStyle = '#0c0f0d'; x.fillRect(0, 0, 80, 70); if (d.train > 0.98) { x.strokeStyle = V; x.lineWidth = 7; x.beginPath(); x.moveTo(16, 14); x.lineTo(64, 14); x.lineTo(40, 58); x.closePath(); x.stroke(); } else if (d.train > 0.02) texte(x, 'UNLK', 40, 36, 24, '#ff4a3a', 'center', 700); };
  const bandeau = (H, cases, coul, gros) => (x, d) => { x.fillStyle = '#070504'; x.fillRect(0, 0, 1024, H); const v = { vit: ['SPD', deux(d.cmd?.auto || d.vitesse || 0, 3)], cap: ['HDG', deux(capDe(d.cap), 3)], alt: ['ALT', deux(d.alt, 5)], vs: ['V/S', `${d.vs < -50 ? '-' : '+'}${deux(Math.abs(Math.round(d.vs / 100) * 100), 4)}`] }; for (const [k, px, t] of cases) { if (t) texte(x, v[k][0], px, H * 0.2, H * 0.28, coul); texte(x, v[k][1], px, H * (t ? 0.64 : 0.52), H * (gros || (t ? 0.66 : 0.86)), coul, 'center', 700); } };

  // Cadrans ronds (320 × 320) : petits avions, hélicoptères, planeurs, chasseurs
  const rayon = (x, a, r0, r1, e = 3, c = B) => { const s = Math.sin(a), k = -Math.cos(a); trait(x, c, e, [160 + s * r0, 160 + k * r0], [160 + s * r1, 160 + k * r1]); };
  const fondCadran = (x, ...noms) => { x.fillStyle = '#08090a'; x.fillRect(0, 0, 320, 320); noms.forEach((t, i) => t && texte(x, t, 160, 106 + i * 18, 15, '#cfd4d8')); };
  const aiguille = (x, a, l, e = 9, c = '#f4f2ea', queue = 30) => { x.save(); x.translate(160, 160); x.rotate(a); x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 7; x.shadowOffsetY = 4; x.fillStyle = c; x.beginPath(); x.moveTo(-e * 0.45, queue); x.lineTo(-e / 2, -l + e * 1.6); x.lineTo(0, -l); x.lineTo(e / 2, -l + e * 1.6); x.lineTo(e * 0.45, queue); x.closePath(); x.fill(); x.restore(); };
  const moyeu = (x, r = 12) => { x.fillStyle = '#24272a'; x.beginPath(); x.arc(160, 160, r, 0, 7); x.fill(); x.fillStyle = '#4b5055'; x.beginPath(); x.arc(160, 160, r * 0.4, 0, 7); x.fill(); };
  const chiffre = (x, a, r, t, p = 25) => texte(x, t, 160 + Math.sin(a) * r, 160 - Math.cos(a) * r, p, B, 'center', 700);
  const GAMMES = [200, 400, 1000]; // l'échelle suit la vitesse de l'avion, sans changer sans arrêt
  function anemo(x, d) {
    const v = d.vitesse || 0; let g = x.gamme || GAMMES[0]; while (v > g * 0.97 && g < 1000) g = GAMMES[GAMMES.indexOf(g) + 1]; while (g > 200 && v < GAMMES[GAMMES.indexOf(g) - 1] * 0.8) g = GAMMES[GAMMES.indexOf(g) - 1]; x.gamme = g;
    fondCadran(x, 'VITESSE', d.simule ? 'kt' : 'SOL  kt'); const a = (q) => (12 + (clamp(q, 0, g) / g) * 326) * RAD, p = g / 40; for (let i = 0; i <= 40; i++) rayon(x, a(i * p), i % 2 ? 136 : i % 4 ? 128 : 120, 150, i % 4 ? 2.6 : 4.4); for (let i = 0; i <= 40; i += 4) if (i < 40) chiffre(x, a(i * p), 97, Math.round(i * p), 24); aiguille(x, a(v), 128); moyeu(x);
  }
  function cadranHorizon(x, d) {
    x.fillStyle = '#08090a'; x.fillRect(0, 0, 320, 320); horizon(x, 160, 160, 148, d, 4.4, () => x.arc(160, 160, 146, 0, 7), { ciel: '#3d93d4', terre: '#6e4a24' }); const g = x.createRadialGradient(160, 160, 96, 160, 160, 160); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = g; x.fillRect(0, 0, 320, 320);
  }
  function alti(x, d) {
    fondCadran(x, '', 'ALT'); for (let i = 0; i < 50; i++) rayon(x, i * 7.2 * RAD, i % 5 ? 136 : 126, 150, i % 5 ? 2.4 : 5); for (let i = 0; i < 10; i++) chiffre(x, i * 36 * RAD, 104, i, 31);
    x.fillStyle = '#020303'; x.fillRect(184, 144, 78, 32); x.strokeStyle = '#4b5055'; x.lineWidth = 2; x.strokeRect(184, 144, 78, 32); texte(x, Math.round(d.alt / 10) * 10, 223, 160, 22, '#f4f2ea', 'center', 700); texte(x, 'PIEDS', 160, 222, 14, '#cfd4d8');
    rayon(x, ((d.alt % 1e5) / 1e5) * 2 * Math.PI, 112, 148, 5); aiguille(x, ((d.alt % 10000) / 10000) * 2 * Math.PI, 78, 17); aiguille(x, ((d.alt % 1000) / 1000) * 2 * Math.PI, 134, 8); moyeu(x);
  }
  function virage(x, d) {
    fondCadran(x); for (const a of [-90, -70, 70, 90]) rayon(x, a * RAD, 128, 150, 7); texte(x, 'G', 52, 236, 24, B, 'center', 700); texte(x, 'D', 268, 236, 24, B, 'center', 700); texte(x, '2 MIN', 160, 284, 17, '#cfd4d8');
    x.save(); x.translate(160, 150); x.rotate(clamp((d.virage || 0) / 3, -1.6, 1.6) * 20 * RAD); x.fillStyle = '#f4f2ea'; x.beginPath(); x.moveTo(-122, -3); x.lineTo(-14, -8); x.arc(0, 0, 16, Math.PI * 1.15, Math.PI * 1.85); x.lineTo(122, -3); x.lineTo(122, 4); x.lineTo(14, 8); x.arc(0, 0, 16, Math.PI * 0.15, Math.PI * 0.85); x.lineTo(-122, 4); x.closePath(); x.fill(); x.fillRect(-3.5, -50, 7, 40); x.fillRect(-28, -42, 56, 6); x.restore();
    x.fillStyle = '#e8e6d6'; x.beginPath(); x.roundRect(98, 224, 124, 30, 15); x.fill(); trait(x, '#111', 3, [143, 224], [143, 254]); trait(x, '#111', 3, [177, 224], [177, 254]); x.fillStyle = '#111'; x.beginPath(); x.arc(160, 240, 12.5, 0, 7); x.fill();
  }
  function gyro(x, d) {
    fondCadran(x); x.save(); x.translate(160, 160); x.rotate(-d.cap * RAD); for (let a = 0; a < 360; a += 5) { const w = a * RAD, q = a % 10 ? 9 : 18; trait(x, B, a % 10 ? 2.4 : 4, [Math.sin(w) * 148, -Math.cos(w) * 148], [Math.sin(w) * (148 - q), -Math.cos(w) * (148 - q)]); if (a % 30 === 0) { x.save(); x.rotate(w); texte(x, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] || a / 10, 0, -108, 29, B, 'center', 700); x.restore(); } } x.restore();
    x.fillStyle = '#ff8a2c'; x.beginPath(); x.moveTo(160, 2); x.lineTo(150, 24); x.lineTo(170, 24); x.fill(); x.strokeStyle = '#ff9a3c'; x.lineWidth = 5; x.lineJoin = 'round'; x.beginPath(); x.moveTo(160, 92); x.lineTo(167, 112); x.lineTo(167, 140); x.lineTo(222, 168); x.lineTo(222, 180); x.lineTo(167, 170); x.lineTo(165, 204); x.lineTo(184, 218); x.lineTo(184, 227); x.lineTo(160, 222); x.lineTo(136, 227); x.lineTo(136, 218); x.lineTo(155, 204); x.lineTo(153, 170); x.lineTo(98, 180); x.lineTo(98, 168); x.lineTo(153, 140); x.lineTo(153, 112); x.closePath(); x.stroke();
  }
  function vario(x, d) {
    const G2 = [2000, 6000], g = Math.abs(d.vs) > 1950 || (x.gamme === 6000 && Math.abs(d.vs) > 1500) ? G2[1] : G2[0]; x.gamme = g; fondCadran(x); const a = (v) => (-90 + (clamp(v, -g, g) / g) * 170) * RAD;
    for (let i = -20; i <= 20; i++) rayon(x, a((i * g) / 20), i % 5 ? 136 : 124, 150, i % 5 ? 2.4 : 5); for (let i = -4; i <= 4; i++) if (Math.abs(i) < 4) chiffre(x, a((i * g) / 4), 100, Math.abs((i * g) / 400), 26); chiffre(x, 90 * RAD, 100, g / 100, 26); texte(x, 'MONTÉE', 176, 106, 15, '#cfd4d8'); texte(x, 'DESCENTE', 176, 216, 15, '#cfd4d8'); texte(x, '100 ft/min', 190, 190, 13, '#cfd4d8'); aiguille(x, a(d.vs), 128); moyeu(x);
  }
  function vor(x) { // aucune radio reçue : drapeau « NAV » et aiguilles au milieu
    fondCadran(x); for (let a = 0; a < 360; a += 5) { const q = a % 10 ? 8 : 16; rayon(x, a * RAD, 148 - q, 148, a % 10 ? 2 : 3.4); if (a % 30 === 0) { x.save(); x.translate(160, 160); x.rotate(a * RAD); texte(x, a / 10, 0, -114, 24, B, 'center', 700); x.restore(); } }
    x.strokeStyle = '#3c4146'; x.lineWidth = 2; x.beginPath(); x.arc(160, 160, 90, 0, 7); x.stroke(); for (let i = -5; i <= 5; i++) if (i) { x.fillStyle = B; for (const [a, b] of [[160 + i * 15, 160], [160, 160 + i * 15]]) { x.beginPath(); x.arc(a, b, 3.4, 0, 7); x.fill(); } } x.strokeStyle = B; x.lineWidth = 3; x.beginPath(); x.arc(160, 160, 10, 0, 7); x.stroke(); trait(x, '#f4f2ea', 5, [160, 78], [160, 242]); x.fillStyle = '#d5382c'; x.fillRect(184, 190, 46, 24); texte(x, 'NAV', 207, 202, 17, '#fff', 'center', 700);
  }
  // Petit manomètre : « fixe:titre|unité|mini|maxi|pas ». Valeur non transmise : l'aiguille reste au repos, sous le zéro.
  // Dans le simulateur : le vrai régime du moteur, et des valeurs normales ailleurs (pas de panne, et l'essence ne baisse pas)
  const fixe = (nom, unite, a, b, pas) => (x, d) => { const c = d.cmd, v = !c ? null : nom === 'RPM' ? 7 + 20 * c.N : a + (b - a) * (nom === 'FUEL' ? 0.86 : 0.58), vu = v == null ? -1 : Math.round(((v - a) / (b - a)) * 500); if (x.vu === vu) return false; x.vu = vu; fondCadran(x); texte(x, nom, 160, 216, nom.length > 5 ? 26 : 34, B, 'center', 700); texte(x, unite, 160, 248, 22, '#cfd4d8'); const A0 = (v) => (-125 + ((v - a) / (b - a)) * 250) * RAD, n = Math.round((b - a) / pas); x.strokeStyle = '#2fae5a'; x.lineWidth = 12; x.beginPath(); x.arc(160, 160, 143, A0(a + (b - a) * 0.35) - Math.PI / 2, A0(a + (b - a) * 0.8) - Math.PI / 2); x.stroke(); rayon(x, A0(b), 118, 150, 7, '#e2402f'); for (let i = 0; i <= n * 5; i++) rayon(x, A0(a + (i * pas) / 5), i % 5 ? 132 : 120, 150, i % 5 ? 2.6 : 5); for (let i = 0; i <= n; i++) if (n < 6 || i % 2 === 0) chiffre(x, A0(a + i * pas), 92, a + i * pas, 28); aiguille(x, v == null ? -136 * RAD : A0(v), 124, 11); moyeu(x, 16); return true; };
  // Viseur tête haute : 25,8 pixels par degré, pour que sa ligne d'horizon tombe sur le vrai horizon
  function hud(x, d) { // 440 × 512
    const U = '#2cf06a', e = 25.8, cy = 256 - 47; x.clearRect(0, 0, 440, 512); x.shadowColor = 'rgba(70,255,130,.55)'; x.shadowBlur = 5; x.lineCap = 'round'; const L = (...p) => trait(x, U, 3.2, ...p);
    x.save(); x.beginPath(); x.rect(96, 66, 248, 392); x.clip(); x.translate(220, cy); x.rotate(-d.roulis * RAD); x.translate(0, d.assiette * e); for (let a = -30; a <= 30; a += 5) { x.setLineDash(a < 0 ? [11, 8] : []); const l = a ? 92 : 190, s = a ? Math.sign(a) * 9 : 0; L([-l, -a * e], [-34, -a * e]); L([34, -a * e], [l, -a * e]); x.setLineDash([]); if (a) { L([-l, -a * e], [-l, -a * e + s]); L([l, -a * e], [l, -a * e + s]); texte(x, Math.abs(a), -l + 2, -a * e + s * 2.2, 15, U); texte(x, Math.abs(a), l - 2, -a * e + s * 2.2, 15, U); } } x.restore();
    L([207, cy], [215, cy]); L([225, cy], [233, cy]); L([220, cy - 5], [220, cy + 5]);
    for (const [g, v, n] of [[8, Math.round(d.vitesse || 0), d.simule ? 'VIT' : 'SOL'], [346, Math.round(d.alt / 10) * 10, 'ALT']]) { x.strokeStyle = U; x.lineWidth = 2.6; x.strokeRect(g, cy - 17, 86, 34); texte(x, v, g + 43, cy + 1, 24, U, 'center', 700); texte(x, n, g + 43, cy + 32, 14, U); } for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) { const a = cy - i * 22; L([86, a], [i % 2 ? 80 : 74, a]); L([354, a], [i % 2 ? 360 : 366, a]); }
    for (let a = Math.floor((d.cap - 14) / 5) * 5; a <= d.cap + 14; a += 5) { const px = 220 + (a - d.cap) * 8; L([px, 54], [px, a % 10 ? 47 : 41]); if (a % 10 === 0) texte(x, deux((capDe(a) / 10) % 36), px, 28, 17, U); } x.strokeStyle = U; x.beginPath(); x.moveTo(220, 58); x.lineTo(213, 70); x.lineTo(227, 70); x.closePath(); x.stroke();
    x.save(); x.translate(220, cy); for (const a of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) { const w = a * RAD, q = a % 30 ? 8 : 14; L([Math.sin(w) * 236, Math.cos(w) * 236], [Math.sin(w) * (236 + q), Math.cos(w) * (236 + q)]); } x.rotate(-clamp(d.roulis, -50, 50) * RAD); x.beginPath(); x.moveTo(0, 232); x.lineTo(-7, 218); x.lineTo(7, 218); x.closePath(); x.stroke(); x.restore(); texte(x, d.nom || '', 60, 486, 15, U); texte(x, `${d.vs < -50 ? '-' : '+'}${Math.abs(Math.round(d.vs / 100) * 100)}`, 389, 486, 15, U); x.shadowBlur = 0;
  }
  function miroir(x, d) { x.save(); x.fillStyle = '#9fc3e6'; x.fillRect(0, 0, 250, 100); x.translate(125, 52 - d.assiette * 2.4); x.rotate(d.roulis * RAD); const g = x.createLinearGradient(0, -80, 0, 0); g.addColorStop(0, '#5b92c8'); g.addColorStop(1, '#dbe7ee'); x.fillStyle = g; x.fillRect(-300, -220, 600, 221); x.fillStyle = '#73806c'; x.fillRect(-300, 0, 600, 260); x.restore(); x.fillStyle = 'rgba(20,24,28,.82)'; x.beginPath(); x.moveTo(62, 100); x.lineTo(84, 46); x.lineTo(166, 46); x.lineTo(188, 100); x.fill(); }

  // nom : [dessin, largeur, hauteur, délai entre deux dessins en ms, transparent]
  const ECRANS = {
    pfd: [pfdAirbus, 640, 640, 60], nd: [(x, d) => carte(x, d, false), 640, 640, 300], ndB: [(x, d) => carte(x, d, true), 640, 640, 300], ewd: [fiche, 640, 640, 120], sd: [position, 640, 640, 500], isis: [isis, 320, 320, 90], horloge: [horloge, 320, 320, 500], freins: [freins, 320, 320, 120], mcdu: [mcdu, 480, 380, 700], compas: [compas, 208, 120, 120], train: [train, 80, 70, 400],
    pfdB: [pfdBoeing, 640, 640, 60], isisB: [isis, 320, 320, 90], rmi: [rmi, 320, 320, 120],
    ...Object.fromEntries(['vit', 'cap', 'alt', 'vs'].map((k) => [`mcp-${k}`, [(x, d) => { noir(x); texte(x, k === 'vit' ? deux(d.cmd?.auto || d.vitesse || 0, 3) : k === 'cap' ? deux(capDe(d.cap), 3) : k === 'alt' ? Math.round(d.alt / 100) * 100 : `${d.vs < -50 ? '-' : d.vs > 50 ? '+' : ''}${Math.abs(Math.round(d.vs / 100) * 100)}`, 128, 44, 74, '#ffb35a', 'center', 700); }, 256, 80, 250]])),
    anemo: [anemo, 320, 320, 90], horizon: [cadranHorizon, 320, 320, 50], alti: [alti, 320, 320, 60], virage: [virage, 320, 320, 90], gyro: [gyro, 320, 320, 90], vario: [vario, 320, 320, 90], vor: [vor, 320, 320, 60000], hud: [hud, 440, 512, 40, true], miroir: [miroir, 250, 100, 120],
    pfdC: [pfdBoeing, 640, 640, 60], fcuC: [bandeau(170, [['vit', 110, 1], ['cap', 330, 1], ['alt', 590, 1], ['vs', 880, 1]], '#7dff9a', 0.5), 1024, 170, 200],
    fcu: [bandeau(58, [['vit', 62, 0], ['cap', 260, 0], ['alt', 735, 0], ['vs', 955, 0]], '#ffb35a'), 1024, 58, 200],
  };

  // ---------------------------------------------------------------------
  // Matières : lumière du ciel gardée dans le fichier (attribut « cuit »), soleil calculé ici
  // ---------------------------------------------------------------------
  const VITRES_MAX = 8;
  const SOLEIL = `
    uniform vec3 uCiel, uRebond, uSol; uniform float uNuit, uDehors; uniform int uNb; uniform float uRond;
    uniform vec4 uPlan[${VITRES_MAX}], uBord[${VITRES_MAX * 4}];
    varying vec3 vCuit, vOu;
    // Le rayon venu du soleil passe-t-il par une vitre ? Bord adouci selon la distance.
    float parVitre(vec3 p) {
      if (uNb == 0) return 1.;
      float l = 0.;
      for (int i = 0; i < ${VITRES_MAX}; i++) {
        if (i >= uNb) break;
        float k = dot(uPlan[i].xyz, uSol); if (k > -.02) continue;
        float t = (uPlan[i].w - dot(uPlan[i].xyz, p)) / k; if (t < -.002) continue;
        vec3 q = p + uSol * t; vec4 d = vec4(0.);
        for (int j = 0; j < 4; j++) d[j] = dot(uBord[i * 4 + j].xyz, q) + uBord[i * 4 + j].w;
        vec4 m = max(vec4(uRond) - d, 0.); float b = uRond - length(m), e = .0012 + t * .006;
        l += smoothstep(-e, e, b);
      }
      return min(l, 1.);
    }
    float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      #define H(a) fract(sin(dot(i + a, vec3(127.1, 311.7, 74.7))) * 43758.5453)
      return mix(mix(mix(H(vec3(0,0,0)), H(vec3(1,0,0)), f.x), mix(H(vec3(0,1,0)), H(vec3(1,1,0)), f.x), f.y), mix(mix(H(vec3(0,0,1)), H(vec3(1,0,1)), f.x), mix(H(vec3(0,1,1)), H(vec3(1,1,1)), f.x), f.y), f.z); }
  `;
  function matiere(THREE, U, o, { tissu = 0, relief = 0, reflets = 1, panneau = false, dehors = false } = {}) {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 cuit; varying vec3 vCuit, vOu;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCuit = cuit.rgb * cuit.rgb * 2.; vOu = (modelMatrix * vec4(position, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SOLEIL}`)
        // Grain de la peinture, trame du tissu
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          ${relief ? `{ float loin = smoothstep(1.3, .3, length(vViewPosition)); vec3 p = vOu * ${tissu ? '950.' : '900.'}; float a = grain(p), bx = grain(p + vec3(1.3, 0., 0.)) - a, by = grain(p + vec3(0., 1.3, 0.)) - a, bz = grain(p + vec3(0., 0., 1.3)) - a;
            normal = normalize(normal + mat3(viewMatrix) * vec3(bx, by, bz) * ${relief.toFixed(3)} * loin); diffuseColor.rgb *= 1. + (a - .5) * ${(tissu ? 0.34 : 0.07).toFixed(2)} * loin; }` : ''}
          diffuseColor.rgb *= .985 + .03 * grain(vOu * 5.);`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
          { float ouvert = ${dehors ? '.7' : 'parVitre(vOu)'}; reflectedLight.directDiffuse *= ouvert; reflectedLight.directSpecular *= ouvert; }`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          { float c = dot(vCuit, vec3(.333)), fond = c + .05 * (1. - exp(-c * 9.)) + .024; // un appareil photo relève un peu les ombres
            vec3 teinte = mix(vec3(1.), vCuit / max(c, .001), .4); // les parois ne bleuissent qu'un peu sous la lumière du ciel
            iblIrradiance = vec3(0.); irradiance = PI * (teinte * fond * uCiel * ${dehors ? 'uDehors' : '1.'} + uRebond * (c + .03) + vec3(1., .62, .34) * uNuit * (.06 + .34 * c)); radiance *= clamp(c * 3.2, .04, 1.) * ${reflets.toFixed(2)}; }`);
      if (panneau) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { vec3 e = diffuseColor.rgb; totalEmissiveRadiance += e * smoothstep(.4, .7, max(e.r, max(e.g, e.b))) * vec3(1., .66, .33) * uNuit * 2.4; }`);
    };
    m.customProgramCacheKey = () => `cockpit${tissu}|${relief}|${reflets}|${panneau}|${dehors}`;
    return m;
  }
  const RELIEFS = { mur: 0.22, plaque: 0.12, tableau: 0.16, casquette: 0.22, console: 0.2, cuir: 0.16, caoutchouc: 0.3, sol: 0.7, bas: 0.3, housse: 0.4, coqueSiege: 0.16, noir: 0.12, mat: 0.2 };
  const TISSUS = { tissu: 0.5, sangle: 0.4, laine: 1.2 };

  // Où regarder pour voir les commandes : nom, côté (+ à gauche), hauteur, grossissement
  const REGARDS = {
    airbus: [['Manche', 60, -38, 1.05], ['Manettes', -47, -44, 1.1]], boeing: [['Commandes', -22, -40, 0.95]], jumbo: [['Commandes', -22, -40, 0.95]],
    leger: [['Commandes', -12, -31, 1]], chasse: [['Commandes', 0, -44, 1]],
  };
  // Téléphone tenu debout : l'image est étroite, on regarde une main après l'autre
  const DEBOUT = {
    boeing: [['Volant', 4, -46, 0.9], ['Manettes', -47, -56, 0.95]], jumbo: [['Volant', 4, -46, 0.9], ['Manettes', -47, -56, 0.95]], leger: [['Commandes', -9, -44, 0.85]],
    airbus: [['Manche', 60, -50, 0.95], ['Manettes', -47, -58, 0.95]], chasse: [['Gaz', 40, -58, 0.9], ['Manche', -40, -58, 0.9]],
  };

  // =====================================================================
  // Un poste prêt à afficher. gltf : fichier chargé
  // =====================================================================
  function construit(THREE, gltf, { petit = false, dehors = true, helice: tourne = dehors } = {}) {
    const racine = gltf.scene, jetables = [], groupe = new THREE.Group(); let E = null;
    racine.traverse((o) => { if (o.userData.ecrans) E = o.userData; });
    const U = { uCiel: { value: new THREE.Color() }, uRebond: { value: new THREE.Color() }, uSol: { value: new THREE.Vector3(0, 1, 0) }, uNuit: { value: 0 }, uDehors: { value: E.ouvert ? 1 : 0.5 }, uNb: { value: 0 }, uRond: { value: E.coins }, uPlan: { value: [] }, uBord: { value: [] } };
    // Vitres : plan et quatre bords, tournés vers le milieu
    const V3 = (p) => new THREE.Vector3(...p), vitres = [];
    for (let i = 0; i < VITRES_MAX; i++) {
      const q = E.vitres[i]?.map(V3);
      if (!q) { U.uPlan.value.push(new THREE.Vector4()); for (let j = 0; j < 4; j++) U.uBord.value.push(new THREE.Vector4()); continue; }
      const mil = q.reduce((a, b) => a.clone().add(b)).multiplyScalar(0.25), n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize();
      if (n.dot(mil) > 0) n.negate(); // vers l'intérieur
      U.uPlan.value.push(new THREE.Vector4(n.x, n.y, n.z, n.dot(mil))); let aire = 0;
      q.forEach((a, j) => { const b = q[(j + 1) % 4], d = b.clone().sub(a), k = n.clone().cross(d).normalize(); if (k.dot(mil.clone().sub(a)) < 0) k.negate(); U.uBord.value.push(new THREE.Vector4(k.x, k.y, k.z, -k.dot(a))); aire += d.length() * k.dot(mil.clone().sub(a)) / 2; });
      vitres.push({ q, n, mil, aire }); U.uNb.value++;
    }
    const taille = petit ? 1024 : 2048, mats = [];
    // Verre : seulement un léger reflet de l'intérieur
    const verre = new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.08, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.8 });
    verre.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nreflectedLight.directSpecular *= .12;'); }; // reflet du soleil adouci : il ne doit pas éblouir
    const maillages = []; racine.traverse((o) => { if (o.isMesh) maillages.push(o); });
    for (const o of maillages) {
      if (o.material.name.startsWith('ext') && !(dehors === 'capot' ? o.material.name === 'extCapot' : dehors)) { o.geometry.dispose(); o.removeFromParent(); continue; }
      const g = o.geometry, nom = o.material.name, P = nom.startsWith('P:') && E.panneaux[nom.slice(2)];
      g.setAttribute('cuit', g.attributes.color); g.deleteAttribute('color'); o.frustumCulled = false;
      if (nom === 'bulle') { o.material = verre; o.renderOrder = 10; jetables.push(g); continue; } // verrière d'une seule pièce
      let m;
      if (P) {
        const t = new THREE.CanvasTexture(peint(P, !petit && /^(plafond|pedAr|pedAv)$/.test(nom.slice(2)) ? taille * 1.5 : taille)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; jetables.push(t);
        m = matiere(THREE, U, { map: t, roughness: 0.55, metalness: 0 }, { panneau: true });
      } else m = matiere(THREE, U, { color: o.material.color, roughness: o.material.roughness, metalness: o.material.metalness }, { tissu: TISSUS[nom] ? 1 : 0, relief: TISSUS[nom] || RELIEFS[nom] || 0, reflets: TISSUS[nom] || /^(casquette|sol|bas|mat|caoutchouc|housse)$/.test(nom) ? 0.25 : 1, dehors: nom.startsWith('ext') });
      o.material = m; mats.push(m); jetables.push(g, m);
      o.castShadow = !/^(mur|joint|sol|P:)/.test(nom); o.receiveShadow = !nom.startsWith('ext');
    }
    groupe.add(racine);

    // Pièces mobiles : chacune est accrochée à son point fixe, éventuellement sur une autre pièce mobile
    const mobiles = [], accroche = {};
    for (const [nom, { c, axes, dans }] of Object.entries(E.mobiles || {})) {
      const p = E.mobiles[dans]?.c || [0, 0, 0], g = new THREE.Group(), repos = new THREE.Vector3(...c.map((v, i) => v - p[i]));
      g.position.copy(repos); (accroche[dans] || groupe).add(g); accroche[nom] = g;
      for (const o of maillages) if (o.userData.mobile === nom && o.parent) { g.add(o); o.position.set(-c[0], -c[1], -c[2]); }
      mobiles.push({ g, repos, axes: axes.map((a) => ({ ...a, v: a.base || 0, r: a.r && [new THREE.Vector3(...a.r.slice(0, 3)).normalize(), a.r[3] * RAD], t: a.t && new THREE.Vector3(...a.t) })) });
    }
    const tour = new THREE.Quaternion(), LENTS = { roulis: 0.045, tangage: 0.045, lacet: 0.06, vibre: 0, trim: 0.12 }; // temps de réponse, en secondes ; 0,13 pour les leviers
    // e : commandes, de 0 à 1 ou de −1 à 1. Une commande absente laisse la pièce au repos. Renvoie vrai si quelque chose a bougé
    function bouge(e, dt) {
      let fait = false;
      for (const { g, repos, axes } of mobiles) {
        let change = false;
        for (const a of axes) {
          let c = e[a.q] ?? a.base ?? 0; if (a.crans) { const i = clamp(Math.floor(c), 0, a.crans.length - 2); c = lerp(a.crans[i], a.crans[i + 1], c - i); }
          const v = Math.abs(c - a.v) < 1e-4 ? c : a.v + (c - a.v) * (dt ? 1 - Math.exp(-dt / (LENTS[a.q] ?? 0.13)) : 1);
          if (v !== a.v) { a.v = v; change = true; }
        }
        if (!change) continue;
        fait = true; g.position.copy(repos); g.quaternion.identity();
        for (const { v, base = 0, r, t } of axes) { if (r) g.quaternion.multiply(tour.setFromAxisAngle(r[0], r[1] * (v - base))); if (t) g.position.addScaledVector(t, v - base); }
      }
      return fait;
    }

    // Écrans : image qui éclaire, derrière un verre un peu brillant
    const images = {}, aRafraichir = [], radars = [];
    for (const { quoi, m, l, h, rond } of E.ecrans) {
      const D = ECRANS[quoi] || (quoi.startsWith('fixe:') && ((p) => [fixe(p[0], p[1], +p[2], +p[3], +p[4]), 320, 320, 90])(quoi.slice(5).split('|'))) || (quoi.startsWith('feu:') && feu(...quoi.slice(4).split('|'), l, h)); if (!D) continue;
      if (!images[quoi]) {
        const x = toile(D[1], D[2]), t = new THREE.CanvasTexture(x.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        const mat = D[4] ? new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: '#020304', emissive: '#ffffff', emissiveMap: t, roughness: 0.22, metalness: 0, side: THREE.FrontSide });
        if (!D[4]) mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCuit, vOu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCuit = vec3(.12); vOu = (modelMatrix * vec4(position, 1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SOLEIL}`).replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n{ float ouvert = parVitre(vOu); reflectedLight.directDiffuse *= ouvert; reflectedLight.directSpecular *= ouvert; }').replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance = vec3(0.); radiance *= .55;'); };
        if (!D[4]) mat.customProgramCacheKey = () => 'cockpit-ecran';
        images[quoi] = { x, t, mat, D }; jetables.push(t, mat); aRafraichir.push([quoi, images[quoi]]);
      }
      const g = rond ? new THREE.CircleGeometry(l / 2, 48) : new THREE.PlaneGeometry(l, h), o = new THREE.Mesh(g, images[quoi].mat); if (D[4]) o.renderOrder = 12; jetables.push(g);
      o.matrixAutoUpdate = false; o.matrix.set(...m, 0, 0, 0, 1); o.frustumCulled = false; o.receiveShadow = true; groupe.add(o);
      if (/^ndB?$/.test(quoi)) { const [a, b, c] = [3, 7, 11].map((i, k) => m[i] - E.yeux[k]), D = Math.hypot(a, b, c); radars.push({ D, vu: ['Radar', Math.atan2(a, c) / RAD, Math.asin(b / D) / RAD, 1, [h, l].map((q) => (2 * Math.atan(q / 2 / D)) / RAD)], envers: o.matrix.clone().invert(), l, h }); }
    }
    radars.sort((a, b) => a.D - b.D); // le plus proche des yeux d'abord
    const pos = [];
    for (const { q } of vitres) for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...q[i].toArray());
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const o = new THREE.Mesh(g, verre); o.frustumCulled = false; o.renderOrder = 10; groupe.add(o); jetables.push(g); } jetables.push(verre);

    // Hélice ou rotor : disque flou, avec l'ombre des pales qui passent
    let helice = null;
    if (E.helice && tourne) {
      const { c, n, r, pales } = E.helice, g = new THREE.CircleGeometry(r, 72); jetables.push(g);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { a: { value: 0 }, k: { value: 1 } }, vertexShader: 'varying vec2 q; void main() { q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 q; uniform float a, k; void main() { float r = length(q), w = atan(q.y, q.x) - a, s = pow(.5 + .5 * cos(w * ${pales}.), 5.); float f = smoothstep(.1, .3, r) * smoothstep(1., .78, r); gl_FragColor = vec4(vec3(.1, .105, .11) * k, f * (.025 + .08 * s)); }` }); jetables.push(m);
      helice = new THREE.Mesh(g, m); helice.position.set(...c); helice.lookAt(c[0] + n[0], c[1] + n[1], c[2] + n[2]); helice.frustumCulled = false; helice.renderOrder = 5; groupe.add(helice);
    }
    const soleil = new THREE.DirectionalLight('#fff1d8', 1); soleil.castShadow = true; soleil.shadow.mapSize.set(petit ? 1024 : 2048, petit ? 1024 : 2048);
    Object.assign(soleil.shadow.camera, { left: -1.75, right: 1.75, top: 1.75, bottom: -1.75, near: 0.1, far: 9 }); soleil.shadow.bias = -0.0004; soleil.shadow.normalBias = 0.006; soleil.shadow.autoUpdate = false; soleil.shadow.radius = 2.5;
    groupe.add(soleil, soleil.target);
    const fait = {}, dernier = new THREE.Vector3(), poste = racine.children.find((o) => o.userData.ecrans)?.name || racine.name; let reflet = null, avant = null, eteint = false;
    return {
      groupe, poste, // Coups d'œil : nom, direction (gauche, haut), grossissement ; pour le radar, la hauteur et la largeur de l'écran vues d'ici, en degrés
      get regards() { return [...((innerWidth < innerHeight * 0.8 && DEBOUT[poste]) || REGARDS[poste] || []), ...(radars.length ? [radars[0].vu] : [])]; }, radar: radars[0]?.vu,
      // Le rayon parti de o vers v (repère du poste) touche-t-il un radar ?
      surRadar: (o, v) => radars.some(({ envers, l, h }) => { const p = o.clone().applyMatrix4(envers), q = v.clone().transformDirection(envers), k = -p.z / q.z; return k > 0 && Math.abs(p.x + q.x * k) < l / 2 && Math.abs(p.y + q.y * k) < h / 2; }),
      oeil: E.yeux, regard: E.regard, bornes: E.bornes, champ: E.champ,
      // Reflets : image de la cabine prise depuis l'œil du pilote. À appeler pendant le dessin de la carte.
      prepare(renderer, scene) {
        if (reflet) return;
        const g = new THREE.SphereGeometry(9, 24, 16), c = [], A = g.attributes.position, haut = new THREE.Color('#6ea4e0'), bas = new THREE.Color('#e3eef6'), terre = new THREE.Color('#8b9488'), k = new THREE.Color();
        for (let i = 0; i < A.count; i++) { const y = A.getY(i) / 9; k.copy(bas).lerp(y > 0 ? haut : terre, Math.min(1, Math.abs(y) * (y > 0 ? 1.4 : 5))); c.push(k.r, k.g, k.b); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }), o = new THREE.Mesh(g, m); groupe.add(o);
        const gen = new THREE.PMREMGenerator(renderer), tm = renderer.toneMapping; verre.visible = false; renderer.toneMapping = THREE.NoToneMapping;
        reflet = gen.fromScene(scene, 0.01, 0.02, 20, { position: new THREE.Vector3(...E.yeux) }); renderer.toneMapping = tm; gen.dispose(); verre.visible = true;
        groupe.remove(o); g.dispose(); m.dispose(); for (const q of [...mats, verre, ...Object.values(images).map((i) => i.mat).filter((q) => q.isMeshStandardMaterial)]) { q.envMap = reflet.texture; q.needsUpdate = true; }
      },
      // Soleil (direction dans le repère de l'avion) et ciel. nuit : 0 à 1
      eclaire(dir, couleur, nuit = 0, force = 1) {
        const j = 1 - nuit, entre = vitres.length ? vitres.reduce((s, v) => s + Math.max(0, -v.n.dot(dir)) * v.aire, 0) : 1.2;
        U.uSol.value.copy(dir); U.uNuit.value = nuit; U.uCiel.value.set('#f4f8ff').multiplyScalar((E.ouvert ? 1.3 : 4.9) * (E.lum || 1) * j * force + (E.ouvert ? 0.06 : 0.26) * nuit); if (helice) helice.material.uniforms.k.value = j + 0.15; U.uRebond.value.set(couleur).multiplyScalar(1.1 * entre * j * force);
        soleil.color.set(couleur); soleil.intensity = 9 * j * force; soleil.position.copy(dir).multiplyScalar(4.5); soleil.visible = j > 0.02;
        for (const i of Object.values(images)) if (i.mat.isMeshStandardMaterial) { i.lum = 1.6 * j + 1.15 * nuit; i.mat.emissiveIntensity = eteint ? 0 : i.lum; } else i.mat.color.setScalar(1 - 0.45 * nuit); verre.envMapIntensity = 0.4 * j + 0.5 * nuit;
        for (const m of mats) m.envMapIntensity = 0.9 * j + 0.12 * nuit;
        if (dernier.distanceToSquared(dir) > 1e-5) { dernier.copy(dir); soleil.shadow.needsUpdate = true; }
      },
      maj(d, ts) {
        if (bouge({ train: d.train > 0.5 ? 1 : 0, ...d.cmd }, avant == null ? 0 : Math.min(1, (ts - avant) / 1000))) soleil.shadow.needsUpdate = true; avant = ts;
        if (Boolean(d.cmd?.noir) !== eteint) { eteint = !eteint; for (const i of Object.values(images)) if (i.mat.isMeshStandardMaterial) i.mat.emissiveIntensity = eteint ? 0 : i.lum ?? 1; else i.mat.visible = !eteint; } // panne électrique : écrans noirs
        if (helice) { helice.visible = !d.arrete; helice.material.uniforms.a.value = (ts * 0.00041 * E.helice.tours * 6) % (2 * Math.PI); } for (const [nom, i] of aRafraichir) { if (fait[nom] && ts - fait[nom] < i.D[3]) continue; fait[nom] = ts; if (i.D[0](i.x, d) !== false) i.t.needsUpdate = true; } },
      jette() { for (const j of jetables) j.dispose(); soleil.shadow.map?.dispose(); reflet?.dispose(); },
    };
  }
  return { construit };
})();
