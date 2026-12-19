-- Applied to project zqniborlnbpkjdmyssnl via MCP on 2026-12-19.
-- gm_build_live_state now carries question, marked_question_ids and mistakes;
-- gm_send_signal tags mistakes with the question on screen and pushes the running count.
-- (See the live database for the full function bodies.)
create index if not exists idx_gm_event_log_participant_action
  on public.general_musabaqah_event_log (participant_id, action_type);
