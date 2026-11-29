import { useAnnotateStore } from "storage/state/Annotate"
import { useAnnotationSectionsStore } from "storage/state/AnnotationSections"
import { Box, Button, Card, Center, Collapse, Divider, Grid, Group, Menu, Modal, ScrollArea, SegmentedControl, Text, UnstyledButton } from "@mantine/core"
import { IconChevronDown, IconDownload, IconPencil, IconView360, IconX } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { database, WorkspaceAnnotation } from "storage/database"
import { SectionProps } from "./Annotate"
import { exportAnnotationFeedback } from "./ExportAnnotationFeedback"
import { exportJsonAnnotations } from "./ExportJsonAnnotations"
import { exportStandoffAnnotations } from "./ExportStandoffAnnotations"
import notify from "utils/Notifications"
import { DEMO_IDS } from "utils/Demo"
import SmartAssistant from "./SmartAssistant"
import { deleteAnnotation } from "utils/AnnotationHistory"

const NO_COLLAPSED_ENTITIES: string[] = []

type Entity = string
type AnnotationGroup = Record<Entity, WorkspaceAnnotation[]>

function Output({ workspace }: SectionProps) {
  const entityColours = useAnnotateStore((s) => s.entityColours)

  const [guideline, setGuideline] = useState("")
  const [guidelineReady, setGuidelineReady] = useState(false)
  const annotations = useAnnotateStore((s) => s.annotations)
  const editingAnnotation = useAnnotateStore((s) => s.editingAnnotation)
  const startEditingAnnotation = useAnnotateStore((s) => s.startEditingAnnotation)
  const [groupedAnnotations, setGroupedAnnotations] = useState<AnnotationGroup>({})
  const collapsedEntities = useAnnotationSectionsStore((s) => s.collapsedEntities[workspace.id] ?? NO_COLLAPSED_ENTITIES)
  const toggleEntity = useAnnotationSectionsStore((s) => s.toggleEntity)
  const [openAnnotations, setOpenAnnotations] = useState<Record<string, boolean>>({})
  const [suggestionCount, setSuggestionCount] = useState(0)
  const [segment, setSegment] = useState<"annotations" | "suggestions">("annotations")
  const [openedViewGuidelineModal, setOpenedViewGuidelineModal] = useState(false)

  const exportAnnotations = (format: "json" | "standoff", byAnnotator = false) => {
    Promise.all([
      database.getWorkspaceExport(workspace.id),
      byAnnotator ? database.getWorkspaceAnnotators(workspace.id) : Promise.resolve(undefined),
    ])
      .then(([{ documents, annotations }, annotators]) => (
        format === "json"
          ? exportJsonAnnotations(documents, annotations, annotators)
          : exportStandoffAnnotations(documents, annotations, annotators)
      ))
      .catch((e) => notify.error("Failed to export annotations.", e))
  }

  useEffect(() => {
    const grouped: AnnotationGroup = {}

    annotations.forEach((annotation) => {
      if (annotation.entity in grouped) {
        grouped[annotation.entity].push(annotation)
      } else {
        grouped[annotation.entity] = [annotation]
      }
    })

    setGroupedAnnotations(grouped)
  }, [annotations])

  useEffect(() => {
    annotations.forEach(annotation => {
      if (!Object.keys(openAnnotations).includes(annotation.id)) {
        const copy = { ...openAnnotations }
        copy[annotation.id] = false
        setOpenAnnotations(copy)
      }
    })
  }, [annotations, openAnnotations])

  useEffect(() => {
    setGuidelineReady(false)

    database
      .getWorkspaceGuideline(workspace.id)
      .then((guidelines) => {
        setGuideline(guidelines.length > 0 ? guidelines[0].content : "")
      })
      .catch((e) => notify.error("Failed to load guidelines.", e))
      .finally(() => setGuidelineReady(true))
  }, [workspace.id])

  return (
    <>
      <Card shadow="xs" radius={5} p="xl">
        <ScrollArea scrollbarSize={0} style={{ height: "76vh" }}>
          <Grid>
            <Grid.Col span={12} mb={6}>
              <Group justify="space-between" wrap="nowrap">
                <Button
                  variant="subtle"
                  color="brand"
                  leftSection={<IconView360 size={16} />}
                  onClick={() => setOpenedViewGuidelineModal(true)}
                >
                  Guidelines
                </Button>

                <Menu width={200} shadow="xs">
                  <Menu.Target>
                    <Button
                      variant="subtle"
                      color="brand"
                      leftSection={<IconDownload size={16} />}
                    >
                      Export
                    </Button>
                  </Menu.Target>

                  <Menu.Dropdown>
                    <Menu.Item onClick={() => exportAnnotations("json")}>
                      Annotations (JSON)
                    </Menu.Item>
                    <Menu.Item onClick={() => exportAnnotations("standoff")}>
                      Annotations (brat .ann)
                    </Menu.Item>
                    <Menu.Item
                      disabled={DEMO_IDS.includes(workspace.id)}
                      onClick={() => exportAnnotations("json", true)}
                    >
                      Per annotator (JSON)
                    </Menu.Item>
                    <Menu.Item
                      disabled={DEMO_IDS.includes(workspace.id)}
                      onClick={() => exportAnnotations("standoff", true)}
                    >
                      Per annotator (brat .ann)
                    </Menu.Item>
                    <Menu.Item
                      disabled={DEMO_IDS.includes(workspace.id)}
                      onClick={() => exportAnnotationFeedback(workspace)}
                    >
                      AI feedback
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              </Group>
            </Grid.Col>

            <Grid.Col span={12}>
              <Divider />
            </Grid.Col>

            <Grid.Col span={12}>
              <SegmentedControl
                fullWidth
                value={segment}
                mb={10}
                mt={10}
                onChange={(value) => setSegment(value as "annotations" | "suggestions")}
                data={[
                  {
                    value: "annotations",
                    label: (
                      <Center>
                        <Box ml={10}>
                          Annotations ({annotations.length})
                        </Box>
                      </Center>
                    ),
                  },
                  {
                    value: "suggestions",
                    label: (
                      <Center>
                        <Box ml={10}>
                          Suggested ({suggestionCount})
                        </Box>
                      </Center>
                    ),
                  },
                ]}
              />
            </Grid.Col>

            {segment === "annotations" && (
              <Grid.Col span={12}>
                {workspace.blind_annotation && (
                  <Text c="dimmed" fz={12} mb={10}>
                    Blind annotation is on, so you only see your own annotations.
                  </Text>
                )}

                {
                  Object.keys(groupedAnnotations).map((entity, index) => {
                    const sectionId = `annotation-section-${index}`
                    const expanded = !collapsedEntities.includes(entity) || editingAnnotation?.entity === entity

                    return (
                      <div key={entity}>
                        <Grid.Col span={12}>
                          <UnstyledButton
                            w="100%"
                            aria-expanded={expanded}
                            aria-controls={sectionId}
                            onClick={() => toggleEntity(workspace.id, entity)}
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

                              <Text fz={16} fw={500} truncate>
                                {entity}
                              </Text>

                              <Text fz={16} c="dimmed" style={{ flexShrink: 0 }}>
                                ({groupedAnnotations[entity].length})
                              </Text>
                            </Group>
                          </UnstyledButton>
                        </Grid.Col>

                        <Collapse in={expanded} id={sectionId}>
                          {groupedAnnotations[entity].map((annotation, index) => (
                            <Grid.Col span={12} key={index}>
                              <Card
                                radius={2}
                                p="sm"
                                style={{
                                  backgroundColor: entityColours[annotation.entity],
                                  color: "#333333",
                                  cursor: "pointer",
                                  outline: editingAnnotation?.id === annotation.id ? "2px solid #6F72E9" : undefined,
                                }}
                                onClick={() => {
                                  const copy = { ...openAnnotations }
                                  copy[annotation.id] = !copy[annotation.id]
                                  setOpenAnnotations(copy)
                                }}
                              >
                                <Grid>
                                  <Grid.Col span={2}>
                                    <IconX
                                      size={16}
                                      aria-label="Delete annotation"
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        deleteAnnotation(annotation)
                                      }}
                                    />

                                    <IconPencil
                                      size={16}
                                      aria-label="Edit annotation"
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        startEditingAnnotation(annotation)
                                      }}
                                    />
                                  </Grid.Col>

                                  <Grid.Col span={10} style={{ userSelect: "none" }}>
                                    <Text>
                                      {annotation.text}
                                    </Text>

                                    <Text c="dimmed" fz={12} style={{ cursor: "pointer" }}>
                                      {Object.keys(annotation.attributes).length} attributes
                                    </Text>
                                  </Grid.Col>
                                </Grid>

                                <Collapse in={Object.keys(annotation.attributes).length > 0 && openAnnotations[annotation.id]} mt={10}>
                                  {Object.keys(annotation.attributes).map((attributeType, index) => (
                                    <Text fz={12} key={index}>
                                      {attributeType}

                                      <Text c="dimmed">
                                        {annotation.attributes[attributeType]}
                                      </Text>
                                    </Text>
                                  ))}
                                </Collapse>
                              </Card>
                            </Grid.Col>
                          ))}
                        </Collapse>
                      </div>
                    )
                  })
                }
              </Grid.Col>
            )}

            <Grid.Col span={12} display={segment === "suggestions" ? undefined : "none"}>
              <SmartAssistant
                workspace={workspace}
                guideline={guideline}
                guidelineReady={guidelineReady}
                setSuggestionCount={setSuggestionCount}
              />
            </Grid.Col>
          </Grid>
        </ScrollArea>
      </Card>

      <ViewGuidelineModal
        guideline={guideline}
        openedModal={openedViewGuidelineModal}
        setOpenedModal={setOpenedViewGuidelineModal}
      />
    </>
  )
}

interface ViewGuidelineModalProps {
  guideline: string
  openedModal: boolean
  setOpenedModal: (openedModal: boolean) => void
}

function ViewGuidelineModal({ guideline, openedModal, setOpenedModal }: ViewGuidelineModalProps) {
  return (
    <Modal
      size="xl"
      opened={openedModal}
      onClose={() => setOpenedModal(false)}
      title="Annotation Guidelines"
      centered
    >
      <ScrollArea scrollbarSize={0} style={{ height: 400 }}>
        <Text c="dimmed">
          {guideline || "No guidelines have been added to this workspace."}
        </Text>
      </ScrollArea>
    </Modal>
  )
}

export default Output
