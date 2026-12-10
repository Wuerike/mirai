import { expect,test } from 'vitest'
import { packageTargets } from '../../apps/desktop/packaging/targets'

test('pacote Windows inclui Node e módulos nativos para o serviço e a distribuição Linux',()=>{
  expect(packageTargets('win32','x64')).toEqual([
    {platform:'win32',arch:'x64',runtimePackage:'node-win-x64',binary:'node.exe',pty:'@lydell/node-pty-win32-x64',sdk:'@anthropic-ai/claude-agent-sdk-win32-x64'},
    {platform:'linux',arch:'x64',runtimePackage:'node-linux-x64',binary:'node',pty:'@lydell/node-pty-linux-x64',sdk:'@anthropic-ai/claude-agent-sdk-linux-x64'},
  ])
  expect(packageTargets('darwin','arm64')).toMatchObject([{runtimePackage:'node-bin-darwin-arm64',sdk:'@anthropic-ai/claude-agent-sdk-darwin-arm64',pty:'@lydell/node-pty-darwin-arm64'}])
  expect(()=>packageTargets('linux','ia32')).toThrow(/Alvo/)
})
