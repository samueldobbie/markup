import { create } from "zustand"
import { persist } from "zustand/middleware"

export interface TutorialProgress {
  readDocs: boolean
  createWorkspace: boolean
  exploreOntologies: boolean
}

export const EMPTY_TUTORIAL_PROGRESS: TutorialProgress = {
  readDocs: false,
  createWorkspace: false,
  exploreOntologies: false,
}

interface DashboardStore {
  showTutorial: boolean
  // Keyed by user id, so accounts sharing a browser keep separate checklists.
  tutorialProgress: Record<string, TutorialProgress>
  setShowTutorial: (showTutorial: boolean) => void
  setTutorialProgress: (userId: string, tutorialProgress: TutorialProgress) => void
}

export const useDashboardStore = create<DashboardStore>()(
  persist(
    (set) => ({
      showTutorial: true,
      tutorialProgress: {},
      setShowTutorial: (showTutorial) => set({ showTutorial }),
      setTutorialProgress: (userId, tutorialProgress) => set((s) => ({
        tutorialProgress: { ...s.tutorialProgress, [userId]: tutorialProgress },
      })),
    }),
    {
      name: "markup-dashboard",
      version: 1,
      // Version 0 stored a single checklist shared by every account in the
      // browser. It can't be attributed to a user, so it is dropped.
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<DashboardStore>

        return (version < 1 ? { ...state, tutorialProgress: {} } : state) as DashboardStore
      },
    },
  ),
)
