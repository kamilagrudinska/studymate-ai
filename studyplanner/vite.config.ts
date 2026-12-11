import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Kuriant lokaliai (npm run dev) /api užklausos persiunčiamos į API serverį.
// Docker aplinkoje tą patį daro nginx (nginx.conf).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:3000',
    },
  },
})
