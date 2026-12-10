import { IConfig } from "pages/setup/ConfigTable"

function parseJsonConfig(content: string): IConfig {
  return normalizeConfig(JSON.parse(content))
}

function normalizeConfig(data: any): IConfig {
  if (!data || typeof data !== "object") {
    return data
  }

  const normalized = { ...data }

  if (Array.isArray(data.entities)) {
    normalized.entities = data.entities.map((entity: any) => (
      entity && typeof entity === "object" && Array.isArray(entity.attributes)
        ? { ...entity, attributes: entity.attributes.map(normalizeAttribute) }
        : entity
    ))
  }

  if (Array.isArray(data.globalAttributes)) {
    normalized.globalAttributes = data.globalAttributes.map(normalizeAttribute)
  }

  return normalized
}

function normalizeAttribute(attribute: any): any {
  const hasNoValues = (
    attribute &&
    typeof attribute === "object" &&
    Array.isArray(attribute.values) &&
    attribute.values.length === 0
  )

  if (hasNoValues && attribute.allowCustomValues === false) {
    return { ...attribute, allowCustomValues: true }
  }

  return attribute
}

function isValidConfig(data: any): boolean {
  if (!data || typeof data !== "object") {
    return false
  }
  
  if (!Array.isArray(data.entities) || !data.entities.every(isValidConfigEntity)) {
    return false
  }
  
  if (!Array.isArray(data.globalAttributes) || !data.globalAttributes.every(isValidConfigAttribute)) {
    return false
  }
  
  return true
}

function isValidConfigEntity(data: any): boolean {
  if (!data || typeof data !== "object") {
    return false
  }
  
  if (typeof data.name !== "string") {
    return false
  }
  
  if (!Array.isArray(data.attributes) || !data.attributes.every(isValidConfigAttribute)) {
    return false
  }
  
  return true
}

function isValidConfigAttribute(data: any): boolean {
  if (!data || typeof data !== "object") {
    return false
  }
  
  if (typeof data.name !== "string") {
    return false
  }
  
  if (!Array.isArray(data.values) || !data.values.every((value: any) => typeof value === "string")) {
    return false
  }
  
  if (typeof data.allowCustomValues !== "boolean") {
    return false
  }

  return true
}

export { parseJsonConfig, isValidConfig }
