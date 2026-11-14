-- Kupeed · the sign-up pre-check also says whether the email's domain belongs to a school we know.
--
-- Before an account exists the app asks: "is this school's email open?". It now also learns whether the domain is a school's
-- at all (matched), so that when invite codes are switched off (sign-up is school email + password + the emailed code, as it
-- was) someone typing a personal address is told, kindly, to use their school email instead of getting an account that can't
-- be verified. It still says nothing about any account: only about the school.
create or replace function public.check_signup_email(p_email text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('status', case when c.status in ('requested', 'setting_up') then 'waitlist' else 'open' end,
                              'short_name', c.short_name,
                              'matched', true)
    from public.campuses c, unnest(c.email_domains) as d(domain)
    where p_email is not null
      and (lower(split_part(p_email, '@', 2)) = lower(d.domain)
           or lower(split_part(p_email, '@', 2)) like '%.' || lower(d.domain))
    limit 1), jsonb_build_object('status', 'open', 'matched', false))
$$;
-- (The grants from 20261125000001_multi_campus.sql stay: anon and signed-in users can call it.)
