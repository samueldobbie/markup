import { describe, expect, it } from "vitest"
import { parseJsonAnnotations } from "./ParseJsonAnnotations"
import { parseStandoffAnnotations } from "./ParseStandoffAnnotations"

describe("parseStandoffAnnotations", () => {
  it("parses text-bound annotations and their attributes", () => {
    const content = [
      "T1\tDrug 0 7\taspirin",
      "T2\tDose 8 12\t10mg",
      "A1\tUnit T2 mg",
      "A2\tRoute T1 oral",
    ].join("\n")

    expect(parseStandoffAnnotations(content)).toEqual([
      { entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", attributes: { Route: "oral" } },
      { entity: "Dose", start_index: 8, end_index: 12, text: "10mg", attributes: { Unit: "mg" } },
    ])
  })

  it("keeps spaces in entity names, text, attribute names and attribute values", () => {
    const content = [
      "T1\tAdverse event 0 21\tsevere  headache\tnow ",
      "A1\tOnset time T1 2 days after T2 dose",
    ].join("\n")

    expect(parseStandoffAnnotations(content)).toEqual([
      {
        entity: "Adverse event",
        start_index: 0,
        end_index: 21,
        text: "severe  headache\tnow ",
        attributes: { "Onset time": "2 days after T2 dose" },
      },
    ])
  })

  it("reads entity names that end in a number", () => {
    expect(parseStandoffAnnotations("T1\tStage 2 10 15\tgrade")).toEqual([
      { entity: "Stage 2", start_index: 10, end_index: 15, text: "grade", attributes: {} },
    ])
  })

  it("spans the whole of a span Brat split into fragments", () => {
    expect(parseStandoffAnnotations("T1\tDose 4 9;10 15\t10 mg daily")).toEqual([
      { entity: "Dose", start_index: 4, end_index: 15, text: "10 mg daily", attributes: {} },
    ])
  })

  it("reads binary attributes, attributes listed first and repeated attributes", () => {
    const content = [
      "A1\tNegated T1",
      "T1\tCondition 0 8\tmigraine",
      "A2\tRoute T1 oral",
      "A3\tRoute T1 iv",
      "M4\tSeverity T1 mild",
    ].join("\n")

    expect(parseStandoffAnnotations(content)).toEqual([
      {
        entity: "Condition",
        start_index: 0,
        end_index: 8,
        text: "migraine",
        attributes: { Negated: "true", Route: "oral", Severity: "mild" },
      },
    ])
  })

  it("ignores attributes that point at unknown annotations", () => {
    const content = "T1\tDrug 0 7\taspirin\nA1\tUnit T9 mg"

    expect(parseStandoffAnnotations(content)).toEqual([
      { entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", attributes: {} },
    ])
  })

  it("handles CRLF line endings, blank lines and unsupported rows", () => {
    const content = "T1\tDrug 0 7\taspirin\r\n\r\nR1\tTreats Arg1:T1 Arg2:T2\r\n#1\tAnnotatorNotes T1\tnote\r\nT2\tDrug\tbroken\r\n"

    expect(parseStandoffAnnotations(content)).toEqual([
      { entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", attributes: {} },
    ])
  })

  it("returns nothing for empty input", () => {
    expect(parseStandoffAnnotations("")).toEqual([])
  })
})

describe("parseJsonAnnotations", () => {
  it("parses an array of annotations", () => {
    const annotations = [
      { entity: "Drug", start_index: 0, end_index: 7, text: "aspirin", attributes: { Route: "oral" } },
    ]

    expect(parseJsonAnnotations(JSON.stringify(annotations))).toEqual(annotations)
  })

  it("throws on invalid JSON", () => {
    expect(() => parseJsonAnnotations("{not json")).toThrow(SyntaxError)
  })
})
