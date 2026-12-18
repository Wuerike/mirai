import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { command, isEffortLevel, isRecord, type CodexMcpServer, type CodexPanel, type CodexSkill, type Data,
  type SubscriptionUsage, type TextKey } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { modeLabels } from '../sessions/AccessModePicker'
import { t } from '../settings/text'
import { MenuButton } from '../ui/Menu'
import { clock, formats } from '../ui/format'
import { errorText } from '../ui/useAction'
import { requestCodex, type SkillCatalog } from './useCodexComposer'

const panelTitles = {mcp: 'codexMcp', skills: 'codexSkills', status: 'codexStatus'} as const
const panelDescriptions = {mcp: 'codexMcpHint', skills: 'codexSkillsHint', status: 'codexStatusHint'} as const
const origins = {
  all: {label:'codexSkillScopes',icon:'filter'},
  repo: {label:'codexSkillProject',icon:'folder'},
  user: {label:'codexSkillUser',icon:'user'},
  system: {label:'codexSkillSystem',icon:'settings'},
  admin: {label:'codexSkillAdmin',icon:'shield'},
  plugin: {label:'codexSkillPlugin',icon:'plug'},
} as const
type SkillOrigin = keyof typeof origins
const originChoices = Object.keys(origins) as SkillOrigin[]
const skillOrigin = (skill: CodexSkill) => skill.plugin ? 'plugin' : skill.scope

export function SkillOriginIcon({skill}: {skill: CodexSkill}) {
  const origin = skillOrigin(skill)
  if (!origin) return null
  const option = Object.hasOwn(origins, origin) ? origins[origin as SkillOrigin] : undefined
  const label = option ? t(option.label) : origin
  return <span className="codex-skill-origin" role="img" aria-label={label} title={label}>
    <Icon name={option?.icon ?? 'circle'}/>
  </span>
}

type OpenPanel = {panel: CodexPanel; reconnect?: boolean}
export function CodexPanels({open, session, catalog, close, insert}: {
  open: OpenPanel; session: Session; catalog: SkillCatalog; close: () => void; insert: (skill: CodexSkill) => void
}) {
  const panel = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLElement>(open.panel === 'skills' ? 'input[type=search]' : '.codex-close')?.focus()
  }, [open.panel])
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && panel.current && !panel.current.contains(event.target)) close()
    }
    function dismissOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector(':popover-open, dialog:modal')) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', dismissOnEscape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', dismissOnEscape, true)
    }
  }, [close])
  const title = t(panelTitles[open.panel])
  return <dialog open ref={panel} className={`codex-panel codex-${open.panel}`} aria-label={title}
    onKeyDown={event => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && (event.repeat || event.target instanceof HTMLInputElement)) event.preventDefault()
    }}>
    <header><div><h2>{title}</h2><small>{t(panelDescriptions[open.panel])}</small></div>
      <button type="button" className="icon-button codex-close" aria-label={t('close')} onClick={close}><Icon name="close"/></button>
    </header>
    {open.panel === 'skills' ? <Skills catalog={catalog} insert={insert}/> :
      open.panel === 'mcp' ? <Mcp session={session} reconnect={open.reconnect}/> : <Status session={session}/>}
  </dialog>
}

function Footer({message, children}: {message?: string; children?: ReactNode}) {
  return <footer><small role="status">{message}</small><div>{children}</div></footer>
}

function PanelLoading() {
  return <div className="codex-loading" role="status"><Icon name="refresh"/>{t('loading')}</div>
}

function Skills({catalog, insert}: {catalog: SkillCatalog; insert: (skill: CodexSkill) => void}) {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<SkillOrigin>('all')
  const [path, setPath] = useState<string>()
  const [copied, setCopied] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const filter = query.trim().toLowerCase()
  const visible = catalog.skills.filter(item => (scope === 'all' || skillOrigin(item) === scope) &&
    (item.name+' '+item.description).toLowerCase().includes(filter))
  const selected = visible.find(item => item.path === path)
  function navigate(event: KeyboardEvent, index: number) {
    if (event.nativeEvent.isComposing) return
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      if (!visible.length) return
      event.preventDefault()
      const next = index < 0 ? event.key === 'ArrowDown' ? 0 : visible.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) search.current?.focus()
      else list.current?.querySelectorAll<HTMLButtonElement>('[role=option]')[Math.min(next, visible.length - 1)]?.focus()
    } else if (index >= 0 && event.key === 'Enter') {
      event.preventDefault()
      if (event.repeat) return
      const skill = visible[index]
      if (selected === skill) insert(skill)
      else {setPath(skill.path);setCopied(false)}
    }
  }
  const originLabel = t('codexSkillScope')
  const selectedOrigin = origins[scope]
  const initialLoading = catalog.loading && catalog.updated===undefined
  const footer = initialLoading ? undefined : catalog.loading ? t('refreshing') :
    catalog.updated!==undefined ? t('codexSkillCount', visible.length)+' · '+t('readOn')+' '+clock(catalog.updated) : undefined
  return <>
    <div className="codex-filter">
      <input type="search" ref={search} aria-label={t('codexSkillSearch')} placeholder={t('codexSkillSearch')}
        value={query} onChange={event => {setQuery(event.target.value);setPath(undefined)}} onKeyDown={event => navigate(event, -1)}/>
      <MenuButton label={originLabel} buttonLabel={originLabel+' · '+t(selectedOrigin.label)}
        className="codex-skill-origin-filter" menuClassName="codex-skill-origins"
        button={<><Icon name={selectedOrigin.icon}/><span>{t(selectedOrigin.label)}</span><Icon name="chevron"/></>}>
        {close => originChoices.map(origin => <button type="button" key={origin} role="option" aria-selected={scope===origin}
          onClick={() => {setScope(origin);setPath(undefined);close()}}>
          <Icon name={origins[origin].icon}/>{t(origins[origin].label)}
        </button>)}
      </MenuButton>
    </div>
    {(catalog.error || !!catalog.errors) && <p className="codex-note" role="status">{catalog.error ?? t('codexSkillErrors',catalog.errors)}</p>}
    {initialLoading ? <PanelLoading/> : catalog.updated!==undefined && <div className="codex-split">
      <div ref={list} className="codex-list" role="listbox" aria-label={t('codexSkills')}>
        {visible.map((skill,index) => <button type="button" role="option" key={skill.path} aria-selected={selected===skill}
          onClick={() => {setPath(skill.path);setCopied(false)}} onKeyDown={event => navigate(event,index)}>
          <strong className="codex-skill-name"><span>{skill.name}</span><SkillOriginIcon skill={skill}/></strong>
        </button>)}
        {!visible.length && <p className="codex-note">{t('codexSkillEmpty')}</p>}
      </div>
      <div className="codex-detail" aria-live="polite">
        {selected ? <>
          <h3 className="codex-skill-name"><span>{selected.name}</span><SkillOriginIcon skill={selected}/></h3>
          <p>{selected.description}</p><code>{selected.path}</code>
          <div className="codex-actions">
            <button type="button" className="codex-primary" aria-label={t('codexSkillInsert')} onClick={() => insert(selected)}>{t('codexSkillInsert')} <kbd>Enter</kbd></button>
            <button type="button" onClick={() => void navigator.clipboard.writeText(selected.path).then(() => setCopied(true))}>{t(copied?'copied':'copyPath')}</button>
          </div>
        </> : visible.length > 0 && <p className="codex-note">{t('codexSkillDetails')}</p>}
      </div>
    </div>}
    <Footer message={footer}><button type="button" disabled={catalog.loading} onClick={() => void catalog.refresh()}>{t(catalog.error||catalog.errors?'retryQuery':'refresh')}</button></Footer>
  </>
}

function useSnapshot(load: () => Promise<Data>, revision?: number) {
  const [value, setValue] = useState<Data>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++generation.current
    setBusy(true)
    setError('')
    try {
      const result = await load()
      if (id === generation.current) setValue(result)
    } catch (cause) {
      if (id === generation.current) setError(errorText(cause))
    } finally {
      if (id === generation.current) setBusy(false)
    }
  }, [load])
  useEffect(() => {
    const timer = setTimeout(() => {void refresh()}, revision ? 150 : 0)
    return () => {clearTimeout(timer);generation.current++}
  }, [refresh, revision])
  return {value, busy, error, refresh}
}

const states: Record<string, TextKey> = {connected:'codexMcpConnected', starting:'codexMcpStarting', notStarted:'codexMcpNotStarted',
  authenticationRequired:'codexMcpAuth', failed:'codexMcpFailed', cancelled:'codexMcpCancelled', disabled:'codexMcpDisabled'}
function McpServerName({server}: {server: CodexMcpServer}) {
  const label = t(states[server.state??'']??'codexMcpUnknown')
  return <span className="codex-mcp-name">
    <span className="codex-mcp-dot" data-state={server.state} role="img" aria-label={label} title={label}/>
    <span>{server.name}</span>
  </span>
}
const serverKey = (server: CodexMcpServer) => JSON.stringify([server.name,server.environmentId])
type McpTab = 'tools' | 'resources' | 'config'
const tabs = {tools:'tools',resources:'codexMcpResources',config:'codexMcpConfig'} as const

function Mcp({session, reconnect}: {session: Session; reconnect?: boolean}) {
  const target = useRef(session.target)
  target.current = session.target
  const load = useCallback(() => requestCodex(target.current, 'mcp.list'), [])
  const changed = session.events.findLast(event => event.kind==='chat.codexComposer.changed' && event.payload.panel==='mcp')
  const revision = changed?.sequence
  const {value, busy, error: loadError, refresh} = useSnapshot(load, revision)
  const [key, setKey] = useState<string>()
  const [tab, setTab] = useState<McpTab>('tools')
  const reconnectOnOpen = useRef(reconnect===true)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [link, setLink] = useState<{key:string;url:string;after:number}>()
  const [result, setResult] = useState<{key:string; text:string}>()
  const servers = Array.isArray(value?.servers) ? value.servers as CodexMcpServer[] : []
  const server = servers.find(item => serverKey(item)===key) ?? servers[0]
  const select = (item: CodexMcpServer) => {setKey(serverKey(item));setTab('tools');setResult(undefined)}
  const context = value?.context
  const act = useCallback(async (action: string, payload: Data = {}, display?: string) => {
    if (working || !isRecord(context)) return
    setWorking(true);setNote('');setError('')
    try {
      const response = await requestCodex(target.current, action, {name:server?.name,environmentId:server?.environmentId,connectionId:context.connectionId,...payload})
      if (action==='mcp.login' && server && typeof response.url==='string') setLink({key:serverKey(server),url:response.url,after:revision??0})
      else if (display) {
        const {context: _context, ...value} = response
        setResult({key:display,text:JSON.stringify(value,null,2)})
      } else {
        setNote(t('codexMcpReloaded'))
        await refresh()
      }
    } catch (cause) {
      setError(errorText(cause))
      if (action==='mcp.reload') await refresh()
    }
    finally {setWorking(false)}
  }, [working, context, server, revision, refresh])
  useEffect(() => {
    if (!reconnectOnOpen.current || busy || !context) return
    reconnectOnOpen.current = false
    void act('mcp.reload')
  }, [act, busy, context])
  function reload() {
    if (context&&!loadError) void act('mcp.reload')
    else void refresh()
  }
  const initialLoading = busy && !value
  const loginEvent = link ? session.events.findLast(event => event.sequence>link.after && event.kind==='chat.codexComposer.changed' &&
    event.payload.panel==='mcp' && !!event.payload.login) : undefined
  const login = loginEvent?.payload.login==='complete' ? t('codexMcpLoginComplete') :
    loginEvent?.payload.login==='failed' ? t('codexMcpLoginFailed') : ''
  const selectedKey = server && serverKey(server)
  return <>
    {error && <p className="codex-note" role="alert">{error}</p>}
    {loadError && <p className="codex-note" role="alert">{loadError}</p>}
    {initialLoading ? <PanelLoading/> : server ? <div className="codex-split">
      <div className="codex-list" role="listbox" aria-label={t('codexMcp')}>
        {servers.map(item => <button key={serverKey(item)} type="button" role="option" aria-selected={server===item} onClick={() => select(item)}
          onKeyDown={event => {
            if (!['ArrowDown','ArrowUp'].includes(event.key)) return
            event.preventDefault()
            const neighbor = event.key==='ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling
            if (neighbor instanceof HTMLButtonElement) neighbor.focus()
          }}>
          <strong><McpServerName server={item}/></strong>
        </button>)}
      </div>
      <div className="codex-detail">
        <h3><McpServerName server={server}/></h3>
        {server.origin && <small>{server.origin}</small>}
        {server.error && <p role="status">{server.error}</p>}
        <div className="codex-actions">
          {server.state==='failed' && <button type="button" disabled={working||busy} onClick={reload}>{t('codexMcpReconnect')}</button>}
          {(server.state==='authenticationRequired' || server.auth==='oAuth' || server.auth==='notLoggedIn') &&
            <button type="button" disabled={working} onClick={() => void act('mcp.login')}>{t('codexMcpLogin')}</button>}
          {link && link.key===selectedKey && !login && <a href={link.url} target="_blank" rel="noreferrer">{t('codexMcpOpenLogin')}</a>}
        </div>
        <fieldset className="codex-tabs" aria-label={t('codexMcpConfig')}>
          {(Object.keys(tabs) as McpTab[]).map(item => <button key={item} type="button" aria-pressed={tab===item}
            onClick={() => {setTab(item);setResult(undefined)}}>{t(tabs[item])}</button>)}
        </fieldset>
        {tab==='config' ? <>
          <dl className="codex-facts">
            <dt>{t('codexMcpOrigin')}</dt><dd>{server.plugin || (server.editable?t('codexMcpProfile'):t('codexMcpManaged'))}</dd>
            {server.origin && <><dt>{t('codexMcpTransport')}</dt><dd>{server.origin}</dd></>}
          </dl>
          {server.editable && <div className="codex-actions"><button type="button" disabled={working}
            onClick={() => void act('mcp.toggle',{enabled:server.state==='disabled'})}>{t(server.state==='disabled'?'codexMcpEnable':'codexMcpDisable')}</button>
            <small>{t('codexMcpProfileChange')}</small></div>}
        </> : tab==='tools' ? server.tools.length ? server.tools.map(tool => (
          <Tool key={selectedKey+tool.name} tool={tool} busy={working} result={result?.key===tool.name ? result.text : undefined}
            run={args => {void act('mcp.tool',{tool:tool.name,arguments:args},tool.name)}}/>
        )) : <p className="codex-note">{t('codexMcpNoTools')}</p> : <>
          {server.resources.map(resource => <details className="codex-tool" key={resource.uri}><summary>{resource.name}</summary>
            <code>{resource.uri}</code>{resource.description && <p>{resource.description}</p>}
            <div className="codex-actions"><button type="button" disabled={working}
              onClick={() => void act('mcp.resource',{uri:resource.uri},resource.uri)}>{t('codexMcpReadResource')}</button></div>
            {result?.key===resource.uri && <pre>{result.text}</pre>}
          </details>)}
          {server.templates.map(resource => <details className="codex-tool" key={resource.uri}><summary>{resource.name}</summary>
            <small>{t('codexMcpTemplate')}</small> <code>{resource.uri}</code>{resource.description && <p>{resource.description}</p>}
          </details>)}
          {!server.resources.length&&!server.templates.length&&<p className="codex-note">{t('codexMcpNoResources')}</p>}
        </>}
      </div>
    </div> : value && <p className="codex-note">{t('codexMcpEmpty')}</p>}
    <Footer message={working ? t('loading') : busy && !initialLoading ? t('refreshing') :
      note || login || (server ? t('codexMcpServers',servers.length) : undefined)}>
      <button type="button" disabled={working||busy} onClick={reload}>{t(loadError||error ? 'retryQuery' : 'refresh')}</button>
    </Footer>
  </>
}

function Tool({tool,busy,result,run}: {tool: CodexMcpServer['tools'][number]; busy: boolean; result?: string; run:(args: Data)=>void}) {
  const [args, setArgs] = useState('{}')
  const [error, setError] = useState(false)
  function execute() {
    let input: unknown
    try {input=JSON.parse(args)} catch {setError(true);return}
    if (!isRecord(input)) {setError(true);return}
    setError(false)
    run(input)
  }
  return <details className="codex-tool">
    <summary><code>{tool.name}</code></summary>
    {tool.description && <p>{tool.description}</p>}
    {tool.schema!==undefined && <pre>{JSON.stringify(tool.schema,null,2)}</pre>}
    {tool.readOnly && <>
      <label>{t('codexMcpArguments')}<textarea rows={2} value={args} onChange={event => setArgs(event.target.value)}/></label>
      <button type="button" disabled={busy} onClick={execute}>{t('codexMcpReadTool')}</button>
      {error && <p role="alert">{t('codexMcpInvalidArguments')}</p>}
      {result && <pre>{result}</pre>}
    </>}
  </details>
}

function Status({session}: {session: Session}) {
  const target = useRef(session.target)
  target.current = session.target
  const load = useCallback(async () => {
    const [info, usage] = await Promise.allSettled([
      requestCodex(target.current,'status.read'),window.mirai!.command(command('usage.read',target.current,{provider:'codex'})),
    ])
    return {info:info.status==='fulfilled'?info.value:undefined,
      error:info.status==='rejected'?errorText(info.reason):undefined,
      usage:usage.status==='fulfilled'?usage.value.subscription:undefined, updated:Date.now()}
  }, [])
  const snapshot = useSnapshot(load)
  const initialLoading = snapshot.busy && !snapshot.value
  const info = isRecord(snapshot.value?.info) ? snapshot.value.info : {}
  const usage = snapshot.value?.usage as SubscriptionUsage | undefined | null
  const model = session.modelLabel ?? session.model ?? (typeof info.model==='string'?info.model:t('unavailable'))
  const effort = session.effort ?? (isEffortLevel(info.effort)?info.effort:undefined)
  const access = modeLabels[session.accessMode]
  const nativeId = typeof info.threadId==='string'?info.threadId:undefined
  const currentUsage=isRecord(info.contextUsage)?info.contextUsage:undefined
  const context = typeof currentUsage?.used==='number'?{used:currentUsage.used,
    window:typeof currentUsage.window==='number'?currentUsage.window:undefined}:session.context
  const percentFormat = new Intl.NumberFormat(formats().numbers.resolvedOptions().locale,{style:'percent'})
  const percent = (ratio:number) => percentFormat.format(Math.min(1,Math.max(0,ratio)))
  const count = (value:number) => formats().numbers.format(value)
  const account = info.account==='chatgpt'?'ChatGPT':info.account==='apiKey'?'API key':typeof info.account==='string'?info.account:t('unavailable')
  const [copied,setCopied] = useState(false)
  const backend = typeof info.version==='string'?'Codex CLI '+info.version+' · ACP':'Codex · ACP'
  function copy() {
    const details = [backend,model,access,
      ...(context ? [t('context')+' · '+count(context.used)+(context.window?' / '+count(context.window):'')] : []),
      ...(usage?.windows??[]).map(item => item.label+' · '+t('codexStatusFree',percent(1-item.percent/100)))]
    void navigator.clipboard.writeText(details.join('\n')).then(() => setCopied(true))
  }
  return <>
    {(snapshot.error || typeof snapshot.value?.error==='string') && <p className="codex-note" role="alert">{snapshot.error||String(snapshot.value?.error)}</p>}
    {initialLoading ? <PanelLoading/> : snapshot.value && <div className="codex-status-grid">
      <section><h3>{t('session')}</h3><small>{t(session.running?'codexStatusActive':'codexStatusIdle')}</small>
        <dl className="codex-facts">
          <dt>{t('model')}</dt><dd>{model}{effort&&' · '+effort}</dd>
          <dt>{t('codexStatusActiveAccess')}</dt><dd>{access}</dd>
          {session.nextAccessMode && <><dt>{t('codexStatusNextAccess')}</dt><dd>{modeLabels[session.nextAccessMode]}</dd></>}
          <dt>{t('codexStatusDirectory')}</dt><dd><code>{String(info.cwd??session.cwd??t('unavailable'))}</code></dd>
          <dt>{t('session')} Codex</dt>
          <dd>{nativeId?<code title={nativeId}>{nativeId}</code>:t('unavailable')}</dd>
          <dt>{t('codexStatusBackend')}</dt><dd>{backend}</dd>
          <dt>{t('codexStatusAccount')}</dt><dd>{account}</dd>
        </dl>
      </section>
      <section><h3>{t('codexStatusUsage')}</h3>
        <div className="codex-readings">
          <div className="codex-metric codex-context"><strong>{t('context')}</strong>
            {context?.window ? <><span>{t('codexStatusFree',percent(1-context.used/context.window))}</span>
              <progress aria-label={t('context')} value={context.used} max={context.window}/>
              <small>{t('codexStatusTokens',count(context.used),count(context.window))}</small></> :
              <small>{context ? count(context.used)+' tokens' : t('codexStatusNoContext')}</small>}
          </div>
          {usage?.windows.map(item => <div className="codex-metric" key={item.label+item.resetsAt}>
            <strong>{item.label}</strong><span>{t('codexStatusFree',percent(1-item.percent/100))}</span>
            <progress aria-label={item.label} value={item.percent} max={100}/>
            {item.resetsAt!==undefined && <small>{t('resetsOn')} {new Date(item.resetsAt).toLocaleString(formats().numbers.resolvedOptions().locale)}</small>}
          </div>)}
          {usage?.balances.map(item => <div className="codex-metric" key={item.label+item.unit}><strong>{item.label}</strong>
            <span>{item.value} {item.unit==='credits'?t('credits'):item.unit}</span></div>)}
          {usage?.status==='stale' && <small>{t('outOfDate')}</small>}
          {!usage?.windows.length && !usage?.balances.length && <p className="codex-note">{t('codexStatusNoQuota')}</p>}
        </div>
      </section>
    </div>}
    <Footer message={initialLoading ? undefined : snapshot.busy ? t('refreshing') :
      typeof snapshot.value?.updated==='number' ? t('readOn')+' '+clock(snapshot.value.updated) : undefined}>
      <button type="button" disabled={snapshot.busy} onClick={() => {setCopied(false);void snapshot.refresh()}}>{t(snapshot.error||snapshot.value?.error?'retryQuery':'refresh')}</button>
      <button type="button" disabled={!snapshot.value} onClick={copy}>{t(copied?'copied':'codexStatusCopy')}</button>
    </Footer>
  </>
}
