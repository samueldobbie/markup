-- Collaborators now have a role. Editors keep the full access every
-- collaborator had before. Annotators can read the workspace and create,
-- change and delete annotations, but cannot change the workspace itself, its
-- documents, config, guidelines or linked ontologies.
ALTER TABLE public.workspace_access
    ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'editor';

ALTER TABLE public.workspace_access
    DROP CONSTRAINT IF EXISTS workspace_access_role_check;

ALTER TABLE public.workspace_access
    ADD CONSTRAINT workspace_access_role_check
    CHECK (role IN ('editor', 'annotator') AND (is_owner = false OR role = 'editor'));

CREATE OR REPLACE FUNCTION private.editable_workspace_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT workspace_id
    FROM public.workspace_access
    WHERE user_id = auth.uid()
      AND (is_owner = true OR role = 'editor')
$$;

CREATE OR REPLACE FUNCTION private.is_workspace_editor(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.workspace_access
        WHERE workspace_id = p_workspace_id
          AND user_id = auth.uid()
          AND (is_owner = true OR role = 'editor')
    )
$$;

REVOKE ALL ON FUNCTION private.editable_workspace_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_workspace_editor(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.editable_workspace_ids() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_workspace_editor(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS "workspace_update" ON public.workspace;

CREATE POLICY "workspace_update" ON public.workspace
FOR UPDATE TO authenticated
USING (id IN (SELECT private.editable_workspace_ids()))
WITH CHECK (private.is_workspace_editor(id));

DROP POLICY IF EXISTS "workspace_document_insert" ON public.workspace_document;
DROP POLICY IF EXISTS "workspace_document_update" ON public.workspace_document;
DROP POLICY IF EXISTS "workspace_document_delete" ON public.workspace_document;

CREATE POLICY "workspace_document_insert" ON public.workspace_document
FOR INSERT TO authenticated
WITH CHECK (private.is_workspace_editor(workspace_id));

CREATE POLICY "workspace_document_update" ON public.workspace_document
FOR UPDATE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()))
WITH CHECK (private.is_workspace_editor(workspace_id));

CREATE POLICY "workspace_document_delete" ON public.workspace_document
FOR DELETE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()));

DROP POLICY IF EXISTS "workspace_config_insert" ON public.workspace_config;
DROP POLICY IF EXISTS "workspace_config_update" ON public.workspace_config;
DROP POLICY IF EXISTS "workspace_config_delete" ON public.workspace_config;

CREATE POLICY "workspace_config_insert" ON public.workspace_config
FOR INSERT TO authenticated
WITH CHECK (private.is_workspace_editor(workspace_id));

CREATE POLICY "workspace_config_update" ON public.workspace_config
FOR UPDATE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()))
WITH CHECK (private.is_workspace_editor(workspace_id));

CREATE POLICY "workspace_config_delete" ON public.workspace_config
FOR DELETE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()));

DROP POLICY IF EXISTS "workspace_guideline_insert" ON public.workspace_guideline;
DROP POLICY IF EXISTS "workspace_guideline_update" ON public.workspace_guideline;
DROP POLICY IF EXISTS "workspace_guideline_delete" ON public.workspace_guideline;

CREATE POLICY "workspace_guideline_insert" ON public.workspace_guideline
FOR INSERT TO authenticated
WITH CHECK (private.is_workspace_editor(workspace_id));

CREATE POLICY "workspace_guideline_update" ON public.workspace_guideline
FOR UPDATE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()))
WITH CHECK (private.is_workspace_editor(workspace_id));

CREATE POLICY "workspace_guideline_delete" ON public.workspace_guideline
FOR DELETE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()));

DROP POLICY IF EXISTS "workspace_ontology_insert" ON public.workspace_ontology;
DROP POLICY IF EXISTS "workspace_ontology_delete" ON public.workspace_ontology;

CREATE POLICY "workspace_ontology_insert" ON public.workspace_ontology
FOR INSERT TO authenticated
WITH CHECK (
    private.is_workspace_editor(workspace_id)
    AND private.can_read_ontology(ontology_id)
);

CREATE POLICY "workspace_ontology_delete" ON public.workspace_ontology
FOR DELETE TO authenticated
USING (workspace_id IN (SELECT private.editable_workspace_ids()));

NOTIFY pgrst, 'reload schema';
