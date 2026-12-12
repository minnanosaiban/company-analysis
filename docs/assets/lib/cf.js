// CFパターン分類（営業CF・投資CF・財務CF の符号で、経営フェーズを8パターンに分ける）。
// tests/make_expected.py の PATTERN（Python の基準実装）と同じ定義。変えるときは両方そろえる。

export const PATTERNS = [
  { key: '1,-1,-1',  name: '優良安定型', desc: '営業＋・投資拡大・借入返済。最も健全な姿',           color: '#5a9e76' },
  { key: '1,-1,1',   name: '積極成長型', desc: '営業＋・投資拡大・借入増。攻めの成長フェーズ',       color: '#5b88c0' },
  { key: '1,1,-1',   name: 'リストラ型', desc: '営業＋・資産売却・借入返済。事業縮小／資産整理',     color: '#cf9257' },
  { key: '1,1,1',    name: '資金蓄積型', desc: '営業＋・売却・借入とも増。流動性確保フェーズ',       color: '#9c7b6c' },
  { key: '-1,-1,1',  name: '成長投資型', desc: '営業赤・投資拡大・借入で凌ぐ。創業期/赤字成長',     color: '#9b85c1' },
  { key: '-1,1,-1',  name: '再建型',     desc: '営業赤・資産売却で借入返済。再建途上',               color: '#a9a45a' },
  { key: '-1,1,1',   name: '危機型',     desc: '営業赤・売却＋借入で資金繰り。流動性危機',           color: '#cc8aae' },
  { key: '-1,-1,-1', name: '末期型',     desc: '全マイナス。事業継続性に黄信号',                     color: '#c4676b' },
];
export const PATTERN_BY_KEY = Object.fromEntries(PATTERNS.map((p) => [p.key, p]));
export const PATTERN_NAMES = PATTERNS.map((p) => p.name);
export const PATTERN_COLOR = Object.fromEntries(PATTERNS.map((p) => [p.name, p.color]));

const sign = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.sign(v) : null);

/** パターン名を返す。値の欠損、または 0 を含むときは null。 */
export function classifyCF(op, inv, fin) {
  const s = [sign(op), sign(inv), sign(fin)];
  if (s.some((x) => x === null || x === 0)) return null;
  const p = PATTERN_BY_KEY[s.join(',')];
  return p ? p.name : null;
}
