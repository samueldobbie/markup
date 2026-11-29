import { Collapse, Grid, Group, Text, UnstyledButton } from "@mantine/core"
import { IconChevronDown } from "@tabler/icons-react"
import { ReactNode } from "react"

interface Props {
  id: string
  entity: string
  count: number
  expanded: boolean
  onToggle: () => void
  children: ReactNode
}

function EntitySection({ id, entity, count, expanded, onToggle, children }: Props) {
  return (
    <div style={{ marginBottom: 12 }}>
      <Grid.Col span={12} pb={2}>
        <UnstyledButton
          w="100%"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={onToggle}
        >
          <Group gap={6} wrap="nowrap">
            <IconChevronDown
              size={16}
              style={{
                flexShrink: 0,
                transform: expanded ? undefined : "rotate(-90deg)",
                transition: "transform 150ms ease",
              }}
            />

            <Text fz={16} fw={500} truncate>
              {entity}
            </Text>

            <Text fz={16} c="dimmed" style={{ flexShrink: 0 }}>
              ({count})
            </Text>
          </Group>
        </UnstyledButton>
      </Grid.Col>

      <Collapse in={expanded} id={id}>
        {children}
      </Collapse>
    </div>
  )
}

export default EntitySection
