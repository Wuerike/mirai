import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { promisify } from 'node:util'
import { LineClient } from '../../service/src/client'
import type { ServiceEnvironment } from './environments'

export interface WslOptions { program: string; runtime: string; dataDir?: string; approvedPid?:number }
export function decodeDistributions(bytes: Buffer): string[] {
  const encoding = bytes.includes(0) ? 'utf16le' : 'utf8'
  return bytes.toString(encoding).replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

// Only this constant is interpreted by sh. Paths and the distribution identity
// stay in positional arguments even when they contain spaces or shell syntax.
const launch = `
set -eu
linux_path() {
  case "$1" in /*|node) printf '%s\\n' "$1" ;; *) wslpath -a -u "$1" ;; esac
}
program=$(linux_path "$1")
runtime=$(linux_path "$2")
if [ -s "$HOME/.nvm/nvm.sh" ] && { ! command -v codex >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; }; then
  set +u
  . "$HOME/.nvm/nvm.sh"
  set -u
fi
if [ -n "\${5:-}" ]; then exec "$runtime" "$program" --bridge-update "$3" "$4" "$5"; fi
if [ -n "$4" ]; then exec "$runtime" "$program" --bridge "$3" "$4"; fi
exec "$runtime" "$program" --bridge "$3"
`
export function wslInvocation(distribution: string, options: WslOptions) {
  if (!distribution.trim() || /[\r\n\0]/.test(distribution)) throw Error('Distribuição inválida')
  return ['--distribution', distribution, '--exec', '/bin/sh', '-c', launch, 'mirai-wsl',
    options.program, options.runtime, `wsl:${distribution}`, options.dataDir ?? '', ...(options.approvedPid===undefined ? [] : [String(options.approvedPid)])]
}
export function openWslBridge(distribution: string, options: WslOptions,
  start: (file: string, args: string[]) => ChildProcessWithoutNullStreams =
    (file, args) => spawn(file, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })) {
  const child = start('wsl.exe', wslInvocation(distribution, options))
  const client = new LineClient(child.stdout, child.stdin)
  let diagnostic = ''
  child.stderr.on('data', chunk => { diagnostic = (diagnostic + String(chunk)).slice(-2048) })
  child.once('error', error => client.close(error))
  child.once('exit', code => client.close(Error(diagnostic.trim() || `Ponte WSL encerrada (${code})`)))
  return { process: child, client }
}
export async function discoverWsl(options: WslOptions): Promise<ServiceEnvironment[]> {
  try {
    const { stdout } = await promisify(execFile)('wsl.exe', ['--list', '--quiet'], { encoding: 'buffer', windowsHide: true, timeout: 5000 })
    return decodeDistributions(stdout).map(distribution => ({
      id: `wsl:${distribution}`, label: `${distribution} (WSL)`,
      connect: async approvedPid => openWslBridge(distribution, {...options,approvedPid}).client,
    }))
  } catch { return [] } // WSL is optional on a native Windows installation.
}
