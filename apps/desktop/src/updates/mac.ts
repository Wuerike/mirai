import type { Locale } from '@mirai/contracts'
import type { UpdateSource } from './check.ts'
import type { VerifiedPackage } from './controller.ts'
import { verifyPackage } from './download.ts'
import type { InstallResult } from './helper.ts'
import { runTool } from './recovery.ts'

const macOS = '/Applications/Mirai.app/Contents/MacOS'

export async function installMac(executable:string, pkg:VerifiedPackage, source:UpdateSource,
    locale:Locale, run=runTool):Promise<InstallResult> {
  const { offer, path, signed } = pkg
  if (executable !== `${macOS}/Mirai` || offer.platform !== 'darwin' ||
      !await verifyPackage(path,offer,signed,source)) return 'failed'
  const code = await run(`${macOS}/MiraiUpdate`,[path,signed.manifest,signed.signature,locale])
  if (code === 0) return 'success'
  return code === 126 ? 'denied' : 'failed'
}
