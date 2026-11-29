import { ActionIcon, Collapse, Tooltip, UnstyledButton } from "@mantine/core"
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
  onHoverChange?: (hovered: boolean) => void
  actions: ReactNode
  footer?: ReactNode
}

function AnnotationCard({ text, colour, attributes, expanded, onToggle, selected, onHoverChange, actions, footer }: CardProps) {
  const attributesId = useId()
  const names = Object.keys(attributes)
  const hasAttributes = names.length > 0
  const open = expanded && hasAttributes

  return (
    <div
      className={clsx(classes.card, hasAttributes && classes.interactive, selected && classes.selected)}
      style={{ backgroundColor: colour || FALLBACK_COLOUR }}
      onClick={hasAttributes ? onToggle : undefined}
      onMouseEnter={onHoverChange && (() => onHoverChange(true))}
      onMouseLeave={onHoverChange && (() => onHoverChange(false))}
      onFocus={onHoverChange && (() => onHoverChange(true))}
      onBlur={onHoverChange && (() => onHoverChange(false))}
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
                <div key={name} className={classes.attribute}>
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
  tone?: "danger"
  active?: boolean
  onClick: () => void
}

function AnnotationCardAction({ label, icon, tone, active, onClick }: ActionProps) {
  return (
    <Tooltip label={label} position="top-end" withArrow arrowPosition="center" openDelay={300}>
      <ActionIcon
        variant="transparent"
        className={classes.action}
        aria-label={label}
        aria-pressed={active}
        data-tone={tone}
        data-active={active || undefined}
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
  primary?: boolean
  onClick: () => void
  children: ReactNode
}

function AnnotationCardFooterButton({ icon, primary, onClick, children }: FooterButtonProps) {
  return (
    <UnstyledButton
      className={clsx(classes.footerButton, primary && classes.footerButtonPrimary)}
      onClick={(event: MouseEvent) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {icon}
      {children}
    </UnstyledButton>
  )
}

export { AnnotationCardAction, AnnotationCardFooterButton }
export default AnnotationCard
