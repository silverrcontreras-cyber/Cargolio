import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'bolt-api-stub',
      configureServer(server) {
        // Intercept Bolt harness /api/* calls so they return 200 instead of 404.
        // The Bolt IDE makes POST /api/deploy and similar requests to its own
        // backend; a Vite SPA has no API routes so every such call 404s otherwise.
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/api/')) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    headers: {
      // Allow this app to be embedded cross-origin (Bolt IDE preview iframe).
      'Cross-Origin-Resource-Policy': 'cross-origin',
      // Allow auth popups while keeping opener isolation elsewhere.
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
})
