import { Composer } from '../chat/Composer'
import { locale } from '../settings/locale'

export default { title: 'Composições/Codex', parameters: { layout: 'fullscreen' } }

export const Comandos = {
  beforeEach() {
    const previous = window.mirai
    window.mirai = {
      pickFolders: async () => [],
      subscribe: () => () => {},
      async command({payload}) {
        switch (payload.action) {
          case 'skills.list':
            return {skills: ['mirai-ui-review', 'frontend-design', 'web-design-guidelines', 'design-review'].map(name => ({
              name, scope: 'repo', path: `/workspace/mirai/.agents/skills/${name}/SKILL.md`,
              description: locale()==='en' ? 'Review the interface in Storybook and Electron.' : 'Revise a interface no Storybook e no Electron.',
            }))}
          case 'mcp.list':
            return {servers: ['gestao_penpot', 'supabase', 'documentacao'].map(name => ({
              name, state: 'connected', tools: [{name:'list_projects', readOnly:true}], resources: [], templates: [],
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
    <p className="chat-note">/mcp · /skills · /status</p>
    <Composer connected canExecute failed={false} session={{
      key:'codex', target:{environmentId:'demo',sessionId:'codex',conversationId:'demo'}, title:'Codex',
      provider:'codex', model:'GPT-5.4', accessMode:'ask-for-approval', running:false,
      events:[], tasks:[], queue:{items:[],paused:false}, pendingRequests:[],
    }}/>
  </div>,
}
