import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/** The identity of a service program file: two builds with the same API revision still differ here. */
export function buildOf(program: string) {
  try { return createHash('sha256').update(readFileSync(program)).digest('hex').slice(0, 16) }
  catch { return undefined }
}

/** The build this process runs, read once at start: rebuilding the file on disk does not change it. */
export const runningBuild = buildOf(process.argv[1] ?? '')
