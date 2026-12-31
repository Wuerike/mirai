export const themeLabels={
 light:'midoriLight',dark:'midoriDark',
 'sumire-light':'sumireLight','sumire-dark':'sumireDark',
 'sakura-light':'sakuraLight','sakura-dark':'sakuraDark',
} as const
export const defaultTheme='dark' satisfies keyof typeof themeLabels
export const officialThemes=Object.keys(themeLabels) as (keyof typeof themeLabels)[]
export const isOfficialTheme=(id:unknown):id is typeof officialThemes[number]=>officialThemes.some(theme=>theme===id)
export const resolveTheme=(id:unknown)=>isOfficialTheme(id)?id:defaultTheme

export type Theme = keyof typeof themeLabels
export function iconFolder(theme: Theme) {
  return theme === 'light' || theme === 'dark' ? `midori-${theme}` : theme
}
