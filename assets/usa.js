/* The United States page: markets first, then the macro data, on one page.
   Data: data/usa.json (FRED, scripts/build_usa.py) and data/markets.json (scripts/build_markets.py). */
(function () {
  'use strict';
  const {
    C, el, fmtMonth, fmtDay, fmtShortDay, fmtCalQ, isNum, num, pct, signed, grouped, lastOf, fromDate, shiftYears,
    chartCard, lineChart, columnChart, curveChart, table, marketTable, block, tile, tileRow, staleNote, updown, boot,
  } = window.Macro;

  const SECTIONS = [['At a glance', 'glance'], ['Markets', 'markets'], ['Fed', 'fed'], ['Growth', 'gdp'], ['Labor', 'labor'],
    ['Inflation', 'inflation'], ['Activity', 'activity'], ['Budget', 'budget'], ['Sources', 'sources']];
  const US_MARKET_KEYS = ['spx', 'nasdaq', 'russell2000', 'vix', 'dxy', 'broad_dollar', 'eurusd', 'usdjpy', 'usdcny', 'brent', 'wti', 'gold', 'copper',
    'ust3m_fred', 'ust2y_fred', 'ust5y_fred', 'ust10y_fred', 'ust30y_fred', 'gs10_monthly', 'real10y', 'be10y', 'fwd5y5y', 'ig_oas', 'hy_oas', 'mort30', 'nfci',
    'effr', 'fed_upper', 'fed_lower', 'treasury', 'fed_futures'];

  function render(U, M) {
    M = M || { series: {} };
    const S = U.sections; const MS = M.series || {};
    const ms = (k) => (MS[k] || {}).stats || null;
    const md = (k) => (MS[k] || {}).data || [];
    const m = document.getElementById('app');
    const today = (M.generated_at || U.generated_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const G = S.gdp || {}, L = S.labor || {}, P = S.inflation || {}, A = S.activity || {}, Bd = S.budget || {};
    const last = (a) => lastOf(a || []);
    const bp = (v) => (isNum(v) ? `${signed(v * 100, 0)} bp` : '–');
    const chgBp = (v, lab) => (isNum(v) ? `${signed(v, 0)} bp ${lab}` : null);

    // fed funds futures: implied average effective rate by contract month
    const FP = M.fed_path || {};
    const effr = FP.effr ? FP.effr.value : (ms('effr') || {}).last;
    const contracts = (FP.contracts || []).map((c) => ({ ...c, chg: isNum(effr) ? (c.rate - effr) * 100 : null }));
    const in12 = contracts.length > 12 ? contracts[12] : lastOf(contracts);
    const tgt = FP.target || (ms('fed_upper') && ms('fed_lower') ? { upper: ms('fed_upper').last, lower: ms('fed_lower').last, date: ms('fed_upper').date } : null);

    /* ================================================================ AT A GLANCE */
    const spx = ms('spx'), t10 = ms('ust10y'), s210 = ms('us2s10s'), vix = ms('vix'), hy = ms('hy_oas'), dxy = ms('dxy'), be = ms('be10y'), mort = ms('mort30');
    const gq = last(G.real_saar), pay = last(L.payrolls_chg), pay3 = last(L.payrolls_3m), ur = last(L.unrate), cl = last(L.claims_4wk);
    const cpce = last((P.core_pce || {}).yoy), ccpi = last((P.core_cpi || {}).yoy), def = last(Bd.deficit_12m_pct_gdp);
    m.append(block('glance', 'At a Glance', null,
      tileRow('Markets', [
        tile('S&P 500', spx ? grouped(spx.last, 0, 'en-US') : '–', '', spx ? fmtDay(spx.date) : '', spx && isNum(spx.ytd) ? `${signed(spx.ytd, 1, '%')} YTD` : null, spx ? updown(spx.ytd) : ''),
        tile('10-year Treasury', t10 ? pct(t10.last, 2) : '–', '', t10 ? fmtDay(t10.date) : '', t10 ? chgBp(t10.ytd, 'YTD') : null),
        tile('2s10s slope', s210 ? bp(s210.last) : '–', '', '10-year minus 2-year Treasury', s210 ? chgBp(s210.ytd, 'YTD') : null),
        tile('VIX', vix ? num(vix.last, 1) : '–', '', vix ? `Implied 30-day S&P volatility · ${fmtShortDay(vix.date)}` : '', vix && isNum(vix.w1) ? `${signed(vix.w1, 1)} on the week` : null),
        tile('High-yield spread', hy ? bp(hy.last) : '–', '', hy ? `ICE BofA US HY OAS · ${fmtShortDay(hy.date)}` : '', hy ? chgBp(hy.ytd, 'YTD') : null),
        tile('Dollar (DXY)', dxy ? num(dxy.last, 1) : '–', '', dxy ? fmtDay(dxy.date) : '', dxy && isNum(dxy.ytd) ? `${signed(dxy.ytd, 1, '%')} YTD` : null),
      ]),
      tileRow('Fed and inflation', [
        tile('Fed funds target', tgt ? `${num(tgt.lower, 2)}–${num(tgt.upper, 2)}%` : '–', '', tgt ? `Effective ${pct(effr, 2)} · ${fmtShortDay(tgt.date)}` : ''),
        tile('Priced in 12 months', in12 ? pct(in12.rate, 2) : '–', '', in12 ? `Fed funds futures, ${fmtMonth(in12.month)} average` : '', in12 && isNum(in12.chg) ? `${signed(in12.chg, 0)} bp vs. today’s effective rate` : null),
        tile('10-year breakeven', be ? pct(be.last, 2) : '–', '', be ? `Nominal minus TIPS yield · ${fmtShortDay(be.date)}` : ''),
        tile('Core PCE inflation', cpce ? pct(cpce[1]) : '–', '12-mo', cpce ? `${fmtMonth(cpce[0])} · Fed target 2%` : ''),
        tile('Core CPI inflation', ccpi ? pct(ccpi[1]) : '–', '12-mo', ccpi ? fmtMonth(ccpi[0]) : ''),
        tile('30-year mortgage', mort ? pct(mort.last, 2) : '–', '', mort ? `Freddie Mac survey · ${fmtShortDay(mort.date)}` : ''),
      ]),
      tileRow('Economy', [
        tile('Real GDP', gq ? pct(gq[1]) : '–', 'ar', gq ? `${fmtCalQ(gq[0])} · q/q annualised` : ''),
        tile('GDPNow', G.gdpnow ? pct(G.gdpnow[1]) : '–', 'ar', G.gdpnow ? `Atlanta Fed nowcast, ${fmtCalQ(G.gdpnow[0])}` : ''),
        tile('Payrolls', pay ? `${signed(pay[1], 0)}k` : '–', '', pay ? fmtMonth(pay[0]) : '', pay3 ? `3-month average ${signed(pay3[1], 0)}k` : null),
        tile('Unemployment', ur ? pct(ur[1]) : '–', '', ur ? fmtMonth(ur[0]) : ''),
        tile('Initial claims', cl ? `${grouped(cl[1] / 1000, 0, 'en-US')}k` : '–', '', cl ? `4-week average, week of ${fmtShortDay(cl[0])}` : ''),
        tile('Federal deficit', def ? pct(-def[1]) : '–', 'of GDP', def ? `12 months to ${fmtMonth(def[0])}` : ''),
      ]),
      el('p', { class: 'foot-note' }, 'Market prices are the latest daily closes when the data were refreshed (once a day, after the US close). Economic data are seasonally adjusted; quarterly growth is annualised.')));
    const stale = (U.stale || []).concat((M.failed || []).filter((k) => US_MARKET_KEYS.includes(k)));
    const st = staleNote(stale.map((k) => (MS[k] || {}).name || k));
    if (st) m.append(st);

    /* ================================================================ MARKETS */
    const mt = marketTable(M, [
      { name: 'Treasury yields (%; changes in bp)', rows: [{ k: 'ust3m' }, { k: 'ust2y' }, { k: 'ust5y' }, { k: 'ust10y' }, { k: 'ust30y' }, { k: 'us2s10s' }, { k: 'us3m10y' }, { k: 'mort30', label: '30-year mortgage (weekly)' }] },
      { name: 'Inflation-priced', rows: [{ k: 'real10y' }, { k: 'be10y' }, { k: 'fwd5y5y' }] },
      { name: 'Credit and risk', rows: [{ k: 'ig_oas' }, { k: 'hy_oas' }, { k: 'vix', dp: 2 }, { k: 'nfci', label: 'Financial conditions (NFCI, weekly)', dp: 2, cdp: 2 }] },
      { name: 'Equities', rows: [{ k: 'spx', dp: 0, color: true }, { k: 'nasdaq', dp: 0, color: true }, { k: 'russell2000', dp: 0, color: true }] },
      { name: 'Dollar (% changes)', rows: [{ k: 'dxy', dp: 2 }, { k: 'broad_dollar', dp: 2 }, { k: 'eurusd', dp: 4 }, { k: 'usdjpy', dp: 2 }, { k: 'usdcny', dp: 4 }, { k: 'usdinr', label: 'USD/INR', dp: 2 }] },
      { name: 'Commodities', rows: [{ k: 'brent', dp: 2 }, { k: 'wti', dp: 2 }, { k: 'gold', dp: 0 }, { k: 'copper', dp: 3 }] },
    ]);
    const uc = M.us_curve || {};
    const curves = [];
    if (uc.latest) curves.push({ name: fmtDay(uc.latest.date), color: C.blue, pts: uc.latest.points });
    if (uc.m1) curves.push({ name: fmtDay(uc.m1.date), color: C.orange, pts: uc.m1.points, dash: true, labels: false });
    if (uc.y1) curves.push({ name: fmtDay(uc.y1.date), color: C.gray, pts: uc.y1.points, dash: true, labels: false });
    m.append(block('markets', 'Markets', 'Treasury yields are the official daily par yields; TIPS, breakevens, credit spreads and the NFCI come from FRED; equities, the dollar and commodities are daily closes via Yahoo Finance. Changes are measured from the last close on or before the comparison date.',
      el('div', { class: 'card span2' }, mt,
        el('div', { class: 'note' }, 'Price changes in percent; yields and spreads in basis points; the VIX and NFCI in index points. Weekly series show no one-day change. Credit spreads are option-adjusted spreads over Treasuries.'),
        el('div', { class: 'src' }, 'Sources: U.S. Treasury; Federal Reserve Board and ICE Data Indices, Freddie Mac and Chicago Fed via FRED; Cboe, S&P, Nasdaq, FTSE Russell, ICE and CME via Yahoo Finance. India-macro calculations.')),
      el('div', { class: 'grid2' },
        chartCard({ title: 'Treasury Yield Curve', units: 'Percent; maturity on a log scale', through: uc.latest ? fmtDay(uc.latest.date) : '', source: 'U.S. Treasury, daily par yield curve rates.' },
          curveChart({ curves })),
        chartCard({ title: '2-Year and 10-Year Treasury Yields', units: 'Percent', through: t10 ? fmtDay(t10.date) : '', note: 'The 2-year tracks expected Fed policy; the 10-year adds expected inflation and a term premium.', source: 'U.S. Treasury via FRED.' },
          lineChart({ series: [{ name: '10-year', data: md('ust10y'), color: C.navy }, { name: '2-year', data: md('ust2y'), color: C.orange }], dp: 2 })),
        chartCard({ title: 'What Is in the 10-Year Yield', units: 'Percent', through: ms('real10y') ? fmtDay(ms('real10y').date) : '', note: 'Nominal yield = real (TIPS) yield + breakeven inflation. The breakeven also carries inflation-risk and liquidity premia, so it is not a pure inflation forecast.', source: 'Federal Reserve Board via FRED.' },
          lineChart({ series: [{ name: 'Nominal 10-year', short: 'Nominal', data: md('ust10y'), color: C.navy }, { name: 'Real (TIPS)', short: 'Real', data: md('real10y'), color: C.blue }, { name: 'Breakeven', data: md('be10y'), color: C.orange }], rules: [0], dp: 2 })),
        chartCard({ title: 'Corporate Credit Spreads', units: 'Option-adjusted spread over Treasuries, percentage points', through: hy ? fmtDay(hy.date) : '', note: 'FRED carries only the latest three years of the ICE BofA indices.', source: 'ICE Data Indices via FRED.' },
          lineChart({ series: [{ name: 'High yield', data: md('hy_oas'), color: C.red }, { name: 'Investment grade', short: 'Inv. grade', data: md('ig_oas'), color: C.blue }], dp: 2, unit: ' pp' })),
        chartCard({ title: 'S&P 500 and Its 200-Day Average', units: 'Index level', through: spx ? fmtDay(spx.date) : '', note: 'Daily closes over the past year; weekly before that. The 200-day average is computed from daily closes.', source: 'S&P Dow Jones Indices via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'S&P 500', data: fromDate(md('spx'), '2021-01-01'), color: C.navy }, { name: '200-day avg.', data: fromDate(md('spx_ma200'), '2021-01-01'), color: C.orange, width: 1.5 }], dp: 0, unit: '' })),
        chartCard({ title: 'Equity Volatility (VIX)', units: 'Index (annualised percent)', through: vix ? fmtDay(vix.date) : '', note: 'Expected S&P 500 volatility over the next 30 days, from option prices.', source: 'Cboe via Yahoo Finance.' },
          lineChart({ series: [{ name: 'VIX', data: fromDate(md('vix'), '2020-01-01'), color: C.red }], dp: 1, unit: '' })))));

    /* ================================================================ FED */
    const steps = fromDate(md('fed_mid_steps'), '2021-01-01');
    const stepLine = steps.length ? steps.concat(lastOf(steps)[0] < today ? [[today, lastOf(steps)[1]]] : []) : [];
    const path = contracts.map((c) => [`${c.month}-15`, c.rate]);
    m.append(block('fed', 'The Fed and What Markets Price', 'Fed funds futures settle on the average effective federal funds rate over their contract month, so 100 minus the futures price is the market’s price for that month’s average rate. Prices include a risk premium and average over days before and after each meeting, so they are not a pure forecast of decisions.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Federal Funds Rate: Actual and Market-Implied Path', units: 'Percent', through: FP.as_of ? fmtDay(FP.as_of) : '', note: 'Target midpoint is the middle of the FOMC’s target range. The implied path is plotted at mid-month for each futures contract.', source: 'Federal Reserve via FRED; CME fed funds futures via Yahoo Finance; india-macro calculation.' },
          lineChart({ series: [{ name: 'Target midpoint', short: 'Target mid', data: stepLine, color: C.navy, step: true }, { name: 'Effective rate', short: 'Effective', data: fromDate(md('effr'), '2021-01-01'), color: C.lightgray, width: 1.2, label: false },
            { name: 'Futures-implied', short: 'Implied', data: path, color: C.orange, dots: true, dash: true }], dp: 2, vlines: [{ at: today, label: 'Today' }] })),
        el('div', { class: 'card' }, table({ caption: 'Fed funds futures: implied average effective rate', head: ['Contract month', 'Implied rate (%)', 'vs. effective now (bp)', '25 bp moves priced'],
          rows: contracts.map((c) => [fmtMonth(c.month), num(c.rate, 3), isNum(c.chg) ? signed(c.chg, 0) : null, isNum(c.chg) ? signed(c.chg / 25, 1) : null]) }),
        el('div', { class: 'note' }, `Effective federal funds rate ${pct(effr, 2)}${FP.effr ? ` on ${fmtDay(FP.effr.date)}` : ''}. Positive numbers mean hikes priced, negative mean cuts. The current month’s contract averages days already past with the rest of the month. Prices as of ${FP.as_of ? fmtDay(FP.as_of) : '–'}.`),
        el('div', { class: 'src' }, 'Source: CME Group 30-day fed funds futures via Yahoo Finance; Federal Reserve Bank of New York via FRED.')))));

    /* ================================================================ GROWTH */
    const gnow = G.gdpnow;
    m.append(block('gdp', 'Growth', `Real GDP from BEA, seasonally adjusted. ${gnow ? `The Atlanta Fed’s GDPNow model puts ${fmtCalQ(gnow[0])} growth at ${pct(gnow[1])} (annualised).` : ''}`,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Real GDP', units: 'Percent change, annualised and from a year earlier', through: gq ? fmtCalQ(gq[0]) : '', note: 'The axis starts in 2022: 2020-21 swings (−28% to +35% annualised) would flatten everything else.', source: 'BEA via FRED.' },
          lineChart({ series: [{ name: 'Quarterly, annualised', short: 'q/q ar', data: G.real_saar, color: C.blue, dots: true }, { name: 'From a year earlier', short: '4-quarter', data: G.real_yoy, color: C.gray }], rules: [0], xStart: '2022-01-01', freq: 'q' })),
        chartCard({ title: 'Real Final Sales to Private Domestic Purchasers', units: 'Percent change, annualised and from a year earlier', through: last(G.fspdp_saar) ? fmtCalQ(last(G.fspdp_saar)[0]) : '', note: 'Consumer spending plus private fixed investment: a steadier read on private demand that excludes trade, inventories and government.', source: 'BEA via FRED; india-macro calculation from levels.' },
          lineChart({ series: [{ name: 'Quarterly, annualised', short: 'q/q ar', data: G.fspdp_saar, color: C.blue, dots: true }, { name: 'From a year earlier', short: '4-quarter', data: G.fspdp_yoy, color: C.gray }], rules: [0], xStart: '2022-01-01', freq: 'q' })))));

    /* ================================================================ LABOR */
    m.append(block('labor', 'Labor Market', 'Payrolls and unemployment from the BLS monthly jobs report; openings from JOLTS; initial claims weekly from the Labor Department. October 2025 household-survey data were never collected because of the federal shutdown, so some lines break there.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'Nonfarm Payrolls', units: 'Monthly change, thousands', through: pay ? fmtMonth(pay[0]) : '', source: 'BLS via FRED; india-macro calculation.' },
          columnChart({ data: L.payrolls_chg, overlay: L.payrolls_3m, overlayName: '3-mo avg.', xStart: '2022-01-01', unit: 'k' })),
        chartCard({ title: 'Unemployment Rate', units: 'Percent of labor force', through: ur ? fmtMonth(ur[0]) : '', note: 'U-6 adds discouraged and marginally attached workers and those part time for economic reasons.', source: 'BLS via FRED.' },
          lineChart({ series: [{ name: 'U-6', data: L.u6, color: C.gray }, { name: 'Unemployment (U-3)', short: 'U-3', data: L.unrate, color: C.blue }], xStart: '2015-01-01' })),
        chartCard({ title: 'Prime-Age Employment Rate', units: 'Percent of population aged 25–54 with a job', through: last(L.epop_prime) ? fmtMonth(last(L.epop_prime)[0]) : '', source: 'BLS via FRED.' },
          lineChart({ series: [{ name: 'Prime-age EPOP', data: L.epop_prime, color: C.navy }], xStart: '2015-01-01' })),
        chartCard({ title: 'Job Openings per Unemployed Person', units: 'Ratio', through: last(L.vu) ? fmtMonth(last(L.vu)[0]) : '', note: 'Above 1, there are more openings than unemployed people.', source: 'BLS (JOLTS and CPS) via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'V/U', data: L.vu, color: C.purple }], rules: [1], unit: '', dp: 2, xStart: '2015-01-01' })),
        chartCard({ title: 'Initial Jobless Claims', units: 'Thousands, weekly', through: cl ? fmtDay(cl[0]) : '', source: 'Department of Labor via FRED.' },
          lineChart({ series: [{ name: 'Weekly', data: (L.claims || []).map(([d, v]) => [d, v / 1000]), color: C.lightgray, width: 1.2 }, { name: '4-week average', short: '4-wk avg.', data: (L.claims_4wk || []).map(([d, v]) => [d, v / 1000]), color: C.blue }], unit: 'k', dp: 0 })),
        chartCard({ title: 'Wage Growth', units: 'Percent change', through: last(L.ahe_yoy) ? fmtMonth(last(L.ahe_yoy)[0]) : '', note: 'Average hourly earnings, all private employees; the ECI (wages and salaries, private industry) controls for shifts in the mix of jobs and is quarterly.', source: 'BLS via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'AHE, 12-month', short: 'AHE 12-mo', data: L.ahe_yoy, color: C.blue }, { name: 'AHE, 3-month annualised', short: 'AHE 3-mo ar', data: L.ahe_3m, color: C.lightgray, width: 1.2 }, { name: 'ECI, 12-month', short: 'ECI 12-mo', data: L.eci_yoy, color: C.orange, dots: true }], xStart: '2022-01-01', labelWidth: 130 })))));

    /* ================================================================ INFLATION */
    const pthr = last((P.core_pce || {}).yoy) ? fmtMonth(last(P.core_pce.yoy)[0]) : '';
    const cthr = last((P.core_cpi || {}).yoy) ? fmtMonth(last(P.core_cpi.yoy)[0]) : '';
    const s = (k, f) => (P[k] || {})[f] || [];
    m.append(block('inflation', 'Inflation', 'The Fed targets 2% inflation in the PCE price index. Core excludes food and energy. Three-month annualised rates show momentum; they are noisier than 12-month rates.',
      el('div', { class: 'grid2' },
        chartCard({ title: 'PCE Inflation', units: 'Percent change from 12 months earlier', through: pthr, source: 'BEA via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'Headline PCE', short: 'Headline', data: s('pce', 'yoy'), color: C.gray }, { name: 'Core PCE', short: 'Core', data: s('core_pce', 'yoy'), color: C.blue }], rules: [2], xStart: '2016-01-01' })),
        chartCard({ title: 'CPI Inflation', units: 'Percent change from 12 months earlier', through: cthr, note: 'October 2025 CPI was not collected (federal shutdown), so 12-month rates for October 2026 cannot be computed.', source: 'BLS via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'Headline CPI', short: 'Headline', data: s('cpi', 'yoy'), color: C.gray }, { name: 'Core CPI', short: 'Core', data: s('core_cpi', 'yoy'), color: C.blue }], rules: [2], xStart: '2016-01-01' })),
        chartCard({ title: 'Core Inflation Momentum', units: 'Percent change over 3 months, annualised', through: pthr, source: 'BEA and BLS via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'Core PCE', data: s('core_pce', 'ann3m'), color: C.blue }, { name: 'Core CPI', data: s('core_cpi', 'ann3m'), color: C.orange }], rules: [2], xStart: '2021-01-01' })),
        chartCard({ title: 'Inflation Expectations', units: 'Percent', through: ms('be10y') ? fmtDay(ms('be10y').date) : '', note: 'Market measures (breakevens) are daily; the University of Michigan survey of households’ year-ahead expectations is monthly.', source: 'Federal Reserve Board and University of Michigan via FRED.' },
          lineChart({ series: [{ name: 'Households, 1-year ahead', short: 'UMich 1-yr', data: fromDate(P.mich || [], '2016-01-01'), color: C.gray }, { name: '10-year breakeven', short: '10-yr BE', data: md('be10y'), color: C.orange }, { name: '5-year, 5-year forward', short: '5y5y', data: md('fwd5y5y'), color: C.blue }], rules: [2], dp: 2, labelWidth: 120 })))));

    /* ================================================================ ACTIVITY */
    const lm = (a) => last(a) || [null, null];
    m.append(block('activity', 'Activity and Households', null,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Consumer Spending', units: 'Percent change from 12 months earlier', through: last(A.real_pce_yoy) ? fmtMonth(last(A.real_pce_yoy)[0]) : '', note: 'Retail sales are nominal; real PCE is inflation-adjusted and covers services.', source: 'Census Bureau and BEA via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'Retail sales (nominal)', short: 'Retail sales', data: A.retail_yoy, color: C.orange }, { name: 'Real PCE', data: A.real_pce_yoy, color: C.blue }], rules: [0], xStart: '2022-01-01' })),
        chartCard({ title: 'Housing Starts and Permits', units: 'Thousands of units, annual rate', through: last(A.houst) ? fmtMonth(last(A.houst)[0]) : '', source: 'Census Bureau via FRED.' },
          lineChart({ series: [{ name: 'Permits', data: A.permit, color: C.gray }, { name: 'Starts', data: A.houst, color: C.blue }], unit: 'k', dp: 0, xStart: '2015-01-01' })),
        chartCard({ title: 'Industrial Production', units: 'Percent change from 12 months earlier', through: last(A.indpro_yoy) ? fmtMonth(last(A.indpro_yoy)[0]) : '', source: 'Federal Reserve Board via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: 'Industrial production', short: 'IP', data: A.indpro_yoy, color: C.blue }], rules: [0], xStart: '2022-01-01' })),
        el('div', { class: 'card' }, table({ caption: 'Latest monthly readings', head: ['', 'Latest', 'Month'],
          rows: [['Retail sales, 1-month change (%)', lm(A.retail_mom)[1], lm(A.retail_mom)[0] && fmtMonth(lm(A.retail_mom)[0])],
            ['Real PCE, 1-month change (%)', lm(A.real_pce_mom)[1], lm(A.real_pce_mom)[0] && fmtMonth(lm(A.real_pce_mom)[0])],
            ['Industrial production, 1-month change (%)', lm(A.indpro_mom)[1], lm(A.indpro_mom)[0] && fmtMonth(lm(A.indpro_mom)[0])],
            ['Housing starts (thousands, annual rate)', grouped(lm(A.houst)[1], 0, 'en-US'), lm(A.houst)[0] && fmtMonth(lm(A.houst)[0])],
            ['Building permits (thousands, annual rate)', grouped(lm(A.permit)[1], 0, 'en-US'), lm(A.permit)[0] && fmtMonth(lm(A.permit)[0])],
            ['Consumer sentiment (UMich index)', lm(A.umcsent)[1], lm(A.umcsent)[0] && fmtMonth(lm(A.umcsent)[0])],
            ['Personal saving rate (%)', lm(A.psavert)[1], lm(A.psavert)[0] && fmtMonth(lm(A.psavert)[0])]], numericDp: 1 }),
        el('div', { class: 'src' }, 'Sources: Census Bureau, BEA, Federal Reserve Board, University of Michigan via FRED.')))));

    /* ================================================================ BUDGET */
    m.append(block('budget', 'Federal Budget', null,
      el('div', { class: 'grid2' },
        chartCard({ title: 'Federal Budget Balance, Past 12 Months', units: 'Percent of GDP (negative = deficit)', through: def ? fmtMonth(def[0]) : '', note: 'Sum of the last 12 monthly Treasury statements over nominal GDP averaged across the latest four quarters. Monthly figures are not seasonally adjusted, and shifts in payment timing move the 12-month sum.', source: 'Treasury Monthly Statement and BEA via FRED; india-macro calculation.' },
          lineChart({ series: [{ name: '12-month balance', short: 'Balance', data: Bd.deficit_12m_pct_gdp, color: C.red }], rules: [0], xStart: '2015-01-01' })),
        chartCard({ title: 'Federal Debt Held by the Public', units: 'Percent of GDP', through: last(Bd.debt_held_by_public_pct_gdp) ? fmtCalQ(last(Bd.debt_held_by_public_pct_gdp)[0]) : '', source: 'Treasury and BEA via FRED.' },
          lineChart({ series: [{ name: 'Debt held by the public', short: 'Debt', data: Bd.debt_held_by_public_pct_gdp, color: C.navy }], freq: 'q' })))));

    /* ================================================================ SOURCES */
    m.append(block('sources', 'Sources and Methods', 'Every figure comes from an official source or a market price and is refreshed once a day by an automated job.',
      el('div', { class: 'card' }, table({ caption: 'Refresh status', head: ['Dataset', 'Status', 'Last refresh (UTC)'], rows: [
        ['US economic data (FRED)', (U.stale || []).length ? `${U.stale.length} series stale` : 'OK', (U.generated_at || '').replace('T', ' ').slice(0, 16)],
        ['Market prices', (M.failed || []).length ? `${M.failed.length} series stale` : 'OK', (M.generated_at || '').replace('T', ' ').slice(0, 16)]] })),
      el('div', { class: 'prose', html: `
        <ul>
          <li><b>Economic data</b>: BEA (GDP, PCE), BLS (jobs, CPI, wages), Census (retail sales, housing), the Federal Reserve Board (industrial production), the Treasury (monthly budget), the University of Michigan and the Atlanta Fed (GDPNow), all through <a href="https://fred.stlouisfed.org">FRED</a>. Growth rates are computed from the published seasonally adjusted levels by matching dates, so a month that was never published leaves a gap rather than a wrong comparison.</li>
          <li><b>Treasury yields</b>: the Treasury's <a href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates">daily par yield curve</a>, with FRED's copy for earlier history. <b>TIPS yields, breakevens, credit spreads (ICE BofA), the mortgage rate (Freddie Mac), NFCI (Chicago Fed) and the fed funds rate and target</b>: FRED.</li>
          <li><b>Equities, VIX, the dollar, commodities and fed funds futures</b>: daily closes via Yahoo Finance's public chart service. Commodity prices are front-month futures.</li>
          <li><b>Update timing.</b> The data refresh once a day at about 00:30 UTC (7:30 pm New York time in winter), after the US close. FRED posts most daily rates with a one-day lag, so those rows can be a day older than equity prices; each row shows its own date.</li>
        </ul>` })));
  }

  boot(['data/usa.json', 'data/markets.json'], render, SECTIONS);
})();
