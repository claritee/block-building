// Every kind of block: its size on the stud grid and its 3D shape.
// w = studs wide, d = studs deep, h = height in half-bricks, c = its usual colour.
const U = 0.6;                       // height of one half-brick, in studs
THREE.ColorManagement.legacyMode = false;

const PAINTS = [['Coral','#e48d6b'],['Blue','#8ab4d4'],['Green','#93c281'],['Yellow','#f9d06c'],['Cream','#fbeed6'],['Purple','#c0a3d3']];
const CREAM = '#fbeed6', BROWN = '#a9805e', INK = '#6d4c38';

const Shapes = (() => {
  const GAP = .03, LINE = .026;
  const tint = (g, hex) => {
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  };
  // The drawn outline: a thin rod along every hard edge of a shape.
  function outlineOf(g, angle) {
    const p = new THREE.EdgesGeometry(g, angle).attributes.position, out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < p.count; i += 2) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); const len = a.distanceTo(b); if (len < .001) continue;
      const rod = new THREE.CylinderGeometry(LINE, LINE, len + LINE, 4, 1, true);
      rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize())).translate((a.x+b.x)/2, (a.y+b.y)/2, (a.z+b.z)/2);
      out.push(rod);
    }
    return out;
  }
  // parts: [geometry, fill, line, edge angle]. Body parts use white, so the paint colour shows through.
  function build(parts) {
    const all = [];
    for (const [g, fill = '#ffffff', line = '#a87f78', angle = 40] of parts) { all.push(tint(g, fill)); if (line) all.push(...outlineOf(g, angle).map(r => tint(r, line))); }
    const flat = all.map(g => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const a = new Float32Array(flat.reduce((n, p) => n + p.attributes[name].array.length, 0)); let o = 0;
      for (const p of flat) { a.set(p.attributes[name].array, o); o += p.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(a, 3));
    }
    return out;
  }
  const push = (shape, D) => new THREE.ExtrudeGeometry(shape, {depth: D - GAP, bevelEnabled: false, curveSegments: 12}).translate(0, 0, -(D - GAP)/2);
  const line2 = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
  const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w - GAP, h, d - GAP).translate(x, y + h/2, z);
  const cyl = (r, h, x, y, z, r2 = r, seg = 18) => new THREE.CylinderGeometry(r2, r, h, seg).translate(x, y + h/2, z);
  const disc = (r, t, x, y, z) => new THREE.CylinderGeometry(r, r, t, 20).rotateX(Math.PI/2).translate(x, y, z);
  const ball = (r, x, y, z, sy = 1) => new THREE.SphereGeometry(r, 16, 12).scale(1, sy, 1).translate(x, y, z);
  const studs = (w, d, y, keep = () => true) => {
    const out = [];
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (keep(i, j)) out.push([cyl(.29, .2, i - w/2 + .5, y, j - d/2 + .5, .28, 14)]);
    return out;
  };
  const brick = (w, d, h) => ({w, d, h, make: () => [[[box(w, h*U, d)], ...studs(w, d, h*U)], []]});
  const e = GAP/2;

  const list = {
    four:  {name: 'Square block', c: 0, ...brick(2, 2, 2)},
    long:  {name: 'Long block', c: 1, ...brick(4, 2, 2)},
    two:   {name: 'Small block', c: 3, ...brick(2, 1, 2)},
    flat:  {name: 'Flat block', c: 2, ...brick(4, 4, 1)},
    curve: {name: 'Curved block', c: 3, w: 3, d: 2, h: 2, make: () => {
      const s = new THREE.Shape(); s.moveTo(-1.5+e, 0); s.lineTo(1.5-e, 0); s.lineTo(1.5-e, .2); s.quadraticCurveTo(1.4, 1.2, .4, 1.2); s.lineTo(-1.5+e, 1.2); s.closePath();
      return [[[push(s, 2)], ...studs(3, 2, 1.2, i => i < 2)], []];
    }},
    roof:  {name: 'Roof', c: 1, w: 2, d: 2, h: 2, make: () =>
      [[[push(line2([[-1+e,0],[1-e,0],[1-e,.25],[0,1.2],[-1+e,1.2]]), 2).rotateY(-Math.PI/2)], ...studs(2, 2, 1.2, (i, j) => !j)], []]},
    arch:  {name: 'Arch', c: 3, w: 4, d: 2, h: 2, make: () => {
      const s = new THREE.Shape(); s.moveTo(-2+e, 0); s.lineTo(-1.1, 0); s.absellipse(0, 0, 1.1, .85, Math.PI, 0, true);
      s.lineTo(2-e, 0); s.lineTo(2-e, 1.2); s.lineTo(-2+e, 1.2); s.closePath();
      return [[[push(s, 2)], ...studs(4, 2, 1.2)], []];
    }},
    window:{name: 'Window', c: 5, w: 2, d: 1, h: 4, make: () => {
      const ring = (a, b, c, d, t) => { const s = line2([[-a,b],[a,b],[a,c],[-a,c]]); s.holes.push(new THREE.Path([[-a+t,b+t],[-a+t,c-t],[a-t,c-t],[a-t,b+t]].map(p => new THREE.Vector2(...p)))); return push(s, d); };
      return [[[ring(1-e, 0, 2.4, 1, .22)], ...studs(2, 1, 2.4)],
        [[ring(.78, .22, 2.18, 1.14, .15), CREAM, BROWN], [box(.13, 1.2, 1.1, 0, .6), CREAM, BROWN], [box(1.3, .13, 1.1, 0, 1.14), CREAM, BROWN]]];
    }},
    wheels:{name: 'Wheels', c: 1, w: 4, d: 2, h: 2, make: () => {
      const deco = [];
      for (const x of [-1.2, 1.2]) for (const z of [-.86, .86]) deco.push([disc(.52, .4, x, .52, z), '#e48d6b', '#a65c42'], [disc(.2, .5, x, .52, z), CREAM, BROWN]);
      return [[[box(4, .62, 2, 0, .58)], [box(3.6, .4, 1.1, 0, .2)], ...studs(4, 2, 1.2)], deco];
    }},
    tree:  {name: 'Tree', c: 2, w: 2, d: 2, h: 5, make: () =>
      [[[box(2, .8, 2, 0, .7)], [box(1.45, .75, 1.45, 0, 1.5)], [box(.9, .75, .9, 0, 2.25)], [cyl(.27, .18, 0, 3, 0, .26, 14)],
        ...[-.83, .83].flatMap(x => [-.83, .83].map(z => [cyl(.12, .1, x, 1.5, z, .11, 10)]))], [[box(.6, .7, .6), '#b98a63', '#7c573c']]]},
    person:{name: 'Little person', c: 4, w: 2, d: 1, h: 5, make: () => {
      const torso = push(line2([[-.62,.85],[.62,.85],[.48,1.75],[-.48,1.75]]), .75), smile = new THREE.TorusGeometry(.15, .03, 6, 14, Math.PI).rotateZ(Math.PI).translate(0, 2.03, .47);
      const deco = [[box(.58, .72, .72, -.31, .13), CREAM, BROWN], [box(.58, .72, .72, .31, .13), CREAM, BROWN], [box(.58, .24, .95, -.31, 0, .06), CREAM, BROWN], [box(.58, .24, .95, .31, 0, .06), CREAM, BROWN],
        [cyl(.47, .68, 0, 1.77, 0, .47, 24), CREAM, BROWN], [smile, INK, null]];
      const arm = [];
      for (const s of [-1, 1]) {
        arm.push([new THREE.CylinderGeometry(.15, .17, .75, 12).rotateZ(s*.4).translate(s*.68, 1.3, .05), '#ffffff', null]);
        deco.push([ball(.17, s*.84, .86, .08), CREAM, null], [ball(.055, s*.17, 2.17, .45, 1.3), INK, null], [ball(.06, s*.29, 2.05, .4, .7), '#f0a58c', null]);
      }
      return [[[torso], ...arm, [new THREE.SphereGeometry(.53, 20, 10, 0, 7, 0, Math.PI/2).scale(1, .85, 1).translate(0, 2.4, 0), '#ffffff', '#a87f78', 60], [cyl(.5, .07, 0, 2.38, .26, .5, 22)], [ball(.07, 0, 2.86, 0), '#ffffff', null]], deco];
    }},
    flower:{name: 'Flower', c: 5, w: 1, d: 1, h: 2, make: () => {
      const tip = g => g.rotateX(.9).translate(0, .95, .08), petals = [];
      for (let i = 0; i < 6; i++) petals.push([tip(ball(.21, Math.cos(i*Math.PI/3)*.27, 0, Math.sin(i*Math.PI/3)*.27, .5)), '#ffffff', null]);
      return [petals, [[tip(ball(.18, 0, .07, 0, .7)), '#f9d06c', null], [cyl(.07, .9, 0, 0, 0, .07, 10), '#7fae6d', null],
        [cyl(.36, .12, 0, 0, 0), '#93c281', '#5f8a50'], [ball(.18, .2, .35, 0, .35), '#7fae6d', null], [ball(.18, -.2, .45, 0, .35), '#7fae6d', null]]];
    }}
  };
  const mats = PAINTS.map(p => new THREE.MeshLambertMaterial({color: p[1], vertexColors: true}));
  const decoMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const geo = {};
  function mesh(kind, colour) {
    const g = geo[kind] ||= list[kind].make().map(parts => parts.length ? build(parts) : null), out = new THREE.Group();
    const body = new THREE.Mesh(g[0], mats[colour]); body.name = 'body'; out.add(body);
    if (g[1]) out.add(new THREE.Mesh(g[1], decoMat));
    out.children.forEach(m => m.castShadow = m.receiveShadow = true);
    return out;
  }
  const paint = (group, colour) => group.getObjectByName('body').material = mats[colour];
  const base = N => build([[box(N + .3, .5, N + .3, 0, -.5), '#93c281', '#5f8a50']]);
  return {list, mesh, paint, base};
})();

// Footprint on the grid; r counts quarter turns.
const span = b => { const p = Shapes.list[b.t]; return b.r % 2 ? [p.d, p.w] : [p.w, p.d]; };

// Little buildings to copy, one [kind, colour, x, height, z, turn] per block. The first greets new players.
const IDEAS = [
  [['two',0,3,0,6,1],['two',0,6,0,6,1],['arch',3,3,2,6,0],['two',3,7,0,6,1],['two',1,7,2,6,1],['window',5,8,0,7,0],['two',0,8,0,6,0],['two',0,8,2,6,0],['two',0,10,0,6,1],['two',3,10,2,6,1],
   ['four',0,3,4,6,0],['long',1,5,4,6,0],['four',3,9,4,6,0],['roof',0,3,6,6,3],['long',5,5,6,6,0],['roof',5,9,6,6,1],['long',3,5,8,6,0],['four',0,6,10,6,0],['tree',2,11,0,2,0],['person',1,8,0,10,0],['flower',5,2,0,10,0],['flower',3,3,0,11,0]],
  [['wheels',1,5,0,6,0],['four',3,5,2,6,0],['curve',0,7,2,6,0],['person',5,5,4,6,0]],
  [['tree',2,1,0,3,0],['four',5,3,0,6,0],['four',5,9,0,6,0],['long',1,3,2,6,0],['long',1,7,2,6,0],['arch',3,5,4,6,0],['four',0,3,4,6,0],['four',0,9,4,6,0],['person',4,6,6,6,0],['tree',2,11,0,9,0]],
  [['four',1,3,0,3,0],['four',1,9,0,3,0],['long',4,5,0,3,0],['four',3,3,2,3,0],['four',3,9,2,3,0],['arch',4,5,2,3,0],['four',1,3,4,3,0],['four',1,9,4,3,0],['roof',5,3,6,3,0],['roof',5,9,6,3,0],['flower',0,6,4,4,0],['flower',0,7,4,4,0],['person',3,6,0,7,0]]
].map(list => list.map(([t, c, x, y, z, r]) => ({t, c, x: x - 1, y, z, r})));
