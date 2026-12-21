import { Group, Button, ActionIcon, Text, FileButton, Card, Modal, Grid, TagsInput, TextInput, Divider, ScrollArea, Checkbox, Tooltip, Paper, UnstyledButton, CloseButton } from "@mantine/core"
import { IconPencil, IconPlus, IconTrashX } from "@tabler/icons-react"
import saveAs from "file-saver"
import { DataTable } from "mantine-datatable"
import { useEffect, useState } from "react"
import { Workspace, WorkspaceConfig, database } from "storage/database/Database"
import { SectionProps } from "./Setup"
import { isValidConfig } from "pages/annotate/ParseJsonConfig"
import notify from "utils/Notifications"
import { confirmDelete } from "utils/ConfirmDelete"
import { parseJsonConfig } from "pages/annotate/ParseJsonConfig"
import { parseStandoffConfig } from "../annotate/ParseStandoffConfig"
import EntityConfig from "components/annotate/EntityConfig"
import AttributeConfig from "components/annotate/AttributeConfig"
import { coloursForEntities } from "utils/EntityColour"

export interface IConfig {
  entities: IConfigEntity[]
  globalAttributes: IConfigAttribute[]
}

export interface IConfigEntity {
  name: string
  attributes: IConfigAttribute[]
}

export interface IConfigAttribute {
  name: string
  values: string[]
  allowCustomValues: boolean
}

function ConfigTable({ workspace, workspaceStatus, setWorkspaceStatus, canEdit }: SectionProps) {
  const [file, setFile] = useState<File | null>(null)
  const [configRecord, setConfigRecord] = useState<WorkspaceConfig | null>(null)
  const [openedModal, setOpenedModal] = useState(false)
  const [entityCount, setEntityCount] = useState(0)
  const [attributeCount, setAttributeCount] = useState(0)

  const configId = configRecord ? configRecord.id : crypto.randomUUID()

  useEffect(() => {
    database
      .getWorkspaceConfig(workspace.id)
      .then((config) => {
        if (!config) {
          setConfigRecord(null)
          setEntityCount(0)
          setAttributeCount(0)
          return
        }

        const { entities, globalAttributes } = parseJsonConfig(config.content)

        const entityCount = entities.length
        const attributeCount = globalAttributes.length + entities.reduce((acc, entity) => acc + entity.attributes.length, 0)

        setConfigRecord(config)
        setEntityCount(entityCount)
        setAttributeCount(attributeCount)
      })
      .catch((e) => notify.error("Failed to load workspace config.", e))
  }, [workspace.id])

  useEffect(() => {
    if (file === null) return

    const func = async () => {
      const content = await file.text()

      try {
        const format = file.name.split(".").pop()
        const config = format === "json"
          ? parseJsonConfig(content)
          : parseStandoffConfig(content)

        if (!isValidConfig(config)) {
          throw new Error("Invalid interface for parsed data.");
        }

        if (config.entities.length === 0) {
          setFile(null)
          notify.error("A config needs at least one entity. Add an entity to the file and try again.")
          return
        }

        const json = JSON.stringify(config, null, 2)

        database
          .addWorkspaceConfig(configId, workspace.id, file.name, json)
          .then((config) => {
            const { entities, globalAttributes } = parseJsonConfig(config.content)

            setFile(null)
            setConfigRecord(config)
            setEntityCount(entities.length)
            setAttributeCount(globalAttributes.length + entities.reduce((acc, entity) => acc + entity.attributes.length, 0))
          })
          .catch((e) => notify.error("Failed to upload config. Please check the format.", e))
      } catch {
        notify.error("Failed to parse config. Please check the format.")
      }
    }

    func()
  }, [configId, configRecord, file, workspace.id])

  useEffect(() => {
    if (setWorkspaceStatus === undefined) return

    if (!configRecord && workspaceStatus.hasConfig) {
      setWorkspaceStatus({
        ...workspaceStatus,
        hasConfig: false,
      })
    } else if (configRecord && !workspaceStatus.hasConfig) {
      setWorkspaceStatus({
        ...workspaceStatus,
        hasConfig: true,
      })
    }
  }, [configRecord, workspaceStatus, setWorkspaceStatus])

  return (
    <>
      <Card shadow="xs" radius={5}>
        <DataTable
          withTableBorder={false}
          emptyState={canEdit ? "Upload or create a config" : "No config has been added yet"}
          borderRadius={5}
          style={{ minHeight: "225px" }}
          records={configRecord ? [configRecord] : []}
          rowExpansion={{
            content: ({ record }) => {
              const parsedConfig = parseJsonConfig(record.content)

              return (
                <ScrollArea>
                  <Grid px={25} py={10}>
                    <Grid.Col span={12}>
                      <Text size="md">
                        Entities
                      </Text>
                    </Grid.Col>

                    <Grid.Col span={12}>
                      <EntityConfig config={parsedConfig} />
                    </Grid.Col>

                    <Grid.Col span={12}>
                      <Text size="md">
                        Attributes
                      </Text>
                    </Grid.Col>

                    <Grid.Col span={12}>
                      <AttributeConfig config={parsedConfig} />
                    </Grid.Col>
                  </Grid>
                </ScrollArea>
              )
            }
          }}
          columns={[
            {
              accessor: "name",
              title: (
                <Text fz={16} component="div">
                  Config

                  <Text fz={13} c="dimmed">
                    Required
                  </Text>
                </Text>
              ),
              render: (config) => (
                <>
                  <Text>
                    {config.name}
                  </Text>

                  <Text size="sm" c="dimmed">
                    {entityCount} {entityCount === 1 ? "entity" : "entities"} - {attributeCount} {attributeCount === 1 ? "attribute" : "attributes"}
                  </Text>
                </>
              ),
            },
            {
              accessor: "actions",
              hidden: !canEdit,
              title: (
                <Group justify="flex-end" wrap="nowrap">
                  <Button variant="subtle" onClick={() => setOpenedModal(true)}>
                    {!configRecord && <>Create config</>}
                    {configRecord && <>Edit config</>}
                  </Button>

                  <FileButton onChange={setFile} accept=".json,.conf" key={crypto.randomUUID()}>
                    {(props) => (
                      <Button {...props}>
                        Upload config
                      </Button>
                    )}
                  </FileButton>
                </Group>
              ),
              textAlign: "right",
              render: (config) => (
                <Group gap={8} justify="flex-end" wrap="nowrap">
                  <Tooltip label="Delete config">
                    <ActionIcon
                      color="brand"
                      variant="subtle"
                      onClick={() => confirmDelete({
                        title: "Are you sure you want to delete this config?",
                        message: "The config will be irreversibly deleted for all collaborators. Existing annotations are kept.",
                        onConfirm: () => {
                          database
                            .deleteWorkspaceConfig(config.id)
                            .then(() => setConfigRecord(null))
                            .catch((e) => notify.error("Failed to delete config.", e))
                        },
                      })}
                    >
                      <IconTrashX
                        size={16}
                        style={{ color: "rgb(217 138 138)" }}
                      />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              ),
            },
          ]}
        />
      </Card>

      {canEdit && (
        <ConfigCreatorModal
          configId={configId}
          configRecord={configRecord}
          workspace={workspace}
          openedModal={openedModal}
          setOpenedModal={setOpenedModal}
          onConfigSaved={(config) => {
            const { entities, globalAttributes } = parseJsonConfig(config.content)

            setConfigRecord(config)
            setEntityCount(entities.length)
            setAttributeCount(globalAttributes.length + entities.reduce((acc, entity) => acc + entity.attributes.length, 0))
            setOpenedModal(false)
          }}
        />
      )}
    </>
  )
}

interface Props {
  configId: string
  configRecord?: WorkspaceConfig | null
  workspace: Workspace
  openedModal: boolean
  setOpenedModal: (opened: boolean) => void
  onConfigSaved: (config: WorkspaceConfig) => void
}

interface Attribute {
  entity: string
  name: string
  values: string[]
  allowCustomValues: boolean
}

const GLOBAL_ATTRIBUTE_KEY = "<ENTITY>"

function isSameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function ConfigCreatorModal({ configId, configRecord, workspace, openedModal, setOpenedModal, onConfigSaved }: Props) {
  const [entities, setEntities] = useState<string[]>([])
  const [attributes, setAttributes] = useState<Attribute[]>([])
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null)
  const [config, setConfig] = useState<IConfig>({
    entities: [],
    globalAttributes: [],
  })

  useEffect(() => {
    if (configRecord) {
      const parsedConfig = parseJsonConfig(configRecord.content)

      const { entities, globalAttributes } = parsedConfig

      const parsedEntities = entities.map(i => i.name)
      const parsedAttributes = [] as Attribute[]

      entities.forEach(entity => {
        const parsedEntityAttributes = entity.attributes.map(attribute => ({
          entity: entity.name,
          name: attribute.name,
          values: attribute.values,
          allowCustomValues: attribute.allowCustomValues,
        }))

        parsedAttributes.push(...parsedEntityAttributes)
      })

      const parsedGlobalAttributes = globalAttributes.map(globalAttribute => ({
        entity: GLOBAL_ATTRIBUTE_KEY,
        name: globalAttribute.name,
        values: globalAttribute.values,
        allowCustomValues: globalAttribute.allowCustomValues,
      }))

      parsedAttributes.push(...parsedGlobalAttributes)

      setConfig(parsedConfig)
      setEntities(parsedEntities)
      setAttributes(parsedAttributes)
    }
  }, [configRecord])

  useEffect(() => {
    const updatedConfig: IConfig = {
      entities: [],
      globalAttributes: [],
    }

    entities.forEach((entity) => {
      const entityAttributes: IConfigAttribute[] = attributes
        .filter((attribute) => attribute.entity === entity)
        .map((attribute) => ({
          name: attribute.name,
          values: attribute.values,
          allowCustomValues: attribute.allowCustomValues,
        }))

      updatedConfig.entities.push({
        name: entity,
        attributes: entityAttributes,
      })
    })

    const globalAttributes: IConfigAttribute[] = attributes
      .filter((attribute) => attribute.entity === GLOBAL_ATTRIBUTE_KEY)
      .map((attribute) => ({
        name: attribute.name,
        values: attribute.values,
        allowCustomValues: attribute.allowCustomValues,
      }))

    updatedConfig.globalAttributes = globalAttributes

    setConfig(updatedConfig)
  }, [entities, attributes])

  useEffect(() => {
    const updatedAttributes = attributes.filter((attribute) => (
      entities.includes(attribute.entity) ||
      attribute.entity === GLOBAL_ATTRIBUTE_KEY
    ))

    if (updatedAttributes.length !== attributes.length) {
      setAttributes(updatedAttributes)
    }
  }, [attributes, entities])

  const hasEntities = config.entities.length > 0

  const handleExportAndUseConfig = () => {
    if (!hasEntities) return

    const fileName = generateFileName()
    const fileContent = JSON.stringify(config, null, 2)

    database
      .addWorkspaceConfig(configId, workspace.id, fileName, fileContent)
      .then((savedConfig) => {
        const blob = new Blob([fileContent], { type: "application/json" })
        saveAs(blob, fileName)
        onConfigSaved(savedConfig)
      })
      .catch((e) => notify.error("Failed to use config.", e))
  }

  const generateFileName = () => {
    const workspaceName = workspace
      .name
      .toLowerCase()
      .split(" ")
      .join("-")

    return `${workspaceName}-config.json`
  }

  const activeEntity = selectedEntity !== null && entities.includes(selectedEntity)
    ? selectedEntity
    : entities[0] ?? null

  return (
    <Modal
      opened={openedModal}
      onClose={() => {
        setOpenedModal(false)
      }}
      title="Config Creator"
      size={620}
      centered
    >
      <EntitySection
        entities={entities}
        attributes={attributes}
        activeEntity={activeEntity}
        setEntities={setEntities}
        onSelect={setSelectedEntity}
      />

      <Divider mt={20} mb={20} />

      <AttributeSection
        key={activeEntity ?? ""}
        entity={activeEntity}
        attributes={attributes}
        setAttributes={setAttributes}
      />

      <Divider mt={20} mb={20} />

      <AttributeSection
        entity={GLOBAL_ATTRIBUTE_KEY}
        attributes={attributes}
        setAttributes={setAttributes}
      />

      <Group justify="flex-end" mt={24}>
        {!hasEntities && (
          <Text fz={13} c="dimmed">
            Add at least one entity to export and use this config.
          </Text>
        )}

        <Button onClick={handleExportAndUseConfig} disabled={!hasEntities}>
          Export & Use
        </Button>
      </Group>
    </Modal>
  )
}

interface EntitySectionProps {
  entities: string[]
  attributes: Attribute[]
  activeEntity: string | null
  setEntities: (entities: string[]) => void
  onSelect: (entity: string) => void
}

function EntitySection({ entities, attributes, activeEntity, setEntities, onSelect }: EntitySectionProps) {
  const [newEntity, setNewEntity] = useState("")
  const [error, setError] = useState<string | null>(null)
  const colours = coloursForEntities(entities)

  const handleAddEntity = () => {
    const name = newEntity.trim()

    if (name === "") {
      return
    }

    if (entities.some((entity) => isSameName(entity, name)) || name === GLOBAL_ATTRIBUTE_KEY) {
      setError("That entity already exists.")
      return
    }

    setEntities([...entities, name])
    setNewEntity("")
    setError(null)
    onSelect(name)
  }


  return (
    <>
      <Text fz={16}>
        Entities
      </Text>

      <Text fz={12} mb={12} c="dimmed">
        The categories of information you want to capture (e.g. 'Person' and 'Prescription'). Select one to edit its attributes.
      </Text>

      <Group gap={10}>
        {entities.map((entity) => {
          const count = attributes.filter((attribute) => attribute.entity === entity).length
          const active = entity === activeEntity

          return (
            <Group
              key={entity}
              gap={0}
              wrap="nowrap"
              style={{
                backgroundColor: colours[entity],
                borderRadius: 6,
                outline: active ? "2px solid var(--mantine-primary-color-filled)" : "none",
                outlineOffset: 2,
              }}
            >
              <UnstyledButton
                aria-pressed={active}
                onClick={() => onSelect(entity)}
                px={8}
                py={4}
                fz={14}
                style={{ color: "#333333" }}
              >
                {entity}

                {count > 0 && (
                  <Text span fz={12} ml={6} style={{ opacity: 0.6 }}>
                    {count}
                  </Text>
                )}
              </UnstyledButton>

              <CloseButton
                size="sm"
                mr={4}
                aria-label={`Remove ${entity}`}
                style={{ color: "#333333" }}
                variant="transparent"
                onClick={() => setEntities(entities.filter((other) => other !== entity))}
              />
            </Group>
          )
        })}

        <TextInput
          size="xs"
          w={170}
          placeholder="Add entity"
          aria-label="Add entity"
          value={newEntity}
          error={error}
          onChange={(event) => {
            setNewEntity(event.currentTarget.value)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              handleAddEntity()
            }
          }}
          rightSection={
            <ActionIcon
              variant="subtle"
              size="sm"
              aria-label="Add entity"
              disabled={newEntity.trim() === ""}
              onClick={handleAddEntity}
            >
              <IconPlus size={14} />
            </ActionIcon>
          }
        />
      </Group>
    </>
  )
}

interface AttributeSectionProps {
  entity: string | null
  attributes: Attribute[]
  setAttributes: (attributes: Attribute[]) => void
}

function AttributeSection({ entity, attributes, setAttributes }: AttributeSectionProps) {
  const [editingIndex, setEditingIndex] = useState<number | "new" | null>(null)

  if (entity === null) {
    return (
      <Text fz={13} c="dimmed">
        Add an entity to start building your config.
      </Text>
    )
  }

  const isGlobal = entity === GLOBAL_ATTRIBUTE_KEY
  const items = attributes
    .map((attribute, index) => ({ attribute, index }))
    .filter(({ attribute }) => attribute.entity === entity)

  const handleSave = (saved: Attribute) => {
    if (editingIndex === "new") {
      setAttributes([...attributes, saved])
    } else {
      setAttributes(attributes.map((attribute, index) => index === editingIndex ? saved : attribute))
    }

    setEditingIndex(null)
  }

  return (
    <>
      <Group justify="space-between" align="flex-start" wrap="nowrap" mb={10}>
        <div>
          <Text fz={16}>
            {isGlobal ? "Shared attributes" : `Attributes of ${entity}`}
          </Text>

          <Text fz={12} c="dimmed">
            {isGlobal
              ? "Details that apply to every entity (e.g. 'Negated')."
              : "The details that describe this entity (e.g. 'Dose' for a 'Prescription')."}
          </Text>
        </div>

        {editingIndex === null && (
          <Button
            variant="light"
            size="xs"
            style={{ flexShrink: 0 }}
            leftSection={<IconPlus size={14} />}
            onClick={() => setEditingIndex("new")}
          >
            Add attribute
          </Button>
        )}
      </Group>

      {editingIndex !== null && (
        <AttributeForm
          key={editingIndex}
          initial={editingIndex === "new" ? { ...EMPTY_ATTRIBUTE, entity } : attributes[editingIndex]}
          isNew={editingIndex === "new"}
          otherAttributes={attributes.filter((_, index) => index !== editingIndex)}
          onSave={handleSave}
          onCancel={() => setEditingIndex(null)}
        />
      )}

      {editingIndex === null && items.length === 0 && (
        <Text fz={13} c="dimmed">
          No attributes yet.
        </Text>
      )}

      {editingIndex === null && items.map(({ attribute, index }) => (
        <Group key={attribute.name} justify="space-between" wrap="nowrap" gap="xs" py={2}>
          <Text fz={14} truncate style={{ minWidth: 0 }}>
            {attribute.name}

            <Text span fz={12} c="dimmed">
              {" "}{describeAttributeValues(attribute)}
            </Text>
          </Text>

          <Group gap={2} wrap="nowrap">
            <Tooltip label="Edit">
              <ActionIcon
                variant="subtle"
                color="brand"
                aria-label={`Edit ${attribute.name}`}
                onClick={() => setEditingIndex(index)}
              >
                <IconPencil size={16} />
              </ActionIcon>
            </Tooltip>

            <Tooltip label="Remove">
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={`Remove ${attribute.name}`}
                onClick={() => setAttributes(attributes.filter((_, i) => i !== index))}
              >
                <IconTrashX size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      ))}
    </>
  )
}

const EMPTY_ATTRIBUTE: Attribute = {
  entity: "",
  name: "",
  values: [],
  allowCustomValues: false,
}

function describeAttributeValues(attribute: Attribute): string {
  if (attribute.values.length === 0) {
    return "Custom values"
  }

  const values = attribute.values.join(", ")

  return attribute.allowCustomValues ? `${values}, or custom values` : values
}

interface AttributeFormProps {
  initial: Attribute
  isNew: boolean
  otherAttributes: Attribute[]
  onSave: (attribute: Attribute) => void
  onCancel: () => void
}

function AttributeForm({ initial, isNew, otherAttributes, onSave, onCancel }: AttributeFormProps) {
  const [name, setName] = useState(initial.name)
  const [values, setValues] = useState(initial.values)
  const [allowCustomValues, setAllowCustomValues] = useState(initial.allowCustomValues)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = () => {
    const trimmedName = name.trim()

    if (trimmedName === "") {
      setError("Enter an attribute name.")
      return
    }

    if (otherAttributes.some((other) => other.entity === initial.entity && isSameName(other.name, trimmedName))) {
      setError("This entity already has an attribute with that name.")
      return
    }

    onSave({
      entity: initial.entity,
      name: trimmedName,
      values,
      allowCustomValues: allowCustomValues || values.length === 0,
    })
  }

  return (
    <Paper withBorder p="md">
      <Text fz={14} fw={500} mb={10}>
        {isNew ? "New attribute" : `Edit ${initial.name}`}
      </Text>

      <TextInput
        label="Name"
        placeholder="e.g. Dose"
        data-autofocus
        autoFocus
        value={name}
        error={error}
        mb={12}
        onChange={(event) => {
          setName(event.currentTarget.value)
          setError(null)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault()
            handleSubmit()
          }
        }}
      />

      <TagsInput
        label="Values"
        description={values.length === 0 ? "As it's blank, custom values will be allowed." : "Annotators choose from these values."}
        placeholder={values.length === 0 ? "e.g. mg, ml" : undefined}
        value={values}
        mb={12}
        onChange={setValues}
      />

      {values.length > 0 && (
        <Checkbox
          mb={12}
          label="Also allow custom values"
          checked={allowCustomValues}
          onChange={(event) => setAllowCustomValues(event.currentTarget.checked)}
        />
      )}

      <Group justify="flex-end" gap="xs">
        <Button variant="default" size="xs" onClick={onCancel}>
          Cancel
        </Button>

        <Button size="xs" onClick={handleSubmit}>
          {isNew ? "Add" : "Save"}
        </Button>
      </Group>
    </Paper>
  )
}

export default ConfigTable
