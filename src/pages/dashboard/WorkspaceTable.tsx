import { useDashboardStore } from "storage/state/Dashboard"
import { Group, Button, ActionIcon, Text, Grid, Modal, TextInput, Card, Tooltip, Avatar } from "@mantine/core"
import { useForm } from "@mantine/form"
import { IconPlayerPlay, IconTrashX, IconUsers } from "@tabler/icons-react"
import { DataTable } from "mantine-datatable"
import { useEffect, useState } from "react"
import { database, Workspace } from "storage/database/Database"
import { moveToPage } from "utils/Location"
import { ModalProps } from "./Interfaces"
import { toSetupUrl } from "utils/Path"
import { openConfirmModal } from "@mantine/modals"
import notify from "utils/Notifications"
import { confirmDelete } from "utils/ConfirmDelete"

function WorkspaceTable() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [ownedWorkspaceIds, setOwnedWorkspaceIds] = useState<string[]>([])
  const [workspace, setWorkspace] = useState<Workspace>()

  const [openedCreateWorkspaceModal, setOpenedCreateWorkspaceModal] = useState(false)
  const [openedManageCollaboratorsModal, setOpenedManageCollaboratorsModal] = useState(false)

  const setCollaboratorCount = (workspaceId: string, count: number) => {
    setWorkspaces((current) => current.map((i) => (
      i.id === workspaceId ? { ...i, collaborators: count } : i
    )))
  }

  const openConfirmDeleteModal = (workspace: Workspace) => openConfirmModal({
    title: <>Are you sure you want to delete the '{workspace.name}' workspace?</>,
    children: (
      <Text size="sm" c="dimmed">
        All data associated with this workspace will be
        irreversibly deleted for all collaborators.
      </Text>
    ),
    labels: { confirm: "Delete", cancel: "Cancel" },
    onConfirm: () => {
      database
        .deleteWorkspace(workspace.id)
        .then(() => {
          setWorkspaces(workspaces.filter(i => i.id !== workspace.id))
          notify.success(`The workspace '${workspace.name}' has been deleted successfully.`)
        })
        .catch((e) => notify.error(`Failed to delete the workspace '${workspace.name}'.`, e))
    },
    centered: true,
  })

  useEffect(() => {
    database
      .getWorkspaces()
      .then((result) => {
        const ownedWorkspaces = result["owner"]
        const collaboratorWorkspaces = result["collaborator"]
        const workspaces = ownedWorkspaces.concat(collaboratorWorkspaces)

        setWorkspaces(workspaces)
        setOwnedWorkspaceIds(ownedWorkspaces.map(i => i.id))
      })
      .catch((e) => notify.error("Failed to load workspaces.", e))
  }, [])

  return (
    <Card shadow="xs" radius={5}>
      <DataTable
        withTableBorder={false}
        emptyState="Create a workspace to start annotating"
        borderRadius={5}
        style={{ minHeight: "400px" }}
        records={workspaces}
        columns={[
          {
            accessor: "name",
            title: (
              <Text fz={16} component="div">
                Workspaces

                <Text fz={13} c="dimmed">
                  Your annotation sessions
                </Text>
              </Text>
            ),
            render: (workspace) => (
              <>
                <Text>
                  {workspace.name}
                </Text>

                <Text size="sm" c="dimmed">
                  {ownedWorkspaceIds.includes(workspace.id) && (
                    <>
                      {workspace.description || "No description"} - {workspace.collaborators} {workspace.collaborators === 1 ? "collaborator" : "collaborators"}
                    </>
                  )}

                  {!ownedWorkspaceIds.includes(workspace.id) && (
                    <>
                      {workspace.description || "No description"} - Shared with you
                    </>
                  )}
                </Text>
              </>
            ),
          },
          {
            accessor: "actions",
            title: (
              <Button onClick={() => setOpenedCreateWorkspaceModal(true)}>
                Create workspace
              </Button>
            ),
            textAlign: "right",
            render: (workspace) => (
              <Group gap={8} justify="flex-end" wrap="nowrap">
                {ownedWorkspaceIds.includes(workspace.id) && (
                  <Tooltip label="Delete workspace">
                    <ActionIcon
                      color="brand"
                      variant="subtle"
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
                      onClick={() => {
                        setWorkspace(workspace)
                        setOpenedManageCollaboratorsModal(true)
                      }}
                    >
                      <IconUsers
                        size={16}
                        color="#acf2fa"
                      />
                    </ActionIcon>
                  </Tooltip>
                )}

                <Tooltip label="Annotate">
                  <ActionIcon
                    color="brand"
                    variant="subtle"
                    onClick={() => moveToPage(toSetupUrl(workspace.id))}
                  >
                    <IconPlayerPlay
                      size={16}
                      color="#8ad98a"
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
  const tutorialProgress = useDashboardStore((s) => s.tutorialProgress)
  const setTutorialProgress = useDashboardStore((s) => s.setTutorialProgress)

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

export interface WorkspaceCollaborator {
  access_id: string
  user_id: string
  email: string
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
  const [collaboratorEmails, setCollaboratorEmails] = useState<string[]>([])
  const [inviting, setInviting] = useState(false)

  const form = useForm({
    initialValues: {
      email: "",
    },
  })

  const refreshCollaborators = () => database
    .getWorkspaceCollaboratorEmails(workspace.id)
    .then(emails => {
      setCollaboratorEmails(emails)
      onCollaboratorsChange(emails.length)
    })
    .catch((e) => notify.error("Failed to get collaborators.", e))

  const handleAddCollaborator = (email: string) => {
    if (inviting) {
      return
    }

    setInviting(true)

    database
      .addWorkspaceCollaborator(workspace.id, email)
      .then(() => {
        form.reset()
        notify.success(`Added ${email} as a collaborator.`)
        refreshCollaborators()
      })
      .catch((e) => notify.error(`Failed to add ${email} as a collaborator.`, e))
      .finally(() => setInviting(false))
  }

  const handleRemoveCollaborator = async (email: string) => {
    database
      .removeWorkspaceCollaborator(workspace.id, email)
      .then(() => {
        const emails = collaboratorEmails.filter(c => c !== email)
        setCollaboratorEmails(emails)
        onCollaboratorsChange(emails.length)
        notify.success(`Removed ${email} as a collaborator.`)
      })
      .catch((e) => notify.error(`Failed to remove ${email} as a collaborator.`, e))
  }

  useEffect(() => {
    const f = async () => {
      database
        .getWorkspaceCollaboratorEmails(workspace.id)
        .then(emails => setCollaboratorEmails(emails))
        .catch((e) => notify.error("Failed to get collaborators.", e))
    }

    f()
  }, [workspace.id])

  return (
    <Modal
      opened={openedModal}
      onClose={() => setOpenedModal(false)}
      title="Manage collaborators"
      centered
    >
      <form onSubmit={form.onSubmit((values) => handleAddCollaborator(values.email))}>
        <Grid>
          {collaboratorEmails.map((collaboratorEmail, index) => {
            return (
              <Grid.Col span={12}>
                <Group justify="space-between" wrap="nowrap">
                  <Group justify="flex-start" wrap="nowrap">
                    <Avatar key={index} radius="xl" color="brand">
                      {collaboratorEmail.slice(0, 2)}
                    </Avatar>

                    <Text>
                      {collaboratorEmail}
                    </Text>
                  </Group>

                  <Group justify="flex-end" wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      c="red"
                      onClick={() => confirmDelete({
                        title: <>Are you sure you want to remove {collaboratorEmail}?</>,
                        message: "They will lose access to this workspace. Their existing annotations are kept.",
                        confirmLabel: "Remove",
                        onConfirm: () => handleRemoveCollaborator(collaboratorEmail),
                      })}
                    >
                      <IconTrashX size={16} />
                    </ActionIcon>
                  </Group>
                </Group>
              </Grid.Col>
            )
          })}

          <Grid.Col span={12}>
            <Group>
              <TextInput
                label="Add collaborator"
                placeholder="Enter their email"
                description={
                  <>
                    Collaborators will have full edit access to the
                    workspace <b>{workspace.name}</b>. You can revoke
                    their access at any time. The provided email
                    must be associated with a registered Markup user account.
                  </>
                }
                {...form.getInputProps("email")}
              />

              <Button type="submit" loading={inviting}>
                Invite
              </Button>
            </Group>
          </Grid.Col>
        </Grid>
      </form>
    </Modal>
  )
}

export default WorkspaceTable
