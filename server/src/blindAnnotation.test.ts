import { HTTPException } from "hono/http-exception"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { seesOwnAnnotationsOnly } from "./blindAnnotation.js"
import { supabaseAdmin } from "./supabase.js"

vi.mock("./supabase.js", () => ({ supabaseAdmin: { from: vi.fn() } }))

type Row = Record<string, unknown>

let rows: Record<string, Row[]>
let failing: string | undefined

function query(table: string) {
  const filters: Array<(row: Row) => boolean> = []
  const matching = () => rows[table].filter((row) => filters.every((filter) => filter(row)))
  const result = (data: unknown) => Promise.resolve(
    failing === table ? { data: null, error: { message: "boom" } } : { data, error: null },
  )

  const builder = {
    select: () => builder,
    limit: () => builder,
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value)
      return builder
    },
    maybeSingle: () => result(matching()[0] ?? null),
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      result(matching()).then(resolve, reject),
  }

  return builder
}

beforeEach(() => {
  failing = undefined
  rows = {
    workspace: [
      { id: "open", blind_annotation: false },
      { id: "blind", blind_annotation: true },
    ],
    workspace_access: [
      { id: "a1", user_id: "owner", workspace_id: "open", is_owner: true },
      { id: "a2", user_id: "member", workspace_id: "open", is_owner: false },
      { id: "a3", user_id: "owner", workspace_id: "blind", is_owner: true },
      { id: "a4", user_id: "member", workspace_id: "blind", is_owner: false },
    ],
  }

  vi.mocked(supabaseAdmin.from).mockReset().mockImplementation(query as never)
})

describe("seesOwnAnnotationsOnly", () => {
  it.each([
    ["owner", "open", false],
    ["member", "open", false],
    [undefined, "open", false],
    ["owner", "blind", false],
    ["member", "blind", true],
    ["stranger", "blind", true],
    [undefined, "blind", true],
    ["member", "missing", false],
  ])("for user %s on the %s workspace is %s", async (userId, workspaceId, expected) => {
    expect(await seesOwnAnnotationsOnly(userId, workspaceId)).toBe(expected)
  })

  it.each(["workspace", "workspace_access"])("fails closed when the %s lookup errors", async (table) => {
    failing = table

    const caught = await seesOwnAnnotationsOnly("member", "blind").catch((thrown: unknown) => thrown)

    expect(caught).toBeInstanceOf(HTTPException)
    expect((caught as HTTPException).status).toBe(500)
  })
})
