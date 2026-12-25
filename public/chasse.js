// Peinture des avions de combat : couleurs, camouflage, cocardes, lignes de tôles, salissures.
// Les modèles sont faits par outils/chasseurs.mjs. Chacun dit, dans « plan.peau », où l'avion est vu de dessus (D),
// de dessous (V), de gauche (G) et de droite (R) sur une seule grande image, et où passent ses lignes de tôles.
// Repère du dessin, en mètres : s = distance depuis le nez ; a = distance à l'axe (D, V) ou hauteur (G, R).
const CHASSEURS = (() => {
  'use strict';
  const toile = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  const hasard = (g) => { let a = g >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const graine = (t) => [...String(t)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const N2 = '#23282d', W = '#e9ebea', ROUGE = '#c8202f', BLEU = '#1c3f94';
  const POLICE = '"Arial Narrow", "Helvetica Neue Condensed", "Roboto Condensed", Arial, sans-serif';

  // -------------------------------------------------------------------
  // Pinceau : une vue de l'avion
  // -------------------------------------------------------------------
  function pinceau(x, P, K, vue, alea) {
    const [X, Y] = P.cartes[vue], cote = vue === 'G' || vue === 'R', L = P.s1 - P.s0, H = cote ? P.y1 - P.y0 : 2 * P.w;
    const T = { D: [K, 0, 0, K, (X - P.s0) * K, (Y + P.w) * K], V: [K, 0, 0, -K, (X - P.s0) * K, (Y + P.w) * K], G: [K, 0, 0, -K, (X - P.s0) * K, (Y + P.y1) * K], R: [-K, 0, 0, -K, (X + P.s1) * K, (Y + P.y1) * K] }[vue];
    const [sx, sy] = { D: [1, -1], V: [1, 1], G: [1, 1], R: [-1, 1] }[vue];
    const trace = (p, ferme) => { x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); if (ferme) x.closePath(); };
    const d = {
      x, vue, cote, K, P, alea, d: vue === 'R',
      debut() { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect((X - 0.03) * K, (Y - 0.03) * K, (L + 0.06) * K, (H + 0.06) * K); x.clip(); x.setTransform(...T); },
      fin() { x.restore(); },
      fond(c) { x.fillStyle = c; x.fillRect(P.s0 - 1, -99, L + 2, 198); },
      // Forme pleine ; flou : bord fondu, en mètres (pistolet à main levée). deux : la même de l'autre côté de l'axe
      forme(c, p, { flou = 0, deux = !cote } = {}) { x.save(); x.fillStyle = c; if (flou) x.filter = `blur(${(flou * K).toFixed(1)}px)`; trace(p, true); x.fill(); if (deux) { trace(p.map((v, i) => (i % 2 ? -v : v)), true); x.fill(); } x.restore(); },
      // Tache aux bords arrondis : les points sont des repères, la courbe passe au milieu
      tache(c, p, { flou = 0, deux = !cote } = {}) {
        x.save(); x.fillStyle = c; if (flou) x.filter = `blur(${(flou * K).toFixed(1)}px)`; const n = p.length / 2;
        for (const g of deux ? [1, -1] : [1]) { x.beginPath(); x.moveTo((p[2 * n - 2] + p[0]) / 2, (g * (p[2 * n - 1] + p[1])) / 2); for (let i = 0; i < n; i++) { const j = (i + 1) % n; x.quadraticCurveTo(p[2 * i], g * p[2 * i + 1], (p[2 * i] + p[2 * j]) / 2, (g * (p[2 * i + 1] + p[2 * j + 1])) / 2); } x.fill(); } x.restore();
      },
      ligne(c, e, p, { deux = !cote } = {}) { x.strokeStyle = c; x.lineWidth = Math.max(e, 0.9 / K); trace(p); x.stroke(); if (deux) { trace(p.map((v, i) => (i % 2 ? -v : v))); x.stroke(); } },
      // Dessin posé en (s, a), à l'endroit, le haut vers « angle » (0 = vers le haut de la vue, 90 = vers le nez)
      pose(s, a, angle, f) { x.save(); x.translate(s, a); x.scale(sx, sy); x.rotate((angle * Math.PI) / 180); f(x); x.restore(); },
      cocarde(pays, s, a, r, { doux, angle = cote ? 0 : 90, deux = false, jaune } = {}) { for (const g of deux ? [1, -1] : [1]) d.pose(s, g * a, angle, () => { if (jaune) { x.fillStyle = '#f0c419'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); } LIVREES.cocarde(x, pays, 0, 0, jaune ? r * 0.9 : r, doux); }); },
      texte(t, s, a, h, c, { angle = 0, gras = 700, esp = 0.04, larg, deux = false, police = POLICE, penche = 0, bord } = {}) {
        for (const g of deux ? [1, -1] : [1]) d.pose(s, g * a, angle, () => {
          x.scale(h / 72, -h / 72); if (penche) x.transform(1, 0, penche, 1, 0, 0); x.font = `${gras} 100px ${police}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; if ('letterSpacing' in x) x.letterSpacing = `${esp * 100}px`;
          const w = x.measureText(t).width; if (larg) x.scale(Math.min(1, (larg * 72) / h / w), 1); if (bord) { x.strokeStyle = bord; x.lineWidth = 9; x.lineJoin = 'round'; x.strokeText(t, 0, 36); } x.fillStyle = c; x.fillText(t, 0, 36); if ('letterSpacing' in x) x.letterSpacing = '0px';
        });
      },
      rect(c, s, a, l, h, { angle = 0, deux = false, r = 0 } = {}) { for (const g of deux ? [1, -1] : [1]) d.pose(s, g * a, angle, () => { x.fillStyle = c; x.beginPath(); if (r && x.roundRect) x.roundRect(-l / 2, -h / 2, l, h, r); else x.rect(-l / 2, -h / 2, l, h); x.fill(); }); },
      triangle(c, s, a, r, { angle = 0, bord = W } = {}) { d.pose(s, a, angle, () => { x.beginPath(); x.moveTo(-r, r * 0.8); x.lineTo(r, r * 0.8); x.lineTo(0, -r); x.closePath(); x.fillStyle = c; x.fill(); if (bord) { x.strokeStyle = bord; x.lineWidth = r * 0.16; x.stroke(); } }); },
    };
    return d;
  }

  // -------------------------------------------------------------------
  // Usure et tôles, communes à tous
  // -------------------------------------------------------------------
  // Nuances du métal : grandes taches très légères, étirées dans le vent
  function nuances(d, force = 1) {
    const { x, P, alea, cote } = d, L = P.s1 - P.s0, h0 = cote ? P.y0 : -P.w, h1 = cote ? P.y1 : P.w;
    for (let i = 0; i < 170; i++) {
      const s = P.s0 + alea() * L, a = h0 + alea() * (h1 - h0), r = 0.12 + alea() * 0.5, e = 1.6 + alea() * 3, v = alea() < 0.55 ? '12,14,16' : '255,255,255', f = (0.035 + alea() * 0.055) * force;
      x.save(); x.translate(s, a); x.scale(e, 1); const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${v},${f.toFixed(3)})`); g.addColorStop(1, `rgba(${v},0)`); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore();
    }
  }
  // Panneaux fermés : chacun a sa petite différence de teinte, comme des tôles changées à des dates différentes
  function panneaux(d, L, force = 1) {
    const { alea } = d;
    for (const p of [...(L.f || []), ...(L.t || [])]) { const n = p.length; if (n < 8 || Math.abs(p[0] - p[n - 2]) + Math.abs(p[1] - p[n - 1]) > 0.001) continue; const v = alea(); for (const g of d.cote ? [1] : [1, -1]) d.forme(`rgba(${v < 0.5 ? '10,12,14' : '255,255,255'},${((0.03 + alea() * 0.06) * force).toFixed(3)})`, p.map((q, i) => (i % 2 ? g * q : q)), { deux: false }); }
  }
  // f : fentes des gouvernes, bien marquées ; t : joints de tôles, fins, avec leurs vis
  function toles(d, L, { fonce = 1, clair = 1, vis = 1 } = {}) {
    const { x, K } = d;
    x.save(); x.lineJoin = 'round';
    x.save(); x.translate(0.007, d.vue === 'D' ? 0.007 : -0.007); for (const p of L.t || []) d.ligne(`rgba(255,255,255,${0.13 * clair})`, 0.007, p); for (const p of L.f || []) d.ligne(`rgba(255,255,255,${0.2 * clair})`, 0.012, p); x.restore();
    for (const p of L.t || []) d.ligne(`rgba(14,17,20,${0.42 * fonce})`, 0.0065, p);
    for (const p of L.f || []) { d.ligne(`rgba(14,17,20,${0.2 * fonce})`, 0.034, p); d.ligne(`rgba(10,12,14,${0.72 * fonce})`, 0.014, p); }
    if (vis && K > 95) {
      x.fillStyle = `rgba(16,19,22,${0.26 * fonce})`; const r = Math.max(0.0042, 0.55 / K);
      for (const q of L.t || []) for (const g of d.cote ? [1] : [1, -1]) for (let i = 0; i + 3 < q.length; i += 2) {
        const [a, b, c, e] = [q[i], g * q[i + 1], q[i + 2], g * q[i + 3]], l = Math.hypot(c - a, e - b), n = Math.floor(l / 0.052); if (!n) continue; const ux = (c - a) / l, uy = (e - b) / l;
        for (let k = 0; k < n; k++) for (const h of [-0.019, 0.019]) { const t = (k + 0.5) * (l / n); x.fillRect(a + ux * t - uy * h - r, b + uy * t + ux * h - r, 2 * r, 2 * r); }
      }
    }
    x.restore();
  }
  // Coulures dans le vent, à partir des joints
  function coulures(d, L, n = 260, force = 1) {
    const { x, alea } = d, T = (L.t || []).concat(L.f || []); if (!T.length) return;
    for (let i = 0; i < n; i++) {
      const p = T[(alea() * T.length) | 0], k = ((alea() * (p.length / 2 - 1)) | 0) * 2, u = alea(), s = p[k] + (p[k + 2] - p[k]) * u, a = (p[k + 1] + (p[k + 3] - p[k + 1]) * u) * (d.cote || alea() < 0.5 ? 1 : -1), l = 0.12 + alea() ** 2 * 0.9, e = 0.008 + alea() * 0.03, bas = d.cote ? -l * 0.12 * alea() : 0;
      const g = x.createLinearGradient(s, 0, s + l, 0), f = (0.1 + alea() * 0.14) * force; g.addColorStop(0, `rgba(24,22,20,${f.toFixed(3)})`); g.addColorStop(1, 'rgba(24,22,20,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(s, a - e / 2); x.lineTo(s + l, a + bas); x.lineTo(s, a + e / 2); x.fill();
    }
  }
  // Petits marquages techniques : illisibles de loin, mais ils donnent l'échelle
  function pochoirs(d, S, n = 34, c = 'rgba(28,32,36,.62)') {
    const { alea } = d, T = (S || []).filter((p) => p.length >= 4); if (!T.length) return;
    for (let i = 0; i < n; i++) {
      const p = T[(alea() * T.length) | 0], k = ((alea() * (p.length / 2 - 1)) | 0) * 2, u = 0.15 + alea() * 0.7, s = p[k] + (p[k + 2] - p[k]) * u + 0.09, a = (p[k + 1] + (p[k + 3] - p[k + 1]) * u + 0.06) * (d.cote || alea() < 0.5 ? 1 : -1), l = 1 + ((alea() * 3) | 0);
      d.pose(s, a, d.cote ? 0 : alea() < 0.5 ? 0 : 90, (x) => { x.fillStyle = c; for (let j = 0; j < l; j++) { let q = 0; const w = 0.05 + alea() * 0.09; while (q < w) { const m = 0.008 + alea() * 0.022; x.fillRect(q, -j * 0.017, Math.min(m, w - q), 0.0095); q += m + 0.006; } } });
    }
  }
  const suie = (d, s, a, l, h, f = 0.5) => { const { x } = d; for (const g of d.cote ? [1] : [1, -1]) { x.save(); x.translate(s, g * a); x.scale(l, h); const q = x.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, `rgba(18,16,15,${f})`); q.addColorStop(0.5, `rgba(18,16,15,${f * 0.5})`); q.addColorStop(1, 'rgba(18,16,15,0)'); x.fillStyle = q; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); } };

  // -------------------------------------------------------------------
  // Peinture de chaque avion. Rend { teintes des plages unies, fond(d), dessus(d) : par-dessus les tôles, metal, … }
  // -------------------------------------------------------------------
  const melange = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  const AVIONS = {};
  const uni = (haut, bas = haut, o = {}) => ({ haut, bas, radome: o.radome || melange(haut, '#3a3d40', 0.18), ...o });

  // Rafale
  AVIONS.delta = (q, pays) => {
    const g = { FR: '#7f868a', IN: '#7b868e', GR: '#7d868c', EG: '#80878a', QA: '#7e868b' }[pays] || '#7f868a', c = '#2f3438';
    const numero = q.immat && !/^F-/.test(q.immat) ? q.immat : '';
    return { ...uni(g, melange(g, '#a4abaf', 0.12), { radome: '#73787a', antenne: '#8e9496', cadre: '#5d6366', bidon: melange(g, '#5c6266', 0.3), pylone: melange(g, '#5c6266', 0.12), bord: '#4b5053' }),
      motif(d) {
        if (d.cote) { d.forme('#73787a', [-0.1, 1, 1.45, 1, 1.5, -1, -0.1, -1]); d.forme(melange(g, '#a4abaf', 0.3), [13.35, 2.74, 15.4, 2.74, 15.4, 3.6, 13.3, 3.6]); d.forme(melange(g, '#9aa1a5', 0.35), [13.42, 2.83, 12.95, 2.48, 13.17, 2.4, 13.68, 2.76]); }
        else d.forme('#73787a', [-0.1, 0, -0.1, 1, 1.47, 1, 1.47, 0]);
      },
      dessus(d) {
        const F = { FR: 'FR' }[pays] || pays;
        if (d.cote) {
          if (F) d.cocarde(F, 7.2, 0.4, 0.215); d.texte(numero || (pays === 'FR' ? '4-IC' : ''), 4.1, -0.13, 0.2, c, { gras: 800 });
          if (pays === 'FR') { d.texte('ARMÉE DE L\'AIR', 12.35, 1.13, 0.115, c, { gras: 700, larg: 1.35 }); d.texte('ET DE L\'ESPACE', 12.35, 0.98, 0.085, c, { gras: 700, larg: 1.2 }); }
          else if (pays === 'GR') d.texte('ΠΟΛΕΜΙΚΗ ΑΕΡΟΠΟΡΙΑ', 12.3, 1.13, 0.1, c, { larg: 1.4 });
          else if (pays === 'IN') { d.texte('INDIAN AIR FORCE', 12.3, 1.13, 0.11, c, { larg: 1.4 }); }
          drapeau(d, pays, 13.35, 2.2, 0.17); d.triangle(ROUGE, 4.62, 0.57, 0.055); d.rect('#d6d94a', 3.05, 0.235, 0.36, 0.055, { r: 0.02, angle: d.d ? -4 : 4 }); d.texte('RESCUE', 3.05, 0.05, 0.05, '#caa52a', { gras: 800 });
          d.rect('#d6d94a', 13.72, 2.59, 0.3, 0.04); d.rect('#d6d94a', 11.55, 0.27, 0.36, 0.045, { r: 0.02 });
          suie(d, 13.55, 0.1, 0.35, 0.5, 0.32);
        } else { if (F) d.cocarde(F, 10.75, 3.55, 0.38, { deux: true }); suie(d, 13.6, 0.75, 0.5, 0.5, 0.3); if (d.vue === 'D') for (const g2 of [1, -1]) d.texte('NO STEP', 11.7, 3.1 * g2, 0.055, c, { angle: 90 }); }
      } };
  };
  // Gris américains (numéros FS) et outils communs
  const G118 = '#4f565a', G270 = '#838a8e', G375 = '#a3aaad', G320 = '#818a91', G176 = '#6b7377';
  const serieUS = (im, d) => { const m = /^(\d\d)-(\d{2,5})/.exec(im || ''); return m ? [m[1], m[2].replace(/^0+(?=\d{3})/, '')] : d; };
  const special = (q, nom) => (q.immat || q.indicatif ? window.SPECIALES?.trouve(q.immat, q.indicatif, q.type)?.dessin === nom : false);
  // Insignes du pays : flanc [s, y, r], dessus et dessous [s, x, r]. Les États-Unis n'en mettent qu'à gauche dessus et à droite dessous
  function insignes(d, pays, { flanc, dessus, dessous = dessus, doux = false }) {
    if (!pays) return; const us = pays === 'US';
    if (d.cote) { if (flanc) d.cocarde(pays, ...flanc, { doux }); }
    else if (d.vue === 'D') { if (dessus) d.cocarde(pays, dessus[0], dessus[1], dessus[2], { doux, deux: !us }); }
    else if (dessous) d.cocarde(pays, dessous[0], us ? -dessous[1] : dessous[1], dessous[2], { doux, deux: !us });
  }
  // Dérive américaine : deux grandes lettres de la base, puis l'année et le numéro
  function deriveUS(d, code, [an, no], { s, y, h, s2, y2, h2, c }) {
    d.texte(code, s, y, h, c, { gras: 800, esp: 0.02 }); const g = d.d ? -1 : 1, r = h2 * (1.25 + 0.27 * Math.max(0, no.length - 3));
    d.texte('AF', s2 - g * r, y2 + h2 * 0.27, h2 * 0.42, c, { gras: 700 }); d.texte(an, s2 - g * r, y2 - h2 * 0.27, h2 * 0.42, c, { gras: 700 }); d.texte(no, s2 + g * h2 * 0.3, y2, h2, c, { gras: 700 });
  }

  // F-16
  AVIONS.fighter = (q, pays) => {
    if (special(q, 'THUNDER')) return thunderbirds();
    const enc = '#2b3033', uniGris = ['BE', 'NL', 'DK'].includes(pays), desert = pays === 'IL', T = desert ? ['#b79f7c', '#b79f7c', '#a7b0b3'] : pays === 'GR' ? ['#5f7078', '#7f8b91', '#a1a9ac'] : uniGris ? ['#6d7478', '#7d8488', '#8b9296'] : [G118, G270, G375], [fonce, moyen, clair] = T;
    const nom = { BE: 'FA-124', NL: 'J-631', DK: 'E-607', GR: '525', PL: '4056', TR: '93-0678', IL: '' }[pays] ?? '', S = serieUS(q.immat, ['91', '407']);
    return { ...uni(fonce, clair, { radome: moyen, cadre: melange(fonce, '#1d2022', 0.35), antenne: melange(moyen, '#c9c6b8', 0.25), bidon: moyen, pylone: clair, bord: moyen, trappe: '#c9cccb', dessous: clair }),
      fond(d) {
        if (d.cote) {
          d.forme(clair, [-0.1, 2, 15.2, 2, 15.2, -2, -0.1, -2]); d.forme(moyen, [0, 0.9, 4.9, 0.9, 5.4, -0.08, 4.2, -0.17, 2, -0.17, 0, -0.18], { flou: 0.05 });
          d.forme(fonce, [3.05, 0.44, 3.5, 0.3, 4.2, 0.08, 5, 0.075, 7.5, 0.05, 11, 0, 13.4, -0.1, 14, -0.1, 14, 0.7, 10, 0.75, 9, 1.4, 3, 1.4], { flou: 0.045 }); d.forme(moyen, [9.4, 0.69, 10.4, 0.76, 14.4, 0.7, 16, 0.7, 16, 4, 9.4, 4], { flou: 0.03 });
        } else if (d.vue === 'D') { d.forme(moyen, [-0.1, 0, -0.1, 1, 2.9, 1, 3.45, 0.4, 3.5, 0], { flou: 0.05 }); d.forme(moyen, [11.9, 1.03, 14.8, 1.03, 14.8, 3, 11.9, 3]); }
        if (desert && d.vue !== 'V') {
          const V = '#77856a', B = '#8a6a50';
          if (d.cote) { d.tache(B, [2.6, 0.7, 3.6, 0.9, 4.6, 0.3, 4.2, -0.1, 3, -0.1], { flou: 0.03 }); d.tache(V, [5.2, 1, 6.6, 1, 7.4, 0.2, 5.8, 0.1], { flou: 0.03 }); d.tache(B, [8, 0.9, 9.8, 0.9, 10, 0.1, 8.4, 0], { flou: 0.03 }); d.tache(V, [11.4, 0.6, 12.6, 2.2, 14, 2.1, 13.8, 0.5, 12.6, 0], { flou: 0.03 }); d.tache(B, [13, 2.6, 13.8, 3.6, 15.4, 3.4, 14.6, 2.4], { flou: 0.03 }); }
          else { d.tache(B, [2.6, -1, 3.8, -1, 4.8, 0.2, 4, 1, 2.8, 0.9], { flou: 0.03, deux: false }); d.tache(V, [5.2, -1.2, 7.4, -1.6, 8.2, 0.2, 7, 1.4, 5.6, 0.8], { flou: 0.03, deux: false }); d.tache(B, [8.2, 0.8, 10, 0.6, 11.4, 2.2, 10.6, 3.6, 9, 2.6], { flou: 0.03, deux: false }); d.tache(V, [10, 3.4, 11.4, 3.2, 11.4, 5, 10.2, 5], { flou: 0.03, deux: false }); d.tache(B, [8.6, -0.6, 10.8, -0.9, 11.4, -2.6, 9.8, -3.2, 8.8, -2], { flou: 0.03, deux: false }); d.tache(V, [9.9, -3.3, 11.4, -3, 11.4, -5, 10, -5], { flou: 0.03, deux: false }); d.tache(V, [12, -0.8, 14, -0.8, 14.8, -2.2, 13.4, -3], { flou: 0.03, deux: false }); d.tache(B, [12, 0.8, 13.6, 0.9, 14.8, 2.4, 13.4, 3], { flou: 0.03, deux: false }); }
        }
      },
      motif(d) { if (d.cote) d.forme(moyen, [0, 1, 2.7, 1, 2.72, -1, 0, -1]); else d.forme(moyen, [0, 0, 0, 1, 2.72, 1, 2.72, 0]); },
      dessus(d) {
        const doux = pays === 'US' || uniGris;
        insignes(d, pays, { doux, flanc: pays === 'PL' ? null : [7.35, -0.45, pays === 'US' ? 0.17 : 0.2], dessus: pays === 'US' ? [10, 3.2, 0.3] : [10.2, 3.6, 0.28] });
        if (d.cote) {
          if (pays === 'US') { deriveUS(d, 'SP', S, { s: 13.2, y: 1.98, h: 0.36, s2: 13.12, y2: 1.55, h2: 0.22, c: enc }); d.forme('#a8242f', [12, 2.83, 15.2, 2.83, 15.2, 2.98, 12, 2.98]); d.forme('#d8d9d6', [12, 2.815, 15.2, 2.815, 15.2, 2.835, 12, 2.835]); }
          else if (pays) { const n = q.immat || nom; d.texte(n, 12.95, pays === 'PL' ? 1.3 : 1.42, 0.22, enc, { gras: 700, larg: 1.25 }); if (pays === 'PL') d.cocarde('PL', 13.25, 2.05, 0.24, { angle: 0 }); else if (pays === 'IL') d.cocarde('IL', 7.35, -0.45, 0.22); else drapeau(d, pays, 13.6, 2.35, 0.2); }
          if (!d.d) suie(d, 6.35, 0.17, 0.75, 0.12, 0.42);
          d.triangle('#b5352c', 4.86, 0.4, 0.05, { bord: '#c9cccb' }); d.triangle('#b5352c', 5.42, -0.56, 0.05, { bord: '#c9cccb' }); d.texte('RESCUE', 3.62, 0.28, 0.045, '#d3c35a', { gras: 800 }); suie(d, 13.95, 0, 0.5, 0.55, 0.3);
        } else { suie(d, 13.8, 0, 0.6, 0.6, 0.22); if (d.vue === 'D') { for (const g of [1, -1]) { d.texte('NO STEP', 10.7, 1.9 * g, 0.05, 'rgba(20,24,27,.75)', { angle: 90 }); d.texte('NO STEP', 9, 2.0 * g, 0.05, 'rgba(20,24,27,.75)', { angle: 90 }); } d.rect('rgba(20,24,27,.55)', 8.03, 0, 0.42, 0.5, { r: 0.04 }); } }
      } };
  };
  // Thunderbirds : blanc, ventre et bandes bleus, extrémités rouges
  function thunderbirds() {
    const w = '#eff1f1', B = '#1b2a4a', R = '#bf1f2d';
    const astre = (d, s, a, r, c = B) => d.pose(s, a, 0, (x) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i < 10; i++) { const t = (i * Math.PI) / 5, q = i % 2 ? r * 0.4 : r; x.lineTo(Math.sin(t) * q, Math.cos(t) * q); } x.closePath(); x.fill(); });
    return { ...uni(w, B, { radome: w, cadre: w, antenne: w, bidon: w, pylone: w, bord: w, trappe: '#e8eaea', dessous: B }), brillant: true, usure: 0.25, tole: { fonce: 0.55 },
      fond(d) {
        if (d.cote) {
          d.forme(R, [-0.1, 1, 2.05, 1, 1.85, 0, 1.7, -1, -0.1, -1]); d.forme(B, [4.6, -0.2, 5.4, -0.3, 8, -0.32, 11, -0.35, 14.2, -0.3, 14.2, -2, 4.6, -2]); d.forme(B, [2.7, 1, 3.0, 1, 3.0, 0.3, 2.87, 0, 3.4, -0.33, 2.6, -0.5, 2.42, 0, 2.7, 0.3]);
          d.forme(R, [9.6, 0.68, 10.2, 0.8, 12, 1.4, 15.2, 4, 15.2, 0.68]); d.forme(w, [12.6, 1.17, 13.1, 1.75, 13.55, 2.2, 14.1, 2.83, 15.2, 2.83, 15.2, 1.17]); for (const [s, y] of [[13.3, 1.5], [13.9, 1.45], [13.7, 1.95], [14.3, 1.9], [14.1, 2.4], [14.6, 2.45], [14.5, 2.7]]) astre(d, s, y, 0.075);
          d.rect(B, 13.6, 1.7, 0, 0); d.pose(14.0, 1.72, 0, (x) => { for (const [c, r] of [[B, 0.16], [w, 0.13], [R, 0.09]]) { x.fillStyle = c; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); } });
        } else if (d.vue === 'D') { d.forme(R, [-0.1, 0, -0.1, 1, 2.0, 1, 2.0, 0]); d.forme(B, [2.7, 0, 2.7, 1, 3.0, 1, 3.0, 0]); for (const [c, a, b] of [[R, 4.2, 5], [B, 3.95, 4.1], [R, 3.75, 3.86]]) d.forme(c, [8, a, 11.4, a, 11.4, b, 8, b]); d.forme(R, [12, 2.45, 14.8, 2.45, 14.8, 3, 12, 3]); d.forme(B, [12, 2.28, 14.8, 2.28, 14.8, 2.38, 12, 2.38]); }
        else { d.forme(R, [-0.1, 0, -0.1, 1, 1.8, 1, 1.8, 0]); d.forme(w, [1.8, 0, 1.8, 1, 3.2, 1, 3.6, 0]); d.forme(R, [8, 4.2, 11.4, 4.2, 11.4, 5, 8, 5]); d.forme(w, [8, 3.2, 11.4, 3.2, 11.4, 4.2, 8, 4.2]); }
      },
      dessus(d) { if (d.cote) { d.cocarde('US', 7.6, 0.02, 0.13); d.texte('UNITED STATES AIR FORCE', 9.6, 0.3, 0.13, B, { gras: 700, larg: 3 }); d.texte('THUNDERBIRDS', 4.6, 0.33, 0.1, B, { gras: 700, larg: 1.2 }); } else if (d.vue === 'D') d.cocarde('US', 10, 2.7, 0.28); else for (const g of [1, -1]) { d.x.save(); d.pose(8.4, 0, 90, (x) => { x.fillStyle = w; x.beginPath(); for (const [a, b] of [[0, 1.7], [0.18, 1.1], [0.9, 1.0], [2.4, 0.2], [2.5, -0.1], [1.1, 0.4], [0.42, 0.25], [0.5, -1.0], [0.95, -1.7], [0.2, -1.35], [0, -1.6]]) x.lineTo(g * a, b); x.closePath(); x.fill(); }); d.x.restore(); } } };
  }
  // Eurofighter Typhoon : gris clair uni, insignes discrets
  AVIONS.typhoon = (q, pays) => {
    const g = { GB: '#8b9397', DE: '#878f94', IT: '#8a9297', ES: '#868f95', AT: '#8a9195' }[pays] || '#8a9296', enc = '#33393d', no = q.immat;
    const code = { DE: '30+68', IT: '36-12', ES: '11-07', AT: '7L-WA', GB: 'ZK318' }[pays] || '';
    return { ...uni(g, melange(g, '#b4babd', 0.18), { radome: melange(g, '#74797c', 0.4), antenne: melange(g, '#a9aeb0', 0.4), cadre: melange(g, '#3c4144', 0.35), bidon: melange(g, '#a9aeb0', 0.15), bord: melange(g, '#5c6265', 0.35), trappe: '#c4c8c9' }),
      motif(d) { if (d.cote) { d.forme(melange(g, '#74797c', 0.4), [-0.1, 2, 2.15, 2, 2.15, -1, -0.1, -1]); d.forme(melange(g, '#a9aeb0', 0.4), [14.55, 3.48, 16, 3.48, 16, 4, 14.4, 4]); } else d.forme(melange(g, '#74797c', 0.4), [-0.1, 0, -0.1, 1, 2.15, 1, 2.15, 0]); },
      dessus(d) {
        const discret = pays === 'GB' || pays === 'ES';
        insignes(d, pays, { doux: discret, flanc: pays === 'DE' ? [11.1, 0.62, 0.24] : [7.05, 0.76, pays === 'AT' ? 0.24 : 0.2], dessus: [10.5, 3.45, 0.42] });
        if (d.cote) {
          const t = no || code;
          if (pays === 'DE') { const [a, b] = t.includes('+') ? t.split('+') : [t, '']; d.texte(b ? `${a}` : a, d.d ? 11.95 : 10.25, 0.62, 0.26, enc, { gras: 700 }); if (b) d.texte(b, d.d ? 10.25 : 11.95, 0.62, 0.26, enc, { gras: 700 }); drapeau(d, 'DE', 14.3, 2.35, 0.24); d.texte('JG 71', 13.75, 1.62, 0.12, enc); }
          else if (pays === 'GB') { d.texte(t, 12.75, 0.58, 0.17, enc, { gras: 700 }); d.x.globalAlpha = 0.75; d.rect('#a8505a', 14.15, 2.35, 0.14, 0.3); d.rect('#4f658f', 14.29, 2.35, 0.14, 0.3); d.x.globalAlpha = 1; d.texte('BQ-F', 13.35, 1.82, 0.22, enc, { gras: 700 }); }
          else if (pays === 'IT') { d.texte(t, 3.95, 0.52, 0.24, enc, { gras: 700 }); drapeau(d, 'IT', 14.25, 2.3, 0.2); d.texte('MM 7288', 13.2, 0.66, 0.085, enc); }
          else if (pays === 'ES') { d.texte(t, 3.95, 0.52, 0.24, enc, { gras: 700 }); for (const k of [1, -1]) d.pose(14.5, 2.35, 45 * k, () => { d.x.fillStyle = 'rgba(28,32,35,.8)'; d.x.fillRect(-0.36, -0.035, 0.72, 0.07); }); d.texte('C.16-27', 13.3, 0.66, 0.085, enc); }
          else if (pays === 'AT') d.texte(t, 11.6, 0.62, 0.3, enc, { gras: 700 });
          else if (t) d.texte(t, 11.6, 0.62, 0.22, enc);
          d.triangle('#b5352c', 4.42, 0.93, 0.05, { bord: '#d7dadb' }); d.texte('RESCUE', 3.6, 0.93, 0.045, '#d3c35a', { gras: 800 }); d.rect('#c9cf62', 3.35, 0.72, 0.42, 0.05, { r: 0.02 }); d.rect('#c9cf62', 13.35, 0.5, 0.36, 0.05, { r: 0.02 }); d.rect('#c9cf62', 15.0, 3.3, 0.3, 0.04, { angle: d.d ? -42 : 42 });
          suie(d, 14.1, 0.2, 0.4, 0.45, 0.35); for (const s of [9.35, 9.55, 9.75]) d.rect('rgba(18,21,24,.75)', s, 0.86, 0.12, 0.05, { r: 0.01 }); if (!d.d) { d.rect('#1c1b1a', 7.95, 0.52, 0.2, 0.12, { r: 0.03 }); suie(d, 8.35, 0.52, 0.7, 0.14, 0.5); }
        } else { suie(d, 14.1, 0.5, 0.45, 0.45, 0.32); if (d.vue === 'D') for (const k of [1, -1]) { d.texte('NO STEP', 11.6, 2.4 * k, 0.055, 'rgba(24,28,31,.75)', { angle: 90 }); d.texte('NO STEP', 11.8, 4.1 * k, 0.055, 'rgba(24,28,31,.75)', { angle: 90 }); } }
      } };
  };
  // F-15 : deux gris en grandes taches (États-Unis), gris plus clairs ailleurs
  AVIONS.f15 = (q, pays) => {
    const us = !pays || pays === 'US', [F, C] = us ? ['#626e79', '#8b9294'] : ['#87919a', '#a0a8ae'], enc = '#24292d', S = serieUS(q.immat, ['86', '175']), radome = us ? '#545b60' : melange(F, '#6d7478', 0.4);
    return { ...uni(C, C, { radome, cadre: melange(F, '#2c3134', 0.4), antenne: melange(C, '#d0cfc6', 0.3), bidon: C, pylone: C, bord: C, trappe: '#c9cccb' }),
      fond(d) {
        const t = (p, deux) => d.tache(F, p, { flou: 0.05, deux });
        if (d.cote) {
          t([-0.3, -1.2, -0.3, 1, 2.6, 0.9, 3.8, 1.1, 5.4, 0.85, 6.4, 0.62, 6.1, 0.12, 5.1, -0.05, 4.5, -0.42, 3.7, -0.2, 3, -0.66, 1.7, -1.1]); t([7.1, 1.3, 8.8, 1.2, 10.3, 0.85, 9.8, 0.44, 8.4, 0.52, 7.4, 0.72]);
          t([8.2, 0.15, 10.2, 0.32, 11.3, -0.05, 10.3, -0.62, 8.8, -0.5]); t([12.2, -0.32, 14.1, -0.25, 15.1, -0.6, 13.9, -1.15, 12.4, -0.95]); t([16.1, 0.3, 17, 0.42, 17.9, 1.15, 18.55, 1.6, 18.7, 2.3, 18.5, 2.95, 17.95, 2.95, 17.75, 2.2, 17.2, 1.55, 16.4, 0.95]);
        } else {
          t([-0.3, -0.2, -0.3, 1, 3.6, 0.95, 5.4, 0.8, 6.2, 0.35, 5.7, -0.2]); t([7.3, -0.2, 7.6, 0.7, 9.2, 0.95, 10.5, 0.55, 10.2, -0.2]); t([12.1, -0.2, 12.5, 0.85, 14.2, 1.2, 15.6, 0.8, 15.3, -0.2]);
          for (const g of [1, -1]) { const w = g > 0 ? 0 : 0.35, f = (p) => p.map((v, i) => (i % 2 ? g * v : v)); t(f([9.5 + w, 1.6, 11.2 + w, 1.45, 13, 2.2, 14.7, 2.8 + w, 14.6, 4.1 + w, 13.2, 4.6 + w, 12.1, 3.8, 10.9, 2.8]), false); t(f([13.7, 5.5, 14.6, 5.1 + w, 15.9, 5.6, 15.3, 6.9, 13.9, 6.9]), false); t(f([17.4, 2.5, 18.6, 2, 19.4, 2.9, 19, 3.95, 18, 3.55]), false); }
        }
      },
      motif(d) {
        if (d.cote) { d.forme(radome, [-0.1, 1, 2.57, 1, 2.57, -1.2, -0.1, -1.2]); d.forme('#6f6b67', [15.45, -0.24, 17.6, -0.23, 17.6, -1.2, 15.2, -1.2]); d.forme('rgba(150,140,128,.35)', [15.9, -0.3, 17.5, -0.3, 17.5, -0.5, 15.9, -0.5], { flou: 0.05 }); }
        else { d.forme(radome, [-0.1, 0, -0.1, 1, 2.57, 1, 2.57, 0]); if (d.vue === 'V') d.forme('#6f6b67', [15.3, 0.04, 17.6, 0.04, 17.6, 1.46, 15.3, 1.5]); }
      },
      dessus(d) {
        insignes(d, pays, { doux: us, flanc: us ? [5.08, -0.02, 0.2] : [8.75, -0.42, 0.3], dessus: [13.2, 4.35, us ? 0.4 : 0.45] });
        if (d.cote) {
          if (us && pays) { deriveUS(d, 'LN', S, { s: 17.72, y: 1.72, h: 0.55, s2: 17.5, y2: 0.92, h2: 0.33, c: enc }); d.forme('#2f5fa6', [17, 2.93, 19, 2.93, 19, 3.08, 17, 3.08]); }
          else if (pays) { const n = q.immat || { JP: '82-8899', IL: '840' }[pays] || ''; d.texte(n, 17.55, 1.0, pays === 'IL' ? 0.36 : 0.2, enc, { gras: 700, larg: 1.3 }); if (pays === 'JP') { d.texte(n.slice(-3), 3.95, 0.02, 0.3, enc, { gras: 700 }); d.texte('航空自衛隊', 11.2, -0.45, 0.16, enc); d.pose(17.9, 1.75, 0, (x) => { x.fillStyle = '#23418c'; x.beginPath(); x.arc(0, 0, 0.24, 0, 7); x.fill(); x.fillStyle = '#e3b53a'; x.beginPath(); for (let i = 0; i < 10; i++) { const u = (i * Math.PI) / 5, r = i % 2 ? 0.075 : 0.19; x.lineTo(Math.sin(u) * r, Math.cos(u) * r); } x.closePath(); x.fill(); }); } else drapeau(d, pays, 17.95, 1.9, 0.24); }
          d.rect('#c9b75a', 4.35, -0.34, 0.86, 0.07, { r: 0.02 }); d.rect('#c9b75a', 17.35, 0.6, 0.5, 0.05, { r: 0.02 }); d.triangle('#b5352c', 4.95, 0.42, 0.05, { bord: '#c9cccb' }); d.texte('RESCUE', 3.9, 0.3, 0.05, '#d3c35a', { gras: 800 });
          suie(d, 17.2, -0.4, 0.6, 0.6, 0.35); if (d.d) suie(d, 8.4, 0.2, 0.8, 0.14, 0.4);
        } else { suie(d, 17.2, 0.7, 0.6, 0.6, 0.34); if (d.vue === 'D') { d.rect('rgba(20,24,27,.5)', 9.35, 1.52, 0.42, 0.36, { r: 0.04 }); for (const g of [1, -1]) { d.texte('NO STEP', 14.3, 2.5 * g, 0.06, 'rgba(20,24,27,.75)', { angle: 90 }); d.texte('NO STEP', 14.9, 4.9 * g, 0.06, 'rgba(20,24,27,.75)', { angle: 90 }); } } }
      } };
  };
  // F/A-18 : dessus bleu-gris, flancs et ventre plus clairs
  AVIONS.fighter2 = (q, pays) => {
    if (special(q, 'ANGELS')) return angels();
    const [H, M, B] = { CH: ['#8a9296', '#929a9d', '#999fa2'], CA: ['#74818b', '#8f989c', '#a0a7aa'], FI: ['#7f8b86', '#8f999a', '#a2a9ab'] }[pays] || ['#78848d', '#939ba0', '#a1a8ab'], enc = '#262b2f', ch = pays === 'CH', im = q.immat || '';
    return { ...uni(M, B, { radome: melange(M, '#7c8284', 0.4), cadre: melange(H, '#2c3134', 0.35), antenne: melange(M, '#c4c4ba', 0.3), bidon: B, pylone: B, bord: H, trappe: '#ced2d1' }),
      fond(d) {
        if (d.cote) d.forme(H, [1.9, 0.62, 3.2, 0.7, 4.6, 0.76, 6.7, 0.92, 9, 0.8, 11.7, 0.66, 14, 0.44, 16, 0.36, 16, 0.8, 11, 1.5, 3, 1.9, 1.9, 1], { flou: 0.07 });
        else if (d.vue === 'D') { d.fond(H); d.forme(M, [-0.1, -0.1, -0.1, 1, 1.95, 1, 2.6, 0.35, 2.6, -0.1], { flou: 0.05 }); }
      },
      motif(d) {
        const r = melange(M, '#7c8284', 0.4); d.forme(r, d.cote ? [-0.1, 1, 1.9, 1, 1.9, -1, -0.1, -1] : [-0.1, 0, -0.1, 1, 1.9, 1, 1.9, 0]); d.forme('#d9dad4', d.cote ? [-0.1, 1, 0.31, 1, 0.31, -1, -0.1, -1] : [-0.1, 0, -0.1, 1, 0.31, 1, 0.31, 0]);
        if (d.vue === 'D') d.forme(melange(H, '#30363a', 0.6), [1.95, 0, 1.95, 0.13, 2.9, 0.25, 3.35, 0.36, 3.35, 0], { flou: 0.01 });
        if (d.vue === 'V' && pays === 'CA') d.forme('#454c51', [3.5, 0, 3.6, 0.2, 4.2, 0.33, 5.2, 0.34, 6.1, 0.22, 6.6, 0], { flou: 0.02 });
      },
      dessus(d) {
        const us = pays === 'US' || !pays;
        insignes(d, pays, { doux: us || pays === 'CA', flanc: ch ? null : us ? [7.55, -0.2, 0.17] : pays === 'CA' ? [7.0, -0.1, 0.24] : [13.45, -0.18, 0.17], dessus: [11.45, 4.35, ch ? 0.3 : 0.32] });
        if (d.cote) {
          const nose = (s) => d.texte(s, 2.82, 0.32, 0.27, enc, { gras: 700 });
          if (ch) { const n = im || 'J-5003'; d.cocarde('CH', 13.72, 1.95, 0.27); d.texte(n, 13.2, 1.02, 0.29, '#1b1e20', { gras: 700, larg: 1.5 }); nose(n.slice(-3)); }
          else if (pays === 'ES') { const n = /^\d\d-\d\d$/.test(im) ? im : '12-06'; nose(n); for (const k of [1, -1]) d.pose(14.0, 2.4, 45 * k, () => { d.x.fillStyle = 'rgba(28,32,35,.85)'; d.x.fillRect(-0.26, -0.03, 0.52, 0.06); }); d.pose(13.7, 1.72, 0, (x) => { x.fillStyle = 'rgba(30,34,37,.8)'; x.beginPath(); x.arc(0, 0, 0.23, 0, 7); x.fill(); x.fillStyle = melange(H, '#b8bdbf', 0.4); x.beginPath(); x.ellipse(0, -0.05, 0.09, 0.12, 0, 0, 7); x.fill(); x.beginPath(); x.arc(0, 0.09, 0.07, 0, 7); x.fill(); }); d.texte('C.15-48', 12.95, 0.95, 0.1, enc); }
          else if (pays === 'CA') { const n = im || '188769'; nose(n.slice(-3)); d.texte('CANADA', 9.0, 0.88, 0.14, enc, { larg: 1.2 }); drapeau(d, 'CA', 13.9, 2.25, 0.18); d.texte(n, 13.0, 0.95, 0.13, enc); }
          else if (us && pays) { nose('400'); d.texte('NAVY', 13.35, 0.1, 0.17, enc, { gras: 800, larg: 0.8 }); d.texte('NE', 13.75, 1.85, 0.5, enc, { gras: 800 }); d.texte('VFA-34', 13.35, -0.12, 0.1, enc); d.texte('00', 14.25, 2.5, 0.16, enc, { gras: 700 }); }
          else if (im) { d.texte(im, 13.15, 1.0, 0.22, enc, { gras: 700, larg: 1.4 }); }
          d.rect('#c6bd72', 2.35, 0.16, 0.5, 0.05, { r: 0.02 }); d.rect('#c6bd72', 14.62, 2.32, ch ? 0 : 0.5, 0.04, { angle: d.d ? -73 : 73 }); d.triangle('#b5352c', 4.35, 0.63, 0.05, { bord: '#d7dadb' }); d.texte('RESCUE', 3.75, 0.62, 0.045, '#d3c35a', { gras: 800 });
          d.rect('rgba(16,19,22,.5)', 12.3, 0.47, 0.62, 0.1); suie(d, 15.9, 0.05, 0.45, 0.5, 0.35); suie(d, 1.75, 0.5, 0.4, 0.12, 0.3);
        } else { suie(d, 15.9, 0.5, 0.5, 0.5, 0.34); if (d.vue === 'D') { suie(d, 1.8, 0, 0.55, 0.16, 0.35); for (const g of [1, -1]) { d.texte('NO STEP', 11.85, 2.4 * g, 0.055, 'rgba(20,24,27,.75)', { angle: 90 }); d.texte('NO STEP', 11.75, 4.9 * g, 0.055, 'rgba(20,24,27,.75)', { angle: 90 }); } } }
      },
      interne(d) { d.forme(M, [11, 0, 16, 0, 16, 3.2, 11, 3.2], { deux: false }); } };
  };
  // Blue Angels : bleu et jaune
  function angels() {
    const B = '#12307f', J = '#f2be1f';
    return { ...uni(B, B, { radome: B, cadre: B, antenne: B, bidon: B, pylone: J, bord: B, trappe: '#e6e8e6', dessous: B }), brillant: true, usure: 0.2, tole: { fonce: 0.7, clair: 0.5 },
      fond(d) {
        if (d.cote) { d.forme(J, [-0.1, 0.1, 0.5, 0.06, 3.1, 0.38, 5, 0.42, 9, 0.26, 9, 0.36, 5, 0.56, 3.1, 0.54, 0.5, 0.18, -0.1, 0.18]); d.forme(J, [13.75, 2.62, 15.3, 2.62, 15.3, 3, 14.1, 3]); }
        else { d.forme(J, [10.6, 5.25, 13, 5.25, 13, 6, 10.4, 6]); if (d.vue === 'D') d.forme(J, [3.3, 0.5, 5, 0.86, 7.5, 1.18, 9, 1.36, 9, 1.5, 3.3, 1.2]); d.forme(J, [15.9, 2.86, 17.2, 2.86, 17.2, 3.5, 15.9, 3.5]); }
      },
      dessus(d) {
        if (d.cote) { d.texte('4', 13.75, 1.85, 0.72, J, { gras: 800 }); d.texte('U.S. NAVY', 9.75, 0.62, 0.27, J, { gras: 800, larg: 2.1 }); d.texte('Blue Angels', 2.95, 0.08, 0.26, J, { gras: 700, penche: 0.25, police: '"Snell Roundhand", "Brush Script MT", cursive', larg: 1.7 }); }
        else if (d.vue === 'V') { d.texte('U.S.', 11.35, 3.2, 1.0, J, { gras: 800, angle: 90, larg: 2.6 }); d.texte('NAVY', 11.35, -3.2, 1.0, J, { gras: 800, angle: 90, larg: 2.6 }); }
        else d.cocarde('US', 11.4, 4.1, 0.36);
      },
      interne(d) { d.forme(J, [13.75, 2.62, 15.3, 2.62, 15.3, 3, 14.1, 3], { deux: false }); } };
  }
  // F-22 : deux gris satinés, arêtes plus claires, marquages presque invisibles
  AVIONS.f22 = (q) => {
    const C = '#868d91', F = '#737a7f', E = '#959b9d', enc = '#42494e', S = serieUS(q.immat, ['04', '066']);
    return { ...uni(C, melange(C, F, 0.25), { radome: E, cadre: melange(C, F, 0.5), antenne: C, bord: E, trappe: '#d2d5d4' }), metal: 0.32, rugueux: 0.44, usure: 0.75, tole: { fonce: 0.8, clair: 0.7 },
      fond(d) {
        const t = (p, deux) => d.tache(F, p, { flou: 0.09, deux });
        if (d.cote) { t([13.55, 0.7, 14.25, 2.0, 14.75, 2.75, 15.05, 2.3, 15.7, 1.15, 16.0, 0.75]); t([4.6, 1.3, 6.2, 1.1, 8.8, 0.95, 9.5, 0.62, 7.4, 0.55, 5.8, 0.72]); t([6.8, -0.75, 9.2, -0.72, 11.4, -0.3, 10.2, 0.2, 7.6, 0.05]); t([0.2, 0.75, 1.9, 0.9, 2.5, 0.35, 1.2, 0.2]); }
        else if (d.vue === 'D') { t([1.1, -0.2, 1.4, 0.5, 2.5, 0.45, 2.6, -0.2]); t([5.7, 0.7, 6.6, 1.5, 8.4, 1.7, 9.4, 2.1, 10.2, 3.2, 11.4, 3.9, 13.2, 3.9, 13.6, 2.9, 12.2, 2.6, 11.4, 1.6, 9.6, 1.1, 8.0, 0.6]); t([11.7, 4.6, 12.5, 4.4, 13.9, 4.7, 13.6, 5.9, 12.9, 6.4, 12.3, 5.7]); t([12.6, -0.3, 13.2, 0.7, 14.2, 1.2, 15.4, 1.0, 15.4, -0.3]); t([16.4, 2.3, 17.6, 2.1, 18.4, 2.9, 18.1, 3.9, 17.3, 3.9]); }
      },
      motif(d) {
        if (d.cote) { d.forme(E, [-0.1, 1.2, 1.42, 0.6, 1.34, 0.12, 1.16, -0.06, 1.2, -1, -0.1, -1]); d.forme(E, [13.0, 0.5, 14.36, 3.4, 14.62, 3.4, 13.32, 0.5]); d.forme(E, [14.4, 3.12, 15.9, 3.12, 15.9, 3.5, 14.3, 3.5]); d.forme(E, [15.72, 3.4, 17.3, 0.5, 17.0, 0.5, 15.45, 3.4]); d.forme(E, [4.55, 0.42, 5.75, 0.38, 6.6, -0.7, 6.25, -0.7, 5.35, 0.3, 4.55, 0.34]); }
        else { d.forme(E, [-0.1, 0, -0.1, 1, 1.35, 1, 1.5, 0.3, 1.38, 0]); d.forme(E, [4.6, 0.98, 4.85, 0.9, 5.95, 1.84, 8.7, 2.12, 12.75, 6.68, 13.8, 6.68, 13.8, 7, 12.3, 7, 8.4, 2.4, 5.6, 2.05]); d.forme(E, [13.45, 7, 14.7, 6.05, 15.7, 3.2, 15.45, 3.2, 14.35, 5.95, 13.2, 6.85]); d.forme(E, [15.7, 2.8, 17.2, 4.62, 18.5, 4.62, 18.98, 2.85, 18.1, 1.95, 17.95, 2.1, 18.75, 2.9, 18.35, 4.42, 17.35, 4.42, 15.95, 2.8]); }
        if (d.vue === 'D') { for (const g of [1, -1]) { d.forme('#4b5155', [6.62, 0.38 * g, 7.26, 0.38 * g, 7.34, 0.57 * g, 7.26, 0.77 * g, 6.62, 0.77 * g, 6.7, 0.57 * g], { deux: false }); d.forme('#50565a', [5.44, 1.0 * g, 5.7, 1.0 * g, 5.84, 0.86 * g, 5.6, 0.86 * g], { deux: false }); d.forme('#50565a', [6.02, 1.72 * g, 6.42, 1.32 * g, 6.42, 1.24 * g, 5.94, 1.7 * g], { deux: false }); } }
      },
      dessus(d) {
        insignes(d, 'US', { doux: true, flanc: [6.95, -0.12, 0.2], dessus: [12.0, 5.0, 0.3] });
        if (d.cote) {
          deriveUS(d, 'FF', S, { s: 14.75, y: 1.62, h: 0.56, s2: 14.72, y2: 1.0, h2: 0.32, c: '#a4abaf' }); d.texte(S[1].slice(-3), 3.55, 0.22, 0.13, enc, { gras: 700 }); d.rect('#a9a04f', 4.1, 0.27, 0.36, 0.04, { r: 0.01, angle: d.d ? -4 : 4 }); d.rect('#a9a04f', 14.32, 2.55, 0.72, 0.045, { angle: d.d ? -63 : 63 });
          d.triangle('#6e4a46', 4.95, 0.86, 0.05, { bord: '#a3a8aa' }); suie(d, 15.6, -0.05, 0.5, 0.3, 0.3);
        } else { suie(d, 15.5, 0.7, 0.5, 0.55, 0.3); if (d.vue === 'D') for (const g of [1, -1]) d.texte('NO STEP', 14.2, 3.4 * g, 0.055, 'rgba(20,24,27,.6)', { angle: 90 }); }
      } };
  };
  // F-35 : gris sombre uni un peu métallisé, joints de tôles plus clairs, marquages gris clair
  AVIONS.f35 = (q, pays) => {
    const G = '#5c6265', E = '#697073', c = '#a9afb1', S = serieUS(q.immat, ['18', '5458']), us = pays === 'US', im = us || !q.immat ? '' : q.immat;
    const code = { '5458': 'AK', '5601': 'LN', '5007': 'OT' }[S[1]] || 'LF', nom = { IT: ['32-07', 'AERONAUTICA MILITARE'], GB: ['ZM137', 'ROYAL AIR FORCE'], NL: ['F-009', 'KONINKLIJKE LUCHTMACHT'], BE: ['FL-01', 'BELGIAN AIR FORCE'], DK: ['L-004', 'KONGELIGE DANSKE FLYVEVÅBEN'], PL: ['3501', 'SIŁY POWIETRZNE'], JP: ['89-8706', '航空自衛隊'], IL: ['901', ''] }[pays] || ['', ''];
    return { ...uni(G, melange(G, '#4a5053', 0.25), { radome: E, cadre: '#53595c', antenne: E, bord: E, trappe: G }), metal: 0.22, rugueux: 0.5, usure: 0.7, tole: { fonce: 0.5, clair: 1.5 },
      fond(d) { // bandes de matière plus claire, posées sur les joints
        for (const p of d.P.lignes?.[d.cote ? 'G' : d.vue]?.t || []) if (p.length > 12) d.ligne('rgba(150,158,161,.2)', 0.05, p);
        if (d.cote) { d.tache(melange(G, '#3b4042', 0.45), [2.2, 0.15, 4.6, 0.42, 5.2, 0.1, 9.5, 0.15, 11.5, -0.3, 9.5, -1.2, 5, -1.1, 2.2, -0.8], { flou: 0.12 }); }
      },
      motif(d) {
        if (d.cote) { d.forme(E, [-0.1, 1, 1.42, 1, 1.24, 0.08, 1.1, -0.06, 1.12, -1, -0.1, -1]); d.forme(melange(G, '#474d50', 0.6), [13.0, 0.48, 14.05, 2.7, 14.32, 2.7, 13.28, 0.48]); d.forme(E, [13.62, 2.5, 15.1, 2.5, 15.1, 2.8, 13.4, 2.8]); }
        else { d.forme(E, [-0.1, 0, -0.1, 1, 1.24, 1, 1.24, 0]); d.forme(E, [7.86, 2.35, 9.96, 5.45, 10.16, 5.45, 8.06, 2.35]); if (d.vue === 'D') d.forme('#4d5356', [7.0, 1.36, 7.75, 1.36, 7.75, 1.5, 7.0, 1.5]); }
      },
      dessus(d) {
        const P = pays === 'NL' || pays === 'DK' || pays === 'BE' || pays === 'IT' || pays === 'GB' || pays === 'JP' || pays === 'PL' || pays === 'IL' ? pays : us ? 'US' : null;
        if (d.cote) {
          d.pose(0, 0, 0, () => {}); if (P) d.x.globalAlpha = 0.85; insignes(d, P, { doux: true, flanc: us ? [12.82, 0.07, 0.17] : [6.95, 0.02, 0.17] }); d.x.globalAlpha = 1;
          if (us) { deriveUS(d, code, S, { s: 13.3, y: 1.5, h: 0.4, s2: 12.98, y2: 0.86, h2: 0.17, c }); d.texte(S[1].slice(-4), 2.42, -0.53, 0.12, c); d.cocarde && d.pose(13.68, 1.95, 0, (x) => { x.strokeStyle = c; x.lineWidth = 0.014; x.beginPath(); x.moveTo(-0.11, 0.13); x.quadraticCurveTo(0, 0.09, 0.11, 0.13); x.quadraticCurveTo(0.14, -0.04, 0, -0.16); x.quadraticCurveTo(-0.14, -0.04, -0.11, 0.13); x.stroke(); x.beginPath(); x.moveTo(-0.08, 0.09); x.lineTo(0.07, -0.07); x.stroke(); }); for (const s of [12.75, 13.04, 13.33]) d.texte('★', s, 1.14, 0.075, c, { gras: 400, police: 'Arial, sans-serif' }); }
          else { d.texte(im || nom[0], 12.95, 0.95, 0.19, c); if (nom[1]) d.texte(nom[1], 7.75, 0.38, 0.09, c, { gras: 600, larg: 1.3 }); drapeau(d, pays, 13.75, 2.12, 0.16); d.texte((im || nom[0]).slice(-3), 2.42, -0.53, 0.12, c); }
          d.rect('#a8a98a', 12.92, 1.72, 0.78, 0.04, { angle: d.d ? -44 : 44 }); for (const s of [4.93, 5.41]) d.rect('#a8a98a', s, 0.045, 0.32, 0.03);
          for (const [s, a] of [[3.72, 0.5], [4.13, -0.25]]) d.triangle('#5c6265', s, a, 0.075, { bord: c });
          d.pose(3.44, 0.14, 0, (x) => { x.strokeStyle = c; x.lineWidth = 0.008; x.strokeRect(-0.19, -0.04, 0.38, 0.08); }); d.texte('RESCUE', 3.44, 0.14, 0.05, c, { gras: 800 });
          d.pose(6.03, -0.2, 0, (x) => { x.strokeStyle = '#c9cdce'; x.lineWidth = 0.022; x.setLineDash([0.05, 0.09]); x.beginPath(); x.moveTo(-0.2, 0.1); x.lineTo(0.2, 0.1); x.lineTo(0.27, 0); x.lineTo(0.2, -0.1); x.lineTo(-0.2, -0.1); x.lineTo(-0.27, 0); x.closePath(); x.stroke(); x.setLineDash([]); });
          if (us) d.pose(5.24, -0.25, 0, (x) => { x.strokeStyle = c; x.lineWidth = 0.012; x.beginPath(); x.moveTo(-0.11, 0.12); x.lineTo(0.11, 0.12); x.lineTo(0.1, -0.05); x.lineTo(0, -0.15); x.lineTo(-0.1, -0.05); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(-0.08, 0.08); x.lineTo(0.07, -0.07); x.stroke(); });
          suie(d, 13.6, 0.1, 0.45, 0.4, 0.3);
        } else { d.x.globalAlpha = 0.8; insignes(d, P, { doux: true, dessus: [10.55, 3.5, 0.32], dessous: [10.7, 3.6, 0.32] }); d.x.globalAlpha = 1; suie(d, 13.7, 0, 0.5, 0.6, 0.3); if (d.vue === 'D') for (const g of [1, -1]) d.texte('NO STEP', 10.9, 2.9 * g, 0.055, 'rgba(190,196,198,.6)', { angle: 90 }); }
      } };
  };
  // Mirage 2000 : deux gris-bleu en larges vagues, dessous clair
  AVIONS.mirage2000 = (q, pays) => {
    const C = '#a3abb0', D = '#758b96', enc = '#33393e', im = q.immat && !/^F-/.test(q.immat) ? q.immat : '', code = im || { FR: '2-EJ', GR: '549', IN: 'KF 118' }[pays] || '';
    return { ...uni(C, C, { radome: pays === 'FR' ? '#3f464b' : '#7f8b91', cadre: D, antenne: '#8d979c', bidon: pays === 'GR' ? '#8b8f88' : '#98a1a6', pylone: '#959da1', bord: D, trappe: '#c9cdcd' }), usure: 0.9,
      fond(d) {
        const t = (p, deux) => d.tache(D, p, { flou: 0.05, deux });
        if (d.cote && !d.d) { t([2.6, 0.95, 2.75, 0.1, 4.2, 0.0, 6.2, -0.05, 7.2, 0.3, 7.0, 0.8, 6.0, 1.05, 5.3, 1.5, 3.6, 1.5]); t([7.9, 1.4, 8.3, 0.86, 9.5, 0.72, 10.4, 0.86, 10.4, 1.4]); t([10.7, 0.95, 10.9, 0.3, 11.6, -0.05, 12.9, 0.1, 12.6, 0.75, 11.8, 1.0]); t([9.0, 1.05, 10.3, 1.05, 11.4, 2.0, 11.0, 2.1]); t([12.4, 1.05, 12.7, 1.6, 12.9, 2.3, 12.5, 2.95, 13.2, 3.05, 14.3, 3.0, 13.9, 1.05]); }
        else if (d.cote) { t([2.75, 1.0, 2.6, 0.35, 3.1, 0.0, 4.8, -0.02, 5.2, 0.5, 5.6, 1.0, 5.4, 1.5, 3.4, 1.5]); t([6.9, 1.5, 7.2, 0.6, 7.0, 0.1, 8.6, -0.2, 11.0, -0.1, 11.3, 0.5, 11.1, 1.05, 9.5, 1.5]); t([12.9, 1.2, 12.95, 0.3, 13.2, -0.4, 14.2, -0.4, 14.2, 1.3]); t([9.4, 1.1, 10.4, 1.1, 11.4, 2.0, 11.0, 2.1]); t([12.3, 1.1, 12.9, 1.75, 12.8, 2.4, 12.3, 3.05, 13.4, 3.3, 14.4, 3.7, 13.9, 1.1]); }
        else if (d.vue === 'D') {
          d.tache(D, [2.6, -0.6, 2.7, 0.6, 5.2, 0.7, 6.6, 1.1, 7.1, 0.5, 5.8, 0.1, 5.6, -0.5, 4.8, -0.9], { flou: 0.05 }); d.tache(D, [7.0, -0.3, 6.9, -1.0, 7.4, -1.8, 9.4, -2.2, 10.6, -1.5, 11.0, -0.4, 9.8, 0.5, 8.2, 0.5], { flou: 0.05, deux: false });
          d.tache(D, [7.4, 1.3, 7.9, 2.4, 9.0, 2.6, 10.0, 2.0, 10.6, 2.9, 12.4, 3.0, 12.4, 1.4, 11.2, 0.9, 9.4, 1.4, 8.4, 0.9], { flou: 0.05, deux: false }); d.tache(D, [9.6, 3.6, 10.2, 3.2, 11.4, 3.9, 12.3, 4.9, 11, 5], { flou: 0.05, deux: false });
          d.tache(D, [9.1, -3.0, 10.2, -2.8, 10.9, -3.5, 12.3, -3.2, 12.4, -4.9, 10.8, -4.8], { flou: 0.05, deux: false }); d.tache(D, [11.3, -0.2, 11.6, -1.4, 12.6, -1.3, 14.0, -0.9, 14.4, 0.5, 12.6, 0.3], { flou: 0.05, deux: false });
        }
      },
      motif(d) { const R = pays === 'FR' ? '#454c51' : '#7f8b91'; if (d.cote) d.forme(R, [-0.1, 1, 1.95, 1, 1.97, -1, -0.1, -1]); else d.forme(R, [-0.1, 0, -0.1, 1, 1.96, 1, 1.96, 0]); },
      dessus(d) {
        insignes(d, pays, { flanc: [12.96, 0.58, 0.215], dessus: [10.55, 2.95, 0.3] });
        if (d.cote) {
          if (pays === 'GR') {
            d.texte(code.slice(-3), 12.15, 1.86, 0.3, enc, { gras: 500 }); d.pose(12.9, 2.5, 0, (x) => { x.fillStyle = '#1d4f9c'; x.fillRect(-0.24, -0.23, 0.48, 0.46); x.fillStyle = W; x.fillRect(-0.08, -0.23, 0.16, 0.46); });
            d.pose(13.32, 3.17, 0, (x) => { x.fillStyle = W; x.fillRect(-0.62, -0.09, 1.3, 0.18); x.fillStyle = '#2f5fa8'; for (let i = 0; i < 26; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) x.fillRect(-0.62 + i * 0.05, -0.09 + j * 0.045, 0.05, 0.045); });
          } else if (pays === 'FR') {
            d.texte(code, 6.55, 0.42, 0.25, enc, { gras: 700 }); d.texte('MIRAGE 2000-5F', 12.0, 1.62, 0.07, enc, { gras: 600 }); d.texte('ARMÉE DE L\'AIR', 11.95, 0.93, 0.09, enc, { gras: 600 }); cigogne(d, 12.35, 2.18, 0.62);
          } else if (code) { d.texte(code, 11.6, 0.62, 0.24, enc, { gras: 700 }); drapeau(d, pays, 12.75, 2.3, 0.32); }
          d.texte(pays === 'FR' ? '' : 'RDY', 2.26, 0.27, 0.05, enc); d.triangle('#c8202f', 4.0, 0.25, 0.1, { bord: W }); d.pose(4.0, 0.4, 0, (x) => { x.strokeStyle = '#c8202f'; x.lineWidth = 0.012; x.beginPath(); x.arc(0, 0, 0.075, 0, Math.PI); x.closePath(); x.stroke(); });
          d.pose(5.43, 1.03, d.d ? 7 : -7, (x) => { x.fillStyle = '#dca22a'; const g = d.d ? 1 : -1; x.beginPath(); x.moveTo(-0.3 * g, 0.045); x.lineTo(0.18 * g, 0.045); x.lineTo(0.18 * g, 0.08); x.lineTo(0.31 * g, 0); x.lineTo(0.18 * g, -0.08); x.lineTo(0.18 * g, -0.045); x.lineTo(-0.3 * g, -0.045); x.closePath(); x.fill(); }); d.texte('RESCUE', 5.45, 1.03, 0.055, enc, { angle: d.d ? 7 : -7 });
          d.rect('#1d1f1e', 4.96, 0.9, 0.17, 0.09, { r: 0.01 }); d.texte('DANGER', 4.96, 0.9, 0.03, '#d8892a'); d.rect('#b9bb86', 2.9, 0.03, 0.34, 0.06, { r: 0.02 }); d.rect('#b9bb86', 12.42, 2.62, 0.28, 0.06, { r: 0.02, angle: d.d ? -48 : 48 }); d.rect('#b9bb86', 13.0, 0.28, 0.3, 0.05, { r: 0.02 });
          d.pose(5.9, 0.68, 0, (x) => { x.strokeStyle = '#c8202f'; x.lineWidth = 0.014; x.strokeRect(-0.1, -0.07, 0.2, 0.14); }); suie(d, 13.6, 0.35, 0.5, 0.5, 0.3); suie(d, 11.4, 1.4, 0.9, 0.12, 0.22);
        } else { d.ligne('rgba(190,60,50,.5)', 0.012, [6.9, 1.35, 11.2, 1.35, 11.2, 3.9]); suie(d, 13.6, 0.3, 0.5, 0.45, 0.28); if (d.vue === 'D') for (const g of [1, -1]) d.texte('NE PAS MARCHER', 11.65, 2.9 * g, 0.05, enc, { angle: 90 }); }
      } };
  };
  // Cigogne en vol, ailes basses : l'insigne des escadrilles de Luxeuil
  function cigogne(d, s, a, h) {
    d.pose(s, a, 0, (x) => {
      const g = d.d ? -1 : 1; x.scale(h * g, h); const p = (c, P) => { x.fillStyle = c; x.beginPath(); x.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 4) x.quadraticCurveTo(P[i], P[i + 1], P[i + 2], P[i + 3]); x.closePath(); x.fill(); };
      p('#f1f2f0', [-0.62, 0.3, -0.42, 0.3, -0.26, 0.2, 0.02, 0.3, 0.42, 0.1, 0.2, -0.02, -0.06, 0.04, -0.3, 0.1, -0.44, 0.24, -0.5, 0.25, -0.62, 0.3]); p('#f1f2f0', [-0.12, 0.2, 0.06, 0.3, 0.2, 0.14, 0.36, -0.1, 0.3, -0.32, 0.1, -0.2, -0.12, 0.2]); p('#22272b', [0.3, 0.02, 0.4, -0.16, 0.3, -0.5, 0.22, -0.4, 0.12, -0.44, 0.14, -0.3, 0.06, -0.26, 0.2, -0.16, 0.3, 0.02]);
      p('#d6532b', [-0.6, 0.31, -0.72, 0.29, -0.86, 0.24, -0.72, 0.25, -0.58, 0.27]); x.strokeStyle = '#d6532b'; x.lineWidth = 0.022; x.beginPath(); x.moveTo(0.36, 0.1); x.lineTo(0.72, 0.04); x.stroke();
    });
  }
  // A-10 : deux gris clairs, faux habitacle peint sous le nez, gueule de requin de la base de Moody
  // Chaque point de la gueule est donné en [s, hauteur, largeur] : on le voit de côté, de dessus et de dessous
  AVIONS.a10 = (q) => {
    const enc = '#25292c', noir = '#1c1f21', blanc = '#e4e4de', sang = '#a3262c', S = serieUS(q.immat, ['80', '614']);
    const GUEULE = [0.2, 0.325, 0, 0.215, 0.325, 0.02, 0.232, 0.323, 0.075, 0.271, 0.321, 0.172, 0.322, 0.319, 0.228, 0.396, 0.321, 0.284, 0.456, 0.326, 0.323, 0.49, 0.344, 0.345, 0.526, 0.374, 0.364, 0.57, 0.423, 0.38, 0.623, 0.453, 0.398, 0.693, 0.473, 0.42, 0.771, 0.479, 0.445, 0.848, 0.467, 0.474, 0.926, 0.444, 0.501, 1.006, 0.416, 0.525, 1.107, 0.381, 0.552, 1.214, 0.347, 0.569, 1.321, 0.315, 0.587, 1.428, 0.28, 0.604, 1.56, 0.241, 0.625];
    const BAS = [1.56, 0.241, 0.625, 1.454, 0.2, 0.599, 1.329, 0.16, 0.57, 1.227, 0.128, 0.543, 1.129, 0.098, 0.508, 1.033, 0.072, 0.47, 0.939, 0.054, 0.431, 0.846, 0.044, 0.388, 0.753, 0.041, 0.345, 0.649, 0.043, 0.282];
    const HAUTES = [0.21, 0.3, 0, 0.262, 0.185, 0.106, 0.268, 0.285, 0.172, 0.385, 0.16, 0.245, 0.41, 0.292, 0.298, 0.56, 0.16, 0.355, 0.579, 0.333, 0.388, 0.705, 0.214, 0.427, 0.734, 0.371, 0.449, 0.827, 0.247, 0.471, 0.873, 0.38, 0.492, 0.951, 0.253, 0.506, 1.014, 0.365, 0.53, 1.082, 0.254, 0.537, 1.14, 0.339, 0.555, 1.193, 0.255, 0.559, 1.238, 0.311, 0.572, 1.277, 0.248, 0.574, 1.319, 0.292, 0.585, 1.35, 0.236, 0.585, 1.387, 0.275, 0.597, 1.414, 0.231, 0.596];
    const BASSES = [1.414, 0.231, 0.596, 1.331, 0.226, 0.581, 1.306, 0.172, 0.569, 1.25, 0.215, 0.565, 1.227, 0.149, 0.549, 1.162, 0.209, 0.549, 1.133, 0.13, 0.523, 1.063, 0.19, 0.524, 1.029, 0.107, 0.49, 0.949, 0.177, 0.495, 0.918, 0.092, 0.453, 0.844, 0.164, 0.462, 0.806, 0.079, 0.409, 0.73, 0.151, 0.422, 0.695, 0.082, 0.368, 0.613, 0.194, 0.386, 0.594, 0.112, 0.343, 0.647, 0.045, 0.286];
    const LANGUE = [1.414, 0.242, 0.597, 1.219, 0.199, 0.557, 1.013, 0.17, 0.508, 0.816, 0.136, 0.445, 0.661, 0.116, 0.379, 0.593, 0.118, 0.35, 0.557, 0.112, 0.325, 0.544, 0.092, 0.299, 0.577, 0.058, 0.266, 0.647, 0.044, 0.285];
    const OEIL = [0.636, 0.633, 0.327, 0.681, 0.617, 0.356, 0.739, 0.617, 0.378, 0.803, 0.638, 0.389, 0.871, 0.675, 0.392, 0.934, 0.728, 0.384, 0.972, 0.755, 0.378, 1.04, 0.782, 0.382, 1.144, 0.828, 0.385, 1.034, 0.814, 0.35, 0.915, 0.776, 0.334, 0.839, 0.75, 0.322, 0.773, 0.723, 0.315, 0.717, 0.696, 0.313];
    const plat = (d, P) => { const o = []; for (let i = 0; i < P.length; i += 3) o.push(P[i], P[i + (d.cote ? 1 : 2)]); return o; }, boucle = (p) => [...p, p[0], p[1]];
    // Le même dessin sert de côté, de dessous et de face : vers() rend les points à plat
    const N = [0.29, 0.572, 0, 0.297, 0.574, 0.05, 0.314, 0.572, 0.1, 0.336, 0.548, 0.171, 0.367, 0.52, 0.22];
    const dents = (d, vers, o) => {
      const T = [...GUEULE, ...BAS.slice(3)];
      if (d.vue !== 'D' || o) {
        d.forme(noir, vers([0.1, 0.33, 0, 0.24, 0.31, 0.11, 0.42, 0.26, 0.29, 0.6, 0.2, 0.34, 0.655, 0.03, 0.31, 0.8, -0.02, 0.29, 1, -0.05, 0.22, 1.15, -0.1, 0.12, 1.2, -0.3, 0, 0.1, -0.3, 0]), o); if (d.vue === 'V') return; // dessous, on ne voit que la gorge noire
        d.forme(blanc, vers([...T, 0.62, 0.17, 0.34, 0.5, 0.18, 0.31, 0.36, 0.15, 0.225, 0.24, 0.15, 0.08, 0.21, 0.24, 0]), o); d.forme(noir, vers([...HAUTES, ...BASSES.slice(3), 0.6, 0.02, 0.27, 0.45, 0.03, 0.2, 0.3, 0.05, 0.1, 0.2, 0.05, 0]), o);
        d.forme(sang, vers(LANGUE), o); d.forme(blanc, vers([...BASSES, 0.753, 0.043, 0.345, 0.939, 0.056, 0.431, 1.129, 0.1, 0.508, 1.329, 0.162, 0.57, 1.454, 0.202, 0.599]), o); d.ligne(noir, 0.017, vers(T), o);
      } else d.ligne(noir, 0.017, vers(GUEULE));
      d.forme(W, vers(OEIL), o); d.forme(noir, vers([0.705, 0.69, 0.312, 0.735, 0.668, 0.33, 0.775, 0.668, 0.343, 0.815, 0.69, 0.345, 0.82, 0.74, 0.322, 0.773, 0.723, 0.315]), o); d.ligne(noir, 0.016, boucle(vers(OEIL)), o);
      d.ligne(noir, 0.02, vers(N), o); d.ligne(noir, 0.03, vers(N.slice(6)), o);
    };
    return { ...uni('#98a0a5', '#a6adb0', { radome: '#98a0a5', antenne: '#b1b5b0', cadre: '#7d868b', bidon: '#a6adb0', pylone: '#a0a7ab', bord: '#6f787d', trappe: '#cfd2d0' }), tole: { fonce: 0.95, clair: 0.9 }, usure: 0.7,
      interne(d) { d.forme('#2467b5', [13.6, 2.63, 16.4, 2.63, 16.4, 3, 13.6, 3], { deux: false }); },
      face(d) { for (const g of [1, -1]) dents(d, (P) => { const o = []; for (let i = 0; i < P.length; i += 3) o.push(g * P[i + 2], P[i + 1]); return o; }, { deux: false }); d.ligne('rgba(14,17,20,.5)', 0.007, [0, 0.33, 0, 0.8], { deux: false }); },
      fond(d) {
        const F = '#848c93';
        if (d.cote) { d.tache(F, [3.4, 2.3, 3.6, 1.42, 5.2, 1.3, 7.2, 1.18, 9.4, 1.02, 10.2, 1.4, 12.6, 1.05, 14.6, 0.95, 14.6, 2.6, 6, 2.6], { flou: 0.09 }); d.tache(F, [9.4, 2.4, 9.5, 1.95, 10.6, 1.86, 11.9, 1.8, 13.2, 1.7, 13.4, 2.5], { flou: 0.08 }); }
        else if (d.vue === 'D') { d.tache(F, [2.4, 0, 3, 0.55, 5.4, 0.62, 6.4, 0.7, 6.9, 1.6, 7.3, 3.4, 7.5, 5.6, 7.8, 7.1, 9.3, 7.2, 10.2, 5.2, 10.4, 2.4, 11.4, 2.3, 13.4, 2, 13.7, 0.8, 15.4, 0.4, 15.6, -0.4, 9, -1, 2.6, -0.4], { flou: 0.12 }); d.tache(F, [14.4, -0.2, 14.5, 1.6, 14.9, 2.3, 15.7, 2.1, 15.8, 0.8, 15.6, -0.2], { flou: 0.08 }); }
      },
      motif(d) {
        // Bouts des dérives bleus, et l'éclair blanc
        if (d.cote) { d.forme('#2467b5', [13.6, 2.63, 16.4, 2.63, 16.4, 3, 13.6, 3]); d.forme(W, [14.72, 2.72, 15.06, 2.8, 15.02, 2.75, 15.36, 2.8, 14.98, 2.69, 15.02, 2.74]); }
        if (d.vue === 'V') d.tache('#6d767c', [1.75, 0, 1.78, 0.2, 2.1, 0.36, 2.9, 0.45, 3.9, 0.43, 4.6, 0.24, 4.9, 0, 4.6, -0.24, 3.9, -0.43, 2.9, -0.45, 2.1, -0.36, 1.78, -0.2], { deux: false });
        dents(d, (P) => plat(d, P)); if (d.vue === 'D') d.ligne(noir, 0.014, [0.33, 0, 0.52, 0]);
        if (d.vue === 'D') { d.forme('#7f888d', [0.64, 0, 0.64, 0.1, 0.7, 0.19, 0.82, 0.19, 1.07, 0.16, 1.1, 0.11, 1.1, 0]); d.forme('#5c6468', [0.66, 0, 0.66, 0.07, 0.78, 0.07, 0.78, 0]); d.ligne('rgba(20,24,27,.7)', 0.012, [0.64, 0, 0.64, 0.1, 0.7, 0.19, 0.82, 0.19, 1.07, 0.16, 1.1, 0.11, 1.1, 0]); }
      },
      dessus(d) {
        insignes(d, 'US', { doux: true, flanc: [5.36, 0.85, 0.185], dessus: [8.3, 6.6, 0.42] });
        if (d.cote) {
          deriveUS(d, 'FT', S, { s: 14.86, y: 1.72, h: 0.52, s2: 14.95, y2: 1.2, h2: 0.27, c: enc });
          // Prises d'air, projecteurs et bandes lumineuses, relevés sur la photo
          for (const [s, y, l, h] of [[3.36, 0.58, 0.085, 0.21], [3.53, 0.47, 0.13, 0.15], [2.78, 0.43, 0.085, 0.21], [2.34, 0.36, 0.055, 0.36], [1.11, 0.45, 0.035, 0.15], [4.08, 1.27, 0.13, 0.1], [5.05, 1.1, 0.1, 0.12]]) d.rect('#30363a', s, y, l, h, { r: 0.012 });
          d.x.fillStyle = '#2a2f32'; d.x.beginPath(); d.x.arc(2.12, 0.42, 0.052, 0, 7); d.x.fill(); d.rect('#b9a982', 4.03, 0.385, 0.33, 0.06, { r: 0.01 }); d.rect('#b9a982', 15.1, 2.4, 0.4, 0.045, { r: 0.01 });
          d.triangle('#22262a', 3.2, 1.08, 0.085, { bord: '#22262a' }); d.texte('DANGER', 3.2, 1.2, 0.035, '#22262a', { gras: 700 }); d.texte('EJECTION', 3.2, 1.115, 0.027, '#d9dddc', { gras: 700 }); d.texte('SEAT', 3.2, 1.08, 0.027, '#d9dddc', { gras: 700 });
          for (const [s, y] of [[3.56, 1.255], [4.32, 0.17]]) { d.rect('#22262a', s, y, 0.34, 0.066); d.rect('#a6adb0', s, y, 0.32, 0.048); d.texte('RESCUE', s, y, 0.036, '#22262a', { gras: 800 }); }
          d.texte('2', 3.62, 0.8, 0.1, '#22262a', { gras: 700 }); d.texte('X', 3.4, 0.8, 0.1, '#22262a', { gras: 700 }); d.texte('U.S. AIR FORCE A-10C', 1.75, 0.6, 0.026, '#22262a', { gras: 600 }); d.texte('WARNING', 1.75, 0.55, 0.026, '#22262a', { gras: 600 });
          suie(d, 11.6, 0.72, 0.5, 0.2, 0.4); suie(d, 13.0, 1.3, 0.5, 0.4, 0.28);
        } else if (d.vue === 'D') { d.texte(S.join(''), 1.42, 0, 0.12, enc, { angle: -90, gras: 700, esp: 0.08 }); for (const g of [1, -1]) { d.texte('NO STEP', 9.2, 2.2 * g, 0.055, 'rgba(24,28,31,.75)', { angle: 90 }); d.texte('NO STEP', 9.2, 5.6 * g, 0.055, 'rgba(24,28,31,.75)', { angle: 90 }); } suie(d, 10.4, 0.5, 1.4, 0.3, 0.16); }
        else { suie(d, 1.6, 0, 1.6, 0.4, 0.45); suie(d, 8.8, 2.6, 1, 0.4, 0.2); }
      } };
  };
  // Alpha Jet : école française gris foncé, bouts orange fluo ; places des marquages relevées sur deux photos (E42 et E115)
  AVIONS.alphajet = (q, pays) => {
    if (special(q, 'PATROUILLE')) return patrouille();
    const de = pays === 'DE', be = pays === 'BE', g = de ? '#4a5a48' : be ? '#87909a' : '#566062', orange = '#ff5a22', n = '#171a1b', jaune = '#e0b02c', num = q.immat && !/^F-/.test(q.immat) ? q.immat : { DE: '40+95', BE: 'AT-05', FR: 'E115' }[pays] || '';
    return { ...uni(g, de ? '#7d8a86' : g, { radome: de ? '#7d8a86' : g, cadre: melange(g, '#1d2122', 0.25), antenne: melange(g, '#d9d8cc', 0.55), pylone: g, bord: melange(g, '#22282a', 0.25), trappe: g }), rugueux: 0.45, usure: 0.75,
      fond(d) {
        if (!de) return; const F = '#39433f';
        if (d.cote) { d.tache(F, [0, -0.6, 0.2, 0.9, 1.9, 0.7, 2.6, 0.1, 1.8, -0.5]); d.tache(F, [3.6, 1.8, 4.2, 0.6, 5.4, 0.2, 6.4, 0.7, 6.8, 1.8]); d.tache(F, [7.4, -0.5, 7.7, 0.6, 9, 0.9, 9.8, 0.2, 9, -0.5]); d.tache(F, [10, 1.2, 10.6, 2.2, 11.4, 3.5, 12.3, 3.4, 11.9, 2.2, 11.3, 1.2]); }
        else if (d.vue === 'D') { d.tache(F, [0, 0.5, 1.9, 0.6, 2.6, 0, 1.9, -0.6, 0, -0.5], { deux: false }); d.tache(F, [3.6, 0.6, 5, 0.8, 6.2, 1.9, 7.8, 1.6, 7.6, 0.3, 6, 0, 4, 0], { deux: false }); d.tache(F, [5.2, -0.8, 6.4, -2.6, 7.6, -2.9, 7.9, -1.2, 6.6, -0.5], { deux: false }); d.tache(F, [6.6, 3.2, 7.4, 4.6, 8.6, 4.6, 8, 3], { deux: false }); d.tache(F, [9.8, 0.4, 10.6, 1.7, 11.6, 1.4, 11.2, 0.2, 10.2, 0], { deux: false }); }
      },
      motif(d) {
        if (de || be) return;
        if (d.cote) d.forme(orange, [11.17, 2.87, 11.4, 3.11, 11.58, 3.25, 12.1, 3.25, 12.1, 2.87]);
        else if (d.vue === 'D') { d.forme(orange, [6.55, 3.38, 7.16, 4.4, 7.6, 4.4, 7.74, 3.38]); d.ligne(jaune, 0.02, [4.85, 0.52, 5.4, 0.9, 6.25, 2.0, 6.85, 3.3]); d.ligne(jaune, 0.02, [6.95, 0.72, 7.55, 2.9]); d.forme(orange, [11.0, 1.62, 11.12, 2.04, 11.66, 2.04, 11.55, 1.62]); }
        else d.forme(orange, [6.55, 3.38, 7.16, 4.4, 7.6, 4.4, 7.74, 3.38]);
      },
      dessus(d) {
        const blanc = '#e4e8e6';
        if (d.cote) {
          if (pays) d.cocarde(pays, 5.05, 0.25, 0.3, { jaune: pays === 'FR' }); const sg = d.d ? -1 : 1;
          if (pays === 'FR') { d.texte('ARMEE DE L\'AIR', 6.01, 0.235, 0.135, blanc, { gras: 700, larg: 1.12, esp: 0.03 }); d.texte('705-MR', 3.19, 0.115, 0.25, n, { gras: 700, larg: 0.95, esp: 0.03 }); d.texte(num, 10.25, 1.53, 0.16, n, { gras: 700, larg: 0.42 }); }
          else if (de) { d.texte(num.slice(0, 2), 3.05, 0.13, 0.3, '#e4e4da', { gras: 700 }); d.texte(num.slice(-2), 9.2, 0.62, 0.3, '#e4e4da', { gras: 700 }); }
          else d.texte(num, 9.1, 0.72, 0.2, n, { gras: 700 });
          // Écusson de l'école, ou drapeau
          if (pays === 'FR') d.pose(10.99, 2.27, 0, (x) => { x.beginPath(); x.moveTo(-0.115, 0.17); x.lineTo(0.115, 0.17); x.lineTo(0.115, -0.08); x.quadraticCurveTo(0.09, -0.17, 0, -0.2); x.quadraticCurveTo(-0.09, -0.17, -0.115, -0.08); x.closePath(); x.save(); x.clip(); x.fillStyle = '#7fb3cf'; x.fillRect(-0.2, -0.3, 0.4, 0.6); x.fillStyle = '#b52f2c'; x.beginPath(); x.moveTo(0.13, 0.12); x.lineTo(0.13, -0.3); x.lineTo(-0.13, -0.3); x.lineTo(-0.13, -0.17); x.fill(); x.strokeStyle = '#e8e8e2'; x.lineWidth = 0.03; x.beginPath(); x.moveTo(-0.14, -0.18); x.lineTo(0.14, 0.13); x.stroke(); x.restore(); x.strokeStyle = '#e8e8e2'; x.lineWidth = 0.012; x.stroke(); }); else drapeau(d, pays, 10.95, 2.3, 0.2);
          // Sièges éjectables, sauvetage, poignée de largage de la verrière
          for (const [s, y] of [[2.93, 0.5], [4.42, 0.85]]) { d.triangle('#d8462f', s, y, 0.105, { bord: '#e9ebe8' }); d.texte('DANGER', s, y + 0.115, 0.03, '#e9ebe8', { gras: 700 }); }
          const fl = [-0.24, -0.05, 0.1, -0.05, 0.1, -0.095, 0.24, 0, 0.1, 0.095, 0.1, 0.05, -0.24, 0.05]; d.pose(3.84, 0.7, 0, (x) => { x.rotate(sg * 0.42); x.scale(-sg, 1); x.beginPath(); for (let i = 0; i < fl.length; i += 2) x.lineTo(fl[i], fl[i + 1]); x.closePath(); x.fillStyle = jaune; x.fill(); }); d.pose(3.87, 0.715, 0, (x) => { x.rotate(sg * 0.42); x.scale(0.06 / 72, -0.06 / 72); x.font = `800 100px ${POLICE}`; x.textAlign = 'center'; x.fillStyle = n; x.fillText(pays === 'FR' ? 'SAUVETAGE' : 'RESCUE', 0, 36); });
          d.pose(3.42, 0.43, 0, (x) => { x.save(); x.beginPath(); x.rect(-0.12, -0.137, 0.24, 0.274); x.rect(-0.075, -0.092, 0.15, 0.184); x.clip('evenodd'); x.fillStyle = jaune; x.fillRect(-0.2, -0.2, 0.4, 0.4); x.strokeStyle = n; x.lineWidth = 0.028; for (let i = -8; i < 9; i++) { x.beginPath(); x.moveTo(i * 0.057 - 0.2, -0.2); x.lineTo(i * 0.057 + 0.2, 0.2); x.stroke(); } x.restore(); x.fillStyle = '#8d9694'; x.fillRect(-0.075, -0.092, 0.15, 0.184); });
          for (const [s, y] of [[3.17, 0.41], [3.63, 0.46]]) { d.rect(n, s, y, 0.19, 0.115); d.rect(g, s, y, 0.18, 0.105); for (let i = 0; i < 3; i++) d.rect(jaune, s, y + 0.03 - i * 0.03, 0.13, 0.013); }
          if (!de && !be) { d.ligne(orange, 0.03, [2.637, 0.5, 2.637, 0.15]); d.rect(orange, 2.637, 0.09, 0.1, 0.1); d.rect(g, 2.637, 0.09, 0.085, 0.085); d.ligne(orange, 0.028, [4.42, 0.6, 4.44, 0.12]); }
          for (const s of [1.7, 1.81]) { d.x.strokeStyle = orange; d.x.lineWidth = 0.014; d.x.beginPath(); d.x.arc(s, 0.06, 0.035, 0, 7); d.x.stroke(); }
          suie(d, 8.75, 0.22, 0.35, 0.22, 0.35); suie(d, 9.4, 0.35, 0.8, 0.12, 0.18);
        } else { if (pays) d.cocarde(pays, 7.18, 3.62, d.vue === 'D' ? 0.24 : 0.28, { deux: true, jaune: pays === 'FR' }); if (d.vue === 'D') for (const k of [1, -1]) d.texte('NE PAS MARCHER', 7.2, 1.5 * k, 0.055, n, { angle: 90 }); suie(d, 9.1, 0.55, 0.6, 0.2, 0.25); }
      } };
  };
  // Patrouille de France : bleu, blanc, rouge ; bandes relevées sur les photos du F-TERF (2007) et du no 0
  function patrouille() {
    const B = '#1b60c2', R = '#c41e2d', w = '#f0f2f1';
    return { ...uni(B, B, { radome: w, cadre: w, antenne: w, pylone: B, bord: '#1a55ad', trappe: R }), neuf: true, brillant: true, rugueux: 0.24, tole: { fonce: 0.5, clair: 0.4 },
      motif(d) {
        if (d.cote) {
          // Bas rouge, filet blanc avec son décrochement en éclair derrière le nez
          d.forme(w, [0.2, 0.055, 0.84, 0.018, 2.79, -0.01, 3.27, -0.03, 3.14, 0.225, 4.2, 0.24, 5.7, 0.205, 8.75, 0.225, 8.75, -0.6, 0.2, -0.6]); d.forme(R, [0.2, 0.02, 0.5, -0.02, 0.84, -0.047, 2.79, -0.105, 3.335, -0.125, 3.295, 0.105, 4.2, 0.125, 5.7, 0.09, 8.75, 0.115, 8.75, -0.6, 0.2, -0.6]);
          // Dos blanc, de la verrière à la dérive
          d.forme(w, [5.0, 1.13, 7.1, 1.13, 7.6, 1.15, 8.2, 1.15, 9.44, 1.12, 9.79, 1.59, 9.6, 2, 5.0, 2]);
          // Dérive : trois bandes couchées, haut blanc
          d.forme(B, [9.44, 1.12, 9.79, 1.59, 10.4, 2.3, 11.0, 2.9, 11.38, 2.9, 9.97, 1.12]); d.forme(w, [9.97, 1.12, 11.38, 2.9, 11.67, 2.9, 10.67, 1.12]); d.forme(R, [10.67, 1.12, 11.67, 2.9, 12.2, 2.9, 11.5, 1.075, 10.67, 1.075]); d.forme(w, [10.9, 2.83, 12.3, 2.83, 12.3, 3.4, 11.2, 3.4]);
        } else if (d.vue === 'D') {
          d.forme(w, [4.98, 0, 4.98, 0.45, 5.6, 0.43, 6.5, 0.41, 7.1, 0.35, 7.5, 0.25, 8, 0.178, 8.7, 0.15, 9.45, 0.132, 9.5, 0]); d.forme(w, [11.03, 0, 11.03, 0.3, 11.95, 0.3, 11.95, 0]);
          d.forme(w, [10.55, 0.3, 11.42, 2.25, 11.62, 2.25, 10.93, 0.3]); d.forme(R, [10.93, 0.3, 11.62, 2.25, 12, 2.25, 11.35, 0.3]);
        } else {
          d.forme(R, [0.1, 0, 0.1, 1.05, 8.75, 1.05, 8.75, 0]); d.forme(w, [0.45, 0, 0.6, 0.05, 1, 0.12, 2, 0.19, 3.5, 0.24, 4.2, 0.33, 5, 0.42, 6.5, 0.5, 8, 0.57, 8.7, 0.6, 8.7, 0]); d.forme(B, [7.9, 0, 8.45, 0.42, 8.72, 0.5, 12, 0.5, 12, 0]);
          d.forme(B, [4.2, 0.952, 12, 0.952, 12, 5, 4.2, 5]); d.forme(w, [10.55, 0.3, 11.42, 2.25, 11.62, 2.25, 10.93, 0.3]); d.forme(R, [10.93, 0.3, 11.62, 2.25, 12, 2.25, 11.35, 0.3]);
        }
      },
      dessus(d) {
        if (d.cote) {
          d.forme(w, [11.15, 1.62, 11.55, 1.62, 11.575, 1.7, 11.175, 1.7]); d.forme(w, [11.31, 1.62, 11.41, 1.62, 11.6, 2.22, 11.5, 2.22, 11.36, 2.1, 11.33, 2.0, 11.43, 2.07]);
          d.pose(2.28, 0.24, 0, (x) => { x.fillStyle = '#c9a24a'; x.beginPath(); x.arc(0, 0, 0.19, 0, 7); x.fill(); x.strokeStyle = '#7c5d1e'; x.lineWidth = 0.012; x.beginPath(); x.arc(0, 0, 0.17, 0, 7); x.stroke(); x.fillStyle = '#8a6a28'; for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.028 * Math.sqrt(i); x.beginPath(); x.arc(r * Math.cos(a), r * Math.sin(a), 0.01, 0, 7); x.fill(); } x.fillStyle = w; x.beginPath(); x.moveTo(-0.012, -0.24); x.lineTo(0.012, -0.24); x.lineTo(0.022, -0.05); x.lineTo(-0.022, -0.05); x.fill(); });
          d.rect('#d8dbd6', 3.42, 0.43, 0.13, 0.17); d.texte('ARMEE DE L\'AIR', 8.0, 0.165, 0.07, '#23408c', { gras: 700, larg: 0.8 });
          for (const [s, y] of [[2.93, 0.5], [4.42, 0.85]]) d.triangle('rgba(15,40,96,.0)', s, y, 0.105, { bord: '#123c86' });
        } else if (d.vue === 'V') {
          // ARMEE sous l'aile droite, DE L'AIR sous la gauche ; les lettres suivent la flèche
          const mot = (t, g) => { const n = t.length; [...t].forEach((c, i) => { const u = g > 0 ? i / (n - 1) : 1 - i / (n - 1), a = 1.4 + 2 * u; d.texte(c, 6.45 + 1.06 * u, g * a, 0.4, w, { gras: 800, angle: 90 - g * 28 }); }); };
          mot('DE L\'AIR', 1); mot('ARMEE', -1);
        } else { d.texte('NE PAS MARCHER', 7.2, 1.5, 0.05, '#123c86', { angle: 90 }); }
      } };
  }
  // Hawk T1 : noir brillant de la Royal Air Force (XX199), ou couleurs d'une autre école ; marquages relevés sur photo
  AVIONS.jetecole = (q, pays) => {
    if (special(q, 'ARROWS')) return arrows();
    const S = { CA: ['#1c2c56', '#1c2c56', W], IN: ['#a5adb1', '#a5adb1', '#1d2224'], CH: ['#e8eae8', '#e8eae8', '#1d2224'] }[pays] || ['#15171a', '#15171a', '#eceeec'], [H, B, enc] = S, noir = !['CA', 'IN', 'CH'].includes(pays), R = '#d8372a';
    const num = q.immat || { GB: 'XX199', CA: '155201', IN: 'A 3491', CH: 'U-1251' }[pays] || (noir ? 'XX199' : '');
    return { ...uni(H, B, { radome: H, cadre: noir ? '#101214' : H, antenne: noir ? '#1c1f22' : melange(H, '#30363a', 0.5), bidon: H, pylone: H, bord: H, trappe: noir ? '#1a1c1f' : H }), brillant: pays !== 'IN', rugueux: pays === 'IN' ? 0.45 : 0.24, usure: 0.35, tole: noir ? { fonce: 0.8, clair: 1.3 } : { fonce: 0.6 },
      motif(d) {
        if (pays === 'CH') { // rouge vif : nez, bouts d'aile, dérive et bouts de l'empennage
          if (d.cote) { d.forme(R, [-0.1, 1, 1.42, 1, 1.55, 0.33, 1.2, -0.6, -0.1, -0.6]); d.forme(R, [9.05, 1.3, 10.16, 1.3, 10.6, 3, 9.0, 3, 8.4, 1.3]); }
          else { d.forme(R, [-0.1, 0, -0.1, 0.6, 1.3, 0.6, 1.45, 0]); d.forme(R, [5.7, 3.1, 7.3, 3.1, 7.6, 4.8, 6.0, 4.8]); d.forme(R, [9.9, 1.3, 11, 1.3, 11.3, 2.3, 10.2, 2.3]); }
        } else if (pays === 'CA' && d.cote) d.forme(W, [0, -0.1, 1.4, 0.0, 3.84, 0.13, 7.5, 0.2, 10.6, 0.34, 10.6, 0.28, 7.5, 0.12, 3.84, 0.04, 1.4, -0.07, 0, -0.14]);
      },
      dessus(d) {
        if (d.cote) {
          const sg = d.d ? 1 : -1;
          if (pays === 'GB' || noir) for (const [a, h, c] of [[0.167, 0.24, '#3ea7d8'], [0.167, 0.085, '#e8c33a']]) d.rect(c, 7.555, a, 0.8, h);
          d.cocarde(pays || 'GB', 7.555, 0.167, 0.225);
          if (noir) {
            d.pose(9.36, 1.32, 0, (x) => { ['#b3202c', W, '#24408f'].forEach((c, i) => { x.fillStyle = c; x.fillRect(sg * (0.12 - i * 0.08) - 0.04, -0.17, 0.08, 0.34); }); x.strokeStyle = W; x.lineWidth = 0.008; x.strokeRect(-0.12, -0.17, 0.24, 0.34); });
            d.texte(num.slice(-3), 9.9, 2.3, 0.2, enc, { gras: 600 }); d.pose(9.72, 1.98, 0, (x) => { x.fillStyle = '#d9a92f'; x.beginPath(); x.moveTo(-0.2, 0.05); x.quadraticCurveTo(-0.08, 0.02, 0, 0.055); x.quadraticCurveTo(0.08, 0.02, 0.2, 0.05); x.quadraticCurveTo(0.12, -0.05, 0, -0.065); x.quadraticCurveTo(-0.12, -0.05, -0.2, 0.05); x.fill(); x.fillStyle = '#3a6fb0'; x.beginPath(); x.arc(0, 0, 0.036, 0, 7); x.fill(); });
            d.pose(2.75, 0.03, 0, (x) => { x.scale(sg, 1); x.fillStyle = '#3ea7d8'; x.beginPath(); x.moveTo(-0.13, 0.13); x.lineTo(0.15, 0); x.lineTo(-0.13, -0.13); x.lineTo(-0.07, 0); x.fill(); x.fillStyle = '#e8c33a'; x.beginPath(); x.moveTo(-0.09, 0.03); x.lineTo(0.12, 0); x.lineTo(-0.09, -0.03); x.fill(); });
            d.texte(num, 8.5, 0.08, 0.15, enc, { gras: 600 });
          } else { d.texte(num, 8.75, 0.2, 0.17, enc, { gras: 700 }); drapeau(d, pays, 9.6, 1.75, pays === 'CH' ? 0.34 : 0.28); if (pays === 'CA') d.texte('ROYAL CANADIAN AIR FORCE', 5.6, 0.36, 0.1, W, { gras: 600 }); }
          consignes(d, noir ? '#e9e9e6' : R);
        } else {
          d.cocarde(pays || 'GB', 6.68, 3.7, 0.29, { deux: true });
          if (d.vue === 'D') { d.ligne(noir ? 'rgba(235,237,235,.55)' : 'rgba(20,24,28,.4)', 0.014, [5.35, 0.95, 5.9, 1.95, 6.35, 2.95]); d.ligne(noir ? 'rgba(235,237,235,.55)' : 'rgba(20,24,28,.4)', 0.014, [6.2, 0.7, 6.5, 3.0]); }
        }
        suie(d, 10.35, 0.2, 0.25, 0.3, 0.2);
      } };
  };
  // Marques de sécurité du siège et de la verrière
  function consignes(d, c, rouge) {
    for (const [s, y] of [[3.15, 0.44], [3.97, 0.63]]) { d.triangle(rouge ? 'rgba(0,0,0,0)' : c, s, y, 0.062, { bord: c }); d.texte('DANGER', s, y + 0.075, 0.018, c, { gras: 700 }); if (!rouge) d.texte('SEAT', s, y + 0.015, 0.026, '#c8202f', { gras: 700 }); }
    const g = d.d ? 1 : -1; d.pose(3.05, 0.585, d.d ? -12 : 12, (x) => { x.fillStyle = '#e8b92c'; x.beginPath(); x.moveTo(-0.17 * g, 0.027); x.lineTo(0.12 * g, 0.027); x.lineTo(0.175 * g, 0); x.lineTo(0.12 * g, -0.027); x.lineTo(-0.17 * g, -0.027); x.closePath(); x.fill(); }); d.texte('RESCUE', 3.05, 0.585, 0.032, '#1d1f1e', { angle: d.d ? -12 : 12 });
  }
  // Red Arrows : bandes et dérive relevées point par point sur une photo de côté du XX242
  function arrows() {
    const R = '#d5231c', w = '#f0f2f1', B = '#22307f';
    return { ...uni(R, R, { radome: R, cadre: R, antenne: '#17191b', bidon: R, pylone: R, bord: R, trappe: R }), options: ['fumigene'], neuf: true, brillant: true, rugueux: 0.22, tole: { fonce: 0.45, clair: 0.3 },
      motif(d) {
        if (d.cote) {
          // Bande blanche du nez à l'entrée d'air, puis du dos de la cocarde jusqu'en haut de la dérive
          d.forme(w, [-0.05, -0.095, 0.82, -0.029, 1.82, 0.038, 2.49, 0.073, 3.267, 0.111, 3.844, 0.135, 4.504, 0.167, 4.504, -0.04, 3.844, -0.045, 3.267, -0.056, 2.156, -0.069, 1.378, -0.078, 0.82, -0.093, -0.05, -0.135]);
          d.forme(w, [7.6, 0.33, 7.753, 0.339, 8.085, 0.355, 8.318, 0.398, 8.45, 0.436, 8.552, 0.485, 8.62, 0.54, 8.67, 0.612, 8.747, 0.768, 8.796, 0.914, 8.864, 1.002, 8.97, 1.177, 9.156, 1.43, 9.312, 1.649, 9.449, 1.61, 9.565, 1.606, 9.741, 1.641, 9.936, 1.658, 10.053, 1.649, 10.3, 1.55, 10.2, 0.96, 9.83, 0.96, 9.83, 0.8, 9.2, 0.87, 9.127, 0.758, 9.04, 0.524, 8.942, 0.339, 8.825, 0.222, 8.669, 0.129, 8.474, 0.066, 8.085, 0.043, 7.6, 0.041]);
          d.forme(B, [9.17, 0.85, 9.205, 0.875, 9.355, 1.142, 9.595, 0.836, 9.6, 0.78, 9.1, 0.78]); d.forme(R, [9.205, 0.868, 9.595, 0.832, 9.83, 0.806, 10.7, 0.71, 10.7, 0.3, 9.1, 0.6]);
          d.forme(R, [9.43, 1.265, 9.497, 1.382, 9.702, 1.177, 10.033, 0.967, 10.15, 0.94, 9.72, 0.94, 9.72, 0.959, 9.565, 1.119]); d.forme(R, [9.72, 0.959, 9.83, 0.806, 10.3, 0.72, 10.6, 0.72, 10.12, 0.962]);
          d.forme(B, [9.556, 1.483, 9.741, 1.505, 9.897, 1.534, 10.053, 1.518, 10.26, 1.4, 10.18, 1.055, 10.121, 1.084, 9.936, 1.158, 9.72, 1.284, 9.604, 1.401]);
          d.forme(w, [9.546, 1.982, 10.033, 2.707, 10.1, 2.8, 10.6, 2.8, 10.4, 1.85, 10.3, 1.902, 10.13, 1.982, 9.975, 1.995, 9.741, 1.96]);
          d.forme(B, [9.936, 2.099, 10.053, 2.21, 10.228, 2.414, 10.33, 2.49, 10.6, 2.54, 10.4, 2.02, 10.329, 2.044, 10.228, 2.093, 10.092, 2.112]);
          d.forme(R, [10.232, 2.712, 10.056, 2.389, 10.13, 2.49, 10.228, 2.58, 10.32, 2.65, 10.6, 2.71, 10.6, 2.8, 10.25, 2.8]);
          d.ligne(w, 0.042, [7.35, -0.345, 8.5, -0.308, 9.5, -0.215, 10.2, -0.125, 10.62, -0.035]);
        } else if (d.vue === 'D') { d.forme(w, [8.77, 0, 8.72, 0.3, 8.7, 0.6, 9.12, 0.6, 9.17, 0.3, 9.2, 0]); }
        else { d.forme(w, [6.5, 0.6, 6.62, 0.6, 6.9, 2.0, 7.3, 3.06, 6.55, 3.06, 6.45, 2.0, 6.3, 1.2]); d.forme(w, [4.3, 0.55, 4.7, 0.95, 5.5, 1.35, 6.3, 1.2, 6.5, 0.6, 6.2, 0.95, 5.5, 1.15, 4.85, 0.78, 4.45, 0.5]); d.ligne(w, 0.05, [7.3, 0.36, 8.5, 0.33, 9.5, 0.25, 10.5, 0.1]); }
      },
      dessus(d) {
        if (d.cote) {
          const g = d.d ? -1 : 1; d.pose(7.555, 0.167, 0, (x) => { for (const [r, c] of [[0.24, w], [0.218, '#1f3a97'], [0.15, w], [0.068, '#d5231c']]) { x.fillStyle = c; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); } });
          d.texte('ROYAL AIR FORCE', 5.845, 0.112, 0.235, w, { gras: 800, angle: 1.4 * g, larg: 2.53, esp: 0.01, police: 'Optima, Candara, "Trebuchet MS", "Gill Sans", Arial, sans-serif' });
          d.texte('XX242', 9.32, 0.187, 0.137, '#2a3a9a', { gras: 500, larg: 0.54 }); d.rect(w, 9.235, 0.588, 0.25, 0.02); d.rect(w, 10.37, 0.25, 0.028, 0.12);
          // Écusson de l'équipe
          d.pose(3.527, 0.005, 0, (x) => { x.fillStyle = w; x.beginPath(); x.moveTo(-0.09, 0.14); x.lineTo(0.09, 0.14); x.lineTo(0.09, -0.07); x.quadraticCurveTo(0.07, -0.12, 0, -0.145); x.quadraticCurveTo(-0.07, -0.12, -0.09, -0.07); x.fill(); x.fillStyle = '#c8a03a'; x.fillRect(-0.03, 0.065, 0.06, 0.045); x.fillStyle = '#5f9ccf'; x.beginPath(); x.arc(0, -0.005, 0.062, 0, 7); x.fill(); x.fillStyle = w; x.beginPath(); x.arc(0, -0.005, 0.044, 0, 7); x.fill(); x.fillStyle = '#c8202f'; for (const [i, j] of [[0, 0.02], [-0.014, 0.005], [0.014, 0.005], [-0.028, -0.01], [0, -0.01], [0.028, -0.01], [-0.014, -0.025], [0.014, -0.025]]) x.fillRect(i - 0.004, j - 0.004, 0.008, 0.008); x.fillStyle = '#c8a03a'; x.fillRect(-0.05, -0.095, 0.1, 0.014); });
          consignes(d, w, true); d.texte('FLT LT', 1.72, 0.18, 0.02, w); d.rect('rgba(255,255,255,.25)', 7.27, 0.48, 0.11, 0.1); d.rect(R, 7.27, 0.48, 0.1, 0.09);
        } else d.cocarde('GB', 6.68, 3.7, 0.29, { deux: true });
      } };
  }
  // T-38C : deux gris, sombre devant et sur la queue, clair au milieu ; marquages relevés sur la photo du 70-1568
  AVIONS.t38 = (q) => {
    const F = '#3f464c', C = '#98a7a9', enc = '#2b3034', clair = '#c3c9ca', se = serieUS(q.immat, ['70', '568']);
    return { ...uni(C, C, { radome: '#97928a', cadre: melange(F, '#24282b', 0.2), antenne: '#24282b', pylone: C, bord: F, trappe: C }), rugueux: 0.34, usure: 0.6, tole: { fonce: 0.8 },
      motif(d) {
        const u = { flou: 0.012, deux: d.vue === 'V' || d.vue === 'D' };
        if (d.cote) {
          d.tache(F, [0, 2, 0, -0.17, 0.2, -0.17, 3.0, -0.235, 5.9, -0.17, 6.3, -0.1, 6.72, -0.07, 6.98, 0.08, 7.1, 0.3, 7.12, 0.47, 7.02, 0.58, 6.84, 0.68, 6.9, 0.84, 7.12, 1.03, 7.28, 1.2, 7.3, 2, 7.2, 2.2, 0.2, 2.2], u); d.forme(F, [0, 1.6, 6.8, 1.6, 6.6, -0.05, 5.9, -0.14, 3.0, -0.2, 0, -0.14], u);
          d.tache(F, [10.55, 3.2, 10.54, 1.1, 10.44, 0.8, 10.6, 0.63, 10.42, 0.46, 10.35, 0.3, 10.44, 0.14, 10.8, 0.03, 11.4, 0, 14.5, 0.02, 14.6, 3.2], u); d.forme(F, [10.9, 3.2, 10.9, 0.08, 14.4, 0.08, 14.4, 3.2], u);
        } else if (d.vue === 'D') {
          d.tache(F, [0, -0.7, 0, 0.7, 6.3, 0.95, 6.9, 0.95, 7.08, 0.8, 6.9, 0.55, 6.95, 0.4, 7.25, 0.15, 7.3, 0, 7.25, -0.15, 6.95, -0.4, 6.9, -0.55, 7.08, -0.8, 6.9, -0.95, 6.3, -0.95], { ...u, deux: false }); d.forme(F, [0, -0.7, 0, 0.7, 6.7, 0.7, 6.7, -0.7], { ...u, deux: false });
          d.tache(F, [10.52, 0, 10.5, 0.12, 10.62, 0.35, 10.4, 0.6, 10.5, 0.9, 11.5, 0.95, 14.6, 0.95, 14.6, 0], u); d.forme(F, [10.9, 0, 10.9, 0.8, 14.4, 0.8, 14.4, 0], u);
        }
      },
      dessus(d) {
        if (d.cote) {
          d.texte('U.S. AIR FORCE', 8.54, 0.29, 0.155, enc, { gras: 600, larg: 1.38, esp: 0.06 }); d.cocarde('US', 10.0, 0.31, 0.15, { doux: enc });
          d.pose(5.1, 0.275, 0, (x) => { const g = d.d ? 1 : -1; x.strokeStyle = clair; x.lineWidth = 0.011; x.beginPath(); x.moveTo(-0.2 * g, 0.035); x.lineTo(0.13 * g, 0.035); x.lineTo(0.13 * g, 0.065); x.lineTo(0.2 * g, 0); x.lineTo(0.13 * g, -0.065); x.lineTo(0.13 * g, -0.035); x.lineTo(-0.2 * g, -0.035); x.closePath(); x.stroke(); }); d.texte('RESCUE', 5.12, 0.275, 0.038, clair, { gras: 600 });
          d.pose(5.13, 0.6, 180, (x) => { x.strokeStyle = clair; x.lineWidth = 0.01; x.beginPath(); x.moveTo(-0.085, -0.06); x.lineTo(0.085, -0.06); x.lineTo(0, 0.085); x.closePath(); x.stroke(); }); d.texte('DANGER', 5.13, 0.69, 0.024, clair, { gras: 600 });
          // Dérive : bande de l'escadron, écusson, code de la base, année et numéro
          for (const [a, b] of [[2.475, 2.445], [2.215, 2.185]]) d.forme('#aeb5b7', [11.8, a, 13.4, a, 13.4, b, 11.8, b]);
          d.texte('RED BULLS', 12.36, 2.33, 0.135, '#aeb5b7', { gras: 700, larg: 0.6, penche: 0.15 }); d.pose(12.87, 2.33, 0, (x) => { x.fillStyle = '#d9a21f'; x.beginPath(); x.moveTo(-0.075, 0.075); x.quadraticCurveTo(-0.08, 0.01, 0, 0.012); x.quadraticCurveTo(0.08, 0.01, 0.075, 0.075); x.quadraticCurveTo(0.05, 0.035, 0, 0.035); x.quadraticCurveTo(-0.05, 0.035, -0.075, 0.075); x.fill(); x.fillStyle = '#c9a189'; x.beginPath(); x.moveTo(-0.032, 0.03); x.lineTo(0.032, 0.03); x.lineTo(0.018, -0.06); x.lineTo(-0.018, -0.06); x.closePath(); x.fill(); });
          d.pose(12.38, 1.87, 0, (x) => { x.strokeStyle = '#9aa2a5'; x.lineWidth = 0.012; x.beginPath(); x.moveTo(-0.1, 0.12); x.quadraticCurveTo(-0.05, 0.14, 0, 0.12); x.quadraticCurveTo(0.05, 0.14, 0.1, 0.12); x.quadraticCurveTo(0.12, -0.02, 0, -0.1); x.quadraticCurveTo(-0.12, -0.02, -0.1, 0.12); x.stroke(); x.fillStyle = '#9aa2a5'; x.beginPath(); x.moveTo(-0.075, 0.045); x.lineTo(0.075, 0.045); x.lineTo(0.02, 0.01); x.lineTo(0.012, -0.055); x.lineTo(-0.012, -0.055); x.lineTo(-0.02, 0.01); x.closePath(); x.fill(); x.beginPath(); x.arc(0, 0.075, 0.018, 0, 7); x.fill(); });
          deriveUS(d, 'XL', se, { s: 12.36, y: 1.42, h: 0.38, s2: 12.38, y2: 0.945, h2: 0.25, c: clair });
          for (const y of [0.33, 0.22]) d.rect('#0d0f10', 11.47, y, 0.09, 0.035); d.pose(11.47, 0.105, 0, (x) => { x.strokeStyle = clair; x.lineWidth = 0.018; x.strokeRect(-0.07, -0.1, 0.14, 0.2); });
          d.rect('#b9bb86', 1.28, 0.02, 0.2, 0.055, { r: 0.01 }); d.rect('#d0342c', 12.27, 2.115, 0.1, 0.06, { r: 0.01 });
        } else {
          if (d.vue === 'D') { d.cocarde('US', 9.55, -2.95, 0.2, { doux: enc }); d.texte('USAF', 9.35, 2.55, 0.34, enc, { angle: 90, gras: 600 }); d.forme(melange(F, '#24282b', 0.35), [1.9, 0, 1.9, 0.16, 2.84, 0.24, 2.84, 0]); }
          else { d.cocarde('US', 9.55, -2.95, 0.2, { doux: enc }); d.texte('USAF', 9.35, 2.55, 0.34, enc, { angle: 90, gras: 600 }); }
          suie(d, 13.3, 0.25, 0.5, 0.3, 0.25);
        }
      } };
  };
  function drapeau(d, pays, s, a, h) {
    const B = { FR: ['v', '#1c3f94', W, ROUGE], IT: ['v', '#12804a', W, ROUGE], BE: ['v', '#15181c', '#f5c518', ROUGE], DE: ['h', '#15181c', ROUGE, '#f3c11b'], NL: ['h', '#b01f2e', W, BLEU], ES: ['h', ROUGE, '#f3b81f', '#f3b81f', ROUGE], PL: ['h', W, ROUGE], AT: ['h', ROUGE, W, ROUGE], IN: ['h', '#f08c28', W, '#12804a'], GR: ['h', '#2a5fa8', W, '#2a5fa8', W, '#2a5fa8', W, '#2a5fa8'], GB: ['v', ROUGE, W, BLEU], CA: ['v', ROUGE, W, W, ROUGE], EG: ['h', ROUGE, W, '#15181c'], TR: ['h', ROUGE], DK: ['h', ROUGE] }[pays]; if (!B) return;
    const [sens, ...C] = B, w = h * 1.5; d.pose(s, a, 0, (x) => C.forEach((c, i) => { x.fillStyle = c; if (sens === 'v') x.fillRect(-w / 2 + (w * i) / C.length, -h / 2, w / C.length + 0.002, h); else x.fillRect(-w / 2, h / 2 - ((i + 1) * h) / C.length, w, h / C.length + 0.002); }));
  }

  // -------------------------------------------------------------------
  // Fabrique l'image. Mêmes réponses que LIVREES.peins : { images, couleurs, pret, jette }
  // -------------------------------------------------------------------
  function peins(THREE, plan, q, { maxi = 4096, net = 1, pays } = {}) {
    const P = plan.peau, K = Math.min(205 * net, (maxi - 4) / P.l), C = toile(P.l * K, P.h * K), x = C.getContext('2d'), al = hasard(graine(`${P.nom}${q.immat || ''}`));
    const S = (AVIONS[P.nom] || (() => uni('#7f868a')))(q, pays, P), L = P.lignes || {};
    x.fillStyle = S.haut; x.fillRect(0, 0, C.width, C.height);
    for (const vue of ['D', 'V', 'G', 'R']) {
      const d = pinceau(x, P, K, vue, al), T = L[vue === 'R' ? 'G' : vue] || {}; d.debut();
      d.fond(vue === 'V' ? S.bas : S.haut); S.fond?.(d);
      if (!S.neuf) { nuances(d, S.usure ?? 1); panneaux(d, T, S.usure ?? 1); }
      S.motif?.(d); toles(d, T, S.tole || {}); if (!S.neuf) coulures(d, T, vue === 'V' ? 340 : 220, S.usure ?? 1); pochoirs(d, T.t, 40, S.encre); S.dessus?.(d);
      // Face intérieure des doubles dérives, rangée dans un coin de la vue de dessus : ses tôles, sans lettres ni emblème
      if (vue === 'D' && P.interne) { const [s0, y0] = P.interne, dans = (p) => p.every((v, i) => (i % 2 ? v >= y0 : v >= s0)), G = L.G || {}; x.save(); x.translate(P.s0 + 0.15 - s0, 0.15 - y0 - P.w); S.interne?.(d); const c = d.cote; d.cote = true; toles(d, { f: (G.f || []).filter(dans), t: (G.t || []).filter(dans) }, S.tole || {}); d.cote = c; x.restore(); }
      // Bout du nez vu de face, dans l'autre coin : (x, hauteur)
      if (vue === 'D' && P.face && S.face) { x.save(); x.translate(P.s0 + 0.15 + P.face[0], P.w - 0.15 + P.face[1]); x.scale(1, -1); S.face(d); x.restore(); }
      d.fin();
    }
    // Plages de couleur unie, pour les petites pièces
    const [m, y, c, noms] = P.plages; noms.forEach((n, i) => { x.fillStyle = S[n] || { dessus: S.haut, dessous: S.bas, bidon: S.bas, trappe: melange(S.bas, '#e6e8e6', 0.35), pylone: S.bas, antenne: melange(S.haut, '#9aa0a2', 0.3), cadre: melange(S.haut, '#2c2f31', 0.35), pointe: S.haut, bord: melange(S.haut, '#2c2f31', 0.4) }[n] || S.haut; x.fillRect((m + i * c) * K, y * K, c * K + 1, c * K + 1); });
    const t = new THREE.CanvasTexture(C); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return { images: { peau: t }, couleurs: {}, matiere: { roughness: S.rugueux ?? (S.brillant ? 0.3 : 0.52), clearcoat: S.brillant ? 0.7 : 0, metalness: S.metal || 0 }, options: S.options || [], pret: Promise.resolve(), jette() { t.dispose(); } };
  }
  return { peins, AVIONS };
})();
