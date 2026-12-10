/* india-macro shared front end: helpers, charts, tables and page chrome used by the India page
   (assets/india.js) and the United States page (assets/usa.js). Charts use Observable Plot and d3,
   vendored in assets/vendor. Every page is a static shell that loads JSON files rebuilt once a day
   by .github/workflows/update-data.yml. */
(function () {
  'use strict';

  const ROOT = document.body.dataset.root || './';
  const PAGE = document.body.dataset.page || 'india';
  const C = {
    blue: '#4472C4', orange: '#E07B2A', green: '#5F9E3B', red: '#B3261E', gray: '#8C8C8C',
    gold: '#C99700', purple: '#7B5EA7', navy: '#1E3A8A', teal: '#2A9D8F', ink: '#232323', lightgray: '#BBBBBB',
  };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FONT = 'Literata, Georgia, serif';

  /* ------------------------------------------------------------------ small helpers */
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else n.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  }
  const toDate = (p) => { const [y, m, d] = p.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d || 1)); };
  const fmtMonth = (p) => { const [y, m] = p.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
  const fmtDay = (p) => { const [y, m, d] = p.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  const fmtShortDay = (p) => { const [, m, d] = p.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
  const fmtCalQ = (p) => { const [y, m] = p.split('-').map(Number); return `Q${Math.floor((m - 1) / 3) + 1} ${y}`; };
  const isNum = (v) => v != null && !isNaN(v);
  const num = (v, dp = 1) => (isNum(v) ? (+v).toFixed(dp) : '–');
  const pct = (v, dp = 1) => (isNum(v) ? `${(+v).toFixed(dp)}%` : '–');
  const signed = (v, dp = 1, unit = '') => { if (!isNum(v)) return '–'; const a = Math.abs(v).toFixed(dp); const z = +a === 0; return `${z ? '' : v > 0 ? '+' : '−'}${a}${unit}`; };
  const grouped = (v, dp = 0, locale = 'en-IN') => (isNum(v) ? (+v).toLocaleString(locale, { minimumFractionDigits: dp, maximumFractionDigits: dp }) : '–');
  const lastOf = (a) => (a && a.length ? a[a.length - 1] : null);
  const valueAt = (series, period) => { const r = (series || []).find((x) => x[0] === period); return r ? r[1] : null; };
  const fromDate = (series, start) => (series || []).filter((x) => x[0] >= start);
  const shiftYears = (iso, n) => `${+iso.slice(0, 4) + n}${iso.slice(4)}`;

  /* rebase a series to 100 at its first observation on or after `start` */
  function rebase(series, start) {
    const s = fromDate(series, start);
    if (!s.length || !s[0][1]) return [];
    const b = s[0][1];
    return s.map(([d, v]) => [d, +(v / b * 100).toFixed(2)]);
  }

  /* ------------------------------------------------------------------ chrome */
  function chrome(asOf, sections) {
    const brand = el('a', { class: 'brand', href: ROOT },
      el('span', { class: 'brand-mark', html: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="11" width="3" height="7" fill="#F4A940"/><rect x="7" y="7" width="3" height="11" fill="#fff"/><rect x="12" y="9" width="3" height="9" fill="#7FB069"/><path d="M2 9 L8 4 L12 6 L18 2" stroke="#fff" stroke-width="1.6" fill="none"/></svg>' }),
      'india-macro');
    const nav = el('nav', { class: 'main', 'aria-label': 'Countries' },
      el('a', { href: ROOT, class: PAGE === 'india' ? 'on' : null }, 'India'),
      el('a', { href: ROOT + 'usa/', class: PAGE === 'usa' ? 'on' : null }, 'United States'));
    const head = el('header', { class: 'top' },
      el('div', { class: 'top-inner' }, brand, nav, el('span', { class: 'asof', id: 'asof' }, asOf || '')));
    if (sections && sections.length) {
      head.append(el('div', { class: 'secnav-wrap' }, el('nav', { class: 'secnav', 'aria-label': 'Sections' },
        sections.map(([t, id]) => el('a', { href: '#' + id, 'data-id': id }, t)))));
    }
    document.body.prepend(head);
    document.body.append(el('footer', { class: 'site' }, el('div', { class: 'inner' },
      el('span', {}, 'india-macro — markets and the economy, India and the United States, from official statistics and market prices. Data refresh once a day.'),
      el('a', { href: '#sources' }, 'Sources and methods'))));
    // highlight the section in view
    if (sections && 'IntersectionObserver' in window) {
      const links = new Map([...head.querySelectorAll('.secnav a')].map((a) => [a.dataset.id, a]));
      const obs = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          links.forEach((a) => a.classList.remove('on'));
          const a = links.get(e.target.id);
          if (a) { a.classList.add('on'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
        });
      }, { rootMargin: '-120px 0px -70% 0px' });
      requestAnimationFrame(() => sections.forEach(([, id]) => { const t = document.getElementById(id); if (t) obs.observe(t); }));
    }
  }

  /* ------------------------------------------------------------------ chart plumbing */
  const charts = [];
  function card({ title, units, through, note, source, span2, id }) {
    const c = el('div', { class: 'card' + (span2 ? ' span2' : ''), id });
    if (title) c.append(el('h3', {}, title));
    if (units || through) c.append(el('div', { class: 'units' }, el('span', {}, units || ''), el('span', {}, through ? `Through ${through}` : '')));
    const box = el('div', { class: 'chart' });
    c.append(box);
    if (note) c.append(el('div', { class: 'note' }, note));
    if (source) c.append(el('div', { class: 'src' }, 'Source: ' + source));
    return { card: c, box };
  }
  function addChart(box, draw) {
    const render = () => {
      const w = Math.max(280, box.clientWidth || 500);
      box.replaceChildren();
      try { const node = draw(w); if (node) box.append(node); } catch (e) { console.error(e); box.append(el('div', { class: 'empty' }, 'Chart unavailable.')); }
    };
    charts.push(render);
    requestAnimationFrame(render);
  }
  let resizeTimer = null;
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastW) return; // ignore mobile URL-bar height changes
    lastW = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => charts.forEach((r) => r()), 150);
  });
  function chartCard(opts, draw) { const { card: c, box } = card(opts); addChart(box, draw); return c; }

  /* median spacing of a series in days, used to decide where a line should break and how to label points */
  function spacingDays(pts) {
    if (pts.length < 3) return 1;
    const g = pts.slice(1).map((d, i) => (toDate(d[0]) - toDate(pts[i][0])) / 864e5).sort((a, b) => a - b);
    return g[Math.floor(g.length / 2)];
  }
  function periodLabel(p, spacing, freq) {
    if (freq === 'fyq' || (p.length === 7 && spacing > 80)) return fmtMonth(p);
    if (p.length === 7) return fmtMonth(p);
    if (freq === 'q' || spacing > 80) return fmtCalQ(p);
    if (spacing > 25) return fmtMonth(p);
    return fmtDay(p);
  }

  /* Line chart of one or more series, labelled at their right ends (no legend box).
     series: [{name, data: [[period, value]], color, short, step, dash, label:false}] */
  function lineChart(opts) {
    const { series, height = 300, band, rules = [], vlines = [], yDomain, xStart, xEnd, dp = 1, unit = '%', labelWidth = 120, dots, freq, tipDp } = opts;
    return (w) => {
      const data = []; const ends = []; const stepped = [];
      for (const s of series) {
        const pts = (s.data || []).filter((d) => isNum(d[1]) && (!xStart || d[0] >= xStart) && (!xEnd || d[0] <= xEnd));
        const sp = spacingDays(pts);
        const thr = sp < 5 ? 11 : sp * 1.6; // break the line across a missing period
        let prev = null;
        pts.forEach((d) => {
          if (prev && !s.step && (toDate(d[0]) - toDate(prev)) / 864e5 > thr) data.push({ x: toDate(d[0]), y: NaN, k: s.name, gap: true });
          data.push({ x: toDate(d[0]), y: +d[1], k: s.name, p: d[0], sp, dash: !!s.dash, step: !!s.step });
          prev = d[0];
        });
        if (s.step) stepped.push(s.name);
        if (pts.length && s.label !== false) { const l = pts[pts.length - 1]; ends.push({ x: toDate(l[0]), y: +l[1], k: s.name, color: s.color, label: `${s.short || s.name} ${num(l[1], dp)}` }); }
      }
      const real = data.filter((d) => !d.gap);
      if (!real.length) return el('div', { class: 'empty' }, 'No data yet.');
      const yExt = d3.extent(real, (d) => d.y);
      const lo = yDomain ? yDomain[0] : Math.min(yExt[0], ...(band || [Infinity]), ...rules);
      const hi = yDomain ? yDomain[1] : Math.max(yExt[1], ...(band || [-Infinity]), ...rules);
      const minGap = 13 / ((height - 50) / ((hi - lo) || 1));
      const xMax = d3.max(real, (d) => d.x);
      ends.forEach((e) => { e.lx = xMax; });
      const sorted = ends.sort((a, b) => b.y - a.y);
      sorted.forEach((e, i) => { e.ly = i === 0 ? e.y : Math.min(e.y, sorted[i - 1].ly - minGap); });
      const marks = [];
      if (band) marks.push(Plot.rectY([{ y1: band[0], y2: band[1] }], { x1: d3.min(real, (d) => d.x), x2: d3.max(real, (d) => d.x), y1: 'y1', y2: 'y2', fill: C.teal, fillOpacity: 0.08 }));
      rules.forEach((r) => marks.push(Plot.ruleY([r], { stroke: r === 0 ? '#555' : '#999', strokeDasharray: r === 0 ? null : '3,3' })));
      vlines.forEach((v) => {
        marks.push(Plot.ruleX([toDate(v.at)], { stroke: '#999', strokeDasharray: '2,3' }));
        if (v.label) marks.push(Plot.text([v.label], { x: toDate(v.at), frameAnchor: 'top', dy: 2, dx: 4, textAnchor: 'start', fontSize: 10, fill: '#777' }));
      });
      const color = { domain: series.map((s) => s.name), range: series.map((s) => s.color) };
      for (const s of series) {
        const sd = data.filter((d) => d.k === s.name);
        if (!sd.length) continue;
        marks.push(Plot.line(sd, { x: 'x', y: 'y', stroke: 'k', strokeWidth: s.width || 2, strokeDasharray: s.dash ? '5,4' : null, curve: s.step ? 'step-after' : 'linear' }));
        if (dots || s.dots) marks.push(Plot.dot(sd.filter((d) => !d.gap), { x: 'x', y: 'y', fill: 'k', r: s.dotR || 2.2 }));
      }
      marks.push(Plot.dot(ends, { x: 'x', y: 'y', fill: (d) => d.color, r: 3 }));
      marks.push(Plot.text(sorted, { x: 'lx', y: 'ly', text: 'label', fill: (d) => d.color, textAnchor: 'start', dx: 7, fontSize: 11.5, fontWeight: 600 }));
      marks.push(Plot.tip(real, Plot.pointerX({ x: 'x', y: 'y', stroke: 'k', title: (d) => `${d.k}\n${periodLabel(d.p, d.sp, freq)}: ${num(d.y, tipDp == null ? dp : tipDp)}${unit}` })));
      return Plot.plot({
        width: w, height, marginLeft: 44, marginRight: labelWidth, marginTop: 14, marginBottom: 28,
        style: { fontFamily: FONT, fontSize: '11px', color: '#333', background: 'transparent' },
        x: { type: 'utc', label: null, ticks: Math.max(3, Math.floor(w / 110)) },
        y: { label: null, grid: true, domain: yDomain, nice: !yDomain, ticks: 6 },
        color, marks,
      });
    };
  }

  /* Monthly (or weekly) columns, e.g. payroll changes. */
  function columnChart({ data, height = 280, dp = 0, unit = '', interval = 'month', overlay, overlayName, xStart }) {
    return (w) => {
      const d = (data || []).filter((x) => isNum(x[1]) && (!xStart || x[0] >= xStart)).map(([p, v]) => ({ x: toDate(p), v: +v, p }));
      if (!d.length) return el('div', { class: 'empty' }, 'No data yet.');
      const marks = [
        Plot.rectY(d, { x: 'x', y: 'v', interval, fill: (r) => (r.v < 0 ? C.red : C.blue), inset: 0.5 }),
        Plot.ruleY([0], { stroke: '#555' }),
        Plot.tip(d, Plot.pointerX({ x: 'x', y: 'v', title: (r) => `${fmtMonth(r.p)}: ${signed(r.v, dp)}${unit}` })),
      ];
      if (overlay) {
        const o = overlay.filter((x) => isNum(x[1]) && (!xStart || x[0] >= xStart)).map(([p, v]) => ({ x: new Date(toDate(p).getTime() + 15 * 864e5), v: +v }));
        marks.splice(2, 0, Plot.line(o, { x: 'x', y: 'v', stroke: C.orange, strokeWidth: 2 }));
        const l = lastOf(o);
        if (l) marks.push(Plot.text([l], { x: 'x', y: 'v', text: () => `${overlayName} ${signed(l.v, dp)}`, dx: 8, textAnchor: 'start', fill: C.orange, fontWeight: 600, fontSize: 11.5 }));
      }
      return Plot.plot({
        width: w, height, marginLeft: 44, marginRight: overlay ? 120 : 20, marginTop: 14, marginBottom: 28,
        style: { fontFamily: FONT, fontSize: '11px', background: 'transparent' },
        x: { type: 'utc', label: null }, y: { label: null, grid: true, nice: true }, marks,
      });
    };
  }

  /* Horizontal bars, one value per category. */
  function barChart({ rows, height, dp = 1, unit = '%', colorPos = C.blue, colorNeg = C.red, marginLeft = 230 }) {
    return (w) => {
      const data = rows.filter((r) => isNum(r[1])).map(([k, v]) => ({ k, v: +v }));
      if (!data.length) return el('div', { class: 'empty' }, 'No data yet.');
      const h = height || 26 * data.length + 40;
      const ml = Math.min(marginLeft, w * 0.5);
      return Plot.plot({
        width: w, height: h, marginLeft: ml, marginRight: 10, marginTop: 8, marginBottom: 26,
        style: { fontFamily: FONT, fontSize: '11.5px', background: 'transparent' },
        x: { label: null, grid: true, nice: true, domain: (() => { const lo = Math.min(0, d3.min(data, (d) => d.v)); const hi = Math.max(0, d3.max(data, (d) => d.v)); const pw = Math.max(140, w - ml - 10); const pad = (hi - lo) * 48 / (pw - 96); return [lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0]; })() },
        y: { label: null, domain: data.map((d) => d.k), tickFormat: (t) => (t.length > ml / 6.2 ? t.slice(0, Math.floor(ml / 6.2) - 1) + '…' : t) },
        marks: [
          Plot.barX(data, { y: 'k', x: 'v', fill: (d) => (d.v < 0 ? colorNeg : colorPos) }),
          Plot.ruleX([0], { stroke: '#555' }),
          Plot.text(data.filter((d) => d.v >= 0), { y: 'k', x: 'v', text: (d) => `${num(d.v, dp)}${unit}`, textAnchor: 'start', dx: 4, fontSize: 11 }),
          Plot.text(data.filter((d) => d.v < 0), { y: 'k', x: 'v', text: (d) => `${num(d.v, dp)}${unit}`, textAnchor: 'end', dx: -4, fontSize: 11 }),
        ],
      });
    };
  }

  const TENORS = [1 / 12, 0.25, 0.5, 1, 2, 5, 10, 20, 30];
  /* Yield curves on a log maturity axis. curves: [{name, color, pts: [[years, yield, label?]], dash}] */
  function curveChart({ curves, height = 290 }) {
    return (w) => {
      const all = curves.flatMap((c) => c.pts.map((p) => ({ x: p[0], y: p[1], n: p[2] || '', k: c.name })));
      if (!all.length) return el('div', { class: 'empty' }, 'No data yet.');
      const marks = [];
      curves.forEach((c, i) => {
        const pts = c.pts.map((p) => ({ x: p[0], y: p[1], n: p[2] || '', k: c.name }));
        marks.push(Plot.line(pts, { x: 'x', y: 'y', stroke: c.color, strokeWidth: i === 0 ? 2.2 : 1.6, strokeDasharray: c.dash ? '5,4' : null }));
        marks.push(Plot.dot(pts, { x: 'x', y: 'y', fill: c.color, r: i === 0 ? 3.2 : 2.4 }));
        if (i === 0 && c.labels !== false) marks.push(Plot.text(pts, { x: 'x', y: 'y', text: (d) => d.y.toFixed(2), dy: -11, fontSize: 10.5, fill: c.color }));
      });
      marks.push(Plot.tip(all, Plot.pointer({ x: 'x', y: 'y', title: (d) => `${d.k}${d.n ? ' · ' + d.n : ''}\n${d.x < 1 ? Math.round(d.x * 12) + ' months' : d.x + ' years'}: ${d.y.toFixed(2)}%` })));
      const maxX = d3.max(all, (d) => d.x);
      const svg = Plot.plot({
        width: w, height, marginLeft: 40, marginRight: 24, marginTop: 14, marginBottom: 34,
        style: { fontFamily: FONT, fontSize: '11px', background: 'transparent' },
        x: { label: null, type: 'log', domain: [0.07, Math.max(32, maxX * 1.07)], axis: null },
        y: { label: null, grid: true, nice: true },
        // Plot's log axis drops some labels (6m, 5y), so the maturity labels are drawn as text marks
        marks: [Plot.ruleX(TENORS, { stroke: '#eee' }), Plot.text(TENORS, { x: (t) => t, text: (t) => (t < 1 ? `${Math.round(t * 12)}m` : `${t}y`), frameAnchor: 'bottom', dy: 16, fontSize: 11, fill: '#333' }), ...marks],
      });
      const legend = el('div', { class: 'legend' }, curves.map((c) => el('span', {}, el('i', { style: `background:${c.color}` }), c.name)));
      return el('div', {}, legend, svg);
    };
  }

  /* ------------------------------------------------------------------ tables */
  function table({ caption, head, rows, totalRowIndex, numericDp, cls }) {
    const t = el('table', { class: 'bt' + (cls ? ' ' + cls : '') });
    if (caption) t.append(el('caption', {}, caption));
    t.append(el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))));
    const tb = el('tbody');
    rows.forEach((r, i) => {
      const tr = el('tr', { class: i === totalRowIndex ? 'total' : null });
      r.forEach((c, j) => {
        let text = c; let cl = null;
        if (j > 0 && typeof c === 'number') { const dp = numericDp == null ? 1 : numericDp; text = num(c, dp); if (+text === 0) text = (0).toFixed(dp); else if (c < 0) cl = 'neg'; }
        if (c == null) text = '–';
        tr.append(el('td', { class: cl }, text));
      });
      tb.append(tr);
    });
    t.append(tb);
    return el('div', { class: 'tablewrap' }, t);
  }

  /* The markets table: latest level and changes over 1 day, 1 week, 1 month, year to date and
     12 months, as computed by scripts/build_markets.py. groups: [{name, rows: [{k, label?, dp, scale, color, note}]}] */
  function marketTable(M, groups, { caption } = {}) {
    const S = (M && M.series) || {};
    const t = el('table', { class: 'bt mkt' });
    if (caption) t.append(el('caption', {}, caption));
    t.append(el('thead', {}, el('tr', {}, ['', 'Latest', 'As of', '1 day', '1 week', '1 month', 'YTD', '12 months'].map((h) => el('th', {}, h)))));
    const tb = el('tbody');
    groups.forEach((g) => {
      tb.append(el('tr', { class: 'grp' }, el('td', { colspan: 8 }, g.name)));
      g.rows.forEach((r) => {
        const s = S[r.k];
        if (!s || !s.stats) return;
        const st = s.stats; const kind = s.kind; const scale = r.scale || 1;
        const lvl = kind === 'yield' ? pct(st.last, r.dp == null ? 2 : r.dp) : kind === 'spread' ? (r.asPct ? pct(st.last, 2) : `${signed(st.last * 100, 0)} bp`) : grouped(st.last * scale, r.dp == null ? 2 : r.dp, 'en-US');
        const fmt = (v) => {
          if (!isNum(v)) return el('td', { class: 'na' }, '–');
          const txt = kind === 'price' ? signed(v, 1, '%') : (kind === 'yield' || kind === 'spread') ? signed(v, 0, '') : signed(v, r.cdp == null ? 1 : r.cdp);
          const cl = r.color ? (v > 0 ? 'up' : v < 0 ? 'down' : null) : null;
          return el('td', { class: cl }, txt);
        };
        const lab = el('td', {}, r.label || s.name, s.stale ? el('span', { class: 'stalemark', title: 'Not refreshed at the latest update' }, ' *') : null);
        tb.append(el('tr', {}, lab, el('td', { class: 'lvl' }, lvl), el('td', { class: 'asofc' }, fmtShortDay(st.date)),
          fmt(st.d1), fmt(st.w1), fmt(st.m1), fmt(st.ytd), fmt(st.y1)));
      });
    });
    t.append(tb);
    return el('div', { class: 'tablewrap' }, t);
  }

  /* ------------------------------------------------------------------ page scaffolding */
  function block(id, title, lede, ...kids) {
    return el('section', { class: 'block', id }, el('h2', {}, title), lede ? el('p', { class: 'lede' }, lede) : null, ...kids);
  }
  function sub(title) { return el('h3', { class: 'subhead' }, title); }
  function tile(k, v, unit, d, chg, chgClass) {
    return el('div', { class: 'tile' }, el('div', { class: 'k' }, k),
      el('div', { class: 'v' }, v, unit ? el('small', {}, ' ' + unit) : null),
      el('div', { class: 'd' }, d || ''), chg ? el('div', { class: 'chg ' + (chgClass || '') }, chg) : null);
  }
  function tileRow(label, tiles) { return el('div', { class: 'tilegroup' }, el('div', { class: 'tg-label' }, label), el('div', { class: 'tiles' }, tiles)); }
  function staleNote(names) {
    if (!names || !names.length) return null;
    return el('div', { class: 'stale' }, `The latest refresh could not reach the source for: ${names.join(', ')}. Figures shown are from the last successful update.`);
  }
  const updown = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

  async function loadJSON(path) {
    const r = await fetch(ROOT + path, { cache: 'no-cache' });
    if (!r.ok) throw new Error(path + ': HTTP ' + r.status);
    return r.json();
  }

  async function boot(files, render, sections) {
    const m = document.getElementById('app');
    m.append(el('div', { class: 'skeleton' }));
    let data;
    try { data = await Promise.all(files.map((f) => loadJSON(f).catch((e) => { console.error(e); return null; }))); } catch (e) { data = []; }
    if (!data[0]) {
      chrome(null, null);
      m.replaceChildren(el('p', {}, 'The data could not be loaded right now. Please try again shortly.'));
      return;
    }
    const stamps = data.filter(Boolean).map((d) => d.generated_at).filter(Boolean).sort();
    const asOf = stamps.length ? `Updated ${fmtDay(lastOf(stamps).slice(0, 10))} · daily` : '';
    chrome(asOf, sections);
    m.replaceChildren();
    render(...data);
    if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) setTimeout(() => t.scrollIntoView(), 60); }
  }

  window.Macro = {
    ROOT, PAGE, C, MONTHS, el, toDate, fmtMonth, fmtDay, fmtShortDay, fmtCalQ, isNum, num, pct, signed, grouped, lastOf, valueAt,
    fromDate, shiftYears, rebase, chartCard, card, addChart, lineChart, columnChart, barChart, curveChart, table, marketTable,
    block, sub, tile, tileRow, staleNote, updown, boot,
  };
})();
