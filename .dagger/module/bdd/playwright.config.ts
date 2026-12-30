import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

const testDir = defineBddConfig({
  features: 'features/*.feature',
  steps: ['steps/web.ts', 'steps/agent-plugins.ts', 'steps/devflow.ts', 'steps/worklog.ts', 'steps/fixtures.ts'],
  outputDir: '.bddgen',
});

export default defineConfig({
  testDir,
  workers: 1,
  retries: 0,
  outputDir: '.e2e/test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: '.e2e/playwright-report', open: 'never' }],
  ],
  timeout: 120_000,
});
