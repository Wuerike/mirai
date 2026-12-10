import { expect,test } from 'vitest'
import { profileAvailability,profileResult } from '../live/platform-profile'

test('matriz distingue Linux nativo, WSLg, alvo ausente e erro observado',()=>{
  const ubuntu={platform:'linux',distro:'Ubuntu',graphical:true}
  expect(profileAvailability('linux',ubuntu)).toMatch(/WSL/)
  expect(profileAvailability('macos',ubuntu)).toMatch(/macOS/)
  expect(profileAvailability('wsl:Ubuntu',ubuntu)).toMatch(/Windows/)
  expect(profileAvailability('wslg',ubuntu)).toBeUndefined()
  expect(profileAvailability('wslg',{...ubuntu,graphical:false})).toMatch(/gráfica/)
  expect(profileResult(['passou','pendente'])).toBe('pendente')
  expect(profileResult(['pendente','falhou','passou'])).toBe('falhou')
  expect(profileResult(['passou','passou'])).toBe('passou')
})
