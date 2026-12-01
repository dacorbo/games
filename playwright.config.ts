import { defineConfig } from '@playwright/test';

// Workers read this file too, and have to agree with the runner.
const port = (process.env.E2E_PORT ??= String(20_000 + Math.floor(Math.random() * 20_000)));

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'node_modules/.cache/e2e',
  workers: 2,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1000, height: 700 },
    actionTimeout: 20_000,
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  webServer: {
    command: 'npm run start',
    url: `http://localhost:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore', stderr: 'pipe',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 2000 },
    // The real limits apply. Each browser says it comes from a house of its own (see `visit` in e2e/kit.ts), as if through a proxy.
    env: { PORT: port, TRUST_PROXY: '1', TUNNEL_HOST: '' },
  },
});
