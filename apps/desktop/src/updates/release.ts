function versionParts(version: string) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return
  const parts = version.split('.').map(Number)
  if (parts.every(Number.isSafeInteger)) return parts
}

export function stableVersion(tag: unknown) {
  if (typeof tag !== 'string' || !tag.startsWith('v')) return
  const version = tag.slice(1)
  if (versionParts(version)) return version
}

export type Release = { tag_name:string; draft:boolean; prerelease:boolean }

export function releaseStatus(release: Release, installed: string) {
  const version = stableVersion(release?.tag_name)
  const current = versionParts(installed)
  if (!version || !current || release.draft !== false || release.prerelease !== false) return 'unavailable'
  const next = version.split('.').map(Number)
  const index = next.findIndex((part, i) => part !== current[i])
  return index >= 0 && next[index] > current[index] ? 'newer' : 'current'
}
