-- 046: prepend_financial_record_order() is a trigger function only (from 041).
-- Triggers do not need EXECUTE at fire time, so remove it from the REST API roles.
revoke all on function public.prepend_financial_record_order() from public, anon, authenticated;
