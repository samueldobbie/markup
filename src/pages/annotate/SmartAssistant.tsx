import { ActionIcon, Badge, Button, Card, Center, Collapse, ColorSwatch, Divider, Grid, Group, Loader, Menu, Text, Tooltip } from "@mantine/core"
import { IconCheck, IconChevronDown, IconPencil, IconRefresh, IconX } from "@tabler/icons-react"
import { useEffect, useMemo, useState } from "react"
import { Workspace, WorkspaceAnnotation, database } from "storage/database/Database"
import { useAnnotateStore } from "storage/state/Annotate"
import { useAnnotationSectionsStore } from "storage/state/AnnotationSections"
import EntitySection from "components/annotate/EntitySection"
import { ApiError } from "utils/Api"
import { DEMO_IDS } from "utils/Demo"
import notify from "utils/Notifications"
import { logAnnotationFeedback, toFeedbackSpan } from "utils/AnnotationFeedback"
import { DocumentAnnotationSuggestion, suggestDocumentAnnotations } from "utils/Suggest"

interface Props {
  workspace: Workspace
  guideline: string
  guidelineReady: boolean
  setSuggestionCount: (count: number) => void
}

const NO_COLLAPSED_ENTITIES: string[] = []

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
}

function spansOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && startB < endA
}

function overlapsExisting(
  suggestion: DocumentAnnotationSuggestion,
  existing: WorkspaceAnnotation[],
): boolean {
  return existing.some((annotation) => (
    spansOverlap(
      suggestion.start_index,
      suggestion.end_index,
      annotation.start_index,
      annotation.end_index,
    )
  ))
}

function SmartAssistant({ workspace, guideline, guidelineReady, setSuggestionCount }: Props) {
  const config = useAnnotateStore((s) => s.config)
  const entityColours = useAnnotateStore((s) => s.entityColours)
  const document = useAnnotateStore((s) => s.document)
  const annotations = useAnnotateStore((s) => s.annotations)
  const updateDocumentAnnotations = useAnnotateStore((s) => s.updateDocumentAnnotations)
  const recordAnnotationChange = useAnnotateStore((s) => s.recordAnnotationChange)
  const pendingSuggestion = useAnnotateStore((s) => s.pendingSuggestion)
  const setPendingSuggestion = useAnnotateStore((s) => s.setPendingSuggestion)
  const setProposedAnnotation = useAnnotateStore((s) => s.setProposedAnnotation)

  const [suggestions, setSuggestions] = useState<DocumentAnnotationSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [refreshToken, setRefreshToken] = useState(0)
  const [openSuggestions, setOpenSuggestions] = useState<Record<string, boolean>>({})
  const collapsedEntities = useAnnotationSectionsStore((s) => s.collapsedSuggestionEntities[workspace.id] ?? NO_COLLAPSED_ENTITIES)
  const toggleEntity = useAnnotationSectionsStore((s) => s.toggleSuggestionEntity)

  const isDemoWorkspace = DEMO_IDS.includes(workspace.id)

  const suggestionsByEntity = useMemo(() => {
    const groups = new Map<string, DocumentAnnotationSuggestion[]>()

    for (const suggestion of suggestions) {
      const group = groups.get(suggestion.entity)

      if (group) {
        group.push(suggestion)
      } else {
        groups.set(suggestion.entity, [suggestion])
      }
    }

    const order = new Map(config.entities.map((entity, index) => [entity.name, index]))
    const position = (entity: string) => order.get(entity) ?? order.size

    return [...groups.entries()]
      .map(([entity, items]) => ({ entity, items }))
      .sort((a, b) => position(a.entity) - position(b.entity))
  }, [config.entities, suggestions])

  const suggestionsByCount = useMemo(() => (
    [...suggestionsByEntity].sort((a, b) => (
      b.items.length - a.items.length || a.entity.localeCompare(b.entity)
    ))
  ), [suggestionsByEntity])

  useEffect(() => {
    setSuggestionCount(suggestions.length)
  }, [setSuggestionCount, suggestions.length])

  useEffect(() => {
    setSuggestions((current) => {
      const remaining = current.filter((suggestion) => (
        !overlapsExisting(suggestion, annotations)
      ))

      return remaining.length === current.length ? current : remaining
    })
  }, [annotations])

  useEffect(() => {
    if (isDemoWorkspace) {
      setSuggestions([])
      setError("AI-powered annotations are not available in demo workspaces.")
      setLoading(false)
      return
    }

    if (!guidelineReady) {
      setLoading(true)
      setError("")
      return
    }

    if (!document || config.entities.length === 0) {
      setSuggestions([])
      setError("")
      setLoading(false)
      return
    }

    const controller = new AbortController()
    const currentAnnotations = useAnnotateStore.getState().annotations

    setLoading(true)
    setError("")
    setSuggestions([])
    setOpenSuggestions({})

    suggestDocumentAnnotations(
      workspace.id,
      {
        document: document.content,
        annotations: currentAnnotations.map((annotation) => ({
          entity: annotation.entity,
          text: annotation.text,
          start_index: annotation.start_index,
          end_index: annotation.end_index,
        })),
        config,
        guidelines: guideline || undefined,
      },
      controller.signal,
    )
      .then((data) => {
        const remaining = data.suggestions.filter((suggestion) => (
          !overlapsExisting(suggestion, currentAnnotations)
        ))

        setSuggestions(remaining)
      })
      .catch((caught) => {
        if (isAbortError(caught)) {
          return
        }

        setSuggestions([])

        if (caught instanceof ApiError && caught.status === 409) {
          setError("Configure AI on the workspace setup page to get suggestions.")
          return
        }

        setError(caught instanceof Error ? caught.message : "Failed to load suggestions.")
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [config, document, guideline, guidelineReady, isDemoWorkspace, refreshToken, workspace.id])

  const toggleSuggestion = (suggestionId: string) => {
    setOpenSuggestions((current) => ({
      ...current,
      [suggestionId]: !current[suggestionId],
    }))
  }

  const reviewSuggestion = (suggestion: DocumentAnnotationSuggestion) => {
    setPendingSuggestion(suggestion)
    setProposedAnnotation({
      tag: suggestion.entity,
      start: suggestion.start_index,
      end: suggestion.end_index,
      color: entityColours[suggestion.entity] || "#6F72E9",
    })
  }

  const dismissSuggestion = (suggestionId: string) => {
    const dismissed = suggestions.find((item) => item.id === suggestionId)

    if (pendingSuggestion?.id === suggestionId) {
      setPendingSuggestion(null)
      setProposedAnnotation(null)
    }

    setSuggestions((current) => current.filter((item) => item.id !== suggestionId))

    if (dismissed && document) {
      logAnnotationFeedback(workspace.id, document.id, [{
        action: "reject",
        suggestionId: dismissed.id,
        suggested: toFeedbackSpan(dismissed),
        accepted: null,
      }])
    }
  }

  const acceptSuggestions = async (accepted: DocumentAnnotationSuggestion[]) => {
    if (!document || accepted.length === 0) {
      return
    }

    try {
      const saved = await Promise.all(accepted.map((suggestion) => (
        database.addWorkspaceAnnotation(workspace.id, document.id, {
          text: suggestion.text,
          entity: suggestion.entity,
          start_index: suggestion.start_index,
          end_index: suggestion.end_index,
          attributes: suggestion.attributes,
        })
      )))

      const acceptedIds = new Set(accepted.map((suggestion) => suggestion.id))

      updateDocumentAnnotations(document.id, (annotations) => [...annotations, ...saved])
      recordAnnotationChange({ type: "add", documentId: document.id, annotations: saved })

      if (pendingSuggestion && acceptedIds.has(pendingSuggestion.id)) {
        setPendingSuggestion(null)
        setProposedAnnotation(null)
      }

      setSuggestions((current) => current.filter((item) => !acceptedIds.has(item.id)))

      logAnnotationFeedback(workspace.id, document.id, accepted.map((suggestion, index) => ({
        action: "accept",
        suggestionId: suggestion.id,
        annotationId: saved[index].id,
        suggested: toFeedbackSpan(suggestion),
        accepted: toFeedbackSpan(suggestion),
      })))
    } catch (caught) {
      notify.error("Failed to add annotations.", caught instanceof Error ? caught : undefined)
    }
  }

  return (
    <Grid>
      <Grid.Col span={12}>
        <Group justify="space-between" wrap="nowrap">
          <Button
            variant="subtle"
            size="xs"
            leftSection={<IconRefresh size={14} />}
            onClick={() => {
              if (pendingSuggestion) {
                setPendingSuggestion(null)
                setProposedAnnotation(null)
              }

              setRefreshToken((value) => value + 1)
            }}
            disabled={loading || isDemoWorkspace}
          >
            Refresh
          </Button>

          <Menu position="bottom-end" width={220} withinPortal>
            <Menu.Target>
              <Button
                variant="subtle"
                size="xs"
                leftSection={<IconCheck size={14} />}
                rightSection={<IconChevronDown size={14} />}
                disabled={loading || suggestions.length === 0}
              >
                Accept
              </Button>
            </Menu.Target>

            <Menu.Dropdown>
              <Menu.Item
                leftSection={<IconCheck size={14} />}
                rightSection={<Badge size="sm" variant="light" color="gray">{suggestions.length}</Badge>}
                onClick={() => acceptSuggestions(suggestions)}
              >
                All suggestions
              </Menu.Item>

              <Menu.Divider />

              <Menu.Label>By entity</Menu.Label>

              {suggestionsByCount.map(({ entity, items }) => (
                <Menu.Item
                  key={entity}
                  leftSection={<ColorSwatch size={12} color={entityColours[entity] || "#e9ecef"} />}
                  rightSection={<Badge size="sm" variant="light" color="gray">{items.length}</Badge>}
                  onClick={() => acceptSuggestions(items)}
                >
                  <Text size="sm" truncate>
                    {entity}
                  </Text>
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Grid.Col>

      {loading && (
        <Grid.Col span={12}>
          <Center py="md">
            <Loader size="sm" />
          </Center>
        </Grid.Col>
      )}

      {!loading && error && (
        <Grid.Col span={12}>
          <Text c="dimmed" size="sm">
            {error}
          </Text>
        </Grid.Col>
      )}

      {!loading && !error && suggestions.length === 0 && (
        <Grid.Col span={12}>
          <Text c="dimmed" size="sm">
            No suggestions for this document.
          </Text>
        </Grid.Col>
      )}

      {!loading && suggestions.length > 0 && (
        <Grid.Col span={12}>
          {suggestionsByEntity.map(({ entity, items }, index) => (
            <EntitySection
              key={entity}
              id={`suggestion-section-${index}`}
              entity={entity}
              count={items.length}
              expanded={!collapsedEntities.includes(entity) || pendingSuggestion?.entity === entity}
              onToggle={() => toggleEntity(workspace.id, entity)}
            >
              {items.map((suggestion) => {
                const selected = pendingSuggestion?.id === suggestion.id
                const attributes = Object.keys(suggestion.attributes)
                const expanded = selected || openSuggestions[suggestion.id] === true

                return (
                  <Grid.Col span={12} key={suggestion.id}>
                    <Card
                      radius={2}
                      p="sm"
                      style={{
                        backgroundColor: entityColours[suggestion.entity] || "#e9ecef",
                        color: "#333333",
                        cursor: attributes.length > 0 ? "pointer" : "default",
                        outline: selected ? "2px solid #1a1b1e" : undefined,
                        outlineOffset: selected ? 2 : undefined,
                      }}
                      onClick={() => toggleSuggestion(suggestion.id)}
                    >
                      <Group justify="space-between" align="flex-start" wrap="nowrap" style={{ userSelect: "none" }}>
                        <div>
                          <Text>
                            {suggestion.text}
                          </Text>

                          <Text c="dimmed" fz={12}>
                            {attributes.length} attributes
                          </Text>
                        </div>

                        <Tooltip label="Dismiss" withArrow>
                          <ActionIcon
                            color="dark"
                            c="#333333"
                            size="sm"
                            aria-label="Dismiss suggestion"
                            onClick={(event) => {
                              event.stopPropagation()
                              dismissSuggestion(suggestion.id)
                            }}
                          >
                            <IconX size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>

                      <Collapse in={expanded && attributes.length > 0} mt={10}>
                        {attributes.map((attribute) => (
                          <Text fz={12} component="div" key={attribute}>
                            {attribute}
                            <Text c="dimmed">
                              {suggestion.attributes[attribute]}
                            </Text>
                          </Text>
                        ))}
                      </Collapse>

                      <Divider my={8} color="rgba(51, 51, 51, 0.15)" />

                      <Group grow gap={4} wrap="nowrap">
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="dark"
                          c="#333333"
                          leftSection={<IconPencil size={13} />}
                          onClick={(event) => {
                            event.stopPropagation()
                            reviewSuggestion(suggestion)
                          }}
                        >
                          Edit
                        </Button>

                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="dark"
                          c="#333333"
                          fw={600}
                          leftSection={<IconCheck size={13} />}
                          onClick={(event) => {
                            event.stopPropagation()
                            acceptSuggestions([suggestion])
                          }}
                        >
                          Accept
                        </Button>
                      </Group>
                    </Card>
                  </Grid.Col>
                )
              })}
            </EntitySection>
          ))}
        </Grid.Col>
      )}
    </Grid>
  )
}

export default SmartAssistant
