import { useEffect, useState } from 'react';
import { useApp } from '../AppContext';
import { shiftCellClass, ShiftTable } from '../components/ShiftTable';
import { api } from '../lib/api';
import { dateOf, dayOfWeek, daysInMonth, formatDateTime, monthLabel, parts, todayTokyo, WEEKDAYS } from '../lib/dates';
import type { PublishedShift } from '../lib/types';

/** 完成したシフト表（自分のシフト＋全員分） */
export function ShiftPage() {
  const { token, month, staffId, adminSession, admin, staffName } = useApp();
  const [shift, setShift] = useState<PublishedShift | null | undefined>(undefined);

  useEffect(() => {
    if (!month) return;
    setShift(undefined);
    const req = admin && adminSession ? api.adminShift(adminSession, month) : api.shift(token, month);
    req.then(setShift, () => setShift(null));
  }, [month, token, admin, adminSession]);

  if (!month) return <p className="empty card">まだ受付している月はありません。</p>;
  if (shift === undefined) return <p className="empty card">読み込み中…</p>;
  if (shift === null)
    return (
      <p className="empty card">
        {monthLabel(month)}のシフト表はまだ出ていません。
        {adminSession ? '「管理」→「シフト表の掲載」から Excel を読み込んでください。' : ''}
      </p>
    );

  const me = adminSession ? null : staffId;
  const mine = me ? shift.rows.find((r) => r.staff_id === me) : undefined;

  return (
    <>
      {me && (
        <section className="card">
          <h2 className="card-title">
            {monthLabel(month)}の自分のシフト
            <span className="card-title-sub">{staffName(me)}</span>
          </h2>
          {mine ? <MyShiftCalendar month={month} cells={mine.cells} /> : (
            <p className="info-box">シフト表にあなたの名前が見つかりません。管理者に確認してください。</p>
          )}
        </section>
      )}
      <section className="card">
        <h2 className="card-title">
          全員のシフト
          <span className="card-title-sub">更新 {formatDateTime(shift.updated_at)}</span>
        </h2>
        <ShiftTable shift={shift} month={month} meId={me} />
        <p className="muted small">表は横にスクロールできます。{me ? '色の付いた行があなたです。' : ''}</p>
      </section>
    </>
  );
}

/** 自分のシフトをカレンダーの形で */
function MyShiftCalendar({ month, cells }: { month: string; cells: string[] }) {
  const n = daysInMonth(month);
  const lead = dayOfWeek(dateOf(month, 1));
  const today = todayTokyo();
  return (
    <div className="calendar my-shift">
      <div className="cal-row cal-head">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={`cal-dow${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`}>
            {w}
          </span>
        ))}
      </div>
      <div className="cal-grid">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} className="cal-blank ms-blank" aria-hidden="true" />
        ))}
        {Array.from({ length: n }, (_, i) => {
          const d = dateOf(month, i + 1);
          const w = dayOfWeek(d);
          const v = cells[i] ?? '';
          return (
            <div key={d} className={`ms-cell ${shiftCellClass(v)}${d === today ? ' today' : ''}`}>
              <span className={`ms-num${w === 0 ? ' sun' : w === 6 ? ' sat' : ''}`}>{parts(d).d}</span>
              {/* 「75/1000」は「/」の後ろで折り返す */}
              <span className="ms-val">{v ? v.replace(/\//g, '/\u200b') : '—'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
