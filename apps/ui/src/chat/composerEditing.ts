export interface TextEdit { start: number; end: number; text: string }
export interface TextRange { start: number; end: number }

/** A bullet marker is activated by its following space. */
export function bulletMarkers(text: string, literal: readonly TextRange[]) {
  return [...text.matchAll(/^ *[-*] /gm)].map(match => match.index + match[0].length - 2)
    .filter(start => !literal.some(range => range.start === start))
}

export function bulletAtCaret(text: string, caret: number, literal: readonly TextRange[]): TextRange | undefined {
  const start = caret - 2
  if (start < 0 || !bulletMarkers(text, literal).includes(start)) return undefined
  return { start, end: caret }
}

/** Edits are ordered from the last affected line to the first. */
export function indentLines(text: string, start: number, end: number, backwards: boolean): TextEdit[] {
  const first = text.slice(0, start).lastIndexOf('\n') + 1
  const last = start === end ? end : end - 1
  const edits: TextEdit[] = []
  for (let at = first; at <= last;) {
    const length = backwards ? /^ {1,4}/.exec(text.slice(at))?.[0].length ?? 0 : 0
    if (!backwards || length) edits.push({ start: at, end: at + length, text: backwards ? '' : '    ' })
    const newline = text.indexOf('\n', at)
    if (newline === -1) break
    at = newline + 1
  }
  return edits.reverse()
}

export function moveSelection(offset: number, edit: TextEdit) {
  if (offset < edit.start) return offset
  return Math.max(edit.start, offset - (edit.end - edit.start)) + edit.text.length
}

/** Shift+Enter continues a list at the caret, including empty items. */
export function listBreak(text: string, start: number, end: number, literal: readonly TextRange[]): TextEdit | undefined {
  const remaining = text.slice(0, start) + text.slice(end)
  const lineStart = remaining.slice(0, start).lastIndexOf('\n') + 1
  const lineEnd = remaining.indexOf('\n', start)
  const line = remaining.slice(lineStart, lineEnd === -1 ? undefined : lineEnd)
  const item = /^( *)([-*]|(\d+)\.)( +)/.exec(line)
  if (!item || start < lineStart + item[0].length) return undefined
  if (literal.some(range => range.start === lineStart + item[1].length)) return undefined
  const marker = item[3] === undefined ? item[2] : `${BigInt(item[3]) + 1n}.`
  return { start, end, text: `\n${item[1]}${marker} ` }
}

/** The marks layer keeps the same text offsets and wrapping as the textarea. */
function caretRect(marks: HTMLElement, offset: number) {
  const walker = document.createTreeWalker(marks, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text
    // The trailing zero-width character represents the end of the draft,
    // including an empty last line.
    if (offset < text.length) {
      const range = document.createRange()
      range.setStart(text, offset)
      // Chromium gives a collapsed range on an empty line a zero rect at the viewport origin.
      if (text.data[offset] === '\n') range.setEnd(text, offset + 1)
      return range.getBoundingClientRect()
    }
    offset -= text.length
  }
}

export function atHistoryBoundary(field: HTMLTextAreaElement, marks: HTMLElement | null, previous: boolean) {
  const { value, selectionStart: start, selectionEnd: end } = field
  if (start !== end) return false
  if (previous ? value.slice(0, start).includes('\n') : value.slice(start).includes('\n')) return false
  if (!marks) return true
  return caretRect(marks, start)?.top === caretRect(marks, previous ? 0 : value.length)?.top
}

/** Resizing or programmatically changing the selection can reset the native scroll.
 * Keep the active caret line visible and align the text drawn behind it. */
export function syncComposerScroll(field: HTMLTextAreaElement, marks: HTMLElement | null) {
  if (!marks) return
  marks.scrollTop = field.scrollTop
  if (document.activeElement !== field) return
  const offset = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd
  if (offset === field.value.length) {
    field.scrollTop = field.scrollHeight
  } else {
    const caret = caretRect(marks, offset)
    if (!caret) return
    const bounds = marks.getBoundingClientRect()
    const halfLine = parseFloat(getComputedStyle(field).lineHeight) / 2
    const center = caret.top + caret.height / 2
    const above = center - halfLine - bounds.top
    const below = center + halfLine - bounds.bottom
    if (above < 0) field.scrollTop += above
    else if (below > 0) field.scrollTop += below
  }
  marks.scrollTop = field.scrollTop
}
