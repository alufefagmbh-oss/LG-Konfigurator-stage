import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/LG-Konfigurator-stage/',
  plugins: [react()],
  assetsInclude: ['**/*.wasm'],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['opencascade.js'] },
})
