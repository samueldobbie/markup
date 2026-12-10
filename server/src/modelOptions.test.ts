import { HTTPException } from "hono/http-exception"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { listProviderModels } from "./modelOptions.js"

const fetchMock = vi.fn()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

async function failure(promise: Promise<unknown>): Promise<HTTPException> {
  try {
    await promise
  } catch (error) {
    if (error instanceof HTTPException) {
      return error
    }

    throw error
  }

  throw new Error("Expected the request to fail")
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("listProviderModels", () => {
  it("lists Claude models with native headers, newest first", async () => {
    fetchMock.mockResolvedValue(json({
      data: [
        { type: "model", id: "claude-old", display_name: "Claude Old", created_at: "2025-01-01T00:00:00Z" },
        { type: "model", id: "claude-new", display_name: "Claude New", created_at: "2026-06-01T00:00:00Z" },
      ],
      has_more: false,
    }))

    const models = await listProviderModels({ baseUrl: "https://api.anthropic.com/v1", apiKey: "sk-ant-test" })

    expect(models).toEqual([
      { id: "claude-new", label: "Claude New" },
      { id: "claude-old", label: "Claude Old" },
    ])

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.anthropic.com/v1/models?limit=1000")
    expect(init.headers).toEqual({ "anthropic-version": "2023-06-01", "x-api-key": "sk-ant-test" })
    expect(init.redirect).toBe("error")
  })

  it("keeps only OpenAI chat models and drops dated duplicates", async () => {
    fetchMock.mockResolvedValue(json({
      data: [
        { id: "gpt-a", created: 100 },
        { id: "gpt-a-2026-01-02", created: 100 },
        { id: "gpt-b-2026-03-04", created: 300 },
        { id: "text-embedding-3-large", created: 400 },
        { id: "gpt-audio-preview", created: 400 },
        { id: "whisper-1", created: 400 },
        { id: "o9-mini", created: 200 },
      ],
    }))

    const models = await listProviderModels({ baseUrl: "https://api.openai.com/v1/", apiKey: "sk-test" })

    expect(models.map((model) => model.id)).toEqual(["gpt-b-2026-03-04", "o9-mini", "gpt-a"])

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.openai.com/v1/models")
    expect(init.headers).toEqual({ Authorization: "Bearer sk-test" })
  })

  it("lists every model from a custom server and sends no auth without a key", async () => {
    fetchMock.mockResolvedValue(json({
      data: [{ id: "llama3.2" }, { id: "nomic-embed-text" }, { id: "llama3.2" }, { id: "  " }, { nope: true }],
    }))

    const models = await listProviderModels({ baseUrl: "http://127.0.0.1:11434/v1/chat/completions", apiKey: "" })

    expect(models).toEqual([
      { id: "llama3.2", label: "llama3.2" },
      { id: "nomic-embed-text", label: "nomic-embed-text" },
    ])
    expect(fetchMock.mock.calls[0][1].headers).toEqual({})
  })

  it("derives a custom server's model list URL from its chat completions URL", async () => {
    fetchMock.mockResolvedValue(json({ data: [] }))

    await listProviderModels({ baseUrl: "http://127.0.0.1:11434/v1/chat/completions?api-version=1", apiKey: "" })

    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:11434/v1/models")
  })

  it("does not guess a model list URL for other custom endpoints", async () => {
    const error = await failure(listProviderModels({ baseUrl: "https://proxy.example/suggest", apiKey: "" }))

    expect(error.status).toBe(502)
    expect(error.message).toBe("The model list can only be loaded for URLs ending in /chat/completions")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("returns an empty list for an unrecognised payload", async () => {
    fetchMock.mockResolvedValue(json({ object: "list" }))

    expect(await listProviderModels({ baseUrl: "http://localhost:8000/v1/chat/completions", apiKey: "" })).toEqual([])
  })

  it("reports a rejected key as a client error", async () => {
    fetchMock.mockResolvedValue(json({ error: "nope" }, 401))

    const error = await failure(listProviderModels({ baseUrl: "https://api.openai.com/v1", apiKey: "sk-bad" }))

    expect(error.status).toBe(400)
    expect(error.message).toBe("The provider rejected this API key")
  })

  it("reports missing lists, provider errors and network failures as bad gateway", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 404))
    fetchMock.mockResolvedValueOnce(json({}, 500))
    fetchMock.mockRejectedValueOnce(new Error("offline"))
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }))

    for (let i = 0; i < 4; i += 1) {
      const error = await failure(listProviderModels({ baseUrl: "http://localhost:8000/v1/chat/completions", apiKey: "" }))
      expect(error.status).toBe(502)
    }
  })
})
