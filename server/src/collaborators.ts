import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { AuthVariables, requireWorkspaceMember, requireWorkspaceOwner } from "./auth.js"
import { readJsonBody } from "./request.js"
import { supabaseAdmin } from "./supabase.js"

const UNIQUE_VIOLATION = "23505"

export const COLLABORATOR_ROLES = ["editor", "annotator"] as const

export type CollaboratorRole = typeof COLLABORATOR_ROLES[number]

export interface Collaborator {
  email: string
  role: CollaboratorRole
}

export async function getCollaborators(workspaceId: string): Promise<Collaborator[]> {
  const { data: access, error: accessError } = await supabaseAdmin
    .from("workspace_access")
    .select("user_id, role")
    .eq("workspace_id", workspaceId)
    .eq("is_owner", false)
    .eq("is_demo", false)

  if (accessError) {
    throw new HTTPException(500, { message: "Failed to load collaborators" })
  }

  const roles = new Map((access ?? []).map((row) => [row.user_id as string, row.role as CollaboratorRole]))

  if (roles.size === 0) {
    return []
  }

  const { data: users, error: usersError } = await supabaseAdmin
    .from("user")
    .select("id, email")
    .in("id", [...roles.keys()])

  if (usersError) {
    throw new HTTPException(500, { message: "Failed to load collaborators" })
  }

  return (users ?? [])
    .map((user) => ({ email: user.email as string, role: roles.get(user.id) ?? "editor" }))
    .sort((a, b) => a.email.localeCompare(b.email))
}

export interface Annotator {
  id: string
  email: string
}

export async function getWorkspaceAnnotators(workspaceId: string): Promise<Annotator[]> {
  const { data: access, error: accessError } = await supabaseAdmin
    .from("workspace_access")
    .select("user_id")
    .eq("workspace_id", workspaceId)
    .eq("is_demo", false)

  if (accessError) {
    throw new HTTPException(500, { message: "Failed to load annotators" })
  }

  const userIds = [...new Set((access ?? []).map((row) => row.user_id))]

  if (userIds.length === 0) {
    return []
  }

  const { data: users, error: usersError } = await supabaseAdmin
    .from("user")
    .select("id, email")
    .in("id", userIds)

  if (usersError) {
    throw new HTTPException(500, { message: "Failed to load annotators" })
  }

  return (users ?? [])
    .map((user) => ({ id: user.id, email: user.email }))
    .sort((a, b) => a.email.localeCompare(b.email))
}

export async function addCollaborator(workspaceId: string, email: unknown, role: unknown): Promise<void> {
  const collaboratorRole = role === undefined ? "editor" : parseRole(role)
  const userId = await findUserIdByEmail(parseEmail(email))

  const { error } = await supabaseAdmin
    .from("workspace_access")
    .insert({
      user_id: userId,
      workspace_id: workspaceId,
      is_owner: false,
      role: collaboratorRole,
    })

  if (error?.code === UNIQUE_VIOLATION) {
    throw new HTTPException(409, { message: "User already has access to this workspace" })
  }

  if (error) {
    throw new HTTPException(500, { message: "Failed to add collaborator" })
  }

  await syncCollaboratorCount(workspaceId)
}

export async function removeCollaborator(workspaceId: string, email: unknown): Promise<void> {
  const userId = await findUserIdByEmail(parseEmail(email))

  const { data: removed, error } = await supabaseAdmin
    .from("workspace_access")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("is_owner", false)
    .select("id")

  if (error) {
    throw new HTTPException(500, { message: "Failed to remove collaborator" })
  }

  if (removed.length === 0) {
    throw new HTTPException(404, { message: "User is not a collaborator on this workspace" })
  }

  await syncCollaboratorCount(workspaceId)
}

export async function setCollaboratorRole(workspaceId: string, email: unknown, role: unknown): Promise<void> {
  const collaboratorRole = parseRole(role)
  const userId = await findUserIdByEmail(parseEmail(email))

  const { data: updated, error } = await supabaseAdmin
    .from("workspace_access")
    .update({ role: collaboratorRole })
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("is_owner", false)
    .eq("is_demo", false)
    .select("id")

  if (error) {
    throw new HTTPException(500, { message: "Failed to update collaborator" })
  }

  if (updated.length === 0) {
    throw new HTTPException(404, { message: "User is not a collaborator on this workspace" })
  }
}

function parseRole(value: unknown): CollaboratorRole {
  if (!COLLABORATOR_ROLES.includes(value as CollaboratorRole)) {
    throw new HTTPException(400, { message: `role must be one of: ${COLLABORATOR_ROLES.join(", ")}` })
  }

  return value as CollaboratorRole
}

function parseEmail(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new HTTPException(400, { message: "email is required" })
  }

  return value.trim().toLowerCase()
}

async function findUserIdByEmail(email: string): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from("user")
    .select("id")
    .eq("email", email)
    .limit(1)

  if (error) {
    throw new HTTPException(500, { message: "Failed to look up user" })
  }

  if (data.length === 0) {
    throw new HTTPException(404, { message: "No account exists for that email" })
  }

  return data[0].id
}

async function syncCollaboratorCount(workspaceId: string): Promise<void> {
  const { count, error: countError } = await supabaseAdmin
    .from("workspace_access")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("is_owner", false)
    .eq("is_demo", false)

  if (countError) {
    throw new HTTPException(500, { message: "Failed to update collaborator count" })
  }

  const { error } = await supabaseAdmin
    .from("workspace")
    .update({ collaborators: count ?? 0 })
    .eq("id", workspaceId)

  if (error) {
    throw new HTTPException(500, { message: "Failed to update collaborator count" })
  }
}

export const collaboratorRoutes = new Hono<{ Variables: AuthVariables }>()

collaboratorRoutes.get("/workspaces/:workspaceId/collaborators", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can manage collaborators")

  return c.json(await getCollaborators(workspaceId))
})

collaboratorRoutes.get("/workspaces/:workspaceId/annotators", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceMember(c.get("userId"), workspaceId)

  return c.json(await getWorkspaceAnnotators(workspaceId))
})

collaboratorRoutes.post("/workspaces/:workspaceId/collaborators", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can manage collaborators")

  const body = await readJsonBody<{ email: unknown, role: unknown }>(c)
  await addCollaborator(workspaceId, body.email, body.role)

  return c.json({ ok: true })
})

collaboratorRoutes.put("/workspaces/:workspaceId/collaborators/:email", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can manage collaborators")

  const body = await readJsonBody<{ role: unknown }>(c)
  await setCollaboratorRole(workspaceId, c.req.param("email"), body.role)

  return c.json({ ok: true })
})

collaboratorRoutes.delete("/workspaces/:workspaceId/collaborators/:email", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can manage collaborators")

  await removeCollaborator(workspaceId, c.req.param("email"))

  return c.json({ ok: true })
})
