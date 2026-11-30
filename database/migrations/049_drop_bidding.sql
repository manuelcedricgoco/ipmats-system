-- =============================================================================
-- 049 — Remove the bidding of project contracts (undoes 032)
--
-- The Bidding feature (rounds, bids and the award) is removed from IPMATS: the project page has no
-- Bidding tab, the API has no /bidding routes and the public drawer no abstract of bids. This drops
-- every database object 032_bidding.sql created:
--   * trigger projects_award_lock on public.projects and its function private.projects_award_lock()
--     (after an award it froze the project's contractor and contract amount);
--   * function public.award_bidding_round(uuid, uuid, uuid);
--   * tables public.bids and public.bidding_rounds, with their triggers (updated_at, guards),
--     RLS policies, indexes and constraints;
--   * trigger functions private.bidding_rounds_guard() and private.bids_guard().
--
-- Existing projects are not changed: a contractor and contract amount set by an award stay on the
-- project (public.projects.contractor_id / contract_amount are ordinary columns) and can now be
-- edited like any other project's. No view, other table or other function reads the bidding
-- tables, and 032 created no storage bucket.
--
-- Run AFTER the API that no longer reads these tables is deployed (an older API would answer 500 on
-- its bidding routes). PERMANENTLY deletes every bidding round and bid.
--
-- Idempotent: safe to run again (drop … if exists). 032 is left as it was (history).
-- =============================================================================

-- 1. The award lock on projects (references the bidding tables in its body).
drop trigger if exists projects_award_lock on public.projects;
drop function if exists private.projects_award_lock();

-- 2. The award.
drop function if exists public.award_bidding_round(uuid, uuid, uuid);

-- 3. The tables. Dropped in one statement: bids → bidding_rounds (round_id) and
--    bidding_rounds → bids (awarded_bid_id) reference each other. Their triggers, policies,
--    indexes and constraints go with them.
drop table if exists public.bids, public.bidding_rounds;

-- 4. The guards (only used by the triggers of the dropped tables).
drop function if exists private.bidding_rounds_guard();
drop function if exists private.bids_guard();

-- PostgREST: forget the dropped tables and function.
notify pgrst, 'reload schema';
