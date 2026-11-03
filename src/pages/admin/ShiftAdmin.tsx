import { useEffect, useState } from 'react';
import type { WorkBook } from 'xlsx';
import { useApp } from '../../AppContext';
import { ShiftTable } from '../../components/ShiftTable';
import { api } from '../../lib/api';
import { formatDateTime, monthLabel } from '../../lib/dates';
import { guessSheet, parseSheet, readWorkbook, type ParsedSheet } from '../../lib/shiftExcel';
import type { PublishedShift } from '../../lib/types';

/** 完成したシフト表（Excel）を読み込んで掲載する */
export function ShiftAdmin() {
  const { admin, adminSession, month, run, showToast } = useApp();
  const [current, setCurrent] = useState<PublishedShift | null | undefined>(undefined);
  const [book, setBook] = useState<{ wb: WorkBook; fileName: string } | null>(null);
  const [sheet, setSheet] = useState('');
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  const loadCurrent = () => {
    if (adminSession && month) api.adminShift(adminSession, month).then(setCurrent, () => setCurrent(null));
  };
  useEffect(() => {
    setCurrent(undefined);
    setBook(null);
    setParsed(null);
    loadCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminSession, month]);

  // シートを選んだら読み直す（名簿と一致する行を最初から選んでおく）
  useEffect(() => {
    if (!book || !sheet || !admin) return;
    parseSheet(book.wb, sheet, admin.staff).then((p) => {
      setParsed(p);
      setChecked(new Set(p.candidates.flatMap((c, i) => (c.matched ? [i] : []))));
    });
  }, [book, sheet, admin]);

  if (!admin || !adminSession || !month) return null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const wb = await readWorkbook(await file.arrayBuffer());
      setBook({ wb, fileName: file.name });
      setSheet(guessSheet(wb.SheetNames, month));
    } catch {
      showToast('Excel ファイルを読み込めませんでした（.xlsx か .xls を選んでください）', 'error');
    }
  };

  const rows = parsed ? parsed.candidates.filter((_, i) => checked.has(i)) : [];
  const missing = admin.staff.filter((s) => s.active && !rows.some((r) => r.staff_id === s.id));
  const preview: PublishedShift | null = parsed
    ? { month, rows: rows.map(({ name, staff_id, cells }) => ({ name, staff_id, cells })), updated_at: new Date().toISOString() }
    : null;

  const publish = async () => {
    if (!book || !preview || preview.rows.length === 0) return;
    setBusy(true);
    const ok = await run(
      () => api.adminSaveShift(adminSession, month, book.fileName, sheet, preview.rows),
      current ? 'シフト表を差し替えました（スタッフに通知しました）' : 'シフト表を掲載しました（スタッフに通知しました）',
    );
    setBusy(false);
    if (ok) {
      setBook(null);
      setParsed(null);
      loadCurrent();
    }
  };

  return (
    <div className="stack">
      <section className="card">
        <h2 className="card-title">{monthLabel(month)}のシフト表の掲載</h2>
        <p className="muted small">
          完成したシフト表の Excel を読み込むと、スタッフの「シフト」タブに表示されます（全員分＋自分のシフト）。
          D 列の氏名と、E〜AI 列（1日〜31日）を読み取ります。掲載・差し替えのときはスタッフに通知します。
          別の月は、上の ‹ › で切り替えてください。
        </p>
        {current === undefined && <p className="muted">読み込み中…</p>}
        {current && (
          <div className="info-box">
            掲載中：{current.file_name || '（ファイル名なし）'}
            {current.sheet_name ? `／シート「${current.sheet_name}」` : ''}（{formatDateTime(current.updated_at)}）
          </div>
        )}
        <label className="btn btn-primary btn-block file-btn">
          {current ? '新しい Excel で差し替える' : 'Excel を読み込む'}
          <input
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {current && !book && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm('掲載しているシフト表を取り下げますか？')) return;
              setBusy(true);
              await run(() => api.adminDeleteShift(adminSession, month), '取り下げました');
              setBusy(false);
              loadCurrent();
            }}
          >
            掲載を取り下げる
          </button>
        )}
      </section>

      {book && (
        <section className="card">
          <h3 className="card-title">読み込んだ内容の確認</h3>
          <p className="muted small">ファイル：{book.fileName}</p>
          {book.wb.SheetNames.length > 1 && (
            <label className="field">
              <span>シート</span>
              <select className="input" value={sheet} onChange={(e) => setSheet(e.target.value)}>
                {book.wb.SheetNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {parsed && parsed.candidates.length === 0 && (
            <p className="warn-box">このシートの D 列に名前が見つかりません。シートを確かめてください。</p>
          )}
          {parsed && parsed.candidates.length > 0 && (
            <>
              <p className="muted small">
                掲載する行に印を付けてください。名簿の「シフト表上の氏名」と一致した行は、最初から選んであります。
                見出しや集計の行は外してください。
              </p>
              <ul className="shift-pick">
                {parsed.candidates.map((c, i) => (
                  <li key={i}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked.has(i)}
                        onChange={(e) => {
                          const next = new Set(checked);
                          if (e.target.checked) next.add(i);
                          else next.delete(i);
                          setChecked(next);
                        }}
                      />
                      <strong>{c.name}</strong>
                      <span className="muted small">
                        {c.matched ? `＝ ${admin.staff.find((s) => s.id === c.staff_id)?.name}` : '名簿にない名前'}・{c.filled}日分
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {missing.length > 0 && (
                <p className="warn-box small">
                  名簿のうち、シフト表で見つからない人：{missing.map((s) => s.name).join('・')}
                  （「名簿」のシフト表上の氏名が、Excel の D 列と同じか確かめてください）
                </p>
              )}
              {preview && preview.rows.length > 0 && <ShiftTable shift={preview} month={month} meId={null} />}
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setBook(null);
                    setParsed(null);
                  }}
                >
                  やめる
                </button>
                <button type="button" className="btn btn-primary grow" disabled={busy || rows.length === 0} onClick={publish}>
                  {rows.length}人分を{current ? '差し替える' : '掲載する'}
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
