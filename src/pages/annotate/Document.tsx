import { useAnnotateStore } from "storage/state/Annotate"
import { ActionIcon, Anchor, Badge, Button, Card, Center, Divider, Grid, Group, Loader, Modal, Pagination, ScrollArea, SegmentedControl, Select, Stack, Textarea, TextInput, Text, Tooltip } from "@mantine/core"
import { IconArrowBackUp, IconArrowForwardUp, IconChevronLeft, IconHelp, IconChevronRight, IconChevronsLeft, IconChevronsRight, IconSearch } from "@tabler/icons-react"
import { database, WorkspaceDocument, WorkspaceDocumentName } from "storage/database/Database"
import { MouseEvent, useEffect, useRef, useState } from "react"
import { SectionProps } from "./Annotate"
import { TextAnnotateBlend } from "react-text-annotate-blend"
import { useDebouncedState } from "@mantine/hooks"
import notify from "utils/Notifications"
import { ApiError } from "utils/Api"
import AnnotationQueryBuilder, { buildAnnotationQuery, newQueryRule, QueryRule } from "components/annotate/AnnotationQueryBuilder"
import { searchWorkspaceDocuments, DocumentSearchResult, MatchedAnnotation } from "utils/Search"
import { getWorkspaceModel } from "utils/WorkspaceModel"
import { redoAnnotationChange, undoAnnotationChange } from "utils/AnnotationHistory"
import { TutorialStep, useTutorialStep, useTutorialStore } from "storage/state/Tutorial"
import TutorialHint from "components/annotate/TutorialHint"
import PanelScrollArea from "components/annotate/PanelScrollArea"
import DocumentNotes from "./DocumentNotes"
import { useAuth } from "providers/AuthProvider"
import "./Document.css"

const NAME_PAGE_SIZE = 50
const SEARCH_PAGE_SIZE = 10
const ANNOTATION_QUERY_EXAMPLE = `{"entity": "Medication", "attributes.Dose": {"$gte": 500}}`

type SearchTarget = "text" | "annotations"

const PROPOSED_ID = "proposed"

export interface InlineAnnotation {
  id?: string
  tag: string
  start: number
  end: number
  color: string
}

function Document({ workspace }: SectionProps) {
  const activeEntity = useAnnotateStore((s) => s.activeEntity)
  const entityColours = useAnnotateStore((s) => s.entityColours)
  const proposedAnnotation = useAnnotateStore((s) => s.proposedAnnotation)
  const setProposedAnnotation = useAnnotateStore((s) => s.setProposedAnnotation)
  const setPendingSuggestion = useAnnotateStore((s) => s.setPendingSuggestion)
  const editingAnnotation = useAnnotateStore((s) => s.editingAnnotation)
  const startEditingAnnotation = useAnnotateStore((s) => s.startEditingAnnotation)
  const stopEditingAnnotation = useAnnotateStore((s) => s.stopEditingAnnotation)
  const hoveredAnnotationId = useAnnotateStore((s) => s.hoveredAnnotationId)
  const setHoveredAnnotationId = useAnnotateStore((s) => s.setHoveredAnnotationId)

  const documentCount = useAnnotateStore((s) => s.documentCount)
  const setDocumentCount = useAnnotateStore((s) => s.setDocumentCount)
  const documentIndex = useAnnotateStore((s) => s.documentIndex)
  const setDocumentIndex = useAnnotateStore((s) => s.setDocumentIndex)
  const document = useAnnotateStore((s) => s.document)
  const setDocument = useAnnotateStore((s) => s.setDocument)
  const annotations = useAnnotateStore((s) => s.annotations)
  const canUndo = useAnnotateStore((s) => s.undoStack.length > 0)
  const canRedo = useAnnotateStore((s) => s.redoStack.length > 0)
  const resetAnnotationHistory = useAnnotateStore((s) => s.resetAnnotationHistory)
  const { user } = useAuth()
  const annotatorId = workspace.blind_annotation ? user?.id : undefined
  const tutorialStep = useTutorialStep()
  const setTutorialActive = useTutorialStore((s) => s.setActive)
  const [openedSearchDocumentModal, setOpenedSearchDocumentModal] = useState(false)
  const [inlineAnnotations, setInlineAnnotations] = useState<InlineAnnotation[]>([])
  const [loadingDocuments, setLoadingDocuments] = useState(true)
  const [loadingDocument, setLoadingDocument] = useState(false)
  const [namePage, setNamePage] = useState<{ start: number, names: WorkspaceDocumentName[] }>({ start: 0, names: [] })
  const textRef = useRef<HTMLDivElement>(null)

  const namePageStart = Math.floor(documentIndex / NAME_PAGE_SIZE) * NAME_PAGE_SIZE

  const moveToFirstDocument = () => setDocumentIndex(0)
  const moveToPreviousDocument = () => setDocumentIndex(documentIndex - 1)
  const moveToNextDocument = () => setDocumentIndex(documentIndex + 1)
  const moveToLastDocument = () => setDocumentIndex(documentCount - 1)

  useEffect(() => {
    let cancelled = false

    setLoadingDocuments(true)
    resetAnnotationHistory()
    setDocumentIndex(0)
    setDocument(null, [])

    database
      .getWorkspaceDocumentCount(workspace.id)
      .then((count) => {
        if (!cancelled) {
          setDocumentCount(count)
        }
      })
      .catch((e) => notify.error("Failed to load documents.", e))
      .finally(() => {
        if (!cancelled) {
          setLoadingDocuments(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [resetAnnotationHistory, setDocument, setDocumentCount, setDocumentIndex, workspace.id])

  useEffect(() => {
    if (loadingDocuments || documentCount === 0) {
      return
    }

    let cancelled = false

    setLoadingDocument(true)
    setDocument(null, [])

    database
      .getWorkspaceDocumentAt(workspace.id, documentIndex)
      .then(async (nextDocument) => {
        const nextAnnotations = nextDocument ? await database.getDocumentAnnotations(nextDocument.id, annotatorId) : []

        if (!cancelled) {
          setDocument(nextDocument, nextAnnotations)
        }
      })
      .catch((e) => {
        if (!cancelled) {
          notify.error("Failed to load document.", e)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDocument(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [annotatorId, documentCount, documentIndex, loadingDocuments, setDocument, workspace.id])

  useEffect(() => {
    if (loadingDocuments || documentCount === 0) {
      return
    }

    let cancelled = false

    database
      .getWorkspaceDocumentNames(workspace.id, namePageStart, namePageStart + NAME_PAGE_SIZE - 1)
      .then((names) => {
        if (!cancelled) {
          setNamePage({ start: namePageStart, names })
        }
      })
      .catch((e) => notify.error("Failed to load document names.", e))

    return () => {
      cancelled = true
    }
  }, [documentCount, loadingDocuments, namePageStart, workspace.id])

  useEffect(() => {
    const inlineAnnotations = annotations
      .filter(annotation => annotation.id !== editingAnnotation?.id)
      .map(annotation => {
        const inlineAnnotation: InlineAnnotation = {
          id: annotation.id,
          tag: "",
          start: annotation.start_index,
          end: annotation.end_index,
          color: entityColours[annotation.entity],
        }

        return inlineAnnotation
      })

    if (proposedAnnotation) {
      inlineAnnotations.push({
        id: PROPOSED_ID,
        tag: "",
        start: proposedAnnotation.start,
        end: proposedAnnotation.end,
        color: "#6F72E9",
      })
    }

    setInlineAnnotations(inlineAnnotations)
  }, [annotations, editingAnnotation, entityColours, proposedAnnotation])

  useEffect(() => {
    if (editingAnnotation && !annotations.some((annotation) => annotation.id === editingAnnotation.id)) {
      stopEditingAnnotation()
    }
  }, [annotations, editingAnnotation, stopEditingAnnotation])

  useEffect(() => {
    stopEditingAnnotation()
    setPendingSuggestion(null)
    setHoveredAnnotationId(null)
  }, [documentIndex, stopEditingAnnotation, setPendingSuggestion, setHoveredAnnotationId])

  useEffect(() => {
    if (hoveredAnnotationId && !annotations.some((annotation) => annotation.id === hoveredAnnotationId)) {
      setHoveredAnnotationId(null)
    }
  }, [annotations, hoveredAnnotationId, setHoveredAnnotationId])

  useEffect(() => () => setHoveredAnnotationId(null), [setHoveredAnnotationId])

  useEffect(() => {
    const hoveredId = hoveredAnnotationId === editingAnnotation?.id ? PROPOSED_ID : hoveredAnnotationId
    const hovered = hoveredId ? inlineAnnotations.find((annotation) => annotation.id === hoveredId) : undefined
    const marks = textRef.current?.querySelectorAll("mark") ?? []

    marks.forEach((mark) => {
      const emphasised = hovered !== undefined
        && Number(mark.dataset.start) >= hovered.start
        && Number(mark.dataset.end) <= hovered.end

      mark.toggleAttribute("data-emphasised", emphasised)
    })
  }, [document, editingAnnotation, hoveredAnnotationId, inlineAnnotations, loadingDocument])

  const handleTextMouseOver = (event: MouseEvent<HTMLDivElement>) => {
    const mark = (event.target as HTMLElement).closest("mark")
    const position = mark ? Number(mark.dataset.start) : NaN

    const [innermost] = inlineAnnotations
      .filter((annotation) => annotation.start <= position && position < annotation.end)
      .sort((a, b) => (a.end - a.start) - (b.end - b.start))

    const id = innermost?.id === PROPOSED_ID ? editingAnnotation?.id : innermost?.id

    setHoveredAnnotationId(id ?? null)
  }

  const handleAnnotationsChange = (updated: InlineAnnotation[]) => {
    if (updated.length > inlineAnnotations.length) {
      const added = updated.find((annotation) => annotation.id === undefined) ?? updated[updated.length - 1]

      setPendingSuggestion(null)
      setProposedAnnotation(added)
      return
    }

    const remainingIds = new Set(updated.map((annotation) => annotation.id))
    const clicked = inlineAnnotations.find((annotation) => (
      annotation.id !== undefined && annotation.id !== PROPOSED_ID && !remainingIds.has(annotation.id)
    ))
    const annotation = clicked && annotations.find((item) => item.id === clicked.id)

    if (annotation) {
      startEditingAnnotation(annotation)
    }
  }

  return (
    <>
      <Card
        shadow="xs"
        radius={5}
        p="xl"
        className={tutorialStep === TutorialStep.SelectText ? "tutorial-pulse" : undefined}
      >
        <Stack h="76vh" gap="md">
          <PanelScrollArea style={{ flex: 1, minHeight: 0 }}>
            {loadingDocuments && (
              <Center h="76vh">
                <Loader size="sm" />
              </Center>
            )}

            {!loadingDocuments && documentCount === 0 && (
              <Center h="76vh">
                <Text c="dimmed" size="sm">
                  This workspace has no documents.
                </Text>
              </Center>
            )}

            {!loadingDocuments && documentCount > 0 && (
              <Grid overflow="clip">
                <Grid.Col span={12}>
                  <Group justify="space-between" gap="xs">
                    <Group gap={0} wrap="nowrap" style={{ flex: "1 1 240px", minWidth: 0 }}>
                      <ActionIcon
                        className="document-nav-arrow"
                        size="lg"
                        color="brand"
                        variant="transparent"
                        onClick={moveToFirstDocument}
                        disabled={documentIndex <= 0}
                      >
                        <IconChevronsLeft size={16} />
                      </ActionIcon>

                      <ActionIcon
                        className="document-nav-arrow"
                        size="lg"
                        color="brand"
                        variant="transparent"
                        onClick={moveToPreviousDocument}
                        disabled={documentIndex <= 0}
                      >
                        <IconChevronLeft size={16} />
                      </ActionIcon>

                      <Select
                        size="md"
                        style={{ flex: 1, minWidth: 0, maxWidth: 260 }}
                        data={namePage.names.map((name, offset) => ({
                          value: String(namePage.start + offset),
                          label: name.name,
                        }))}
                        value={String(documentIndex)}
                        allowDeselect={false}
                        onChange={(value) => {
                          if (value !== null) {
                            setDocumentIndex(Number(value))
                          }
                        }}
                      />

                      <Text size="sm" c="dimmed" ml={10} mr={4} style={{ whiteSpace: "nowrap" }}>
                        {documentIndex + 1} / {documentCount}
                      </Text>

                      <ActionIcon
                        className="document-nav-arrow"
                        size="lg"
                        color="brand"
                        variant="transparent"
                        onClick={moveToNextDocument}
                        disabled={documentIndex >= documentCount - 1}
                      >
                        <IconChevronRight size={16} />
                      </ActionIcon>

                      <ActionIcon
                        className="document-nav-arrow"
                        size="lg"
                        color="brand"
                        variant="transparent"
                        onClick={moveToLastDocument}
                        disabled={documentIndex >= documentCount - 1}
                      >
                        <IconChevronsRight size={16} />
                      </ActionIcon>
                    </Group>

                    <Group gap={0} wrap="nowrap">
                      <Button
                        variant="subtle"
                        color="brand"
                        leftSection={<IconSearch size={16} />}
                        onClick={() => setOpenedSearchDocumentModal(true)}
                      >
                        Search documents
                      </Button>

                      <Tooltip label="Undo (Ctrl/⌘+Z)">
                        <ActionIcon
                          size="lg"
                          color="brand"
                          variant="transparent"
                          onClick={() => undoAnnotationChange()}
                          disabled={!canUndo}
                          aria-label="Undo"
                        >
                          <IconArrowBackUp size={16} />
                        </ActionIcon>
                      </Tooltip>

                      <Tooltip label="Redo (Ctrl/⌘+Shift+Z)">
                        <ActionIcon
                          size="lg"
                          color="brand"
                          variant="transparent"
                          onClick={() => redoAnnotationChange()}
                          disabled={!canRedo}
                          aria-label="Redo"
                        >
                          <IconArrowForwardUp size={16} />
                        </ActionIcon>
                      </Tooltip>

                      <Tooltip label="Show tutorial">
                        <ActionIcon
                          size="lg"
                          color="brand"
                          variant="transparent"
                          onClick={() => setTutorialActive(true)}
                          disabled={tutorialStep !== null}
                          aria-label="Show tutorial"
                        >
                          <IconHelp size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Group>
                </Grid.Col>

                <Grid.Col span={12}>
                  <Divider />
                </Grid.Col>

                <Grid.Col span={12}>
                  {loadingDocument && (
                    <Center h="60vh">
                      <Loader size="sm" />
                    </Center>
                  )}

                  {!loadingDocument && !document && (
                    <Center h="60vh">
                      <Text c="dimmed" size="sm">
                        This document could not be found.
                      </Text>
                    </Center>
                  )}

                  {!loadingDocument && document && (
                    <TutorialHint
                      step={TutorialStep.SelectText}
                      title="Highlight some text"
                      description="Click and drag over a span of text in this document, such as a name or a medication."
                      position="left-start"
                    >
                      <div
                        ref={textRef}
                        onMouseOver={handleTextMouseOver}
                        onMouseLeave={() => setHoveredAnnotationId(null)}
                      >
                        <TextAnnotateBlend
                          content={document.content}
                          value={inlineAnnotations}
                          onChange={handleAnnotationsChange}
                          getSpan={(span) => ({
                            tag: activeEntity,
                            color: entityColours[activeEntity],
                            start: span.start,
                            end: span.end,
                          })}
                          style={{
                            fontSize: "1.1rem",
                            whiteSpace: "pre-line",
                            overflowWrap: "anywhere",
                          }}
                        />
                      </div>
                    </TutorialHint>
                  )}
                </Grid.Col>
              </Grid>
            )}
          </PanelScrollArea>

          {!loadingDocuments && documentCount > 0 && (
            <DocumentNotes workspaceId={workspace.id} documentId={document?.id ?? null} />
          )}
        </Stack>
      </Card>

      <SearchDocumentModal
        workspaceId={workspace.id}
        documentCount={documentCount}
        openedModal={openedSearchDocumentModal}
        setOpenedModal={setOpenedSearchDocumentModal}
      />
    </>
  )
}

interface Props {
  workspaceId: string
  documentCount: number
  openedModal: boolean
  setOpenedModal: (openedModal: boolean) => void
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
    || error instanceof Error && error.name === "AbortError"
}

function SearchDocumentModal({ workspaceId, documentCount, openedModal, setOpenedModal }: Props) {
  const setDocumentIndex = useAnnotateStore((s) => s.setDocumentIndex)
  const config = useAnnotateStore((s) => s.config)
  const { user } = useAuth()
  const signedIn = user !== null

  const [searchTarget, setSearchTarget] = useState<SearchTarget>("text")
  const [inputValue, setInputValue] = useState("")
  const [rules, setRules] = useState<QueryRule[]>(() => [newQueryRule()])
  const [editingJson, setEditingJson] = useState(false)
  const [searchTerm, setSearchTerm] = useDebouncedState("", 500)
  const [queryError, setQueryError] = useState<string | null>(null)
  const [modelConfigured, setModelConfigured] = useState(false)
  const [modelFailed, setModelFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<DocumentSearchResult[] | null>(null)
  const [page, setPage] = useState(1)
  const [pageDocuments, setPageDocuments] = useState<WorkspaceDocument[]>([])
  const [loadingPage, setLoadingPage] = useState(false)

  useEffect(() => {
    if (!openedModal) {
      setPage(1)
      setInputValue("")
      setRules([newQueryRule()])
      setEditingJson(false)
      setSearchTerm("")
      setResults(null)
      setQueryError(null)
      setLoading(false)
      return
    }

    // The model endpoint needs a signed-in session, which demo visitors don't have
    if (!signedIn) {
      setModelConfigured(false)
      return
    }

    getWorkspaceModel(workspaceId)
      .then((model) => setModelConfigured(model.configured))
      .catch(() => setModelConfigured(false))
  }, [openedModal, setSearchTerm, signedIn, workspaceId])

  useEffect(() => {
    if (!openedModal) {
      return
    }

    setQueryError(null)
    setModelFailed(false)

    if (searchTerm.trim() === "") {
      setLoading(false)
      setResults(null)
      return
    }

    const structured = searchTarget === "annotations"

    if (structured && !isJson(searchTerm)) {
      setLoading(false)
      setResults(null)
      setQueryError("Query must be valid JSON")
      return
    }

    const controller = new AbortController()
    setLoading(true)

    searchWorkspaceDocuments(workspaceId, searchTerm, {
      mode: structured ? "structured" : "conceptual",
      signal: controller.signal,
    })
      .then((response) => {
        if (!structured) {
          setModelConfigured(response.modelConfigured)
          setModelFailed(response.modelFailed === true)
        }

        setResults(response.results)
      })
      .catch((error) => {
        if (isAbortError(error)) {
          return
        }

        if (structured && error instanceof ApiError && error.status === 400) {
          setResults(null)
          setQueryError(error.message)
          return
        }

        setResults([])
        notify.error("Failed to search documents.", error instanceof Error ? error : undefined)
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [openedModal, searchTarget, searchTerm, workspaceId])

  useEffect(() => {
    if (!openedModal || documentCount === 0) {
      setPageDocuments([])
      return
    }

    let cancelled = false
    const from = (page - 1) * SEARCH_PAGE_SIZE

    setLoadingPage(true)

    database
      .getWorkspaceDocumentPage(workspaceId, from, from + SEARCH_PAGE_SIZE - 1)
      .then((documents) => {
        if (!cancelled) {
          setPageDocuments(documents)
        }
      })
      .catch((e) => notify.error("Failed to load documents.", e))
      .finally(() => {
        if (!cancelled) {
          setLoadingPage(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [documentCount, openedModal, page, workspaceId])

  const openDocument = (documentId: string) => {
    database
      .getWorkspaceDocumentIndex(workspaceId, documentId)
      .then((index) => {
        if (index < 0) {
          notify.error("This document could not be found.")
          return
        }

        setDocumentIndex(index)
        setOpenedModal(false)
      })
      .catch((e) => notify.error("Failed to open document.", e))
  }

  const pageCount = Math.ceil(documentCount / SEARCH_PAGE_SIZE)

  return (
    <Modal
      size="xl"
      opened={openedModal}
      onClose={() => setOpenedModal(false)}
      title={
        <Group justify="flex-start" gap={5}>
          <IconSearch size={16} />

          <Text>
            Search documents
          </Text>
        </Group>
      }
      centered
    >
      <SegmentedControl
        mb={12}
        color="brand"
        value={searchTarget}
        onChange={(value) => {
          setSearchTarget(value as SearchTarget)
          setInputValue("")
          setRules([newQueryRule()])
          setEditingJson(false)
          setSearchTerm("")
          setResults(null)
          setQueryError(null)
        }}
        data={[
          { label: "Search text", value: "text" },
          { label: "Filter by annotations", value: "annotations" },
        ]}
      />

      {searchTarget === "text" ? (
        <TextInput
          placeholder="female patients on metformin"
          size="md"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.currentTarget.value)
            setSearchTerm(e.currentTarget.value)
          }}
        />
      ) : !editingJson ? (
        <>
          <AnnotationQueryBuilder
            config={config}
            rules={rules}
            onChange={(next) => {
              setRules(next)
              setSearchTerm(buildAnnotationQuery(next) ?? "")
            }}
          />

          {queryError && (
            <Text size="sm" c="red" mt={8}>
              {queryError}
            </Text>
          )}
        </>
      ) : (
        <Textarea
          placeholder={ANNOTATION_QUERY_EXAMPLE}
          size="md"
          autosize
          minRows={2}
          maxRows={8}
          styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
          value={inputValue}
          error={queryError}
          onChange={(e) => {
            setInputValue(e.currentTarget.value)
            setSearchTerm(e.currentTarget.value)
          }}
        />
      )}

      {searchTarget === "text" && modelConfigured && modelFailed && (
        <Text size="sm" c="dimmed" mt={8}>
          Conceptual search failed, so these are keyword results. Check the API key in AI settings on the workspace setup page.
        </Text>
      )}

      {searchTarget === "text" && !modelConfigured && (
        <Text size="sm" c="dimmed" mt={8}>
          {signedIn
            ? "Keyword search. Configure AI in workspace settings for conceptual search."
            : "Keyword search. Sign in to use conceptual search in your own workspaces."}
        </Text>
      )}

      {searchTarget === "annotations" && (
        <Group justify="flex-end" mt={8}>
          <Anchor
            size="sm"
            component="button"
            type="button"
            onClick={() => {
              if (editingJson) {
                setRules([newQueryRule()])
                setInputValue("")
                setSearchTerm("")
              } else {
                const query = buildAnnotationQuery(rules)
                const json = query ? JSON.stringify(JSON.parse(query), null, 2) : ""
                setInputValue(json)
                setSearchTerm(json)
              }

              setEditingJson(!editingJson)
            }}
          >
            {editingJson ? "Back to query builder" : "Edit as JSON"}
          </Anchor>
        </Group>
      )}

      <Divider mt={20} mb={20} />

      <ScrollArea scrollbarSize={0} style={{ height: 400 }}>
        <Grid>
          <SearchDocumentResults
            documents={pageDocuments}
            loadingMessage={loading ? "Searching documents…" : results === null && loadingPage ? "Loading documents…" : null}
            results={results}
            onOpen={openDocument}
          />
        </Grid>
      </ScrollArea>

      {results === null && pageCount > 1 && (
        <Group justify="center" mt={20}>
          <Pagination size="sm" color="brand" total={pageCount} value={page} onChange={setPage} />
        </Group>
      )}
    </Modal>
  )
}

function SearchDocumentResults({
  documents,
  loadingMessage,
  results,
  onOpen,
}: {
  documents: WorkspaceDocument[]
  loadingMessage: string | null
  results: DocumentSearchResult[] | null
  onOpen: (documentId: string) => void
}) {
  if (loadingMessage) {
    return (
      <Grid.Col span={12}>
        <Group justify="center" pt={40} pb={40}>
          <Loader size="sm" color="brand" />
          <Text c="dimmed">
            {loadingMessage}
          </Text>
        </Group>
      </Grid.Col>
    )
  }

  if (results !== null) {
    if (results.length === 0) {
      return (
        <Grid.Col span={12}>
          <Text c="dimmed">
            No matching documents found
          </Text>
        </Grid.Col>
      )
    }

    return (
      <>
        {results.map((result) => (
          <Grid.Col span={12} key={result.id} onClick={() => onOpen(result.id)}>
            <Card shadow="xs" radius={5} p="xl" style={{ cursor: "pointer" }}>
              {result.name}

              <Divider mt={10} mb={10} />

              <Text
                dangerouslySetInnerHTML={{ __html: result.snippet }}
                c="dimmed"
              />

              {result.reason && (
                <Text size="sm" mt={10}>
                  {result.reason}
                </Text>
              )}

              {result.annotations && result.annotations.length > 0 && (
                <MatchedAnnotations annotations={result.annotations} matchCount={result.matchCount ?? result.annotations.length} />
              )}
            </Card>
          </Grid.Col>
        ))}
      </>
    )
  }

  if (documents.length === 0) {
    return (
      <Grid.Col span={12}>
        <Text c="dimmed">
          No matching documents found
        </Text>
      </Grid.Col>
    )
  }

  return (
    <>
      {documents.map((document) => (
        <Grid.Col span={12} key={document.id} onClick={() => onOpen(document.id)}>
          <Card shadow="xs" radius={5} p="xl" style={{ cursor: "pointer" }}>
            {document.name}

            <Divider mt={10} mb={10} />

            <Text c="dimmed">
              {document.content.slice(0, 250)}
            </Text>
          </Card>
        </Grid.Col>
      ))}
    </>
  )
}

function MatchedAnnotations({ annotations, matchCount }: { annotations: MatchedAnnotation[], matchCount: number }) {
  return (
    <>
      <Text size="sm" mt={10}>
        {matchCount === 1 ? "1 matching annotation" : `${matchCount} matching annotations`}
      </Text>

      <Group gap={6} mt={6}>
        {annotations.map((annotation) => (
          <Tooltip
            key={annotation.id}
            label={formatAttributes(annotation.attributes) || "No attributes"}
            multiline
            maw={320}
          >
            <Badge variant="light" color="brand" tt="none">
              {annotation.entity}: {annotation.text.length > 40 ? `${annotation.text.slice(0, 40)}…` : annotation.text}
            </Badge>
          </Tooltip>
        ))}

        {matchCount > annotations.length && (
          <Text size="sm" c="dimmed">
            +{matchCount - annotations.length} more
          </Text>
        )}
      </Group>
    </>
  )
}

function formatAttributes(attributes: Record<string, unknown>): string {
  return Object.entries(attributes)
    .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
    .join(" · ")
}

function isJson(value: string): boolean {
  try {
    JSON.parse(value)
    return true
  } catch {
    return false
  }
}

export default Document
