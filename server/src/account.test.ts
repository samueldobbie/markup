import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { accountRoutes } from "./account.js"
import type { AuthVariables } from "./auth.js"
import { supabaseAdmin } from "./supabase.js"

vi.mock("./supabase.js", () => ({
  supabaseAdmin: {
    from: vi.fn(),
    rpc: vi.fn(),
    auth: { admin: { deleteUser: vi.fn() } },
  },
}))

const app = new Hono<{ Variables: AuthVariables }>()

app.use("*", async (c, next) => {
  c.set("userId", "u1")
  await next()
})

app.route("/", accountRoutes)

app.onError((error, c) => (
  error instanceof HTTPException
    ? c.json({ error: error.message }, error.status)
    : c.json({ error: "Internal server error" }, 500)
))

let rows: Record<string, Array<Record<string, unknown>>>

function query(table: string) {
  const filters: Array<(row: Record<string, unknown>) => boolean> = []

  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value)
      return builder
    },
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve({
        data: rows[table].filter((row) => filters.every((filter) => filter(row))),
        error: null,
      }).then(resolve, reject),
  }

  return builder
}

beforeEach(() => {
  vi.clearAllMocks()

  rows = {
    workspace_access: [
      { user_id: "u1", workspace_id: "w1", is_owner: true, is_demo: false },
      { user_id: "u1", workspace_id: "w2", is_owner: true, is_demo: false },
      { user_id: "u1", workspace_id: "w3", is_owner: false, is_demo: false },
      { user_id: "u1", workspace_id: "demo", is_owner: false, is_demo: true },
      { user_id: "u2", workspace_id: "w4", is_owner: true, is_demo: false },
    ],
    ontology_access: [
      { user_id: "u1", ontology_id: "o1", is_owner: true, is_demo: false },
      { user_id: "u1", ontology_id: "default", is_owner: false, is_demo: false },
      { user_id: "u2", ontology_id: "o2", is_owner: true, is_demo: false },
    ],
  }

  vi.mocked(supabaseAdmin.from).mockImplementation(query as never)
  vi.mocked(supabaseAdmin.rpc).mockResolvedValue({ error: null } as never)
  vi.mocked(supabaseAdmin.auth.admin.deleteUser).mockResolvedValue({ data: { user: null }, error: null } as never)
})

describe("GET /account", () => {
  it("counts what the signed-in user owns and what is shared with them", async () => {
    const response = await app.request("/account")

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      ownedWorkspaces: 2,
      sharedWorkspaces: 1,
      ownedOntologies: 1,
    })
  })
})

describe("DELETE /account", () => {
  it("deletes the signed-in user's data, then their auth account", async () => {
    const response = await app.request("/account", { method: "DELETE" })

    expect(response.status).toBe(200)
    expect(supabaseAdmin.rpc).toHaveBeenCalledWith("delete_user_data", { p_user_id: "u1" })
    expect(supabaseAdmin.auth.admin.deleteUser).toHaveBeenCalledWith("u1")

    const dataOrder = vi.mocked(supabaseAdmin.rpc).mock.invocationCallOrder[0]
    const authOrder = vi.mocked(supabaseAdmin.auth.admin.deleteUser).mock.invocationCallOrder[0]

    expect(dataOrder).toBeLessThan(authOrder)
  })

  it("keeps the auth account when the data cannot be deleted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.mocked(supabaseAdmin.rpc).mockResolvedValue({ error: { message: "boom" } } as never)

    const response = await app.request("/account", { method: "DELETE" })

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "Failed to delete account data" })
    expect(supabaseAdmin.auth.admin.deleteUser).not.toHaveBeenCalled()
  })

  it("asks the user to retry when the auth account cannot be removed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.mocked(supabaseAdmin.auth.admin.deleteUser).mockResolvedValue({
      data: { user: null },
      error: { message: "boom" },
    } as never)

    const response = await app.request("/account", { method: "DELETE" })

    expect(response.status).toBe(500)
    expect((await response.json() as { error: string }).error).toContain("try again")
  })
})
