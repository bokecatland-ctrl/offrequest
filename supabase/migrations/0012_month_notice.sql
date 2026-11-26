-- その月のひとこと（例：「今月は初週だけ締切を早めます」）
--   管理者が月ごとに書き、スタッフ全員の希望休の画面に出る。空なら出さない。

alter table public.months add column if not exists notice text not null default '';

-- 月のデータ：ひとことを加える（ほかは 0011 と同じ）
create or replace function public._month_data(p_month text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_first date;
  v_last  date;
  v_deadline timestamptz;
begin
  v_deadline := _month_deadline(p_month);
  select first_day, last_day into v_first, v_last from _month_range(p_month);
  return jsonb_build_object(
    'month', p_month,
    'deadline', v_deadline,
    'now', now(),
    'is_closed', now() > v_deadline,
    'notice', (select notice from months where month = p_month),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'date', r.date, 'staff_id', r.staff_id, 'kind', r.kind,
        'status', r.status, 'is_exception', r.is_exception, 'created_at', r.created_at
      ) order by r.date, r.created_at)
      from requests r where r.month = p_month), '[]'::jsonb),
    'long_leaves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'staff_id', l.staff_id, 'start_date', l.start_date,
        'end_date', l.end_date, 'memo', l.memo
      ) order by l.start_date, l.created_at)
      from long_leaves l where l.start_date <= v_last and l.end_date >= v_first), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'date', n.date, 'staff_id', n.staff_id, 'type', n.type,
        'comment', n.comment
      ) order by n.date, n.created_at)
      from notes n where n.month = p_month), '[]'::jsonb),
    'memos', coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', m.staff_id, 'memo', m.memo, 'updated_at', m.updated_at)
        order by m.updated_at)
      from month_memos m where m.month = p_month), '[]'::jsonb),
    'blocked_days', coalesce((
      select jsonb_agg(jsonb_build_object('date', b.date, 'reason', b.reason) order by b.date)
      from blocked_days b where b.date between v_first and v_last), '[]'::jsonb),
    'day_capacity', coalesce((
      select jsonb_agg(jsonb_build_object('date', c.date, 'capacity', c.capacity) order by c.date)
      from day_capacity c where c.date between v_first and v_last), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_save_month_notice(p_session text, p_month text, p_notice text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_notice text := trim(coalesce(p_notice, ''));
begin
  perform _check_admin(p_session);
  if length(v_notice) > 500 then
    perform _fail('500文字以内で入力してください。');
  end if;
  update months set notice = v_notice where month = p_month;
  if not found then
    perform _fail('月が見つかりません。');
  end if;
  perform _audit('admin', null, 'save_month_notice', jsonb_build_object('month', p_month, 'comment', v_notice));
end $$;

revoke execute on function public.admin_save_month_notice(text, text, text) from public;
grant execute on function public.admin_save_month_notice(text, text, text) to anon, authenticated;
