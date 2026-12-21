import { beforeEach, describe, expect, it, vi } from "vitest"
import { collaboratorRoutes } from "./collaborators.js"
import { supabaseAdmin } from "./supabase.js"

vi.mock("./auth.js", () => ({ requireWorkspaceMember: vi.fn(), requireWorkspaceOwner: vi.fn() }))
vi.mock("./supabase.js", () => ({ supabaseAdmin: { from: vi.fn() } }))

interface AccessRow {
  id: string
  user_id: string
  workspace_id: string
  is_owner: boolean
  is_demo: boolean
  role: string
}

let users: Array<{ id: string, email: string }>
let access: AccessRow[]
let collaboratorCounts: Record<string, number>
let failInsert: boolean

// A minimal stand-in for the Supabase query builder, backed by the arrays
// above. Inserting a second row for the same workspace and user fails the way
// the unique index does.
function query(table: string) {
  const filters: Array<(row: Record<string, unknown>) => boolean> = []
  let operation: "select" | "insert" | "update" | "delete" = "select"
  let values: Record<string, unknown> = {}

  const matches = <T extends object>(rows: T[]) =>
    rows.filter((row) => filters.every((filter) => filter(row as Record<string, unknown>)))

  const run = () => {
    if (table === "user") {
      return { data: matches(users), error: null }
    }

    if (table === "workspace" && operation === "update") {
      const [id] = matches(Object.keys(collaboratorCounts).map((id) => ({ id })))
      collaboratorCounts[id.id] = values.collaborators as number
      return { error: null }
    }

    if (operation === "insert") {
      if (failInsert) {
        return { error: { code: "08006", message: "connection failure" } }
      }

      const duplicate = access.some((row) =>
        row.workspace_id === values.workspace_id && row.user_id === values.user_id
      )

      if (duplicate) {
        return { error: { code: "23505", message: "duplicate key value" } }
      }

      access.push({ id: `a${access.length + 1}`, is_demo: false, role: "editor", ...values } as AccessRow)
      return { error: null }
    }

    if (operation === "update") {
      const updated = matches(access)
      updated.forEach((row) => Object.assign(row, values))
      return { data: updated.map((row) => ({ id: row.id })), error: null }
    }

    if (operation === "delete") {
      const removed = matches(access)
      access = access.filter((row) => !removed.includes(row))
      return { data: removed.map((row) => ({ id: row.id })), error: null }
    }

    const rows = matches(access)
    return { data: rows, count: rows.length, error: null }
  }

  const builder = {
    select: () => builder,
    insert: (row: Record<string, unknown>) => {
      operation = "insert"
      values = row
      return builder
    },
    update: (row: Record<string, unknown>) => {
      operation = "update"
      values = row
      return builder
    },
    delete: () => {
      operation = "delete"
      return builder
    },
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value)
      return builder
    },
    in: (column: string, list: unknown[]) => {
      filters.push((row) => list.includes(row[column]))
      return builder
    },
    limit: () => builder,
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve().then(run).then(resolve, reject),
  }

  return builder
}

function addCollaborator(email: string, role?: unknown) {
  return collaboratorRoutes.request("/workspaces/w1/collaborators", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, role }),
  })
}

function setCollaboratorRole(email: string, role: unknown) {
  return collaboratorRoutes.request(`/workspaces/w1/collaborators/${encodeURIComponent(email)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  })
}

function roleOf(userId: string) {
  return access.find((row) => row.user_id === userId)?.role
}

function removeCollaborator(email: string) {
  return collaboratorRoutes.request(`/workspaces/w1/collaborators/${encodeURIComponent(email)}`, {
    method: "DELETE",
  })
}

beforeEach(() => {
  vi.clearAllMocks()

  users = [
    { id: "owner", email: "owner@example.com" },
    { id: "u1", email: "ann@example.com" },
  ]
  access = [{ id: "a0", user_id: "owner", workspace_id: "w1", is_owner: true, is_demo: false, role: "editor" }]
  collaboratorCounts = { w1: 0 }
  failInsert = false

  vi.mocked(supabaseAdmin.from).mockImplementation(query as never)
})

describe("POST /workspaces/:workspaceId/collaborators", () => {
  it("adds the collaborator and updates the count", async () => {
    const response = await addCollaborator(" Ann@Example.com ")

    expect(response.status).toBe(200)
    expect(access.filter((row) => row.user_id === "u1")).toHaveLength(1)
    expect(collaboratorCounts.w1).toBe(1)
  })

  it("adds the collaborator as an editor unless a role is given", async () => {
    await addCollaborator("ann@example.com")

    expect(roleOf("u1")).toBe("editor")
  })

  it("adds the collaborator with the given role", async () => {
    const response = await addCollaborator("ann@example.com", "annotator")

    expect(response.status).toBe(200)
    expect(roleOf("u1")).toBe("annotator")
  })

  it("returns 400 for an unknown role", async () => {
    const response = await addCollaborator("ann@example.com", "owner")

    expect(response.status).toBe(400)
    expect(access).toHaveLength(1)
  })

  it("returns 409 for someone who already has access", async () => {
    await addCollaborator("ann@example.com")
    const response = await addCollaborator("ann@example.com")

    expect(response.status).toBe(409)
    expect(await response.text()).toBe("User already has access to this workspace")
    expect(access.filter((row) => row.user_id === "u1")).toHaveLength(1)
    expect(collaboratorCounts.w1).toBe(1)
  })

  it("adds the collaborator only once when Invite is sent twice at the same time", async () => {
    const responses = await Promise.all([
      addCollaborator("ann@example.com"),
      addCollaborator("ann@example.com"),
    ])

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409])
    expect(access.filter((row) => row.user_id === "u1")).toHaveLength(1)
    expect(collaboratorCounts.w1).toBe(1)
  })

  it("returns 404 when no account has that email", async () => {
    const response = await addCollaborator("nobody@example.com")

    expect(response.status).toBe(404)
    expect(access).toHaveLength(1)
  })

  it("returns 500 when the insert fails for another reason", async () => {
    failInsert = true

    const response = await addCollaborator("ann@example.com")

    expect(response.status).toBe(500)
    expect(await response.text()).toBe("Failed to add collaborator")
  })
})

describe("GET /workspaces/:workspaceId/collaborators", () => {
  it("lists each collaborator with their role, leaving out the owner", async () => {
    users.push({ id: "u2", email: "bob@example.com" })
    await addCollaborator("bob@example.com", "annotator")
    await addCollaborator("ann@example.com")

    const response = await collaboratorRoutes.request("/workspaces/w1/collaborators")

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([
      { email: "ann@example.com", role: "editor" },
      { email: "bob@example.com", role: "annotator" },
    ])
  })
})

describe("PUT /workspaces/:workspaceId/collaborators/:email", () => {
  it("changes the collaborator's role", async () => {
    await addCollaborator("ann@example.com")

    const response = await setCollaboratorRole("ann@example.com", "annotator")

    expect(response.status).toBe(200)
    expect(roleOf("u1")).toBe("annotator")
    expect(collaboratorCounts.w1).toBe(1)
  })

  it("returns 400 for an unknown role", async () => {
    await addCollaborator("ann@example.com")

    const response = await setCollaboratorRole("ann@example.com", "owner")

    expect(response.status).toBe(400)
    expect(roleOf("u1")).toBe("editor")
  })

  it("returns 404 for someone who is not a collaborator", async () => {
    const response = await setCollaboratorRole("ann@example.com", "annotator")

    expect(response.status).toBe(404)
  })

  it("never changes the owner", async () => {
    const response = await setCollaboratorRole("owner@example.com", "annotator")

    expect(response.status).toBe(404)
    expect(roleOf("owner")).toBe("editor")
  })
})

describe("DELETE /workspaces/:workspaceId/collaborators/:email", () => {
  it("removes the collaborator and updates the count", async () => {
    await addCollaborator("ann@example.com")

    const response = await removeCollaborator("ann@example.com")

    expect(response.status).toBe(200)
    expect(access.some((row) => row.user_id === "u1")).toBe(false)
    expect(collaboratorCounts.w1).toBe(0)
  })

  it("returns 404 for someone who is not a collaborator", async () => {
    const response = await removeCollaborator("ann@example.com")

    expect(response.status).toBe(404)
  })

  it("never removes the owner", async () => {
    const response = await removeCollaborator("owner@example.com")

    expect(response.status).toBe(404)
    expect(access.some((row) => row.user_id === "owner")).toBe(true)
  })
})
