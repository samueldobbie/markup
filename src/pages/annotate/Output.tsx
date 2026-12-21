import { useAnnotateStore } from "storage/state/Annotate"
import { useAnnotationSectionsStore } from "storage/state/AnnotationSections"
import { Button, Card, Divider, Grid, Group, Menu, Modal, ScrollArea, SegmentedControl, Text } from "@mantine/core"
import { IconDownload, IconPencil, IconTrash, IconView360 } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { database, WorkspaceAnnotation } from "storage/database"
import { SectionProps } from "./Annotate"
import { exportAnnotationFeedback } from "./ExportAnnotationFeedback"
import { exportJsonAnnotations } from "./ExportJsonAnnotations"
import { exportStandoffAnnotations } from "./ExportStandoffAnnotations"
import notify from "utils/Notifications"
import { DEMO_IDS } from "utils/Demo"
import SmartAssistant from "./SmartAssistant"
import EntitySection from "components/annotate/EntitySection"
import PanelScrollArea from "components/annotate/PanelScrollArea"
import AnnotationCard, { AnnotationCardAction } from "components/annotate/AnnotationCard"
import { deleteAnnotation } from "utils/AnnotationHistory"
import { useAuth } from "providers/AuthProvider"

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
  const setHoveredAnnotationId = useAnnotateStore((s) => s.setHoveredAnnotationId)
  const [groupedAnnotations, setGroupedAnnotations] = useState<AnnotationGroup>({})
  const collapsedEntities = useAnnotationSectionsStore((s) => s.collapsedEntities[workspace.id] ?? NO_COLLAPSED_ENTITIES)
  const toggleEntity = useAnnotationSectionsStore((s) => s.toggleEntity)
  const [openAnnotations, setOpenAnnotations] = useState<Record<string, boolean>>({})
  const [suggestionCount, setSuggestionCount] = useState(0)
  const [segment, setSegment] = useState<"annotations" | "suggestions">("annotations")
  const [openedViewGuidelineModal, setOpenedViewGuidelineModal] = useState(false)

  // With blind annotation on, only the owner may export other people's work.
  // isOwner stays undefined until the role is known, and exports wait for it.
  const { user } = useAuth()
  const [isOwner, setIsOwner] = useState<boolean>()
  const exportRoleLoading = workspace.blind_annotation && isOwner === undefined
  const exportOwnOnly = workspace.blind_annotation && isOwner === false

  const exportAnnotations = (format: "json" | "standoff", byAnnotator = false) => {
    Promise.all([
      database.getWorkspaceExport(workspace.id, exportOwnOnly ? user?.id : undefined),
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
    setIsOwner(undefined)

    if (!workspace.blind_annotation) {
      return
    }

    let cancelled = false

    database
      .isWorkspaceOwner(workspace.id)
      .catch(() => false)
      .then((owner) => {
        if (!cancelled) {
          setIsOwner(owner)
        }
      })

    return () => {
      cancelled = true
    }
  }, [workspace.id, workspace.blind_annotation])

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
        <PanelScrollArea style={{ height: "76vh" }}>
          <Grid overflow="clip">
            <Grid.Col span={12} mb={6}>
              <Group justify="space-between" gap="xs">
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
                    <Menu.Item disabled={exportRoleLoading} onClick={() => exportAnnotations("json")}>
                      {exportOwnOnly ? "My annotations (JSON)" : "Annotations (JSON)"}
                    </Menu.Item>
                    <Menu.Item disabled={exportRoleLoading} onClick={() => exportAnnotations("standoff")}>
                      {exportOwnOnly ? "My annotations (brat .ann)" : "Annotations (brat .ann)"}
                    </Menu.Item>
                    {!exportOwnOnly && (
                      <>
                        <Menu.Item
                          disabled={exportRoleLoading || DEMO_IDS.includes(workspace.id)}
                          onClick={() => exportAnnotations("json", true)}
                        >
                          Per annotator (JSON)
                        </Menu.Item>
                        <Menu.Item
                          disabled={exportRoleLoading || DEMO_IDS.includes(workspace.id)}
                          onClick={() => exportAnnotations("standoff", true)}
                        >
                          Per annotator (brat .ann)
                        </Menu.Item>
                      </>
                    )}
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
                styles={{ control: { minWidth: 0 }, label: { whiteSpace: "normal", paddingInline: 4 } }}
                data={[
                  { value: "annotations", label: `Annotations (${annotations.length})` },
                  { value: "suggestions", label: `Suggested (${suggestionCount})` },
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
                    const expanded = !collapsedEntities.includes(entity) || editingAnnotation?.entity === entity

                    return (
                      <EntitySection
                        key={entity}
                        id={`annotation-section-${index}`}
                        entity={entity}
                        count={groupedAnnotations[entity].length}
                        expanded={expanded}
                        onToggle={() => toggleEntity(workspace.id, entity)}
                      >
                          {groupedAnnotations[entity].map((annotation) => (
                            <Grid.Col span={12} key={annotation.id}>
                              <AnnotationCard
                                text={annotation.text}
                                colour={entityColours[annotation.entity]}
                                attributes={annotation.attributes}
                                expanded={openAnnotations[annotation.id] === true}
                                selected={editingAnnotation?.id === annotation.id}
                                onHoverChange={(hovered) => setHoveredAnnotationId(hovered ? annotation.id : null)}
                                onToggle={() => setOpenAnnotations((current) => ({
                                  ...current,
                                  [annotation.id]: !current[annotation.id],
                                }))}
                                actions={
                                  <>
                                    <AnnotationCardAction
                                      label="Edit annotation"
                                      icon={<IconPencil size={19} stroke={2} />}
                                      active={editingAnnotation?.id === annotation.id}
                                      onClick={() => startEditingAnnotation(annotation)}
                                    />

                                    <AnnotationCardAction
                                      label="Delete annotation"
                                      icon={<IconTrash size={19} stroke={2} />}
                                      tone="danger"
                                      onClick={() => deleteAnnotation(annotation)}
                                    />
                                  </>
                                }
                              />
                            </Grid.Col>
                          ))}
                      </EntitySection>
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
        </PanelScrollArea>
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
