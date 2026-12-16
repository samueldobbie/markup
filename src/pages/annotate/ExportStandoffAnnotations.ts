import { WorkspaceAnnotation, WorkspaceAnnotator, WorkspaceDocumentName } from "storage/database"
import { buildExportFiles, saveAsZip } from "./ExportZip"

async function exportStandoffAnnotations(
  documents: WorkspaceDocumentName[],
  annotations: WorkspaceAnnotation[][],
  annotators?: WorkspaceAnnotator[],
): Promise<void> {
  saveAsZip(buildExportFiles(documents, annotations, ".ann", (rows) => buildExportRows(rows).join(""), annotators))
}

function buildExportRows(annotations: WorkspaceAnnotation[]): string[] {
  const rows = [] as string[]

  let annotationId = 1
  let attributeId = 1

  const addAnnotationRow = (annotation: WorkspaceAnnotation) => {
    const { entity, start_index, end_index, text } = annotation
    rows.push(`T${annotationId}\t${singleLine(entity)} ${start_index} ${end_index}\t${singleLine(text)}\n`)
  }

  const addAttributeRows = (annotation: WorkspaceAnnotation) => {
    Object.entries(annotation.attributes ?? {}).forEach(([name, value]) => {
      attributeValues(value).forEach((item) => {
        rows.push(`A${attributeId}\t${singleLine(name)} T${annotationId} ${singleLine(item)}\n`)
        attributeId++
      })
    })
  }

  annotations.forEach((annotation: WorkspaceAnnotation) => {
    addAnnotationRow(annotation)
    addAttributeRows(annotation)
    annotationId++
  })

  return rows
}

function attributeValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value]

  return values
    .filter((item) => item !== null && item !== undefined && item !== "")
    .map((item) => typeof item === "object" ? JSON.stringify(item) : String(item))
}

// Each row must stay on one line. Swapping line breaks for spaces keeps the length, so offsets still match.
function singleLine(value: string): string {
  return value.replace(/\r\n|\r|\n/g, (lineBreak) => " ".repeat(lineBreak.length))
}

export { exportStandoffAnnotations }
