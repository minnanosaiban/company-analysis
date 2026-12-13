// 会社を比べるページの「同業種の中の位置」: 業種の全社を1つの指標で並べ、中央値と選んだ会社の順位を示す。
import { esc, isNum } from '../lib/fields.js?v=e38669b0c4';
import { optionsHtml } from '../lib/ui_common.js?v=e38669b0c4';
import { mountChart, themeColors } from '../lib/charts.js?v=e38669b0c4';
import { addImageButton, addTableButtons } from '../lib/download_ui.js?v=e38669b0c4';
import { metricCell, unitLabel } from '../lib/export.js?v=e38669b0c4';
import { COMPARE_ROWS, PEER_KEYS, peerRanking, median } from '../lib/chartdata.js?v=e38669b0c4';

const ROW = Object.fromEntries(COMPARE_ROWS.map((m) => [m.key, m]));
const MAX_BARS = 40;   // 図に出すのは上位と、選んだ会社（全社は保存で）
const ym = (fy) => `${fy.slice(0, 4)}/${fy.slice(5, 7)}`;
const fmt = (m, v) => (isNum(v) ? (v * m.scale).toLocaleString('ja-JP', { minimumFractionDigits: m.digits, maximumFractionDigits: m.digits }) : '—');

export function renderPeers(el, ctx, { codes, companies, COLORS }) {
  const { data, params } = ctx;
  // 比べる範囲: 分類（細かい）か、業種（33業種）。初めは、先頭の会社の分類
  const by = params.get('pb') === 'ind' || !data.classes.has(companies[0].k) ? 'i' : 'k';
  const options = by === 'k'
    ? [...data.classes.values()].map((k) => [k.no, `${k.industry}／${k.name}`])
    : data.industries.map((i) => [i, i]);
  const fallback = by === 'k' ? companies[0].k : companies[0].i;
  const group = options.some(([v]) => v === params.get('pi')) ? params.get('pi') : fallback;
  const groupName = by === 'k' ? data.classes.get(group).name : group;
  const key = PEER_KEYS.includes(params.get('pk')) ? params.get('pk') : 'roe';
  const m = ROW[key];
  const res = peerRanking(data, group, key, by);
  const ranked = res.rows.filter((r) => r.rank !== null);
  const shown = ranked.filter((r, i) => i < MAX_BARS || codes.includes(r.e));
  const colorOf = (e) => (codes.includes(e) ? COLORS[codes.indexOf(e)] : null);
  const picked = res.rows.filter((r) => codes.includes(r.e));

  el.innerHTML = `
    <h3 class="bar-title" style="margin-top:2rem">同業種の中の位置</h3>
    <div class="ctl-row">
      <div><label for="p-by">比べる範囲</label><select id="p-by">${optionsHtml([['cls', '分類'], ['ind', '業種']], by === 'k' ? 'cls' : 'ind')}</select></div>
      <div><label for="p-ind">${by === 'k' ? '分類' : '業種'}</label><select id="p-ind">${optionsHtml(options, group)}</select></div>
      <div><label for="p-key">指標</label><select id="p-key">${optionsHtml(PEER_KEYS.map((k) => [k, ROW[k].label]), key)}</select></div>
    </div>
    <p class="small">${esc(groupName)} ${res.rows.length.toLocaleString()}社の中央値：<b>${fmt(m, res.median)}</b> ${esc(m.unit)}${res.count < res.rows.length ? `（値のある${res.count}社で計算）` : ''}
      ${picked.map((r) => `<br><span style="color:${colorOf(r.e)}">●</span> ${esc(r.name)}：${fmt(m, r.value)} ${esc(m.unit)}（${r.rank === null ? '値なし' : `大きい順で ${r.rank}位／${res.count}社`}）`).join('')}</p>
    ${res.count && res.count < 5 ? '<p class="tag-note">ℹ 会社数が少ないため、順位や中央値は参考程度にしてください。</p>' : ''}
    <p class="tag-note">ℹ 各社の最新期の値です。決算期・会計基準が異なる会社を含みます。対象は、このサイトに収録している会社（有価証券報告書を提出している会社）だけです。${ranked.length > shown.length ? `図は大きい順の${MAX_BARS}社と、選んだ会社だけを表示しています（全社は保存できます）。` : ''}</p>
    <div id="p-dl"></div>
    <div class="chart-card" id="p-chart"></div>`;

  el.querySelector('#p-by').addEventListener('change', (e) => ctx.update({ pb: e.target.value === 'ind' ? 'ind' : '', pi: '' }));
  el.querySelector('#p-ind').addEventListener('change', (e) => ctx.update({ pi: e.target.value }));
  el.querySelector('#p-key').addEventListener('change', (e) => ctx.update({ pk: e.target.value }));

  addTableButtons(el.querySelector('#p-dl'), `同業種比較_${groupName}_${m.label}`, () => {
    // 指標ごとの中央値の行を先頭に置き、続けて、選んだ指標の順に全社を並べる
    const head = ['順位', '証券コード', '会社名', '決算期', '会計基準', '連結・個別', ...COMPARE_ROWS.map((r) => unitLabel(r.label, r.unit))];
    const med = ['', '', `中央値（${groupName}）`, '', '', '', ...COMPARE_ROWS.map((r) => metricCell(r, median(res.rows.map((x) => x.values[r.key]))))];
    const body = res.rows.map((r) => [r.rank, r.sec, r.name, r.fy, r.std, r.cons ? '連結' : '個別', ...COMPARE_ROWS.map((c) => metricCell(c, r.values[c.key]))]);
    return { sheets: [{ name: `${groupName}の比較`, rows: [head, med, ...body], widths: [8, 12, 30, 12, 10, 10] }] };
  });

  const card = el.querySelector('#p-chart');
  if (!shown.length) { card.innerHTML = '<div class="empty">この指標の値がある会社がありません。</div>'; return; }
  const box = document.createElement('div');
  card.appendChild(box);
  const tc = themeColors();
  const med = res.median * m.scale;
  const chart = mountChart(box, {
    grid: { left: 8, right: 24, top: 26, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'item',
      formatter: (p) => { const r = shown[p.dataIndex]; return `${esc(r.name)}<br>FY ${ym(r.fy)}（${esc(r.std)}）<br>${esc(m.label)}：<b>${fmt(m, r.value)}</b> ${esc(m.unit)}（${r.rank}位）`; },
    },
    xAxis: { type: 'value', position: 'top', axisLabel: { color: tc.muted, fontSize: 10 }, splitLine: { lineStyle: { color: tc.line } } },
    yAxis: {
      type: 'category', inverse: true, data: shown.map((r) => r.name), axisTick: { show: false }, axisLine: { lineStyle: { color: tc.line } },
      axisLabel: { color: tc.fg, fontSize: 10, interval: 0, width: 130, overflow: 'truncate' },
    },
    series: [{
      type: 'bar', barCategoryGap: '30%',
      data: shown.map((r) => ({ value: r.value * m.scale, itemStyle: { color: colorOf(r.e) || tc.other } })),
      markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: tc.muted, width: 1 }, label: { show: false }, data: [{ xAxis: med }] },
    }],
  }, { height: Math.max(180, shown.length * 20 + 50) });
  addImageButton(card, chart, `${groupName}の${m.label}（${m.unit}・最新期。点線は中央値 ${fmt(m, res.median)}）`,
    picked.filter((r) => r.rank !== null).map((r) => ({ name: r.name, color: colorOf(r.e) })));
}
