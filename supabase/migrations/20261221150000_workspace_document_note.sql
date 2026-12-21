-- A free-text note each user can keep against a document while annotating.
-- Notes are private to the user who wrote them, so they stay out of sight of
-- other annotators whether or not blind annotation is on.
CREATE TABLE IF NOT EXISTS public.workspace_document_note (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    workspace_id uuid NOT NULL,
    document_id uuid NOT NULL,
    user_id uuid NOT NULL,
    content text NOT NULL,
    CONSTRAINT workspace_document_note_pkey PRIMARY KEY (id),
    CONSTRAINT workspace_document_note_document_id_user_id_key UNIQUE (document_id, user_id),
    CONSTRAINT workspace_document_note_content_check CHECK (char_length(content) BETWEEN 1 AND 10000),
    CONSTRAINT workspace_document_note_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspace (id) MATCH SIMPLE ON UPDATE NO ACTION ON DELETE CASCADE,
    CONSTRAINT workspace_document_note_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.workspace_document (id) MATCH SIMPLE ON UPDATE NO ACTION ON DELETE CASCADE,
    CONSTRAINT workspace_document_note_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user" (id) MATCH SIMPLE ON UPDATE NO ACTION ON DELETE CASCADE
);

ALTER TABLE IF EXISTS public.workspace_document_note OWNER to postgres;

REVOKE ALL ON TABLE public.workspace_document_note FROM anon;

GRANT ALL ON TABLE public.workspace_document_note TO postgres;
GRANT ALL ON TABLE public.workspace_document_note TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workspace_document_note TO authenticated;

CREATE INDEX IF NOT EXISTS workspace_document_note_workspace_id_idx
    ON public.workspace_document_note (workspace_id);

CREATE INDEX IF NOT EXISTS workspace_document_note_user_id_idx
    ON public.workspace_document_note (user_id);

CREATE OR REPLACE FUNCTION private.touch_workspace_document_note()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS workspace_document_note_touch ON public.workspace_document_note;

CREATE TRIGGER workspace_document_note_touch
BEFORE UPDATE ON public.workspace_document_note
FOR EACH ROW EXECUTE FUNCTION private.touch_workspace_document_note();

ALTER TABLE public.workspace_document_note ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workspace_document_note_select" ON public.workspace_document_note;
DROP POLICY IF EXISTS "workspace_document_note_insert" ON public.workspace_document_note;
DROP POLICY IF EXISTS "workspace_document_note_update" ON public.workspace_document_note;
DROP POLICY IF EXISTS "workspace_document_note_delete" ON public.workspace_document_note;

CREATE POLICY "workspace_document_note_select" ON public.workspace_document_note
FOR SELECT TO authenticated
USING (
    user_id = auth.uid()
    AND workspace_id IN (SELECT private.readable_workspace_ids())
);

CREATE POLICY "workspace_document_note_insert" ON public.workspace_document_note
FOR INSERT TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND private.can_read_workspace(workspace_id)
    AND EXISTS (
        SELECT 1
        FROM public.workspace_document
        WHERE public.workspace_document.id = document_id
          AND public.workspace_document.workspace_id = public.workspace_document_note.workspace_id
    )
);

CREATE POLICY "workspace_document_note_update" ON public.workspace_document_note
FOR UPDATE TO authenticated
USING (
    user_id = auth.uid()
    AND workspace_id IN (SELECT private.readable_workspace_ids())
)
WITH CHECK (
    user_id = auth.uid()
    AND private.can_read_workspace(workspace_id)
    AND EXISTS (
        SELECT 1
        FROM public.workspace_document
        WHERE public.workspace_document.id = document_id
          AND public.workspace_document.workspace_id = public.workspace_document_note.workspace_id
    )
);

CREATE POLICY "workspace_document_note_delete" ON public.workspace_document_note
FOR DELETE TO authenticated
USING (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';
