-- =====================================================================
-- "Show my age on my profile" (Me -> Privacy). On by default.
--
-- When it's off, profile_card() returns age = null, and every place other students see a profile goes through
-- profile_card(): the feed (feed_cards), a match's profile, the chat header, Past chats, find_by_handle's full profile
-- sheet and report evidence. find_by_handle's own small card never carried an age. The student's own Me page shows the
-- card as others see it, so their age disappears there too. Nothing else changes: the birth date stays locked, the 18+ and
-- max-age checks still run on it in the database, and staff tools read the birth date as before.
-- Needs: 20261203000000_past_chats.sql
-- =====================================================================

alter table public.user_settings add column if not exists show_age boolean not null default true;
comment on column public.user_settings.show_age is 'Show my age on my profile. Off = profile_card() returns no age to anyone.';

create or replace function public.profile_card(p_viewer uuid, p_target uuid, p_full boolean default true)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id',    p.id,
    'first_name', p.first_name,
    -- Hidden when the student turned off "Show my age on my profile" (user_settings.show_age). The 18+ rule is unaffected.
    'age',        case when coalesce(us.show_age, true) then extract(year from age(current_date, pp.birth_date))::int end,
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
        where ph.user_id = p.id and ph.status = 'approved'
          and (p_full or ph.position = (select min(x.position) from public.profile_photos x where x.user_id = p.id and x.status = 'approved'))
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
  left join public.user_settings us on us.user_id = p.id
  where p.id = p_target
$$;
