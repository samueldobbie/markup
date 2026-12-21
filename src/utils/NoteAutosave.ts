export type NoteSaveStatus = "idle" | "saving" | "saved" | "error"

export interface NoteAutosave {
  edit: (content: string) => void
  flush: () => Promise<void>
}

const SAVE_DELAY_MS = 600

/**
 * Saves a note shortly after the last edit. Saves run one at a time and always
 * finish on the latest text, so a slow request can never overwrite a newer one.
 * A failed save is retried on the next edit or flush.
 */
export function createNoteAutosave(
  initial: string,
  save: (content: string) => Promise<void>,
  onStatus: (status: NoteSaveStatus) => void,
  delay = SAVE_DELAY_MS,
): NoteAutosave {
  let saved = initial
  let latest = initial
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | null = null

  const run = (): Promise<void> => {
    clearTimeout(timer)
    timer = undefined

    if (running) {
      return running
    }

    if (latest === saved) {
      return Promise.resolve()
    }

    running = (async () => {
      onStatus("saving")

      while (latest !== saved) {
        const content = latest

        try {
          await save(content)
          saved = content
        } catch {
          onStatus("error")
          return
        }
      }

      onStatus("saved")
    })().finally(() => {
      running = null
    })

    return running
  }

  return {
    edit: (content) => {
      latest = content
      clearTimeout(timer)

      if (latest === saved && !running) {
        timer = undefined
        onStatus("saved")
        return
      }

      onStatus("saving")
      timer = setTimeout(() => void run(), delay)
    },
    flush: run,
  }
}
