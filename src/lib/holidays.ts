// 日本の祝日（「国民の祝日に関する法律」の決まりで計算する。外部のサービスは使わない）
//   固定の日・ハッピーマンデー・春分/秋分の日・振替休日・国民の休日に対応（2020年以降の決まり）
import { dateOf } from './dates';

const cache = new Map<number, Map<string, string>>();

function ymd(y: number, m: number, d: number): string {
  return dateOf(`${y}-${String(m).padStart(2, '0')}`, d);
}

/** その月の第 n 月曜日 */
function nthMonday(y: number, m: number, n: number): number {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const firstMonday = 1 + ((8 - first) % 7);
  return firstMonday + (n - 1) * 7;
}

function addDay(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function dow(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 1年分の祝日（日付 → 名前） */
export function holidaysOfYear(y: number): Map<string, string> {
  const hit = cache.get(y);
  if (hit) return hit;
  const h = new Map<string, string>();
  const shunbun = Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  const shubun = Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  h.set(ymd(y, 1, 1), '元日');
  h.set(ymd(y, 1, nthMonday(y, 1, 2)), '成人の日');
  h.set(ymd(y, 2, 11), '建国記念の日');
  h.set(ymd(y, 2, 23), '天皇誕生日');
  h.set(ymd(y, 3, shunbun), '春分の日');
  h.set(ymd(y, 4, 29), '昭和の日');
  h.set(ymd(y, 5, 3), '憲法記念日');
  h.set(ymd(y, 5, 4), 'みどりの日');
  h.set(ymd(y, 5, 5), 'こどもの日');
  h.set(ymd(y, 7, nthMonday(y, 7, 3)), '海の日');
  h.set(ymd(y, 8, 11), '山の日');
  h.set(ymd(y, 9, nthMonday(y, 9, 3)), '敬老の日');
  h.set(ymd(y, 9, shubun), '秋分の日');
  h.set(ymd(y, 10, nthMonday(y, 10, 2)), 'スポーツの日');
  h.set(ymd(y, 11, 3), '文化の日');
  h.set(ymd(y, 11, 23), '勤労感謝の日');

  // 国民の休日：祝日にはさまれた平日（例：敬老の日と秋分の日の間）
  for (const d of [...h.keys()]) {
    const mid = addDay(d, 1);
    if (!h.has(mid) && h.has(addDay(d, 2)) && dow(mid) !== 0) h.set(mid, '国民の休日');
  }
  // 振替休日：祝日が日曜なら、その後のいちばん近い祝日でない日
  for (const d of [...h.keys()].sort()) {
    if (dow(d) !== 0) continue;
    let next = addDay(d, 1);
    while (h.has(next)) next = addDay(next, 1);
    h.set(next, '振替休日');
  }
  cache.set(y, h);
  return h;
}

/** 祝日なら名前、そうでなければ null */
export function holidayName(date: string): string | null {
  return holidaysOfYear(Number(date.slice(0, 4))).get(date) ?? null;
}

/** 曜日の色：日曜・祝日は赤（sun）、土曜は青（sat） */
export function dayColor(date: string): '' | 'sun' | 'sat' {
  if (holidayName(date)) return 'sun';
  const w = dow(date);
  return w === 0 ? 'sun' : w === 6 ? 'sat' : '';
}
