-- =============================================================================
-- 053 — Profiles: signed-in users read only the public columns of other accounts (owner decision 2026-12-02)
--
-- RLS let every staff and PACC account read whole profile rows of every account (002 "profiles: own or staff",
-- 024 "profiles: pacc read"), so a DPWH Personnel / Auditor / PACC user could read, with the publishable key,
-- every applicant's requested role, approval status, review note, suspension reason, ID document path, last-seen
-- time and email. The permission matrix gives account administration to the System Administrator only.
--
-- The rows stay visible as before (names of authors and assignees are joined everywhere), but the authenticated
-- role may now SELECT only these columns: id, full_name, role, position, agency_id, avatar_path. The API reads
-- everything else with the service role (its own profile in middleware/auth.js, User Management, PACC members).
-- No view or policy reads public.profiles as the invoker (checked on 2026-12-02). Re-runnable.
-- =============================================================================

revoke select on public.profiles from authenticated;
grant select (id, full_name, role, position, agency_id, avatar_path) on public.profiles to authenticated;
