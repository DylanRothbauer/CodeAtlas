import * as path from '../path.js'
import ts from 'typescript'
import { extensions } from '../inventory.js'

function rules(paths, base, report) {
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) {
    report('Invalid paths map')
    return []
  }
  const entries = []
  for (const [key, targets] of Object.entries(paths)) {
    const [prefix, suffix, ...extra] = key.split('*')
    if (
      extra.length ||
      !Array.isArray(targets) ||
      !targets.length ||
      targets.some((t) => typeof t !== 'string' || t.split('*').length > 2)
    ) {
      report('Unsupported mapping ' + key)
      continue
    }
    entries.push({ prefix, suffix, targets, base })
  }
  return entries.sort(
    (a, b) =>
      Number(b.suffix === undefined) - Number(a.suffix === undefined) ||
      b.prefix.length - a.prefix.length,
  )
}

export function resolver(files, sources, aliases, diagnostics) {
  const configs = new Map()
  const explicit = rules(aliases, '.', (message) =>
    diagnostics.push({ code: 'config', message }),
  )
  for (const [file, text] of files) {
    if (!file.endsWith('.json')) continue
    const report = (message) =>
      diagnostics.push({ code: 'config', path: file, message })
    const { config, error } = ts.parseConfigFileTextToJson(file, text)
    if (error || !config) {
      report('Invalid configuration')
      continue
    }
    if (config.extends || config.references)
      report('Inherited configs and project references are not followed')
    const options = config.compilerOptions ?? {}
    const dir = path.dirname(file)
    const base =
      typeof options.baseUrl === 'string'
        ? path.join(dir, options.baseUrl)
        : undefined
    configs.set(dir, {
      base,
      paths: rules(options.paths ?? {}, base ?? dir, report),
    })
  }
  function lookup(raw) {
    if (path.isAbsolute(raw) || raw.includes('\\')) return
    const file = path.normalize(raw)
    if (sources.has(file)) return file
    if (/\.jsx?$/.test(file)) {
      for (const ext of ['.ts', '.tsx']) {
        const alt = file.replace(/\.jsx?$/, ext)
        if (sources.has(alt)) return alt
      }
    }
    for (const stem of [file, path.join(file, 'index')]) {
      for (const ext of extensions)
        if (sources.has(stem + ext)) return stem + ext
    }
  }
  return (file, spec) => {
    let dir = path.dirname(file)
    if (/^\.{1,2}(\/|$)/.test(spec))
      return { target: lookup(path.join(dir, spec)) }
    while (dir !== '.' && !configs.has(dir)) dir = path.dirname(dir)
    const config = configs.get(dir)
    for (const { prefix, suffix, targets, base } of [
      ...explicit,
      ...(config?.paths ?? []),
    ]) {
      if (
        suffix === undefined
          ? spec !== prefix
          : !spec.startsWith(prefix) ||
            !spec.endsWith(suffix) ||
            spec.length < prefix.length + suffix.length
      )
        continue
      const middle = spec.slice(
        prefix.length,
        spec.length - (suffix?.length ?? 0),
      )
      for (const pattern of targets) {
        if (path.isAbsolute(pattern)) continue
        const target = lookup(
          path.join(
            base,
            pattern.replace('*', () => middle),
          ),
        )
        if (target) return { target }
      }
      return {}
    }
    if (config?.base) {
      const target = lookup(path.join(config.base, spec))
      if (target) return { target }
    }
    const name = spec.match(
      /^(node:[\w.-]+|@[\w.-]+\/[\w.-]+|[a-zA-Z0-9_][\w.-]*)(?:\/[^?#\\:]*)?$/,
    )?.[1]
    return name ? { target: 'npm:' + name, external: true } : {}
  }
}
