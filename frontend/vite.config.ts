import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { facebookExtension } from './extension/package.mjs'
export default defineConfig({
  plugins: [vue(), facebookExtension()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4317',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, incoming) => {
            if (incoming.headers.origin === 'http://127.0.0.1:5173')
              outgoing.setHeader('Origin', 'http://127.0.0.1:4317')
          })
        },
      },
    },
  },
  test: { environment: 'jsdom', globals: true },
})
