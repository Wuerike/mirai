import { spawn } from 'node:child_process'
import { win32 } from 'node:path'
import { type Locale, translate } from '@mirai/contracts'
import { installerFiles } from '../../packaging/targets.ts'
import type { Installation } from './manifest.ts'
import { stableVersion } from './release.ts'

export function runTool(executable:string, args:string[]) {
  return new Promise<number>((resolve,reject) => {
    const child = spawn(executable,args,{ stdio:'ignore', windowsHide:true })
    child.once('error',reject)
    child.once('exit',code => resolve(code ?? -1))
  })
}

const prompt = `
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object Windows.Forms.Form -Property @{ Text=$args[0]; StartPosition='CenterScreen'; AutoSize=$true; MaximizeBox=$false }
$panel = New-Object Windows.Forms.FlowLayoutPanel -Property @{ AutoSize=$true; Padding=16; FlowDirection='TopDown' }
$panel.Controls.Add((New-Object Windows.Forms.Label -Property @{ AutoSize=$true; Text=$args[1] }))
$panel.Controls.Add((New-Object Windows.Forms.Button -Property @{ AutoSize=$true; Text=$args[2]; DialogResult='OK' }))
$form.Controls.Add($panel)
if ($form.ShowDialog() -eq 'OK') { exit 0 }
exit 1
`

export async function recoveryDialog(target:Installation, locale:Locale, run=runTool) {
  const { version,platform,arch } = target
  const tag = `v${version}`
  const installer = installerFiles(version).find(item => item.platform === platform && item.arch === arch)
  if (!installer || !stableVersion(tag)) throw Error('Invalid recovery target')
  const title = translate(locale,'updateTitle')
  const message = translate(locale,'updateRecovery',installer.file)
  const action = translate(locale,'openOfficialInstaller')
  const close = translate(locale,'close')
  const url = `https://github.com/Wuerike/mirai/releases/tag/${tag}`
  if (platform === 'win32') {
    const root = process.env.SystemRoot ?? 'C:\\Windows'
    const powershell = win32.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe')
    const args = [title,message,action].map(text => `'${text.replaceAll("'","''")}'`).join(' ')
    if (await run(powershell,['-NoProfile','-NonInteractive','-STA','-Command',`& { ${prompt} } ${args}`]) === 0) {
      await run(win32.join(root,'explorer.exe'),[url])
    }
  } else if (platform === 'darwin') {
    const script = `on run args
      display dialog (item 2 of args) with title (item 1 of args) buttons {item 3 of args, item 4 of args} cancel button 1 default button 2
    end run`
    if (await run('/usr/bin/osascript',['-e',script,'--',title,message,close,action]) === 0) {
      await run('/usr/bin/open',[url])
    }
  } else if (await run('/usr/bin/zenity',['--question','--no-markup',`--title=${title}`,`--text=${message}`,
      `--ok-label=${action}`,`--cancel-label=${close}`]) === 0) {
    await run('/usr/bin/xdg-open',[url])
  }
}
