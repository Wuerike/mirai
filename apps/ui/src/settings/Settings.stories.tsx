import {ExportIssue} from './ExportIssue'
import {ImportIssue} from './ImportIssue'
import {ConflictIssue as SettingsConflictIssue} from './ConflictIssue'
import {JsonIssue} from './JsonIssue'
import {ArchiveDaysIssue} from './ArchiveDaysIssue'
import {AppearanceIssue} from './AppearanceIssue'
import {ShortcutIssue, RestoreIssue, PendingShortcutIssue} from './ShortcutIssue'
import {SessionIssue} from './SessionIssue'
import {FieldProblem} from './FieldProblem'
import {SettingsIssue} from './SettingsIssue'
import {useState} from 'react'
import {RecoverySource, Input, IconButton, EmptyState, Page, Select, SearchChoice} from '../ui'
import {SettingsGroup, SettingsRow, settingDescription} from './SettingsRow'
import {NotificationPreference} from './NotificationPreference'
import {notificationMode, type NotificationMode} from '../../../../packages/contracts/src/catalog'
import {locale} from './locale'
import {t} from './text'
import {defaultTheme, presets} from './appearance'

export default {title:'Composições'}

export function NotificacoesDoSistema(){
  const [mode,setMode]=useState<NotificationMode>(notificationMode(undefined))
  return <Page className="settings-detail" title={t('sessions')}>
    <SettingsGroup group="notifications">
      <NotificationPreference value={mode} change={setMode}/>
    </SettingsGroup>
  </Page>
}

export function Preferencias(){
  const [filter,search]=useState('')
  const [font,setFont]=useState('-1')
  const invalid=!Number.isSafeInteger(Number(font))||Number(font)<1
  const [preset,select]=useState<string>(defaultTheme)
  const en=locale()==='en'
  const rows=[t('theme'),en?'Font size':'Tamanho da fonte']
  const [grouped,setGrouped]=useState('a1')
  const show=(i:number)=>rows[i].toLowerCase().includes(filter.toLowerCase())
  return <div style={{display:'flex',flexDirection:'column',maxHeight:'min(70vh, 440px)'}}>
   <Page className="settings-detail" title={en?'Preferences':'Preferências'}>
    <Input type="search" value={filter} aria-label={en?'Filter preferences':'Filtrar preferências'} placeholder={en?'Filter preferences':'Filtrar preferências'} onChange={e=>search(e.target.value)}/>
    {show(0)||show(1)?<SettingsGroup title={en?'Appearance':'Aparência'}>
      {show(0)&&<SettingsRow id="workbench.colorTheme" title={rows[0]} description={en?'Palette for the workspace and editor.':'Paleta da área de trabalho e do editor.'}>
        <Select aria-describedby={settingDescription('workbench.colorTheme')} id="workbench.colorTheme" data-preference="theme" value={preset} onChange={event=>select(event.target.value)}>
          {Object.entries(presets).map(([value,key])=><option key={value} value={value}>{t(key)}</option>)}
        </Select>
      </SettingsRow>}
      {show(0)&&<SettingsRow title={en?'Grouped choices':'Escolhas agrupadas'}>
        <SearchChoice label={en?'Grouped choices':'Escolhas agrupadas'} value={grouped} options={[
          {value:'a1',label:'A1',group:'A'},{value:'b1',label:'B1',group:'B'},{value:'a2',label:'A2',group:'A'},
        ]} change={setGrouped}/>
      </SettingsRow>}
      {show(1)&&<SettingsRow id="font" title={rows[1]} description={en?'Adjust text in the integrated terminal without changing the editor or conversation.':'Ajuste o texto do terminal integrado sem alterar o tamanho da fonte do editor ou da conversa.'}
        actions={!invalid&&font!=='13'&&<IconButton data-restore="font" icon="restore" label={t('restorePreference')} onClick={()=>setFont('13')}/>}
        error={invalid&&<p role="alert">{en?'Enter a positive integer.':'Informe um inteiro positivo.'}</p>}>
        <Input id="font" type="number" aria-invalid={invalid} aria-describedby={settingDescription('font',invalid)} value={font} onChange={e=>setFont(e.target.value)}/>
      </SettingsRow>}
    </SettingsGroup>:<EmptyState level={2} title={en?'No results':'Nenhum resultado'}/>}
   </Page>
  </div>
}

export function RecuperacaoDosAjustes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <SettingsIssue issue={{intent:'settings',operation:'preferences:save',cause:'EACCES',outcome:'unchanged',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaFonte(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <FieldProblem title="Editor" kind="size" restore={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDosPadroesDeSessao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <SessionIssue field="mirai.sessions.accessMode" issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaExibicaoDeFerramentas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">{t('toolCalls')} · {t('hidden')}</p>:
      <RecoverySource.Provider value={t('toolCalls')}>
        <SessionIssue field="mirai.sessions.toolCalls" label={t('hidden')} recover={()=>setReady(true)}
          issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',
            attempts:[{operation:'preferences:save',result:'failed'}]}}/>
      </RecoverySource.Provider>}
  </section>
}

export function RecuperacaoDeAtalhos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ShortcutIssue issue={{intent:'settings',operation:'preferences:pair',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaAparencia(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <AppearanceIssue field="mirai.locale" requested="en" issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDoPrazo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ArchiveDaysIssue kind="invalid" days={15} restore={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaConfiguracaoAvancada(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <JsonIssue issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDeEdicoesSimultaneas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <SettingsConflictIssue issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaImportacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ImportIssue issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaExportacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ExportIssue issue={{intent:'settings',operation:'preferences:export',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:export',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaRestauracaoDeAtalhos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <RestoreIssue issue={{intent:'settings',operation:'preferences:pair',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaEdicaoDeAtalhos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <PendingShortcutIssue issue={{intent:'settings',operation:'preferences:pair',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
