'use strict';
/* =====================================================================
   Défis du simulateur de vol (simulateur.js)
   Chaque défi a trois niveaux, et chaque niveau trois buts : un but atteint, une étoile. Sans le premier, pas d'étoile.
   « Difficile » et « Expert » reprennent le défi et n'écrivent que ce qui change (voir NIVEAUX et « plus »).
   Les résultats restent dans le navigateur (« radar-defis »).

   Sortes de défis :
   - pose : une approche, puis l'atterrissage (« panne » : moteurs coupés dès le départ) ;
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

  // Difficile : le retour, au soleil couchant. Expert : la vallée du Var, de la mer jusqu'aux gorges du Chaudan
  const RETOUR = [[43.7430, 7.4440, 220], [43.7310, 7.4230, 90], [43.7190, 7.4010, 200], [43.7100, 7.3780, 80], [43.6990, 7.3560, 180], [43.6870, 7.3330, 220], [43.6780, 7.3060, 110], [43.6760, 7.2830, 60], [43.6670, 7.2620, 160], [43.6540, 7.2430, 70], [43.6370, 7.2260, 180], [43.6170, 7.2050, 90]];
  const VAR = [[43.6760, 7.1980, 140], [43.6950, 7.1865, 110], [43.7150, 7.1860, 140], [43.7350, 7.1825, 120], [43.7480, 7.1865, 180], [43.7600, 7.1980, 150], [43.7730, 7.2110, 200], [43.7880, 7.2135, 170], [43.8000, 7.2010, 240], [43.8130, 7.1895, 200], [43.8280, 7.1890, 270], [43.8420, 7.1935, 300], [43.8540, 7.1955, 330], [43.8660, 7.1980, 420]];
  const anneaux = (n, sur) => ({ t: `Passer dans ${n} anneaux sur ${sur}`, ok: (r) => r.passes >= n, v: (r) => `${r.passes} sur ${r.sur}` }), tous = { t: 'N\'en rater aucun', ok: (r) => r.passes === r.sur };
  const amerrir = { t: 'Amerrir sans casser l\'avion', ok: (r) => r.amerri }, plat = (a) => ({ t: `Garder les ailes à plat, à ${a}° près`, ok: (r) => Math.abs(r.roulis) < a, v: (r) => `${nf1.format(Math.abs(r.roulis))}°` });
  const monter = (z) => ({ t: `Atteindre ${nf.format(z)} m d'altitude`, ok: (r) => r.monte });
  const brin = { t: 'Accrocher un brin', ok: (r) => r.brin != null, v: (r) => (r.brin == null ? '' : `n° ${r.brin + 1}`) }, brin2 = { t: 'Prendre le brin n° 2', ok: (r) => r.brin === 1 };

  // Un ciel, une heure et un vent choisis pour chaque défi : tout le monde part avec les mêmes conditions.
  // « souffle » : un vent sur mesure. [angle avec l'axe de la piste (positif : de la droite), vent, rafales (nœuds), turbulence de 0 à 1]
  // « plus » : ce qui change au niveau Difficile, puis au niveau Expert
  const NIVEAUX = ['Normal', 'Difficile', 'Expert'];
  const LISTE = [
    { id: 'premier', sorte: 'pose', nom: 'Premier atterrissage', lieu: 'Nice', avion: 'light', aero: 'LFMN', bout: '04L', texte: 'Le petit Cessna, un ciel calme et la mer devant la piste.', buts: [surPiste, doux(1.5), axe(6)], plus: [
      { souffle: [55, 14, 20, 0.35], texte: 'Le vent pousse de côté, par rafales. Le Cessna arrive en crabe.', buts: [surPiste, doux(1.4), axe(4)] },
      { panne: true, debut: { lat: 43.6346, lon: 7.1539, z: 700, cap: 90, vi: 72 }, texte: 'Le moteur s\'arrête à 700 mètres, au-dessus de la mer. Il faut planer jusqu\'à la piste.', buts: [surPiste, court(700), doux(1.4)] }] },
    { id: 'anneaux', sorte: 'anneaux', nom: 'Slalom sur la Riviera', lieu: 'De Nice à Monaco', avion: 'delta', aero: 'LFMN', texte: 'Dix anneaux à traverser le long de la côte, du plus vite que tu peux.', parcours: COTE, rayon: 110, debut: { lat: 43.5960, lon: 7.1600, z: 320, cap: 52, vi: 330 }, buts: [anneaux(8, 10), tous, chrono(120)], plus: [
      { lieu: 'De Monaco à Nice', heure: 'soir', parcours: RETOUR, rayon: 75, debut: { lat: 43.7560, lon: 7.4670, z: 320, cap: 233, vi: 330 }, texte: 'Le retour au soleil couchant : douze anneaux plus petits, tantôt hauts, tantôt au ras de l\'eau.', buts: [anneaux(10, 12), tous, chrono(115)] },
      { lieu: 'Vallée du Var', parcours: VAR, rayon: 60, debut: { lat: 43.6350, lon: 7.2080, z: 260, cap: 350, vi: 330 }, texte: 'Quatorze petits anneaux, de la mer jusqu\'au fond des gorges. Les montagnes se resserrent.', buts: [anneaux(11, 14), tous, chrono(140)] }] },
    { id: 'ras', sorte: 'ras', nom: 'Au ras des vagues', lieu: 'Baie des Anges', avion: 'delta', aero: 'LFMN', texte: 'Sous 40 mètres et à plus de 800 km/h. Une minute trente pour marquer du temps.', bas: 40, vite: 800, limite: 90, but: 75, debut: { lat: 43.4300, lon: 7.0800, z: 260, cap: 75, vi: 430 }, buts: [tenir(20), tenir(50), tenir(75)], plus: [
      { bas: 25, vite: 900, but: 70, souffle: [40, 16, 24, 0.3], texte: 'Sous 25 mètres et à plus de 900 km/h, avec du vent qui secoue.', buts: [tenir(25), tenir(50), tenir(70)] },
      { bas: 20, vite: 1000, but: 70, heure: 'soir', texte: 'Sous 20 mètres et à plus de 1 000 km/h, face au soleil couchant. Une vague de trop, et c\'est fini.', buts: [tenir(25), tenir(50), tenir(70)] }] },
    { id: 'alerte', sorte: 'monte', nom: 'Décollage sur alerte', lieu: 'Porte-avions', avion: 'delta', aero: 'PONT', mode: 'sol', haut: 5000, texte: 'Catapulte, puis tout droit vers le ciel : 5 000 mètres au plus vite.', buts: [monter(5000), chrono(95), chrono(70)], plus: [
      { haut: 8000, temps: 'nuages', texte: 'À travers les nuages, jusqu\'à 8 000 mètres.', buts: [monter(8000), chrono(110), chrono(92)] },
      { haut: 12000, heure: 'nuit', texte: 'De nuit, jusqu\'à 12 000 mètres. Trop raide, l\'avion s\'essouffle : trouve la bonne pente.', buts: [monter(12000), chrono(140), chrono(120)] }] },
    { id: 'plage', sorte: 'pose', nom: 'Au-dessus de la plage', lieu: 'Saint-Martin', avion: 'b747', aero: 'TNCM', bout: '10', texte: 'Un 747 passe juste au-dessus du sable avant la piste de Juliana.', buts: [surPiste, court(450), doux(2)], plus: [
      { avion: 'quad4', heure: 'soir', souffle: [50, 20, 28, 0.35], texte: 'Un Airbus A340 au soleil couchant, avec le vent des Caraïbes de côté.', buts: [surPiste, court(400), doux(1.8)] },
      { temps: 'orage', souffle: [-55, 26, 38, 0.6], texte: 'Le 747 dans l\'orage. La piste est mouillée, et la mer est juste derrière.', buts: [surPiste, court(400), doux(1.8)] }] },
    { id: 'londres', sorte: 'pose', nom: 'Londres de nuit', lieu: 'London City', avion: 'e190', aero: 'EGLC', bout: '27', heure: 'nuit', texte: 'Une piste courte posée sur les docks, au milieu des lumières.', buts: [surPiste, court(300), doux(1.8)], plus: [
      { temps: 'pluie', souffle: [45, 18, 28, 0.4], texte: 'La même piste courte, sous la pluie et avec des rafales entre les tours.', buts: [surPiste, court(280), doux(1.7)] },
      { temps: 'brouillard', texte: 'Un brouillard épais couvre la Tamise. Les lumières de la piste n\'apparaissent qu\'au dernier moment.', buts: [surPiste, axe(4), court(270)] }] },
    { id: 'innsbruck', sorte: 'pose', nom: 'Entre les montagnes', lieu: 'Innsbruck', avion: 'narrow', aero: 'LOWI', bout: '26', temps: 'pluie', texte: 'Il pleut dans la vallée, et les sommets sont dans les nuages.', buts: [surPiste, doux(2), axe(6)], plus: [
      { temps: 'nuages', souffle: [-50, 24, 38, 0.65], texte: 'Le foehn descend des montagnes : de fortes rafales secouent l\'avion jusqu\'au sol.', buts: [surPiste, doux(1.9), axe(5)] },
      { temps: 'neige', heure: 'nuit', souffle: [50, 18, 28, 0.4], texte: 'De nuit, dans la neige, avec du vent de côté. On ne voit plus les montagnes, mais elles sont là.', buts: [surPiste, doux(1.8), axe(4)] }] },
    { id: 'megeve', sorte: 'pose', nom: 'La piste en pente', lieu: 'Megève', avion: 'tbm', aero: 'LFHM', temps: 'hiver', texte: 'Grand soleil et neige damée : on s\'y pose en montant.', buts: [surPiste, doux(2.6), axe(4)], plus: [
      { avion: 'pc12', souffle: [60, 11, 18, 0.35], texte: 'Un avion plus gros, le PC-12, et du vent de travers sur la neige.', buts: [surPiste, doux(2.4), axe(3)] },
      { avion: 'pc12', temps: 'neige', heure: 'soir', souffle: [-60, 14, 22, 0.45], texte: 'La neige tombe et le jour baisse. La piste glisse, et elle est toujours aussi courte.', buts: [surPiste, doux(2.3), axe(3)] }] },
    { id: 'lukla', sorte: 'pose', nom: 'Au pied de l\'Everest', lieu: 'Lukla', avion: 'twinotter', aero: 'VNLK', texte: 'Un mur au bout, un ravin devant : pas de deuxième essai.', buts: [surPiste, court(160), doux(2.6)], plus: [
      { temps: 'nuages', souffle: [40, 12, 20, 0.4], texte: 'Le vent de la vallée se lève, et il pousse vers la montagne.', buts: [surPiste, court(150), doux(2.5)] },
      { temps: 'neige', heure: 'soir', souffle: [-50, 14, 24, 0.55], texte: 'Il neige sur l\'Himalaya et le soleil se couche. En vrai, l\'aéroport serait fermé.', buts: [surPiste, court(140), doux(2.4)] }] },
    { id: 'madere', sorte: 'pose', nom: 'Vent de travers', lieu: 'Madère', avion: 'a20n', aero: 'LPMA', bout: '05', vent: 'fort', texte: 'Des rafales de côté, une piste sur pilotis, et la mer juste en dessous.', buts: [surPiste, axe(9), doux(2.6)], plus: [
      { avion: 'b752', temps: 'pluie', souffle: [-65, 28, 40, 0.6], texte: 'Un long Boeing 757, la pluie, et un vent encore plus fort.', buts: [surPiste, axe(8), doux(2.4)] },
      { avion: 'wide', temps: 'orage', heure: 'nuit', souffle: [70, 30, 44, 0.75], texte: 'Un gros A330 de nuit, en plein orage. Même les meilleurs pilotes feraient demi-tour.', buts: [surPiste, axe(8), doux(2.4)] }] },
    { id: 'hudson', sorte: 'eau', nom: 'Moteurs coupés', lieu: 'New York', avion: 'narrow', aero: 'KLGA', texte: 'Plus de moteurs au-dessus de Manhattan. Il ne reste que le fleuve.', debut: { lat: 40.8560, lon: -73.9490, z: 640, cap: 205, vi: 215 }, buts: [amerrir, doux(2), plat(3)], plus: [
      { heure: 'nuit', debut: { lat: 40.8330, lon: -73.9330, z: 620, cap: 320, vi: 215 }, texte: 'La même panne, de nuit et le dos au fleuve. Il faut faire demi-tour au-dessus de la ville.', buts: [amerrir, doux(1.8), plat(2.5)] },
      { temps: 'nuages', souffle: [0, 9, 14, 0.2], debut: { lat: 40.8620, lon: -73.8800, z: 880, cap: 340, vi: 218 }, texte: 'Presque le trajet du vrai vol 1549, en janvier 2009 : la panne au-dessus du Bronx, puis le fleuve.', buts: [amerrir, doux(1.6), plat(2)] }] },
    { id: 'appontage', sorte: 'pose', nom: 'Appontage', lieu: 'Porte-avions', avion: 'delta', aero: 'PONT', texte: 'Deux cents mètres de pont, trois câbles, et pas d\'arrondi.', buts: [brin, axe(2), brin2], plus: [
      { heure: 'soir', temps: 'nuages', vent: 'fort', texte: 'Le soleil se couche et le vent se lève derrière le navire.', buts: [brin, axe(1.5), brin2] },
      { heure: 'nuit', temps: 'pluie', vent: 'fort', texte: 'De nuit et sous la pluie : l\'exercice que tous les pilotes de la marine redoutent.', buts: [brin, axe(1.2), brin2] }] },
  ];
  // Chaque niveau devient un défi complet. « cle » : son nom dans les résultats ; celui du niveau Normal n'a pas changé, les anciennes étoiles comptent toujours
  const TOUS = NIVEAUX.map((_, n) => LISTE.map((d) => {
    const q = { temps: 'beau', heure: 'jour', vent: 'calme', bout: '', ...d, ...(n ? d.plus[n - 1] : {}), niveau: n, cle: n ? `${d.id}-${n + 1}` : d.id }; delete q.plus;
    return { ...q, mode: q.debut ? 'vol' : q.mode || 'approche' };
  }));
  const prends = (id, n = 0) => TOUS[n]?.find((d) => d.id === id);

  // ----- Résultats gardés dans le navigateur -----
  const lis = () => { try { const r = JSON.parse(localStorage.getItem('radar-defis') || '{}'); return r && typeof r === 'object' ? r : {}; } catch { return {}; } };
  function garde(d, e, t) { // meilleur nombre d'étoiles et, pour les défis chronométrés, meilleur temps
    const r = lis(), a = r[d.cle] || { e: 0 }, mieux = e > a.e || Boolean(e && t && (!a.t || t < a.t));
    r[d.cle] = { e: Math.max(a.e || 0, e), ...(e && t ? { t: Math.min(a.t || Infinity, Math.round(t * 10) / 10) } : a.t ? { t: a.t } : {}) };
    try { localStorage.setItem('radar-defis', JSON.stringify(r)); } catch { /* navigation privée */ }
    return mieux;
  }
  const total = (n) => { const r = lis(); return (n == null ? TOUS.flat() : TOUS[n]).reduce((s, d) => s + (r[d.cle]?.e || 0), 0); };
  // Le défi d'après, au même niveau ; après le dernier, le premier du niveau suivant
  const suivant = (d) => { const i = TOUS[d.niveau].indexOf(d) + 1; return TOUS[d.niveau][i] || TOUS[(d.niveau + 1) % TOUS.length][0]; };
  const plusDur = (d) => TOUS[d.niveau + 1]?.find((q) => q.id === d.id) || null;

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

  return { NIVEAUX, TOUS, prends, plusDur, lis, total, suivant, commence, pas, bandeau, dessine, juge, temps };
})();
