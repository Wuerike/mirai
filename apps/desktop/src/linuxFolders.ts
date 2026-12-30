import { appError } from '@mirai/contracts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)

// Keep the same session bus connection for OpenFile and its asynchronous Response.
const chooser = `
import json, sys
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
name = "org.freedesktop.portal.Desktop"
path = "/org/freedesktop/portal/desktop"
interface = "org.freedesktop.portal.FileChooser"
proxy = Gio.DBusProxy.new_sync(bus, Gio.DBusProxyFlags.NONE, None, name, path, interface, None)
version = proxy.get_cached_property("version")
if not version or version.unpack() < 3:
    sys.exit(2)

loop = GLib.MainLoop()
response = None
def receive(bus, sender, request, interface, signal, params):
    global response
    if request == handle:
        response = params.unpack()
        loop.quit()

def disconnected(*args):
    if not proxy.get_name_owner():
        loop.quit()

proxy.connect("notify::g-name-owner", disconnected)
bus.signal_subscribe(name, "org.freedesktop.portal.Request", "Response", None, None,
                     Gio.DBusSignalFlags.NONE, receive)
options = {key: GLib.Variant("b", True) for key in ("directory", "multiple")}
args = GLib.Variant("(ssa{sv})", ("", sys.argv[1], options))
handle, = proxy.call_sync("OpenFile", args, Gio.DBusCallFlags.NONE, -1, None).unpack()
loop.run()
if response is None or response[0] not in (0, 1):
    sys.exit(2)
print(json.dumps(response[1]["uris"] if response[0] == 0 else []))
`

export async function portalFolders(title: string): Promise<string[]> {
  const { stdout } = await run('/usr/bin/python3', ['-I', '-c', chooser, title])
  return JSON.parse(stdout).map((uri: string) => fileURLToPath(uri))
}

async function zenity(title:string){
  const {stdout}=await run('zenity',['--file-selection','--directory','--multiple','--separator=\n',`--title=${title}`])
  return stdout
}

export async function linuxFolders(title:string,portal=portalFolders,fallback=zenity):Promise<string[]>{
  try{
    return await portal(title)
  }catch{
    // Older portals and desktops without PyGObject can still use Zenity.
    try{
      return (await fallback(title)).split('\n').filter(Boolean)
    }catch(error){
      const code=(error as NodeJS.ErrnoException|{code:number})?.code
      if(code===1)return []
      throw appError(code==='ENOENT'?'installZenityToSelectFolders':'invalidFolders')
    }
  }
}
