import { createAppearanceBootstrapScript, type AppearanceBootstrapOptions } from '../theme/bootstrap.js'

export interface ViteAppearanceBootstrapPluginOptions extends AppearanceBootstrapOptions {
  /** Where to inject the inline `<script>` tag inside `index.html`. Defaults to `'head-prepend'`. */
  injectTo?: 'head-prepend' | 'head'
  /** Optional CSP nonce attribute added to the injected `<script>` element. */
  nonce?: string
}

export interface ViteHtmlTagDescriptor {
  tag: string
  attrs?: Record<string, string | boolean | undefined>
  children?: string
  injectTo?: 'head' | 'body' | 'head-prepend' | 'body-prepend'
}

export interface ViteAppearanceBootstrapPlugin {
  name: string
  enforce: 'pre'
  transformIndexHtml: (html: string) => { html: string; tags: ViteHtmlTagDescriptor[] }
}

/**
 * Vite HTML plugin injecting the zero-FOUC GKit appearance bootstrap script into `index.html`
 * during both `vite dev` and `vite build`. Zero runtime dependency on `vite`.
 */
export function viteAppearanceBootstrapPlugin(
  options: ViteAppearanceBootstrapPluginOptions = {},
): ViteAppearanceBootstrapPlugin {
  const { injectTo = 'head-prepend', nonce, ...bootstrapOptions } = options
  const script = createAppearanceBootstrapScript(bootstrapOptions)

  return {
    name: 'gkit:appearance-bootstrap',
    enforce: 'pre',
    transformIndexHtml(html: string) {
      return {
        html,
        tags: [
          {
            tag: 'script',
            ...(nonce ? { attrs: { nonce } } : {}),
            children: script,
            injectTo,
          },
        ],
      }
    },
  }
}
