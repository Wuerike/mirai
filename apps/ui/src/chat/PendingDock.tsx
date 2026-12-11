import type { Session } from '../navigation'
import { RequestCard } from './RequestCard'

/** The first approval or question waiting for the person, pinned right above the composer, with "1 de N" when more wait. */
export function PendingDock({ session }: { session: Session }) {
  const [first] = session.pendingRequests
  if (!first) return null
  const count = session.pendingRequests.length
  return <section className="pending-dock" aria-label="Pedido pendente">
    {count > 1 && <p className="pending-count">1 de {count}</p>}
    <RequestCard key={String(first.payload.requestId)} event={first} target={session.target}/>
  </section>
}
