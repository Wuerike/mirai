export type Availability = 'available' | 'unavailable' | 'unknown'

// Reserve the visual attributes even when the caller spreads a larger object.
export type ControlAttributes = {
  className?: never
  class?: never
  style?: never
  'data-density'?: never
  'data-action-surface'?: never
  'data-size'?: never
  'data-action'?: never
  'data-variant'?: never
  'data-availability'?: never
  'data-field'?: never
}

// Untyped callers can still supply these keys. Keep refs, events, ARIA and task markers.
export function controlAttributes<T extends ControlAttributes>({
  className: _className, class: _class, style: _style, 'data-density': _density,
  'data-action-surface': _surface,
  'data-size': _size, 'data-action': _action, 'data-variant': _variant,
  'data-availability': _availability, 'data-field': _field,
  ...attributes
}: T) {
  return attributes
}
