// =====================================================================
//  Peinture des avions de la vue 3D : couleurs et nom de la compagnie,
//  hublots, portes, joints de tôles et immatriculation.
//
//  Chaque avion est peint sur quatre images (fuselage, dérive, aile, réacteur)
//  collées ensuite sur le modèle 3D. On dessine en mètres : « s » est la
//  distance depuis le nez, « y » la hauteur. Les mesures de chaque avion sont
//  dans son fichier 3D (voir outils/modeles3d.mjs).
//
//  Les livrées sont redessinées à la main d'après des photos d'avions réels.
//  Les logos viennent du même service que ceux de la carte (pics.avs.io) ;
//  s'il ne répond pas, le nom est écrit avec une police ordinaire.
// =====================================================================
window.LIVREES = (() => {
  const MARGE = 0.02; // bande de sécurité autour de chaque moitié d'image (comme dans outils/modeles3d.mjs)
  const borne = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const toile = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
  // Lecture d'une table [[clé, valeur…], …] entre deux lignes (prolongée en ligne droite aux deux bouts)
  const lis = (t, x, k = 1) => {
    let i = 1;
    while (i < t.length - 1 && x > t[i][0]) i++;
    const [a, b] = [t[i - 1], t[i]];
    return a[k] + ((b[k] - a[k]) * (x - a[0])) / ((b[0] - a[0]) || 1);
  };
  const rvb = (c) => { const n = parseInt(c.slice(1), 16); return c.length === 4 ? [(n >> 8) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17] : [n >> 16, (n >> 8) & 255, n & 255]; };
  const clarte = (c) => { const [r, v, b] = rvb(c); return (0.3 * r + 0.59 * v + 0.11 * b) / 255; };

  // -------------------------------------------------------------------
  // Logos : le fond uni est rendu transparent, puis les bords vides sont coupés
  // -------------------------------------------------------------------
  const logos = new Map();
  function logo(iata) {
    if (!iata) return Promise.resolve(null);
    if (!logos.has(iata)) {
      logos.set(iata, new Promise((fini) => {
        const i = new Image();
        i.crossOrigin = 'anonymous';
        i.onload = () => { try { fini(detoure(i)); } catch { fini(null); } };
        i.onerror = () => { logos.delete(iata); fini(null); };
        i.src = `https://pics.avs.io/1000/300/${encodeURIComponent(iata)}.png`;
      }));
    }
    return logos.get(iata);
  }
  function detoure(img, zone, cadre) {
    const z = zone || [0, 0, img.naturalWidth, img.naturalHeight];
    const c = toile(z[2], z[3]), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, -z[0], -z[1]);
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    const f = cadre || (d[3] < 128 ? [255, 255, 255] : [d[0], d[1], d[2]]); // couleur du fond : celle du coin
    let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
    const somme = new Map();
    for (let i = 0; i < d.length; i += 4) {
      let a = 0;
      for (let k = 0; k < 3; k++) { const v = d[i + k], g = f[k]; a = Math.max(a, v < g ? (g - v) / g : v > g ? (v - g) / (255 - g) : 0); }
      a *= d[i + 3] / 255;
      if (a < 0.07) { d[i + 3] = 0; continue; }
      for (let k = 0; k < 3; k++) d[i + k] = borne((d[i + k] - (1 - a) * f[k]) / a, 0, 255);
      d[i + 3] = a * 255;
      const px = (i / 4) % c.width, py = (i / 4 / c.width) | 0;
      if (a > 0.25) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
      if (a > 0.6) { const q = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5), o = somme.get(q) || [0, 0, 0, 0]; o[0]++; o[1] += d[i]; o[2] += d[i + 1]; o[3] += d[i + 2]; somme.set(q, o); }
    }
    if (x1 <= x0 || y1 <= y0) return null;
    if (!cadre) { // logo écrit dans un cadre de couleur : on garde seulement ce qui est écrit dedans
      const m = 6, coins = [[x0 + m, y0 + m], [x1 - m, y0 + m], [x0 + m, y1 - m], [x1 - m, y1 - m]].map(([a, b]) => { const i = (b * c.width + a) * 4; const al = d[i + 3] / 255; return [0, 1, 2].map((k) => d[i + k] * al + f[k] * (1 - al)).concat(al); });
      if (coins.every((q) => q[3] > 0.5 && Math.max(...q.slice(0, 3).map((v, k) => Math.abs(v - coins[0][k]))) < 14)) {
        const r = detoure(img, [x0 + m, y0 + m, x1 - x0 - 2 * m, y1 - y0 - 2 * m], coins[0].slice(0, 3));
        if (r) { r.couleur = `#${coins[0].slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`; r.cadre = true; return r; }
      }
    }
    x.putImageData(im, 0, 0);
    const r = toile(x1 - x0 + 1, y1 - y0 + 1);
    r.getContext('2d').drawImage(c, -x0, -y0);
    // Couleur principale du logo : sert aux compagnies sans livrée dessinée
    const m = [...somme.values()].sort((a, b) => b[0] - a[0])[0] || [1, 30, 60, 120];
    r.couleur = `#${m.slice(1).map((v) => Math.round(v / m[0]).toString(16).padStart(2, '0')).join('')}`;
    r.fond = `#${f.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    return r;
  }
  // Morceau d'un logo (x0 à x1, en fraction de la largeur), recoloré si « couleur » est donnée
  function morceau(l, x0 = 0, x1 = 1, couleur) {
    const a = Math.round(x0 * l.width), w = Math.max(1, Math.round(x1 * l.width) - a);
    const c = toile(w, l.height), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(l, -a, 0);
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    let y0 = c.height, y1 = 0, g = c.width, dr = 0, max = 1;
    for (let i = 3; i < d.length; i += 4) if (d[i] > max) max = d[i];
    const t = couleur && rvb(couleur);
    for (let i = 3; i < d.length; i += 4) {
      if (t) { d[i - 3] = t[0]; d[i - 2] = t[1]; d[i - 1] = t[2]; d[i] = Math.min(255, (d[i] / max) * 290); }
      if (d[i] > 70) { const px = ((i - 3) / 4) % c.width, py = ((i - 3) / 4 / c.width) | 0; g = Math.min(g, px); dr = Math.max(dr, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    }
    x.putImageData(im, 0, 0);
    if (dr <= g || y1 <= y0) return c;
    const r = toile(dr - g + 1, y1 - y0 + 1);
    r.getContext('2d').drawImage(c, -g, -y0);
    return r;
  }

  // -------------------------------------------------------------------
  // Mesures utiles d'un avion, calculées une fois depuis son plan
  // -------------------------------------------------------------------
  function mesures(plan) {
    const { L, prof, der, hub, por, ail } = plan;
    const haut = (s) => lis(prof, borne(s, 0, L)), bas = (s) => lis(prof, borne(s, 0, L), 2);
    const H = haut(L * 0.45), B = bas(L * 0.45); // dessus et dessous du fuselage, au milieu
    let yb = der[0][0]; // pied visible de la dérive : là où elle sort du fuselage
    for (let i = 0; i < 6; i++) yb = haut(lis(der, yb));
    yb = Math.min(yb, der[der.length - 1][0] - 0.5);
    const yt = der[der.length - 1][0], corde = lis(der, yb, 2) - lis(der, yb);
    // Le sommet arrondi ne compte pas : au-dessus de 85 %, on prolonge les bords droits de la dérive
    const y5 = yb + (yt - yb) * 0.5, y8 = yb + (yt - yb) * 0.85, bord = (y, k) => (y <= y8 ? lis(der, y, k) : lis(der, y8, k) + ((lis(der, y8, k) - lis(der, y5, k)) * (Math.min(y, yt) - y8)) / (y8 - y5));
    const rang = hub[0], rang2 = hub.find((h) => h !== rang && Math.abs(h[2] - rang?.[2]) > 1);
    const yh = rang ? rang[2] : H * 0.25, dh = rang ? rang[4] / 2 + 0.08 : 0.2;
    const avant = por.length ? Math.min(...por.map((p) => p[1])) : plan.cock + 0.8;
    return {
      ...plan, haut, bas, H, B, R: (H - B) / 2, yb, yt, corde, yh, dh, avant, aile: ail[0][1], y2: rang2 && rang2[2] > yh ? rang2[2] - 0.4 : null,
      // Point de la dérive : u = 0 au bord d'attaque, 1 au bord de fuite ; v = 0 au pied, 1 en haut
      F: ([u, v]) => { const y = yb + (yt - yb) * v, a = bord(y, 1); return [a + (bord(y, 2) - a) * u, y]; },
      // Point du fuselage : f = 0 au nez, 1 à la queue ; h = 1 en haut, 0 à l'axe, −1 sous le ventre
      C: ([f, h]) => [f * L, h >= 0 ? h * H : -h * B],
    };
  }

  // -------------------------------------------------------------------
  // Pinceau : les outils donnés aux livrées. Les formes sont dessinées de la même façon
  // sur le fuselage et sur la dérive : un motif peut donc passer de l'un à l'autre.
  // -------------------------------------------------------------------
  function pinceau(x, G, zone, cote, img) {
    const trace = (pts, lisse) => {
      x.beginPath();
      const n = pts.length;
      if (!lisse) pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p)));
      else {
        x.moveTo(...pts[0]);
        for (let i = 0; i < n; i++) { // courbe qui passe par tous les points
          const [a, b, c, d] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]], k = lisse === true ? 1 / 6 : lisse;
          x.bezierCurveTo(b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k, c[0] - (d[0] - b[0]) * k, c[1] - (d[1] - b[1]) * k, c[0], c[1]);
        }
      }
      x.closePath();
    };
    // Couleur simple, ou dégradé [couleur1, couleur2, point1, point2] dans le repère donné
    const encre = (c, M) => {
      if (!Array.isArray(c)) return c;
      const g = x.createLinearGradient(...M(c[2]), ...M(c[3]));
      g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
      return g;
    };
    const forme = (c, pts, M, lisse) => { x.fillStyle = encre(c, M); trace(pts.map(M), lisse); x.fill(); };
    // Image posée au centre (s, y), largeur w, hauteur h. sens : « lu » se lit des deux côtés ;
    // « g » ou « d » : motif tourné vers la gauche ou la droite, à orienter vers le nez
    const pose = (im, s, y, w, h, sens = 'lu', angle = 0) => {
      const miroir = sens === 'lu' ? cote === 'd' : sens === 'd';
      x.save();
      x.translate(s, y); x.scale(miroir ? -1 : 1, -1); if (angle) x.rotate(miroir && sens === 'lu' ? -angle : angle);
      x.imageSmoothingQuality = 'high';
      x.drawImage(im, -w / 2, -h / 2, w, h);
      x.restore();
    };
    const d = {
      G, zone, cote, x, forme, pose, W: '#f4f6f8',
      logo: (a, b, c) => (img ? morceau(img, a, b, c) : null),
      fond(c) { x.fillStyle = encre(c, G.C); x.fillRect(-9, -30, G.L + 18, 60); },
      derive(c) { if (zone === 'derive') { x.fillStyle = encre(c, G.F); x.fillRect(-9, -30, G.L + 18, 60); } },
      fus(c, pts, lisse) { if (zone === 'fuselage') forme(c, pts, G.C, lisse); },
      der(c, pts, lisse) { forme(c, pts, G.F, lisse); },
      haut(c, pts, lisse) { if (zone === 'derive') forme(c, pts, G.F, lisse); }, // dérive seulement
      // Bande parallèle au bord d'attaque de la dérive, de a à b (en fraction de la corde au pied)
      para(c, a, b, v0 = -0.4, v1 = 1.3) {
        const P = (k, v) => { const p = G.F([0, v]); return [p[0] + k * G.corde, p[1]]; };
        x.fillStyle = encre(c, G.F); trace([P(a, v0), P(a, v1), P(b, v1), P(b, v0)]); x.fill();
      },
      ventre(c, h, ...filets) { // dessous du fuselage coloré jusqu'à la hauteur h, avec des filets de couleur au-dessus
        d.fus(c, [[-0.1, h], [1.1, h], [1.1, -2], [-0.1, -2]]);
        let y = h;
        for (const [col, e] of filets) { d.fus(col, [[-0.1, y], [1.1, y], [1.1, y + e], [-0.1, y + e]]); y += e; }
      },
      rond(c, [s, y], r) { x.fillStyle = c; x.beginPath(); x.arc(s, y, r, 0, 7); x.fill(); },
      disque(c, [u, v], r) { if (zone === 'derive') d.rond(c, G.F([u, v]), r * (G.yt - G.yb)); }, // sur la dérive, rayon en fraction de sa hauteur
      emb(im, u, v, h, sens, angle) { // emblème sur la dérive : h = hauteur, en fraction de celle de la dérive
        if (!im) return;
        const [s, y] = G.F([u, v]), c = G.F([1, v])[0] - G.F([0, v])[0];
        let hh = h * (G.yt - G.yb), w = hh * (im.width / im.height);
        const k = Math.min(1, (c * 0.92) / w);
        pose(im, s, y, w * k, hh * k, sens, angle);
      },
    };
    return d;
  }
  // Nom écrit avec une police ordinaire (logo absent, ou livrée différente du logo)
  function mot(t, c, o = {}) {
    const px = 160, police = `${o.ital ? 'italic ' : ''}${o.gras ?? 700} ${px}px ${o.police || '"Helvetica Neue", Helvetica, Arial, sans-serif'}`;
    const m = toile(8, 8).getContext('2d');
    m.font = police; if ('letterSpacing' in m) m.letterSpacing = `${(o.esp || 0) * px}px`;
    const k = m.measureText(t), g = Math.ceil(k.actualBoundingBoxLeft) + 2, w = g + Math.ceil(k.actualBoundingBoxRight) + 4, a = Math.ceil(k.actualBoundingBoxAscent) + 2;
    const r = toile(Math.max(2, w), Math.max(2, a + Math.ceil(k.actualBoundingBoxDescent) + 2)), x = r.getContext('2d');
    x.font = police; if ('letterSpacing' in x) x.letterSpacing = `${(o.esp || 0) * px}px`;
    x.fillStyle = c; x.fillText(t, g, a);
    return r;
  }

  // Nom de la compagnie sur le fuselage. pos : « haut » au-dessus des hublots, « plein » en grand sur toute la
  // hauteur, « bas » sous les hublots. de, a : place disponible, en fraction de la longueur.
  // Un nom ne passe jamais sur les hublots : si l'avion en a, « plein » se range dans la bande libre au-dessus,
  // à sa taille normale si elle suffit, sinon aussi grand que la bande le permet.
  function titre(d, im, o = {}) {
    if (!im || d.zone !== 'fuselage') return;
    const { G } = d, { H, B, yh, dh, L } = G;
    const plein = o.pos === 'plein', range = plein && d.vitres;
    const plafond = (!plein || range) && G.y2 ? G.y2 : H * (range ? 0.88 : 0.84);
    const [y0, y1] = plein && !range ? [B * 0.62, H * 0.8] : o.pos === 'bas' ? [B * 0.6, yh - dh - 0.05] : [yh + dh + 0.06, plafond];
    const s0 = o.de != null ? o.de * L : G.avant + 0.45, s1 = o.a != null ? o.a * L : Math.max(G.aile + 1.5, s0 + L * 0.2);
    const hm = range ? Math.min(y1 - y0, (H * 0.8 - B * 0.62) * (o.k ?? 1)) : (y1 - y0) * (o.k ?? 1), k = Math.min(hm / im.height, (s1 - s0) / im.width);
    const w = im.width * k, h = im.height * k;
    const s = o.cale === 'fin' ? s1 - w / 2 : o.cale === 'milieu' ? (s0 + s1) / 2 : s0 + w / 2;
    d.pose(im, s, (y0 + y1) / 2 + (range ? 0 : o.dy || 0), w, h, 'lu');
  }

  // -------------------------------------------------------------------
  // Livrées, dessinées d'après des photos. Coordonnées :
  //  d.fus : [f, h] sur le fuselage (f de 0 au nez à 1 à la queue ; h = 1 en haut, 0 à l'axe, −1 dessous)
  //  d.der : [u, v] sur la dérive (u de 0 à l'avant à 1 à l'arrière ; v = 0 au pied, 1 en haut, négatif sur le fuselage)
  // t = nom sur le fuselage : [début, fin] du logo, ou { l: [début, fin], c: couleur, mot: 'TEXTE', …options de titre() }
  // moteur, ailette, stab : couleurs. imm : couleur de l'immatriculation. cargo : sans hublots.
  // -------------------------------------------------------------------
  const W = '#f4f6f8', N = '#10224f';
  const LOIN = 1.6; // en dehors de l'avion
  // Arrière du fuselage coloré, limite penchée : f0 en bas, f1 en haut
  const queue = (d, c, f0, f1, courbe = 0) => d.fus(c, courbe ? [[f0, -LOIN], [f0 + (f1 - f0) * 0.3, -0.5], [(f0 + f1) / 2 + courbe, 0.2], [f1, 1], [f1 + 0.02, LOIN], [LOIN, LOIN], [LOIN, -LOIN]] : [[f0, -1], [f1, 1], [LOIN, 1], [LOIN, -1]], false);
  // Arrière coloré avec une limite en vague, plus en avant sous le ventre
  const vague = (d, c, f) => d.fus(c, [[f, -2], [f + 0.06, -0.75], [f + 0.13, 0.1], [f + 0.17, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
  // Compagnie « simple » : avion blanc, dérive d'une couleur avec l'emblème du logo
  // Kangourou de Qantas, tourné vers la gauche ; ailes : celui d'autrefois en avait
  const kangourou = (c, ailes) => {
    const im = Object.assign(document.createElement('canvas'), { width: 280, height: ailes ? 320 : 230 }), x = im.getContext('2d');
    x.fillStyle = c; x.translate(0, ailes ? 90 : 0);
    x.fill(new Path2D('M4 74C14 58 30 48 46 46C50 34 58 24 68 20C66 32 66 40 64 48C74 56 88 56 108 50C146 38 176 44 206 34C232 26 256 12 276 0C258 32 232 54 200 64C174 72 158 82 148 98C142 112 146 124 134 138C120 154 112 170 116 188C120 200 132 208 144 216C128 222 108 214 100 200C92 184 98 160 104 142C106 128 100 120 88 116C76 112 66 104 60 96C54 104 46 108 34 110C40 102 44 96 44 88C32 88 18 86 4 74Z'));
    if (ailes) { x.fill(new Path2D('M92 40C108 -16 168 -52 246 -86C186 -44 142 -8 122 36Z')); x.fill(new Path2D('M132 34C150 -4 196 -28 258 -44C208 -16 176 8 160 36Z')); }
    return im;
  };
  // Croix suisse sur la dérive : [u, v] du centre, demi-hauteur en fraction de celle de la dérive
  const croix = (d, u, v, k, e = 0.31) => { if (d.zone !== 'derive') return; const [s, y] = d.G.F([u, v]), c = (d.G.yt - d.G.yb) * k; d.x.fillStyle = '#fff'; d.x.fillRect(s - c, y - e * c, 2 * c, 2 * e * c); d.x.fillRect(s - e * c, y - c, 2 * e * c, 2 * c); };
  // Pied de la dérive vu du fuselage : a = bord d'attaque, c = corde, en fraction de la longueur
  const pied = ({ G }) => ({ a: G.F([0, 0])[0] / G.L, c: G.corde / G.L });
  // Bandes collées au bord d'attaque ou au bord de fuite de la dérive : on suit la partie droite du bord,
  // sans l'arête basse qui part loin devant ni l'arrondi du sommet. e = largeur, en fraction de la corde au pied
  const droit = ({ G }, u, v) => { const [a, y0] = G.F([u, 0.45]), [b, y1] = G.F([u, 0.85]); return [a + ((b - a) * (v - 0.45)) / 0.4, y0 + ((y1 - y0) * (v - 0.45)) / 0.4]; };
  const lisere = (d, c, u, e) => { if (d.zone !== 'derive') return; const [a, y0] = droit(d, u, -0.6), [b, y1] = droit(d, u, 1.4), k = e * d.G.corde, loin = u ? 30 : -30; d.forme(c, [[a + loin, y0], [b + loin, y1], [b + k, y1], [a + k, y0]], (p) => p); };
  // Mot écrit en deux couleurs, sans espace entre les deux
  const duo = (a, ca, b, cb, o) => { const A = mot(a, ca, o), B = mot(b, cb, o), h = Math.max(A.height, B.height), r = toile(A.width + B.width - 8, h), x = r.getContext('2d'); x.drawImage(A, 0, 0); x.drawImage(B, A.width - 8, 0); return r; };
  const FEDEX = { gras: 800, esp: -0.05, police: 'Futura, "Avenir Next", "Century Gothic", "Helvetica Neue", Arial, sans-serif' };
  // Logo « en creux » : ce qui était plein devient vide, et l'inverse
  const inverse = (l) => { if (!l) return null; const r = toile(l.width, l.height), x = r.getContext('2d', { willReadFrequently: true }); x.drawImage(l, 0, 0); const px = x.getImageData(0, 0, r.width, r.height), t = px.data; let c = null; for (let i = 0; i < t.length && !c; i += 4) if (t[i + 3] > 200) c = [t[i], t[i + 1], t[i + 2]]; for (let i = 0; i < t.length; i += 4) { t[i + 3] = 255 - t[i + 3]; if (c) [t[i], t[i + 1], t[i + 2]] = c; } x.putImageData(px, 0, 0); return r; };
  const simple = (derive, e, t, o = {}) => ({
    t, ...o,
    p(d) {
      d.fond(o.base || W);
      if (o.ventre) d.ventre(...o.ventre);
      if (o.queue) queue(d, o.queue[0], o.queue[1], o.queue[2], o.queue[3]);
      if (derive) d.derive(derive);
      o.plus?.(d);
      if (e) d.emb(d.logo(e[0], e[1], e[2]), e[4] ?? 0.52, e[5] ?? 0.5, e[3] ?? 0.42, e[6]);
    },
  });

  const LIV = {
    // --- France ---
    AFR: {
      t: { l: [0, 1], k: 0.8 }, imm: '#0b1d4a',
      p(d) {
        d.fond(W);
        for (const [a, b, c] of [[0.07, 0.33, '#12276b'], [0.375, 0.52, '#12276b'], [0.565, 0.665, '#12276b'], [0.71, 0.775, '#12276b'], [0.82, 1.6, '#d8202f']]) d.para(c, a, b, 0.05);
      },
    },
    HOP: {
      logo: 'AF', t: { l: [0, 1], k: 0.8 }, imm: '#0b1d4a',
      p(d) { LIV.AFR.p(d); if (d.zone === 'fuselage') { const { G } = d, m = mot('HOP', '#d8202f', { gras: 800 }), h = G.R * 0.24; d.pose(m, G.avant + 1.6, G.yh - G.dh - h * 0.9, (h * m.width) / m.height, h); } },
    },
    TRA: {
      t: { l: [0.18, 1], c: '#3ccb78', pos: 'plein', k: 0.7, a: 0.52, dy: 0.12 }, moteur: W, ailette: W, imm: '#1d2531',
      p(d) {
        d.fond(W);
        d.haut('#3ccb78', [[-0.6, 0.3], [0.1, 0.1], [0.75, 0.12], [1.6, 0.34], [1.6, 0.8], [0.9, 0.88], [0.3, 0.86], [-0.2, 0.7]], true);
        d.emb(mot('t', W, { gras: 900, police: '"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif' }), 0.52, 0.5, 0.46);
      },
    },
    CRL: simple(['#0d2f7d', '#1b63c8', [0, 0], [1, 1]], [0.865, 1, W, 0.6, 0.5, 0.45, 'g'], { l: [0, 0.84], c: '#0e2f7c', pos: 'haut' }, { queue: ['#0d2f7d', 0.86, 0.78, 0.01], imm: '#fff', moteur: '#0d2f7d' }),
    FWI: {
      t: { l: [0, 1], pos: 'plein', k: 0.54, dy: 0.25, a: 0.46 }, logo: 'TX', imm: '#1561ad', moteur: '#1c8fd6', ailette: '#1c8fd6',
      p(d) {
        d.fond(W);
        d.fus('#35b0e6', [[0.5, -2], [0.66, -0.8], [0.8, -0.1], [0.86, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.fus('#1561ad', [[0.58, -2], [0.72, -0.8], [0.85, 0], [0.9, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive(['#2aa7dd', '#12468f', [0.3, 1], [0.6, 0]]);
        d.emb(d.logo(0.03, 0.21), 0.5, 0.42, 0.62);
      },
    },
    REU: simple(['#dcebf5', '#4c9bd6', [0.2, 1], [0.8, 0]], [0, 0.15, '#123a7a', 0.55, 0.52, 0.5], { l: [0, 1], pos: 'plein', k: 0.56, dy: 0.25, a: 0.5 }, { queue: ['#4c9bd6', 0.93, 0.87], imm: '#123a7a' }),
    CCM: simple('#1a4fa8', [0, 0.065, W, 0.62, 0.5, 0.48], { l: [0.075, 1], c: '#1a4fa8', pos: 'plein', k: 0.5, dy: 0.25, a: 0.46 }, { queue: ['#1a4fa8', 0.93, 0.85], ailette: '#1a4fa8' }),
    FBU: {
      logo: 'BF', t: { l: [0, 1], pos: 'plein', k: 0.54, dy: 0.25, a: 0.44 }, moteur: '#35a3dc', ailette: '#35a3dc', imm: '#fff',
      p(d) {
        d.fond(W);
        d.fus('#35a3dc', [[0.56, -2], [0.7, -0.7], [0.8, 0.1], [0.84, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive('#35a3dc');
        d.emb(d.logo(0.84, 1, '#1d4f9f'), 0.56, 0.66, 0.42); d.emb(d.logo(0.84, 1, W), 0.36, 0.24, 0.34);
      },
    },
    FPO: simple('#1b3f94', [0, 1, W, 0.3], { l: [0, 1], k: 1 }, { logo: '5O', cargo: true }),

    // --- Compagnies à bas prix ---
    EZY: {
      t: { l: [0, 1], c: '#ffffff', k: 1, a: 0.33 }, moteur: '#ff6600', ailette: '#ff6600', imm: '#fff',
      p(d) {
        d.fond(W); d.derive('#ff6600');
        d.fus('#ff6600', [[0.05, 1.7], [0.06, 0.85], [0.085, 0.42], [0.14, 0.29], [0.34, 0.31], [0.48, 0.55], [0.6, 1.1], [0.66, 1.7]], 0.12);
        d.fus('#ff6600', [[0.69, -1.8], [0.8, -0.6], [0.87, 0.6], [0.885, 1.6], [LOIN, 1.6], [LOIN, -1.8]], 0.1);
        if (d.zone === 'derive') { const im = d.logo(0, 1, W) || mot('easyJet', W, { gras: 800 }), [s, y] = d.G.F([0.5, 0.47]), w = (d.G.yt - d.G.yb) * 1.02; d.pose(im, s, y, w, (w * im.height) / im.width, 'lu', -0.95); }
      },
    },
    RYR: {
      t: { l: [0.13, 1], c: '#0e2c73', pos: 'plein', k: 0.62, dy: 0.2, a: 0.46 }, imm: '#f2c500', moteur: W,
      p(d) {
        d.fond(W); d.derive('#0e2c73');
        d.fus('#0e2c73', [[-0.1, -0.5], [0.06, -0.42], [0.7, -0.42], [0.82, -0.15], [0.9, 1.1], [LOIN, 1.4], [LOIN, -2], [-0.1, -2]], 0.08);
        d.fus('#f2c500', [[-0.1, -0.5], [0.06, -0.42], [0.7, -0.42], [0.82, -0.15], [0.9, 1.1], [0.888, 1.1], [0.81, -0.1], [0.69, -0.35], [0.06, -0.35], [-0.1, -0.43]]);
        d.emb(d.logo(0, 0.115, '#f2c500'), 0.52, 0.52, 0.62, 'lu');
      },
    },
    WZZ: {
      t: { l: [0, 1], pos: 'plein', k: 0.86, de: 0.16, a: 0.42 }, moteur: '#e0157f', ailette: '#e0157f', imm: '#fff',
      p(d) {
        d.fond(W);
        d.fus('#e0157f', [[0.42, -2], [0.45, -0.8], [0.5, 0], [0.54, 1.6], [LOIN, 1.6], [LOIN, -2]], 0.12);
        d.fus('#2a2a86', [[0.72, -2], [0.8, -0.7], [0.88, 0.3], [0.9, 1.6], [LOIN, 1.6], [LOIN, -2]], 0.1);
        d.derive('#e0157f');
        d.haut('#7a2391', [[-0.5, -0.5], [1.4, -0.5], [0.95, 0.12], [0.7, 0.5], [0.42, 1.4], [-0.5, 1.4]], 0.1);
        d.haut('#2a2a86', [[-0.5, -0.5], [1.1, -0.5], [0.75, 0.04], [0.48, 0.4], [0.16, 1.3], [-0.5, 1.4]], 0.1);
      },
    },
    VLG: {
      t: { l: [0, 1], pos: 'plein', k: 0.7, de: 0.13, a: 0.36 }, moteur: '#ffcc00', imm: '#4d5156',
      p(d) {
        d.fond(W);
        const { G } = d, pas = G.L * 0.0135, debut = G.L * 0.74;
        for (let i = 0; i * pas * 0.86 < G.L * 0.3; i++) {
          for (let j = -12; j < 40; j++) {
            const s = debut + i * pas * 0.86, y = G.B + (j + (i % 2) / 2) * pas, r = pas * 0.42 * borne((s - debut) / (G.L * 0.12), 0.12, 1) * borne(1.25 - (y - G.yb) / (G.yt - G.yb) * 0.75, 0.35, 1);
            d.rond('#5d6167', [s, y], r);
          }
        }
        d.rond('#ffcc00', G.F([0.55, 0.72]), pas * 0.5);
      },
    },
    VOE: {
      t: { l: [0, 0.78], k: 1 }, moteur: W, imm: '#4a1526',
      p(d) {
        d.fond(W);
        const { G } = d, p = (G.yt - G.yb) / 7;
        if (d.zone === 'derive') for (let i = -3; i < 18; i++) for (let j = -2; j < 10; j++) if ((i + j) % 2 === 0) { const [s] = G.F([0, j / 7]), y = G.yb + j * p, a = s + i * p * 0.95; d.forme(i % 3 ? '#c8102e' : '#7c1230', [[a, y], [a + p * 0.95, y], [a + p * 1.6, y + p], [a + p * 0.65, y + p]], (q) => q); }
      },
    },
    EXS: simple('#d8232a', [0, 1, W, 0.2, 0.52, 0.5], { l: [0, 1], c: '#d8232a', pos: 'plein', k: 0.66, a: 0.48 }, { base: '#d5d9de', ventre: ['#d8232a', -0.62], queue: ['#d8232a', 0.86, 0.79], imm: '#fff', moteur: '#d8232a', ailette: '#d8232a' }),
    PGT: {
      t: { mot: 'flypgs.com', c: '#e2001a', ital: 1, pos: 'plein', k: 0.62, a: 0.44 }, imm: '#333',
      p(d) { d.fond(W); d.derive('#fdb913'); queue(d, '#fdb913', 0.93, 0.87); d.emb(d.logo(0, 1, '#e2001a'), 0.5, 0.48, 0.3, 'lu', -0.98); },
    },
    NAX: {
      t: { mot: 'norwegian.com', c: '#ffffff', gras: 600, k: 0.62, a: 0.25 }, imm: '#0b2a63',
      p(d) {
        d.fond(W);
        d.fus('#d81939', [[-0.1, -2], [0.16, -2], [0.23, -0.6], [0.262, 0.3], [0.27, 2], [-0.1, 2]], 0.1);
        d.derive(['#2f9fd4', '#a9d9ef', [0, 0.2], [1, 0.9]]);
        d.fus('#2f9fd4', [[0.86, -2], [0.88, -0.4], [0.84, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.haut('rgba(255,255,255,.35)', [[0.3, 0.2], [0.8, 0.22], [0.88, 0.5], [0.72, 0.78], [0.42, 0.74], [0.28, 0.48]], true);
      },
    },
    SXS: simple('#0a4ea2', [0, 0.235, W, 0.6, 0.5, 0.5], { l: [0.33, 1], c: '#0a4ea2', pos: 'plein', k: 0.4, dy: 0.35, a: 0.4 }, { ventre: ['#0a4ea2', -0.5], queue: ['#f58220', 0.89, 0.84], moteur: '#0a4ea2', imm: '#0a4ea2' }),
    BTI: {
      t: { l: [0, 1], pos: 'plein', k: 0.62, a: 0.44, c: '#14284b' }, moteur: '#c4d600', ailette: '#c4d600', imm: '#14284b',
      p(d) { d.fond(W); d.derive('#c4d600'); queue(d, '#c4d600', 0.86, 0.79, 0.01); d.emb(mot('Baltic', '#14284b', { gras: 700 }), 0.5, 0.2, 0.2); },
    },
    EWG: {
      t: { l: [0, 0.78], pos: 'plein', k: 0.42, dy: 0.28, a: 0.4 }, moteur: W, imm: '#8b1a4f',
      p(d) {
        d.fond(W);
        d.der('#2ba4cf', [[-0.5, 0.3], [0.35, 0.62], [1.4, 0.82], [1.4, 1.4], [-0.5, 1.4]], 0.1);
        d.der('#8b1a4f', [[-0.4, -0.5], [0.02, 0.05], [0.45, 0.4], [1.4, 0.68], [1.4, -0.6]], 0.1);
        d.der('#b94a7f', [[0.45, 0.4], [1.4, 0.68], [1.4, 0.36], [0.8, 0.2]], 0.1);
      },
    },
    TUI: {
      t: { mot: 'TUI', gras: 700, pos: 'plein', k: 0.46, c: '#d40e14', dy: 0.45, a: 0.3 }, moteur: '#70cbf4', imm: '#0f2b5b', ailette: '#70cbf4',
      p(d) {
        d.fond('#70cbf4');
        d.fus(W, [[-0.1, -0.35], [0.1, -0.3], [0.5, -0.22], [0.72, -0.4], [0.8, -1.6], [-0.1, -2]], 0.1);
        d.fus('#16366f', [[0.5, -0.16], [0.72, -0.3], [0.86, 0.1], [LOIN, 1], [LOIN, -2], [0.78, -1.6], [0.72, -0.5], [0.6, -0.26]], 0.1);
        d.emb(d.logo(0, 0.62, '#d40e14'), 0.52, 0.5, 0.42);
      },
    },
    CFG: {
      t: { l: [0.28, 1], c: '#14352a', k: 1 }, imm: '#14352a', moteur: W,
      p(d) {
        d.fond(W);
        const p = d.G.L / 26;
        for (let i = 0; i < 16; i++) d.forme('#2f9c6b', [[(i * 2 + 1) * p, -30], [(i * 2 + 2) * p, -30], [(i * 2 + 2) * p, 60], [(i * 2 + 1) * p, 60]], (q) => q);
        d.emb(d.logo(0, 0.2, '#14352a'), 0.5, 0.5, 0.36);
      },
    },

    // --- Europe ---
    BAW: {
      t: { l: [0, 1], pos: 'plein', k: 0.42, dy: 0.38, a: 0.42 }, moteur: '#14275c', imm: '#14275c',
      p(d) {
        d.fond(W);
        d.fus('#14275c', [[-0.1, -0.42], [0.03, -0.42], [0.1, -0.36], [0.72, -0.36], [0.9, -0.22], [LOIN, -0.1], [LOIN, -2], [-0.1, -2]], 0.1);
        d.fus('#d2202f', [[0.945, -2], [0.952, 2], [LOIN, 2], [LOIN, -2]]);
        d.haut('#d2202f', [[-0.3, 0.4], [0.2, 0.46], [0.5, 0.62], [1.3, 0.72], [1.3, 0.96], [0.6, 0.9], [0.3, 0.74], [-0.3, 0.64]], true);
        d.haut('#14275c', [[0.06, 0.2], [0.35, 0.24], [0.6, 0.36], [1.3, 0.36], [1.3, 0.62], [0.65, 0.58], [0.4, 0.42]], true);
        d.haut('#d2202f', [[-0.4, -0.3], [0.3, -0.1], [0.6, 0.06], [1.3, 0.04], [1.3, 0.26], [0.6, 0.24], [0.3, 0.1], [-0.4, 0.08]], true);
      },
    },
    VIR: simple('#d0112b', [0.79, 1, W, 0.36, 0.5, 0.55], { l: [0, 0.79], c: '#5f4b6b', pos: 'plein', k: 0.66, dy: 0.2, a: 0.46 }, { moteur: '#d0112b', ailette: '#d0112b', queue: ['#d0112b', 0.93, 0.87], imm: '#5f4b6b' }),
    DLH: {
      t: { l: [0.28, 1], c: '#05164d', pos: 'plein', k: 0.36, dy: 0.4, a: 0.4 }, imm: '#05164d', moteur: W,
      p(d) { // le bleu de la dérive descend sur tout l'arrière, limite penchée vers l'avant ; pointe de la queue blanche
        const { a, c } = pied(d); d.fond(W);
        d.fus('#05164d', [[a - 0.02, LOIN], [a - 0.02, 1], [a - 0.14 * c, 0.4], [a - 0.3 * c, -0.4], [a - 0.42 * c, -1], [a - 0.42 * c, -LOIN], [0.955, -LOIN], [0.965, LOIN]]);
        d.derive('#05164d'); d.emb(d.logo(0, 0.175, W), 0.52, 0.42, 0.5);
      },
    },
    GEC: simple('#05164d', [0, 0.175, W, 0.5, 0.52, 0.5], { l: [0.28, 1], c: '#05164d', mot2: 'Cargo' }, { logo: 'LH', queue: ['#05164d', 0.9, 0.82, 0.008], cargo: true }),
    SWR: {
      t: { mot: 'SWISS', c: '#e2001a', gras: 800, pos: 'plein', k: 0.48, dy: 0.2, a: 0.4, esp: 0.01 }, imm: '#333', ailette: (type) => (/^(BCS|A2\dN)/.test(type) ? '#e2001a' : W),
      p(d) { // rouge sur la dérive seulement : le pied et le bout restent blancs
        d.fond(W); d.derive(W); d.haut('#e2001a', [[-1.5, 0.09], [2, 0.09], [2, 0.94], [-1.5, 0.94]]);
        if (d.G.L < 30) lisere(d, W, 0, 0.07); // Avro RJ : bord d'attaque blanc
        croix(d, 0.53, 0.5, 0.22);
      },
    },
    OAW: {
      t: { mot: 'helvetic', c: '#63676c', gras: 800, ital: true, pos: 'plein', k: 0.62, dy: 0.2, a: 0.42 }, imm: '#4a4d52', ailette: '#d8161f', moteur: W,
      p(d) {
        const { a, c } = pied(d); d.fond(W); d.derive('#d8161f');
        d.fus('#d8161f', [[a - 0.05 * c, LOIN], [a - 0.05 * c, 1], [a - 0.18 * c, 0.45], [a - 0.42 * c, -0.25], [a - 0.75 * c, -0.75], [a - 1.05 * c, -1.02], [a - 1.05 * c, -LOIN], [0.955, -LOIN], [0.955, LOIN]]);
        croix(d, 0.52, 0.47, 0.235, 0.34);
      },
    },
    EDW: simple('#d7182a', [0, 0.17, W, 0.5], { l: [0.2, 1], c: '#1c2c6b' }, { queue: ['#d7182a', 0.92, 0.86] }),
    AUA: {
      t: { l: [0.1655, 0.78], c: '#d81e05', pos: 'plein', k: 1, a: 0.4 }, imm: '#d81e05', moteur: W, ailette: '#d81e05',
      p(d) {
        const { a, c } = pied(d); d.fond(W); d.derive('#d81e05');
        d.fus('#d81e05', [[a - 0.12 * c, LOIN], [a - 0.12 * c, 1], [a + 0.12 * c, 0.62], [a + 0.29 * c, 0.05], [a + 0.38 * c, -0.5], [a + 0.42 * c, -1], [a + 0.42 * c, -LOIN], [LOIN, -LOIN], [LOIN, LOIN]]);
        d.haut(W, [[-0.5, 0.25], [0, 0.21], [1, 0.07], [1.5, 0], [1.5, 0.49], [1, 0.55], [0, 0.64], [-0.5, 0.69]]);
        d.emb(d.logo(0.79, 1, '#d81e05'), 0.48, 0.36, 0.23, 'd');
      },
    },
    BEL: {
      t: { l: [0.25, 1], c: '#0f1f52' }, imm: '#fff', moteur: W,
      p(d) { d.fond(W); queue(d, '#0f1f52', 0.84, 0.75, 0.012); d.derive('#0f1f52'); d.emb(d.logo(0, 0.205, '#f04e37'), 0.52, 0.5, 0.66); },
    },
    KLM: {
      t: { l: [0, 0.36], c: '#ffffff', k: 1, a: 0.3 }, moteur: W, imm: '#ffffff', ailette: W,
      p(d) {
        d.fond('#0e9bd8');
        d.fus('#dfe5ea', [[-0.1, -0.35], [0.03, -0.42], [0.1, -0.26], [LOIN, -0.26], [LOIN, -2], [-0.1, -2]], 0.1);
        d.fus('#0b3d7f', [[-0.1, -0.35], [0.03, -0.42], [0.1, -0.26], [LOIN, -0.26], [LOIN, -0.18], [0.1, -0.18], [0.025, -0.3], [-0.1, -0.2]], 0.1);
        d.derive(W); d.emb(d.logo(0, 0.36, '#0e9bd8'), 0.5, 0.57, 0.25);
      },
    },
    IBE: {
      t: { l: [0, 0.7], pos: 'plein', k: 0.42, dy: 0.38, a: 0.36, c: '#d7192d' }, imm: '#444', moteur: W,
      p(d) {
        d.fond(W);
        d.fus('#d7192d', [[0.86, -2], [0.88, -0.5], [0.87, 0.3], [0.84, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive('#d7192d');
        d.haut(['#ffb81c', '#f58220', [0.2, 1], [0.6, 0.4]], [[-0.5, 0.1], [0.05, 0.2], [0.4, 0.56], [1.4, 0.8], [1.4, 1.5], [-0.5, 1.5]], 0.1);
        d.haut(W, [[-0.5, 0.06], [0.08, 0.14], [0.45, 0.52], [1.4, 0.77], [1.4, 0.8], [0.4, 0.56], [0.05, 0.2], [-0.5, 0.12]], 0.1);
      },
    },
    AEA: simple('#1c7fd4', [0, 0.26, W, 0.42, 0.52, 0.5], { l: [0.3, 1], c: '#1c7fd4', pos: 'plein', k: 0.48, a: 0.4, dy: 0.2 }, { queue: ['#1c7fd4', 0.92, 0.85], imm: '#1c7fd4' }),
    ITY: {
      t: { l: [0, 1], c: '#ffffff', pos: 'plein', k: 0.74, a: 0.32 }, moteur: W, imm: '#ffffff', ailette: '#1657c9', base: '#1657c9',
      p(d) {
        d.fond('#1657c9'); 
        d.haut('#1c8a43', [[0.68, -0.02], [0.8, -0.02], [0.72, 1.2], [0.58, 1.2]]); d.haut(W, [[0.8, -0.02], [0.91, -0.02], [0.86, 1.2], [0.72, 1.2]]); d.haut('#d8262f', [[0.91, -0.02], [1.3, -0.02], [1.3, 1.2], [0.86, 1.2]]);
      },
    },
    TAP: {
      t: { mot: 'AIR PORTUGAL', c: '#4d5156', gras: 600, k: 0.62, de: 0.235, a: 0.42 }, imm: '#333', moteur: W,
      p(d) {
        d.fond(W);
        // Le motif se lit de gauche à droite des deux côtés, comme le logo : vert puis rouge
        const g = d.cote === 'g', U = (r) => (g ? r : 1 - r), f = (r) => (g ? 0.085 + r * 0.14 : 0.225 - r * 0.14);
        d.fus('#79b51c', [[f(0), -1.1], [f(0.06), 1.1], [f(0.46), 1.1], [f(0.4), -1.1]]); d.fus('#d9262c', [[f(0.4), -1.1], [f(0.46), 1.1], [f(1), 1.1], [f(0.94), -1.1]]);
        if (d.zone === 'fuselage') { const { G } = d, m = mot('TAP', W, { gras: 800 }), libre = (G.y2 || G.H * 0.88) - G.yh - G.dh - 0.06, h = d.vitres ? Math.min(G.R * 0.42, libre) : G.R * 0.42; d.pose(m, G.L * 0.158, d.vitres ? G.yh + G.dh + 0.06 + libre / 2 : G.yh, (h * m.width) / m.height, h); }
        d.haut('#d9262c', [[U(0.36), -0.3], [U(0.36), 1.3], [U(0.7), 1.3], [U(0.7), -0.3]]);
        d.haut('#d9262c', [[U(0.68), 0.74], [U(1.5), 0.7], [U(1.5), 0.4], [U(0.68), 0.44]]);
        d.haut('#79b51c', [[U(-0.6), -0.3], [U(-0.6), 1.3], [U(0.36), 1.3], [U(0.36), -0.3]]);
        d.emb(mot('TAP PORTUGAL', W, { gras: 600 }), U(0.53), 0.4, 0.085, 'lu', g ? -1.45 : 1.45);
      },
    },
    SAS: {
      t: { l: [0, 1], c: '#b4bac2', pos: 'bas', k: 1.1, a: 0.42 }, base: '#eef0f2', moteur: '#eef0f2', surMoteur: ['Scandinavian', '#8d949e', { gras: 500 }], imm: '#1f2a70', ailette: '#23256e',
      p(d) { // nouvelle livrée : grand « SAS » argenté en bas à l'avant, bleu nuit de la dérive jusque sous le ventre
        const { a, c } = pied(d); d.fond('#eef0f2'); d.derive('#23256e');
        d.fus('#23256e', [[a, LOIN], [a, 1], [a - 0.1 * c, 0.4], [a - 0.3 * c, -0.35], [a - 0.5 * c, -1], [a - 0.5 * c, -LOIN], [0.965, -LOIN], [0.965, LOIN]]);
        lisere(d, '#eef0f2', 0, 0.035);
        d.emb(d.logo(0, 1, '#ffffff'), 0.53, 0.34, 0.46);
      },
    },
    FIN: {
      t: { l: [0, 1], c: '#0b1560', pos: 'plein', k: 0.56, a: 0.42, dy: 0.15 }, imm: '#0b1560',
      p(d) {
        d.fond(W);
        d.haut('#0b1560', [[0.2, 0.3], [0.5, 0.36], [0.62, 0.66], [1.3, 0.74], [1.3, 0.86], [0.42, 0.78], [0.3, 0.5]], 0.1);
        d.haut('#0b1560', [[0.35, 0.18], [0.5, 0.18], [0.62, 0.42], [1.3, 0.5], [1.3, 0.62], [0.5, 0.54]], 0.1);
      },
    },
    ICE: {
      t: { l: [0, 0.7], c: '#0f2b8c', pos: 'plein', k: 1, a: 0.46 }, moteur: '#0f2b8c', imm: '#0f2b8c', ailette: '#0f2b8c',
      p(d) { // bande vert clair le long du bord d'attaque, qui continue sur le fuselage devant le bleu
        const { a, c } = pied(d), b = droit(d, 0, 0)[0] / d.G.L + 0.16 * c, bord = (f) => [[f, LOIN], [f, 1], [f - 0.23 * c, 0.3], [f - 0.47 * c, -0.4], [f - 0.62 * c, -1], [f - 0.62 * c, -LOIN]];
        d.fond(W); d.fus('#a5e3c3', [...bord(a), [0.935, -LOIN], [0.935, LOIN]]); d.fus('#0f2b8c', [...bord(Math.max(b, a + 0.12 * c)), [0.935, -LOIN], [0.935, LOIN]]);
        d.derive('#0f2b8c'); lisere(d, '#a5e3c3', 0, 0.16); d.haut('#a5e3c3', [[-1, 0.92], [2, 0.92], [2, 1], [2, 1.4], [-1, 1.4], [-1, 1]]);
        
        if (d.zone === 'derive') { // drapeau ondulé en trois morceaux, relevé sur une photo (repère : fraction de la hauteur de la dérive, vers l'arrière et vers le haut)
          const [s, y] = d.G.F([0.6, 0.3]), H = d.G.yt - d.G.yb, M = ([a, b]) => [s + a * H, y + b * H];
          d.forme(W, [[-0.125, 0.152], [-0.09, 0.156], [-0.03, 0.146], [0.05, 0.166], [0.13, 0.17], [0.205, 0.145], [0.14, 0.032], [0.08, 0.042], [0, 0.046], [-0.09, 0.008], [-0.195, 0.022]], M, 0.13);
          d.forme(W, [[-0.198, 0.004], [-0.09, -0.012], [0, 0.026], [0.08, 0.022], [0.138, 0.012], [0.098, -0.074], [0.04, -0.066], [-0.03, -0.068], [-0.1, -0.098], [-0.17, -0.106], [-0.21, -0.1]], M, 0.13);
          d.forme(W, [[-0.212, -0.108], [-0.15, -0.112], [-0.095, -0.104], [-0.115, -0.135], [-0.15, -0.158], [-0.205, -0.152]], M, 0.13);
        }
      },
    },
    EIN: {
      t: { l: [0, 0.8], c: '#006272', k: 1 }, moteur: '#006272', imm: '#fff',
      p(d) {
        d.fond(W);
        d.fus(['#0a7f86', '#006272', [0.5, 0], [0.95, 0]], [[0.36, -2], [0.6, -0.75], [0.78, 0], [0.87, 1.2], [LOIN, 1.6], [LOIN, -2]], 0.1);
        d.derive('#006272'); d.emb(d.logo(0.8, 1, '#6cc24a'), 0.52, 0.5, 0.48);
      },
    },
    LOT: {
      t: { l: [0, 1], c: '#11397e', pos: 'plein', k: 0.86, de: 0.12, a: 0.36 }, imm: '#11397e', moteur: W,
      p(d) {
        d.fond(W); d.derive('#11397e'); queue(d, '#11397e', 0.92, 0.86);
        const [s, y] = d.G.F([0.52, 0.52]), r = (d.G.yt - d.G.yb) * 0.27;
        if (d.zone === 'derive') { d.x.strokeStyle = '#fff'; d.x.lineWidth = r * 0.12; d.x.beginPath(); d.x.arc(s, y, r, 0, 7); d.x.stroke(); }
        d.haut('#ffffff', [[0.3, 0.38], [0.48, 0.5], [0.4, 0.68], [0.55, 0.56], [0.78, 0.72], [0.6, 0.5], [0.72, 0.38], [0.55, 0.46]]);
      },
    },
    AEE: {
      t: { l: [0, 0.82], c: '#14318f', pos: 'plein', k: 0.36, dy: 0.45, a: 0.4 }, moteur: '#14318f', imm: '#14318f', ailette: '#14318f',
      p(d) {
        d.fond(W);
        d.fus('#c3d3ea', [[0.72, -2], [0.79, -0.7], [0.86, 0.3], [0.88, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.fus('#14318f', [[0.76, -2], [0.83, -0.7], [0.885, 0.3], [0.9, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive('#14318f'); d.emb(d.logo(0.84, 1, '#e9eff5'), 0.52, 0.5, 0.8, 'd');
      },
    },
    THY: {
      t: { l: [0, 0.82], c: '#1c2b5e', k: 0.95 }, imm: '#1c2b5e', ailette: '#c8102e',
      p(d) {
        d.fond(W); d.derive('#c8102e'); d.der('#c8102e', [[-0.9, -0.25], [-0.3, 0.1], [1.3, 0.1], [1.3, -0.18]], 0.1);
        d.emb(d.logo(0.835, 1, '#ffffff'), 0.5, 0.5, 0.46, 'g');
      },
    },
    LGL: {
      t: { l: [0.15, 1], c: '#2f9fd0', pos: 'plein', k: 0.42, dy: 0.35, a: 0.38 }, imm: '#2f9fd0', moteur: W, ailette: '#2f9fd0',
      p(d) {
        d.fond(W);
        d.fus('#2f9fd0', [[0.62, -2], [0.74, -0.6], [0.84, 0.3], [0.88, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive('#2f9fd0'); d.haut(W, [[-0.5, 0.3], [1.5, 0.52], [1.5, 1.5], [-0.5, 1.5]]); d.haut('#d8202a', [[-0.5, 0.56], [1.5, 0.76], [1.5, 1.5], [-0.5, 1.5]]);
      },
    },
    CSA: simple('#e3001b', [0, 0.28, W, 0.3], { l: [0.33, 1], c: '#1c3f94' }),
    ROT: simple('#123a7c', [0, 0.37, W, 0.42], { l: [0.4, 1], c: '#123a7c' }, { queue: ['#123a7c', 0.92, 0.86] }),
    CAI: simple('#d8202a', [0, 0.24, W, 0.45], { l: [0.25, 1], c: '#d8202a', k: 1 }, { queue: ['#d8202a', 0.92, 0.85] }),
    ASL: simple('#14307a', [0, 0.23, W, 0.44], { l: [0.28, 1], c: '#14307a' }, { ventre: ['#14307a', -0.6], queue: ['#c8102e', 0.94, 0.9], plus(d) { d.haut('#c8102e', [[0.62, -0.3], [0.5, 1.3], [1.5, 1.3], [1.5, -0.3]]); } }),
    NOS: simple('#e2231a', [0.5, 1, W, 0.36, 0.5, 0.5, 'd'], { l: [0, 0.51], c: '#e2231a', k: 1 }, { queue: ['#e2231a', 0.92, 0.86] }),
    DLA: simple('#00857c', [0, 0.23, W, 0.44], { l: [0.24, 1] }),
    CTN: simple(W, null, { l: [0.06, 1], c: '#1d3f8f', k: 0.9 }, { plus(d) { if (d.zone === 'derive') for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2 === 0 && i + j < 10) { const [a, y] = d.G.F([0.18, 0.15 + j * 0.1]); const p = (d.G.yt - d.G.yb) * 0.1; d.forme(j < 3 ? '#1d3f8f' : '#d8202a', [[a + i * p, y], [a + i * p + p, y], [a + i * p + p, y + p], [a + i * p, y + p]], (q) => q); } } }),
    LZB: simple('#ffffff', [0.8, 1, undefined, 0.36], { l: [0, 0.8], c: '#1a7a4c' }, { queue: ['#1a7a4c', 0.95, 0.92] }),
    TVS: simple('#f47c20', [0.87, 1, W, 0.4], { l: [0, 0.87], c: '#123a7c' }, { queue: ['#123a7c', 0.92, 0.86] }),
    ENT: simple('#2f7fd3', [0, 0.76, W, 0.17], { l: [0, 1], k: 1 }, { queue: ['#2f7fd3', 0.92, 0.85] }),
    AFL: simple('#12306b', [0.78, 1, W, 0.2], { l: [0, 0.8], c: '#12306b', k: 0.9 }, { base: '#c9ced4', ventre: ['#12306b', -0.5, ['#e2711d', 0.05]], queue: ['#12306b', 0.9, 0.84], moteur: '#12306b' }),
    AUI: simple('#0a4fa0', [0, 0.27, '#ffd100', 0.46], { l: [0.32, 1], c: '#0a4fa0' }, { queue: ['#0a4fa0', 0.92, 0.85] }),
    LOG: simple('#d8202a', [0, 0.25, W, 0.38], { l: [0.27, 1], c: '#d8202a' }),
    KMM: simple('#d8202a', [0, 0.2, W, 0.48], { l: [0.24, 1], c: '#2b2b2b' }, { ailette: '#d8202a', queue: ['#d8202a', 0.94, 0.9] }),
    SWT: simple('#d8202a', [0.8, 1, W, 0.35], { l: [0, 1] }, { cargo: true }),

    // --- Afrique et Moyen-Orient ---
    RAM: {
      t: { mot: 'royal air maroc', c: '#c1272d', gras: 600, pos: 'plein', k: 0.34, dy: 0.45, a: 0.42 }, imm: '#c1272d',
      p(d) {
        d.fond(W);
        d.fus('#0a7a3b', [[-0.1, -0.5], [0.6, -0.5], [0.8, -0.22], [LOIN, 0.4], [LOIN, 0.3], [0.8, -0.3], [0.6, -0.57], [-0.1, -0.57]], 0.1);
        d.fus('#c1272d', [[-0.1, -0.4], [0.6, -0.4], [0.8, -0.1], [LOIN, 0.6], [LOIN, 0.4], [0.8, -0.22], [0.6, -0.5], [-0.1, -0.5]], 0.1);
        if (d.zone === 'derive') {
          const [s, y] = d.G.F([0.56, 0.5]), r = (d.G.yt - d.G.yb) * 0.36;
          d.x.strokeStyle = '#c1272d'; d.x.lineWidth = r * 0.2; d.x.beginPath(); d.x.ellipse(s, y, r * 0.72, r, -0.5, 0.2, 5.4); d.x.stroke();
          d.x.strokeStyle = '#0a7a3b'; d.x.lineWidth = r * 0.07; d.x.beginPath();
          for (let i = 0; i <= 5; i++) { const a = Math.PI / 2 + i * 0.8 * Math.PI; d.x[i ? 'lineTo' : 'moveTo'](s + Math.cos(a) * r * 0.36 - r * 0.12, y + Math.sin(a) * r * 0.36 - r * 0.25); }
          d.x.stroke();
        }
      },
    },
    DAH: {
      t: { l: [0, 0.7], k: 1 }, imm: '#d8202a', ailette: '#d8202a',
      p(d) {
        d.fond(W);
        d.fus('#d8202a', [[0.22, -0.12], [0.5, 0.02], [0.75, 0.28], [0.9, 0.72], [LOIN, 1.4], [LOIN, 0.5], [0.92, 0.08], [0.74, -0.36], [0.5, -0.42], [0.22, -0.22]], 0.12);
        d.emb(d.logo(0.7, 1, '#d8202a'), 0.52, 0.55, 0.34);
      },
    },
    TAR: { t: { mot: 'TUNISAIR', c: '#d8202a', pos: 'plein', k: 0.36, dy: 0.4, a: 0.4 }, imm: '#d8202a', p(d) { d.fond(W); d.ventre(W, -0.5, ['#d8202a', 0.05]); d.emb(d.logo(0, 0.28, '#d8202a'), 0.52, 0.48, 0.6); } },
    MSR: simple(['#3f8fd2', '#12306b', [0.6, 1], [0.3, 0]], [0.85, 1, W, 0.5, 0.52, 0.5, 'd'], { l: [0, 0.85], c: '#12306b', pos: 'plein', k: 0.44, dy: 0.3, a: 0.42 }, { queue: ['#12306b', 0.86, 0.79, 0.01], moteur: W, imm: '#fff' }),
    ETH: {
      t: { mot: 'Ethiopian', c: '#c8202f', pos: 'plein', k: 0.6, dy: 0.15, gras: 500, police: 'Georgia, serif', a: 0.42 }, imm: '#444',
      p(d) { d.fond(W); d.para('#1c8a43', -0.2, 0.24, 0.04); d.para('#ffd100', 0.28, 0.54, 0.04); d.para('#d8202a', 0.58, 1.6, 0.04); },
    },
    KQA: {
      t: { l: [0.22, 1], c: '#d8202a', pos: 'plein', k: 0.42, dy: 0.35, a: 0.42 }, imm: '#2b2b2b', moteur: '#d8202a', ailette: '#d8202a',
      p(d) {
        d.fond(W);
        for (const [c, f] of [['#1b1b1b', 0], [W, 0.035], ['#0b7a3b', 0.05]]) d.fus(c, [[0.56 + f, -2], [0.7 + f, -0.7], [0.82 + f, 0.2], [0.88 + f, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive('#0b7a3b'); d.haut(W, [[-0.5, 0.1], [1.5, 0.34], [1.5, 1.5], [-0.5, 1.5]]); d.haut('#d8202a', [[-0.5, 0.16], [1.5, 0.4], [1.5, 1.5], [-0.5, 1.5]]);
        d.emb(d.logo(0, 0.2, W), 0.55, 0.6, 0.4);
      },
    },
    SAA: {
      t: { mot: 'SOUTH AFRICAN', c: '#14307a', pos: 'plein', k: 0.36, dy: 0.45, a: 0.46, police: 'Georgia, serif' }, imm: '#14307a',
      p(d) {
        d.fond(W); d.derive('#14307a');
        d.haut('#d8202a', [[-0.5, 0.75], [1.5, 0.75], [1.5, 1.5], [-0.5, 1.5]]); d.haut('#f4f6f8', [[0.1, 0.1], [0.75, 0.48], [1.5, 0.48], [1.5, 0.8], [0.75, 0.8], [0.1, 1.05]]);
        d.haut('#1c8a43', [[0.0, 0.1], [0.75, 0.54], [1.5, 0.54], [1.5, 0.73], [0.75, 0.73], [0, 1.05]]); d.haut('#ffb81c', [[-0.5, 0.0], [0.5, 0.6], [-0.5, 1.2]]); d.haut('#1b1b1b', [[-0.5, 0.1], [0.36, 0.6], [-0.5, 1.1]]);
      },
    },
    UAE: {
      t: { l: [0, 1], c: '#a8803a', pos: 'plein', k: 1, a: 0.42 }, imm: '#8a6a2f', moteur: W, ailette: '#d3121f',
      p(d) { // drapeau ondulé : le rouge descend de la dérive jusqu'aux hublots, puis sous le ventre
        const { a, c } = pied(d); d.fond('#f5f4f1');
        d.fus('#c8102e', [[a - 0.02 * c, LOIN], [a - 0.02 * c, 1], [a - 0.14 * c, 0.6], [a - 0.36 * c, 0.1], [a - 0.62 * c, -0.3], [a - 0.95 * c, -0.72], [a - 0.5 * c, -0.72], [a - 0.2 * c, -0.35], [a + 0.04 * c, 0.1], [a + 0.2 * c, 0.6], [a + 0.32 * c, 1], [a + 0.32 * c, LOIN]], 0.05);
        d.haut('#c8102e', [[-0.05, -0.4], [-0.04, 0], [0, 0.16], [0.07, 0.38], [0.27, 0.57], [0.265, 0.4], [0.27, 0.3], [0.33, 0.14], [0.27, 0], [0.24, -0.4]], 0.1);
        d.der('#1b1b1d', [[0.2, -0.14], [0.27, 0.02], [0.29, 0.15], [0.46, 0.2], [0.6, 0.33], [0.75, 0.43], [1.05, 0.49], [1.05, 0.24], [0.85, 0.18], [0.68, 0.15], [0.58, 0.03], [0.47, -0.08]], 0.12);
        d.haut('#0a7a3a', [[1.05, 1.02], [0.75, 0.97], [0.55, 0.88], [0.6, 0.78], [0.54, 0.69], [0.27, 0.58], [0.265, 0.39], [0.46, 0.475], [0.6, 0.55], [0.74, 0.68], [1.05, 0.73]], 0.12);
        if (d.zone === 'derive') { const { x, G } = d; x.save(); x.globalAlpha = 0.16; x.strokeStyle = '#fff'; x.lineWidth = (G.yt - G.yb) * 0.004; for (let i = -6; i < 48; i++) { const v = i / 44; x.beginPath(); x.moveTo(...G.F([-0.05, v - 0.03])); x.quadraticCurveTo(...G.F([0.45, v + 0.02]), ...G.F([1.05, v + 0.05])); x.stroke(); } x.restore(); }
      },
    },
    QTR: simple('#e4e5e7', [0.7, 1, '#5c0632', 0.95, 0.52, 0.42, 'd'], { l: [0, 0.68], c: '#5c0632', mot: 'QATAR', police: 'Georgia, serif', pos: 'plein', k: 1, a: 0.42, esp: 0.06 }, { base: '#d9dadc', imm: '#5c0632', moteur: '#d9dadc', ailette: (type) => (type === 'A35K' || type === 'A359' ? '#5c0632' : '#d9dadc'), plus(d) { d.ventre('#f1f2f3', -0.5); } }),
    ETD: {
      t: { mot: 'ETIHAD', c: '#a8803b', esp: 0.08, pos: 'plein', k: 0.4, dy: 0.4, a: 0.4, gras: 600 }, imm: '#a8803b', base: '#e9e3d6',
      p(d) {
        d.fond('#e9e3d6');
        const C = ['#8f6a2a', '#c8a25a', '#e4cf9e', '#6e5122', '#b3883f', '#d9bc7d', '#f3ead2'];
        for (let i = -1; i < 6; i++) for (let j = -5; j < 8; j++) for (const k of [0, 1]) { const u = i / 4, v = j / 6; if (u - v * 0.35 < 0.05) continue; const q = (i * 5 + j * 3 + k * 2 + 77) % 7; d.der(C[q], k ? [[u, v], [u + 0.25, v], [u + 0.25, v + 1 / 6]] : [[u, v], [u, v + 1 / 6], [u + 0.25, v + 1 / 6]]); }
      },
    },
    SVA: simple('#006937', [0, 0.4, W, 0.4, 0.52, 0.5], { l: [0.45, 1], c: '#006937' }, { base: '#f1ede2', imm: '#006937', ventre: ['#f1ede2', -0.5, ['#1b3f8b', 0.06], ['#006937', 0.06]] }),
    GFA: simple('#f5f1e8', [0, 0.44, '#b48a3c', 0.92, 0.52, 0.5], { mot: 'GULF AIR', c: '#2b2b2b', pos: 'plein', k: 0.46, dy: 0.3, a: 0.4, gras: 800 }, { base: '#f5f1e8' }),
    OMA: {
      t: { l: [0, 0.4], c: '#1d7f96', pos: 'plein', k: 0.36, dy: 0.42, a: 0.36 }, imm: '#fff', moteur: W, ailette: '#1d7f96',
      p(d) {
        d.fond(W);
        d.fus('#c9b27a', [[0.3, -0.75], [0.55, -0.5], [0.74, 0.05], [0.84, 1.5], [LOIN, 1.5], [LOIN, -2], [0.3, -2]], 0.1);
        d.fus('#1d7f96', [[0.34, -0.95], [0.58, -0.66], [0.765, -0.05], [0.865, 1.5], [LOIN, 1.5], [LOIN, -2], [0.34, -2]], 0.1);
        d.derive('#1d7f96'); d.emb(d.logo(0.42, 0.63, '#dcc78f'), 0.52, 0.55, 0.62);
      },
    },
    ELY: simple(W, null, { l: [0, 1], c: '#14307a', pos: 'plein', k: 0.38, dy: 0.4, a: 0.44 }, { imm: '#14307a', plus(d) { d.fus('#14307a', [[-0.1, -0.5], [0.5, -0.46], [0.75, -0.1], [0.9, 0.6], [LOIN, 1], [LOIN, 0.2], [0.8, -0.5], [0.5, -0.68], [-0.1, -0.6]], 0.1); d.haut('#14307a', [[-0.5, 0.72], [1.5, 0.82], [1.5, 0.95], [-0.5, 0.85]]); d.haut('#14307a', [[-0.5, 0.12], [1.5, 0.22], [1.5, 0.35], [-0.5, 0.25]]); d.emb(mot('✡', '#14307a', { gras: 400 }), 0.55, 0.53, 0.3); } }),
    RJA: simple('#2b2b2e', [0.71, 1, '#c9a45c', 0.3], { l: [0, 0.69], c: '#c9a45c', k: 0.9 }, { base: '#3a3a3e', ventre: ['#e6e6e6', -0.4, ['#c9a45c', 0.05]], imm: '#c9a45c' }),
    MEA: {
      t: { l: [0.35, 1], pos: 'plein', k: 0.5, dy: 0.2, a: 0.34 }, imm: '#fff', moteur: W,
      p(d) {
        d.fond(W);
        d.fus('#d8202a', [[0.26, -0.75], [0.45, -0.35], [0.68, -0.1], [0.86, 0.1], [LOIN, 0.2], [LOIN, -0.4], [0.86, -0.5], [0.66, -0.62], [0.45, -0.72]], 0.1);
        d.fus('#1f3f9c', [[0.32, 0.0], [0.5, 0.2], [0.7, 0.5], [0.82, 1.5], [LOIN, 1.5], [LOIN, 0.3], [0.86, 0.18], [0.68, 0], [0.5, -0.16]], 0.1);
        d.emb(d.logo(0, 0.25, '#0a7a3b'), 0.52, 0.5, 0.8);
      },
    },
    // --- Amériques ---
    AAL: {
      t: { l: [0, 0.475], c: '#36495a', k: 1, pos: 'plein', a: 0.36, dy: 0.2 }, base: '#c3c9cf', moteur: '#c3c9cf', imm: '#36495a', ailette: '#c3c9cf',
      p(d) {
        d.fond('#c9ced4'); d.derive('#f1f3f5');
        // Bandes : bleues en bas et à l'avant, rouges en haut et à l'arrière
        for (let i = 0; i < 9; i++) {
          const v = -0.06 + i * 0.125, e = 0.078, m = borne(1.1 - i * 0.17, -0.6, 1.6);
          d.haut('#0f2c5f', [[-0.6, v - 0.05], [m, v], [m, v + e], [-0.6, v + e - 0.05]]);
          d.haut('#c8102e', [[m + 0.04, v], [1.6, v + 0.05], [1.6, v + e + 0.05], [m + 0.04, v + e]]);
        }
      },
    },
    DAL: {
      t: { l: [0, 1], pos: 'plein', k: 0.36, dy: 0.3, a: 0.4 }, moteur: '#0b1f41', imm: '#0b1f41', ailette: '#0b1f41',
      p(d) { // ventre marine en fuseau, du train avant à l'arrière de l'aile ; queue blanche ; triangle en deux rouges sur la dérive
        d.fond(W); d.fus('#0b1f41', [[0.07, -1.3], [0.09, -0.98], [0.16, -0.84], [0.3, -0.72], [0.45, -0.62], [0.58, -0.56], [0.67, -0.56], [0.72, -0.66], [0.755, -0.86], [0.765, -1.3]], 0.1);
        d.derive('#0b1f41');
        d.haut('#d9203f', [[0.06, 0.73], [1.2, 0.73], [1.2, 0.6], [0.98, 0.6], [0.56, 0.44], [0.08, 0.53]]); d.haut('#a5152f', [[0.08, 0.53], [0.56, 0.44], [0.76, 0.0], [0.65, -0.05], [0.09, 0.38]]);
        d.haut('#d9203f', [[1.2, 0.51], [0.99, 0.49], [0.76, 0.38], [0.99, 0.3], [1.2, 0.27]]); d.haut('#a5152f', [[0.76, 0.38], [0.86, 0.07], [0.89, -0.05], [1.2, -0.05], [1.2, 0.27], [0.99, 0.3]]);
      },
    },
    UAL: {
      t: { l: [0, 0.73], c: '#0033a0', pos: 'plein', k: 0.5, a: 0.4, dy: 0.2 }, moteur: '#0033a0', imm: '#0033a0', ailette: '#0033a0',
      p(d) { d.fond(W); d.fus('#bfc7cf', [[-0.1, -2], [-0.1, -0.5], [0.2, -0.55], [0.6, -0.75], [0.85, -0.5], [LOIN, 0.2], [LOIN, -2]], 0.1); d.fus('#0033a0', [[-0.1, -0.42], [0.2, -0.5], [0.6, -0.7], [0.85, -0.4], [LOIN, 0.4], [LOIN, 0.2], [0.85, -0.5], [0.6, -0.78], [0.2, -0.57], [-0.1, -0.5]], 0.1); d.derive(['#0b3fae', '#4aa3df', [0.2, 0], [0.7, 1]]); queue(d, '#0033a0', 0.95, 0.87); d.emb(inverse(d.logo(0.765, 1, '#cfe4f7')), 0.58, 0.42, 0.72, 'g'); },
    },
    ACA: simple('#17181a', [0, 0.14, '#e2001a', 0.5], { l: [0.17, 1], c: '#17181a' }, { ventre: ['#17181a', -0.62], queue: ['#17181a', 0.94, 0.88], imm: '#17181a' }),
    TSC: simple(['#4bb4e2', '#1d66b5', [0, 1], [0.6, 0]], [0, 0.235, W, 0.62], { l: [0.22, 1], c: '#0a3d8f', pos: 'plein', k: 0.48, dy: 0.2, a: 0.42 }, { queue: ['#1d66b5', 0.85, 0.79, 0.01], imm: '#0a3d8f' }),
    WJA: simple('#00a3ad', [0.84, 1, W, 0.5], { l: [0, 0.83], pos: 'plein', k: 0.42, dy: 0.32, c: '#003b5c', a: 0.46 }, { queue: ['#003b5c', 0.92, 0.86] }),
    JBU: {
      t: { l: [0, 1], c: '#0a2f87', pos: 'plein', k: 0.62, dy: 0.15, a: 0.34 }, imm: '#fff', moteur: '#0a2f87', ailette: '#0a2f87',
      p(d) {
        d.fond(W); queue(d, '#0a2f87', 0.9, 0.82); d.derive('#0a2f87');
        const C = ['#2f7fd6', '#6db3ee', '#1a54b5'];
        for (let i = -1; i < 5; i++) for (let j = 1; j < 8; j++) { const u = i / 4 + (j % 2) / 8, v = j / 7.4; d.haut(C[(i * 5 + j * 3 + 10) % 3], [[u, v - 0.05], [u + 0.11, v], [u, v + 0.05], [u - 0.11, v]]); }
        d.emb(d.logo(0, 1, W), 0.5, 0.62, 0.13);
      },
    },
    AMX: simple('#0b2343', [0, 0.23, W, 0.4], { l: [0.25, 1], c: '#0b2343', pos: 'plein', k: 0.36, dy: 0.42, a: 0.4 }, { queue: ['#0b2343', 0.88, 0.8, 0.01], imm: '#fff' }),
    AVA: {
      t: { l: [0, 0.78], c: '#d8202a', pos: 'plein', k: 0.62, dy: 0.15, a: 0.4 }, imm: '#fff', moteur: '#d8202a', ailette: '#d8202a',
      p(d) {
        d.fond(W);
        d.fus('#d8202a', [[0.62, -2], [0.72, -0.7], [0.82, 0.2], [0.87, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive(['#d8202a', '#f0562b', [0.2, 0], [0.8, 1]]); d.emb(d.logo(0.78, 1, W), 0.52, 0.5, 0.36);
      },
    },
    LAN: {
      t: { l: [0.19, 1], pos: 'plein', k: 0.4, dy: 0.36, a: 0.36, c: '#1b0088' }, imm: '#fff', moteur: W, logo: 'LA',
      p(d) { d.fond(W); queue(d, '#1b0088', 0.85, 0.78, 0.01); d.derive('#1b0088'); d.haut('#ed1650', [[-0.5, 0.35], [0.5, 0.55], [1.4, 0.95], [1.4, 0.75], [0.5, 0.4], [-0.5, 0.1]]); d.haut(W, [[-0.5, 0.44], [0.5, 0.63], [1.4, 1.03], [1.4, 0.97], [0.5, 0.57], [-0.5, 0.37]]); d.haut('#7b68c8', [[-0.5, 0.0], [0.5, 0.28], [1.4, 0.64], [1.4, 0.52], [0.5, 0.18], [-0.5, -0.14]]); },
    },
    AZU: simple('#12306b', [0.72, 1, undefined, 0.5], { l: [0, 0.64], c: '#12306b', pos: 'plein', k: 0.62, dy: 0.1, a: 0.36 }, { queue: ['#12306b', 0.9, 0.83], moteur: '#12306b' }),
    ARG: simple('#3f8fd2', [0.7, 1, W, 0.2, 0.5, 0.5], { mot: 'Aerolíneas Argentinas', c: '#3f8fd2', ital: 1 }, { base: '#d9dee3', queue: ['#3f8fd2', 0.9, 0.83] }),

    // --- Asie et Océanie ---
    SIA: {
      t: { mot: 'SINGAPORE AIRLINES', c: '#101f49', k: 0.85, gras: 600, esp: 0.03, a: 0.5 }, imm: '#101f49',
      p(d) { // bande marine à la hauteur des hublots, filet orange, puis bande dorée ; elles partent derrière la première porte
        const { G } = d, k = G.R / 2.95, h = (y) => (y >= 0 ? y / G.H : -y / G.B), f = (G.avant + 0.25) / G.L, ligne = (c, y1, y0, p = 0) => d.fus(c, [[f + p, h(y1)], [LOIN, h(y1)], [LOIN, h(y0)], [f + p + 0.006, h(y0)]]);
        d.fond(W); ligne('#101f49', G.yh + 0.36 * k, G.yh - 0.36 * k); ligne('#ef7d00', G.yh - 0.42 * k, G.yh - 0.52 * k, 0.006); ligne('#b98d2c', G.yh - 0.6 * k, G.yh - 1.78 * k, 0.008);
        d.derive('#101f49'); lisere(d, '#ef9a1a', 1, -0.05); d.haut(W, [[-1, -1], [2, -1], [2, 0.02], [-1, 0.02]]); d.emb(d.logo(0.74, 1, '#d9ad3c'), 0.48, 0.38, 0.66, 'g');
      },
    },
    CPA: {
      t: { l: [0.14, 1], c: '#23514b', pos: 'plein', k: 0.34, dy: 0.45, a: 0.42 }, imm: '#23514b',
      p(d) { d.fond(W); d.derive('#006564'); queue(d, '#006564', 0.93, 0.88); d.haut(W, [[-0.3, 0.05], [0.3, 0.36], [0.75, 0.62], [1.5, 0.75], [0.9, 0.72], [0.55, 0.62], [0.1, 0.5], [-0.3, 0.3]], 0.1); d.haut('#8fa39d', [[-0.4, 0.5], [0.4, 0.66], [1.5, 0.8], [1.5, 1.2], [-0.4, 1.2]], 0.1); },
    },
    QFA: simple('#e40000', null, { l: [0.19, 1], c: '#2b2b2b', k: 1 }, { plus(d) { d.emb(kangourou(W), 0.52, 0.5, 0.42, 'g'); }, queue: ['#e40000', 0.86, 0.79, 0.01], imm: '#fff', moteur: W }),
    ANZ: simple('#17181a', [0.84, 1, W, 0.5], { l: [0, 0.82], c: '#17181a' }, { queue: ['#17181a', 0.86, 0.78, 0.01], imm: '#fff' }),
    ANA: {
      t: { l: [0, 0.68], c: '#13448f', k: 1 }, logo: 'NH', imm: '#13448f',
      p(d) {
        d.fond(W); d.derive('#13448f'); d.fus('#c9ced4', [[-0.1, -0.5], [LOIN, -0.5], [LOIN, -2], [-0.1, -2]]);
        d.fus('#13448f', [[-0.1, -0.2], [0.7, -0.2], [0.82, 0.3], [0.88, 1.6], [LOIN, 1.6], [LOIN, -0.3], [0.84, -0.4], [0.7, -0.42], [-0.1, -0.42]], 0.08);
        d.fus('#2aa7dd', [[-0.1, -0.12], [0.68, -0.12], [0.8, 0.35], [0.85, 1.6], [0.875, 1.6], [0.815, 0.28], [0.7, -0.2], [-0.1, -0.2]], 0.08);
        d.emb(d.logo(0, 0.68, W), 0.52, 0.5, 0.26);
      },
    },
    JAL: simple(W, [0, 1, '#d7000f', 0.62], { mot: 'JAPAN AIRLINES', c: '#17181a', pos: 'plein', k: 0.34, dy: 0.45, a: 0.42, esp: 0.03 }, { imm: '#17181a' }),
    KAL: {
      t: { l: [0.2, 1], c: '#0a2f87', k: 0.95 }, imm: '#0a2f87', moteur: '#c9ced4', ailette: '#86c8ea',
      p(d) {
        d.fond('#86c8ea'); d.ventre('#c9ced4', -0.3, [W, 0.05]);
        if (d.zone !== 'derive') return;
        const { x, G } = d, [s, y] = G.F([0.52, 0.5]), r = (G.yt - G.yb) * 0.22, k = d.cote === 'g' ? 1 : -1; // le cercle rouge et bleu
        d.rond(W, [s, y], r * 1.1);
        x.fillStyle = '#d7192d'; x.beginPath(); x.arc(s, y, r, 0, Math.PI); x.fill();
        x.fillStyle = '#123a8f'; x.beginPath(); x.arc(s, y, r, Math.PI, 2 * Math.PI); x.fill();
        d.rond('#d7192d', [s + k * r * 0.5, y], r * 0.5); d.rond('#123a8f', [s - k * r * 0.5, y], r * 0.5);
        x.strokeStyle = W; x.lineWidth = r * 0.14; x.beginPath(); x.arc(s - k * r * 0.5, y, r * 0.5, 0, Math.PI); x.stroke(); x.beginPath(); x.arc(s + k * r * 0.5, y, r * 0.5, Math.PI, 2 * Math.PI); x.stroke();
      },
    },
    AAR: simple('#f1f1ee', [0.82, 1, '#e2231a', 0.5], { l: [0, 0.82], c: '#5d6167', k: 0.9 }, { ventre: ['#a8a59c', -0.45], plus(d) { for (const [i, c] of ['#e2231a', '#f2a900', '#3f8fd2', '#1b3f8b'].entries()) d.para(c, 0.62 + i * 0.16, 0.78 + i * 0.16, -0.1); } }),
    CCA: {
      t: { mot: 'AIR CHINA', k: 0.8, c: '#17181a', gras: 800, ital: 1 }, imm: '#17181a',
      p(d) { d.fond(W); d.ventre('#c9ced4', -0.36, ['#14307a', 0.12]); d.emb(d.logo(0, 0.34, '#e2001a'), 0.52, 0.5, 0.58); },
    },
    CES: simple(W, [0, 0.25, undefined, 0.42], { mot: 'CHINA EASTERN', c: '#d7000f', gras: 700, k: 0.75 }, { queue: ['#14307a', 1.02, 0.98] }),
    CSN: simple('#0a7abf', [0.11, 0.29, '#e2001a', 0.42], { l: [0.34, 1], c: '#0a4f93', k: 1 }, { ventre: ['#0a7abf', -0.4, ['#8fd0ee', 0.1]], queue: ['#0a7abf', 0.9, 0.84] }),
    CAL: simple('#c8a2d6', [0, 0.2, '#e0447c', 0.5], { l: [0.22, 1], c: '#1b2a6b' }, { ventre: ['#a98fd0', -0.5, ['#1b2a6b', 0.05]], queue: ['#c8a2d6', 0.93, 0.87] }),
    EVA: simple('#0a8a4c', [0.71, 1, W, 0.4], { l: [0, 0.7], c: '#0a8a4c', k: 1 }, { queue: ['#0a8a4c', 0.9, 0.8, 0.015], imm: '#0a8a4c', ailette: '#0a8a4c' }),
    THA: {
      t: { l: [0, 1], k: 1 }, imm: W, moteur: W,
      p(d) { // grandes vagues violette, magenta, or et blanche, du dessus du fuselage vers le bas de la queue
        const v = (c, pts) => d.fus(c, [[pts[0][0], LOIN], ...pts, [pts.at(-1)[0] + 0.02, -LOIN], [LOIN, -LOIN], [LOIN, LOIN]], 0.08), or = [[0.644, 1], [0.712, 0.55], [0.787, 0.05], [0.849, -0.45], [0.89, -0.95]];
        d.fond(W); v('#43197a', [[0.596, 1], [0.65, 0.7], [0.712, 0], [0.75, -0.5], [0.79, -1]]);
        v('#b01a6a', or.map(([f, h]) => [f - 0.014, h])); v('#c2a14d', or); v(W, [[0.719, 1], [0.774, 0.75], [0.822, 0.25], [0.863, -0.25], [0.9, -0.85]]); v('#43197a', [[0.767, 1], [0.815, 0.8], [0.856, 0.25], [0.89, -0.3], [0.925, -0.9]]);
        d.derive('#43197a'); d.emb(d.logo(0, 0.31), 0.54, 0.44, 0.5);
      },
    },
    MAS: simple('#12306b', [0.76, 1, W, 0.4], { l: [0, 0.75], c: '#12306b', k: 1 }, { ventre: [W, -0.36, ['#d7000f', 0.07], ['#12306b', 0.07]], queue: ['#12306b', 0.94, 0.88] }),
    GIA: simple('#0a6f8f', [0.8, 1, W, 0.5], { l: [0, 0.8], c: '#12406b' }, { queue: ['#0a6f8f', 0.92, 0.85] }),
    AIC: {
      t: { l: [0, 0.9], c: '#d8202a', pos: 'plein', k: 0.48, a: 0.42, dy: 0.2 }, moteur: '#8e1128', imm: '#8e1128',
      p(d) { d.fond(W); d.fus('#d8202a', [[-0.1, -2], [-0.1, -0.68], [0.5, -0.72], [0.85, -0.5], [LOIN, 0], [LOIN, -2]], 0.1); d.derive('#8e1128'); for (const [i, c] of ['#d8202a', '#f2a900', '#d8202a', '#5b1f6b', '#f2a900'].entries()) d.haut(c, [[-0.4 + i * 0.28, -0.3], [-0.2 + i * 0.28, -0.3], [0.5 + i * 0.28, 1.3], [0.3 + i * 0.28, 1.3]]); },
    },

    // --- Fret ---
    FDX: {
      cargo: true, t: null, moteur: W, surMoteur: ['FedEx', '#4d148c', FEDEX], imm: '#fff', stab: '#c6cbd1', ailette: W,
      p(d) { // sur le MD-11, le nom est sur le réacteur de queue et non sur la dérive
        const f = Math.abs(d.G.L - 58.5) < 0.2 ? 0.83 : pied(d).a; d.fond(W); d.fus('#4d148c', [[f, LOIN], [f, 1], [f - 0.03, 0.45], [f - 0.09, -0.35], [f - 0.18, -1], [f - 0.18, -LOIN], [LOIN, -LOIN], [LOIN, LOIN]]); d.derive('#4d148c');
        const nom = () => duo('Fed', W, 'Ex', '#ff6200', FEDEX), central = Math.abs(d.G.L - 58.5) < 0.2, { G } = d;
        if (d.zone === 'fuselage') { // grand nom, puis « Express » en gris dessous, à droite
          const im = duo('Fed', '#4d148c', 'Ex', '#ff6200', FEDEX), e = mot('Express', '#7b7f86', { gras: 400, police: FEDEX.police }), h = (G.H - G.B) * 0.5, w = (h * im.width) / im.height, s = 0.295 * G.L, y = G.B + (G.H - G.B) * 0.57, he = h * 0.4, we = (he * e.width) / e.height, fin = d.cote === 'd' ? 0 : w - we;
          d.pose(im, s + w / 2, y, w, h); d.pose(e, s + (d.cote === 'd' ? we / 2 : fin + we / 2), y - h * 0.62, we, he);
        }
        if (d.zone === 'derive') { if (central) { const im = nom(); d.pose(im, 53, 4.75, 4.4, (4.4 * im.height) / im.width); } else d.emb(nom(), 0.5, 0.45, 0.2); }
      },
    },
    UPS: {
      cargo: true, logo: '', t: { mot: 'Worldwide Services', c: '#4a2c1a', k: 0.8, gras: 600 }, moteur: W, imm: '#fff', stab: W,
      p(d) {
        d.fond(W); d.fus('#4a2c1a', [[-0.1, -0.5], [0.06, -0.4], [0.62, -0.36], [0.78, 0.1], [0.86, 1.6], [LOIN, 1.6], [LOIN, -2], [-0.1, -2]], 0.08); d.fus('#ffb500', [[-0.1, -0.42], [0.06, -0.32], [0.61, -0.28], [0.77, 0.16], [0.845, 1.6], [0.86, 1.6], [0.78, 0.1], [0.62, -0.36], [0.06, -0.4], [-0.1, -0.5]], 0.08);
        d.derive('#4a2c1a');
        d.haut('#ffb500', [[0.32, 0.7], [0.52, 0.75], [0.74, 0.7], [0.73, 0.48], [0.66, 0.37], [0.52, 0.28], [0.38, 0.37], [0.31, 0.48]], 0.06); d.emb(mot('ups', '#4a2c1a', { gras: 800 }), 0.52, 0.48, 0.15);
      },
    },
    BCS: {
      cargo: true, logo: '', t: { mot: 'DHL', c: '#d40511', gras: 900, ital: 1, pos: 'plein', k: 0.62, de: 0.13, a: 0.36, dy: 0.2 }, base: '#ffcc00', moteur: '#ffcc00', imm: '#d40511', ailette: '#ffcc00',
      p(d) { d.fond('#ffcc00'); d.fus('#d40511', [[-0.1, -0.5], [LOIN, -0.5], [LOIN, -2], [-0.1, -2]]); d.emb(mot('DHL', '#d40511', { gras: 900, ital: 1 }), 0.52, 0.45, 0.26); },
    },
    CLX: {
      cargo: true, t: { l: [0.38, 1], c: '#17181a', pos: 'plein', k: 0.5, de: 0.28, a: 0.56, dy: 0.2 }, imm: '#fff', moteur: W,
      p(d) { d.fond(W); d.fus('#d8202a', [[0.6, -2], [0.72, -0.6], [0.8, 0.5], [0.84, 1.6], [LOIN, 1.6], [LOIN, -2]], 0.1); d.derive('#d8202a'); d.emb(d.logo(0, 0.355, W), 0.5, 0.5, 0.5); },
    },
    BOX: simple('#14307a', null, { mot: 'AEROLOGIC', c: '#14307a', k: 0.8 }, { cargo: true, ventre: ['#14307a', -0.5], plus(d) { d.haut('#8fd0ee', [[-0.5, 0.2], [0.5, 0.5], [1.5, 0.6], [1.5, 0.8], [0.4, 0.66], [-0.5, 0.4]], 0.1); } }),
    ABR: simple('#1b3f94', null, { mot: 'ASL Airlines', c: '#1b3f94', k: 0.8 }, { cargo: true, queue: ['#1b3f94', 0.93, 0.87], plus(d) { d.emb(mot('ASL', W, { gras: 900, ital: 1 }), 0.5, 0.5, 0.22); } }),
    NPT: simple('#14307a', null, { mot: 'WEST ATLANTIC', c: '#14307a', k: 0.7 }, { cargo: true }),
    BBD: simple('#14307a', null, { mot: 'BLUEBIRD', c: '#14307a', k: 0.7 }, { cargo: true }),

    // --- Aviation d'affaires ---
    VJT: { t: null, imm: '#333', base: '#c9ced4', moteur: '#c9ced4', p(d) { d.fond('#cfd3d8'); d.fus('#d8202a', [[-0.1, 0.02], [LOIN, 0.02], [LOIN, 0.12], [-0.1, 0.12]]); d.haut('#d8202a', [[-0.5, 0.35], [1.5, 0.35], [1.5, 0.62], [-0.5, 0.62]]); } },
    NJE: { t: null, imm: '#123a6b', p(d) { d.fond(W); d.ventre('#123a6b', -0.5, ['#b48a3c', 0.06]); } },
    // --- Autres grandes compagnies ---
    SWA: {
      t: { l: [0, 0.84], c: W, pos: 'plein', k: 0.62, dy: 0.15, a: 0.4 }, base: '#2b47b0', imm: W, moteur: '#2b47b0', ailette: '#d5152e',
      p(d) {
        d.fond('#2b47b0');
        vague(d, '#c9ced4', 0.66); vague(d, '#f9b612', 0.67); vague(d, '#d5152e', 0.73); vague(d, '#2b47b0', 0.82);
        d.derive('#f9b612'); d.haut('#d5152e', [[0.22, -0.3], [0.62, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.haut('#2b47b0', [[0.72, -0.3], [1.02, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.haut('#c9ced4', [[-0.6, -0.3], [-0.05, -0.3], [0.36, 1.3], [-0.6, 1.3]]);
      },
    },
    FFT: {
      t: { l: [0, 1], c: '#006643', pos: 'plein', k: 0.62, dy: 0.15, de: 0.3, a: 0.72 }, imm: '#006643', moteur: W, ailette: '#006643',
      p(d) { d.fond(W); d.derive(['#4f8f6f', '#a9c6b4', [0.2, 0], [0.8, 1]]); vague(d, '#4f8f6f', 0.72); d.haut('#006643', [[0.82, -0.3], [0.9, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.ventre('#dfe5e2', -0.6); },
    },
    AAY: {
      t: { l: [0, 1], pos: 'plein', k: 0.62, dy: 0.15, a: 0.38 }, imm: W, moteur: '#1c4fa0', ailette: '#f59a22',
      p(d) {
        d.fond(W); vague(d, '#f7b538', 0.38); vague(d, '#2d7dc8', 0.41); vague(d, '#1c4fa0', 0.56);
        d.derive('#1c4fa0'); d.haut(['#f59a22', '#fbd24b', [0.4, 1], [0.6, 0.2]], [[-0.5, 0.36], [0.2, 0.3], [0.9, 0.44], [1.5, 0.7], [1.5, 1.4], [-0.5, 1.4]], 0.1);
      },
    },
    GLO: { t: { l: [0, 1], c: '#f36f21', pos: 'plein', k: 0.72, dy: 0.08, de: 0.14, a: 0.4 }, imm: '#5b6168', moteur: W, ailette: '#f36f21', p(d) { d.fond(W); d.ventre('#cfd4d9', -0.45); d.derive('#f36f21'); d.haut('#cfd4d9', [[0.7, -0.3], [0.95, 1.3], [1.5, 1.3], [1.5, -0.3]]); } },
    IGO: {
      t: { l: [0, 1], c: '#1b1c8c', pos: 'plein', k: 0.6, dy: 0.18, a: 0.36 }, imm: W, moteur: '#1b1c8c', ailette: '#1b1c8c',
      p(d) {
        d.fond(W); d.fus('#1b1c8c', [[-0.1, -2], [-0.1, -0.72], [0.35, -0.6], [0.6, -0.3], [0.78, 0.25], [0.86, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1);
        d.derive('#1b1c8c'); for (const [u, v] of [[0.2, 0.3], [0.35, 0.42], [0.5, 0.54], [0.65, 0.66], [0.8, 0.78], [0.5, 0.3], [0.65, 0.42], [0.35, 0.66], [0.5, 0.78]]) d.emb(mot('●', '#e9edf5'), u, v, 0.06);
      },
    },
    MXY: {
      t: { l: [0, 1], c: W, pos: 'plein', k: 0.6, dy: 0.15, a: 0.4 }, base: '#2f86dc', imm: W, moteur: '#16377c', ailette: '#16377c',
      p(d) { d.fond(['#3f9bea', '#1f6cc4', [0, 1], [0, 0]]); vague(d, '#16377c', 0.78); d.derive('#16377c'); d.haut(W, [[0.02, 0.42], [0.22, 0.5], [0.44, 0.3], [1.05, 0.86], [1.16, 0.74], [0.46, 0.08]]); },
    },
    ASA: {
      t: { l: [0, 1], c: '#01426a', pos: 'plein', k: 0.78, dy: 0.1, a: 0.42 }, imm: W, moteur: '#01426a', ailette: '#01426a',
      p(d) { d.fond(W); vague(d, '#b7d432', 0.7); vague(d, '#4ba3d9', 0.715); vague(d, '#0b6aa6', 0.745); vague(d, '#01426a', 0.78); d.derive('#01426a'); 
        if (d.zone === 'derive') { // visage dans son capuchon de fourrure, tourné vers l'avant
          const { x, G } = d, [s, y] = G.F([0.52, 0.47]), r = (G.yt - G.yb) * 0.31, P = (a, b) => [s + a * r, y + b * r], arc = (a, b, q, a0, a1, e, c) => { x.strokeStyle = c; x.lineWidth = e * r; x.beginPath(); x.arc(...P(a, b), q * r, a0, a1); x.stroke(); };
          x.lineCap = 'round'; d.rond('#e6edf2', [s, y], r); // fourrure
          for (let i = 0; i < 22; i++) { const a = i * 0.2856; x.strokeStyle = '#01426a'; x.lineWidth = 0.05 * r; x.beginPath(); x.moveTo(...P(0.8 * Math.cos(a), 0.8 * Math.sin(a))); x.lineTo(...P(1.02 * Math.cos(a + 0.12), 1.02 * Math.sin(a + 0.12))); x.stroke(); }
          d.rond('#01426a', P(-0.04, 0), 0.74 * r); d.rond('#e6edf2', P(-0.08, -0.1), 0.58 * r);
          d.forme('#01426a', [[-0.68, 0.08], [-0.5, 0.42], [-0.08, 0.56], [0.36, 0.4], [0.54, 0.04], [0.3, 0.22], [-0.1, 0.26], [-0.45, 0.2]].map(([a, b]) => P(a, b)), (p) => p, 0.12); // cheveux
          arc(-0.36, -0.12, 0.13, 0.5, 2.6, 0.07, '#01426a'); arc(0.12, -0.12, 0.14, 0.5, 2.6, 0.07, '#01426a'); // yeux plissés
          arc(-0.16, -0.2, 0.1, 3.6, 5.6, 0.05, '#01426a'); arc(-0.12, -0.22, 0.27, 3.7, 5.9, 0.07, '#01426a'); // nez, sourire
        } },
    },
    TKJ: { t: { l: [0, 1], c: '#1f5fd0', pos: 'plein', k: 0.62, dy: 0.12, a: 0.36 }, imm: '#1f5fd0', moteur: '#39b6ee', ailette: '#39b6ee', p(d) { d.fond(W); d.derive(['#1f5fd0', '#49c4f5', [0.1, 0], [0.7, 0.9]]); vague(d, '#39b6ee', 0.8); d.emb(d.logo(0, 0.3, W), 0.5, 0.5, 0.42); } },
    CEB: {
      t: { l: [0, 1], c: '#1d6fb8', pos: 'plein', k: 0.62, dy: 0.15, a: 0.44 }, imm: '#1d6fb8', moteur: W, ailette: '#ffcb05',
      p(d) { d.fond(W); d.fus('#4fb3e8', [[-0.1, -2], [-0.1, -0.5], [0.3, -0.45], [0.62, 0.05], [0.72, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.fus('#ffcb05', [[0.2, -2], [0.42, -0.7], [0.68, 0.0], [0.76, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.derive('#ffcb05'); d.haut('#f58220', [[0.75, -0.3], [0.95, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.haut(W, [[-0.2, 0.28], [0.75, 0.62], [0.7, 0.52], [1.0, 0.4], [0.5, 0.36]], 0.1); },
    },
    AXM: {
      t: { mot: 'AirAsia', c: W, ital: 1, gras: 700, police: 'Georgia, "Times New Roman", serif', pos: 'plein', k: 0.74, dy: 0.1, a: 0.42 }, base: '#e3000f', imm: W, moteur: '#e3000f', ailette: '#e3000f',
      p(d) { d.fond('#e3000f'); d.ventre(W, -0.55); d.derive('#e3000f'); d.emb(mot('AirAsia', W, { gras: 700, ital: 1, police: 'Georgia, "Times New Roman", serif' }), 0.52, 0.45, 0.16, 'lu'); },
    },
    VOI: {
      t: { l: [0.3, 1], c: '#1a1a1a', pos: 'plein', k: 0.62, dy: 0.15, a: 0.42 }, imm: W, moteur: '#a1268f', ailette: '#1a1a1a',
      p(d) {
        d.fond(W); queue(d, '#1a1a1a', 0.92, 0.86); d.derive('#1a1a1a');
        const C = ['#a1268f', '#8dc63f', '#4fb3e8', '#f2f2f2', '#6a3d9a', '#c4d600'];
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.abs(i) + Math.abs(j) < 4 && (i * 7 + j * 5 + 30) % 4) { const u = 0.52 + i * 0.15, v = 0.52 + j * 0.095, c = C[(i * 3 + j * 4 + 28) % 6]; d.haut(c, [[u - 0.065, v - 0.042], [u + 0.065, v - 0.042], [u + 0.065, v + 0.042], [u - 0.065, v + 0.042]]); }
      },
    },
    FDB: {
      t: { l: [0, 1], pos: 'plein', k: 0.66, dy: 0.2, a: 0.42 }, imm: '#1b5faa', moteur: W, ailette: '#f58220',
      p(d) { d.fond(W); d.derive('#e8eef4'); for (const [c, a, b] of [['#1b5faa', -0.3, 0.12], ['#4fa8dc', 0.2, 0.46], ['#f58220', 0.54, 0.68], ['#1b5faa', 0.78, 1.5]]) d.haut(c, [[a, -0.3], [a + 0.1, 0.3], [a + 0.34, 0.75], [a + 0.4, 1.4], [b + 0.4, 1.4], [b + 0.34, 0.75], [b + 0.1, 0.3], [b, -0.3]], 0.1); vague(d, '#4fa8dc', 0.84); },
    },
    VIV: {
      t: { l: [0, 1], c: '#00a94f', pos: 'plein', k: 0.66, dy: 0.12, a: 0.36 }, imm: '#5b6168', moteur: '#00a94f', ailette: '#00a94f',
      p(d) { d.fond(W); d.derive(W); d.ventre('#dfe4e8', -0.62); d.haut('#00a94f', [[-0.5, -0.1], [1.5, 0.14], [1.5, 0.4], [-0.5, 0.2]], 0.1); d.haut('#d8202a', [[0.4, 1.4], [0.5, 0.82], [0.9, 0.6], [1.5, 0.58], [1.5, 1.4]], 0.1); },
    },
    HVN: {
      t: { mot: 'Vietnam Airlines', c: '#e5c36a', gras: 600, pos: 'plein', k: 0.36, dy: 0.42, a: 0.42 }, base: '#17697f', imm: W, moteur: '#17697f', ailette: '#17697f',
      p(d) {
        d.fond('#17697f'); d.ventre('#e9ecee', -0.5, ['#d9b65a', 0.08]); d.derive('#17697f');
        // Lotus doré : pétales en éventail
        for (const a of [-0.62, -0.36, -0.12, 0.12, 0.36, 0.62]) { const u = 0.5 + Math.sin(a) * 0.62, v = 0.22 + Math.cos(a) * 0.52; d.haut('#e0ba5c', [[0.5, 0.2], [(0.5 + u) / 2 - 0.085, (0.22 + v) / 2 + 0.03], [u, v], [(0.5 + u) / 2 + 0.085, (0.22 + v) / 2 - 0.02]], true); }
      },
    },
    CHH: {
      t: { l: [0, 1], c: '#c8102e', pos: 'plein', k: 0.44, dy: 0.32, a: 0.42 }, imm: W, moteur: W, ailette: '#c8102e',
      p(d) { d.fond(W); vague(d, '#f9b612', 0.62); vague(d, '#d8202a', 0.68); d.derive('#d8202a'); d.haut('#f9b612', [[-0.5, 0.1], [0.3, 0.3], [0.8, 0.62], [1.5, 0.8], [1.5, 0.6], [0.85, 0.42], [0.35, 0.16], [-0.5, -0.05]], 0.1); d.emb(d.logo(0, 0.27, '#f9d35b'), 0.5, 0.72, 0.28); },
    },
    VJC: { t: { l: [0, 1], c: '#e31e24', pos: 'plein', k: 0.5, dy: 0.25, a: 0.44 }, imm: W, moteur: '#e31e24', ailette: '#e31e24', p(d) { d.fond(W); vague(d, '#e31e24', 0.4); d.derive('#e31e24'); d.haut('#ffd400', [[0.72, -0.3], [0.9, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.emb(d.logo(0, 1, '#ffd400'), 0.46, 0.48, 0.13, 'lu', -0.95); } },
    CMP: {
      t: { l: [0, 0.79], c: '#0b4ea2', pos: 'plein', k: 0.4, dy: 0.36, a: 0.38 }, imm: '#0b4ea2', moteur: '#d9dde1', ailette: '#0b4ea2',
      p(d) { d.fond(W); d.ventre('#c5cbd1', -0.45, ['#b98a3c', 0.05]); d.derive('#0b3f8c'); queue(d, '#0b3f8c', 0.93, 0.87); d.emb(d.logo(0.805, 1, '#dfe8f5'), 0.55, 0.45, 0.62); },
    },
    TGW: {
      t: null, imm: '#3a3a3a', moteur: W, ailette: W,
      p(d) { // avant jaune en pointe, quelques traits blancs, et grand « scoot » blanc bordé de gris le long de la dérive
        const { a } = pied(d), J = '#fcb913'; d.fond('#eef3f6');
        d.fus(J, [[-0.1, LOIN], [0.6, LOIN], [0.58, 0.97], [0.44, 0.93], [0.37, 0.7], [0.32, 0.2], [0.27, -0.35], [0.2, -0.8], [0.13, -1.05], [0.1, -LOIN], [-0.1, -LOIN]], 0.06);
        for (const [f, h] of [[0.2, 0.78], [0.25, 0.86]]) d.fus('#eef3f6', [[f, h - 0.32], [f + 0.05, h - 0.02], [f + 0.13, h + 0.1], [f + 0.13, h + 0.07], [f + 0.055, h - 0.08]], 0.08);
        d.fus(J, [[a - 0.015, LOIN], [a - 0.02, 1], [a - 0.035, -1], [a - 0.035, -LOIN], [0.95, -LOIN], [0.95, LOIN]]); d.derive(J);
        if (d.fus.length) titre(d, mot('flyscoot.com', W, { gras: 800, police: '"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif' }), { pos: 'bas', k: 0.8, de: 0.075, a: 0.3 }); // pas de nom blanc quand une livrée spéciale ne reprend que la dérive (fuselage remplacé par une fonction vide)
        if (d.zone === 'derive') {
          const o = { gras: 800, police: '"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif' }, clair = mot('scoot', W, o), sombre = mot('scoot', '#4b4f55', o), im = toile(clair.width + 20, clair.height + 20), x = im.getContext('2d');
          for (let i = 0; i < 16; i++) x.drawImage(sombre, 10 + 8 * Math.cos(i * 0.3927), 10 + 8 * Math.sin(i * 0.3927)); x.drawImage(clair, 10, 10);
          const [s, y] = d.G.F([0.47, 0.42]), w = (d.G.yt - d.G.yb) * 1.02; d.pose(im, s, y, w, (w * im.height) / im.width, 'lu', -0.95);
        }
      },
    },
    LNI: { t: { l: [0, 1], c: '#e31e24', pos: 'plein', k: 0.62, dy: 0.15, de: 0.12, a: 0.46 }, imm: '#e31e24', moteur: '#e31e24', ailette: '#e31e24', p(d) { d.fond(W); d.ventre('#e31e24', -0.72); d.derive(W); d.emb(d.logo(0.44, 0.67, '#e31e24'), 0.54, 0.52, 0.62); } },
    KAC: { t: { mot: 'KUWAIT', c: '#0a2a5e', gras: 700, pos: 'plein', k: 0.54, dy: 0.2, a: 0.34 }, imm: W, moteur: W, ailette: '#0a2a5e', p(d) { d.fond(W); vague(d, '#4fa8dc', 0.68); vague(d, '#0a4ea2', 0.71); vague(d, '#0a2a5e', 0.78); d.derive('#0a2a5e'); d.haut('#4fa8dc', [[-0.4, 0.1], [0.5, 0.5], [1.4, 0.95], [1.4, 0.75], [0.6, 0.32], [-0.4, -0.1]], 0.1); d.emb(d.logo(0, 0.3, W), 0.5, 0.68, 0.22); } },
    HAL: {
      t: { l: [0.3, 1], c: '#413691', pos: 'plein', k: 0.62, dy: 0.15, a: 0.42 }, imm: W, moteur: W, ailette: '#413691',
      p(d) { d.fond(W); vague(d, '#e3217f', 0.7); vague(d, '#c01f86', 0.725); vague(d, '#413691', 0.76); d.derive('#413691'); d.haut('#e3217f', [[-0.5, -0.2], [0.3, -0.1], [0.7, 0.14], [1.5, 0.3], [1.5, -0.3], [-0.5, -0.4]], 0.1); d.emb(d.logo(0, 0.27, '#f3d9ea'), 0.52, 0.58, 0.46); },
    },
    VOZ: {
      t: { mot: 'Virgin Australia', c: '#5b4a66', gras: 500, pos: 'plein', k: 0.4, dy: 0.36, a: 0.42 }, imm: '#5b6168', moteur: W, ailette: '#e10a0a',
      p(d) { d.fond(W); d.derive(W); d.emb(d.logo(0, 0.36, '#e10a0a'), 0.5, 0.48, 0.62, 'lu', -0.75); queue(d, '#e10a0a', 0.965, 0.95); },
    },
    JST: { t: { l: [0, 1], pos: 'plein', k: 0.5, dy: 0.25, a: 0.4 }, base: '#c3c8cd', imm: '#1a1a1a', moteur: '#c3c8cd', ailette: '#1a1a1a', p(d) { d.fond('#c6cbd0'); d.derive('#1a1a1a'); d.haut('#c6cbd0', [[0.7, -0.3], [1.05, 1.3], [1.5, 1.3], [1.5, -0.3]]); d.emb(d.logo(0, 0.4, W), 0.42, 0.62, 0.22, 'lu', -0.4); d.emb(d.logo(0.79, 1, '#ff5115'), 0.62, 0.3, 0.3); } },
    JJA: { t: { l: [0, 1], c: '#ff5000', pos: 'plein', k: 0.56, dy: 0.18, a: 0.42 }, imm: '#ff5000', moteur: W, ailette: '#ff5000', p(d) { d.fond(W); d.fus('#ff5000', [[0.06, -0.5], [0.4, -0.52], [0.75, -0.3], [0.88, 0.2], [0.9, 1.5], [LOIN, 1.5], [LOIN, -0.2], [0.8, -0.5], [0.4, -0.66], [0.06, -0.6]], 0.1); d.derive('#ff5000'); d.emb(d.logo(0, 1, W), 0.5, 0.42, 0.12, 'lu'); } },
    PAL: {
      t: { mot: 'Philippines', c: '#14307a', gras: 700, ital: 1, pos: 'plein', k: 0.44, dy: 0.32, a: 0.36 }, imm: '#14307a', moteur: W, ailette: W,
      p(d) { d.fond(W); d.derive('#14307a'); d.haut('#d8202a', [[0.28, -0.3], [0.62, 0.34], [1.5, 0.6], [1.5, -0.3]]); d.haut('#14307a', [[-0.5, -0.3], [0.28, -0.3], [1.5, 1.2], [1.5, 1.4], [-0.5, 1.4]]); d.disque('#f9c80e', [0.5, 0.36], 0.11); for (let i = 0; i < 8; i++) { const a = i * 0.785; d.haut('#f9c80e', [[0.5 + Math.cos(a) * 0.36, 0.36 + Math.sin(a) * 0.23], [0.5 + Math.cos(a + 0.22) * 0.18, 0.36 + Math.sin(a + 0.22) * 0.115], [0.5 + Math.cos(a - 0.22) * 0.18, 0.36 + Math.sin(a - 0.22) * 0.115]]); } },
    },
    CQH: { t: { l: [0, 1], c: '#00843d', pos: 'plein', k: 0.5, dy: 0.25, a: 0.4 }, imm: W, moteur: W, ailette: '#00843d', p(d) { d.fond(W); vague(d, '#7ac143', 0.66); vague(d, '#00843d', 0.69); d.derive('#00843d'); d.emb(d.logo(0, 0.3, W), 0.52, 0.5, 0.46); } },
    CSZ: simple('#c8102e', [0.83, 1, '#f5d9a8', 0.5], { l: [0, 0.82], c: '#1a1a1a', pos: 'plein', k: 0.36, dy: 0.42, a: 0.4 }, { ventre: ['#c9a35a', -0.5, ['#c8102e', 0.06]], queue: ['#c8102e', 0.93, 0.87], ailette: '#c8102e' }),
    CSC: simple('#e2231a', [0, 0.29, W, 0.5], { l: [0.33, 1], c: '#1a1a1a', pos: 'plein', k: 0.42, dy: 0.36, a: 0.36 }, { ventre: ['#d5d9dd', -0.42, ['#e2231a', 0.16]], queue: ['#e2231a', 0.91, 0.84], imm: W, ailette: '#e2231a' }),
    ABY: { t: { l: [0, 1], c: '#e31b23', pos: 'plein', k: 0.48, dy: 0.28, de: 0.16, a: 0.46 }, imm: '#5b6168', moteur: W, ailette: '#e31b23', p(d) { d.fond(W); d.derive(W); d.haut('#e31b23', [[-0.5, -0.3], [0.5, -0.3], [0.82, 0.35], [0.6, 0.7], [0.75, 1.4], [0.2, 1.4], [0.02, 0.6], [-0.5, 0.2]], 0.1); d.haut('#8a9099', [[0.6, -0.3], [0.92, 0.35], [0.7, 0.7], [0.82, 1.4], [0.92, 1.4], [0.8, 0.72], [1.04, 0.35], [0.75, -0.3]], 0.1); vague(d, '#e31b23', 0.86); } },
    GTI: {
      cargo: true, t: { mot: 'ATLAS AIR', c: '#0f2a7a', gras: 900, ital: true, pos: 'plein', k: 0.56, dy: 0.1, de: 0.12, a: 0.44 }, imm: W, moteur: '#14226b', ailette: '#14226b',
      p(d) {
        const { a, c } = pied(d), B = '#14226b'; d.fond(W);
        d.fus(B, [[a - 0.05 * c, LOIN], [a - 0.05 * c, 1], [a - 0.3 * c, 0.4], [a - 0.65 * c, -0.1], [a - 1.2 * c, -0.6], [a - 1.8 * c, -1], [a - 1.8 * c, -LOIN], [LOIN, -LOIN], [LOIN, LOIN]]);
        d.derive(B); 
        const l = d.zone === 'derive' && d.logo(0.575, 1); // le logo contient la dérive entière : on n'en garde que le globe et la statue dorés
        if (l) {
          const im = toile(l.width, l.height), x = im.getContext('2d', { willReadFrequently: true }); x.drawImage(l, 0, 0);
          const px = x.getImageData(0, 0, im.width, im.height), t = px.data; for (let i = 0; i < t.length; i += 4) if (t[i] < 150) t[i + 3] = 0;
          x.putImageData(px, 0, 0); x.clearRect(0, im.height * 0.74, im.width * 0.2, im.height);
          const [s, y] = d.G.F([1, 0]), k = (d.G.yt - y) / im.height; d.pose(im, s + (im.width * 0.5 - im.width * 0.648) * k, (d.G.yt + y) / 2, im.width * k, im.height * k, 'g');
        }
      },
    },
    SKY: { t: { l: [0, 0.6], c: '#0b1f6b', pos: 'plein', k: 0.6, dy: 0.15, a: 0.34 }, imm: '#0b1f6b', moteur: W, ailette: W, p(d) { d.fond(W); queue(d, '#0b1f6b', 0.94, 0.88); d.derive('#0b1f6b'); d.emb(mot('★', '#ffc61a', { gras: 400 }), 0.55, 0.5, 0.56); } },
    IBB: { t: { l: [0, 1], c: '#43a02a', pos: 'plein', k: 0.6, dy: 0.15, a: 0.4 }, imm: '#43a02a', moteur: W, ailette: '#43a02a', p(d) { d.fond(W); d.derive(W); for (const [c, a] of [['#43a02a', 0], ['#9bd04a', 0.22], ['#43a02a', 0.44], ['#9bd04a', 0.66]]) d.haut(c, [[-0.5, a - 0.42], [0.4, a - 0.12], [1.5, a + 0.42], [1.5, a + 0.54], [0.4, a], [-0.5, a - 0.32]], 0.1); } },
    WIF: { t: { l: [0, 1], c: '#004f3b', pos: 'plein', k: 0.5, dy: 0.2, a: 0.4 }, imm: W, moteur: '#004f3b', ailette: '#004f3b', p(d) { d.fond(W); vague(d, '#a6d5b5', 0.6); vague(d, '#3f9d78', 0.66); vague(d, '#004f3b', 0.74); d.derive('#004f3b'); d.haut('#3f9d78', [[0.5, -0.3], [0.9, 1.3], [1.5, 1.3], [1.5, -0.3]]); } },
    NKS: { t: { l: [0, 1], c: '#1a1a1a', pos: 'plein', k: 0.7, dy: 0.1, a: 0.42 }, base: '#ffe600', imm: '#1a1a1a', moteur: '#ffe600', ailette: '#ffe600', p(d) { d.fond('#ffe600'); d.derive('#ffe600'); } },
    SBI: { t: { mot: 'S7 Airlines', c: W, gras: 600, pos: 'plein', k: 0.56, dy: 0.2, a: 0.42 }, base: '#a6ce38', imm: W, moteur: '#a6ce38', ailette: '#a6ce38', p(d) { d.fond('#a6ce38'); d.derive('#a6ce38'); d.disque(W, [0.52, 0.5], 0.2); d.emb(mot('S7', '#a6ce38', { gras: 800 }), 0.52, 0.5, 0.2, 'lu'); } },
    KNE: simple('#00a99d', [0, 1, W, 0.17], { l: [0, 1], c: '#00a99d', pos: 'plein', k: 0.56, dy: 0.2, a: 0.36 }, { queue: ['#00a99d', 0.9, 0.82], imm: W, ailette: '#00a99d' }),
    POE: {
      t: { l: [0, 1], c: '#0c2340', pos: 'bas', k: 0.85, a: 0.3 }, imm: '#0c2340', moteur: W, ailette: W,
      p(d) { // dérive marine couverte du mot « porter » ; filets gris et ventre gris
        d.fond(W); d.ventre('#8d9197', -0.72); for (const h of [-0.66, -0.56]) d.fus('#8d9197', [[-0.1, h], [1.1, h], [1.1, h - 0.045], [-0.1, h - 0.045]]);
        d.derive('#0c2340');
        if (d.zone === 'derive') {
          const o = { gras: 500 }, mots = [mot('porter', '#f4f6f8', o), mot('porter', '#5b9cc4', o)], e = (d.G.yt - d.G.yb) / 6.2, w = e * 1.75, [s0, y0] = d.G.F([0.5, 0.5]);
          for (let i = -6; i <= 6; i++) for (let j = -5; j <= 5; j++) { const im = mots[(i + 60) % 2], u = j * w * 1.18 + (i % 3) * w * 0.4, v = i * e * 0.72, a = 0.66 * (d.cote === 'd' ? -1 : 1); d.pose(im, s0 + u * Math.cos(a) + v * Math.sin(a), y0 - u * Math.sin(a) + v * Math.cos(a), w, (w * im.height) / im.width, 'lu', 0.66); }
        }
      },
    },
    OCN: { logo: '', t: { mot: 'DISCOVER', c: '#0c1f3f', gras: 600, esp: 0.08, pos: 'plein', k: 0.36, dy: 0.4, a: 0.36 }, imm: W, moteur: W, ailette: '#0c1f3f', p(d) { d.fond(W); vague(d, '#e9b44c', 0.76); vague(d, '#0c1f3f', 0.775); d.derive('#0c1f3f'); } },
    ROU: simple('#c8102e', [0, 1, W, 0.2], { l: [0, 1], c: '#c8102e', pos: 'plein', k: 0.95, a: 0.34 }, { queue: ['#c8102e', 0.92, 0.85], imm: '#c8102e', moteur: '#c8102e', ailette: '#c8102e' }),
    // --- Ajouts de décembre 2026, d'après des photos (Juneyao sans photo) ---
    // Boeing 787 d'Alaska : fuselage blanc à l'avant, aurore boréale à l'arrière
    ASA787: {
      logo: 'AS', t: { l: [0, 1], c: '#01304f', pos: 'plein', k: 0.72, dy: 0.12, a: 0.36 }, base: W, imm: W, moteur: W, ailette: '#0b5f9a',
      p(d) {
        d.fond(W); vague(d, '#a5d8a0', 0.54); vague(d, '#4dbb98', 0.555); vague(d, '#1f9a8c', 0.6); vague(d, '#127a80', 0.64); vague(d, '#0a5a75', 0.69); vague(d, '#063f66', 0.75);
        d.derive(['#063f66', '#1274b8', [0, 0], [0.6, 1]]);
        d.haut(['#2fb98a', '#12807f', [0, 0], [0.9, 1]], [[-0.4, 0.05], [0.35, 0.25], [0.75, 0.72], [0.9, 1.4], [1.2, 1.4], [1.0, 0.65], [0.55, 0.12], [-0.4, -0.2]], 0.1);
        d.haut('#8fd46c', [[0.1, -0.1], [0.7, 0.2], [1.5, 0.75], [1.5, 0.6], [0.8, 0.08], [0.2, -0.25]], 0.1);
      },
    },
    CXA: { t: { l: [0.28, 1], c: '#0a4fa3', k: 0.85 }, imm: '#0a4fa3', moteur: '#0f74c4', ailette: '#0f74c4', p(d) { d.fond(W); d.fus('#8fc8ea', [[-0.1, -2], [-0.1, -0.2], [0.4, -0.3], [0.78, 0.0], [0.88, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.fus('#0f74c4', [[-0.1, -2], [-0.1, -0.32], [0.4, -0.42], [0.8, -0.1], [0.9, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.derive(['#0f74c4', '#3b9ade', [0, 0], [0, 1]]); d.emb(d.logo(0, 0.28, W), 0.52, 0.52, 0.3); } },
    CDG: simple('#14275c', [0, 0.28, W, 0.62], { l: [0.29, 1], c: '#14275c', pos: 'plein', k: 0.5, dy: 0.3, a: 0.4 }, { queue: ['#14275c', 0.95, 0.89], ailette: '#14275c' }),
    DKH: simple('#7a1230', null, { mot: 'JUNEYAO AIR', c: '#7a1230', gras: 700, pos: 'plein', k: 0.34, dy: 0.42, a: 0.4 }, { logo: '', plus(d) { d.disque('#e3b85c', [0.52, 0.52], 0.25); d.disque('#7a1230', [0.52, 0.52], 0.21); for (const a of [0, 0.22, 0.44]) d.haut('#e3b85c', [[0.2 + a * 0.3, 0.42 + a * 0.3], [0.5, 0.36 + a * 0.6], [0.8, 0.5 + a * 0.5], [0.52, 0.42 + a * 0.6]], 0.12); }, queue: ['#7a1230', 0.94, 0.88], imm: '#7a1230', ailette: '#7a1230' }),
    GCR: { t: { l: [0, 1], pos: 'plein', k: 0.42, dy: 0.34, a: 0.42 }, imm: '#8a4a12', moteur: W, ailette: '#d8202a', p(d) { d.fond(W); vague(d, '#d9a441', 0.78); vague(d, '#d8202a', 0.81); d.derive('#d8202a'); d.disque('#f9d98a', [0.52, 0.5], 0.27); d.emb(d.logo(0, 0.185), 0.52, 0.5, 0.48); } },
    LKE: { t: { l: [0.28, 1], c: W, pos: 'plein', k: 0.62, dy: 0.2, a: 0.42 }, base: '#d81e2a', imm: W, moteur: '#d81e2a', ailette: '#d81e2a', p(d) { d.fond('#d81e2a'); d.ventre(W, -0.35, ['#f6b21b', 0.06]); d.derive(W); d.haut('#d81e2a', [[-0.5, -0.3], [0.45, -0.3], [0.7, 1.4], [-0.5, 1.4]]); d.haut('#f6b21b', [[0.4, -0.3], [0.62, -0.3], [1.0, 1.4], [0.65, 1.4]]); d.haut('#d81e2a', [[0.86, -0.3], [1.5, -0.3], [1.5, 1.4], [1.2, 1.4]]); } },
    CUA: simple('#1c2b7a', null, { l: [0, 0.8], c: '#1c2b7a', k: 0.8 }, { queue: ['#1c2b7a', 0.9, 0.82], imm: W, ailette: '#e5127d', plus(d) { d.disque('#e5127d', [0.52, 0.52], 0.27); d.disque('#1c2b7a', [0.56, 0.52], 0.15); d.haut('#1c2b7a', [[0.6, 0.58], [1.1, 0.64], [1.1, 0.4], [0.6, 0.46]]); } }),
    HKE: { t: { l: [0, 1], c: '#4b1a7d', pos: 'plein', k: 0.56, dy: 0.2, de: 0.16, a: 0.46 }, imm: W, moteur: '#4b1a7d', ailette: '#8de0d8', p(d) { d.fond(W); queue(d, '#4b1a7d', 0.86, 0.78); d.derive('#4b1a7d'); d.emb(mot('e', W, { gras: 800 }), 0.5, 0.5, 0.42); } },
    APJ: { t: { l: [0, 1], c: '#c4148c', pos: 'plein', k: 0.36, dy: 0.42, a: 0.26 }, imm: W, moteur: '#c4148c', ailette: '#c4148c', p(d) { d.fond(W); d.fus('#e56cb4', [[0.1, -2], [0.16, -0.7], [0.36, 0.1], [0.46, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.fus('#cf1c92', [[0.14, -2], [0.22, -0.7], [0.44, 0.1], [0.54, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.derive('#cf1c92'); d.emb(d.logo(0, 1, W), 0.5, 0.42, 0.22, 'lu', -0.95); } },
    BTK: {
      t: { mot: 'Batik', c: '#c8102e', ital: 1, gras: 700, police: 'Georgia, "Times New Roman", serif', pos: 'plein', k: 0.7, dy: 0.12, a: 0.34 }, imm: W, moteur: '#c8102e', ailette: '#c8102e',
      p(d) {
        d.fond(W); vague(d, '#2a1512', 0.68); vague(d, '#c8102e', 0.7); d.derive('#c8102e'); // motif de batik
        for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const u = 0.12 + i * 0.26 + (j % 2) * 0.12, v = 0.08 + j * 0.2; d.disque('#2a1512', [u, v], 0.085); d.disque('#f3dfc4', [u, v], 0.05); d.disque('#c8102e', [u, v], 0.024); }
      },
    },
    CTV: { t: { l: [0, 1], c: '#00843d', pos: 'plein', k: 0.7, dy: 0.1, a: 0.42 }, imm: '#00843d', moteur: W, ailette: '#7ac143', p(d) { d.fond(W); d.ventre('#cfe8c0', -0.6); d.derive('#1c9a48'); for (const a of [0.05, 0.42, 0.79]) d.haut('#a4d65e', [[a - 0.2, -0.3], [a, -0.3], [a + 0.34, 1.4], [a + 0.14, 1.4]]); } },
    AXB: { t: { l: [0, 1], c: '#f15a22', pos: 'plein', k: 0.8, dy: 0.08, a: 0.42 }, imm: '#2a3a7c', moteur: '#f15a22', ailette: '#f15a22', p(d) { d.fond(W); queue(d, '#4fc0d8', 0.84, 0.92); queue(d, '#f15a22', 0.88, 0.96); d.derive('#f15a22'); d.haut('#4fc0d8', [[0.1, -0.3], [0.85, 0.55], [0.35, 1.4], [0.6, 1.4], [1.15, 0.55], [0.4, -0.3]]); d.haut(W, [[0.4, -0.3], [1.15, 0.55], [0.6, 1.4], [0.68, 1.4], [1.25, 0.55], [0.5, -0.3]]); } },
    AKJ: { t: { l: [0.22, 1], c: '#4b1f8a', pos: 'plein', k: 0.7, dy: 0.02, a: 0.42 }, imm: W, moteur: '#ff5a1f', ailette: '#4b1f8a', p(d) { d.fond(W); vague(d, '#ff5a1f', 0.72); d.derive('#ff5a1f'); d.emb(d.logo(0, 0.2, '#4b1f8a'), 0.5, 0.5, 0.62); } },
    PIA: { t: { l: [0.53, 1], c: '#0b4a2f', pos: 'plein', k: 0.6, dy: 0.2, a: 0.3 }, base: '#f3f1e8', imm: '#0b4a2f', moteur: '#f3f1e8', ailette: '#0b4a2f', p(d) { d.fond('#f3f1e8'); queue(d, '#0b4a2f', 0.9, 0.84); d.derive('#0b4a2f'); d.disque(W, [0.5, 0.5], 0.2); d.disque('#0b4a2f', [0.6, 0.55], 0.17); d.emb(mot('★', W, { gras: 400 }), 0.64, 0.58, 0.16); } },
    ALK: { t: { l: [0.2, 1], c: '#24336f', pos: 'plein', k: 0.44, dy: 0.32, a: 0.42 }, imm: '#24336f', moteur: W, ailette: W, p(d) { d.fond(W); d.derive(W); for (const [c, a] of [['#c8102e', 0.02], ['#f58220', 0.2], ['#1f8a5b', 0.36], ['#24336f', 0.5]]) d.haut(c, [[a - 0.1, 1.05], [a + 0.12, 0.6], [a + 0.5, 0.2], [1.3, -0.05 + a * 0.2], [a + 0.42, 0.32], [a + 0.25, 0.65]], 0.12); } },
    KZR: simple('#0e2a55', [0, 0.2, '#c9a35a', 0.5], { l: [0.22, 1], c: '#0e2a55', pos: 'plein', k: 0.42, dy: 0.34, a: 0.4 }, { ventre: ['#d9dde1', -0.5, ['#c9a35a', 0.05]], queue: ['#0e2a55', 0.95, 0.9], ailette: '#0e2a55' }),
    UZB: { t: { l: [0.23, 1], c: '#14307a', pos: 'plein', k: 0.5, dy: 0.3, a: 0.42 }, imm: '#14307a', moteur: '#1d5fc0', ailette: '#1d5fc0', p(d) { d.fond(W); d.ventre('#3aa655', -0.5, [W, 0.05], ['#1d5fc0', 0.12]); queue(d, '#1d5fc0', 0.95, 0.88); d.derive('#1d5fc0'); d.emb(d.logo(0, 0.21), 0.52, 0.52, 0.52); } },
    AHY: { t: { mot: 'AZERBAIJAN', c: W, gras: 600, esp: 0.06, pos: 'plein', k: 0.36, dy: 0.34, a: 0.42 }, base: '#153f86', imm: '#153f86', moteur: '#153f86', ailette: '#153f86', p(d) { d.fond('#153f86'); d.ventre('#dfe4ea', -0.35, ['#59b4dd', 0.1]); d.derive('#153f86'); d.emb(d.logo(0.62, 1, '#8fd0ee'), 0.52, 0.5, 0.6); } },
    FAD: { t: { l: [0.2, 1], c: '#45206f', pos: 'plein', k: 0.8, dy: 0.1, a: 0.42 }, imm: W, moteur: '#45206f', ailette: '#45206f', p(d) { d.fond(W); vague(d, '#45206f', 0.72); d.derive('#45206f'); for (const [a, v] of [[0.28, 0.6], [0.2, 0.32]]) d.haut('#d7e84b', [[a, v], [a + 0.62, v], [a + 0.7, v + 0.15], [a + 0.1, v + 0.15]]); } },
    JZR: { t: { mot: 'Jazeera', c: '#0b6fc0', gras: 800, police: '"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif', pos: 'plein', k: 0.7, dy: 0.12, a: 0.38 }, imm: W, moteur: '#0f86d6', ailette: '#0f86d6', p(d) { d.fond(W); vague(d, '#4fc0ee', 0.7); vague(d, '#0f86d6', 0.74); d.derive('#0f7acb'); d.haut('#4fc0ee', [[0.5, -0.3], [0.9, 1.4], [1.5, 1.4], [1.5, -0.3]]); d.emb(mot('Jazeera', W, { gras: 800 }), 0.5, 0.48, 0.15); } },
    SCX: { t: { l: [0.26, 1], c: W, pos: 'plein', k: 0.8, dy: 0.06, a: 0.42 }, base: '#f26a1b', imm: '#0a2f87', moteur: '#0a2f87', ailette: '#0a2f87', p(d) { d.fond(W); d.fus('#f26a1b', [[-0.1, -2], [-0.1, 1.5], [0.56, 1.5], [0.5, 0.2], [0.4, -0.6], [0.3, -2]], 0.1); d.derive('#f26a1b'); vague(d, '#0a2f87', 0.86); for (let i = 0; i < 10; i++) { const a = i * 0.628; d.haut('#0a2f87', [[0.52 + Math.cos(a) * 0.72, 0.5 + Math.sin(a) * 0.46], [0.52 + Math.cos(a + 0.2) * 0.4, 0.5 + Math.sin(a + 0.2) * 0.26], [0.52 + Math.cos(a - 0.2) * 0.4, 0.5 + Math.sin(a - 0.2) * 0.26]]); } d.disque('#0a2f87', [0.52, 0.5], 0.24); d.emb(mot('S', '#f9a11b', { gras: 800, police: 'Georgia, serif' }), 0.52, 0.5, 0.32); } },
    SFR: { t: { l: [0, 1], pos: 'plein', k: 0.6, dy: 0.2, a: 0.36 }, imm: '#1f5fa8', moteur: '#e5127d', ailette: '#e5127d', p(d) { d.fond(W); for (const [c, f] of [['#1f4f9e', 0.52], ['#f4f6f8', 0.55], ['#f6c21b', 0.57], ['#f4f6f8', 0.6], ['#28a6d8', 0.62], ['#f4f6f8', 0.67], ['#e5127d', 0.7]]) d.fus(c, [[f, 1.5], [f + 0.06, 0.6], [f + 0.2, -0.5], [f + 0.4, -2], [LOIN, -2], [LOIN, 1.5]], 0.1); d.derive('#e5127d'); } },
    VXP: { t: { l: [0, 0.73], c: '#4b1f8a', pos: 'plein', k: 0.8, dy: 0.08, a: 0.4 }, imm: '#4b1f8a', moteur: '#4b1f8a', ailette: '#4b1f8a', p(d) { d.fond(W); queue(d, '#4b1f8a', 0.95, 0.89); d.derive('#3a1a78'); for (const [c, a] of [['#f9c21b', 0.2], ['#4fc3e8', 0.48], ['#f4f6f8', 0.76]]) d.haut(c, [[a - 0.1, 1.4], [a + 0.22, 0.5], [a - 0.2, -0.3], [a - 0.06, -0.3], [a + 0.36, 0.5], [a + 0.06, 1.4]], 0.1); } },
    FLE: { t: { mot: 'flair', c: '#151515', gras: 800, police: '"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif', pos: 'plein', k: 0.74, dy: 0.12, a: 0.36 }, imm: '#151515', moteur: '#151515', ailette: '#9be04a', p(d) { d.fond(W); d.ventre('#8ed63f', -0.35); queue(d, '#151515', 0.94, 0.86); d.derive('#151515'); d.emb(mot('flair', W, { gras: 800, police: '"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif' }), 0.52, 0.55, 0.3); } },
    SEH: { t: { l: [0, 1], c: '#1d3a8f', pos: 'plein', k: 0.95, a: 0.3 }, imm: '#1d3a8f', moteur: '#1d3a8f', ailette: '#1d3a8f', p(d) { d.fond(W); d.derive(W); const C = ['#e5127d', '#1d3a8f', '#8a4fa8', '#e5127d', '#1d3a8f', '#8a4fa8', '#e5127d']; for (const [i, c] of C.entries()) { const a = -0.55 + i * 0.25; d.der(c, [[a, 1.4], [a + 0.13, 1.4], [a + 0.13, 0.45], [a + 0.4, -0.5], [a + 0.27, -0.5], [a, 0.45]]); } } },
    ISR: simple('#14307a', [0.72, 1, '#f58220', 0.6], { l: [0, 0.7], c: '#14307a', pos: 'plein', k: 0.34, dy: 0.44, a: 0.36 }, { queue: ['#14307a', 0.92, 0.82], imm: W, moteur: '#14307a', ailette: '#14307a' }),
    JNA: { t: { l: [0, 1], c: '#7a1f6a', pos: 'plein', k: 0.36, dy: 0.42, a: 0.38 }, imm: '#3c4a1a', moteur: '#b9d532', ailette: '#b9d532', p(d) { d.fond('#dfe8ea'); d.fus('#b9d532', [[-0.1, -2], [-0.1, -0.5], [0.3, -0.35], [0.55, 0.2], [0.66, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.derive('#b9d532'); d.emb(d.logo(0, 0.26), 0.52, 0.52, 0.4); } },
    RXI: { logo: '', t: { mot: 'RIYADH AIR', c: '#2c1a5c', gras: 700, esp: 0.04, pos: 'plein', k: 0.44, dy: 0.34, a: 0.4 }, imm: W, moteur: '#33206b', ailette: '#33206b', p(d) { d.fond(W); vague(d, '#9d8fd8', 0.6); vague(d, '#33206b', 0.63); d.derive(['#33206b', '#8f7fd6', [0, 0], [0.5, 1]]); d.haut('#d9d2f5', [[0.25, 0.1], [0.75, 0.45], [0.55, 0.9], [0.68, 0.92], [0.95, 0.45], [0.45, 0.06]], 0.15); } },
    VKG: { logo: '', t: { mot: 'SUNCLASS', c: '#e0a526', gras: 600, esp: 0.06, pos: 'plein', k: 0.6, dy: 0.18, a: 0.46 }, imm: '#5b6168', moteur: W, ailette: '#f28a1e', p(d) { d.fond(W); d.derive(W); for (const [c, v] of [['#e2482a', 0.02], ['#f28a1e', 0.36], ['#f6c21b', 0.7]]) d.haut(c, [[-0.5, v], [0.4, v + 0.14], [1.5, v + 0.06], [1.5, v + 0.28], [0.4, v + 0.36], [-0.5, v + 0.2]], 0.12); } },
    AIZ: { t: { l: [0, 1], c: '#1d3a8f', pos: 'plein', k: 0.8, dy: 0.08, a: 0.34 }, imm: '#1d3a8f', moteur: W, ailette: '#1d3a8f', p(d) { d.fond(W); for (const [c, f] of [['#4fb3e8', 0.62], ['#f4f6f8', 0.65], ['#7a3f98', 0.68], ['#f4f6f8', 0.71], ['#1d3a8f', 0.74]]) vague(d, c, f); d.derive('#1d3a8f'); for (const [c, v] of [['#4fb3e8', 0.15], ['#e5127d', 0.4], ['#f4f6f8', 0.65], ['#2fa36b', 0.85]]) d.haut(c, [[-0.5, v - 0.12], [0.5, v + 0.04], [1.5, v], [1.5, v + 0.1], [0.5, v + 0.14], [-0.5, v]], 0.12); } },
    JAT: { t: { l: [0, 1], pos: 'plein', k: 0.62, dy: 0.18, a: 0.42 }, imm: '#14275c', moteur: '#14275c', ailette: '#d8202a', p(d) { d.fond(W); d.derive('#1b2a3c'); d.haut('#6fc3e0', [[-0.5, 0.75], [0.6, 0.55], [1.5, 0.9], [1.5, 1.4], [-0.5, 1.4]], 0.1); d.haut(W, [[0.15, 0.35], [0.55, 0.62], [0.95, 0.4], [0.8, 0.1], [0.35, 0.08]], 0.12); queue(d, '#1b2a3c', 0.96, 0.91); } }, // sur les vrais avions, un animal différent sur chaque dérive
    TWB: { logo: '', t: { mot: 'TRINITY', c: '#3b3536', gras: 600, esp: 0.08, pos: 'plein', k: 0.44, dy: 0.3, a: 0.36 }, imm: '#5b5556', moteur: '#4a4445', ailette: '#e79a78', p(d) { d.fond(W); queue(d, '#cfc7c2', 0.95, 0.9); d.derive('#cfc7c2'); d.haut('#e79a78', [[0.35, -0.3], [0.95, 1.4], [1.5, 1.4], [1.5, -0.3]]); d.haut(W, [[0.28, -0.3], [0.88, 1.4], [0.96, 1.4], [0.38, -0.3]]); } },
  };
  // Même livrée pour les filiales
  const PAREIL = { EJU: 'EZY', EZS: 'EZY', RUK: 'RYR', MAY: 'RYR', LDM: 'RYR', RYS: 'RYR', SHT: 'BAW', CFE: 'BAW', CLH: 'DLH', GWI: 'EWG', WUK: 'WZZ', WMT: 'WZZ', WAZ: 'WZZ', NOZ: 'NAX', NSZ: 'NAX', TVF: 'TRA', TOM: 'TUI', TFL: 'TUI', TUB: 'TUI', KLC: 'KLM', IBS: 'IBE', ANE: 'IBE', XLF: 'FWI', DHK: 'BCS', DHX: 'BCS', SWN: 'WZZ', TAM: 'LAN', LPE: 'LAN', CXI: 'CAI', SMX: 'TVS', TAY: 'ABR', EJA: 'NJE', SZS: 'SAS', SDM: 'AFL', RZO: 'TAP', CRK: 'CPA', JIA: 'AAL', ENY: 'AAL', PDT: 'AAL', EDV: 'DAL', GJS: 'UAL', ASH: 'UAL', QXE: 'ASA', JZA: 'ACA', WEN: 'WJA', EFW: 'BAW', LHX: 'DLH', AIQ: 'AXM', APG: 'AXM', XAX: 'AXM', MAC: 'ABY', TVJ: 'VJC', TLM: 'LNI', GAP: 'PAL', SLI: 'AMX', JJP: 'JST', LCO: 'LAN', LAP: 'LAN', LNE: 'LAN', DSM: 'LAN', ARE: 'LAN', SQC: 'SIA', CAO: 'CCA', CKK: 'CES', AKX: 'ANA', JLJ: 'JAL', QLK: 'QFA', BLX: 'TUI', JAF: 'TUI', EAI: 'EIN', UCA: 'UAL', AWI: 'AAL', JES: 'JAT' };
  // Compagnies régionales américaines qui volent pour plusieurs grandes compagnies : l'immatriculation dit laquelle
  const REGIONALES = [[/^N1\d\dHQ$|^N4\d\dYX$/, 'AAL'], [/^N2\d\dJQ$/, 'DAL'], [/^N7\d\dYX$|^N1[0-5]\dSY$|^N7\d\dSK$/, 'UAL']];

  // Le lien de la photo dit presque toujours pour qui vole l'avion (« n254sy-delta-connection-… ») : il passe avant tout
  const PARTENAIRES = [[/delta-connection/, 'DAL'], [/united-express/, 'UAL'], [/american-eagle/, 'AAL'], [/alaska/, 'ASA']];
  const partagee = (code) => /^(RPA|SKW|UCA|AWI|ASH|GJS)$/.test(code); // vole pour plusieurs grandes compagnies
  const regionale = (immat, photo) => (PARTENAIRES.find(([r]) => r.test(photo || '')) || REGIONALES.find(([r]) => r.test(immat)))?.[1];

  // Autres compagnies : avion blanc, logo entier sur le fuselage, dérive de la couleur principale du logo
  function automatique(img, cargo) {
    const c = img ? (clarte(img.couleur) > 0.86 ? '#8a9099' : img.couleur) : W;
    return {
      t: { l: [0, 1], pos: 'plein', k: img && img.width / img.height < 3 ? 0.72 : 0.5, dy: 0.25, a: 0.42, ...(img?.cadre ? { c } : {}) }, imm: '#2b3442', cargo, seul: true,
      p(d) { d.fond(W); queue(d, c, 0.95, 0.88); d.derive(c); if (img) d.emb(d.logo(0, 1, clarte(c) > 0.6 ? '#1d2531' : W), 0.5, 0.45, img.width / img.height > 2 ? 0.2 : 0.4); },
    };
  }
  // Avions privés et compagnies inconnues : deux filets de couleur, choisis d'après l'immatriculation
  const VOILURE_TOURNANTE = /^(EC|AS|A1[0-9]9|B06|B4\d\d|B505|B212|B222|R22|R44|R66|H\d{3}|S76|S92|MD|G2CA|GAZL|LYNX|UH1|EXPL|ALO|EN\d8|H60|H47)/;
  function prive(immat, type) {
    const T = [['#1b3a6b', '#b48a3c'], ['#7c1230', '#8a9099'], ['#2b2f36', '#c8102e'], ['#0a5f73', '#c9ced4'], ['#234a35', '#b48a3c'], ['#1b3a6b', '#c8102e']];
    let n = typeof immat === 'number' ? immat : 0; // un nombre : couleurs choisies au hangar
    if (!n) for (const l of String(immat || '')) n = (n * 31 + l.charCodeAt(0)) % 997;
    const [a, b] = T[n % T.length], style = (n >> 3) % 3;
    if (VOILURE_TOURNANTE.test(type) && style) { // hélicoptères : souvent peints en entier
      const [c, e] = [['#b3202a', W], ['#16233f', '#c9ced4'], ['#1f2328', '#b48a3c'], ['#e0b02a', '#1b3a6b'], ['#14506b', W], ['#f4f6f8', '#c8102e']][n % 6];
      return { t: null, imm: clarte(c) > 0.5 ? '#1d2531' : W, base: c, stab: c, p(d) { d.fond(c); d.fus(e, [[-0.1, -0.3], [0.2, -0.28], [0.42, -0.08], [0.6, 0.22], [0.45, -0.25], [0.2, -0.44], [-0.1, -0.46]], 0.08); d.haut(e, [[-0.5, 0.35], [1.5, 0.55], [1.5, 0.72], [-0.5, 0.52]]); } };
    }
    if (style === 1) return { // ventre de couleur, séparé par un filet
      t: null, imm: a,
      p(d) {
        const l = [[-0.1, 0.05], [0.12, -0.1], [0.5, -0.32], [0.82, -0.28], [0.93, 0.35], [1.1, 1.1]];
        d.fond(W); d.fus(a, [...l, [LOIN, -2], [-0.1, -2]], 0.1); d.fus(b, [...l.map(([f, h]) => [f, h + 0.13]), ...[...l].reverse().map(([f, h]) => [f, h + 0.05])], 0.1);
        d.haut(a, [[0.25, -0.3], [0.5, 0.4], [0.9, 1.3], [LOIN, 1.3], [LOIN, -0.3]]); d.haut(b, [[0.14, -0.3], [0.39, 0.4], [0.79, 1.3], [0.86, 1.3], [0.46, 0.4], [0.2, -0.3]]);
      },
    };
    return {
      t: null, imm: a,
      p(d) {
        d.fond(W);
        const h = n % 2 ? -0.3 : -0.12;
        d.fus(a, [[-0.1, h - 0.1], [0.5, h - 0.08], [0.8, h + 0.12], [LOIN, 1.2], [LOIN, 0.7], [0.8, h - 0.06], [0.5, h - 0.24], [-0.1, h - 0.16]], 0.1);
        d.fus(b, [[-0.1, h - 0.2], [0.5, h - 0.29], [0.8, h - 0.12], [LOIN, 0.6], [LOIN, 0.5], [0.8, h - 0.2], [0.5, h - 0.34], [-0.1, h - 0.24]], 0.1);
        d.haut(a, [[-0.5, 0.2], [1.5, 0.62], [1.5, 0.9], [-0.5, 0.48]]); d.haut(b, [[-0.5, 0.12], [1.5, 0.54], [1.5, 0.6], [-0.5, 0.18]]);
      },
    };
  }
  // -------------------------------------------------------------------
  // Insignes militaires (cocardes) et drapeaux, dessinés en mètres
  // -------------------------------------------------------------------
  const ROUGE = '#c8202f', BLEU = '#1c3f94';
  // Cocardes faites d'anneaux, de l'extérieur vers le centre
  const ANNEAUX = {
    FR: [[ROUGE, 1], [W, 0.68], [BLEU, 0.36]], GB: [[BLEU, 1], [W, 0.7], [ROUGE, 0.38]], IT: [['#12804a', 1], [W, 0.68], [ROUGE, 0.36]],
    ES: [[ROUGE, 1], ['#f3b81f', 0.68], [ROUGE, 0.36]], BE: [['#15181c', 1], ['#f5c518', 0.68], [ROUGE, 0.36]], GR: [['#2a5caa', 1], [W, 0.68], ['#2a5caa', 0.36]],
    TR: [[ROUGE, 1], [W, 0.68], [ROUGE, 0.36]], IN: [['#f08c28', 1], [W, 0.68], ['#12804a', 0.36]], DK: [[ROUGE, 1], [W, 0.6]], JP: [[W, 1], [ROUGE, 0.9]],
  };
  const etoile = (x, c, s, y, r, n = 5, k = 0.382) => {
    x.fillStyle = c; x.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n, q = i % 2 ? r * k : r; x.lineTo(s + Math.sin(a) * q, y + Math.cos(a) * q); }
    x.closePath(); x.fill();
  };
  const FEUILLE = [[0, 1], [0.17, 0.66], [0.36, 0.76], [0.28, 0.28], [0.52, 0.5], [0.58, 0.36], [0.88, 0.4], [0.76, 0.12], [0.86, 0.02], [0.42, -0.32], [0.46, -0.5], [0.05, -0.44], [0.05, -0.9]];
  const feuille = (x, c, s, y, r) => { x.fillStyle = c; x.beginPath(); for (const [a, b] of FEUILLE) x.lineTo(s + a * r, y + b * r); for (const [a, b] of [...FEUILLE].reverse()) x.lineTo(s - a * r, y + b * r); x.closePath(); x.fill(); };
  // doux = insigne discret, ton sur ton, comme sur beaucoup d'avions gris
  function cocarde(x, pays, s, y, r, doux) {
    x.save(); if (doux) { x.globalAlpha = 0.62; x.filter = 'saturate(.35)'; }
    const rond = (c, k) => { x.fillStyle = c; x.beginPath(); x.arc(s, y, r * k, 0, 7); x.fill(); };
    if (ANNEAUX[pays]) for (const [c, k] of ANNEAUX[pays]) rond(c, k);
    else if (pays === 'US') { // étoile dans un disque, avec deux barres
      const b = doux ? '#4a525a' : '#1d2f5c', w = doux ? '#9aa2a8' : W;
      x.fillStyle = b; x.fillRect(s - 2.05 * r, y - 0.36 * r, 4.1 * r, 0.86 * r); rond(b, 1.1);
      x.fillStyle = w; x.fillRect(s - 1.95 * r, y - 0.26 * r, 3.9 * r, 0.66 * r);
      x.fillStyle = doux ? '#4a525a' : ROUGE; x.fillRect(s - 1.95 * r, y - 0.04 * r, 3.9 * r, 0.22 * r);
      rond(b, 1); etoile(x, w, s, y, 0.98 * r);
    } else if (pays === 'DE') { // croix noire bordée de blanc
      for (const [c, e, l] of [[W, 0.42, 1], ['#15181c', 0.24, 1]]) { x.fillStyle = c; x.fillRect(s - l * r, y - e * r, 2 * l * r, 2 * e * r); x.fillRect(s - e * r, y - l * r, 2 * e * r, 2 * l * r); }
    } else if (pays === 'PL') { // damier
      x.fillStyle = ROUGE; x.fillRect(s - r, y - r, 2 * r, 2 * r);
      for (const [a, b, c] of [[-0.85, 0, W], [0, -0.85, W], [-0.85, -0.85, ROUGE], [0, 0, ROUGE]]) { x.fillStyle = c; x.fillRect(s + a * r, y + b * r, 0.85 * r, 0.85 * r); }
    } else if (pays === 'NL' || pays === 'CZ') { // trois secteurs
      (pays === 'NL' ? [ROUGE, W, BLEU] : [W, ROUGE, BLEU]).forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.moveTo(s, y); x.arc(s, y, r, 0.52 + i * 2.094, 0.52 + (i + 1) * 2.094); x.fill(); });
      if (pays === 'NL') rond('#f08c28', 0.34);
    } else if (pays === 'CA') { rond(BLEU, 1); rond(W, 0.78); feuille(x, ROUGE, s, y, 0.68 * r); }
    else if (pays === 'CH') { rond(ROUGE, 1); x.fillStyle = W; x.fillRect(s - 0.6 * r, y - 0.18 * r, 1.2 * r, 0.36 * r); x.fillRect(s - 0.18 * r, y - 0.6 * r, 0.36 * r, 1.2 * r); }
    else if (pays === 'AT') { rond(ROUGE, 1); etoile(x, W, s, y, 0.95 * r, 3, 0.5); }
    else if (pays === 'IL') { rond(W, 1); etoile(x, '#1f5fb5', s, y, 0.8 * r, 6, 0.577); }
    x.restore();
  }
  const BANDES = { // drapeaux à bandes : h = couchées (de haut en bas), v = debout (en partant de l'avant)
    DE: 'h #15181c #c8202f #f3c11b', NL: 'h #b01f2e #f4f6f8 #1c3f94', RU: 'h #f4f6f8 #1f4fa8 #c8202f', UA: 'h #2a6fc9 #f7d117', PL: 'h #f4f6f8 #c8202f', ID: 'h #c8202f #f4f6f8', AT: 'h #c8202f #f4f6f8 #c8202f',
    IN: 'h #f08c28 #f4f6f8 #12804a', EG: 'h #c8202f #f4f6f8 #15181c', AR: 'h #6fb3e0 #f4f6f8 #6fb3e0', HU: 'h #c8202f #f4f6f8 #12804a', CO: 'h #f7d117 #f7d117 #1c3f94 #c8202f', ES: 'h #c8202f #f3b81f #f3b81f #c8202f',
    FR: 'v #1c3f94 #f4f6f8 #c8202f', IT: 'v #12804a #f4f6f8 #c8202f', BE: 'v #15181c #f5c518 #c8202f', RO: 'v #1c3f94 #f5c518 #c8202f', IE: 'v #12804a #f4f6f8 #f08c28', GB: 'v #c8202f #f4f6f8 #1c3f94', NG: 'v #12804a #f4f6f8 #12804a',
    AE: 'h #12804a #f4f6f8 #15181c', KW: 'h #12804a #f4f6f8 #c8202f', CA: 'v #c8202f #f4f6f8 #f4f6f8 #c8202f', KR: 'h #f4f6f8', TR: 'h #c8202f', JP: 'h #f4f6f8',
  };
  function drapeau(d, pays, s, y, h) {
    const { x } = d, w = h * 1.6, g = s - w / 2, b = y - h / 2;
    if (pays === 'US') {
      for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#fff' : '#b22234'; x.fillRect(g, y + h / 2 - ((i + 1) * h) / 13, w, h / 13 + 0.005); }
      x.fillStyle = '#2b3a74'; x.fillRect(g, y + h / 2 - (7 * h) / 13, w * 0.4, (7 * h) / 13);
      for (let i = 0; i < 20; i++) d.rond('#fff', [g + w * 0.4 * ((i % 5) + 0.6) / 5.2, y + h / 2 - (7 * h) / 13 * ((i / 5 | 0) + 0.6) / 4.2], h * 0.018);
      return;
    }
    if (!BANDES[pays]) return;
    const [sens, ...C] = BANDES[pays].split(' ');
    C.forEach((c, i) => { x.fillStyle = c; if (sens === 'h') x.fillRect(g, b + (h * (C.length - 1 - i)) / C.length, w, h / C.length + 0.005); else x.fillRect(g + (w * i) / C.length, b, w / C.length + 0.005, h); });
    if (pays === 'AE') { x.fillStyle = ROUGE; x.fillRect(g, b, w * 0.26, h); }
    if (pays === 'KW') { x.fillStyle = '#15181c'; x.beginPath(); x.moveTo(g, b); x.lineTo(g, b + h); x.lineTo(g + w * 0.25, b + h * 0.67); x.lineTo(g + w * 0.25, b + h * 0.33); x.fill(); }
    if (pays === 'CA') feuille(x, ROUGE, s, y, h * 0.42);
    if (pays === 'IN') { x.strokeStyle = BLEU; x.lineWidth = h * 0.03; x.beginPath(); x.arc(s, y, h * 0.13, 0, 7); x.stroke(); }
    if (pays === 'AR') etoile(x, '#f3b81f', s, y, h * 0.15, 12, 0.6);
    if (pays === 'JP') d.rond(ROUGE, [s, y], h * 0.3);
    if (pays === 'TR') croissant(d, s - w * 0.06, y, h * 0.3, '#f4f6f8', ROUGE);
    if (pays === 'KR') { yinyang(d, s, y, h * 0.26); for (const [a, e] of [[-1, 1], [1, -1], [1, 1], [-1, -1]]) { x.save(); x.translate(s + a * w * 0.3, y + e * h * 0.27); x.rotate(-a * e * 0.6); x.fillStyle = '#15181c'; for (const k of [-1, 0, 1]) x.fillRect(k * h * 0.06 - h * 0.018, -h * 0.1, h * 0.036, h * 0.2); x.restore(); } }
    x.strokeStyle = 'rgba(30,38,50,.35)'; x.lineWidth = 0.015; x.strokeRect(g, b, w, h);
  }
  const croissant = (d, s, y, r, c, fond) => { d.rond(c, [s, y], r); d.rond(fond, [s + r * 0.25, y], r * 0.8); etoile(d.x, c, s + r * 0.95, y, r * 0.48); };
  const yinyang = (d, s, y, r) => { const { x } = d; d.rond(BLEU, [s, y], r); x.fillStyle = ROUGE; x.beginPath(); x.arc(s, y, r, 0, Math.PI); x.fill(); d.rond(ROUGE, [s - r / 2, y], r / 2); d.rond(BLEU, [s + r / 2, y], r / 2); };
  const drapDerive = (d, pays, u = 0.52, v = 0.55, h = 0.2) => { if (d.zone === 'derive') drapeau(d, pays, ...d.G.F([u, v]), (d.G.yt - d.G.yb) * h); };
  const enCorps = (d, f, h) => [f * d.G.L, h >= 0 ? h * d.G.H : -h * d.G.B];
  // Bande qui suit une ligne de points du fuselage, d'épaisseur e
  const bande = (d, c, pts, e) => d.fus(c, [...pts, ...[...pts].reverse().map(([f, h]) => [f, h - e])], 0.1);

  // -------------------------------------------------------------------
  // Avions présidentiels et gouvernementaux, redessinés d'après des photos
  // -------------------------------------------------------------------
  const SERIF = 'Georgia, "Times New Roman", serif';
  const nomPays = (m, c, o = {}) => ({ mot: m, c, police: SERIF, gras: 600, k: 0.5, a: 0.56, esp: 0.04, ...o });
  const union = (d) => { // drapeau britannique étiré sur toute la dérive
    d.derive('#1b2c66');
    const L = (c, a, b, e) => d.haut(c, [[a[0] - e, a[1]], [a[0] + e, a[1]], [b[0] + e, b[1]], [b[0] - e, b[1]]]);
    const D = (c, va, vb, e) => d.haut(c, [[-0.2, va - e], [-0.2, va + e], [1.2, vb + e], [1.2, vb - e]]);
    for (const [c, e] of [[W, 0.13], [ROUGE, 0.05]]) { D(c, 0.12, 0.8, e * 0.62); D(c, 0.8, 0.12, e * 0.62); }
    for (const [c, e, k] of [[W, 0.15, 0.11], [ROUGE, 0.08, 0.06]]) { L(c, [0.5, 0], [0.5, 1], e); d.haut(c, [[-0.5, 0.46 - k], [1.6, 0.46 - k], [1.6, 0.46 + k], [-0.5, 0.46 + k]]); }
  };
  const ETATS = {
    DE: { t: nomPays('BUNDESREPUBLIK DEUTSCHLAND', '#15181c', { k: 0.42, gras: 500, police: undefined, a: 0.6 }), imm: '#15181c',
      p(d) { d.fond(W); [['#15181c', -0.2], [ROUGE, -0.26], ['#f3c11b', -0.32]].forEach(([c, h]) => bande(d, c, [[-0.02, h - 0.05], [0.1, h], [0.8, h], [0.92, h + 0.12], [1.05, h + 0.4]], 0.06)); drapDerive(d, 'DE', 0.5, 0.66, 0.17); } },
    FR: { t: nomPays('RÉPUBLIQUE FRANÇAISE', '#1b2c66', { k: 0.5, gras: 500, a: 0.6 }), imm: '#1b2c66',
      p(d) {
        d.fond(W);
        d.fus(ROUGE, [[0.7, -2], [0.82, -0.75], [0.95, 0.05], [1.02, 0.9], [LOIN, 1.2], [LOIN, -2]], 0.1);
        d.para('#1b2c66', -0.5, 0.42, 0, 1.3); d.para(W, 0.42, 0.72, 0, 1.3); d.para(ROUGE, 0.72, 2, 0, 1.3);
        if (d.zone === 'fuselage') drapeau(d, 'FR', d.G.avant - 1.6, d.G.yh + 0.35, d.G.R * 0.2);
      } },
    GB: { t: nomPays('UNITED KINGDOM', '#8d7a4a', { k: 0.42, a: 0.5 }), imm: '#1b2c66', ailette: '#1b2c66',
      p(d) { d.fond(W); d.fus('#1b2c66', [[0.66, -2], [0.78, -0.7], [0.9, 0.2], [0.94, 1.4], [LOIN, 1.4], [LOIN, -2]], 0.1); d.fus(ROUGE, [[0.74, -2], [0.84, -0.75], [0.95, 0.1], [0.99, 1.4], [LOIN, 1.4], [LOIN, -2]], 0.1); d.fus(W, [[0.71, -2], [0.805, -0.72], [0.92, 0.15], [0.955, 1.4], [0.975, 1.4], [0.94, 0.12], [0.83, -0.74], [0.735, -2]], 0.1); union(d); } },
    TITAN: { t: null, imm: W, base: '#20242a', moteur: '#20242a', p(d) { d.fond('#20242a'); d.fus('#d5d9dd', [[0.78, -2], [0.85, -0.6], [0.92, 1.4], [LOIN, 1.4], [LOIN, -2]], 0.06); d.fus('#d5d9dd', [[0.72, -2], [0.8, -0.6], [0.87, 1.4], [0.88, 1.4], [0.815, -0.6], [0.745, -2]], 0.06); d.derive('#e4e7ea'); } },
    IT: { t: nomPays('REPUBBLICA ITALIANA', '#1d3f7a', { k: 0.48 }), imm: '#1d3f7a', cocarde: ['IT', 0.3, -0.35, 0.2],
      p(d) { d.fond(W); bande(d, '#2a4f93', [[-0.02, -0.18], [0.1, -0.1], [0.85, -0.08], [1.05, 0.3]], 0.05); drapDerive(d, 'IT', 0.55, 0.72, 0.16); } },
    ES: { t: nomPays('REINO DE ESPAÑA', '#1d2531', { k: 0.5, gras: 700, police: undefined }), imm: '#1d2531', cocarde: ['ES', 0.66, -0.4, 0.2],
      p(d) {
        d.fond(W);
        d.fus(ROUGE, [[-0.1, -0.5], [-0.1, 0.4], [0.03, 0.3], [0.09, -0.05], [0.2, -0.16], [0.85, -0.14], [1.1, 0.3], [1.1, 0.16], [0.85, -0.24], [0.2, -0.28], [0.08, -0.3]], 0.08);
        bande(d, '#f3b81f', [[0.07, -0.3], [0.2, -0.28], [0.85, -0.24], [1.1, 0.16]], 0.05);
        for (const [a, b] of [[0.18, 0.82], [0.82, 0.18]]) d.haut('#15181c', [[a - 0.05, 0.45], [a + 0.05, 0.45], [b + 0.05, 0.93], [b - 0.05, 0.93]]); // croix de Saint-André
        if (d.zone === 'fuselage') drapeau(d, 'ES', d.G.L * 0.6, d.G.yh + d.G.dh + d.G.R * 0.24, d.G.R * 0.22);
      } },
    JP: { t: nomPays('日本国  JAPAN', '#15181c', { k: 0.5, gras: 700, police: undefined, a: 0.4 }), imm: '#15181c',
      p(d) { d.fond(W); bande(d, '#b48a3c', [[-0.02, -0.14], [0.1, -0.03], [0.8, -0.03], [0.95, 0.15], [1.1, 0.6]], 0.07); bande(d, ROUGE, [[-0.02, -0.22], [0.1, -0.1], [0.8, -0.1], [0.95, 0.05], [1.1, 0.5]], 0.2); d.disque(ROUGE, [0.52, 0.55], 0.2); } },
    KR: { t: nomPays('대한민국  KOREA', '#1b2c66', { k: 0.5, gras: 700, police: undefined, a: 0.44 }), imm: '#1b2c66',
      p(d) { d.fond(W); d.fus(ROUGE, [[-0.1, 0.1], [0.02, -0.02], [0.2, -0.22], [0.32, -0.38], [0.2, -0.46], [0.05, -0.5], [-0.1, -0.55]], 0.08); bande(d, '#2a5caa', [[0.0, 0.06], [0.2, -0.12], [0.8, -0.1], [0.94, 0.1], [1.1, 0.5]], 0.1); drapDerive(d, 'KR', 0.52, 0.58, 0.24); } },
    TR: { t: nomPays('TÜRKİYE CUMHURİYETİ', '#c8202f', { k: 0.48, gras: 700, police: undefined }), imm: '#1d2531', moteur: W,
      p(d) { d.fond(W); d.fus('#d0121f', [[-0.1, -0.2], [0.04, -0.2], [0.3, -0.34], [0.62, -0.28], [0.78, 0.1], [0.9, 1.4], [LOIN, 1.4], [LOIN, -2], [-0.1, -2]], 0.08); d.derive('#d0121f'); if (d.zone === 'derive') croissant(d, ...d.G.F([0.46, 0.55]), (d.G.yt - d.G.yb) * 0.19, W, '#d0121f'); } },
    AE: { t: nomPays('UNITED ARAB EMIRATES', '#8a6d2f', { k: 0.4, a: 0.5 }), imm: '#1d2531',
      p(d) { d.fond(W); bande(d, ROUGE, [[-0.02, -0.16], [0.1, -0.08], [0.85, -0.06], [1.1, 0.4]], 0.09); bande(d, '#b48a3c', [[-0.02, -0.3], [0.1, -0.22], [0.85, -0.2], [1.1, 0.26]], 0.04); drapDerive(d, 'AE', 0.52, 0.55, 0.3); } },
    SA: { t: nomPays('KINGDOM OF SAUDI ARABIA', '#0f5a3c', { k: 0.42, a: 0.5 }), imm: '#0f5a3c',
      p(d) { d.fond('#f1efe6'); d.derive('#0f4f38'); d.ventre('#d9d2bc', -0.42); if (d.zone === 'derive') { const [s, y] = d.G.F([0.5, 0.6]), r = (d.G.yt - d.G.yb) * 0.12, { x } = d; x.strokeStyle = '#c9a646'; x.lineWidth = r * 0.16; for (const a of [-1.15, -0.6, 0, 0.6, 1.15]) { x.beginPath(); x.moveTo(s, y); x.quadraticCurveTo(s + Math.sin(a) * r * 0.9, y + r * 0.9, s + Math.sin(a) * r * 1.3, y + Math.cos(a) * r * 0.7); x.stroke(); } x.beginPath(); x.moveTo(s, y); x.lineTo(s, y - r * 1.1); x.stroke(); for (const k of [-1, 1]) { x.beginPath(); x.moveTo(s - k * r, y - r * 1.7); x.lineTo(s + k * r * 0.9, y - r * 1.1); x.stroke(); } } } },
    NL: { t: null, imm: W, ailette: '#f07d1a',
      p(d) { d.fond('#b9b5ad'); d.fus('#1b2440', [[0.62, -2], [0.76, -0.6], [0.88, 0.5], [0.92, 1.5], [LOIN, 1.5], [LOIN, -2]], 0.1); d.fus(W, [[0.585, -2], [0.725, -0.6], [0.845, 0.5], [0.885, 1.5], [0.92, 1.5], [0.88, 0.5], [0.76, -0.6], [0.62, -2]], 0.1); d.derive('#1b2440'); d.para(W, 0.22, 0.27); d.para('#f07d1a', 0.27, 0.33); if (d.zone === 'fuselage') drapeau(d, 'NL', d.G.L * 0.72, d.G.yh + d.G.dh + d.G.R * 0.2, d.G.R * 0.2); } },
    PL: { t: nomPays('REPUBLIC OF POLAND', ROUGE, { k: 0.48, gras: 700, police: undefined }), imm: '#1d2531', ailette: ROUGE,
      p(d) { d.fond(W); d.ventre(ROUGE, -0.46); d.fus(W, [[-0.1, -0.62], [1.1, -0.62], [1.1, -2], [-0.1, -2]]); for (let i = 0; i < 4; i++) d.para(ROUGE, 0.5 + i * 0.16, 0.56 + i * 0.16, -0.1 + i * 0.12, 1.2); drapDerive(d, 'PL', 0.36, 0.72, 0.14); } },
    CA: { t: nomPays('GOVERNMENT OF CANADA', '#1b2440', { k: 0.4, gras: 600, police: undefined, a: 0.5 }), imm: '#1b2440', moteur: '#1b2d5c', cocarde: ['CA', 0.2, -0.45, 0.2],
      p(d) { d.fond(W); d.fus('#1b2d5c', [[-0.1, -0.35], [0.05, -0.28], [0.3, -0.3], [0.65, -0.32], [0.8, -0.1], [0.92, 0.5], [1, 1.4], [LOIN, 1.4], [LOIN, -2], [-0.1, -2]], 0.08); d.fus(W, [[0.5, -2], [0.72, -0.9], [0.86, -0.2], [0.98, 0.6], [LOIN, 0.9], [LOIN, -2]], 0.1); bande(d, ROUGE, [[-0.02, -0.26], [0.05, -0.2], [0.3, -0.22], [0.65, -0.24], [0.8, -0.02], [0.92, 0.58], [1, 1.4]], 0.07); d.para('#1b2d5c', 0.72, 2); d.para(ROUGE, 0.66, 0.72); drapDerive(d, 'CA', 0.32, 0.62, 0.15); } },
    KW: { t: nomPays('STATE OF KUWAIT', '#1d3f7a', { k: 0.55 }), imm: '#1d3f7a',
      p(d) { d.fond(W); for (const [c, h] of [['#2a7fc4', -0.06], ['#2a7fc4', -0.2]]) bande(d, c, [[-0.02, h - 0.08], [0.1, h], [0.85, h], [1.1, h + 0.4]], 0.07); drapDerive(d, 'KW', 0.52, 0.62, 0.22); } },
    BH: { t: nomPays('مملكة البحرين', ROUGE, { k: 0.5, gras: 700, police: undefined, a: 0.4 }), imm: '#1d2531',
      p(d) { d.fond('#f5f1ea'); bande(d, ROUGE, [[-0.02, -0.12], [0.1, -0.05], [0.85, -0.03], [1.1, 0.4]], 0.07); bande(d, '#b48a3c', [[-0.02, -0.24], [0.1, -0.17], [0.85, -0.15], [1.1, 0.28]], 0.04); d.haut(ROUGE, [[-0.4, 0.42], [1.4, 0.42], [1.4, 0.82], [-0.4, 0.82]]); d.haut('#f5f1ea', [[-0.4, 0.4], [0.35, 0.4], [0.5, 0.46], [0.35, 0.5], [0.5, 0.56], [0.35, 0.6], [0.5, 0.66], [0.35, 0.7], [0.5, 0.76], [0.35, 0.84], [-0.4, 0.84]]); } },
    TM: { t: nomPays('Turkmenistan', '#12804a', { k: 0.6, gras: 700, police: undefined, a: 0.4 }), imm: '#12804a', p(d) { d.fond(W); d.derive('#12935a'); if (d.zone === 'derive') { const [s, y] = d.G.F([0.5, 0.55]), r = (d.G.yt - d.G.yb) * 0.17; d.rond(W, [s, y], r); d.rond('#12935a', [s + r * 0.3, y + r * 0.2], r * 0.78); } } },
    AZ: { t: nomPays('AZERBAIJAN', W, { k: 0.7, gras: 600, a: 0.6, esp: 0.12 }), imm: W, moteur: W,
      p(d) { d.fond(['#1a3f94', '#101d55', [0, 0], [1, 0]]); d.ventre(W, -0.55); for (let i = 0; i < 5; i++) d.haut('#7fb2e6', [[-0.6, -0.1 + i * 0.2], [1.6, 0.12 + i * 0.2], [1.6, 0.18 + i * 0.2], [-0.6, -0.08 + i * 0.2]]); } },
    IL: { t: nomPays('מדינת ישראל   STATE OF ISRAEL', W, { k: 0.32, gras: 600, police: undefined, a: 0.46, dy: 0.2 }), imm: '#1f5fb5',
      p(d) { d.fond(W); d.fus('#2a86dd', [[-0.1, -0.2], [0.1, -0.05], [0.4, 0.12], [0.7, 0.35], [0.86, 0.6], [1.1, 0.62], [LOIN, 2], [-0.1, 2]], 0.08); d.derive('#1f6fca'); if (d.zone === 'derive') { const [s, y] = d.G.F([0.5, 0.62]), r = (d.G.yt - d.G.yb) * 0.14, { x } = d; x.strokeStyle = W; x.lineWidth = r * 0.2; for (const e of [0, Math.PI]) { x.beginPath(); for (let i = 0; i < 3; i++) x.lineTo(s + Math.sin(e + i * 2.094) * r, y + Math.cos(e + i * 2.094) * r); x.closePath(); x.stroke(); } } } },
    RU: { t: nomPays('РОССИЯ', ROUGE, { k: 0.8, gras: 700, a: 0.4 }), imm: '#1b2c66',
      p(d) { d.fond(W); d.ventre('#c9ced4', -0.6); bande(d, '#1f4fa8', [[-0.02, -0.2], [0.12, -0.14], [0.8, -0.1], [0.92, 0.15], [1.1, 0.75]], 0.12); bande(d, ROUGE, [[-0.02, -0.32], [0.12, -0.26], [0.8, -0.22], [0.92, 0.03], [1.1, 0.63]], 0.12); drapDerive(d, 'RU', 0.52, 0.66, 0.24); } },
    AR: { t: nomPays('REPÚBLICA ARGENTINA', '#1d3f7a', { k: 0.46, a: 0.5 }), imm: '#1d3f7a',
      p(d) { d.fond(W); d.fus('#4f9fd8', [[-0.1, 2], [0.06, 2], [0.1, 0.3], [0.2, -0.2], [0.5, -0.36], [0.2, -0.6], [-0.1, -0.7]], 0.08); d.fus('#4f9fd8', [[0.66, -2], [0.78, -0.4], [0.88, 0.5], [0.92, 1.4], [LOIN, 1.4], [LOIN, -2]], 0.1); d.para('#4f9fd8', -0.5, 0.12); d.para('#4f9fd8', 0.9, 2); if (d.zone === 'derive') etoile(d.x, '#e3a21f', ...d.G.F([0.52, 0.55]), (d.G.yt - d.G.yb) * 0.15, 16, 0.6); } },
    NG: { t: nomPays('FEDERAL REPUBLIC OF NIGERIA', '#3b2f22', { k: 0.4, a: 0.5 }), imm: '#3b2f22',
      p(d) { d.fond('#f5efe3'); for (const [c, k] of [['#6b4a26', 0], ['#b48a3c', -0.12], ['#3b2f22', -0.24]]) { bande(d, c, [[0.3, -1 + k], [0.5, -0.6 + k], [0.7, -0.2 + k], [0.88, 0.2 + k], [1.1, 0.8 + k]], 0.06); } for (const a of [0.1, 0.22, 0.34]) d.haut('#8a6632', [[-0.6, a - 0.2], [1.6, a + 0.12], [1.6, a + 0.17], [-0.6, a - 0.17]]); } },
    OM: { t: nomPays('SULTANATE OF OMAN', '#1d2531', { k: 0.42, a: 0.5 }), imm: '#1d2531',
      p(d) { d.fond(W); d.fus('#12804a', [[-0.1, -0.55], [0.12, -0.5], [0.4, -0.62], [0.8, -0.5], [1.1, 0.2], [1.1, 0.05], [0.8, -0.7], [0.4, -0.8], [0.12, -0.75], [-0.1, -0.8]], 0.08); d.fus(ROUGE, [[-0.1, 0.3], [0.03, 0.1], [0.1, -0.2], [0.25, -0.42], [0.12, -0.5], [-0.1, -0.55]], 0.08); d.haut(ROUGE, [[-0.5, 0.5], [1.6, 0.62], [1.6, 0.72], [-0.5, 0.6]]); d.haut('#12804a', [[-0.5, 0.34], [1.6, 0.46], [1.6, 0.56], [-0.5, 0.44]]); } },
    MA: { t: nomPays('المملكة المغربية', ROUGE, { k: 0.6, gras: 700, police: undefined, a: 0.4 }), imm: '#1d2531',
      p(d) { d.fond(W); bande(d, ROUGE, [[-0.02, -0.2], [0.1, -0.12], [0.85, -0.1], [1.1, 0.4]], 0.06); bande(d, '#12804a', [[-0.02, -0.3], [0.1, -0.22], [0.85, -0.2], [1.1, 0.3]], 0.05); if (d.zone === 'derive') { const [s, y] = d.G.F([0.5, 0.45]), r = (d.G.yt - d.G.yb) * 0.3, { x } = d; x.strokeStyle = ROUGE; x.lineWidth = r * 0.22; x.beginPath(); x.arc(s, y, r, 0.1, Math.PI - 0.1); x.stroke(); etoile(x, '#12804a', s, y, r * 0.55); } } },
    EG: { t: nomPays('جمهورية مصر العربية', '#1d2531', { k: 0.55, gras: 700, police: undefined, a: 0.4 }), imm: '#1d2531',
      p(d) { d.fond(W); bande(d, ROUGE, [[-0.02, -0.16], [0.1, -0.08], [0.85, -0.06], [1.1, 0.4]], 0.07); bande(d, '#15181c', [[-0.02, -0.28], [0.1, -0.2], [0.85, -0.18], [1.1, 0.28]], 0.05); d.haut(ROUGE, [[-0.5, 0.62], [1.6, 0.62], [1.6, 0.84], [-0.5, 0.84]]); d.haut('#15181c', [[-0.5, 0.2], [1.6, 0.2], [1.6, 0.4], [-0.5, 0.4]]); d.disque('#c9a646', [0.5, 0.51], 0.07); } },
    IN: { t: nomPays('भारत  INDIA', '#1d2531', { k: 0.62, a: 0.46 }), imm: '#1d2531', p(d) { d.fond(W); bande(d, '#b48a3c', [[-0.02, -0.2], [0.1, -0.12], [0.85, -0.1], [1.1, 0.35]], 0.05); drapDerive(d, 'IN', 0.52, 0.64, 0.2); } },
    BR: { t: nomPays('REPÚBLICA FEDERATIVA DO BRASIL', '#1d3f7a', { k: 0.4, a: 0.6, de: 0.36 }), imm: '#1d3f7a',
      p(d) { d.fond(W); d.ventre('#1d3f7a', -0.6); d.fus('#12804a', [[0.2, -2], [0.2, -0.6], [0.2, 0.2], [0.26, 1.4], [0.42, 1.4], [0.35, 0.2], [0.33, -0.6], [0.33, -2]], 0.08); d.fus('#f3b81f', [[0.33, -0.6], [0.35, 0.2], [0.42, 1.4], [0.5, 1.4], [0.4, 0.2], [0.37, -0.6]], 0.08); d.para('#12804a', -0.4, 0.14); d.para('#f3b81f', 0.14, 0.26); } },
    ZA: { t: nomPays('REPUBLIC OF SOUTH AFRICA', '#1d3f7a', { k: 0.42, a: 0.5 }), imm: '#1d3f7a', p(d) { d.fond(W); bande(d, '#2a5caa', [[-0.02, -0.2], [0.12, -0.12], [0.8, -0.1], [0.95, 0.15], [1.1, 0.6]], 0.06); bande(d, '#c9a646', [[-0.02, -0.28], [0.12, -0.2], [0.8, -0.18], [0.95, 0.07], [1.1, 0.5]], 0.04); } },
    KZ: { t: nomPays('QAZAQSTAN', '#1fa3b8', { k: 0.6, gras: 700, police: undefined, a: 0.36 }), imm: '#1fa3b8', p(d) { d.fond(W); d.haut('#2cb5c4', [[-0.6, 0.38], [1.6, 0.38], [1.6, 0.95], [-0.6, 0.95]]); if (d.zone === 'derive') etoile(d.x, '#f3c11b', ...d.G.F([0.5, 0.68]), (d.G.yt - d.G.yb) * 0.14, 16, 0.6); } },
    ID: { t: nomPays('REPUBLIK INDONESIA', ROUGE, { k: 0.5 }), imm: '#1d2531', ailette: ROUGE, p(d) { d.fond(W); bande(d, ROUGE, [[-0.02, -0.1], [0.1, 0.0], [0.85, 0.02], [1.1, 0.45]], 0.24); drapDerive(d, 'ID', 0.52, 0.68, 0.22); } },
    LY: { t: null, imm: '#1d2531', moteur: '#23272e', p(d) { d.fond(W); d.fus('#23272e', [[0.52, -2], [0.7, -0.4], [0.84, 0.4], [0.9, 1.4], [LOIN, 1.4], [LOIN, -2]], 0.1); d.derive('#1f6f9c'); d.disque('#c9a646', [0.5, 0.55], 0.13); d.disque('#1f6f9c', [0.5, 0.55], 0.09); } },
    CO: { t: nomPays('REPÚBLICA DE COLOMBIA', '#1d3f7a', { k: 0.5 }), imm: '#1d3f7a', p(d) { d.fond(W); d.ventre('#c9ced4', -0.45); bande(d, '#1d3f7a', [[-0.02, -0.28], [0.1, -0.2], [0.85, -0.18], [1.1, 0.2]], 0.07); drapDerive(d, 'CO', 0.52, 0.5, 0.2); } },
    UA: { t: nomPays('УКРАЇНА', '#2a6fc9', { k: 0.8, gras: 700, police: undefined, a: 0.36 }), imm: '#1d3f7a', p(d) { d.fond(W); bande(d, '#2a6fc9', [[-0.02, -0.2], [0.1, -0.12], [0.85, -0.1], [1.1, 0.4]], 0.07); bande(d, '#f7d117', [[-0.02, -0.27], [0.1, -0.19], [0.85, -0.17], [1.1, 0.33]], 0.07); drapDerive(d, 'UA', 0.5, 0.55, 0.26); } },
    // Avion américain prêté par le Qatar, repeint en blanc, rouge et bleu nuit
    US2: { t: nomPays('UNITED STATES OF AMERICA', '#14213d', { k: 0.6, de: 0.17, a: 0.72, esp: 0.06 }), imm: '#14213d',
      p(d) { d.fond(W); d.fus('#14213d', [[-0.1, -0.3], [0.1, -0.22], [0.8, -0.22], [0.95, 0], [1.1, 0.3], [1.1, -2], [-0.1, -2]], 0.06); bande(d, '#b8232f', [[-0.02, -0.18], [0.1, -0.08], [0.8, -0.08], [0.95, 0.14], [1.1, 0.46]], 0.15); bande(d, '#c9a646', [[-0.02, -0.15], [0.1, -0.05], [0.8, -0.05], [0.95, 0.17], [1.1, 0.49]], 0.03); drapDerive(d, 'US', 0.5, 0.6, 0.36); } },
    // C-32, C-37 et C-40 : transport des ministres et des généraux américains
    SAM: { t: nomPays('UNITED STATES OF AMERICA', '#1d2f5c', { k: 0.6, de: 0.14, a: 0.72, esp: 0.06 }), imm: '#1d2f5c', moteur: '#3d8fc4',
      p(d) { d.fond(W); const l = [[-0.1, 1.4], [0.015, 0.7], [0.05, 0.12], [0.12, -0.1], [0.3, -0.16], [0.75, -0.14], [0.88, 0.15], [0.96, 0.8], [1, 1.5]]; d.fus('#3d8fc4', [...l, [LOIN, 1.5], [LOIN, -2], [-0.1, -2]], 0.06); d.fus('#b9c0c7', [[0.3, -0.75], [0.8, -0.72], [1.1, -0.2], [1.1, -2], [0.3, -2]], 0.05); bande(d, '#c9a646', l, 0.05); d.haut('#3d8fc4', [[-1, -0.3], [0.6, -0.3], [0.3, 0.2], [0.12, 0.6], [0.05, 1], [-1, 1]], 0.06); drapDerive(d, 'US', 0.58, 0.62, 0.17); } },
  };
  ETATS.QA = null; // Qatar : même peinture que la compagnie
  const REGS_ETATS = [
    [/^25-33000$/, 'US2'], [/^(9[89]-000[1-4]|09-001[5-7]|97-040[01])$/, 'SAM'], [/^1[0-6]\+0\d$/, 'DE'], [/^F-RA(RF|F[A-Z])$/, 'FR'], [/^(ZZ336|G-GBNI)$/, 'GB'], [/^G-OATW$/, 'TITAN'], [/^(80-111[12]|20-110[12])$/, 'JP'], [/^(22-?001|10001)$/, 'KR'],
    [/^TC-(TRK|CAN|TUR|GAP|GVA|ATA|CBK|ANA|DAP)$/, 'TR'], [/^A6-PF[A-Z]$/, 'AE'], [/^HZ-HM/, 'SA'], [/^PH-GOV$/, 'NL'], [/^011[0-3]$/, 'PL'], [/^33000[12]$/, 'CA'], [/^9K-G/, 'KW'], [/^A9C-(HM|HAK|BAH)/, 'BH'], [/^EZ-A7/, 'TM'], [/^4K-AI0/, 'AZ'], [/^4X-ISR$/, 'IL'],
    [/^RA-960\d\d$/, 'RU'], [/^ARG-01$/, 'AR'], [/^5N-FG/, 'NG'], [/^A4O-(OMN|SO|HMS|AA)$/, 'OM'], [/^CN-(MV|AMH)/, 'MA'], [/^SU-(EGY|GG)/, 'EG'], [/^(K706\d|VT-AL[VW])$/, 'IN'], [/^(FAB)?2101$/, 'BR'], [/^ZS-RSA$/, 'ZA'], [/^UP-A2001$/, 'KZ'], [/^A-001$/, 'ID'], [/^5A-ON/, 'LY'], [/^FAC0001$/, 'CO'], [/^UR-ABA$/, 'UA'],
  ];

  // -------------------------------------------------------------------
  // Avions militaires : couleur d'après le type, insigne et nom d'après le pays
  // -------------------------------------------------------------------
  // Pays d'un avion militaire : chaque État a sa plage de codes d'identification (OACI)
  const PLAGES = [[0x300000, 0x33ffff, 'IT'], [0x340000, 0x37ffff, 'ES'], [0x380000, 0x3bffff, 'FR'], [0x3c0000, 0x3fffff, 'DE'], [0x400000, 0x43ffff, 'GB'], [0x440000, 0x447fff, 'AT'], [0x448000, 0x44ffff, 'BE'], [0x458000, 0x45ffff, 'DK'],
    [0x468000, 0x46ffff, 'GR'], [0x470000, 0x477fff, 'HU'], [0x480000, 0x487fff, 'NL'], [0x488000, 0x48ffff, 'PL'], [0x498000, 0x49ffff, 'CZ'], [0x4a0000, 0x4a7fff, 'RO'], [0x4b0000, 0x4b7fff, 'CH'], [0x4b8000, 0x4bffff, 'TR'], [0x4d0000, 0x4d03ff, 'OTAN'],
    [0x738000, 0x73ffff, 'IL'], [0x7c0000, 0x7fffff, 'AU'], [0x800000, 0x83ffff, 'IN'], [0x840000, 0x87ffff, 'JP'], [0xa00000, 0xafffff, 'US'], [0xc00000, 0xc3ffff, 'CA'], [0x718000, 0x71ffff, 'KR']];
  const paysDe = (hex) => { const n = parseInt(hex, 16); return PLAGES.find(([a, b]) => n >= a && n <= b)?.[2]; };
  const ARMEES = { FR: "ARMÉE DE L'AIR", DE: 'LUFTWAFFE', GB: 'ROYAL AIR FORCE', IT: 'AERONAUTICA MILITARE', CA: 'ROYAL CANADIAN AIR FORCE', AU: 'ROYAL AUSTRALIAN AIR FORCE', NL: 'ROYAL NETHERLANDS AIR FORCE', TR: 'TÜRK HAVA KUVVETLERİ', OTAN: 'NATO   OTAN' };
  const HELICO = /^(H60|S70|H47|CH47|H64|H53S?|NH90|EC\d\d|AS\d\d|A1\d\d|B06|B212|B412|UH1|H1|TIGR|PUMA|GAZL|LYNX|WILD|EH10|S92|H\d{3})$/;
  const CHASSE = /^(F\d\d?\w?|FA18|EUFI|RFAL|M2000|MIR\d|GRIF|J39|SB39|TORN?|A10|SU\d\d|MG\d\d)$/;
  const ECOLE = /^(TEX2|T38|T45|HAWK|PC\d\w?|TUCA|AJET|ALPH|M34[56]|L39|L159|T34T?|K8|MB339)$/;
  const BLANCS = /^(GL|CL|F2TH|F900|FA|LJ|C[25][0-9]|C6[58]|C7|H25|BE40|ASTR|E35L|E5|PC24|PC12|B73|B75|A31|A32|A19|A20|A21|E1|D328|AT[47]|TBM|DHC6|SW|SR2|C1\d\d|P180|B190|D228|B748)/;
  // Teintes relevées sur des photos
  const TEINTES = { P8: '#c9ced1', E6: '#e6e9ea', E3TF: '#d3d7d8', E3CF: '#d3d7d8', C17: '#7d858b', C5M: '#7d858b', K35R: '#8b9298', R135: '#8b9298', C30J: '#737b80', C130: '#737b80', A400: '#8a9297', B762: '#858c92', V22: '#848c91', BE20: '#b3b9bd', B350: '#b3b9bd', Q4: '#666e72', B2: '#4b5258', Q9: '#a4abb0',
    F35: '#70777d', F22: '#7f878d', M2000: '#98a3aa', MIR2: '#98a3aa', F16: '#7f888e', F15: '#6d757c', F18: '#969ea4', FA18: '#969ea4', F18S: '#969ea4', EUFI: '#969ea3', RFAL: '#757e85', T38: '#7d858b', F5: '#8f979d', B52: '#4a4f54', B1: '#565d63', U2: '#1c1e21', A10: '#858d92', P3: '#a9b0b5', H53S: '#7a8287', H53: '#7a8287' };
  // Camouflages relevés sur des photos : taches plus sombres sur le fuselage, la dérive et le dessus des ailes
  // insigne = place de la cocarde sur le flanc (ces avions n'ont pas le nom de l'armée en grand)
  const CAMO_MIRAGE = {
    c: '#667986', radome: 0.142, insigne: [0.94, 0.5, 0.36, false],
    fus: [[[0.14, 3], [0.14, -2], [0.36, -2], [0.4, 0.1], [0.385, 0.45], [0.43, 0.7], [0.47, 3]], [[0.53, 3], [0.545, 0.8], [0.58, 0.45], [0.63, 0.35], [0.68, 0.55], [0.72, 0.85], [0.74, 3]], [[0.8, 3], [0.77, 0.75], [0.75, 0.4], [0.78, 0], [0.8, -2], [0.89, -2], [0.87, 0.1], [0.89, 0.5], [0.9, 0.8], [0.9, 3]]],
    der: [[[0.5, 1.02], [0.48, 0.8], [0.6, 0.55], [0.46, 0.32], [0.6, 0.1], [1.2, 0.05], [1.2, 0.55], [1.2, 1.02]], [[-0.3, -0.3], [0.1, -0.3], [0.2, 0.1], [-0.1, 0.24]]],
    aile: [[[-0.1, 0.25], [0.15, 0.3], [0.3, 0.45], [0.45, 0.42], [0.55, 0.6], [0.5, 0.85], [0.62, 1.15], [0.2, 1.15], [0.1, 0.8], [-0.1, 0.7]], [[0.58, -0.15], [0.7, 0.2], [0.84, 0.3], [0.96, -0.15]]],
  };
  const CAMOS = {
    M2000: CAMO_MIRAGE, MIR2: CAMO_MIRAGE,
    F22: {
      c: '#626a71', radome: 0.125, insigne: [0.42, -0.35, 0.24, true],
      fus: [[[0.38, 3], [0.4, 0.9], [0.46, 0.5], [0.55, 0.45], [0.6, 0.8], [0.62, 3]], [[0.72, 3], [0.74, 0.6], [0.82, 0.4], [0.9, 0.55], [0.92, 3]]],
      der: [[[0.2, 0.1], [0.3, 0.5], [0.42, 0.85], [0.6, 0.8], [0.62, 0.5], [0.75, 0.3], [0.7, 0.08]]],
      aile: [[[0.1, 0.15], [0.3, 0.14], [0.6, 0.16], [0.82, 0.2], [0.85, 0.5], [0.7, 0.62], [0.5, 0.6], [0.3, 0.7], [0.12, 0.62]]],
    },
  };
  function militaire(q, immat) {
    const t = String(q.type || ''), pays = q.pays || paysDe(q.hex) || null, heli = HELICO.test(t), chasse = CHASSE.test(t), ecole = ECOLE.test(t);
    // Au hangar, l'avion n'a pas d'immatriculation : q.pays et q.arme ('air', 'armee' ou 'marine') disent quelle armée peindre
    const us = pays === 'US', armee = us && q.arme === 'armee' || us && /^\d\d-\d{5}$/.test(immat) && (heli || /^(BE|B350|C12|DH8|C56|GLF|GL|CL|C27J|SW4|Q|DHC)/.test(t)), marine = us && (q.arme === 'marine' || /^\d{6}$/.test(immat)), gardes = us && /^\d{4}$/.test(immat), air = us && !armee && (q.arme === 'air' || /^\d\d-\d{4,5}$/.test(immat));
    const nomUs = armee ? 'UNITED STATES ARMY' : marine ? (/^(V22|C30J|C130|H53S?|AH1|UH1)$/.test(t) ? 'MARINES' : 'NAVY') : gardes ? 'U.S. COAST GUARD' : air ? 'U.S. AIR FORCE' : null;
    const patrouille = pays === 'DE' && t === 'P3'; // les P-3 allemands sont à la marine, pas à l'armée de l'air
    const nom = us ? (t === 'E6' ? null : nomUs) : patrouille ? 'MARINE' : ARMEES[pays], N2 = '#1d2531';
    // Gouvernements : jets et avions de ligne blancs
    if (us && air && /^(B737|GLF5|GLF6)$/.test(t) && parseInt(immat, 10) < 15) return ETATS.SAM;
    if (/^(IT|ES|DE)$/.test(pays) && /^(GL|F900|FA[57]|F2TH|A31|A320|A332|A359|C56)/.test(t) && !/^1[56]\+[1-9]/.test(immat)) return ETATS[pays];
    if (gardes) return { t: { mot: nom, c: '#1d2f5c', gras: 700, pos: 'haut', k: 0.5, a: 0.5, de: heli ? 0.45 : undefined }, imm: N2, base: W, aveugle: true,
      p(d) { d.fond(W); d.fus('#d8452a', [[0.17, -2], [0.25, 2], [0.31, 2], [0.23, -2]]); d.fus('#1d2f5c', [[0.24, -2], [0.32, 2], [0.335, 2], [0.255, -2]]); d.para('#d8452a', 0.3, 0.75); } };
    if (us && marine && (ecole || t === 'A119')) { // école de la marine américaine : blanc et rouge-orangé
      const O = '#e2491f';
      return { t: { mot: 'NAVY', c: N2, gras: 800, pos: 'haut', k: 0.75, de: 0.56, a: 0.74 }, imm: N2, base: W, stab: O, ailette: O, aveugle: true, cocarde: ['US', 0.5, 0.05, 0.36], boutAile: O, p(d) { d.fond(W); d.fus(O, [[-0.1, 2], [0.13, 2], [0.17, 0], [0.13, -2], [-0.1, -2]]); d.derive(O); d.para(W, 0.2, 0.34); } };
    }
    if (us && air && t === 'TEX2') return { t: { mot: 'U.S. AIR FORCE', c: W, gras: 700, pos: 'bas', k: 0.5, de: 0.24, a: 0.6, dy: 0.1 }, imm: N2, base: W, stab: W, aveugle: true, cocarde: ['US', 0.68, 0.05, 0.3],
      p(d) { d.fond(W); d.fus('#1b2f66', [[-0.1, 0.3], [0.2, 0.15], [0.5, -0.02], [0.8, -0.1], [1.1, 0.5], [1.1, -2], [-0.1, -2]], 0.08); d.derive(W); d.para('#1b2f66', 0.62, 2); drapDerive(d, 'US', 0.36, 0.62, 0.15); } };
    if (BLANCS.test(t) && !TEINTES[t] && !/^1[56]\+[1-9]/.test(immat) && !(us && /^(GLEX|D328|DHC6)$/.test(t))) return { t: null, imm: N2, cocarde: pays && pays !== 'OTAN' ? [pays, 0.68, 0.05, 0.22] : null, p(d) { d.fond(W); bande(d, '#8a9097', [[-0.02, -0.2], [0.1, -0.12], [0.85, -0.1], [1.1, 0.35]], 0.05); drapDerive(d, pays, 0.52, 0.6, 0.18); } };
    const olive = heli && !marine && !/^(H53S?|A139|EC\d\d)$/.test(t) && !(air && t === 'H60');
    const g = heli ? (olive ? '#4a4f40' : '#7e868b') : /^1[56]\+/.test(immat) ? '#c9ced0' : t === 'A332' || t === 'MRTT' ? ({ GB: '#dcdedb', FR: '#b3b9bd' }[pays] || '#a9b0b4') : TEINTES[t] || (ecole ? '#8f979c' : '#8b9399');
    const clair = clarte(g) > 0.7, encreNom = olive ? '#1c1f19' : clair ? '#2b323a' : '#2c3238', petit = heli || chasse || ecole;
    const camo = CAMOS[t], insigne = camo?.insigne;
    const radome = /^(K35R|R135|A400|E3TF|E3CF)$/.test(t) ? '#1d2126' : chasse ? '#656d74' : /^(C130|C30J)$/.test(t) ? '#4b5258' : null;
    return {
      gris: g, base: g, stab: g, ailette: g, moteur: g, camo, imm: encreNom, sobre: true, aveugle: !/^(A332|MRTT|A21N)$/.test(t),
      ailes: t === 'Q4' ? '#cfd3d4' : null, // Global Hawk : ailes blanches
      t: patrouille ? { mot: nom, c: encreNom, gras: 700, pos: 'haut', k: 0.34, de: 0.58, a: 0.74, dy: -0.25 } : nom && !insigne ? (t === 'P8' || (marine && !petit && t !== 'C30J') ? { mot: nom, c: encreNom, gras: 800, pos: 'plein', k: 0.42, dy: 0.2, de: 0.6, a: 0.72 }
        : { mot: nom, c: encreNom, gras: 600, pos: 'haut', k: petit ? 0.5 : 0.42, esp: 0.04, ...(heli ? { de: t === 'H47' ? 0.3 : 0.6, a: 0.9, dy: t === 'H47' ? 0 : -0.2 } : petit ? { de: 0.45, a: 0.8, k: 0.36, dy: -0.15 } : { a: 0.5 }) }) : null,
      cocarde: pays && pays !== 'OTAN' ? insigne ? [pays, ...insigne] : [pays, heli ? 0.52 : petit ? 0.4 : t === 'P8' ? 0.57 : 0.66, petit ? -0.1 : 0.02, petit ? 0.3 : 0.24, !clair] : null,
      p(d) {
        d.fond(g);
        if (camo) { for (const f of camo.fus) d.fus(camo.c, f, 0.12); for (const f of camo.der) d.haut(camo.c, f, 0.14); }
        if (chasse || t === 'T38') { d.fus('rgba(20,26,32,.16)', [[-0.1, 2], [-0.1, 0.45], [0.3, 0.3], [0.8, 0.4], [1.1, 0.5], [1.1, 2]], 0.08); d.ventre('rgba(255,255,255,.12)', -0.45); }
        if (radome && d.zone === 'fuselage') { const f = camo ? camo.radome : chasse ? 0.09 : (t === 'A400' && d.G.nez ? d.G.nez : d.G.R * 0.56) / d.G.L; /* A400M : bord du radar mesuré sur photo */ d.fus(radome, [[-0.1, 2], [f, 2], [f, -2], [-0.1, -2]]); }
        if (olive) d.fus('rgba(0,0,0,.12)', [[-0.1, -0.5], [1.1, -0.3], [1.1, -2], [-0.1, -2]]);
        if (!petit && d.zone === 'derive') drapDerive(d, pays, 0.5, 0.6, pays === 'GB' ? 0.1 : 0.11);
        if (t === 'K35R' && us) d.haut('rgba(29,37,49,.75)', [[-0.4, 0.86], [1.4, 0.86], [1.4, 0.94], [-0.4, 0.94]]);
      },
    };
  }

  // Avions présidentiels des États-Unis (VC-25, C-32, C-40)
  const ETATS_UNIS = {
    t: { mot: 'UNITED STATES OF AMERICA', c: '#14275c', police: 'Georgia, "Times New Roman", serif', gras: 600, k: 0.6, de: 0.17, a: 0.72, esp: 0.06 }, imm: '#14275c', moteur: '#6fb3d6',
    p(d) {
      d.fond(W);
      d.fus('#b9c0c7', [[-0.1, -2], [-0.1, -0.5], [0.9, -0.5], [LOIN, -0.2], [LOIN, -2]]);
      d.fus('#6fb3d6', [[-0.1, 2], [0.075, 2], [0.1, 0.55], [0.16, -0.02], [0.3, -0.12], [0.8, -0.1], [LOIN, 0.5], [LOIN, 0], [0.85, -0.5], [0.2, -0.5], [-0.1, -0.62]], 0.06);
      d.fus('#14275c', [[0.0, 0.0], [0.05, 0.55], [0.078, 2], [0.1, 2], [0.12, 0.6], [0.17, 0.06], [0.3, -0.05], [0.8, -0.04], [LOIN, 0.56], [LOIN, 0.5], [0.8, -0.1], [0.3, -0.12], [0.16, -0.02], [0.1, 0.2], [0.07, 0.1]], 0.05);
      d.derive(W);
      const [s, y] = d.G.F([0.5, 0.55]), h = (d.G.yt - d.G.yb) * 0.2, w = h * 1.9;
      if (d.zone === 'derive') { // drapeau, l'étoile toujours vers l'avant
        for (let i = 0; i < 13; i++) { d.x.fillStyle = i % 2 ? '#fff' : '#b22234'; d.x.fillRect(s - w / 2, y + h / 2 - ((i + 1) * h) / 13, w, h / 13); }
        d.x.fillStyle = '#2b3a74'; d.x.fillRect(s - w / 2, y + h / 2 - (7 * h) / 13, w * 0.4, (7 * h) / 13);
        for (let i = 0; i < 20; i++) d.rond('#fff', [s - w / 2 + w * 0.4 * ((i % 5) + 0.6) / 5.2, y + h / 2 - (7 * h) / 13 * ((i / 5 | 0) + 0.6) / 4.2], h * 0.018);
      }
    },
  };

  // -------------------------------------------------------------------
  // Détails communs à tous les avions
  // -------------------------------------------------------------------
  const arrondi = (x, s0, y0, s1, y1, r) => { x.beginPath(); if (x.roundRect) x.roundRect(s0, y0, s1 - s0, y1 - y0, r); else x.rect(s0, y0, s1 - s0, y1 - y0); };
  // Plus grande hauteur d'une seule couleur, sur la largeur w autour de s : { y : milieu, h : hauteur }
  function placeLibre(x, s, w, haut, bas) {
    const T = x.getTransform(), a = T.transformPoint(new DOMPoint(s - w / 2, haut)), b = T.transformPoint(new DOMPoint(s + w / 2, bas)), N = 48, M = 8;
    const c = toile(M, N).getContext('2d', { willReadFrequently: true });
    c.drawImage(x.canvas, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y), 0, 0, M, N);
    const q = c.getImageData(0, 0, M, N).data, lum = (i, j) => 0.3 * q[(i * M + j) * 4] + 0.59 * q[(i * M + j) * 4 + 1] + 0.11 * q[(i * M + j) * 4 + 2];
    let mieux = null;
    for (let i = 0; i < N; i++) {
      let n = i;
      for (; n < N; n++) { let ok = true; for (let j = 0; j < M; j++) if (Math.abs(lum(n, j) - lum(i, 0)) > 20) ok = false; if (!ok) break; }
      if (n > i && (!mieux || n - i > mieux.n)) mieux = { i, n: n - i };
      if (n > i) i = n - 1;
    }
    if (!mieux) return null;
    const v = (k) => (a.y < b.y ? haut + ((bas - haut) * k) / N : bas + ((haut - bas) * k) / N);
    return { y: v(mieux.i + mieux.n / 2), h: ((haut - bas) * mieux.n) / N };
  }
  // Hublot : cadre clair, vitre sombre, reflet ; ou store baissé
  function hublot(x, s, y, l, h, store) {
    if (l > h * 1.1) { // grands hublots ovales des Gulfstream : cerclés de métal, avec le ciel qui se reflète en haut
      const ovale = (c, a, b, dy = 0) => { x.fillStyle = c; x.beginPath(); x.ellipse(s, y + dy, a, b, 0, 0, 7); x.fill(); };
      ovale('rgba(120,127,136,.75)', l / 2 + 0.05, h / 2 + 0.05); ovale('rgba(222,226,231,.95)', l / 2 + 0.032, h / 2 + 0.032); ovale(store ? '#8b929b' : '#141b26', l / 2, h / 2);
      if (!store) ovale('rgba(120,150,185,.32)', l * 0.38, h * 0.22, h * 0.2);
      return;
    }
    x.fillStyle = 'rgba(214,219,225,.9)'; arrondi(x, s - l / 2 - 0.035, y - h / 2 - 0.035, s + l / 2 + 0.035, y + h / 2 + 0.035, l / 2); x.fill();
    x.fillStyle = store ? '#8b929b' : '#141b26'; arrondi(x, s - l / 2, y - h / 2, s + l / 2, y + h / 2, l * 0.46); x.fill();
    if (!store) { x.fillStyle = 'rgba(120,150,185,.32)'; arrondi(x, s - l * 0.36, y + h * 0.06, s + l * 0.36, y + h * 0.42, l * 0.3); x.fill(); }
  }
  // Clarté de la peinture en plusieurs points [s, y] : lue d'un seul coup, c'est bien plus rapide
  function tons(x, pts) {
    if (!pts.length) return [];
    const l = toile(pts.length, 1).getContext('2d', { willReadFrequently: true }), M = x.getTransform();
    pts.forEach((q, i) => { const p = M.transformPoint(new DOMPoint(...q)); l.drawImage(x.canvas, p.x, p.y, 1, 1, i, 0, 1, 1); });
    const q = l.getImageData(0, 0, pts.length, 1).data; return pts.map((_, i) => (0.3 * q[i * 4] + 0.59 * q[i * 4 + 1] + 0.11 * q[i * 4 + 2]) / 255);
  }
  function details(d, o, immat) {
    const { x, G, cote } = d, { L, H, B, R, hub, yh, dh } = G, por = G.por.filter((p) => !p[6] || p[6] === cote); // à droite, les portes de service sont souvent plus petites
    // Dessous un peu sali, dessus un peu plus clair
    const om = x.createLinearGradient(0, B, 0, B * 0.35);
    om.addColorStop(0, 'rgba(70,60,50,.16)'); om.addColorStop(1, 'rgba(70,60,50,0)');
    x.fillStyle = om; x.fillRect(0, B - 3, L, 3 + B * -0.65);
    // Joints des tôles et bord du radôme
    x.strokeStyle = 'rgba(40,50,62,.13)'; x.lineWidth = 0.022; x.beginPath();
    for (let s = G.cock + R; s < L * 0.95; s += R * 1.9) { x.moveTo(s, B - 2); x.lineTo(s, H + 2); }
    for (const y of [H * 0.66, B * 0.42]) { x.moveTo(G.cock + R * 0.6, y); x.lineTo(L * 0.83, y); }
    x.stroke();
    x.strokeStyle = 'rgba(40,50,62,.3)'; x.beginPath(); const nez = G.nez ?? R * 0.52; x.moveTo(nez, B - 2); x.quadraticCurveTo(nez + R * 0.08, 0, nez, H); x.stroke();
    // Hublots
    if (!o.cargo && !o.sobre && !o.aveugle || o.sobre && !o.aveugle) {
      for (const [de, a, y, l, h, pas, sauf, listeG, listeD] of hub) {
        const liste = cote === 'd' && listeD || listeG; // sur certains avions, les deux côtés diffèrent
        for (let i = 0, s = liste ? liste[0] : de; liste ? i < liste.length : s <= a; i++, s = liste ? liste[i] : s + pas) { // positions relevées une par une, ou pas régulier
          if (sauf.some(([p, q]) => s > p && s < q) || por.some(([p, q, y0, y1]) => s > p - l * 0.7 && s < q + l * 0.7 && y > y0 && y < y1)) continue;
          hublot(x, s, y, l, h, ((i * 7919 + (cote === 'g' ? 3 : 8)) % 13) < 2); // quelques stores baissés
        }
      }
    }
    if (o.cocarde) { const [pays, f, h, r, doux] = o.cocarde, [cs, cy] = [f * L, h >= 0 ? h * H : -h * B]; cocarde(x, pays, cs, cy, r * R, doux); }
    // Portes, issues de secours et soutes : le joint est foncé sur une peinture claire, clair sur une peinture sombre
    const visibles = por.filter((p) => !(o.cargo && (p[4] === 1 || p[0] > L * 0.2))), clartes = tons(x, visibles.map(([s0, s1, y0, y1]) => [(s0 + s1) / 2, lerp(y0, y1, 0.22)]));
    visibles.forEach(([s0, s1, y0, y1, t, pen = 0, , pf], i) => { // pf : hublot propre à cette porte (0 = sans hublot)
      const [fu, fdy, fl, fh] = pf || G.pf || [0.5, 0.02, 0.2, 0.27], fr = Math.min(fl, fh) / 2;
      const f = clartes[i] > 0.42, trait = f ? 'rgba(38,46,60,.6)' : 'rgba(232,236,241,.62)', yv = borne(yh, y0 + 0.3, y1 - 0.3);
      x.save(); x.transform(1, 0, pen, 1, -pen * yv, 0); // porte un peu penchée quand le fuselage s'amincit
      x.strokeStyle = trait; x.lineWidth = t === 1 ? 0.03 : 0.036; arrondi(x, s0, y0, s1, y1, t === 1 ? 0.13 : 0.15); x.stroke();
      if (t === 1) { if (!o.cargo && !o.aveugle && hub.length) hublot(x, (s0 + s1) / 2, yh, hub[0][3], hub[0][4], false); }
      else {
        const sv = lerp(s0, s1, fu);
        x.fillStyle = f ? 'rgba(190,196,203,.8)' : 'rgba(225,229,234,.7)'; arrondi(x, sv - fl / 2 - 0.03, yv + fdy - fh / 2 - 0.03, sv + fl / 2 + 0.03, yv + fdy + fh / 2 + 0.03, fr + 0.03); if (pf !== 0) x.fill();
        x.fillStyle = '#141b26'; arrondi(x, sv - fl / 2, yv + fdy - fh / 2, sv + fl / 2, yv + fdy + fh / 2, fr); if (pf !== 0) x.fill();
        x.strokeStyle = f ? 'rgba(38,46,60,.45)' : 'rgba(232,236,241,.5)'; x.lineWidth = 0.018; const sp = lerp(s0, s1, fu > 0.5 ? 0.3 : 0.7); arrondi(x, sp - 0.13, yv - 0.42, sp + 0.13, yv - 0.3, 0.05); x.stroke(); // poignée
        x.fillStyle = 'rgba(70,77,86,.75)'; arrondi(x, s0 - 0.05, y0 - 0.1, s1 + 0.05, y0 - 0.045, 0.027); x.fill(); // tôle du seuil, où s'appuie la passerelle
      }
      x.restore();
    });
    if (G.plq && !o.camo) { // plaque de métal où l'empennage s'enfonce dans le fuselage : il pivote, la peinture n'y tiendrait pas
      const P = G.plq, m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; x.beginPath(); x.moveTo(...m(P[P.length - 1], P[0])); P.forEach((p, i) => x.quadraticCurveTo(...p, ...m(p, P[(i + 1) % P.length]))); x.closePath();
      x.fillStyle = '#a9afb5'; x.fill(); x.strokeStyle = 'rgba(38,46,60,.5)'; x.lineWidth = 0.03; x.stroke();
    }
    x.strokeStyle = 'rgba(38,46,60,.42)'; x.lineWidth = 0.028;
    if (R > 1.5 && hub.length) for (const [s0, s1, y0, y1, c = 'd'] of G.sou || [G.avant + R * 1.5, L * 0.69].map((f) => [f, f + R * 0.95, B * 0.82, B * 0.22])) if (c === cote) { arrondi(x, s0, y0, s1, y1, 0.1); x.stroke(); } // les grandes portes de soute sont à droite, celle du vrac parfois à gauche
    // Petites trappes, prises et évacuations, à peine visibles
    if (R > 1.5 && hub.length && !o.camo) {
      x.lineWidth = 0.016; x.strokeStyle = 'rgba(38,46,60,.3)';
      for (const [s, y, l, h] of [[G.cock * 0.72, B * 0.3, 0.24, 0.2], [G.avant + 1.3, B * 0.62, 0.34, 0.2], [L * 0.32 - 1, B * 0.5, 0.3, 0.24], [L * 0.62, B * 0.55, 0.4, 0.26], [L * 0.7, B * 0.34, 0.26, 0.26], [L * 0.8, B * 0.3, 0.3, 0.22]]) { arrondi(x, s, y, s + l, y + h, 0.05); x.stroke(); }
      x.fillStyle = 'rgba(28,33,41,.62)'; arrondi(x, G.avant + 1.38, B * 0.62 + 0.06, G.avant + 1.56, B * 0.62 + 0.14, 0.04); x.fill();
      x.fillStyle = 'rgba(120,126,133,.5)'; for (const s of [G.cock * 0.86, G.cock + 0.5]) { x.beginPath(); x.arc(s, B * 0.42, 0.05, 0, 7); x.fill(); } // prises de pression
    }
    if (o.cargo && cote === 'g' && R > 1.2) { const s = G.avant + R * 1.1; x.lineWidth = 0.04; arrondi(x, s, yh - dh - R * 0.42, s + R * 1.8, Math.min(H * 0.84, G.y2 || 99), 0.12); x.stroke(); }
    // Immatriculation, à l'arrière sous les hublots
    if (immat && !G.imo && o.imm !== false) {
      const m = mot(immat, '#000', { gras: 600, esp: 0.02 });
      let h = 0.36 * Math.sqrt(Math.max(0.6, R / 2)) * (R < 1.2 ? 0.8 : 1), w = (h * m.width) / m.height;
      const derniere = por.filter((p) => p[4] !== 1 && p[0] > L * 0.6).map((p) => p[0]);
      let s = Math.min(L * 0.78, ...derniere, G.arr || 99) - 0.5 - w / 2, y = yh - dh - 0.42 - h / 2;
      if (R < 1.25 && (!G.mot || G.fin) && !o.gris && !o.cocarde) { // petits avions et hélicoptères : grandes lettres sur l'arrière du fuselage
        s = L * 0.755; const e = G.haut(s) - G.bas(s); h = Math.min(0.32, e * 0.62); w = (h * m.width) / m.height;
        s = Math.max(s, (G.fin || 0) + 0.25 + w / 2); y = (G.haut(s) + G.bas(s)) / 2; // toujours derrière la dernière vitre
        const libre = placeLibre(x, s, w, G.haut(s), G.bas(s)); // les lettres ne mordent pas sur les filets de couleur
        if (libre && libre.h > h * 0.6) { const k = Math.min(1, (libre.h * 0.8) / h); h *= k; w *= k; y = libre.y; }
      }
      const p = x.getTransform().transformPoint(new DOMPoint(s, y)), loupe = toile(1, 1).getContext('2d', { willReadFrequently: true }); // couleur du fuselage à cet endroit
      loupe.drawImage(x.canvas, p.x, p.y, 1, 1, 0, 0, 1, 1);
      const q = loupe.getImageData(0, 0, 1, 1).data, f = (0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2]) / 255;
      const c = o.imm && Math.abs(clarte(o.imm) - f) > 0.3 ? o.imm : f > 0.5 ? '#1d2531' : '#f4f6f8';
      d.pose(mot(immat, c, { gras: 600, esp: 0.02 }), s, y, w, h, 'lu');
    }
  }
  function detailsDerive(d) { // gouverne : ses bords se voient toujours un peu
    const { x, G } = d, P = (u, v) => G.F([u, v]);
    x.strokeStyle = 'rgba(30,38,50,.34)'; x.lineWidth = 0.035; x.beginPath();
    x.moveTo(...P(0.69, 0.03)); x.lineTo(...P(0.66, 0.95)); x.moveTo(...P(0.69, 0.03)); x.lineTo(...P(1.05, 0.03)); x.moveTo(...P(0.66, 0.95)); x.lineTo(...P(1.05, 0.95)); x.stroke();
    x.strokeStyle = 'rgba(30,38,50,.14)'; x.lineWidth = 0.025; x.beginPath(); x.moveTo(...P(0.11, -0.02)); x.lineTo(...P(0.13, 1)); x.stroke();
  }

  // Aile : becs, volets, ailerons et aérofreins
  function peinsAile(x, plan, dessus, o) {
    const { ail } = plan, X = ail[ail.length - 1][0], x0 = ail[0][0];
    const P = (e, c) => { const q = x0 + (X - x0) * e, a = lis(ail, q); return [q, a + (lis(ail, q, 2) - a) * c]; };
    const zone = (c, e0, e1, c0, c1, n = 6) => {
      x.beginPath();
      for (let i = 0; i <= n; i++) { const p = P(e0 + ((e1 - e0) * i) / n, c0); i ? x.lineTo(...p) : x.moveTo(...p); }
      for (let i = n; i >= 0; i--) x.lineTo(...P(e0 + ((e1 - e0) * i) / n, c1));
      x.closePath(); if (c) { x.fillStyle = c; x.fill(); }
    };
    const gris = o.ailes || o.gris, base = gris ? gris : dessus ? '#a9afb7' : '#b3b9c0';
    x.fillStyle = base; x.fillRect(-2, -99, X + 60, 300);
    if (o.camo && dessus) for (const f of o.camo.aile) { // taches de camouflage, sous les traits des volets
      const p = f.map(([e, c]) => P(e, c)), n = p.length;
      x.fillStyle = o.camo.c; x.beginPath(); x.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
      p.forEach((a, i) => { const b = p[(i + 1) % n]; x.quadraticCurveTo(...a, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
      x.fill();
    }
    const piece = (c) => (o.camo ? null : gris || c); // camouflage : volets et becs seulement tracés
    x.lineWidth = 0.03; x.strokeStyle = 'rgba(38,44,54,.42)';
    if (!o.sobre) zone(dessus ? '#b9bfc6' : '#bfc5cb', 0.02, 0.97, 0.13, 0.62);
    zone(piece('#cdd2d7'), 0.1, 0.98, -0.05, 0.1); x.stroke(); // becs en métal clair
    for (const e of [0.26, 0.42, 0.58, 0.74, 0.88]) { x.beginPath(); x.moveTo(...P(e, -0.05)); x.lineTo(...P(e, 0.1)); x.stroke(); }
    for (const [a, b] of [[0.03, 0.31], [0.315, 0.72]]) { zone(piece(dessus ? '#a1a8b0' : '#abb1b9'), a, b, 0.74, 1.05); x.stroke(); } // volets
    zone(piece(dessus ? '#b4bac1' : '#b9bfc6'), 0.76, 0.94, 0.74, 1.05); x.stroke(); // aileron
    if (o.boutAile) zone(o.boutAile, 0.72, 1.05, -0.1, 1.1);
    o.aile?.(zone, dessus); // livrées spéciales : couleurs propres à l'aile
    if (o.cocarde && o.gris && o.cocarde[0] !== 'US' && X > 4) { const [q, a] = P(0.72, 0.45), [, b] = P(0.72, 1), [, c] = P(0.72, 0); cocarde(x, o.cocarde[0], q, a, Math.min(0.9, (b - c) * 0.26), o.cocarde[4]); }
    if (X < 8) return; // petite aile : pas d'aérofreins ni de trappes visibles
    if (dessus) for (const [a, b] of [[0.1, 0.27], [0.33, 0.42], [0.42, 0.51], [0.51, 0.6], [0.6, 0.69]]) { zone(gris || '#adb3bb', a, b, 0.6, 0.735); x.stroke(); }
    else { x.strokeStyle = 'rgba(38,44,54,.17)'; x.lineWidth = 0.022; for (let e = 0.08; e < 0.93; e += 0.055) { const [a, b] = P(e, 0.38); x.beginPath(); x.ellipse(a, b, 0.26, 0.17, 0, 0, 7); x.stroke(); } } // trappes des réservoirs
    x.strokeStyle = 'rgba(38,44,54,.2)'; x.lineWidth = 0.022;
    for (const c of [0.3, 0.46]) { x.beginPath(); x.moveTo(...P(0.02, c)); x.lineTo(...P(0.97, c)); x.stroke(); }
    for (const e of [0.18, 0.36, 0.54, 0.7, 0.85]) { x.beginPath(); x.moveTo(...P(e, 0.1)); x.lineTo(...P(e, 0.6)); x.stroke(); }
  }
  // Réacteur : capots et inverseur de poussée
  function peinsMoteur(x, [l, dia], o, cote) {
    const c = o.moteur || W;
    x.fillStyle = c; x.fillRect(-1, -dia, l + 2, 2 * dia);
    const g = x.createLinearGradient(0, -dia * 0.5, 0, -dia * 0.1);
    g.addColorStop(0, 'rgba(60,52,45,.2)'); g.addColorStop(1, 'rgba(60,52,45,0)'); x.fillStyle = g; x.fillRect(-1, -dia, l + 2, dia);
    x.strokeStyle = clarte(c) > 0.35 ? 'rgba(38,46,60,.45)' : 'rgba(225,230,238,.4)'; x.lineWidth = 0.03;
    for (const u of [0.2, 0.64]) { x.beginPath(); x.moveTo(u * l, -dia); x.lineTo(u * l, dia); x.stroke(); }
    x.lineWidth = 0.016; arrondi(x, l * 0.27, dia * 0.02, l * 0.35, dia * 0.11, 0.04); x.stroke(); x.beginPath(); x.moveTo(l * 0.2, -dia * 0.36); x.lineTo(l * 0.64, -dia * 0.36); x.stroke();
    // Étiquettes de sécurité, en bas du capot : verrous, « ne pas approcher », point d'huile
    const yv = -dia * 0.24; for (const [u, t] of [[0.36, 0], [0.42, 1], [0.48, 2]]) {
      if (t === 1) { x.fillStyle = '#f3f4f5'; x.beginPath(); x.arc(u * l, yv, 0.06, 0, 7); x.fill(); x.strokeStyle = '#c8102e'; x.lineWidth = 0.014; x.stroke(); }
      else { x.fillStyle = t ? '#c8102e' : '#f3f4f5'; x.fillRect(u * l - 0.05, yv - 0.045, 0.1, 0.09); x.strokeStyle = 'rgba(38,46,60,.5)'; x.lineWidth = 0.01; x.strokeRect(u * l - 0.05, yv - 0.045, 0.1, 0.09); }
    }
    if (o.surMoteur) { const im = mot(o.surMoteur[0], o.surMoteur[1], o.surMoteur[2] || {}), h = Math.min(dia * 0.26, (l * 0.5 * im.height) / im.width), w = (h * im.width) / im.height; x.save(); x.translate(l * 0.46, dia * 0.22); x.scale(cote === 'd' ? -1 : 1, -1); x.drawImage(im, -w / 2, -h / 2, w, h); x.restore(); }
  }

  // -------------------------------------------------------------------
  // Choix de la livrée et fabrication des images
  // -------------------------------------------------------------------
  // q = { code : trois lettres de la compagnie, immat, militaire, cargo, type }
  // Livrée spéciale de cet avion (speciales.js), avec la compagnie qui le fait voler
  let dessinSpecial = null;
  function speciale(q) {
    const s = window.SPECIALES?.trouve(q.immat, q.indicatif, q.type);
    if (!s) return null;
    dessinSpecial ||= SPECIALES.dessins({ W, LIV, mot, titre, queue, vague, bande, etoile, feuille, kangourou });
    const o = dessinSpecial(s.dessin);
    return o ? { o, iata: o.logo ?? LIV[s.cie]?.logo ?? window.AIRLINE_IATA?.[s.cie], code: s.cie } : null;
  }
  function choix(q) {
    const spe = speciale(q);
    if (spe) return spe;
    const immat = String(q.immat || '').toUpperCase();
    if (/^(82-8000|92-9000)$/.test(immat)) return { o: ETATS_UNIS };
    const etat = REGS_ETATS.find(([r]) => r.test(immat))?.[1] || (q.code === 'RSD' ? 'RU' : q.etat === 'TR' ? 'TR' : null);
    if (etat) return { o: ETATS[etat] };
    if (q.militaire && !/^A7-/.test(immat)) return { o: militaire(q, immat) };
    if (/^A7-H/.test(immat)) q = { ...q, code: 'QTR' }; // vol de l'émir du Qatar
    let code = (partagee(q.code) && regionale(immat, q.photo)) || PAREIL[q.code] || q.code;
    // Alaska : ses Boeing 787 ont une livrée à part, et les avions venus d'Hawaiian gardent la leur
    if (code === 'ASA') code = /^B78/.test(q.type) ? 'ASA787' : /^N\d+HA$/.test(immat) ? 'HAL' : code;
    const l = LIV[code];
    if (l) return { o: q.cargo && !l.cargo ? { ...l, cargo: true } : l, iata: l.logo ?? window.AIRLINE_IATA?.[code], code };
    const iata = window.AIRLINE_IATA?.[q.code];
    if (iata) return { iata, auto: true };
    const o = prive(q.teinte || immat, q.type); // teinte : couleurs choisies au hangar, sans immatriculation inventée
    return { o: q.nom ? { ...o, cargo: q.cargo, t: { mot: q.nom, c: o.imm, gras: 700, pos: 'plein', k: 0.4, dy: 0.36, a: 0.42 } } : o }; // compagnie connue seulement de nom
  }
  // Renvoie tout de suite les images (nom écrit simplement), puis les repeint quand le logo est arrivé
  function peins(THREE, plan, q, { maxi = 4096, net = 1, change } = {}) {
    if (plan.peau) return CHASSEURS.peins(THREE, plan, q, { maxi, net, pays: q.pays || paysDe(q.hex) || null }); // avions de combat détaillés : chasse.js
    const G = mesures(plan), sel = choix(q), { boites } = plan;
    const K = Math.min(105 * net, (maxi - 4) / G.L); // points par mètre
    const C = {};
    const zone = (nom, w, h) => { C[nom] = toile(Math.min(maxi, w), Math.min(maxi, h)); };
    if (boites.fuselage) { const [s0, y0, s1, y1] = boites.fuselage; zone('fuselage', (s1 - s0) * K, ((y1 - y0) * K * 2) / (1 - 2 * MARGE)); }
    if (boites.derive) { const [s0, y0, s1, y1] = boites.derive, k = Math.min(150 * net, 1400 / (s1 - s0)); zone('derive', (s1 - s0) * k, ((y1 - y0) * k * 2) / (1 - 2 * MARGE)); }
    if (boites.aile && plan.ail) { const [, s0, X, s1] = boites.aile, k = Math.min(75 * net, 1600 / Math.max(X, s1 - s0)); zone('aile', X * k, ((s1 - s0) * k * 2) / (1 - 2 * MARGE)); }
    if (plan.mot) { const k = Math.min(150 * net, 768 / plan.mot[0]); zone('moteur', plan.mot[0] * k, (plan.mot[1] * 1.06 * k * 2) / (1 - 2 * MARGE)); }
    // Dessine les deux moitiés d'une image dans un repère en mètres : [gauche, haut, droite, bas]
    const moities = (c, [g, h, dr, b], f) => {
      const x = c.getContext('2d');
      for (const i of [0, 1]) {
        x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
        x.beginPath(); x.rect(0, (i * c.height) / 2, c.width, c.height / 2); x.clip();
        const ky = ((c.height / 2) * (1 - 2 * MARGE)) / (b - h);
        x.setTransform(c.width / (dr - g), 0, 0, ky, (-g * c.width) / (dr - g), (c.height / 2) * (i + MARGE) - h * ky);
        f(x, i ? 'd' : 'g');
        x.restore();
      }
    };
    const dessine = (img) => {
      const o = sel.auto ? automatique(img, q.cargo) : sel.o;
      for (const nom of ['fuselage', 'derive']) {
        if (!C[nom]) continue;
        const [s0, y0, s1, y1] = boites[nom];
        moities(C[nom], [s0, y1, s1, y0], (x, cote) => {
          const d = pinceau(x, G, nom, cote, img);
          d.vitres = G.hub.length > 0 && !o.cargo && !o.aveugle; // des hublots seront dessinés
          o.p(d);
          if (nom === 'derive') return detailsDerive(d);
          if (o.t) {
            const t = Array.isArray(o.t) ? { l: o.t } : o.t;
            const nomCie = t.mot || (window.AIRLINES?.[sel.code || q.code] || '').replace(/ \(.*/, '');
            const im = t.im ? t.im() : t.l && img ? d.logo(t.l[0], t.l[1], t.c) : nomCie ? mot(nomCie, t.c || '#1d2531', t) : null;
            titre(d, im, t);
          }
          details(d, o, q.immat);
        });
      }
      if (C.aile) { const [, s0, X, s1] = boites.aile; moities(C.aile, [0, s0, X, s1], (x, cote) => peinsAile(x, plan, cote === 'g', o)); }
      if (C.moteur) { const [l, dia] = plan.mot; moities(C.moteur, [0, dia * 0.53, l, -dia * 0.53], (x, cote) => peinsMoteur(x, plan.mot, plan.imo && q.immat && !o.surMoteur ? { ...o, surMoteur: [q.immat, clarte(o.moteur || W) > 0.5 ? '#1d2531' : '#f4f6f8', { gras: 600, esp: 0.02 }] } : o, cote)); }
      return { ailette: (typeof o.ailette === 'function' ? o.ailette(q.type || '') : o.ailette) || o.base || W, stab: o.stab || '#c6cbd1', carene: o.gris || (G.hub.length || plan.mot ? '#b3b9c0' : o.base || W), blanc: o.base || W, aerofrein: o.ailes || o.gris || '#a4abb3' };
    };
    const couleurs = dessine(null), images = {};
    for (const nom in C) {
      const t = new THREE.CanvasTexture(C[nom]);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      images[nom] = t;
    }
    let fini = false;
    const pret = logo(sel.iata).then((img) => { if (img && !fini) { dessine(img); for (const n in images) images[n].needsUpdate = true; change?.(); } });
    return { images, couleurs, pret, jette() { fini = true; for (const n in images) images[n].dispose(); } };
  }

  return { peins, cocarde, logo, partagee, connues: () => Object.keys(LIV), fret: (code) => !!LIV[code]?.cargo };
})();
