{
const $ = id => document.getElementById(id), SIZES = [12, 16, 24], TOP = 44, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let N = SIZES[0];                      // studs along each side of the board
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- the world ---------- */
const view = $('view'), renderer = new THREE.WebGLRenderer({canvas: view, antialias: true, alpha: true});
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 1, 600);
const lights = s => {
  const sun = new THREE.DirectionalLight('#fff1d6', .55); sun.position.set(-7, 22, 19);
  s.add(new THREE.HemisphereLight('#ffffff', '#efdcc8', .8), sun);
  return sun;
};
const sun = lights(scene);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .04; sun.shadow.radius = 4;
const board = new THREE.Group(); scene.add(board);
function layBoard(n) {
  N = n; board.children.forEach(o => { o.geometry.dispose(); o.material.dispose(); o.dispose?.(); }); board.clear();
  const s = N/12, far = Math.max(1, s*.95);
  sun.position.set(-7, 22, 19).multiplyScalar(far); sun.shadow.normalBias = .04*s;
  Object.assign(sun.shadow.camera, {left: -17*far, right: 17*far, top: 24*far, bottom: -14*far, near: 1, far: 75*far}); sun.shadow.camera.updateProjectionMatrix();
  const plate = new THREE.Mesh(Shapes.base(N), new THREE.MeshLambertMaterial({vertexColors: true})); plate.receiveShadow = plate.castShadow = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(N*5, N*5).rotateX(-Math.PI/2), new THREE.ShadowMaterial({color: '#4c7a3c', opacity: .28})); floor.position.y = -.5; floor.receiveShadow = true;
  const dots = (geo, mat) => { const d = new THREE.InstancedMesh(geo, mat, N*N), m4 = new THREE.Matrix4(); for (let i = 0; i < N*N; i++) d.setMatrixAt(i, m4.makeTranslation(i%N - N/2 + .5, 0, Math.floor(i/N) - N/2 + .5)); d.receiveShadow = true; return d; };
  board.add(plate, floor, dots(new THREE.CylinderGeometry(.27, .28, .18, 14).translate(0, .09, 0), new THREE.MeshLambertMaterial({color: '#a3cf90'})),
    dots(new THREE.TorusGeometry(.275, .02, 4, 14).rotateX(Math.PI/2).translate(0, .18, 0), new THREE.MeshLambertMaterial({color: '#6b9a5b'})),
    dots(new THREE.TorusGeometry(.285, .02, 4, 14).rotateX(Math.PI/2).translate(0, .01, 0), new THREE.MeshLambertMaterial({color: '#6b9a5b'})));
  $('b-near').hidden = N === SIZES[0];
  SIZES.forEach((k, i) => $('sizes').children[i]?.setAttribute('aria-checked', k === N));
}

/* ---------- pictures of blocks (tray buttons and shelf) ---------- */
const snapR = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true});
snapR.outputEncoding = THREE.sRGBEncoding;
const snapCam = new THREE.PerspectiveCamera(24, 1, .1, 300), snapScene = new THREE.Scene(); lights(snapScene);
function picture(list, canvas, yaw = .55) {
  const g = new THREE.Group(); list.forEach(b => g.add(place(Shapes.mesh(b.t, b.c), b)));
  snapScene.add(g);
  const s = new THREE.Box3().setFromObject(g).getBoundingSphere(new THREE.Sphere()), w = canvas.width, h = canvas.height;
  snapR.setSize(w, h, false); snapCam.aspect = w/h; snapCam.updateProjectionMatrix();
  const dist = s.radius*.93/Math.sin(Math.PI/180*12*Math.min(1, w/h));
  snapCam.position.set(Math.sin(yaw)*.86, .52, Math.cos(yaw)*.86).multiplyScalar(dist).add(s.center); snapCam.lookAt(s.center);
  snapR.render(snapScene, snapCam); snapScene.remove(g);
  const x = canvas.getContext('2d'); x.clearRect(0, 0, w, h); x.drawImage(snapR.domElement, 0, 0, w, h);
}

/* ---------- the building ---------- */
let id, blocks = [], touched = false, past = [], colour = -1;   // -1: every tray block keeps its own colour
const meshes = new Map(), falling = new Set(), spinning = new Set();
let sel = null;                         // the block wearing the Turn and Remove buttons
const shadowCasters = new THREE.Group(); scene.add(shadowCasters);
function place(m, b, lift = 0) {
  const [w, d] = span(b);
  m.position.set(b.x + w/2 - N/2, b.y*U + lift, b.z + d/2 - N/2); m.rotation.y = b.r*Math.PI/2; return m;
}
const meshOf = b => { let m = meshes.get(b); if (!m) { m = Shapes.mesh(b.t, b.c); meshes.set(b, m); shadowCasters.add(m); place(m, b); } return m; };
const topOf = b => b.y + Shapes.list[b.t].h;
const over = (a, b) => { const [aw, ad] = span(a), [bw, bd] = span(b); return a.x < b.x + bw && b.x < a.x + aw && a.z < b.z + bd && b.z < a.z + ad; };
const restOn = (b, list) => list.reduce((y, o) => over(b, o) ? Math.max(y, topOf(o)) : y, 0);
const copy = () => Object.assign(blocks.map(b => ({...b})), {n: N});   // a list remembers its board size
function show(list) {
  if ((list.n || SIZES[0]) !== N) { layBoard(list.n || SIZES[0]); wide(); }
  for (const m of meshes.values()) shadowCasters.remove(m);
  meshes.clear(); falling.clear(); spinning.clear(); select(null); blocks = list.map(b => ({...b})); blocks.forEach(meshOf); fit(); wake(true); $('b-undo').disabled = !past.length;
}
function riders(b) {                    // a block and everything standing on it
  const got = [b];
  for (let i = 0; i < got.length; i++) for (const o of blocks) if (!got.includes(o) && o.y === topOf(got[i]) && over(o, got[i])) got.push(o);
  return got;
}
let saveTimer;
function changed(before) {
  past.push(before); if (past.length > 60) past.shift();
  touched = true; $('b-undo').disabled = false; fit(); wake(true);
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 500);
}
function saveNow() {
  clearTimeout(saveTimer); saveTimer = 0;
  if (!touched) return true;
  if (!blocks.length && !Store.get(id)) return true;
  return Store.save(id, blocks, N);
}
addEventListener('pagehide', () => saveTimer && saveNow());
document.addEventListener('visibilitychange', () => document.hidden && saveTimer && saveNow());

/* ---------- camera ---------- */
const LENS = Math.tan(Math.PI/180*17);
const wide = () => Object.assign(aim, {zoom: 1, tx: 0, tz: 0});
const look = {yaw: .32, pitch: .4, dist: 40, y: 1, zoom: 1, tx: 0, tz: 0}, aim = {...look};
function fit() {
  const top = Math.max(4, ...blocks.map(topOf))*U + 1.2, c = cam.clone(); aim.y = top*.42;
  let lo = 12, hi = 420;
  for (let i = 0; i < 18; i++) {
    aim.dist = (lo + hi)/2; aimCam(c, {...aim, tx: 0, tz: 0}, 1); let ok = true;
    for (let k = 0; k < 24 && ok; k++) { const a = k*Math.PI/6, p = V(Math.sin(a)*N*.725, k < 12 ? 0 : top, Math.cos(a)*N*.725);
      if (k >= 12) p.multiply(V(.6, 1, .6)); p.project(c); ok = Math.abs(p.x) < .96 && p.y > -.97 && p.y < .74; }
    ok ? hi = aim.dist : lo = aim.dist;
  }
  aim.dist = hi;
}
function aimCam(c, o, zoom = o.zoom) {
  const d = o.dist*zoom, f = Math.cos(o.pitch)*d;
  c.position.set(o.tx + Math.sin(o.yaw)*f, o.y + Math.sin(o.pitch)*d, o.tz + Math.cos(o.yaw)*f); c.lookAt(o.tx, o.y, o.tz); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
}
const closest = () => Math.min(.45, 5.4/N);
function zoomTo(z) { aim.zoom = clamp(z, closest(), 1.35); if (aim.zoom >= .98) aim.tx = aim.tz = 0; }
function pan(dx, dy) {                  // slide the view by this many screen pixels
  if (aim.zoom >= .98) return;
  const u = 2*LENS*look.dist*look.zoom/$('stage').clientHeight, a = dx*u, b = dy*u/Math.sin(look.pitch), s = Math.sin(look.yaw), c = Math.cos(look.yaw);
  aim.tx = clamp(aim.tx - a*c - b*s, -N/2, N/2); aim.tz = clamp(aim.tz + a*s - b*c, -N/2, N/2);
}
function backdrop() {                   // the painted meadow meets the sky just behind the plate
  const p = V(look.tx - Math.sin(look.yaw)*N*1.08, 0, look.tz - Math.cos(look.yaw)*N*1.08).project(cam), h = $('stage').clientHeight;
  $('grass').style.transform = `translateY(${clamp((1 - p.y)/2*h, h*.12, h*.8)}px)`;
  $('clouds').style.transform = `translateX(${Math.sin(look.yaw)*-60}px)`;
}
function size() {
  const w = $('stage').clientWidth, h = $('stage').clientHeight; if (!w || !h) return;
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(w, h, false);
  cam.aspect = w/h; cam.updateProjectionMatrix(); fit(); Object.assign(look, {dist: aim.dist, y: aim.y}); wake();
}

/* ---------- drawing only when something moves ---------- */
let raf = 0, last = 0;
const puffs = new Set();
function wake(shadows) { if (shadows) renderer.shadowMap.needsUpdate = true; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(now) {
  raf = 0; const dt = clamp((now - last)/1000, 0, .04); last = now; let busy = false;
  const k = calm ? 1 : 1 - Math.exp(-dt*9);
  for (const p of ['yaw', 'pitch', 'dist', 'y', 'zoom', 'tx', 'tz']) { const gap = aim[p] - look[p]; if (Math.abs(gap) > .002) { look[p] += gap*k; busy = true; } else look[p] = aim[p]; }
  aimCam(cam, look); backdrop();
  if (drag?.held && !drag.away && aim.zoom < .98) {   // carrying a block to the edge slides the view along
    const w = view.clientWidth, h = view.clientHeight, v = view.getBoundingClientRect(), x = drag.px - v.left, y = drag.py - v.top, e = 56;
    const sx = x < e ? 1 : x > w - e ? -1 : 0, sy = y < e + 50 ? 1 : y > h - e ? -1 : 0;
    if (!sx && !sy) drag.inside = true;
    else if (drag.inside) { pan(sx*420*dt, sy*420*dt); hover(drag.px, drag.py); busy = true; }
  }
  if (drag?.held) {
    const q = calm ? 1 : 1 - Math.exp(-dt*24);
    for (const b of drag.group) { const m = meshOf(b), p = place(new THREE.Object3D(), b, .45).position; if (m.position.distanceTo(p) > .01) { m.position.lerp(p, q); busy = true; } }
    renderer.shadowMap.needsUpdate = true;
  }
  for (const b of falling) {
    const m = meshes.get(b); if (!m) { falling.delete(b); continue; }
    m.userData.v = (m.userData.v || 0) - 60*dt; m.position.y += m.userData.v*dt;
    if (m.position.y <= b.y*U) { if (m.userData.v < -4 && !calm) { if (!m.userData.puffed) { m.userData.puffed = 1; puff(b); } m.position.y = b.y*U; m.userData.v *= -.28; } else { place(m, b); m.userData.v = 0; falling.delete(b); } }
    busy = true; renderer.shadowMap.needsUpdate = true;
  }
  for (const p of [...puffs]) {
    p.age += dt*2.2; if (p.age >= 1) { scene.remove(p.m); puffs.delete(p); renderer.shadowMap.needsUpdate = true; continue; }
    const s = Math.sin(Math.min(1, p.age*1.3)*Math.PI*.6)*.34; p.m.scale.setScalar(s*p.k); p.m.position.addScaledVector(p.v, dt*(1 - p.age)); p.m.material.opacity = 1 - p.age**2; busy = true;
  }
  for (const b of spinning) {
    const m = meshes.get(b); if (m) m.userData.spin *= Math.exp(-dt*11);
    if (!m || Math.abs(m.userData.spin) < .01) { spinning.delete(b); if (m) m.rotation.y = b.r*Math.PI/2; } else { m.rotation.y = b.r*Math.PI/2 + m.userData.spin; busy = true; }
    renderer.shadowMap.needsUpdate = true;
  }
  pinTurn();
  renderer.render(scene, cam);
  if (busy && !raf) raf = requestAnimationFrame(tick);
}

/* ---------- the Turn and Remove buttons that float over a tapped block ---------- */
function select(b) { sel = b; $('picked').hidden = !b; if (b) wake(); }
function pinTurn() {
  if (!sel) return;
  const [w, d] = span(sel), p = V(sel.x + w/2 - N/2, Math.max(...riders(sel).map(topOf))*U + .5, sel.z + d/2 - N/2).project(cam), el = $('picked');
  const W = view.clientWidth, H = view.clientHeight, x = (p.x + 1)/2*W, y = (1 - p.y)/2*H;
  el.style.visibility = x < 0 || x > W || y < 0 || y > H ? 'hidden' : '';
  el.style.transform = `translate(${clamp(x, 80, W - 80) - 74}px,${clamp(y - 104, 92, H - 180)}px)`;
}

/* ---------- where is the finger pointing? ---------- */
const ray = new THREE.Raycaster();
function pointAt(px, py) {
  const r = view.getBoundingClientRect();
  ray.setFromCamera({x: (px - r.left)/r.width*2 - 1, y: 1 - (py - r.top)/r.height*2}, cam); return ray.ray;
}
// Nearest block along the ray. grow makes free tops taller so little hands hit them easily.
function hit(rr, list, grow = 0) {
  let best = null;
  const o = rr.origin, d = rr.direction;
  for (const b of list) {
    const [w, dd] = span(b), lo = [b.x - N/2, b.y*U, b.z - N/2], hi = [lo[0] + w, topOf(b)*U + grow, lo[2] + dd];
    let t0 = 0, t1 = 1e9;
    'xyz'.split('').forEach((a, i) => { let p = (lo[i] - o[a])/d[a], q = (hi[i] - o[a])/d[a]; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); });
    if (t0 <= t1 && t0 > 0 && (!best || t0 < best.t)) best = {b, t: t0, lo, hi};
  }
  if (best) best.p = rr.at(best.t, V());
  return best;
}
function aimSpot(px, py, rest, w, d) {  // the spot we would build on: pointing at any part of a block means "on top of it"
  const rr = pointAt(px, py), h = hit(rr, rest, .55), t = -rr.origin.y/rr.direction.y;
  if (h && (t < 0 || h.t < t)) {
    const p = h.p, mid = (v, lo, hi, s) => { const m = Math.min(s, hi - lo)/2; return clamp(v, lo + m, hi - m); };
    p.x = mid(p.x, h.lo[0], h.hi[0], w); p.z = mid(p.z, h.lo[2], h.hi[2], d);
    return p;
  }
  return t > 0 ? rr.at(t, V()) : rr.at(90, V());
}

/* ---------- landing marker ---------- */
const marks = new THREE.Group(), markG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI/2), markM = new THREE.MeshBasicMaterial({color: '#ffffff', transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2});
scene.add(marks);
function mark(group) {
  marks.clear(); if (!group) return;
  const low = Math.min(...group.map(b => b.y));
  for (const b of group) if (b.y === low) { const m = new THREE.Mesh(markG, markM), [w, d] = span(b); m.scale.set(w, 1, d); m.position.set(b.x + w/2 - N/2, b.y*U + .21, b.z + d/2 - N/2); marks.add(m); }
}

/* ---------- dragging ---------- */
let drag = null;
const fingers = new Map(); let pinch = 0, middle;
const ghost = $('ghost'), tray = $('tray');
const inTray = (x, y) => { const r = tray.getBoundingClientRect(); return x >= r.left && y >= r.top && x <= r.right && y <= r.bottom || overBin(x, y); };
const overBin = (x, y) => { const r = $('b-bin').getBoundingClientRect(); return x >= r.left - 6 && y >= r.top - 10 && x <= r.right + 6 && y <= r.bottom + 6; };
function setGhost(on, x, y) { ghost.hidden = !on; if (on) ghost.style.transform = `translate(${x - 60}px,${y - 80}px)`; }

function lift(group, rest, before, dx, dy, fromTray) {
  select(null);
  const root = group[0];
  Object.assign(drag, {held: true, group, rest, before, dx, dy, fromTray, rel: group.map(b => [b.x - root.x, b.y - root.y, b.z - root.z])});
  picture(group.map((b, i) => ({...b, x: drag.rel[i][0], y: drag.rel[i][1], z: drag.rel[i][2]})), ghost, look.yaw);
}
function hover(x, y) {
  const away = inTray(x, y); Object.assign(drag, {away, px: x, py: y});
  tray.classList.toggle('putaway', away && !drag.fromTray); $('b-bin').classList.toggle('hot', overBin(x, y)); setGhost(away, x, y);
  drag.group.forEach(b => meshOf(b).visible = !away);
  if (away) { mark(); return wake(true); }
  drag.fromTray = false;
  const {group, rel, rest} = drag, root = group[0], [w, d] = span(root), p = aimSpot(x + drag.dx, y + drag.dy, rest, w, d);
  let gx = p.x + N/2 - w/2, gz = p.z + N/2 - d/2;
  // keep the whole group on the plate
  let a = 0, b = N, c = 0, e = N;
  group.forEach((g, i) => { const [gw, gd] = span(g); a = Math.max(a, -rel[i][0]); b = Math.min(b, N - gw - rel[i][0]); c = Math.max(c, -rel[i][2]); e = Math.min(e, N - gd - rel[i][2]); });
  gx = clamp(Math.round(gx), a, b); gz = clamp(Math.round(gz), c, e);
  settle(group, rel, gx, gz, rest);
  const first = !drag.shown; drag.shown = true;
  if (first) group.forEach(g => place(meshOf(g), g, .9));
  mark(group); wake(true);
}
function settle(group, rel, gx, gz, rest) {
  group.forEach((g, i) => { g.x = gx + rel[i][0]; g.z = gz + rel[i][2]; });
  const y = Math.max(0, ...group.map((g, i) => restOn(g, rest) - rel[i][1]));
  group.forEach((g, i) => g.y = y + rel[i][1]);
}
function drop(cancel) {
  const {group, rest, before, away} = drag; drag = null; mark(); setGhost(false); tray.classList.remove('putaway'); $('b-bin').classList.remove('hot');
  if (cancel || !away && Math.max(...group.map(topOf)) > TOP) { if (!cancel) { sound('no'); toast('That is as tall as it goes!'); } return show(before); }
  if (away) {
    group.forEach(b => { shadowCasters.remove(meshes.get(b)); meshes.delete(b); }); blocks = rest;
    if (before.length !== rest.length) { sound('pop'); changed(before); } else wake(true);
    return;
  }
  blocks = [...rest, ...group]; group.forEach((b, i) => { const m = meshOf(b); m.visible = true; m.userData.puffed = i > 0; falling.add(b); });
  sound('click', group[0].y); changed(before);
}
function tapped(b) {                    // a little hop shows which block the buttons belong to
  select(b); sound('pick');
  if (!calm) { const m = place(meshOf(b), b, .3); m.userData.puffed = 1; falling.add(b); }
  wake(true);
}
function removeBlock(b) {               // take out one block; whatever stood on it drops down
  const before = copy(), above = riders(b).slice(1).sort((a, o) => a.y - o.y), settled = blocks.filter(o => o !== b && !above.includes(o));
  shadowCasters.remove(meshOf(b)); meshes.delete(b); falling.delete(b); spinning.delete(b); select(null);
  for (const o of above) { const y = restOn(o, settled); if (y < o.y) { o.y = y; falling.add(o); meshOf(o).userData.puffed = 1; } settled.push(o); }
  blocks = blocks.filter(o => o !== b); sound('pop'); puff(b); changed(before);
}
function turn(b) {                      // a quarter turn, keeping it at the same height
  select(b);
  const group = riders(b), before = copy(), rest = blocks.filter(o => !group.includes(o)), y = b.y;
  const old = group.map(g => ({...g})), [w, d] = span(b), px = b.x + w/2, pz = b.z + d/2;
  for (const [ox, oz] of [[0,0],[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
    let ok = true;
    group.forEach((g, i) => {
      const o = old[i], [ow, od] = span(o), cx = o.x + ow/2 - px, cz = o.z + od/2 - pz;
      g.r = (o.r + 1)%4; const [nw, nd] = span(g);
      const half = (w - d)%2 ? .5 : 0;                          // odd shapes turn about a stud, not a corner
      g.x = Math.round(px + half + cz - nw/2) + ox; g.z = Math.round(pz + half - cx - nd/2) + oz;
      if (g.x < 0 || g.z < 0 || g.x + nw > N || g.z + nd > N || rest.some(q => over(g, q) && q.y < topOf(g) && topOf(q) > g.y)) ok = false;
    });
    const held = y === 0 || rest.some(q => over(b, q) && topOf(q) === y);
    if (ok && held) { group.forEach(g => { const m = place(meshOf(g), g, .35); falling.add(g); if (!calm) { m.userData.spin = -Math.PI/2; spinning.add(g); } }); sound('turn'); return changed(before); }
  }
  group.forEach((g, i) => { Object.assign(g, old[i]); place(meshOf(g), g, .35); falling.add(g); });
  sound('no'); toast('No room to turn here'); wake(true);
}

view.addEventListener('pointerdown', e => {
  if (e.button) return;
  sound.on(); fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (drag?.held) return;
  view.setPointerCapture(e.pointerId);
  if (fingers.size === 2) { drag = null; const [a, b] = [...fingers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1])*aim.zoom; middle = [(a[0] + b[0])/2, (a[1] + b[1])/2]; return; }
  const slop = slopFor(e); let h = hit(pointAt(e.clientX, e.clientY), blocks);
  if (slop > 8) for (const [ox, oy] of [[0,-14],[0,14],[-14,0],[14,0]]) h ||= hit(pointAt(e.clientX + ox, e.clientY + oy), blocks);   // near enough counts for a finger
  drag = {slop, pid: e.pointerId, x: e.clientX, y: e.clientY, block: h && h.b, yaw: aim.yaw, pitch: aim.pitch};
});
const slopFor = e => e.pointerType === 'mouse' ? 8 : 18;   // fingers wobble when they tap
function move(e) {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (!drag) {
    if (fingers.size === 2 && pinch) { const [a, b] = [...fingers.values()]; const m = [(a[0] + b[0])/2, (a[1] + b[1])/2]; zoomTo(pinch/Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]))); pan(m[0] - middle[0], m[1] - middle[1]); middle = m; wake(); }
    return;
  }
  if (e.pointerId !== drag.pid) return;
  const x = e.clientX, y = e.clientY, far = Math.hypot(x - drag.x, y - drag.y);
  if (drag.paint != null) return setGhost(true, x, y + 20);
  if (drag.held) return hover(x, y);
  if (!drag.moved && far < drag.slop) return;
  drag.moved = true;
  if (drag.kind) {
    const b = {t: drag.kind, c: colour < 0 ? Shapes.list[drag.kind].c : colour, x: 0, y: 0, z: 0, r: ((Math.round(aim.yaw/(Math.PI/2))%4) + 4)%4};
    lift([b], blocks.slice(), copy(), 0, e.pointerType === 'mouse' ? 0 : -46, true); hover(x, y);
  } else if (drag.block) {
    const before = copy(), group = riders(drag.block), p = place(new THREE.Object3D(), drag.block).position.project(cam), r = view.getBoundingClientRect();
    lift(group, blocks.filter(o => !group.includes(o)), before, r.left + (p.x + 1)/2*r.width - drag.x, r.top + (1 - p.y)/2*r.height - drag.y); drag.shown = true; sound('pick'); hover(x, y);
  } else { aim.yaw = drag.yaw - (x - drag.x)*.009; aim.pitch = clamp(drag.pitch + (y - drag.y)*.005, .22, 1.2); wake(); }
}
function up(e, cancel) {
  fingers.delete(e.pointerId); if (fingers.size < 2) pinch = 0;
  if (!drag || e.pointerId !== drag.pid) return;
  if (drag.held) return drop(cancel);
  const d = drag; drag = null;
  if (d.paint != null) {
    setGhost(false); tray.classList.remove('putaway');
    if (cancel || inTray(e.clientX, e.clientY)) { if (!cancel && d.was === d.paint) pick(-1); return; }
    const h = hit(pointAt(e.clientX, e.clientY), blocks);
    if (h && h.b.c !== d.paint) { const before = copy(); h.b.c = d.paint; Shapes.paint(meshOf(h.b), d.paint); sound('paint'); changed(before); }
    pick(d.was);
  } else if (!cancel && d.kind) { quick(d.kind); d.skip = true; }
  else if (!cancel && !d.moved) d.block ? tapped(d.block) : select(null);
}
addEventListener('pointermove', move); addEventListener('pointerup', e => up(e)); addEventListener('pointercancel', e => up(e, true));
view.addEventListener('wheel', e => { e.preventDefault(); const was = aim.zoom, r = view.getBoundingClientRect(); zoomTo(was*Math.exp(e.deltaY*.001));
  if (aim.zoom < was) pan((r.left + r.width/2 - e.clientX)*(1 - aim.zoom/was), (r.top + r.height/2 - e.clientY)*(1 - aim.zoom/was)); wake(); }, {passive: false});
for (const ev of ['contextmenu', 'gesturestart', 'dragstart']) addEventListener(ev, e => e.preventDefault());

function quick(kind) {                  // tap a tray block: it hops onto the nearest free spot
  const b = {t: kind, c: colour < 0 ? Shapes.list[kind].c : colour, x: 0, y: 0, z: 0, r: ((Math.round(aim.yaw/(Math.PI/2))%4) + 4)%4}, [w, d] = span(b); let best = null;
  const fx = N/2 + aim.tx + Math.sin(aim.yaw)*2.5, fz = N/2 + aim.tz + Math.cos(aim.yaw)*2.5;
  for (let x = 0; x <= N - w; x++) for (let z = 0; z <= N - d; z++) {
    const y = restOn({...b, x, z}, blocks), s = y*40 + Math.hypot(x + w/2 - fx, z + d/2 - fz); if (!best || s < best.s) best = {s, x, y, z};
  }
  Object.assign(b, {x: best.x, y: best.y, z: best.z});
  if (topOf(b) > TOP) return sound('no');
  const before = copy(); blocks.push(b); place(meshOf(b), b, 3); falling.add(b); sound('click', b.y); changed(before);
}

/* ---------- toy tray ---------- */
function grab(el, start, key) {
  el.addEventListener('pointerdown', e => {
    if (e.button || drag) return; sound.on(); e.preventDefault(); el.focus({preventScroll: true});
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    drag = {slop: slopFor(e), pid: e.pointerId, x: e.clientX, y: e.clientY}; start(e);
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sound.on(); key(); } });
}
for (const kind in Shapes.list) {
  const b = document.createElement('button'); b.ariaLabel = Shapes.list[kind].name; b.dataset.kind = kind;
  const c = document.createElement('canvas'); c.width = c.height = 168; b.append(c); $('pieces').append(b);
  grab(b, () => drag.kind = kind, () => quick(kind));
}
PAINTS.forEach(([name, hex], i) => {
  const b = document.createElement('button'); b.ariaLabel = name; b.style.setProperty('--c', hex); b.setAttribute('role', 'radio'); $('paints').append(b);
  grab(b, () => {
    drag.was = colour; pick(i); drag.paint = i; const x = ghost.getContext('2d'); x.clearRect(0, 0, 160, 160);
    x.fillStyle = hex; x.strokeStyle = '#fff'; x.lineWidth = 8; x.beginPath(); x.moveTo(80, 18); x.bezierCurveTo(100, 50, 124, 72, 124, 98); x.arc(80, 98, 44, 0, Math.PI); x.bezierCurveTo(36, 72, 60, 50, 80, 18); x.fill(); x.stroke();
  }, () => pick(colour === i ? -1 : i));
});
function pick(i) {
  colour = i; [...$('paints').children].forEach((b, k) => b.setAttribute('aria-checked', k === i));
  for (const b of $('pieces').children) picture([{t: b.dataset.kind, c: i < 0 ? Shapes.list[b.dataset.kind].c : i, x: 0, y: 0, z: 0, r: 0}], b.firstChild);
}

/* ---------- sounds ---------- */
const sound = (() => {
  let ac, on = true; try { on = localStorage.getItem('block-meadow-sound') !== 'off'; } catch {}
  const note = (f, at, len, type = 'triangle', vol = .22, to = f) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  };
  const play = (name, y = 0) => {
    if (!on || !ac) return;
    ({click: () => { note(1500, .06, .03, 'square', .07); note([262,294,330,392,440,523,587,659,784,880][Math.min(9, y >> 1)], .07, .22); },
      pick: () => note(420, 0, .1, 'sine', .2, 760), turn: () => { note(500, 0, .08, 'sine', .2, 700); note(700, .08, .1, 'sine', .2, 900); },
      paint: () => note(300, 0, .25, 'sine', .22, 900), pop: () => note(600, 0, .16, 'sine', .25, 180), no: () => { note(220, 0, .12); note(185, .13, .18); },
      yay: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i*.11, .35)) })[name]();
  };
  play.on = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch {} };
  play.flip = () => { on = !on; try { localStorage.setItem('block-meadow-sound', on ? 'on' : 'off'); } catch {} draw(); play.on(); play('pick'); };
  const draw = () => { $('b-sound').setAttribute('aria-pressed', on); $('waves').toggleAttribute('hidden', !on); $('mute').toggleAttribute('hidden', on); }; draw();
  return play;
})();

/* ---------- little puffs when a block lands, and the photo when you save ---------- */
const puffG = new THREE.SphereGeometry(1, 12, 9);
function puff(b) {
  const [w, d] = span(b), cx = b.x + w/2 - N/2, cz = b.z + d/2 - N/2;
  for (let i = 0; i < 8; i++) {
    const a = i*Math.PI/4 + .3, m = new THREE.Mesh(puffG, new THREE.MeshBasicMaterial({color: '#fffaf0', transparent: true}));
    m.position.set(cx + Math.sin(a)*w*.55, b.y*U + .25, cz + Math.cos(a)*d*.55); m.scale.setScalar(.01); scene.add(m);
    puffs.add({m, age: 0, k: .7 + (i%3)*.3, v: V(Math.sin(a)*2.2, 1.2, Math.cos(a)*2.2)});
  }
}
function celebrate() {
  sound('yay'); const c = $('snap'), f = $('flash'); picture(blocks, c, look.yaw); if (calm) return;
  c.hidden = f.hidden = false;
  f.animate([{opacity: .9}, {opacity: 0}], 350).onfinish = () => f.hidden = true;
  const r = $('b-shelf').getBoundingClientRect(), dx = r.left + r.width/2 - innerWidth/2, dy = r.top + r.height/2 - innerHeight/2, at = 'translate(-50%,-50%) ';
  c.animate([{transform: at + 'scale(.6) rotate(-9deg)'}, {transform: at + 'scale(1) rotate(-4deg)', offset: .2, easing: 'linear'}, {transform: at + 'scale(1) rotate(-4deg)', offset: .65, easing: 'ease-in'},
    {transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.08) rotate(12deg)`}], 1500).onfinish = () => c.hidden = true;
}
let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 1800); }

/* ---------- opening, saving, starting new ---------- */
const HOUSE = IDEAS[0];
let ideaAt = 0;
function open(which) {
  if (saveTimer) saveNow();
  const b = which && Store.get(which);
  id = b ? which : Store.newId(); touched = !!b; past = []; wide(); Store.lastOpen = b ? id : 'new'; show(b ? Object.assign(b.blocks.slice(), {n: b.n}) : Object.assign([], {n: Store.size}));
}
function fresh() { open(null); $('shelf').hidden = true; sound('pop'); toast('A new plate!'); }
function drawShelf() {
  const box = $('cards'); box.textContent = '';
  const card = (cls, label) => { const d = document.createElement('div'), b = document.createElement('button'); d.className = 'card ' + cls; b.ariaLabel = label; d.append(b); box.append(d); return [d, b]; };
  const [, plus] = card('', 'New building'); plus.className = 'add'; plus.innerHTML = '<svg viewBox="0 0 32 32"><path d="M16 6v20M6 16h20" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>New'; plus.onclick = fresh;
  Store.list().forEach((s, i) => {
    const [d, b] = card(s.id === id ? 'now' : '', 'Open building ' + (i + 1)), c = document.createElement('canvas'); c.width = 416; c.height = 338; picture(s.blocks, c); b.append(c);
    b.onclick = () => { sound('pick'); open(s.id); $('shelf').hidden = true; };
    const bin = document.createElement('button'); bin.className = 'bin'; bin.ariaLabel = 'Throw away building ' + (i + 1);
    bin.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h22M12 9V5h8v4M8 9l2 18h12l2-18"/></svg>';
    bin.onclick = () => { picture(s.blocks, $('ask-pic')); $('ask').hidden = false; $('ask-no').focus(); $('ask-yes').onclick = () => { Store.remove(s.id); $('ask').hidden = true; sound('pop'); if (s.id === id) { clearTimeout(saveTimer); saveTimer = 0; open(null); } drawShelf(); }; };
    d.append(bin);
  });
}
$('ask-no').onclick = () => $('ask').hidden = true;
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('ask').hidden) $('ask').hidden = true; else $('shelf').hidden = true; } });
$('b-shelf').onclick = () => { sound.on(); if (saveTimer) saveNow(); drawShelf(); $('shelf').hidden = false; $('b-close').focus({preventScroll: true}); };
$('b-close').onclick = () => $('shelf').hidden = true;
$('b-new').onclick = () => { sound.on(); fresh(); };
$('b-sound').onclick = () => sound.flip();
$('b-save').onclick = () => {
  sound.on(); if (!blocks.length) { sound('no'); return toast('Add a block first!'); }
  touched = true; const ok = saveNow(); Store.lastOpen = id;
  if (ok) { celebrate(); toast('Saved!'); } else { sound('no'); toast('Saving is not working here'); }
};
$('b-undo').onclick = () => { if (!past.length || drag) return; sound('pop'); show(past.pop()); touched = true; $('b-undo').disabled = !past.length; clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 500); };
$('b-rot').onclick = () => { sound.on(); if (sel && !drag) turn(sel); };
$('b-del').onclick = () => { sound.on(); if (sel && !drag) removeBlock(sel); };
$('b-turn').onclick = () => { aim.yaw -= Math.PI/4; wake(); };
$('b-idea').onclick = () => {           // a picture to copy; tap the bulb again for another
  sound.on(); sound('turn'); ideaAt = ($('idea').hidden ? ideaAt : ideaAt + 1)%IDEAS.length || 0;
  picture(IDEAS[ideaAt], $('idea').firstChild); $('idea').hidden = false;
};
$('idea').onclick = () => { $('idea').hidden = true; ideaAt++; };
$('b-bin').onclick = () => {
  if (!blocks.length) return; sound.on(); sound('pop'); const before = copy(); show(Object.assign([], {n: N})); changed(before); toast('All clear!');
};

/* ---------- board size ---------- */
['Small', 'Medium', 'Large'].forEach((name, i) => {
  const b = document.createElement('button'), k = 3 + i*2, s = 14 + i*9, dots = [];
  for (let j = 0; j < k*k; j++) dots.push(`<circle cx="${20 - s/2 + s*(j%k + .5)/k}" cy="${20 - s/2 + s*(Math.floor(j/k) + .5)/k}" r="${s/k*.27}"/>`);
  b.setAttribute('role', 'radio');
  b.innerHTML = `<svg viewBox="0 0 40 40"><rect x="${19 - s/2}" y="${19 - s/2}" width="${s + 2}" height="${s + 2}" rx="2" fill="#93c281" stroke="#5f8a50"/><g fill="#c4e3b5" stroke="#5f8a50" stroke-width=".5">${dots.join('')}</g></svg>${name}`;
  b.onclick = () => { $('sizes').hidden = true; resize(SIZES[i]); };
  $('sizes').append(b);
});
function resize(n) {                    // the building stays in the middle of its new board
  if (n === N) return;
  const before = copy(), lo = k => Math.min(...blocks.map(b => b[k])), hi = (k, i) => Math.max(...blocks.map(b => b[k] + span(b)[i]));
  let dx = (n - N)/2, dz = dx;
  if (blocks.length) {
    if (hi('x', 0) - lo('x') > n || hi('z', 1) - lo('z') > n) { sound('no'); return toast('Your building needs this board!'); }
    dx = clamp(dx, -lo('x'), n - hi('x', 0)); dz = clamp(dz, -lo('z'), n - hi('z', 1));
  }
  sound('turn'); Store.size = n;
  show(Object.assign(blocks.map(b => ({...b, x: b.x + dx, z: b.z + dz})), {n})); changed(before);
}
$('b-size').onclick = () => { sound.on(); if (!drag) $('sizes').hidden = !$('sizes').hidden; };
addEventListener('pointerdown', e => { if (!e.target.closest('#sizes,#b-size')) $('sizes').hidden = true; }, true);
$('b-near').onclick = () => {           // step close to the newest block, or back to see everything
  sound.on(); sound('turn'); if (aim.zoom < .9) wide();
  else {                               // close up on the middle of the building
    zoomTo(SIZES[0]/N*.85);
    const mid = (k, i) => (Math.min(...blocks.map(b => b[k])) + Math.max(...blocks.map(b => b[k] + span(b)[i])) - N)/2;
    if (blocks.length) Object.assign(aim, {tx: mid('x', 0), tz: mid('z', 1)});
  }
  wake();
};

/* ---------- start ---------- */
let begun = false;
function start(kept) {
  if (begun) return; begun = true;
  if (innerHeight > innerWidth) look.pitch = aim.pitch = .56;
  layBoard(N); pick(-1); size();
  if (kept?.id && Array.isArray(kept.blocks)) { id = kept.id; touched = kept.touched; show(Object.assign(kept.blocks, {n: SIZES.includes(kept.n) ? kept.n : SIZES[0]})); }
  else { const lo = Store.lastOpen; open(lo && lo !== 'new' ? lo : Store.list()[0]?.id); if (!blocks.length && lo !== 'new') show(HOUSE); }
  Object.assign(look, aim); $('loading').hidden = true; new ResizeObserver(size).observe($('stage'));
  Store.watch(() => { if (!touched && !drag && !blocks.some(b => !HOUSE.some(h => h.t === b.t)) && blocks.length && Store.list()[0]) open(Store.list()[0].id); if (!$('shelf').hidden && $('ask').hidden) drawShelf(); });
  if (window.claude?.use) Store.connect();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({id, blocks: drag?.before || copy(), n: N, touched}));
hot?.ready ? hot.ready(start) : start(hot?.data);
}
