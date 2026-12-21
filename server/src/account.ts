import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { AuthVariables } from "./auth.js"
import { supabaseAdmin } from "./supabase.js"

export interface AccountSummary {
  ownedWorkspaces: number
  sharedWorkspaces: number
  ownedOntologies: number
}

export async function getAccountSummary(userId: string): Promise<AccountSummary> {
  const [workspaceAccess, ontologyAccess] = await Promise.all([
    supabaseAdmin
      .from("workspace_access")
      .select("is_owner")
      .eq("user_id", userId)
      .eq("is_demo", false),
    supabaseAdmin
      .from("ontology_access")
      .select("ontology_id")
      .eq("user_id", userId)
      .eq("is_owner", true)
      .eq("is_demo", false),
  ])

  if (workspaceAccess.error || ontologyAccess.error) {
    throw new HTTPException(500, { message: "Failed to load account" })
  }

  const owned = workspaceAccess.data.filter((row) => row.is_owner).length

  return {
    ownedWorkspaces: owned,
    sharedWorkspaces: workspaceAccess.data.length - owned,
    ownedOntologies: ontologyAccess.data.length,
  }
}

// The data goes first so a failure never leaves workspaces behind with no
// account to reach them. If the auth deletion then fails, the user can simply
// try again: delete_user_data does nothing the second time.
export async function deleteAccount(userId: string): Promise<void> {
  const { error: dataError } = await supabaseAdmin.rpc("delete_user_data", { p_user_id: userId })

  if (dataError) {
    console.error(dataError)
    throw new HTTPException(500, { message: "Failed to delete account data" })
  }

  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId)

  if (authError) {
    console.error(authError)
    throw new HTTPException(500, { message: "Your data was deleted but your account could not be removed. Please try again." })
  }
}

export const accountRoutes = new Hono<{ Variables: AuthVariables }>()

accountRoutes.get("/account", async (c) => {
  return c.json(await getAccountSummary(c.get("userId")))
})

accountRoutes.delete("/account", async (c) => {
  await deleteAccount(c.get("userId"))

  return c.json({ ok: true })
})
