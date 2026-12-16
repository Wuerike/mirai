import { exec, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { appError, type Data } from '@mirai/contracts'
import type { Chats, ChatSession } from './chats'
import { readyTrees } from './files'
import { wslLocation } from '../providers/program'
import { checkDirectoryScope } from './directory'

const execute = promisify(exec)
const executeFile = promisify(execFile)

export const executeTool = {
  type:'function', name:'mirai_exec',
  description:'Run a shell command in the session directory or a worktree in this activity. In Ask for approval mode, shell commands require approval unless already permitted for the session. For local reads use mirai_file.',
  inputSchema:{type:'object',additionalProperties:false,required:['command'],properties:{
    command:{type:'string',maxLength:32768}, worktreeId:{type:'string'},
  }},
}

export async function sessionExecute(chats: Chats, session: ChatSession, turn: string | undefined, args: Data) {
  checkDirectoryScope(args, ['command','worktreeId'])
  const {command, worktreeId} = args
  if (typeof command !== 'string' || !command.trim() || Buffer.byteLength(command)>32768 || command.includes('\0'))
    throw appError('invalidTerminalInput')
  const tree = () => {
    const selected = readyTrees(chats, session.workspace).find(tree=>tree.id===worktreeId)
    if (!selected) throw appError('worktreeUnavailableInThisActivity')
    return selected
  }
  const cwd = worktreeId === undefined ? session.cwd : tree().path
  await chats.authorizeTool(session,turn,{kind:'approval',tool:'mirai_exec',access:'terminal',input:{command,cwd}})
  if (worktreeId !== undefined && tree().path !== cwd) throw appError('worktreeUnavailableInThisActivity')
  const options={timeout:120_000,maxBuffer:1<<20,windowsHide:true}
  const guest=wslLocation(cwd)
  const operation=guest
    ? executeFile('wsl.exe',['--distribution',guest[1],'--cd',guest[2]?.replaceAll('\\','/')||'/','--exec','/bin/sh','-c',command],options)
    : execute(command,{cwd,...options})
  const output = await operation.then(
    ({stdout,stderr})=>({stdout,stderr,exitCode:0}),
    error=>{
      if (typeof error.code !== 'number') throw error
      return {stdout:String(error.stdout ?? ''),stderr:String(error.stderr ?? ''),exitCode:error.code}
    },
  )
  return JSON.stringify(output)
}
