import { parse } from 'yaml'

export function skillMetadataErrors(source, expectedName) {
  const [prefix, header, body] = source.split(/^---[ \t]*\r?$/m, 3)
  if (prefix !== '' || body === undefined) return ['Cabeçalho YAML ausente ou incompleto']

  let metadata
  try {
    metadata = parse(header)
  } catch (error) {
    return [`YAML inválido — ${error.message}`]
  }

  const errors = []
  if (metadata?.name !== expectedName) errors.push(`O nome da skill precisa corresponder à pasta ${expectedName}`)
  if (typeof metadata?.description !== 'string' || !metadata.description.trim()) {
    errors.push('A descrição da skill precisa conter texto')
  }
  return errors
}
