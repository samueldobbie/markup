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
  vi.mocked(supabaseAdmin.from).mockImplementation((() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: savedRow, error: null }),
      }),
    }),
  })) as never)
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
