import { t } from "./text"
export const scopes={
  app:{get label(){return t("Janela da atividade")},selector:"body:has(.workspace-tabs)",parent:""},
  tabs:{get label(){return t("Abas da atividade")},selector:".workspace-tab [role=tab]",parent:"app"},
  file:{get label(){return t("Visualização de arquivo")},selector:".file-view",parent:"app"},
  sql:{get label(){return t("Consulta SQL")},selector:".data-query .monaco-editor",parent:"monaco"},
  panel:{get label(){return t("Painel de arquivos")},selector:".right-sidebar:has(.tree-root),.right-sidebar:has(.explorer-search)",parent:"app"},
  search:{get label(){return t("Busca de arquivos")},selector:".explorer-search input",parent:"panel"},
  panelTabs:{get label(){return t("Guias do explorador")},selector:".explorer-tab",parent:"panel"},
  root:{get label(){return t("Raiz de arquivos")},selector:".tree-head-toggle",parent:"panel"},
  tree:{get label(){return t("Árvore de arquivos")},selector:".tree-rows:not(:has(input:focus))",parent:"panel"},
  name:{get label(){return t("Nome da entrada")},selector:".tree-field input",parent:"panel"},
  commit:{get label(){return t("Mensagem do commit")},selector:".changes-commit textarea,.changes-commit input",parent:"app"},
  composer:{get label(){return t("Mensagem do chat")},selector:"#chat-message",parent:"app"},
  suggest:{get label(){return t("Sugestões do chat")},selector:".chat-composer:has([role=listbox]:not([popover])) #chat-message",parent:"composer"},
  queue:{get label(){return t("Mensagem na fila")},selector:".queue-row textarea",parent:"app"},
  question:{get label(){return t("Pergunta pendente")},selector:".request-card.question",parent:"app"},
  review:{get label(){return t("Revisão do terminal")},selector:".terminal-review textarea",parent:"app"},
  rename:{get label(){return t("Nome de sessão ou terminal")},selector:".session-rename input",parent:"app"},
  catalog:{get label(){return t("Busca de projeto")},selector:".project-picker input[type=search]",parent:"app"},
  branch:{get label(){return t("Escolha de branch")},selector:".branch-field input",parent:"app"},
  menu:{get label(){return t("Menu aberto")},selector:".menu:popover-open",parent:"app"},
  resize:{get label(){return t("Separador lateral")},selector:".sidebar-resizer,.explorer-resizer",parent:"app"},
  dialog:{get label(){return t("Diálogo")},selector:"dialog[open]",parent:"app"},
  drawer:{get label(){return t("Gaveta lateral")},selector:"body:has(.drawer-backdrop)",parent:"app"},
  wrap:{get label(){return t("Editor de texto e diffs")},selector:".code-editor,.diff-view,.diff-card",parent:"app"},
  monaco:{get label(){return t("Editor de código")},selector:".monaco-editor",parent:"file"},
  markdown:{get label(){return t("Documento Markdown")},selector:".md-document",parent:"file"},
  slash:{get label(){return t("Menu de blocos Markdown")},selector:".md-editor:has(.md-slash) .md-document",parent:"markdown"},
  native:{get label(){return t("Menu da janela")},selector:"body",parent:"app"},
  terminal:{get label(){return t("Terminal interativo")},selector:".xterm",parent:""},
} as const
export type Scope=keyof typeof scopes
export interface Binding {id:string;scope:Scope;label:string;defaultKey:string;when?:string;command?:string;native?:boolean;readonly?:boolean}
export function appBindings():Binding[]{
  return [
    {id:"wrap.toggle",scope:"wrap",label:t("Alternar quebra visual"),defaultKey:"Alt+Z"},
    {id:"app.close",scope:"app",label:t("Fechar aba"),defaultKey:platformKey("Mod+W")},
    {id:"tabs.prev",scope:"tabs",label:t("Aba anterior"),defaultKey:platformKey("Left")},
    {id:"tabs.next",scope:"tabs",label:t("Próxima aba"),defaultKey:platformKey("Right")},
    {id:"tabs.first",scope:"tabs",label:t("Primeira aba"),defaultKey:platformKey("Home")},
    {id:"tabs.last",scope:"tabs",label:t("Última aba"),defaultKey:platformKey("End")},
    {id:"tabs.remove",scope:"tabs",label:t("Fechar esta aba"),defaultKey:platformKey("Delete")},
    {id:"file.save",scope:"file",label:t("Salvar arquivo"),defaultKey:platformKey("Mod+S")},
    {id:"file.mode",scope:"file",label:t("Alternar modo de exibição"),defaultKey:platformKey("Mod+Shift+V")},
    {id:"sql.submit",scope:"sql",label:t("Executar consulta"),defaultKey:platformKey("Mod+Enter")},
    {id:"panel.find",scope:"panel",label:t("Buscar arquivos"),defaultKey:platformKey("Mod+F")},
    {id:"search.close",scope:"search",label:t("Fechar busca"),defaultKey:platformKey("Escape")},
    {id:"panelTabs.prev",scope:"panelTabs",label:t("Guia anterior"),defaultKey:platformKey("Left")},
    {id:"panelTabs.next",scope:"panelTabs",label:t("Próxima guia"),defaultKey:platformKey("Right")},
    {id:"root.up",scope:"root",label:t("Anterior"),defaultKey:platformKey("Up")},
    {id:"root.down",scope:"root",label:t("Próximo"),defaultKey:platformKey("Down")},
    {id:"root.left",scope:"root",label:t("Recolher ou subir"),defaultKey:platformKey("Left")},
    {id:"root.right",scope:"root",label:t("Expandir ou entrar"),defaultKey:platformKey("Right")},
    {id:"root.menu",scope:"root",label:t("Abrir menu contextual"),defaultKey:platformKey("Shift+F10")},
    {id:"root.menu.2",scope:"root",label:t("Abrir menu contextual"),defaultKey:platformKey("ContextMenu")},
    {id:"tree.up",scope:"tree",label:t("Anterior"),defaultKey:platformKey("Up")},
    {id:"tree.down",scope:"tree",label:t("Próximo"),defaultKey:platformKey("Down")},
    {id:"tree.left",scope:"tree",label:t("Recolher ou subir"),defaultKey:platformKey("Left")},
    {id:"tree.right",scope:"tree",label:t("Expandir ou entrar"),defaultKey:platformKey("Right")},
    {id:"tree.menu",scope:"tree",label:t("Abrir menu contextual"),defaultKey:platformKey("Shift+F10")},
    {id:"tree.menu.2",scope:"tree",label:t("Abrir menu contextual"),defaultKey:platformKey("ContextMenu")},
    {id:"tree.undo",scope:"tree",label:t("Desfazer operação"),defaultKey:platformKey("Mod+Z")},
    {id:"tree.redo",scope:"tree",label:t("Refazer operação"),defaultKey:platformKey("Mod+Shift+Z")},
    {id:"tree.redo.2",scope:"tree",label:t("Refazer operação"),defaultKey:platformKey("Mod+Y")},
    {id:"tree.copy",scope:"tree",label:t("Copiar"),defaultKey:platformKey("Mod+C")},
    {id:"tree.cut",scope:"tree",label:t("Recortar"),defaultKey:platformKey("Mod+X")},
    {id:"tree.paste",scope:"tree",label:t("Colar"),defaultKey:platformKey("Mod+V")},
    {id:"tree.all",scope:"tree",label:t("Selecionar tudo"),defaultKey:platformKey("Mod+A")},
    {id:"tree.rename",scope:"tree",label:t("Renomear entrada"),defaultKey:platformKey("F2")},
    {id:"tree.delete",scope:"tree",label:t("Excluir seleção"),defaultKey:platformKey("Delete")},
    {id:"tree.cancel",scope:"tree",label:t("Cancelar recorte"),defaultKey:platformKey("Escape")},
    {id:"tree.first",scope:"tree",label:t("Primeira entrada"),defaultKey:platformKey("Home")},
    {id:"tree.last",scope:"tree",label:t("Última entrada"),defaultKey:platformKey("End")},
    {id:"tree.open",scope:"tree",label:t("Abrir entrada"),defaultKey:platformKey("Enter")},
    {id:"name.save",scope:"name",label:t("Confirmar nome"),defaultKey:platformKey("Enter")},
    {id:"name.cancel",scope:"name",label:t("Cancelar edição"),defaultKey:platformKey("Escape")},
    {id:"commit.submit",scope:"commit",label:t("Criar commit"),defaultKey:platformKey("Mod+Enter")},
    {id:"composer.send",scope:"composer",label:t("Enviar mensagem"),defaultKey:platformKey("Enter")},
    {id:"composer.newline",scope:"composer",label:t("Quebra de linha"),defaultKey:platformKey("Shift+Enter")},
    {id:"suggest.up",scope:"suggest",label:t("Opção anterior"),defaultKey:platformKey("Up")},
    {id:"suggest.down",scope:"suggest",label:t("Próxima opção"),defaultKey:platformKey("Down")},
    {id:"suggest.choose",scope:"suggest",label:t("Escolher opção"),defaultKey:platformKey("Enter")},
    {id:"suggest.choose.2",scope:"suggest",label:t("Escolher opção"),defaultKey:platformKey("Tab")},
    {id:"suggest.close",scope:"suggest",label:t("Fechar sugestões"),defaultKey:platformKey("Escape")},
    {id:"queue.save",scope:"queue",label:t("Salvar mensagem"),defaultKey:platformKey("Enter")},
    {id:"queue.newline",scope:"queue",label:t("Quebra de linha"),defaultKey:platformKey("Shift+Enter")},
    {id:"queue.cancel",scope:"queue",label:t("Cancelar edição"),defaultKey:platformKey("Escape")},
    {id:"question.1",scope:"question",label:t("Escolher opção 1"),defaultKey:platformKey("1")},
    {id:"question.2",scope:"question",label:t("Escolher opção 2"),defaultKey:platformKey("2")},
    {id:"question.3",scope:"question",label:t("Escolher opção 3"),defaultKey:platformKey("3")},
    {id:"question.4",scope:"question",label:t("Escolher opção 4"),defaultKey:platformKey("4")},
    {id:"question.5",scope:"question",label:t("Escolher opção 5"),defaultKey:platformKey("5")},
    {id:"question.6",scope:"question",label:t("Escolher opção 6"),defaultKey:platformKey("6")},
    {id:"question.7",scope:"question",label:t("Escolher opção 7"),defaultKey:platformKey("7")},
    {id:"question.8",scope:"question",label:t("Escolher opção 8"),defaultKey:platformKey("8")},
    {id:"question.9",scope:"question",label:t("Escolher opção 9"),defaultKey:platformKey("9")},
    {id:"review.submit",scope:"review",label:t("Executar comando revisado"),defaultKey:platformKey("Enter")},
    {id:"review.newline",scope:"review",label:t("Quebra de linha"),defaultKey:platformKey("Shift+Enter")},
    {id:"rename.confirm",scope:"rename",label:t("Confirmar nome"),defaultKey:platformKey("Enter")},
    {id:"rename.cancel",scope:"rename",label:t("Cancelar edição"),defaultKey:platformKey("Escape")},
    {id:"catalog.choose",scope:"catalog",label:t("Adicionar primeiro projeto"),defaultKey:platformKey("Enter")},
    {id:"branch.choose",scope:"branch",label:t("Confirmar branch"),defaultKey:platformKey("Enter")},
    {id:"branch.close",scope:"branch",label:t("Fechar sugestões"),defaultKey:platformKey("Escape")},
    {id:"menu.up",scope:"menu",label:t("Opção anterior"),defaultKey:platformKey("Up")},
    {id:"menu.down",scope:"menu",label:t("Próxima opção"),defaultKey:platformKey("Down")},
    {id:"menu.first",scope:"menu",label:t("Primeira opção"),defaultKey:platformKey("Home")},
    {id:"menu.last",scope:"menu",label:t("Última opção"),defaultKey:platformKey("End")},
    {id:"menu.close",scope:"menu",label:t("Fechar menu"),defaultKey:platformKey("Escape")},
    {id:"menu.choose",scope:"menu",label:t("Acionar opção"),defaultKey:platformKey("Enter")},
    {id:"menu.choose.2",scope:"menu",label:t("Acionar opção"),defaultKey:platformKey("Space")},
    {id:"menu.next",scope:"menu",label:t("Avançar foco"),defaultKey:platformKey("Tab")},
    {id:"menu.prev",scope:"menu",label:t("Voltar foco"),defaultKey:platformKey("Shift+Tab")},
    {id:"resize.left",scope:"resize",label:t("Mover separador à esquerda"),defaultKey:platformKey("Left")},
    {id:"resize.right",scope:"resize",label:t("Mover separador à direita"),defaultKey:platformKey("Right")},
    {id:"resize.first",scope:"resize",label:t("Limite esquerdo"),defaultKey:platformKey("Home")},
    {id:"resize.last",scope:"resize",label:t("Limite direito"),defaultKey:platformKey("End")},
    {id:"dialog.close",scope:"dialog",label:t("Fechar diálogo"),defaultKey:platformKey("Escape")},
    {id:"dialog.next",scope:"dialog",label:t("Avançar foco"),defaultKey:platformKey("Tab")},
    {id:"dialog.prev",scope:"dialog",label:t("Voltar foco"),defaultKey:platformKey("Shift+Tab")},
    {id:"drawer.close",scope:"drawer",label:t("Fechar gaveta"),defaultKey:platformKey("Escape")},
    {id:"slash.up",scope:"slash",label:t("Opção anterior"),defaultKey:platformKey("Up")},
    {id:"slash.down",scope:"slash",label:t("Próxima opção"),defaultKey:platformKey("Down")},
    {id:"slash.choose",scope:"slash",label:t("Escolher opção"),defaultKey:platformKey("Enter")},
    {id:"slash.choose.2",scope:"slash",label:t("Escolher opção"),defaultKey:platformKey("Tab")},
    {id:"slash.close",scope:"slash",label:t("Fechar sugestões"),defaultKey:platformKey("Escape")},
  ]
}
export const mac=()=>/Mac/.test(navigator.platform)
export function platformKey(value:string){return value.split(' ').map(chord=>{
  const parts=chord.toLowerCase().replace(/cmdorctrl|commandorcontrol|ctrlcmd|mod/g,mac()?'cmd':'ctrl')
    .replace(/command|meta/g,'cmd').replace(/control/g,'ctrl').replace(/option/g,'alt').split('+')
  const raw=parts.pop()||'+'
  const aliases:Record<string,string>={arrowleft:'Left',arrowright:'Right',arrowup:'Up',arrowdown:'Down',esc:'Escape',return:'Enter',contextmenu:'ContextMenu',pageup:'PageUp',pagedown:'PageDown',backspace:'Backspace'}
  const key=aliases[raw]??raw.charAt(0).toUpperCase()+raw.slice(1)
  return [...['ctrl','alt','shift','cmd'].filter(m=>parts.includes(m)).map(m=>m.charAt(0).toUpperCase()+m.slice(1)),key].join('+')
}).join(' ')}
export function overlaps(a:Binding,b:Binding){
  const ancestors=(scope:Scope)=>{const result:Scope[]=[scope];while(scopes[scope].parent){scope=scopes[scope].parent as Scope;result.push(scope)}return result}
  if(a.scope==='terminal'||b.scope==='terminal')return a.scope===b.scope
  if(a.scope==='wrap'||b.scope==='wrap')return ['wrap','app','native','file','monaco','sql'].includes(a.scope==='wrap'?b.scope:a.scope)
  if(a.scope==='native'||b.scope==='native')return true
  if(a.scope===b.scope && a.when && b.when){
    const left=a.when.split(' && '),right=b.when.split(' && ')
    if(left.some(x=>right.includes('!'+x)||(x.startsWith('!')&&right.includes(x.slice(1)))))return false
  }
  return ancestors(a.scope).includes(b.scope)||ancestors(b.scope).includes(a.scope)
}
