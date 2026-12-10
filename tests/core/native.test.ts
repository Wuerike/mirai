import { expect,test } from 'vitest'
import { nativeTools } from '../../apps/service/src/environment/native'
import { launchEditor } from '../../apps/service/src/environment/editor'

test('PORT-02 seleciona ferramentas e diretórios dos três alvos nativos',async()=>{
  for(const platform of ['win32','darwin','linux'] as const) {
    const windows=platform==='win32'
    const cwd=windows ? 'C:\\Equipe Mirai\\Meu checkout' : '/Equipe Mirai/Meu checkout'
    const npm='C:\\Pacotes Node',cli=npm+'\\node_modules\\@openai\\codex\\bin\\codex.js'
    const mac='/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'
    const code='C:\\Program Files\\Microsoft VS Code\\Code.exe'
    const env={PATH:windows ? npm : '/usr/bin',ProgramFiles:'C:\\Program Files',SHELL:'/bin/zsh',MIRAI_CLAUDE_PATH:cwd+(windows?'\\claude.exe':'/claude')}
    const runtime=windows ? 'C:\\Mirai\\bin\\node.exe' : '/bin/node'
    const tools=nativeTools(platform,env,path=>[cli,code,mac].includes(path),runtime)
    expect(tools.cwd(cwd)).toBe(cwd)
    expect(()=>tools.cwd('relativo')).toThrow(/absoluto/)
    expect(tools.git).toBe(windows?'git.exe':'git')
    expect(tools.shell).toBe(windows?'powershell.exe':'/bin/zsh')
    expect(tools.codex).toEqual(windows?{file:runtime,args:[cli]}:{file:'codex',args:[]})
    expect(tools.claude).toBe(env.MIRAI_CLAUDE_PATH)
    const calls:unknown[]=[]
    await launchEditor(cwd,'native:'+platform,async(file,args,dir)=>{calls.push([file,args,dir])},tools)
    expect(calls).toEqual([[windows?code:platform==='darwin'?mac:'code',['--new-window',cwd],cwd]])
    await expect(launchEditor(cwd,'native:'+platform,async()=>{throw Object.assign(Error('absent'),{code:'ENOENT'})},tools)).rejects.toThrow(/VS Code não encontrado/)
  }
})
