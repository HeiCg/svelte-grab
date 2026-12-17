import { test, expect } from '@playwright/test';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
	call,
	connectClient,
	pageTabId,
	startMcpServer,
	stopMcpServer,
	waitForActiveTab,
	type McpServerProcess
} from './mcp-harness';

/**
 * The agent runtime in a SvelteKit 3 app (examples/playground-kit): config in
 * vite.config, `dev` from `$app/env`, HTML rendered by Kit.
 */
let server: McpServerProcess | undefined;
let client: Client;

test.beforeAll(async () => {
	server = await startMcpServer();
	client = await connectClient(server.port);
});

test.afterAll(async () => {
	await client?.close();
	await stopMcpServer(server);
});

test('an agent finds and inspects an element rendered by a snippet', async ({ page }) => {
	await page.goto(`/?mcpPort=${server!.port}`);
	await waitForActiveTab(client, await pageTabId(page));

	const found = await call(client, 'ui_find', { text: 'Pear', role: 'listitem' });
	const [match] = found.data?.matches as { ref: string }[];
	await expect(page.locator(`[data-sg-ref="${match.ref}"]`)).toHaveText('Pear');

	const inspected = await call(client, 'ui_inspect', { ref: match.ref, include: ['stack'] });
	expect(inspected.text).toContain('src/routes/+page.svelte:8');
	expect(inspected.text).toContain('{@render row()}');
});

test('the Vite plugin bridge reaches the page without transformIndexHtml', async ({ page }) => {
	await page.goto(`/?mcpPort=${server!.port}`);
	await expect
		.poll(() => page.evaluate(() => Reflect.get(window, '__SVELTE_GRAB_VITE__')))
		.toMatchObject({ hmrBridge: true, importersEndpoint: '/__svelte-grab/importers' });
});
