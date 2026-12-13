// 保存ボタン（Excel・CSV・図の画像）。画面の部品。
import { toCsv, buildXlsx, safeFileName } from './export.js?v=e38669b0c4';
import { themeColors } from './charts.js?v=e38669b0c4';

export function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * el に「Excelで保存」「CSVで保存」を置く。
 * build(): { sheets, csv }（csv は行の配列。省略時は1枚目のシート）。押したときに作る。
 */
export function addTableButtons(el, name, build) {
  const box = document.createElement('div');
  box.className = 'dl-row';
  box.innerHTML = '<button class="btn" type="button" data-dl="xlsx">Excelで保存</button><button class="btn" type="button" data-dl="csv">CSVで保存</button>';
  box.querySelector('[data-dl="xlsx"]').addEventListener('click', () => {
    const { sheets } = build();
    saveBlob(new Blob([buildXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeFileName(name)}.xlsx`);
  });
  box.querySelector('[data-dl="csv"]').addEventListener('click', () => {
    const { sheets, csv } = build();
    saveBlob(new Blob([toCsv(csv || sheets[0].rows)], { type: 'text/csv;charset=utf-8' }), `${safeFileName(name)}.csv`);
  });
  el.appendChild(box);
  return box;
}

const FONT = '"Noto Sans JP", system-ui, sans-serif';

/** 長い文章を、幅に収まるように折り返す。 */
function wrap(g, text, width) {
  const lines = [''];
  for (const ch of text) {
    const next = lines[lines.length - 1] + ch;
    if (g.measureText(next).width > width && lines[lines.length - 1]) lines.push(ch);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

/** 図を、見出し・凡例・出典を付けた PNG にする（資料に貼っても、何の図か分かるように）。 */
function savePng(chart, title, legend) {
  const img = new Image();
  const tc = themeColors();
  img.onload = () => {
    const ratio = 2;
    const width = Math.max(chart.getWidth(), 360);
    const canvas = document.createElement('canvas');
    let g = canvas.getContext('2d');
    g.font = `13px ${FONT}`;
    const titleLines = wrap(g, title, width - 24);
    // 凡例の配置
    g.font = `12px ${FONT}`;
    const items = []; let x = 12; let row = 0;
    legend.forEach((l) => {
      const w = 16 + g.measureText(l.name).width + 16;
      if (x + w > width - 12 && x > 12) { x = 12; row += 1; }
      items.push({ ...l, x, row });
      x += w;
    });
    g.font = `10px ${FONT}`;
    const source = wrap(g, '出典：EDINET（金融庁）有価証券報告書、公共データ利用規約（第1.0版）。minnanosaiban が加工。', width - 24);
    const top = 10 + titleLines.length * 19 + (legend.length ? (row + 1) * 18 : 0);
    const height = top + chart.getHeight() + source.length * 15 + 10;
    canvas.width = width * ratio; canvas.height = height * ratio;
    g = canvas.getContext('2d');
    g.scale(ratio, ratio);
    g.fillStyle = tc.bg; g.fillRect(0, 0, width, height);
    g.textBaseline = 'middle';
    g.fillStyle = tc.fg; g.font = `13px ${FONT}`;
    titleLines.forEach((t, i) => g.fillText(t, 12, 18 + i * 19));
    g.font = `12px ${FONT}`;
    items.forEach((l) => {
      const y = 10 + titleLines.length * 19 + l.row * 18 + 9;
      g.fillStyle = l.color; g.beginPath(); g.arc(l.x + 5, y, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = tc.fg; g.fillText(l.name, l.x + 16, y);
    });
    g.drawImage(img, (width - chart.getWidth()) / 2, top, chart.getWidth(), chart.getHeight());
    g.fillStyle = tc.muted; g.font = `10px ${FONT}`;
    source.forEach((t, i) => g.fillText(t, 12, top + chart.getHeight() + 10 + i * 15));
    canvas.toBlob((b) => saveBlob(b, `${safeFileName(title)}.png`), 'image/png');
  };
  img.src = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: tc.bg });
}

/** 図のカードに「画像で保存」を置く。legend: [{ name, color }] */
export function addImageButton(card, chart, title, legend = []) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn link img-save';
  b.textContent = '画像で保存';
  b.setAttribute('aria-label', `${title} の図を画像で保存`);
  b.addEventListener('click', () => savePng(chart, title, legend));
  card.appendChild(b);
}
