-- Blind annotation was only applied by the annotate page's own query, so any
-- member could still read, change and delete everyone's annotations through
-- the API. With blind annotation on, a member who is not the owner now only
-- reaches rows they created. Owners, and every reader of a workspace with
-- blind annotation off, keep the access they had.

-- Workspaces where the current user may work with everyone's annotations.
CREATE OR REPLACE FUNCTION private.shared_annotation_workspace_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT access.workspace_id
    FROM public.workspace_access AS access
    JOIN public.workspace AS workspace ON workspace.id = access.workspace_id
    WHERE (access.user_id = auth.uid() AND access.is_owner = true)
       OR (
           (access.user_id = auth.uid() OR access.is_demo = true)
           AND workspace.blind_annotation = false
       )
$$;

REVOKE ALL ON FUNCTION private.shared_annotation_workspace_ids() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.shared_annotation_workspace_ids() TO anon, authenticated;

DROP POLICY IF EXISTS "workspace_annotation_select" ON public.workspace_annotation;
DROP POLICY IF EXISTS "workspace_annotation_insert" ON public.workspace_annotation;
DROP POLICY IF EXISTS "workspace_annotation_update" ON public.workspace_annotation;
DROP POLICY IF EXISTS "workspace_annotation_delete" ON public.workspace_annotation;

CREATE POLICY "workspace_annotation_select" ON public.workspace_annotation
FOR SELECT TO public
USING (
    workspace_id IN (SELECT private.readable_workspace_ids())
    AND (
        user_id = auth.uid()
        OR workspace_id IN (SELECT private.shared_annotation_workspace_ids())
    )
);

-- private.set_workspace_annotation_user_id already stamps user_id before this
-- check runs. The check keeps an insert from being attributed to someone else
-- even if that trigger is ever dropped.
CREATE POLICY "workspace_annotation_insert" ON public.workspace_annotation
FOR INSERT TO public
WITH CHECK (
    private.can_read_workspace(workspace_id)
    AND user_id IS NOT DISTINCT FROM auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.workspace_document
        WHERE public.workspace_document.id = document_id
          AND public.workspace_document.workspace_id = public.workspace_annotation.workspace_id
    )
);

CREATE POLICY "workspace_annotation_update" ON public.workspace_annotation
FOR UPDATE TO public
USING (
    workspace_id IN (SELECT private.readable_workspace_ids())
    AND (
        user_id = auth.uid()
        OR workspace_id IN (SELECT private.shared_annotation_workspace_ids())
    )
)
WITH CHECK (
    private.can_read_workspace(workspace_id)
    AND (
        user_id = auth.uid()
        OR workspace_id IN (SELECT private.shared_annotation_workspace_ids())
    )
    AND EXISTS (
        SELECT 1
        FROM public.workspace_document
        WHERE public.workspace_document.id = document_id
          AND public.workspace_document.workspace_id = public.workspace_annotation.workspace_id
    )
);

CREATE POLICY "workspace_annotation_delete" ON public.workspace_annotation
FOR DELETE TO public
USING (
    workspace_id IN (SELECT private.readable_workspace_ids())
    AND (
        user_id = auth.uid()
        OR workspace_id IN (SELECT private.shared_annotation_workspace_ids())
    )
);

-- Feedback rows hold the annotation each user accepted from a suggestion, so
-- they follow the same rule.
DROP POLICY IF EXISTS "workspace_annotation_feedback_select" ON public.workspace_annotation_feedback;

CREATE POLICY "workspace_annotation_feedback_select" ON public.workspace_annotation_feedback
FOR SELECT TO authenticated
USING (
    workspace_id IN (SELECT private.member_workspace_ids())
    AND (
        user_id = auth.uid()
        OR workspace_id IN (SELECT private.shared_annotation_workspace_ids())
    )
);

-- The API runs annotation search as service_role, which skips the policies
-- above. p_user_id lets it limit the search to one annotator's rows. The old
-- signature is dropped so the two do not become ambiguous overloads.
DROP FUNCTION IF EXISTS public.search_workspace_annotations(uuid, text[], text[], integer);

CREATE OR REPLACE FUNCTION public.search_workspace_annotations(
    p_workspace_id uuid,
    p_all text[] DEFAULT '{}',
    p_none text[] DEFAULT '{}',
    p_limit integer DEFAULT 50,
    p_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
    id uuid,
    name text,
    content text,
    match_count bigint,
    annotations jsonb
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
    all_paths jsonpath[];
    none_paths jsonpath[];
    result_limit integer;
BEGIN
    all_paths := coalesce(p_all, '{}')::jsonpath[];
    none_paths := coalesce(p_none, '{}')::jsonpath[];

    IF cardinality(all_paths) = 0 AND cardinality(none_paths) = 0 THEN
        RETURN;
    END IF;

    result_limit := GREATEST(1, LEAST(coalesce(p_limit, 50), 100));

    RETURN QUERY
    WITH annotation AS (
        SELECT
            a.id,
            a.document_id,
            a.entity,
            a.text,
            a.start_index,
            a.end_index,
            a.attributes,
            jsonb_build_object('entity', a.entity, 'text', a.text, 'attributes', a.attributes) AS item
        FROM public.workspace_annotation a
        WHERE a.workspace_id = p_workspace_id
          AND (p_user_id IS NULL OR a.user_id = p_user_id)
    ),
    matched AS (
        SELECT
            an.document_id,
            jsonb_agg(
                jsonb_build_object(
                    'id', an.id,
                    'entity', an.entity,
                    'text', an.text,
                    'start', an.start_index,
                    'end', an.end_index,
                    'attributes', an.attributes
                )
                ORDER BY an.start_index
            ) AS annotations,
            count(*) AS match_count
        FROM annotation an
        WHERE EXISTS (
            SELECT 1 FROM unnest(all_paths) q WHERE jsonb_path_exists(an.item, q, '{}', true)
        )
        GROUP BY an.document_id
    )
    SELECT
        d.id,
        d.name,
        d.content,
        coalesce(m.match_count, 0) AS match_count,
        coalesce(m.annotations, '[]'::jsonb) AS annotations
    FROM public.workspace_document d
    LEFT JOIN matched m ON m.document_id = d.id
    WHERE d.workspace_id = p_workspace_id
      AND NOT EXISTS (
          SELECT 1
          FROM unnest(all_paths) q
          WHERE NOT EXISTS (
              SELECT 1
              FROM annotation an
              WHERE an.document_id = d.id
                AND jsonb_path_exists(an.item, q, '{}', true)
          )
      )
      AND NOT EXISTS (
          SELECT 1
          FROM annotation an, unnest(none_paths) q
          WHERE an.document_id = d.id
            AND jsonb_path_exists(an.item, q, '{}', true)
      )
    ORDER BY coalesce(m.match_count, 0) DESC, d.name
    LIMIT result_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_workspace_annotations(uuid, text[], text[], integer, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_workspace_annotations(uuid, text[], text[], integer, uuid) FROM anon;
REVOKE ALL ON FUNCTION public.search_workspace_annotations(uuid, text[], text[], integer, uuid) FROM authenticated;

GRANT EXECUTE ON FUNCTION public.search_workspace_annotations(uuid, text[], text[], integer, uuid) TO postgres;
GRANT EXECUTE ON FUNCTION public.search_workspace_annotations(uuid, text[], text[], integer, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
