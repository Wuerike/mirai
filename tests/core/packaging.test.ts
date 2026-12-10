import { expect,test } from 'vitest'
import { packageTarget } from '../../apps/desktop/packaging/targets'

test('pacote Linux inclui Node e módulos nativos para o serviço',()=>{
  expect(packageTarget('x64')).toEqual({platform:'linux',arch:'x64',runtimePackage:'node-linux-x64',binary:'node',
    pty:'@lydell/node-pty-linux-x64',sdk:'@anthropic-ai/claude-agent-sdk-linux-x64'})
  expect(()=>packageTarget('ia32')).toThrow(/Alvo/)
})
