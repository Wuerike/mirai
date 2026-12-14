export function packageTarget(platform: string, arch: string) {
  if (!(platform === 'darwin' && ['arm64','x64'].includes(arch)) &&
      !(['win32','linux'].includes(platform) && arch === 'x64')) {
    throw Error(`Sem distribuição para ${platform} ${arch}`)
  }
  const id = `${platform}-${arch}`
  const runtimePackage = platform === 'darwin' && arch === 'arm64' ? 'node-bin-darwin-arm64'
    : `node-${platform === 'win32' ? 'win' : platform}-${arch}`
  return { id, runtimePackage, binary: platform === 'win32' ? 'node.exe' : 'node',
    pty: '@lydell/node-pty-' + id, sdk: '@anthropic-ai/claude-agent-sdk-' + id,
    copilot: '@github/copilot-sdk-' + id, duckdb: '@duckdb/node-bindings-' + id,
    koffi: '@koromix/koffi-' + id }
}
