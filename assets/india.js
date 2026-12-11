/* The India page: markets first, then the macro data, on one page.
   Data: data/dashboard.json (official statistics, scripts/build_data.py) and data/markets.json
   (market prices, scripts/build_markets.py). */
(function () {
  'use strict';
  const {
    C, el, fmtMonth, fmtDay, fmtShortDay, isNum, num, pct, signed, grouped, lastOf, valueAt, fromDate, shiftYears, rebase,
    chartCard, lineChart, barChart, curveChart, table, marketTable, block, sub, tile, tileRow, staleNote, updown, boot,
  } = window.Macro;

  const SECTIONS = [['At a glance', 'glance'], ['Markets', 'markets'], ['Rates & policy', 'rates'], ['Growth', 'gdp'],
    ['Inflation', 'inflation'], ['Labour', 'labour'], ['Activity', 'activity'], ['External', 'external'],
    ['Credit & money', 'credit'], ['Sources', 'sources']];

  const qRange = (p) => { const [y, m] = p.split('-').map(Number); return `${window.Macro.MONTHS[m - 3]}–${window.Macro.MONTHS[m - 1]} ${y}`; };
  const yearAgo = (p) => { const [y, m] = p.split('-'); return `${+y - 1}-${m}`; };

  function monthlyRepo(repoHist, months) {
    const h = repoHist.slice().sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return months.map((m) => {
      const [y, mo] = m.split('-').map(Number);
      const end = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
      let v = null; for (const [d, r] of h) if (d <= end) v = r;
      return [m, v];
    });
  }
  function repoDaily(repoHist, endDate) {
    const pts = repoHist.map(([d, v]) => [d, v]);
    if (pts.length && endDate > pts[pts.length - 1][0]) pts.push([endDate, pts[pts.length - 1][1]]);
    return pts;
  }
  function quarterAvg(monthly, quarterEnds) {
    const idx = Object.fromEntries(monthly);
    return quarterEnds.map((qe) => {
      const [y, mo] = qe.split('-').map(Number);
      const v = [0, 1, 2].map((k) => idx[new Date(Date.UTC(y, mo - 1 - k, 1)).toISOString().slice(0, 7)]);
      return [qe, v.every((x) => x != null) ? +(v.reduce((a, b) => a + b, 0) / 3).toFixed(2) : null];
    });
  }
  const plfs = (S, ind, age, gender, sector) => ((S.plfs || {}).monthly || {})[ind]?.[`${age}|${gender}|${sector}`] || [];

  function render(D, M) {
    M = M || { series: {} };
    const S = D.sections; const MS = M.series || {};
    const ms = (k) => (MS[k] || {}).stats || null;
    const md = (k) => (MS[k] || {}).data || [];
    const m = document.getElementById('app');
    const today = (D.generated_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

    const gdp = S.gdp || {}, cpi = S.cpi || {}, R = S.rbi || {}, cur = R.current || {};
    const gNew = gdp.growth_new || []; const gL = lastOf(gNew);
    const cL = lastOf(cpi.headline);
    const food = (cpi.divisions || {})['Food and beverages'] || [];
    const ur = plfs(S, 'ur', '15 years and above', 'person', 'rural + urban'); const urL = lastOf(ur);
    const iipG = ((S.iip || {}).new || {})['General|General index'] || []; const iipL = lastOf(iipG);
    const E = S.external || {}; const B = S.banking || {};
    const resL = lastOf(E.reserves); const resP = (E.reserves || []).length > 1 ? E.reserves[E.reserves.length - 2] : null;
    const resWk = resL && resP ? resL[1] - resP[1] : null;
    const caL = lastOf(E.bop); const bkL = lastOf(B.banks);
    const in10 = ms('in10y'); const tb91 = ms('in_tb91_repo'); const term = ms('in_term'); const inus = ms('in_us_10y');

    /* ================================================================ AT A GLANCE */
    const nifty = ms('nifty50'), bank = ms('niftybank'), vix = ms('indiavix'), fx = ms('usdinr'), brent = ms('brent'), brentInr = ms('brent_inr');
    const bp = (v) => (isNum(v) ? `${signed(v * 100, 0)} bp` : '–');
    const chgBp = (v, lab) => (isNum(v) ? `${signed(v, 0)} bp ${lab}` : null);
    m.append(block('glance', 'At a Glance', null,
      tileRow('Markets', [
        tile('Nifty 50', nifty ? grouped(nifty.last, 0) : '–', '', nifty ? fmtDay(nifty.date) : '', nifty && isNum(nifty.ytd) ? `${signed(nifty.ytd, 1, '%')} YTD` : null, nifty ? updown(nifty.ytd) : ''),
        tile('Nifty Bank', bank ? grouped(bank.last, 0) : '–', '', bank ? fmtDay(bank.date) : '', bank && isNum(bank.ytd) ? `${signed(bank.ytd, 1, '%')} YTD` : null, bank ? updown(bank.ytd) : ''),
        tile('India VIX', vix ? num(vix.last, 1) : '–', '', vix ? `Implied 30-day Nifty volatility · ${fmtShortDay(vix.date)}` : '', vix && isNum(vix.w1) ? `${signed(vix.w1, 1)} on the week` : null),
        tile('Rupee', fx ? num(fx.last, 2) : '–', '₹ per $', fx ? `Market rate · ${fmtShortDay(fx.date)}` : '', fx && isNum(fx.ytd) ? `${signed(fx.ytd, 1, '%')} YTD (+ = weaker ₹)` : null, fx ? updown(-fx.ytd) : ''),
        tile('10-year G-sec', in10 ? pct(in10.last, 2) : '–', '', in10 ? `${MS.in10y.name.replace('10-year benchmark G-sec ', '').replace(/[()]/g, '')} · ${fmtShortDay(in10.date)}` : '', in10 ? chgBp(isNum(in10.w1) ? in10.w1 : in10.d1, isNum(in10.w1) ? 'on the week' : 'on the day') : null),
        tile('Brent crude', brent ? `$${num(brent.last, 1)}` : '–', 'bbl', brentInr ? `₹${grouped(brentInr.last, 0)} per barrel` : '', brent && isNum(brent.ytd) ? `${signed(brent.ytd, 1, '%')} YTD in $` : null),
      ]),
      tileRow('Rates and policy', [
        tile('Policy repo rate', isNum(cur.repo) ? pct(cur.repo, 2) : '–', '', `SDF ${pct(cur.sdf, 2)} · MSF ${pct(cur.msf, 2)}`),
        tile('Real repo rate', isNum(cur.repo) && cL ? pct(cur.repo - cL[1], 1) : '–', '', cL ? `Current repo minus CPI inflation (${fmtMonth(cL[0])})` : ''),
        tile('91-day T-bill − repo', tb91 ? bp(tb91.last) : '–', '', tb91 && ms('in_tbill_91') ? `T-bill ${pct(ms('in_tbill_91').last, 2)} · ${fmtShortDay(tb91.date)}` : ''),
        tile('10-year − repo', term ? bp(term.last) : '–', '', 'Slope from policy rate to the 10-year G-sec'),
        tile('India − US 10-year', inus ? bp(inus.last) : '–', '', inus ? `Same-day closes · ${fmtShortDay(inus.date)}` : ''),
        tile('Forex reserves', resL ? `$${num(resL[1] / 1000, 1)}` : '–', 'bn', resL ? `Week of ${fmtDay(resL[0])}` : '', isNum(resWk) ? `${signed(resWk / 1000, 1)} bn on the week` : null, updown(resWk)),
      ]),
      tileRow('Economy', [
        tile('Real GDP', gL ? pct(gL[2]) : '–', 'y/y', gL ? `${gL[1]} (${qRange(gL[0])})` : ''),
        tile('CPI inflation', cL ? pct(cL[1]) : '–', 'y/y', cL ? `${fmtMonth(cL[0])} · RBI target 4%` : ''),
        tile('Unemployment', urL ? pct(urL[1]) : '–', '', urL ? `${fmtMonth(urL[0])} · PLFS, 15+` : ''),
        tile('Industrial output', iipL ? pct(iipL[1]) : '–', 'y/y', iipL ? `${fmtMonth(iipL[0])} · IIP` : ''),
        tile('Current account', caL && isNum(caL.ca_pct_gdp) ? pct(caL.ca_pct_gdp) : '–', 'of GDP', caL ? `${caL.label} · US$ ${num(caL.current_account, 1)} bn` : ''),
        tile('Bank credit', bkL ? pct(bkL[1]) : '–', 'y/y', bkL ? `Fortnight to ${fmtDay(bkL[0])}` : ''),
      ]),
      el('p', { class: 'foot-note' }, 'Market prices are the latest daily closes when the data were refreshed (once a day, before the Indian market opens). Growth and inflation rates are year-on-year: Indian agencies do not publish seasonally adjusted quarter-on-quarter or month-on-month rates.')));
    const staleIn = Object.keys(S).filter((n) => D.status && D.status[n] && !D.status[n].ok);
    const staleM = (M.failed || []).filter((k) => !k.startsWith('ust') && !['spx', 'nasdaq', 'russell2000', 'vix', 'ig_oas', 'hy_oas', 'mort30', 'nfci', 'effr', 'fed_upper', 'fed_lower', 'treasury', 'fed_futures', 'real10y', 'be10y', 'fwd5y5y', 'wti', 'copper', 'eurusd', 'usdjpy', 'usdcny', 'broad_dollar'].includes(k));
    const st = staleNote(staleIn.concat(staleM.map((k) => (MS[k] || {}).name || k)));
    if (st) m.append(st);

    /* ================================================================ MARKETS */
    const sectors = ['sec_it', 'sec_psubank', 'sec_auto', 'sec_fmcg', 'sec_pharma', 'sec_metal', 'sec_energy', 'sec_realty'];
    const mt = marketTable(M, [
      { name: 'Equities', rows: [{ k: 'nifty50', dp: 0, color: true }, { k: 'sensex', dp: 0, color: true }, { k: 'niftybank', dp: 0, color: true },
        { k: 'niftynext50', dp: 0, color: true }, { k: 'midcap150', dp: 0, color: true }, { k: 'smallcap250', dp: 0, color: true },
        { k: 'nifty500', dp: 0, color: true }, { k: 'nifty50_usd', label: 'Nifty 50 in US dollars', dp: 1, color: true }] },
      { name: 'Sectors (Nifty sector indices)', rows: sectors.map((k) => ({ k, dp: 0, color: true })) },
      { name: 'Volatility', rows: [{ k: 'indiavix', dp: 2 }] },
      { name: 'Money market and government bonds (yields in %, changes in bp)', rows: [{ k: 'in_repo' }, { k: 'in_tbill_91' }, { k: 'in_tbill_182' }, { k: 'in_tbill_364' }]
        .concat(Object.keys(MS).filter((k) => /^in_gsec_\d{4}$/.test(k)).sort().map((k) => ({ k, label: `G-sec ${k.slice(8)}${MS.in10y && MS.in10y.name.includes(k.slice(8)) ? ' (10-year benchmark)' : ''}`, dp: 2 }))) },
      { name: 'Spreads (bp)', rows: [{ k: 'in_term' }, { k: 'in_tb91_repo' }, { k: 'in_tb364_repo' }, { k: 'in_us_10y' }] },
      { name: 'Currency (% changes; + = weaker rupee)', rows: [{ k: 'usdinr', dp: 2 }, { k: 'eurinr', dp: 2 }, { k: 'gbpinr', dp: 2 }, { k: 'jpyinr', label: '₹ per 100 yen', scale: 100, dp: 2 }] },
      { name: 'Commodities', rows: [{ k: 'brent', dp: 2 }, { k: 'brent_inr', dp: 0 }, { k: 'gold', dp: 0 }, { k: 'gold_inr10g', dp: 0 }] },
      { name: 'Global', rows: [{ k: 'spx', dp: 0, color: true }, { k: 'ust10y', dp: 2 }, { k: 'dxy', dp: 2 }, { k: 'vix', dp: 2 }] },
    ]);
    const nifty5 = shiftYears(today, -5); const three = shiftYears(today, -3);
    const sectRows = sectors.map((k) => [(MS[k] || {}).name, (ms(k) || {}).ytd]).concat([['Nifty 50', (nifty || {}).ytd]]).filter((r) => r[0]).sort((a, b) => (b[1] ?? -1e9) - (a[1] ?? -1e9));
    m.append(block('markets', 'Markets', 'Daily closes of NSE and BSE indices, exchange rates and global futures (via Yahoo Finance), with government bond and Treasury bill yields recorded each day from the Reserve Bank of India website. Changes are measured from the last close on or before the comparison date; a change is left blank when there is no close within ten days of that date.',
      el('div', { class: 'card span2' }, mt,
        el('div', { class: 'note' }, 'Price changes in percent; yields, spreads and T-bill rates in basis points; volatility in index points. The RBI website shows only the latest yields, so india-macro has recorded them daily since December 2026: their weekly and longer changes fill in as the history grows. India − US 10-year compares the RBI benchmark yield with the Treasury yield on the same calendar date; the two markets close about ten hours apart.'),
        el('div', { class: 'src' }, 'Sources: NSE and BSE index values, exchange rates and futures prices via Yahoo Finance; RBI (G-sec and T-bill yields, repo rate); U.S. Treasury (10-year yield). India-macro calculations.')),
      el('div', { class: 'grid2' },
        chartCard({ title: 'Nifty 50 and Its 200-Day Average', units: 'Index level', through: nifty ? fmtDay(nifty.date) : '', note: 'Daily closes over the past year; weekly closes before that. The 200-day average is computed from daily closes.', source: 'NSE via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'Nifty 50', data: fromDate(md('nifty50'), '2021-01-01'), color: C.blue }, { name: '200-day avg.', data: fromDate(md('nifty50_ma200'), '2021-01-01'), color: C.orange, width: 1.5 }], dp: 0, unit: '' })),
        chartCard({ title: 'Distance from the Previous High', units: 'Percent below the highest close since January 2016', through: nifty ? fmtDay(nifty.date) : '', source: 'NSE and S&P via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'Nifty 50', data: fromDate(md('nifty50_drawdown'), '2020-01-01'), color: C.blue }, { name: 'S&P 500', data: fromDate(md('spx_drawdown'), '2020-01-01'), color: C.gray }], rules: [0], dp: 1 })),
        chartCard({ title: 'Sector Returns, Year to Date', units: 'Percent change in the index since the last close of last year (price only)', through: nifty ? fmtDay(nifty.date) : '', source: 'NSE sector indices via Yahoo Finance; india-macro calculation.' },
          barChart({ rows: sectRows, marginLeft: 110 })),
        chartCard({ title: 'Large, Mid and Small Caps', units: `Index, ${fmtMonth(three.slice(0, 7))} = 100 (price only)`, through: nifty ? fmtDay(nifty.date) : '', source: 'NSE via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'Smallcap 250', data: rebase(md('smallcap250'), three), color: C.orange }, { name: 'Midcap 150', data: rebase(md('midcap150'), three), color: C.green }, { name: 'Nifty 50', data: rebase(md('nifty50'), three), color: C.blue }], rules: [100], unit: '', dp: 0 })),
        chartCard({ title: 'Indian Equities for a Dollar Investor', units: `Index, ${fmtMonth(nifty5.slice(0, 7))} = 100 (price only)`, through: nifty ? fmtDay(nifty.date) : '', note: 'Nifty 50 in dollars divides the index by the rupee’s market rate against the dollar on the same day. The gap between the two Nifty lines is the rupee’s depreciation.', source: 'NSE, S&P and exchange rates via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'Nifty 50 in ₹', short: 'Nifty ₹', data: rebase(md('nifty50'), nifty5), color: C.blue }, { name: 'Nifty 50 in $', short: 'Nifty $', data: rebase(md('nifty50_usd'), nifty5), color: C.navy, dash: true }, { name: 'S&P 500', data: rebase(md('spx'), nifty5), color: C.gray }], rules: [100], unit: '', dp: 0 })),
        chartCard({ title: 'Implied Volatility', units: 'Index (annualised percent)', through: vix ? fmtDay(vix.date) : '', note: 'India VIX is computed from Nifty 50 option prices; the VIX from S&P 500 options. Both measure the market’s expected volatility over the next 30 days.', source: 'NSE and Cboe via Yahoo Finance.' },
          lineChart({ series: [{ name: 'India VIX', data: fromDate(md('indiavix'), '2020-01-01'), color: C.blue }, { name: 'VIX', data: fromDate(md('vix'), '2020-01-01'), color: C.gray }], dp: 1, unit: '' })),
        chartCard({ title: 'Rupees per US Dollar', units: 'Market rate (a rise is a weaker rupee)', through: fx ? fmtDay(fx.date) : '', note: 'Interbank market rate. The RBI’s FBIL reference rate, fixed at 1:30 pm, differs by a few paise.', source: 'Yahoo Finance.' },
          lineChart({ series: [{ name: '₹ per $', data: md('usdinr'), color: C.blue }], dp: 2, unit: '' })),
        chartCard({ title: 'Brent Crude in Dollars and Rupees', units: `Index, ${fmtMonth(three.slice(0, 7))} = 100`, through: brent ? fmtDay(brent.date) : '', note: 'India imports most of its crude oil, so the rupee price is what matters for the import bill and for fuel inflation.', source: 'ICE Brent front-month futures and exchange rates via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'In rupees', data: rebase(md('brent_inr'), three), color: C.orange }, { name: 'In dollars', data: rebase(md('brent'), three), color: C.gray }], rules: [100], unit: '', dp: 0 })))));

    /* ================================================================ RATES & POLICY */
    const cpiH = cpi.headline || [];
    const real = (() => {
      const months = cpiH.filter((d) => d[0] >= '2015-01').map((d) => d[0]);
      return monthlyRepo(R.repo_history || [], months).map(([p, r]) => [p, r != null ? +(r - valueAt(cpiH, p)).toFixed(2) : null]);
    })();
    const ic = M.in_curve || {};
    const curves = [];
    if (ic.latest) curves.push({ name: fmtDay(ic.latest.date), color: C.blue, pts: ic.latest.points });
    if (ic.w1) curves.push({ name: fmtDay(ic.w1.date), color: C.orange, pts: ic.w1.points, dash: true, labels: false });
    if (ic.m1) curves.push({ name: fmtDay(ic.m1.date), color: C.gray, pts: ic.m1.points, dash: true, labels: false });
    const oecd = md('in10y_oecd'); const g10m = md('gs10_monthly');
    m.append(block('rates', 'Rates and Policy', `The Monetary Policy Committee sets the repo rate. The standing deposit facility (SDF, ${pct(cur.sdf, 2)}) and the marginal standing facility (MSF, ${pct(cur.msf, 2)}) bound the overnight call rate. Treasury-bill yields above the repo rate point to tight liquidity or expected hikes; below it, to surplus liquidity or expected cuts.`,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Policy Repo Rate', units: 'Percent', through: fmtDay(today), source: 'Reserve Bank of India, monetary policy decisions.' },
          lineChart({ series: [{ name: 'Repo rate', data: repoDaily(R.repo_history || [], today).filter((d) => d[0] >= '2015-01-01'), color: C.navy, step: true }], dp: 2 })),
        chartCard({ title: 'Real Policy Rate', units: 'Repo rate minus CPI inflation (year on year), percentage points', through: lastOf(real) ? fmtMonth(lastOf(real)[0]) : '', note: 'Ex post: uses realised inflation, not expected inflation. Repo rate at month-end.', source: 'RBI; MoSPI; india-macro calculation.' },
          lineChart({ series: [{ name: 'Real repo rate', short: 'Real repo', data: real, color: C.blue }], rules: [0], unit: ' pp' })),
        chartCard({ title: 'Government Securities Yield Curve', units: 'Percent; years to maturity on a log scale', through: ic.latest ? fmtDay(ic.latest.date) : '', note: 'Benchmark G-sec yields as published on the RBI website; T-bills are cut-off yields at the latest auction. Earlier curves appear once a week (or month) of daily snapshots has been collected.', source: 'Reserve Bank of India.' },
          curveChart({ curves })),
        chartCard({ title: 'India and US 10-Year Government Bond Yields', units: 'Percent, monthly averages', through: lastOf(oecd) ? fmtMonth(lastOf(oecd)[0]) : '', note: 'Monthly averages, so they lag the daily figures in the markets table. India: OECD long-term interest rate for India (10-year government bonds).', source: 'OECD and Federal Reserve via FRED.' },
          lineChart({ series: [{ name: 'India', data: fromDate(oecd, '2015-01'), color: C.orange }, { name: 'United States', short: 'US', data: fromDate(g10m, '2015-01'), color: C.navy }], dp: 2 })),
        chartCard({ title: 'India − US 10-Year Spread', units: 'Percentage points, monthly averages', through: lastOf(md('in_us_10y_monthly')) ? fmtMonth(lastOf(md('in_us_10y_monthly'))[0]) : '', note: 'A narrower spread leaves less compensation for rupee risk on Indian bonds; flows into Indian debt are sensitive to it.', source: 'OECD and Federal Reserve via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'Spread', data: fromDate(md('in_us_10y_monthly'), '2015-01'), color: C.purple }], rules: [0], dp: 2, unit: ' pp' })),
        el('div', { class: 'card' }, table({ caption: 'Policy corridor, money market and reserve ratios', head: ['', 'Percent'],
          rows: [['Policy repo rate', cur.repo], ['Standing deposit facility (floor)', cur.sdf], ['Marginal standing facility (ceiling)', cur.msf], ['Bank rate', cur.bank_rate],
            ['Call money, range', isNum(cur.call_low) ? `${num(cur.call_low, 2)}–${num(cur.call_high, 2)}` : null],
            ['91-day T-bill', cur.tbill_91], ['182-day T-bill', cur.tbill_182], ['364-day T-bill', cur.tbill_364],
            ['Cash reserve ratio (CRR)', cur.crr], ['Statutory liquidity ratio (SLR)', cur.slr]], numericDp: 2 }),
        el('div', { class: 'src' }, `Source: Reserve Bank of India${cur.gsec_date ? ', ' + fmtDay(cur.gsec_date) : ''}.`)))));

    /* ================================================================ GROWTH */
    const comps = gdp.components || {}; const names = Object.keys(comps);
    const q5 = (comps[names[0]] || []).slice(-5);
    const qs = gdp.gva_quarters || []; const gva = gdp.gva || []; const lastQ = lastOf(qs); const k5 = qs.slice(-5);
    const short = (s) => s.replace('Agriculture, Livestock, Forestry and Fishing', 'Agriculture, forestry & fishing')
      .replace('Electricity, Gas, Water Supply & Other Utility Services', 'Electricity, gas, water & utilities')
      .replace('Trade, Hotels, Transport, Communication & Services Related to Broadcasting', 'Trade, hotels, transport & communication')
      .replace('Financial, Real Estate & Professional Services', 'Financial, real estate & professional')
      .replace('Public Administration, Defence & Other Services', 'Public administration, defence & other')
      .replace('Total Gross Value Added', 'Total GVA').replace('Mining and Quarrying', 'Mining & quarrying');
    const st1 = staleNote(staleIn.includes('gdp') ? ['GDP'] : []);
    m.append(block('gdp', 'Growth', 'Quarterly national accounts from MoSPI’s National Statistics Office, on the 2022-23 base introduced in February 2026. India publishes year-on-year growth only (no seasonally adjusted quarter-on-quarter series). Quarters are fiscal quarters (Q1 = April–June). The old 2011-12 base series is shown in gray for history; the two are not spliced.',
      st1,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Real GDP Growth', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', source: 'MoSPI, National Accounts (base 2022-23 and 2011-12).' },
          lineChart({ series: [{ name: '2022-23 base', data: gNew.map((d) => [d[0], d[2]]), color: C.blue }, { name: '2011-12 base', data: (gdp.growth_old || []).map((d) => [d[0], d[2]]), color: C.gray }], rules: [0], xStart: '2013-01', freq: 'fyq' })),
        chartCard({ title: 'Nominal GDP Growth', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', note: 'Nominal growth drives tax revenue, the debt ratio and corporate sales.', source: 'MoSPI, National Accounts.' },
          lineChart({ series: [{ name: '2022-23 base', data: gNew.map((d) => [d[0], d[3]]), color: C.blue }, { name: '2011-12 base', data: (gdp.growth_old || []).map((d) => [d[0], d[3]]), color: C.gray }], rules: [0], xStart: '2013-01', freq: 'fyq' })),
        chartCard({ title: 'Consumption and Investment', units: 'Real, percent change from a year earlier', through: gL ? gL[1] : '', source: 'MoSPI, National Accounts; india-macro calculations from levels.' },
          lineChart({ series: [
            { name: 'Private consumption', short: 'Consumption', data: (comps['Private consumption (PFCE)'] || []).map((r) => [r[0], r[2]]), color: C.blue },
            { name: 'Fixed investment', short: 'Investment', data: (comps['Fixed investment (GFCF)'] || []).map((r) => [r[0], r[2]]), color: C.orange },
            { name: 'Government consumption', short: 'Government', data: (comps['Government consumption (GFCE)'] || []).map((r) => [r[0], r[2]]), color: C.green }], rules: [0], dots: true, freq: 'fyq' })),
        chartCard({ title: 'GDP Deflator and CPI Inflation', units: 'Percent change from a year earlier', through: gL ? gL[1] : '', note: 'The implicit deflator (nominal ÷ real GDP) weights wholesale and producer prices more heavily than the CPI.', source: 'MoSPI; india-macro calculation.' },
          lineChart({ series: [{ name: 'GDP deflator', short: 'Deflator', data: (gdp.deflator || []).map((d) => [d[0], d[2]]), color: C.purple },
            { name: 'CPI (quarter average)', short: 'CPI', data: quarterAvg(cpiH, (gdp.deflator || []).map((d) => d[0])), color: C.blue }], rules: [0], dots: true, freq: 'fyq' })),
        el('div', { class: 'card span2' }, table({
          caption: 'Real growth by expenditure component (percent change from a year earlier) and share of nominal GDP',
          head: ['Component', ...q5.map((r) => r[1]), 'Share of GDP, ' + (lastOf(q5) ? lastOf(q5)[1] : '')],
          rows: names.map((n) => { const s = comps[n].slice(-5); return [n, ...s.map((r) => r[2]), lastOf(s) ? lastOf(s)[3] : null]; })
            .concat([['Real GDP', ...q5.map((r) => valueAt(gNew.map((x) => [x[0], x[2]]), r[0])), null]]),
          totalRowIndex: names.length }),
        el('div', { class: 'src' }, 'Source: MoSPI, National Accounts (base 2022-23); growth computed from constant-price levels. Shares need not sum to 100: stocks, valuables and discrepancies are left out.')),
        chartCard({ title: 'Real GVA Growth by Sector', units: 'Percent change from a year earlier', through: lastQ ? lastQ[1] : '', source: 'MoSPI, National Accounts (base 2022-23).' },
          barChart({ rows: gva.filter(([n]) => n !== 'Total Gross Value Added').map(([n, v]) => [short(n), lastOf(v)]).concat([['Total GVA', lastOf((gva.find(([n]) => n === 'Total Gross Value Added') || [null, []])[1])]]) })),
        el('div', { class: 'card' }, table({ caption: 'Real GVA growth, last five quarters (percent, y/y)', head: ['Sector', ...k5.map((x) => x[1])],
          rows: gva.map(([n, v]) => [short(n), ...v.slice(-5)]), totalRowIndex: gva.length - 1 }),
        el('div', { class: 'src' }, 'Source: MoSPI, National Accounts (base 2022-23).')))));

    /* ================================================================ INFLATION */
    const dv = cpi.divisions || {}; const w = S.wpi || {}; const wn = w.new || {}; const wL = lastOf(wn['WPI (all commodities)']);
    const thr = cL ? fmtMonth(cL[0]) : '';
    const months6 = cpiH.slice(-6).map((d) => d[0]);
    m.append(block('inflation', 'Inflation', 'Consumer prices from MoSPI’s CPI (base 2024=100, launched February 2026, with an official back series from 2013) and wholesale prices from DPIIT (WPI, base 2022-23). The RBI’s mandate is 4% CPI inflation within a 2–6% band.',
      staleNote(['cpi', 'wpi'].filter((n) => staleIn.includes(n)).map((n) => n.toUpperCase())),
      el('div', { class: 'grid2' },
        chartCard({ title: 'CPI Inflation and the RBI Target', units: 'Percent change from a year earlier', through: thr, note: 'Shaded: the 2–6% tolerance band; dashed line: the 4% target. Months before January 2025 are MoSPI’s back series linked to base 2024.', source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [{ name: 'CPI', data: cpiH, color: C.blue }, { name: 'Food & bev.', data: dv['Food and beverages'] || [], color: C.orange }], band: [2, 6], rules: [4], xStart: '2016-01' })),
        chartCard({ title: 'Rural and Urban CPI Inflation', units: 'Percent change from a year earlier', through: thr, source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [{ name: 'Rural', data: cpi.rural || [], color: C.green }, { name: 'Urban', data: cpi.urban || [], color: C.orange }], rules: [4], xStart: '2022-01' })),
        chartCard({ title: 'Food and Non-Food Pressures', units: 'Percent change from a year earlier', through: thr, note: 'Food and beverages carry about 37% of the 2024 CPI basket.', source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [
            { name: 'Food and beverages', short: 'Food & bev.', data: dv['Food and beverages'] || [], color: C.orange },
            { name: 'Housing and fuel', short: 'Housing & fuel', data: dv['Housing, water, electricity, gas and other fuels'] || [], color: C.gray },
            { name: 'Transport', data: dv['Transport'] || [], color: C.blue },
            { name: 'Restaurants and accommodation', short: 'Restaurants', data: dv['Restaurants and accommodation services'] || [], color: C.red }], rules: [0], xStart: '2022-01' })),
        chartCard({ title: 'Services-Heavy Components', units: 'Percent change from a year earlier', through: thr, note: 'Personal care and miscellaneous includes gold and silver jewellery.', source: 'MoSPI, Consumer Price Index.' },
          lineChart({ series: [
            { name: 'Health', data: dv['Health'] || [], color: C.green },
            { name: 'Education', data: dv['Education services'] || [], color: C.purple },
            { name: 'Information and communication', short: 'Info. & comm.', data: dv['Information and communication'] || [], color: C.blue },
            { name: 'Personal care and miscellaneous', short: 'Personal care', data: dv['Personal care and miscellaneous'] || [], color: C.gold }], rules: [0], xStart: '2022-01' })),
        el('div', { class: 'card span2' }, table({ caption: 'CPI inflation by division (percent change from a year earlier)', head: ['Division', ...months6.map(fmtMonth)],
          rows: [['CPI (General)', ...months6.map((p) => valueAt(cpiH, p))]].concat(Object.entries(dv).map(([n, s]) => [n, ...months6.map((p) => valueAt(s, p))])), totalRowIndex: 0 }),
        el('div', { class: 'src' }, 'Source: MoSPI, Consumer Price Index (base 2024=100), COICOP 2018 divisions, all India. Official rates where published; otherwise computed from the index.')),
        chartCard({ title: 'WPI Inflation', units: 'Percent change from a year earlier', through: wL ? fmtMonth(wL[0]) : '', note: 'The WPI was rebased to 2022-23 in June 2026; rates on the new base start in April 2024.', source: 'Office of the Economic Adviser, DPIIT (via MoSPI API).' },
          lineChart({ series: [{ name: '2022-23 base', data: wn['WPI (all commodities)'] || [], color: C.blue }, { name: '2011-12 base', data: w.old_headline || [], color: C.gray }], rules: [0], xStart: '2014-01' })),
        chartCard({ title: 'WPI by Major Group', units: 'Percent change from a year earlier', through: wL ? fmtMonth(wL[0]) : '', source: 'Office of the Economic Adviser, DPIIT (via MoSPI API).' },
          lineChart({ series: [
            { name: 'Fuel and power', short: 'Fuel & power', data: wn['Fuel and power'] || [], color: C.red },
            { name: 'Primary articles', short: 'Primary', data: wn['Primary articles'] || [], color: C.green },
            { name: 'Manufactured products', short: 'Manufactured', data: wn['Manufactured products'] || [], color: C.blue },
            { name: 'WPI food index', short: 'Food', data: wn['WPI food index'] || [], color: C.orange }], rules: [0] })))));

    /* ================================================================ LABOUR */
    const P = (ind, age, g, s) => plfs(S, ind, age, g, s);
    const lthr = urL ? fmtMonth(urL[0]) : '';
    const Q = (S.plfs || {}).quarterly_ur || {}; const qThr = lastOf(Q['15 years and above|person|urban']);
    m.append(block('labour', 'Labour', 'The Periodic Labour Force Survey (PLFS) from MoSPI: monthly all-India estimates since April 2025 and a quarterly urban series since 2018. Rates use current weekly status (activity in the past seven days); months the survey did not publish are left as gaps.',
      staleNote(staleIn.includes('plfs') ? ['PLFS'] : []),
      el('div', { class: 'grid2' },
        chartCard({ title: 'Unemployment Rate by Area', units: 'Percent of labour force, ages 15+', through: lthr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [{ name: 'Urban', data: P('ur', '15 years and above', 'person', 'urban'), color: C.orange }, { name: 'All India', data: ur, color: C.blue }, { name: 'Rural', data: P('ur', '15 years and above', 'person', 'rural'), color: C.green }], dots: true })),
        chartCard({ title: 'Youth Unemployment', units: 'Percent of labour force, ages 15–29', through: lthr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [{ name: 'Urban', data: P('ur', '15-29 years', 'person', 'urban'), color: C.orange }, { name: 'All India', data: P('ur', '15-29 years', 'person', 'rural + urban'), color: C.blue }, { name: 'Rural', data: P('ur', '15-29 years', 'person', 'rural'), color: C.green }], dots: true })),
        chartCard({ title: 'Labour Force Participation Rate', units: 'Percent of population, ages 15+, all India', through: lthr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [{ name: 'Male', data: P('lfpr', '15 years and above', 'male', 'rural + urban'), color: C.navy }, { name: 'All', data: P('lfpr', '15 years and above', 'person', 'rural + urban'), color: C.blue }, { name: 'Female', data: P('lfpr', '15 years and above', 'female', 'rural + urban'), color: C.purple }], dots: true })),
        chartCard({ title: 'Unemployment by Sex', units: 'Percent of labour force, ages 15+, all India', through: lthr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [{ name: 'Female', data: P('ur', '15 years and above', 'female', 'rural + urban'), color: C.purple }, { name: 'Male', data: P('ur', '15 years and above', 'male', 'rural + urban'), color: C.navy }], dots: true })),
        chartCard({ title: 'Urban Unemployment Since 2018', units: 'Percent of labour force, urban, quarterly', through: qThr ? fmtMonth(qThr[0]) : '', note: 'Quarters plotted at their final month. The 2020 spike is the Covid-19 lockdown. The 2025 survey redesign may make recent quarters not strictly comparable with earlier ones; Jan–Mar 2025 was not published.', source: 'MoSPI, PLFS quarterly bulletin.' },
          lineChart({ series: [{ name: 'Ages 15–29', data: Q['15-29 years|person|urban'] || [], color: C.orange }, { name: 'Ages 15+', data: Q['15 years and above|person|urban'] || [], color: C.blue }] })),
        chartCard({ title: 'Worker Population Ratio', units: 'Percent of population employed, ages 15+, all India', through: lthr, source: 'MoSPI, PLFS monthly bulletin.' },
          lineChart({ series: [{ name: 'Male', data: P('wpr', '15 years and above', 'male', 'rural + urban'), color: C.navy }, { name: 'All', data: P('wpr', '15 years and above', 'person', 'rural + urban'), color: C.blue }, { name: 'Female', data: P('wpr', '15 years and above', 'female', 'rural + urban'), color: C.purple }], dots: true })))));

    /* ================================================================ ACTIVITY */
    const I = (S.iip || {}).new || {}; const ithr = iipL ? fmtMonth(iipL[0]) : '';
    const useKeys = Object.keys(I).filter((k) => k.startsWith('Use-based'));
    const im6 = iipG.slice(-6).map((d) => d[0]);
    m.append(block('activity', 'Industrial Activity', 'Monthly Index of Industrial Production (IIP) from MoSPI, rebased to 2022-23 in May 2026. Year-on-year growth swings with festival timing and working days; read single months with care.',
      staleNote(staleIn.includes('iip') ? ['IIP'] : []),
      el('div', { class: 'grid2' },
        chartCard({ title: 'IIP Growth', units: 'Percent change from a year earlier', through: ithr, note: 'The axis starts in 2022 because 2020-22 growth is distorted by the Covid-19 collapse and rebound.', source: 'MoSPI, Index of Industrial Production.' },
          lineChart({ series: [{ name: '2022-23 base', data: iipG, color: C.blue }, { name: '2011-12 base', data: (S.iip || {}).old_general || [], color: C.gray }], rules: [0], xStart: '2022-04' })),
        chartCard({ title: 'Capital and Consumer Goods', units: 'Percent change from a year earlier', through: ithr, note: 'Capital goods track investment; consumer durables and non-durables track household demand.', source: 'MoSPI, Index of Industrial Production (base 2022-23).' },
          lineChart({ series: [
            { name: 'Capital goods', short: 'Capital', data: I['Use-based category|Capital Goods'] || [], color: C.blue },
            { name: 'Consumer durables', short: 'Durables', data: I['Use-based category|Consumer Durables'] || [], color: C.orange },
            { name: 'Consumer non-durables', short: 'Non-durables', data: I['Use-based category|Consumer Non-durables'] || [], color: C.green },
            { name: 'Infrastructure / construction', short: 'Infra/constr.', data: I['Use-based category|Infrastructure/ Construction Goods'] || [], color: C.gray }], rules: [0] })),
        el('div', { class: 'card span2' }, table({ caption: 'IIP growth by sector and use (percent, y/y)', head: ['', ...im6.map(fmtMonth)],
          rows: [['General index', ...im6.map((p) => valueAt(iipG, p))]].concat(['Sectoral|Mining & Quarrying', 'Sectoral|Manufacturing', 'Sectoral|Electricity & Gas Supply'].concat(useKeys)
            .filter((k) => I[k]).map((k) => [k.split('|')[1], ...im6.map((p) => valueAt(I[k], p))])), totalRowIndex: 0 }),
        el('div', { class: 'src' }, 'Source: MoSPI, Index of Industrial Production (base 2022-23).')))));

    /* ================================================================ EXTERNAL */
    const bop = E.bop || []; const bL = lastOf(bop); const bthr = bL ? bL.label : '';
    const qsr = (key) => bop.filter((b) => b[key] != null).map((b) => [b.quarter_end, b[key]]);
    const Rv = E.reserves || []; const rL = lastOf(Rv);
    const T = (S.trade || {}).monthly || []; const tL = lastOf(T);
    const sv = E.services || []; const sL = lastOf(sv);
    m.append(block('external', 'External Sector', `Balance of payments, reserves and services trade from RBI releases; merchandise trade from the Commerce Ministry. Balance-of-payments figures are quarterly, in US dollars, by fiscal quarter.${isNum(E.import_cover_months) ? ` Reserves cover about ${num(E.import_cover_months, 1)} months of imports of goods and services (imports averaged over ${E.import_cover_basis}).` : ''}`,
      staleNote(['external', 'trade'].filter((n) => staleIn.includes(n))),
      el('div', { class: 'grid2' },
        chartCard({ title: 'Current Account Balance', units: 'Percent of GDP', through: bthr, note: 'A negative balance is a deficit. Share of GDP as stated in each RBI release.', source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [{ name: 'Current account', short: 'CA', data: qsr('ca_pct_gdp'), color: C.blue }], rules: [0], dots: true, freq: 'fyq' })),
        chartCard({ title: 'Foreign Investment Flows', units: 'US$ billion, net, per quarter', through: bthr, note: 'Portfolio flows are the market-sensitive part of the capital account. RBI releases before 2023 did not break these flows out in their main table.', source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [{ name: 'Direct investment', short: 'FDI', data: qsr('fdi'), color: C.blue }, { name: 'Portfolio investment', short: 'Portfolio', data: qsr('portfolio'), color: C.orange }], rules: [0], unit: '', freq: 'fyq' })),
        chartCard({ title: 'Current Account Components', units: 'US$ billion, net, per quarter', through: bthr, source: 'RBI, Developments in India’s Balance of Payments.' },
          lineChart({ series: [{ name: 'Services', data: qsr('services'), color: C.green }, { name: 'Secondary income (remittances)', short: 'Remittances etc.', data: qsr('secondary_income'), color: C.teal },
            { name: 'Primary income', data: qsr('primary_income'), color: C.gold }, { name: 'Goods', data: qsr('goods'), color: C.red }], rules: [0], unit: '', labelWidth: 130, freq: 'fyq' })),
        chartCard({ title: 'Foreign Exchange Reserves', units: 'US$ billion, end of week', through: rL ? fmtDay(rL[0]) : '', note: 'Week-to-week changes mix intervention, valuation (gold and non-dollar currencies) and other flows.', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [{ name: 'Total', data: Rv.map((r) => [r[0], r[1] != null ? r[1] / 1000 : null]), color: C.navy }, { name: 'Foreign currency assets', short: 'FCA', data: Rv.map((r) => [r[0], r[2] != null ? r[2] / 1000 : null]), color: C.blue },
            { name: 'Gold', data: Rv.map((r) => [r[0], r[3] != null ? r[3] / 1000 : null]), color: C.gold }], unit: '', labelWidth: 100 })),
        el('div', { class: 'card span2' }, table({ caption: 'Major items of the balance of payments (US$ billion, net)', head: ['', ...bop.slice(-5).map((b) => b.label + (b.status ? ` ${b.status}` : ''))],
          rows: [['Current account', 'current_account'], ['  Goods', 'goods'], ['  Services', 'services'], ['  Primary income', 'primary_income'], ['  Secondary income', 'secondary_income'],
            ['Current account, % of GDP', 'ca_pct_gdp'], ['Direct investment', 'fdi'], ['Portfolio investment', 'portfolio'], ['NRI deposits', 'nri_deposits'], ['ECBs to India', 'ecb'],
            ['Reserve assets (increase −)', 'reserve_change'], ['Errors and omissions', 'errors']].map(([lab, k]) => [lab, ...bop.slice(-5).map((b) => b[k] ?? null)]), totalRowIndex: 0 }),
        el('div', { class: 'note' }, 'P: preliminary; PR: partially revised. Each quarter shows its most recent release.'),
        el('div', { class: 'src' }, 'Source: RBI, Developments in India’s Balance of Payments (quarterly press releases).')),
        chartCard({ title: 'Merchandise Exports and Imports', units: 'US$ billion per month', through: tL ? fmtMonth(tL[0]) : '', note: 'The data bank loads a month several weeks after the ministry’s first (“quick”) estimate.', source: 'Ministry of Commerce and Industry, Export Import Data Bank.' },
          lineChart({ series: [{ name: 'Imports', data: T.map((r) => [r[0], r[2] != null ? r[2] / 1000 : null]), color: C.orange }, { name: 'Exports', data: T.map((r) => [r[0], r[1] != null ? r[1] / 1000 : null]), color: C.blue }], unit: '' })),
        chartCard({ title: 'Merchandise Trade Balance', units: 'US$ billion per month', through: tL ? fmtMonth(tL[0]) : '', source: 'Ministry of Commerce and Industry; india-macro calculation.' },
          lineChart({ series: [{ name: 'Trade balance', short: 'Balance', data: T.map((r) => [r[0], r[3] != null ? r[3] / 1000 : null]), color: C.red }], rules: [0], unit: '' })),
        chartCard({ title: 'Services Exports and Imports', units: 'US$ billion per month', through: sL ? fmtMonth(sL[0]) : '', note: 'Monthly estimates, revised when quarterly balance-of-payments data come out.', source: 'RBI, Monthly Data on India’s International Trade in Services.' },
          lineChart({ series: [{ name: 'Exports', data: sv.map((r) => [r[0], r[1] / 1000]), color: C.blue }, { name: 'Imports', data: sv.map((r) => [r[0], r[2] / 1000]), color: C.orange }], unit: '' })),
        chartCard({ title: 'Goods and Services Export Growth', units: 'Percent change from a year earlier', through: tL ? fmtMonth(tL[0]) : '', note: 'Single months swing with oil and gold prices and shipment timing.', source: 'Commerce Ministry; RBI; india-macro calculation.' },
          lineChart({ series: [{ name: 'Goods', data: T.map((r) => [r[0], r[4]]), color: C.blue }, { name: 'Services', data: sv.map((r) => [r[0], r[3]]), color: C.green }], rules: [0], xStart: '2022-01' })))));

    /* ================================================================ CREDIT */
    const bk = B.banks || [];
    m.append(block('credit', 'Credit and Money', 'Scheduled commercial banks’ business in India, fortnightly. Since December 2025 a fortnight ends on the 15th and the last day of each month.',
      staleNote(staleIn.includes('banking') ? ['banking'] : []),
      el('div', { class: 'grid2' },
        chartCard({ title: 'Bank Credit and Deposit Growth', units: 'Percent change from a year earlier', through: bkL ? fmtDay(bkL[0]) : '', note: 'Rates from July 2023 to June 2024 include the merger of HDFC Ltd. (a non-bank) with HDFC Bank.', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [{ name: 'Non-food credit', data: bk.map((r) => [r[0], r[2]]), color: C.blue }, { name: 'Deposits', data: bk.map((r) => [r[0], r[3]]), color: C.green }], rules: [0], xStart: '2018-01-01', labelWidth: 130 })),
        chartCard({ title: 'Broad Money (M3) Growth', units: 'Percent change from a year earlier', through: lastOf(B.m3) ? fmtDay(lastOf(B.m3)[0]) : '', source: 'RBI, Weekly Statistical Supplement.' },
          lineChart({ series: [{ name: 'M3', data: (B.m3 || []).map((r) => [r[0], r[1]]), color: C.purple }], rules: [0], xStart: '2018-01-01' })))));

    /* ================================================================ SOURCES */
    const stt = D.status || {};
    const label = { gdp: 'National accounts (GDP)', cpi: 'Consumer Price Index', wpi: 'Wholesale Price Index', iip: 'Index of Industrial Production', plfs: 'Periodic Labour Force Survey', rbi: 'RBI rates, yields and the reference rate', external: 'Balance of payments, reserves, services trade', banking: 'Bank credit, deposits and money', trade: 'Merchandise trade' };
    const statusRows = Object.keys(label).map((k) => [label[k], stt[k] ? (stt[k].ok ? 'OK' : 'Stale — source unreachable at last attempt') : '–', stt[k] && stt[k].updated ? stt[k].updated.replace('T', ' ').slice(0, 16) : '–']);
    statusRows.push(['Market prices (markets.json)', (M.failed || []).length ? `${M.failed.length} series stale` : 'OK', (M.generated_at || '').replace('T', ' ').slice(0, 16) || '–']);
    const flags = Object.values(S).flatMap((x) => (x && x.flags) || []);
    m.append(block('sources', 'Sources and Methods', 'Every figure comes from an official source or a market price and is refreshed once a day by an automated job.',
      el('div', { class: 'card' }, table({ caption: 'Refresh status', head: ['Dataset', 'Status', 'Last successful refresh (UTC)'], rows: statusRows })),
      el('div', { class: 'prose', html: `
        <h3>Markets</h3>
        <ul>
          <li><b>Equity indices, India VIX, exchange rates, Brent and gold</b>: daily closes from NSE, BSE, ICE and COMEX as carried by Yahoo Finance's public chart service. Exchange rates are interbank market rates, not the RBI/FBIL reference rate.</li>
          <li><b>G-sec yields and T-bill cut-offs</b>: the "Current Rates" panel of the <a href="https://www.rbi.org.in">RBI</a> website, recorded once a day. The RBI shows only the latest values, so the daily history starts when collection began.</li>
          <li><b>India 10-year yield, monthly</b>: the OECD's long-term interest rate for India (10-year government bonds, monthly average), via FRED. It is not spliced with the daily RBI benchmark.</li>
          <li><b>Derived market series</b> (india-macro calculations): Nifty 50 in dollars (index ÷ ₹/$ on the same day); Brent and gold in rupees (dollar price × ₹/$; gold per 10 grams, international price before import duty and GST, so below Indian retail prices); 200-day average and distance from the high (from daily closes since January 2016); spreads (differences of yields on the same date); and all changes in the markets table.</li>
        </ul>
        <h3>Economy</h3>
        <ul>
          <li><b>GDP, CPI, IIP, PLFS</b>: MoSPI, National Statistics Office, through <a href="https://api.mospi.gov.in">api.mospi.gov.in</a>. <b>WPI</b>: Office of the Economic Adviser, DPIIT, via the same API.</li>
          <li><b>Policy repo rate history</b>: RBI and MPC resolutions, extended automatically when the rate on the RBI website changes.</li>
          <li><b>Reserves, bank credit and deposits, M3</b>: the RBI's Weekly Statistical Supplement. <b>Balance of payments</b>: RBI quarterly releases. <b>Services trade</b>: RBI monthly releases. <b>Merchandise trade</b>: Commerce Ministry, <a href="https://tradestat.commerce.gov.in">Export Import Data Bank</a>.</li>
        </ul>
        <h3>How to read the numbers</h3>
        <ul>
          <li><b>Year-on-year rates.</b> Indian agencies do not publish seasonally adjusted GDP, CPI or IIP, so turning points show up later than in US-style annualised data.</li>
          <li><b>Base-year changes in 2026.</b> CPI moved to base 2024 (Feb 2026), GDP to 2022-23 (Feb 2026), IIP to 2022-23 (May 2026) and WPI to 2022-23 (Jun 2026). Only CPI has an official back series; for the others the old base is shown in gray and not spliced.</li>
          <li><b>Real repo rate</b> is ex post (repo minus realised year-on-year CPI inflation). <b>T-bill minus repo</b> reflects both expected policy and banking-system liquidity; it is not a clean forecast of rate moves.</li>
          <li><b>Update timing.</b> The data refresh once a day at about 06:00 IST (00:30 UTC), after the US close and before the Indian open, so all market figures are the previous session's closes.</li>
        </ul>
        <h3>Not yet covered</h3>
        <p>Foreign portfolio investor daily flows (NSDL), index valuations (P/E), overnight index swaps and corporate bond spreads are not included: their publishers do not offer automated access that works from the cloud servers that run the update. Central government finances and GST collections are also not yet included.</p>
        <h3>Code and data</h3>
        <p>The site and pipeline are in the <a href="https://github.com/saurabhroy/india-macro">india-macro repository</a>: <code>data/dashboard.json</code> (official statistics), <code>data/markets.json</code> (markets) and <code>data/history/</code> (collected histories).</p>` }),
      flags.length ? el('div', { class: 'prose' }, el('h3', {}, 'Data checks'), el('ul', {}, flags.map((t) => el('li', {}, t)))) : null));
  }

  boot(['data/dashboard.json', 'data/markets.json'], render, SECTIONS);
})();
