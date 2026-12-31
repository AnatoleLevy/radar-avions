'use strict';
/* =====================================================================
   Duel aérien du simulateur de vol (simulateur.js)

   Deux avions de combat, à armes égales : l'adversaire vole avec vol.js, comme le joueur. Mêmes ailes, mêmes moteurs, mêmes 9 g.
   C'est un duel d'entraînement, comme les vrais pilotes en font : les tirs sont simulés. Garder l'autre dans son viseur,
   assez près et assez longtemps, compte une touche. Le premier à trois touches gagne.

   - pilote(…) : décide où aller et avec quelle force virer, dix fois par seconde environ, puis tient les commandes ;
   - vise(…)   : qui est dans le viseur de qui ;
   - pas(…)    : fait avancer le duel et dit ce qui vient de se passer.
   Aucune image ici : l'avion est dessiné par trafic.js, l'écran par simulateur.js. Les résultats restent dans le navigateur (« radar-duel »).
   ===================================================================== */
window.DUEL = (() => {
  const RAD = Math.PI / 180, G = 9.81;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, part = (dt, tau) => 1 - Math.exp(-dt / tau);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], plus = (a, k, b) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], long = (a) => Math.hypot(a[0], a[1], a[2]);
  const norme = (a) => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, angle = (a, b) => Math.acos(clamp(dot(a, b), -1, 1)) / RAD;

  // g : charge maximale qu'il s'autorise ; vif : temps de réaction (s) ; adresse : écart de visée (degrés) ; attaque : part du temps où il cherche à te viser ;
  // vitesse : celle qu'il cherche à garder (m/s), pour virer serré ; plancher : hauteur sous laquelle il ne descend pas (m) ;
  // cone, portee, verrou : ton viseur (degrés, mètres, secondes pour une touche) ; lui : son viseur à lui
  const NIVEAUX = [
    { nom: 'Facile', texte: 'Tu pars derrière lui. Il vire large et attaque peu.', g: 3.8, vitesse: 185, plancher: 1000, vif: 0.9, adresse: 5, attaque: 0.25, cone: 9, portee: 1300, verrou: 1.5, lui: { cone: 4, portee: 700, verrou: 3 }, derriere: true },
    { nom: 'Moyen', texte: 'Vous vous croisez face à face. Il se défend et contre-attaque.', g: 5, vitesse: 215, plancher: 700, vif: 0.45, adresse: 1.5, attaque: 0.9, cone: 9, portee: 1300, verrou: 1.4, lui: { cone: 11, portee: 1200, verrou: 1.6 } },
    { nom: 'As', texte: 'Il serre ses virages à fond, se sert de la hauteur et ne te lâche pas.', g: 7.4, vitesse: 240, plancher: 350, vif: 0.25, adresse: 0.8, attaque: 1, cone: 7.5, portee: 1200, verrou: 1.6, lui: { cone: 6.5, portee: 1100, verrou: 2 } },
  ];
  const AVIONS = 'delta mirage2000 typhoon fighter fighter2 f15 f22 f35'.split(' ');
  // Où : aero, l'aéroport le plus proche (pour la météo et le décor) ; z en mètres, vi en nœuds
  const LIEUX = [
    { id: 'azur', nom: 'Côte d\'Azur', aero: 'LFMN', debut: { lat: 43.545, lon: 7.11, z: 3500, cap: 60, vi: 380 } },
    { id: 'alpes', nom: 'Mont-Blanc', aero: 'LSGG', debut: { lat: 45.965, lon: 6.62, z: 5000, cap: 125, vi: 360 } },
    { id: 'ny', nom: 'New York', aero: 'KJFK', debut: { lat: 40.6, lon: -74.06, z: 3000, cap: 20, vi: 380 } },
  ];
  const TOUCHES = 3, LIMITE = 360; // touches pour gagner ; durée maximale (s)

  // ---------------------------------------------------------------------
  // Pilote de l'adversaire. moi, toi : deux vols de vol.js ; r : écart vers l'autre (est, nord, haut, en mètres) ; sol(d) : hauteur du sol à d mètres devant
  // ---------------------------------------------------------------------
  const cerveau = (N, graine = Math.random()) => ({ N, t: 0, prochain: 0, but: null, n: 1, mode: 'croise', style: 0, finStyle: 0, phase: graine * 20, attaque: true, finAttaque: 0, cote: graine > 0.5 ? 1 : -1, P: 0, evite: 0, casse: 0 });
  function pilote(C, moi, toi, r, sol, dt) {
    const { N } = C, [F, R, U] = moi.ax, d = long(r), u = norme(r), f = moi.f; C.t += dt;
    if (C.t >= C.finStyle) { C.style = Math.random(); C.finStyle = C.t + 4 + Math.random() * 6; C.cote = Math.random() > 0.5 ? 1 : -1; }
    if (C.t >= C.finAttaque) { C.attaque = Math.random() < N.attaque; C.finAttaque = C.t + 6 + Math.random() * 8; }
    if (C.t >= C.prochain) { // il réfléchit : plus il est fort, plus il réfléchit vite
      C.prochain = C.t + N.vif * (0.7 + 0.6 * Math.random());
      const mon = angle(F, u), son = angle(toi.ax[0], [-u[0], -u[1], -u[2]]), danger = son < 45 && d < 2600 && mon > 60; // son nez pointe vers moi, et je lui tourne le dos
      let but, n = N.g;
      if (C.t < C.casse) { C.mode = 'defend'; const c = (moi.route + C.cote * 100) * RAD; but = norme([Math.sin(c), Math.cos(c), 0.15]); n = Math.min(N.g + 1.5, moi.a.g); } // il vient d'être touché : il dégage d'un coup sec
      else if (danger) { // virage serré vers lui : il a plus de mal à suivre
        C.mode = 'defend'; but = u; if (N.nom === 'Facile') { n = C.style < 0.45 ? 2.2 : N.g; } else if (C.style > 0.6) but = norme(plus(u, C.style > 0.8 ? 0.7 : -0.55, [0, 0, 1])); // vers le haut ou en spirale vers le bas
      } else if (C.attaque || d > 4500) {
        C.mode = 'attaque';
        // De loin, il vise un peu derrière ; de près, il pointe devant, là où l'autre arrive
        const t = d > 1500 ? -0.6 : d > N.lui.portee ? 0 : clamp(d / 1400, 0, 0.5); but = norme(plus(r, t, toi.vel));
        const e = N.adresse * RAD; but = norme(plus(plus(but, e * Math.sin(C.t * 0.9 + C.phase), R), e * Math.cos(C.t * 0.7 + C.phase * 2), U));
        if (N.g > 7 && d < 1400 && mon > 55 && moi.V > toi.V * 1.08) but = norme(plus(but, 0.55, [0, 0, 1])); // trop rapide pour tourner avec lui : il monte, puis redescend dessus
      } else { C.mode = 'croise'; const c = (moi.route + C.cote * 55) * RAD; but = norme([Math.sin(c), Math.cos(c), 0.12 * Math.sin(C.t * 0.25 + C.phase)]); n = 2 + 1.2 * C.style; }
      C.but = but; C.n = n;
    }
    let but = C.but || f, nMax = C.n; const marge = moi.ve / moi.vs;
    if (marge < 2.9) nMax = Math.min(nMax, lerp(1.6, nMax, clamp((marge - 1.6) / 1.3, 0, 1))); // virer serré coûte cher en vitesse : plus il ralentit, plus il détend
    if (marge < 1.7) but = norme(plus([but[0], but[1], Math.min(but[2], 0)], -0.25, [0, 0, 1]));

    // Ne pas se toucher : si l'on va passer trop près, il s'écarte
    const rel = plus(toi.vel, -1, moi.vel), tp = clamp(-dot(r, rel) / Math.max(dot(rel, rel), 1), 0, 4), pres = plus(r, tp, rel), lp = long(pres);
    if (lp < 70 && tp < 2.5 && d < 1500) { C.evite = 0.8; C.fuite = lp > 4 ? norme([-pres[0], -pres[1], -pres[2]]) : U; }
    if (C.evite > 0) { C.evite -= dt; but = norme(plus(f, 0.6, C.fuite)); nMax = Math.max(nMax, 5); }

    // Le sol : de quoi redresser, plus une bonne marge. Et pas plus haut que 7 000 m
    const V = Math.max(moi.V, 60), h = Math.min(moi.h, ...[2, 4, 7].map((t) => moi.z + moi.vz * Math.min(t, 2.5) - sol(V * t))), rayon = (V * V) / (G * Math.max(moi.a.g * 0.6 - 1, 1.5)), besoin = N.plancher + (moi.gamma < 0 ? rayon * (1 - Math.cos(moi.gamma * RAD)) - moi.vz * 1.2 : 0);
    if (h < besoin) { but = norme([but[0] * 0.6 + f[0], but[1] * 0.6 + f[1], 0.35 * clamp((besoin - h) / 150, 0.2, 1)]); if (h < besoin - N.plancher * 0.5) { but = norme([f[0], f[1], 0.35]); nMax = moi.a.g; } } else if (h < besoin * 1.8 + 200 && but[2] < 0) but = norme([but[0], but[1], but[2] * clamp((h - besoin) / (besoin * 0.8 + 200), 0, 1)]);
    if (moi.z > 7000 && but[2] > 0) but = norme([but[0], but[1], -0.1]);

    // Du but aux commandes : la portance doit pointer vers l'endroit où il veut aller, et porter le poids en plus
    const ec = Math.acos(clamp(dot(f, but), -1, 1)), cote = norme(plus(but, -dot(but, f), f)), k = Math.min(V * Math.min(ec * (h < besoin - N.plancher * 0.5 ? 3 : 1.9), 1.2), G * Math.sqrt(Math.max(nMax * nMax - 1, 0.3))); // il garde de quoi porter son poids : il vire sans tomber
    const haut = [-f[2] * f[0], -f[2] * f[1], 1 - f[2] * f[2]], L = plus(cote.map((q) => q * k), G, haut), l = long(L) / G, e = Math.atan2(dot(L, R), dot(L, U)) / RAD;
    const force = clamp((l - 0.15) / 0.35, 0, 1), P = Math.sign(e) * Math.min(Math.abs(e) * 3.4, Math.sqrt(0.9 * moi.a.ar * Math.abs(e)), lerp(90, 220, clamp(N.g / 9, 0, 1))) * force;
    const n = Math.min(l, nMax) * (Math.abs(e) < 90 ? Math.max(0.12, Math.cos(e * RAD)) : 0.12);
    moi.ordre = { P, n: Math.max(n, 0.1) };

    // Gaz : de quoi garder sa vitesse de virage. Trop vite, un avion tourne large ; trop lentement, l'aile ne porte plus. Derrière sa cible, il règle sa vitesse sur elle
    const approche = -dot(rel, u), suit = C.mode === 'attaque' && d < 1500 && angle(F, u) < 40, veut = suit ? clamp(toi.V + clamp((d - N.lui.portee * 0.6) / 12, -25, 60), 130, 330) : d > 3500 ? 280 : N.vitesse;
    moi.auto = null; moi.gaz += clamp(clamp(0.8 + (veut - V) / 40, 0, 1) - moi.gaz, -dt * 1.5, dt * 1.5); moi.frein = V > veut + 45 || (suit && d < 700 && approche > 70);
  }

  // ---------------------------------------------------------------------
  // Le duel
  // ---------------------------------------------------------------------
  function commence(niveau, moi, lui, seed) { const N = NIVEAUX[niveau]; return { niveau, N, moi, lui, C: cerveau(N, seed), t: 0, pour: 0, contre: 0, verrou: 0, menace: 0, repos: 0, reposMoi: 0, fini: null, r: [0, 0, 0], d: 0, cache: false, tenu: 0, gMax: 1 }; }
  // L'autre est-il dans le viseur ? r : écart vers lui. Renvoie l'angle avec le nez, si la distance est bonne, et si on le voit de face :
  // comme à l'entraînement, seule une visée par l'arrière ou par le côté compte
  function vise(v, autre, r, q) { const d = long(r), u = norme(r), a = angle(v.ax[0], u), face = angle(autre.f, u) > 100, bonne = d > 60 && d < q.portee && !face; return { d, a, face, bonne, on: bonne && a < Math.max(q.cone, Math.atan2(9, d) / RAD) }; }
  // Un pas : renvoie « touche » (il est touché), « touché » (je le suis), « gagné », « perdu », « nul » ou « »
  function pas(D, r, sol, dt) {
    const { N, moi, lui } = D; D.r = r; D.t += dt; if (D.fini) return '';
    pilote(D.C, lui, moi, r.map((q) => -q), sol, dt);
    D.repos = Math.max(0, D.repos - dt); D.reposMoi = Math.max(0, D.reposMoi - dt);
    const V = (D.vu = vise(moi, lui, r, N)), W = (D.luiVu = vise(lui, moi, r.map((q) => -q), N.lui)); D.d = V.d; if (D.cache) V.on = W.on = false; // cache : une montagne entre les deux
    if (V.on) D.tenu += dt; if (moi.n > D.gMax) D.gMax = moi.n;
    // Sorti du viseur un instant : le verrouillage redescend, il ne repart pas de zéro
    D.verrou = D.repos ? 0 : clamp(D.verrou + (V.on ? dt / N.verrou : -dt / 1.6), 0, 1); D.menace = D.reposMoi ? 0 : clamp(D.menace + (W.on && D.C.mode === 'attaque' ? dt / N.lui.verrou : -dt / 1.2), 0, 1);
    if (D.verrou >= 1) { D.verrou = 0; D.repos = 5; D.pour++; D.C.finStyle = 0; D.C.prochain = 0; D.C.casse = D.C.t + 5; if (D.pour >= TOUCHES) return (D.fini = 'gagné'); return 'touche'; }
    if (D.menace >= 1) { D.menace = 0; D.reposMoi = 4; D.contre++; if (D.contre >= TOUCHES) return (D.fini = 'perdu'); D.C.attaque = false; D.C.finAttaque = D.C.t + 5; return 'touché'; }
    if (D.t > LIMITE) return (D.fini = D.pour > D.contre ? 'gagné' : D.pour < D.contre ? 'perdu' : 'nul');
    return '';
  }

  // ---------------------------------------------------------------------
  // Ce que lit le joueur
  // ---------------------------------------------------------------------
  const points = (n) => '●'.repeat(n) + '○'.repeat(TOUCHES - n), temps = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const metres = (d) => (d < 1500 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1).replace('.', ',')} km`);
  function bandeau(D) { return { cap: null, titre: `Toi ${points(D.pour)} · Lui ${points(D.contre)}`, texte: `${metres(D.d)} · ${temps(D.t)}`, actif: Boolean(D.vu?.on && !D.repos) }; }
  // Un conseil à la fois. mots : les touches ou les gestes, selon l'écran
  function conseil(D, mots) {
    const { moi, vu, N } = D; if (!vu) return '';
    if (D.repos) return D.repos > 2.5 ? 'Il dégage : ne le perds pas de vue' : 'Reste derrière lui';
    if (vu.on) return 'Garde-le dans le cercle !';
    if (D.niveau === 2 && D.t > 40) return ''; // un as n'a plus besoin de conseils
    if (vu.a > 30 && moi.ve > moi.a.vs[0] * Math.sqrt(moi.a.g) * 1.45) return `Trop rapide pour tourner serré : ${mots.ralentis}`;
    if (vu.a > 25) {
      const [, R, U] = moi.ax, x = dot(D.r, R), y = dot(D.r, U), penche = Math.atan2(x, y) / RAD;
      return Math.abs(penche) < 25 ? `Il est au-dessus de ton cockpit : ${mots.tire}` : Math.abs(penche) > 155 ? `Il est sous toi : ${mots.pousse}, ou passe sur le dos` : `Il est à ${penche > 0 ? 'droite' : 'gauche'} : ${penche > 0 ? mots.droite : mots.gauche} jusqu'à l'avoir en haut, puis ${mots.tire}`;
    }
    if (vu.face && vu.d < 3000) return 'De face, ça ne compte pas : croise-le, puis tourne derrière lui';
    if (vu.d > N.portee) return vu.d > N.portee * 1.6 ? `Trop loin : ${mots.accelere}` : 'Encore un peu plus près';
    return 'À portée : mets-le dans le cercle';
  }

  // Résultats : { niveau: { g: gagnés, p: perdus, t: meilleur temps } }
  const lis = () => { try { return JSON.parse(localStorage.getItem('radar-duel') || '{}') || {}; } catch { return {}; } };
  function note(D) {
    const T = lis(), r = (T[D.niveau] ||= { g: 0, p: 0 }); let record = false;
    if (D.fini === 'gagné') { r.g++; if (!r.t || D.t < r.t) { record = Boolean(r.t); r.t = Math.round(D.t); } } else if (D.fini === 'perdu') r.p++;
    try { localStorage.setItem('radar-duel', JSON.stringify(T)); } catch { /* navigation privée */ }
    return record;
  }

  return { NIVEAUX, AVIONS, LIEUX, TOUCHES, LIMITE, cerveau, pilote, commence, vise, pas, bandeau, conseil, temps, metres, lis, note };
})();
