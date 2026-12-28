'use strict';
/* =====================================================================
   Défis du simulateur de vol (simulateur.js)
   Chaque défi a trois buts : un but atteint, une étoile. Sans le premier, pas d'étoile.
   Les résultats restent dans le navigateur (« radar-defis »).

   Sortes de défis :
   - pose : une approche, puis l'atterrissage ;
   - eau : un amerrissage, moteurs coupés ;
   - anneaux : un parcours chronométré ;
   - monte : une altitude à atteindre au plus vite ;
   - ras : rester tout près de l'eau, à grande vitesse.
   ===================================================================== */
window.DEFIS = (() => {
  const nf = new Intl.NumberFormat('fr-FR'), nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const RAD = Math.PI / 180;
  const temps = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; // 95 -> 1:35
  const duree = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, '0')}` : ''}`);

  // ----- Buts -----
  const surPiste = { t: 'Te poser sur la piste', ok: (r) => r.piste };
  const doux = (v) => ({ t: `Toucher à moins de ${nf1.format(v)} m/s`, ok: (r) => r.descente < v, v: (r) => `${nf1.format(r.descente)} m/s` });
  const axe = (m) => ({ t: `Rester à moins de ${m} m du milieu`, ok: (r) => Math.abs(r.cote) < m, v: (r) => `${nf1.format(Math.abs(r.cote))} m` });
  const court = (m) => ({ t: `Toucher dans les ${nf.format(m)} premiers mètres`, ok: (r) => r.seuil >= 0 && r.seuil < m, v: (r) => `${nf.format(Math.round(r.seuil))} m` });
  const chrono = (s) => ({ t: `En moins de ${duree(s)}`, ok: (r) => r.t < s, v: (r) => temps(r.t) });
  const tenir = (s) => ({ t: `Tenir ${s} secondes en tout`, ok: (r) => r.ras >= s, v: (r) => `${Math.floor(r.ras)} s` });

  // Parcours au-dessus de l'eau, de Nice à Monaco : [latitude, longitude, altitude en mètres]
  const COTE = [[43.6130, 7.1930, 280], [43.6330, 7.2230, 160], [43.6540, 7.2480, 90], [43.6705, 7.2720, 150], [43.6790, 7.3010, 230], [43.6860, 7.3310, 210], [43.7000, 7.3620, 100], [43.7150, 7.3900, 190], [43.7270, 7.4200, 130], [43.7430, 7.4440, 240]];

  // Un ciel, une heure et un vent choisis pour chaque défi : tout le monde part avec les mêmes conditions
  const LISTE = [
    { id: 'premier', sorte: 'pose', nom: 'Premier atterrissage', lieu: 'Nice', avion: 'light', aero: 'LFMN', bout: '04L', texte: 'Le petit Cessna, un ciel calme et la mer devant la piste.', buts: [surPiste, doux(1.5), axe(6)] },
    { id: 'anneaux', sorte: 'anneaux', nom: 'Slalom sur la Riviera', lieu: 'De Nice à Monaco', avion: 'delta', aero: 'LFMN', texte: 'Dix anneaux à traverser le long de la côte, du plus vite que tu peux.', parcours: COTE, rayon: 110, debut: { lat: 43.5960, lon: 7.1600, z: 320, cap: 52, vi: 330 }, buts: [{ t: 'Passer dans 8 anneaux sur 10', ok: (r) => r.passes >= 8, v: (r) => `${r.passes} sur ${r.sur}` }, { t: 'N\'en rater aucun', ok: (r) => r.passes === r.sur }, chrono(120)] },
    { id: 'ras', sorte: 'ras', nom: 'Au ras des vagues', lieu: 'Baie des Anges', avion: 'delta', aero: 'LFMN', texte: 'Sous 40 mètres et à plus de 800 km/h. Une minute trente pour marquer du temps.', bas: 40, vite: 800, limite: 90, but: 75, debut: { lat: 43.4300, lon: 7.0800, z: 260, cap: 75, vi: 430 }, buts: [tenir(20), tenir(50), tenir(75)] },
    { id: 'alerte', sorte: 'monte', nom: 'Décollage sur alerte', lieu: 'Porte-avions', avion: 'delta', aero: 'PONT', mode: 'sol', haut: 5000, texte: 'Catapulte, puis tout droit vers le ciel : 5 000 mètres au plus vite.', buts: [{ t: 'Atteindre 5 000 m d\'altitude', ok: (r) => r.monte }, chrono(95), chrono(70)] },
    { id: 'plage', sorte: 'pose', nom: 'Au-dessus de la plage', lieu: 'Saint-Martin', avion: 'b747', aero: 'TNCM', bout: '10', texte: 'Un 747 passe juste au-dessus du sable avant la piste de Juliana.', buts: [surPiste, court(450), doux(2)] },
    { id: 'londres', sorte: 'pose', nom: 'Londres de nuit', lieu: 'London City', avion: 'e190', aero: 'EGLC', bout: '27', heure: 'nuit', texte: 'Une piste courte posée sur les docks, au milieu des lumières.', buts: [surPiste, court(300), doux(1.8)] },
    { id: 'innsbruck', sorte: 'pose', nom: 'Entre les montagnes', lieu: 'Innsbruck', avion: 'narrow', aero: 'LOWI', bout: '26', temps: 'pluie', texte: 'Il pleut dans la vallée, et les sommets sont dans les nuages.', buts: [surPiste, doux(2), axe(6)] },
    { id: 'megeve', sorte: 'pose', nom: 'La piste en pente', lieu: 'Megève', avion: 'tbm', aero: 'LFHM', temps: 'hiver', texte: 'Grand soleil et neige damée : on s\'y pose en montant.', buts: [surPiste, doux(2.6), axe(4)] },
    { id: 'lukla', sorte: 'pose', nom: 'Au pied de l\'Everest', lieu: 'Lukla', avion: 'twinotter', aero: 'VNLK', texte: 'Un mur au bout, un ravin devant : pas de deuxième essai.', buts: [surPiste, court(160), doux(2.6)] },
    { id: 'madere', sorte: 'pose', nom: 'Vent de travers', lieu: 'Madère', avion: 'a20n', aero: 'LPMA', bout: '05', vent: 'fort', texte: 'Des rafales de côté, une piste sur pilotis, et la mer juste en dessous.', buts: [surPiste, axe(9), doux(2.6)] },
    { id: 'hudson', sorte: 'eau', nom: 'Moteurs coupés', lieu: 'New York', avion: 'narrow', aero: 'KLGA', texte: 'Plus de moteurs au-dessus de Manhattan. Il ne reste que le fleuve.', debut: { lat: 40.8560, lon: -73.9490, z: 640, cap: 205, vi: 215 }, buts: [{ t: 'Amerrir sans casser l\'avion', ok: (r) => r.amerri }, doux(2), { t: 'Garder les ailes à plat, à 3° près', ok: (r) => Math.abs(r.roulis) < 3, v: (r) => `${nf1.format(Math.abs(r.roulis))}°` }] },
    { id: 'appontage', sorte: 'pose', nom: 'Appontage', lieu: 'Porte-avions', avion: 'delta', aero: 'PONT', texte: 'Deux cents mètres de pont, trois câbles, et pas d\'arrondi.', buts: [{ t: 'Accrocher un brin', ok: (r) => r.brin != null, v: (r) => (r.brin == null ? '' : `n° ${r.brin + 1}`) }, axe(2), { t: 'Prendre le brin n° 2', ok: (r) => r.brin === 1 }] },
  ];
  for (const d of LISTE) Object.assign(d, { temps: 'beau', heure: 'jour', vent: 'calme', bout: '', mode: d.debut ? 'vol' : 'approche', ...d });

  // ----- Résultats gardés dans le navigateur -----
  const lis = () => { try { const r = JSON.parse(localStorage.getItem('radar-defis') || '{}'); return r && typeof r === 'object' ? r : {}; } catch { return {}; } };
  function garde(d, e, t) { // meilleur nombre d'étoiles et, pour les défis chronométrés, meilleur temps
    const r = lis(), a = r[d.id] || { e: 0 }, mieux = e > a.e || Boolean(e && t && (!a.t || t < a.t));
    r[d.id] = { e: Math.max(a.e || 0, e), ...(e && t ? { t: Math.min(a.t || Infinity, Math.round(t * 10) / 10) } : a.t ? { t: a.t } : {}) };
    try { localStorage.setItem('radar-defis', JSON.stringify(r)); } catch { /* navigation privée */ }
    return mieux;
  }
  const total = () => { const r = lis(); return LISTE.reduce((s, d) => s + (r[d.id]?.e || 0), 0); };
  const suivant = (d) => LISTE[(LISTE.indexOf(d) + 1) % LISTE.length];

  // ----- Pendant le vol -----
  function commence(d, O) {
    const e = { d, t: 0, ras: 0, i: 0, passes: 0, av: null, anneaux: null, g: null, fini: false };
    if (d.parcours) {
      const P = d.parcours.map(([lat, lon, z]) => ({ x: O.mercX(lon), y: O.mercY(lat), z, s: O.perMetre(lat) }));
      e.anneaux = P.map((p, i) => { // chaque anneau regarde vers la suite du parcours
        const a = P[i - 1] || p, b = P[i + 1] || p, v = [b.x - a.x, -(b.y - a.y)], l = Math.hypot(...v) || 1;
        return { ...p, n: [v[0] / l, v[1] / l] };
      });
    }
    return e;
  }
  // Un pas : renvoie « raté », « passé » ou « fin » quand il se passe quelque chose
  function pas(e, vol, dt) {
    const { d } = e; let signe = '';
    e.t += dt;
    if (e.anneaux) {
      const a = e.anneaux[e.i], r = d.rayon, E = (vol.x - a.x) / a.s, N = -(vol.y - a.y) / a.s, av = E * a.n[0] + N * a.n[1];
      if (av >= 0) {
        const ok = e.av != null && Math.hypot(E * a.n[1] - N * a.n[0], vol.z - a.z) < r;
        a.ok = ok; if (ok) e.passes++;
        signe = ok ? 'passé' : 'raté'; e.i++; e.av = null;
        if (e.i >= e.anneaux.length) signe = 'fin';
      } else e.av = av;
    } else if (d.sorte === 'monte') { if (vol.z >= d.haut) { e.monte = true; signe = 'fin'; } }
    else if (d.sorte === 'ras') {
      e.dedans = !vol.sol && vol.h < d.bas && vol.vsol * 3.6 > d.vite && vol.sous.eau; if (e.dedans) e.ras += dt;
      if (e.t >= d.limite || e.ras >= d.but) signe = 'fin';
    }
    return signe;
  }
  // Ce que montre le bandeau : flèche vers le prochain anneau, chrono
  function bandeau(e, vol) {
    const { d } = e;
    if (e.anneaux) {
      const a = e.anneaux[Math.min(e.i, e.anneaux.length - 1)], E = (a.x - vol.x) / a.s, N = -(a.y - vol.y) / a.s, l = Math.hypot(E, N), dz = a.z - vol.z, site = Math.atan2(dz, Math.max(l, 1)) / RAD;
      return { cap: Math.atan2(E, N) / RAD, titre: `Anneau ${Math.min(e.i + 1, e.anneaux.length)} sur ${e.anneaux.length}`, texte: `${l < 1000 ? `${nf.format(Math.round(l / 50) * 50)} m` : `${nf1.format(l / 1000)} km`}${Math.abs(dz) > 60 && Math.abs(site) > 1.5 ? ` · plus ${dz > 0 ? 'haut' : 'bas'}` : ''} · ${temps(e.t)}` };
    }
    if (d.sorte === 'monte') return { titre: `Monte à ${nf.format(d.haut)} m`, texte: `${nf.format(Math.max(0, Math.round(vol.z / 50) * 50))} m · ${temps(e.t)}` };
    if (d.sorte === 'ras') return { titre: `${Math.floor(e.ras)} s sur ${d.but}`, texte: `${e.dedans ? 'ça compte !' : vol.h >= d.bas ? `descends sous ${d.bas} m` : `plus vite que ${d.vite} km/h`} · reste ${temps(Math.max(0, d.limite - e.t))}`, actif: e.dedans };
    return null;
  }

  // ----- Anneaux en 3D -----
  function dessine(THREE, e) {
    if (!e.anneaux) return null;
    const g = new THREE.Group(), R = e.d.rayon, tube = new THREE.TorusGeometry(R, 3.2, 10, 84), halo = new THREE.TorusGeometry(R, 7, 8, 84), jette = [tube, halo];
    e.anneaux.forEach((a) => {
      const m = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, fog: false }), h = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false }), q = new THREE.Group();
      jette.push(m, h); q.add(new THREE.Mesh(tube, m), new THREE.Mesh(halo, h)); q.children[1].renderOrder = 3;
      // Repère de la vue : est, nord, haut. L'anneau est debout, face au parcours
      q.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(a.n[1], -a.n[0], 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-a.n[0], -a.n[1], 0)));
      a.q = q; g.add(q);
    });
    const jaune = new THREE.Color('#ffbe0b'), bleu = new THREE.Color('#1fb6e8');
    e.g = g; e.jette = () => { g.removeFromParent(); for (const j of jette) j.dispose(); e.g = null; };
    e.place = (vol, nuit) => {
      const t = performance.now() / 1000;
      e.anneaux.forEach((a, i) => {
        const k = i - e.i, { q } = a; q.visible = k >= 0 && k < 5; if (!q.visible) return;
        q.position.set((a.x - vol.x) / a.s, -(a.y - vol.y) / a.s, a.z - vol.z);
        const [m, h] = q.children.map((c) => c.material), pouls = k ? 1 : 0.86 + 0.14 * Math.sin(t * 5);
        m.color.copy(k ? bleu : jaune); h.color.copy(k ? bleu : jaune); m.opacity = [1, 0.8, 0.5, 0.32, 0.2][k]; h.opacity = [0.26, 0.14, 0.08, 0.05, 0.03][k] * pouls * (1 + (nuit || 0));
        const loin = Math.hypot(q.position.x, q.position.y); q.children[0].scale.set(1, 1, 1 + loin / 2500); // de loin, l'anneau s'épaissit un peu pour rester visible
      });
    };
    return g;
  }

  // ----- Résultat -----
  function juge(e, r) {
    const R = { t: e.t, ras: e.ras, monte: e.monte, passes: e.passes, sur: e.anneaux?.length || 0, piste: false, descente: 99, cote: 99, seuil: -1, brin: null, roulis: 99, amerri: false, ...r };
    const buts = e.d.buts.map((b) => ({ t: b.t, ok: Boolean(b.ok(R)), v: b.v ? b.v(R) : '' })), n = buts[0].ok ? buts.filter((b) => b.ok).length : 0;
    if (!buts[0].ok) for (const b of buts) b.ok = false;
    const chronometre = e.d.sorte === 'anneaux' || e.d.sorte === 'monte';
    return { n, buts, record: garde(e.d, n, chronometre ? e.t : 0) };
  }

  return { LISTE, lis, total, suivant, commence, pas, bandeau, dessine, juge, temps };
})();
