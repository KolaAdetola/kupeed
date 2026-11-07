-- =====================================================================
-- Profile banner: a themed picture (one of four built-in Kupeed themes) or the student's own photo.
--
--   profiles.banner_kind    'theme' | 'photo'
--   profiles.banner_value   theme: campus | night | sunset | stickers
--                           photo: {user_id}/banner-{id}.webp (or .jpg) in the profile-photos bucket
--
-- A banner photo lives in the same private bucket as profile photos, under the owner's folder, so the
-- existing storage rule already decides who may see it (can_view_profile). It's returned inside
-- profile_card (full profiles only), so a profile report's saved evidence includes it, and staff can
-- remove it with remove_banner().
-- =====================================================================

alter table public.profiles
  add column banner_kind  text not null default 'theme' check (banner_kind in ('theme', 'photo')),
  add column banner_value text not null default 'campus';

alter table public.profiles
  add constraint profiles_banner_valid check (
    (banner_kind = 'theme' and banner_value in ('campus', 'night', 'sunset', 'stickers'))
    or
    (banner_kind = 'photo'
       and banner_value ~ '^[0-9a-f-]{36}/banner-[A-Za-z0-9_-]{1,64}\.(webp|jpg)$'
       and split_part(banner_value, '/', 1) = id::text)   -- only ever a file in your own folder
  );

-- Students may change their own banner (RLS "own update" still limits this to their own row).
grant update (banner_kind, banner_value) on public.profiles to authenticated;


-- ---------------------------------------------------------------------
-- profile_card: unchanged except for the new "banner" key (full profiles only).
-- Still the one shape in which a student sees another student.
-- ---------------------------------------------------------------------
create or replace function public.profile_card(p_viewer uuid, p_target uuid, p_full boolean default true)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id',    p.id,
    'first_name', p.first_name,
    'age',        extract(year from age(current_date, pp.birth_date))::int,
    'course',     c.name,
    'year_level', case when p.show_year then p.year_level end,
    'hall',       case when p.show_hall then h.name end,
    'intent',     p.intent,
    'verified',   p.verification_status = 'verified',
    'banner',     case when p_full then jsonb_build_object('kind', p.banner_kind, 'value', p.banner_value) end,
    'photos', coalesce((
        select jsonb_agg(jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path,
                                            'w', ph.width, 'h', ph.height) order by ph.position)
        from public.profile_photos ph
        where ph.user_id = p.id and ph.status = 'approved' and (p_full or ph.position = 0)
      ), '[]'::jsonb),
    'interests', case when p_full then coalesce((
        select jsonb_agg(jsonb_build_object('slug', t.slug, 'label', t.label, 'shared', mine.interest_id is not null)
                         order by (mine.interest_id is not null) desc, t.sort)
        from public.profile_interests pi
        join public.interest_tags t on t.id = pi.interest_id
        left join public.profile_interests mine on mine.user_id = p_viewer and mine.interest_id = pi.interest_id
        where pi.user_id = p.id
      ), '[]'::jsonb) end,
    'prompts', case when p_full then coalesce((
        select jsonb_agg(jsonb_build_object('question', q.text, 'answer', pr.answer) order by pr.position)
        from public.profile_prompts pr
        join public.prompt_questions q on q.id = pr.question_id
        where pr.user_id = p.id
      ), '[]'::jsonb) end
  )
  from public.profiles p
  join public.profile_private pp on pp.user_id = p.id
  left join public.courses c on c.id = p.course_id
  left join public.halls h on h.id = p.hall_id
  where p.id = p_target
$$;


-- ---------------------------------------------------------------------
-- Staff: take down an inappropriate banner (puts the default theme back). Same audit trail and
-- notice as removing a profile photo.
-- ---------------------------------------------------------------------
create or replace function public.remove_banner(p_user uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
begin
  update public.profiles set banner_kind = 'theme', banner_value = 'campus'
   where id = p_user and banner_kind = 'photo';
  if not found then raise exception 'No banner photo to remove' using errcode = 'P0002'; end if;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'photo_removed', p_user, p_note, jsonb_build_object('banner', true));

  insert into public.user_notices (user_id, kind, title, body)
  values (p_user, 'info', 'Your banner photo was removed',
          'It didn''t meet our photo guidelines, so we put a Kupeed banner back. You can choose another one any time.');
end;
$$;

revoke execute on function public.remove_banner(uuid, text) from public, anon;
grant  execute on function public.remove_banner(uuid, text) to authenticated;
