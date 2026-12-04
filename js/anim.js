// Side-view figure animations. A pose = hip position, torso angle, hand/foot targets (solved
// with 2-bone IK) or explicit limb angles. Two poses are blended back and forth.
const Anim = (() => {
  const L = { torso: 52, ua: 30, fa: 28, th: 38, sh: 36 };
  const R = Math.PI / 180;
  const pt = (p, a, l) => [p[0] + Math.cos(a * R) * l, p[1] + Math.sin(a * R) * l];
  const lerp = (a, b, t) => a + (b - a) * t;

  function ik(s, t, l1, l2, sign) {
    const dx = t[0] - s[0], dy = t[1] - s[1];
    let d = Math.hypot(dx, dy);
    d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.5), l1 + l2 - 0.2);
    const base = Math.atan2(dy, dx);
    const off = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    const a1 = base + sign * off;
    const e = [s[0] + Math.cos(a1) * l1, s[1] + Math.sin(a1) * l1];
    const a2 = Math.atan2(t[1] - e[1], t[0] - e[0]);
    return [e, [e[0] + Math.cos(a2) * l2, e[1] + Math.sin(a2) * l2]];
  }

  // blend two poses (numbers and [x,y] pairs)
  function mix(a, b, t) {
    const o = {};
    for (const k of Object.keys(a)) {
      const va = a[k], vb = b[k] === undefined ? va : b[k];
      o[k] = Array.isArray(va) ? [lerp(va[0], vb[0], t), lerp(va[1], vb[1], t)]
        : typeof va === 'number' ? lerp(va, vb, t) : va;
    }
    return o;
  }

  function solve(p) {
    const hip = p.hip, sh = pt(hip, p.torso, L.torso), head = pt(hip, p.torso, L.torso + 14);
    let el, wr;
    if (p.fly !== undefined) { // arm swinging in the horizontal plane, projected from the side
      const c = Math.cos(p.fly * R), dir = c >= 0 ? 1 : -1;
      el = [sh[0] + L.ua * c, sh[1] + 2]; wr = [el[0] + L.fa * c * 0.95 + dir * 2, el[1] + 2];
    } else if (p.hand) [el, wr] = ik(sh, p.hand, L.ua, L.fa, p.ab ?? 1);
    else { el = pt(sh, p.ua, L.ua); wr = pt(el, p.fa, L.fa); }
    let kn, an;
    if (p.foot) [kn, an] = ik(hip, p.foot, L.th, L.sh, p.lb ?? -1);
    else { kn = pt(hip, p.th, L.th); an = pt(kn, p.shin, L.sh); }
    return { hip, sh, head, el, wr, kn, an };
  }

  const line = (a, b, w, c, extra = '') => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
  const part = (a, b, f0, f1) => [[lerp(a[0], b[0], f0), lerp(a[1], b[1], f0)], [lerp(a[0], b[0], f1), lerp(a[1], b[1], f1)]];
  const BODY = '#c9d2e3', FAR = '#7d879c', HOT = '#ff7a45', EQ = '#56607a', EQ2 = '#3a4255';

  function figure(j, hot) {
    const h = new Set(hot);
    let s = '';
    // far limbs
    s += line([j.hip[0] - 2, j.hip[1] - 1], [j.kn[0] - 3, j.kn[1] - 1], 9, FAR) + line([j.kn[0] - 3, j.kn[1] - 1], [j.an[0] - 3, j.an[1]], 8, FAR);
    s += line([j.sh[0] - 2, j.sh[1] - 1], [j.el[0] - 2, j.el[1] - 2], 8, FAR) + line([j.el[0] - 2, j.el[1] - 2], [j.wr[0] - 2, j.wr[1] - 2], 7, FAR);
    // torso + head
    s += line(j.hip, j.sh, 17, BODY);
    if (h.has('chest') || h.has('lats')) { const [a, b] = part(j.hip, j.sh, 0.55, 0.92); s += line(a, b, 15, HOT, 'class="hot"'); }
    if (h.has('abs')) { const [a, b] = part(j.hip, j.sh, 0.15, 0.55); s += line(a, b, 13, HOT, 'class="hot"'); }
    if (h.has('glutes')) s += `<circle cx="${j.hip[0]}" cy="${j.hip[1]}" r="8" fill="${HOT}" class="hot"/>`;
    s += `<circle cx="${j.head[0]}" cy="${j.head[1]}" r="10" fill="${BODY}"/>`;
    // near leg
    s += line(j.hip, j.kn, 11, h.has('quads') || h.has('hams') ? HOT : BODY) + line(j.kn, j.an, 9, BODY);
    s += line(j.an, [j.an[0] + 7, j.an[1]], 6, BODY);
    // near arm
    const armHot = h.has('triceps') || h.has('biceps');
    s += line(j.sh, j.el, 10, armHot ? HOT : BODY) + line(j.el, j.wr, 8, BODY);
    if (h.has('delts')) s += `<circle cx="${j.sh[0]}" cy="${j.sh[1]}" r="7" fill="${HOT}" class="hot"/>`;
    return s;
  }

  // equipment helpers
  const rect = (x, y, w, h, c = EQ, r = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  const plate = p => `<circle cx="${p[0]}" cy="${p[1]}" r="12" fill="none" stroke="${EQ}" stroke-width="5"/><circle cx="${p[0]}" cy="${p[1]}" r="2.5" fill="${EQ}"/>`;
  const db = p => `<rect x="${p[0] - 9}" y="${p[1] - 4}" width="18" height="8" rx="3" fill="${EQ}"/>`;
  const dbv = p => `<rect x="${p[0] - 4}" y="${p[1] - 9}" width="8" height="18" rx="3" fill="${EQ}"/>`;
  const cable = (p, q) => line(p, q, 1.5, '#8a93a8', 'stroke-dasharray="3 3"');
  const floor = `<line x1="0" y1="150" x2="220" y2="150" stroke="${EQ2}" stroke-width="3"/>`;
  const bench = (x1, x2, y) => rect(x1, y, x2 - x1, 7, EQ) + rect(x1 + 6, y + 7, 5, 150 - y - 7, EQ2, 1) + rect(x2 - 11, y + 7, 5, 150 - y - 7, EQ2, 1);
  const P = (hip, torso, more) => Object.assign({ hip, torso }, more);

  // ---------- exercises ----------
  const DEF = {
    bench_bb: { hot: ['chest', 'triceps'], bg: bench(40, 132, 100),
      a: P([66, 95], 0, { hand: [119, 38], ab: -1, foot: [30, 148] }), b: P([66, 95], 0, { hand: [112, 86], ab: -1, foot: [30, 148] }),
      eq: j => plate(j.wr) },
    bench_smith: { hot: ['chest', 'triceps'], bg: bench(40, 132, 100) + rect(150, 10, 5, 140, EQ2, 1) + rect(30, 10, 5, 90, EQ2, 1),
      a: P([66, 95], 0, { hand: [116, 38], ab: -1, foot: [30, 148] }), b: P([66, 95], 0, { hand: [116, 86], ab: -1, foot: [30, 148] }),
      eq: j => line([j.wr[0], 10], [j.wr[0], 150], 2, EQ2) + plate(j.wr) },
    incline_db: { hot: ['chest', 'triceps'], bg: `<polygon points="58,108 112,58 118,64 66,114" fill="${EQ}"/>` + rect(40, 106, 40, 7) + rect(70, 113, 6, 37, EQ2, 1),
      a: P([70, 102], -42, { hand: [114, 12], ab: 1, foot: [34, 148] }), b: P([70, 102], -42, { hand: [102, 62], ab: 1, foot: [34, 148] }),
      eq: j => db(j.wr) },
    pec_fly: { hot: ['chest'], bg: rect(74, 46, 7, 64) + rect(70, 108, 40, 7) + rect(86, 115, 6, 35, EQ2, 1),
      a: P([92, 110], -90, { fly: 110, foot: [128, 148] }), b: P([92, 110], -90, { fly: 8, foot: [128, 148] }),
      eq: j => `<circle cx="${j.wr[0]}" cy="${j.wr[1]}" r="4" fill="${EQ}"/>` },
    dips_chest: { hot: ['chest', 'triceps'], bg: rect(70, 76, 70, 6) + rect(130, 82, 6, 68, EQ2, 1),
      a: P([96, 72], -72, { hand: [116, 78], ab: -1, th: 115, shin: 175 }), b: P([90, 94], -62, { hand: [116, 78], ab: -1, th: 118, shin: 178 }) },
    dips_tri: { hot: ['triceps', 'chest'], bg: rect(70, 76, 70, 6) + rect(130, 82, 6, 68, EQ2, 1),
      a: P([100, 70], -86, { hand: [106, 78], ab: -1, th: 112, shin: 172 }), b: P([100, 92], -86, { hand: [106, 78], ab: -1, th: 112, shin: 172 }) },
    tri_pushup: { hot: ['triceps', 'chest'], bg: '',
      a: P([74, 113], -24, { hand: [121, 149], ab: -1, foot: [18, 146] }), b: P([74, 128], -9, { hand: [121, 149], ab: -1, foot: [18, 146] }) },
    kickback: { hot: ['triceps'], bg: bench(118, 190, 108),
      a: P([74, 84], -8, { ua: 172, fa: 95, foot: [70, 148] }), b: P([74, 84], -8, { ua: 172, fa: 178, foot: [70, 148] }),
      eq: j => db(j.wr) + line(j.sh, [136, 108], 7, '#7d879c') },
    rope_pushdown: { hot: ['triceps'], bg: rect(150, 4, 8, 146, EQ2, 2) + `<circle cx="146" cy="12" r="5" fill="${EQ}"/>`,
      a: P([92, 78], -88, { ua: 97, fa: -25, foot: [94, 148] }), b: P([92, 78], -88, { ua: 97, fa: 88, foot: [94, 148] }),
      eq: j => cable(j.wr, [146, 12]) + `<circle cx="${j.wr[0]}" cy="${j.wr[1]}" r="3.5" fill="#d9a441"/>` },
    bench_dip: { hot: ['triceps'], bg: bench(30, 90, 98),
      a: P([98, 96], -90, { hand: [86, 99], ab: -1, foot: [166, 146] }), b: P([98, 124], -88, { hand: [86, 99], ab: -1, foot: [166, 146] }) },
    lat_pulldown: { hot: ['lats', 'biceps'], bg: rect(70, 110, 44, 7) + rect(88, 117, 6, 33, EQ2, 1) + rect(112, 94, 18, 7, EQ, 4) + `<circle cx="92" cy="4" r="4" fill="${EQ}"/>`,
      a: P([90, 112], -96, { hand: [92, 4], ab: 1, foot: [134, 148] }), b: P([90, 112], -100, { hand: [100, 56], ab: 1, foot: [134, 148] }),
      eq: j => cable(j.wr, [92, 0]) + `<circle cx="${j.wr[0]}" cy="${j.wr[1]}" r="4" fill="#d9a441"/>` },
    row_machine: { hot: ['lats', 'biceps'], bg: rect(56, 112, 40, 7) + rect(70, 119, 6, 31, EQ2, 1) + rect(112, 50, 8, 40, EQ) + rect(150, 30, 10, 120, EQ2, 2),
      a: P([72, 112], -88, { hand: [124, 72], ab: 1, foot: [140, 140] }), b: P([72, 112], -88, { hand: [94, 74], ab: 1, foot: [140, 140] }),
      eq: j => line(j.wr, [150, 90], 4, EQ) },
    cable_row: { hot: ['lats', 'biceps'], bg: rect(40, 114, 60, 7) + rect(56, 121, 6, 29, EQ2, 1) + rect(176, 60, 10, 90, EQ2, 2) + rect(146, 126, 8, 22, EQ),
      a: P([66, 114], -78, { hand: [124, 84], ab: 1, foot: [148, 138] }), b: P([66, 114], -92, { hand: [90, 82], ab: 1, foot: [148, 138] }),
      eq: j => cable(j.wr, [176, 110]) + `<circle cx="${j.wr[0]}" cy="${j.wr[1]}" r="4" fill="#d9a441"/>` },
    db_row: { hot: ['lats'], bg: bench(70, 160, 110),
      a: P([66, 94], -6, { hand: [112, 140], ab: 1, foot: [44, 148] }), b: P([66, 94], -6, { hand: [98, 98], ab: 1, foot: [44, 148] }),
      eq: j => db(j.wr) },
    pullup_band: { hot: ['lats', 'biceps'], bg: rect(40, 4, 130, 6, EQ2, 2),
      a: P([97, 104], -90, { hand: [100, 10], ab: 1, th: 108, shin: 160 }), b: P([97, 74], -88, { hand: [100, 10], ab: 1, th: 108, shin: 160 }),
      eq: j => line([100, 10], j.kn, 2.5, '#3bb36b', 'opacity=".8"') },
    conc_curl: { hot: ['biceps'], bg: rect(60, 112, 50, 7) + rect(80, 119, 6, 31, EQ2, 1),
      a: P([80, 110], -55, { ua: 82, fa: 84, th: 0, shin: 92 }), b: P([80, 110], -55, { ua: 82, fa: -70, th: 0, shin: 92 }),
      eq: j => dbv(j.wr) },
    preacher: { hot: ['biceps'], bg: `<polygon points="100,64 136,102 130,108 94,70" fill="${EQ}"/>` + rect(60, 112, 36, 7) + rect(74, 119, 6, 31, EQ2, 1) + rect(120, 106, 6, 44, EQ2, 1),
      a: P([78, 110], -80, { ua: 47, fa: 50, th: 10, shin: 95 }), b: P([78, 110], -80, { ua: 47, fa: -95, th: 10, shin: 95 }),
      eq: j => plate(j.wr) },
    cable_curl: { hot: ['biceps'], bg: rect(170, 40, 10, 110, EQ2, 2) + `<circle cx="166" cy="142" r="5" fill="${EQ}"/>`,
      a: P([92, 78], -90, { ua: 93, fa: 84, foot: [93, 148] }), b: P([92, 78], -90, { ua: 93, fa: -72, foot: [93, 148] }),
      eq: j => cable(j.wr, [166, 142]) + `<circle cx="${j.wr[0]}" cy="${j.wr[1]}" r="4" fill="#d9a441"/>` },
    hammer_curl: { hot: ['biceps'], bg: '',
      a: P([100, 78], -90, { ua: 91, fa: 88, foot: [101, 148] }), b: P([100, 78], -90, { ua: 91, fa: -68, foot: [101, 148] }),
      eq: j => dbv(j.wr) }
  };

  const running = new Map();
  function mount(el, id) {
    stop(el);
    const d = DEF[id];
    if (!d) { el.innerHTML = ''; el.classList.add('none'); return false; }
    el.classList.remove('none');
    const t0 = performance.now();
    const tick = now => {
      const ph = ((now - t0) / 2600) % 1;                // 2.6 s per rep
      const t = (1 - Math.cos(ph * 2 * Math.PI)) / 2;    // 0 -> 1 -> 0, smooth
      const j = solve(mix(d.a, d.b, t));
      el.innerHTML = `<svg viewBox="0 0 220 160" xmlns="http://www.w3.org/2000/svg">${floor}${d.bg}${figure(j, d.hot)}${d.eq ? d.eq(j) : ''}</svg>`;
      running.set(el, requestAnimationFrame(tick));
    };
    running.set(el, requestAnimationFrame(tick));
    return true;
  }
  function stop(el) { if (running.has(el)) { cancelAnimationFrame(running.get(el)); running.delete(el); } }
  return { mount, stop, has: id => !!DEF[id] };
})();
