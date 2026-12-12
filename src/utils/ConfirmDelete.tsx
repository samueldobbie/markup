import { Text } from "@mantine/core"
import { openConfirmModal } from "@mantine/modals"
import { ReactNode } from "react"

interface ConfirmDeleteOptions {
  title: ReactNode
  message: ReactNode
  confirmLabel?: string
  onConfirm: () => void
}

export function confirmDelete({ title, message, confirmLabel = "Delete", onConfirm }: ConfirmDeleteOptions) {
  openConfirmModal({
    title,
    children: (
      <Text size="sm" c="dimmed">
        {message}
      </Text>
    ),
    labels: { confirm: confirmLabel, cancel: "Cancel" },
    confirmProps: { color: "red" },
    onConfirm,
    centered: true,
  })
}
