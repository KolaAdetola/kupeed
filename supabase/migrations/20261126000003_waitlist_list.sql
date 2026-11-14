-- Kupeed · Admin → Waitlist: see the people on the list (admins only).
--
-- A page at a time (50), filterable by status, school and year level, and searchable by email. Opening the list (the first page of
-- a search) is written to the audit log with the filters used and the number of people, never the addresses themselves.

create or replace function public.admin_waitlist_list(
  p_status text default null,      -- confirmed | pending | unsubscribed | null for all
  p_campus uuid default null,
  p_year   text default null,
  p_search text default null,
  p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff := public.require_staff(array['admin']::public.staff_role[]);
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total  integer;
  v_rows   jsonb;
begin
  if p_status is not null and p_status not in ('confirmed', 'pending', 'unsubscribed') then
    raise exception 'Unknown status' using errcode = 'P0001';
  end if;
  if v_search is not null then
    -- Match the typed text literally (a "%" or "_" in it is not a wildcard).
    v_search := '%' || replace(replace(replace(lower(left(v_search, 100)), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with picked as (
    select w.id, w.email, w.year_level, w.created_at, w.confirmed_at,
           case when w.unsubscribed_at is not null then 'unsubscribed' when w.confirmed_at is not null then 'confirmed' else 'pending' end as status,
           coalesce((select k.short_name from public.campuses k where k.id = w.campus_id), w.school_other) as school
      from public.waitlist w
     where (p_status is null
            or (p_status = 'unsubscribed' and w.unsubscribed_at is not null)
            or (p_status = 'confirmed' and w.unsubscribed_at is null and w.confirmed_at is not null)
            or (p_status = 'pending' and w.unsubscribed_at is null and w.confirmed_at is null))
       and (p_campus is null or w.campus_id = p_campus)
       and (p_year is null or w.year_level = p_year)
       and (v_search is null or w.email like v_search escape '\' or lower(coalesce(w.school_other, '')) like v_search escape '\')
  )
  select (select count(*)::int from picked),
         coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc)
                     from (select * from picked order by created_at desc offset v_offset limit 50) x), '[]'::jsonb)
    into v_total, v_rows;

  if v_offset = 0 then
    insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
    values (v_staff.user_id, v_staff.display_name, 'note',
            'Opened the waitlist (' || v_total || ' people matched)',
            jsonb_build_object('setting', 'waitlist_view', 'matched', v_total, 'status', p_status, 'campus_id', p_campus,
                               'year', p_year, 'searched', v_search is not null));
  end if;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;

revoke execute on function public.admin_waitlist_list(text, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.admin_waitlist_list(text, uuid, text, text, integer) to authenticated;
