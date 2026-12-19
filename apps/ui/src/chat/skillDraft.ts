import { decodeSkillMentions, skillReference, skillTokens, type CodexSkill, type SkillMention } from '@mirai/contracts'

export { decodeSkillMentions }

export function skillMentionsFor(text: string, selected: readonly SkillMention[], skills: readonly CodexSkill[] = []) {
  return skillTokens(text).flatMap(token => {
    const explicit = selected.find(item => item.start === token.start && item.end === token.end && item.name === token.name)
    if (explicit) return [explicit]
    const matching = skills.filter(skill => skill.name.toLowerCase() === token.name.toLowerCase())
    return matching.length === 1 ? [{...token, name: token.name, path: matching[0].path}] : []
  })
}

export function encodeSkills(text: string, mentions: readonly SkillMention[]) {
  let offset = 0, encoded = ''
  for (const mention of skillMentionsFor(text, mentions)) {
    encoded += text.slice(offset, mention.start) + skillReference(mention.name, mention.path)
    offset = mention.end
  }
  return encoded + text.slice(offset)
}

/** Move ranges by the actual edit when available, preserving unaffected occurrences. */
export function moveTextRanges<T extends {start: number; end: number}>(previous: string, next: string, ranges: readonly T[],
  edit?: {start: number; end: number; caret: number}) {
  if (previous === next || !ranges.length) return ranges
  const change = next.length - previous.length
  let start = edit ? Math.min(edit.start, edit.caret) : 0
  let end = edit ? Math.max(edit.end, edit.caret - change) : previous.length
  const fits = edit && start <= end && end <= previous.length &&
    start <= end + change && next.startsWith(previous.slice(0, start)) && next.endsWith(previous.slice(end))
  if (!fits) {
    start = 0
    end = previous.length
    let nextEnd = next.length
    while (start < end && start < nextEnd && previous[start] === next[start]) start++
    while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) { end--; nextEnd-- }
  }
  return ranges.flatMap(range => {
    if (range.end <= start) return [range]
    if (range.start >= end) return [{...range, start: range.start + change, end: range.end + change}]
    return []
  })
}

export const moveSkillMentions = moveTextRanges<SkillMention>

export function skillParts(text: string, mentions: readonly SkillMention[], offset: number) {
  const end = offset + text.length
  const parts: {start: number; text: string; path?: string}[] = []
  let at = offset
  for (const mention of mentions) {
    if (mention.start < offset || mention.end > end) continue
    if (at < mention.start) parts.push({start:at,text: text.slice(at - offset, mention.start - offset)})
    parts.push({start:mention.start,text: text.slice(mention.start - offset, mention.end - offset), path: mention.path})
    at = mention.end
  }
  if (at < end) parts.push({start:at,text: text.slice(at - offset)})
  return parts
}
