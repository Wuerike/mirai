export function packageTarget(arch:string) {
  if(arch!=='x64') throw Error('Alvo de distribuição inválido')
  return {platform:'linux',arch,binary:'node',runtimePackage:'node-linux-x64',
    pty:'@lydell/node-pty-linux-x64',duckdb:'@duckdb/node-bindings-linux-x64',sdk:'@anthropic-ai/claude-agent-sdk-linux-x64'}
}
