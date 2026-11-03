-- 完成したシフト表の掲載
--   管理者が Excel を読み込み、画面側で表（氏名と1〜31日のセル）に変換して保存する。
--   スタッフは公開中の月について、全員分の表と自分のシフトを見られる。
--   掲載・差し替えのときは、スタッフ全員に通知する。

create table if not exists public.published_shifts (
  month       text primary key references public.months(month) on delete cascade,
  file_name   text not null default '',
  sheet_name  text not null default '',
  -- [{ "name": "シフト表上の氏名", "staff_id": "…" または null, "cells": ["", "/", "75/1000", …（31個）] }, …]
  rows        jsonb not null,
  uploaded_at timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.published_shifts enable row level security;
revoke all on public.published_shifts from anon, authenticated;

-- 管理者：掲載（同じ月は差し替え）
create or replace function public.admin_save_shift(
  p_session text, p_month text, p_file_name text, p_sheet_name text, p_rows jsonb
) returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_existed boolean;
begin
  perform _check_admin(p_session);
  perform _month_deadline(p_month);  -- 月があるか
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    perform _fail('掲載する行がありません。');
  end if;
  if jsonb_array_length(p_rows) > 200 or length(p_rows::text) > 500000 then
    perform _fail('シフト表が大きすぎます。');
  end if;
  select exists (select 1 from published_shifts where month = p_month) into v_existed;
  insert into published_shifts (month, file_name, sheet_name, rows)
  values (p_month, left(coalesce(p_file_name, ''), 200), left(coalesce(p_sheet_name, ''), 100), p_rows)
  on conflict (month) do update
     set file_name = excluded.file_name, sheet_name = excluded.sheet_name, rows = excluded.rows, updated_at = now();
  -- 公開中の月なら、スタッフに知らせる
  if exists (select 1 from months where month = p_month and published) then
    perform _push_enqueue('all', null, null,
      _month_label(p_month) || case when v_existed then 'のシフト表が更新されました' else 'のシフト表が出ました' end,
      'アプリの「シフト」で確認できます。');
  end if;
  perform _audit('admin', null, 'save_shift',
    jsonb_build_object('month', p_month, 'file_name', p_file_name, 'rows', jsonb_array_length(p_rows)));
end $$;

create or replace function public.admin_delete_shift(p_session text, p_month text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _check_admin(p_session);
  delete from published_shifts where month = p_month;
  perform _audit('admin', null, 'delete_shift', jsonb_build_object('month', p_month));
end $$;

create or replace function public.admin_get_shift(p_session text, p_month text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  perform _check_admin(p_session);
  return (select jsonb_build_object('month', month, 'file_name', file_name, 'sheet_name', sheet_name,
                                    'rows', rows, 'updated_at', updated_at)
            from published_shifts where month = p_month);
end $$;

-- スタッフ：見せる月のシフト表（なければ null）
create or replace function public.get_shift(p_token text, p_month text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  perform _check_token(p_token);
  perform _check_published(p_month);
  return (select jsonb_build_object('month', month, 'rows', rows, 'updated_at', updated_at)
            from published_shifts where month = p_month);
end $$;

revoke execute on function
  public.admin_save_shift(text, text, text, text, jsonb), public.admin_delete_shift(text, text),
  public.admin_get_shift(text, text), public.get_shift(text, text)
from public;
grant execute on function
  public.admin_save_shift(text, text, text, text, jsonb), public.admin_delete_shift(text, text),
  public.admin_get_shift(text, text), public.get_shift(text, text)
to anon, authenticated;
