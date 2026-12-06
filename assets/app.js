/* india-macro front end.
   Every page is a static HTML shell (<body data-page="...">) that loads data/dashboard.json,
   built daily by scripts/build_data.py from MoSPI, RBI and DPIIT releases. Charts use
   Observable Plot (vendored in assets/vendor). */
(function () {
  'use strict';

  const ROOT = document.body.dataset.root || './';
  const PAGE = document.body.dataset.page || 'home';
  const NAV = [
    ['GDP', 'gdp/'], ['Labour', 'labour/'], ['Inflation', 'inflation/'],
    ['Financial', 'financial/'], ['External', 'external/'], ['Activity', 'activity/'], ['Sources', 'sources/'],
  ];
  const C = {
    blue: '#4472C4', orange: '#E07B2A', green: '#5F9E3B', red: '#B3261E', gray: '#8C8C8C',
    gold: '#C99700', purple: '#7B5EA7', navy: '#1E3A8A', teal: '#2A9D8F', ink: '#232323',
  };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];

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
  const $main = () => document.getElementById('app');
  const toDate = (p) => { // 'YYYY-MM' or 'YYYY-MM-DD'
    const [y, m, d] = p.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d || 1));
  };
  const fmtMonth = (p) => { const [y, m] = p.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
  const fmtMonthLong = (p) => { const [y, m] = p.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; };
  const fmtDay = (p) => { const [y, m, d] = p.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  const num = (v, dp = 1) => (v == null || isNaN(v) ? '–' : (+v).toFixed(dp));
  const pct = (v, dp = 1) => (v == null || isNaN(v) ? '–' : `${(+v).toFixed(dp)}%`);
  const signed = (v, dp = 1, unit = '') => (v == null || isNaN(v) ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(dp)}${unit}`);
  const grouped = (v, dp = 0) => (v == null ? '–' : (+v).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
  const lastOf = (a) => (a && a.length ? a[a.length - 1] : null);
  const valueAt = (series, period) => { const r = (series || []).find((x) => x[0] === period); return r ? r[1] : null; };
  const yearAgo = (p) => { const [y, m] = p.split('-'); return `${+y - 1}-${m}`; };
  const qRange = (p) => { // quarter ending 'YYYY-MM' -> 'Jul–Sep 2026'
    const [y, m] = p.split('-').map(Number); return `${MONTHS[m - 3]}–${MONTHS[m - 1]} ${y}`;
  };
  const fromDate = (series, start) => (series || []).filter((x) => x[0] >= start);

  /* ------------------------------------------------------------------ chrome */
  function chrome(asOf) {
    const brand = el('a', { class: 'brand', href: ROOT },
      el('span', { class: 'brand-mark', html: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="11" width="3" height="7" fill="#F4A940"/><rect x="7" y="7" width="3" height="11" fill="#fff"/><rect x="12" y="9" width="3" height="9" fill="#7FB069"/><path d="M2 9 L8 4 L12 6 L18 2" stroke="#fff" stroke-width="1.6" fill="none"/></svg>' }),
      'india-macro');
    const nav = el('nav', { class: 'main', 'aria-label': 'Sections' },
      NAV.map(([t, h]) => el('a', { href: ROOT + h, class: PAGE === h.replace('/', '') ? 'on' : null }, t)));
    const head = el('header', { class: 'top' }, el('div', { class: 'top-inner' }, brand,
      el('span', { class: 'asof', id: 'asof' }, asOf ? `Data as of ${asOf}` : ''), nav));
    document.body.prepend(head);
    document.body.append(el('footer', { class: 'site' }, el('div', { class: 'inner' },
      el('span', {}, 'india-macro — a running read on the Indian economy from official statistics: MoSPI (National Statistics Office), the Reserve Bank of India and DPIIT.'),
      el('a', { href: ROOT + 'sources/' }, 'Sources and methods'))));
  }

  /* ------------------------------------------------------------------ charts */
  const charts = []; // re-rendered on resize
  function card({ title, units, through, note, source, span2, id }) {
    const c = el('div', { class: 'card' + (span2 ? ' span2' : ''), id });
    c.append(el('h3', {}, title));
    c.append(el('div', { class: 'units' }, el('span', {}, units || ''), el('span', {}, through ? `Through ${through}` : '')));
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
      try { const node = draw(w); if (node) box.append(node); }
      catch (e) { console.error(e); box.append(el('div', { class: 'empty' }, 'Chart unavailable.')); }
    };
    charts.push(render);
    requestAnimationFrame(render);
  }

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => charts.forEach((r) => r()), 150);
  });

  /* A line chart of one or more series, labelled at their right ends (no legend box). */
  function lineChart(opts) {
    const { series, height = 300, yLabel, band, rules = [], vlines = [], step, yDomain, xStart, dp = 1, unit = '%', labelWidth = 120, dots } = opts;
    return (w) => {
      const data = [];
      const ends = [];
      for (const s of series) {
        const pts = (s.data || []).filter((d) => d[1] != null && (!xStart || d[0] >= xStart));
        // monthly series with a missing month: break the line rather than draw across the gap
        // Periodic series ('YYYY-MM' keys) with a missing period: break the line, don't bridge the gap.
        const mIdx = (p) => { const [y, mo] = p.split('-').map(Number); return y * 12 + mo; };
        const periodic = pts.length > 2 && pts.every((d) => d[0].length === 7) && opts.gaps !== false;
        const stepM = periodic ? Math.min(...pts.slice(1).map((d, i) => mIdx(d[0]) - mIdx(pts[i][0]))) : 0;
        const daily = pts.length > 2 && pts.every((d) => d[0].length === 10) && !step;
        let prev = null;
        pts.forEach((d) => {
          if ((periodic && prev && mIdx(d[0]) - mIdx(prev) > stepM) || (daily && prev && (toDate(d[0]) - toDate(prev)) > 31 * 864e5)) {
            data.push({ x: toDate(d[0]), y: NaN, k: s.name, p: d[0], gap: true });
          }
          data.push({ x: toDate(d[0]), y: +d[1], k: s.name, p: d[0] });
          prev = d[0];
        });
        if (pts.length) { const l = pts[pts.length - 1]; ends.push({ x: toDate(l[0]), y: +l[1], k: s.name, color: s.color, label: s.label === false ? null : `${s.short || s.name} ${num(l[1], dp)}${unit === '%' ? '' : ''}` }); }
      }
      if (!data.length) return el('div', { class: 'empty' }, 'No data yet.');
      const color = { domain: series.map((s) => s.name), range: series.map((s) => s.color) };
      // spread end labels so they don't overlap
      const real = data.filter((d) => !d.gap);
      const yExt = d3.extent(real, (d) => d.y);
      const lo = yDomain ? yDomain[0] : Math.min(yExt[0], ...(band || [Infinity]), ...rules);
      const hi = yDomain ? yDomain[1] : Math.max(yExt[1], ...(band || [-Infinity]), ...rules);
      const pxPerUnit = (height - 50) / ((hi - lo) || 1);
      const minGap = 13 / pxPerUnit;
      const sorted = ends.filter((e) => e.label).sort((a, b) => b.y - a.y);
      for (let i = 1; i < sorted.length; i++) if (sorted[i - 1].ly - sorted[i].y < minGap) sorted[i].ly = sorted[i - 1].ly - minGap;
      sorted.forEach((e) => { if (e.ly == null) e.ly = e.y; });
      for (let i = 1; i < sorted.length; i++) if (sorted[i - 1].ly - sorted[i].ly < minGap) sorted[i].ly = sorted[i - 1].ly - minGap;
      const marks = [];
      if (band) marks.push(Plot.rectY([{ y1: band[0], y2: band[1] }], { x1: d3.min(real, (d) => d.x), x2: d3.max(real, (d) => d.x), y1: 'y1', y2: 'y2', fill: '#2A9D8F', fillOpacity: 0.08 }));
      rules.forEach((r) => marks.push(Plot.ruleY([r], { stroke: r === 0 ? '#555' : '#999', strokeDasharray: r === 0 ? null : '3,3' })));
      vlines.forEach((v) => {
        marks.push(Plot.ruleX([toDate(v.at)], { stroke: '#999', strokeDasharray: '2,3' }));
        if (v.label) marks.push(Plot.text([v.label], { x: toDate(v.at), frameAnchor: 'top', dy: 2, dx: 4, textAnchor: 'start', fontSize: 10, fill: '#777' }));
      });
      marks.push(Plot.line(data, { x: 'x', y: 'y', z: 'k', stroke: 'k', strokeWidth: 2, curve: step ? 'step-after' : 'linear' }));
      if (dots) marks.push(Plot.dot(real, { x: 'x', y: 'y', fill: 'k', r: 2.2 }));
      marks.push(Plot.dot(ends, { x: 'x', y: 'y', fill: (d) => d.color, r: 3 }));
      marks.push(Plot.text(sorted, { x: 'x', y: 'ly', text: 'label', fill: (d) => d.color, textAnchor: 'start', dx: 7, fontSize: 11.5, fontWeight: 600 }));
      marks.push(Plot.tip(real, Plot.pointerX({ x: 'x', y: 'y', stroke: 'k', title: (d) => `${d.k}\n${d.p.length > 7 ? fmtDay(d.p) : fmtMonth(d.p)}: ${num(d.y, dp)}${unit}` })));
      return Plot.plot({
        width: w, height, marginLeft: 38, marginRight: labelWidth, marginTop: 14, marginBottom: 28,
        style: { fontFamily: 'Literata, Georgia, serif', fontSize: '11px', color: '#333', background: 'transparent' },
        x: { type: 'utc', label: null, ticks: Math.max(3, Math.floor(w / 110)) },
        y: { label: yLabel || null, grid: true, domain: yDomain, nice: !yDomain, ticks: 6 },
        color,
        marks,
      });
    };
  }

  /* Horizontal bars, one value per category. */
  function barChart({ rows, height, dp = 1, unit = '%', colorPos = C.blue, colorNeg = C.red, marginLeft = 230 }) {
    return (w) => {
      const data = rows.filter((r) => r[1] != null).map(([k, v]) => ({ k, v: +v }));
      if (!data.length) return el('div', { class: 'empty' }, 'No data yet.');
      const h = height || 26 * data.length + 40;
      const ml = Math.min(marginLeft, w * 0.5);
      return Plot.plot({
        width: w, height: h, marginLeft: ml, marginRight: 46, marginTop: 8, marginBottom: 26,
        style: { fontFamily: 'Literata, Georgia, serif', fontSize: '11.5px', background: 'transparent' },
        x: { label: null, grid: true, nice: true },
        y: { label: null, domain: data.map((d) => d.k), tickFormat: (t) => (t.length > ml / 6.2 ? t.slice(0, Math.floor(ml / 6.2) - 1) + '…' : t) },
        marks: [
          Plot.barX(data, { y: 'k', x: 'v', fill: (d) => (d.v < 0 ? colorNeg : colorPos) }),
          Plot.ruleX([0], { stroke: '#555' }),
          Plot.text(data.filter((d) => d.v >= 0), { y: 'k', x: 'v', text: (d) => `${num(d.v, dp)}${unit}`, textAnchor: 'start', dx: 4, fontSize: 11 }),
          Plot.text(data.filter((d) => d.v < 0), { y: 'k', x: 'v', text: (d) => `${num(d.v, dp)}${unit}`, textAnchor: 'end', dx: -4, fontSize: 11 }),
          Plot.tip(data, Plot.pointerY({ y: 'k', x: 'v', title: (d) => `${d.k}: ${num(d.v, dp)}${unit}` })),
        ],
      });
    };
  }

  /* Points connected by a line, on a numeric x axis (the yield curve). */
  function curveChart({ pts, height = 280, xLabel }) {
    return (w) => {
      if (!pts.length) return el('div', { class: 'empty' }, 'No data yet.');
      return Plot.plot({
        width: w, height, marginLeft: 40, marginRight: 30, marginTop: 14, marginBottom: 40,
        style: { fontFamily: 'Literata, Georgia, serif', fontSize: '11px', background: 'transparent' },
        x: { label: xLabel, type: 'log', domain: [0.2, 40], ticks: [0.25, 0.5, 1, 2, 5, 10, 20, 30], tickFormat: (t) => (t < 1 ? `${Math.round(t * 12)}m` : `${t}y`), grid: false },
        y: { label: null, grid: true, nice: true },
        marks: [
          Plot.line(pts, { x: 'x', y: 'y', stroke: C.blue, strokeWidth: 2 }),
          Plot.dot(pts, { x: 'x', y: 'y', fill: C.blue, r: 3.5 }),
          Plot.text(pts, { x: 'x', y: 'y', text: (d) => `${d.y.toFixed(2)}%`, dy: -11, fontSize: 10.5 }),
          Plot.tip(pts, Plot.pointerX({ x: 'x', y: 'y', title: (d) => `${d.name}: ${d.y.toFixed(2)}%` })),
        ],
      });
    };
  }

  /* ------------------------------------------------------------------ tables */
  function table({ caption, head, rows, totalRowIndex, numericDp }) {
    const t = el('table', { class: 'bt' });
    if (caption) t.append(el('caption', {}, caption));
    t.append(el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))));
    const tb = el('tbody');
    rows.forEach((r, i) => {
      const tr = el('tr', { class: i === totalRowIndex ? 'total' : null });
      r.forEach((c, j) => {
        let text = c;
        let cls = null;
        if (j > 0 && typeof c === 'number') { text = num(c, numericDp == null ? 1 : numericDp); if (c < 0) cls = 'neg'; }
        if (c == null) text = '–';
        tr.append(el('td', { class: cls }, text));
      });
      tb.append(tr);
    });
    t.append(tb);
    return el('div', { class: 'tablewrap' }, t);
  }

  /* ------------------------------------------------------------------ page scaffolding */
  function pageHead(title, blurb, sub) {
    const h = el('div', { class: 'page-head' }, el('h1', {}, title), blurb ? el('p', {}, blurb) : null);
    if (sub) h.append(el('div', { class: 'subnav' }, sub.map(([t, id]) => el('a', { href: '#' + id }, t))));
    return h;
  }
  function block(id, title, lede, ...kids) {
    return el('section', { class: 'block', id }, el('h2', {}, title), lede ? el('p', { class: 'lede' }, lede) : null, ...kids);
  }
  function chartCard(opts, draw) {
    const { card: c, box } = card(opts);
    addChart(box, draw);
    return c;
  }
  function staleNote(D, names) {
    const bad = names.filter((n) => D.status && D.status[n] && !D.status[n].ok);
    if (!bad.length) return null;
    return el('div', { class: 'stale' }, `The latest refresh could not reach the source for: ${bad.join(', ')}. Figures shown are from the last successful update.`);
  }

  /* ------------------------------------------------------------------ derived series */
  function monthlyRepo(repoHist, months) {
    // repo rate in force at the end of each month in `months`
    const h = repoHist.map(([d, v]) => [d, v]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return months.map((m) => {
      const [y, mo] = m.split('-').map(Number);
      const end = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
      let v = null;
      for (const [d, r] of h) if (d <= end) v = r;
      return [m, v];
    });
  }
  function repoDaily(repoHist, endDate) {
    const pts = repoHist.map(([d, v]) => [d, v]);
    if (pts.length && endDate > pts[pts.length - 1][0]) pts.push([endDate, pts[pts.length - 1][1]]);
    return pts;
  }
  function plfsSeries(S, ind, age, gender, sector) {
    return ((S.plfs || {}).monthly || {})[ind]?.[`${age}|${gender}|${sector}`] || [];
  }
  function gsec10(cur) {
    // The benchmark closest to 10 years out
    const gs = (cur && cur.gsecs) || [];
    if (!gs.length) return null;
    const target = new Date().getUTCFullYear() + 10;
    return gs.reduce((a, b) => (Math.abs(b.maturity_year - target) < Math.abs(a.maturity_year - target) ? b : a));
  }

  /* ================================================================== PAGES */

  function renderHome(D) {
    const S = D.sections;
    const m = $main();
    const gdp = S.gdp || {}, cpi = S.cpi || {}, rbiS = S.rbi || {}, cur = rbiS.current || {};
    const gNew = gdp.growth_new || [];
    const gL = lastOf(gNew);
    const cL = lastOf(cpi.headline);
    const food = (cpi.divisions || {})['Food and beverages'] || [];
    const ur = plfsSeries(S, 'ur', '15 years and above', 'person', 'rural + urban');
    const urL = lastOf(ur);
    const iipG = ((S.iip || {}).new || {})['General|General index'] || [];
    const iipL = lastOf(iipG);
    const wpiH = ((S.wpi || {}).new || {})['WPI (all commodities)'] || [];
    const wpiL = lastOf(wpiH);
    const g10 = gsec10(cur);
    const fx = rbiS.usdinr || [];
    const fxL = lastOf(fx);
    const yStart = fxL ? fx.filter((d) => d[0] < `${fxL[0].slice(0, 4)}-01-01`).pop() : null;
    const fxYtd = fxL && yStart ? (fxL[1] / yStart[1] - 1) * 100 : null;
    const ext = S.external || {}; const bank = S.banking || {};
    const resL = lastOf(ext.reserves); const resP = (ext.reserves || []).length > 1 ? ext.reserves[ext.reserves.length - 2] : null;
    const resWk = resL && resP ? resL[1] - resP[1] : null;
    const caL = lastOf(ext.bop); const svL = lastOf(ext.services); const bkL = lastOf(bank.banks);

    const tile = (k, v, unit, d, chg, chgClass) => el('div', { class: 'tile' }, el('div', { class: 'k' }, k),
      el('div', { class: 'v' }, v, unit ? el('small', {}, ' ' + unit) : null),
      el('div', { class: 'd' }, d || ''), chg ? el('div', { class: 'chg ' + (chgClass || '') }, chg) : null);

    const tiles = el('div', { class: 'tiles' },
      tile('Real GDP', gL ? pct(gL[2]) : '–', 'y/y', gL ? `${gL[1]} (${qRange(gL[0])})` : ''),
      tile('CPI inflation', cL ? pct(cL[1]) : '–', 'y/y', cL ? fmtMonth(cL[0]) : ''),
      tile('Food & beverages CPI', lastOf(food) ? pct(lastOf(food)[1]) : '–', 'y/y', lastOf(food) ? fmtMonth(lastOf(food)[0]) : ''),
      tile('WPI inflation', wpiL ? pct(wpiL[1]) : '–', 'y/y', wpiL ? fmtMonth(wpiL[0]) : ''),
      tile('Unemployment', urL ? pct(urL[1]) : '–', '', urL ? `${fmtMonth(urL[0])} · PLFS, 15+` : ''),
      tile('Industrial output', iipL ? pct(iipL[1]) : '–', 'y/y', iipL ? `${fmtMonth(iipL[0])} · IIP` : ''),
      tile('Policy repo rate', cur.repo != null ? pct(cur.repo, 2) : '–', '', `SDF ${pct(cur.sdf, 2)} · MSF ${pct(cur.msf, 2)}`),
      tile('Real repo rate', cur.repo != null && cL ? pct(cur.repo - cL[1], 1) : '–', '', 'Repo minus latest CPI y/y'),
      tile(g10 ? `G-sec ${g10.maturity_year}` : 'G-sec yield', g10 ? pct(g10.yield, 2) : '–', '', g10 ? `${g10.name} · ${cur.gsec_date ? fmtDay(cur.gsec_date) : ''}` : ''),
      tile('91-day T-bill', cur.tbill_91 != null ? pct(cur.tbill_91, 2) : '–', '', 'Cut-off, last auction'),
      tile('Rupee', fxL ? num(fxL[1], 2) : '–', '₹ per $', fxL ? fmtDay(fxL[0]) : '', fxYtd != null ? `${signed(fxYtd, 1, '%')} YTD (+ = weaker ₹)` : null, fxYtd > 0 ? 'down' : 'up'),
      tile('Nifty 50', cur.nifty != null ? grouped(cur.nifty, 0) : '–', '', cur.equity_date ? fmtDay(cur.equity_date) : ''),
      tile('Forex reserves', resL ? `$${num(resL[1] / 1000, 1)}` : '–', 'bn', resL ? `Week of ${fmtDay(resL[0])}` : '', resWk != null ? `${signed(resWk / 1000, 1, '')} bn on the week` : null, resWk >= 0 ? 'up' : 'down'),
      tile('Import cover', ext.import_cover_months != null ? num(ext.import_cover_months, 1) : '–', 'months', 'Reserves ÷ monthly imports of goods and services'),
      tile('Current account', caL && caL.ca_pct_gdp != null ? pct(caL.ca_pct_gdp) : '–', 'of GDP', caL ? `${caL.label} · US$ ${num(caL.current_account, 1)} bn` : ''),
      tile('Services exports', svL && svL[3] != null ? pct(svL[3]) : '–', 'y/y', svL ? `${fmtMonth(svL[0])} · US$ ${num(svL[1] / 1000, 1)} bn` : ''),
      tile('Bank credit', bkL ? pct(bkL[1]) : '–', 'y/y', bkL ? `Fortnight to ${fmtDay(bkL[0])}` : ''),
      tile('Bank deposits', bkL ? pct(bkL[3]) : '–', 'y/y', bkL ? `Fortnight to ${fmtDay(bkL[0])}` : ''));
    m.append(block('key', 'Key Indicators', null, tiles,
      el('p', { class: 'foot-note' }, 'Growth and inflation rates are year-on-year: Indian agencies do not publish seasonally adjusted quarter-on-quarter or month-on-month rates. Rates, yields and the rupee are from the RBI and FBIL.')));
    const st = staleNote(D, Object.keys(S));
    if (st) m.append(st);

    // ---- four questions
    const q = (title, rows, blurb, link, label) => el('div', { class: 'qcard' }, el('h3', {}, title),
      rows.filter(Boolean).map(([a, b]) => el('div', { class: 'qrow' }, el('span', {}, a), el('b', {}, b))),
      el('p', {}, blurb), el('a', { class: 'go', href: ROOT + link }, label + ' →'));
    const cpiPrev3 = (cpi.headline || []).slice(-3).map((d) => d[1]);
    const avg3 = cpiPrev3.length === 3 ? cpiPrev3.reduce((a, b) => a + b, 0) / 3 : null;
    const urYA = urL ? valueAt(ur, yearAgo(urL[0])) : null;
    const yUr = plfsSeries(S, 'ur', '15-29 years', 'person', 'urban');
    const pfce = (gdp.components || {})['Private consumption (PFCE)'] || [];
    const gfcf = (gdp.components || {})['Fixed investment (GFCF)'] || [];
    const prevQ = gNew.length > 1 ? gNew[gNew.length - 2] : null;
    const repoYA = (() => {
      const h = rbiS.repo_history || []; if (!h.length) return null;
      const t = new Date(); t.setUTCFullYear(t.getUTCFullYear() - 1); const iso = t.toISOString().slice(0, 10);
      let v = null; for (const [d, r] of h) if (d <= iso) v = r; return v;
    })();
    m.append(block('questions', 'The Economy in Four Questions', null, el('div', { class: 'grid2' },
      q('Is inflation inside the RBI’s 2–6% band?', [
        cL && ['CPI inflation, ' + fmtMonth(cL[0]), pct(cL[1])],
        avg3 != null && ['Average of the last three months', pct(avg3)],
        lastOf(food) && ['Food and beverages', pct(lastOf(food)[1])],
        wpiL && ['Wholesale prices (WPI)', pct(wpiL[1])],
      ], 'The RBI’s target is 4% CPI inflation, with a tolerance band of 2 to 6%. Food is volatile and has a large weight in India’s CPI; wholesale prices show pressure further up the supply chain.', 'inflation/', 'Inflation'),
      q('Is growth holding up?', [
        gL && ['Real GDP, ' + gL[1], pct(gL[2]) + ' y/y'],
        prevQ && ['Previous quarter, ' + prevQ[1], pct(prevQ[2]) + ' y/y'],
        lastOf(pfce) && ['Private consumption', pct(lastOf(pfce)[2]) + ' y/y'],
        lastOf(gfcf) && ['Fixed investment', pct(lastOf(gfcf)[2]) + ' y/y'],
      ], 'Real growth on the 2022-23 base. Private consumption is a little over half of GDP; fixed investment about a third.', 'gdp/', 'GDP'),
      q('Is the labour market tightening?', [
        urL && ['Unemployment rate, ' + fmtMonth(urL[0]), pct(urL[1])],
        urYA != null && ['A year earlier', pct(urYA)],
        lastOf(yUr) && ['Urban youth (15–29)', pct(lastOf(yUr)[1])],
        lastOf(plfsSeries(S, 'lfpr', '15 years and above', 'person', 'rural + urban')) && ['Labour force participation', pct(lastOf(plfsSeries(S, 'lfpr', '15 years and above', 'person', 'rural + urban'))[1])],
      ], 'Monthly PLFS estimates (current weekly status) start in April 2025, so there is little history yet; the quarterly urban series runs back to 2018.', 'labour/', 'Labour'),
      q('How tight is monetary policy?', [
        cur.repo != null && ['Policy repo rate', pct(cur.repo, 2)],
        repoYA != null && ['A year ago', pct(repoYA, 2)],
        cur.repo != null && cL && ['Real repo rate (ex post)', pct(cur.repo - cL[1], 2)],
        g10 && cur.repo != null && [`G-sec ${g10.maturity_year} minus repo`, signed((g10.yield - cur.repo) * 100, 0, ' bp')],
      ], 'The real repo rate subtracts the latest year-on-year CPI inflation from the policy rate; it is backward-looking. The slope from the repo rate to the long bond hints at where the market expects policy to go.', 'financial/', 'Financial'))));

    // ---- hero charts
    const hero = el('div', { class: 'grid2' });
    hero.append(chartCard({ title: 'Real GDP Growth', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', note: 'The 2011-12 base series ended with Q2 FY26; the 2022-23 base series begins in FY24 (growth rates need a year of the new base).', source: 'MoSPI, National Accounts.' },
      lineChart({ series: [{ name: '2022-23 base', data: gNew.map((d) => [d[0], d[2]]), color: C.blue }, { name: '2011-12 base', data: (gdp.growth_old || []).filter((d) => d[0] >= '2015-01').map((d) => [d[0], d[2]]), color: C.gray }], rules: [0] })));
    hero.append(chartCard({ title: 'CPI Inflation', units: 'Percent change from a year earlier', through: cL ? fmtMonth(cL[0]) : '', note: 'Shaded: the RBI’s 2–6% tolerance band around the 4% target. Before 2025, the official back series linked to base 2024.', source: 'MoSPI, Consumer Price Index.' },
      lineChart({ series: [{ name: 'CPI', data: cpi.headline || [], color: C.blue }, { name: 'Food & bev.', data: food, color: C.orange }], band: [2, 6], rules: [4], xStart: '2016-01' })));
    hero.append(chartCard({ title: 'Unemployment Rate', units: 'Percent of labour force, ages 15+, current weekly status', through: urL ? fmtMonth(urL[0]) : '', note: 'Monthly PLFS estimates began in April 2025.', source: 'MoSPI, Periodic Labour Force Survey.' },
      lineChart({ series: [
        { name: 'Urban', data: plfsSeries(S, 'ur', '15 years and above', 'person', 'urban'), color: C.orange },
        { name: 'All India', data: ur, color: C.blue },
        { name: 'Rural', data: plfsSeries(S, 'ur', '15 years and above', 'person', 'rural'), color: C.green }], dots: true })));
    const today = (D.generated_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    hero.append(chartCard({ title: 'Policy Repo Rate', units: 'Percent', through: fmtDay(today), source: 'Reserve Bank of India, monetary policy decisions.' },
      lineChart({ series: [{ name: 'Repo rate', data: repoDaily(rbiS.repo_history || [], today).filter((d) => d[0] >= '2015-01-01'), color: C.navy }], step: true, dp: 2, xStart: '2015-01-01' })));
    m.append(block('charts', 'The Big Picture', null, hero));
  }

  function renderGDP(D) {
    const S = D.sections; const g = S.gdp || {}; const m = $main();
    m.append(pageHead('GDP', 'Quarterly national accounts from MoSPI’s National Statistics Office. India publishes quarterly GDP in levels and year-on-year growth only; there is no official seasonally adjusted series, so every rate here compares a quarter with the same quarter a year earlier. Quarters are Indian fiscal quarters (Q1 = April–June).',
      [['Growth', 'growth'], ['Demand', 'demand'], ['Sectors', 'sectors'], ['Prices', 'prices']]));
    const st = staleNote(D, ['gdp']); if (st) m.append(st);
    const gNew = g.growth_new || []; const gL = lastOf(gNew);
    m.append(block('growth', 'GDP Growth', 'The national accounts moved to a 2022-23 base in February 2026. The new series is not yet linked back before 2022-23, so the old 2011-12 base series is shown for history; where they overlap the two differ, and the new one is the official estimate.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Real GDP Growth', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', source: 'MoSPI, National Accounts (base 2022-23 and 2011-12).' },
          lineChart({ series: [{ name: '2022-23 base', data: gNew.map((d) => [d[0], d[2]]), color: C.blue }, { name: '2011-12 base', data: (g.growth_old || []).map((d) => [d[0], d[2]]), color: C.gray }], rules: [0], xStart: '2013-01', dots: false })),
        chartCard({ title: 'Nominal GDP Growth', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', note: 'Nominal growth drives tax revenue and the debt ratio.', source: 'MoSPI, National Accounts.' },
          lineChart({ series: [{ name: '2022-23 base', data: gNew.map((d) => [d[0], d[3]]), color: C.blue }, { name: '2011-12 base', data: (g.growth_old || []).map((d) => [d[0], d[3]]), color: C.gray }], rules: [0], xStart: '2013-01' })))));

    // demand
    const comps = g.components || {};
    const names = Object.keys(comps);
    const q4 = (comps[names[0]] || []).slice(-5);
    const demandTable = table({
      caption: 'Real growth by component (percent change from a year earlier) and share of nominal GDP',
      head: ['Component', ...q4.map((r) => r[1]), 'Share of GDP, ' + (lastOf(q4) ? lastOf(q4)[1] : '')],
      rows: names.map((n) => { const s = comps[n].slice(-5); return [n, ...s.map((r) => r[2]), lastOf(s) ? lastOf(s)[3] : null]; })
        .concat([['Real GDP', ...q4.map((r) => valueAt(gNew.map((x) => [x[0], x[2]]), r[0])), null]]),
      totalRowIndex: names.length,
    });
    m.append(block('demand', 'Demand', 'Expenditure components at constant prices. Shares use current prices and need not sum to 100: change in stocks, valuables and discrepancies are left out.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Consumption and Investment', units: 'Real, percent change from a year earlier', through: gL ? gL[1] : '', source: 'MoSPI, National Accounts; India-macro calculations from levels.' },
          lineChart({ series: [
            { name: 'Private consumption', short: 'Consumption', data: (comps['Private consumption (PFCE)'] || []).map((r) => [r[0], r[2]]), color: C.blue },
            { name: 'Fixed investment', short: 'Investment', data: (comps['Fixed investment (GFCF)'] || []).map((r) => [r[0], r[2]]), color: C.orange },
            { name: 'Government consumption', short: 'Government', data: (comps['Government consumption (GFCE)'] || []).map((r) => [r[0], r[2]]), color: C.green }], rules: [0], dots: true })),
        chartCard({ title: 'Exports and Imports', units: 'Real, percent change from a year earlier', through: gL ? gL[1] : '', source: 'MoSPI, National Accounts; India-macro calculations from levels.' },
          lineChart({ series: [
            { name: 'Exports', data: (comps['Exports'] || []).map((r) => [r[0], r[2]]), color: C.blue },
            { name: 'Imports', data: (comps['Imports'] || []).map((r) => [r[0], r[2]]), color: C.red }], rules: [0], dots: true })),
        el('div', { class: 'card span2' }, demandTable,
          el('div', { class: 'src' }, 'Source: MoSPI, National Accounts (base 2022-23); growth rates computed from constant-price levels.')))));

    // sectors
    const qs = g.gva_quarters || []; const gva = g.gva || [];
    const lastQ = lastOf(qs);
    const short = (s) => s.replace('Agriculture, Livestock, Forestry and Fishing', 'Agriculture, forestry & fishing')
      .replace('Electricity, Gas, Water Supply & Other Utility Services', 'Electricity, gas, water & utilities')
      .replace('Trade, Hotels, Transport, Communication & Services Related to Broadcasting', 'Trade, hotels, transport & communication')
      .replace('Financial, Real Estate & Professional Services', 'Financial, real estate & professional')
      .replace('Public Administration, Defence & Other Services', 'Public administration, defence & other')
      .replace('Total Gross Value Added', 'Total GVA').replace('Mining and Quarrying', 'Mining & quarrying');
    const k5 = qs.slice(-5);
    m.append(block('sectors', 'Output by Sector', 'Gross value added at constant prices, by industry.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Real GVA Growth by Sector', units: 'Percent change from a year earlier', through: lastQ ? lastQ[1] : '', source: 'MoSPI, National Accounts (base 2022-23).' },
          barChart({ rows: gva.filter(([n]) => n !== 'Total Gross Value Added').map(([n, v]) => [short(n), lastOf(v)]).concat([['Total GVA', lastOf((gva.find(([n]) => n === 'Total Gross Value Added') || [null, []])[1])]]) })),
        el('div', { class: 'card' }, table({
          caption: 'Real GVA growth, last five quarters (percent, y/y)',
          head: ['Sector', ...k5.map((x) => x[1])],
          rows: gva.map(([n, v]) => [short(n), ...v.slice(-5)]),
          totalRowIndex: gva.length - 1,
        }), el('div', { class: 'src' }, 'Source: MoSPI, National Accounts (base 2022-23).')))));

    // prices
    m.append(block('prices', 'GDP Prices', 'The implicit GDP deflator is the ratio of nominal to real GDP. It weights wholesale and producer prices more heavily than the CPI does.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'GDP Deflator and CPI Inflation', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', source: 'MoSPI, National Accounts and CPI; India-macro calculation of the deflator.' },
          lineChart({ series: [{ name: 'GDP deflator', short: 'Deflator', data: (g.deflator || []).map((d) => [d[0], d[2]]), color: C.purple },
            { name: 'CPI (quarter average)', short: 'CPI', data: quarterAvg((S.cpi || {}).headline || [], (g.deflator || []).map((d) => d[0])), color: C.blue }], rules: [0], dots: true })))));
  }

  function quarterAvg(monthly, quarterEnds) {
    const idx = Object.fromEntries(monthly);
    return quarterEnds.map((qe) => {
      const [y, mo] = qe.split('-').map(Number);
      const ms = [0, 1, 2].map((k) => { const d = new Date(Date.UTC(y, mo - 1 - k, 1)); return d.toISOString().slice(0, 7); });
      const v = ms.map((x) => idx[x]);
      return [qe, v.every((x) => x != null) ? +(v.reduce((a, b) => a + b, 0) / 3).toFixed(2) : null];
    });
  }

  function renderLabour(D) {
    const S = D.sections; const m = $main();
    m.append(pageHead('Labour', 'The Periodic Labour Force Survey (PLFS) from MoSPI. Since January 2025 the survey produces monthly all-India estimates, published from April 2025; the quarterly bulletin covered urban areas only until 2025 and now includes rural areas. All rates use the current weekly status (activity in the past seven days).',
      [['Unemployment', 'unemployment'], ['Participation', 'participation'], ['Longer history', 'history']]));
    const st = staleNote(D, ['plfs']); if (st) m.append(st);
    const P = (ind, age, g, s) => plfsSeries(S, ind, age, g, s);
    const urAll = P('ur', '15 years and above', 'person', 'rural + urban');
    const thr = lastOf(urAll) ? fmtMonth(lastOf(urAll)[0]) : '';
    m.append(block('unemployment', 'Unemployment', 'Monthly estimates; months the survey did not publish are left as gaps.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Unemployment Rate by Area', units: 'Percent of labour force, ages 15+', through: thr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [
            { name: 'Urban', data: P('ur', '15 years and above', 'person', 'urban'), color: C.orange },
            { name: 'All India', data: urAll, color: C.blue },
            { name: 'Rural', data: P('ur', '15 years and above', 'person', 'rural'), color: C.green }], dots: true })),
        chartCard({ title: 'Youth Unemployment', units: 'Percent of labour force, ages 15–29', through: thr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [
            { name: 'Urban', data: P('ur', '15-29 years', 'person', 'urban'), color: C.orange },
            { name: 'All India', data: P('ur', '15-29 years', 'person', 'rural + urban'), color: C.blue },
            { name: 'Rural', data: P('ur', '15-29 years', 'person', 'rural'), color: C.green }], dots: true })),
        chartCard({ title: 'Unemployment by Sex', units: 'Percent of labour force, ages 15+, all India', through: thr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [
            { name: 'Female', data: P('ur', '15 years and above', 'female', 'rural + urban'), color: C.purple },
            { name: 'Male', data: P('ur', '15 years and above', 'male', 'rural + urban'), color: C.navy }], dots: true })),
        chartCard({ title: 'Urban Unemployment by Sex', units: 'Percent of labour force, ages 15+, urban', through: thr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [
            { name: 'Female', data: P('ur', '15 years and above', 'female', 'urban'), color: C.purple },
            { name: 'Male', data: P('ur', '15 years and above', 'male', 'urban'), color: C.navy }], dots: true })))));
    m.append(block('participation', 'Participation and Employment', 'The labour force participation rate (LFPR) is the share of the population working or looking for work; the worker population ratio (WPR) is the share employed.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Labour Force Participation Rate', units: 'Percent of population, ages 15+, all India', through: thr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [
            { name: 'Male', data: P('lfpr', '15 years and above', 'male', 'rural + urban'), color: C.navy },
            { name: 'All', data: P('lfpr', '15 years and above', 'person', 'rural + urban'), color: C.blue },
            { name: 'Female', data: P('lfpr', '15 years and above', 'female', 'rural + urban'), color: C.purple }], dots: true })),
        chartCard({ title: 'Worker Population Ratio', units: 'Percent of population, ages 15+, all India', through: thr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [
            { name: 'Male', data: P('wpr', '15 years and above', 'male', 'rural + urban'), color: C.navy },
            { name: 'All', data: P('wpr', '15 years and above', 'person', 'rural + urban'), color: C.blue },
            { name: 'Female', data: P('wpr', '15 years and above', 'female', 'rural + urban'), color: C.purple }], dots: true })))));
    const Q = (S.plfs || {}).quarterly_ur || {};
    const qThr = lastOf(Q['15 years and above|person|urban']);
    m.append(block('history', 'Urban Unemployment Since 2018', 'The quarterly PLFS bulletin is the longest consistent series on current weekly status. It covered urban areas only until the 2025 redesign; the design change in 2025 may make recent quarters not strictly comparable with earlier ones.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Urban Unemployment Rate, Quarterly', units: 'Percent of labour force, urban', through: qThr ? fmtMonth(qThr[0]) : '', note: 'Quarters plotted at their final month. The spike in 2020 is the Covid-19 lockdown. Apr–Jun 2019 is omitted for ages 15+: MoSPI’s database repeats the ages 15–29 figures there. Jan–Mar 2025 was not published (survey redesign).', source: 'MoSPI, PLFS quarterly bulletin.' },
          lineChart({ series: [
            { name: 'Ages 15–29', data: Q['15-29 years|person|urban'] || [], color: C.orange },
            { name: 'Ages 15+', data: Q['15 years and above|person|urban'] || [], color: C.blue }] })),
        chartCard({ title: 'Urban Unemployment by Sex, Quarterly', units: 'Percent of labour force, urban, ages 15+', through: qThr ? fmtMonth(qThr[0]) : '', source: 'MoSPI, PLFS quarterly bulletin.' },
          lineChart({ series: [
            { name: 'Female', data: Q['15 years and above|female|urban'] || [], color: C.purple },
            { name: 'Male', data: Q['15 years and above|male|urban'] || [], color: C.navy }] })))));
  }

  function renderInflation(D) {
    const S = D.sections; const c = S.cpi || {}; const w = S.wpi || {}; const m = $main();
    m.append(pageHead('Inflation', 'Consumer prices from MoSPI’s CPI (base 2024=100, launched February 2026, with an official back series from 2013) and wholesale prices from DPIIT’s Office of the Economic Adviser (WPI, base 2022-23). The RBI’s mandate is 4% CPI inflation within a 2–6% band.',
      [['Consumer prices', 'cpi'], ['Components', 'components'], ['Wholesale prices', 'wpi']]));
    const st = staleNote(D, ['cpi', 'wpi']); if (st) m.append(st);
    const cL = lastOf(c.headline); const thr = cL ? fmtMonth(cL[0]) : '';
    const dv = c.divisions || {};
    m.append(block('cpi', 'Consumer Prices', null,
      el('div', { class: 'grid2' },
        chartCard({ title: 'CPI Inflation and the RBI Target', units: 'Percent change from a year earlier', through: thr, note: 'Shaded: the 2–6% tolerance band; dashed line: the 4% target. Months before January 2025 are MoSPI’s back series linked to base 2024.', source: 'MoSPI, Consumer Price Index.', span2: false },
          lineChart({ series: [{ name: 'CPI (combined)', short: 'CPI', data: c.headline || [], color: C.blue }], band: [2, 6], rules: [4], xStart: '2014-01' })),
        chartCard({ title: 'Rural and Urban CPI Inflation', units: 'Percent change from a year earlier', through: thr, source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [{ name: 'Rural', data: c.rural || [], color: C.green }, { name: 'Urban', data: c.urban || [], color: C.orange }], rules: [4], xStart: '2022-01' })),
        chartCard({ title: 'Food and Non-Food Pressures', units: 'Percent change from a year earlier', through: thr, note: 'Food and beverages carry about 37% of the 2024 CPI basket.', source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [
            { name: 'Food and beverages', short: 'Food & bev.', data: dv['Food and beverages'] || [], color: C.orange },
            { name: 'Housing and fuel', short: 'Housing & fuel', data: dv['Housing, water, electricity, gas and other fuels'] || [], color: C.gray },
            { name: 'Transport', data: dv['Transport'] || [], color: C.blue },
            { name: 'Restaurants and accommodation', short: 'Restaurants', data: dv['Restaurants and accommodation services'] || [], color: C.red }], rules: [0], xStart: '2022-01' })),
        chartCard({ title: 'Services-Heavy Components', units: 'Percent change from a year earlier', through: thr, source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [
            { name: 'Health', data: dv['Health'] || [], color: C.green },
            { name: 'Education', data: dv['Education services'] || [], color: C.purple },
            { name: 'Information and communication', short: 'Info. & comm.', data: dv['Information and communication'] || [], color: C.blue },
            { name: 'Personal care and miscellaneous', short: 'Personal care & misc.', data: dv['Personal care and miscellaneous'] || [], color: C.gold }], rules: [0], xStart: '2022-01' })))),
      el('p', { class: 'foot-note' }, 'Division indices on the 2024 base start in January 2025, so their year-on-year rates start in January 2026; MoSPI’s back series covers the all-India general index only. Personal care and miscellaneous includes gold and silver jewellery, which helps explain its double-digit rates.'));
    // components table, last six months
    const months = (c.headline || []).slice(-6).map((d) => d[0]);
    const rows = [['CPI (General)', ...months.map((p) => valueAt(c.headline, p))]]
      .concat(Object.entries(dv).map(([n, s]) => [n, ...months.map((p) => valueAt(s, p))]));
    m.append(block('components', 'CPI by Division', 'COICOP 2018 divisions of the 2024-base CPI, all India, rural and urban combined.',
      el('div', { class: 'card' }, table({ caption: 'Inflation by division (percent change from a year earlier)', head: ['Division', ...months.map(fmtMonth)], rows, totalRowIndex: 0 }),
        el('div', { class: 'src' }, 'Source: MoSPI, Consumer Price Index (base 2024=100). Official rates where published; otherwise computed from the index.'))));
    const wn = w.new || {}; const wL = lastOf(wn['WPI (all commodities)']);
    m.append(block('wpi', 'Wholesale Prices', 'The WPI was rebased to 2022-23 in June 2026, alongside new producer price indices. Year-on-year rates on the new base start in April 2024.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'WPI Inflation', units: 'Percent change from a year earlier', through: wL ? fmtMonth(wL[0]) : '', source: 'Office of the Economic Adviser, DPIIT (via MoSPI API).' },
          lineChart({ series: [{ name: '2022-23 base', data: wn['WPI (all commodities)'] || [], color: C.blue }, { name: '2011-12 base', data: w.old_headline || [], color: C.gray }], rules: [0], xStart: '2014-01' })),
        chartCard({ title: 'WPI by Major Group', units: 'Percent change from a year earlier', through: wL ? fmtMonth(wL[0]) : '', source: 'Office of the Economic Adviser, DPIIT (via MoSPI API).' },
          lineChart({ series: [
            { name: 'Fuel and power', short: 'Fuel & power', data: wn['Fuel and power'] || [], color: C.red },
            { name: 'Primary articles', short: 'Primary', data: wn['Primary articles'] || [], color: C.green },
            { name: 'Manufactured products', short: 'Manufactured', data: wn['Manufactured products'] || [], color: C.blue },
            { name: 'WPI food index', short: 'Food', data: wn['WPI food index'] || [], color: C.orange }], rules: [0] })))));
  }

  function renderFinancial(D) {
    const S = D.sections; const R = S.rbi || {}; const cur = R.current || {}; const m = $main();
    m.append(pageHead('Financial', 'Policy rates, government bond yields and the rupee from the Reserve Bank of India and Financial Benchmarks India (FBIL).',
      [['Policy', 'policy'], ['Bonds', 'bonds'], ['Rupee', 'fx'], ['Credit', 'credit'], ['Markets', 'markets']]));
    const st = staleNote(D, ['rbi', 'banking']); if (st) m.append(st);
    const today = (D.generated_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const cpiH = (S.cpi || {}).headline || [];
    const real = (() => {
      const months = cpiH.filter((d) => d[0] >= '2015-01').map((d) => d[0]);
      const rep = monthlyRepo(R.repo_history || [], months);
      return rep.map(([p, r], i) => [p, r != null ? +(r - valueAt(cpiH, p)).toFixed(2) : null]);
    })();
    m.append(block('policy', 'Monetary Policy', `The Monetary Policy Committee sets the repo rate. The standing deposit facility (SDF, ${pct(cur.sdf, 2)}) and the marginal standing facility (MSF, ${pct(cur.msf, 2)}) bound the overnight call rate.`,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Policy Repo Rate', units: 'Percent', through: fmtDay(today), note: 'History from MPC (and earlier RBI) policy decisions; changes after December 2026 are picked up from the RBI website.', source: 'Reserve Bank of India.' },
          lineChart({ series: [{ name: 'Repo rate', data: repoDaily(R.repo_history || [], today).filter((d) => d[0] >= '2015-01-01'), color: C.navy }], step: true, dp: 2, xStart: '2015-01-01' })),
        chartCard({ title: 'Real Policy Rate', units: 'Repo rate minus CPI inflation (year on year), percentage points', through: lastOf(real) ? fmtMonth(lastOf(real)[0]) : '', note: 'Ex post: uses realised inflation, not expected inflation. Repo rate at month-end.', source: 'RBI; MoSPI; India-macro calculation.' },
          lineChart({ series: [{ name: 'Real repo rate', short: 'Real repo', data: real, color: C.blue }], rules: [0], unit: ' pp' })))));
    // bonds
    const gs = (cur.gsecs || []).map((g) => ({ x: g.maturity_year - (+today.slice(0, 4)), y: g.yield, name: g.name }));
    const tb = [['91-day T-bill', cur.tbill_91, 0.25], ['182-day T-bill', cur.tbill_182, 0.5], ['364-day T-bill', cur.tbill_364, 1]].filter((d) => d[1] != null).map(([n, y, x]) => ({ x, y, name: n.replace('-day T-bill', '-day') }));
    const daily = R.daily || [];
    const g10 = gsec10(cur);
    const key = g10 ? `gsec_${g10.maturity_year}` : null;
    const g10hist = key ? daily.filter((d) => d[key] != null).map((d) => [d.date, d[key]]) : [];
    const bondKids = [chartCard({ title: 'Government Securities Yield Curve', units: 'Percent; years to maturity on a log scale', through: cur.gsec_date ? fmtDay(cur.gsec_date) : '', note: 'Benchmark G-sec yields as published on the RBI website (bonds maturing 2029, 2031, 2036, 2041 and 2056); T-bills are cut-off yields at the latest auction. Hover for names.', source: 'Reserve Bank of India.' },
      curveChart({ pts: tb.concat(gs).sort((a, b) => a.x - b.x), xLabel: null }))];
    if (g10hist.length >= 20) {
      bondKids.push(chartCard({ title: `${g10.name} Yield`, units: 'Percent', through: fmtDay(lastOf(g10hist)[0]), source: 'Reserve Bank of India (daily snapshots collected by india-macro).' },
        lineChart({ series: [{ name: g10.name, short: 'Yield', data: g10hist, color: C.blue }], dp: 2 })));
    } else {
      bondKids.push(el('div', { class: 'card' }, table({ caption: 'Benchmark yields and money-market rates', head: ['Instrument', 'Yield (%)'],
        rows: [['Policy repo rate', cur.repo], ['Call money, range', cur.call_low != null ? `${num(cur.call_low, 2)}–${num(cur.call_high, 2)}` : null],
          ['91-day T-bill', cur.tbill_91], ['182-day T-bill', cur.tbill_182], ['364-day T-bill', cur.tbill_364], ...(cur.gsecs || []).map((g) => [g.name, g.yield])], numericDp: 2 }),
      el('div', { class: 'note' }, `The RBI website shows only the latest yields, so india-macro records them each day; a history chart appears once enough days have been collected (${g10hist.length} so far).`),
      el('div', { class: 'src' }, 'Source: Reserve Bank of India.')));
    }
    m.append(block('bonds', 'Government Bonds', null, el('div', { class: 'grid2' }, bondKids)));
    // fx
    const fx = R.usdinr || []; const fxL = lastOf(fx);
    const fx1y = fxL ? fx.filter((d) => d[0] >= `${+fxL[0].slice(0, 4) - 1}${fxL[0].slice(4)}`) : [];
    m.append(block('fx', 'The Rupee', 'FBIL reference rate, rupees per US dollar: a rise means a weaker rupee.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Rupees per US Dollar', units: 'Reference rate', through: fxL ? fmtDay(fxL[0]) : '', note: 'The RBI’s reference rate archive has no rates from late July 2018 to April 2022, so the line breaks there.', source: 'FBIL, via the RBI reference rate archive.' },
          lineChart({ series: [{ name: 'INR per USD', short: '₹/$', data: fx, color: C.blue }], dp: 2, unit: '' })),
        chartCard({ title: 'Rupees per US Dollar, Past Year', units: 'FBIL reference rate', through: fxL ? fmtDay(fxL[0]) : '', source: 'FBIL, via the RBI reference rate archive.' },
          lineChart({ series: [{ name: 'INR per USD', short: '₹/$', data: fx1y, color: C.blue }], dp: 2, unit: '' })))));
    // credit and money
    const B = S.banking || {}; const bk = B.banks || []; const bkL = lastOf(bk);
    m.append(block('credit', 'Bank Credit and Money', 'Scheduled commercial banks’ business in India, fortnightly. Since December 2025 a fortnight ends on the 15th and the last day of each month. Growth from July 2024 onward is not affected by the HDFC–HDFC Bank merger of July 2023, which inflated rates in the year after it.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Bank Credit and Deposit Growth', units: 'Percent change from a year earlier', through: bkL ? fmtDay(bkL[0]) : '', note: 'Rates from July 2023 to June 2024 include the merger of HDFC Ltd. (a non-bank) with HDFC Bank.', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [
            { name: 'Non-food credit', short: 'Non-food credit', data: bk.map((r) => [r[0], r[2]]), color: C.blue },
            { name: 'Deposits', data: bk.map((r) => [r[0], r[3]]), color: C.green }], rules: [0], xStart: '2018-01-01', labelWidth: 130 })),
        chartCard({ title: 'Broad Money (M3) Growth', units: 'Percent change from a year earlier', through: lastOf(B.m3) ? fmtDay(lastOf(B.m3)[0]) : '', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [{ name: 'M3', data: (B.m3 || []).map((r) => [r[0], r[1]]), color: C.purple }], rules: [0], xStart: '2018-01-01' })))));
    // markets snapshot
    m.append(block('markets', 'Markets Snapshot', null, el('div', { class: 'grid2' },
      el('div', { class: 'card' }, table({ caption: 'Rates and reserve ratios', head: ['', 'Percent'],
        rows: [['Policy repo rate', cur.repo], ['Standing deposit facility', cur.sdf], ['Marginal standing facility', cur.msf], ['Bank rate', cur.bank_rate], ['Cash reserve ratio (CRR)', cur.crr], ['Statutory liquidity ratio (SLR)', cur.slr]], numericDp: 2 }),
      el('div', { class: 'src' }, 'Source: Reserve Bank of India.')),
      el('div', { class: 'card' }, table({ caption: 'Exchange rates and equities', head: ['', 'Level'],
        rows: [['₹ per US dollar', num(cur.usdinr, 4)], ['₹ per euro', num(cur.eurinr, 4)], ['₹ per pound', num(cur.gbpinr, 4)], ['₹ per 100 yen', num(cur.jpyinr100, 4)],
          ['S&P BSE Sensex', grouped(cur.sensex, 2)], ['Nifty 50', grouped(cur.nifty, 2)]] }),
      el('div', { class: 'src' }, `Source: FBIL reference rates (${cur.fx_date ? fmtDay(cur.fx_date) : ''}); index closes as shown on the RBI website (${cur.equity_date ? fmtDay(cur.equity_date) : ''}).`)))));
  }

  function renderExternal(D) {
    const S = D.sections; const E = S.external || {}; const m = $main();
    m.append(pageHead('External Sector', 'India’s balance of payments, foreign exchange reserves and trade in services from RBI releases, and monthly merchandise trade from the Commerce Ministry. Balance-of-payments figures are quarterly, in US dollars; quarters are Indian fiscal quarters.',
      [['Current account', 'ca'], ['Capital flows', 'flows'], ['Reserves', 'reserves'], ['Goods trade', 'goods'], ['Services trade', 'services']]));
    const st = staleNote(D, ['external', 'trade']); if (st) m.append(st);
    const bop = E.bop || []; const bL = lastOf(bop); const thr = bL ? bL.label : '';
    const qs = (key) => bop.filter((b) => b[key] != null).map((b) => [b.quarter_end, b[key]]);
    m.append(block('ca', 'Current Account', 'A negative balance is a deficit. Merchandise trade runs a large deficit; services exports and remittances (secondary income) offset much of it.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Current Account Balance', units: 'Percent of GDP', through: thr, note: 'Share of GDP as stated in each RBI release; quarters where a release gave none are left out.', source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [{ name: 'Current account', short: 'CA', data: qs('ca_pct_gdp'), color: C.blue }], rules: [0], dots: true })),
        chartCard({ title: 'Current Account Components', units: 'US$ billion, net, per quarter', through: thr, source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [
            { name: 'Services', data: qs('services'), color: C.green },
            { name: 'Secondary income (remittances)', short: 'Remittances etc.', data: qs('secondary_income'), color: C.teal },
            { name: 'Primary income', short: 'Primary income', data: qs('primary_income'), color: C.gold },
            { name: 'Goods', data: qs('goods'), color: C.red }], rules: [0], unit: '', labelWidth: 130 })),
        el('div', { class: 'card span2' }, table({ caption: 'Major items of the balance of payments (US$ billion, net)', head: ['', ...bop.slice(-5).map((b) => b.label + (b.status ? ` ${b.status}` : ''))],
          rows: [['Current account', 'current_account'], ['  Goods', 'goods'], ['  Services', 'services'], ['  Primary income', 'primary_income'], ['  Secondary income', 'secondary_income'],
            ['Current account, % of GDP', 'ca_pct_gdp'], ['Direct investment', 'fdi'], ['Portfolio investment', 'portfolio'], ['NRI deposits', 'nri_deposits'], ['ECBs to India', 'ecb'],
            ['Reserve assets (increase −)', 'reserve_change'], ['Errors and omissions', 'errors']].map(([lab, k]) => [lab, ...bop.slice(-5).map((b) => b[k] ?? null)]), totalRowIndex: 0 }),
          el('div', { class: 'note' }, 'P: preliminary; PR: partially revised. Each quarter shows its most recent release.'),
          el('div', { class: 'src' }, 'Source: RBI, Developments in India’s Balance of Payments (quarterly press releases).')))));
    m.append(block('flows', 'Capital Flows', 'Net inflows (+) and outflows (−) on the financial account. A rise in reserves is recorded as a negative entry.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Foreign Investment', units: 'US$ billion, net, per quarter', through: thr, note: 'RBI releases before 2023 did not break these flows out in their main table, so the series start in 2023.', source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [{ name: 'Direct investment', short: 'FDI', data: qs('fdi'), color: C.blue }, { name: 'Portfolio investment', short: 'Portfolio', data: qs('portfolio'), color: C.orange }], rules: [0], unit: '' })),
        chartCard({ title: 'Debt Flows and Reserves', units: 'US$ billion, net, per quarter', through: thr, source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [{ name: 'NRI deposits', data: qs('nri_deposits'), color: C.purple }, { name: 'ECBs', data: qs('ecb'), color: C.gold },
            { name: 'Reserve assets', short: 'Reserves (rise −)', data: qs('reserve_change'), color: C.gray }], rules: [0], unit: '', labelWidth: 130 })))));
    const R = E.reserves || []; const rL = lastOf(R);
    m.append(block('reserves', 'Foreign Exchange Reserves', E.import_cover_months != null ? `Reserves cover about ${num(E.import_cover_months, 1)} months of imports of goods and services (imports averaged over ${E.import_cover_basis}).` : null,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Foreign Exchange Reserves', units: 'US$ billion, end of week', through: rL ? fmtDay(rL[0]) : '', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [{ name: 'Total', data: R.map((r) => [r[0], r[1] != null ? r[1] / 1000 : null]), color: C.navy },
            { name: 'Foreign currency assets', short: 'FCA', data: R.map((r) => [r[0], r[2] != null ? r[2] / 1000 : null]), color: C.blue },
            { name: 'Gold', data: R.map((r) => [r[0], r[3] != null ? r[3] / 1000 : null]), color: C.gold }], unit: '', labelWidth: 100 })),
        chartCard({ title: 'Reserves, Past Year', units: 'US$ billion, end of week', through: rL ? fmtDay(rL[0]) : '', note: 'Week-to-week changes mix intervention, valuation (gold and non-dollar currencies) and other flows.', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [{ name: 'Total', data: R.filter((r) => rL && r[0] >= `${+rL[0].slice(0, 4) - 1}${rL[0].slice(4)}`).map((r) => [r[0], r[1] / 1000]), color: C.navy }], unit: '', dots: true })))));
    const T = (S.trade || {}).monthly || []; const tL = lastOf(T);
    m.append(block('goods', 'Merchandise Trade', 'Monthly exports and imports of goods from the Commerce Ministry’s Export Import Data Bank. The data bank loads a month several weeks after the ministry’s first (“quick”) estimate, so it lags the headline release.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Merchandise Exports and Imports', units: 'US$ billion per month', through: tL ? fmtMonth(tL[0]) : '', source: 'Ministry of Commerce and Industry, Export Import Data Bank.' },
          lineChart({ series: [{ name: 'Imports', data: T.map((r) => [r[0], r[2] != null ? r[2] / 1000 : null]), color: C.orange },
            { name: 'Exports', data: T.map((r) => [r[0], r[1] != null ? r[1] / 1000 : null]), color: C.blue }], unit: '' })),
        chartCard({ title: 'Merchandise Trade Balance', units: 'US$ billion per month', through: tL ? fmtMonth(tL[0]) : '', source: 'Ministry of Commerce and Industry; india-macro calculation.' },
          lineChart({ series: [{ name: 'Trade balance', short: 'Balance', data: T.map((r) => [r[0], r[3] != null ? r[3] / 1000 : null]), color: C.red }], rules: [0], unit: '' })),
        chartCard({ title: 'Merchandise Trade Growth', units: 'Percent change from a year earlier', through: tL ? fmtMonth(tL[0]) : '', note: 'Single months swing with oil and gold prices and shipment timing.', source: 'Ministry of Commerce and Industry; india-macro calculation.' },
          lineChart({ series: [{ name: 'Exports', data: T.map((r) => [r[0], r[4]]), color: C.blue }, { name: 'Imports', data: T.map((r) => [r[0], r[5]]), color: C.orange }], rules: [0], xStart: '2022-01' })))));
    const sv = E.services || []; const sL = lastOf(sv);
    m.append(block('services', 'Trade in Services', 'Monthly estimates; the RBI revises them when quarterly balance-of-payments data come out.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Services Exports and Imports', units: 'US$ billion per month', through: sL ? fmtMonth(sL[0]) : '', source: 'RBI, Monthly Data on India’s International Trade in Services.' },
          lineChart({ series: [{ name: 'Exports', data: sv.map((r) => [r[0], r[1] / 1000]), color: C.blue }, { name: 'Imports', data: sv.map((r) => [r[0], r[2] / 1000]), color: C.orange }], unit: '' })),
        chartCard({ title: 'Services Export Growth', units: 'Percent change from a year earlier', through: sL ? fmtMonth(sL[0]) : '', source: 'RBI; india-macro calculation from monthly values.' },
          lineChart({ series: [{ name: 'Exports', data: sv.map((r) => [r[0], r[3]]), color: C.blue }, { name: 'Imports', data: sv.map((r) => [r[0], r[4]]), color: C.orange }], rules: [0] })))));
  }

  function renderActivity(D) {
    const S = D.sections; const I = (S.iip || {}).new || {}; const m = $main();
    m.append(pageHead('Activity', 'Monthly industrial production from MoSPI’s Index of Industrial Production (IIP), rebased to 2022-23 in May 2026.',
      [['Industrial production', 'iip'], ['By use', 'use']]));
    const st = staleNote(D, ['iip']); if (st) m.append(st);
    const gen = I['General|General index'] || []; const gL = lastOf(gen); const thr = gL ? fmtMonth(gL[0]) : '';
    m.append(block('iip', 'Industrial Production', 'Year-on-year growth swings with the timing of festivals and the number of working days; read single months with care.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'IIP Growth', units: 'Percent change from a year earlier', through: thr, note: 'Growth in 2020-21 and 2021-22 is distorted by the Covid-19 collapse and rebound; the axis starts in 2022 for that reason.', source: 'MoSPI, Index of Industrial Production.' },
          lineChart({ series: [{ name: '2022-23 base', data: gen, color: C.blue }, { name: '2011-12 base', data: (S.iip || {}).old_general || [], color: C.gray }], rules: [0], xStart: '2022-04' })),
        chartCard({ title: 'IIP by Sector', units: 'Percent change from a year earlier', through: thr, source: 'MoSPI, Index of Industrial Production (base 2022-23).' },
          lineChart({ series: [
            { name: 'Manufacturing', data: I['Sectoral|Manufacturing'] || [], color: C.blue },
            { name: 'Mining', data: I['Sectoral|Mining & Quarrying'] || [], color: C.gold },
            { name: 'Electricity & gas', short: 'Electricity', data: I['Sectoral|Electricity & Gas Supply'] || [], color: C.orange }], rules: [0] })))));
    const useKeys = Object.keys(I).filter((k) => k.startsWith('Use-based'));
    const months = gen.slice(-6).map((d) => d[0]);
    m.append(block('use', 'Production by Use', 'Capital goods track investment; consumer durables and non-durables track household demand.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Capital and Consumer Goods', units: 'Percent change from a year earlier', through: thr, source: 'MoSPI, Index of Industrial Production (base 2022-23).' },
          lineChart({ series: [
            { name: 'Capital goods', short: 'Capital', data: I['Use-based category|Capital Goods'] || [], color: C.blue },
            { name: 'Consumer durables', short: 'Durables', data: I['Use-based category|Consumer Durables'] || [], color: C.orange },
            { name: 'Consumer non-durables', short: 'Non-durables', data: I['Use-based category|Consumer Non-durables'] || [], color: C.green },
            { name: 'Infrastructure / construction', short: 'Infra/constr.', data: I['Use-based category|Infrastructure/ Construction Goods'] || [], color: C.gray }], rules: [0] })),
        el('div', { class: 'card' }, table({ caption: 'IIP growth by use and sector (percent, y/y)', head: ['', ...months.map(fmtMonth)],
          rows: [['General index', ...months.map((p) => valueAt(gen, p))]]
            .concat(['Sectoral|Mining & Quarrying', 'Sectoral|Manufacturing', 'Sectoral|Electricity & Gas Supply'].concat(useKeys)
              .filter((k) => I[k]).map((k) => [k.split('|')[1], ...months.map((p) => valueAt(I[k], p))])), totalRowIndex: 0 }),
        el('div', { class: 'src' }, 'Source: MoSPI, Index of Industrial Production (base 2022-23).')))));
  }

  function renderSources(D) {
    const m = $main();
    m.append(pageHead('Sources and Methods', 'Every number on this site comes from an Indian official source and is refreshed automatically every day.'));
    const st = D.status || {};
    const label = { gdp: 'National accounts (GDP)', cpi: 'Consumer Price Index', wpi: 'Wholesale Price Index', iip: 'Index of Industrial Production', plfs: 'Periodic Labour Force Survey', rbi: 'RBI rates, yields and the rupee', external: 'Balance of payments, reserves, services trade (RBI releases)', banking: 'Bank credit, deposits and money (RBI releases)', trade: 'Merchandise trade (Commerce Ministry data bank)' };
    m.append(block('status', 'Refresh Status', null, el('div', { class: 'card' }, table({ head: ['Dataset', 'Status', 'Last successful refresh (UTC)'],
      rows: Object.keys(label).map((k) => [label[k], st[k] ? (st[k].ok ? 'OK' : 'Stale — source unreachable at last attempt') : '–', st[k] && st[k].updated ? st[k].updated.replace('T', ' ').slice(0, 16) : '–']) }))));
    const prose = el('div', { class: 'prose', html: `
      <h3>Where the data come from</h3>
      <ul>
        <li><b>GDP, CPI, IIP, PLFS</b>: Ministry of Statistics and Programme Implementation (MoSPI), National Statistics Office, through MoSPI's open API at <a href="https://api.mospi.gov.in">api.mospi.gov.in</a> (the data behind <a href="https://esankhyiki.mospi.gov.in">eSankhyiki</a>).</li>
        <li><b>WPI</b>: Office of the Economic Adviser, Department for Promotion of Industry and Internal Trade, as served by the MoSPI API.</li>
        <li><b>Policy rates, reserve ratios, benchmark G-sec yields, T-bill cut-offs, call money</b>: the "Current Rates" panel of the <a href="https://www.rbi.org.in">Reserve Bank of India</a> website, recorded once a day.</li>
        <li><b>Rupee</b>: FBIL reference rates from the RBI <a href="https://www.rbi.org.in/scripts/ReferenceRateArchive.aspx">reference rate archive</a>.</li>
        <li><b>Policy repo rate history</b>: compiled from RBI and MPC policy resolutions (2014 onward) and extended automatically when the rate on the RBI website changes.</li>
        <li><b>Sensex and Nifty</b>: index closes as displayed on the RBI website.</li>
        <li><b>Foreign exchange reserves, bank credit and deposits, broad money (M3)</b>: the RBI's weekly press release "Bulletin Weekly Statistical Supplement – Extract", read every week; history rebuilt from the RBI press-release archive.</li>
        <li><b>Balance of payments</b>: the RBI's quarterly press release "Developments in India's Balance of Payments" (Table 1, major items). Each quarter keeps the numbers from its most recent release, so revisions are picked up.</li>
        <li><b>Services trade</b>: the RBI's monthly press release on India's international trade in services.</li>
        <li><b>Merchandise trade</b>: the Ministry of Commerce and Industry's Export Import Data Bank (<a href="https://tradestat.commerce.gov.in">tradestat.commerce.gov.in</a>), monthly totals in US dollars.</li>
      </ul>
      <h3>How to read the numbers</h3>
      <ul>
        <li><b>Year-on-year rates.</b> Indian agencies do not publish seasonally adjusted series for GDP, CPI or IIP, so growth and inflation are measured against the same period a year earlier. That makes turning points show up later than in quarter-on-quarter, annualised US-style data.</li>
        <li><b>Base-year changes in 2026.</b> CPI moved to base 2024=100 (February 2026), GDP to 2022-23 (February 2026), IIP to 2022-23 (May 2026) and WPI to 2022-23 (June 2026). For CPI, MoSPI publishes an all-India back series from 2013, used here. For GDP, IIP and WPI, the new series is not yet linked back, so charts show the discontinued old-base series in gray for history. The two are not spliced.</li>
        <li><b>Fiscal quarters.</b> GDP quarters follow India's April–March fiscal year: Q1 FY27 is April–June 2026.</li>
        <li><b>PLFS.</b> Rates use current weekly status, ages 15 and above unless noted. Monthly estimates exist from April 2025; months not in MoSPI's database are shown as gaps.</li>
        <li><b>Calculations by india-macro</b> are limited to: real growth of GDP expenditure components and their shares of nominal GDP (from MoSPI levels); the implicit GDP deflator; year-on-year CPI and WPI rates where the official rate is not published (back series); quarterly averages of CPI; the ex post real repo rate (repo rate minus year-on-year CPI inflation); year-on-year growth of non-food credit (from the RBI's outstanding and year-on-year change); year-on-year growth of monthly trade; and import cover (reserves divided by average monthly imports of goods and services over the last four quarters of the balance of payments).</li>
      </ul>
      <h3>Not yet covered</h3>
      <p><b>Central government finances</b> (the Controller General of Accounts' monthly accounts) and <b>GST collections</b> are not included. The CGA website and the GST portal could not be reached from the cloud servers that run this site's daily update, and the RBI's Database on Indian Economy (DBIE), which carries the monthly fiscal deficit, offers automated access only through a registered API subscription. The Index of Eight Core Industries is also not yet included.</p>
      <h3>Code and data</h3>
      <p>The site and the data pipeline live in the <a href="https://github.com/saurabhroy/india-macro">india-macro repository</a>. The compiled data are in <code>data/dashboard.json</code>; collected daily RBI snapshots are in <code>data/history/</code>.</p>` });
    m.append(block('methods', 'Methods', null, prose));
    const flags = Object.values(D.sections || {}).flatMap((x) => (x && x.flags) || []);
    if (flags.length) m.append(block('flags', 'Data Checks', 'Values from the source that india-macro could not use as published.', el('ul', { class: 'prose' }, flags.map((t) => el('li', {}, t)))));
  }

  /* ------------------------------------------------------------------ boot */
  const RENDER = { home: renderHome, external: renderExternal, gdp: renderGDP, labour: renderLabour, inflation: renderInflation, financial: renderFinancial, activity: renderActivity, sources: renderSources };

  async function main() {
    const m = $main();
    m.append(el('div', { class: 'skeleton' }));
    let D;
    try {
      const r = await fetch(ROOT + 'data/dashboard.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      D = await r.json();
    } catch (e) {
      console.error(e);
      chrome(null);
      m.replaceChildren(el('p', {}, 'The data could not be loaded right now. Please try again shortly.'));
      return;
    }
    const asOf = D.generated_at ? fmtDay(D.generated_at.slice(0, 10)) : '';
    chrome(asOf);
    m.replaceChildren();
    (RENDER[PAGE] || renderHome)(D);
    if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) setTimeout(() => t.scrollIntoView(), 50); }
  }
  main();
})();
