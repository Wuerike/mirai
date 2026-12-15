import { accessModes, appError, command, formatMessage, resolveLocale, sessionKey, type AccessMode } from '@mirai/contracts'
import { activityDirectory, describeDestination } from '../sessions/directory'
import { humanTurnPrompt } from '../sessions/accessState'
import { resolveDestination } from '../sessions/resolveDestination'
import { activitySessionTitles } from '../sessions/titles'
import type { ProviderEvent } from '../providers/provider'
import type { Chats, ChatSession } from '../sessions/delegate'

const modeNames: Record<string, AccessMode> = {
  'somente leitura': 'read-only', 'read only': 'read-only', 'read-only': 'read-only',
  'editar na atividade': 'workspace-write', 'workspace write': 'workspace-write', 'workspace-write': 'workspace-write',
  'acesso total': 'full-access', 'full access': 'full-access', 'full-access': 'full-access',
}
const modes = Object.keys(modeNames).join('|')
const choicePatterns = [
  new RegExp(`^(?:por favor[ ,]+)?(?:altere|mude|ajuste|defina) (?:o )?(?:modo de )?acesso (?:d[aeo] |para )(.+?) (?:para|como) (${modes})[.!]?$`, 'iu'),
  new RegExp(`^(?:por favor[ ,]+)?(?:dê|conceda) (${modes}) (?:à |a |para )(.+?)[.!]?$`, 'iu'),
  new RegExp(`^(?:please )?(?:change|set) (?:(?:the )?access (?:level )?(?:of|for) (.+?)|(.+?)(?:'s) access) to (${modes})[.!]?$`, 'iu'),
  new RegExp(`^(?:please )?(?:give|grant) (.+?) (${modes})[.!]?$`, 'iu'),
]

function accessChoice(text: string) {
  const input = text.trim().normalize('NFC')
  const [pt, grant, en, give] = choicePatterns.map(pattern => pattern.exec(input))
  const title = pt?.[1] ?? grant?.[2] ?? en?.[1] ?? en?.[2] ?? give?.[1]
  const mode = pt?.[2] ?? grant?.[1] ?? en?.[3] ?? give?.[2]
  if (!title || !mode) return
  const target = title.replace(/^(?:delegada |sessão delegada |(?:the )?(?:delegate|delegated session) )/iu, '')
    .replace(/^(?:"([^"]+)"|“([^”]+)”|\x60([^\x60]+)\x60)$/u, '$1$2$3')
  return { target, mode: modeNames[mode.toLowerCase()] }
}

export const changeAccessTool = {
  type: 'function', name: 'mirai_set_access',
  description: 'Change access for one of your existing delegated sessions only when the person explicitly requested that change in the current turn. Use its complete name or ID. Ask the person to identify the session if the result is missing or ambiguous.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['accessMode'], properties: {
    name: { type: 'string' }, id: { type: 'string' }, accessMode: { type: 'string', enum: [...accessModes] },
  } },
}

export async function changeDelegatedAccess(chats: Chats, origin: ChatSession, event: Extract<ProviderEvent, { kind: 'tool' }>) {
  if (origin.role !== 'independent' || origin.thread_id !== event.threadId) throw appError('delegationAccessNeedsHumanRequest')
  const prompt = humanTurnPrompt(chats.store, origin, event.turnId)
  const choice = prompt && accessChoice(prompt.text)
  if (!prompt || !choice) throw appError('delegationAccessNeedsHumanRequest')
  const { id, name, accessMode, ...extra } = event.args
  if (Object.keys(extra).length || accessMode !== choice.mode || (id === undefined) === (name === undefined))
    throw appError('delegationAccessChoiceMismatch')

  const locale = resolveLocale(origin.display_locale)
  const titles = activitySessionTitles(chats.store, origin.workspace, locale, prompt.sequence)
  const children = activityDirectory(chats, chats.target(origin)).flatMap(entry => {
    if (entry.type !== 'delegated' || entry.session?.parent !== origin.id) return []
    const title = titles.get(sessionKey(chats.target(entry.session)))
    return title === undefined ? [] : [{ ...entry, title, session: entry.session }]
  })
  const byId = children.find(entry => entry.id === choice.target)
  const found = byId ? { status: 'unique' as const, destination: byId } : resolveDestination(children, choice.target)
  if (found.status !== 'unique') {
    const message = formatMessage(appError('identifyDelegationForAccess').issue, locale)
    return { status: found.status, message, ...(found.status === 'ambiguous' && { candidates: found.candidates.map(describeDestination) }) }
  }
  const child = found.destination
  if (id !== undefined ? id !== child.id : resolveDestination([child], name).status !== 'unique')
    throw appError('delegationAccessChoiceMismatch')

  const request = command('delegation.setAccessMode', chats.target(child.session), { accessMode }, 'delegation-access-' + prompt.operation)
  return { status: 'applied', sessionId: child.id, ...await chats.setAccessMode(request, prompt.sequence) }
}
