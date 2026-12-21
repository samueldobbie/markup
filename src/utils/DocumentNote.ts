import { database } from "storage/database/Database"

export const DOCUMENT_NOTE_MAX_LENGTH = 10000

const LOCAL_KEY_PREFIX = "markup-document-note:"

// Signed-out visitors can only open the demo workspaces and have no account to
// save against, so their notes are kept in the browser instead.
function loadLocalNote(documentId: string): string {
  try {
    return window.localStorage.getItem(LOCAL_KEY_PREFIX + documentId) ?? ""
  } catch {
    return ""
  }
}

function saveLocalNote(documentId: string, content: string): void {
  if (content === "") {
    window.localStorage.removeItem(LOCAL_KEY_PREFIX + documentId)
  } else {
    window.localStorage.setItem(LOCAL_KEY_PREFIX + documentId, content)
  }
}

export async function loadDocumentNote(documentId: string, userId?: string): Promise<string> {
  return userId ? database.getDocumentNote(documentId, userId) : loadLocalNote(documentId)
}

export async function saveDocumentNote(
  workspaceId: string,
  documentId: string,
  content: string,
  userId?: string,
): Promise<void> {
  const note = content.trim() === "" ? "" : content

  if (userId) {
    await database.setDocumentNote(workspaceId, documentId, userId, note)
  } else {
    saveLocalNote(documentId, note)
  }
}
