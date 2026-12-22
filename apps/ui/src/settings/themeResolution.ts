import {applyColors,type Preset} from './appearance'
import {profile} from './profile'

export function applyCurrent(){
  const {values}=profile()
  applyColors(values['workbench.colorTheme'] as Preset,
    values['workbench.colorCustomizations'] as Record<string,string> ?? {},
    values['mirai.colors'] as Record<string,string> | undefined)
}
