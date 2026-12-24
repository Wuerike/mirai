import type { StorybookConfig } from '@storybook/react-vite'

export default {
  framework: '@storybook/react-vite',
  staticDirs: ['../apps/ui/public'],
  stories: ['../apps/ui/src/**/*.stories.tsx'],
  core: { disableTelemetry: true },
} satisfies StorybookConfig
