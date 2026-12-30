const SCHEMA_TYPES = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'])
const CONSTRAINT_KEYWORDS = new Set(['type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const'])
const ANNOTATION_KEYWORDS = new Set(['description', 'title', 'default', 'examples'])
const ONE_OF_SIBLING_KEYWORDS = ['properties', 'required', 'additionalProperties', 'items', 'enum', 'const']

function isRecord(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === null || Object.getPrototypeOf(prototype) === null
}

function isLosslessJson(value, seen = new Set()) {
  if (value === null) return true
  if (typeof value === 'boolean' || typeof value === 'string') return true
  if (typeof value === 'number') return Number.isFinite(value) && !Object.is(value, -0)
  if (typeof value !== 'object') return false
  if (seen.has(value)) return false
  seen.add(value)
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) return false
      for (let index = 0; index < value.length; index++) {
        if (!Object.hasOwn(value, index) || !isLosslessJson(value[index], seen)) return false
      }
      return Reflect.ownKeys(value).length === value.length + 1
    }
    if (!isRecord(value)) return false
    const keys = Reflect.ownKeys(value)
    if (keys.some(key => typeof key !== 'string')) return false
    for (const key of keys) {
      if (!Object.prototype.propertyIsEnumerable.call(value, key) || !isLosslessJson(value[key], seen)) return false
    }
    return true
  } finally {
    seen.delete(value)
  }
}

function schemaError(message) {
  const error = new TypeError(message)
  error.name = 'JsonSchemaError'
  return error
}

function checkSchemaNode(node, path, seen) {
  if (!isRecord(node)) throw schemaError(`${path} must be a schema object`)
  if (seen.has(node)) throw schemaError(`${path} is circular`)
  seen.add(node)
  try {
    for (const key of Object.keys(node)) {
      if (!CONSTRAINT_KEYWORDS.has(key) && !ANNOTATION_KEYWORDS.has(key)) {
        throw schemaError(`${path}.${key} is not a supported keyword (subset: type/oneOf/properties/required/additionalProperties/items/enum/const + annotations)`)
      }
    }
    for (const key of ANNOTATION_KEYWORDS) {
      if (Object.hasOwn(node, key) && !isLosslessJson(node[key])) throw schemaError(`${path}.${key} annotation must be lossless JSON data`)
    }
    const hasType = Object.hasOwn(node, 'type')
    const hasOneOf = Object.hasOwn(node, 'oneOf')
    if (hasType && hasOneOf) throw schemaError(`${path} cannot declare both type and oneOf`)
    if (!hasType && !hasOneOf) throw schemaError(`${path} must declare type or oneOf`)
    if (hasOneOf) {
      for (const key of ONE_OF_SIBLING_KEYWORDS) {
        if (Object.hasOwn(node, key)) throw schemaError(`${path}.${key} is not supported beside oneOf`)
      }
      if (!Array.isArray(node.oneOf) || node.oneOf.length < 2) throw schemaError(`${path}.oneOf must be an array of at least two schemas`)
      for (let index = 0; index < node.oneOf.length; index++) checkSchemaNode(node.oneOf[index], `${path}.oneOf[${index}]`, seen)
      return
    }
    if (typeof node.type !== 'string' || !SCHEMA_TYPES.has(node.type)) {
      throw schemaError(`${path}.type must be one of ${[...SCHEMA_TYPES].join('/')}`)
    }
    if (node.type === 'object') {
      if (Object.hasOwn(node, 'properties')) {
        if (!isRecord(node.properties)) throw schemaError(`${path}.properties must be an object of schemas`)
        for (const [key, child] of Object.entries(node.properties)) checkSchemaNode(child, `${path}.properties.${key}`, seen)
      }
      if (Object.hasOwn(node, 'required')) {
        if (!Array.isArray(node.required) || node.required.some(entry => typeof entry !== 'string')) {
          throw schemaError(`${path}.required must be an array of strings`)
        }
        const declared = isRecord(node.properties) ? node.properties : {}
        for (const key of node.required) {
          if (!Object.hasOwn(declared, key)) throw schemaError(`${path}.required names "${key}" which is not in properties`)
        }
      }
      if (Object.hasOwn(node, 'additionalProperties') && typeof node.additionalProperties !== 'boolean') {
        throw schemaError(`${path}.additionalProperties must be a boolean`)
      }
    } else {
      for (const key of ['properties', 'required', 'additionalProperties']) {
        if (Object.hasOwn(node, key)) throw schemaError(`${path}.${key} is not supported on type "${node.type}"`)
      }
    }
    if (node.type === 'array') {
      if (Object.hasOwn(node, 'items')) checkSchemaNode(node.items, `${path}.items`, seen)
    } else if (Object.hasOwn(node, 'items')) {
      throw schemaError(`${path}.items is not supported on type "${node.type}"`)
    }
    if (Object.hasOwn(node, 'enum')) {
      if (!Array.isArray(node.enum) || node.enum.length === 0) throw schemaError(`${path}.enum must be a non-empty array of ${node.type} values`)
      if (node.enum.some(entry => !scalarMatches(node.type, entry))) throw schemaError(`${path}.enum must be a non-empty array of ${node.type} values`)
    }
    if (Object.hasOwn(node, 'const') && !scalarMatches(node.type, node.const)) {
      throw schemaError(`${path}.const must be a ${node.type} value`)
    }
  } finally {
    seen.delete(node)
  }
}

function scalarMatches(type, value) {
  switch (type) {
    case 'string': return typeof value === 'string'
    case 'number': return typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
    case 'integer': return typeof value === 'number' && Number.isInteger(value) && !Object.is(value, -0)
    case 'boolean': return typeof value === 'boolean'
    case 'null': return value === null
    default: return false
  }
}

/** Validate the enforced object-rooted JSON Schema subset accepted by workflow agent(). */
export function assertObjectJsonSchema(schema) {
  checkSchemaNode(schema, 'schema', new Set())
  if (schema.type !== 'object') throw schemaError('schema.type must be "object" (structured output is object-rooted)')
}

function validateNode(schema, value, path, errors) {
  if (Object.hasOwn(schema, 'oneOf')) {
    const matches = schema.oneOf.filter(candidate => validateJsonSchemaValue(candidate, value, path).length === 0)
    if (matches.length !== 1) errors.push(`${path} must match exactly one oneOf schema`)
    return
  }
  if (!scalarMatches(schema.type, value) && schema.type !== 'object' && schema.type !== 'array') {
    errors.push(`${path} must be ${schema.type}`)
    return
  }
  if (schema.type === 'object') {
    if (!isRecord(value)) { errors.push(`${path} must be object`); return }
    const properties = schema.properties ?? {}
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}.${key} is required`)
    }
    for (const [key, child] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) validateNode(properties[key], child, `${path}.${key}`, errors)
      else if (schema.additionalProperties === false) errors.push(`${path}.${key} is not allowed`)
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value)) { errors.push(`${path} must be array`); return }
    if (schema.items !== undefined) {
      for (let index = 0; index < value.length; index++) validateNode(schema.items, value[index], `${path}[${index}]`, errors)
    }
  } else {
    if (!scalarMatches(schema.type, value)) { errors.push(`${path} must be ${schema.type}`); return }
    if (schema.enum !== undefined && !schema.enum.includes(value)) errors.push(`${path} must be one of the enum values`)
    if (schema.const !== undefined && !Object.is(value, schema.const)) errors.push(`${path} must equal const`)
  }
}

/** Return human-readable validation errors for a value against an enforced schema. */
export function validateJsonSchemaValue(schema, value, path = 'value') {
  const errors = []
  validateNode(schema, value, path, errors)
  return errors
}
