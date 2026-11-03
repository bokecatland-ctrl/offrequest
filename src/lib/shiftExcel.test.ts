import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { guessSheet, parseSheet, readWorkbook } from './shiftExcel';
import type { AdminStaff } from './types';

const staff: AdminStaff[] = [
  { id: 'a', name: '高橋', shift_name: 'TAKAHASHI', sort_order: 1, active: true },
  { id: 'b', name: '鈴木', shift_name: 'SUZUKI', sort_order: 2, active: true },
];

/** 実際のシフト表に近い形：上に見出し行、D 列に氏名、E〜AI 列に1〜31日 */
function makeBook(): ArrayBuffer {
  const header = ['', '', '', '氏名', ...Array.from({ length: 31 }, (_, i) => String(i + 1))];
  const row = (name: string, fill: (d: number) => string) => ['JP4', '', '', name, ...Array.from({ length: 31 }, (_, i) => fill(i + 1))];
  const aoa = [
    ['2026年11月 シフト表'],
    header,
    row('TAKAHASHI', (d) => (d === 3 ? '/' : d === 7 ? '有休' : '75/1000')),
    row(' SUZUKI ', (d) => (d % 2 ? '/' : '')),
    row('FUJISAWA', () => 'A'),
    ['', '', '', '公休数', ...Array.from({ length: 31 }, () => '2')],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['10月']]), '2026年10月');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), '2026年11月');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

describe('シフト表（Excel）の読み込み', () => {
  it('対象月のシートを選ぶ', () => {
    expect(guessSheet(['2026年10月', '2026年11月'], '2026-11')).toBe('2026年11月');
    expect(guessSheet(['10月', '11月'], '2026-11')).toBe('11月');
    expect(guessSheet(['Sheet1', 'Sheet2'], '2026-11')).toBe('Sheet2');
  });

  it('D 列の氏名と E〜AI 列の31日分を読み、名簿と一致する行に印を付ける', async () => {
    const wb = await readWorkbook(makeBook());
    const p = await parseSheet(wb, '2026年11月', staff);
    const names = p.candidates.map((c) => c.name);
    expect(names).toEqual(['氏名', 'TAKAHASHI', 'SUZUKI', 'FUJISAWA', '公休数']);
    const t = p.candidates[1];
    expect(t.staff_id).toBe('a');
    expect(t.matched).toBe(true);
    expect(t.cells).toHaveLength(31);
    expect(t.cells[2]).toBe('/');
    expect(t.cells[6]).toBe('有休');
    expect(t.cells[0]).toBe('75/1000');
    expect(p.candidates[2].staff_id).toBe('b'); // 前後の空白は無視
    expect(p.candidates[3].matched).toBe(false);
  });
});
