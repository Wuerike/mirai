import { t } from '../settings/text'
import type { Event } from '@mirai/contracts'
import type { Session } from '../navigation'
import { RequestCard } from './RequestCard'

/** The first approval or question waiting for the person, pinned right above the composer, with "1 de N" when more wait. `requests`: only these (a subagent's). */
export function PendingDock({ session, requests = session.pendingRequests }: { session: Session; requests?: Event[] }) {
  const [first] = requests
  if (!first) return null
  const count = requests.length
  return <section className="pending-dock" aria-label={t('pendingRequest')}>
    {count > 1 && <p className="pending-count">{t('firstOfTotal')} {count}</p>}
    <RequestCard key={String(first.payload.requestId)} event={first} target={session.target}/>
  </section>
}
