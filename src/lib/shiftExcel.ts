// 完成したシフト表（Excel）を読み込む。
//   シフト表の形：1人1行。氏名は D 列、1日〜31日は E 列〜AI 列（第6章）。
//   読み込みは管理者の画面だけで行い、表（氏名＋31日分の文字）にして保存する。
import type { WorkBook } from 'xlsx';
import type { AdminStaff } from './types';

export const NAME_COL = 3; // D
export const FIRST_DAY_COL = 4; // E

export interface ShiftRow {
  name: string;
  staff_id: string | null;
  cells: string[]; // 31個（1日〜31日）
}

export interface ParsedSheet {
  sheetName: string;
  /** D 列に名前がある行すべて（掲載するかは管理者が選ぶ） */
  candidates: (ShiftRow & { matched: boolean; filled: number })[];
}

/** xlsx ライブラリは大きいので、読み込むときだけ取り込む */
export async function readWorkbook(file: ArrayBuffer): Promise<WorkBook> {
  const XLSX = await import('xlsx');
  return XLSX.read(file, { type: 'array', cellDates: false });
}

function norm(v: unknown): string {
  return String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** シート1枚を、名前のある行の一覧にする（シフト表上の氏名が名簿と一致する行に印を付ける） */
export async function parseSheet(wb: WorkBook, sheetName: string, staff: AdminStaff[]): Promise<ParsedSheet> {
  const XLSX = await import('xlsx');
  const ws = wb.Sheets[sheetName];
  // raw: false → Excel で表示されている文字のまま（"75/1000" や "有休" など）
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '', blankrows: false });
  const byName = new Map(staff.filter((s) => s.shift_name.trim()).map((s) => [norm(s.shift_name), s.id]));
  const candidates: ParsedSheet['candidates'] = [];
  for (const row of grid) {
    const name = norm(row[NAME_COL]);
    if (!name) continue;
    const cells = Array.from({ length: 31 }, (_, i) => norm(row[FIRST_DAY_COL + i]));
    const staffId = byName.get(name) ?? null;
    candidates.push({ name, staff_id: staffId, cells, matched: !!staffId, filled: cells.filter(Boolean).length });
  }
  return { sheetName, candidates };
}

/** 対象月に合いそうなシートを選ぶ（「11月」「2026.11」などを含む名前。なければ最後のシート） */
export function guessSheet(sheetNames: string[], month: string): string {
  const [y, m] = month.split('-').map(Number);
  const patterns = [`${y}年${m}月`, `${m}月`, `${y}.${m}`, `${y}-${String(m).padStart(2, '0')}`, `${y}/${m}`];
  for (const p of patterns) {
    const hit = sheetNames.find((n) => n.replace(/\s/g, '').includes(p));
    if (hit) return hit;
  }
  return sheetNames[sheetNames.length - 1] ?? '';
}
