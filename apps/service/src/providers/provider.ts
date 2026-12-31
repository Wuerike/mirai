import type { AccessMode, ChatModel, CodexSkill, McpServer, SessionCommandCatalog, Data, EffortLevel, Message, SessionMessageSender } from '@mirai/contracts'
import type { Answer, Ask } from '../sessions/requests'
import type { TimelineEvent } from './translate'
import type { AgentProgram } from './program'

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
  | { kind: 'codexComposerChanged'; panel: 'skills' | 'mcp'; login?: 'complete' | 'failed'; serverName?:string; environmentId?:string }
  | { kind: 'commandsChanged' })
export interface Content {
  text: string
  /** Internal guidance for this turn, separate from the person's text and message receipts. */
  turnInstructions?:string
  images?: { mediaType: string; data: string }[]
  sessionMessage?: { operation: string; sender: SessionMessageSender }
}

export function providerMessageText(content: Content) {
  return content.sessionMessage ? JSON.stringify({ miraiSessionMessage: content.sessionMessage }) + '\n\n' + content.text : content.text
}

export type NativeCommand = SessionCommandCatalog['commands'][number]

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

export type ProviderId = 'claude' | 'codex' | 'opencode' | 'copilot' | 'antigravity'

export interface NativeCommands {
  list(includeSkills?:boolean):Promise<NativeCommand[]>
  refresh?():Promise<void>
  readonly supportsImages:boolean
  /** The session already resolved the catalog. Enforce current access at delivery. */
  execute(thread:string,content:Content):Promise<string>
}

export interface ChatProvider {
  readonly running:boolean
  readonly openedModel?:{model:string;effort?:EffortLevel}
  readonly supportsSteering?:boolean
  readonly reopenOnAccessChange?:boolean
  open(thread?:string,tools?:Data[],instructions?:string,options?:OpenOptions):Promise<string>
  send(thread:string,content:Content,options?:{priority?:'now';composed?:boolean}):Promise<string>
  sendReviewed?(thread:string,text:string,turnInstructions?:string):Promise<string>
  history(thread:string):Promise<Data[]>
  findHandoffReceipt?(thread:string,marker:string,turnId?:string):Promise<string|undefined>
  interrupt():Promise<void>
  /** Process-backed providers resolve only after their child has exited. */
  close():void|Promise<void>
  setAccess(mode:AccessMode,mediated:boolean,note:string):void|Promise<void>
  toolResult(id:number|string,text:string,success:boolean):void
  models():Promise<ChatModel[]>
  createCatalogProbe?():ChatProvider
  /** Disposable catalog sessions with private storage can stay open briefly for effort queries. */
  readonly reusableCatalogProbe?:boolean
  readModelCatalog?(signal:AbortSignal):Promise<ChatModel[]>
  readonly nativeCommands?: NativeCommands
  preparePrompt?(text:string):Promise<string>
  readonly historyRecovery?: {confirmMissing(thread:string):Promise<boolean>}
  mcpServers?():Promise<McpServer[]>
  codexComposer?(action:string,payload:Data):Promise<Data>
  setModel(model?:string):Promise<void>
  setEffort?(effort?:EffortLevel):Promise<void>
}

export type ProviderFactory = (cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,source?:()=>Promise<AgentProgram>)=>ChatProvider
export interface OfflineCatalog {
  skills?:(cwd:string,refresh:boolean)=>Promise<{skills:CodexSkill[];errors:number}>
  mcp?:(cwd:string,mode:AccessMode)=>Promise<{servers:McpServer[];profileOnly:boolean}>
  readonly offersMcpCommand?:boolean
}

export type ProviderRegistry = Partial<Record<ProviderId,ProviderFactory>> & {
  offline?:Partial<Record<ProviderId,OfflineCatalog>>
  checkInstallation?: (provider:ProviderId,cwd:string)=>Promise<AgentProgram|undefined>
}
