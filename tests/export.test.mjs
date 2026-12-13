// 保存（Excel・CSV）と、同業種の順位の確認。実行: node tests/export.test.mjs [書き出し先.xlsx]
import { readFileSync, writeFileSync } from 'node:fs';
import { toCsv, buildXlsx, metricCell, unitLabel, columnName, sheetNames, crc32 } from '../docs/assets/lib/export.js';
import { buildData, periodRows } from '../docs/assets/lib/data.js';
import { selectedCompanies } from '../docs/assets/lib/selection.js';
import { applyFilters } from '../docs/assets/lib/filters.js';
import { peerRanking, median, COMPARE_ROWS } from '../docs/assets/lib/chartdata.js';

let failed = 0; let n = 0;
const check = (name, got, want) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`NG   ${name}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`); }
};

const oku = { unit: '億円', scale: 1e-8, digits: 0 };
const pct = { unit: '%', scale: 100, digits: 1 };
check('金額は億円', metricCell(oku, 123456000000), { v: 1234.56, f: 'int' });
check('比率は割合のまま', metricCell(pct, 0.113), { v: 0.113, f: 'pct1' });
check('欠損は空欄', metricCell(pct, null), null);
check('見出しの単位', [unitLabel('ROE', '%'), unitLabel('売上', '億円')], ['ROE', '売上（億円）']);

const csv = toCsv([['会社', '売上', 'ROE'], ['A "1",社', metricCell(oku, 123456000000), metricCell(pct, -0.05)], ['=1+1', null, -3]]);
const lines = csv.split('\r\n');
check('CSV の BOM', csv.charCodeAt(0), 0xfeff);
check('CSV の引用符・単位', lines[1], '"A ""1"",社",1234.56,-5.0%');
check('CSV の数式の無効化', lines[2], '"\'=1+1",,-3');
check('CSV の出典', csv.includes('出典: EDINET'), true);

check('列名', [columnName(0), columnName(25), columnName(26), columnName(701), columnName(702)], ['A', 'Z', 'AA', 'ZZ', 'AAA']);
check('シート名', sheetNames(['a/b', 'a b', 'x'.repeat(40)]), ['a b', 'a b 2', 'x'.repeat(31)]);
check('CRC32', crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

const load = (f) => JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url), 'utf8'));
const data = buildData(load('meta.json'), load('companies.json'), load('financials.json'), 'data/', load('classes.json'));
const P = (s) => new URLSearchParams(s);
const sosho = selectedCompanies(P('m=cls&cls=1101'), data).list;
check('分類で選ぶ', [sosho.length > 0, sosho.every((c) => c.k === '1101')], [true, true]);
check('分類の番号は、すべて一覧にある', data.companies.filter((c) => !data.classes.has(c.k)).length, 0);
const rows = periodRows(data, 0);
check('上場区分の絞り込み', applyFilters(rows, P('ls=1')).length + applyFilters(rows, P('ls=0')).length, rows.length);
check('分類で比べる', peerRanking(data, '1101', 'roe', 'k').rows.length, sosho.length);
const res = peerRanking(data, '卸売業', 'equity_ratio');
const vals = res.rows.map((r) => r.value).filter((v) => v !== null);
check('業種の全社', res.rows.length, data.companies.filter((c) => c.i === '卸売業').length);
check('大きい順', vals, [...vals].sort((a, b) => b - a));
check('順位の先頭', res.rows[0].rank, 1);
check('中央値', res.median, median(vals));
check('中央値（偶数件）', median([1, 4, 2, 3]), 2.5);

if (process.argv[2]) {
  const m = COMPARE_ROWS.find((r) => r.key === 'equity_ratio');
  writeFileSync(process.argv[2], buildXlsx([{ name: '卸売業/比較', rows: [['会社', unitLabel(m.label, m.unit)], ...res.rows.map((r) => [r.name, metricCell(m, r.value)])] }]));
}
console.log(failed ? `失敗 ${failed}/${n}` : `すべて成功（${n} 件）`);
process.exit(failed ? 1 : 0);
