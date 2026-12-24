import type { Preview } from '@storybook/react-vite'
import '../apps/ui/src/styles'
import { defaultTheme, themeLabels } from '../packages/contracts/src/catalog'
import { translate } from '../packages/contracts/src/i18n'

const themes = Object.entries(themeLabels).map(([value, key]) => ({ value, title: translate('pt-BR', key) }))

export default {
  globalTypes: {
    theme: { toolbar: { icon: 'paintbrush', items: themes, dynamicTitle: true } },
    locale: { toolbar: { icon: 'globe', items: ['pt-BR','en'], dynamicTitle: true } },
  },
  initialGlobals: { theme: defaultTheme, locale: 'pt-BR' },
  decorators: [(Story, {globals}) => {
    document.documentElement.dataset.theme = globals.theme
    document.documentElement.lang = globals.locale
    localStorage.setItem('mirai.locale.v1', globals.locale)
    return <div key={globals.locale} style={{color:'var(--text)',background:'var(--canvas)',padding:'var(--space-6)'}}><Story/></div>
  }],
} satisfies Preview
