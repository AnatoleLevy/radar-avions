'use strict';
/* =====================================================================
   La patrouille à l'écran (simulateur.js) : les sept autres Alpha Jet, la fumée bleu, blanc, rouge des huit, et les repères de ta place.
   Le programme, les places et les points sont calculés par patrouille.js ; les avions sont dessinés par trafic.js, la fumée par sensations.js.

   Repère de la patrouille : mètres vers l'est, le nord et le haut, autour du milieu du dernier passage. Repère des avions du simulateur : celui de la carte.
   ===================================================================== */
window.PATROUILLE3D = (() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), { TOI, TOUS } = PATROUILLE;

  // vue : la vue 3D ; D : le vol en cours (patrouille.js) ; habits(gltf) : la peinture, la même pour tous ; spec : mesures de l'avion
  function cree({ THREE, vue, trafic, O, D, lieu, habits, spec, mobile }) {
    const X0 = O.mercX(lieu.passe.lon), Y0 = O.mercY(lieu.passe.lat), s0 = O.perMetre(lieu.passe.lat), autres = [];
    const ici = (v) => [(v.x - X0) / s0, (Y0 - v.y) / s0, v.z];
    // Une seule peinture, partagée : chaque avion la reçoit sans la fabriquer, et elle n'est effacée qu'à la fin
    let peinture = null; const habille = (gltf) => { peinture ||= habits(gltf); return { livery: peinture.livery && { ...peinture.livery, jette() {} }, colors: peinture.colors }; };
    for (let i = 0; i < TOUS; i++) if (i !== TOI) { const v = { x: 0, y: 0, z: 0, h: 9999, trainK: 0, ax: [[0, 1, 0], [1, 0, 0], [0, 0, 1]], vel: [0, 0, 0], V: 0, vz: 0, cap: 0, roulis: 0, r: [0, 0, 0] }; autres.push({ i, v, vu: trafic.mene({ nom: PATROUILLE.MODELE, vol: v, devant: vue.scene, spec, habits: habille }) }); }
    const fumee = window.SENSATIONS?.cree(THREE, { scene: vue.scene, m: vue.m }, { O, mobile, seul: true, nb: mobile ? 2000 : 8600 }) || null, PAS = mobile ? 2.4 : 1.25, VIE = mobile ? 4 : 8, bouts = new Map();

    // Après chaque pas de calcul : tout le monde à sa place
    function place(moi) {
      const m = ici(moi);
      for (const { i, v } of autres) {
        const e = PATROUILLE.etat(D.W, i, D.t); v.r = [e.p[0] - m[0], e.p[1] - m[1], e.p[2] - m[2]];
        Object.assign(v, { x: X0 + e.p[0] * s0, y: Y0 - e.p[1] * s0, z: e.p[2], h: moi.h + v.r[2], ax: e.ax, vel: e.vel, V: e.V, vz: e.vel[2], cap: e.cap, roulis: e.roulis });
      }
    }
    // L'avion le plus proche : le touche-t-on, ou va-t-on le toucher ?
    const contact = (moi, k) => autres.some(({ v }) => PATROUILLE.touche(moi.ax, v.r, k));

    // Fumée : un grain tous les 1,25 mètre, derrière chaque avion. Elle reste sur place pendant que les avions filent
    function souffle(moi, dt, { fige, nuit, coupe }) {
      if (!fumee) return; fumee.maj(moi, dt, { fige, nuit }); if (fige || !dt) return;
      const L = lisMeneur(), emet = (i, r, F, vel, V) => {
        if (!D.fumee || (i === TOI && coupe)) return bouts.delete(i);
        const t = [r[0] - F[0] * 5.4, r[1] - F[1] * 5.4, r[2] - F[2] * 5.4 - 0.35], d = (bouts.get(i) ?? 0) + V * dt, n = Math.floor(d / PAS), c = PATROUILLE.teinte(L[i]); bouts.set(i, d - n * PAS);
        for (let k = 0; k < Math.min(n, 24); k++) { const a = (d - (k + 1) * PAS) / V; fumee.grain([t[0] - vel[0] * a, t[1] - vel[1] * a, t[2] - vel[2] * a], [(Math.random() - 0.5) * 1.6 + vel[0] * 0.02, (Math.random() - 0.5) * 1.6 + vel[1] * 0.02, (Math.random() - 0.5) * 1.6], VIE * (0.75 + Math.random() * 0.4), 0.7 + Math.random() * 0.3, 4.5 + Math.random() * 3, c, 0.62); }
      };
      for (const { i, v } of autres) emet(i, v.r, v.ax[0], v.vel, v.V); emet(TOI, [0, 0, 0], moi.ax[0], moi.vel, moi.V);
    }
    // De quel côté du meneur est chacun ? Sa couleur en dépend, et glisse quand il change de place
    const lisMeneur = () => Array.from({ length: TOUS }, (_, i) => PATROUILLE.ecartDe(D.W, i, Math.min(D.t, D.W.fin))[0]);

    // Repères : le rond où tenir ton avion, une flèche quand il sort de l'image, et la petite jauge. voit(p) : où un point tombe sur l'image
    const met = (el, s) => { if (el.style.transform !== s) el.style.transform = s; };
    function repere(r, { voit, W, H, k, dehors }) {
      const [rond, vers, jauge] = r.children, { N, e, d, r: q } = D, place = voit([-q[0], -q[1], -q[2]]), dans = place.z > 2 && place.X > 24 && place.X < W - 24 && place.Y > 60 && place.Y < H - 40;
      const etat = d < N.r1 ? 'tient' : d < N.r2 ? 'pres' : ''; if (r.dataset.etat !== etat) r.dataset.etat = etat;
      rond.style.visibility = dehors && dans ? '' : 'hidden'; vers.style.visibility = !dans && d > N.r2 ? '' : 'hidden';
      if (dans) { const l = `${clamp((2.08 * k * N.r1) / place.z, 34, H * 0.9).toFixed(0)}px`; if (rond.style.width !== l) rond.style.width = rond.style.height = l; met(rond, `translate(${place.X.toFixed(1)}px, ${place.Y.toFixed(1)}px) translate(-50%, -50%)`); }
      else if (d > N.r2) { const a = Math.atan2(place.x, place.y), g = Math.min(W, H) * 0.34; met(vers, `translate(${(W / 2 + Math.sin(a) * Math.min(g * 1.5, W / 2 - 60)).toFixed(1)}px, ${(H / 2 - Math.cos(a) * g).toFixed(1)}px)`); met(vers.firstElementChild, `rotate(${((a * 180) / Math.PI).toFixed(0)}deg)`); const t = PATROUILLE.metres(d); if (vers.lastElementChild.textContent !== t) vers.lastElementChild.textContent = t; }
      // Jauge : 40 unités valent r2. Le point est ton avion, vu de derrière ; le trait à droite, devant ou derrière
      const u = (x) => 42 * clamp(x / N.r2, -1, 1), [point, trait] = jauge.querySelectorAll('.toi'); met(point, `translate(${u(e[0]).toFixed(1)}px, ${(-u(e[2])).toFixed(1)}px)`); met(trait, `translate(0, ${(-u(e[1])).toFixed(1)}px)`);
    }
    function jette() { for (const { vu } of autres) trafic?.renvoie(vu); fumee?.jette(); peinture?.livery?.jette?.(); }
    return { autres, ici, place, contact, souffle, repere, jette, pret: () => autres.every(({ vu }) => vu.peint || vu.etat === 'rate'), rate: () => autres.some(({ vu }) => vu.etat === 'rate') };
  }
  const JAUGE = (r1, r2) => `<svg class="sp-jauge" viewBox="-52 -52 130 104"><circle class="fond" r="50"/><circle class="but" r="${((42 * r1) / r2).toFixed(1)}"/><path class="axe" d="M-50 0h100M0-50v100"/><g class="toi"><path d="M-9 0h18M0 0v-6M-4-6h8"/><circle r="2.4"/></g><rect class="fond" x="60" y="-50" width="14" height="100" rx="7"/><rect class="but" x="60" y="${(-(42 * r1) / r2).toFixed(1)}" width="14" height="${((84 * r1) / r2).toFixed(1)}" rx="5"/><g class="toi"><path d="M57 0h20"/></g></svg>`;
  return { cree, JAUGE };
})();
