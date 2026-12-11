// All data lives on the phone (localStorage). Backup = JSON file.
const Store = (() => {
  const KEY = 'onegymman.v1';
  const DEF = () => ({
    v: 1,
    settings: { rest: 60, sets: 3, reps: 15, sound: true, vibro: true, awake: true, cardioMin: 15, cardioKind: 'bike' },
    workouts: [],       // finished
    active: null,       // workout in progress
    weights: [],        // {d: ISO date, kg}
    rot: { chest: -1, back: -1, legs: -1, abs: -1 }
  });
  let data = DEF();
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) data = Object.assign(DEF(), JSON.parse(raw)); } catch (e) { console.warn(e); }
    data.settings = Object.assign(DEF().settings, data.settings);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return data;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn(e); } }
  function exportJSON() { return JSON.stringify(data, null, 1); }
  function importJSON(text) {
    const d = JSON.parse(text);
    if (!d || !Array.isArray(d.workouts) || !d.settings) throw new Error('bad file');
    data = Object.assign(DEF(), d); save();
  }
  function reset() { data = DEF(); save(); }
  return { load, save, exportJSON, importJSON, reset, get d() { return data; } };
})();
