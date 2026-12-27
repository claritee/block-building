// Keeps every building. A copy lives in this browser, and (when the page is opened
// signed in) in the owner's private storage, so it is there on their other devices too.
const Store = (() => {
  const KEY = 'block-meadow-v1', OPEN = 'block-meadow-open', SIZE = 'block-meadow-size', okSize = n => [12, 16, 24].includes(+n) ? +n : 12;
  let all = {}, col = null, live = false, onchange = () => {};
  const queue = {}, busy = {};
  try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; } };

  async function push(id) {              // one write at a time per building, newest wins
    if (!live) return;
    queue[id] = true;
    if (busy[id]) return;
    busy[id] = true;
    while (queue[id]) {
      queue[id] = false;
      const b = all[id];
      try { await col.doc(id).set({blocks: JSON.stringify(b.blocks), n: b.n || 12, updated: b.updated, gone: !!b.gone}); }
      catch (e) { console.warn('Could not save online yet', e); }
    }
    busy[id] = false;
  }
  const parse = d => {
    try {
      const blocks = JSON.parse(d.blocks).filter(b => Shapes.list[b.t] && PAINTS[b.c] && [b.x, b.y, b.z, b.r].every(Number.isInteger));
      return {blocks, n: okSize(d.n), updated: +d.updated || 0, gone: !!d.gone};
    } catch { return null; }
  };
  async function connect() {
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = db && user && await user.id();
      if (!id) return;
      col = db.collection('data/users/' + id);
      col.onSnapshot(snap => {
        const there = {};
        for (const d of snap.docs) {
          const b = parse(d.data());
          if (!b) continue;
          there[d.id] = b.updated;
          if (!all[d.id] || all[d.id].updated < b.updated) all[d.id] = b;
        }
        keep();
        if (!live && !snap.metadata?.fromCache) {
          live = true;
          for (const k in all) if (!(there[k] >= all[k].updated)) push(k);
        }
        onchange();
      }, e => console.warn('Online saving is off', e));
    } catch (e) { console.warn('Online saving is off', e); }
  }
  return {
    connect, watch: f => onchange = f,
    list: () => Object.entries(all).filter(([, b]) => !b.gone && b.blocks.length).map(([id, b]) => ({id, ...b})).sort((a, b) => b.updated - a.updated),
    get: id => all[id] && !all[id].gone ? all[id] : null,
    save(id, blocks, n) { all[id] = {blocks: blocks.map(b => ({...b})), n, updated: Date.now()}; const ok = keep(); push(id); return ok || live; },
    remove(id) { all[id] = {blocks: [], updated: Date.now(), gone: true}; keep(); push(id); },
    get lastOpen() { try { return localStorage.getItem(OPEN); } catch { return null; } },
    set lastOpen(id) { try { localStorage.setItem(OPEN, id); } catch {} },
    get size() { try { return okSize(localStorage.getItem(SIZE)); } catch { return 12; } },
    set size(n) { try { localStorage.setItem(SIZE, n); } catch {} },
    newId: () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  };
})();
