/* Tokencast 3D world (three.js r149, no build step).
   Persistent scene: sky, hilltop meadow, clouds, an AI workstation and a desktop
   graphics card drawn as art objects (each opens into its real inside), hot-air
   balloons for models, rain, falling tokens. app.js drives everything through
   TC.world.S, a blended keyframe written every frame. */
(function () {
  const canvas = document.getElementById('world');
  if (!window.THREE || !canvas) return;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { document.documentElement.classList.add('no-webgl'); return; }

  // The browser can drop the 3D context when the GPU is busy (for example while Ollama
  // loads a model on the same card). Show the painted sky instead of a blank page, let
  // three.js rebuild when the context comes back, and offer a reload if it doesn't.
  const root = document.documentElement;
  let lostTimer = 0;
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    root.classList.add('gl-lost');
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => { if (root.classList.contains('gl-lost')) showGlNote(); }, 2500);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(lostTimer);
    root.classList.remove('gl-lost');
    const n = document.getElementById('glNote'); if (n) n.hidden = true;
  });
  function showGlNote() {
    let n = document.getElementById('glNote');
    if (!n) {
      n = document.createElement('div'); n.id = 'glNote'; n.className = 'gl-note'; n.setAttribute('role', 'status');
      const msg = document.createElement('span'); msg.textContent = '3D view paused: the graphics card was busy.';
      const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Reload';
      b.addEventListener('click', () => location.reload());
      n.append(msg, b); document.body.appendChild(n);
    }
    n.hidden = false;
  }

  const small = Math.min(innerWidth, innerHeight) < 700;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.35 : 2));   // phones: fewer pixels to fill
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 400);
  scene.fog = new THREE.Fog(0xcfe6f6, 30, 130);
  const C = hex => new THREE.Color(hex);
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cv = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
  const tex = (c, rep, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } t.anisotropy = 4; return t; };

  /* ---------- environment for metals (built in code, no HDR file) ---------- */
  {
    const env = new THREE.Scene();
    const g = new THREE.SphereGeometry(10, 32, 16), cols = [];
    const top = C('#b9cde0'), mid = C('#8e97a0'), bot = C('#3a4230');
    for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 10; const c = y > 0 ? mid.clone().lerp(top, y) : mid.clone().lerp(bot, -y * 1.4); cols.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    env.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const lamp = (x, y, z, w, h, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    lamp(4, 6, 3, 5, 2.5, 0xffe9c4); lamp(-6, 3, -2, 2.5, 4, 0xd9c9a8); lamp(0, -2, 7, 7, 1.2, 0x9aa8b8);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, .02).texture;
  }

  /* ---------- sky ---------- */
  const skyU = { top: { value: C('#4f9fdc') }, bot: { value: C('#dcefff') }, glow: { value: C('#fff6dc') }, sunDir: { value: new THREE.Vector3(.5, .45, -.7).normalize() }, glowAmt: { value: .6 } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; uniform vec3 glow; uniform vec3 sunDir; uniform float glowAmt; varying vec3 vP; void main(){ float h = clamp(vP.y*1.4+0.15,0.0,1.0); vec3 c = mix(bot, top, pow(h,0.8)); float s = max(dot(vP, sunDir),0.0); c += glow*pow(s,12.0)*glowAmt; gl_FragColor = vec4(c,1.0); }'
  })));
  const starGeo = new THREE.BufferGeometry(); const sp = [];
  for (let i = 0; i < 900; i++) { const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * .9 + .1), r = 250; sp.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)); }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  scene.add(new THREE.Points(starGeo, starMat));
  const glowTex = tex(cv(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.9)'); r.addColorStop(.4, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1c4, fog: false, transparent: true, depthWrite: false }));
  sun.scale.set(34, 34, 1); scene.add(sun);

  /* ---------- lights ---------- */
  const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x4f6b3a, .9); scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xfff3d6, 1.1); dir.position.set(8, 14, 6); scene.add(dir);
  const rim = new THREE.DirectionalLight(0xbfd8ff, .5); rim.position.set(-8, 6, -8); scene.add(rim);
  const flash = new THREE.AmbientLight(0xdfe8ff, 0); scene.add(flash);
  const glowLight = new THREE.PointLight(0xf2a516, 0, 6, 2); scene.add(glowLight);

  /* ---------- hilltop meadow with a satin-line texture ---------- */
  const H = (x, z) => { const r2 = x * x + z * z; return 3.0 * Math.exp(-r2 / 50) - 1.6 - 0.0016 * r2; };
  const satin = tex(cv(256, 256, (g) => { g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, 256, 256); for (let i = -256; i < 512; i += 3) { g.strokeStyle = `rgba(255,255,255,${.25 + rnd() * .35})`; g.lineWidth = 1; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); g.strokeStyle = `rgba(0,0,0,${rnd() * .12})`; g.beginPath(); g.moveTo(i + 1.5, 0); g.lineTo(i + 257.5, 256); g.stroke(); } }), [26, 26]);
  const hillGeo = new THREE.PlaneGeometry(160, 160, small ? 70 : 110, small ? 70 : 110); hillGeo.rotateX(-Math.PI / 2);
  { const pos = hillGeo.attributes.position, cols = [], g1 = C('#6f9a43'), g2 = C('#4c7a2f'), g3 = C('#8fb35e'), t = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, H(x, z) + (rnd() - .5) * .08); t.copy(g1).lerp(rnd() > .5 ? g2 : g3, rnd() * .6); cols.push(t.r, t.g, t.b); }
    hillGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); hillGeo.computeVertexNormals(); }
  const hillMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: satin });
  scene.add(new THREE.Mesh(hillGeo, hillMat));
  const farMat = new THREE.MeshLambertMaterial({ color: 0x9cbf86, map: satin });
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + rnd() * .3, r = 70 + rnd() * 25; const m = new THREE.Mesh(new THREE.SphereGeometry(18 + rnd() * 14, 20, 10), farMat); m.scale.y = .32 + rnd() * .15; m.position.set(Math.cos(a) * r, -6, Math.sin(a) * r); scene.add(m); }
  const dummy = new THREE.Object3D();
  { const n = small ? 260 : 520, fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.07, 0), new THREE.MeshLambertMaterial(), n);
    const fc = ['#ffd23f', '#f6a6c1', '#ffffff', '#c8a2f0', '#f2a516', '#ff8f6b'].map(C);
    for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = 1.2 + Math.pow(rnd(), .8) * 7.5, x = Math.cos(a) * r, z = Math.sin(a) * r; dummy.position.set(x, H(x, z) + .05, z); const s = .6 + rnd() * 1.1; dummy.scale.set(s, s, s); dummy.updateMatrix(); fl.setMatrixAt(i, dummy.matrix); fl.setColorAt(i, fc[i % fc.length]); }
    scene.add(fl);
    const tn = small ? 300 : 700, tu = new THREE.InstancedMesh(new THREE.ConeGeometry(.04, .32, 3), new THREE.MeshLambertMaterial({ color: 0x3f6a2c }), tn);
    for (let i = 0; i < tn; i++) { const a = rnd() * Math.PI * 2, r = 1.2 + rnd() * 9, x = Math.cos(a) * r, z = Math.sin(a) * r; dummy.position.set(x, H(x, z) + .12, z); dummy.rotation.set((rnd() - .5) * .5, 0, (rnd() - .5) * .5); dummy.scale.set(1, .7 + rnd(), 1); dummy.updateMatrix(); tu.setMatrixAt(i, dummy.matrix); }
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); scene.add(tu); }

  /* ---------- clouds ---------- */
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: .95 });
  const puff = new THREE.SphereGeometry(1, 14, 10), clouds = [];
  for (let i = 0; i < (small ? 12 : 18); i++) {
    const g = new THREE.Group(), n = 4 + Math.floor(rnd() * 4);
    for (let j = 0; j < n; j++) { const m = new THREE.Mesh(puff, cloudMat); const s = 1.2 + rnd() * 1.6; m.scale.set(s * 1.3, s * .8, s); m.position.set((j - n / 2) * 1.4 + rnd(), rnd() * .8, rnd() * 1.2); g.add(m); }
    const a = rnd() * Math.PI * 2, r = 14 + rnd() * 40; g.position.set(Math.cos(a) * r, 10 + rnd() * 12, Math.sin(a) * r - 12);
    g.userData.v = .2 + rnd() * .4; clouds.push(g); scene.add(g);
  }

  /* ---------- shared hardware textures and materials ---------- */
  const metals = [];
  const std = (o) => { const m = new THREE.MeshStandardMaterial(o); metals.push(m); return m; };
  const brushed = tex(cv(512, 64, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},${rnd() * .18})`; g.fillRect(0, y, w, 1); } }), [1, 1]);
  const champagne = std({ color: 0xc89d55, metalness: .95, roughness: .28, roughnessMap: brushed });
  const champagneDark = std({ color: 0x8a7046, metalness: .9, roughness: .4 });
  const foamCanvas = cv(1024, 384, (g, w, h) => {
    g.fillStyle = '#c8b183'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16000; i++) { const x = rnd() * w, y = rnd() * h, r = .8 + Math.pow(rnd(), 3) * 3.4;
      g.fillStyle = `rgba(78,62,40,${.45 + rnd() * .4})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.strokeStyle = 'rgba(250,238,210,.7)'; g.lineWidth = .8; g.beginPath(); g.arc(x - .4, y - .4, r + .3, 3.4, 5.8); g.stroke(); }
  });
  const foamMap = tex(foamCanvas, [1, 1]);
  const foamBump = tex(foamCanvas, [1, 1], false);
  const foam = std({ map: foamMap, bumpMap: foamBump, bumpScale: .006, metalness: .7, roughness: .5, color: 0xffffff });
  const silver = std({ color: 0xd9dbdf, metalness: .92, roughness: .28, roughnessMap: brushed });
  const graphite = std({ color: 0x23262b, metalness: .6, roughness: .45 });
  const black = std({ color: 0x0e0f11, metalness: .3, roughness: .5 });
  const gold = std({ color: 0xe0b44a, metalness: 1, roughness: .25 });
  const copper = std({ color: 0xc8794a, metalness: 1, roughness: .3 });
  const pcbMap = tex(cv(512, 512, (g, w, h) => {
    g.fillStyle = '#132219'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(214,170,80,.55)'; g.lineWidth = 1.4;
    for (let i = 0; i < 160; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { if (rnd() > .5) x += (rnd() - .5) * 120; else y += (rnd() - .5) * 120; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(220,190,120,.8)'; for (let i = 0; i < 400; i++) g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }));
  const pcb = std({ map: pcbMap, metalness: .2, roughness: .7 });
  const dieMap = tex(cv(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#2c5a4c'); gr.addColorStop(.5, '#3f7d62'); gr.addColorStop(1, '#2a4f6a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 14) for (let x = 8; x < w - 8; x += 18) { g.fillStyle = `rgba(${150 + rnd() * 100},${200 + rnd() * 55},${170 + rnd() * 60},${.25 + rnd() * .5})`; g.fillRect(x, y, 14 + rnd() * 6, 9); }
  }));
  const die = std({ map: dieMap, metalness: .55, roughness: .25, emissive: 0x1d4a3a, emissiveIntensity: .25 });
  const finMap = tex(cv(256, 64, (g, w, h) => { for (let x = 0; x < w; x += 4) { g.fillStyle = x % 8 ? '#15171a' : '#3a3e44'; g.fillRect(x, 0, 4, h); } }), [3, 1]);
  const fins = std({ map: finMap, metalness: .7, roughness: .4, color: 0xffffff });
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffc04d, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const laneMat = new THREE.MeshBasicMaterial({ color: 0xf2a516, transparent: true, opacity: 0, toneMapped: false });
  const rbox = (w, h, d, r, mat) => { const s = new THREE.Shape(); const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: Math.min(r * .4, .02), bevelThickness: Math.min(r * .4, .02), bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -d / 2); return new THREE.Mesh(g, mat); };
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  const XAX = new THREE.Vector3(1, 0, 0);

  // lanes with moving pulses: pairs of [from,to] points in a group's local space
  function makeLanes(parent, pairs, perLane) {
    const lanes = pairs.map(([a, b]) => {
      const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), len = va.distanceTo(vb);
      const lane = box(len, .012, .03, laneMat); lane.position.copy(va).add(vb).multiplyScalar(.5);
      lane.quaternion.setFromUnitVectors(XAX, vb.clone().sub(va).normalize()); parent.add(lane);
      return { va, vb };
    });
    const n = lanes.length * perLane, inst = new THREE.InstancedMesh(new THREE.SphereGeometry(.028, 8, 6), pulseMat, n);
    inst.frustumCulled = false; parent.add(inst);
    return { lanes, inst, perLane, phase: lanes.map(() => rnd()) };
  }
  const tv = new THREE.Vector3();
  function stepLanes(L, t, speed) {
    let k = 0;
    L.lanes.forEach((ln, i) => { for (let p = 0; p < L.perLane; p++) { const u = (t * speed + L.phase[i] + p / L.perLane) % 1; tv.lerpVectors(ln.va, ln.vb, u); dummy.position.copy(tv); const s = .7 + Math.sin(u * Math.PI) * .6; dummy.scale.set(s, s, s); dummy.updateMatrix(); L.inst.setMatrixAt(k++, dummy.matrix); } });
    L.inst.instanceMatrix.needsUpdate = true;
  }

  /* ---------- the AI workstation (champagne box with metal-foam faces) ---------- */
  const WS = new THREE.Group(); scene.add(WS);
  const WW = 2.6, WD = 2.6, WH = .84;
  const cover = new THREE.Group(); WS.add(cover);
  cover.add(at(box(WW, .06, WD, champagne), 0, WH / 2 - .03, 0));
  [-1, 1].forEach(s => cover.add(at(box(.06, WH - .02, WD, champagne), s * (WW / 2 - .03), 0, 0)));
  const rr = (P, w, h, r) => { const s = new P(); s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return s; };
  const handle = () => {
    const o = rr(THREE.Shape, .22, .56, .08); o.holes.push(rr(THREE.Path, .1, .44, .045));
    const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: .05, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2, curveSegments: 8 }), champagne));
    const slot = box(.1, .44, .01, black); slot.position.z = .005; g.add(slot); return g; };
  const front = new THREE.Group(); WS.add(front);
  { const p = box(WW - .12, WH - .1, .08, foam); front.add(p); [-.86, .86].forEach(x => { const h = handle(); h.position.set(x, 0, .04); front.add(h); }); front.position.z = WD / 2 - .04; }
  const back = new THREE.Group(); WS.add(back);
  { back.add(box(WW - .12, WH - .1, .08, foam)); const ports = box(1.1, .12, .03, black); ports.position.set(0, -.18, -.05); back.add(ports); back.position.z = -WD / 2 + .04; }
  const base = new THREE.Group(); WS.add(base);
  { const b = box(WW - .36, .12, WD - .36, std({ color: 0x3b2f22, metalness: .4, roughness: .6 })); b.position.y = -WH / 2 - .04; base.add(b);
    const bp = box(WW - .14, .04, WD - .14, champagneDark); bp.position.y = -WH / 2 + .02; base.add(bp); }
  const wsCore = new THREE.Group(); WS.add(wsCore);
  const wsAnch = {};
  {
    const board = box(2.3, .04, 2.3, pcb); board.position.y = -.22; wsCore.add(board);
    const pkg = box(1.0, .05, .72, silver); pkg.position.set(0, -.18, -.05); wsCore.add(pkg);
    const gpuDie = box(.5, .035, .5, die); gpuDie.position.set(-.17, -.145, -.05); wsCore.add(gpuDie);
    const cpuDie = box(.28, .035, .5, std({ map: dieMap, color: 0xc9b6ff, metalness: .5, roughness: .3 })); cpuDie.position.set(.27, -.145, -.05); wsCore.add(cpuDie);
    const memPos = []; [-1, 1].forEach(s => [-.66, -.24, .18, .6].forEach(z => memPos.push([s * .86, z])));
    memPos.forEach(([x, z]) => { const m = rbox(.3, .22, .05, .03, black); m.rotation.x = -Math.PI / 2; m.position.set(x, -.17, z); wsCore.add(m); });
    const ssd = box(.95, .02, .24, std({ color: 0x1e2a33, metalness: .3, roughness: .6 })); ssd.position.set(0, -.19, .78); wsCore.add(ssd);
    const ssdChip = box(.3, .03, .16, black); ssdChip.position.set(.2, -.17, .78); wsCore.add(ssdChip);
    const cx = new THREE.Group(); cx.position.set(0, -.08, -.9); wsCore.add(cx);
    cx.add(box(.8, .2, .3, silver)); for (let i = 0; i < 9; i++) { const f = box(.015, .2, .3, graphite); f.position.set(-.36 + i * .09, .1, 0); cx.add(f); }
    const L = makeLanes(wsCore, memPos.map(([x, z]) => [[x * .82, -.155, z * .95], [x > 0 ? .27 : -.17, -.13, -.05]]), 3);
    WS.userData.lanes = L;
    Object.assign(wsAnch, { mem: wsCore.children[5], chip: gpuDie, lanes: board, ssd, cx });
    wsAnch.lanesPt = new THREE.Object3D(); wsAnch.lanesPt.position.set(-.55, -.13, -.3); wsCore.add(wsAnch.lanesPt);
  }

  /* ---------- the desktop graphics card (silver, X-frame, two fans) ---------- */
  const GP = new THREE.Group(); scene.add(GP);
  const GL = 3.2, GH = 1.3, GT = .5;
  const gpAnch = {};
  const gShroud = new THREE.Group(); GP.add(gShroud);
  {
    const s = new THREE.Shape(); const w = GL, h = GH, r = .14, x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    [-.95, .95].forEach(cx0 => { const hp = new THREE.Path(); hp.absarc(cx0, 0, .5, 0, Math.PI * 2, true); s.holes.push(hp); });
    const g = new THREE.ExtrudeGeometry(s, { depth: GT, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 3, curveSegments: 40 }); g.translate(0, 0, -GT / 2);
    gShroud.add(new THREE.Mesh(g, silver));
    const inlay = box(.74, 1.02, .02, fins); inlay.position.set(0, 0, GT / 2 + .02); gShroud.add(inlay);
    [1, -1].forEach(sg => { const bar = box(.07, 1.3, .03, silver); bar.position.set(0, 0, GT / 2 + .035); bar.rotation.z = sg * .62; gShroud.add(bar); });
    [-.95, .95].forEach(cx0 => { const ring = new THREE.Mesh(new THREE.TorusGeometry(.5, .025, 8, 48), graphite); ring.position.set(cx0, 0, GT / 2 - .02); gShroud.add(ring); });
  }
  const gFans = new THREE.Group(); GP.add(gFans);
  const fanRotors = [];
  {
    const bs = new THREE.Shape(); bs.moveTo(.07, -.02); bs.quadraticCurveTo(.26, .1, .44, .03); bs.lineTo(.43, -.07); bs.quadraticCurveTo(.25, -.02, .07, -.1); bs.lineTo(.07, -.02);
    const bg = new THREE.ExtrudeGeometry(bs, { depth: .015, bevelEnabled: false });
    const bladeMat = std({ color: 0x2b2e34, metalness: .3, roughness: .5 });
    [-.95, .95].forEach(cx0 => {
      const rot = new THREE.Group(); rot.position.set(cx0, 0, .1);
      for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(bg, bladeMat); b.rotation.z = i / 9 * Math.PI * 2; b.rotation.y = .25; rot.add(b); }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .08, 24), silver); hub.rotation.x = Math.PI / 2; rot.add(hub);
      gFans.add(rot); fanRotors.push(rot);
      const back = new THREE.Mesh(new THREE.CircleGeometry(.48, 40), graphite); back.position.set(cx0, 0, -.08); gFans.add(back);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(.48, .03, 8, 48), silver); frame.position.set(cx0, 0, .1); gFans.add(frame);
    });
  }
  const gCore = new THREE.Group(); GP.add(gCore);
  {
    const finsGroup = new THREE.Group(); gCore.add(finsGroup);
    const finN = 38, fi = new THREE.InstancedMesh(new THREE.BoxGeometry(.022, 1.02, .34), std({ color: 0x9aa0a8, metalness: .9, roughness: .3 }), finN);
    for (let i = 0; i < finN; i++) { dummy.position.set(-1.45 + i * (2.9 / (finN - 1)), 0, 0); dummy.updateMatrix(); fi.setMatrixAt(i, dummy.matrix); }
    finsGroup.add(fi); finsGroup.position.z = -.02;
    const pipes = new THREE.Group(); gCore.add(pipes); pipes.position.z = -.22;
    [-.3, -.1, .1, .3].forEach(y => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 2.8, 12), copper); p.rotation.z = Math.PI / 2; p.position.y = y; pipes.add(p); });
    const board = new THREE.Group(); gCore.add(board); board.position.z = -.32;
    board.add(box(2.9, 1.1, .04, pcb));
    const pkg = box(.62, .62, .04, silver); pkg.position.set(-.25, 0, .03); board.add(pkg);
    const gdie = box(.42, .42, .03, die); gdie.position.set(-.25, 0, .06); board.add(gdie);
    const vram = []; const ringR = .5;
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + .3; const x = -.25 + Math.cos(a) * ringR * 1.05, y = Math.sin(a) * ringR * .82; const m = box(.16, .12, .04, black); m.position.set(x, y, .04); board.add(m); vram.push([x, y]); }
    for (let i = 0; i < 9; i++) { const v = box(.09, .09, .06, graphite); v.position.set(.55 + (i % 3) * .16, -.25 + Math.floor(i / 3) * .2, .04); board.add(v); }
    const fingers = box(1.3, .1, .03, gold); fingers.position.set(-.2, -.6, 0); board.add(fingers);
    const L = makeLanes(board, vram.map(([x, y]) => [[x, y, .065], [-.25 + (x + .25) * .25, y * .25, .08]]), 3);
    GP.userData.lanes = L;
    const bp = box(3.1, 1.24, .03, silver); gCore.add(bp); bp.position.z = -.42;
    const bracket = box(.04, 1.42, .56, silver); bracket.position.set(-GL / 2 - .06, -.02, -.02); GP.add(bracket);
    for (let i = 0; i < 5; i++) { const sl = box(.05, .14, .05, black); sl.position.set(0, .45 - i * .22, .14); bracket.add(sl); }
    GP.userData.bracket = bracket;
    Object.assign(gpAnch, { vram: board.children[3], die: gdie, fins: finsGroup, fans: fanRotors[1], lanesPt: board.children[5] });
    GP.userData.parts = { finsGroup, pipes, board, bp };
  }

  // soft shadows under each object
  const shadowTex = tex(cv(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(20,40,15,.55)'); r.addColorStop(1, 'rgba(20,40,15,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));
  const mkShadow = s => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; scene.add(m); return m; };
  const wsShadow = mkShadow(4.6), gpShadow = mkShadow(4.6);

  /* ---------- hot-air balloons = models ---------- */
  const prof = [[.12, -1], [.32, -.78], [.62, -.38], [.9, .08], [1, .45], [.93, .8], [.64, 1.06], [.001, 1.16]].map(([x, y]) => new THREE.Vector2(x, y));
  const envGeo = new THREE.LatheGeometry(prof, 32);
  const stripe = (a, b) => tex(cv(256, 32, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * w / 16, 0, w / 16 + 1, h); } }));
  const label = (name, sub) => tex(cv(512, 128, (g, w, h) => { g.textAlign = 'center'; g.fillStyle = 'rgba(13,23,38,.78)'; g.beginPath(); if (g.roundRect) g.roundRect((w - 360) / 2, 18, 360, 92, 46); else g.rect((w - 360) / 2, 18, 360, 92); g.fill(); g.fillStyle = '#ffffff'; g.font = '600 34px "Inter Tight", system-ui, sans-serif'; g.fillText(name, w / 2, 60); g.fillStyle = '#f7c65e'; g.font = '500 26px "JetBrains Mono", monospace'; g.fillText(sub, w / 2, 94); }));
  function makeBalloon(colA, colB) {
    const g = new THREE.Group();
    const env = new THREE.Mesh(envGeo, new THREE.MeshStandardMaterial({ map: stripe(colA, colB), roughness: .65, metalness: 0 })); g.add(env);
    const basket = box(.22, .18, .22, new THREE.MeshLambertMaterial({ color: 0x8a5a2b })); basket.position.y = -1.5; g.add(basket);
    const rp = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => rp.push(a * .1, -1.0, b * .1, a * .1, -1.42, b * .1));
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    g.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x5a4632 })));
    g.userData.env = env; return g;
  }
  const BAL = [['l3b', '#8fb35e'], ['l8', '#f2a516'], ['q14', '#4f9fdc'], ['o20', '#ff8f6b'], ['q32', '#c8a2f0'], ['l70', '#f2a516'], ['o120', '#4f9fdc'], ['q235', '#ff8f6b']];
  const balloons = BAL.map(([id, col], i) => {
    const m = (window.TC && TC.model(id)) || { name: id, total: 8 };
    const b = makeBalloon(col, '#fbf6ea'); const r = .32 + .22 * Math.log2(m.total / 3 + 1);
    const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: label(m.name, m.total + 'B params'), transparent: true, depthWrite: false, fog: false })); lab.scale.set(2.8, .7, 1);
    scene.add(b, lab);
    const ang = (i / (BAL.length - 1) - .5) * 2.4;
    return { b, lab, r, home: new THREE.Vector3(Math.sin(ang) * 7.5, 4.6 + (i % 3) * 1.1 + r, -Math.cos(ang) * 4.5 - 1.5), ph: rnd() * 6 };
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => balloons.forEach((o, i) => { const m = TC.model(BAL[i][0]); if (!m) return; o.lab.material.map.dispose(); o.lab.material.map = label(m.name, m.total + 'B params'); o.lab.material.needsUpdate = true; }));
  const feat = makeBalloon('#f2a516', '#fbf6ea'); scene.add(feat);
  const tetherGeo = new THREE.BufferGeometry(); tetherGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
  const tether = new THREE.Line(tetherGeo, new THREE.LineBasicMaterial({ color: 0x3b2a18, transparent: true, opacity: .7 })); scene.add(tether);

  /* ---------- rain ---------- */
  const rainN = small ? 900 : 1800, rp = new Float32Array(rainN * 6);
  for (let i = 0; i < rainN; i++) { const x = (rnd() - .5) * 40, y = rnd() * 22, z = (rnd() - .5) * 30 - 2; rp.set([x, y, z, x - .05, y - .5, z], i * 6); }
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xc8d6e6, transparent: true, opacity: 0, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; scene.add(rain);

  /* ---------- falling tokens ---------- */
  const words = ['the', 'token', 'fast', 'city', 'tea', 'lost', 'model', 'speed', 'yes', 'think', 'learn', 'word'];
  const wordTex = words.map((w, i) => tex(cv(256, 64, (g) => { g.font = '500 40px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = i % 3 ? '#f2a516' : '#f4f1e6'; g.fillText(w, 128, 34); })));
  const tokens = [];
  for (let i = 0; i < (small ? 70 : 140); i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: wordTex[i % words.length], transparent: true, opacity: 0, depthWrite: false, fog: false })); m.scale.set(1.2, .3, 1); m.userData = { x: (rnd() - .5) * 14, z: (rnd() - .5) * 8, y: 1 + rnd() * 12, v: .6 + rnd() * 1.4 }; tokens.push(m); scene.add(m); }

  /* ---------- state & render ---------- */
  const S = { shiftX: 0, shiftY: 0, cam: new THREE.Vector3(0, 30, 20), look: new THREE.Vector3(0, 1, 0), pal: null, rain: 0, tok: 0, night: 0, lanes: 0, intro: 0,
    wsX: 0, wsS: 1, gpX: 8, gpS: 0, exW: 0, exG: 0, bal: 0, quant: 1, feat: 0, featSize: .6 };
  const lookV = new THREE.Vector3(), proj = new THREE.Vector3();
  let W0 = 0, H0 = 0;
  function resize() { const w = innerWidth, h = innerHeight; if (w === W0 && h === H0) return; W0 = w; H0 = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < .8 ? 52 : 42; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  const clock = new THREE.Clock(); let t = 0, flashT = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

  // phones draw at most 30 frames a second: the scene moves slowly, and it halves the work
  let lastDraw = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (small && now - lastDraw < 31) return;
    lastDraw = now;
    const dt = Math.min(clock.getDelta(), .05); t += reduce ? dt * .25 : dt;
    const p = S.pal; if (!p) return;

    skyU.top.value.copy(p.top); skyU.bot.value.copy(p.bot); skyU.glow.value.copy(p.sun); skyU.glowAmt.value = p.sunI;
    scene.fog.color.copy(p.fog);
    sun.material.color.copy(p.sun); sun.material.opacity = Math.min(1, p.sunI * 1.4);
    sun.position.set(90, 22 + p.sunH * 60, -150); skyU.sunDir.value.copy(sun.position).normalize();
    hemi.color.copy(p.hemi); hemi.groundColor.copy(p.ground); hemi.intensity = p.amb;
    dir.color.copy(p.sun); dir.intensity = p.sunI * 1.2 + .25;
    rim.intensity = .35 + S.night * .5;
    cloudMat.color.copy(p.cloud); hillMat.color.setScalar(p.grass); starMat.opacity = S.night;
    const envI = .25 + p.amb * .6; metals.forEach(m => m.envMapIntensity = envI);
    clouds.forEach(c => { c.position.x += c.userData.v * dt * (1 + S.rain * 2); if (c.position.x > 60) c.position.x = -60; });

    // workstation
    const bob = Math.sin(t * .9) * .1, eW = ease(S.exW), eG = ease(S.exG);
    const wsS = Math.max(.001, S.wsS);
    WS.visible = S.wsS > .01; WS.scale.setScalar(wsS);
    WS.position.set(S.wsX, 2.5 + bob + eW * .5, 0);
    WS.rotation.set(eW * .12, -.55 + Math.sin(t * .22) * .1 + eW * .35, 0);
    cover.position.y = eW * 1.7; front.position.z = WD / 2 - .04 + eW * 1.25; back.position.z = -WD / 2 + .04 - eW * 1.0;
    base.position.y = -eW * .55; wsCore.position.y = eW * .2;
    wsShadow.position.set(S.wsX, H(0, 0) + .02, 0); wsShadow.material.opacity = (.9 - bob) * S.wsS;

    // graphics card: upright product view; when opened it lies flat and splits into layers
    GP.visible = S.gpS > .01; GP.scale.setScalar(Math.max(.001, S.gpS));
    GP.position.set(S.gpX, 2.55 + Math.sin(t * .9 + 1.4) * .1 + eG * .3, .2);
    GP.rotation.set(-eG * 1.25, .35 - eG * .1 + Math.sin(t * .22 + 1) * .08, 0);
    gShroud.position.z = eG * 1.0; gFans.position.z = .02 + eG * 1.7;
    const gp = GP.userData.parts; gp.finsGroup.position.z = -.02 + eG * .35; gp.pipes.position.z = -.22 + eG * .1; gp.board.position.z = -.32 - eG * .25; gp.bp.position.z = -.42 - eG * .85;
    GP.userData.bracket.visible = eG < .3;
    fanRotors.forEach(f => f.rotation.z -= dt * (4 + 10 * (1 - eG)));
    gpShadow.position.set(S.gpX, H(0, 0) + .02, .2); gpShadow.material.opacity = .8 * S.gpS;

    // data pulses: speed follows each machine's real memory bandwidth (273 vs 1,792 GB/s)
    const lv = S.lanes; laneMat.opacity = lv * .35; pulseMat.opacity = lv;
    if (lv > .01) { stepLanes(WS.userData.lanes, t, .55); stepLanes(GP.userData.lanes, t, 3.6); }
    glowLight.intensity = lv * 1.2; glowLight.position.set(S.exG > S.exW ? S.gpX : S.wsX, 3.4, 1);

    // balloons
    balloons.forEach((o, i) => {
      const a = S.bal, s = o.r * S.quant;
      o.b.visible = o.lab.visible = a > .01;
      o.b.position.set(o.home.x + Math.sin(t * .3 + o.ph) * .3, o.home.y + Math.sin(t * .6 + o.ph) * .25 + (1 - a) * 14, o.home.z);
      o.b.scale.setScalar(s);
      o.b.rotation.y = t * .1 + o.ph;
      o.lab.position.set(o.b.position.x, o.b.position.y - 1.75 * s - .6, o.b.position.z);
      o.lab.material.opacity = Math.max(0, a * 2 - 1);
    });
    // featured balloon above the box during the weather chapters
    feat.visible = S.feat > .01; tether.visible = S.feat > .6;
    if (feat.visible) {
      const fs = S.featSize, sway = Math.sin(t * (1 + S.rain * 2)) * (.15 + S.rain * .5);
      feat.scale.setScalar(fs); feat.position.set(S.wsX + 1.6 + sway, 4.4 + fs * 1.5 + (1 - S.feat) * 10, -1.2);
      feat.rotation.z = sway * .15;
      feat.userData.env.material.color.setScalar(1 - S.rain * .35);
      const a = tetherGeo.attributes.position.array; a[0] = feat.position.x; a[1] = feat.position.y - 1.55 * fs; a[2] = feat.position.z; a[3] = S.wsX + .9; a[4] = 2.9; a[5] = -.6; tetherGeo.attributes.position.needsUpdate = true;
    }

    // rain + lightning
    rainMat.opacity = S.rain * .55;
    if (S.rain > .02) { const a = rainGeo.attributes.position.array, fall = dt * 22; for (let i = 0; i < a.length; i += 6) { a[i + 1] -= fall; a[i + 4] -= fall; if (a[i + 4] < -2) { a[i + 1] += 22; a[i + 4] += 22; } } rainGeo.attributes.position.needsUpdate = true; }
    if (S.rain > .8 && !reduce && Math.random() < dt * .35) flashT = .35;
    flashT = Math.max(0, flashT - dt); flash.intensity = flashT > 0 ? (Math.sin(flashT * 60) > 0 ? 1.6 : .2) * S.rain : 0;

    tokens.forEach(m => { const u = m.userData; u.y -= u.v * dt; if (u.y < 1) u.y = 12 + Math.random() * 2; m.position.set(u.x, u.y, u.z); m.material.opacity = S.tok * Math.min(1, (u.y - 1) / 2) * .95; m.visible = S.tok > .01; });

    const intro = S.intro;
    camera.position.set(S.cam.x, S.cam.y + intro * 26, S.cam.z + intro * 10);
    lookV.copy(S.look); lookV.y += intro * 8; camera.lookAt(lookV);
    camera.setViewOffset(W0, H0, -S.shiftX * W0, S.shiftY * H0, W0, H0);
    renderer.render(scene, camera);

    if (TC.world.onLabels) {
      const out = {}, put = (k, o) => { o.getWorldPosition(proj); proj.project(camera); out[k] = { x: (proj.x * .5 + .5) * innerWidth, y: (-proj.y * .5 + .5) * innerHeight, z: proj.z }; };
      put('w-mem', wsAnch.mem); put('w-chip', wsAnch.chip); put('w-lanes', wsAnch.lanesPt); put('w-ssd', wsAnch.ssd); put('w-cx', wsAnch.cx);
      put('g-vram', gpAnch.vram); put('g-die', gpAnch.die); put('g-fins', gpAnch.fins); put('g-fans', gpAnch.fans);
      TC.world.onLabels(out, S.exW, S.exG);
    }
  }

  TC.world = { S, ready: true, onLabels: null };
  requestAnimationFrame(frame);
})();
