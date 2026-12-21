import { Group, Button, ActionIcon, Text, Grid, Modal, TextInput, Card, Tooltip, Avatar, Select } from "@mantine/core"
import { useForm } from "@mantine/form"
import { IconPlayerPlay, IconTrashX, IconUsers } from "@tabler/icons-react"
import { DataTable } from "mantine-datatable"
import { useEffect, useState } from "react"
import { CollaboratorRole, database, Workspace, WorkspaceCollaborator, WorkspaceRole } from "storage/database/Database"
import { moveToPage } from "utils/Location"
import { ModalProps } from "./Interfaces"
import { toSetupUrl } from "utils/Path"
import notify from "utils/Notifications"
import { confirmDelete } from "utils/ConfirmDelete"
import { useTutorialProgress } from "./TutorialProgress"
import classes from "./DashboardTable.module.css"

const ROLE_OPTIONS: Array<{ value: CollaboratorRole, label: string }> = [
  { value: "editor", label: "Editor" },
  { value: "annotator", label: "Annotator" },
]

const SHARED_AS: Record<WorkspaceRole, string> = {
  owner: "Owned by you",
  editor: "Shared with you as an editor",
  annotator: "Shared with you as an annotator",
}

function WorkspaceTable() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [ownedWorkspaceIds, setOwnedWorkspaceIds] = useState<string[]>([])
  const [roles, setRoles] = useState<Record<string, WorkspaceRole>>({})
  const [workspace, setWorkspace] = useState<Workspace>()

  const [openedCreateWorkspaceModal, setOpenedCreateWorkspaceModal] = useState(false)
  const [openedManageCollaboratorsModal, setOpenedManageCollaboratorsModal] = useState(false)

  const setCollaboratorCount = (workspaceId: string, count: number) => {
    setWorkspaces((current) => current.map((i) => (
      i.id === workspaceId ? { ...i, collaborators: count } : i
    )))
  }

  const openConfirmDeleteModal = (workspace: Workspace) => confirmDelete({
    title: <>Are you sure you want to delete the '{workspace.name}' workspace?</>,
    message: "All data associated with this workspace will be irreversibly deleted for all collaborators.",
    onConfirm: () => {
      database
        .deleteWorkspace(workspace.id)
        .then(() => {
          setWorkspaces(workspaces.filter(i => i.id !== workspace.id))
          notify.success(`The workspace '${workspace.name}' has been deleted successfully.`)
        })
        .catch((e) => notify.error(`Failed to delete the workspace '${workspace.name}'.`, e))
    },
  })

  useEffect(() => {
    database
      .getWorkspaces()
      .then((result) => {
        const ownedWorkspaces = result.owner
        const collaboratorWorkspaces = result.collaborator
        const workspaces = ownedWorkspaces.concat(collaboratorWorkspaces)

        setWorkspaces(workspaces)
        setOwnedWorkspaceIds(ownedWorkspaces.map(i => i.id))
        setRoles(result.roles)
      })
      .catch((e) => notify.error("Failed to load workspaces.", e))
  }, [])

  return (
    <Card shadow="xs" radius={5} className={classes.card}>
      <Group justify="space-between" gap="xs" className={classes.header}>
        <Text fz={16} component="div">
          Workspaces

          <Text fz={13} c="dimmed">
            Your annotation sessions
          </Text>
        </Text>

        <Button onClick={() => setOpenedCreateWorkspaceModal(true)}>
          Create workspace
        </Button>
      </Group>

      <DataTable
        noHeader
        withTableBorder={false}
        emptyState="Create a workspace to start annotating"
        borderRadius={5}
        className={classes.records}
        records={workspaces}
        columns={[
          {
            accessor: "name",
            render: (workspace) => (
              <>
                <Text className={classes.name}>
                  {workspace.name}
                </Text>

                <Text size="sm" c="dimmed" className={classes.name}>
                  {ownedWorkspaceIds.includes(workspace.id) && (
                    <>
                      {workspace.description || "No description"} - {workspace.collaborators} {workspace.collaborators === 1 ? "collaborator" : "collaborators"}
                    </>
                  )}

                  {!ownedWorkspaceIds.includes(workspace.id) && (
                    <>
                      {workspace.description || "No description"} - {SHARED_AS[roles[workspace.id] ?? "editor"]}
                    </>
                  )}
                </Text>
              </>
            ),
          },
          {
            accessor: "actions",
            textAlign: "right",
            render: (workspace) => (
              <Group gap={8} justify="flex-end" wrap="nowrap">
                {ownedWorkspaceIds.includes(workspace.id) && (
                  <Tooltip label="Delete workspace">
                    <ActionIcon
                      color="brand"
                      variant="subtle"
                      aria-label={`Delete workspace ${workspace.name}`}
                      onClick={() => openConfirmDeleteModal(workspace)}
                    >
                      <IconTrashX
                        size={16}
                        color="rgb(217 138 138)"
                      />
                    </ActionIcon>
                  </Tooltip>
                )}

                {ownedWorkspaceIds.includes(workspace.id) && (
                  <Tooltip label="Manage collaborators">
                    <ActionIcon
                      color="brand"
                      variant="subtle"
                      aria-label={`Manage collaborators of ${workspace.name}`}
                      onClick={() => {
                        setWorkspace(workspace)
                        setOpenedManageCollaboratorsModal(true)
                      }}
                    >
                      <IconUsers
                        size={16}
                        className={classes.collaboratorsIcon}
                      />
                    </ActionIcon>
                  </Tooltip>
                )}

                <Tooltip label="Annotate">
                  <ActionIcon
                    color="brand"
                    variant="subtle"
                    aria-label={`Open workspace ${workspace.name}`}
                    onClick={() => moveToPage(toSetupUrl(workspace.id))}
                  >
                    <IconPlayerPlay
                      size={16}
                      className={classes.openIcon}
                    />
                  </ActionIcon>
                </Tooltip>
              </Group>
            ),
          },
        ]}
      />

      <CreateWorkspaceModal
        openedModal={openedCreateWorkspaceModal}
        setOpenedModal={setOpenedCreateWorkspaceModal}
      />

      {workspace && (
        <ManageCollaboratorsModal
          openedModal={openedManageCollaboratorsModal}
          setOpenedModal={setOpenedManageCollaboratorsModal}
          workspace={workspace}
          onCollaboratorsChange={(count) => setCollaboratorCount(workspace.id, count)}
        />
      )}
    </Card>
  )
}

interface CreateWorkspaceForm {
  name: string
  description?: string
}

function CreateWorkspaceModal({ openedModal, setOpenedModal }: ModalProps) {
  const { tutorialProgress, setTutorialProgress } = useTutorialProgress()

  const form = useForm({
    initialValues: {
      name: "",
      description: "",
    }
  })

  const handleCreateWorkspace = async (form: CreateWorkspaceForm) => {
    const { name, description } = form
    
    await database
      .addWorkspace(name, description || "")
      .then (workspaceId => moveToPage(toSetupUrl(workspaceId)))
      .catch((e) => notify.error("Failed to create workspace.", e))
  }

  return (
    <Modal
      opened={openedModal}
      onClose={() => setOpenedModal(false)}
      title="Create workspace"
      centered
    >
      <form onSubmit={form.onSubmit((values) => {
        handleCreateWorkspace(values)
        setTutorialProgress({
          ...tutorialProgress,
          "createWorkspace": true,
        })
      })}>
        <Grid>
          <Grid.Col span={12}>
            <TextInput
              required
              withAsterisk
              label="Name"
              placeholder="Clinical letters"
              {...form.getInputProps("name")}
            />
          </Grid.Col>

          <Grid.Col span={12}>
            <TextInput
              label="Description"
              placeholder="500 letters provided by LSE hospital"
              {...form.getInputProps("description")}
            />
          </Grid.Col>

          <Grid.Col span={12}>
            <Button type="submit">
              Create
            </Button>
          </Grid.Col>
        </Grid>
      </form>
    </Modal>
  )
}

interface ManageCollaboratorsModalProps {
  workspace: Workspace
  openedModal: boolean
  setOpenedModal: (opened: boolean) => void
  onCollaboratorsChange: (count: number) => void
}

function ManageCollaboratorsModal({
  workspace,
  openedModal,
  setOpenedModal,
  onCollaboratorsChange,
}: ManageCollaboratorsModalProps) {
  const [collaborators, setCollaborators] = useState<WorkspaceCollaborator[]>([])
  const [inviting, setInviting] = useState(false)
  const [updatingEmail, setUpdatingEmail] = useState<string | null>(null)

  const form = useForm({
    initialValues: {
      email: "",
      role: "editor" as CollaboratorRole,
    },
  })

  const refreshCollaborators = () => database
    .getWorkspaceCollaborators(workspace.id)
    .then(collaborators => {
      setCollaborators(collaborators)
      onCollaboratorsChange(collaborators.length)
    })
    .catch((e) => notify.error("Failed to get collaborators.", e))

  const handleAddCollaborator = (email: string, role: CollaboratorRole) => {
    if (inviting) {
      return
    }

    setInviting(true)

    database
      .addWorkspaceCollaborator(workspace.id, email, role)
      .then(() => {
        form.setFieldValue("email", "")
        notify.success(`Added ${email} as ${role === "annotator" ? "an annotator" : "an editor"}.`)
        refreshCollaborators()
      })
      .catch((e) => notify.error(`Failed to add ${email} as a collaborator.`, e))
      .finally(() => setInviting(false))
  }

  const handleChangeRole = (email: string, role: CollaboratorRole) => {
    setUpdatingEmail(email)

    database
      .setWorkspaceCollaboratorRole(workspace.id, email, role)
      .then(() => {
        setCollaborators((current) => current.map((c) => (c.email === email ? { ...c, role } : c)))
        notify.success(`${email} is now ${role === "annotator" ? "an annotator" : "an editor"}.`)
      })
      .catch((e) => notify.error(`Failed to change the role of ${email}.`, e))
      .finally(() => setUpdatingEmail(null))
  }

  const handleRemoveCollaborator = async (email: string) => {
    database
      .removeWorkspaceCollaborator(workspace.id, email)
      .then(() => {
        const remaining = collaborators.filter(c => c.email !== email)
        setCollaborators(remaining)
        onCollaboratorsChange(remaining.length)
        notify.success(`Removed ${email} as a collaborator.`)
      })
      .catch((e) => notify.error(`Failed to remove ${email} as a collaborator.`, e))
  }

  useEffect(() => {
    const f = async () => {
      database
        .getWorkspaceCollaborators(workspace.id)
        .then(setCollaborators)
        .catch((e) => notify.error("Failed to get collaborators.", e))
    }

    f()
  }, [workspace.id])

  return (
    <Modal
      opened={openedModal}
      onClose={() => setOpenedModal(false)}
      title="Manage collaborators"
      size="lg"
      centered
    >
      <form onSubmit={form.onSubmit((values) => handleAddCollaborator(values.email, values.role))}>
        <Grid>
          {collaborators.map((collaborator) => {
            return (
              <Grid.Col span={12} key={collaborator.email}>
                <Group justify="space-between" wrap="nowrap">
                  <Group justify="flex-start" wrap="nowrap" style={{ minWidth: 0 }}>
                    <Avatar radius="xl" color="brand">
                      {collaborator.email.slice(0, 2)}
                    </Avatar>

                    <Text truncate>
                      {collaborator.email}
                    </Text>
                  </Group>

                  <Group justify="flex-end" wrap="nowrap" gap="xs">
                    <Select
                      aria-label={`Role for ${collaborator.email}`}
                      data={ROLE_OPTIONS}
                      value={collaborator.role}
                      allowDeselect={false}
                      disabled={updatingEmail === collaborator.email}
                      w={130}
                      size="xs"
                      onChange={(role) => {
                        if (role && role !== collaborator.role) {
                          handleChangeRole(collaborator.email, role as CollaboratorRole)
                        }
                      }}
                    />

                    <Tooltip label="Remove collaborator">
                      <ActionIcon
                        variant="subtle"
                        c="red"
                        aria-label={`Remove ${collaborator.email}`}
                        onClick={() => confirmDelete({
                          title: <>Are you sure you want to remove {collaborator.email}?</>,
                          message: "They will lose access to this workspace. Their existing annotations are kept.",
                          confirmLabel: "Remove",
                          onConfirm: () => handleRemoveCollaborator(collaborator.email),
                        })}
                      >
                        <IconTrashX size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Group>
              </Grid.Col>
            )
          })}

          <Grid.Col span={12}>
            <Group align="flex-end" wrap="nowrap">
              <TextInput
                style={{ flex: 1 }}
                required
                type="email"
                label="Add collaborator"
                placeholder="Enter their email"
                {...form.getInputProps("email")}
              />

              <Select
                aria-label="Role"
                data={ROLE_OPTIONS}
                allowDeselect={false}
                w={130}
                {...form.getInputProps("role")}
              />

              <Button type="submit" loading={inviting}>
                Invite
              </Button>
            </Group>

            <Text size="xs" c="dimmed" mt="xs">
              <b>Editors</b> have full edit access to the workspace <b>{workspace.name}</b>: they
              can annotate and change its documents, config, guidelines and ontologies. <b>Annotators</b> can
              only annotate. You can change a role or revoke access at any time. The provided email
              must be associated with a registered Markup user account.
            </Text>
          </Grid.Col>
        </Grid>
      </form>
    </Modal>
  )
}

export default WorkspaceTable
