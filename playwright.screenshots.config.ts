import { defineConfig, devices } from '@playwright/test'

// Generates the screenshots of the user guide (docs/src/images/{uk,en}); not part of the default e2e suite.
// Runs in the electrical-e2e container against the dev server; the API is mocked with page.route.
//   kubectl exec deployment/electrical-e2e -c playwright -- npx playwright test -c playwright.screenshots.config.ts
export default defineConfig({
  testDir: 'e2e-screenshots',
  // the default `playwright.config.ts` only looks in `e2e/`, vitest only picks `*.spec.ts` / `*.test.ts`
  testMatch: '**/*.shots.ts',
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  outputDir: 'test-results/screenshots',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://electrical-app:5173',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    // fixed time zone: the dates of the mocked data are formatted the same on every machine
    timezoneId: 'Europe/Kyiv',
  },
  // the app picks its language from the browser (no profile locale, nothing in localStorage)
  projects: [
    { name: 'uk', use: { locale: 'uk-UA' } },
    { name: 'en', use: { locale: 'en-US' } },
  ],
})
