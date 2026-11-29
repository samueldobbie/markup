import { create } from "zustand"
import { persist } from "zustand/middleware"

interface AnnotationSectionsStore {
  collapsedEntities: Record<string, string[]>
  toggleEntity: (workspaceId: string, entity: string) => void
}

export const useAnnotationSectionsStore = create<AnnotationSectionsStore>()(
  persist(
    (set) => ({
      collapsedEntities: {},
      toggleEntity: (workspaceId, entity) => set((s) => {
        const collapsed = s.collapsedEntities[workspaceId] ?? []
        const next = collapsed.includes(entity)
          ? collapsed.filter((item) => item !== entity)
          : [...collapsed, entity]
        const collapsedEntities = { ...s.collapsedEntities, [workspaceId]: next }

        if (next.length === 0) {
          delete collapsedEntities[workspaceId]
        }

        return { collapsedEntities }
      }),
    }),
    { name: "markup-annotation-sections" },
  ),
)
