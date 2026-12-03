/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ['.local'],
  },
  test: {
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    projects: [
      { extends: true, test: { name: 'browser', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] } },
      { extends: true, test: { name: 'server', environment: 'node', include: ['api/**/*.test.ts'] } },
    ],
  },
})
