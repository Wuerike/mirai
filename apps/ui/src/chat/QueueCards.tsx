import { t } from '../settings/text'
import { useCallback, useId, useState, type KeyboardEvent } from 'react'
import { command, type SkillMention } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { QueueItem, Session } from '../navigation'
import { errorText } from '../ui/useAction'
import { decodeSkillMentions, encodeSkills, moveSkillMentions } from './skillDraft'

interface Editing { id: string; text: string; mentions: readonly SkillMention[]; error: string; busy: boolean }

/**
 * Messages waiting for the next turn, above the composer: a "<N> na fila" header that folds the list, one line per
 * message, three lines visible and the rest scrolled. Editing opens the whole text in place, in the room of the three lines.
 */
function ImageCount({count}:{count:number}) {
  const label=count===1 ? t('oneImage') : t('imageCount',count)
  return <span className="queue-images" title={label}><Icon name="image"/><span aria-hidden="true">{count}</span><span className="sr-only">{label}</span></span>
}

export function QueueCards({ session, connected, canExecute }: { session: Session; connected: boolean; canExecute:boolean }) {
  const [error, setError] = useState('')
  const [open, setOpen] = useState(true)
  const [editing, setEditing] = useState<Editing>()
  const listId = useId()
  // The editor opens on a click on Editar or the text: the caret goes to its end and the list scrolls to show the whole editor.
  const focus = useCallback((el: HTMLTextAreaElement | null) => {
    el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); el?.closest('li')?.scrollIntoView({ block: 'nearest' })
  }, [])
  const { items, paused } = session.queue
  // A message that left the queue while it was being edited keeps its editor and the edited text.
  const gone = editing && !items.some(i => i.id === editing.id)
  if (!items.length && !gone) return null
  async function run(action: string, payload = {}) {
    setError('')
    try { await window.mirai!.command(command(action, session.target, payload)) }
    catch (err) { setError(errorText(err)) }
  }
  async function save() {
    if (!editing || editing.busy) return
    const { id, text, mentions } = editing
    setEditing({ ...editing, busy: true, error: '' })
    try {
      await window.mirai!.command(command('chat.queue.edit', session.target, { id, text:encodeSkills(text,mentions) }))
      setEditing(current => current?.id === id ? undefined : current)
    } catch (err) {
      setEditing(current => current?.id === id ? { ...current, busy: false, error: errorText(err) } : current)
    }
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') { event.preventDefault(); setEditing(undefined) }
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void save()
  }
  const editor = (editing: Editing) => <li key={editing.id} className="queue-row editing">
    <textarea aria-label={t('editQueuedMessage')} ref={focus} value={editing.text}
      onChange={e => setEditing({ ...editing, text: e.target.value, mentions:moveSkillMentions(editing.text,e.target.value,editing.mentions),error: '' })} onKeyDown={keyDown}/>
    {(editing.error || gone) && <p className="composer-error" role="alert">{editing.error || t('thisMessageWasAlreadySent')}</p>}
    <span className="queue-edit-actions">
      <button type="button" className="ghost-button" onClick={() => setEditing(undefined)}>{t('cancel')}</button>
      <button type="button" className="primary" disabled={!connected || editing.busy || gone} onClick={() => void save()}>{t('save')}</button>
    </span>
  </li>
  const startEdit = (item: QueueItem) => setEditing({ id: item.id, ...decodeSkillMentions(item.text), error: '', busy: false })
  const row = (item: QueueItem) => {
    const text=decodeSkillMentions(item.text).text
    return editing?.id === item.id ? editor(editing) : <li key={item.id} className="queue-row">
    {item.sender
      ? <span className="queue-text" title={text}><strong>{t('sessionMessageFrom', item.sender.title)}</strong>{' '}
        {text.replace(/\s+/g, ' ').trim()}</span>
      : <button type="button" className="queue-text" title={text} onClick={() => startEdit(item)}>
        {text.replace(/\s+/g, ' ').trim() || t('image')}</button>}
    {!!item.attachments.length && <ImageCount count={item.attachments.length}/>}
    <span className="queue-actions">
      {!item.sender && <>
        <button type="button" className="ghost-button" aria-label={t('edit')} title={t('edit')}
          onClick={() => startEdit(item)}><Icon name="edit"/></button>
        <button type="button" className="ghost-button" aria-label={t('sendNow')} title={t('sendNow')} disabled={!canExecute}
          onClick={() => void run('chat.queue.sendNow', { id: item.id })}><Icon name="send"/></button>
      </>}
      <button type="button" className="ghost-button" aria-label={t('remove')} title={t('remove')} disabled={!connected}
        onClick={() => void run('chat.queue.remove', { id: item.id })}><Icon name="x"/></button>
    </span>
    </li>
  }
  return <section className="queue" aria-label={t('queue')}>
    <header className="queue-head">
      <button type="button" className="queue-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        {items.length} {t('inQueue')}<Icon name="chevron"/></button>
      {paused && <span className="queue-paused">{t('queuePaused')} <button type="button" className="ghost-button" disabled={!canExecute}
        onClick={() => void run('chat.queue.resume')}>{t('resume')}</button></span>}
    </header>
    {open && <ul className="queue-list" id={listId}>
      {items.map(row)}
      {gone && editor(editing)}
    </ul>}
    {error && <p className="composer-error" role="alert">{error}</p>}
  </section>
}
