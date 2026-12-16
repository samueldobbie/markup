-- The blind annotation guard ran on every workspace update and referenced
-- private.is_workspace_owner, which service_role cannot use. The API's
-- collaborator count update therefore failed after the access row was saved.
CREATE OR REPLACE FUNCTION private.guard_workspace_blind_annotation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
        IF NOT private.is_workspace_owner(OLD.id) THEN
            RAISE EXCEPTION 'Only the workspace owner can change blind annotation'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS workspace_guard_blind_annotation ON public.workspace;

CREATE TRIGGER workspace_guard_blind_annotation
BEFORE UPDATE ON public.workspace
FOR EACH ROW
WHEN (NEW.blind_annotation IS DISTINCT FROM OLD.blind_annotation)
EXECUTE FUNCTION private.guard_workspace_blind_annotation();

-- Double-clicking Invite could add the same user twice. Keep the owner row,
-- otherwise the oldest, and stop it happening again.
DELETE FROM public.workspace_access AS access
USING (
    SELECT id,
           row_number() OVER (
               PARTITION BY workspace_id, user_id
               ORDER BY is_owner DESC, created_at, id
           ) AS position
    FROM public.workspace_access
) AS ranked
WHERE access.id = ranked.id
  AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS workspace_access_workspace_id_user_id_key
    ON public.workspace_access (workspace_id, user_id);

DROP INDEX IF EXISTS public.workspace_access_workspace_id_user_id_idx;

-- Counts went stale while the update was failing.
UPDATE public.workspace AS target
SET collaborators = counted.collaborators
FROM (
    SELECT workspace.id,
           count(access.id)::integer AS collaborators
    FROM public.workspace AS workspace
    LEFT JOIN public.workspace_access AS access
        ON access.workspace_id = workspace.id
       AND access.is_owner = false
       AND access.is_demo = false
    GROUP BY workspace.id
) AS counted
WHERE target.id = counted.id
  AND target.collaborators <> counted.collaborators;

NOTIFY pgrst, 'reload schema';
