import saveAs from "file-saver"
import JSZip from "jszip"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { parseStandoffAnnotations } from "pages/setup/ParseStandoffAnnotations"
import { WorkspaceAnnotation, WorkspaceDocumentName } from "storage/database"
import { exportJsonAnnotations } from "./ExportJsonAnnotations"
import { exportStandoffAnnotations } from "./ExportStandoffAnnotations"

vi.mock("file-saver", () => ({ default: vi.fn() }))
vi.mock("utils/Notifications", () => ({ default: { error: vi.fn(), info: vi.fn() } }))

function annotation(fields: Partial<WorkspaceAnnotation>): WorkspaceAnnotation {
  return {
    id: crypto.randomUUID(),
    created_at: "2026-01-01T00:00:00",
    workspace_id: "workspace",
    document_id: "document",
    entity: "Drug",
    start_index: 0,
    end_index: 0,
    attributes: {},
    text: "",
    user_id: null,
    ...fields,
  }
}

const documents: WorkspaceDocumentName[] = [
  { id: "doc-1", name: "note-1.txt" },
  { id: "doc-2", name: "note-2.txt" },
]

const annotations: WorkspaceAnnotation[][] = [
  [
    annotation({ entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", attributes: { Route: "oral" } }),
    annotation({ entity: "Dose", start_index: 8, end_index: 17, text: "10 mg\tdaily", attributes: {} }),
  ],
  [
    annotation({ entity: "Condition", start_index: 4, end_index: 12, text: "migraine", attributes: { Negated: "no", Severity: "mild" } }),
  ],
]

async function savedZip(): Promise<{ name: string, zip: JSZip }> {
  await vi.waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1))

  const [blob, name] = vi.mocked(saveAs).mock.calls[0] as [Blob, string]

  return { name, zip: await JSZip.loadAsync(await blob.arrayBuffer()) }
}

beforeEach(() => {
  vi.mocked(saveAs).mockClear()
})

describe("exportStandoffAnnotations", () => {
  it("writes one .ann file per document with numbered T and A rows", async () => {
    await exportStandoffAnnotations(documents, annotations)

    const { name, zip } = await savedZip()

    expect(name).toBe("annotations.zip")
    expect(Object.keys(zip.files).sort()).toEqual(["note-1.ann", "note-2.ann"])
    expect(await zip.file("note-1.ann")!.async("string")).toBe([
      "T1\tDrug 0 7\taspirin",
      "A1\tRoute T1 oral",
      "T2\tDose 8 17\t10 mg\tdaily",
      "",
    ].join("\n"))
    expect(await zip.file("note-2.ann")!.async("string")).toBe([
      "T1\tCondition 4 12\tmigraine",
      "A1\tNegated T1 no",
      "A2\tSeverity T1 mild",
      "",
    ].join("\n"))
  })

  it("produces output that the standoff parser reads back", async () => {
    await exportStandoffAnnotations(documents, annotations)

    const { zip } = await savedZip()
    const parsed = parseStandoffAnnotations(await zip.file("note-2.ann")!.async("string"))

    expect(parsed).toEqual([
      {
        entity: "Condition",
        start_index: 4,
        end_index: 12,
        text: "migraine",
        attributes: { Negated: "no", Severity: "mild" },
      },
    ])
  })

  it("round-trips spaces, line breaks and list values without changing them", async () => {
    await exportStandoffAnnotations(
      [documents[0]],
      [[
        annotation({
          entity: "Adverse event",
          start_index: 3,
          end_index: 20,
          text: "10 mg daily\r\nrash",
          attributes: { "Onset time": "2 days", Severity: "very\nmild", Sites: ["left arm", "neck"], Empty: "", Missing: null },
        }),
      ]],
    )

    const { zip } = await savedZip()
    const content = await zip.file("note-1.ann")!.async("string")

    expect(content).toBe([
      "T1\tAdverse event 3 20\t10 mg daily  rash",
      "A1\tOnset time T1 2 days",
      "A2\tSeverity T1 very mild",
      "A3\tSites T1 left arm",
      "A4\tSites T1 neck",
      "",
    ].join("\n"))

    expect(parseStandoffAnnotations(content)).toEqual([
      {
        entity: "Adverse event",
        start_index: 3,
        end_index: 20,
        text: "10 mg daily  rash",
        attributes: { "Onset time": "2 days", Severity: "very mild", Sites: "left arm" },
      },
    ])
  })
})

describe("exportJsonAnnotations", () => {
  it("writes one .json file per document with only the exported fields", async () => {
    await exportJsonAnnotations(documents, annotations)

    const { name, zip } = await savedZip()

    expect(name).toBe("annotations.zip")
    expect(Object.keys(zip.files).sort()).toEqual(["note-1.json", "note-2.json"])
    expect(JSON.parse(await zip.file("note-1.json")!.async("string"))).toEqual([
      { entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", attributes: { Route: "oral" } },
      { entity: "Dose", start_index: 8, end_index: 17, text: "10 mg\tdaily", attributes: {} },
    ])
  })
})

describe("duplicate document names", () => {
  it("gives each document its own file instead of overwriting", async () => {
    await exportJsonAnnotations(
      [{ id: "a", name: "note.txt" }, { id: "b", name: "note.txt" }, { id: "c", name: "NOTE.txt" }],
      [[annotation({ text: "a" })], [annotation({ text: "b" })], [annotation({ text: "c" })]],
    )

    const { zip } = await savedZip()

    expect(Object.keys(zip.files).sort()).toEqual(["NOTE-3.json", "note-2.json", "note.json"])
    expect(JSON.parse(await zip.file("note-2.json")!.async("string"))[0].text).toBe("b")
  })
})

describe("per-annotator export", () => {
  it("writes one folder per annotator with every document, and keeps unattributed annotations apart", async () => {
    await exportJsonAnnotations(
      documents,
      [
        [annotation({ text: "a1", user_id: "user-a" }), annotation({ text: "b1", user_id: "user-b" })],
        [annotation({ text: "legacy", user_id: null }), annotation({ text: "a2", user_id: "user-a" })],
      ],
      [{ id: "user-a", email: "alice@example.com" }, { id: "user-b", email: "bob@example.com" }],
    )

    const { zip } = await savedZip()
    const files = Object.keys(zip.files).filter((name) => !zip.files[name].dir).sort()

    expect(files).toEqual([
      "alice@example.com/note-1.json",
      "alice@example.com/note-2.json",
      "bob@example.com/note-1.json",
      "bob@example.com/note-2.json",
      "unattributed/note-1.json",
      "unattributed/note-2.json",
    ])

    const read = async (name: string) => JSON.parse(await zip.file(name)!.async("string")).map((row: { text: string }) => row.text)

    expect(await read("alice@example.com/note-2.json")).toEqual(["a2"])
    expect(await read("bob@example.com/note-2.json")).toEqual([])
    expect(await read("unattributed/note-2.json")).toEqual(["legacy"])
  })

  it("falls back to the user id when the annotator is no longer a member", async () => {
    await exportStandoffAnnotations(
      [documents[0]],
      [[annotation({ entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", user_id: "gone" })]],
      [],
    )

    const { zip } = await savedZip()

    expect(await zip.file("user-gone/note-1.ann")!.async("string")).toBe("T1\tDrug 0 7\taspirin\n")
  })
})
