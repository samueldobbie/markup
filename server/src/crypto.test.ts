import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { completeJson } from "./complete.js"
import { decryptSecret, encryptSecret } from "./crypto.js"
import { getWorkspaceModelCredentials } from "./model.js"
import { supabaseAdmin } from "./supabase.js"

vi.mock("./env.js", () => ({ env: { modelCredentialsKey: "test-credentials-key" } }))
vi.mock("./supabase.js", () => ({ supabaseAdmin: { from: vi.fn() } }))

function tamper(base64: string): string {
  const bytes = Buffer.from(base64, "base64")
  bytes[0] ^= 1

  return bytes.toString("base64")
}

describe("encryptSecret / decryptSecret", () => {
  it("round-trips a key", () => {
    const ciphertext = encryptSecret("sk-test-1234")

    expect(ciphertext).not.toContain("sk-test-1234")
    expect(decryptSecret(ciphertext)).toBe("sk-test-1234")
  })

  it("round-trips an empty secret, which is how a configuration without a key is stored", () => {
    const ciphertext = encryptSecret("")

    expect(ciphertext).toMatch(/^[^:]+:[^:]+:$/)
    expect(decryptSecret(ciphertext)).toBe("")
  })

  it("rejects values that are not ciphertext", () => {
    const [iv, tag] = encryptSecret("sk-test-1234").split(":")

    expect(() => decryptSecret("")).toThrow("Invalid ciphertext")
    expect(() => decryptSecret("sk-test-1234")).toThrow("Invalid ciphertext")
    expect(() => decryptSecret(`${iv}:${tag}`)).toThrow("Invalid ciphertext")
    expect(() => decryptSecret(`:${tag}:`)).toThrow("Invalid ciphertext")
    expect(() => decryptSecret(`${iv}::`)).toThrow("Invalid ciphertext")
  })

  it("rejects a key whose ciphertext was truncated or altered", () => {
    const [iv, tag, data] = encryptSecret("sk-test-1234").split(":")

    expect(() => decryptSecret(`${iv}:${tag}:`)).toThrow()
    expect(() => decryptSecret(`${iv}:${tag}:${tamper(data)}`)).toThrow()
    expect(() => decryptSecret(`${iv}:${tamper(tag)}:${data}`)).toThrow()
    expect(() => decryptSecret(`${tamper(iv)}:${tag}:${data}`)).toThrow()
  })

  it("rejects an empty secret whose tag does not match", () => {
    const [iv, tag] = encryptSecret("").split(":")

    expect(() => decryptSecret(`${iv}:${tamper(tag)}:`)).toThrow()
    expect(() => decryptSecret(`${tamper(iv)}:${tag}:`)).toThrow()
  })
})

describe("a workspace model saved without an API key", () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock)
    vi.mocked(supabaseAdmin.from).mockImplementation((() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              workspace_id: "w1",
              base_url: "http://127.0.0.1:11434/v1/chat/completions",
              model: "llama3.2",
              api_key_ciphertext: encryptSecret(""),
              api_key_last4: "",
            },
            error: null,
          }),
        }),
      }),
    })) as never)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it("loads credentials with no key and sends requests without an Authorization header", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "{}" } }] }))

    const credentials = await getWorkspaceModelCredentials("w1")

    expect(credentials).toEqual({
      baseUrl: "http://127.0.0.1:11434/v1/chat/completions",
      model: "llama3.2",
      apiKey: "",
    })

    await completeJson({ ...credentials, prompt: "prompt" })

    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ "Content-Type": "application/json" })
  })
})
