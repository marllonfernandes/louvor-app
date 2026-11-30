import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const isProd = mode === 'production';

  return {
    esbuild: {
      pure: isProd ? ['console.debug'] : [],
      drop: isProd ? ['debugger'] : []
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg', 'apple-touch-icon-180x180.png', 'push-sw.js', 'badge-96x96.png', 'badge-72x72.png'],
        workbox: {
          importScripts: ['push-sw.js'],
          navigateFallbackDenylist: [/^\/oauth\//, /^\/api\//, /^\/\.well-known\//, /^\/mcp$/]
        },
        manifest: {
          name: 'Louvor App - Ministério de Louvor',
          short_name: 'Louvor App',
          description: 'App Moderno para Gestão do Ministério de Louvor, Escalas, Repertório e Equipes.',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'portrait',
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
          ]
        }
      })
    ],
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/api': {
          target: 'http://localhost:8080',
          changeOrigin: true
        }
      }
    },
    preview: {
      port: 8080,
      host: true
    }
  };
});
