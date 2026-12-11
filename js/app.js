const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const D = () => Store.d;
const S = { tab: 'today', pick: null, histMode: 'w', rest: null, restDone: 0, lock: null, confirm: null };
const DAY_MS = 864e5;

/* ---------- formatting ---------- */
function hms(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
const mins = ms => Math.round(ms / 60000) + ' мин';
function ago(ts) {
  if (!ts) return 'ещё не было';
  const d = Math.floor((startOfDay(Date.now()) - startOfDay(ts)) / DAY_MS);
  return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : d < 5 ? `${d} дня назад` : `${d} дн. назад`;
}
function startOfDay(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const dateStr = ts => { const d = new Date(ts); return `${WD[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`; };
const num = v => (Math.round(v * 100) / 100).toString().replace('.', ',');
const unit = e => e.type === 'time' ? 'с' : '';

/* ---------- planning ---------- */
function lastDayDate(day) { const w = D().workouts.find(w => w.day === day); return w ? w.start : 0; }
function lastAbsDate() { const w = D().workouts.find(w => w.ex.some(x => EXMAP[x.id] && EXMAP[x.id].g === 'abs')); return w ? w.start : 0; }
function recommend() { return Object.keys(DAYS).sort((a, b) => lastDayDate(a) - lastDayDate(b))[0]; }
function plan(day) {
  const vi = (D().rot[day] + 1) % 3, v = 'ABC'[vi];
  const ids = DAYS[day].v[v].slice();
  const absNeeded = Date.now() - lastAbsDate() > 1.5 * DAY_MS;
  const ai = (D().rot.abs + 1) % ABS_ROT.length;
  if (absNeeded) ids.push(...ABS_ROT[ai]);
  return { day, v, vi, ids, abs: absNeeded ? ai : -1 };
}

/* ---------- progression ---------- */
function lastPerf(id) {
  for (const w of D().workouts) {
    const x = w.ex.find(x => x.id === id);
    if (x && x.sets.some(s => s.done)) return { sets: x.sets.filter(s => s.done), when: w.start };
  }
  return null;
}
function targetOf(e) { return e.target || D().settings.reps; }
function suggest(id) {
  const e = EXMAP[id], lp = lastPerf(id), t = targetOf(e);
  if (!lp) return { w: e.type === 'kg' ? 0 : null, line: '' };
  const reps = lp.sets.map(s => s.r), w = Math.max(...lp.sets.map(s => s.w || 0));
  const allHit = reps.length >= D().settings.sets && reps.every(r => r >= t);
  const weak = reps[0] < t - 4;
  let nw = w, tip;
  if (e.type === 'kg') {
    if (allHit) { nw = w + e.step; tip = `всё сделал → <b>${num(nw)} кг</b>`; }
    else if (weak && w > e.step) { nw = w - e.step; tip = `тяжело было → <b>${num(nw)} кг</b>`; }
    else tip = `оставь <b>${num(w)} кг</b>`;
  } else tip = allHit ? 'всё сделал → <b>+1–2 повтора</b>' : 'добей до плана';
  const prev = e.type === 'kg' ? `${num(w)} кг × ${reps.join('·')}` : reps.join('·') + unit(e);
  return { w: nw, line: `${ago(lp.when)}: ${prev} → ${tip}` };
}
function newEx(id) {
  const e = EXMAP[id], sg = suggest(id), t = targetOf(e);
  return { id, sets: Array.from({ length: D().settings.sets }, () => ({ w: e.type === 'kg' ? sg.w : 0, r: t, t, done: false })) };
}

/* ---------- stages ---------- */
function curStage(a = D().active) { const s = a && a.stages[a.stages.length - 1]; return s && !s.end ? s : null; }
function stageTime(a, type) { return a.stages.filter(s => s.type === type).reduce((n, s) => n + ((s.end || Date.now()) - s.start), 0); }
function switchStage(type) {
  const a = D().active, cur = curStage(a), now = Date.now();
  if (cur) cur.end = now;
  if (!cur || cur.type !== type) {
    const lastCardio = [...a.stages].reverse().find(s => s.type === 'cardio');
    a.stages.push({ type, kind: type === 'cardio' ? (lastCardio ? lastCardio.kind : 'treadmill') : null, start: now });
  }
  Store.save(); render();
}

/* ---------- workout ---------- */
function startWorkout(day) {
  const p = plan(day);
  D().active = { id: Date.now().toString(36), day, v: p.v, vi: p.vi, absI: p.abs, start: 0, stages: [], ex: [], phase: 'cardio', plan: p.ids, sel: [] };
  Store.save(); keepAwake(); render(); window.scrollTo(0, 0);
}
const phase = a => a.phase || 'go';
const elapsed = a => a.start ? Date.now() - a.start : 0;
function startCardio() {
  const a = D().active, st = D().settings, now = Date.now();
  if (!a.start) a.start = now;
  a.stages.push({ type: 'cardio', kind: st.cardioKind, start: now, plan: st.cardioMin * 60000 });
  S.cardioBell = 0; Store.save(); render();
}
function endCardio() { const c = curStage(); if (c) c.end = Date.now(); Store.save(); render(); }
function toPick() {
  const a = D().active, c = curStage(a);
  if (c) c.end = Date.now();
  a.phase = 'pick'; S.cardioBell = 0; Store.save(); render(); window.scrollTo(0, 0);
}
function pickGroups(a) { return [...DAYS[a.day].groups, 'abs']; }
function approvePick() {
  const a = D().active;
  if (!a.sel.length) return;
  if (!a.start) a.start = Date.now();
  a.ex = a.sel.map(newEx); a.phase = 'go';
  Store.save(); switchStage('strength'); window.scrollTo(0, 0);
}
function finishWorkout() {
  const a = D().active, now = Date.now(), cur = curStage(a);
  if (cur) cur.end = now;
  if (!a.start) a.start = now;
  a.end = now; delete a.phase; delete a.plan; delete a.sel;
  a.ex = a.ex.map(x => ({ id: x.id, sets: x.sets.filter(s => s.done) })).filter(x => x.sets.length);
  D().workouts.unshift(a);
  D().rot[a.day] = a.vi;
  if (a.absI >= 0 && a.ex.some(x => EXMAP[x.id].g === 'abs')) D().rot.abs = a.absI;
  D().active = null; stopRest(); Store.save(); releaseAwake(); closeSheet(); S.tab = 'today'; render(); window.scrollTo(0, 0);
}
function discardWorkout() { D().active = null; stopRest(); Store.save(); releaseAwake(); closeSheet(); render(); }

/* ---------- rest timer ---------- */
let AC = null;
function beep(times) {
  if (!D().settings.sound) return;
  const seq = times || [0, 0.25, 0.5];
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    seq.forEach(t => {
      const o = AC.createOscillator(), g = AC.createGain();
      o.frequency.value = t === seq[seq.length - 1] ? 1320 : 880; o.connect(g); g.connect(AC.destination);
      g.gain.setValueAtTime(0.25, AC.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + t + 0.18);
      o.start(AC.currentTime + t); o.stop(AC.currentTime + t + 0.2);
    });
  } catch (e) { }
}
document.addEventListener('pointerdown', () => { if (!AC && D().settings.sound) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } }, { once: true });
function startRest() { const sec = D().settings.rest; S.rest = { end: Date.now() + sec * 1000, total: sec * 1000 }; S.restDone = 0; drawRest(); }
function stopRest() { S.rest = null; S.restDone = 0; drawRest(); }
function drawRest() {
  const el = $('#rest');
  if (S.restDone && Date.now() - S.restDone < 4000) { el.className = 'rest go'; el.innerHTML = '<div class="rt">Подход! 💪</div>'; return; }
  if (!S.rest) { el.className = 'rest'; el.innerHTML = ''; return; }
  const left = S.rest.end - Date.now();
  if (left <= 0) {
    S.rest = null; S.restDone = Date.now(); beep();
    if (D().settings.vibro && navigator.vibrate) navigator.vibrate([300, 150, 300]);
    return drawRest();
  }
  const pct = 100 - left / S.rest.total * 100;
  el.className = 'rest on';
  el.innerHTML = `<div class="rbar" style="width:${pct}%"></div><div class="rt">Отдых <b>${hms(left)}</b></div>
    <button data-act="rest+">+15</button><button data-act="rest0">✕</button>`;
}

/* ---------- screen awake ---------- */
async function keepAwake() {
  if (!D().active || !D().settings.awake || !('wakeLock' in navigator)) return;
  try { S.lock = await navigator.wakeLock.request('screen'); } catch (e) { }
}
function releaseAwake() { if (S.lock) { S.lock.release().catch(() => {}); S.lock = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); tick(); } });

/* ---------- views ---------- */
function render() {
  const a = D().active;
  document.body.classList.toggle('training', !!a);
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  $('#view').innerHTML = a ? ({ cardio: vCardio, pick: vPick, go: vWorkout }[phase(a)])(a) : ({ today: vToday, hist: vHist, weight: vWeight, set: vSettings }[S.tab])();
  if (!a && S.tab === 'weight') drawWeightChart();
  tick();
}

function vToday() {
  const rec = recommend(), day = S.pick || rec, p = plan(day);
  const others = Object.keys(DAYS).filter(d => d !== day);
  const lw = D().weights[0];
  const needW = !lw || Date.now() - lw.d > 7 * DAY_MS;
  return `<h1 class="ttl">Сегодня</h1>
  <section class="card hero">
    <div class="tag">${day === rec ? 'Лучше всего сегодня' : 'Выбрано'} · вариант ${p.v}</div>
    <h2>${DAYS[day].name}</h2>
    <ol class="plan">${p.ids.map(id => `<li data-act="info" data-id="${id}"><span>${esc(EXMAP[id].name)}</span><i>${GROUPS[EXMAP[id].g]}</i></li>`).join('')}</ol>
    <button class="big" data-act="start" data-day="${day}">Начать тренировку</button>
    <div class="alt">${others.map(d => `<button class="chip" data-act="pick" data-day="${d}">${DAYS[d].name}</button>`).join('')}</div>
  </section>
  <section class="card">
    <h3>Отдых мышц</h3>
    ${Object.keys(DAYS).map(d => `<div class="row"><span>${DAYS[d].name}</span><b class="${lastDayDate(d) ? '' : 'mut'}">${ago(lastDayDate(d))}</b></div>`).join('')}
    <div class="row"><span>Пресс</span><b class="${lastAbsDate() ? '' : 'mut'}">${ago(lastAbsDate())}</b></div>
  </section>
  ${needW ? `<section class="card warn" data-act="tab" data-tab="weight"><span>⚖️ Пора взвеситься</span><b>→</b></section>` : ''}`;
}

function vWorkout(a) {
  const cur = curStage(a);
  const st = Object.entries(STAGES).map(([k, n]) => `<button class="stg ${cur && cur.type === k ? 'on' : ''}" data-act="stage" data-st="${k}">
      <span>${n}</span><b data-st-t="${k}">${hms(stageTime(a, k))}</b></button>`).join('');
  const kinds = cur && cur.type === 'cardio'
    ? `<div class="kinds">${Object.entries(CARDIO).map(([k, n]) => `<button class="chip ${cur.kind === k ? 'on' : ''}" data-act="kind" data-k="${k}">${n}</button>`).join('')}</div>` : '';
  return `<div class="wtop">
    <div class="wh"><div><div class="tag">${DAYS[a.day].name} · ${a.v}</div><div class="total" data-total>${hms(elapsed(a))}</div></div>
      <button class="fin" data-act="finish">Финиш</button></div>
    <div class="stages">${st}</div>${kinds}
  </div>
  <div class="exs">${a.ex.map((x, i) => vExCard(x, i)).join('')}</div>
  <button class="ghost wide" data-act="add">+ Упражнение</button>`;
}

function wHead(a, step) {
  return `<div class="wtop"><div class="wh"><div><div class="tag">${DAYS[a.day].name} · ${step}</div><div class="total" data-total>${hms(elapsed(a))}</div></div>
    <button class="fin" data-act="finish">Финиш</button></div></div>`;
}
function vCardio(a) {
  const st = D().settings, c = curStage(a);
  if (c && c.type === 'cardio') {
    const left = c.plan - (Date.now() - c.start), pct = Math.min(100, (Date.now() - c.start) / c.plan * 100);
    return wHead(a, 'кардио') + `<section class="card cardio">
      <div class="tag">${CARDIO[c.kind]}</div>
      <div class="cd ${left <= 0 ? 'over' : ''}" data-cd>${left > 0 ? hms(left) : 'Готово! 🔔'}</div>
      <div class="pbar"><i data-cdbar style="width:${pct}%"></i></div>
      <div class="row"><span>Прошло</span><b data-cdel>${hms(Date.now() - c.start)}</b></div>
      <div class="two"><button class="ghost" data-act="c+5">+5 мин</button><button class="ghost" data-act="cend">Стоп</button></div>
      <button class="big" data-act="topick">К силовым →</button></section>`;
  }
  const done = a.stages.filter(s => s.type === 'cardio');
  return wHead(a, 'кардио') + `<section class="card">
    ${done.length ? `<div class="row"><span>Кардио сделано</span><b>${mins(stageTime(a, 'cardio'))}</b></div>` : ''}
    <h3>Тренажёр</h3>
    <div class="kinds wrap">${Object.entries(CARDIO).map(([k, n]) => `<button class="chip ${st.cardioKind === k ? 'on' : ''}" data-act="ckind" data-k="${k}">${n}</button>`).join('')}</div>
    <h3>Время</h3>
    <div class="stp cmin"><button data-act="cmin-">−</button><b>${st.cardioMin} мин</b><button data-act="cmin+">+</button></div>
    <button class="big" data-act="cstart">${done.length ? 'Ещё кардио' : 'Старт кардио'}</button>
    <button class="ghost wide" data-act="topick">${done.length ? 'К силовым →' : 'Без кардио → к силовым'}</button></section>`;
}
function vPick(a) {
  const plan = new Set(a.plan || []);
  const groups = pickGroups(a).map(g => `<section class="card"><h3>${GROUPS[g]}</h3>${EX.filter(e => e.g === g).map(e => {
    const n = a.sel.indexOf(e.id);
    return `<div class="row pk ${n >= 0 ? 'on' : ''}"><div class="pkn" data-act="info" data-id="${e.id}"><span>${esc(e.name)}</span><small class="mut">${esc(e.eq)}${plan.has(e.id) ? ' · <b class="pl">план</b>' : ''}</small></div>
      <button class="ic" data-act="info" data-id="${e.id}">ⓘ</button><button class="plus" data-act="sel" data-id="${e.id}">${n >= 0 ? n + 1 : '+'}</button></div>`;
  }).join('')}</section>`).join('');
  return wHead(a, 'выбор упражнений') + `<div class="pkbar"><button class="chip" data-act="selplan">Взять план (${plan.size})</button>${a.sel.length ? '<button class="chip" data-act="selclr">Сбросить</button>' : ''}</div>`
    + groups + `<div class="pkgo"><button class="big" data-act="approve" ${a.sel.length ? '' : 'disabled'}>${a.sel.length ? `Утвердить (${a.sel.length})` : 'Выбери упражнения'}</button></div>`;
}

function vExCard(x, i) {
  const e = EXMAP[x.id], sg = suggest(x.id), doneAll = x.sets.length && x.sets.every(s => s.done);
  const rows = x.sets.map((s, j) => {
    const cls = s.done ? (s.r >= s.t ? 'ok' : 'low') : '';
    const w = e.type === 'kg' ? `<div class="stp"><button data-act="w-" data-i="${i}" data-j="${j}">−</button><input inputmode="decimal" data-f="w" data-i="${i}" data-j="${j}" value="${num(s.w)}"><button data-act="w+" data-i="${i}" data-j="${j}">+</button><i>кг</i></div>` : '';
    return `<div class="set ${cls}"><span class="n">${j + 1}</span>${w}
      <div class="stp"><button data-act="r-" data-i="${i}" data-j="${j}">−</button><input inputmode="numeric" data-f="r" data-i="${i}" data-j="${j}" value="${s.r}"><button data-act="r+" data-i="${i}" data-j="${j}">+</button><i>${e.type === 'time' ? 'сек' : 'раз'}</i></div>
      <button class="ok" data-act="done" data-i="${i}" data-j="${j}">${s.done ? (s.r >= s.t ? '✓' : '✗') : '✓'}</button></div>`;
  }).join('');
  return `<article class="ex ${doneAll ? 'done' : ''}" id="ex${i}">
    <header><div data-act="info" data-id="${x.id}"><h4>${esc(e.name)}</h4><small>${esc(e.eq)} · план ${targetOf(e)}${e.type === 'time' ? ' сек' : ''}</small></div>
      <button class="ic" data-act="swap" data-i="${i}">⇄</button><button class="ic" data-act="info" data-id="${x.id}">ⓘ</button></header>
    ${sg.line ? `<div class="sug">${sg.line}</div>` : ''}
    ${rows}
    <div class="exf"><button class="link" data-act="addset" data-i="${i}">+ подход</button><button class="link mut" data-act="rmex" data-i="${i}">убрать</button></div>
  </article>`;
}

function vHist() {
  const ws = D().workouts;
  const seg = `<div class="seg"><button class="${S.histMode === 'w' ? 'on' : ''}" data-act="hm" data-m="w">Тренировки</button><button class="${S.histMode === 'e' ? 'on' : ''}" data-act="hm" data-m="e">Упражнения</button></div>`;
  if (S.histMode === 'e') {
    return `<h1 class="ttl">История</h1>${seg}` + Object.entries(GROUPS).map(([g, n]) => `<section class="card"><h3>${n}</h3>${EX.filter(e => e.g === g).map(e => {
      const lp = lastPerf(e.id);
      const best = lp ? (e.type === 'kg' ? num(Math.max(...lp.sets.map(s => s.w))) + ' кг' : Math.max(...lp.sets.map(s => s.r)) + (e.type === 'time' ? ' с' : '')) : '';
      return `<div class="row tap" data-act="info" data-id="${e.id}"><span>${esc(e.name)}</span><b>${best}</b></div>`;
    }).join('')}</section>`).join('');
  }
  if (!ws.length) return `<h1 class="ttl">История</h1>${seg}<div class="empty">Пока пусто</div>`;
  return `<h1 class="ttl">История</h1>${seg}` + ws.map((w, i) => `<section class="card wk" data-act="wk" data-i="${i}">
    <div class="row"><b>${dateStr(w.start)}</b><span class="mut">${mins(w.end - w.start)}</span></div>
    <div class="row"><span>${DAYS[w.day].name} · ${w.v}</span><span class="mut">${w.ex.length} упр.</span></div>
    <div class="badges">${Object.keys(STAGES).filter(k => stageTime(w, k) > 0).map(k => `<i>${STAGES[k]} ${mins(stageTime(w, k))}</i>`).join('')}</div>
  </section>`).join('');
}

function vWeight() {
  const ws = D().weights;
  return `<h1 class="ttl">Вес тела</h1>
  <section class="card"><label class="lbl">Вес, кг</label>
    <div class="wrow"><input id="wIn" inputmode="decimal"><button class="big sm" data-act="wsave">Сохранить</button></div></section>
  ${ws.length > 1 ? `<section class="card"><div id="wChart"></div></section>` : ''}
  <section class="card">${ws.map((w, i) => `<div class="row"><span>${dateStr(w.d)}</span><b>${num(w.kg)} кг</b><button class="x" data-act="wdel" data-i="${i}">✕</button></div>`).join('') || '<div class="empty">Пока пусто</div>'}</section>`;
}

function vSettings() {
  const s = D().settings;
  const stp = (k, v, sfx) => `<div class="stp"><button data-act="s-" data-k="${k}">−</button><b>${v}${sfx}</b><button data-act="s+" data-k="${k}">+</button></div>`;
  const tg = (k, n) => `<div class="row"><span>${n}</span><button class="tg ${s[k] ? 'on' : ''}" data-act="tg" data-k="${k}"><i></i></button></div>`;
  return `<h1 class="ttl">Настройки</h1>
  <section class="card">
    <div class="row"><span>Отдых между подходами</span>${stp('rest', s.rest, ' с')}</div>
    <div class="row"><span>Подходов</span>${stp('sets', s.sets, '')}</div>
    <div class="row"><span>Повторов по плану</span>${stp('reps', s.reps, '')}</div>
  </section>
  <section class="card">${tg('sound', 'Звук таймеров')}${tg('vibro', 'Вибрация таймеров')}${tg('awake', 'Экран не гаснет на тренировке')}</section>
  <section class="card"><h3>Копия данных</h3>
    <button class="ghost wide" data-act="export">Сохранить копию в файл</button>
    <label class="ghost wide file">Загрузить копию из файла<input type="file" accept="application/json,.json" id="impF"></label>
    <button class="ghost wide danger" data-act="reset">${S.confirm === 'reset' ? 'Точно стереть всё?' : 'Стереть все данные'}</button>
  </section>
  <div class="sig">Иллюстрации: <a href="https://github.com/everkinetic/data">Everkinetic</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a><br>&lt;by IliyaZamxsh/&gt; · v3</div>`;
}

/* ---------- sheets ---------- */
function openSheet(html, after) {
  const sh = $('#sheet');
  if (!sh.classList.contains('on')) history.pushState({ sheet: 1, tab: S.tab }, '');
  sh.innerHTML = `<div class="sbg" data-act="close"></div><div class="sbox"><div class="grab"></div>${html}</div>`;
  sh.classList.add('on');
  if (after) after(sh);
}
function closeSheet(fromBack) {
  const sh = $('#sheet'), was = sh.classList.contains('on');
  sh.classList.remove('on'); sh.innerHTML = ''; S.confirm = null;
  if (was && !fromBack && history.state && history.state.sheet) { S.skipPop = 1; history.back(); }
}
function setTab(t) {
  if (t === S.tab) return;
  const st = history.state;
  if (t === 'today') { if (st && st.tab && st.tab !== 'today') { S.skipPop = 1; history.back(); } }
  else if (S.tab === 'today') history.pushState({ tab: t }, '');
  else history.replaceState({ tab: t }, '');
  S.tab = t;
}
// Android "Back": close the open window first, then go back to "Сегодня", only then leave the app
window.addEventListener('popstate', () => {
  if (S.skipPop) { S.skipPop = 0; return; }
  if ($('#sheet').classList.contains('on')) { closeSheet(true); return; }
  const t = (history.state && history.state.tab) || 'today';
  if (t !== S.tab && !D().active) { S.tab = t; S.pick = null; S.confirm = null; render(); window.scrollTo(0, 0); }
});

function infoSheet(id) {
  const e = EXMAP[id];
  const hist = []; for (const w of [...D().workouts].reverse()) { const x = w.ex.find(x => x.id === id); if (x) hist.push({ t: w.start, v: e.type === 'kg' ? Math.max(...x.sets.map(s => s.w)) : Math.max(...x.sets.map(s => s.r)), sets: x.sets }); }
  openSheet(`<h2>${esc(e.name)}</h2><div class="mut">${GROUPS[e.g]} · ${esc(e.eq)}</div>
    ${e.img ? `<div class="pics"><img src="img/${e.img}a.svg" alt=""><img class="b" src="img/${e.img}b.svg" alt="">${e.sim ? '<span>похожее упражнение</span>' : ''}</div>` : ''}
    <p>${esc(e.how)}</p><p class="tip">${esc(e.tip)}</p>
    ${hist.length > 1 ? `<h3>Прогресс</h3>${chart(hist.map(h => ({ x: h.t, y: h.v })), e.type === 'kg' ? 'кг' : e.type === 'time' ? 'с' : 'раз')}` : ''}
    ${hist.length ? `<h3>Последние</h3>${hist.slice(-5).reverse().map(h => `<div class="row"><span>${dateStr(h.t)}</span><b>${h.sets.map(s => (e.type === 'kg' ? num(s.w) + '×' : '') + s.r).join('  ')}</b></div>`).join('')}` : ''}`,
  );
}
function pickSheet(title, ids, act, i) {
  openSheet(`<h2>${title}</h2>` + Object.entries(GROUPS).map(([g, n]) => {
    const list = ids.filter(id => EXMAP[id].g === g);
    return list.length ? `<h3>${n}</h3>` + list.map(id => `<div class="row tap" data-act="${act}" data-id="${id}" data-i="${i ?? ''}"><span>${esc(EXMAP[id].name)}</span><small class="mut">${esc(EXMAP[id].eq)}</small></div>`).join('') : '';
  }).join(''));
}
function wkSheet(i) {
  const w = D().workouts[i];
  openSheet(`<h2>${dateStr(w.start)}</h2><div class="mut">${DAYS[w.day].name} · ${w.v} · ${mins(w.end - w.start)}</div>
    <div class="badges">${w.stages.map(s => `<i>${STAGES[s.type]}${s.kind ? ' · ' + CARDIO[s.kind] : ''} ${mins((s.end || w.end) - s.start)}</i>`).join('')}</div>
    ${w.ex.map(x => { const e = EXMAP[x.id]; return `<div class="row tap" data-act="info" data-id="${x.id}"><span>${esc(e.name)}</span><b>${x.sets.map(s => `<em class="${s.r >= s.t ? '' : 'low'}">${e.type === 'kg' ? num(s.w) + '×' : ''}${s.r}</em>`).join(' ')}</b></div>`; }).join('')}
    <button class="ghost wide danger" data-act="wkdel" data-i="${i}">${S.confirm === 'wk' + i ? 'Точно удалить?' : 'Удалить тренировку'}</button>`);
}
function finishSheet() {
  const a = D().active, sets = a.ex.reduce((n, x) => n + x.sets.filter(s => s.done).length, 0);
  const ton = a.ex.reduce((n, x) => n + x.sets.filter(s => s.done).reduce((m, s) => m + (s.w || 0) * s.r, 0), 0);
  openSheet(`<h2>Закончить тренировку?</h2>
    <div class="row"><span>Всего</span><b>${hms(Date.now() - a.start)}</b></div>
    ${Object.entries(STAGES).map(([k, n]) => `<div class="row"><span>${n}</span><b>${hms(stageTime(a, k))}</b></div>`).join('')}
    <div class="row"><span>Подходов</span><b>${sets}</b></div>
    <div class="row"><span>Поднято</span><b>${Math.round(ton)} кг</b></div>
    <button class="big" data-act="save">Сохранить</button>
    <button class="ghost wide" data-act="close">Продолжить тренировку</button>
    <button class="ghost wide danger" data-act="discard">${S.confirm === 'discard' ? 'Точно удалить без сохранения?' : 'Удалить без сохранения'}</button>`);
}

/* ---------- chart ---------- */
function chart(pts, u) {
  if (pts.length < 2) return '';
  const W = 320, H = 140, p = 26;
  const xs = pts.map(q => q.x), ys = pts.map(q => q.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = x => p + (x1 === x0 ? (W - 2 * p) / 2 : (x - x0) / (x1 - x0) * (W - 2 * p));
  const Y = y => H - p - (y1 === y0 ? (H - 2 * p) / 2 : (y - y0) / (y1 - y0) * (H - 2 * p));
  const path = pts.map((q, i) => `${i ? 'L' : 'M'}${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}"><path d="${path}" fill="none" stroke="#c8ff3d" stroke-width="3" stroke-linejoin="round"/>
    ${pts.map(q => `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="3.5" fill="#c8ff3d"/>`).join('')}
    <text x="4" y="${Y(y1) + 4}">${num(y1)}</text><text x="4" y="${Y(y0) + 4}">${num(y0)}</text>
    <text x="${W - 4}" y="${H - 4}" text-anchor="end">${u}</text></svg>`;
}
function drawWeightChart() {
  const el = $('#wChart'); if (!el) return;
  el.innerHTML = chart([...D().weights].reverse().map(w => ({ x: w.d, y: w.kg })), 'кг');
}

/* ---------- live timers ---------- */
function tick() {
  const a = D().active;
  if (a) {
    const t = document.querySelector('[data-total]'); if (t) t.textContent = hms(elapsed(a));
    const c = curStage(a);
    if (c && c.type === 'cardio' && c.plan) {
      const run = Date.now() - c.start, left = c.plan - run;
      if (left <= 0 && S.cardioBell !== c.start) {
        S.cardioBell = c.start;
        beep([0, 0.3, 0.6, 1.2, 1.5, 1.8]);
        if (D().settings.vibro && navigator.vibrate) navigator.vibrate([600, 200, 600, 200, 600]);
        if (phase(a) === 'cardio') render();
      }
      const cd = document.querySelector('[data-cd]');
      if (cd) {
        if (left > 0) cd.textContent = hms(left); else if (!cd.classList.contains('over')) { cd.classList.add('over'); cd.textContent = 'Готово! 🔔'; }
        document.querySelector('[data-cdbar]').style.width = Math.min(100, run / c.plan * 100) + '%';
        document.querySelector('[data-cdel]').textContent = hms(run);
      }
    }
    document.querySelectorAll('[data-st-t]').forEach(el => el.textContent = hms(stageTime(a, el.dataset.stT)));
  }
  drawRest();
}
setInterval(tick, 500);

/* ---------- events ---------- */
const parse = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, a = D().active, i = +b.dataset.i, j = +b.dataset.j;
  const x = a && !isNaN(i) ? a.ex[i] : null, s = x && !isNaN(j) ? x.sets[j] : null;
  const ex = x ? EXMAP[x.id] : null;
  switch (act) {
    case 'tab': setTab(b.dataset.tab); S.pick = null; S.confirm = null; render(); window.scrollTo(0, 0); break;
    case 'pick': S.pick = b.dataset.day; render(); break;
    case 'start': S.pick = null; startWorkout(b.dataset.day); break;
    case 'stage': switchStage(b.dataset.st); break;
    case 'ckind': D().settings.cardioKind = b.dataset.k; Store.save(); render(); break;
    case 'cmin-': case 'cmin+': { const st = D().settings; st.cardioMin = Math.min(90, Math.max(5, st.cardioMin + (act === 'cmin+' ? 5 : -5))); Store.save(); render(); break; }
    case 'cstart': startCardio(); break;
    case 'c+5': { const c = curStage(); if (c) { c.plan += 300000; if (S.cardioBell === c.start) S.cardioBell = 0; } Store.save(); render(); break; }
    case 'cend': endCardio(); break;
    case 'topick': toPick(); break;
    case 'sel': { const k = a.sel.indexOf(b.dataset.id); if (k >= 0) a.sel.splice(k, 1); else a.sel.push(b.dataset.id); Store.save(); render(); break; }
    case 'selplan': (a.plan || []).forEach(id => { if (!a.sel.includes(id)) a.sel.push(id); }); Store.save(); render(); break;
    case 'selclr': a.sel = []; Store.save(); render(); break;
    case 'approve': approvePick(); break;
    case 'kind': curStage().kind = b.dataset.k; Store.save(); render(); break;
    case 'w-': case 'w+': s.w = Math.max(0, Math.round((s.w + (act === 'w+' ? ex.step : -ex.step)) * 100) / 100); s.done = false; Store.save(); rerenderEx(i); break;
    case 'r-': case 'r+': s.r = Math.max(0, s.r + (act === 'r+' ? 1 : -1) * (ex.type === 'time' ? 5 : 1)); s.done = false; Store.save(); rerenderEx(i); break;
    case 'done':
      s.done = !s.done;
      if (s.done) {
        // later sets of this exercise inherit the weight
        x.sets.slice(j + 1).forEach(n => { if (!n.done && ex.type === 'kg') n.w = s.w; });
        if (!curStage(a) || curStage(a).type !== 'strength') { const c = curStage(a); if (c) c.end = Date.now(); a.stages.push({ type: 'strength', start: Date.now() }); }
        startRest();
      }
      Store.save(); render(); break;
    case 'addset': { const l = x.sets[x.sets.length - 1]; x.sets.push({ w: l ? l.w : 0, r: targetOf(ex), t: targetOf(ex), done: false }); Store.save(); rerenderEx(i); break; }
    case 'rmex': a.ex.splice(i, 1); Store.save(); render(); break;
    case 'swap': pickSheet('Заменить на', EX.filter(q => q.g === ex.g && !a.ex.some(y => y.id === q.id)).map(q => q.id), 'doswap', i); break;
    case 'doswap': a.ex[i] = newEx(b.dataset.id); Store.save(); closeSheet(); render(); break;
    case 'add': { const gs = pickGroups(a), rest = EX.filter(q => !a.ex.some(y => y.id === q.id));
      pickSheet('Добавить упражнение', [...rest.filter(q => gs.includes(q.g)), ...rest.filter(q => !gs.includes(q.g))].map(q => q.id), 'doadd'); break; }
    case 'doadd': a.ex.push(newEx(b.dataset.id)); Store.save(); closeSheet(); render(); setTimeout(() => document.getElementById('ex' + (a.ex.length - 1))?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); break;
    case 'info': infoSheet(b.dataset.id); break;
    case 'close': closeSheet(); break;
    case 'finish': S.confirm = null; finishSheet(); break;
    case 'save': finishWorkout(); break;
    case 'discard': if (S.confirm === 'discard') discardWorkout(); else { S.confirm = 'discard'; finishSheet(); } break;
    case 'rest+': if (S.rest) { S.rest.end += 15000; S.rest.total += 15000; } drawRest(); break;
    case 'rest0': stopRest(); break;
    case 'hm': S.histMode = b.dataset.m; render(); break;
    case 'wk': S.confirm = null; wkSheet(i); break;
    case 'wkdel': if (S.confirm === 'wk' + i) { D().workouts.splice(i, 1); Store.save(); closeSheet(); render(); } else { S.confirm = 'wk' + i; wkSheet(i); } break;
    case 'wsave': { const v = parse($('#wIn').value); if (v > 20 && v < 400) { D().weights.unshift({ d: Date.now(), kg: v }); Store.save(); render(); } break; }
    case 'wdel': D().weights.splice(i, 1); Store.save(); render(); break;
    case 's-': case 's+': {
      const k = b.dataset.k, st = D().settings, d = act === 's+' ? 1 : -1;
      const R = { rest: [15, 30, 300], sets: [1, 1, 6], reps: [1, 5, 30] }[k];
      st[k] = Math.min(R[2], Math.max(R[1], st[k] + d * R[0])); Store.save(); render(); break;
    }
    case 'tg': D().settings[b.dataset.k] = !D().settings[b.dataset.k]; Store.save(); render(); break;
    case 'export': {
      const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
      const u = URL.createObjectURL(blob), l = document.createElement('a');
      l.href = u; l.download = `onegymman-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(u), 2000); break;
    }
    case 'reset': if (S.confirm === 'reset') { Store.reset(); S.confirm = null; render(); } else { S.confirm = 'reset'; render(); } break;
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'impF' && t.files[0]) {
    t.files[0].text().then(txt => { try { Store.importJSON(txt); alertBox('Копия загружена'); render(); } catch (err) { alertBox('Файл не подходит'); } });
    return;
  }
  if (t.dataset.f) {
    const x = D().active.ex[+t.dataset.i], s = x.sets[+t.dataset.j];
    s[t.dataset.f] = parse(t.value); s.done = false; Store.save(); rerenderEx(+t.dataset.i);
  }
});
document.addEventListener('focusin', e => { if (e.target.matches('.stp input')) setTimeout(() => e.target.select(), 0); });
function rerenderEx(i) {
  const el = document.getElementById('ex' + i); if (!el) return render();
  el.outerHTML = vExCard(D().active.ex[i], i);
}
function alertBox(msg) { openSheet(`<h2>${msg}</h2><button class="big" data-act="close">ОК</button>`); }

/* ---------- start ---------- */
Store.load();
render();
keepAwake();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
