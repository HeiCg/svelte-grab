import { fileURLToPath } from 'node:url';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { svelteGrab } from '../../src/vite/index.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SG_E2E_KIT_PORT || 5190);

export default defineConfig({
	plugins: [sveltekit(), svelteGrab()],
	// The repo source, on the server too: Vite resolves the package through its
	// "svelte" condition in SSR as well.
	resolve: { alias: { 'svelte-grab': `${repo}src/lib/index.ts` } },
	server: { port, strictPort: true, fs: { allow: [repo] } },
	optimizeDeps: { exclude: ['svelte-grab', 'html-to-image'] }
});
