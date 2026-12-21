import { Anchor, Collapse, Divider, Group, Text, Textarea, UnstyledButton } from "@mantine/core"
import { IconChevronDown } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"
import { useAuth } from "providers/AuthProvider"
import { useAnnotationSectionsStore } from "storage/state/AnnotationSections"
import { DOCUMENT_NOTE_MAX_LENGTH, loadDocumentNote, saveDocumentNote } from "utils/DocumentNote"
import { createNoteAutosave, NoteAutosave, NoteSaveStatus } from "utils/NoteAutosave"
import notify from "utils/Notifications"

const NOTES_ID = "document-notes"

function useDocumentNote(workspaceId: string, documentId: string | null, userId: string | undefined) {
  const [content, setContent] = useState("")
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<NoteSaveStatus>("idle")
  const autosave = useRef<NoteAutosave | null>(null)

  useEffect(() => {
    setContent("")
    setLoaded(false)
    setStatus("idle")

    if (documentId === null) {
      return
    }

    let active = true
    let saver: NoteAutosave | null = null

    loadDocumentNote(documentId, userId)
      .then((note) => {
        if (!active) {
          return
        }

        saver = createNoteAutosave(
          note,
          (next) => saveDocumentNote(workspaceId, documentId, next, userId),
          (next) => {
            if (active) {
              setStatus(next)
            } else if (next === "error") {
              // The last edit is saved on the way out, after this document has left the screen
              notify.error("Failed to save your notes on the previous document.")
            }
          },
        )

        autosave.current = saver
        setContent(note)
        setLoaded(true)
      })
      .catch((e) => {
        if (active) {
          notify.error("Failed to load notes.", e)
        }
      })

    return () => {
      active = false
      autosave.current = null
      void saver?.flush()
    }
  }, [documentId, userId, workspaceId])

  return {
    content,
    loaded,
    status,
    edit: (next: string) => {
      setContent(next)
      autosave.current?.edit(next)
    },
    flush: () => void autosave.current?.flush(),
  }
}

interface Props {
  workspaceId: string
  documentId: string | null
}

function DocumentNotes({ workspaceId, documentId }: Props) {
  const { user } = useAuth()
  const expanded = useAnnotationSectionsStore((s) => s.notesExpanded)
  const toggleNotes = useAnnotationSectionsStore((s) => s.toggleNotes)
  const { content, loaded, status, edit, flush } = useDocumentNote(workspaceId, documentId, user?.id)

  const preview = content.trim().split("\n")[0]

  return (
    <div>
      <Divider mb="sm" />

      <Group gap="sm" wrap="nowrap">
        <UnstyledButton
          aria-expanded={expanded}
          aria-controls={NOTES_ID}
          onClick={toggleNotes}
          style={{ flex: expanded ? 1 : undefined, minWidth: 0 }}
        >
          <Group gap={6} wrap="nowrap">
            <IconChevronDown
              size={16}
              style={{
                flexShrink: 0,
                transform: expanded ? undefined : "rotate(-90deg)",
                transition: "transform 150ms ease",
              }}
            />

            <Text fz={16} fw={500}>
              Notes
            </Text>
          </Group>
        </UnstyledButton>

        {!expanded && (
          <Text size="sm" c="dimmed" truncate style={{ flex: 1, minWidth: 0 }}>
            {preview}
          </Text>
        )}

        {status === "saving" && (
          <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>
            Saving…
          </Text>
        )}

        {status === "saved" && (
          <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>
            Saved
          </Text>
        )}

        {status === "error" && (
          <Text size="sm" c="red" style={{ flexShrink: 0 }}>
            Not saved.{" "}
            <Anchor size="sm" component="button" type="button" onClick={flush}>
              Try again
            </Anchor>
          </Text>
        )}
      </Group>

      <Collapse in={expanded} id={NOTES_ID}>
        <Textarea
          mt="sm"
          aria-label="Notes on this document"
          placeholder="Anything worth flagging or coming back to in this document"
          description={user ? "Only you can see your notes." : "Kept in this browser only."}
          inputWrapperOrder={["input", "description"]}
          autosize
          minRows={3}
          maxRows={8}
          maxLength={DOCUMENT_NOTE_MAX_LENGTH}
          disabled={!loaded}
          value={content}
          onChange={(e) => edit(e.currentTarget.value)}
          onBlur={flush}
        />
      </Collapse>
    </div>
  )
}

export default DocumentNotes
