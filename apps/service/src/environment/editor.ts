import { appError } from "@mirai/contracts"
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { nativeTools } from './native'

async function start(executable:string,args:string[],cwd:string) {
  await promisify(execFile)(executable,args,{cwd,timeout:60000})
}

export async function launchEditor(path:string,launch = start,tools=nativeTools(),file?:string) {
  path=tools.cwd(path)
  try { await launch(tools.editor,['--new-window',path,...(file ? [tools.cwd(file)] : [])],path) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw appError('vsCodeWasNotFoundInTheActivity')
    throw error
  }
  return {path}
}
