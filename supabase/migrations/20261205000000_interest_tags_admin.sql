-- =====================================================================
-- Interest tags: admins manage the list (Admin -> Interest tags), students re-edit theirs.
--
--   * interest_categories: editable groups for the picker (add, rename, reorder).
--   * interest_tags gains status (active / archived), sort_order, category_id and emoji. The old columns is_active, sort
--     and category stay, kept in step by a trigger, so nothing that reads them breaks.
--   * Students read ACTIVE tags only and can only pick active ones. A student who already has a tag that gets archived keeps
--     it (it still shows on their profile and still counts in matching) until they next save their interests, when the
--     picker leaves it out.
--   * Only admins change anything, and only through the admin_* functions below, each written to moderation_actions.
--   * Labels: 1-24 characters, unique ignoring case, and checked against the same reserved/abuse list as handles.
--   * Matching works on tag ids, so renaming never changes anyone's matches. Merging moves people to the kept tag 1-for-1
--     (someone with both just loses the duplicate), so nobody can go over the 8-tag limit.
-- Needs: 20261204000000_show_age.sql
-- Before running: labels must already be unique ignoring case (the seeded list is).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Categories
-- ---------------------------------------------------------------------
create table if not exists public.interest_categories (
  id          smallint generated always as identity primary key,
  label       text not null check (char_length(btrim(label)) between 1 and 24),
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now()
);
create unique index if not exists interest_categories_label_ci on public.interest_categories (lower(btrim(label)));
alter table public.interest_categories enable row level security;
drop policy if exists "read" on public.interest_categories;
create policy "read" on public.interest_categories for select to authenticated using (true);
revoke insert, update, delete, truncate on public.interest_categories from anon, authenticated;

-- One category per existing category text, in the order the tags already appear.
insert into public.interest_categories (label, sort_order)
select initcap(replace(t.category, '_', ' ')), (row_number() over (order by min(t.sort)) * 10)::smallint
  from public.interest_tags t
 where t.category is not null and btrim(t.category) <> ''
 group by t.category
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. Tags: new columns, filled from the old ones
-- ---------------------------------------------------------------------
do $$ begin
  create type public.interest_tag_status as enum ('active', 'archived');
exception when duplicate_object then null; end $$;

alter table public.interest_tags
  add column if not exists status      public.interest_tag_status not null default 'active',
  add column if not exists sort_order  smallint not null default 0,
  add column if not exists category_id smallint references public.interest_categories (id) on delete restrict,
  add column if not exists emoji       text,
  add column if not exists updated_at  timestamptz not null default now();

update public.interest_tags t
   set status      = case when t.is_active then 'active' else 'archived' end::public.interest_tag_status,
       sort_order  = t.sort,
       category_id = (select c.id from public.interest_categories c
                       where lower(c.label) = lower(initcap(replace(t.category, '_', ' '))));

alter table public.interest_tags drop constraint if exists interest_tags_label_len;
alter table public.interest_tags add constraint interest_tags_label_len check (char_length(btrim(label)) between 1 and 24);
alter table public.interest_tags drop constraint if exists interest_tags_emoji_len;
alter table public.interest_tags add constraint interest_tags_emoji_len check (emoji is null or char_length(emoji) between 1 and 8);
create unique index if not exists interest_tags_label_ci on public.interest_tags (lower(btrim(label)));
create index if not exists interest_tags_category_idx on public.interest_tags (category_id, sort_order);

-- The old columns follow the new ones, so older code (and the ordering in profile_card) keeps working.
create or replace function public.interest_tags_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_label text;
begin
  -- An insert in the OLD shape (seed.sql on a fresh database: slug, label, category, sort, is_active) is read into the new columns.
  if tg_op = 'INSERT' then
    if new.category_id is null and nullif(btrim(new.category), '') is not null then
      v_label := initcap(replace(btrim(new.category), '_', ' '));
      select c.id into new.category_id from public.interest_categories c where lower(c.label) = lower(v_label);
      if new.category_id is null then
        insert into public.interest_categories (label, sort_order)
        values (v_label, coalesce((select max(sort_order) from public.interest_categories), 0) + 10)
        returning id into new.category_id;
      end if;
    end if;
    if new.sort_order = 0 and coalesce(new.sort, 0) <> 0 then new.sort_order := new.sort; end if;
    if new.is_active = false then new.status := 'archived'; end if;
  end if;
  new.is_active  := new.status = 'active';
  new.sort       := new.sort_order;
  new.category   := (select lower(c.label) from public.interest_categories c where c.id = new.category_id);
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.interest_tags_sync() from public, anon, authenticated;
drop trigger if exists interest_tags_sync on public.interest_tags;
create trigger interest_tags_sync before insert or update on public.interest_tags
  for each row execute function public.interest_tags_sync();

-- ---------------------------------------------------------------------
-- 3. Who can read and write
-- ---------------------------------------------------------------------
drop policy if exists "catalog read"  on public.interest_tags;
drop policy if exists "catalog write" on public.interest_tags;
create policy "catalog read" on public.interest_tags for select to authenticated
  using (status = 'active' or public.is_staff());
revoke insert, update, delete, truncate on public.interest_tags from anon, authenticated;

-- A student can only ADD an active tag (keeping an archived one they already have is fine: nothing is re-inserted).
create or replace function public.profile_interest_active()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.interest_tags t where t.id = new.interest_id and t.status = 'active') then
    raise exception 'That sticker isn''t available any more' using errcode = 'P0001', hint = 'tag_archived';
  end if;
  return new;
end;
$$;
revoke execute on function public.profile_interest_active() from public, anon, authenticated;
drop trigger if exists profile_interests_active on public.profile_interests;
create trigger profile_interests_active before insert on public.profile_interests
  for each row execute function public.profile_interest_active();

-- ---------------------------------------------------------------------
-- 4. Admin functions (admins only; every change goes to the audit log)
-- ---------------------------------------------------------------------
-- null when fine, otherwise: 'empty', 'too_long', 'unavailable' (the handle abuse list), 'taken'.
create or replace function public.interest_label_problem(p_label text, p_table text, p_except smallint default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_label, ''));
        v_flat text := regexp_replace(lower(v), '[^a-z0-9]', '', 'g');
begin
  if v = '' then return 'empty'; end if;
  if char_length(v) > 24 then return 'too_long'; end if;
  if exists (select 1 from public.reserved_handles r
              where r.handle not in ('kupeed', 'admin', 'official', 'moderator', 'support', 'safety', 'help', 'nile', 'staff',
                                     'mod', 'team', 'security', 'trust', 'verify', 'verified', 'everyone', 'here')
                and (r.handle = v_flat
                     or (r.contains and position(r.handle in v_flat) > 0)
                     or exists (select 1 from regexp_split_to_table(lower(v), '[^a-z0-9]+') w where w = r.handle))) then
    return 'unavailable';
  end if;
  if p_table = 'tag' and exists (select 1 from public.interest_tags t
                                  where lower(btrim(t.label)) = lower(v) and t.id is distinct from p_except) then
    return 'taken';
  end if;
  if p_table = 'category' and exists (select 1 from public.interest_categories c
                                       where lower(btrim(c.label)) = lower(v) and c.id is distinct from p_except) then
    return 'taken';
  end if;
  return null;
end;
$$;
revoke execute on function public.interest_label_problem(text, text, smallint) from public, anon, authenticated;

create or replace function public.interest_tags_audit(p_staff public.staff, p_note text, p_meta jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
  values (p_staff.user_id, coalesce(p_staff.display_name, 'Staff'), 'note', left(p_note, 300),
          jsonb_build_object('area', 'interest_tags') || coalesce(p_meta, '{}'::jsonb))
$$;
revoke execute on function public.interest_tags_audit(public.staff, text, jsonb) from public, anon, authenticated;

-- Everything the admin page shows: categories in order, and every tag with how many students use it.
create or replace function public.admin_interest_tags()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label, 'sort_order', c.sort_order)
                                             order by c.sort_order, c.id)
                              from public.interest_categories c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(jsonb_build_object(
                        'id', t.id, 'label', t.label, 'emoji', t.emoji, 'category_id', t.category_id, 'status', t.status,
                        'sort_order', t.sort_order,
                        'users', (select count(*) from public.profile_interests pi where pi.interest_id = t.id))
                        order by t.sort_order, t.id)
                        from public.interest_tags t), '[]'::jsonb));
end;
$$;

-- Add (p_id null) or edit a tag's label, emoji and category. Matching uses the id, so a rename changes nobody's matches.
create or replace function public.admin_save_interest_tag(p_id smallint, p_label text, p_emoji text, p_category_id smallint)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
  v_label text := btrim(coalesce(p_label, ''));
  v_emoji text := nullif(btrim(coalesce(p_emoji, '')), '');
  v_problem text;
  v_old public.interest_tags;
  v_id smallint;
  v_slug text;
begin
  v_problem := public.interest_label_problem(v_label, 'tag', p_id);
  if v_problem is not null then
    raise exception 'That label can''t be used' using errcode = 'P0001', hint = v_problem;
  end if;
  if v_emoji is not null and char_length(v_emoji) > 8 then
    raise exception 'Use one emoji' using errcode = 'P0001', hint = 'emoji';
  end if;
  if p_category_id is null or not exists (select 1 from public.interest_categories where id = p_category_id) then
    raise exception 'Choose a category' using errcode = 'P0001', hint = 'category';
  end if;

  if p_id is null then
    v_slug := trim(both '-' from regexp_replace(lower(v_label), '[^a-z0-9]+', '-', 'g'));
    if v_slug = '' then v_slug := 'tag'; end if;
    if exists (select 1 from public.interest_tags where slug = v_slug) then
      v_slug := v_slug || '-' || substr(md5(random()::text), 1, 5);
    end if;
    insert into public.interest_tags (slug, label, emoji, category_id, status, sort_order)
    values (v_slug, v_label, v_emoji, p_category_id, 'active',
            coalesce((select max(sort_order) from public.interest_tags where category_id = p_category_id), 0) + 10)
    returning id into v_id;
    perform public.interest_tags_audit(v_staff, 'Added interest tag: ' || v_label,
      jsonb_build_object('op', 'add', 'tag_id', v_id, 'label', v_label, 'emoji', v_emoji, 'category_id', p_category_id));
  else
    select * into v_old from public.interest_tags where id = p_id for update;
    if not found then raise exception 'That tag no longer exists' using errcode = 'P0002'; end if;
    update public.interest_tags
       set label = v_label, emoji = v_emoji, category_id = p_category_id,
           -- moving to another category puts it at the end there
           sort_order = case when category_id is distinct from p_category_id
                             then coalesce((select max(sort_order) from public.interest_tags where category_id = p_category_id), 0) + 10
                             else sort_order end
     where id = p_id;
    v_id := p_id;
    perform public.interest_tags_audit(v_staff, 'Changed interest tag: ' || v_old.label || case when v_old.label <> v_label then ' → ' || v_label else '' end,
      jsonb_build_object('op', 'edit', 'tag_id', p_id,
                         'before', jsonb_build_object('label', v_old.label, 'emoji', v_old.emoji, 'category_id', v_old.category_id),
                         'after',  jsonb_build_object('label', v_label, 'emoji', v_emoji, 'category_id', p_category_id)));
  end if;
  return v_id;
end;
$$;

-- The order of the tags inside one category (the picker shows them in this order).
create or replace function public.admin_reorder_interest_tags(p_category_id smallint, p_ids smallint[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
begin
  if p_ids is null or cardinality(p_ids) = 0
     or exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.interest_tags t where t.id = i and t.category_id = p_category_id))
     or (select count(distinct i) from unnest(p_ids) i) <> cardinality(p_ids) then
    raise exception 'Those tags aren''t all in that category' using errcode = 'P0001';
  end if;
  update public.interest_tags t set sort_order = (o.n * 10)::smallint
    from unnest(p_ids) with ordinality o(id, n)
   where t.id = o.id;
  perform public.interest_tags_audit(v_staff, 'Reordered interest tags in ' ||
    coalesce((select label from public.interest_categories where id = p_category_id), 'a category'),
    jsonb_build_object('op', 'reorder', 'category_id', p_category_id, 'order', to_jsonb(p_ids)));
end;
$$;

-- Archive (hide from the picker; people who have it keep it until they next edit) or bring back.
create or replace function public.admin_set_interest_tag_status(p_id smallint, p_status public.interest_tag_status)
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
        v_tag public.interest_tags;
begin
  select * into v_tag from public.interest_tags where id = p_id for update;
  if not found then raise exception 'That tag no longer exists' using errcode = 'P0002'; end if;
  if v_tag.status = p_status then return; end if;
  update public.interest_tags set status = p_status where id = p_id;
  perform public.interest_tags_audit(v_staff,
    case when p_status = 'archived' then 'Archived interest tag: ' else 'Restored interest tag: ' end || v_tag.label,
    jsonb_build_object('op', p_status::text, 'tag_id', p_id, 'label', v_tag.label));
end;
$$;

-- Hard delete: only a tag nobody has.
create or replace function public.admin_delete_interest_tag(p_id smallint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
        v_tag public.interest_tags;
begin
  select * into v_tag from public.interest_tags where id = p_id for update;
  if not found then raise exception 'That tag no longer exists' using errcode = 'P0002'; end if;
  if exists (select 1 from public.profile_interests where interest_id = p_id) then
    raise exception 'Students still use this tag. Archive it instead.' using errcode = 'P0001', hint = 'in_use';
  end if;
  delete from public.interest_tags where id = p_id;
  perform public.interest_tags_audit(v_staff, 'Deleted interest tag: ' || v_tag.label,
    jsonb_build_object('op', 'delete', 'tag_id', p_id, 'label', v_tag.label));
end;
$$;

-- Merge p_from into p_into: everyone with p_from gets p_into instead (1 for 1, so nobody goes over 8), then p_from is archived.
create or replace function public.admin_merge_interest_tags(p_from smallint, p_into smallint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
  v_from public.interest_tags;
  v_into public.interest_tags;
  v_dupes int;
  v_moved int;
begin
  if p_from = p_into then raise exception 'Choose two different tags' using errcode = 'P0001'; end if;
  select * into v_from from public.interest_tags where id = p_from for update;
  select * into v_into from public.interest_tags where id = p_into for update;
  if v_from.id is null or v_into.id is null then raise exception 'That tag no longer exists' using errcode = 'P0002'; end if;
  if v_into.status <> 'active' then
    raise exception 'Merge into an active tag' using errcode = 'P0001', hint = 'into_archived';
  end if;

  -- Has both: just drop the one being merged away.
  delete from public.profile_interests a
   where a.interest_id = p_from
     and exists (select 1 from public.profile_interests b where b.user_id = a.user_id and b.interest_id = p_into);
  get diagnostics v_dupes = row_count;
  -- Has only the old one: swap it (an update, not an insert, so the count never changes).
  update public.profile_interests set interest_id = p_into where interest_id = p_from;
  get diagnostics v_moved = row_count;
  update public.interest_tags set status = 'archived' where id = p_from;

  perform public.interest_tags_audit(v_staff, 'Merged interest tag ' || v_from.label || ' into ' || v_into.label,
    jsonb_build_object('op', 'merge', 'from', p_from, 'into', p_into, 'from_label', v_from.label, 'into_label', v_into.label,
                       'moved', v_moved, 'already_had_both', v_dupes));
  return jsonb_build_object('moved', v_moved, 'already_had_both', v_dupes);
end;
$$;

-- Add (p_id null) or rename a category.
create or replace function public.admin_save_interest_category(p_id smallint, p_label text)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
  v_label text := btrim(coalesce(p_label, ''));
  v_problem text := public.interest_label_problem(v_label, 'category', p_id);
  v_old text;
  v_id smallint;
begin
  if v_problem is not null then
    raise exception 'That name can''t be used' using errcode = 'P0001', hint = v_problem;
  end if;
  if p_id is null then
    insert into public.interest_categories (label, sort_order)
    values (v_label, coalesce((select max(sort_order) from public.interest_categories), 0) + 10)
    returning id into v_id;
    perform public.interest_tags_audit(v_staff, 'Added interest category: ' || v_label,
      jsonb_build_object('op', 'add_category', 'category_id', v_id, 'label', v_label));
  else
    select label into v_old from public.interest_categories where id = p_id for update;
    if not found then raise exception 'That category no longer exists' using errcode = 'P0002'; end if;
    update public.interest_categories set label = v_label where id = p_id;
    -- keep the old text column on the tags in step
    update public.interest_tags set category_id = category_id where category_id = p_id;
    v_id := p_id;
    perform public.interest_tags_audit(v_staff, 'Renamed interest category: ' || v_old || ' → ' || v_label,
      jsonb_build_object('op', 'rename_category', 'category_id', p_id, 'before', v_old, 'after', v_label));
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_reorder_interest_categories(p_ids smallint[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
begin
  if p_ids is null or cardinality(p_ids) <> (select count(*) from public.interest_categories)
     or exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.interest_categories c where c.id = i))
     or (select count(distinct i) from unnest(p_ids) i) <> cardinality(p_ids) then
    raise exception 'Send every category once' using errcode = 'P0001';
  end if;
  update public.interest_categories c set sort_order = (o.n * 10)::smallint
    from unnest(p_ids) with ordinality o(id, n)
   where c.id = o.id;
  perform public.interest_tags_audit(v_staff, 'Reordered interest categories', jsonb_build_object('op', 'reorder_categories', 'order', to_jsonb(p_ids)));
end;
$$;

revoke execute on function public.admin_interest_tags(), public.admin_save_interest_tag(smallint, text, text, smallint),
  public.admin_reorder_interest_tags(smallint, smallint[]), public.admin_set_interest_tag_status(smallint, public.interest_tag_status),
  public.admin_delete_interest_tag(smallint), public.admin_merge_interest_tags(smallint, smallint),
  public.admin_save_interest_category(smallint, text), public.admin_reorder_interest_categories(smallint[])
  from public, anon;
grant execute on function public.admin_interest_tags(), public.admin_save_interest_tag(smallint, text, text, smallint),
  public.admin_reorder_interest_tags(smallint, smallint[]), public.admin_set_interest_tag_status(smallint, public.interest_tag_status),
  public.admin_delete_interest_tag(smallint), public.admin_merge_interest_tags(smallint, smallint),
  public.admin_save_interest_category(smallint, text), public.admin_reorder_interest_categories(smallint[])
  to authenticated;
