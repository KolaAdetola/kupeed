-- =====================================================================
-- Banner theme ids: use the longer, self-explanatory names.
--   campus -> campus_doodles   night -> night_sky   sunset -> sunset_grass   stickers -> sticker_wall
-- Existing rows are renamed, the check is widened to match, and the default for new students is
-- campus_doodles. (Builds on 20261112000000_profile_banner.sql, which is left as it was.)
-- =====================================================================

alter table public.profiles drop constraint profiles_banner_valid;

update public.profiles
   set banner_value = case banner_value
         when 'campus'   then 'campus_doodles'
         when 'night'    then 'night_sky'
         when 'sunset'   then 'sunset_grass'
         when 'stickers' then 'sticker_wall'
       end
 where banner_kind = 'theme' and banner_value in ('campus', 'night', 'sunset', 'stickers');

alter table public.profiles alter column banner_value set default 'campus_doodles';

alter table public.profiles
  add constraint profiles_banner_valid check (
    (banner_kind = 'theme' and banner_value in ('campus_doodles', 'night_sky', 'sunset_grass', 'sticker_wall'))
    or
    (banner_kind = 'photo'
       and banner_value ~ '^[0-9a-f-]{36}/banner-[A-Za-z0-9_-]{1,64}\.(webp|jpg)$'
       and split_part(banner_value, '/', 1) = id::text)   -- only ever a file in your own folder
  );

-- Taking a banner photo down puts the default theme back.
create or replace function public.remove_banner(p_user uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
begin
  update public.profiles set banner_kind = 'theme', banner_value = 'campus_doodles'
   where id = p_user and banner_kind = 'photo';
  if not found then raise exception 'No banner photo to remove' using errcode = 'P0002'; end if;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'photo_removed', p_user, p_note, jsonb_build_object('banner', true));

  insert into public.user_notices (user_id, kind, title, body)
  values (p_user, 'info', 'Your banner photo was removed',
          'It didn''t meet our photo guidelines, so we put a Kupeed banner back. You can choose another one any time.');
end;
$$;
