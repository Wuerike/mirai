import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { command, isRecord, type Command, type Data, type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'

interface Destination {
  history: () => Promise<Data[]>
  send: (text: string, operationId: string) => Promise<string>
}
type WithDestination = (target: Target, action: (destination: Destination) => Promise<void>) => Promise<void>
interface Delivery {
  id: string; origin: string; target: string; approved_target: string | null; operation: string; text: string; state: 'queued' | 'sending' | 'delivered' | 'uncertain'
}

export class Deliveries {
  private processing: Promise<void> = Promise.resolve()
  constructor(private store: Store, private withDestination: WithDestination) {
    store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_deliveries (
      id TEXT PRIMARY KEY, origin TEXT NOT NULL, target TEXT NOT NULL, operation TEXT NOT NULL UNIQUE, text TEXT NOT NULL,
      state TEXT NOT NULL)`)
    if (!store.sql.prepare('PRAGMA table_info(chat_deliveries)').all().some(column=>column.name==='approved_target'))
      store.sql.exec('ALTER TABLE chat_deliveries ADD COLUMN approved_target TEXT')
  }

  queue(origin: Target, target: Target, text: string, onQueued?:()=>void) {
    if (!origin.delegationId || origin.workspaceId !== target.workspaceId || origin.environmentId !== target.environmentId)
      throw Error('Destino do resultado inválido')
    this.store.transaction(() => {
      const existing = this.get(origin.delegationId!)
      if (existing) {
        if (!isDeepStrictEqual(JSON.parse(existing.origin), origin) || existing.text !== text) throw Error('Resultado já registrado')
        return
      }
      this.store.sql.prepare('INSERT INTO chat_deliveries(id,origin,target,operation,text,state) VALUES(?,?,?,?,?,?)')
        .run(origin.delegationId!, JSON.stringify(origin), JSON.stringify(target), randomUUID(), text, 'queued')
      onQueued?.()
      this.store.append(command('chat.result', origin), 'delivery.queued', { delegationId: origin.delegationId, destination: target, text })
    })
  }

  queueInitial(request: Command, target: Target, text: string) {
    const id = 'initial-' + request.operationId
    this.store.sql.prepare('INSERT INTO chat_deliveries(id,origin,target,operation,text,state) VALUES(?,?,?,?,?,?)')
      .run(id,JSON.stringify(request.target),JSON.stringify(target),randomUUID(),text,'queued')
    this.store.append({...request,target},'delivery.queued',{delegationId:id,source:request.target})
  }

  private get(id: string) {
    return this.store.sql.prepare('SELECT * FROM chat_deliveries WHERE id=?').get(id) as unknown as Delivery | undefined
  }

  private message(row: Delivery) {
    const label = JSON.parse(row.origin).delegationId ? 'resultado' : 'instrução inicial'
    return `[Mirai · ${label} ${row.id} · ${row.operation}]\n${row.text}`
  }

  private change(row: Delivery, state: Delivery['state'], detail: Data = {}) {
    this.store.transaction(() => {
      const targetJson = state === 'sending' ? row.approved_target ?? row.target : row.target
      const result = this.store.sql.prepare('UPDATE chat_deliveries SET state=?,target=?,approved_target=NULL WHERE id=? AND state=? AND approved_target IS ?')
        .run(state,targetJson,row.id,row.state,row.approved_target)
      row.target = targetJson
      row.approved_target = null
      if (!result.changes) throw Error('Estado da entrega mudou')
      const target = JSON.parse(row.target) as Target
      const request = command('chat.result', target, {}, row.operation)
      this.store.append(request, 'delivery.' + state, { delegationId: row.id, source: JSON.parse(row.origin), ...detail })
      if (state === 'delivered') this.store.append(request, 'chat.message', { role: JSON.parse(row.origin).delegationId ? 'result' : 'user', text: row.text, delegationId: row.id })
      row.state = state
    })
  }

  private async reconcile(row: Delivery, destination: Destination) {
    const turns = await destination.history()
    const matches = turns.filter(turn => Array.isArray(turn.items) && turn.items.some(item =>
      isRecord(item) && item.type === 'userMessage' && Array.isArray(item.content) &&
      item.content.some(part => isRecord(part) && part.type === 'text' && part.text === this.message(row))))
    if (matches.length === 1 && typeof matches[0].id === 'string')
      this.change(row, 'delivered', { turnId: matches[0].id, evidence: 'history' })
    else if (row.state !== 'uncertain') this.change(row, 'uncertain')
  }

  flush(recover = false, sessionId?: string): Promise<void> {
    const process = async () => {
      if (!this.store.sql.isOpen) return
      const rows = this.store.sql.prepare("SELECT * FROM chat_deliveries WHERE (state IN ('queued','sending') OR (state='uncertain' AND ?=1)) AND (? IS NULL OR json_extract(target,'$.sessionId')=?) ORDER BY rowid").all(Number(recover), sessionId ?? null, sessionId ?? null) as unknown as Delivery[]
      for (const row of rows) {
        try {
          await this.withDestination(JSON.parse(row.approved_target ?? row.target), async dest => {
            if (row.state !== 'queued') { await this.reconcile(row, dest); return }
            const turns = await dest.history()
            if (turns.some(turn => turn.status === 'inProgress')) return
            this.change(row, 'sending')
            let turnId: string
            try { turnId = await dest.send(this.message(row), row.operation) }
            catch { await this.reconcile(row, dest); return }
            this.change(row, 'delivered', { turnId, evidence: 'ack' })
          })
        } catch (error) {
          if (!this.store.sql.isOpen) return
          if (row.state === 'sending') this.change(row, 'uncertain', { text: String(error) })
          else this.store.append(command('chat.result', JSON.parse(row.target)), 'delivery.blocked', { delegationId: row.id, text: String(error) })
        }
      }
    }
    this.processing = this.processing.then(process, process)
    return this.processing
  }

  async decide(request: Command) {
    this.store.once(request, () => {
      const row = this.get(String(request.payload.delegationId))
      if (!row || row.state !== 'uncertain' || !isDeepStrictEqual(JSON.parse(row.target), request.target))
        throw Error('Entrega incerta não pertence à conversa')
      if (request.payload.decision === 'received') this.changeHuman(row, 'delivered', request)
      else if (request.payload.decision === 'resend') {
        const principal = this.store.sql.prepare("SELECT conversation FROM chat_sessions WHERE id=? AND role='principal' AND workspace=?")
          .get(request.target.sessionId ?? '', request.target.workspaceId ?? '')
        const approved = { ...request.target, conversationId: principal?.conversation }
        if (!principal || !isDeepStrictEqual(approved, request.payload.destination ?? request.target))
          throw Error('A conversa principal mudou. Confira o destino e autorize novamente.')
        this.changeHuman(row,'queued',request,JSON.stringify(approved))
      }
      else throw Error('Decisão inválida')
      return { accepted: true }
    })
    await this.flush()
    return { accepted: true }
  }

  // The reset and the change to delivery state share the transaction in archiveConversation.
  resetTarget(previous: Target, current: Target) {
    const db = this.store.sql
    db.prepare(`UPDATE chat_deliveries SET target=? WHERE state='queued'
      AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
      AND NOT EXISTS (SELECT 1 FROM events WHERE operation_id=chat_deliveries.operation AND kind='delivery.sending')`)
      .run(JSON.stringify(current),previous.sessionId!,previous.conversationId!)
    const waiting = db.prepare(`SELECT * FROM chat_deliveries WHERE state='queued'
      AND json_extract(approved_target,'$.sessionId')=? AND json_extract(approved_target,'$.conversationId')=?`)
      .all(previous.sessionId!,previous.conversationId!) as unknown as Delivery[]
    for (const row of waiting) {
      db.prepare("UPDATE chat_deliveries SET approved_target=NULL,state='uncertain' WHERE id=?").run(row.id)
      this.store.append(command('chat.result',JSON.parse(row.target),{},row.operation),'delivery.uncertain',
        {delegationId:row.id,source:JSON.parse(row.origin),text:'O destino autorizado mudou antes do reenvio.'})
    }
  }

  // store.once holds the transaction across the decision and the command receipt.
  private changeHuman(row: Delivery, state: string, request: Command, approved: string | null = null) {
    this.store.sql.prepare('UPDATE chat_deliveries SET state=?,approved_target=? WHERE id=?').run(state,approved,row.id)
    this.store.append(request, 'delivery.' + state, { delegationId: row.id, evidence: 'human', ...(approved ? {destination:JSON.parse(approved)} : {}) })
  }
}
