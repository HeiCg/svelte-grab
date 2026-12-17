import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright e2e config for svelte-grab.
 *
 * The tests drive the demo app in `examples/playground`, which mounts the REAL
 * library source (`src/lib`) via a Vite alias. The demo MUST be served by
 * `vite dev` (not a production build) because svelte-grab's dev tools only
 * activate when Svelte's dev-mode `__svelte_meta` is present on DOM nodes, and
 * that metadata is only emitted by the @sveltejs/vite-plugin-svelte dev build.
 *
 * Port: `SG_E2E_PORT` (default 5189). The playground's vite.config.ts reads the
 * same variable, so a second run (`SG_E2E_PORT=5219 npx playwright test`) gets
 * its own dev server. With a custom port an existing server is never reused:
 * whatever already listens there is not known to be this playground.
 *
 * `e2e/sveltekit.spec.ts` runs against a second app, the SvelteKit 3 one in
 * `examples/playground-kit`, on `SG_E2E_KIT_PORT` (default: SG_E2E_PORT + 1).
 */

const PORT = Number(process.env.SG_E2E_PORT || 5189);
const BASE_URL = `http://localhost:${PORT}`;
const KIT_PORT = Number(process.env.SG_E2E_KIT_PORT || PORT + 1);
const KIT_URL = `http://localhost:${KIT_PORT}`;
const reuseExistingServer = !process.env.CI && !process.env.SG_E2E_PORT;

export default defineConfig({
	testDir: './e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	workers: process.env.CI ? 1 : 2,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	timeout: 30_000,
	expect: { timeout: 7_000 },

	use: {
		baseURL: BASE_URL,
		headless: true,
		trace: 'on-first-retry',
		// The grab/style/a11y tools read & write the system clipboard; grant the
		// Chromium permissions so navigator.clipboard works headlessly.
		permissions: ['clipboard-read', 'clipboard-write']
	},

	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
			testIgnore: /(hmr|sveltekit)\.spec\.ts$/
		},
		{
			name: 'kit',
			use: { ...devices['Desktop Chrome'], baseURL: KIT_URL },
			testMatch: /sveltekit\.spec\.ts$/
		},
		{
			// hmr.spec.ts edits playground files on disk; the HMR updates it
			// triggers would land in other specs' pages, so it runs after them.
			name: 'hmr',
			use: { ...devices['Desktop Chrome'] },
			testMatch: /hmr\.spec\.ts$/,
			dependencies: ['chromium']
		}
	],

	webServer: [
		{
			command: 'npm --prefix examples/playground run dev',
			env: { SG_E2E_PORT: String(PORT) },
			url: BASE_URL,
			reuseExistingServer,
			timeout: 120_000,
			stdout: 'pipe',
			stderr: 'pipe'
		},
		{
			command: 'npm --prefix examples/playground-kit run dev',
			env: { SG_E2E_KIT_PORT: String(KIT_PORT) },
			url: KIT_URL,
			reuseExistingServer: reuseExistingServer && !process.env.SG_E2E_KIT_PORT,
			timeout: 120_000,
			stdout: 'pipe',
			stderr: 'pipe'
		}
	]
});
