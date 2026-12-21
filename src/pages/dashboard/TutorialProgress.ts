import { useAuth } from "providers/AuthProvider"
import { EMPTY_TUTORIAL_PROGRESS, TutorialProgress, useDashboardStore } from "storage/state/Dashboard"

// The onboarding checklist of the signed-in user.
export function useTutorialProgress() {
  const userId = useAuth().user?.id
  const tutorialProgress = useDashboardStore((s) => (userId && s.tutorialProgress[userId]) || EMPTY_TUTORIAL_PROGRESS)
  const setUserTutorialProgress = useDashboardStore((s) => s.setTutorialProgress)

  const setTutorialProgress = (progress: TutorialProgress) => {
    if (userId) {
      setUserTutorialProgress(userId, progress)
    }
  }

  return { tutorialProgress, setTutorialProgress }
}
