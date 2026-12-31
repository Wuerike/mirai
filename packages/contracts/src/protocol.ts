import type { Theme } from './themes.ts'
import { isMessage, type Message, appError } from "./messages.ts"
import type { Locale } from './i18n/index.ts'
export * from './messages.ts'
export * from './i18n/index.ts'
export * from './sessionTitle.ts'
export * from './sessionMessage.ts'
export {validateAdvice} from './conflictModel.ts'

export const PROTOCOL_VERSION = 1 as const
// Bump when the desktop requires new service commands or incompatible command semantics.
export const SERVICE_API_REVISION = 46

export function validTerminalReview(text:unknown):text is string{
  if(typeof text!=='string'||!text.trim())return false
  for(const character of text){
    const code=character.charCodeAt(0)
    if((code<32&&code!==9&&code!==10&&code!==13)||(code>=127&&code<=159))return false
  }
  return true
}

export const accessModes = ['ask-for-approval','full-access'] as const
export type AccessMode = typeof accessModes[number]
export function sessionAccessMode(value: unknown, fallback: AccessMode): AccessMode {
  if (value === undefined) return fallback
  for (const mode of accessModes) if (value === mode) return mode
  throw appError('unknownAccessMode')
}

export type Data = Record<string, unknown>
const targetKeys = ['environmentId', 'workspaceId', 'sessionId', 'conversationId', 'turnId', 'projectId', 'worktreeId'] as const
export type Target = { environmentId: string } & Partial<Record<(typeof targetKeys)[number], string>>

export interface SessionCommandContext extends Data {
  provider:ProviderName
  threadId:string|null
  connectionId:string|null
}

export interface SessionCommandCatalog extends Data {
  status:'loading'|'ready'|'empty'
  context:SessionCommandContext
  commands:{name:string;description:string;argumentHint:string;skill?:{path?:string}}[]
}

export interface Command {
  version: typeof PROTOCOL_VERSION
  operationId: string
  target: Target
  action: string
  payload: Data
}
export interface Event {
  sequence: number
  operationId: string
  target: Target
  kind: string
  payload: Data
}
export type Reply = Pick<Command, 'version' | 'operationId' | 'target'> &
  ({ ok: true; result: Data } | { ok: false; error: string; issue?: Message })

export function isRecord(value: unknown): value is Data {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 256 && !/[\r\n]/.test(value)
}
export function isTarget(value: unknown): value is Target {
  return isRecord(value) && isId(value.environmentId) &&
    Object.entries(value).every(([key, id]) => targetKeys.some(field => field === key) && isId(id))
}
function isAction(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/.test(value)
}
export function command(action: string, target: Target, payload: Data = {}, operationId: string = crypto.randomUUID()): Command {
  return parseCommand({ version: PROTOCOL_VERSION, operationId, action, target, payload })
}
export function parseCommand(input: unknown): Command {
  if (!isRecord(input) || input.version !== PROTOCOL_VERSION || !isId(input.operationId) ||
    !isTarget(input.target) || !isAction(input.action) || !isRecord(input.payload)) throw appError('invalidCommandOrIncompatibleVersion')
  return { version: PROTOCOL_VERSION, operationId: input.operationId, target: input.target, action: input.action, payload: input.payload }
}
function correlation(request: Command) {
  return { version: PROTOCOL_VERSION, operationId: request.operationId, target: request.target }
}
export function success(request: Command, result: Data): Reply {
  return { ...correlation(request), ok: true, result }
}
export function failure(request: Command, error: string, issue?: Message): Reply {
  return { ...correlation(request), ok: false, error, ...(issue && {issue}) }
}
export function parseReply(value: unknown, request: Command): Reply {
  if (!isRecord(value) || value.version !== PROTOCOL_VERSION || value.operationId !== request.operationId || !isTarget(value.target))
    throw appError('responseIncompatibleWithTheOperation')
  const target = value.target
  if (targetKeys.some(key => target[key] !== request.target[key])) throw appError('incompatibleResponseTarget')
  if (value.ok === true && isRecord(value.result)) return success(request, value.result)
  if (value.ok === false && typeof value.error === 'string') return failure(request, value.error, isMessage(value.issue) ? value.issue : undefined)
  throw appError('invalidResponse')
}
export function parseEvent(input: unknown): Event {
  if (!isRecord(input) || typeof input.sequence !== 'number' || !Number.isSafeInteger(input.sequence) || input.sequence < 1 ||
      !isId(input.operationId) || !isTarget(input.target) || !isAction(input.kind) || !isRecord(input.payload))
    throw appError('invalidEvent')
  return { sequence: input.sequence, operationId: input.operationId, target: input.target, kind: input.kind, payload: input.payload }
}

export type StreamUpdate = { environmentId: string; connected: boolean; events: Event[]; history?:boolean; error?: string; issue?: Message }

export type UpdateAction = 'check'|'notes'|'defer'|'download'|'cancel'|'install'|'retry'
export type UpdateCheckFailure = 'certificate'|'rate-limit'|'network'|'response'
export type UpdateOutcome = {
  version:string
  result:'success'|'failed'|'denied'|'interrupted'|'mismatch'|'unavailable'|'restart-required'|'timeout'
}
export interface UpdateSnapshot {
  revision:number
  /** Revision at the start of the most recent metadata check. */
  checkRevision?:number
  installed:string
  checkState:'idle'|'checking'|'available'|'current'|'unavailable'|'error'
  checkFailure?:UpdateCheckFailure
  retryAt?:number
  offer?:{appImage?:boolean;offerId:string;platform:string;arch:string;size:number;version:string}
  deferred:boolean
  downloadState:'idle'|'downloading'|'verifying'|'ready'|'failed'
  received:number
  failure?:'integrity'|'network'|'timeout'|'disk'|'space'
  blockers:{turns:number;terminals:number;otherClient:boolean;unknown:boolean}
  preparing:boolean
  prepareError?:'save'|'service'|'helper'
  attempt?:UpdateOutcome
  actions:UpdateAction[]
}

export type FirstUseDisposition='pending'|'existing'|'skipped'|'completed'
export type FirstUseState={status:FirstUseDisposition;autoOpen:boolean}

export interface DesktopApi {
  focusWindow?: () => Promise<void>
  setTitleBarColors?: (background:string, foreground:string, theme:Theme) => Promise<void>
  firstUse?: (legacy?:boolean)=>Promise<FirstUseState>
  finishFirstUse?: (status:'skipped'|'completed')=>Promise<void>
  exportPreferences?: (doc:'settings'|'keys',text:string,operationId:string)=>Promise<PreferenceExportResult>
  exportStatus?: (operationId:string)=>Promise<PreferenceExportResult>
  writeDefaultFiles?: (settings:string,keys:string)=>Promise<void>
  openPreferences?: (settings:string,keys:string,initialize?:boolean)=>Promise<{settings:string,keys:string}>
  savePreferenceFile?: (doc:"settings"|"keys",base:string,next:string)=>Promise<{text:string,conflicts:string[]}>
  savePreferencePair?: (base:Record<"settings"|"keys",string>,next:Record<"settings"|"keys",string>,strict?:boolean)=>Promise<Record<"settings"|"keys",{text:string,conflicts:string[]}>>
  watchPreferences?: (notify:()=>void)=>void
  updates?: {
    snapshot: () => Promise<UpdateSnapshot|undefined>
    act: (action:UpdateAction,offerId?:string,operationId?:string) => Promise<void>
    status: (operationId:string) => Promise<{status:'pending'|'applied'|'rejected'|'unknown'; state:UpdateSnapshot}>
    subscribe: (receive:(state:UpdateSnapshot) => void, onError?:() => void) => () => void
  }
  setMenuBindings?: (bindings:Record<string,string>) => Promise<void>
  ignoreMenuKeys?: (ignore:boolean) => Promise<void>
  runMenuCommand?: (role:string)=>Promise<void>
  menuBindings?: () => Promise<{role:string;label:string;accelerator:string;registered:boolean}[]>
  initialLocale?: Locale
  defaultLocale?: Locale
  setLocale?: (locale: Locale) => Promise<void>
  command: (request: Command) => Promise<Data>
  pickFolders: () => Promise<string[]>
  subscribe: (environmentId: string, after: number, receive: (update: StreamUpdate) => void) => () => void
  /** The absolute paths of the files copied in the system's file manager, empty when the clipboard holds none. */
  clipboardFiles?: () => Promise<string[]>
  /** The absolute path of a file dropped from the system's file manager. */
  pathForFile?: (file: File) => string
}

export type UntitledTab = {kind:'untitled'; target:Target; id:string; number:number}

export type WorkspaceTab =
  | {kind:'session'; target:Target}
  | {kind:'file'; target:Target; path:string}
  | UntitledTab
  | {kind:'terminal'; target:Target; name:string; path:string; terminalId?:string}
  /** A checkout's changes: the whole worktree, or one `file` on one side (`staged`). */
  | {kind:'diff'; target:Target; name:string; path:string; file?:string; staged?:boolean}
  /** A Claude subagent of the target session: `toolUseId` is the Agent call that launched it, `name` its description. */
  | {kind:'subagent'; target:Target; toolUseId:string; name:string}

export function tabKey(tab:WorkspaceTab) {
  const {environmentId,workspaceId,projectId,worktreeId,sessionId}=tab.target
  return JSON.stringify([tab.kind,environmentId,workspaceId,projectId,worktreeId,
    tab.kind==='session' ? sessionId : tab.kind==='file' ? tab.path : tab.kind==='untitled' ? tab.id : tab.kind==='subagent' ? `${sessionId}:${tab.toolUseId}`
      : tab.kind==='diff' ? (tab.file === undefined ? undefined : `${tab.staged ? 'staged' : 'working'}:${tab.file}`) : tab.terminalId])
}

export * from './files.ts'
export * from './git.ts'
export * from './tabLayout.ts'
export * from './resourceMentions.ts'
export * from './codexComposer.ts'
export * from './composerCommands.ts'
export * from './mcp.ts'
export * from './mcpTool.ts'

export const providerNames={claude:'Claude Code',codex:'Codex',opencode:'OpenCode',antigravity:'Google Antigravity',copilot:'GitHub Copilot'} as const
export type ProviderName=keyof typeof providerNames
export const isProviderName=(value:unknown):value is ProviderName=>typeof value==='string' && Object.hasOwn(providerNames,value)

export const effortLevels = ['none','minimal','low','medium','high','xhigh','max','ultra','default'] as const
export type EffortLevel = typeof effortLevels[number]
export const isEffortLevel = (value: unknown): value is EffortLevel => effortLevels.some(level => level === value)

export type ChatConfiguration = { provider: ProviderName; model: string; effort?: EffortLevel }
export const modelCatalogRefreshMs=30*60_000
export const modelCatalogOutdatedMs=24*60*60_000
export type ChatModel = {
  value: string
  displayName: string
  description: string
  efforts?: readonly EffortLevel[]
  defaultEffort?: EffortLevel
  legacy?: boolean
}
export type ChatModelCatalog = {
  provider: ProviderName
  models: ChatModel[]
  current?: string
  currentEffort?: EffortLevel
}
export type CatalogPolicy='snapshot'|'refresh'|'retry'
export type ChatModelCatalogSnapshot=Omit<ChatModelCatalog,'models'>&{
  models?:ChatModel[]
  catalogRevision:string
  catalogConfirmedAt?:number
  effortConfirmedAt?:Record<string,number>
}

/** A failed or stale catalog is not evidence that a saved choice was removed. */
export function unavailableConfiguration(choice:{model?:string|null;effort?:EffortLevel|null},catalog?:ChatModelCatalogSnapshot,status?:AgentClient['status'],now=Date.now()):'agent'|'model'|'effort'|undefined {
  if(status==='missing'||status==='login'||status==='incompatible')return 'agent'
  const fresh=(time:number|undefined)=>time!==undefined&&now>=time&&now-time<modelCatalogRefreshMs
  if(!catalog?.models||!fresh(catalog.catalogConfirmedAt))return
  const explicit=choice.model&&choice.model!=='default'?choice.model:undefined
  const id=explicit??catalog.current??'default'
  const model=catalog.models.find(row=>row.value===id)
  if(explicit&&!model)return 'model'
  if(choice.effort&&choice.effort!=='default'&&model?.efforts&&fresh(catalog.effortConfirmedAt?.[id])&&!model.efforts.includes(choice.effort))return 'effort'
}

export type HandoffMode = 'summary' | 'history'

// Workspaces under either UNC alias use the agents of the named WSL distribution.
export const wslPath=(path:string)=>/^\\\\(?:wsl\$|wsl\.localhost)\\([^\\]+)(.*)$/i.exec(path)

export interface AgentClient {
  id: ProviderName
  status: 'missing' | 'login' | 'ready' | 'incompatible' | 'failed'
  version?: string
  catalogIdentity?: string
}
export interface AgentInventoryState {
  environmentId: string
  generation: number
  status: 'checking' | 'checked' | 'failed'
  clients: AgentClient[]
}
export interface AgentLoginView {
  inputReady:boolean
  lastInputId?:string
  truncated?:boolean
  status: 'running' | 'complete' | 'failed'
  output:string
  cursor:number
  issue?:Message
}

export type {UsageWindow,UsageBalance,SubscriptionUsage} from './usage.ts'

// The confirmed deadline must be both an exact timestamp and a representable Date.
export function maxArchiveDays(now=Date.now()){
  return Math.floor((8.64e15-now)/86400000)
}
export function validArchiveDays(value:unknown,now=Date.now()):value is number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)return false
  return value<=maxArchiveDays(now)&&Number.isSafeInteger(now+value*86400000)
}

export type PreferenceExportResult={status:'saved'|'cancelled'|'failed'|'unknown'|'changed';cause?:string}
