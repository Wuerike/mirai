import { appError, type AccessMode, type ChatModel, type Data, type EffortLevel, type Message, type SessionMessageSender } from '@mirai/contracts'
import type { Answer, Ask } from '../sessions/requests'
import type { TimelineEvent } from './translate'
import type { AgentProgram } from './program'
import type { SessionViewOrigin } from '../sessions/sessionViewState'
import type { NativeViewHistory } from '../sessions/importNativeHistory'

export type ProviderRejection = 'quota' | 'context' | 'other'
export class ProviderRejected extends Error {
  constructor(message:string,readonly rejection:ProviderRejection){super(message)}
}
export type ProviderEvent = { threadId: string; turnId?: string; rejection?: ProviderRejection } & (
  | Exclude<TimelineEvent, { kind: 'prompt' }>
  | { kind: 'started'; at: number; initiator?: 'agent' }
  | { kind: 'tool'; requestId: string; callId: string; tool: string; args: Data }
  | { kind: 'disconnected'; text: string; issue?: Message }
  | { kind: 'compacted' }
  | { kind: 'commandsChanged' })
export interface Content {
  text: string
  images?: { mediaType: string; data: string }[]
  sessionMessage?: { operation: string; sender: SessionMessageSender }
}

export function providerMessageText(content: Content) {
  return content.sessionMessage ? JSON.stringify({ miraiSessionMessage: content.sessionMessage }) + '\n\n' + content.text : content.text
}

export interface NativeCommand {
  name:string
  description:string
  argumentHint:string
}

// OpenCode can advertise commands under a nested path inside its commands directory.
const nativeCommandSegment='[a-zA-Z0-9][a-zA-Z0-9_.:-]*'
const nativeCommandPattern=nativeCommandSegment+'(?:/'+nativeCommandSegment+')*'
const nativeCommandName=new RegExp('^'+nativeCommandPattern+'$')
const nativeCommandStart=new RegExp('^/('+nativeCommandPattern+')(?=\\s|$)')
export const isNativeCommandName=(name:unknown):name is string=>typeof name==='string'&&nativeCommandName.test(name)
export const providerCommandName=(text:string)=>nativeCommandStart.exec(text)?.[1]
export interface OpenOptions {
  strictResume?:boolean
  summary?:boolean
  model?:string
  effort?:EffortLevel
  legacyCatalog?:boolean
  catalogProbe?:boolean
  signal?:AbortSignal
}

/** How the session's tool calls are decided: Mirai's policy first, then a card. Without it a session has no tools. */
export interface Permissions {
  mode: AccessMode; mediated: boolean;
  current?: () => ProviderAccess
  ask: (turnId: string | undefined, ask: Ask) => Promise<Answer>
}

export interface ProviderAccess { mode: AccessMode; mediated: boolean; revision?: number }

export function currentAccess(permissions: Permissions): ProviderAccess {
  return permissions.current?.() ?? { mode: permissions.mode, mediated: permissions.mediated }
}

export function accessUnchanged(before: ProviderAccess, after: ProviderAccess) {
  return before.mode === after.mode && before.mediated === after.mediated && before.revision === after.revision
}

export type ProviderId = 'claude' | 'codex' | 'opencode' | 'copilot'

export interface SessionTerminalContext {
  threadId:string
  title:string
  model?:string
  effort?:EffortLevel
}

export interface SessionTerminalPlan {
  /** Provider-verified native conversation, profile, directory and checkpoint. */
  origin: SessionViewOrigin
  program: AgentProgram
  args: string[]
  applyNativePolicy?:()=>Promise<void>
}

/** A transfer can proceed only after the source transport has released its process. */
// The acpx cleanup budget is eight seconds. Allow the Windows host to report process exit afterwards.
export async function awaitAgentExit(closing: void | Promise<void>, timeoutMs=process.platform==='win32'?12000:8000) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([closing,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(appError('agentExitUnconfirmed')),timeoutMs)
    })])
  } finally { clearTimeout(timer) }
}

export interface ChatProvider {
  readonly running:boolean
  readonly openedModel?:{model:string;effort?:EffortLevel}
  readonly supportsSteering?:boolean
  readonly reopenOnAccessChange?:boolean
  open(thread?:string,tools?:Data[],instructions?:string,options?:OpenOptions):Promise<string>
  send(thread:string,content:Content,options?:{priority?:'now';composed?:boolean}):Promise<string>
  sendReviewed?(thread:string,text:string):Promise<string>
  history(thread:string):Promise<Data[]>
  prepareTerminal?(context:SessionTerminalContext):Promise<SessionTerminalPlan>
  readTerminalHistory?(origin:SessionViewOrigin):Promise<NativeViewHistory>
  findHandoffReceipt?(thread:string,marker:string,turnId?:string):Promise<string|undefined>
  interrupt():Promise<void>
  /** Process-backed providers resolve only after their child has exited. */
  close():void|Promise<void>
  setAccess(mode:AccessMode,mediated:boolean,note:string):void|Promise<void>
  toolResult(id:number|string,text:string,success:boolean):void
  models():Promise<ChatModel[]>
  readModelCatalog?(signal:AbortSignal):Promise<ChatModel[]>
  commands():Promise<NativeCommand[]>
  refreshCommands?():Promise<void>
  terminalCommands?():readonly NativeCommand[]
  runCommand?(thread:string,content:Content):Promise<string>
  setModel(model?:string):Promise<void>
  setEffort?(effort?:EffortLevel):Promise<void>
}

export type ProviderFactory = (cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions)=>ChatProvider
export type ProviderRegistry = Partial<Record<ProviderId,ProviderFactory>> & {
  checkInstallation?: (provider:ProviderId,cwd:string)=>Promise<unknown>
  terminalProviders?: readonly ProviderId[]
}
