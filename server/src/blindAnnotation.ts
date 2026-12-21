import { HTTPException } from "hono/http-exception"
import { supabaseAdmin } from "./supabase.js"

// The API reads with the service role, which skips the row-level security
// that hides other annotators' work while blind annotation is on. Routes that
// return annotation content use this to apply the same rule: everyone but the
// workspace owner is limited to their own annotations.
export async function seesOwnAnnotationsOnly(userId: string | undefined, workspaceId: string): Promise<boolean> {
  const { data: workspace, error: workspaceError } = await supabaseAdmin
    .from("workspace")
    .select("blind_annotation")
    .eq("id", workspaceId)
    .maybeSingle()

  if (workspaceError) {
    throw new HTTPException(500, { message: "Failed to verify workspace access" })
  }

  if (!workspace?.blind_annotation) {
    return false
  }

  if (!userId) {
    return true
  }

  const { data: ownerAccess, error: accessError } = await supabaseAdmin
    .from("workspace_access")
    .select("id")
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .eq("is_owner", true)
    .limit(1)

  if (accessError) {
    throw new HTTPException(500, { message: "Failed to verify workspace access" })
  }

  return ownerAccess.length === 0
}
