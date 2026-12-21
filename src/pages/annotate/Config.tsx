import { ONTOLOGY_CODE_ATTRIBUTE, ONTOLOGY_NAME_ATTRIBUTE, useAnnotateStore } from "storage/state/Annotate"
import { Anchor, Button, Card, Code, Grid, Group, Select, Stack, Text } from "@mantine/core"
import { notifications } from "@mantine/notifications"
import { RawAnnotation, WorkspaceAnnotation, database } from "storage/database/Database"
import { useState, useEffect, useMemo } from "react"
import { SectionProps } from "./Annotate"
import { parseJsonConfig } from "pages/annotate/ParseJsonConfig"
import { OntologyConcept } from "pages/dashboard/OntologyTable"
import notify from "utils/Notifications"
import Title from "components/title/Title"
import EntityConfig from "components/annotate/EntityConfig"
import AttributeConfig, { SelectData } from "components/annotate/AttributeConfig"
import { IconConfetti, IconNumber1, IconNumber2, IconNumber3, IconNumber4 } from "@tabler/icons-react"
import { suggestAttributes, suggestEntity } from "utils/Suggest"
import { annotationFeedbackAction, logAnnotationFeedback, toFeedbackSpan } from "utils/AnnotationFeedback"
import TutorialHint from "components/annotate/TutorialHint"
import PanelScrollArea from "components/annotate/PanelScrollArea"
import { TutorialStep, useTutorialStep, useTutorialStore } from "storage/state/Tutorial"
import { Path } from "utils/Path"
import { deleteAnnotation } from "utils/AnnotationHistory"
import { useAuth } from "providers/AuthProvider"

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
}

function Config({ workspace }: SectionProps) {
  const config = useAnnotateStore((s) => s.config)
  const setConfig = useAnnotateStore((s) => s.setConfig)
  const [entitySectionOpen, setEntitySectionOpen] = useState(true)
  const [attributeSectionOpen, setAttributeSectionOpen] = useState(true)
  const [ontologySectionOpen, setOntologySectionOpen] = useState(true)
  const [availableOntologies, setAvailableOntologies] = useState<SelectData[]>([])
  const [selectedOntologyId, setSelectedOntologyId] = useState<string | null>(null)
  const [selectedOntologyConcepts, setSelectedOntologyConcepts] = useState<OntologyConcept[]>([])
  const activeEntity = useAnnotateStore((s) => s.activeEntity)
  const setActiveEntity = useAnnotateStore((s) => s.setActiveEntity)

  const setPopulatedAttributes = useAnnotateStore((s) => s.setPopulatedAttributes)
  const setActiveOntologyConcept = useAnnotateStore((s) => s.setActiveOntologyConcept)

  const proposedAnnotation = useAnnotateStore((s) => s.proposedAnnotation)
  const setProposedAnnotation = useAnnotateStore((s) => s.setProposedAnnotation)
  const pendingSuggestion = useAnnotateStore((s) => s.pendingSuggestion)
  const setPendingSuggestion = useAnnotateStore((s) => s.setPendingSuggestion)
  const populatedAttributes = useAnnotateStore((s) => s.populatedAttributes)
  const activeOntologyConcept = useAnnotateStore((s) => s.activeOntologyConcept)
  const document = useAnnotateStore((s) => s.document)
  const updateDocumentAnnotations = useAnnotateStore((s) => s.updateDocumentAnnotations)
  const recordAnnotationChange = useAnnotateStore((s) => s.recordAnnotationChange)
  const editingAnnotation = useAnnotateStore((s) => s.editingAnnotation)
  const stopEditingAnnotation = useAnnotateStore((s) => s.stopEditingAnnotation)
  const tutorialStep = useTutorialStep()
  const finishTutorial = useTutorialStore((s) => s.finish)
  const { user } = useAuth()
  const signedIn = user !== null
  const [selectedText, setSelectedText] = useState("")
  const [suggestedEntity, setSuggestedEntity] = useState("")
  const [suggestedAttributes, setSuggestedAttributes] = useState<Record<string, string>>({})

  useEffect(() => {
    database
      .getWorkspaceConfig(workspace.id)
      .then(config => {
        if (!config) {
          setConfig({
            entities: [],
            globalAttributes: [],
          })
          return
        }

        const parsedConfig = parseJsonConfig(config.content)
        setConfig(parsedConfig)
      })
      .catch((e) => notify.error("Failed to load workspace config.", e))
  }, [setConfig, workspace.id])

  useEffect(() => {
    database
      .getWorkspaceOntologies(workspace.id)
      .then((ontologies) => {
        const data = ontologies.map(ontology => ({
          label: ontology.name,
          value: ontology.id,
        }))

        setAvailableOntologies(data)
        setSelectedOntologyId(data[0]?.value ?? null)
      })
      .catch((e) => notify.error("Failed to load available ontologies.", e))
  }, [workspace.id])

  useEffect(() => {
    setSelectedOntologyConcepts([])

    if (selectedOntologyId == null) {
      return
    }

    let cancelled = false

    database
      .getOntologyConcepts(selectedOntologyId)
      .then((concepts) => {
        if (!cancelled) {
          setSelectedOntologyConcepts(concepts)
        }
      })
      .catch((e) => notify.error("Failed to load ontology concepts.", e))

    return () => {
      cancelled = true
    }
  }, [selectedOntologyId])

  const changeOntology = (ontologyId: string | null) => {
    setSelectedOntologyId(ontologyId)
    setActiveOntologyConcept({ name: "", code: "" })
  }

  const conceptOptions = useMemo(() => {
    const options = new Map<string, string>()

    if (activeOntologyConcept.code) {
      options.set(activeOntologyConcept.code, activeOntologyConcept.name)
    }

    for (const concept of selectedOntologyConcepts) {
      if (!options.has(concept.code)) {
        options.set(concept.code, concept.name)
      }
    }

    return [...options].map(([code, name]) => ({ label: `${name} (${code})`, value: code }))
  }, [selectedOntologyConcepts, activeOntologyConcept])

  useEffect(() => {
    if (proposedAnnotation && document) {
      const { start, end } = proposedAnnotation
      setSelectedText(document.content.slice(start, end))
    } else {
      setSelectedText("")
    }

    setSuggestedEntity("")
    setSuggestedAttributes({})

    if (editingAnnotation) {
      return
    }

    setActiveOntologyConcept({ name: "", code: "" })

    if (pendingSuggestion) {
      setActiveEntity(pendingSuggestion.entity)
      setPopulatedAttributes(pendingSuggestion.attributes)
      return
    }

    setActiveEntity("")
    setPopulatedAttributes({})
  }, [proposedAnnotation, pendingSuggestion, editingAnnotation, document, config, setActiveEntity, setPopulatedAttributes, setActiveOntologyConcept])

  useEffect(() => {
    // Suggestions need a signed-in session, which demo visitors don't have
    if (!signedIn || selectedText === "") {
      setSuggestedEntity("")
      return
    }

    const controller = new AbortController()

    suggestEntity(
      workspace.id,
      selectedText,
      config.entities.map(entity => entity.name),
      controller.signal,
    )
      .then((data) => {
        setSuggestedEntity(data.entity || "")
      })
      .catch((error) => {
        if (!isAbortError(error)) {
          setSuggestedEntity("")
        }
      })

    return () => controller.abort()
  }, [config, selectedText, signedIn, workspace.id])

  useEffect(() => {
    if (!signedIn || activeEntity === "" || selectedText === "") {
      setSuggestedAttributes({})
      return
    }

    const entityAttributes = config.entities.find(entity => entity.name === activeEntity)?.attributes ?? []
    const globalAttributes = config.globalAttributes
    const availableAttributes = [...entityAttributes, ...globalAttributes]
    const controller = new AbortController()

    suggestAttributes(
      workspace.id,
      selectedText,
      activeEntity,
      availableAttributes,
      controller.signal,
    )
      .then((data) => {
        const attributes = { ...data }

        Object.keys(attributes).forEach((key) => {
          if (attributes[key] === "") {
            delete attributes[key]
          }
        })

        setSuggestedAttributes(attributes)
      })
      .catch((error) => {
        if (!isAbortError(error)) {
          setSuggestedAttributes({})
        }
      })

    return () => controller.abort()
  }, [activeEntity, selectedText, config, signedIn, workspace.id])

  const buildAttributes = (base: WorkspaceAnnotation["attributes"] = {}) => {
    const preserved = Object.fromEntries(
      Object.entries(base ?? {}).filter(([name, value]) => typeof value !== "string" && !(name in populatedAttributes)),
    )

    const allAttributes: Record<string, unknown> = {
      ...preserved,
      ...populatedAttributes,
    }

    delete allAttributes[ONTOLOGY_NAME_ATTRIBUTE]
    delete allAttributes[ONTOLOGY_CODE_ATTRIBUTE]

    if (activeOntologyConcept.name && activeOntologyConcept.code) {
      allAttributes[ONTOLOGY_NAME_ATTRIBUTE] = activeOntologyConcept.name
      allAttributes[ONTOLOGY_CODE_ATTRIBUTE] = activeOntologyConcept.code
    }

    return allAttributes
  }

  const saveAnnotation = () => {
    if (!editingAnnotation || !proposedAnnotation || !document) {
      return
    }

    if (!activeEntity) {
      notify.error("You need to select an entity.")
      return
    }

    const { start, end } = proposedAnnotation
    const previous = editingAnnotation
    const documentId = document.id

    const rawAnnotation = {
      text: document.content.slice(start, end),
      entity: activeEntity,
      start_index: start,
      end_index: end,
      attributes: buildAttributes(previous.attributes),
    } as RawAnnotation

    database
      .updateWorkspaceAnnotation(previous.id, rawAnnotation)
      .then((annotation) => {
        updateDocumentAnnotations(documentId, (annotations) => annotations.map((item) => item.id === annotation.id ? annotation : item))
        recordAnnotationChange({ type: "update", documentId, annotations: [annotation], previous: [previous] })
      })
      .catch((e) => notify.error("Failed to update annotation.", e))

    stopEditingAnnotation()
  }

  const addAnnotation = () => {
    if (!proposedAnnotation || !document) {
      notify.error("You need to highlight text within the document.")
      return
    }

    if (!activeEntity) {
      notify.error("You need to select an entity.")
      return
    }

    const { start, end } = proposedAnnotation

    const documentId = document.id
    const text = document.content.slice(start, end)

    const rawAnnotation = {
      text,
      entity: activeEntity,
      start_index: start,
      end_index: end,
      attributes: buildAttributes(),
    } as RawAnnotation
    const reviewedSuggestion = pendingSuggestion

    database
      .addWorkspaceAnnotation(workspace.id, documentId, rawAnnotation)
      .then((annotation) => {
        if (tutorialStep !== null) {
          finishTutorial()
          showTutorialCompleted()
        }

        updateDocumentAnnotations(documentId, (annotations) => [...annotations, annotation])
        recordAnnotationChange({ type: "add", documentId, annotations: [annotation] })

        if (reviewedSuggestion) {
          const suggested = toFeedbackSpan(reviewedSuggestion)
          const accepted = toFeedbackSpan(rawAnnotation)

          logAnnotationFeedback(workspace.id, documentId, [{
            action: annotationFeedbackAction(suggested, accepted),
            suggestionId: reviewedSuggestion.id,
            annotationId: annotation.id,
            suggested,
            accepted,
          }])
        }
      })
      .catch((e) => notify.error("Failed to add annotation.", e))

    setSelectedText("")
    setActiveEntity("")
    setSuggestedEntity("")
    setSuggestedAttributes({})
    setPopulatedAttributes({})
    setActiveOntologyConcept({ name: "", code: "" })
    setProposedAnnotation(null)
    setPendingSuggestion(null)
  }

  return (
    <Card shadow="xs" radius={5} p="xl">
      {/* Side by side (md and up), keeps the same overall height as the document
          panel, with the scrollable fields taking whatever space the pinned button
          leaves. Stacked on narrower screens, the panel grows to fit its fields */}
      <Stack h={{ base: "auto", md: "76vh" }} gap="md">
        <PanelScrollArea style={{ flex: 1, minHeight: 0 }}>
          <Grid overflow="clip">
            {editingAnnotation && (
              <Grid.Col span={12}>
                <Text size="sm" c="dimmed">
                  Editing annotation. Highlight new text to change the span, or edit the entity, attributes, or ontology, then save.
                </Text>
              </Grid.Col>
            )}

            {pendingSuggestion && (
              <Grid.Col span={12}>
                <Text size="sm" c="dimmed">
                  Reviewing suggestion. Edit the entity, attributes, or ontology, then add the annotation.
                </Text>
              </Grid.Col>
            )}

            <Grid.Col span={12}>
              <Group justify="space-between">
                <Title
                  text="Select text"
                  description="Highlight the document text you want to annotate."
                  open={true}
                  setOpen={() => { }}
                  number={<IconNumber1 size={15} color="gray" />}
                />
              </Group>
            </Grid.Col>

            <Grid.Col span={12}>
              <Text style={{ padding: 5 }}>
                <Code className="highlight-chip">
                  {selectedText === "" ? "Highlight the text you want to annotate." : selectedText}
                </Code>
              </Text>
            </Grid.Col>

            <Grid.Col span={12} pb={0}>
              <Group justify="space-between">
                <Title
                  text="Select entity"
                  description="The high-level concept you are annotating."
                  open={entitySectionOpen}
                  setOpen={setEntitySectionOpen}
                  number={<IconNumber2 size={15} color="gray" />}
                />
              </Group>
            </Grid.Col>

            <Grid.Col span={12}>
              <Group justify="flex-start" gap={4} mb={10}>
                <Text size="xs">
                  Suggested:
                </Text>

                <Button
                  variant="subtle"
                  size="xs"
                  p={0}
                  onClick={() => {
                    if (suggestedEntity !== "") {
                      setActiveEntity(suggestedEntity)
                    }
                  }}
                >
                  {suggestedEntity === "" ? "NA" : suggestedEntity}
                </Button>
              </Group>

              <TutorialHint
                step={TutorialStep.SelectEntity}
                title="Pick what it is"
                description="Choose the entity that describes the text you highlighted, e.g. “Person”. Attributes below are optional."
              >
                <EntityConfig config={config} />
              </TutorialHint>
            </Grid.Col>

            <Grid.Col span={12} pb={0}>
              <Group justify="space-between">
                <Title
                  text="Add attributes"
                  description="The specific properties of the entity."
                  open={attributeSectionOpen}
                  setOpen={setAttributeSectionOpen}
                  number={<IconNumber3 size={15} color="gray" />}
                />
              </Group>
            </Grid.Col>

            <Grid.Col span={12}>
              <Group justify="flex-start" gap={4} mb={10}>
                <Text size="xs">
                  Suggested:
                </Text>

                {Object.keys(suggestedAttributes).length === 0 && (
                  <Button
                    variant="subtle"
                    size="xs"
                    p={0}
                  >
                    NA
                  </Button>
                )}

                {Object.keys(suggestedAttributes).map((attribute) => (
                  <Button
                    key={attribute}
                    variant="subtle"
                    size="xs"
                    p={0}
                    mr={5}
                    onClick={() => {
                      const copy = { ...populatedAttributes }
                      copy[attribute] = suggestedAttributes[attribute]
                      setPopulatedAttributes(copy)
                    }}
                  >
                    {attribute} ({suggestedAttributes[attribute]})
                  </Button>
                ))}
              </Group>

              <AttributeConfig config={config} />
            </Grid.Col>

            <Grid.Col span={12}>
              <Group justify="space-between">
                <Title
                  text="Ontology"
                  description="The concept you want to map to the entity."
                  open={ontologySectionOpen}
                  setOpen={setOntologySectionOpen}
                  number={<IconNumber4 size={15} color="gray" />}
                />
              </Group>
            </Grid.Col>

            <Grid.Col span={12}>
              <Group mb={20}>
                <Grid style={{ width: "100%" }}>
                  <Grid.Col span={12}>
                    <Select
                      data={availableOntologies}
                      value={selectedOntologyId}
                      placeholder="Ontology"
                      size="sm"
                      searchable
                      onChange={changeOntology}
                    />
                  </Grid.Col>

                  <Grid.Col span={12}>
                    <Select
                      data={conceptOptions}
                      value={activeOntologyConcept.code || null}
                      placeholder="Concept"
                      size="sm"
                      searchable
                      clearable
                      limit={100}
                      onChange={(code) => {
                        const name = code === activeOntologyConcept.code
                          ? activeOntologyConcept.name
                          : selectedOntologyConcepts.find(concept => concept.code === code)?.name

                        setActiveOntologyConcept({
                          code: code ?? "",
                          name: name ?? "",
                        })
                      }}
                    />
                  </Grid.Col>
                </Grid>
              </Group>
            </Grid.Col>
          </Grid>
        </PanelScrollArea>

        {editingAnnotation ? (
          <Stack gap="xs">
            <Button fullWidth onClick={() => saveAnnotation()}>
              Save changes
            </Button>

            <Group grow gap="xs">
              <Button variant="default" onClick={() => stopEditingAnnotation()}>
                Cancel
              </Button>

              <Button
                variant="light"
                color="red"
                onClick={() => {
                  deleteAnnotation(editingAnnotation)
                  stopEditingAnnotation()
                }}
              >
                Delete
              </Button>
            </Group>
          </Stack>
        ) : (
          <TutorialHint
            step={TutorialStep.AddAnnotation}
            title="Save the annotation"
            description="Optionally fill in attributes or an ontology concept, then add the annotation."
          >
            <Button fullWidth onClick={() => addAnnotation()}>
              Add annotation
            </Button>
          </TutorialHint>
        )}
      </Stack>
    </Card>
  )
}

function showTutorialCompleted() {
  notifications.show({
    title: "Tutorial complete",
    message: (
      <>
        That's all it takes to add an annotation. For more complex workflows, read
        the <Anchor href={Path.Docs} target="_blank" size="sm">docs</Anchor>.
      </>
    ),
    color: "green",
    icon: <IconConfetti />,
    autoClose: 8000,
  })
}

export default Config
