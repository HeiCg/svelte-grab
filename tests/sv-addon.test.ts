import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readSkillFiles } from '../src/utils/packaged-skills.js';
import { type SkillFile } from '../src/cli/skills-plan.js';
import { AGENTS_MD_MARKER, CLAUDE_MD_MARKER } from '../src/cli/agents.js';
import {
	runSvelteGrabAddon,
	nextStepsFor,
	resolveKitVersion,
	packagedSkillFiles,
	svelteGrabRange,
	ADDON_ID,
	DEV_DEPENDENCIES,
	type AddonRunContext,
	type SvelteGrabAddonOptions
} from '../src/sv/plan.js';
import addon from '../src/sv/index.js';

const MANIFEST = '.claude/skills/.svelte-grab-skills.json';
const CODEX_MANIFEST = '.agents/skills/.svelte-grab-skills.json';
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const ROOT_PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8'));
/** What the add-on installs by default: the repo skills/ folder (the package one once published). */
const SKILL_FILES = readSkillFiles(fileURLToPath(new URL('../skills/', import.meta.url)));
const SKILLS_VERSION: string = ROOT_PKG.version;

/**
 * In-memory stand-in for sv's `run()` context: `sv.file` runs the edit
 * synchronously like sv's engine does (content '' for a missing file, `false`
 * leaves the file as is).
 */
function fakeWorkspace(
	files: Record<string, string>,
	opts: {
		isKit?: boolean;
		language?: 'ts' | 'js';
		deps?: Record<string, string>;
		options?: Partial<SvelteGrabAddonOptions>;
	} = {}
) {
	const fs = { ...files };
	const devDeps: Record<string, string> = {};
	const touched: string[] = [];
	const ctx: AddonRunContext = {
		sv: {
			file(path, edit) {
				const next = edit(fs[path] ?? '');
				if (next !== false) {
					fs[path] = next;
					touched.push(path);
				}
			},
			devDependency(pkg, version) {
				devDeps[pkg] = version;
			}
		},
		options: opts.options ?? {},
		isKit: opts.isKit ?? true,
		language: opts.language ?? 'ts',
		file: { viteConfig: 'vite.config.ts' },
		directory: { src: 'src', kitRoutes: 'src/routes' },
		dependencyVersion: (pkg) => opts.deps?.[pkg]
	};
	return { ctx, fs, devDeps, touched };
}

const SV_KIT_VITE = `import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter()
		})
	]
});
`;

const SV_KIT_LAYOUT = `<script lang="ts">
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
`;

describe('sv add-on (runSvelteGrabAddon)', () => {
	it('sets up a fresh `sv create` Kit project with the defaults', () => {
		const ws = fakeWorkspace({
			'vite.config.ts': SV_KIT_VITE,
			'src/routes/+layout.svelte': SV_KIT_LAYOUT
		});
		const report = runSvelteGrabAddon(ws.ctx);

		expect(report.enableMcp).toBe(true);
		expect(report.mcpServersAdded).toEqual(['svelte-grab', 'svelte']);
		expect(report.codexServersAdded).toEqual(['svelte-grab', 'svelte']);
		expect(report.vitePlugin).toBe('added');
		expect(report.layout).toBe('written');
		expect(report.agentsMd).toBe('created');
		expect(ws.touched).toEqual([
			'.mcp.json',
			'.codex/config.toml',
			'vite.config.ts',
			'src/routes/+layout.svelte',
			...SKILL_FILES.map((f) => `.claude/skills/${f.path}`),
			MANIFEST,
			...SKILL_FILES.map((f) => `.agents/skills/${f.path}`),
			CODEX_MANIFEST,
			'AGENTS.md'
		]);
		expect(ws.fs['.codex/config.toml']).toContain(
			'[mcp_servers.svelte-grab]\ncommand = "npx"\nargs = ["svelte-grab-mcp", "--stdio"]'
		);
		expect(ws.fs['AGENTS.md']).toContain(AGENTS_MD_MARKER);
		expect(ws.fs['CLAUDE.md']).toBeUndefined();

		const mcp = JSON.parse(ws.fs['.mcp.json']);
		expect(Object.keys(mcp.mcpServers)).toEqual(['svelte-grab', 'svelte']);
		expect(ws.fs['vite.config.ts']).toContain("import { svelteGrab } from 'svelte-grab/vite';");
		expect(ws.fs['vite.config.ts']).toContain('\t\t}),\n\t\tsvelteGrab()\n\t]');
		// No Kit range in the fake deps: the `sv create` Kit 3 shape (no svelte.config.*,
		// sveltekit({ ... })) picks Kit 3's `$app/env`.
		expect(ws.fs['src/routes/+layout.svelte']).toContain("import { dev } from '$app/env';");
		expect(ws.fs['src/routes/+layout.svelte']).toContain(
			'{#if dev}\n\t<SvelteDevKit enableMcp />\n{/if}'
		);

		expect(ws.devDeps).toEqual(DEV_DEPENDENCIES);
	});

	it('creates the layout (lang="ts") when the project has none', () => {
		const ws = fakeWorkspace({ 'vite.config.ts': SV_KIT_VITE });
		runSvelteGrabAddon(ws.ctx);
		expect(ws.fs['src/routes/+layout.svelte'].startsWith('<script lang="ts">')).toBe(true);
	});

	it('is idempotent', () => {
		const ws = fakeWorkspace({
			'vite.config.ts': SV_KIT_VITE,
			'src/routes/+layout.svelte': SV_KIT_LAYOUT
		});
		runSvelteGrabAddon(ws.ctx);
		const snapshot = { ...ws.fs };
		ws.touched.length = 0;
		const second = runSvelteGrabAddon(ws.ctx);
		expect(ws.touched).toEqual([]);
		expect(ws.fs).toEqual(snapshot);
		expect(second.vitePlugin).toBe('already-present');
		expect(second.layout).toBe('already-present');
		expect(second.enableMcp).toBe(true);
	});

	it('honours the options: no .mcp.json, no vite plugin', () => {
		const ws = fakeWorkspace(
			{ 'vite.config.ts': SV_KIT_VITE },
			{
				options: {
					mcpJson: false,
					svelteMcp: undefined,
					playwrightMcp: undefined,
					vitePlugin: false
				}
			}
		);
		const report = runSvelteGrabAddon(ws.ctx);
		expect(ws.fs['.mcp.json']).toBeUndefined();
		expect(ws.fs['.codex/config.toml']).toBeUndefined();
		expect(ws.fs['vite.config.ts']).toBe(SV_KIT_VITE);
		expect(report.enableMcp).toBe(false);
		expect(ws.fs['src/routes/+layout.svelte']).toContain('<SvelteDevKit />');
		expect(ws.devDeps).toEqual({ 'svelte-grab': DEV_DEPENDENCIES['svelte-grab'] });
	});

	it('adds playwright, keeps existing servers and skips installed deps', () => {
		const existing = JSON.stringify(
			{ mcpServers: { svelte: { type: 'http', url: 'https://mcp.svelte.dev/mcp' } } },
			null,
			'\t'
		);
		const ws = fakeWorkspace(
			{ '.mcp.json': existing, 'vite.config.ts': SV_KIT_VITE },
			{ options: { playwrightMcp: true }, deps: { 'svelte-grab': '2.0.0', zod: '4.1.0' } }
		);
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.mcpServersAdded).toEqual(['svelte-grab', 'playwright']);
		const mcp = JSON.parse(ws.fs['.mcp.json']);
		expect(mcp.mcpServers.svelte).toEqual({ type: 'http', url: 'https://mcp.svelte.dev/mcp' });
		expect(Object.keys(ws.devDeps)).toEqual(['@modelcontextprotocol/sdk']);
	});

	it('leaves an invalid .mcp.json alone and reports it', () => {
		const ws = fakeWorkspace(
			{ '.mcp.json': '{ nope', 'vite.config.ts': SV_KIT_VITE },
			{ options: { codex: false } }
		);
		const report = runSvelteGrabAddon(ws.ctx);
		expect(ws.fs['.mcp.json']).toBe('{ nope');
		expect(report.enableMcp).toBe(false);
		expect(nextStepsFor(report).join('\n')).toMatch(/not valid JSON/);
	});

	it('reports a vite config it cannot edit in nextSteps', () => {
		const custom = 'export default defineConfig(() => ({ plugins: plugins() }));\n';
		const ws = fakeWorkspace({ 'vite.config.ts': custom });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.vitePlugin).toBe('manual');
		expect(ws.fs['vite.config.ts']).toBe(custom);
		expect(nextStepsFor(report).join('\n')).toContain('svelte-grab/vite');
	});

	it('plain Vite + Svelte: edits src/App.svelte, or asks for a manual step without it', () => {
		const vite =
			"import { svelte } from '@sveltejs/vite-plugin-svelte';\nexport default { plugins: [svelte()] };\n";
		const withApp = fakeWorkspace(
			{ 'vite.config.ts': vite, 'src/App.svelte': '<h1>hi</h1>\n' },
			{ isKit: false }
		);
		expect(runSvelteGrabAddon(withApp.ctx).layout).toBe('written');
		expect(withApp.fs['src/App.svelte']).toContain('<SvelteDevKit enableMcp />');
		expect(withApp.fs['vite.config.ts']).toContain('plugins: [svelte(), svelteGrab()]');

		const noApp = fakeWorkspace({ 'vite.config.ts': vite }, { isKit: false });
		const report = runSvelteGrabAddon(noApp.ctx);
		expect(report.layout).toBe('manual');
		expect(noApp.fs['src/App.svelte']).toBeUndefined();
		expect(nextStepsFor(report).join('\n')).toContain('<SvelteDevKit enableMcp />');
	});
});

describe('sv add-on: definition and package contract', () => {
	it('adds svelte-grab at the version the add-on ships with', () => {
		expect(DEV_DEPENDENCIES['svelte-grab']).toBe(`^${ROOT_PKG.version}`);
		expect(svelteGrabRange('2.1.0-next.3')).toBe('^2.1.0-next.3');
		expect(svelteGrabRange(null)).toBe('^2.0.0');
	});

	it('default export is the add-on: id = package name, boolean options, run + nextSteps wired', () => {
		expect(addon.id).toBe(ADDON_ID);
		expect(ADDON_ID).toBe(ROOT_PKG.name);
		expect(Object.keys(addon.options)).toEqual([
			'mcpJson',
			'svelteMcp',
			'playwrightMcp',
			'vitePlugin',
			'skills',
			'codex'
		]);
		for (const q of Object.values(addon.options)) expect(q.type).toBe('boolean');
		expect(addon.options.svelteMcp.condition?.({ mcpJson: false })).toBe(false);
		expect(addon.options.playwrightMcp.condition?.({ mcpJson: true })).toBe(true);

		const ws = fakeWorkspace({ 'vite.config.ts': 'export default {};\n' });
		addon.run(ws.ctx);
		expect(ws.fs['.mcp.json']).toBeDefined();
		// The unsupported Vite config is reported through nextSteps, after run().
		expect(addon.nextSteps().join('\n')).toContain('svelte-grab/vite');
	});

	it('package.json meets what sv requires to load `npx sv add svelte-grab`', () => {
		// sv imports `<pkg>/sv` when exports maps it, then `<pkg>`.
		expect(ROOT_PKG.exports['./sv']).toEqual({
			types: './dist/sv/index.d.ts',
			default: './dist/sv/index.js'
		});
		// sv rejects a package without `sv` in peerDependencies; optional, so apps do not install it.
		expect(ROOT_PKG.peerDependencies.sv).toMatch(/^\^1\./);
		expect(ROOT_PKG.peerDependenciesMeta.sv).toEqual({ optional: true });
		expect(ROOT_PKG.keywords).toContain('sv-add');
		// The add-on reads skills/ and package.json from the unpacked tarball.
		expect(ROOT_PKG.files).toEqual(expect.arrayContaining(['dist', 'skills']));
		// Nothing in dependencies: sv does not install them for add-ons.
		expect(ROOT_PKG.dependencies).toBeUndefined();
	});

	it('the add-on module graph imports only relative modules and node: builtins (sv installs no dependencies)', () => {
		const graph = [
			'sv/index.ts',
			'sv/plan.ts',
			'cli/transforms.ts',
			'cli/skills-plan.ts',
			'cli/agents.ts',
			'utils/packaged-skills.ts'
		];
		const specifiers = graph.flatMap((file) => {
			const src = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf-8');
			return [...src.matchAll(/^\s*(?:import|export)[^'"]*from\s+'([^']+)'/gm)].map((m) => m[1]);
		});
		expect(specifiers).toContain('node:fs');
		for (const s of specifiers) expect(s).toMatch(/^(\.\.?\/|node:)/);
	});
});

describe('sv add-on: agent skills', () => {
	const KIT = { 'vite.config.ts': SV_KIT_VITE, 'src/routes/+layout.svelte': SV_KIT_LAYOUT };

	it('reads the skills from the package skills/ folder at run time (no embedded copy)', () => {
		expect(packagedSkillFiles()).toEqual(SKILL_FILES);
		expect([...new Set(SKILL_FILES.map((f) => f.skill))]).toEqual([
			'svelte-grab',
			'svelte-grab-audit'
		]);
	});

	it('installs the skills into .claude/skills and .agents/skills by default (same planner as init), with a manifest each', () => {
		const ws = fakeWorkspace(KIT);
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.skillsWritten).toEqual([
			...SKILL_FILES.map((f) => `.claude/skills/${f.path}`),
			MANIFEST,
			...SKILL_FILES.map((f) => `.agents/skills/${f.path}`),
			CODEX_MANIFEST
		]);
		expect(ws.fs[CODEX_MANIFEST]).toBe(ws.fs[MANIFEST]);
		for (const f of SKILL_FILES) expect(ws.fs[`.claude/skills/${f.path}`]).toBe(f.content);
		expect(JSON.parse(ws.fs[MANIFEST])).toEqual({
			version: SKILLS_VERSION,
			files: Object.fromEntries(SKILL_FILES.map((f) => [f.path, sha256(f.content)]))
		});
		expect(ws.fs['AGENTS.md']).toContain('.agents/skills/svelte-grab/SKILL.md');
	});

	describe('upgrades through sv.file (manifest read and written like any file)', () => {
		const V1: SkillFile[] = [
			{ skill: 'svelte-grab', path: 'svelte-grab/SKILL.md', content: 'core v1' },
			{ skill: 'svelte-grab', path: 'svelte-grab/notes.md', content: 'notes v1' },
			{ skill: 'svelte-grab', path: 'svelte-grab/old.md', content: 'old v1' }
		];
		const V2: SkillFile[] = [
			{ skill: 'svelte-grab', path: 'svelte-grab/SKILL.md', content: 'core v2' },
			{ skill: 'svelte-grab', path: 'svelte-grab/notes.md', content: 'notes v2' }
		];
		const run = (ws: ReturnType<typeof fakeWorkspace>, files: SkillFile[], version: string) => {
			ws.ctx.skillFiles = files;
			ws.ctx.skillsVersion = version;
			ws.touched.length = 0;
			return runSvelteGrabAddon(ws.ctx);
		};

		it('updates unedited files in place, writes <file>.new for edited ones, reports what it cannot delete', () => {
			const ws = fakeWorkspace(KIT, { options: { codex: false } });
			run(ws, V1, '1.0.0');
			expect(JSON.parse(ws.fs[MANIFEST]).version).toBe('1.0.0');
			ws.fs['.claude/skills/svelte-grab/notes.md'] = 'notes v1, mine';

			const report = run(ws, V2, '2.0.0');
			expect(report.skillsWritten).toEqual([
				'.claude/skills/svelte-grab/SKILL.md',
				'.claude/skills/svelte-grab/notes.md.new',
				MANIFEST
			]);
			expect(ws.fs['.claude/skills/svelte-grab/SKILL.md']).toBe('core v2');
			expect(ws.fs['.claude/skills/svelte-grab/notes.md']).toBe('notes v1, mine');
			expect(ws.fs['.claude/skills/svelte-grab/notes.md.new']).toBe('notes v2');
			// sv cannot delete: the obsolete file stays, stays in the manifest, and nextSteps names it.
			expect(ws.fs['.claude/skills/svelte-grab/old.md']).toBe('old v1');
			expect(JSON.parse(ws.fs[MANIFEST])).toEqual({
				version: '2.0.0',
				files: {
					'svelte-grab/SKILL.md': sha256('core v2'),
					'svelte-grab/notes.md': sha256('notes v1'),
					'svelte-grab/old.md': sha256('old v1')
				}
			});
			const steps = nextStepsFor(report).join('\n');
			expect(steps).toContain('<file>.new');
			expect(steps).toContain(
				'No longer shipped by svelte-grab, delete when done: .claude/skills/svelte-grab/old.md'
			);

			// Idempotent.
			const snapshot = { ...ws.fs };
			run(ws, V2, '2.0.0');
			expect(ws.touched).toEqual([]);
			expect(ws.fs).toEqual(snapshot);
		});

		it('an empty manifest file reads as missing and is rewritten', () => {
			const ws = fakeWorkspace(
				{
					...KIT,
					'.claude/skills/svelte-grab/SKILL.md': 'core v1',
					[MANIFEST]: ''
				},
				{ options: { codex: false } }
			);
			const report = run(ws, V2, '2.0.0');
			expect(report.skillsWritten).toContain('.claude/skills/svelte-grab/SKILL.md.new');
			expect(JSON.parse(ws.fs[MANIFEST]).version).toBe('2.0.0');
		});
	});

	it('skills: false skips them', () => {
		const ws = fakeWorkspace(KIT, { options: { skills: false } });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.skillsWritten).toEqual([]);
		expect(Object.keys(ws.fs).some((p) => p.startsWith('.claude/'))).toBe(false);
	});

	it('keeps an edited skill file, writes <file>.new and says so in nextSteps', () => {
		const rel = '.claude/skills/svelte-grab/SKILL.md';
		const ws = fakeWorkspace({ ...KIT, [rel]: 'my notes\n' });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(ws.fs[rel]).toBe('my notes\n');
		expect(ws.fs[`${rel}.new`]).toBe(
			SKILL_FILES.find((f) => f.path === 'svelte-grab/SKILL.md')!.content
		);
		expect(report.skillsWritten).toContain(`${rel}.new`);
		expect(nextStepsFor(report).join('\n')).toContain('<file>.new');
	});

	it('appends the svelte-grab section to an existing AGENTS.md once', () => {
		const ws = fakeWorkspace({ ...KIT, 'AGENTS.md': '# Rules\n' });
		runSvelteGrabAddon(ws.ctx);
		expect(ws.fs['AGENTS.md'].startsWith('# Rules\n\n' + AGENTS_MD_MARKER)).toBe(true);
		expect(ws.fs['AGENTS.md']).toContain('.agents/skills/svelte-grab-audit/SKILL.md');
		const once = ws.fs['AGENTS.md'];
		ws.touched.length = 0;
		runSvelteGrabAddon(ws.ctx);
		expect(ws.fs['AGENTS.md']).toBe(once);
		expect(ws.touched).toEqual([]);
	});

	it('takes skill files from the context when given', () => {
		const ws = fakeWorkspace(KIT, {});
		ws.ctx.skillFiles = [{ skill: 'x', path: 'x/SKILL.md', content: 'X' }];
		expect(runSvelteGrabAddon(ws.ctx).skillsWritten).toEqual([
			'.claude/skills/x/SKILL.md',
			MANIFEST,
			'.agents/skills/x/SKILL.md',
			CODEX_MANIFEST
		]);
	});
});

describe('sv add-on: Codex and instruction files', () => {
	const KIT = { 'vite.config.ts': SV_KIT_VITE, 'src/routes/+layout.svelte': SV_KIT_LAYOUT };

	it('codex: false writes no Codex file and does not create AGENTS.md', () => {
		const ws = fakeWorkspace(KIT, { options: { codex: false } });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.codexServersAdded).toEqual([]);
		expect(report.agentsMd).toBe('absent');
		expect(
			Object.keys(ws.fs).filter(
				(p) => p.startsWith('.codex/') || p.startsWith('.agents/') || p === 'AGENTS.md'
			)
		).toEqual([]);
		expect(nextStepsFor(report).join('\n')).not.toContain('codex');
	});

	it('keeps existing Codex servers and tables, adds only the missing ones, idempotent', () => {
		const existing =
			'[mcp_servers.svelte]\nurl = "https://mcp.svelte.dev/mcp"\n\n[profiles.fast]\nmodel = "x"\n';
		const ws = fakeWorkspace({ ...KIT, '.codex/config.toml': existing });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.codexServersAdded).toEqual(['svelte-grab']);
		expect(ws.fs['.codex/config.toml'].startsWith(existing)).toBe(true);
		expect(ws.fs['.codex/config.toml'].match(/\[mcp_servers\.svelte\]/g)).toHaveLength(1);
		expect(nextStepsFor(report).join('\n')).toContain('trusted projects');
		const snapshot = { ...ws.fs };
		ws.touched.length = 0;
		runSvelteGrabAddon(ws.ctx);
		expect(ws.touched).toEqual([]);
		expect(ws.fs).toEqual(snapshot);
	});

	it('Codex config alone enables MCP in the layout when .mcp.json is unusable', () => {
		const ws = fakeWorkspace({ ...KIT, '.mcp.json': '{ nope' });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.enableMcp).toBe(true);
		expect(ws.fs['src/routes/+layout.svelte']).toContain('<SvelteDevKit enableMcp />');
	});

	it('adds a one-line pointer to an existing CLAUDE.md once, never creates one', () => {
		const ws = fakeWorkspace({ ...KIT, 'CLAUDE.md': '# Project\n' });
		const report = runSvelteGrabAddon(ws.ctx);
		expect(report.claudeMd).toBe('appended');
		const claude = ws.fs['CLAUDE.md'];
		expect(claude.split(CLAUDE_MD_MARKER)).toHaveLength(2);
		expect(claude).toContain('.claude/skills/svelte-grab/SKILL.md');
		ws.touched.length = 0;
		runSvelteGrabAddon(ws.ctx);
		expect(ws.fs['CLAUDE.md']).toBe(claude);
		expect(ws.touched).toEqual([]);

		const imports = fakeWorkspace({ ...KIT, 'CLAUDE.md': '@AGENTS.md\n' });
		expect(runSvelteGrabAddon(imports.ctx).claudeMd).toBe('imports-agents-md');
		expect(imports.fs['CLAUDE.md']).toBe('@AGENTS.md\n');
	});
});

describe('sv add-on: Kit version when the range is not a number', () => {
	// A Kit 2 project from `sv create` (Kit 2 era): svelte.config.js + plain sveltekit().
	const KIT2_VITE = `import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit()]
});
`;
	const KIT2_FILES = {
		'vite.config.ts': KIT2_VITE,
		'svelte.config.js': 'export default { kit: {} };\n',
		'src/routes/+layout.svelte': SV_KIT_LAYOUT
	};
	const KIT3_FILES = { 'vite.config.ts': SV_KIT_VITE, 'src/routes/+layout.svelte': SV_KIT_LAYOUT };
	const devImportOf = (files: Record<string, string>, kit: string | undefined) => {
		const ws = fakeWorkspace(files, { deps: kit === undefined ? {} : { '@sveltejs/kit': kit } });
		runSvelteGrabAddon(ws.ctx);
		return /import \{ dev \} from '([^']+)';/.exec(ws.fs['src/routes/+layout.svelte'])?.[1];
	};

	it.each(['latest', 'next', '*', 'x', 'X', '', ' latest '])(
		'treats the dist-tag/any range %j as Kit 3',
		(range) => {
			expect(resolveKitVersion(range, () => null)).toBe('3');
			expect(devImportOf(KIT2_FILES, range)).toBe('$app/env');
		}
	);

	it('keeps numeric ranges as they are', () => {
		expect(resolveKitVersion('^2.70.4', () => null)).toBe('^2.70.4');
		expect(devImportOf(KIT3_FILES, '^2.70.4')).toBe('$app/environment');
		expect(devImportOf(KIT2_FILES, '^3.2.0')).toBe('$app/env');
		expect(devImportOf(KIT2_FILES, 'workspace:^3.0.0')).toBe('$app/env');
	});

	const WORKSPACE_YAML = `packages:
  - 'apps/*'

catalog:
  svelte: ^5.61.0
  '@sveltejs/kit': ^3.1.0 # default catalog

catalogs:
  kit2:
    "@sveltejs/kit": "^2.70.4"
    vite: ^7.0.0
  legacy:
    '@sveltejs/kit': 2.0.0
`;

	it('reads catalog: and catalog:<name> from pnpm-workspace.yaml', () => {
		const files = { ...KIT2_FILES, 'pnpm-workspace.yaml': WORKSPACE_YAML };
		const read = (path: string) => (files as Record<string, string>)[path] ?? null;
		expect(resolveKitVersion('catalog:', read)).toBe('^3.1.0');
		expect(resolveKitVersion('catalog:default', read)).toBe('^3.1.0');
		expect(resolveKitVersion('catalog:kit2', read)).toBe('^2.70.4');
		expect(resolveKitVersion('catalog:legacy', read)).toBe('2.0.0');
		expect(devImportOf(files, 'catalog:')).toBe('$app/env');
		expect(devImportOf(files, 'catalog:kit2')).toBe('$app/environment');
	});

	it('reads the default catalog from catalogs.default too', () => {
		const yaml = `catalogs:\n  default:\n    '@sveltejs/kit': ^3.0.0\n`;
		expect(resolveKitVersion('catalog:', (p) => (p === 'pnpm-workspace.yaml' ? yaml : null))).toBe(
			'^3.0.0'
		);
	});

	it('a catalog entry that cannot be found falls back to the project shape', () => {
		const yaml = `catalog:\n  svelte: ^5.0.0\n`;
		const kit2 = { ...KIT2_FILES, 'pnpm-workspace.yaml': yaml };
		const kit3 = { ...KIT3_FILES, 'pnpm-workspace.yaml': yaml };
		expect(devImportOf(kit2, 'catalog:')).toBe('$app/environment');
		expect(devImportOf(kit3, 'catalog:')).toBe('$app/env');
		expect(devImportOf(KIT3_FILES, 'catalog:missing')).toBe('$app/env');
		expect(devImportOf(KIT2_FILES, 'catalog:missing')).toBe('$app/environment');
	});

	it('workspace:* (no number): Kit 3 by the project shape, else $app/environment', () => {
		// Kit 3 shape: no svelte.config.*, the Kit config inside sveltekit({ ... }).
		expect(devImportOf(KIT3_FILES, 'workspace:*')).toBe('$app/env');
		expect(devImportOf(KIT3_FILES, undefined)).toBe('$app/env');
		// A svelte.config.* (any extension) means Kit 2 or a Kit 3 project still on it: keep the safe import.
		for (const ext of ['js', 'ts', 'mjs', 'cjs']) {
			const files = { ...KIT3_FILES, [`svelte.config.${ext}`]: 'export default {};\n' };
			expect(devImportOf(files, 'workspace:*')).toBe('$app/environment');
		}
		// sveltekit() without options is not enough to tell.
		const noConfig = { 'vite.config.ts': KIT2_VITE, 'src/routes/+layout.svelte': SV_KIT_LAYOUT };
		expect(devImportOf(noConfig, 'workspace:*')).toBe('$app/environment');
	});

	it('reads files without writing them', () => {
		const ws = fakeWorkspace(
			{ ...KIT3_FILES, 'pnpm-workspace.yaml': WORKSPACE_YAML },
			{ deps: { '@sveltejs/kit': 'catalog:' }, options: { skills: false, codex: false } }
		);
		runSvelteGrabAddon(ws.ctx);
		expect(ws.touched).not.toContain('pnpm-workspace.yaml');
		expect(ws.touched.some((p) => p.startsWith('svelte.config'))).toBe(false);
	});
});
