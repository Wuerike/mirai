import {command,type Data} from '@mirai/contracts'

export function invoke(environmentId: string, action: string, payload: Data = {}) {
  return window.mirai!.command(command(action,{environmentId},payload))
}
