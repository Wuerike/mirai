import {defaultTheme} from './themes.ts'
export {themeLabels,defaultTheme,officialThemes,isOfficialTheme,resolveTheme} from './themes.ts'
import {validArchiveDays,accessModes,effortLevels,providerNames,type ProviderName} from './protocol.ts'
import {validRule} from './bindings.ts'
import {supportedLocales,type Locale} from './i18n/messages.ts'

export type Settings=Record<string,unknown>
export type PreferenceCategory='preferences'|'appearance'|'sessions'|'archive'
type Localized = {en:string;'pt-BR':string}
export interface PreferenceDefinition {
 category:PreferenceCategory
 group:string
 title:Localized
 description:Localized
 keywords?:Localized
 defaultValue:unknown
 options?:readonly string[]
 validate?:(value:unknown)=>boolean
}
export const fontSizeRange = {min:8,max:64}
export const isFontSize = (key:string) => key==='editor.fontSize'||key==='terminal.integrated.fontSize'
const fontFamily=(value:unknown)=>typeof value==='string'&&!!value.trim()&&
 !Array.from(value).some(char=>char.charCodeAt(0)<32||char.charCodeAt(0)===127)
const fontSize=(value:unknown)=>typeof value==='number'&&Number.isInteger(value)&&value>=fontSizeRange.min&&value<=fontSizeRange.max
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const localized=(pt:string,en:string):Localized=>({'pt-BR':pt,en})
const presentation=(value:unknown)=>object(value)&&Object.values(value).every(item=>object(item)&&
 (item.primary===undefined||typeof item.primary==='string')&&
 (item.order===undefined||Array.isArray(item.order)&&item.order.every(id=>typeof id==='string'))&&
 (item.origins===undefined||object(item.origins)&&Object.values(item.origins).every(id=>typeof id==='string'))&&
 (item.disabled===undefined||Array.isArray(item.disabled)&&item.disabled.every(validRule))&&
 (item.unassigned===undefined||typeof item.unassigned==='boolean'))

export const defaultModelKey=(provider:ProviderName)=>`mirai.sessions.defaultModel.${provider}` as const
export const defaultEffortKey=(provider:ProviderName)=>`mirai.sessions.defaultEffort.${provider}` as const
type AgentPreferenceKey=ReturnType<typeof defaultModelKey>|ReturnType<typeof defaultEffortKey>
const agentPreferences=Object.fromEntries((Object.keys(providerNames) as ProviderName[]).flatMap(provider=>[
 [defaultModelKey(provider),{category:'sessions',group:'agent',title:localized('Modelo padrão','Default model'),
  description:localized(`Modelo usado nas novas sessões de ${providerNames[provider]}.`,`Model used in new ${providerNames[provider]} sessions.`),defaultValue:'default',validate:(value:unknown)=>typeof value==='string'&&!!value.trim()}],
 [defaultEffortKey(provider),{category:'sessions',group:'agent',title:localized('Raciocínio padrão','Default reasoning'),
  description:localized(`Nível de raciocínio nas novas sessões de ${providerNames[provider]}.`,`Reasoning level in new ${providerNames[provider]} sessions.`),defaultValue:'default',options:effortLevels}]
])) as Record<AgentPreferenceKey,PreferenceDefinition>

export const notificationField='mirai.sessions.systemNotifications'
export const notificationModes=['off','app','activity','session'] as const
export type NotificationMode=typeof notificationModes[number]
export function notificationMode(value:unknown):NotificationMode{
 return notificationModes.find(mode=>mode===value)??defaults[notificationField]
}

export const preferenceCatalog = {
 ...agentPreferences,
 'editor.fontFamily':{category:'preferences',group:'editor',title:localized('Fonte do editor','Editor font'),description:localized('Família tipográfica usada no editor de código.','Font family used by the code editor.'),keywords:localized('tipografia letras fonte texto','typography typeface text'),defaultValue:'"JetBrains Mono Variable", ui-monospace, monospace',validate:fontFamily},
 'editor.fontSize':{category:'preferences',group:'editor',title:localized('Tamanho da fonte do editor','Editor font size'),description:localized('Tamanho dos caracteres em pixels.','Character size in pixels.'),defaultValue:13,validate:fontSize},
 'editor.fontLigatures':{category:'preferences',group:'editor',title:localized('Ligaduras','Font ligatures'),description:localized('Combinar caracteres quando a fonte suporta ligaduras.','Combine characters when the font supports ligatures.'),defaultValue:false},
 'editor.wordWrap':{category:'preferences',group:'editor',title:localized('Quebra de linha','Word wrap'),description:localized('Ajustar linhas longas à largura do editor.','Wrap long lines to the editor width.'),keywords:localized('quebra visual largura rolagem','wrap lines width scrolling'),defaultValue:'on',options:['off','on']},
 'editor.minimap.enabled':{category:'preferences',group:'editor',title:localized('Minimapa','Minimap'),description:localized('Exibir visão geral do documento.','Show an overview of the document.'),defaultValue:true},
 'terminal.integrated.fontFamily':{category:'preferences',group:'terminal',title:localized('Fonte do terminal','Terminal font'),description:localized('Família tipográfica usada no terminal.','Font family used by the terminal.'),defaultValue:'monospace',validate:fontFamily},
 'terminal.integrated.fontSize':{category:'preferences',group:'terminal',title:localized('Tamanho da fonte do terminal','Terminal font size'),description:localized('Tamanho dos caracteres no terminal em pixels.','Terminal character size in pixels.'),defaultValue:13,validate:fontSize},
 'mirai.activities.openPosition':{category:'appearance',group:'activities',title:localized('Posição da atividade aberta','Open activity position'),
  description:localized('Ao trocar de atividade, a que estava no topo volta ao seu lugar na lista.','When you switch activities, the one at the top returns to its place in the list.'),
  keywords:localized('barra lateral lista ordem topo','sidebar list order top'),defaultValue:'list',options:['list','top']},
 'workbench.colorTheme':{category:'appearance',group:'theme',title:localized('Tema','Color theme'),description:localized('Paleta de cores da interface e do editor.','Color palette for the interface and editor.'),defaultValue:defaultTheme},
 'workbench.colorCustomizations':{category:'appearance',group:'internal',title:localized('Personalizações de cores','Color customizations'),description:localized('Sobrescritas das cores compatíveis com VS Code.','Overrides of VS Code compatible colors.'),defaultValue:{}},
 'mirai.colors':{category:'appearance',group:'colors',title:localized('Cores','Colors'),description:localized('Cores personalizadas do Mirai.','Mirai custom colors.'),defaultValue:{},validate:(value:unknown)=>object(value)&&Object.values(value).every(color=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color))},
 'mirai.keybindingsPresentation':{category:'preferences',group:'internal',title:localized('Apresentação de atalhos','Shortcut presentation'),description:localized('Ordem, atalho principal e atribuições desativadas.','Order, primary shortcut and disabled assignments.'),defaultValue:{},validate:presentation},
 'mirai.locale':{category:'appearance',group:'language',title:localized('Idioma','Language'),description:localized('Idioma da interface.','Interface language.'),defaultValue:'en',options:supportedLocales},
 'mirai.sessions.defaultAgent':{category:'sessions',group:'agent',title:localized('Agente padrão','Default agent'),description:localized('Agente usado nas novas sessões.','Agent used for new sessions.'),defaultValue:'claude',options:Object.keys(providerNames)},
 'mirai.sessions.archiveDays':{category:'archive',group:'retention',title:localized('Prazo padrão de exclusão','Default deletion period'),description:localized('Quantidade de dias para retenção de atividades arquivadas.','Number of days to retain archived activities.'),defaultValue:15,validate:validArchiveDays},
 'mirai.sessions.accessMode':{category:'sessions',group:'access',title:localized('Modo de acesso padrão','Default access mode'),description:localized('Permissões de acesso de novas sessões.','Access permissions for new sessions.'),defaultValue:'full-access',options:accessModes},
 'mirai.sessions.toolCalls':{category:'sessions',group:'display',title:localized('Chamadas de ferramentas','Tool calls'),description:localized('Como as chamadas de ferramentas aparecem nas conversas.','How tool calls appear in conversations.'),defaultValue:'collapsed',options:['collapsed','expanded','hidden']},
 [notificationField]:{category:'sessions',group:'notifications',title:localized('Notificações do sistema','System notifications'),
  description:localized('Quando avisar sobre o fim de um turno, uma falha, uma pergunta ou um pedido de aprovação.','When to notify you about a completed turn, a failure, a question or an approval request.'),
  keywords:localized('aviso alerta foco segundo plano atividade sessão som','alert focus background activity session sound'),defaultValue:'app' as const,options:notificationModes},
} satisfies Record<string,PreferenceDefinition>

type PreferenceKey=keyof typeof preferenceCatalog
const entries=Object.entries(preferenceCatalog) as [PreferenceKey,PreferenceDefinition][]
export const defaults=Object.fromEntries(entries.map(([key,definition])=>[key,definition.defaultValue])) as {
 [Key in PreferenceKey]:(typeof preferenceCatalog)[Key]['defaultValue']
}
export const choices:Partial<Record<string,readonly string[]>>=Object.fromEntries(entries.filter(([,definition])=>definition.options).map(([key,definition])=>[key,definition.options]))
export const labels:Record<string,string>=Object.fromEntries(entries.filter(([,definition])=>definition.category==='preferences'&&definition.group!=='internal').map(([key,definition])=>[key,definition.title['pt-BR']]))

export function invalidSetting(values:Settings){
 return Object.keys(values).find(key=>{
  if(!Object.hasOwn(preferenceCatalog,key))return false
  const definition:PreferenceDefinition=preferenceCatalog[key as PreferenceKey]
  const value=values[key],fallback=definition.defaultValue
  if(definition.validate)return !definition.validate(value)
  if(definition.options)return typeof value!=='string'||!definition.options.includes(value)
  if(typeof fallback==='number')return typeof value!=='number'||!Number.isSafeInteger(value)||value<=0
  if(typeof fallback==='object')return !object(value)
  return typeof value!==typeof fallback
 })
}
export const normalizePreferenceSearch=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
export function findPreferences(search:string,locale:Locale='pt-BR'){
 const terms=normalizePreferenceSearch(search.trim()).split(/\s+/)
 return entries.filter(([key,definition])=>{
  const text=normalizePreferenceSearch([key,definition.title[locale],definition.description[locale],definition.keywords?.[locale]??'',definition.group].join(' '))
  return definition.group!=='internal'&&terms.every(term=>text.includes(term))
 }).map(([key])=>key)
}

const repairableFields=['mirai.sessions.archiveDays','editor.fontSize','terminal.integrated.fontSize','editor.fontFamily','terminal.integrated.fontFamily']
export function invalidRepairableFields(values:Settings){
 return repairableFields.filter(key=>Object.hasOwn(values,key)&&invalidSetting({[key]:values[key]}))
}

// Repair one preference at a time without replacing unrelated invalid values by defaults.
export function repairsPreference(before:Settings,after:Settings){
 const invalid=invalidRepairableFields(before)
 if(!invalid.length||invalidRepairableFields(after).length>=invalid.length)return false
 const remaining={...after}
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  if(JSON.stringify(before[key])===JSON.stringify(after[key])){
   if(invalid.includes(key))delete remaining[key]
  }else if(!invalid.includes(key))return false
 }
 return !invalidSetting(remaining)
}

// A model and its reasoning level are chosen against the same catalog row.
// A concurrent change to the other half can invalidate an otherwise clean merge.
export function sessionSelectionChanged(base:Settings,next:Settings,disk:Settings){
 for(const provider of Object.keys(providerNames) as ProviderName[]){
  const model=defaultModelKey(provider),effort=defaultEffortKey(provider)
  if(base[model]===next[model]&&base[effort]===next[effort])continue
  if(base[model]===next[model]&&disk[model]!==base[model]||
     base[effort]===next[effort]&&disk[effort]!==base[effort])return true
 }
 return false
}
