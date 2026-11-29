import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

import { readGitCommit } from './build/gitCommit'

const root = fileURLToPath(new URL('.', import.meta.url))

const pkg = JSON.parse(readFileSync(`${root}package.json`, 'utf8')) as { version: string }

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [vue(), vuetify({ autoImport: true })],
  define: {
    // vue-i18n: full install (global $t), no legacy API, no devtools hook in production
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
    // build info for the footer: the dev server shows `<version>+dev`; the commit comes from the
    // APP_COMMIT env (image build arg) or from the local `.git` files
    __APP_VERSION__: JSON.stringify(command === 'serve' ? `${pkg.version}+dev` : pkg.version),
    // 7 characters; in dev it is read once at config load (restart the dev server after a commit)
    __APP_COMMIT__: JSON.stringify(readGitCommit(`${root}.git`, process.env)),
    __APP_BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['app.electrical.local', 'electrical-app'],
    hmr: { host: 'app.electrical.local', protocol: 'wss', clientPort: 443 },
    watch: { usePolling: true }, // hostPath on /media/Data does not deliver inotify events reliably
  },
}))
