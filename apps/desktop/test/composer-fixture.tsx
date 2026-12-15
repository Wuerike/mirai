import { createRoot, type Root } from 'react-dom/client'
import { sessionKey, type Target } from '@mirai/contracts'
import { Composer } from '../../ui/src/chat/Composer'
import type { Session } from '../../ui/src/navigation'

let fixture: Root | undefined

export function mount(targets: Target[], cwd: string) {
  const main = document.getElementById('workspace-main')!
  let area = document.getElementById('composer-fixture')
  if (!area) {
    for (const child of main.children) (child as HTMLElement).hidden = true
    area = document.createElement('div')
    area.id = 'composer-fixture'
    area.style.cssText = 'display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));'
    main.append(area)
  }
  fixture?.unmount()
  fixture = createRoot(area)
  fixture.render(targets.map((target, index) => {
    const key = sessionKey(target)
    const session: Session = {
      key, target, cwd, title: `Sessão ${index + 1}`, provider: 'claude', role: 'independent',
      accessMode: 'workspace-write', events: [], pendingRequests: [], running: false,
      tasks: [], queue: { items: [], paused: false },
    }
    return <section key={key} className="conversation-body">
      <div className="history-scroll">{session.title}</div>
      <Composer session={session} connected available canExecute failed={false} onResume={()=>{}}/>
    </section>
  }))
}
