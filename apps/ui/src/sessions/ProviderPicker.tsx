export const providerLabel=(value:string)=>value==='claude' ? 'Claude Code' : 'Codex'

export function ProviderPicker({label,value,onChange}:{label:string;value:string;onChange:(value:string)=>void}) {
  return <label>{label}<select value={value} onChange={event=>onChange(event.target.value)}>
    <option value="codex">Codex</option><option value="claude">Claude Code</option>
  </select></label>
}
