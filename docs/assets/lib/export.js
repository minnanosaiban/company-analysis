// 表の保存（Excel・CSV）。画面に依存しない（テストできる部分）。ライブラリは使わない。
//
// 表の形: sheets = [{ name, rows, widths?, header? }]
//   rows の1行目は見出し（header: false なら見出しなし）。
//   セル: 文字列／数値／null（空欄）／{ v: 数値, f: 'int'|'dec1'|'dec2'|'pct1' }

export const SOURCE_LINES = [
  '出典: EDINET閲覧（提出）サイト https://disclosure2.edinet-fsa.go.jp/ 、公共データ利用規約（第1.0版） https://www.digital.go.jp/resources/open_data/public_data_license_v1.0',
  '加工: 有価証券報告書（XBRL）から minnanosaiban が抽出・変換・集計しています。政府が作成した情報そのものではありません。',
  '注意: 元の提出書類と異なる場合があります。正確な内容は各社の有価証券報告書で確認してください。',
];

// 表示の形式。xf は styles.xml の cellXfs の番号、digits は CSV の小数の桁数
const FORMATS = {
  int:  { xf: 2, digits: 2 },   // 億円は、CSV では百万円の位まで残す
  dec1: { xf: 3, digits: 1 },
  dec2: { xf: 4, digits: 2 },
  pct1: { xf: 5, digits: 1 },   // 値は割合（0.113）。表示は 11.3%
};

const isCell = (c) => c !== null && typeof c === 'object';
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/** 指標の定義（unit, scale, digits）と生の値から、セルを作る。% は Excel のパーセント表示にする。 */
export function metricCell(metric, raw) {
  if (!isNumber(raw)) return null;
  if (metric.unit === '%') return { v: raw, f: 'pct1' };
  return { v: raw * metric.scale, f: metric.unit === '億円' || metric.digits === 0 ? 'int' : metric.digits === 1 ? 'dec1' : 'dec2' };
}

/** 見出しに書く単位（% は、セルの表示に % が付くので、書かない）。 */
export const unitLabel = (label, unit) => (unit === '%' ? label : `${label}（${unit}）`);

// ── CSV ─────────────────────────────────────────────

function csvValue(cell) {
  if (cell === null || cell === undefined) return '';
  if (isCell(cell)) {
    if (!isNumber(cell.v)) return '';
    const { digits } = FORMATS[cell.f] || FORMATS.dec2;
    // CSV では、% の列は「11.3%」と書く（Excel で開くと割合として読まれる）
    return cell.f === 'pct1' ? `${(cell.v * 100).toFixed(digits)}%` : String(Number(cell.v.toFixed(digits)));
  }
  if (typeof cell === 'number') return isNumber(cell) ? String(cell) : '';
  const s = String(cell);
  // 表計算ソフトが数式として実行しないようにする
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** 1枚の表を CSV の文字列にする（UTF-8 の BOM 付き・CRLF）。末尾に出典を付ける。 */
export function toCsv(rows) {
  const lines = rows.map((r) => r.map(csvValue).join(','));
  lines.push('', ...SOURCE_LINES.map(csvValue));
  return `﻿${lines.join('\r\n')}\r\n`;
}

// ── xlsx（zip は無圧縮で作る） ────────────────────────────

const xml = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function columnName(i) {
  let n = i + 1; let s = '';
  while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** シート名に使えない文字を除き、31文字以内で重ならないようにする。 */
export function sheetNames(names) {
  const used = new Set();
  return names.map((raw) => {
    const base = String(raw).replace(/[\\/?*:[\]]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet';
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 28)} ${i}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function cellXml(ref, cell, isHeader) {
  const style = isHeader ? ' s="1"' : '';
  if (cell === null || cell === undefined || cell === '') return isHeader ? `<c r="${ref}"${style}/>` : '';
  if (isCell(cell)) {
    if (!isNumber(cell.v)) return '';
    return `<c r="${ref}" s="${(FORMATS[cell.f] || FORMATS.dec2).xf}"><v>${cell.v}</v></c>`;
  }
  if (typeof cell === 'number') return isNumber(cell) ? `<c r="${ref}"${style}><v>${cell}</v></c>` : '';
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`;
}

function sheetXml({ rows, widths = [], header = true }) {
  const nCols = Math.max(1, ...rows.map((r) => r.length));
  const cols = Array.from({ length: nCols }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[i] || 14}" customWidth="1"/>`).join('');
  const data = rows.map((r, y) =>
    `<row r="${y + 1}">${r.map((c, x) => cellXml(`${columnName(x)}${y + 1}`, c, header && y === 0)).join('')}</row>`).join('');
  const pane = header
    ? '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'
    : '';
  const filter = header && rows.length > 1 ? `<autoFilter ref="A1:${columnName(nCols - 1)}${rows.length}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${cols}</cols><sheetData>${data}</sheetData>${filter}</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="#,##0.00"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="游ゴシック"/></font><font><b/><sz val="11"/><name val="游ゴシック"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EDF3"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 無圧縮の zip。files: [[パス, 文字列]] */
function zip(files) {
  const enc = new TextEncoder();
  const parts = []; const central = [];
  let offset = 0;
  const record = (size) => { const b = new Uint8Array(size); return [b, new DataView(b.buffer)]; };
  files.forEach(([path, text]) => {
    const name = enc.encode(path); const body = enc.encode(text); const crc = crc32(body);
    const [local, l] = record(30);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true);
    l.setUint16(12, 0x21, true);   // 日付（1980-01-01）
    l.setUint32(14, crc, true); l.setUint32(18, body.length, true); l.setUint32(22, body.length, true); l.setUint16(26, name.length, true);
    parts.push(local, name, body);
    const [dir, d] = record(46);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x0800, true);
    d.setUint16(14, 0x21, true);
    d.setUint32(16, crc, true); d.setUint32(20, body.length, true); d.setUint32(24, body.length, true); d.setUint16(28, name.length, true);
    d.setUint32(42, offset, true);
    central.push(dir, name);
    offset += local.length + name.length + body.length;
  });
  const dirSize = central.reduce((s, b) => s + b.length, 0);
  const [end, e] = record(22);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, dirSize, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let p = 0;
  all.forEach((b) => { out.set(b, p); p += b.length; });
  return out;
}

/** xlsx のバイト列。最後に「出典・注意」のシートを付ける。 */
export function buildXlsx(sheets) {
  const all = [...sheets, { name: '出典・注意', header: false, widths: [120], rows: SOURCE_LINES.map((s) => [s]) }];
  const names = sheetNames(all.map((s) => s.name));
  const NS = 'http://schemas.openxmlformats.org';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${all.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${NS}/package/2006/relationships">${all.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${all.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...all.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);
}

/** ファイル名に使えない文字を除く。 */
export const safeFileName = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 80);
