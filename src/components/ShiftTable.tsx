import { dateOf, dayOfWeek, daysInMonth, parts, WEEKDAYS } from '../lib/dates';
import { dayColor, holidayName } from '../lib/holidays';
import type { PublishedShift } from '../lib/types';

/** セルの中身に合わせた見た目（公休・有休は色を変える） */
export function shiftCellClass(v: string): string {
  if (!v) return '';
  if (v === '/' || v === '公休' || v === '休') return 's-off';
  if (v.includes('有')) return 's-paid';
  return 's-work';
}

/** 全員分のシフト表（スタッフ行 × 日付列）。自分の行を強調する */
export function ShiftTable({ shift, month, meId }: { shift: PublishedShift; month: string; meId: string | null }) {
  const days = daysInMonth(month);
  const dates = Array.from({ length: days }, (_, i) => dateOf(month, i + 1));
  return (
    <div className="table-wrap shift-wrap">
      <table className="month-table shift-table">
        <thead>
          <tr>
            <th className="sticky-col">名前</th>
            {dates.map((d) => {
              const w = dayOfWeek(d);
              return (
                <th key={d} className={dayColor(d)} title={holidayName(d) ?? undefined}>
                  <span className="th-day">{parts(d).d}</span>
                  <span className="th-dow">{WEEKDAYS[w]}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shift.rows.map((r, i) => {
            const mine = !!meId && r.staff_id === meId;
            return (
              <tr key={i} className={mine ? 'shift-me' : ''}>
                <th className="sticky-col name-cell" title={r.name}>
                  <span className="truncate">{r.name}</span>
                </th>
                {r.cells.slice(0, days).map((v, j) => (
                  <td key={j} className={shiftCellClass(v)}>
                    {v}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
