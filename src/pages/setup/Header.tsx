import { ActionIcon, Group, Button, Text, TextInput, Tooltip } from "@mantine/core"
import { IconArrowRight, IconCornerDownLeft, IconPencil, IconScale, IconSparkles } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"
import { useParams } from "react-router-dom"
import { Workspace, database } from "storage/database"
import { moveToPage } from "utils/Location"
import notify from "utils/Notifications"
import { Path, toAgreementUrl, toAnnotateUrl } from "utils/Path"
import ConfigureAiModal from "./ConfigureAiModal"
import { SectionProps } from "./Setup"

interface HeaderProps extends SectionProps {
  onWorkspaceChange: (workspace: Workspace) => void
}

function Header({ workspace, workspaceStatus, canEdit, onWorkspaceChange }: HeaderProps) {
  const { id } = useParams()

  const [openedConfigureAiModal, setOpenedConfigureAiModal] = useState(false)
  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace

  const saveMetadata = async (name: string, description: string) => {
    const previous = workspaceRef.current
    const next = {
      ...previous,
      name,
      description,
    }

    workspaceRef.current = next
    onWorkspaceChange(next)

    try {
      await database.updateWorkspace(next.id, next.name, next.description || "")
    } catch (e) {
      workspaceRef.current = previous
      onWorkspaceChange(previous)
      notify.error("Failed to update workspace.", e instanceof Error ? e : undefined)
      throw e
    }
  }

  if (id === undefined) {
    return <></>
  }

  const missingRequirements = [
    ...(workspaceStatus.hasConfig ? [] : ["a config"]),
    ...(workspaceStatus.hasDocument ? [] : ["a document"]),
  ]

  const canAnnotate = missingRequirements.length === 0

  return (
    <>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div style={{ flex: 1, minWidth: 0, marginRight: 16 }}>
          <InlineEditableText
            value={workspace.name}
            placeholder="Add a title..."
            editLabel="Edit name"
            readOnly={!canEdit}
            required
            fz={25}
            fw={700}
            onSave={(name) => saveMetadata(name, workspaceRef.current.description || "")}
          />

          <InlineEditableText
            value={workspace.description || ""}
            placeholder={canEdit ? "Add a description..." : "No description"}
            editLabel="Edit description"
            readOnly={!canEdit}
            fz={14}
            c="dimmed"
            onSave={(description) => saveMetadata(workspaceRef.current.name, description)}
          />
        </div>

        <Group wrap="nowrap">
          <Button
            variant="subtle"
            onClick={() => moveToPage(Path.Dashboard)}
          >
            Exit setup
          </Button>

          <Button
            variant="subtle"
            leftSection={<IconScale size={16} />}
            onClick={() => moveToPage(toAgreementUrl(id))}
          >
            Agreement
          </Button>

          {canEdit && (
            <Button
              variant="subtle"
              leftSection={<IconSparkles size={16} />}
              onClick={() => setOpenedConfigureAiModal(true)}
            >
              Configure AI
            </Button>
          )}

          <Tooltip
            label={canEdit
              ? `Add ${missingRequirements.join(" and ")} to start annotating`
              : `This workspace needs ${missingRequirements.join(" and ")} before you can annotate`}
            disabled={canAnnotate}
            events={{ hover: true, focus: true, touch: true }}
          >
            <Button
              data-disabled={!canAnnotate || undefined}
              aria-disabled={!canAnnotate || undefined}
              onClick={() => {
                if (canAnnotate) {
                  moveToPage(toAnnotateUrl(id))
                }
              }}
              variant="light"
              bg={canAnnotate ? "green" : "gray"}
              c={canAnnotate ? "darkgreen" : "darkgray"}
            >
              Annotate <IconArrowRight size={19} />
            </Button>
          </Tooltip>
        </Group>
      </Group>

      <ConfigureAiModal
        workspace={workspace}
        openedModal={openedConfigureAiModal}
        setOpenedModal={setOpenedConfigureAiModal}
      />
    </>
  )
}

function InlineEditableText({
  value,
  placeholder,
  editLabel,
  readOnly,
  required,
  fz,
  fw,
  c,
  onSave,
}: {
  value: string
  placeholder?: string
  editLabel: string
  readOnly?: boolean
  required?: boolean
  fz: number
  fw?: number
  c?: string
  onSave: (next: string) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!editing) {
      setDraft(value)
    }
  }, [editing, value])

  const startEditing = () => {
    setDraft(value)
    setEditing(true)
  }

  const cancel = () => {
    setDraft(value)
    setEditing(false)
  }

  const save = async () => {
    const trimmed = draft.trim()

    if (required && trimmed === "") {
      return
    }

    if (trimmed === value.trim()) {
      setEditing(false)
      setDraft(value)
      return
    }

    setSaving(true)

    try {
      await onSave(trimmed)
      setEditing(false)
    } catch {
    } finally {
      setSaving(false)
    }
  }

  if (readOnly) {
    return (
      <Text fz={fz} fw={fw} c={value ? c : "dimmed"} lineClamp={2}>
        {value || placeholder}
      </Text>
    )
  }

  if (editing) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        style={{ marginBottom: 4 }}
      >
        <Group gap="xs" wrap="nowrap" align="center">
          <TextInput
            style={{ flex: 1, minWidth: 0 }}
            value={draft}
            placeholder={placeholder}
            autoFocus
            disabled={saving}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                cancel()
              }
            }}
          />

          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={saving}
            onClick={cancel}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            color="green"
            size="sm"
            loading={saving}
            disabled={required && draft.trim() === ""}
            rightSection={<IconCornerDownLeft size={14} />}
          >
            Save
          </Button>
        </Group>
      </form>
    )
  }

  return (
    <Group gap={6} wrap="nowrap" align="center">
      <Text
        fz={fz}
        fw={fw}
        c={value ? c : "dimmed"}
        style={{ cursor: "pointer", minWidth: 0 }}
        lineClamp={2}
        onClick={startEditing}
      >
        {value || placeholder}
      </Text>

      <Tooltip label={editLabel}>
        <ActionIcon
          variant="subtle"
          color="brand"
          size="sm"
          aria-label={editLabel}
          onClick={startEditing}
        >
          <IconPencil size={15} />
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}

export default Header
