import { beforeEach, describe, expect, it, vi } from "vitest"
import { requireWorkspaceOwner } from "./auth.js"
import { modelRoutes } from "./model.js"
import { listProviderModels } from "./modelOptions.js"
import { supabaseAdmin } from "./supabase.js"

vi.mock("./auth.js", () => ({ requireWorkspaceMember: vi.fn(), requireWorkspaceOwner: vi.fn() }))
vi.mock("./crypto.js", () => ({
  decryptSecret: (value: string) => value.replace(/^enc:/, ""),
  encryptSecret: (value: string) => `enc:${value}`,
  secretLast4: (value: string) => value.slice(-4),
}))
vi.mock("./modelOptions.js", () => ({ listProviderModels: vi.fn() }))
vi.mock("./supabase.js", () => ({ supabaseAdmin: { from: vi.fn() } }))

let savedRow: Record<string, string> | null
let writes: Array<{ op: string, workspaceId: string, values?: Record<string, string> }>

function listOptions(body: unknown) {
  return modelRoutes.request("/workspaces/w1/model/options", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()

  savedRow = {
    workspace_id: "w1",
    base_url: "https://api.anthropic.com/v1",
    model: "claude-saved",
    api_key_ciphertext: "enc:sk-ant-saved",
    api_key_last4: "aved",
  }

  vi.mocked(requireWorkspaceOwner).mockResolvedValue(undefined)
  vi.mocked(listProviderModels).mockResolvedValue([{ id: "m1", label: "Model 1" }])
  writes = []
  vi.mocked(supabaseAdmin.from).mockImplementation((() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: savedRow, error: null }),
      }),
    }),
    delete: () => ({
      eq: async (_column: string, workspaceId: string) => {
        writes.push({ op: "delete", workspaceId })
        savedRow = null
        return { error: null }
      },
    }),
    upsert: (values: Record<string, string>) => ({
      select: () => ({
        single: async () => {
          writes.push({ op: "upsert", workspaceId: values.workspace_id, values })
          savedRow = { ...values }
          return { data: savedRow, error: null }
        },
      }),
    }),
    update: (values: Record<string, string>) => ({
      eq: (_column: string, workspaceId: string) => ({
        select: () => ({
          maybeSingle: async () => {
            writes.push({ op: "update", workspaceId, values })
            savedRow = savedRow ? { ...savedRow, ...values } : null
            return { data: savedRow, error: null }
          },
        }),
      }),
    }),
  })) as never)
})

function saveModel(body: unknown) {
  return modelRoutes.request("/workspaces/w1/model", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

describe("PUT /workspaces/:workspaceId/model", () => {
  const localUrl = "http://127.0.0.1:11434/v1/chat/completions"

  it("saves a configuration without an API key", async () => {
    savedRow = null

    const response = await saveModel({ baseUrl: localUrl, model: "llama3.2" })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ baseUrl: localUrl, model: "llama3.2", apiKeyLast4: "", configured: true })
    expect(writes).toHaveLength(1)
    expect(writes[0].values).toMatchObject({ base_url: localUrl, api_key_ciphertext: "enc:", api_key_last4: "" })
  })

  it("treats a blank API key as no key", async () => {
    savedRow = null

    expect((await saveModel({ baseUrl: localUrl, model: "", apiKey: "  " })).status).toBe(200)
    expect(writes[0].values).toMatchObject({ api_key_ciphertext: "enc:", api_key_last4: "" })
  })

  it("keeps a configuration without a key keyless when it is saved again", async () => {
    savedRow = { workspace_id: "w1", base_url: localUrl, model: "llama3.2", api_key_ciphertext: "enc:", api_key_last4: "" }

    expect((await saveModel({ baseUrl: "http://127.0.0.1:1234/v1/chat/completions", model: "other" })).status).toBe(200)
    expect(writes[0].values).toMatchObject({ model: "other", api_key_ciphertext: "enc:", api_key_last4: "" })
  })

  it("encrypts a typed key and keeps the saved key for the saved base URL", async () => {
    await saveModel({ baseUrl: "https://api.openai.com/v1", model: "gpt", apiKey: " sk-typed-1234 " })
    expect(writes[0].values).toMatchObject({ api_key_ciphertext: "enc:sk-typed-1234", api_key_last4: "1234" })

    await saveModel({ baseUrl: "https://api.openai.com/v1", model: "gpt-next" })
    expect(writes[1].values).toMatchObject({ model: "gpt-next", api_key_ciphertext: "enc:sk-typed-1234", api_key_last4: "1234" })
  })

  it("asks for the key again when the base URL of a keyed configuration changes", async () => {
    expect((await saveModel({ baseUrl: localUrl, model: "llama3.2" })).status).toBe(400)
    expect(writes).toEqual([])
  })
})

describe("POST /workspaces/:workspaceId/model/options", () => {
  it("returns the provider's models using the typed key", async () => {
    const response = await listOptions({ baseUrl: "https://api.openai.com/v1/", apiKey: " sk-typed " })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ models: [{ id: "m1", label: "Model 1" }] })
    expect(listProviderModels).toHaveBeenCalledWith({ baseUrl: "https://api.openai.com/v1", apiKey: "sk-typed" })
  })

  it("uses the saved key only for the saved base URL", async () => {
    await listOptions({ baseUrl: "https://api.anthropic.com/v1" })
    expect(listProviderModels).toHaveBeenLastCalledWith({
      baseUrl: "https://api.anthropic.com/v1",
      apiKey: "sk-ant-saved",
    })

    await listOptions({ baseUrl: "https://evil.example/v1" })
    expect(listProviderModels).toHaveBeenLastCalledWith({ baseUrl: "https://evil.example/v1", apiKey: "" })
  })

  it("sends no key when the saved configuration has none", async () => {
    savedRow = { ...savedRow!, base_url: "http://127.0.0.1:11434/v1", api_key_ciphertext: "enc:", api_key_last4: "" }

    const response = await listOptions({ baseUrl: "http://127.0.0.1:11434/v1" })

    expect(response.status).toBe(200)
    expect(listProviderModels).toHaveBeenLastCalledWith({ baseUrl: "http://127.0.0.1:11434/v1", apiKey: "" })
  })

  it("sends no key when nothing is saved", async () => {
    savedRow = null

    await listOptions({ baseUrl: "http://127.0.0.1:11434/v1" })

    expect(listProviderModels).toHaveBeenLastCalledWith({ baseUrl: "http://127.0.0.1:11434/v1", apiKey: "" })
  })

  it("rejects invalid input before contacting the provider", async () => {
    expect((await listOptions({ baseUrl: 5 })).status).toBe(400)
    expect((await listOptions({ baseUrl: "ftp://example.com" })).status).toBe(400)
    expect((await listOptions({ baseUrl: "https://api.openai.com/v1", apiKey: 5 })).status).toBe(400)
    expect(listProviderModels).not.toHaveBeenCalled()
  })

  it("is limited to the workspace owner", async () => {
    const { HTTPException } = await import("hono/http-exception")
    vi.mocked(requireWorkspaceOwner).mockRejectedValue(new HTTPException(403, { message: "no" }))

    expect((await listOptions({ baseUrl: "https://api.openai.com/v1" })).status).toBe(403)
    expect(listProviderModels).not.toHaveBeenCalled()
  })
})

describe("DELETE /workspaces/:workspaceId/model", () => {
  it("removes the workspace model and reports it as unconfigured", async () => {
    const response = await modelRoutes.request("/workspaces/w1/model", { method: "DELETE" })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ configured: false, apiKeyLast4: null })
    expect(writes).toEqual([{ op: "delete", workspaceId: "w1" }])
  })

  it("is limited to the workspace owner", async () => {
    const { HTTPException } = await import("hono/http-exception")
    vi.mocked(requireWorkspaceOwner).mockRejectedValue(new HTTPException(403, { message: "no" }))

    expect((await modelRoutes.request("/workspaces/w1/model", { method: "DELETE" })).status).toBe(403)
    expect((await modelRoutes.request("/workspaces/w1/model/key", { method: "DELETE" })).status).toBe(403)
    expect(writes).toEqual([])
  })
})

describe("DELETE /workspaces/:workspaceId/model/key", () => {
  it("clears only the key and keeps the endpoint and model", async () => {
    const response = await modelRoutes.request("/workspaces/w1/model/key", { method: "DELETE" })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-saved",
      apiKeyLast4: "",
      configured: true,
    })
    expect(writes).toHaveLength(1)
    expect(writes[0].values).toMatchObject({ api_key_ciphertext: "enc:", api_key_last4: "" })
  })

  it("reports an unconfigured workspace when nothing is saved", async () => {
    savedRow = null

    const response = await modelRoutes.request("/workspaces/w1/model/key", { method: "DELETE" })

    expect(await response.json()).toMatchObject({ configured: false })
  })
})
