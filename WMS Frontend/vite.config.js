import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
    },
    server: {
        port: 5173,
        open: true,
        // Dev: browser → same origin (/api, /auth) → forwards to Node on 3001 (avoids CORS + clearer errors)
        proxy: {
            '/api': {
                target: 'http://localhost:3001',
                changeOrigin: true,
            },
            '/auth': {
                target: 'http://localhost:3001',
                changeOrigin: true,
            },
        },
    },
})
