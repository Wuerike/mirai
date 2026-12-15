import { accessModes, appError, command, formatMessage, resolveLocale, sessionKey, type AccessMode } from '@mirai/contracts'
import { activityDirectory, describeDestination } from '../sessions/directory'
import { humanTurnPrompt } from '../sessions/accessState'
import { resolveDestination } from '../sessions/resolveDestination'
import { activitySessionTitles } from '../sessions/titles'
import type { ProviderEvent } from '../providers/provider'
import type { Chats, ChatSession } from '../sessions/delegate'

const modeNames: Record<string, AccessMode> = {
  'somente leitura': 'read-only', 'só leitura': 'read-only', 'apenas leitura': 'read-only', 'read only': 'read-only', 'read-only': 'read-only',
  'editar na atividade': 'workspace-write', 'workspace write': 'workspace-write', 'workspace-write': 'workspace-write',
  'acesso total': 'full-access', 'full access': 'full-access', 'full-access': 'full-access',
}
const modes = Object.keys(modeNames).join('|')
const pt = '(?:por favor[ ,]+)?(?:(?:você )?pode(?:ria)? )?'
const en = '(?:(?:can|could|would) you )?(?:please[ ,]+)?'
const choicePatterns = [
  new RegExp(`^${pt}(?:alter(?:e|ar)|mud(?:e|ar)|ajust(?:e|ar)|defin(?:a|ir)) (?:o )?(?:modo de )?acesso (?:d[aeo] |para )(?<title>.+?) (?:para|como|em) (?<mode>${modes})[.!?]?$`, 'iu'),
  new RegExp(`^${pt}(?:coloc(?:ar|que)|deix(?:ar|e)|restrin(?:gir|ja)|ponha|pôr) (?:a )?(?<title>.+?) (?:em|para|como|a) (?<mode>${modes})[.!?]?$`, 'iu'),
  new RegExp(`^${pt}(?:dê|dar|conced(?:a|er)) (?<mode>${modes}) (?:à |a |para )(?<title>.+?)[.!?]?$`, 'iu'),
  new RegExp(`^${en}(?:change|set) (?:the )?access (?:level )?(?:of|for) (?<title>.+?) to (?<mode>${modes})[.!?]?$`, 'iu'),
  new RegExp(`^${en}(?:change|set) (?<title>.+?)(?:'s|’s) access to (?<mode>${modes})[.!?]?$`, 'iu'),
  new RegExp(`^${en}(?:put|set|restrict|switch) (?<title>.+?) (?:on|in|to) (?<mode>${modes})[.!?]?$`, 'iu'),
  new RegExp(`^${en}(?:give|grant) (?<title>.+?) (?<mode>${modes})[.!?]?$`, 'iu'),
]

function accessChoice(text: string) {
  for (const pattern of choicePatterns) {
    const match = pattern.exec(text)
    if (!match?.groups) continue
    const title = match.groups.title.replace(/^(?:delegada |sessão delegada |(?:the )?(?:delegate|delegated session) )/iu, '')
      .replace(/^(?:"([^"]+)"|“([^”]+)”|\x60([^\x60]+)\x60)$/u, '$1$2$3')
    return { target:title, mode:modeNames[match.groups.mode.toLowerCase()] }
  }
}

function mentions(text: string, value: string) {
  const literal = value.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, 'iu').test(text)
}

export const changeAccessTool = {
  type: 'function', name: 'mirai_set_access',
  description: 'Change access for one of your existing delegated sessions only when the person explicitly requested that change in the current turn. Use its complete name or ID. Ask for identification if the result is missing or ambiguous. If confirmation is required, give the person the exact confirmationPrompt and wait for their new message. Do not call again on their behalf.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['accessMode'], properties: {
    name: { type: 'string' }, id: { type: 'string' }, accessMode: { type: 'string', enum: [...accessModes] },
  } },
}

export async function changeDelegatedAccess(chats: Chats, origin: ChatSession, event: Extract<ProviderEvent, { kind: 'tool' }>) {
  if (origin.role !== 'independent' || origin.thread_id !== event.threadId) throw appError('delegationAccessNeedsHumanRequest')
  const prompt = humanTurnPrompt(chats.store, origin, event.turnId)
  if (!prompt) throw appError('delegationAccessNeedsHumanRequest')
  const text = prompt.text.trim().normalize('NFC')
  const choice = accessChoice(text)
  const { id, name, accessMode, ...extra } = event.args
  const mode = accessModes.find(value => value===accessMode)
  if (Object.keys(extra).length || !mode || (choice && mode !== choice.mode) ||
      !(typeof id==='string' && name===undefined || typeof name==='string' && id===undefined))
    throw appError('delegationAccessChoiceMismatch')

  const locale = resolveLocale(origin.display_locale)
  const titles = activitySessionTitles(chats.store, origin.workspace, locale, prompt.sequence)
  const children = activityDirectory(chats, chats.target(origin)).flatMap(entry => {
    if (entry.type !== 'delegated' || entry.session?.parent !== origin.id) return []
    const title = titles.get(sessionKey(chats.target(entry.session)))
    return title === undefined ? [] : [{ ...entry, title, session: entry.session }]
  })
  if (!choice) {
    // A less direct human request can prompt for confirmation. Only a new, explicit user message applies it.
    const wantsChange = /^(?:(?:eu )?(?:gostaria|quero)\b|i(?: want| would like|['’]d like)\b)/iu.test(text)
    const mentioned = children.filter(child=>mentions(text,child.id) || mentions(text,child.title))
    const requested = new Set(Object.entries(modeNames).filter(([label])=>mentions(text,label)).map(([,value])=>value))
    const [child] = mentioned
    if (!wantsChange || mentioned.length!==1 || requested.size!==1 || !requested.has(mode))
      throw appError('delegationAccessNeedsHumanRequest')
    if (id !== undefined ? id !== child.id : resolveDestination([child], name).status !== 'unique')
      throw appError('delegationAccessChoiceMismatch')
    return { status:'confirmation-required', sessionId:child.id, title:child.title, accessMode:mode,
      message:formatMessage(appError('confirmDelegationAccessByHuman',child.title,mode).issue,locale),
      confirmationPrompt:locale==='pt-BR' ? `Altere o acesso de ${child.id} para ${mode}.` : `Set access for ${child.id} to ${mode}.`,
    }
  }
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
