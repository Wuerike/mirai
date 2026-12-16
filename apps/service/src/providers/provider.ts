import type { AccessMode, ChatModel, Data, EffortLevel, Message, SessionMessageSender } from '@mirai/contracts'
import type { ToolPolicy } from '../sessions/permissions'
import type { Answer, Ask } from '../sessions/requests'
import type { TimelineEvent } from './translate'

export type ProviderRejection = 'quota' | 'context' | 'other'
export class ProviderRejected extends Error {
  constructor(message:string,readonly rejection:ProviderRejection){super(message)}
}
export type ProviderEvent = { threadId: string; turnId?: string; rejection?: ProviderRejection } & (
  | Exclude<TimelineEvent, { kind: 'prompt' }>
  | { kind: 'started'; at: number; initiator?: 'agent' }
  | { kind: 'tool'; requestId: string; callId: string; tool: string; args: Data }
  | { kind: 'disconnected'; text: string; issue?: Message }
  | { kind: 'compacted' })
export interface Content {
  text: string
  images?: { mediaType: string; data: string }[]
  sessionMessage?: { operation: string; sender: SessionMessageSender }
}

export function providerMessageText(content: Content) {
  return content.sessionMessage ? JSON.stringify({ miraiSessionMessage: content.sessionMessage }) + '\n\n' + content.text : content.text
}
export interface OpenOptions {
  strictResume?:boolean
  summary?:boolean
  resumeAt?:string
  fork?:boolean
  model?:string
  effort?:EffortLevel
  legacyCatalog?:boolean
}

/** How the session's tool calls are decided: Mirai's policy first, then a card. Without it a session has no tools. */
export interface Permissions {
  mode: AccessMode; mediated: boolean; policy: () => ToolPolicy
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

export interface ChatProvider {
  readonly running:boolean
  readonly supportsSteering?:boolean
  open(thread?:string,tools?:Data[],instructions?:string,options?:OpenOptions):Promise<string>
  send(thread:string,content:Content,options?:{priority?:'now';composed?:boolean}):Promise<string>
  sendReviewed?(thread:string,text:string):Promise<string>
  history(thread:string):Promise<Data[]>
  findHandoffReceipt?(thread:string,marker:string,turnId?:string):Promise<string|undefined>
  interrupt():Promise<void>
  close():void
  setAccess(mode:AccessMode,mediated:boolean,note:string):void
  toolResult(id:number|string,text:string,success:boolean):void
  models():Promise<ChatModel[]>
  modelCapabilities?(model:string):Promise<ChatModel|undefined>
  commands():Promise<{name:string;description:string;argumentHint:string}[]>
  setModel(model?:string):Promise<void>
  setEffort?(effort?:EffortLevel):Promise<void>
  rewindFiles(turnId:string,dryRun?:boolean):Promise<{canRewind:boolean;error?:string;filesChanged?:string[]}>
  forkThread?(thread:string,lastMessage:string):Promise<string>
}

export type ProviderFactory = (cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions)=>ChatProvider
export type ProviderRegistry = Partial<Record<ProviderId,ProviderFactory>> & {
  checkInstallation?: (provider:ProviderId,cwd:string)=>Promise<unknown>
}
