export type Observation='passou'|'falhou'|'pendente'
export const profiles=['windows','linux','macos','wslg','wsl:<distribuição>']
export function profileAvailability(profile:string,host:{platform:string;distro?:string;graphical:boolean}):string|undefined {
  if(profile.startsWith('wsl:') && profile.length>4) return host.platform==='win32'?undefined:'A ponte wsl.exe requer um cliente Windows.'
  if(profile==='wslg') {
    if(host.platform!=='linux' || !host.distro || !host.graphical) return 'É necessária uma distribuição WSL com sessão gráfica.'
  } else if(profile==='linux') {
    if(host.distro) return 'Este executor Linux é uma distribuição WSL.'
    if(host.platform!=='linux' || !host.graphical) return 'É necessário um desktop Linux nativo.'
  } else if(profile==='windows') {
    if(host.platform!=='win32') return 'É necessário um desktop Windows.'
  } else if(profile==='macos') {
    if(host.platform!=='darwin') return 'É necessário um desktop macOS.'
  } else throw Error('Perfil desconhecido: '+profile)
}
export function profileResult(results:Observation[]):Observation {
  if(results.includes('falhou')) return 'falhou'
  return !results.length || results.includes('pendente')?'pendente':'passou'
}
