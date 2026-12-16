import { RawAnnotation } from "storage/database"

// "<entity> <start> <end>", or "<entity> <start> <end>;<start> <end>" for a span Brat split across lines.
// The entity is everything before the offsets, so names with spaces survive.
const TEXT_BOUND = /^(.+?) (\d+ \d+(?:;\d+ \d+)*)$/

// "<name> <target> [value]". The value is the rest of the row, spaces included.
const ATTRIBUTE = /^(.+?) (T\d+)(?: (.*))?$/

// Brat writes binary attributes without a value.
const BINARY_ATTRIBUTE_VALUE = "true"

function parseStandoffAnnotations(content: string): RawAnnotation[] {
  const annotations = new Map<string, RawAnnotation>()
  const attributeRows = [] as string[]

  for (const line of content.split("\n").map((row) => row.replace(/\r$/, ""))) {
    const [id, ...fields] = line.split("\t")

    if (/^T\d+$/.test(id)) {
      const annotation = parseTextBound(fields[0] ?? "", fields.slice(1).join("\t"))

      if (annotation) {
        annotations.set(id, annotation)
      }
    } else if (/^[AM]\d+$/.test(id)) {
      attributeRows.push(fields.join("\t"))
    }
  }

  for (const row of attributeRows) {
    const match = ATTRIBUTE.exec(row)
    const annotation = match ? annotations.get(match[2]) : undefined

    if (match && annotation) {
      const [, name, , value] = match
      annotation.attributes[name] ??= value || BINARY_ATTRIBUTE_VALUE
    }
  }

  return [...annotations.values()]
}

function parseTextBound(typeAndOffsets: string, text: string): RawAnnotation | null {
  const match = TEXT_BOUND.exec(typeAndOffsets)

  if (!match) {
    return null
  }

  const offsets = match[2]
    .split(";")
    .flatMap((fragment) => fragment.split(" ").map(Number))

  return {
    entity: match[1],
    start_index: Math.min(...offsets),
    end_index: Math.max(...offsets),
    attributes: {} as Record<string, string>,
    text,
  }
}

export { parseStandoffAnnotations }
