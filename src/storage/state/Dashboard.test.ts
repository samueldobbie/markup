import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const STORAGE_KEY = "markup-dashboard"

// Loads a fresh copy of the store, as a page load would, against the given storage.
async function loadStore(items: Map<string, string>) {
  vi.resetModules()
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    },
  })

  const { useDashboardStore } = await import("./Dashboard")

  return useDashboardStore
}

describe("dashboard store", () => {
  let items: Map<string, string>

  beforeEach(() => {
    items = new Map()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("keeps each user's checklist separate", async () => {
    const store = await loadStore(items)

    store.getState().setTutorialProgress("user-a", { readDocs: true, createWorkspace: true, exploreOntologies: false })

    expect(store.getState().tutorialProgress["user-a"]?.createWorkspace).toBe(true)
    expect(store.getState().tutorialProgress["user-b"]).toBeUndefined()
  })

  it("restores a user's checklist on the next visit", async () => {
    const progress = { readDocs: false, createWorkspace: true, exploreOntologies: true }

    const store = await loadStore(items)
    store.getState().setTutorialProgress("user-a", progress)

    const reloaded = await loadStore(items)

    expect(reloaded.getState().tutorialProgress).toEqual({ "user-a": progress })
  })

  it("drops the checklist that used to be shared by every account", async () => {
    items.set(STORAGE_KEY, JSON.stringify({
      state: {
        showTutorial: true,
        tutorialProgress: { readDocs: false, createWorkspace: true, exploreOntologies: true },
      },
      version: 0,
    }))

    const store = await loadStore(items)

    expect(store.getState().tutorialProgress).toEqual({})
    expect(store.getState().showTutorial).toBe(true)
    expect(JSON.parse(items.get(STORAGE_KEY)!).state.tutorialProgress).toEqual({})
  })
})
