// =====================================================================
//  Silhouettes des avions sur la carte
//  Chaque famille d'appareil a son dessin (vu de dessus, nez vers le haut)
//  et sa taille à l'écran. Cadre de dessin : 64 x 64, axe de l'avion à x = 32.
//
//  Chaque icône est faite de 3 couches :
//   - « o » : le contour sombre, dessiné derrière (un seul contour extérieur,
//             sans traits parasites à l'intérieur de l'avion)
//   - « f » : le remplissage, de la couleur de l'avion
//   - « d » : les détails plus foncés (moteurs, dérive, verrière, hélices)
// =====================================================================
'use strict';

(function () {
  const C = 32;
  const f = (n) => Math.round(n * 100) / 100;

  // Polygone aux coins arrondis : chaque point est [x, y, rayon]
  function roundPoly(pts) {
    const n = pts.length;
    const cut = (p, q, r) => {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const len = Math.hypot(dx, dy);
      if (!len) return [p[0], p[1]];
      const k = Math.min(r, len / 2) / len;
      return [p[0] + dx * k, p[1] + dy * k];
    };
    let d = '';
    pts.forEach((p, i) => {
      const r = p[2] || 0;
      const cmd = i ? 'L' : 'M';
      if (!r) { d += `${cmd}${f(p[0])} ${f(p[1])} `; return; }
      const a = cut(p, pts[(i - 1 + n) % n], r);
      const b = cut(p, pts[(i + 1) % n], r);
      d += `${cmd}${f(a[0])} ${f(a[1])} Q${f(p[0])} ${f(p[1])} ${f(b[0])} ${f(b[1])} `;
    });
    return d + 'Z';
  }
  // Demi-dessin (côté droit) -> dessin complet symétrique
  const mirror = (half) => half.concat(half.slice().reverse().map(([x, y, r]) => [2 * C - x, y, r]));
  const both = (half) => [roundPoly(half), roundPoly(half.map(([x, y, r]) => [2 * C - x, y, r]))];
  const pill = (x, y, w, h) => roundPoly([[x, y, w / 2], [x + w, y, w / 2], [x + w, y + h, w / 2], [x, y + h, w / 2]]);
  const pillC = (cx, y, w, h) => pill(cx - w / 2, y, w, h);
  const circle = (cx, cy, r) => `M${f(cx - r)} ${cy} a${r} ${r} 0 1 0 ${f(2 * r)} 0 a${r} ${r} 0 1 0 ${f(-2 * r)} 0 Z`;

  // Fuselage : nez arrondi, partie droite, cône de queue effilé
  function fuselage(fw, y0, y1, noseLen, tailLen, tailTip = 0.22) {
    const t = fw * tailTip; // demi-largeur au bout de la queue (petit = queue en lame)
    return `M${C} ${f(y0)} C${f(C + fw * 0.6)} ${f(y0)} ${f(C + fw)} ${f(y0 + noseLen * 0.45)} ${f(C + fw)} ${f(y0 + noseLen)} `
      + `L${f(C + fw)} ${f(y1 - tailLen)} C${f(C + fw)} ${f(y1 - tailLen * 0.35)} ${f(C + t * 1.6)} ${f(y1)} ${f(C + t)} ${f(y1)} `
      + `L${f(C - t)} ${f(y1)} C${f(C - t * 1.6)} ${f(y1)} ${f(C - fw)} ${f(y1 - tailLen * 0.35)} ${f(C - fw)} ${f(y1 - tailLen)} `
      + `L${f(C - fw)} ${f(y0 + noseLen)} C${f(C - fw)} ${f(y0 + noseLen * 0.45)} ${f(C - fw * 0.6)} ${f(y0)} ${C} ${f(y0)} Z`;
  }

  // Aile droite (bord d'attaque, saumon arrondi, bord de fuite avec cassure)
  function wingHalf(fw, w) {
    const leY = (x) => w.y + (w.sweep * (x - fw)) / (w.span - fw);
    const tipR = Math.min(2, w.tip / 2);
    let pts;
    if (w.tipStyle === 'raked') {
      // Bout d'aile en biseau (777) : le bord d'attaque part vers l'arrière et finit en pointe
      const rk = 4.5;
      pts = [[C + fw - 0.4, w.y, 0], [C + w.span - rk, leY(w.span - rk), 1.2], [C + w.span, leY(w.span) + w.tip, 0.5]];
    } else if (w.tipStyle === 'curved') {
      // Bout d'aile recourbé (A350) : même idée, mais en courbe douce
      const rk = 6;
      pts = [[C + fw - 0.4, w.y, 0], [C + w.span - rk, leY(w.span - rk), 4.5], [C + w.span, leY(w.span) + w.tip, 1.3]];
    } else {
      pts = [[C + fw - 0.4, w.y, 0], [C + w.span, leY(w.span), tipR], [C + w.span, leY(w.span) + w.tip, tipR * 0.7]];
    }
    if (w.kink) {
      const kx = fw + (w.span - fw) * w.kink;
      pts.push([C + kx, leY(kx) + w.kinkChord, w.kinkR ?? 1.2]);
    }
    pts.push([C + fw - 0.4, w.y + w.root, 0]);
    return { pts, leY };
  }

  // Carénages arrondis à la jonction aile-fuselage (avant et arrière de l'aile).
  // s = 1 pour le côté droit, -1 pour le côté gauche.
  function fairings(fw, w, leY, teY, s) {
    const X = (dx) => f(C + s * dx);
    const fl = w.fillet ?? 4;      // longueur du carénage le long du fuselage
    const k = fl * 0.9;            // distance couverte le long de l'aile
    const out = [];
    // devant : courbe qui part du fuselage et rejoint le bord d'attaque
    out.push(`M${X(fw - 0.6)} ${f(w.y - fl)} Q${X(fw + 0.3)} ${f(w.y + 0.3)} ${X(fw + k)} ${f(leY(fw + k))} `
      + `L${X(fw + k)} ${f(leY(fw + k) + 2.5)} L${X(fw - 0.6)} ${f(w.y + 2.5)} Z`);
    // derrière : courbe qui part du bord de fuite et rejoint le fuselage
    const ty = w.y + w.root;
    out.push(`M${X(fw - 0.6)} ${f(ty + fl * 0.7)} Q${X(fw + 0.3)} ${f(ty - 0.3)} ${X(fw + k)} ${f(teY(fw + k))} `
      + `L${X(fw + k)} ${f(teY(fw + k) - 2.5)} L${X(fw - 0.6)} ${f(ty - 2.5)} Z`);
    return out;
  }

  function build(o) {
    const base = [];   // contour + remplissage
    const detail = []; // parties plus foncées (hélices, dérive)
    const lines = [];  // liseré des moteurs
    const fw = o.fw;
    base.push(fuselage(fw, o.nose, o.tail, o.noseLen, o.tailLen, o.tailTip));
    const wing = wingHalf(fw, o.wing);
    base.push(...both(wing.pts));
    // Bord de fuite près de l'emplanture : droite entre l'emplanture et le point suivant
    const w = o.wing;
    const next = wing.pts[wing.pts.length - 2]; // cassure ou saumon (bord de fuite)
    const teY = (x) => w.y + w.root + ((next[1] - (w.y + w.root)) * (x - fw)) / (next[0] - C - fw);
    if (w.fillet !== 0) for (const s of [-1, 1]) base.push(...fairings(fw, w, wing.leY, teY, s));
    const t = o.tailp;
    base.push(...both([[C + fw * 0.45, t.y, 0], [C + t.span, t.y + t.sweep, Math.min(1.2, t.tip / 2)],
      [C + t.span, t.y + t.sweep + t.tip, Math.min(1, t.tip / 2)], [C + fw * 0.35, t.y + t.root, 0]]));
    // Moteurs sous les ailes : nacelle qui dépasse devant l'aile
    for (const e of o.engines || []) {
      for (const s of [-1, 1]) {
        const cx = C + s * e.dx;
        const top = wing.leY(e.dx) - e.l * (e.fwd ?? 0.55);
        const nacelle = pillC(cx, top, e.w, e.l);
        base.push(nacelle);
        lines.push(nacelle);
        if (e.prop) { // hélice : un trait fin devant la nacelle
          const prop = pillC(cx, top - 1.5, e.prop, 1.5);
          base.push(prop);
          detail.push(prop);
        }
      }
    }
    // Moteurs à l'arrière du fuselage (jets d'affaires, jets régionaux)
    for (const e of o.rear || []) {
      for (const s of [-1, 1]) {
        const cx = C + s * (fw + e.w / 2 + 0.5);
        const pod = pillC(cx, e.y, e.w, e.l);
        base.push(pod, pillC(C + s * (fw + 0.4), e.y + e.l * 0.35, 1.6, e.l * 0.35)); // nacelle + mât
        lines.push(pod);
      }
    }
    if (o.tailEngine) {
      const e = o.tailEngine;
      const pod = pillC(C, e.y, e.w, e.l);
      base.push(pod);
      lines.push(pod);
    }
    if (o.noseProp) {
      const prop = pillC(C, o.nose - 1.6, o.noseProp, 1.6);
      base.push(prop);
      detail.push(prop);
    }
    // Dérive (vue de dessus : une fine arête sur l'axe, à l'arrière)
    if (o.fin) detail.push(pillC(C, o.tail - o.tailLen * 0.95, 1, o.tailLen * 0.8));
    return { base: base.join(' '), detail: detail.join(' '), lines: lines.join(' ') };
  }

  // ---------------- Mesures de chaque famille ----------------
  const WIDE_TAIL = { y: 50, span: 12.5, sweep: 6, root: 8, tip: 3 };
  const DESIGNS = {
    // A380 : silhouette affinée (façon FR24) : fuselage large sans être massif,
    // très grande aile bien en flèche mais à corde plus fine, 4 moteurs très écartés
    jumbo4: build({ fw: 3.8, nose: 2, tail: 62, noseLen: 9.5, tailLen: 13.5, tailTip: 0.16, fin: true,
      wing: { y: 22, root: 15, span: 30, sweep: 16.5, tip: 2.5, kink: 0.38, kinkChord: 7.5, kinkR: 2, fillet: 4 },
      tailp: { y: 49.5, span: 12, sweep: 6.5, root: 7.5, tip: 2.6 },
      engines: [{ dx: 10.5, w: 3.3, l: 8, fwd: 0.6 }, { dx: 19.5, w: 3, l: 7.5, fwd: 0.6 }] }),
    // Boeing 747 : plus long que large, fuselage plus fin, long nez effilé,
    // ailes fines et nettement plus inclinées vers l'arrière, moteurs plus rapprochés
    b747: build({ fw: 3.6, nose: 1.5, tail: 62.5, noseLen: 10, tailLen: 13, fin: true,
      wing: { y: 23.5, root: 13.5, span: 28.5, sweep: 15.5, tip: 2.5, kink: 0.38, kinkChord: 7, fillet: 4.5 },
      tailp: { y: 50, span: 12, sweep: 7, root: 7.5, tip: 2.6 },
      engines: [{ dx: 9.5, w: 3.3, l: 8, fwd: 0.65 }, { dx: 17.5, w: 3.1, l: 7.5, fwd: 0.65 }] }),
    // A340 : long et fin, plus long que large
    quad4: build({ fw: 3.2, nose: 1.5, tail: 62.5, noseLen: 8, tailLen: 13, fin: true,
      wing: { y: 23, root: 13, span: 27.5, sweep: 12, tip: 2.6, kink: 0.35, kinkChord: 7 }, tailp: WIDE_TAIL,
      engines: [{ dx: 10, w: 3, l: 7.5, fwd: 0.6 }, { dx: 18.5, w: 2.8, l: 7, fwd: 0.6 }] }),
    tri: build({ fw: 3.6, nose: 1.5, tail: 62.5, noseLen: 8, tailLen: 13,
      wing: { y: 23, root: 14, span: 27.5, sweep: 12, tip: 2.8, kink: 0.33, kinkChord: 7.5 }, tailp: WIDE_TAIL,
      engines: [{ dx: 11.5, w: 4.4, l: 9.5 }], tailEngine: { y: 44, w: 4.4, l: 12 } }),
    // 777 / A350 / 787 : un peu plus long que large, gros réacteurs
    wide: build({ fw: 3.6, nose: 1.5, tail: 62.5, noseLen: 8, tailLen: 13, fin: true,
      wing: { y: 22.5, root: 14.5, span: 29, sweep: 12.5, tip: 2.8, kink: 0.33, kinkChord: 7.5, fillet: 4.5 }, tailp: WIDE_TAIL,
      engines: [{ dx: 11, w: 4.3, l: 9.5, fwd: 0.6 }] }),
    // Boeing 777 : long et élancé, énormes réacteurs, bouts d'ailes en biseau, queue en lame
    b777: build({ fw: 3.5, nose: 1, tail: 63, noseLen: 7.5, tailLen: 14, tailTip: 0.1, fin: true,
      wing: { y: 23, root: 14, span: 28, sweep: 13, tip: 2.6, kink: 0.33, kinkChord: 7.2, fillet: 4.5, tipStyle: 'raked' },
      tailp: { y: 50.5, span: 12.5, sweep: 6.5, root: 8, tip: 2.6 },
      engines: [{ dx: 11, w: 5.4, l: 11, fwd: 0.6 }] }),
    // Airbus A350 : presque carré, long nez galbé, bouts d'ailes recourbés, bord de fuite en courbe douce
    a350: build({ fw: 3.7, nose: 2.5, tail: 61.5, noseLen: 10, tailLen: 12.5, tailTip: 0.28, fin: true,
      wing: { y: 22, root: 15, span: 29.5, sweep: 13.5, tip: 2.6, kink: 0.36, kinkChord: 7.8, kinkR: 3.5, fillet: 5, tipStyle: 'curved' },
      tailp: { y: 49.5, span: 12.5, sweep: 6, root: 8, tip: 2.8 },
      engines: [{ dx: 11.5, w: 4.6, l: 10, fwd: 0.6 }] }),
    narrow: build({ fw: 3, nose: 3, tail: 61, noseLen: 7, tailLen: 12, fin: true,
      wing: { y: 25, root: 13, span: 29, sweep: 10, tip: 3, kink: 0.35, kinkChord: 7 },
      tailp: { y: 51, span: 11, sweep: 5, root: 7, tip: 3 },
      engines: [{ dx: 10.5, w: 3.4, l: 8, fwd: 0.6 }] }),
    // CRJ / ERJ : ailes courtes, moteurs à l'arrière
    rearjet: build({ fw: 2.6, nose: 3, tail: 61, noseLen: 7, tailLen: 10, fin: true,
      wing: { y: 27, root: 10, span: 22, sweep: 7, tip: 2.4, fillet: 3 },
      tailp: { y: 54, span: 10, sweep: 4.5, root: 5.5, tip: 2.4 },
      rear: [{ y: 40, w: 3.6, l: 9.5 }] }),
    bizjet: build({ fw: 2.5, nose: 4, tail: 60, noseLen: 7, tailLen: 9, fin: true,
      wing: { y: 27, root: 10, span: 26, sweep: 7, tip: 2.4, fillet: 3 },
      tailp: { y: 53, span: 10, sweep: 5, root: 5, tip: 2.2 },
      rear: [{ y: 40, w: 3.4, l: 8.5 }] }),
    turboprop: build({ fw: 2.7, nose: 4, tail: 61, noseLen: 6, tailLen: 11, fin: true,
      wing: { y: 22, root: 7, span: 30, sweep: 0.8, tip: 3.8, fillet: 2.5 },
      tailp: { y: 52, span: 10, sweep: 2, root: 6, tip: 3.2 },
      engines: [{ dx: 9, w: 3.2, l: 11, prop: 12, fwd: 0.6 }] }),
    turboprop4: build({ fw: 3.6, nose: 3, tail: 61, noseLen: 7, tailLen: 12, fin: true,
      wing: { y: 21, root: 9, span: 30, sweep: 2.5, tip: 4, fillet: 3 },
      tailp: { y: 51, span: 12, sweep: 3, root: 7, tip: 3.4 },
      engines: [{ dx: 9.5, w: 3, l: 10, prop: 9, fwd: 0.6 }, { dx: 19.5, w: 3, l: 10, prop: 9, fwd: 0.6 }] }),
    // Avion d'entraînement à hélice (PC-21, PC-7, T-6 Texan, Tucano…) : hélice à l'avant,
    // ailes basses effilées, long fuselage avec cockpit en tandem
    trainer: build({ fw: 2.3, nose: 5, tail: 60, noseLen: 9, tailLen: 15, fin: true,
      wing: { y: 27, root: 10, span: 25, sweep: 2.5, tip: 4, fillet: 2.5 },
      tailp: { y: 51.5, span: 10.5, sweep: 1.5, root: 6, tip: 3.8 },
      noseProp: 12 }),
    light: build({ fw: 2.4, nose: 7, tail: 59, noseLen: 5, tailLen: 14, fin: true,
      wing: { y: 19, root: 6.5, span: 29, sweep: 0, tip: 6, fillet: 0 },
      tailp: { y: 51, span: 10, sweep: 0.5, root: 5.5, tip: 4.5 },
      noseProp: 13 }),
    glider: build({ fw: 1.7, nose: 13, tail: 57, noseLen: 5, tailLen: 16,
      wing: { y: 24, root: 5, span: 30.5, sweep: 0.5, tip: 2, fillet: 0 },
      tailp: { y: 53, span: 7, sweep: 0, root: 3.6, tip: 2.6 } }),
    // Bombardier B-52 : plus large que long, ailes fines très en flèche,
    // 8 réacteurs groupés par deux sous les ailes
    b52: build({ fw: 2.5, nose: 5, tail: 59, noseLen: 5, tailLen: 11, tailTip: 0.3, fin: true,
      wing: { y: 17, root: 9.5, span: 31, sweep: 19, tip: 3.6, fillet: 2.5 },
      tailp: { y: 49.5, span: 10, sweep: 5.5, root: 5.5, tip: 2.6 },
      engines: [9.2, 12.2, 18.2, 21.2].map((dx) => ({ dx, w: 2.1, l: 7.5, fwd: 0.8 })) }),
    // Bombardier B-1 : long nez pointu, ailes mobiles, 4 réacteurs groupés sous le ventre
    b1: (() => {
      const d = build({ fw: 2.9, nose: 2, tail: 62, noseLen: 15, tailLen: 14, tailTip: 0.12, fin: true,
        wing: { y: 29, root: 11, span: 28, sweep: 11, tip: 2.6, fillet: 0 },
        tailp: { y: 52, span: 10, sweep: 5, root: 6, tip: 2.4 },
        rear: [{ y: 36, w: 4, l: 14 }] });
      d.base += ' ' + both([[34.5, 15, 0], [42, 33, 1], [40, 42, 1], [34, 42, 0]]).join(' ');
      return d;
    })(),
    // U-2 (et drone Global Hawk) : immenses ailes fines et droites, petit fuselage
    u2: build({ fw: 2.3, nose: 13, tail: 55, noseLen: 9, tailLen: 14, fin: true,
      wing: { y: 28, root: 7, span: 31, sweep: 2.5, tip: 2.4, fillet: 2 },
      tailp: { y: 48.5, span: 9, sweep: 1.5, root: 4.5, tip: 2.4 } }),
    // Bombardier furtif B-2 : aile volante, sans fuselage ni queue
    b2: {
      base: roundPoly(mirror([[32, 18, 0], [62, 41.5, 1], [59.5, 44.5, 0.8], [50, 38, 0.5], [43.5, 43.5, 0.5], [37.5, 39, 0.5], [32, 44, 0]])),
      detail: '',
    },
    fighter: {
      base: roundPoly(mirror([[32, 2, 0], [33.8, 8, 2], [35, 16, 0], [35.2, 21, 0], [41, 25.5, 0.6], [41, 27.2, 0.6],
        [35.5, 27.5, 0], [35.8, 29, 0], [56, 47, 1.4], [56, 51, 1], [37.5, 51, 0], [35.6, 58, 0.6], [33.2, 61.5, 0.6]])),
      detail: pillC(32, 8, 2.8, 9) + ' ' + pillC(32, 50, 1.3, 11),
    },
    heli: {
      base: [
        `M32 17 C36.5 17 38.6 21 38.6 26 C38.6 32 35.6 37 33.4 39 L30.6 39 C28.4 37 25.4 32 25.4 26 C25.4 21 27.5 17 32 17 Z`,
        pillC(32, 36, 2.4, 21), pill(27, 53.5, 10, 2.4), pill(6, 25, 52, 2.2), pill(30.9, 1.5, 2.2, 49),
      ].join(' '),
      detail: [circle(32, 26, 2.2), pillC(32, 18.5, 5, 6)].join(' '),
      disc: circle(32, 26, 25),
    },
    vehicle: { base: pill(25, 22, 14, 20), detail: pillC(32, 24, 10, 6) },
  };

  // Taille à l'écran (en pixels) : un A380 apparaît plus gros qu'un Cessna
  const SIZES = { trainer: 24, jumbo4: 39, b747: 40, b777: 37, a350: 35, quad4: 36, tri: 36, wide: 35, narrow: 30, rearjet: 27, turboprop: 27,
    turboprop4: 33, bizjet: 24, light: 22, glider: 23, u2: 36, b52: 42, b1: 36, b2: 36, fighter: 26, heli: 27, vehicle: 12 };

  // Noms en français (affichés dans le panneau d'informations)
  const LABELS = { trainer: 'Avion d\'entraînement à hélice', jumbo4: 'Très gros porteur à deux ponts, 4 réacteurs', b747: 'Boeing 747, 4 réacteurs', b777: 'Boeing 777, 2 très gros réacteurs', a350: 'Airbus A350, 2 réacteurs', quad4: 'Long-courrier, 4 réacteurs', tri: 'Triréacteur',
    wide: 'Long-courrier, 2 réacteurs', narrow: 'Moyen-courrier, 2 réacteurs', rearjet: 'Jet régional (moteurs à l\'arrière)',
    turboprop: 'Bimoteur à hélices', turboprop4: 'Quadrimoteur à hélices', bizjet: 'Jet d\'affaires', light: 'Avion léger',
    glider: 'Planeur', u2: 'Avion espion de très haute altitude', b52: 'Bombardier B-52, 8 réacteurs', b1: 'Bombardier B-1, 4 réacteurs', b2: 'Bombardier furtif B-2, aile volante', fighter: 'Avion militaire / de chasse', heli: 'Hélicoptère', vehicle: 'Véhicule au sol' };

  // ---------------------------------------------------------------
  // Type d'appareil (champ « t », code OACI comme A388) -> silhouette
  // L'ordre compte : la première règle qui correspond gagne.
  // ---------------------------------------------------------------
  const RULES = [
    ['vehicle', /^(GND|TWR|EMER|SERV|TEST)$/],
    ['heli', /^(EC\d|LYNX|WILD|H1[2-7]\d|H160|H175|AS3[25]|AS5|AS65|A1[0-9]9|A109|A119|A139|A169|A189|R22|R44|R66|B06|B06T|B407|B412|B427|B429|B430|B505|S76|S92|NH90|EH10|EXPL|MD52|MD60|SA3|SA34|SA36|ALO2|ALO3|PUMA|TIGR|AW\d|BK17|UH1|H60|H47|CH47|K226|MI8|MI17|MI24|KA32|G2CA|CABR)/],
    ['b747', /^(B74\d|B74[A-Z]|BLCF)/],
    ['jumbo4', /^(A38\d|A124|A225|AN22)/],
    ['quad4', /^(A34\d|C5M|IL96|IL76|IL62|C17$|K35R|K35E|C135|E3TF|E3CF|E6|B703|B707|DC8\d|B46\d|RJ[0-9]{2}|VC10)/],
    ['tri', /^(MD11|DC10|KC10|L101|B72\d|TU54)/],
    ['b777', /^(B77\d|B77[A-Z])/],
    ['a350', /^(A35\d|A35K)/],
    ['wide', /^(A30\d|A30B|A310|A33\d|B76\d|B78\d|B78X|IL86|K46|KC46|MRTT)/],
    ['turboprop4', /^(A400|C130|C30J|L188|AN12|DHC7|P3$|ATL2|E2C|E2D|C160)/],
    ['trainer', /^(PC21|PC7|PC9|PC9M|T6$|TEX2|TUCA|EMB314|T27|F260|SF26|G12T)/],
    ['u2', /^(U2|Q4|GLHK)/],
    ['b52', /^B52/],
    ['b1', /^B1B?$/],
    ['b2', /^B2$/],
    ['fighter', /^(EUFI|RFAL|F16|F15|F18|FA18|F35|F22|F14|F4$|F5$|M2000|MIR2|MIR4|GRIF|TORN|HAWK|ALPH|A10|L39|L159|M346|M345|T38|T45|SU2[4-7]|SU3[0-5]|MG29|MG31|J39|AJET|K8|MB339|SB39)/],
    ['rearjet', /^(CRJ\d|T134|CRJX|E135|E145|E35L|F100|F70|F28|MD8\d|MD9\d|B712|DC9\d|SU95|ARJ21)/],
    ['bizjet', /^(C25[A-C]|C500|C501|C510|C525|C526|C550|C551|C55B|C560|C56X|C650|C680|C68A|C700|C750|CL30|CL35|CL60|CL64|GL5T|GL6T|GL7T|GL8T|GLEX|GLF\d|G150|G200|G280|GA[5-8]C|F2TH|F900|FA50|FA6X|FA7X|FA8X|FA10|FA20|E50P|E55P|E545|E550|E500|LJ\d\d|PC24|H25[A-C]|HA4T|HDJT|PRM1|EA50|SF50|BE40|PRM|ASTR|WW24|GALX|C68|D328J|J328)/],
    ['narrow', /^(A31[89]|A32\d|A3[12]N|A19N|A20N|A21N|A22[01]|BCS[13]|B73\d|B3[789]M|B3XM|B75\d|E17\d|E19\d|E2\d\d|E75[LS]|E290|E295|C919|SU9|T204|TU34|A148|MC21|BA11|B721|B722)/],
    ['turboprop', /^(AT4\d|C27J|A748|M28|AT5\d|AT7\d|ATP|DH8[A-D]|DHC6|DHC8|SF34|SB20|D228|D328|JS3\d|JS4\d|F27|F50|B190|B350|BE20|BE30|BE9L|BE99|C208|C212|CN35|C295|E110|E120|L410|SW[2-4]|SH36|SH33|PC6T|AN24|AN26|AN28|AN30|AN32|Y12|MA60|P180|P68|P68T|BN2|BN2P|DO28|PA31|PA42|C404|F406|C414|C421|C340|C310|PA34|PA44|DA42|DA62|BE58|BE55|BE60|BE76|TWEN|AC90|AC95)/],
    ['glider', /^(GLID|ASK\d|ASW\d|ASG\d|DG\d|LS\d|ARCP|DISC|NIMB|VENT|DUOD|JS1|ANTA|SZD|G103|G109|TAIF)/],
    ['light', /^(C1[0-9]\d|C2[0-9]\d|C17\d|C77R|C82|P28[A-U]?|P32|P46|PA1[0-9]|PA2[0-9]|PA3[028]|PA46|SR2\d|S22T|DR[1-4]\d|DA[24]\d|DV20|BE3[356]|BE23|BE24|M20[A-Z]?|TB[1-3]\d|TBM\d|RV\d|CH7\d|PC12|PC6|PC7|PC9|AA5|AT3|C42|CTSW|WT9|TL20|ULAC|ZZZZ|ROBN|JAB4|R200|R300|R2T|SAVG|DYN|EV97|G115|GA8|AR11|COL4|CRUZ|SIRA|P92|P2008|P210|SPIT|YK52|CAP\d|EXTR|PITS|T28|HUSK|A210|A22|TECN)/],
  ];
  // Si le type est inconnu, on se sert de la catégorie ADS-B
  const CATEGORY_FALLBACK = { A1: 'light', A2: 'bizjet', A3: 'narrow', A4: 'narrow', A5: 'wide', A6: 'fighter', A7: 'heli',
    B1: 'glider', B2: 'light', B4: 'light', B6: 'light', C1: 'vehicle', C2: 'vehicle', C3: 'vehicle' };

  const ruleShape = (t) => { for (const [shape, re] of RULES) if (re.test(t)) return shape; return null; };
  const GIANTS = new Set(['jumbo4', 'b747']);
  const WIDEBODIES = new Set(['jumbo4', 'b747', 'b777', 'a350', 'wide', 'quad4', 'tri']);
  // Le type donné par la base de données est-il fiable pour CET avion ?
  // - Immatriculations F-W… : avions d'essai ou provisoires (Airbus à Toulouse).
  //   Leurs codes sont réutilisés d'un avion neuf à l'autre : le type est souvent périmé.
  // - Le type contredit la catégorie que l'avion émet lui-même (un A380 ou un 747
  //   se déclare toujours « très gros », A5).
  function typeTrusted(ac) {
    const t = String(ac.t || '').toUpperCase();
    if (!t) return true;
    if (/^F-W/.test(String(ac.r || '').toUpperCase())) return false;
    const s = ruleShape(t);
    const c = ac.category || '';
    if (s && GIANTS.has(s) && /^A[1-4]$/.test(c)) return false;
    if (s && WIDEBODIES.has(s) && /^A[12]$/.test(c)) return false;
    return true;
  }

  function shapeOf(ac) {
    const t = String(ac.t || '').toUpperCase();
    if (ac.category === 'A7') return 'heli';
    if (/^C[123]$/.test(ac.category || '')) return 'vehicle';
    if (t && typeTrusted(ac)) { const s = ruleShape(t); if (s) return s; }
    return CATEGORY_FALLBACK[ac.category] || 'narrow';
  }

  const svgCache = {};
  function svgOf(shape) {
    if (!svgCache[shape]) {
      const d = DESIGNS[shape] || DESIGNS.narrow;
      // Un seul trait : le contour (o) derrière, la couleur (f) devant.
      // Les moteurs font partie de la silhouette (petites bosses du contour).
      // Chaque partie est un tracé séparé : ainsi deux parties qui se chevauchent
      // ne peuvent jamais « s'annuler » et laisser un trou.
      const parts = d.base.split(/(?=M)/).map((s) => s.trim()).filter(Boolean);
      svgCache[shape] = '<svg viewBox="0 0 64 64"><g class="o">'
        + parts.map((p) => `<path d="${p}"/>`).join('')
        + '</g><g class="f">' + parts.map((p) => `<path d="${p}"/>`).join('') + '</g></svg>';
    }
    return svgCache[shape];
  }

  // Les mêmes tracés, pour dessiner sur un canvas (beaucoup d'avions à l'écran)
  const pathsOf = (shape) => (DESIGNS[shape] || DESIGNS.narrow).base.split(/(?=M)/).map((s) => s.trim()).filter(Boolean);

  window.PLANE_SHAPES = { shapeOf, typeTrusted, svgOf, pathsOf, size: (s) => SIZES[s] || 28, label: (s) => LABELS[s] || s, all: Object.keys(DESIGNS) };
})();
