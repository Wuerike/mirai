import { composerPanels, providerNames, type AccessMode, type ProviderName } from '@mirai/contracts'
import { Composer } from '../chat/Composer'
import { locale } from '../settings/locale'

export default { title: 'Composições/Comandos', parameters: { layout: 'fullscreen' } }

function commands(provider:ProviderName,accessMode:AccessMode='ask-for-approval',mcpCommand=false) {
  return {
    beforeEach() {
      const previous = window.mirai
      window.mirai = {
        pickFolders: async () => [],
        subscribe: () => () => {},
        async command({action,payload}) {
          if(action==='chat.commands')return {context:{provider},status:'ready',commands:[
            {name:'review',description:'Review changes',argumentHint:'[file]'},
            {name:'usage-report',description:'Generate usage report'},
            {name:'mirai-ui-review',description:'Storybook, Electron',
              skill:provider==='claude'?{path:'/workspace/.claude/skills/mirai-ui-review/SKILL.md'}:provider==='copilot'?{}:undefined},
            {name:'rename',description:'Rename session'},
          ]}
          if(action==='chat.agentMcp'&&provider!=='claude')return {mode:'configured',profileOnly:provider==='opencode'&&accessMode!=='full-access',mcpCommand,servers:[
            {name:'docs',state:'configured',origin:'stdio',tools:[]},
            {name:'workspace-documentation-server',state:'disabled',origin:'http',tools:[]},
          ]}
          if(action==='chat.agentMcp')return {mode:'inspect',servers:[{name:'docs',state:'connected',tools:[{name:'search',description:'Search docs',readOnly:false}]}]}
          if(action==='usage.read')return {subscription:{windows:[],balances:[]}}
          switch (payload.action) {
            case 'skills.list':
              return {skills: ['mirai-ui-review', 'frontend-design', 'web-design-guidelines', 'design-review'].map(name => ({
                name, scope: 'repo', path: `/workspace/mirai/.agents/skills/${name}/SKILL.md`,
                description: locale()==='en' ? 'Review the interface in Storybook and Electron.' : 'Revise a interface no Storybook e no Electron.',
              }))}
            case 'mcp.list':
              return {mode:'manage',context:{provider,threadId:'story',connectionId:'story'},servers: ['gestao_penpot', 'supabase', 'documentacao'].map(name => ({
                name, state: 'connected', editable:false, tools: [{name:'list_projects', readOnly:true}], resources: [], templates: [],
              }))}
            case 'status.read':
              return {cwd:'/workspace/mirai', account:'chatgpt', contextUsage:{used:25000, window:128000}}
            default: return {}
          }
        },
      }
      return () => { window.mirai = previous }
    },
    render: () => <div className="conversation-body" style={{height:'calc(100dvh - 2 * var(--space-6))', justifyContent:'end'}}>
      <p className="chat-note">{composerPanels.map(name=>'/'+name).join(' · ')}</p>
      <Composer connected canExecute failed={false} session={{
        key:provider, target:{environmentId:'demo',sessionId:provider,conversationId:'demo'}, title:providerNames[provider],
        provider, cwd:'/workspace/mirai', model:provider==='codex'?'GPT-5.4':undefined, accessMode, running:false,
        events:[], tasks:[], queue:{items:[],paused:false}, pendingRequests:[],
      }}/>
    </div>,
  }
}

export const Comandos = commands('codex')
export const ClaudeCode = commands('claude')
export const Copilot = commands('copilot','ask-for-approval',true)
export const CopilotSemComandoMcp = commands('copilot')
export const OpenCode = commands('opencode','full-access')
export const OpenCodeComAprovacao = commands('opencode')
export const Antigravity = commands('antigravity')
