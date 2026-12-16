import {useRef,useState,type ReactNode} from "react"
import {MenuButton} from "../../ui/src/ui/Menu"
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

function MenuFixture(){
  const [review,setReview]=useState(false)
  const heading=useRef<HTMLHeadingElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const back=()=>{
    setReview(false)
    requestAnimationFrame(()=>search.current?.focus())
  }
  return <>
    <button type="button" id="menu-outside">Fora</button>
    <MenuButton label="Catálogo" button="Escolher" role="dialog" onClose={()=>setReview(false)}
      onEscape={()=>{if(!review)return false;back();return true}}>
      {()=>review?<><h2 ref={heading} tabIndex={-1}>Transferência</h2><button type="button" onClick={back}>Voltar</button></>:
        <><input ref={search} data-menu-focus aria-label="Buscar"/><button type="button" onClick={()=>{
          setReview(true);requestAnimationFrame(()=>heading.current?.focus())
        }}>Prosseguir</button></>}
    </MenuButton>
  </>
}

export function mountMenu(){mountFixture(<MenuFixture/>)}

function mountFixture(content:ReactNode){
  const main=document.getElementById('workspace-main')!
  fixture?.unmount()
  let area=document.getElementById('composer-fixture')
  if(!area){
    for(const child of main.children)(child as HTMLElement).hidden=true
    area=document.createElement('div')
    area.id='composer-fixture'
    main.append(area)
  }
  fixture=createRoot(area)
  fixture.render(content)
}
