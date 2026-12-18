function segments(value) {
  const absolute = value.startsWith('/')
  const result = []
  for (const part of value.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (result.length && result.at(-1) !== '..') result.pop()
      else if (!absolute) result.push(part)
    } else result.push(part)
  }
  return { absolute, result }
}

export function normalize(value) {
  const { absolute, result } = segments(value)
  if (absolute && !result.length) return '/'
  const normalized = result.join('/') || '.'
  return absolute ? '/' + normalized : normalized
}

export function join(...values) {
  return normalize(values.filter(Boolean).join('/'))
}

export function dirname(value) {
  const normalized = normalize(value).replace(/\/+$/, '')
  const slash = normalized.lastIndexOf('/')
  if (slash < 0) return '.'
  if (slash === 0) return '/'
  return normalized.slice(0, slash)
}

export function basename(value) {
  return normalize(value).split('/').at(-1)
}

export function extname(value) {
  const name = basename(value)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot)
}

export function isAbsolute(value) {
  return value.startsWith('/')
}
