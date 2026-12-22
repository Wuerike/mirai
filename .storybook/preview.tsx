import type { Preview } from '@storybook/react-vite'
import '../apps/ui/src/styles'
import { officialThemes } from '../packages/contracts/src/catalog'

export default {
  globalTypes: {
    theme: { toolbar: { icon: 'paintbrush', items: [...officialThemes], dynamicTitle: true } },
    locale: { toolbar: { icon: 'globe', items: ['pt-BR','en'], dynamicTitle: true } },
  },
  initialGlobals: { theme: 'dark', locale: 'pt-BR' },
  decorators: [(Story, {globals}) => {
    document.documentElement.dataset.theme = globals.theme
    document.documentElement.lang = globals.locale
    localStorage.setItem('mirai.locale.v1', globals.locale)
    return <div key={globals.locale} style={{color:'var(--text)',background:'var(--canvas)',padding:'var(--space-6)'}}><Story/></div>
  }],
} satisfies Preview
