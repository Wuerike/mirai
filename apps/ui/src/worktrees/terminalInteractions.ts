import { WebLinksAddon } from '@xterm/addon-web-links'
import type { Terminal } from '@xterm/xterm'

export function terminalInteractions(terminal: Terminal, onError: (error: unknown) => void) {
  const element = terminal.element!
  const events = new AbortController()
  const options = { capture: true, signal: events.signal }
  let press: MouseEvent | undefined
  element.addEventListener('mousedown', event => {
    press = event.button === 0 ? event : undefined
  }, options)
  // xterm also activates a link when a drag ends inside the same link.
  function moved(event: MouseEvent) {
    return press?.clientX !== event.clientX || press.clientY !== event.clientY
  }
  element.addEventListener('mousemove', event => {
    if (moved(event)) press = undefined
  }, options)
  element.addEventListener('mouseleave', () => { press = undefined }, options)

  function activate(event: MouseEvent, uri: string) {
    if (event.button !== 0 || moved(event) || terminal.hasSelection()) return
    if (/^https?:\/\//i.test(uri)) window.open(uri, '_blank', 'noopener,noreferrer')
  }
  terminal.options.linkHandler = { activate }
  terminal.loadAddon(new WebLinksAddon(activate))

  function copySelection() {
    const text = terminal.getSelection()
    if (text) void navigator.clipboard.writeText(text).catch(onError)
  }
  const selection = terminal.onSelectionChange(copySelection)
  terminal.attachCustomKeyEventHandler(event => {
    if (!event.ctrlKey || event.altKey || event.metaKey || event.key.toLowerCase() !== 'c') return true
    if (!event.shiftKey && !terminal.hasSelection()) return true
    event.preventDefault()
    if (event.type === 'keydown') copySelection()
    return false
  })
  return () => {
    events.abort()
    selection.dispose()
  }
}
