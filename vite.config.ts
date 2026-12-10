import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@shared': resolve(__dirname, 'src/shared'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // Node 25+ exposes an experimental global localStorage without --localstorage-file,
    // which shadows jsdom's Storage implementation unless disabled on worker processes.
    ...(nodeMajor >= 25
      ? {
          pool: 'forks' as const,
          poolOptions: {
            forks: {
              execArgv: ['--no-experimental-webstorage'],
            },
          },
        }
      : {}),
  },
});
