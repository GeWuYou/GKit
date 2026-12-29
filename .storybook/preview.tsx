import type { Preview } from '@storybook/react'
import { withThemeByDataAttribute } from '@storybook/addon-themes'
import { WorkbenchUiProvider } from '../src/provider/WorkbenchUiProvider.js'
import { ToastProvider } from '../src/components/ui/ToastProvider.js'
import { ConfirmDialogProvider } from '../src/components/ui/ConfirmDialog.js'
import { ShortcutProvider } from '../src/platform/shortcuts/index.js'
import '../stories/storybook.css'

const preview: Preview = {
  decorators: [
    withThemeByDataAttribute({
      themes: {
        light: 'light',
        dark: 'dark',
      },
      defaultTheme: 'light',
      attributeName: 'data-theme',
    }),
    (Story) => (
      <WorkbenchUiProvider locale="en">
        <ShortcutProvider>
          <ConfirmDialogProvider>
            <ToastProvider renderToaster>
              <Story />
            </ToastProvider>
          </ConfirmDialogProvider>
        </ShortcutProvider>
      </WorkbenchUiProvider>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      test: 'todo',
    },
  },
}

export default preview
