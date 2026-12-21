import { useParams } from "react-router-dom"
import { Alert, Container, Grid } from "@mantine/core"
import { IconInfoCircle } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { database, Workspace, WorkspaceRole } from "storage/database/Database"
import ConfigTable from "./ConfigTable"
import DocumentTable from "./DocumentTable"
import Header from "./Header"
import GuidelinesTable from "./GuidelinesTable"
import OntologyLinksTable from "./OntologyLinksTable"
import notify from "utils/Notifications"
import InvalidWorkspace from "pages/error/InvalidWorkspace"

interface WorkspaceStatus {
  hasConfig: boolean
  hasDocument: boolean
}

export interface SectionProps {
  workspace: Workspace
  workspaceStatus: WorkspaceStatus
  canEdit: boolean
  setWorkspaceStatus?: (status: WorkspaceStatus) => void
}

function Setup() {
  const { id } = useParams()

  const [invalidWorkspace, setInvalidWorkspace] = useState(false)
  const [workspace, setWorkspace] = useState<Workspace>()
  const [role, setRole] = useState<WorkspaceRole | null>(null)
  const [workspaceStatus, setWorkspaceStatus] = useState({
    hasConfig: false,
    hasDocument: false,
  })

  useEffect(() => {
    if (id === undefined) {
      notify.error("Workspace doesn't exist, or insufficient permissions")
      setInvalidWorkspace(true)
      return
    }

    Promise.all([database.getWorkspace(id), database.getWorkspaceRole(id)])
      .then(([workspaces, role]) => {
        if (workspaces.length === 0) {
          notify.error("Workspace doesn't exist, or insufficient permissions")
          setInvalidWorkspace(true)
        } else {
          setRole(role)
          setWorkspace(workspaces[0])
        }
      })
      .catch(error => {
        notify.error(error)
        setInvalidWorkspace(true)
      })
  }, [id])

  const canEdit = role === "owner" || role === "editor"

  return (
    <>
      {invalidWorkspace &&
        <InvalidWorkspace />
      }

      {!invalidWorkspace &&
        <Container my="md" size="xl">
          {workspace &&
            <Grid>
              <Grid.Col span={12}>
                <Header
                  workspace={workspace}
                  workspaceStatus={workspaceStatus}
                  canEdit={canEdit}
                  onWorkspaceChange={setWorkspace}
                />
              </Grid.Col>

              {role === "annotator" && (
                <Grid.Col span={12}>
                  <Alert icon={<IconInfoCircle size={16} />} title="You are an annotator on this workspace" color="gray">
                    You can annotate its documents, but only the owner and editors can change the
                    workspace setup.
                  </Alert>
                </Grid.Col>
              )}

              <Grid.Col span={{ base: 12, md: 5 }}>
                <Grid>
                  <Grid.Col span={12}>
                    <ConfigTable
                      workspace={workspace}
                      workspaceStatus={workspaceStatus}
                      canEdit={canEdit}
                      setWorkspaceStatus={setWorkspaceStatus}
                    />
                  </Grid.Col>

                  <Grid.Col span={12}>
                    <GuidelinesTable
                      workspace={workspace}
                      workspaceStatus={workspaceStatus}
                      canEdit={canEdit}
                      setWorkspaceStatus={setWorkspaceStatus}
                    />
                  </Grid.Col>

                  <Grid.Col span={12}>
                    <OntologyLinksTable
                      workspace={workspace}
                      workspaceStatus={workspaceStatus}
                      canEdit={canEdit}
                    />
                  </Grid.Col>
                </Grid>
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 7 }}>
                <DocumentTable
                  workspace={workspace}
                  workspaceStatus={workspaceStatus}
                  canEdit={canEdit}
                  setWorkspaceStatus={setWorkspaceStatus}
                />
              </Grid.Col>
            </Grid>
          }
        </Container>
      }
    </>
  )
}

export default Setup
