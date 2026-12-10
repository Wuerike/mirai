import { expect,test } from 'vitest'
import { nativeTools } from '../../apps/service/src/environment/native'
import { launchEditor } from '../../apps/service/src/environment/editor'

test('PORT-02 seleciona ferramentas e diretórios do ambiente Linux',async()=>{
  const cwd='/Equipe Mirai/Meu checkout'
  const env={SHELL:'/bin/zsh',MIRAI_CLAUDE_PATH:cwd+'/claude',MIRAI_VSCODE_PATH:'/opt/code'}
  const tools=nativeTools(env)
  expect(tools.cwd(cwd)).toBe(cwd)
  expect(()=>tools.cwd('relativo')).toThrow(/absoluto/)
  expect(tools.git).toBe('git')
  expect(tools.shell).toBe('/bin/zsh')
  expect(tools.claude).toBe(env.MIRAI_CLAUDE_PATH)
  const calls:unknown[]=[]
  await launchEditor(cwd,async(file,args,dir)=>{calls.push([file,args,dir])},tools)
  expect(calls).toEqual([['/opt/code',['--new-window',cwd],cwd]])
  await expect(launchEditor(cwd,async()=>{throw Object.assign(Error('absent'),{code:'ENOENT'})},tools)).rejects.toThrow(/VS Code não encontrado/)
  expect(nativeTools({}).editor).toBe('code')
})
