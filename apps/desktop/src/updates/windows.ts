import { win32 } from 'node:path'
import type { UpdateSource } from './check.ts'
import type { VerifiedPackage } from './controller.ts'
import { verifyPackage } from './download.ts'
import type { InstallResult } from './helper.ts'
import { runTool } from './recovery.ts'

export async function installWindows(executable:string, pkg:VerifiedPackage, source:UpdateSource, run=runTool):Promise<InstallResult> {
  const { path, offer, signed } = pkg
  if (!win32.isAbsolute(executable) || win32.basename(executable) !== 'Mirai.exe' ||
      offer.platform !== 'win32' || offer.arch !== 'x64' || win32.basename(path) !== `${offer.offerId}.exe` ||
      !await verifyPackage(path,offer,signed,source)) return 'failed'
  const code = await run(path,[
    '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/RESTARTEXITCODE=3010',
    '/NOCLOSEAPPLICATIONS','/NORESTARTAPPLICATIONS','/CURRENTUSER',`/DIR=${win32.dirname(executable)}`,
  ])
  if (code === 0) return 'success'
  if (code === 3010) return 'restart-required'
  return code === 2 || code === 5 ? 'denied' : 'failed'
}
