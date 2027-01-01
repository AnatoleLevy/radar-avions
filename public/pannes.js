'use strict';
/* =====================================================================
   Simulateur de vol : les pannes, et les oiseaux

   Ce fichier choisit la panne, la fait évoluer, dit quoi faire, et dessine ce qu'on en voit : le vol d'oiseaux, la fumée et les flammes.
   Son effet sur l'avion est calculé par vol.js, à partir de vol.ko (moteurs, hydraulique, train, volets, pneus).

   Une panne passe par trois moments : « attend » (les bonnes conditions, puis quelques secondes), « la » (elle est arrivée) et « geree »
   (il reste à se poser). Une seule touche, J, sert à réagir. Les chances de réussite et les délais sont inventés ; l'effet de chaque panne suit
   les vraies règles : un moteur mort fait tourner le nez, une sonde bouchée affiche une vitesse qui change avec l'altitude, un avion sans
   hydraulique répond mollement. Les vraies listes de vérification des pilotes sont bien plus longues.
   ===================================================================== */
window.PANNES = (() => {
  const RAD = Math.PI / 180, KT = 0.514444;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, alea = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], chance = (p) => Math.random() < p;

  // « attend » : ce qui manque encore pour qu'elle arrive. « jamais » : cet avion ne peut pas l'avoir
  const enVol = (h, t = 'en vol') => (v) => (v.sol || v.h < h ? t : '');
  const LISTE = [
    { id: 'oiseaux', nom: 'Oiseaux', poids: 3, attend: (v) => (v.sol || v.h < 70 || v.V < 35 ? 'après le décollage' : v.z > 4000 ? 'plus bas : ici, il n\'y a presque plus d\'oiseaux' : '') },
    { id: 'moteur', nom: 'Moteur arrêté', poids: 2, attend: enVol(60) },
    { id: 'feu', nom: 'Moteur en feu', poids: 2, attend: enVol(60) },
    { id: 'seche', nom: 'Plus d\'essence', poids: 0.6, attend: enVol(500, 'en vol, à plus de 500 m de haut') },
    { id: 'train', nom: 'Train bloqué', poids: 1.5, jamais: (v) => (v.a.fixe ? 'Le train de cet avion ne rentre pas' : ''), attend: (v) => (v.sol || v.trainK > 0.05 ? 'quand le train sera rentré' : '') },
    { id: 'volets', nom: 'Volets bloqués', poids: 1, attend: (v) => (v.sol || v.voletsK > 0.03 ? 'en vol, volets rentrés' : '') },
    { id: 'hydrau', nom: 'Hydraulique', poids: 1.4, jamais: (v) => (v.a.famille === 'leger' ? 'Les commandes de cet avion marchent avec des câbles' : ''), attend: enVol(60) },
    { id: 'pitot', nom: 'Vitesse fausse', poids: 1, attend: enVol(150) },
    { id: 'ecrans', nom: 'Écrans éteints', poids: 1, attend: enVol(60) },
    { id: 'pneu', nom: 'Pneu éclaté', poids: 0, attend: (v) => (v.sol && v.sous.piste && v.V > v.a.vr * KT * 0.5 ? '' : 'à grande vitesse sur la piste') },
    { id: 'cabine', nom: 'Dépressurisation', poids: 1, jamais: (v) => (v.a.famille === 'leger' ? 'La cabine de cet avion n\'est pas sous pression' : ''), attend: (v) => (v.sol || v.z < 4200 ? 'au-dessus de 4 200 m' : '') },
  ], PAR = Object.fromEntries(LISTE.map((p) => [p.id, p]));
  const jamais = (id, v) => PAR[id]?.jamais?.(v) || '', attend = (id, v) => PAR[id]?.attend(v) || '';

  // id : le nom d'une panne, ou « surprise ». delai : secondes à attendre une fois les conditions réunies
  function neuve(id, v, delai) {
    const sur = id === 'surprise'; if (!sur && (!PAR[id] || jamais(id, v))) return null;
    // Une surprise sur douze arrive dès la piste ; les autres, en vol, au bout d'un moment
    return { id: sur ? (v.sol && chance(0.08) ? 'pneu' : null) : id, sur, delai: delai ?? (sur ? 25 + Math.random() * 65 : 9 + Math.random() * 8), t: 0, depuis: 0, phase: 'attend', essais: 0, action: null, i: 0, feu: 0, fume: 0, bouffees: 0, oiseaux: null, noir: false, viVu: null, brume: 0, mot: '' };
  }
  function tire(v) { // une surprise qui peut arriver ici et maintenant
    const L = LISTE.filter((p) => p.poids && !p.jamais?.(v) && !p.attend(v)), total = L.reduce((t, p) => t + p.poids, 0); let x = Math.random() * total;
    return L.find((p) => (x -= p.poids) <= 0)?.id || null;
  }
  const nomMoteur = (v, i) => (v.a.moteurs < 2 ? 'le moteur' : v.a.moteurs === 2 ? `le moteur ${i ? 'droit' : 'gauche'}` : `le moteur n° ${i + 1}`), Maj = (t) => t[0].toUpperCase() + t.slice(1), titre = (v, i) => Maj(nomMoteur(v, i).replace('le ', ''));
  const etats = (v) => v.ko.moteurs || Array(Math.max(1, v.a.moteurs || 1)).fill(1);
  const moteur = (v, i, k) => { const m = etats(v).slice(); m[i] = k; VOL.regleMoteurs(v, m); };

  // Une sonde de vitesse bouchée garde la pression du moment où elle s'est bouchée. Quand l'avion monte, l'air autour s'allège :
  // le cadran croit qu'il accélère. Quand il descend, le cadran croit qu'il ralentit, jusqu'à zéro
  const pression = (z) => 101325 * (1 - 2.25577e-5 * clamp(z, -500, 11000)) ** 5.2559;

  // ---------------------------------------------------------------------
  // Le temps passe. Renvoie ce qu'il faut dire ou faire entendre : { dit, s }, { son }, { plumes: point, n }, { pneu: côté }
  // ---------------------------------------------------------------------
  function pas(K, v, dt) {
    const S = []; if (!K || v.fini) return S;
    if (K.phase === 'attend') {
      if (K.id ? attend(K.id, v) : v.sol || v.h < 120) return S;
      K.t += dt; if (K.t < K.delai && K.id !== 'pneu') return S;
      if (!K.id) { K.id = tire(v); if (!K.id) return S; }
      K.t = 0; commence(K, v, S); return S;
    }
    K.t += dt; K.depuis += dt; K.brume = Math.max(0, K.brume - dt / 9); K.bouffees = Math.max(0, K.bouffees - dt);
    if (K.action) { K.action.t += dt; if (K.action.t >= K.action.fin) { const f = K.action.fait; K.action = null; f(S); } }
    SUITE[K.id]?.(K, v, dt, S);
    return S;
  }
  function commence(K, v, S) {
    const n = Math.max(1, v.a.moteurs || 1); K.phase = 'la'; K.depuis = 0; K.i = n === 3 ? (chance(0.5) ? 0 : 2) : Math.floor(Math.random() * n);
    const M = Maj(nomMoteur(v, K.i)), T = titre(v, K.i);
    if (K.id === 'oiseaux') { K.phase = 'vol'; K.oiseaux = troupe(v); }
    else if (K.id === 'moteur') { moteur(v, K.i, 0); K.bouffees = 0.5; K.fume = 0.25; K.mot = `${T} arrêté`; S.push({ son: 'rate' }, { dit: n < 2 ? 'Le moteur s\'est arrêté. L\'avion plane : baisse un peu le nez.' : `${M} s'est arrêté. L'avion vole avec ${n < 3 ? 'l\'autre' : 'les autres'}.`, s: 5 }); }
    else if (K.id === 'feu') { moteur(v, K.i, 0.75); v.ko.vibre = 0.3; K.feu = 1; K.fume = 1; K.mot = `${T} en feu`; S.push({ son: 'boum' }, { son: 'cloche' }); }
    else if (K.id === 'seche') { K.mot = 'Réservoirs vides'; S.push({ dit: 'Plus d\'essence : les moteurs s\'arrêtent.', s: 5 }); K.suivant = 0; }
    else if (K.id === 'train') { v.ko.train = true; K.mot = 'Train bloqué'; S.push({ son: 'ding' }, { dit: 'Voyant rouge : le train d\'atterrissage est bloqué, rentré.', s: 6 }); }
    else if (K.id === 'volets') { v.ko.volets = true; K.mot = 'Volets bloqués'; S.push({ son: 'ding' }, { dit: 'Les volets ne sortent plus. Il faudra arriver plus vite, et freiner plus longtemps.', s: 7 }); }
    else if (K.id === 'hydrau') { v.ko.hydrau = 0.2; K.mot = 'Panne hydraulique'; S.push({ son: 'ding' }, { dit: 'Plus de pression hydraulique : l\'avion répond lentement.', s: 5 }); }
    else if (K.id === 'pitot') { K.total = pression(v.z) + 0.5 * 1.225 * v.ve * v.ve; K.mot = 'Sonde de vitesse gelée'; }
    else if (K.id === 'ecrans') { K.noir = true; K.mot = 'Panne électrique'; S.push({ son: 'coupe' }); }
    else if (K.id === 'pneu') { const c = chance(0.5) ? 1 : 2; v.ko.pneu = c; v.secoue = 1; K.posee = v.posee; K.mot = `Pneu ${c === 1 ? 'gauche' : 'droit'} éclaté`; S.push({ son: 'pneu' }, { pneu: c }); }
    else if (K.id === 'cabine') { K.brume = 1; K.mot = 'Dépressurisation'; S.push({ son: 'pneu' }, { son: 'souffle' }); }
  }
  const gere = (K, t, S, s = 6) => { K.phase = 'geree'; K.depuis = 0; if (t) S.push({ dit: t, s }, { son: 'bien' }); };
  const SUITE = {
    oiseaux(K, v, dt, S) { if (K.phase === 'vol') passe(K, v, dt, S); },
    feu(K, v, dt, S) {
      if (!K.feu) { K.fume = Math.max(0.15, K.fume - dt / 14); return; }
      if (K.t > 45 && !K.mort) { K.mort = true; moteur(v, K.i, 0); S.push({ son: 'boum' }, { dit: `${Maj(nomMoteur(v, K.i))} s'est arrêté, mais il brûle encore.`, s: 4 }); }
      if (K.t > 90 && v.ko.hydrau > 0.5) { v.ko.hydrau = 0.35; S.push({ dit: 'Le feu a percé un circuit hydraulique : l\'avion répond lentement.', s: 6 }); }
    },
    moteur(K, v, dt) { K.fume = Math.max(0, K.fume - dt / 12); },
    seche(K, v, dt, S) { const m = etats(v); if (K.suivant < m.length && K.t > K.suivant * 7) { moteur(v, K.suivant++, 0); S.push({ son: 'rate' }); if (K.suivant === m.length) gere(K, '', S); } },
    train(K, v) { if (K.phase === 'la' && v.train && v.trainK < 0.5) K.essaye = true; },
    pitot(K, v) { if (K.phase !== 'la') { K.viVu = null; return; } v.auto = null; K.viVu = Math.sqrt(Math.max(0, (2 * (K.total - pression(v.z))) / 1.225)) / KT; },
    ecrans(K, v) { if (K.noir) v.auto = null; },
    pneu(K, v, dt, S) { if (K.phase === 'la' && v.sol && v.V < 2) gere(K, 'Arrêté ! Le camion arrive avec une roue neuve.', S); },
    cabine(K, v, dt, S) { if (K.phase === 'la' && v.z < 3100) gere(K, 'Ici, on respire sans masque. Bien joué.', S); },
  };

  // ---------------------------------------------------------------------
  // Réagir : une touche, J. bouton() donne son nom, ou rien s'il n'y a rien à faire
  // ---------------------------------------------------------------------
  function bouton(K, v) {
    if (!K || K.action || (K.phase !== 'la' && !(K.id === 'oiseaux' && K.phase === 'abime'))) return '';
    switch (K.id) {
      case 'oiseaux': return v.a.moteurs > 1 && etats(v)[K.i] > 0 && v.ko.vibre ? 'Couper le moteur' : '';
      case 'moteur': return K.essais < 2 ? 'Rallumer' : '';
      case 'feu': return K.feu ? (K.essais ? 'Deuxième extincteur' : 'Couper et éteindre') : '';
      case 'train': return v.sol ? '' : 'Train de secours';
      case 'hydrau': return 'Turbine de secours';
      case 'pitot': return 'Chauffer la sonde';
      case 'ecrans': return 'Batterie de secours';
      default: return '';
    }
  }
  function agit(K, v) {
    const S = []; if (!bouton(K, v)) return S;
    const lance = (nom, fin, fait) => { K.action = { nom, t: 0, fin, fait }; S.push({ dit: `${nom}…`, s: fin }, { son: 'clic' }); }, M = Maj(nomMoteur(v, K.i));
    if (K.id === 'oiseaux') { moteur(v, K.i, 0); v.ko.vibre = 0; K.phase = 'geree'; K.fume = 0.3; S.push({ dit: `${M} est coupé : les vibrations s'arrêtent.`, s: 5 }, { son: 'clic' }); }
    else if (K.id === 'moteur') { K.essais++; lance('Rallumage du moteur', 8, (q) => {
      if (chance(K.essais > 1 ? 0.5 : 0.6)) { v.panne = false; v.N = 0.1; v.ko.vibre = 0; moteur(v, K.i, 1); K.fume = 0; gere(K, `${M} est reparti !`, q); } else q.push({ son: 'rate' }, { dit: K.essais > 1 ? `${M} ne repartira pas. Cherche une piste.` : 'Raté. Tu peux essayer encore une fois.', s: 5 });
    }); }
    else if (K.id === 'feu') { K.essais++; K.mort = true; moteur(v, K.i, 0); v.ko.vibre = 0; lance('Moteur coupé, extincteur', 4, (q) => {
      if (K.essais > 1 || chance(0.7)) { K.feu = 0; gere(K, 'Le feu est éteint. Pose-toi sur la piste la plus proche.', q); } else q.push({ son: 'cloche' }, { dit: 'Il brûle encore ! Il reste un extincteur.', s: 5 });
    }); }
    else if (K.id === 'train') lance('Ouverture des portes, le train descend par son poids', 3, (q) => {
      v.train = true; v.ko.secours = true; if (chance(0.7)) gere(K, 'Le train descend !', q); else { v.ko.secours = false; K.coince = true; K.phase = 'geree'; K.depuis = 0; q.push({ son: 'ding' }, { dit: 'Il reste coincé. Pose-toi sur le ventre : ailes à plat, et le plus doucement possible.', s: 8 }); }
    });
    else if (K.id === 'hydrau') lance('La turbine de secours sort dans le vent', 4, (q) => { v.ko.hydrau = 0.6; gere(K, 'Une partie de la pression est revenue. Fais des gestes calmes.', q); });
    else if (K.id === 'pitot') lance('La sonde chauffe', 12, (q) => { K.viVu = null; gere(K, 'La glace a fondu : la vitesse est de nouveau bonne.', q); });
    else if (K.id === 'ecrans') lance('La batterie prend le relais', 3, (q) => { K.noir = false; gere(K, 'Les écrans se rallument. La batterie tient une demi-heure : va te poser.', q); });
    return S;
  }

  // ---------------------------------------------------------------------
  // Ce que lit la personne. mots : { touche(clavier, doigt), vitesse(kt), haut(m), approche }
  // ---------------------------------------------------------------------
  function alerte(K, v) {
    if (!K || K.phase === 'attend' || K.phase === 'geree') return '';
    if (K.id === 'oiseaux') return K.phase === 'vol' ? (K.oiseaux.dist > 0 && K.oiseaux.dist < v.V * 4.5 && K.oiseaux.touche ? 'Oiseaux droit devant !' : '') : K.depuis < 5 ? `${K.mot} !` : '';
    if (K.id === 'feu') return K.feu && !K.action ? `${K.mot} !` : '';
    if (K.id === 'pitot') return K.depuis < 7 ? 'La vitesse affichée est fausse !' : '';
    if (K.id === 'cabine') return K.brume > 0.3 || v.vz > -3 ? 'L\'air manque ! Coupe les gaz et pique vers 3 000 m' : '';
    if (K.id === 'train') return K.essaye && !K.action ? 'Le train ne sort pas !' : '';
    return K.depuis < (K.id === 'pneu' ? 6 : 4.5) ? `${K.mot} !` : '';
  }
  function conseil(K, v, mots) {
    if (!K || K.phase === 'attend' || K.phase === 'vol') return '';
    const J = mots.touche('appuie sur J', 'touche le bouton rouge'), b = bouton(K, v);
    if (K.id === 'pneu' && v.sol && K.phase === 'la') return K.posee || v.vi < v.a.vr * 0.97 ? 'Coupe les gaz, freine, et garde l\'axe' : 'Trop vite pour s\'arrêter : décolle, puis reviens te poser';
    if (K.id === 'cabine' && K.phase === 'la') return `Coupe les gaz et pique vers ${mots.haut(3000)}`;
    if (K.id === 'pitot' && K.phase === 'la') return K.action ? 'Garde les ailes à plat, le nez juste au-dessus de l\'horizon et 60 % de gaz' : `Ne crois pas le cadran. Nez à l'horizontale, 60 % de gaz, puis ${J}`;
    if (K.id === 'ecrans' && K.noir) return K.action ? '' : `Regarde dehors pour garder les ailes à plat, et ${J}`;
    if (!b || (K.id === 'train' && !K.essaye && K.depuis > 14) || v.h < 60) return '';
    return { oiseaux: `Il vibre très fort : ${J} pour le couper`, moteur: K.essais ? `Encore un essai : ${J}` : `Pour le rallumer, ${J}`, feu: `${mots.touche('Appuie vite sur J', 'Touche vite le bouton rouge')} pour couper le moteur et l'éteindre`, train: `Fais-le descendre par son poids : ${J}`, hydrau: `Sors la turbine de secours : ${J}` }[K.id] || '';
  }
  // À l'atterrissage : une phrase sur la panne
  function resume(K, v) {
    if (!K || K.phase === 'attend') return '';
    if (K.id === 'oiseaux') return K.coups ? `${K.mot}, et l'avion est posé.` : K.phase === 'geree' ? 'Tu as évité les oiseaux.' : '';
    if (K.id === 'train') return K.coince || v.trainK < 0.5 ? 'Train bloqué : tu t\'es posé sur le ventre.' : 'Train sorti par son poids, et l\'avion est posé.';
    return K.mot ? `${K.mot}, et l'avion est posé.` : '';
  }

  // ---------------------------------------------------------------------
  // Les oiseaux : une petite troupe qui coupe la route. On peut l'éviter. Positions en mètres autour de l'avion (est, nord, haut)
  // ---------------------------------------------------------------------
  function troupe(v) {
    const T = 7.5, D = Math.max(260, v.V * T), b = v.a.b, large = 6 + b * 0.62, haut = 3 + b * 0.11, n = Math.round(clamp(26 + b * 0.5, 30, 52));
    const c = (v.route + (chance(0.5) ? 90 : -90) + alea(25)) * RAD, w = [Math.sin(c) * 13, Math.cos(c) * 13, 0];
    const r = [0, 1, 2].map((i) => v.f[i] * D - w[i] * (D / v.V)); r[2] = Math.max(r[2] + haut * 0.15, v.sous.h - v.z + 25);
    const L = Array.from({ length: n }, () => { const a = Math.random() * 6.283, q = Math.sqrt(Math.random()); return { o: [Math.cos(a) * q * large, Math.sin(a) * q * large, alea(haut)], f: Math.random() * 6.283, k: 0.85 + Math.random() * 0.35, tape: 0.8 + Math.random() * 0.4 }; });
    return { r, w, c, L, large, haut, dist: D, touche: true, T: 0 };
  }
  function passe(K, v, dt, S) {
    const Q = K.oiseaux, [F, R, U] = v.ax, { a } = v, long = a.b * 0.55, corps = Math.max(0.9, a.b * 0.05); Q.T += dt;
    const avant = Q.r.slice(); for (let i = 0; i < 3; i++) Q.r[i] += (Q.w[i] - v.vel[i]) * dt;
    Q.dist = dot(Q.r, F); const q = Q.r.map((x, i) => x + ((Q.w[i] - v.vel[i]) * Math.max(0, Q.dist)) / Math.max(v.V, 20)); // où ils seront au moment de se croiser
    Q.touche = Math.abs(dot(q, R)) < Q.large + a.b * 0.5 + 4 && Math.abs(dot(q, U)) < Q.haut + 6;
    if (Math.min(Q.dist, dot(avant, F)) < long + Q.large && Q.dist > -long - Q.large - v.V * dt) for (const o of Q.L) {
      if (o.mort) continue; const p = o.o.map((q, i) => q + Q.r[i]), f1 = dot(p, F), f0 = f1 + v.V * dt, x = dot(p, R), u = dot(p, U), ax = Math.abs(x);
      if (f1 > long || f0 < -long || ax > a.b * 0.5 + 0.5 || Math.abs(u) > (ax < corps ? corps + 0.7 : 1.3)) continue;
      o.mort = true; K.coups = (K.coups || 0) + 1; v.secoue = Math.max(v.secoue, 0.75); S.push({ son: 'oiseau' }, { plumes: p.map((q, i) => q + v.vel[i] * 0.02) });
      const b = VOL.bras(a), proche = b.map((q, i) => [Math.abs(x - q * a.b * 0.5), i]).sort((m, n) => m[0] - n[0])[0]; if (proche[0] < 1.5 + corps || chance(0.3)) (K.pris ||= new Set()).add(proche[1]);
    }
    if (Q.dist > -60) return;
    if (!K.coups) { gere(K, Q.T > 3 ? 'Les oiseaux sont passés : bien évité !' : '', S, 4); Q.parti = true; return; }
    // Ils ont touché : au moins un moteur en a avalé, et chez les gros avions parfois deux, comme le vol 1549 à New York
    if (!K.pris) K.pris = new Set([Math.floor(Math.random() * Math.max(1, a.moteurs))]);
    const [i, j] = [...K.pris], seul = (a.moteurs || 1) < 2; K.i = i; K.phase = 'abime'; K.depuis = K.t = 0; K.bouffees = 5; K.fume = 0.8;
    moteur(v, i, seul ? 0.5 : 0.12); v.ko.vibre = 0.5; if (j != null && K.coups > 3 && chance(0.5)) { moteur(v, j, 0.45); K.deux = true; }
    K.mot = `Choc avec des oiseaux, ${K.deux ? 'deux moteurs abîmés' : `${titre(v, i).toLowerCase()} abîmé`}`;
    S.push({ son: 'boum' }, { dit: seul ? 'Le moteur est abîmé : il pousse moitié moins. Pose-toi vite.' : K.deux ? 'Deux moteurs sont touchés. Cherche une piste tout de suite.' : `${Maj(nomMoteur(v, i))} ne pousse presque plus.`, s: 6 });
  }

  // =====================================================================
  // À l'image : les oiseaux, la fumée et les flammes des moteurs
  // =====================================================================
  // Où sortent les gaz de chaque moteur, de gauche à droite, dans le repère de l'avion (x vers la gauche, y vers le haut, z vers l'avant)
  function sorties(view, a, tuyeres) {
    const n = Math.max(1, a.moteurs || 1), { scale: k } = view.root;
    if (tuyeres) { const [x, y, z, t] = tuyeres, L = [x].flat().flatMap((e) => (e ? [e, -e] : [0])).sort((p, q) => q - p); if (L.length === n) return L.map((e) => ({ x: e, y, z: -z, r: [t].flat()[0] })); }
    const L = view.spinning.filter((o) => /^(soufflante|helice)/.test(o.name) && o.userData.r).map((o) => { const h = /^helice/.test(o.name), r = o.userData.r * k.x * (h ? 0.28 : 1); return { o, x: o.position.x * k.x, y: o.position.y * k.y, z: o.position.z * k.z - (h ? 2.2 : 2.6) * r - 0.4, r }; }).sort((p, q) => q.x - p.x);
    return L.length === n ? L : VOL.bras(a).map((e) => ({ x: -e * a.b * 0.5, y: 0, z: -a.b * 0.05, r: 0.5 }));
  }
  const LUMIERE = { value: 1 };
  function oiseau(THREE, n) { // un corps en fuseau et deux ailes cassées au milieu, qui battent
    const P = [], A = [], t = (...q) => { for (const [x, y, z, c] of q) { P.push(x, y, z); A.push(c); } };
    const nez = [0, 0.02, 0.42, 0.25], dos = [0, 0.09, 0.05, 0.3], queue = [0, 0.03, -0.42, 0.3], ventre = [0, -0.07, 0.05, 0.75], g = (s) => [s * 0.08, 0, 0.05, 0.45];
    for (const s of [1, -1]) { t(nez, g(s), dos, dos, g(s), queue, nez, ventre, g(s), g(s), ventre, queue); t([s * 0.05, 0.03, 0.16, 0.35], [s * 0.42, 0.05, 0.2, 0.3], [s * 0.05, 0.03, -0.12, 0.45], [s * 0.05, 0.03, -0.12, 0.45], [s * 0.42, 0.05, 0.2, 0.3], [s * 0.4, 0.04, -0.06, 0.45], [s * 0.42, 0.05, 0.2, 0.3], [s * 0.88, 0.02, 0.0, 0.12], [s * 0.4, 0.04, -0.06, 0.4]); }
    const g3 = new THREE.BufferGeometry(); g3.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g3.setAttribute('c', new THREE.Float32BufferAttribute(A, 1));
    const phase = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g3.setAttribute('phase', phase);
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: 0 }, lum: LUMIERE },
      vertexShader: `attribute float c; attribute vec2 phase; uniform float t; varying float v; void main() { vec3 p = position; float a = abs(p.x), b = sin(t * 15. * phase.y + phase.x); p.y += a * b * .5 + max(0., a - .42) * sin(t * 15. * phase.y + phase.x - 1.1) * .55; v = c * (.86 + .14 * b); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }`,
      fragmentShader: 'uniform float lum; varying float v; void main() { gl_FragColor = vec4(vec3(.98, .95, .9) * v * lum, 1.); }' });
    const o = new THREE.InstancedMesh(g3, m, n); o.frustumCulled = false; return { o, phase, jette() { o.removeFromParent(); g3.dispose(); m.dispose(); o.dispose(); } };
  }
  // grains : des grains de sensations.js (fumée, flammes, plumes)
  function dessine({ THREE, view, a, grains, tuyeres }) {
    const M = sorties(view, a, tuyeres), reste = new Map(), V3 = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'ZXY'), X = new THREE.Matrix4(), T = new THREE.Vector3(); let vol = null, temps = 0;
    const scene = (v, x, y, z) => { const [F, R, U] = v.ax; return [0, 1, 2].map((i) => -R[i] * x + U[i] * y + F[i] * z); };
    // Sème des grains le long du chemin parcouru pendant l'image : sinon, à grande vitesse, la fumée ferait des paquets
    function seme(v, cle, p, dt, pas, max, f) { const d = (reste.get(cle) || 0) + Math.max(v.V, 8) * dt, n = Math.floor(d / pas); reste.set(cle, d - n * pas); for (let k = 0; k < Math.min(n, max); k++) { const u = (d - (k + 1) * pas) / Math.max(v.V, 8); f(p.map((q, i) => q - v.vel[i] * u)); } }
    function maj(K, v, dt, { fige, nuit = 0 }) {
      LUMIERE.value = lerp(1, 0.07, nuit); const m = v.ko.moteurs;
      M.forEach((e, i) => { if (e.o) { const k = v.panne ? 0 : m ? m[i] : 1; e.o.userData.vie = /^helice/.test(e.o.name) ? k : Math.max(k, 0.1); } });
      if (K?.oiseaux && !K.oiseaux.range) placeOiseaux(K, v, fige ? 0 : dt);
      if (fige || !dt || !grains) return;
      if (v.sol && v.trainK < 0.5 && !a.fixe && v.V > 3 && !v.sous.eau) { // posé sur le ventre : les moteurs sous les ailes, ou le fuselage, raclent la piste
        const L = M.filter((e) => Math.abs(e.x) > 1.5 && e.y < 0), k = clamp(v.V / 45, 0.12, 1); for (const e of L.length ? L : [{ x: 0, z: 0 }]) { const q = scene(v, e.x, 0, e.z); q[2] = v.sous.h - v.z + 0.15; roule(v, q, dt, k, `ventre${e.x}`, 2); }
      }
      const s = M[K?.i ?? 0] || M[0]; if (!K || !s || K.phase === 'attend' || K.phase === 'vol') return;
      const p = scene(v, s.x, s.y, s.z), r = s.r, suit = (k) => v.vel.map((q) => q * k + alea(0.8)), crache = K.bouffees > 0 && Math.sin(K.t * 9) * Math.sin(K.t * 23.7) > 0.35;
      if (K.feu || crache) { const q = K.feu ? scene(v, s.x + alea(r * 0.5), s.y + alea(r * 0.5), s.z + r * 1.6 * Math.random()) : p;
        for (let k = Math.ceil(dt * 150); k > 0; k--) grains.grain(q.map((x) => x + alea(r * 0.35)), suit(0.35 + 0.5 * Math.random()), 0.28 + Math.random() * 0.3, r * 0.55, r * (1.1 + Math.random() * 0.9), [1, 1, 1], 2.75); }
      if (K.fume > 0.02) { const noir = K.feu ? 0.07 : 0.3; seme(v, 'fumee', p, dt, 1.5, 14, (q) => grains.grain(q.map((x) => x + alea(r * 0.4)), [v.vel[0] * 0.05 + alea(1.4), v.vel[1] * 0.05 + alea(1.4), 0.6 + alea(1)], (K.feu ? 7 : 4.5) * (0.7 + Math.random() * 0.6), r * 0.6, r * (3 + 3.5 * Math.random()) * (K.feu ? 1.25 : 0.8), [noir, noir, noir * 1.05], (K.feu ? 0.62 : 0.34) * Math.min(1, K.fume))); }
      if (v.ko.pneu && v.sol && v.V > 4) { const x = (v.ko.pneu === 1 ? -1 : 1) * a.roues[1][0], q = scene(v, x, 0, a.roues[1][1]); q[2] = v.sous.h - v.z + 0.2; roule(v, q, dt, clamp(v.V / 50, 0.15, 1)); }
    }
    // Une jante qui frotte sur la piste : étincelles et fumée
    function roule(v, p, dt, k, cle = 'roue', gros = 1) {
      for (let i = Math.ceil(dt * 90 * k * gros * gros); i > 0; i--) grains.grain([p[0] + alea(0.2), p[1] + alea(0.2), p[2]], [v.vel[0] * 0.55 + alea(3), v.vel[1] * 0.55 + alea(3), 1 + Math.random() * 3], 0.25 + Math.random() * 0.35 * gros, 0.07 * gros, 0.05 * gros, [1, 1, 1], 2.95);
      seme(v, cle, p, dt, 1.1, 8, (q) => grains.grain(q, [v.vel[0] * 0.2 + alea(1.5), v.vel[1] * 0.2 + alea(1.5), 0.7 + Math.random()], 1.6 + Math.random(), 0.35, 2.6, [0.52, 0.52, 0.54], 0.4 * k));
    }
    function placeOiseaux(K, v, dt) {
      const q = K.oiseaux; temps += dt; if (K.phase !== 'vol') for (let i = 0; i < 3; i++) q.r[i] += (q.w[i] - v.vel[i]) * dt; // après le passage, ils restent derrière
      if (Math.hypot(...q.r) > 1400 && K.phase !== 'vol') { vol?.jette(); vol = null; q.range = true; return; }
      if (!vol) { vol = oiseau(THREE, q.L.length); q.L.forEach((o, i) => vol.phase.setXY(i, o.f, o.tape)); view.scene.add(vol.o); }
      vol.o.position.set(...q.r); vol.o.material.uniforms.t.value = temps;
      q.L.forEach((o, i) => { E.set(Math.PI / 2, 0, -q.c - Math.PI + Math.sin(o.f) * 0.2, 'ZXY'); Q.setFromEuler(E); V3.setScalar(o.mort ? 0 : o.k * 1.35); T.set(o.o[0] + Math.sin(temps * 0.9 + o.f) * 0.5, o.o[1], o.o[2] + Math.sin(temps * 1.3 + o.f) * 0.35); vol.o.setMatrixAt(i, X.compose(T, Q, V3)); });
      vol.o.instanceMatrix.needsUpdate = true;
    }
    const plumes = (p, v) => { for (let i = 0; i < 16; i++) grains?.grain(p.map((q) => q + alea(0.5)), v.vel.map((q) => q * (0.2 + Math.random() * 0.5) + alea(4)), 0.9 + Math.random() * 1.2, 0.16, 0.24 + Math.random() * 0.3, Math.random() < 0.6 ? [0.93, 0.92, 0.9] : [0.45, 0.42, 0.4], 0.95); };
    return { maj, plumes, roule, sorties: M, scene, jette() { vol?.jette(); vol = null; for (const e of M) if (e.o) delete e.o.userData.vie; } };
  }
  // Tout réparer
  function repare(v) { v.ko = { moteurs: null, hydrau: 1, volets: false, train: false, secours: false, pneu: 0, vibre: 0 }; v.vie = 1; v.asym = 0; v.panne = false; }
  return { LISTE, neuve, pas, jamais, attend, bouton, agit, alerte, conseil, resume, repare, dessine, nom: (id) => PAR[id]?.nom || '' };
})();
