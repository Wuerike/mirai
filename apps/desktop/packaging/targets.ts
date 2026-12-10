export function packageTargets(platform:string,arch:string) {
  if(!['win32','linux','darwin'].includes(platform) || !['arm64','x64'].includes(arch)) throw Error('Alvo de distribuição inválido')
  return (platform==='win32'?['win32','linux']:[platform]).map(platform=>({
    platform,arch,binary:platform==='win32'?'node.exe':'node',
    runtimePackage:platform==='darwin' && arch==='arm64'?'node-bin-darwin-arm64':`node-${platform==='win32'?'win':platform}-${arch}`,
    pty:`@lydell/node-pty-${platform}-${arch}`,sdk:`@anthropic-ai/claude-agent-sdk-${platform}-${arch}`,
  }))
}
