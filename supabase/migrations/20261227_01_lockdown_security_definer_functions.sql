-- ==============================================================================
-- SECURITY LOCKDOWN: Restrict SECURITY DEFINER RPCs & Fix Role-Guard Trigger
-- Safe, idempotent, non-destructive migration.
-- ==============================================================================

-- 1. Restrict promote_user_to_admin(TEXT) to service_role only (blocks public /rest/v1/rpc calls)
REVOKE ALL ON FUNCTION public.promote_user_to_admin(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_user_to_admin(TEXT) TO service_role;

-- 2. Revoke direct RPC access to trigger-only functions
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 3. Fix enforce_profile_role_security(): switch to SECURITY INVOKER so current_user reflects
--    the actual caller instead of always 'postgres', and remove deprecated auth.role().
CREATE OR REPLACE FUNCTION public.enforce_profile_role_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF (NEW.role IS DISTINCT FROM OLD.role) THEN
        IF NOT (
            current_user IN ('postgres', 'supabase_admin', 'service_role')
            OR COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role'
            OR public.is_admin()
        ) THEN
            RAISE EXCEPTION 'Access Denied: Only administrators can modify user roles.';
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_profile_role_security() FROM PUBLIC, anon, authenticated;

-- 4. Add explicit WITH CHECK on profiles UPDATE policy so users cannot reassign id
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) = id OR public.is_admin())
WITH CHECK ((SELECT auth.uid()) = id OR public.is_admin());

-- 5. Fix mutable search_path warning on update_timestamp()
ALTER FUNCTION public.update_timestamp() SET search_path = public, pg_temp;
