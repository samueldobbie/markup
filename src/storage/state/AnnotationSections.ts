import { create } from "zustand"
import { persist } from "zustand/middleware"

type CollapsedEntities = Record<string, string[]>

interface AnnotationSectionsStore {
  collapsedEntities: CollapsedEntities
  collapsedSuggestionEntities: CollapsedEntities
  notesExpanded: boolean
  toggleEntity: (workspaceId: string, entity: string) => void
  toggleSuggestionEntity: (workspaceId: string, entity: string) => void
  toggleNotes: () => void
}

function toggle(current: CollapsedEntities, workspaceId: string, entity: string): CollapsedEntities {
  const collapsed = current[workspaceId] ?? []
  const next = collapsed.includes(entity)
    ? collapsed.filter((item) => item !== entity)
    : [...collapsed, entity]
  const updated = { ...current, [workspaceId]: next }

  if (next.length === 0) {
    delete updated[workspaceId]
  }

  return updated
}

export const useAnnotationSectionsStore = create<AnnotationSectionsStore>()(
  persist(
    (set) => ({
      collapsedEntities: {},
      collapsedSuggestionEntities: {},
      notesExpanded: false,
      toggleEntity: (workspaceId, entity) => set((s) => ({
        collapsedEntities: toggle(s.collapsedEntities, workspaceId, entity),
      })),
      toggleSuggestionEntity: (workspaceId, entity) => set((s) => ({
        collapsedSuggestionEntities: toggle(s.collapsedSuggestionEntities, workspaceId, entity),
      })),
      toggleNotes: () => set((s) => ({ notesExpanded: !s.notesExpanded })),
    }),
    { name: "markup-annotation-sections" },
  ),
)
