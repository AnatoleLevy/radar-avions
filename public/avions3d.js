// =====================================================================
//  Avions en 3D : ce qui sert à la fois au suivi (suivi3d.js) et au hangar (hangar.js)
//
//  Lecture des modèles (dossier modeles/), peinture, taille réelle, moteurs qui tournent, feux,
//  place de l'œil au cockpit et au hublot. Three.js est donné par la page qui appelle.
// =====================================================================
'use strict';

window.AVIONS3D = (function () {
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const phone = () => Math.min(innerWidth, innerHeight) < 600;

  // Peinture des avions (livrees.js, et speciales.js pour les avions décorés), chargée seulement pour la 3D ;
  // sans elle, l'avion reste blanc
  const loadScript = (src) => new Promise((ok) => { document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: ok })); });
  const loadPaint = () => window.LIVREES || Promise.all([window.SPECIALES || loadScript('speciales.js'), loadScript('livrees.js')]);
  const loadCabin = () => window.CABINE || loadScript('cabine.js'); // cabine des passagers ; sans elle, seules les vues extérieures sont proposées
  // Cockpits (cockpit.js et sa police d'écran, libre et gratuite) : chargés seulement quand on s'y assoit
  const loadCockpit = () => Promise.all([
    window.COCKPIT || loadScript('cockpit.js'),
    document.getElementById('police-cockpit') ? null : new Promise((ok) => { document.head.append(Object.assign(document.createElement('link'), { id: 'police-cockpit', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=B612+Mono:wght@400;700&display=swap', onload: ok, onerror: ok })); setTimeout(ok, 4000); }),
  ]).then(() => Promise.race([Promise.all(['400', '700'].map((w) => document.fonts.load(`${w} 20px "B612 Mono"`))).catch(() => {}), new Promise((ok) => { setTimeout(ok, 3000); })]));

  const MODELES = 27; // à augmenter quand les fichiers 3D changent : sinon, les navigateurs gardent les anciens un jour
  const models = new Map(); // nom -> promesse du fichier glTF
  let brush = null; // chasse.js, le pinceau des avions de combat : chargé avec le premier modèle qui en a besoin
  function loadModel(L3, name) {
    if (!models.has(name)) {
      const job = new L3.GLTFLoader().loadAsync(`modeles/${name}.glb?v=${MODELES}`).then(async (gltf) => {
        if (gltf.scene.children[0]?.userData.plan?.peau && typeof CHASSEURS === 'undefined') { await (brush ||= loadScript('chasse.js')); if (typeof CHASSEURS === 'undefined') brush = null; }
        return gltf;
      });
      job.catch(() => models.delete(name));
      models.set(name, job);
    }
    return models.get(name);
  }
  // Rend la mémoire prise par un modèle qu'on ne regarde plus (le hangar en montre beaucoup à la suite)
  function forget(name) {
    const job = models.get(name);
    models.delete(name);
    job?.then((gltf) => gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } })).catch(() => {});
  }

  // Quel intérieur pour quel modèle ? Tous les autres ont un poste d'avion de ligne
  const GENRES = new Map(Object.entries({
    chasse: 'fighter fighter2 delta f15 f22 f35 mirage2000 typhoon a10 t38 jetecole alphajet trainer glider u2 h64',
    leger: 'light pa28 legerbas be36 da40 da42 bipiston pa44 tbm pc12 c208', helico: 'heli h145 ec145 dauphin ecureuil b407 r44 a139 nh90 h60 h47', aucun: 'drone vehicle',
  }).flatMap(([g, noms]) => noms.split(' ').map((n) => [n, g])));

  // Place de l'œil : mesurée sur le modèle 3D (vitres du cockpit, largeur du fuselage, rangée de hublots)
  function seatsOf(THREE, root, base, name, cat, kl, kh) {
    const genre = GENRES.get(name) || 'ligne';
    if (!window.CABINE || genre === 'aucun' || !base.centre) return null;
    root.updateMatrixWorld(true);
    const glass = [], hull = [], v = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh || !/^(verre|fuselage)$/.test(o.material.name)) return;
      const A = o.geometry.attributes.position, to = o.material.name === 'verre' ? glass : hull;
      for (let i = 0; i < A.count; i++) { v.fromBufferAttribute(A, i).applyMatrix4(o.matrixWorld); to.push([v.x, v.y, v.z]); }
    });
    if (!glass.length) return null;
    const [cy, cs] = base.centre, { plan } = base, zOf = (s) => (cs - s) * kl, yOf = (y) => (y - cy) * kh;
    const ys = glass.map((q) => q[1]), zs = glass.map((q) => q[2]);
    const y0 = ys.reduce((a, b) => Math.min(a, b)), y1 = ys.reduce((a, b) => Math.max(a, b)), z0 = zs.reduce((a, b) => Math.min(a, b)), z1 = zs.reduce((a, b) => Math.max(a, b));
    const top = glass.find((q) => q[1] === y1)[2], cock = plan?.cock ? zOf(plan.cock) : z0;
    const eye = { ligne: [lerp(y0, y1, 0.62), lerp(z1, z0, 0.8)], leger: [y1 - 0.24, cock - 0.3], helico: [y1 - 0.3, cock + 0.05], chasse: [y1 - 0.2, name === 'h64' ? z0 + 0.75 : top - 0.2] }[genre]; // Apache : le haut de la verrière est tout au bout, derrière le pilote
    const seats = { genre, name, cockpit: plan?.oeil ? [plan.oeil[0], yOf(plan.oeil[1]), zOf(plan.oeil[2])] : [0, ...eye], hublot: null, why: '' }; // « oeil » : place du pilote donnée par le modèle
    // Demi-largeur de la cabine à une hauteur et une distance données
    const halfAt = (y, z) => { const w = hull.filter((q) => q[0] > 0.2 && Math.abs(q[1] - y) < 0.3 && Math.abs(q[2] - z) < 3).map((q) => q[0]).sort((a, b) => a - b); return w.length ? w[w.length >> 1] : null; };
    const hub = plan?.hub?.[0];
    if (cat === 'cargo') seats.why = 'Cet avion transporte des marchandises : il n\'a pas de hublots';
    else if (hub) {
      // Siège choisi un peu derrière le bout de l'aile, pour la voir en entier par le hublot
      const [de, a, y, l, h, pas, sauf = [], liste] = hub, tip = plan.ail[plan.ail.length - 1], tipS = (tip[1] + tip[2]) / 2;
      const good = liste ? liste.filter((s) => !plan.por.some(([p, q, y0, y1, , , cote]) => cote !== 'd' && s > p - l && s < q + l && y > y0 && y < y1)) : [];
      if (!liste) for (let s = de, i = 0; s <= a; s = de + ++i * pas) if (s > de + pas && s < a - pas && !sauf.some(([p, q]) => s > p && s < q)) good.push(s);
      // Pas à côté d'un moteur : ni contre un réacteur posé à l'arrière du fuselage, ni contre le long fuseau du Dash 8
      const libres = plan.arr ? good.filter((q) => q < plan.arr - 1.5) : good, want = name === 'dh8d' ? a : tipS + tip[0] * 0.24, s = (libres.length ? libres : good).reduce((b, c) => (Math.abs(c - want) < Math.abs(b - want) ? c : b), (libres.length ? libres : good)[0] ?? (de + a) / 2);
      const at = (x) => { const i = Math.max(1, plan.ail.findIndex((q) => q[0] >= x)), [p, q] = [plan.ail[i - 1], plan.ail[i]], u = (x - p[0]) / (q[0] - p[0] || 1); return lerp(p[1] + p[2], q[1] + q[2], u) / 2; };
      const half = halfAt(yOf(y), zOf(s)) || 0;
      const aim = clamp(Math.atan2((s - at(tip[0] * 0.78)) * kl, tip[0] * 0.78 - half), -10 * RAD, 24 * RAD); // vers la moitié extérieure de l'aile
      if (half) seats.hublot = { pos: [half - 0.1, yOf(y), zOf(s)], opts: { a: l / 2, b: h / 2, pas: Math.min(pas, 1.7), avance: 0.42 * Math.tan(aim) } };
    } else if (genre === 'leger' || genre === 'helico') {
      const y = y1 - 0.36, z = Math.max(cock - 1.0, z0 + 0.35), half = halfAt(y, z) || 0.6;
      seats.hublot = { pos: [half - 0.06, y, z], opts: { a: 0.29, b: 0.19, pas: 0.72, petit: true, avance: 0.06 } };
    }
    if (!seats.hublot && !seats.why) seats.why = 'Cet avion n\'a pas de hublots pour des passagers';
    return seats;
  }
  // Les avions de ligne ont deux postes : manche en forme de volant (Boeing et autres), minimanche sur le côté (Airbus)
  const VOLANT = /^(b7|b38|b39|b37|b52|b1$|b2$|kc135|e3|p3|cargo4|md80|tri|e1|e2|turboprop|at45|dh8d|bimoteur|twinotter|bizjet|cl60|citation|c56x|h25b|lj35|phenom|learjet|gulf|g650|glob|crj|rearjet|b146)/;
  const postOf = ({ genre, name }) => (genre === 'ligne' ? (/^b74/.test(name) ? 'jumbo' : VOLANT.test(name) ? 'boeing' : 'airbus') : name === 'glider' ? 'planeur' : genre);
  const POSTES = 6; // à augmenter quand les fichiers « cabine-… » changent (voir MODELES)
  const loadPost = (L3, seats) => Promise.all([new L3.GLTFLoader().loadAsync(`modeles/cabine-${postOf(seats)}.glb?v=${POSTES}`), loadCockpit()]).then(([gltf]) => gltf);
  // Cockpit prêt à dessiner. « hidden » : les morceaux de l'avion à cacher quand on est assis dedans
  function buildRoom(THREE, gltf, { root, seats, spinning }) {
    const post = postOf(seats);
    // Aile, capot et rotor vus de l'intérieur : ceux du fichier quand ils ressemblent, sinon ceux du modèle 3D extérieur
    const own = /^(helico|planeur)$/.test(post) || seats.name === 'light';
    // Petit avion à aile basse et une hélice : son aile à lui, mais le capot et l'hélice du poste, mieux placés devant l'œil
    const nose = post === 'leger' && !own ? spinning.filter((o) => /^helice/.test(o.name) && Math.abs(o.position.x) < 0.1) : [];
    const room = COCKPIT.construit(THREE, gltf, { petit: phone(), dehors: own || (nose.length ? 'capot' : false) });
    const hidden = nose.slice();
    if (nose.length) root.traverse((o) => { if (o.isMesh && /^(fuselage|verre|sombre|blanc|metal)$/.test(o.material.name)) hidden.push(o); });
    // Le poste a ses propres vitres et essuie-glaces. Et depuis un avion de ligne, les pilotes ne voient pas leur nez : seulement les ailes
    const skin = seats.genre === 'ligne' ? /^(essuie|fuselage|verre|cadre|masque|sombre)$/ : /^essuie$/;
    root.traverse((o) => { if (o.isMesh && skin.test(o.material.name) && !hidden.includes(o)) hidden.push(o); if (o.name === 'habitacle') hidden.push(o); }); // « habitacle » : le pilote et son poste, modelés avec l'avion
    return Object.assign(room, { pos: seats.cockpit, own, hidden });
  }

  function glow(THREE) {
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }).getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.85)'); g.addColorStop(0.45, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c.canvas);
  }
  // Feux réglementaires : rouge au bout de l'aile gauche, vert à droite, blanc derrière, éclats
  function buildLights(THREE, root) {
    const map = glow(THREE);
    const lights = [];
    const colors = { gauche: '#ff2a1a', droite: '#19ff5a', queue: '#ffffff', eclat: '#ffffff', anticol: '#ff3020' };
    root.traverse((o) => {
      const m = /^feu_([a-z]+)/.exec(o.name);
      if (!m) return;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: colors[m[1]] || '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      o.add(sp);
      lights.push({ sp, kind: m[1] });
    });
    return lights;
  }

  // Image du disque flou : des traînées irrégulières, pour qu'on le voie tourner
  function blurImage(THREE) {
    const c = document.createElement('canvas'), N = 256, x = c.getContext('2d');
    c.width = c.height = N;
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * 2 * Math.PI, v = 0.5 + 0.2 * Math.sin(3 * a) + 0.16 * Math.sin(5 * a + 1) + 0.12 * Math.sin(11 * a + 2);
      const g = Math.round(70 + 150 * v);
      x.fillStyle = `rgba(${g},${g},${g + 6},${0.35 + 0.45 * v})`;
      x.beginPath(); x.moveTo(N / 2, N / 2); x.arc(N / 2, N / 2, N / 2, a, a + 0.045); x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // Moteurs : v vient de dress(). goal : régime voulu (0 à 1) ; dedans : vu du cockpit ou du hublot
  function turnEngines(v, goal, dt, dedans) {
    v.power = v.power == null ? goal : v.power + (goal - v.power) * (1 - Math.exp(-dt / 1.8)); // ils accélèrent et ralentissent en douceur
    const speed = v.power < 0.01 ? 0 : 20 * v.power; // tours ralentis exprès : à la vraie vitesse, on ne verrait rien tourner
    for (const o of v.spinning) o.rotation[o.userData.axe || 'z'] += dt * speed * (o.userData.sens || 1) * (o.userData.vie ?? 1); // vie : moteur en panne (pannes.js)
    if (v.props) { // vu de l'intérieur, l'œil ne suit plus les pales : il reste un disque presque transparent
      const on = dedans && v.power > 0.25;
      v.props.cut.value = on ? 0.18 : 9;
      for (const d of v.props.discs) d.visible = on;
    }
    if (!v.blur) return;
    const k = clamp((v.power - 0.25) / 0.3, 0, 1);
    v.blades.opacity = lerp(1, 0.16, k);
    v.blur.opacity = k;
    v.blur.visible = k > 0.01;
  }

  // Avion prêt à dessiner, à partir d'un fichier lu par loadModel : couleurs, peinture, taille réelle, moteurs et places à l'intérieur.
  //  nom : modèle ; cat : catégorie du site ; livery : peinture (livrees.js) ou null ; colors : couleurs par matière ;
  //  spec : vraies mesures { len, span }, si elles sont connues
  function dress(THREE, gltf, { nom: name, cat, livery = null, colors = {}, spec = null }) {
    const root = gltf.scene.clone(true);
    const mats = new Map(); // matières propres à cette vue : le fichier reste intact pour les suivantes
    const detaille = (root.children[0] || root).userData.plan?.peau;
    root.traverse((o) => {
      if (o.name.startsWith('option_')) o.visible = !!livery?.options?.includes(o.name.slice(7)); // fumigènes d'une patrouille…
      if (!o.isMesh) return;
      if (!mats.has(o.material)) {
        let mat = o.material.clone();
        const image = livery?.images[mat.name];
        if (image && mat.name === 'peau') { // avion de combat : peinture mate, ombres des creux déjà dans les points du modèle
          mat = new THREE.MeshPhysicalMaterial({ name: 'peau', map: image, vertexColors: true, clearcoatRoughness: 0.15, ...livery.matiere });
        } else if (mat.name === 'verre' && detaille) { // verrière : le reflet garde toute sa force, seul ce qu'on voit au travers est teinté
          Object.assign(mat, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, envMapIntensity: 0.9 });
        } else if (image) { // peinture vernie, sauf sur les ailes
          const gloss = mat.name !== 'aile';
          mat = new THREE.MeshPhysicalMaterial({ name: mat.name, map: image, vertexColors: Boolean(o.geometry.attributes.color), metalness: 0, roughness: gloss ? 0.36 : 0.5, clearcoat: gloss ? 0.6 : 0, clearcoatRoughness: 0.15 }); // vertexColors : ombres douces déjà dans les points du modèle
        } else if (colors[mat.name]) mat.color.set(colors[mat.name]);
        mat.userData.color = mat.color.clone();
        mats.set(o.material, mat);
      }
      o.material = mats.get(o.material);
    });
    const base = (root.children[0] || root).userData;
    const kl = spec && base.longueur ? spec.len / base.longueur : 1;
    const kw = spec && base.envergure ? spec.span / base.envergure : 1;
    root.scale.set(kw, (kl + kw) / 2, kl);
    const sizeM = Math.max((base.longueur || 38) * kl, (base.envergure || 36) * kw);
    const seats = seatsOf(THREE, root, base, name, cat, kl, (kl + kw) / 2);
    const spinning = [], fans = [], gear = [], stowed = []; // stowed : roues rentrées, visibles quand le train ne l'est plus
    root.traverse((o) => {
      if (o.isMesh && !o.material.transparent) o.castShadow = o.receiveShadow = true;
      if (/^(helice|rotor|soufflante)/.test(o.name)) spinning.push(o);
      if (/^soufflante/.test(o.name)) fans.push(o);
      else if (/^rentre_/.test(o.name)) stowed.push(o);
      else if (/^train_/.test(o.name)) gear.push(o); // les trains fixes (« trainFixe ») restent toujours visibles
    });
    // Soufflantes : à pleine vitesse, l'œil ne distingue plus les aubes. Un disque flou les remplace peu à peu.
    let blur = null;
    const blades = [...mats.values()].find((m) => m.name === 'aube');
    if (fans.length) {
      blades.transparent = true;
      blur = new THREE.MeshStandardMaterial({ name: 'flou', map: blurImage(THREE), color: '#a9afb8', metalness: 0.2, roughness: 0.6, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      mats.set(blur, blur);
      for (const o of fans) o.add(new THREE.Mesh(new THREE.CircleGeometry(o.userData.r, 48), blur));
    }
    // Hélices vues du cockpit ou du hublot : au-delà du cône, les pales laissent la place à un disque flou
    const turning = spinning.filter((o) => /^helice/.test(o.name) && o.userData.r), pale = [...mats.values()].find((m) => m.name === 'pale');
    let props = null;
    if (turning.length && pale && !spinning.some((o) => /^rotor/.test(o.name))) {
      const cut = { value: 9 }, R = turning[0].userData.r.toFixed(3);
      pale.onBeforeCompile = (s) => {
        s.uniforms.uCoupe = cut;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPale;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPale = position.xy;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPale; uniform float uCoupe;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (length(vPale) > uCoupe * ${R}) discard;`);
      };
      pale.customProgramCacheKey = () => 'pale' + R;
      const flou = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: 'varying vec2 q; void main() { q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec2 q; void main() { float r = length(q), s = pow(.5 + .5 * cos(atan(q.y, q.x) * 3.), 5.), f = smoothstep(.12, .3, r) * smoothstep(1., .8, r); gl_FragColor = vec4(vec3(.1, .105, .11), f * (.025 + .09 * s)); }',
      });
      mats.set(flou, flou);
      props = { cut, discs: turning.map((o) => { const d = new THREE.Mesh(new THREE.CircleGeometry(o.userData.r, 64), flou); d.visible = false; d.renderOrder = 4; o.add(d); return d; }) };
    }
    // Moteur montré de près : celui de gauche le plus proche du fuselage, ou le rotor
    const left = spinning.filter((o) => o.userData.r && o.position.x > -0.01).sort((a, b) => a.position.x - b.position.x);
    const e = left.find((o) => o.position.x > 0.1) || left[0];
    const engine = e ? { x: e.position.x * kw, y: e.position.y * ((kl + kw) / 2), z: e.position.z * kl, r: e.userData.r * (kl + kw) / 2, flat: e.userData.axe === 'y', kind: e.name.split('_')[0] } : null;
    return { root, sizeM, livery, blades, blur, engine, seats, props, power: null, mats: [...mats.values()], legs: -(base.sol || -3) * ((kl + kw) / 2), spinning, gear, stowed, gearOut: 0 };
  }

  return { loadScript, loadPaint, loadCabin, loadModel, forget, loadPost, buildRoom, buildLights, turnEngines, dress };
})();
