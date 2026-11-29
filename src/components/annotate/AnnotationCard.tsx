import { ActionIcon, Button, Collapse, Tooltip, UnstyledButton } from "@mantine/core"
import { IconChevronDown } from "@tabler/icons-react"
import clsx from "clsx"
import { MouseEvent, ReactNode, useId } from "react"
import classes from "./AnnotationCard.module.css"

const FALLBACK_COLOUR = "#e9ecef"

interface CardProps {
  text: string
  colour?: string
  attributes: Record<string, string>
  expanded: boolean
  onToggle: () => void
  selected?: boolean
  actions: ReactNode
  footer?: ReactNode
}

function AnnotationCard({ text, colour, attributes, expanded, onToggle, selected, actions, footer }: CardProps) {
  const attributesId = useId()
  const names = Object.keys(attributes)
  const hasAttributes = names.length > 0
  const open = expanded && hasAttributes

  return (
    <div
      className={clsx(classes.card, hasAttributes && classes.interactive, selected && classes.selected)}
      style={{ backgroundColor: colour || FALLBACK_COLOUR }}
      onClick={hasAttributes ? onToggle : undefined}
    >
      <div className={classes.header}>
        <div className={classes.text}>
          {text}
        </div>

        <div className={classes.actions}>
          {actions}
        </div>
      </div>

      {hasAttributes && (
        <>
          <UnstyledButton
            className={classes.toggle}
            aria-expanded={open}
            aria-controls={attributesId}
            onClick={(event) => {
              event.stopPropagation()
              onToggle()
            }}
          >
            <IconChevronDown
              size={14}
              stroke={2.5}
              className={clsx(classes.chevron, !open && classes.chevronCollapsed)}
            />
            {names.length} {names.length === 1 ? "attribute" : "attributes"}
          </UnstyledButton>

          <Collapse in={open} id={attributesId}>
            <dl className={classes.attributes}>
              {names.map((name) => (
                <div key={name} style={{ display: "contents" }}>
                  <dt className={classes.attributeName}>
                    {name}
                  </dt>

                  <dd className={classes.attributeValue}>
                    {attributes[name]}
                  </dd>
                </div>
              ))}
            </dl>
          </Collapse>
        </>
      )}

      {footer && (
        <div className={classes.footer}>
          {footer}
        </div>
      )}
    </div>
  )
}

interface ActionProps {
  label: string
  icon: ReactNode
  onClick: () => void
}

function AnnotationCardAction({ label, icon, onClick }: ActionProps) {
  return (
    <Tooltip label={label} withArrow openDelay={300}>
      <ActionIcon
        variant="transparent"
        className={classes.action}
        aria-label={label}
        onClick={(event: MouseEvent) => {
          event.stopPropagation()
          onClick()
        }}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  )
}

interface FooterButtonProps {
  icon: ReactNode
  emphasised?: boolean
  onClick: () => void
  children: ReactNode
}

function AnnotationCardFooterButton({ icon, emphasised, onClick, children }: FooterButtonProps) {
  return (
    <Button
      size="compact-sm"
      variant="transparent"
      fz={13}
      fw={emphasised ? 700 : 500}
      className={classes.footerButton}
      leftSection={icon}
      onClick={(event: MouseEvent) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {children}
    </Button>
  )
}

export { AnnotationCardAction, AnnotationCardFooterButton }
export default AnnotationCard
