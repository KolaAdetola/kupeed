-- Kupeed · health sweep hardening (run after 20261213000000_campaign_mailto_button.sql)
--
-- 1. Profile photo files: another student may read a file only if it is an APPROVED photo (or its thumbnail) or the
--    owner's CURRENT banner. Before this, the storage rule only asked "may you see this person?", so anyone who could
--    see a profile could list() that student's folder and sign URLs for every file in it: photos the safety team
--    removed (status rejected), pending photos and old banners. The owner and staff keep the access they had.
-- 2. Four tables created after the init migration still carried Supabase's default grants to anon. RLS already
--    blocked anon (every policy is "to authenticated"); this removes the grants so the second line matches the first.
-- 3. Indexes on foreign keys that had none: account deletion cascades and set-nulls through these, and a few are read
--    per request (reports by reporter, reactions by user, answers by user).

-- ---------------------------------------------------------------------
-- 1. Profile photo files
-- ---------------------------------------------------------------------
create index if not exists profile_photos_thumb_path_idx on public.profile_photos (thumb_path) where thumb_path is not null;

create or replace function public.photo_object_visible(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or p_name is null then false
    when public.storage_owner(p_name) = auth.uid() then true
    when public.is_staff() then true
    when not public.can_view_profile(public.storage_owner(p_name)) then false
    else exists (select 1 from public.profile_photos ph
                  where ph.user_id = public.storage_owner(p_name) and ph.status = 'approved'
                    and (ph.storage_path = p_name or ph.thumb_path = p_name))
      or exists (select 1 from public.profiles p
                  where p.id = public.storage_owner(p_name) and p.banner_kind = 'photo' and p.banner_value = p_name)
  end
$$;
revoke all on function public.photo_object_visible(text) from public, anon;
grant execute on function public.photo_object_visible(text) to authenticated;

drop policy if exists "profile photos: allowed viewers read" on storage.objects;
create policy "profile photos: allowed viewers read" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and public.photo_object_visible(name));

-- ---------------------------------------------------------------------
-- 2. Leftover anon grants
-- ---------------------------------------------------------------------
revoke all on public.profile_answers, public.vibe_questions, public.vibe_options, public.interest_categories from anon;

-- ---------------------------------------------------------------------
-- 3. Foreign-key indexes
-- ---------------------------------------------------------------------
create index if not exists profiles_course_id_idx                    on public.profiles (course_id) where course_id is not null;
create index if not exists profiles_hall_id_idx                      on public.profiles (hall_id) where hall_id is not null;
create index if not exists profile_prompts_question_id_idx           on public.profile_prompts (question_id);
create index if not exists verification_requests_reviewer_id_idx     on public.verification_requests (reviewer_id) where reviewer_id is not null;
create index if not exists matches_ended_by_idx                      on public.matches (ended_by) where ended_by is not null;
create index if not exists messages_sender_id_idx                    on public.messages (sender_id);
create index if not exists messages_couple_id_idx                    on public.messages (couple_id) where couple_id is not null;
create index if not exists messages_game_session_id_idx              on public.messages (game_session_id) where game_session_id is not null;
create index if not exists messages_plan_id_idx                      on public.messages (plan_id) where plan_id is not null;
create index if not exists messages_starter_id_idx                   on public.messages (starter_id) where starter_id is not null;
create index if not exists message_reactions_user_id_idx             on public.message_reactions (user_id);
create index if not exists reports_reporter_id_idx                   on public.reports (reporter_id);
create index if not exists reports_assigned_to_idx                   on public.reports (assigned_to) where assigned_to is not null;
create index if not exists reports_category_id_idx                   on public.reports (category_id);
create index if not exists reports_escalated_by_idx                  on public.reports (escalated_by) where escalated_by is not null;
create index if not exists reports_match_id_idx                      on public.reports (match_id) where match_id is not null;
create index if not exists report_attachments_report_id_idx          on public.report_attachments (report_id);
create index if not exists moderation_actions_actor_id_idx           on public.moderation_actions (actor_id);
create index if not exists moderation_actions_verification_req_idx   on public.moderation_actions (verification_request_id) where verification_request_id is not null;
create index if not exists announcements_created_by_idx              on public.announcements (created_by);
create index if not exists app_settings_updated_by_idx               on public.app_settings (updated_by) where updated_by is not null;
create index if not exists question_answers_user_id_idx              on public.question_answers (user_id);
create index if not exists meetup_plans_proposed_by_idx              on public.meetup_plans (proposed_by);
create index if not exists meetup_plans_spot_id_idx                  on public.meetup_plans (spot_id) where spot_id is not null;
create index if not exists meetup_check_ins_user_id_idx              on public.meetup_check_ins (user_id);
create index if not exists plan_shares_owner_id_idx                  on public.plan_shares (owner_id);
create index if not exists event_rsvps_user_id_idx                   on public.event_rsvps (user_id);
create index if not exists social_polls_campus_id_idx                on public.social_polls (campus_id);
create index if not exists social_poll_votes_user_id_idx             on public.social_poll_votes (user_id);
create index if not exists game_sessions_invited_by_idx              on public.game_sessions (invited_by);
create index if not exists game_sessions_turn_user_id_idx            on public.game_sessions (turn_user_id) where turn_user_id is not null;
create index if not exists game_sessions_winner_id_idx               on public.game_sessions (winner_id) where winner_id is not null;
create index if not exists game_secrets_user_id_idx                  on public.game_secrets (user_id);
create index if not exists couples_ended_by_idx                      on public.couples (ended_by) where ended_by is not null;
create index if not exists couples_requested_by_idx                  on public.couples (requested_by);
create index if not exists couples_user_b_idx                        on public.couples (user_b);
create index if not exists couple_notes_author_id_idx                on public.couple_notes (author_id);
create index if not exists couple_memories_author_id_idx             on public.couple_memories (author_id);
create index if not exists couple_dates_created_by_idx               on public.couple_dates (created_by);
create index if not exists couple_dates_spot_id_idx                  on public.couple_dates (spot_id) where spot_id is not null;
create index if not exists invite_codes_created_by_idx               on public.invite_codes (created_by) where created_by is not null;
create index if not exists invite_codes_used_by_idx                  on public.invite_codes (used_by) where used_by is not null;
create index if not exists campus_applications_campus_id_idx         on public.campus_applications (campus_id) where campus_id is not null;
create index if not exists waitlist_campaigns_created_by_idx         on public.waitlist_campaigns (created_by) where created_by is not null;
create index if not exists waitlist_campaign_recipients_user_id_idx  on public.waitlist_campaign_recipients (user_id) where user_id is not null;
create index if not exists waitlist_campaign_recipients_waitlist_idx on public.waitlist_campaign_recipients (waitlist_id) where waitlist_id is not null;
create index if not exists handle_lookups_target_id_idx              on public.handle_lookups (target_id);
create index if not exists chat_clears_user_id_idx                   on public.chat_clears (user_id);
create index if not exists announcement_dismissals_announcement_idx  on public.announcement_dismissals (announcement_id);
