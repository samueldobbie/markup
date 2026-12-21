-- Removes everything a user owns ahead of their auth account being deleted.
-- Workspaces and ontologies they own are deleted outright. In workspaces
-- shared with them, their access is removed but their annotations stay, with
-- user_id cleared by the existing ON DELETE SET NULL foreign keys.
-- Safe to run again if the auth deletion that follows it fails.
CREATE OR REPLACE FUNCTION public.delete_user_data(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    shared_workspace_ids uuid[];
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'p_user_id is required';
    END IF;

    DELETE FROM public.workspace
    WHERE id IN (
        SELECT workspace_id
        FROM public.workspace_access
        WHERE user_id = p_user_id
          AND is_owner = true
          AND is_demo = false
    );

    DELETE FROM public.ontology
    WHERE is_default = false
      AND id IN (
        SELECT ontology_id
        FROM public.ontology_access
        WHERE user_id = p_user_id
          AND is_owner = true
          AND is_demo = false
    );

    WITH removed AS (
        DELETE FROM public.workspace_access
        WHERE user_id = p_user_id
          AND is_demo = false
        RETURNING workspace_id
    )
    SELECT coalesce(array_agg(DISTINCT workspace_id), '{}')
    INTO shared_workspace_ids
    FROM removed;

    UPDATE public.workspace AS target
    SET collaborators = (
        SELECT count(*)::integer
        FROM public.workspace_access AS access
        WHERE access.workspace_id = target.id
          AND access.is_owner = false
          AND access.is_demo = false
    )
    WHERE target.id = ANY (shared_workspace_ids);

    DELETE FROM public.ontology_access
    WHERE user_id = p_user_id
      AND is_demo = false;

    DELETE FROM public."user"
    WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_data(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_user_data(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.delete_user_data(uuid) FROM authenticated;

GRANT EXECUTE ON FUNCTION public.delete_user_data(uuid) TO postgres;
GRANT EXECUTE ON FUNCTION public.delete_user_data(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
