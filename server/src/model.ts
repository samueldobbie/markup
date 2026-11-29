import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { AuthVariables, requireWorkspaceMember, requireWorkspaceOwner } from "./auth.js"
import { decryptSecret, encryptSecret, secretLast4 } from "./crypto.js"
import { listProviderModels } from "./modelOptions.js"
import { readJsonBody } from "./request.js"
import { supabaseAdmin } from "./supabase.js"

export interface WorkspaceModelRow {
  workspace_id: string
  base_url: string
  model: string
  api_key_ciphertext: string
  api_key_last4: string
}

export interface WorkspaceModelPublic {
  baseUrl: string
  model: string
  apiKeyLast4: string | null
  configured: boolean
}

export interface WorkspaceModelCredentials {
  baseUrl: string
  model: string
  apiKey: string
}

const DEFAULT_BASE_URL = "https://api.openai.com/v1"

export function emptyModelConfig(): WorkspaceModelPublic {
  return {
    baseUrl: DEFAULT_BASE_URL,
    model: "",
    apiKeyLast4: null,
    configured: false,
  }
}

export function toPublicModel(row: WorkspaceModelRow): WorkspaceModelPublic {
  return {
    baseUrl: row.base_url,
    model: row.model,
    apiKeyLast4: row.api_key_last4,
    configured: true,
  }
}

export async function getWorkspaceModelRow(workspaceId: string): Promise<WorkspaceModelRow | null> {
  const { data, error } = await supabaseAdmin
    .from("workspace_model")
    .select("workspace_id, base_url, model, api_key_ciphertext, api_key_last4")
    .eq("workspace_id", workspaceId)
    .maybeSingle()

  if (error) {
    throw new HTTPException(500, { message: "Failed to load workspace model" })
  }

  return data
}

export async function getWorkspaceModelCredentials(workspaceId: string): Promise<WorkspaceModelCredentials> {
  const row = await getWorkspaceModelRow(workspaceId)

  if (!row) {
    throw new HTTPException(409, { message: "This workspace has no model configured" })
  }

  return {
    baseUrl: row.base_url,
    model: row.model,
    apiKey: decryptSecret(row.api_key_ciphertext),
  }
}

export function parseBaseUrl(input: string): string {
  let parsed: URL

  try {
    parsed = new URL(input)
  } catch {
    throw new HTTPException(400, { message: "Model base URL is invalid" })
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HTTPException(400, { message: "Model base URL must be http or https" })
  }

  return parsed.toString().replace(/\/$/, "")
}

export async function upsertWorkspaceModel(
  workspaceId: string,
  input: { baseUrl: string, model: string, apiKey?: string },
): Promise<WorkspaceModelPublic> {
  const baseUrl = parseBaseUrl(input.baseUrl)
  const model = input.model.trim()
  const existing = await getWorkspaceModelRow(workspaceId)
  const apiKey = input.apiKey?.trim()

  const keepExistingKey = existing !== null && existing.base_url === baseUrl

  if (!apiKey && !keepExistingKey && existing?.api_key_last4) {
    throw new HTTPException(400, { message: "Enter the API key again when changing the base URL" })
  }

  const ciphertext = apiKey
    ? encryptSecret(apiKey)
    : keepExistingKey ? existing.api_key_ciphertext : encryptSecret("")
  const last4 = apiKey
    ? secretLast4(apiKey)
    : keepExistingKey ? existing.api_key_last4 : ""

  const { data, error } = await supabaseAdmin
    .from("workspace_model")
    .upsert({
      workspace_id: workspaceId,
      base_url: baseUrl,
      model,
      api_key_ciphertext: ciphertext,
      api_key_last4: last4,
      updated_at: new Date().toISOString(),
    })
    .select("workspace_id, base_url, model, api_key_ciphertext, api_key_last4")
    .single()

  if (error || !data) {
    throw new HTTPException(500, { message: "Failed to save workspace model" })
  }

  return toPublicModel(data)
}

export async function deleteWorkspaceModel(workspaceId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("workspace_model")
    .delete()
    .eq("workspace_id", workspaceId)

  if (error) {
    throw new HTTPException(500, { message: "Failed to remove workspace model" })
  }
}

export async function clearWorkspaceModelKey(workspaceId: string): Promise<WorkspaceModelPublic> {
  const { data, error } = await supabaseAdmin
    .from("workspace_model")
    .update({
      api_key_ciphertext: encryptSecret(""),
      api_key_last4: "",
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .select("workspace_id, base_url, model, api_key_ciphertext, api_key_last4")
    .maybeSingle()

  if (error) {
    throw new HTTPException(500, { message: "Failed to remove the API key" })
  }

  return data ? toPublicModel(data) : emptyModelConfig()
}

export const modelRoutes = new Hono<{ Variables: AuthVariables }>()

modelRoutes.get("/workspaces/:workspaceId/model", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceMember(c.get("userId"), workspaceId)

  const row = await getWorkspaceModelRow(workspaceId)

  return c.json(row ? toPublicModel(row) : emptyModelConfig())
})

modelRoutes.put("/workspaces/:workspaceId/model", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can configure AI")

  const body = await readJsonBody<{ baseUrl: unknown, model: unknown, apiKey: unknown }>(c)

  if (typeof body.baseUrl !== "string") {
    throw new HTTPException(400, { message: "baseUrl must be a string" })
  }

  if (body.model !== undefined && typeof body.model !== "string") {
    throw new HTTPException(400, { message: "model must be a string" })
  }

  if (body.apiKey !== undefined && typeof body.apiKey !== "string") {
    throw new HTTPException(400, { message: "apiKey must be a string" })
  }

  const saved = await upsertWorkspaceModel(workspaceId, {
    baseUrl: body.baseUrl,
    model: body.model ?? "",
    apiKey: body.apiKey,
  })

  return c.json(saved)
})

modelRoutes.post("/workspaces/:workspaceId/model/options", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can configure AI")

  const body = await readJsonBody<{ baseUrl: unknown, apiKey: unknown }>(c)

  if (typeof body.baseUrl !== "string") {
    throw new HTTPException(400, { message: "baseUrl must be a string" })
  }

  if (body.apiKey !== undefined && typeof body.apiKey !== "string") {
    throw new HTTPException(400, { message: "apiKey must be a string" })
  }

  const baseUrl = parseBaseUrl(body.baseUrl)
  let apiKey = body.apiKey?.trim() ?? ""

  if (apiKey === "") {
    const row = await getWorkspaceModelRow(workspaceId)

    if (row && row.base_url === baseUrl) {
      apiKey = decryptSecret(row.api_key_ciphertext)
    }
  }

  const models = await listProviderModels({ baseUrl, apiKey })

  return c.json({ models })
})

modelRoutes.delete("/workspaces/:workspaceId/model", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can configure AI")

  await deleteWorkspaceModel(workspaceId)

  return c.json(emptyModelConfig())
})

modelRoutes.delete("/workspaces/:workspaceId/model/key", async (c) => {
  const workspaceId = c.req.param("workspaceId")
  await requireWorkspaceOwner(c.get("userId"), workspaceId, "Only the workspace owner can configure AI")

  return c.json(await clearWorkspaceModelKey(workspaceId))
})
