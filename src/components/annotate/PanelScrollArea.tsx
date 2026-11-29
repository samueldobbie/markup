import { ScrollArea, ScrollAreaProps } from "@mantine/core"
import classes from "./PanelScrollArea.module.css"

function PanelScrollArea(props: ScrollAreaProps) {
  return (
    <ScrollArea
      scrollbars="y"
      scrollbarSize={0}
      classNames={{
        root: classes.root,
        content: classes.content,
      }}
      {...props}
    />
  )
}

export default PanelScrollArea
