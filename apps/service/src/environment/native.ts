import { isAbsolute, normalize } from 'node:path'

export function nativeTools(env:NodeJS.ProcessEnv=process.env) {
  return {
    cwd(value:string) {
      if(!isAbsolute(value)) throw Error('Informe um caminho absoluto no ambiente da atividade')
      return normalize(value)
    },
    git:'git',
    gh:'gh',
    shell:env.SHELL || '/bin/sh',
    editor:env.MIRAI_VSCODE_PATH || 'code',
    claude:env.MIRAI_CLAUDE_PATH || undefined,
  }
}
