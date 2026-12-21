import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createNoteAutosave, NoteSaveStatus } from "./NoteAutosave"

const DELAY = 600

function deferred() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

describe("note autosave", () => {
  let statuses: NoteSaveStatus[]
  const onStatus = (status: NoteSaveStatus) => void statuses.push(status)

  beforeEach(() => {
    vi.useFakeTimers()
    statuses = []
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("saves once after typing pauses", async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const autosave = createNoteAutosave("", save, onStatus, DELAY)

    autosave.edit("f")
    await vi.advanceTimersByTimeAsync(DELAY - 1)
    autosave.edit("flag")
    await vi.advanceTimersByTimeAsync(DELAY - 1)

    expect(save).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)

    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith("flag")
    expect(statuses.at(-1)).toBe("saved")
  })

  it("does not save text that matches what is already stored", async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const autosave = createNoteAutosave("flag", save, onStatus, DELAY)

    autosave.edit("flags")
    autosave.edit("flag")
    await vi.advanceTimersByTimeAsync(DELAY)
    await autosave.flush()

    expect(save).not.toHaveBeenCalled()
  })

  it("flushes a pending edit straight away", async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const autosave = createNoteAutosave("", save, onStatus, DELAY)

    autosave.edit("flag")
    await autosave.flush()

    expect(save).toHaveBeenCalledWith("flag")

    await vi.advanceTimersByTimeAsync(DELAY)

    expect(save).toHaveBeenCalledTimes(1)
  })

  it("follows a slow save with the text typed while it ran", async () => {
    const first = deferred()
    const save = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(undefined)
    const autosave = createNoteAutosave("", save, onStatus, DELAY)

    autosave.edit("one")
    await vi.advanceTimersByTimeAsync(DELAY)
    autosave.edit("one two")
    await vi.advanceTimersByTimeAsync(DELAY)

    expect(save).toHaveBeenCalledTimes(1)
    expect(statuses.at(-1)).toBe("saving")

    first.resolve()
    await autosave.flush()

    expect(save.mock.calls).toEqual([["one"], ["one two"]])
    expect(statuses.at(-1)).toBe("saved")
  })

  it("reports a failed save and retries it on flush", async () => {
    const save = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined)
    const autosave = createNoteAutosave("", save, onStatus, DELAY)

    autosave.edit("flag")
    await vi.advanceTimersByTimeAsync(DELAY)

    expect(statuses.at(-1)).toBe("error")

    await autosave.flush()

    expect(save.mock.calls).toEqual([["flag"], ["flag"]])
    expect(statuses.at(-1)).toBe("saved")
  })
})
