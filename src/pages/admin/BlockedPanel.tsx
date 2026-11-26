import { useEffect, useState } from 'react';
import { useApp } from '../../AppContext';
import { api } from '../../lib/api';
import { addMonths, dateOf, dayOfWeek, daysInMonth, diffDays, monthLabel, parts, shortDate, todayTokyo, WEEKDAYS } from '../../lib/dates';
import type { AdminBlockedDay } from '../../lib/types';

type CapDay = { date: string; capacity: number; offs: string[] };

/** 続いている日付で、同じ設定のものを1つの期間にまとめる */
function groupBy<T extends { date: string }>(days: T[], same: (a: T, b: T) => boolean): T[][] {
  const groups: T[][] = [];
  for (const d of days) {
    const last = groups[groups.length - 1];
    const prev = last?.[last.length - 1];
    if (prev && same(prev, d) && diffDays(prev.date, d.date) === 1) last.push(d);
    else groups.push([d]);
  }
  return groups;
}

/** 選んだ日付を、続いている期間ごとに [開始, 終了] にする（DB 関数は期間で受け取るため） */
function toRanges(dates: string[]): [string, string][] {
  const sorted = [...dates].sort();
  const ranges: [string, string][] = [];
  for (const d of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && diffDays(last[1], d) === 1) last[1] = d;
    else ranges.push([d, d]);
  }
  return ranges;
}

/**
 * 受付しない日・希望休の枠。
 * カレンダーで日付をタップして複数選び、「受付しない日にする」「1人までにする」「元に戻す」を押す。
 */
export function DaySettingsPanel() {
  const { adminSession, admin, run, staffName, data, month } = useApp();
  const [blocked, setBlocked] = useState<AdminBlockedDay[] | null>(null);
  const [caps, setCaps] = useState<CapDay[] | null>(null);
  const [view, setView] = useState(month ?? todayTokyo().slice(0, 7));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [askReason, setAskReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const max = admin?.settings.max_per_day ?? 2;

  const load = () => {
    if (!adminSession) return;
    api.adminBlockedDays(adminSession).then(setBlocked, () => setBlocked([]));
    api.adminDayCapacity(adminSession).then(setCaps, () => setCaps([]));
  };
  useEffect(load, [adminSession, data]);

  if (!adminSession) return null;

  const blockedMap = new Map((blocked ?? []).map((b) => [b.date, b]));
  const capMap = new Map((caps ?? []).map((c) => [c.date, c]));
  const picked = [...selected].sort();
  const today = todayTokyo();

  const toggle = (d: string) => {
    const next = new Set(selected);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    setSelected(next);
  };

  const done = () => {
    setSelected(new Set());
    setAskReason(false);
    setReason('');
    load();
  };

  // 受付しない日にする（同じ日の枠の設定は外す）
  const setBlockedDays = async () => {
    setBusy(true);
    const ok = await run(async () => {
      for (const [s, e] of toRanges(picked)) await api.adminSaveBlockedDays(adminSession, s, e, reason);
      const capDates = picked.filter((d) => capMap.has(d));
      if (capDates.length) await api.adminDeleteDayCapacity(adminSession, capDates);
    }, `${picked.length}日を受付しない日にしました`);
    setBusy(false);
    if (ok) done();
  };

  // 1人までにする（同じ日の受付しない設定は外す）
  const setCapacityDays = async () => {
    setBusy(true);
    const ok = await run(async () => {
      for (const [s, e] of toRanges(picked)) await api.adminSaveDayCapacity(adminSession, s, e, 1);
      const blockedDates = picked.filter((d) => blockedMap.has(d));
      if (blockedDates.length) await api.adminDeleteBlockedDays(adminSession, blockedDates);
    }, `${picked.length}日を1人までにしました`);
    setBusy(false);
    if (ok) done();
  };

  // 元に戻す（いつもの日にする）
  const resetDays = async () => {
    setBusy(true);
    const ok = await run(async () => {
      const b = picked.filter((d) => blockedMap.has(d));
      const c = picked.filter((d) => capMap.has(d));
      if (b.length) await api.adminDeleteBlockedDays(adminSession, b);
      if (c.length) await api.adminDeleteDayCapacity(adminSession, c);
    }, `${picked.length}日をいつもの日に戻しました`);
    setBusy(false);
    if (ok) done();
  };

  const n = daysInMonth(view);
  const lead = dayOfWeek(dateOf(view, 1));

  return (
    <div className="stack">
      <section className="card">
        <h2 className="card-title">受付しない日・希望休の枠</h2>
        <p className="muted small">
          日付をタップして選び（もう一度タップで解除）、下のボタンを押します。複数の日をまとめて選べます。
          「受付しない日」は希望休・希望有休を受け付けません。「1人まで」はその日の希望休を1人にします（いつもは{max}人）。
          すでに入っている希望は消さずに残り、「月間一覧」で知らせます。
        </p>

        <div className="picker-head">
          <button type="button" className="icon-btn" onClick={() => setView(addMonths(view, -1))} aria-label="前の月">
            ‹
          </button>
          <strong>{monthLabel(view)}</strong>
          <button type="button" className="icon-btn" onClick={() => setView(addMonths(view, 1))} aria-label="次の月">
            ›
          </button>
        </div>
        <div className="calendar picker">
          <div className="cal-row cal-head">
            {WEEKDAYS.map((w, i) => (
              <span key={w} className={`cal-dow${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`}>
                {w}
              </span>
            ))}
          </div>
          <div className="cal-grid">
            {Array.from({ length: lead }, (_, i) => (
              <span key={`b${i}`} className="pk-blank" aria-hidden="true" />
            ))}
            {Array.from({ length: n }, (_, i) => {
              const d = dateOf(view, i + 1);
              const w = dayOfWeek(d);
              const b = blockedMap.get(d);
              const c = capMap.get(d);
              const on = selected.has(d);
              const past = d < today;
              const state = b ? '受付なし' : c ? `${c.capacity}人まで` : '';
              return (
                <button
                  type="button"
                  key={d}
                  className={`pk-cell${on ? ' on' : ''}${b ? ' is-blocked' : ''}${c ? ' is-cap' : ''}`}
                  disabled={past}
                  aria-pressed={on}
                  aria-label={`${parts(d).d}日${state ? `（${state}）` : ''}${on ? '、選択中' : ''}`}
                  onClick={() => toggle(d)}
                >
                  <span className={`pk-num${w === 0 ? ' sun' : w === 6 ? ' sat' : ''}`}>{parts(d).d}</span>
                  {on ? <span className="pk-check">✓</span> : state && <span className="pk-state">{b ? '受付なし' : `${c!.capacity}枠`}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {picked.length === 0 ? (
          <p className="muted small">日付を選んでください。</p>
        ) : (
          <div className="stack picker-bar">
            <p className="small">
              <strong>{picked.length}日</strong>選択中：{picked.map((d) => shortDate(d)).join('、')}
              <button type="button" className="link-btn" onClick={() => setSelected(new Set())}>
                選択をやめる
              </button>
            </p>
            {askReason ? (
              <div className="note-editor">
                <label className="field">
                  <span>受付しない理由（みんなに見えます・空でも可）</span>
                  <input
                    className="input"
                    value={reason}
                    maxLength={50}
                    placeholder="例：年末年始、GW"
                    autoFocus
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <div className="row-gap">
                  <button type="button" className="btn btn-ghost" onClick={() => setAskReason(false)}>
                    もどる
                  </button>
                  <button type="button" className="btn btn-primary grow" disabled={busy} onClick={setBlockedDays}>
                    {picked.length}日を受付しない日にする
                  </button>
                </div>
              </div>
            ) : (
              <div className="picker-actions">
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setAskReason(true)}>
                  受付しない日にする
                </button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={setCapacityDays}>
                  1人までにする
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={resetDays}>
                  元に戻す
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <SettingLists blocked={blocked} caps={caps} staffName={staffName} />
    </div>
  );
}

/** 設定済みの一覧（期間ごと）と、すでに入っている希望の知らせ */
function SettingLists({
  blocked,
  caps,
  staffName,
}: {
  blocked: AdminBlockedDay[] | null;
  caps: CapDay[] | null;
  staffName: (id: string) => string;
}) {
  return (
    <>
      <section className="card">
        <h3 className="card-title">受付しない日</h3>
        {blocked === null && <p className="muted">読み込み中…</p>}
        {blocked?.length === 0 && <p className="empty">ありません。</p>}
        <ul className="ll-list">
          {blocked &&
            groupBy(blocked, (a, b) => a.reason === b.reason).map((g) => {
              const reqs = g.flatMap((d) => d.requests.map((r) => ({ ...r, date: d.date })));
              return (
                <li key={g[0].date} className="ll-item">
                  <div className="ll-main">
                    <span className="blocked-sample" aria-hidden="true" />
                    <strong>
                      {shortDate(g[0].date)}
                      {g.length > 1 && `〜${shortDate(g[g.length - 1].date)}`}
                    </strong>
                    <span>{g[0].reason || '（理由なし）'}</span>
                  </div>
                  {reqs.length > 0 && (
                    <p className="warn-box small">
                      すでに入っている希望：
                      {reqs
                        .map((r) => `${shortDate(r.date)} ${staffName(r.staff_id)}（${r.kind === 'off' ? '希望休' : '希望有休'}）`)
                        .join('、')}
                      。必要なら本人と相談し、「月間一覧」のマスから取り消してください。
                    </p>
                  )}
                </li>
              );
            })}
        </ul>
      </section>

      <section className="card">
        <h3 className="card-title">希望休の枠を減らしている日</h3>
        {caps === null && <p className="muted">読み込み中…</p>}
        {caps?.length === 0 && <p className="empty">ありません。</p>}
        <ul className="ll-list">
          {caps &&
            groupBy(caps, (a, b) => a.capacity === b.capacity).map((g) => {
              const over = g.filter((d) => d.offs.length > d.capacity);
              return (
                <li key={g[0].date} className="ll-item">
                  <div className="ll-main">
                    <strong>
                      {shortDate(g[0].date)}
                      {g.length > 1 && `〜${shortDate(g[g.length - 1].date)}`}
                    </strong>
                    <span className="chip">{g[0].capacity}人まで</span>
                  </div>
                  {over.length > 0 && (
                    <p className="warn-box small">
                      枠を超えている日：
                      {over.map((d) => `${shortDate(d.date)} ${d.offs.map(staffName).join('・')}`).join('、')}
                      。必要なら本人と相談し、「月間一覧」のマスから取り消してください。
                    </p>
                  )}
                </li>
              );
            })}
        </ul>
        <p className="muted small">設定を外すときは、上のカレンダーで日付を選んで「元に戻す」を押してください。</p>
      </section>
    </>
  );
}
