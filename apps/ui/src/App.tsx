import { useMemo, useState } from 'react'
import { projectSessions, useEnvironments } from './navigation'
import './app.css'

export function App() {
  const { environments, loading } = useEnvironments()
  const [selected, select] = useState<string>()
  const sessions = useMemo(() => environments.flatMap(env => projectSessions(env.events)), [environments])
  const current = sessions.find(session => session.key === selected) ?? sessions[0]
  const connected = environments.some(env => env.connected)
  const waiting = loading || environments.some(env => env.connected === undefined)
  const currentEnv = environments.find(env => env.id === current?.target.environmentId)
  return <div className="shell">
    <aside className="sidebar">
      <header className="brand"><span className="brand-mark" aria-hidden="true" /><h1>Mirai</h1></header>
      <nav aria-label="Conversas">
        <h2>Conversas</h2>
        {sessions.map(session => <button type="button" key={session.key}
          aria-current={session.key === current?.key ? 'page' : undefined}
          onClick={() => select(session.key)}>
          <span className="session-mark" aria-hidden="true" />{session.title}
        </button>)}
      </nav>
      <footer>
        {environments.length ? environments.map(env => <div className="environment" key={env.id}>
          <span className={'status-dot' + (env.connected ? ' online' : '')} />
          <span>{env.label}</span>
          <small>{env.connected === undefined ? 'Conectando' : env.connected ? 'Conectado' : 'Desconectado'}</small>
        </div>) : <span>{loading ? 'Conectando…' : 'Sem conexão'}</span>}
      </footer>
    </aside>
    <main>
      {current ? <>
        <header className="conversation-header">
          <div className="path">{currentEnv?.label}{current.target.workspaceId && ` / ${current.target.workspaceId}`}</div>
          <h2>{current.title}</h2>
          {currentEnv?.connected === false && <p role="status">Serviço desconectado</p>}
        </header>
        <section className="messages" aria-label="Mensagens">
          {current.messages.length ? current.messages.map(event => <article key={event.sequence}>{String(event.payload.text ?? '')}</article>) : <p>Nenhuma mensagem nesta conversa.</p>}
        </section>
      </> : <section className="empty-state">
        <h2>{waiting ? 'Conectando…' : connected ? 'Nenhuma conversa' : 'Serviço desconectado'}</h2>
        {connected && <p>As conversas dos seus workspaces aparecem aqui.</p>}
      </section>}
    </main>
  </div>
}
