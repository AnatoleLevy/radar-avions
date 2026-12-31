// =====================================================================
//  Cabine des passagers pour le suivi 3D, vue d'un siège près d'un hublot.
//  Chargée seulement avec la vue 3D. Le cockpit, lui, est dans cockpit.js.
//
//  C'est un intérieur « type », construit ici d'après des photos de vraies cabines. La lumière du ciel
//  qui entre par les hublots est calculée une fois, point par point. Le soleil, lui, est suivi en direct :
//  sa tache passe par la vraie forme du hublot, s'arrête au store et tourne avec le cap de l'avion.
//
//  Repère, en mètres : x vers l'extérieur, y vers le haut, z vers l'avant. Origine : centre du hublot, sur la paroi.
//  Le côté droit de l'avion est le même dessin, vu dans un miroir.
// =====================================================================
'use strict';

window.CABINE = (function () {
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const doux = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const PLASTIQUE = 0, TISSU = 1, CUIR = 2, LAMPE = 3; // genres de surface, pour le grain et les reflets
  const PLACES = 11; // hublots dont le store est connu du calcul du soleil

  const toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c.getContext('2d'); };
  const hasard = (graine) => () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };

  // ---------------------------------------------------------------------
  // Matières : grain, lumière du ciel (déjà calculée), éclairage de la cabine, soleil à travers le hublot
  // ---------------------------------------------------------------------
  const BRUIT = `
    float alea(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(mix(alea(i), alea(i + vec3(1., 0., 0.)), f.x), mix(alea(i + vec3(0., 1., 0.)), alea(i + vec3(1., 1., 0.)), f.x), f.y),
        mix(mix(alea(i + vec3(0., 0., 1.)), alea(i + vec3(1., 0., 1.)), f.x), mix(alea(i + vec3(0., 1., 1.)), alea(i + vec3(1., 1., 1.)), f.x), f.y), f.z); }`;
  const SOMMETS = `
    attribute vec3 teinte, cuit; varying vec3 vP, vN, vT, vC;
    void main() { vP = position; vN = normal; vT = teinte; vC = cuit; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const SURFACE = `
    uniform vec3 uOeil, uSol, uSoleil, uCiel, uLampe; uniform vec4 uVitre; uniform float uPas, uE, uFond, uStoreX, uStore[${PLACES}];
    varying vec3 vP, vN, vT, vC;
    ${BRUIT}
    float dedans(vec2 q, vec2 d) { return pow(pow(abs(q.x / d.x), uE) + pow(abs(q.y / d.y), uE), 1. / uE); }
    // Le rayon venu du soleil passe-t-il par un hublot, sous son store ? Bord d'autant plus flou qu'il est loin.
    float parHublot(vec3 p) {
      if (uSol.x < .015) return 0.;
      float t = (uFond - p.x) / uSol.x; if (t < -.001) return 0.;
      vec3 q = p + uSol * t; float k = floor(q.z / uPas + .5), flou = .012 + t * .035;
      if (abs(k) > ${((PLACES - 1) / 2).toFixed(1)}) return 0.;
      float l = 1. - smoothstep(1. - flou, 1. + flou, dedans(vec2(q.z - k * uPas, q.y), uVitre.xy));
      if (p.x < 0.) { vec3 o = p - uSol * (p.x / uSol.x); l *= 1. - smoothstep(.97, 1.03, dedans(vec2(o.z - k * uPas, o.y), uVitre.zw)); }
      float s = (uStoreX - p.x) / uSol.x; if (s > 0.) l *= smoothstep(-.002 - s * .004, .002 + s * .004, uStore[int(k + ${((PLACES - 1) / 2).toFixed(1)})] - (p.y + uSol.y * s));
      return l;
    }
    void main() {
      vec3 V = normalize(uOeil - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
      float genre = floor(vC.z + .5), loin = smoothstep(1.5, .3, distance(uOeil, vP)); vec3 c = vT;
      if (genre > 2.5) { gl_FragColor = vec4(c * vC.y, 1.); }
      else {
        // Grain : plastique moulé, trame du tissu, plis fins du cuir
        float f = genre < .5 ? 750. : genre < 1.5 ? 520. : 380., a = grain(vP * f), g = genre < .5 ? .05 : genre < 1.5 ? .3 : .14;
        N = normalize(N + (vec3(grain(vP * f + vec3(1.2, 0., 0.)), grain(vP * f + vec3(0., 1.2, 0.)), grain(vP * f + vec3(0., 0., 1.2))) - a) * g * loin);
        c *= 1. + (a - .5) * (genre > .5 && genre < 1.5 ? .4 : .05) * loin; c *= .97 + .06 * grain(vP * 7.);
        float s = parHublot(vP) * max(0., dot(N, uSol));
        vec3 L = uCiel * vC.x + uLampe * vC.y + uSoleil * s;
        // Reflet doux du hublot sur les surfaces lisses
        vec3 H = normalize(V + normalize(vec3(uFond, .04, floor(vP.z / uPas + .5) * uPas) - vP)); float br = genre < .5 ? .16 : genre < 1.5 ? 0. : .3;
        c = c * L + uCiel * br * vC.x * pow(max(0., dot(N, H)), 26.) + uSoleil * s * br * .25 * pow(max(0., dot(N, normalize(V + uSol))), 40.);
        gl_FragColor = vec4(1. - exp(-c), 1.); // comme une photo : les zones très claires s'adoucissent au lieu de brûler
      }
      #include <colorspace_fragment>
    }`;
  // Vitre : voile et rayures qui s'allument face au soleil, givre autour du petit trou en altitude, reflet de la cabine la nuit
  const VERRE = `
    uniform sampler2D uTrace; uniform vec3 uOeil, uSol, uSoleil; uniform float uJour, uGivre; uniform vec3 uPluie; varying vec3 vP; varying vec2 vQ;
    float hz(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 t = texture2D(uTrace, vQ); vec3 V = normalize(vP - uOeil); float face = max(0., dot(V, uSol)), entre = step(.01, uSol.x);
      // Couleurs directement à l'écran : la vitre s'ajoute à l'image déjà dessinée derrière elle
      float voile = .015 + .025 * vQ.y * vQ.y + entre * (.05 * pow(face, 5.) + .16 * pow(face, 40.)), raye = t.r * (.05 + entre * (.35 * pow(face, 5.) + .7 * pow(face, 30.)));
      vec3 c = vec3(.86, .93, 1.) * uJour * voile + mix(vec3(1.), uSoleil / max(uSoleil.r, .001), .6) * uJour * raye;
      float givre = t.g * uGivre; c += vec3(.86, .93, 1.) * givre * (.03 + .42 * uJour);
      c += vec3(1., .87, .74) * (1. - uJour) * (.03 + .1 * t.b); // la nuit, l'intérieur se reflète dans la vitre
      float eau = 0.;
      // Pluie (simulateur) : gouttes posées à l'arrêt, filets couchés vers l'arrière avec la vitesse. uPluie : force, chemin parcouru, étirement
      if (uPluie.x > .02) for (int k = 0; k < 3; k++) {
        float n = k == 0 ? 95. : k == 1 ? 170. : 290.; vec2 g = vec2(vP.z * n * mix(1., .16, uPluie.z), vP.y * n - vP.z * n * .1 * uPluie.z); float rang = hz(vec2(floor(g.y), float(k)));
        g.x += uPluie.y * (k == 0 ? 1. : .45) * (.6 + rang); vec2 id = floor(g), f = g - id - .5; float h = hz(id + float(k) * 37.); if (h > uPluie.x * .42) continue;
        float r = .2 + .24 * hz(id + 3.); vec2 e = (f - (vec2(hz(id + 11.), hz(id + 17.)) - .5) * .4) / r; float l = length(e); if (l > 1.) continue;
        float b = smoothstep(1., .6, l) * (.35 + .65 * smoothstep(.2, 1., l)); c = c * (1. - b * .5) + vec3(.8, .87, .95) * (.05 + .95 * uJour) * b * (.16 + .3 * smoothstep(.5, -.7, e.y)); eau = max(eau, b * .5);
      }
      gl_FragColor = vec4(c, clamp(.01 + givre * .3 + t.a * .75 + eau, 0., 1.));
    }`;

  // ---------------------------------------------------------------------
  // Atelier : assemble des formes en un seul objet. lumiere(point, normale) donne la lumière du ciel et des lampes.
  // ---------------------------------------------------------------------
  function atelier(THREE, oeil, lumiere) {
    const lots = [], c = new THREE.Color();
    const api = {
      // Surface tendue sur des rangées de points. ferme : la rangée se referme sur elle-même
      nappe(R, couleur, { genre = PLASTIQUE, ferme = false, force = 1, cuit = null } = {}) {
        const n = R[0].length, m = R.length, idx = [], P = new Float32Array(n * m * 3); let q = 0;
        for (const r of R) for (const p of r) { P[q++] = p[0]; P[q++] = p[1]; P[q++] = p[2]; }
        for (let j = 0; j + 1 < m; j++) for (let i = 0; i < (ferme ? n : n - 1); i++) { const k = (i + 1) % n; idx.push(j * n + i, j * n + k, (j + 1) * n + k, j * n + i, (j + 1) * n + k, (j + 1) * n + i); }
        return api.maille(P, idx, couleur, { genre, force, cuit });
      },
      maille(P, idx, couleur, { genre = PLASTIQUE, force = 1, cuit = null } = {}) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals();
        const N = g.attributes.normal.array, C = cuit || new Float32Array(P.length); c.set(couleur);
        for (let i = 0; i < P.length; i += 3) {
          if (N[i] * (oeil[0] - P[i]) + N[i + 1] * (oeil[1] - P[i + 1]) + N[i + 2] * (oeil[2] - P[i + 2]) < 0) { N[i] *= -1; N[i + 1] *= -1; N[i + 2] *= -1; } // la face vue est celle tournée vers l'œil
          if (!cuit) { const [a, b] = lumiere(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2]); C[i] = a * force; C[i + 1] = b * force; C[i + 2] = genre; }
        }
        lots.push({ P, N, C, idx, c: [c.r, c.g, c.b] }); g.dispose();
        return C;
      },
      surface(f, nu, nv, couleur, o) { return api.nappe(Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => f(i / nu, j / nv))), couleur, o); },
      // Volume aux bords arrondis. p : plus il est grand, plus les coins sont carrés ; q : pareil pour l'épaisseur
      coussin(x, y, z, l, h, e, couleur, { p = 5, q = 3, rx = 0, n = 40, creux = 0, ...o } = {}) {
        const sg = (v, k) => Math.sign(v) * Math.abs(v) ** k, cr = Math.cos(rx), sr = Math.sin(rx);
        const m2 = Math.max(8, n >> 1), pt = (u, v) => {
          const a = u * 2 * Math.PI, b = (v - 0.5) * Math.PI, m = Math.cos(b) ** (2 / q), X = (l / 2) * m * sg(Math.cos(a), 2 / p), Y = (h / 2) * m * sg(Math.sin(a), 2 / p), Z = (e / 2) * sg(Math.sin(b), 2 / q) + creux * (X / (l / 2)) ** 2;
          return [x + X, y + Y * cr - Z * sr, z + Y * sr + Z * cr];
        };
        return api.nappe(Array.from({ length: m2 + 1 }, (_, j) => Array.from({ length: n }, (_, i) => pt(i / n, j / m2))), couleur, { ferme: true, ...o });
      },
      boite(x, y, z, l, h, e, couleur, o = {}) { return api.coussin(x, y, z, l, h, e, couleur, { p: 14, q: 9, n: 28, ...o }); },
      // Pièce ronde : profil [[rayon, avancée]…] le long d'une direction
      rond([x, y, z], dir, profil, couleur, o = {}) {
        const d = new THREE.Vector3(...dir).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d); if (u.length() < 0.1) u.set(1, 0, 0); u.normalize(); const w = d.clone().cross(u);
        return api.nappe(profil.map(([r, h]) => Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * 2 * Math.PI, A = r * Math.cos(a), B = r * Math.sin(a); return [x + u.x * A + w.x * B + d.x * h, y + u.y * A + w.y * B + d.y * h, z + u.z * A + w.z * B + d.z * h]; })), couleur, { ferme: true, ...o });
      },
      // Tout en un seul objet, dessiné par-dessus le modèle 3D : rien de l'avion ne peut traverser la cabine
      fini(uniforms) {
        const nv = lots.reduce((s, l) => s + l.P.length, 0), P = new Float32Array(nv), N = new Float32Array(nv), C = new Float32Array(nv), T = new Float32Array(nv), I = []; let d = 0;
        for (const l of lots) { P.set(l.P, d); N.set(l.N, d); C.set(l.C, d); for (let i = 0; i < l.P.length; i++) T[d + i] = l.c[i % 3]; const k = d / 3; for (const i of l.idx) I.push(i + k); d += l.P.length; }
        const g = new THREE.BufferGeometry(); for (const [nom, a] of [['position', P], ['normal', N], ['cuit', C], ['teinte', T]]) g.setAttribute(nom, new THREE.BufferAttribute(a, 3)); g.setIndex(I);
        // « transparent » : dessiné après les feux et les hélices, que l'aile et le moteur cachent
        const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: SOMMETS, fragmentShader: SURFACE, side: THREE.DoubleSide, transparent: true, toneMapped: false }), o = new THREE.Mesh(g, mat);
        o.frustumCulled = false; o.renderOrder = 999; o.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); };
        return { o, jette: [g, mat] };
      },
    };
    return api;
  }

  // Traces sur la vitre : rouge = rayures et poussières, vert = givre, bleu = reflet de la cabine, opacité = petit trou
  function traces(petit) {
    const L = 512, H = 768, r = hasard(petit ? 77 : 4021), R = toile(L, H), G = toile(L, H), B = toile(L, H), A = toile(L, H);
    for (const x of [R, G, B, A]) { x.fillStyle = '#000'; x.fillRect(0, 0, L, H); x.strokeStyle = x.fillStyle = '#fff'; }
    for (let i = 0; i < 190; i++) { R.globalAlpha = 0.08 + 0.4 * r() ** 3; R.lineWidth = 0.5 + 0.7 * r(); const x = r() * L, y = r() * H, w = r() * 6.3, l = 12 + 90 * r() ** 2; R.beginPath(); R.moveTo(x, y); R.quadraticCurveTo(x + Math.cos(w) * l * 0.5 + 6 * r(), y + Math.sin(w) * l * 0.5 + 6 * r(), x + Math.cos(w) * l, y + Math.sin(w) * l); R.stroke(); }
    for (let i = 0; i < 420; i++) { R.globalAlpha = 0.1 + 0.5 * r(); R.beginPath(); R.arc(r() * L, r() * H, 0.4 + 0.8 * r(), 0, 7); R.fill(); }
    if (!petit) {
      const cx = L / 2, cy = H * 0.885, branche = (x, y, w, l, e) => { if (l < 3) return; const X = x + Math.cos(w) * l, Y = y + Math.sin(w) * l; G.globalAlpha = 0.16 + 0.2 * r(); G.lineWidth = e; G.beginPath(); G.moveTo(x, y); G.lineTo(X, Y); G.stroke(); branche(X, Y, w + (r() - 0.5) * 0.5, l * 0.74, e * 0.85); for (const s of [1, -1]) if (r() > 0.25) branche(lerp(x, X, 0.6), lerp(y, Y, 0.6), w + s * (0.85 + 0.3 * r()), l * 0.5, e * 0.7); };
      for (let i = 0; i < 17; i++) branche(cx, cy, (i / 17) * 6.283 + r() * 0.3, 12 + 13 * r(), 1.3);
      const h = G.createRadialGradient(cx, cy, 4, cx, cy, 78); h.addColorStop(0, 'rgba(255,255,255,.5)'); h.addColorStop(0.4, 'rgba(255,255,255,.16)'); h.addColorStop(1, 'rgba(255,255,255,0)'); G.globalAlpha = 1; G.fillStyle = h; G.fillRect(0, 0, L, H);
      A.beginPath(); A.arc(cx, cy, 4.2, 0, 7); A.fill();
    }
    // Reflet flou : plafonnier et dossiers clairs
    const f = B.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#fff'); f.addColorStop(0.16, '#777'); f.addColorStop(0.5, '#333'); f.addColorStop(1, '#181818'); B.fillStyle = f; B.fillRect(0, 0, L, H);
    B.filter = 'blur(16px)'; B.fillStyle = 'rgba(255,255,255,.5)'; B.fillRect(60, 300, 150, 120); B.fillRect(330, 330, 130, 100); B.filter = 'none';
    const d = [R, G, B, A].map((x) => x.getImageData(0, 0, L, H).data), t = new Uint8Array(L * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < L; i++) { const s = ((H - 1 - j) * L + i) * 4, k = (j * L + i) * 4; for (let q = 0; q < 4; q++) t[k + q] = d[q][s]; }
    return [t, L, H];
  }

  // ---------------------------------------------------------------------
  // Cabine, vue d'un siège côté fenêtre.
  // a, b : demi-largeur et demi-hauteur de la vitre ; pas : écart entre deux hublots ; petit : avion léger ou hélicoptère
  // ---------------------------------------------------------------------
  function cabine(THREE, { a, b, pas, petit, avance }) {
    const D = 0.42, oeil = [-D, 0.07, -avance], e = petit ? 5 : 3, N = petit ? 1 : (PLACES - 1) / 2;
    const Y0 = petit ? -0.3 : -Math.max(0.34, b + 0.13), Y1 = petit ? 0.3 : Math.max(0.4, b + 0.2), FOND = petit ? 0.05 : 0.088, STORE = 0.054;
    const place = clamp((pas / 2 - a - 0.02) / 0.075, 0.3, 1), M = (m) => m * place; // embrasure moins large quand les hublots sont serrés
    const courbe = (y) => -(y > 0 ? 0.42 * y * y : 0.12 * y * y); // la paroi se penche vers l'intérieur
    const mur = petit ? '#c3bbad' : '#e0ded9', cadre = petit ? '#cbc4b6' : '#e6e3dc', joint = '#17191c';
    const stores = Array.from({ length: PLACES }, (_, i) => { const k = i - N; return petit ? 9 : b - 2 * b * (k === 0 ? 0.09 : [0.3, 0.1, 0.52, 0.14][(Math.abs(k) * 3 + (k > 0 ? 1 : 0)) % 4]); });
    const ovale = (c, s, p, q, x = e) => (Math.abs(c / p) ** x + Math.abs(s / q) ** x) ** (-1 / x);

    // --- Lumière du ciel : on additionne ce qu'envoie chaque petit carré de vitre, s'il voit vraiment le point
    const carreaux = (nz, ny) => { const L = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nz; i++) { const z = ((i + 0.5) / nz * 2 - 1) * a, y = ((j + 0.5) / ny * 2 - 1) * b; if ((Math.abs(z) / a) ** e + (Math.abs(y) / b) ** e < 1) L.push([z, y, (4 * a * b) / (nz * ny)]); } return L; };
    const GROS = carreaux(6, 8), FINS = carreaux(18, 26), ouvA = a + M(0.055), ouvB = b + M(0.055), haut = petit ? 0.42 : Y1 + 0.3;
    const cielVu = (x, y, z, nx, ny, nz, S, k) => {
      let l = 0; const yS = stores[k + N], zk = k * pas, r0 = S === FINS ? 2.5e-4 : 2e-3;
      for (const [sz, sy, dA] of S) {
        if (sy > yS) continue;
        const dx = FOND - x, dy = sy - y, dz = sz + zk - z, D2 = dx * dx + dy * dy + dz * dz + r0, n = nx * dx + ny * dy + nz * dz; if (n <= 0 || dx <= 0) continue;
        if (x < -0.004) { const t = -x / dx, oy = y + dy * t, oz = z + dz * t - zk; if ((Math.abs(oz) / ouvA) ** e + (Math.abs(oy) / ouvB) ** e > 1) continue; }
        const el = dy / Math.sqrt(D2); l += ((el > 0 ? 1 - 0.25 * el : 0.22 + 0.78 * Math.exp(el * 7)) * n * dx * dA) / (D2 * D2);
      }
      return l / Math.PI;
    };
    const lampes = (x, y, nx, ny) => { // éclairage indirect de la cabine : fort en haut de la paroi, faible au plancher
      const bas = lerp(0.3, 1, doux(-1, 0.1, y));
      return bas * (0.6 + 0.28 * ny - 0.1 * nx) * (petit ? 0.9 : 1) + (petit ? 0 : 0.55 * Math.exp(-Math.max(0, haut - y) / 0.11) * doux(-0.42, -0.05, x));
    };
    const lumiere = (x, y, z, nx, ny, nz) => {
      let c = 0; const k0 = clamp(Math.round(z / pas), -N, N); if (x > -1.7) for (let k = Math.max(-N, k0 - 1); k <= Math.min(N, k0 + 1); k++) c += cielVu(x, y, z, nx, ny, nz, GROS, k);
      const l = lampes(x, y, nx, ny); return [c + 0.035 * l, l];
    };
    const A = atelier(THREE, oeil, lumiere);

    // --- Une travée : paroi, embrasure moulée, cadre du store, joint de la vitre. La lumière est calculée une fois, puis reprise.
    const T = 144, phi = Array.from({ length: T }, (_, i) => (i / T) * 2 * Math.PI);
    for (const y of [Y1, Y0]) for (const g of [1, -1]) { const w = (Math.atan2(y, (g * pas) / 2) + 2 * Math.PI) % (2 * Math.PI); phi[Math.round((w / (2 * Math.PI)) * T) % T] = w; }
    const dir = phi.map((w) => [Math.cos(w), Math.sin(w)]);
    const anneau = (m, x, ex = e) => dir.map(([c, s]) => { const r = ovale(c, s, a + m, b + m, ex); return [x + courbe(s * r), s * r, c * r]; });
    const caisse = dir.map(([c, s]) => { const r = Math.min(Math.abs(pas / 2 / (c || 1e-9)), Math.abs((s > 0 ? Y1 : Y0) / (s || 1e-9))); return [courbe(s * r), s * r, c * r]; });
    const large = petit ? 0.035 : M(0.078), ext = anneau(large, petit ? -0.004 : -0.007, petit ? e : 2.7);
    const vers = (t) => ext.map((p, i) => { const y = lerp(p[1], caisse[i][1], t), z = lerp(p[2], caisse[i][2], t); return [courbe(y) - (petit ? 0.004 : 0.007) * Math.exp(-((t / 0.16) ** 2)), y, z]; });
    const profils = petit ? [
      [mur, [1, 0.7, 0.45, 0.25, 0.1, 0].map(vers)],
      [cadre, [ext, ...[[0.028, -0.004], [0.022, 0.002], [0.016, 0.014], [0.01, 0.026], [0.006, 0.034]].map(([m, x]) => anneau(m, x))]],
      [joint, [[0.006, 0.034], [0.004, 0.038], [0.001, 0.044], [-0.002, FOND]].map(([m, x]) => anneau(m, x))],
    ] : [
      [mur, [1, 0.75, 0.55, 0.38, 0.25, 0.16, 0.08, 0].map(vers)],
      [mur, [ext, ...[[0.074, -0.0066], [0.069, -0.004], [0.063, 0.001], [0.057, 0.008], [0.052, 0.0155], [0.0485, 0.0225], [0.047, 0.026]].map(([m, x]) => anneau(M(m), x, lerp(e, 2.7, m / 0.078)))]],
      [joint, [[0.047, 0.026], [0.0465, 0.032], [0.045, 0.032], [0.0445, 0.0255]].map(([m, x]) => anneau(M(m), x))], // fente entre la paroi et le cadre du store
      [cadre, [[0.0445, 0.0255], [0.043, 0.0235], [0.04, 0.0235], [0.035, 0.026], [0.029, 0.0315], [0.024, 0.0385], [0.0205, 0.046], [0.0195, 0.0505]].map(([m, x]) => anneau(M(m), x))],
      [joint, [[0.0195, 0.0505], [0.0205, 0.053], [0.0205, 0.0565], [0.017, 0.0575]].map(([m, x]) => anneau(M(m), x))], // rainure où coulisse le store
      [cadre, [[0.017, 0.0575], [0.0155, 0.056], [0.013, 0.0565], [0.0095, 0.061], [0.006, 0.068], [0.0035, 0.0755], [0.003, 0.079]].map(([m, x]) => anneau(M(m), x))],
      [joint, [[0.003, 0.079], [0.002, 0.0765], [-0.0005, 0.0765], [-0.0025, 0.079], [-0.0035, 0.084], [-0.004, FOND]].map(([m, x]) => anneau(M(m), x))],
    ];
    const deja = profils.map(() => null);
    for (const k of [0, ...Array.from({ length: 2 * N }, (_, i) => (i % 2 ? -1 : 1) * ((i >> 1) + 1))]) profils.forEach(([couleur, R], i) => {
      const dec = R.map((r) => r.map(([x, y, z]) => [x, y, z + k * pas]));
      if (deja[i]) { A.nappe(dec, couleur, { ferme: true, cuit: deja[i] }); return; }
      const C = A.nappe(dec, couleur, { ferme: true }); deja[i] = C;
      // L'embrasure est tout près de la vitre : calcul plus fin, et un peu de lumière renvoyée d'un bord à l'autre
      const P = dec.flat(), g = new THREE.BufferGeometry(), n = R[0].length, idx = []; g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
      for (let j = 0; j + 1 < R.length; j++) for (let q = 0; q < n; q++) { const s = (q + 1) % n; idx.push(j * n + q, j * n + s, (j + 1) * n + s, j * n + q, (j + 1) * n + s, (j + 1) * n + q); } g.setIndex(idx); g.computeVertexNormals(); const G = g.attributes.normal.array;
      P.forEach((p, j) => { const s = G[j * 3] * (oeil[0] - p[0]) + G[j * 3 + 1] * (oeil[1] - p[1]) + G[j * 3 + 2] * (oeil[2] - p[2]) < 0 ? -1 : 1, v = cielVu(p[0], p[1], p[2], G[j * 3] * s, G[j * 3 + 1] * s, G[j * 3 + 2] * s, FINS, 0), f = clamp((p[0] - courbe(p[1])) / FOND, 0, 1); C[j * 3] = Math.max(v, 0) + 0.015 + 0.05 * f; C[j * 3 + 1] *= 1 - 0.55 * f; }); g.dispose();
    });

    // --- Stores : volet dans sa rainure, lèvre et poignée
    if (!petit) for (let k = -N; k <= N; k++) {
      const yS = stores[k + N], A1 = a + M(0.019), B1 = b + M(0.019), demi = (y) => A1 * Math.max(0, 1 - (Math.max(0, y) / B1) ** e) ** (1 / e), zk = k * pas;
      A.surface((u, v) => { const y = lerp(yS, B1 * 0.9995, 1 - (1 - v) ** 2); return [STORE + courbe(y), y, zk + (2 * u - 1) * demi(y)]; }, 26, 14, '#d5d2ca', { force: 0.8 });
      const w = demi(yS) - 0.0015, lev = [[0.004, 0.012], [-0.001, 0.0115], [-0.004, 0.008], [-0.0045, 0.003], [-0.0025, -0.001], [0.003, -0.002]];
      A.surface((u, v) => { const [x, y] = lev[Math.round(v * 5)]; return [STORE + courbe(yS) + x, yS + y, zk + (2 * u - 1) * w]; }, 20, 5, '#dcd9d1');
      A.coussin(STORE - 0.006, yS + 0.0055, zk, 0.012, 0.009, 0.075, '#c9c6be', { p: 4, q: 5, n: 24 });
    }

    // --- Paroi au-dessus et au-dessous, joints entre panneaux, grille du bas
    const zA = -(N + 0.5) * pas, zB = (N + 0.5) * pas, nz = petit ? 16 : 60, rampe = (f, n, couleur, o) => A.surface((u, v) => { const [x, y] = f(v); return [x, y, lerp(zA, zB, u)]; }, nz, n, couleur, o);
    const xh = courbe(Y1 + 0.3) - 0.081, enHaut = (v) => { const y = lerp(Y1, petit ? 0.42 : Y1 + 0.3, v); return [courbe(y) - 0.9 * Math.max(0, y - Y1) ** 2, y]; };
    rampe(enHaut, 10, mur);
    if (!petit) for (let k = -N; k < N; k += 2) for (const [dz, l, t, x] of [[0, 0.0018, '#5d5b57', -0.0012], [0.0018, 0.0025, '#efece5', -0.0016]]) A.surface((u, v) => { const y = lerp(Y0 - 0.055, Y1 + 0.28, v), o = y > Y1 ? enHaut((y - Y1) / 0.3)[0] : courbe(y); return [o + x, y, (k + 1.5) * pas - pas + dz + l * u]; }, 1, 24, t);
    const yP = petit ? Y0 - 0.12 : Y0 - 0.06; rampe((v) => { const y = lerp(Y0, yP, v); return [courbe(y), y]; }, 4, mur);
    rampe((v) => [courbe(yP) - 0.014 * Math.sin(v * Math.PI), yP - 0.018 * v], 6, petit ? '#8d8578' : '#aeb1b3'); // baguette
    const y2 = yP - 0.018; rampe((v) => { const y = lerp(y2, -0.95, v); return [courbe(y2) - 0.05 * v, y]; }, 10, petit ? '#8a8377' : '#9a9fa3', { genre: petit ? TISSU : PLASTIQUE });
    if (!petit) for (let i = 0; i < 110; i++) A.surface((u, v) => { const y = -0.82 + 0.075 * v; return [courbe(y2) - 0.05 * ((y - y2) / (-0.95 - y2)) - 0.0015, y, lerp(-1.5, 1.8, i / 109) + 0.007 * u]; }, 1, 1, '#3b3e41');

    // --- Plancher, plafond, fond de la cabine
    const loin = petit ? -1.15 : -3.45, plaf = petit ? 0.44 : Y1 + 0.75, sol = -0.95;
    A.surface((u, v) => [lerp(0.1, loin, v), sol, lerp(zA, zB, u)], 24, 14, petit ? '#4b463f' : '#30353d', { genre: TISSU });
    for (const z of [zA, zB]) A.surface((u, v) => [lerp(0.1, loin, u), lerp(sol, plaf + 0.12, v), z], 14, 12, petit ? mur : '#cfccc5');
    const tissu = petit ? '#6a5a49' : '#26344f', appui = petit ? '#75644f' : '#2f4060', coque = petit ? '#4e463c' : '#5b6168';
    if (petit) {
      A.surface((u, v) => [lerp(enHaut(1)[0], loin, v), 0.42 + 0.05 * Math.sin(v * Math.PI), lerp(zA, zB, u)], 16, 12, '#cfc8ba', { genre: TISSU });
      A.surface((u, v) => [loin, lerp(sol, 0.42, v), lerp(zA, zB, u)], 16, 12, mur);
    } else {
      // Coffre à bagages : dessous avec le bloc de service, porte bombée. Le même en face, au loin.
      const yB = Y1 + 0.3, coffre = (g) => { const X = (x) => (g > 0 ? x : loin - x + 0.02); return [[xh, yB], [xh - 0.1, yB + 0.012], [xh - 0.24, yB + 0.018], [xh - 0.4, yB + 0.024], [xh - 0.5, yB + 0.036], [xh - 0.565, yB + 0.07], [xh - 0.6, yB + 0.13], [xh - 0.61, yB + 0.2], [xh - 0.595, yB + 0.3], [xh - 0.55, yB + 0.4], [xh - 0.5, plaf]].map(([x, y]) => [X(x), y]); };
      for (const g of [1, -1]) { const c = coffre(g); rampe((v) => { const t = v * (c.length - 1), i = Math.min(c.length - 2, Math.floor(t)); return [lerp(c[i][0], c[i + 1][0], t - i), lerp(c[i][1], c[i + 1][1], t - i)]; }, 30, '#dbd8d0'); }
      for (let k = -2; k <= 4; k++) for (const g of [1, -1]) { const c = coffre(g).slice(4); A.surface((u, v) => { const t = v * (c.length - 1), i = Math.min(c.length - 2, Math.floor(t)); return [lerp(c[i][0], c[i + 1][0], t - i) - g * 0.0015, lerp(c[i][1], c[i + 1][1], t - i) - 0.001, k * 1.02 + 0.3 + 0.006 * u]; }, 1, 12, '#5d5c59'); }
      A.surface((u, v) => [lerp(xh - 0.5, loin - xh + 0.52, v), plaf + 0.09 * Math.sin(v * Math.PI), lerp(zA, zB, u)], 24, 14, '#e3e0d9');
      for (const g of [1, -1]) A.surface((u, v) => [(g > 0 ? xh - 0.52 : loin - xh + 0.54) - g * 0.035 * v, plaf + 0.004 + 0.02 * v, lerp(zA, zB, u)], 8, 1, '#ffe9cf', { genre: LAMPE }); // bandeau lumineux du plafond
      A.surface((u, v) => [loin + 0.02 + 0.25 * v ** 3, lerp(sol, Y1 + 0.32, v), lerp(zA, zB, u)], 24, 10, '#cfccc5');
      for (let k = -2; k <= 3; k++) A.surface((u, v) => { const w = u * 6.283; return [loin + 0.03, 0.02 + 0.15 * v * Math.sin(w), (k + 0.3) * pas * 1.4 + 0.1 * v * Math.cos(w)]; }, 20, 1, '#dfe8f0', { genre: LAMPE }); // hublots d'en face
      // Bloc de service au-dessus du siège : liseuses, bouches d'air, voyants
      const zs = 0.16, ys = yB + 0.004; A.coussin(xh - 0.27, ys + 0.006, zs, 0.36, 0.022, 0.24, '#cbc8c1', { p: 8, q: 8, n: 32 });
      for (let i = 0; i < 3; i++) { const x = xh - 0.17 - i * 0.1; A.rond([x, ys - 0.004, zs + 0.06], [0, -1, 0], [[0.021, 0], [0.021, 0.004], [0.016, 0.007], [0.014, 0.003]], '#8f9296'); A.rond([x, ys - 0.004, zs + 0.06], [0, -1, 0], [[0.014, 0.003], [0, 0.0045]], i ? '#8d8a82' : '#fff2da', { genre: i ? PLASTIQUE : LAMPE });
        A.rond([x, ys - 0.004, zs - 0.045], [0, -1, 0], [[0.026, 0], [0.026, 0.005], [0.022, 0.01], [0.016, 0.014], [0.012, 0.009], [0, 0.007]], '#5f6367'); }
    }

    // --- Sièges : dossier, têtière, tablette et son loquet, pochette. rang : distance du dossier devant l'œil
    const siege = (x, z, detail) => {
      const rx = -0.14, C = Math.cos(rx), S = Math.sin(rx), pt = (y, d) => [-0.3 + y * C - d * S, z + y * S + d * C], n = detail ? 46 : 20;
      const p = (y, d, ...r) => { const [Y, Z] = pt(y, d); return [x, Y, Z, ...r]; };
      A.coussin(...p(0, 0.02, 0.46, 0.94, 0.1), coque, { rx, p: 7, q: 5, n }); // coque arrière
      A.coussin(...p(0.05, 0.05, 0.45, 0.86, 0.12), tissu, { rx, p: 6, q: 4, n, genre: CUIR });
      A.coussin(...p(0.36, 0.015, 0.4, 0.22, 0.115), appui, { rx, p: 5, q: 3, n, genre: CUIR, creux: -0.018 });
      if (!detail) return;
      if (petit) { A.coussin(...p(-0.12, -0.04, 0.36, 0.34, 0.02), appui, { rx, p: 7, q: 4, n, genre: CUIR }); return; }
      A.coussin(...p(0.405, -0.044, 0.3, 0.12, 0.008), '#dfe1e3', { rx, p: 7, q: 5, n, genre: TISSU, creux: -0.012 }); // housse de têtière
      // Tablette relevée, dans son cadre
      A.coussin(...p(0.08, -0.031, 0.415, 0.275, 0.014), '#2b2e32', { rx, p: 12, q: 8, n }); A.coussin(...p(0.08, -0.043, 0.4, 0.26, 0.02), '#a9adb1', { rx, p: 12, q: 6, n }); A.coussin(...p(0.075, -0.0545, 0.33, 0.19, 0.0022), '#9da1a5', { rx, p: 14, q: 8, n });
      A.coussin(...p(0.224, -0.045, 0.05, 0.026, 0.022), '#3a3e43', { rx, p: 6, q: 4, n: 28 }); A.coussin(...p(0.217, -0.058, 0.014, 0.036, 0.01), '#c5c9cd', { rx, p: 6, q: 4, n: 24 });
      // Pochette, magazine et consignes de sécurité
      A.boite(x - 0.05, ...pt(-0.185, -0.046), 0.21, 0.2, 0.004, '#e9e6de', { rx }); A.boite(x + 0.07, ...pt(-0.2, -0.052), 0.15, 0.19, 0.003, '#b7432f', { rx }); A.boite(x + 0.07, ...pt(-0.125, -0.0545), 0.12, 0.02, 0.001, '#f4f1ea', { rx });
      A.coussin(...p(-0.3, -0.05, 0.38, 0.24, 0.035), '#3c434c', { rx, p: 9, q: 4, n, genre: TISSU }); A.coussin(...p(-0.186, -0.055, 0.385, 0.014, 0.03), '#23272d', { rx, p: 8, q: 4, n: 32, genre: TISSU });
      for (const g of [1, -1]) A.coussin(x + g * 0.245, ...pt(-0.16, 0.2), 0.045, 0.04, 0.32, '#23272d', { rx: 0, p: 4, q: 4, n: 28, genre: CUIR });
    };
    const z0 = petit ? 0.62 : 0.6, X = petit ? [-0.36] : [-0.36, -0.86, -1.36]; X.forEach((x, i) => siege(x, z0, i < 2));
    if (!petit) { for (let r = 1; z0 + r * 0.79 < zB - 0.25; r++) for (const x of [-0.36, -0.86, -1.36, -2.12, -2.62, -3.1]) siege(x, z0 + r * 0.79, false); for (const x of [-2.12, -2.62, -3.1]) siege(x, z0, false); for (const x of [-0.36, -0.86, -1.36, -2.12, -2.62, -3.1]) siege(x, z0 - 1.08, false); }
    // Accoudoir contre la paroi
    A.coussin(-0.085, petit ? -0.42 : -0.4, -0.02, 0.055, 0.045, 0.4, '#23272d', { p: 4, q: 5, n: 36, genre: CUIR }); A.coussin(-0.085, -0.56, -0.16, 0.03, 0.3, 0.06, coque, { p: 6, q: 5, n: 24 });

    // --- Éclairage commun
    const U = { uOeil: { value: new THREE.Vector3(...oeil) }, uSol: { value: new THREE.Vector3(0, 1, 0) }, uSoleil: { value: new THREE.Color() }, uCiel: { value: new THREE.Color() }, uLampe: { value: new THREE.Color() }, uVitre: { value: new THREE.Vector4(a - 0.004, b - 0.004, a + (petit ? 0.03 : M(0.066)), b + (petit ? 0.03 : M(0.066))) }, uPas: { value: pas }, uE: { value: e }, uFond: { value: FOND }, uStoreX: { value: STORE }, uStore: { value: Array.from({ length: PLACES }, (_, i) => (petit ? 9 : stores[i])) } };
    const { o, jette } = A.fini(U), groupe = new THREE.Group(); groupe.add(o);
    // --- Vitres
    const [t, L, H] = traces(petit), tx = new THREE.DataTexture(t, L, H); tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 4; tx.needsUpdate = true;
    const V = { uTrace: { value: tx }, uOeil: U.uOeil, uSol: U.uSol, uSoleil: U.uSoleil, uJour: { value: 1 }, uGivre: { value: 0 }, uPluie: { value: new THREE.Vector3() } }, gv = new THREE.BufferGeometry(), pos = [], uv = [];
    for (let k = -N; k <= N; k++) for (const [z, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(FOND - 0.003, y * b, z * a + k * pas); uv.push((z + 1) / 2, (y + 1) / 2); }
    gv.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gv.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mv = new THREE.ShaderMaterial({ uniforms: V, vertexShader: 'varying vec3 vP; varying vec2 vQ; void main() { vP = position; vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: VERRE, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), vitre = new THREE.Mesh(gv, mv);
    vitre.frustumCulled = false; vitre.renderOrder = 1001; groupe.add(vitre);

    let vuA = 0; // heure de la dernière image, pour faire glisser les gouttes
    return {
      groupe, oeil, regard: [90 - Math.atan2(avance, D) / RAD, -8], bornes: [66, -50, 45, 44], champ: petit ? 62 : clamp((54 * b) / 0.165, 54, 63),
      // Soleil (direction dans le repère de la cabine, x vers l'extérieur) et ciel. nuit : 0 à 1
      eclaire(dir, couleur, nuit = 0) {
        const j = 1 - nuit; U.uSol.value.copy(dir).normalize(); V.uJour.value = j;
        U.uSoleil.value.set(couleur).multiplyScalar(3.4 * j); U.uCiel.value.set('#eaf2ff').multiplyScalar(3.1 * j + 0.02 * nuit);
        const entre = Math.max(0, U.uSol.value.x) * j; // le soleil qui entre éclaire aussi toute la cabine
        U.uLampe.value.set(nuit > 0.5 ? '#ffe0c2' : '#fbf8f3').multiplyScalar(0.66 * j + 0.3 * entre + (petit ? 0.035 : 0.075) * nuit);
      },
      maj(d, ts = 0) {
        V.uGivre.value = petit ? 0 : doux(24000, 34000, d?.alt || 0); // en altitude, il gèle autour du petit trou de la vitre
        const p = d?.pluie, q = V.uPluie.value, r = doux(15, 75, p?.v || 0); q.set(p?.k || 0, (q.y + (p && !p.fige ? clamp((ts - vuA) / 1000, 0, 0.1) * (0.05 + 9 * r) : 0)) % 2048, r); vuA = ts;
      },
      jette() { for (const q of [...jette, tx, gv, mv]) q.dispose(); },
    };
  }

  // Renvoie { groupe, oeil, regard, bornes, champ, eclaire(), maj(), jette() }
  return { construit: cabine };
})();
