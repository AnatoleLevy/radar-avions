// =====================================================================
//  Intérieur des avions pour le suivi 3D : le poste de pilotage et la cabine vue
//  depuis un siège près d'un hublot. Chargé seulement avec la vue 3D.
//
//  Ce sont des intérieurs « types » (avion de ligne, petit avion, hélicoptère, chasseur),
//  construits ici avec des formes simples. Les écrans et les cadrans, eux, affichent
//  uniquement ce que l'avion transmet : position, altitude, vitesse par rapport au sol,
//  cap, montée, inclinaison. Rien d'autre n'est inventé.
//
//  Repère, en mètres : x vers la gauche de l'avion, y vers le haut, z vers l'avant.
// =====================================================================
'use strict';

window.CABINE = (function () {
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const mix = (p, q, u) => p.map((v, i) => lerp(v, q[i], u));
  const sub = (p, q) => p.map((v, i) => v - q[i]);
  const long = (p) => Math.hypot(...p) || 1;
  const miroir = ([x, y, z]) => [-x, y, z];

  // ---------------------------------------------------------------------
  // Atelier : assemble des formes en un seul objet. L'éclairage est calculé une fois et gardé dans
  // la couleur des points : lampes = [x, y, z, force, portée], amb = lumière ambiante.
  // ---------------------------------------------------------------------
  function atelier(THREE, oeil, lampes, amb) {
    const P = [], C = [], jetables = [], groupe = new THREE.Group();
    const c = new THREE.Color(), p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(), E = new THREE.Vector3(...oeil);
    const api = {
      groupe,
      geo(g, couleur, m, force = 1) {
        if (!g.attributes.normal) g.computeVertexNormals();
        if (m) g.applyMatrix4(m);
        const h = g.index ? g.toNonIndexed() : g, A = h.attributes.position, N = h.attributes.normal;
        for (let i = 0; i < A.count; i++) {
          p.fromBufferAttribute(A, i); n.fromBufferAttribute(N, i);
          if (n.dot(d.copy(E).sub(p)) < 0) n.negate(); // la face vue est celle tournée vers l'œil
          let l = amb;
          for (const [x, y, z, k, r] of lampes) { d.set(x, y, z).sub(p); const D = d.length() || 1; l += (k * Math.max(0, n.dot(d) / D)) / (1 + (D / r) ** 2); }
          l *= force * lerp(0.55, 1, clamp((p.y + 1) / 0.9, 0, 1)); // plus sombre vers le plancher
          c.set(couleur).multiplyScalar(l);
          P.push(p.x, p.y, p.z); C.push(c.r, c.g, c.b);
        }
        g.dispose(); if (h !== g) h.dispose();
        return api;
      },
      // Surface tendue entre quatre coins
      nappe(a, b, c2, d2, couleur, { n: nu = 5, m: nv = 5, force } = {}) { return api.grille((u, v) => mix(mix(a, b, u), mix(d2, c2, u), v), nu, nv, couleur, force); },
      grille(f, nu, nv, couleur, force) {
        const pos = [], idx = [];
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...f(i / nu, j / nv));
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
        return api.geo(maille(THREE, pos, idx), couleur, null, force);
      },
      // Bande entre deux contours fermés de même nombre de points
      anneau(A, B, couleur, force) {
        const k = A.length, pos = [...A.flat(), ...B.flat()], idx = [];
        for (let i = 0; i < k; i++) { const j = (i + 1) % k; idx.push(i, j, k + j, i, k + j, k + i); }
        return api.geo(maille(THREE, pos, idx), couleur, null, force);
      },
      boite(x, y, z, l, h, e, couleur, { rx = 0, rz = 0, force } = {}) {
        return api.geo(new THREE.BoxGeometry(l, h, e, 3, 3, 3), couleur, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z), force);
      },
      // Bloc aux bords arrondis (sièges)
      coussin(x, y, z, l, h, e, r, couleur, { rx = 0 } = {}) {
        const s = new THREE.Shape(), a = l / 2 - r * 0.4, b = h / 2 - r * 0.4, q = r;
        s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.quadraticCurveTo(a, -b, a, -b + q); s.lineTo(a, b - q); s.quadraticCurveTo(a, b, a - q, b); s.lineTo(-a + q, b); s.quadraticCurveTo(-a, b, -a, b - q); s.lineTo(-a, -b + q); s.quadraticCurveTo(-a, -b, -a + q, -b);
        const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, e - r * 0.8), bevelEnabled: true, bevelSize: r * 0.4, bevelThickness: r * 0.4, bevelSegments: 4, curveSegments: 6 });
        g.translate(0, 0, -(e - r * 0.8) / 2);
        return api.geo(g, couleur, new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z));
      },
      tuyau(points, r, couleur, n2 = 24) {
        return api.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q))), n2, r, 10), couleur);
      },
      // Écran ou cadran : image dessinée, tournée vers l'arrière. haut = direction du haut de l'écran
      ecran([x, y, z], l, h, image, { incl = 0, transparent = false, cote = 1 } = {}) {
        const g = new THREE.PlaneGeometry(l, h), t = new THREE.CanvasTexture(image);
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
        const mat = new THREE.MeshBasicMaterial({ map: t, transparent, depthWrite: !transparent, side: THREE.DoubleSide });
        const o = new THREE.Mesh(g, mat);
        o.rotation.set(0, Math.PI, 0); o.rotateX(-incl); o.scale.x = cote;
        o.position.set(x, y, z); o.frustumCulled = false; if (transparent) o.renderOrder = 5;
        groupe.add(o); jetables.push(g, mat, t);
        return t;
      },
      fini() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), o = new THREE.Mesh(g, mat);
        o.frustumCulled = false; groupe.add(o); jetables.push(g, mat);
        // L'intérieur se dessine par-dessus le modèle 3D : rien de l'avion ne peut traverser la cabine
        groupe.traverse((m) => { m.renderOrder += 1000; });
        o.renderOrder = 999;
        o.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); };
        return groupe;
      },
      jette() { for (const j of jetables) j.dispose(); },
    };
    return api;
  }
  function maille(THREE, pos, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // ---------------------------------------------------------------------
  // Dessins des écrans
  // ---------------------------------------------------------------------
  const toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c.getContext('2d'); };
  const texte = (x, t, px, py, taille, couleur = '#fff', aligne = 'center', gras = 500) => { x.font = `${gras} ${taille}px "IBM Plex Mono", ui-monospace, Menlo, monospace`; x.fillStyle = couleur; x.textAlign = aligne; x.textBaseline = 'middle'; x.fillText(t, px, py); };
  const deux = (v, n = 2) => String(Math.round(v)).padStart(n, '0');
  const capDe = (h) => ((Math.round(h) % 360) + 360) % 360 || 360;

  // Horizon artificiel : ciel, terre et échelle d'assiette. e = pixels par degré
  function horizon(x, cx, cy, r, d, e, rond) {
    x.save(); x.beginPath(); if (rond) x.arc(cx, cy, r, 0, 7); else x.rect(cx - r, cy - r, 2 * r, 2 * r); x.clip();
    x.translate(cx, cy); x.rotate(-d.roulis * RAD); x.translate(0, d.assiette * e);
    x.fillStyle = '#2f86d6'; x.fillRect(-900, -1500, 1800, 1500); x.fillStyle = '#7a4d24'; x.fillRect(-900, 0, 1800, 1500);
    x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(-900, 0); x.lineTo(900, 0); x.stroke();
    x.lineWidth = 2; x.beginPath();
    for (let a = -30; a <= 30; a += 2.5) { if (!a) continue; const l = a % 10 ? (a % 5 ? 10 : 20) : 38; x.moveTo(-l * r / 130, -a * e); x.lineTo(l * r / 130, -a * e); }
    x.stroke();
    for (const a of [-20, -10, 10, 20]) for (const c of [-1, 1]) texte(x, Math.abs(a), c * 54 * r / 130, -a * e, 15 * r / 130);
    x.restore();
    // Échelle d'inclinaison et maquette
    x.save(); x.translate(cx, cy); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath();
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const s = Math.sin(a * RAD), k = -Math.cos(a * RAD), R = r * 0.86; x.moveTo(s * R, k * R); x.lineTo(s * R * (a % 30 ? 1.05 : 1.1), k * R * (a % 30 ? 1.05 : 1.1)); }
    x.stroke(); x.rotate(-d.roulis * RAD); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -r * 0.85); x.lineTo(-r * 0.05, -r * 0.76); x.lineTo(r * 0.05, -r * 0.76); x.fill(); x.restore();
    x.fillStyle = '#111'; x.strokeStyle = '#ffd23c'; x.lineWidth = 3;
    for (const c of [-1, 1]) { x.beginPath(); x.rect(cx + c * r * 0.45 - r * 0.17, cy - 4, r * 0.34, 8); x.fill(); x.stroke(); }
    x.beginPath(); x.rect(cx - 4, cy - 4, 8, 8); x.fill(); x.stroke();
  }
  // Ruban gradué (vitesse ou altitude)
  function ruban(x, g, y0, l, h, v, pas, marque, pxU, droite) {
    x.save(); x.beginPath(); x.rect(g, y0, l, h); x.clip();
    x.fillStyle = 'rgba(58,64,72,.96)'; x.fillRect(g, y0, l, h); x.strokeStyle = '#fff'; x.lineWidth = 2;
    const cy = y0 + h / 2, n = Math.ceil(h / 2 / pxU / pas) + 1, b = Math.round(v / pas);
    for (let i = b - n; i <= b + n; i++) {
      const q = i * pas, y = cy - (q - v) * pxU; if (q < 0) continue;
      x.beginPath(); x.moveTo(droite ? g : g + l, y); x.lineTo(droite ? g + 9 : g + l - 9, y); x.stroke();
      if (q % marque === 0) texte(x, q, droite ? g + 15 : g + l - 14, y, 16, '#e8ecf0', droite ? 'left' : 'right');
    }
    x.restore();
    x.fillStyle = '#000'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.rect(g + 1, cy - 17, l - 2, 34); x.fill(); x.stroke();
    texte(x, Math.round(v), g + l / 2, cy + 1, 21, '#5dff8a', 'center', 600);
  }
  function dessinePfd(x, d) { // 480 × 480
    x.fillStyle = '#050608'; x.fillRect(0, 0, 480, 480);
    horizon(x, 232, 218, 132, d, 6.2, false);
    ruban(x, 14, 86, 76, 264, d.vitesse || 0, 10, 20, 2.1, false);
    ruban(x, 376, 86, 84, 264, d.alt, 100, 200, 0.32, true);
    texte(x, 'SOL kt', 52, 66, 16, '#8fd0ff'); texte(x, 'ALT ft', 418, 66, 16, '#8fd0ff');
    // Vitesse verticale
    texte(x, `${d.vs > 50 ? '+' : d.vs < -50 ? '−' : ''}${Math.abs(Math.round(d.vs / 50) * 50)} ft/min`, 376, 372, 15, '#e8ecf0', 'left');
    // Cap
    x.save(); x.beginPath(); x.rect(100, 392, 264, 60); x.clip(); x.fillStyle = '#3a4048'; x.fillRect(100, 392, 264, 60); x.strokeStyle = '#fff'; x.lineWidth = 2;
    for (let a = Math.floor((d.cap - 40) / 5) * 5; a <= d.cap + 40; a += 5) { const px = 232 + (a - d.cap) * 4; x.beginPath(); x.moveTo(px, 392); x.lineTo(px, a % 10 ? 400 : 406); x.stroke(); if (a % 10 === 0) texte(x, deux(capDe(a) / 10), px, 420, 16); }
    x.restore(); x.fillStyle = '#ffd23c'; x.beginPath(); x.moveTo(232, 394); x.lineTo(224, 380); x.lineTo(240, 380); x.fill();
    texte(x, `CAP ${deux(capDe(d.cap), 3)}°`, 232, 464, 18, '#5dff8a');
    if (d.sol) texte(x, 'AU SOL', 232, 66, 18, '#5dff8a');
  }
  function dessineNd(x, d) { // carte : 480 × 480, l'avion en bas, 40 milles marins de portée
    const R = 330, cx = 240, cy = 400, k = R / (40 * 1852);
    x.fillStyle = '#050608'; x.fillRect(0, 0, 480, 480);
    x.strokeStyle = '#d8dde2'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R, -Math.PI * 0.86, -Math.PI * 0.14); x.stroke();
    x.setLineDash([6, 9]); x.beginPath(); x.arc(cx, cy, R / 2, -Math.PI * 0.95, -Math.PI * 0.05); x.stroke(); x.setLineDash([]);
    texte(x, '20', cx + R / 2 * 0.72 + 14, cy - R / 2 * 0.72, 15, '#8fd0ff');
    for (let a = 0; a < 360; a += 5) { const q = ((((a - d.cap) % 360) + 540) % 360) - 180; if (Math.abs(q) > 62) continue; const s = Math.sin(q * RAD), c = -Math.cos(q * RAD), l = a % 10 ? 7 : 13; x.beginPath(); x.moveTo(cx + s * R, cy + c * R); x.lineTo(cx + s * (R + l), cy + c * (R + l)); x.stroke(); if (a % 30 === 0) texte(x, a / 10, cx + s * (R + 27), cy + c * (R + 27), 19); }
    const ch = Math.cos(d.cap * RAD), sh = Math.sin(d.cap * RAD), P = ([e, n]) => [cx + (e * ch - n * sh) * k, cy - (e * sh + n * ch) * k];
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip();
    x.strokeStyle = '#ffd23c'; x.lineWidth = 2.5; x.beginPath(); for (const q of d.trace || []) x.lineTo(...P(q)); x.lineTo(cx, cy); x.stroke();
    for (const [code, e, n] of d.aeroports || []) { const [a, b] = P([e, n]); x.strokeStyle = '#4fd2ff'; x.lineWidth = 2.5; x.beginPath(); x.arc(a, b, 7, 0, 7); x.stroke(); texte(x, code, a + 12, b, 16, '#4fd2ff', 'left'); }
    x.restore();
    x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy - 16); x.lineTo(cx, cy + 16); x.moveTo(cx - 15, cy); x.lineTo(cx + 15, cy); x.moveTo(cx - 7, cy + 13); x.lineTo(cx + 7, cy + 13); x.stroke();
    x.fillStyle = '#000'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.rect(cx - 34, 14, 68, 32); x.fill(); x.stroke(); texte(x, deux(capDe(d.cap), 3), cx, 31, 22, '#5dff8a', 'center', 600);
    texte(x, `SOL ${Math.round(d.vitesse || 0)} kt`, 14, 24, 16, '#e8ecf0', 'left');
  }
  function dessineFiche(x, d) { // écran du milieu : quel avion on suit
    x.fillStyle = '#050608'; x.fillRect(0, 0, 480, 480);
    texte(x, d.nom || '', 240, 62, 50, '#fff', 'center', 600);
    texte(x, [d.type, d.immat].filter(Boolean).join('  '), 240, 112, 25, '#8fd0ff');
    x.strokeStyle = '#3a4048'; x.lineWidth = 2; x.beginPath(); x.moveTo(40, 146); x.lineTo(440, 146); x.stroke();
    [['ALTITUDE', d.altTxt], ['VITESSE SOL', d.vitTxt], ['VERTICALE', d.vsTxt], ['CAP', `${deux(capDe(d.cap), 3)}°`]].forEach(([n, v], i) => { texte(x, n, 42, 190 + i * 70, 20, '#9aa5b1', 'left'); texte(x, v || '—', 438, 190 + i * 70, 30, '#5dff8a', 'right', 600); });
  }
  function dessineBandeau(x, d) { // 1024 × 128
    x.fillStyle = '#2e3338'; x.fillRect(0, 0, 1024, 128);
    [['VITESSE SOL', deux(d.vitesse || 0, 3)], ['CAP', deux(capDe(d.cap), 3)], ['ALTITUDE', deux(d.alt, 5)], ['VERTICALE', `${d.vs < -50 ? '-' : '+'}${deux(Math.abs(Math.round(d.vs / 100) * 100), 4)}`]].forEach(([n, v], i) => {
      const g = 28 + i * 250; texte(x, n, g + 108, 22, 19, '#c9cfd5'); x.fillStyle = '#0a0706'; x.fillRect(g + 14, 40, 188, 56); texte(x, v, g + 108, 70, 44, '#ffb13c', 'center', 600);
      x.fillStyle = '#15181b'; x.beginPath(); x.arc(g + 226, 68, 14, 0, 7); x.fill();
    });
  }
  // Petits avions : les six cadrans ronds classiques. 768 × 512
  function dessineCadrans(x, d) {
    x.fillStyle = '#17191c'; x.fillRect(0, 0, 768, 512);
    const centre = (i) => [128 + (i % 3) * 256, 128 + Math.floor(i / 3) * 256], R = 112;
    const fond = (i, nom) => { const [cx, cy] = centre(i); x.fillStyle = '#2c3035'; x.beginPath(); x.arc(cx, cy, R + 8, 0, 7); x.fill(); x.fillStyle = '#060708'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill(); if (nom) texte(x, nom, cx, cy - 38, 15, '#b9c1c9'); return [cx, cy]; };
    const trait = (cx, cy, a, r0, r1, e = 3, c = '#fff') => { const s = Math.sin(a), k = -Math.cos(a); x.strokeStyle = c; x.lineWidth = e; x.beginPath(); x.moveTo(cx + s * r0, cy + k * r0); x.lineTo(cx + s * r1, cy + k * r1); x.stroke(); };
    const nombre = (cx, cy, a, r, t) => texte(x, t, cx + Math.sin(a) * r, cy - Math.cos(a) * r, 18);
    const moyeu = (cx, cy) => { x.fillStyle = '#30353a'; x.beginPath(); x.arc(cx, cy, 10, 0, 7); x.fill(); };
    let [cx, cy] = fond(0, 'kt SOL'); // vitesse
    const top = (d.vitesse || 0) > 190 ? 400 : 200, aV = (v) => (clamp(v, 0, top) / top) * 320 * RAD;
    for (let v = 0; v <= top; v += top / 20) trait(cx, cy, aV(v), v % (top / 10) ? 100 : 92, 108, 2.5);
    for (let v = 0; v < top; v += top / 5) nombre(cx, cy, aV(v), 74, v);
    trait(cx, cy, aV(d.vitesse || 0), -18, 92, 6); moyeu(cx, cy);
    [cx, cy] = fond(1); horizon(x, cx, cy, R, d, 3.4, true);
    [cx, cy] = fond(2, 'ft'); // altimètre : grande aiguille = centaines, petite = milliers
    for (let i = 0; i < 50; i++) trait(cx, cy, (i / 50) * 360 * RAD, i % 5 ? 101 : 92, 108, i % 5 ? 1.5 : 3);
    for (let i = 0; i < 10; i++) nombre(cx, cy, i * 36 * RAD, 76, i);
    x.fillStyle = '#16191c'; x.fillRect(cx - 40, cy + 14, 80, 22); texte(x, Math.round(d.alt), cx, cy + 26, 18, '#ffd23c');
    trait(cx, cy, ((d.alt % 10000) / 10000) * 360 * RAD, -10, 56, 9); trait(cx, cy, ((d.alt % 1000) / 1000) * 360 * RAD, -18, 94, 4); moyeu(cx, cy);
    [cx, cy] = fond(3, 'VIRAGE'); // indicateur de virage : 3°/s = repère
    for (const a of [-90, -70, 70, 90]) trait(cx, cy, a * RAD, 90, 108, 5);
    x.save(); x.translate(cx, cy); x.rotate(clamp((d.virage || 0) / 3, -1.6, 1.6) * 20 * RAD); x.fillStyle = '#fff'; x.fillRect(-84, -4, 168, 8); x.beginPath(); x.arc(0, 0, 12, 0, 7); x.fill(); x.fillRect(-2.5, -34, 5, 30); x.restore();
    [cx, cy] = fond(4); // conservateur de cap
    for (let a = 0; a < 360; a += 10) trait(cx, cy, (a - d.cap) * RAD, a % 30 ? 100 : 94, 108, 2);
    for (let a = 0; a < 360; a += 30) { const t = { 0: 'N', 90: 'E', 180: 'S', 270: 'O' }[a] || a / 10; x.save(); x.translate(cx, cy); x.rotate((a - d.cap) * RAD); texte(x, t, 0, -76, 20); x.restore(); }
    x.strokeStyle = '#ffb13c'; x.lineWidth = 5; x.beginPath(); x.moveTo(cx, cy - 46); x.lineTo(cx, cy + 40); x.moveTo(cx - 36, cy); x.lineTo(cx + 36, cy); x.moveTo(cx - 14, cy + 34); x.lineTo(cx + 14, cy + 34); x.stroke();
    [cx, cy] = fond(5, '×100 ft/min'); // variomètre
    const aVs = (v) => -90 * RAD + (clamp(v, -2000, 2000) / 2000) * 170 * RAD;
    for (let v = -2000; v <= 2000; v += 100) trait(cx, cy, aVs(v), v % 500 ? 101 : 92, 108, v % 500 ? 1.5 : 3);
    for (const v of [-1500, -1000, -500, 0, 500, 1000, 1500]) nombre(cx, cy, aVs(v), 75, Math.abs(v / 100));
    trait(cx, cy, aVs(d.vs), -18, 92, 5); moyeu(cx, cy);
  }
  function dessineHud(x, d) { // viseur tête haute : 512 × 512, vert sur fond transparent
    const V = '#67ff8f';
    x.clearRect(0, 0, 512, 512); x.strokeStyle = V; x.lineWidth = 2.5;
    x.save(); x.beginPath(); x.rect(116, 90, 280, 330); x.clip(); x.translate(256, 256); x.rotate(-d.roulis * RAD); x.translate(0, d.assiette * 12);
    for (let a = -30; a <= 30; a += 5) { x.setLineDash(a < 0 ? [10, 7] : []); const l = a ? 74 : 190; x.beginPath(); x.moveTo(-l, -a * 12); x.lineTo(-26, -a * 12); x.moveTo(26, -a * 12); x.lineTo(l, -a * 12); x.stroke(); if (a) { texte(x, Math.abs(a), -92, -a * 12, 17, V); texte(x, Math.abs(a), 92, -a * 12, 17, V); } }
    x.restore();
    x.beginPath(); x.arc(256, 256, 9, 0, 7); x.moveTo(228, 256); x.lineTo(247, 256); x.moveTo(265, 256); x.lineTo(284, 256); x.moveTo(256, 247); x.lineTo(256, 236); x.stroke();
    for (const [g, v, n] of [[20, Math.round(d.vitesse || 0), 'kt SOL'], [396, Math.round(d.alt), 'ft']]) { x.strokeRect(g, 238, 96, 36); texte(x, v, g + 48, 257, 25, V, 'center', 600); texte(x, n, g + 48, 292, 16, V); }
    for (let a = Math.floor((d.cap - 18) / 5) * 5; a <= d.cap + 18; a += 5) { const px = 256 + (a - d.cap) * 7; x.beginPath(); x.moveTo(px, 60); x.lineTo(px, a % 10 ? 52 : 46); x.stroke(); if (a % 10 === 0) texte(x, deux(capDe(a) / 10), px, 32, 18, V); }
    x.beginPath(); x.moveTo(256, 64); x.lineTo(249, 76); x.lineTo(263, 76); x.closePath(); x.stroke();
  }
  function dessinePlafonnier(x) { // rangées de boutons, purement décoratif. 512 × 768
    x.fillStyle = '#3b4147'; x.fillRect(0, 0, 512, 768);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
      const g = 14 + i * 123, h = 12 + j * 94; x.strokeStyle = '#565e66'; x.lineWidth = 2; x.strokeRect(g, h, 113, 84);
      for (let k = 0; k < 3; k++) { const n = (i * 7 + j * 5 + k * 3) % 5; x.fillStyle = n < 3 ? '#16191c' : '#23282d'; if (n % 2) x.fillRect(g + 10 + k * 34, h + 22, 26, 26); else { x.beginPath(); x.arc(g + 23 + k * 34, h + 36, 12, 0, 7); x.fill(); } x.fillStyle = '#aeb6bd'; x.fillRect(g + 12 + k * 34, h + 60, 22, 3); }
    }
  }

  // ---------------------------------------------------------------------
  // Habillage autour des vitres. Une vitre = 4 coins : bas avant, bas arrière, haut arrière, haut avant
  // ---------------------------------------------------------------------
  const dehors = (p, oeil, e) => { const d = sub(p, oeil), l = long(d); return p.map((v, i) => v + (d[i] / l) * e); };
  function contour(V, marge, recul, rond, oeil) {
    const mil = V.reduce((t, c) => t.map((v, i) => v + c[i] / 4), [0, 0, 0]), out = [];
    const B = V.map((c) => { const d = sub(c, mil), l = long(d); return dehors(c.map((v, i) => v + (d[i] / l) * marge * 1.35), oeil, recul); });
    for (let i = 0; i < 4; i++) {
      const a = B[(i + 3) % 4], b = B[i], c = B[(i + 1) % 4], la = long(sub(a, b)), lc = long(sub(c, b)), r = Math.min(rond, la * 0.45, lc * 0.45);
      const A = mix(b, a, r / la), Z = mix(b, c, r / lc), F = mix(c, b, Math.min(rond, lc * 0.45) / lc);
      for (let j = 0; j <= 6; j++) { const t = j / 6; out.push(b.map((v, k) => (1 - t) ** 2 * A[k] + 2 * t * (1 - t) * v + t * t * Z[k])); }
      for (let j = 1; j < 6; j++) out.push(mix(Z, F, j / 6));
    }
    return out;
  }
  function coque(A, oeil, vitres, { mur, joint = '#16181b', plafond, retrait = 0.86, recule = 0.2, avant = 1.2, bas, rond = 0.05, marge = 0.03, fond = -1.35 }) {
    const E = [...oeil]; E[0] = 0; // les vitres sont symétriques : recul mesuré depuis l'axe
    for (const g of [1, -1]) {
      const M = (p) => (g > 0 ? p : miroir(p)), N = (...q) => A.nappe(...q.slice(0, 4).map(M), q[4], q[5]);
      const haut = (p) => [p[0] * retrait, plafond, p[2] - recule], sous = (p) => [p[0] * 1.02, bas, p[2]];
      const B = vitres.map((V) => { // coins de l'ouverture dans l'habillage
        const mil = V.reduce((t, c) => t.map((v, i) => v + c[i] / 4), [0, 0, 0]);
        return V.map((c) => { const d = sub(c, mil), l = long(d); return dehors(c.map((v, i) => v + (d[i] / l) * marge * 1.35), E, -0.02); });
      });
      vitres.forEach((V, i) => {
        const a = contour(V, marge, -0.02, 0.001, E).map(M), b = contour(V, marge * 0.3, 0.005, rond, E).map(M), c = contour(V, -0.004, 0.03, rond, E).map(M);
        A.anneau(a, b, mur, 0.86).anneau(b, c, joint);
        const [bf, ba, ta, tf] = B[i];
        N(tf, ta, haut(ta), haut(tf), mur); N(bf, ba, sous(ba), sous(bf), mur);
        const S = B[i + 1];
        if (S) { N(ba, S[0], S[3], ta, mur); N(ta, S[3], haut(S[3]), haut(ta), mur); N(ba, S[0], sous(S[0]), sous(ba), mur); } else {
          const zb = [ba[0], ba[1], fond], zt = [ta[0], ta[1], fond];
          N(ba, zb, zt, ta, mur); N(ta, zt, haut(zt), haut(ta), mur); N(ba, zb, sous(zb), sous(ba), mur);
        }
      });
      if (g > 0) {
        const [bf, , , tf] = B[0];
        A.nappe(bf, miroir(bf), miroir(tf), tf, mur); A.nappe(tf, miroir(tf), miroir(haut(tf)), haut(tf), mur); // montant du milieu
        const L = B.flatMap((v) => [haut(v[3]), haut(v[2])]); L.push([L[L.length - 1][0], plafond, fond]);
        for (let i = 0; i + 1 < L.length; i++) A.nappe(L[i], L[i + 1], miroir(L[i + 1]), miroir(L[i]), mur, { n: 3, m: 8 });
        const z = B[B.length - 1]; // cloison du fond et plancher
        A.nappe([z[1][0], bas, fond], [-z[1][0], bas, fond], [-z[2][0] * retrait, plafond, fond], [z[2][0] * retrait, plafond, fond], mur, { force: 0.8 });
        A.nappe([z[1][0] + 0.2, bas, fond], [-z[1][0] - 0.2, bas, fond], [-z[1][0] - 0.2, bas, avant], [z[1][0] + 0.2, bas, avant], '#2a2c2f', { n: 6, m: 6 });
      }
    }
  }
  function siege(A, x, y, z, couleur) { // siège de pilote
    A.coussin(x, y - 0.12, z, 0.48, 0.72, 0.13, 0.09, couleur, { rx: -0.12 }).coussin(x, y + 0.34, z - 0.06, 0.28, 0.2, 0.11, 0.07, couleur, { rx: -0.12 }).coussin(x, y - 0.48, z + 0.26, 0.48, 0.5, 0.13, 0.08, couleur, { rx: Math.PI / 2 });
    for (const c of [-1, 1]) A.boite(x + c * 0.27, y - 0.26, z + 0.2, 0.05, 0.04, 0.34, '#1d1f22');
  }

  // Avion de ligne, avion-cargo et jet privé
  function posteLigne(THREE, { manche, clair }) {
    const oeil = [0.53, 0, 0], mur = manche ? '#a39a8c' : '#8f9dab';
    const A = atelier(THREE, oeil, [[0, 0.1, 0.95, 0.75, 0.9], [1.15, 0.1, 0.1, 0.5, 0.7], [-1.15, 0.1, 0.1, 0.5, 0.7]], clair ? 0.34 : 0.28);
    coque(A, oeil, [
      [[0.045, -0.2, 1.06], [0.86, -0.2, 0.8], [0.7, 0.36, 0.5], [0.04, 0.36, 0.7]],
      [[0.94, -0.19, 0.72], [1.2, -0.17, 0.12], [1.0, 0.35, 0.0], [0.79, 0.36, 0.42]],
      [[1.235, -0.165, 0.02], [1.27, -0.15, -0.42], [1.07, 0.3, -0.46], [1.03, 0.34, -0.09]],
    ], { mur, plafond: 0.62, bas: -1.15 });
    // Casquette du tableau de bord, qui suit le bas du pare-brise
    const base = (x) => { const a = Math.abs(x); return a < 0.86 ? lerp(1.07, 0.81, clamp((a - 0.045) / 0.815, 0, 1)) : lerp(0.81, 0.66, (a - 0.86) / 0.12); };
    A.grille((u, v) => { const x = lerp(-1.04, 1.04, u); return [x, lerp(-0.212, -0.226, v), lerp(Math.max(0.61, base(x)), 0.6, v)]; }, 32, 6, '#33373c');
    const lip = [[0.6, -0.226], [0.578, -0.23], [0.566, -0.241], [0.567, -0.254], [0.582, -0.264], [0.67, -0.268]];
    A.grille((u, v) => { const i = v * (lip.length - 1), k = Math.min(lip.length - 2, Math.floor(i)), [z, y] = mix(lip[k], lip[k + 1], i - k); return [lerp(-1.04, 1.04, u), y, z]; }, 12, 10, '#2c3035');
    A.boite(0, -0.274, 0.6, 0.62, 0.078, 0.1, '#33383d');
    // Tableau de bord et ses écrans
    const zP = (y) => 0.69 + (y + 0.29) * 0.18, incl = Math.atan(0.18), gris = manche ? '#6d675e' : '#55616d';
    A.nappe([1.04, -0.26, zP(-0.26)], [-1.04, -0.26, zP(-0.26)], [-1.0, -0.84, zP(-0.84)], [1.0, -0.84, zP(-0.84)], gris, { n: 16, m: 8 });
    A.nappe([0.97, -0.84, zP(-0.84)], [-0.97, -0.84, zP(-0.84)], [-0.97, -1.15, 0.85], [0.97, -1.15, 0.85], '#25282c');
    const pfd = toile(480, 480), nd = toile(480, 480), fiche = toile(480, 480), bandeau = toile(1024, 128), T = [];
    const pose = (x, y, l, image, quoi) => { A.boite(x, y, zP(y) - 0.004, l + 0.034, l + 0.034, 0.012, '#15171a', { rx: incl }); T.push([quoi, A.ecran([x, y, zP(y) - 0.0125], l, l, image.canvas, { incl })]); };
    pose(0.645, -0.445, 0.215, pfd, 'pfd'); pose(0.39, -0.445, 0.215, nd, 'nd'); pose(0.05, -0.47, 0.215, fiche, 'fiche'); pose(-0.39, -0.445, 0.215, nd, 'nd'); pose(-0.645, -0.445, 0.215, pfd, 'pfd');
    T.push(['bandeau', A.ecran([0, -0.274, 0.548], 0.59, 0.0738, bandeau.canvas)]);
    // Levier du train et petits boutons
    A.boite(-0.16, -0.44, zP(-0.44) - 0.03, 0.02, 0.1, 0.03, '#1a1c1f'); A.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 18), '#d9dcdf', new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-0.16, -0.39, zP(-0.39) - 0.05));
    for (let i = 0; i < 18; i++) A.geo(new THREE.CylinderGeometry(0.011, 0.013, 0.02, 14), '#1b1d20', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0.85 - i * 0.1, -0.63 - (i % 2) * 0.05, zP(-0.65) - 0.01));
    // Pylône central et manettes des gaz
    A.boite(0, -0.86, 0.2, 0.42, 0.42, 0.95, gris, { rx: 0.06 });
    for (const c of [-0.045, 0.045]) { A.boite(c, -0.6, 0.3, 0.016, 0.17, 0.045, '#c9ccd0', { rx: 0.3 }); A.boite(c, -0.515, 0.325, 0.062, 0.035, 0.05, '#e6e8ea', { rx: 0.3 }); }
    A.boite(0.13, -0.6, 0.26, 0.014, 0.16, 0.04, '#b9bdc1', { rx: -0.5 }); A.boite(-0.13, -0.6, 0.26, 0.014, 0.16, 0.04, '#b9bdc1', { rx: 0.1 });
    for (let j = 0; j < 4; j++) for (const c of [-0.1, 0.02]) A.boite(c + 0.04, -0.645, 0.08 - j * 0.1, 0.1, 0.012, 0.075, '#1c1f22');
    for (const g of [1, -1]) {
      A.boite(g * 1.08, -0.62, 0.05, 0.3, 0.12, 1.2, '#4a5057'); // consoles latérales
      A.boite(g * 1.25, -0.395, -0.12, 0.07, 0.2, 0.42, '#4d545b').boite(g * 1.235, -0.29, -0.12, 0.075, 0.015, 0.43, '#2b2f34'); // pochette à documents
      A.geo(new THREE.SphereGeometry(0.05, 20, 14), '#23272b', new THREE.Matrix4().setPosition(g * 1.13, -0.33, 0.34)).geo(new THREE.SphereGeometry(0.022, 16, 12), '#7d858c', new THREE.Matrix4().setPosition(g * 1.095, -0.32, 0.33)); // bouche d'air
      for (let i = 0; i < 4; i++) A.boite(g * (1.0 + i * 0.045), -0.553, -0.12, 0.028, 0.012, 0.05, '#1c1f22');
      if (manche) {
        A.tuyau([[g * 0.53 + 0.15, -0.49, 0.36], [g * 0.53 + 0.17, -0.57, 0.375], [g * 0.53 + 0.1, -0.635, 0.385], [g * 0.53, -0.645, 0.39], [g * 0.53 - 0.1, -0.635, 0.385], [g * 0.53 - 0.17, -0.57, 0.375], [g * 0.53 - 0.15, -0.49, 0.36]], 0.017, '#1f2124', 40);
        A.tuyau([[g * 0.53, -0.645, 0.39], [g * 0.53, -0.85, 0.46], [g * 0.53, -1.15, 0.5]], 0.028, '#2a2d30');
      } else { A.tuyau([[g * 1.0, -0.56, 0.22], [g * 1.0, -0.47, 0.235], [g * 0.985, -0.4, 0.26]], 0.022, '#1f2124'); }
    }
    const plaf = toile(512, 768); dessinePlafonnier(plaf);
    const o = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.84), new THREE.MeshBasicMaterial({ map: Object.assign(new THREE.CanvasTexture(plaf.canvas), { colorSpace: THREE.SRGBColorSpace }), color: '#b8b8b8', side: THREE.DoubleSide }));
    o.rotation.set(Math.PI / 2 - 0.12, 0, Math.PI); o.position.set(0, 0.585, 0.0); A.groupe.add(o);
    siege(A, -0.53, -0.1, -0.24, manche ? '#6b5a48' : '#2f4258');
    return { A, oeil, dessins: { pfd: [pfd, dessinePfd, 70], nd: [nd, dessineNd, 400], fiche: [fiche, dessineFiche, 400], bandeau: [bandeau, dessineBandeau, 200] }, T, regard: [0, -16], bornes: [125, -62, 60], champ: 62 };
  }

  // Petit avion
  function posteLeger(THREE) {
    const oeil = [0.25, 0, 0], A = atelier(THREE, oeil, [[0, 0.15, 0.7, 0.8, 0.7], [0.6, 0.1, 0, 0.6, 0.5], [-0.6, 0.1, 0, 0.6, 0.5]], 0.32);
    coque(A, oeil, [
      [[0.012, -0.135, 0.74], [0.49, -0.135, 0.58], [0.43, 0.27, 0.27], [0.012, 0.28, 0.38]],
      [[0.54, -0.19, 0.47], [0.57, -0.22, -0.22], [0.5, 0.26, -0.25], [0.465, 0.26, 0.2]],
      [[0.572, -0.2, -0.33], [0.56, -0.17, -0.86], [0.49, 0.23, -0.82], [0.502, 0.26, -0.36]],
    ], { mur: '#b5afa4', plafond: 0.36, recule: 0.1, bas: -0.95, marge: 0.02, rond: 0.045 });
    const base = (x) => lerp(0.75, 0.57, clamp(Math.abs(x) / 0.5, 0, 1));
    A.grille((u, v) => { const x = lerp(-0.55, 0.55, u); return [x, lerp(-0.146, -0.16, v) - 0.02 * (Math.abs(x) / 0.55) ** 4, lerp(base(x), 0.5, v)]; }, 20, 5, '#26292c');
    const lip = [[0.5, -0.16], [0.475, -0.168], [0.466, -0.183], [0.475, -0.197], [0.53, -0.2]];
    A.grille((u, v) => { const i = v * 4, k = Math.min(3, Math.floor(i)), [z, y] = mix(lip[k], lip[k + 1], i - k), x = lerp(-0.55, 0.55, u); return [x, y - 0.02 * (Math.abs(x) / 0.55) ** 4, z]; }, 20, 8, '#222528');
    A.nappe([0.56, -0.19, 0.52], [-0.56, -0.19, 0.52], [-0.56, -0.58, 0.5], [0.56, -0.58, 0.5], '#4a4d50', { n: 12, m: 6 });
    A.nappe([0.56, -0.58, 0.5], [-0.56, -0.58, 0.5], [-0.56, -0.95, 0.7], [0.56, -0.95, 0.7], '#232528');
    const cadrans = toile(768, 512), fiche = toile(480, 480), nd = toile(480, 480), T = [];
    T.push(['cadrans', A.ecran([0.28, -0.345, 0.503], 0.4, 0.267, cadrans.canvas)]);
    A.boite(-0.03, -0.3, 0.505, 0.18, 0.18, 0.02, '#141618'); T.push(['nd', A.ecran([-0.03, -0.3, 0.4945], 0.16, 0.16, nd.canvas)]);
    A.boite(-0.28, -0.3, 0.505, 0.18, 0.18, 0.02, '#141618'); T.push(['fiche', A.ecran([-0.28, -0.3, 0.4945], 0.16, 0.16, fiche.canvas)]);
    for (let i = 0; i < 8; i++) A.geo(new THREE.CylinderGeometry(0.009, 0.011, 0.018, 12), '#141618', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0.06 - i * 0.055, -0.45, 0.49));
    A.geo(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 12), '#1b1d1f', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0.02, -0.52, 0.46)).geo(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 16), '#141618', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0.02, -0.52, 0.41)); // gaz
    A.geo(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 16), '#a3202a', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.06, -0.52, 0.45)); // mélange
    for (const x of [0.25, -0.25]) {
      A.tuyau([[x + 0.15, -0.4, 0.32], [x + 0.155, -0.48, 0.33], [x + 0.08, -0.52, 0.335], [x, -0.525, 0.335], [x - 0.08, -0.52, 0.335], [x - 0.155, -0.48, 0.33], [x - 0.15, -0.4, 0.32]], 0.013, '#1b1d1f', 36);
      A.tuyau([[x, -0.525, 0.335], [x, -0.52, 0.42], [x, -0.515, 0.5]], 0.012, '#9aa0a5');
    }
    for (const g of [1, -1]) A.boite(g * 0.545, -0.46, -0.05, 0.07, 0.05, 0.34, '#4b443c').boite(g * 0.56, -0.36, 0.2, 0.03, 0.025, 0.12, '#c4c7ca').boite(g * 0.575, -0.7, 0.05, 0.03, 0.2, 0.42, '#8b8479'); // portes : accoudoir, poignée, vide-poche
    siege(A, -0.25, -0.12, -0.2, '#6a5b4c');
    return { A, oeil, dessins: { cadrans: [cadrans, dessineCadrans, 70], nd: [nd, dessineNd, 400], fiche: [fiche, dessineFiche, 400] }, T, regard: [0, -14], bornes: [125, -62, 50], champ: 64 };
  }

  // Hélicoptère : grandes vitres, console au milieu ; le pilote est à droite
  function posteHelico(THREE) {
    const oeil = [-0.36, 0, 0], A = atelier(THREE, oeil, [[0, 0.1, 0.8, 0.85, 0.8], [0.8, 0, 0, 0.6, 0.6], [-0.8, 0, 0, 0.6, 0.6]], 0.34);
    coque(A, oeil, [
      [[0.022, -0.72, 0.78], [0.62, -0.66, 0.56], [0.53, 0.31, 0.24], [0.022, 0.33, 0.48]],
      [[0.665, -0.56, 0.46], [0.74, -0.5, -0.3], [0.63, 0.3, -0.34], [0.57, 0.31, 0.16]],
      [[0.745, -0.48, -0.4], [0.74, -0.45, -0.95], [0.62, 0.27, -0.95], [0.632, 0.3, -0.43]],
    ], { mur: '#5c6268', plafond: 0.42, recule: 0.12, bas: -0.98, avant: 0.8, marge: 0.018, rond: 0.07 });
    const cadrans = toile(768, 512), nd = toile(480, 480), fiche = toile(480, 480), T = [];
    A.boite(0, -0.62, 0.66, 0.6, 0.72, 0.16, '#2a2d30').boite(0, -0.25, 0.65, 0.62, 0.02, 0.2, '#1e2023', { rx: 0.06 }); // console et sa casquette
    T.push(['cadrans', A.ecran([-0.09, -0.385, 0.572], 0.33, 0.22, cadrans.canvas)]);
    A.boite(0.18, -0.375, 0.578, 0.18, 0.18, 0.01, '#131517'); T.push(['nd', A.ecran([0.18, -0.375, 0.5715], 0.165, 0.165, nd.canvas)]);
    A.boite(-0.14, -0.6, 0.578, 0.18, 0.18, 0.01, '#131517'); T.push(['fiche', A.ecran([-0.14, -0.6, 0.5715], 0.165, 0.165, fiche.canvas)]);
    A.boite(0, -0.9, 0.1, 0.24, 0.2, 1.0, '#2d3033');
    for (const x of [0.36, -0.36]) {
      A.tuyau([[x, -0.98, 0.3], [x, -0.75, 0.33], [x, -0.58, 0.24], [x, -0.5, 0.2]], 0.014, '#26282b').tuyau([[x, -0.52, 0.21], [x, -0.4, 0.2]], 0.021, '#141618', 4); // manche cyclique
      for (const c of [-0.08, 0.08]) A.boite(x + c, -0.86, 0.62, 0.07, 0.13, 0.02, '#3a3d40', { rx: -0.5 }); // pédales
    }
    siege(A, 0.36, -0.12, -0.2, '#33383d');
    return { A, oeil, dessins: { cadrans: [cadrans, dessineCadrans, 70], nd: [nd, dessineNd, 400], fiche: [fiche, dessineFiche, 400] }, T, regard: [4, -12], bornes: [125, -70, 60], champ: 66 };
  }

  // Avion de chasse, d'entraînement ou planeur : une seule place sous une bulle de verre
  function posteChasse(THREE, { viseur, cadransRonds }) {
    const oeil = [0, 0, 0], A = atelier(THREE, oeil, [[0, 0.6, 0.5, 1.0, 1.0], [0, 0.7, -0.4, 0.6, 1.0]], 0.3), gris = cadransRonds ? '#70767b' : '#454b51';
    for (const g of [1, -1]) {
      A.grille((u, v) => { const z = lerp(0.95, -1.3, u), l = z > 0.35 ? lerp(0.4, 0.2, (z - 0.35) / 0.6) : 0.4; return [g * lerp(l, l + 0.15, v), -0.2 - 0.05 * v * v, z]; }, 24, 4, gris); // rebord
      A.grille((u, v) => { const z = lerp(0.95, -1.3, u), l = z > 0.35 ? lerp(0.4, 0.2, (z - 0.35) / 0.6) : 0.4; return [g * lerp(l, l * 0.85, v), lerp(-0.2, -0.95, v), z]; }, 24, 5, '#33373b');
      A.boite(g * 0.33, -0.48, -0.05, 0.16, 0.06, 0.9, '#24272a'); // consoles latérales
      for (let i = 0; i < 7; i++) A.geo(new THREE.CylinderGeometry(0.012, 0.014, 0.02, 12), '#101214', new THREE.Matrix4().setPosition(g * 0.33, -0.445, 0.3 - i * 0.1));
    }
    A.grille((u, v) => { const x = lerp(-0.4, 0.4, u), z = lerp(0.95, 0.52, v), l = lerp(0.2, 0.4, clamp((0.95 - z) / 0.6, 0, 1)); return [clamp(x, -l, l), -0.2 + 0.05 * Math.cos((x / 0.4) * 1.5) * Math.sin(v * Math.PI * 0.5), z]; }, 16, 6, '#1f2225'); // casquette
    A.grille((u, v) => { const x = lerp(-0.345, 0.345, u); return [x, -0.2 + 0.05 * Math.cos((x / 0.4) * 1.5) - 0.05 * v, lerp(0.52, 0.535, v)]; }, 16, 3, '#191b1e');
    A.nappe([0.345, -0.18, 0.56], [-0.345, -0.18, 0.56], [-0.34, -0.7, 0.5], [0.34, -0.7, 0.5], '#2c3034', { n: 10, m: 6 });
    A.nappe([0.4, -0.95, 0.9], [-0.4, -0.95, 0.9], [-0.4, -0.95, -1.3], [0.4, -0.95, -1.3], '#1d1f21');
    const dessins = {}, T = [], mets = (n, x, dessine, ms) => { dessins[n] = [x, dessine, ms]; return x; };
    const zP = (y) => 0.56 + (y + 0.18) * 0.115 - 0.008, incl = Math.atan(0.115);
    const pose = (n, x, y, l, h, c) => { A.boite(x, y, zP(y) - 0.002, l + 0.026, h + 0.026, 0.01, '#0f1113', { rx: incl }); T.push([n, A.ecran([x, y, zP(y) - 0.0085], l, h, c.canvas, { incl })]); };
    if (cadransRonds) { pose('cadrans', 0, -0.36, 0.36, 0.24, mets('cadrans', toile(768, 512), dessineCadrans, 70)); pose('fiche', -0.27, -0.37, 0.1, 0.1, mets('fiche', toile(480, 480), dessineFiche, 400)); pose('nd', 0.27, -0.37, 0.1, 0.1, mets('nd', toile(480, 480), dessineNd, 400)); } else {
      pose('pfd', 0.22, -0.36, 0.17, 0.17, mets('pfd', toile(480, 480), dessinePfd, 70)); pose('nd', -0.22, -0.36, 0.17, 0.17, mets('nd', toile(480, 480), dessineNd, 400)); pose('fiche', 0, -0.41, 0.17, 0.17, mets('fiche', toile(480, 480), dessineFiche, 400));
    }
    // Arceau de la verrière
    A.tuyau([[0.43, -0.21, 0.5], [0.425, -0.02, 0.43], [0.37, 0.18, 0.36], [0.22, 0.32, 0.31], [0, 0.37, 0.29], [-0.22, 0.32, 0.31], [-0.37, 0.18, 0.36], [-0.425, -0.02, 0.43], [-0.43, -0.21, 0.5]], cadransRonds ? 0.011 : 0.016, '#3a3f44', 60);
    A.tuyau([[0, -0.95, 0.2], [0, -0.7, 0.22], [0, -0.55, 0.2]], 0.014, '#26282b').tuyau([[0, -0.57, 0.2], [0, -0.45, 0.19]], 0.021, '#121416', 4); // manche
    A.boite(0.33, -0.42, 0.12, 0.04, 0.07, 0.11, '#121416'); // manette des gaz
    if (viseur) {
      T.push(['hud', A.ecran([0, 0.0, 0.62], 0.25, 0.25, mets('hud', toile(512, 512), dessineHud, 70).canvas, { transparent: true })]);
      A.boite(0, -0.155, 0.62, 0.16, 0.06, 0.12, '#17191b');
      for (const g of [1, -1]) A.boite(g * 0.098, -0.06, 0.6, 0.007, 0.19, 0.02, '#26292c', { rx: 0.12 });
    }
    return { A, oeil, dessins, T, regard: [0, -13], bornes: [125, -62, 75], champ: 64 };
  }

  // ---------------------------------------------------------------------
  // Cabine, vue d'un siège côté fenêtre. Origine : centre du hublot, sur la paroi ; x vers l'extérieur
  // a, b : demi-largeur et demi-hauteur de la vitre ; pas : écart entre deux hublots
  // ---------------------------------------------------------------------
  function cabine(THREE, { a, b, pas, petit, avance }) {
    const D = 0.42, oeil = [-D, 0.07, -avance];
    const A = atelier(THREE, oeil, [[-1.0, 0.7, 0.1, 0.55, 1.6], [0.28, 0.12, 0, 0.8, 0.22], [0.28, 0.12, pas, 0.8, 0.22], [0.28, 0.12, -pas, 0.8, 0.22]], petit ? 0.42 : 0.5);
    const mur = petit ? '#b9b2a6' : '#e9e6df', Y0 = petit ? -0.3 : -0.34, Y1 = petit ? 0.3 : 0.4, e = petit ? 5 : 3.4;
    const courbe = (y) => -(y > 0 ? 0.42 * y * y : 0.12 * y * y); // la paroi se penche vers l'intérieur
    const ovale = (c, s, p, q) => { const r = (Math.abs(c / p) ** e + Math.abs(s / q) ** e) ** (-1 / e); return [c * r, s * r]; };
    const N = petit ? 1 : 4, joint = '#23262a';
    const bord = []; // contour d'une case : points réguliers, coins compris
    for (const [p, q, n] of [[[pas / 2, Y0], [pas / 2, Y1], 18], [[pas / 2, Y1], [-pas / 2, Y1], 16], [[-pas / 2, Y1], [-pas / 2, Y0], 18], [[-pas / 2, Y0], [pas / 2, Y0], 16]]) for (let i = 0; i < n; i++) bord.push(mix(p, q, i / n));
    const tour = (p, q, x) => bord.map(([z, y]) => { const l = Math.hypot(z, y), [u, v] = ovale(z / l, y / l, p, q); return [x + courbe(v), v, u]; });
    const marge = petit ? 0.02 : 0.03;
    for (let k = -N; k <= N; k++) {
      const Z = (P) => P.map(([x, y, z]) => [x, y, z + k * pas]);
      const O = tour(a + marge, b + marge * 1.15, 0); // ouverture dans la paroi
      const anneau = (t) => O.map((p, i) => { const [z, y] = bord[i], q = mix([p[2], p[1]], [z, y], t); return [courbe(q[1]) - 0.011 * Math.exp(-((t / 0.14) ** 2)), q[1], q[0]]; });
      const pasT = [0, 0.05, 0.12, 0.22, 0.4, 0.65, 1];
      for (let i = 0; i + 1 < pasT.length; i++) A.anneau(Z(anneau(pasT[i])), Z(anneau(pasT[i + 1])), mur);
      // Embrasure : du bord de la paroi jusqu'à la vitre
      const prof = petit ? [[1, -0.011], [0.5, 0.016], [0.15, 0.04]] : [[1, -0.011], [0.72, 0.004], [0.42, 0.03], [0.2, 0.055], [0.1, 0.075]];
      const R = prof.map(([m, x]) => Z(tour(a + marge * m, b + marge * 1.15 * m, x)));
      for (let i = 0; i + 1 < R.length; i++) A.anneau(R[i], R[i + 1], mur, 0.98 - i * 0.07);
      const fond = prof[prof.length - 1][1];
      A.anneau(R[R.length - 1], Z(tour(a, b, fond + 0.004)), joint).anneau(Z(tour(a, b, fond + 0.004)), Z(tour(a - 0.004, b - 0.004, fond + 0.012)), joint);
      // Store : un peu baissé, différemment selon les places
      if (!petit) {
        const part2 = k === 0 ? 0.1 : [0.3, 0.12, 0.55, 0.16][(Math.abs(k) * 3 + (k > 0 ? 1 : 0)) % 4], yS = b - 2 * b * part2, pos = [], idx = [];
        const C = tour(a + 0.012, b + 0.014, 0.05).filter((p) => p[1] - 0 > yS - 1e-6).sort((p, q) => q[2] - p[2]);
        const z1 = Math.max(...C.map((p) => p[2])), z0 = Math.min(...C.map((p) => p[2]));
        for (let i = 0; i <= 24; i++) { const z = lerp(z0, z1, i / 24), c = Math.abs(z / (a + 0.012)), h = (b + 0.014) * Math.max(0, 1 - c ** e) ** (1 / e); pos.push(0.05, yS, z + k * pas, 0.05, Math.max(yS, h), z + k * pas); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2); }
        A.geo(maille(THREE, pos, idx), '#dedbd3', null, 0.8);
        A.boite(0.046, yS + 0.004, k * pas, 0.01, 0.012, (z1 - z0) * 0.98, '#cfccc4').boite(0.04, yS + 0.006, k * pas, 0.008, 0.01, 0.05, '#b9b6ae');
      }
      if (!petit && k % 2 === 0) A.nappe([-0.002 + courbe(Y0), Y0, (k + 0.5) * pas], [-0.002 + courbe(Y0), Y0, (k + 0.5) * pas + 0.004], [-0.002 + courbe(Y1), Y1, (k + 0.5) * pas + 0.004], [-0.002 + courbe(Y1), Y1, (k + 0.5) * pas], '#b5b1a8', { m: 12, n: 1 }); // joint entre deux panneaux
    }
    const zA = -(N + 0.5) * pas, zB = (N + 0.5) * pas;
    // Vers le haut : la paroi rejoint le coffre à bagages. Vers le bas : habillage plus sombre, puis plancher
    A.grille((u, v) => { const y = lerp(Y1, Y1 + 0.3, v); return [courbe(y) - 0.9 * Math.max(0, y - Y1) ** 2, y, lerp(zA, zB, u)]; }, 20, 8, mur);
    const xh = courbe(Y1 + 0.3) - 0.081;
    A.nappe([xh, Y1 + 0.3, zA], [xh, Y1 + 0.3, zB], [xh - 0.75, Y1 + 0.34, zB], [xh - 0.75, Y1 + 0.34, zA], petit ? mur : '#d9d6cf', { n: 16, m: 6 });
    A.grille((u, v) => { const y = lerp(Y0, Y0 - 0.12, v); return [courbe(y), y, lerp(zA, zB, u)]; }, 20, 3, mur);
    A.grille((u, v) => { const y = lerp(Y0 - 0.12, -0.95, v); return [courbe(Y0 - 0.12) - 0.012 * Math.min(1, v * 6) - 0.05 * v, y, lerp(zA, zB, u)]; }, 20, 6, petit ? '#7d766b' : '#8b929b');
    // Reste de la cabine, qu'on aperçoit en tournant la tête : plancher, plafond, paroi d'en face, cloisons
    const loin = petit ? -1.15 : -2.9, haut = Y1 + 0.34, M = petit ? mur : '#d3d0c8';
    A.nappe([0.1, -0.95, zA], [0.1, -0.95, zB], [loin, -0.95, zB], [loin, -0.95, zA], '#3a3f47', { n: 10, m: 8 });
    A.nappe([xh - 0.74, haut, zA], [xh - 0.74, haut, zB], [loin, haut, zB], [loin, haut, zA], M, { n: 10, m: 8 });
    A.nappe([loin, haut, zA], [loin, haut, zB], [loin, -0.95, zB], [loin, -0.95, zA], M, { n: 10, m: 8 });
    for (const z of [zA, zB]) A.nappe([0.1, haut, z], [loin, haut, z], [loin, -0.95, z], [0.1, -0.95, z], M, { n: 8, m: 8 });
    // Dossier du siège de devant et accoudoir
    const tissu = petit ? '#5d5348' : '#31456b', z0 = petit ? 0.6 : 0.56;
    A.coussin(-0.33, petit ? -0.34 : -0.3, z0, 0.47, petit ? 0.78 : 0.92, 0.13, 0.1, tissu, { rx: 0.16 });
    if (!petit) for (const x of [-0.33, -0.82, -1.31]) { // rangée de devant : dossier, appuie-tête, tablette
      if (x < -0.5) A.coussin(x, -0.3, z0, 0.47, 0.92, 0.13, 0.1, tissu, { rx: 0.16 });
      A.coussin(x, 0.06, z0 - 0.055, 0.3, 0.2, 0.05, 0.05, '#e7e9ec', { rx: 0.16 }).coussin(x, -0.26, z0 - 0.06, 0.4, 0.27, 0.03, 0.03, '#b9bcc0', { rx: 0.16 }).boite(x, -0.135, z0 - 0.095, 0.05, 0.02, 0.015, '#6d7278');
    }
    A.coussin(-0.06, petit ? -0.4 : -0.36, 0.05, 0.05, 0.45, 0.05, 0.03, '#3a3f47', { rx: Math.PI / 2 });
    // Vitre : reflets très légers, et le petit trou du bas qu'ont les vrais hublots
    const x = toile(256, 384), g = x.createLinearGradient(0, 0, 256, 384);
    g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(0.35, 'rgba(255,255,255,.02)'); g.addColorStop(0.6, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(255,255,255,.02)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 384);
    for (let i = 0; i < 26; i++) { const r = (n) => (Math.sin(i * 91.7 + n * 47.3) * 43758.5) % 1; x.strokeStyle = `rgba(255,255,255,${0.04 + 0.06 * Math.abs(r(1))})`; x.lineWidth = 0.8; x.beginPath(); const px = Math.abs(r(2)) * 256, py = Math.abs(r(3)) * 384; x.moveTo(px, py); x.lineTo(px + r(4) * 40, py + r(5) * 40); x.stroke(); }
    if (!petit) { const h = x.createRadialGradient(128, 346, 1, 128, 346, 16); h.addColorStop(0, 'rgba(240,246,252,.4)'); h.addColorStop(1, 'rgba(240,246,252,0)'); x.fillStyle = h; x.fillRect(108, 326, 40, 40); x.fillStyle = 'rgba(30,34,40,.75)'; x.beginPath(); x.arc(128, 346, 2.6, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(x.canvas); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide }), pl = new THREE.PlaneGeometry(2 * a, 2 * b);
    for (let k = -N; k <= N; k++) { const o = new THREE.Mesh(pl, mat); o.rotation.y = -Math.PI / 2; o.position.set(petit ? 0.05 : 0.086, 0, k * pas); o.frustumCulled = false; o.renderOrder = 5; A.groupe.add(o); }
    const lacet = Math.atan2(avance, D) / RAD;
    return { A, oeil, dessins: {}, T: [], extra: [t, mat, pl], regard: [90 - lacet, -8], bornes: [72, -50, 45], champ: petit ? 62 : 54 };
  }

  // ---------------------------------------------------------------------
  // genre : 'ligne' | 'leger' | 'helico' | 'chasse' | 'hublot'
  // Renvoie { groupe, oeil, regard, bornes, champ, maj(donnees), jette() }
  // ---------------------------------------------------------------------
  function construit(THREE, genre, o = {}) {
    const c = { ligne: posteLigne, leger: posteLeger, helico: posteHelico, chasse: posteChasse, hublot: cabine }[genre](THREE, o);
    const groupe = c.A.fini(), fait = {};
    return {
      groupe, oeil: c.oeil, regard: c.regard, bornes: c.bornes, champ: c.champ,
      maj(d, ts) {
        for (const [nom, [x, dessine, ms]] of Object.entries(c.dessins)) {
          if (fait[nom] && ts - fait[nom] < ms) continue;
          fait[nom] = ts; dessine(x, d);
          for (const [n, t] of c.T) if (n === nom) t.needsUpdate = true;
        }
      },
      jette() { c.A.jette(); for (const j of c.extra || []) j.dispose(); },
    };
  }
  return { construit };
})();
