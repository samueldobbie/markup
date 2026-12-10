import { describe, expect, it } from "vitest"
import { isValidConfig, parseJsonConfig } from "./ParseJsonConfig"
import { parseStandoffConfig } from "./ParseStandoffConfig"

describe("parseStandoffConfig", () => {
  it("parses entities, entity attributes and global attributes", () => {
    const content = [
      "[entities]",
      "Drug",
      "Dose",
      "",
      "[relations]",
      "Treats Arg1:Drug, Arg2:Condition",
      "",
      "[attributes]",
      "Route Arg:Drug, Value:oral|iv|",
      "Negated Arg:<ENTITY>, Value:yes|no",
      "Unit Arg:Missing, Value:mg",
      "",
      "[events]",
    ].join("\n")

    expect(parseStandoffConfig(content)).toEqual({
      entities: [
        {
          name: "Drug",
          attributes: [{ name: "Route", values: ["oral", "iv"], allowCustomValues: false }],
        },
        { name: "Dose", attributes: [] },
      ],
      globalAttributes: [{ name: "Negated", values: ["yes", "no"], allowCustomValues: false }],
    })
  })

  it("allows custom values for attributes without listed values", () => {
    const content = [
      "[entities]",
      "Drug",
      "",
      "[attributes]",
      "Dose Arg:Drug, Value:",
      "Note Arg:<ENTITY>, Value:",
    ].join("\n")

    expect(parseStandoffConfig(content)).toEqual({
      entities: [
        {
          name: "Drug",
          attributes: [{ name: "Dose", values: [], allowCustomValues: true }],
        },
      ],
      globalAttributes: [{ name: "Note", values: [], allowCustomValues: true }],
    })
  })

  it("matches section headers case-insensitively", () => {
    expect(parseStandoffConfig("[ENTITIES]\nDrug\n").entities).toEqual([
      { name: "Drug", attributes: [] },
    ])
  })

  it("returns an empty config when there are no sections", () => {
    expect(parseStandoffConfig("")).toEqual({ entities: [], globalAttributes: [] })
  })
})

describe("parseJsonConfig and isValidConfig", () => {
  const config = {
    entities: [
      { name: "Drug", attributes: [{ name: "Route", values: ["oral"], allowCustomValues: true }] },
    ],
    globalAttributes: [{ name: "Negated", values: ["yes", "no"], allowCustomValues: false }],
  }

  it("round-trips a valid config", () => {
    const parsed = parseJsonConfig(JSON.stringify(config))

    expect(parsed).toEqual(config)
    expect(isValidConfig(parsed)).toBe(true)
  })

  it("allows custom values for stored attributes without listed values", () => {
    const stored = {
      entities: [
        {
          name: "Drug",
          attributes: [
            { name: "Dose", values: [], allowCustomValues: false },
            { name: "Route", values: ["oral"], allowCustomValues: false },
          ],
        },
      ],
      globalAttributes: [{ name: "Note", values: [], allowCustomValues: false }],
    }

    expect(parseJsonConfig(JSON.stringify(stored))).toEqual({
      entities: [
        {
          name: "Drug",
          attributes: [
            { name: "Dose", values: [], allowCustomValues: true },
            { name: "Route", values: ["oral"], allowCustomValues: false },
          ],
        },
      ],
      globalAttributes: [{ name: "Note", values: [], allowCustomValues: true }],
    })
  })

  it("leaves malformed configs for validation to reject", () => {
    expect(parseJsonConfig("null")).toBeNull()
    expect(isValidConfig(parseJsonConfig(JSON.stringify({ entities: [{ name: "Drug" }] })))).toBe(false)
  })

  it.each([
    ["null", null],
    ["missing entities", { globalAttributes: [] }],
    ["missing globalAttributes", { entities: [] }],
    ["entity without a name", { entities: [{ attributes: [] }], globalAttributes: [] }],
    ["entity without attributes", { entities: [{ name: "Drug" }], globalAttributes: [] }],
    [
      "attribute with non-string values",
      { entities: [], globalAttributes: [{ name: "Dose", values: [10], allowCustomValues: false }] },
    ],
    [
      "attribute without allowCustomValues",
      { entities: [], globalAttributes: [{ name: "Dose", values: [] }] },
    ],
  ])("rejects %s", (_label, value) => {
    expect(isValidConfig(value)).toBe(false)
  })
})
