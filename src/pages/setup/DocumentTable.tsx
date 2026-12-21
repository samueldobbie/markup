import { Group, Button, ActionIcon, Text, FileButton, Tooltip, Card } from "@mantine/core"
import { IconFilePlus, IconTrashX } from "@tabler/icons-react"
import { DataTable } from "mantine-datatable"
import { useEffect, useState } from "react"
import { database, WorkspaceDocumentWithAnnotationCount } from "storage/database/Database"
import notify from "utils/Notifications"
import { confirmDelete } from "utils/ConfirmDelete"
import { parseJsonAnnotations } from "./ParseJsonAnnotations"
import { parseStandoffAnnotations } from "./ParseStandoffAnnotations"
import { SectionProps } from "./Setup"

const PAGE_SIZE = 10
const NAME_BATCH_SIZE = 1000
const MAX_LISTED_NAMES = 3

function listFileNames(names: string[]): string {
  const listed = names.slice(0, MAX_LISTED_NAMES).map((name) => `'${name}'`).join(", ")
  const remaining = names.length - MAX_LISTED_NAMES

  return remaining > 0 ? `${listed} and ${remaining} more` : listed
}

function DocumentTable({ workspace, workspaceStatus, setWorkspaceStatus, canEdit }: SectionProps) {
  const [documents, setDocuments] = useState<WorkspaceDocumentWithAnnotationCount[]>([])
  const [documentCount, setDocumentCount] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [refreshToken, setRefreshToken] = useState(0)

  const refresh = () => setRefreshToken((token) => token + 1)

  const uploadAnnotations = async (documentId: string, file: File) => {
    const format = file.name.split(".").pop()
    const content = await file.text()

    const rawAnnotations = format === "json"
      ? parseJsonAnnotations(content)
      : parseStandoffAnnotations(content)

    await database.addWorkspaceAnnotations(workspace.id, documentId, rawAnnotations)
    notify.success(`${rawAnnotations.length} ${rawAnnotations.length === 1 ? "annotation" : "annotations"} uploaded.`)
  }

  const uploadAnnotationsForDocument = (documentId: string, file: File) => {
    uploadAnnotations(documentId, file)
      .catch((e) => notify.error("Failed to upload annotations.", e))
      .finally(refresh)
  }

  const uploadAnnotationFiles = async (files: File[]) => {
    if (files.length === 0) return

    const skipped: string[] = []
    const failed: string[] = []
    let uploaded = 0

    await Promise.all(files.map(async (file) => {
      try {
        const document = await database.findWorkspaceDocumentForFile(workspace.id, file.name)

        if (!document) {
          skipped.push(file.name)
          return
        }

        await uploadAnnotations(document.id, file)
        uploaded += 1
      } catch (e) {
        console.error(e)
        failed.push(file.name)
      }
    }))

    if (failed.length > 0) {
      notify.error(`Failed to upload annotations from ${listFileNames(failed)}.`)
    }

    if (skipped.length > 0 && uploaded === 0 && failed.length === 0) {
      notify.error(`No annotations were uploaded, as no document matches the name of ${listFileNames(skipped)}. Name each annotation file after its document (e.g. 'note.json' for 'note.txt').`)
    } else if (skipped.length > 0) {
      notify.warning(`Skipped ${skipped.length} ${skipped.length === 1 ? "file" : "files"}, as no document matches the name of ${listFileNames(skipped)}.`)
    }

    refresh()
  }

  const getExistingDocumentNames = async () => {
    const names = new Set<string>()

    for (let from = 0; ; from += NAME_BATCH_SIZE) {
      const batch = await database.getWorkspaceDocumentNames(workspace.id, from, from + NAME_BATCH_SIZE - 1)

      batch.forEach((document) => names.add(document.name))

      if (batch.length < NAME_BATCH_SIZE) {
        return names
      }
    }
  }

  const uploadDocumentFiles = async (files: File[]) => {
    if (files.length === 0) return

    try {
      const takenNames = await getExistingDocumentNames()
      const newFiles: File[] = []
      const duplicates: string[] = []

      files.forEach((file) => {
        if (takenNames.has(file.name)) {
          duplicates.push(file.name)
        } else {
          takenNames.add(file.name)
          newFiles.push(file)
        }
      })

      if (newFiles.length > 0) {
        const insertedDocuments = await database.addWorkspaceDocuments(workspace.id, newFiles)

        notify.success(`${insertedDocuments.length} ${insertedDocuments.length === 1 ? "document" : "documents"} uploaded.`)
      }

      if (duplicates.length > 0) {
        const reason = `a document with the same name already exists: ${listFileNames(duplicates)}.`

        if (newFiles.length === 0) {
          notify.error(`No documents were uploaded, as ${reason}`)
        } else {
          notify.warning(`Skipped ${duplicates.length} ${duplicates.length === 1 ? "file" : "files"}, as ${reason}`)
        }
      }
    } catch (e) {
      notify.error("Failed to upload documents.", e instanceof Error ? e : undefined)
    } finally {
      refresh()
    }
  }

  useEffect(() => {
    setPage(1)
  }, [workspace.id])

  useEffect(() => {
    let cancelled = false
    const from = (page - 1) * PAGE_SIZE

    setLoading(true)

    Promise.all([
      database.getWorkspaceDocumentCount(workspace.id),
      database.getWorkspaceDocumentPageWithAnnotationCounts(workspace.id, from, from + PAGE_SIZE - 1),
    ])
      .then(([count, pageDocuments]) => {
        if (cancelled) return

        const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE))

        setDocumentCount(count)

        if (page > pageCount) {
          setPage(pageCount)
        } else {
          setDocuments(pageDocuments)
        }
      })
      .catch((e) => notify.error("Failed to load documents.", e))
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [page, refreshToken, workspace.id])

  useEffect(() => {
    if (setWorkspaceStatus === undefined || loading) return

    if (documentCount === 0 && workspaceStatus.hasDocument) {
      setWorkspaceStatus({
        ...workspaceStatus,
        hasDocument: false,
      })
    } else if (documentCount > 0 && !workspaceStatus.hasDocument) {
      setWorkspaceStatus({
        ...workspaceStatus,
        hasDocument: true,
      })
    }
  }, [documentCount, loading, workspaceStatus, setWorkspaceStatus])

  return (
    <Card shadow="xs" radius={5}>
      <DataTable
        withTableBorder={false}
        emptyState={canEdit ? "Upload documents to annotate" : "No documents have been added yet"}
        borderRadius={5}
        style={{ minHeight: "500px" }}
        records={documents}
        totalRecords={documentCount}
        fetching={loading}
        recordsPerPage={PAGE_SIZE}
        page={page}
        onPageChange={setPage}
        paginationText={({ from, to, totalRecords }) => `${from}–${to} of ${totalRecords}`}
        rowExpansion={{
          content: (document) => (
            <Text p={20} c="dimmed" mb={20}>
              {document.record.content}
            </Text>
          )
        }}
        columns={[
          {
            accessor: "name",
            title: (
              <Text fz={16} component="div">
                Documents

                <Text fz={13} c="dimmed">
                  Required
                </Text>
              </Text>
            ),
            render: (document) => (
              <>
                <Text>
                  {document.name}
                </Text>

                {document.annotation_count > 0 && (
                  <Text size="sm" c="dimmed">
                    {document.annotation_count} {document.annotation_count === 1 ? "annotation" : "annotations"}
                  </Text>
                )}

                {document.annotation_count === 0 && (
                  <Text size="sm" c="dimmed">
                    No annotations
                  </Text>
                )}
              </>
            ),
          },
          {
            accessor: "actions",
            title: (
              <Group justify="flex-end">
                <FileButton onChange={uploadAnnotationFiles} accept=".json,.ann" multiple key={crypto.randomUUID()}>
                  {(props) => (
                    <Button {...props} variant="light">
                      Upload annotations
                    </Button>
                  )}
                </FileButton>

                {canEdit && (
                  <FileButton onChange={uploadDocumentFiles} accept=".txt" multiple key={crypto.randomUUID()}>
                    {(props) => (
                      <Button {...props}>
                        Upload documents
                      </Button>
                    )}
                  </FileButton>
                )}
              </Group>
            ),
            textAlign: "right",
            render: (document) => (
              <Group gap={8} justify="flex-end" wrap="nowrap">
                <FileButton
                  accept=".json,.ann"
                  onChange={(file) => {
                    if (file) {
                      uploadAnnotationsForDocument(document.id, file)
                    }
                  }}
                >
                  {(props) => (
                    <Tooltip label="Upload existing annotations">
                      <ActionIcon
                        {...props}
                        color="brand"
                        variant="subtle"
                      >
                        <IconFilePlus
                          size={16}
                          color="#0077be"
                        />
                      </ActionIcon>
                    </Tooltip>
                  )}
                </FileButton>

                {canEdit && (
                  <Tooltip label="Delete document">
                    <ActionIcon
                      color="brand"
                      variant="subtle"
                      onClick={(event: any) => {
                        event.stopPropagation()

                        confirmDelete({
                          title: <>Are you sure you want to delete '{document.name}'?</>,
                          message: document.annotation_count > 0
                            ? `This document and its ${document.annotation_count} ${document.annotation_count === 1 ? "annotation" : "annotations"} will be irreversibly deleted for all collaborators.`
                            : "This document will be irreversibly deleted for all collaborators.",
                          onConfirm: () => {
                            database
                              .deleteWorkspaceDocument(document.id)
                              .then(refresh)
                              .catch((e) => notify.error("Failed to delete document.", e))
                          },
                        })
                      }}
                    >
                      <IconTrashX
                        size={16}
                        color="rgb(217 138 138)"
                      />
                    </ActionIcon>
                  </Tooltip>
                )}
              </Group>
            ),
          },
        ]}
      />
    </Card>
  )
}

export default DocumentTable
