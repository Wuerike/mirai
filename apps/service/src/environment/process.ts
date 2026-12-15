import { execFile, type ExecFileOptions } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

// The detached service has no console for these children to inherit on Windows.
export function runTool(file: string, args: string[], options: ExecFileOptions) {
  return exec(file, args, { ...options, windowsHide: true, encoding: 'utf8' })
}

export function runBinaryTool(file: string, args: string[], options: ExecFileOptions) {
  return exec(file, args, { ...options, windowsHide: true, encoding: 'buffer' })
}
