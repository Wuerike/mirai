const targets = [
  { platform:'win32', arch:'x64', suffix:'windows-x64.exe' },
  { platform:'linux', arch:'x64', suffix:'linux-x64.deb' },
  { platform:'darwin', arch:'arm64', suffix:'macos-arm64.pkg' },
  { platform:'darwin', arch:'x64', suffix:'macos-x64.pkg' },
]

export function installerFiles(version: string) {
  return targets.map(({ platform, arch, suffix }) => ({ platform, arch, file:`Mirai-${version}-${suffix}` }))
}

export function packageTarget(platform: string, arch: string) {
  if (!targets.some(target => target.platform === platform && target.arch === arch)) {
    throw Error(`Sem distribuição para ${platform} ${arch}`)
  }
  const id = `${platform}-${arch}`
  const runtimePackage = platform === 'darwin' && arch === 'arm64' ? 'node-bin-darwin-arm64'
    : `node-${platform === 'win32' ? 'win' : platform}-${arch}`
  return { id, runtimePackage, binary: platform === 'win32' ? 'node.exe' : 'node',
    pty: '@lydell/node-pty-' + id, duckdb: '@duckdb/node-bindings-' + id }
}

export function servicePackages(target:ReturnType<typeof packageTarget>){
  return ['@lydell/node-pty',target.pty,'@duckdb/node-api','@duckdb/node-bindings',target.duckdb,'zod']
}
