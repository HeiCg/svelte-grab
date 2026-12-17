// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
	DEFAULT_GENERIC_COMPONENT_PATTERNS,
	formatForAgent,
	formatMultipleForAgent,
	isGenericComponentFile
} from '../src/lib/utils/agent-format';
import type { StackEntry } from '../src/lib/types';

const deps = {
	includeHtml: false,
	getHTMLPreview: () => '',
	extractComponentName: (file: string) => file.split('/').pop()?.replace('.svelte', '') ?? null,
	shortenPath: (file: string) => file
};

describe('formatForAgent component stack labels', () => {
	it('labels block entries as blocks and components by their tag', () => {
		const entries: StackEntry[] = [
			{
				type: 'element',
				file: 'src/components/List.svelte',
				line: 8,
				column: 3,
				componentName: 'List'
			},
			{ type: 'each', file: 'src/components/List.svelte', line: 7, column: 1 },
			{ type: 'component', file: 'src/App.svelte', line: 20, column: 1, componentName: 'List' },
			{ type: 'render', file: 'src/App.svelte', line: 30, column: 1 }
		];

		const out = formatForAgent(entries, null, deps);

		expect(out).toContain('1. List (src/components/List.svelte:8)');
		expect(out).toContain('2. {#each} (src/components/List.svelte:7)');
		expect(out).toContain('3. List (src/App.svelte:20)');
		expect(out).toContain('4. {@render} (src/App.svelte:30)');
	});
});

describe('formatForAgent each item index', () => {
	it('shows the item position on the each line', () => {
		const entries: StackEntry[] = [
			{ type: 'element', file: 'src/List.svelte', line: 8, column: 3, componentName: 'List' },
			{
				type: 'each',
				file: 'src/List.svelte',
				line: 7,
				column: 1,
				componentName: 'List',
				itemIndex: 2,
				itemCount: 10
			}
		];
		expect(formatForAgent(entries, null, deps)).toContain(
			'2. {#each} item 3 of 10 (src/List.svelte:7)'
		);
	});
});

describe('generic UI component collapsing', () => {
	// Element inside shadcn's Button (which renders bits-ui via <Slot>), used by
	// SettingsForm, used by the page.
	const shadcnStack: StackEntry[] = [
		{
			type: 'element',
			file: '/app/src/lib/components/ui/button/Button.svelte',
			line: 12,
			column: 2,
			componentName: 'Button'
		},
		{
			type: 'component',
			file: '/app/src/lib/components/ui/button/Button.svelte',
			line: 10,
			column: 1,
			componentName: 'Slot'
		},
		{
			type: 'component',
			file: '/app/src/lib/SettingsForm.svelte',
			line: 20,
			column: 3,
			componentName: 'Button'
		},
		{
			type: 'component',
			file: '/app/src/routes/+page.svelte',
			line: 4,
			column: 1,
			componentName: 'SettingsForm'
		}
	];

	it('matches the default patterns', () => {
		expect(isGenericComponentFile('/app/src/lib/components/ui/button/Button.svelte')).toBe(true);
		expect(isGenericComponentFile('/app/node_modules/bits-ui/dist/Button.svelte')).toBe(true);
		expect(isGenericComponentFile('/repo/packages/bits-ui/src/Dialog.svelte')).toBe(true);
		expect(isGenericComponentFile('/repo/node_modules/@ark-ui/svelte/x.svelte')).toBe(true);
		expect(isGenericComponentFile('C:\\app\\src\\lib\\components\\ui\\Card.svelte')).toBe(true);
		expect(isGenericComponentFile('/app/src/lib/SettingsForm.svelte')).toBe(false);
		expect(isGenericComponentFile('/app/src/lib/build/Thing.svelte')).toBe(false);
		expect(DEFAULT_GENERIC_COMPONENT_PATTERNS).toContain('/components/ui/');
	});

	it('collapses consecutive generic entries and names the nearest app component', () => {
		const out = formatForAgent(shadcnStack, null, deps);
		expect(out).toContain('Component: <SettingsForm> (via <Button>)');
		expect(out).toContain('  … 2 UI primitives (Button, Slot)');
		expect(out).toContain('1. Button (/app/src/lib/SettingsForm.svelte:20)');
		expect(out).toContain('2. SettingsForm (/app/src/routes/+page.svelte:4)');
		expect(out).not.toContain('components/ui/button');
	});

	it('collapses a generic run in the middle and keeps the header', () => {
		const entries: StackEntry[] = [
			{
				type: 'element',
				file: '/app/src/routes/+page.svelte',
				line: 9,
				column: 2,
				componentName: '+page'
			},
			{
				type: 'render',
				file: '/app/src/lib/components/ui/dialog/DialogContent.svelte',
				line: 5,
				column: 1,
				componentName: 'DialogContent'
			},
			{
				type: 'component',
				file: '/app/src/routes/+page.svelte',
				line: 7,
				column: 1,
				componentName: 'DialogContent'
			}
		];
		const out = formatForAgent(entries, null, deps);
		expect(out).toContain('Component: <+page>\n');
		expect(out).toContain('1. +page (/app/src/routes/+page.svelte:9)');
		expect(out).toContain('  … 1 UI primitive (DialogContent)');
		expect(out).toContain('2. DialogContent (/app/src/routes/+page.svelte:7)');
	});

	it('falls back to the full stack when every entry is generic', () => {
		const allGeneric = shadcnStack.slice(0, 2);
		const out = formatForAgent(allGeneric, null, deps);
		expect(out).toContain('Component: <Button>');
		expect(out).not.toContain('UI primitive');
		expect(out).toContain('1. Button (/app/src/lib/components/ui/button/Button.svelte:12)');
		expect(out).toContain('2. Slot (/app/src/lib/components/ui/button/Button.svelte:10)');
	});

	it('honours custom patterns (strings and RegExps) and [] disables collapsing', () => {
		const entries: StackEntry[] = [
			{ type: 'element', file: '/app/src/design/Btn.svelte', line: 1, column: 0 },
			{
				type: 'component',
				file: '/app/src/Form.svelte',
				line: 2,
				column: 0,
				componentName: 'Btn'
			}
		];
		const custom = formatForAgent(entries, null, {
			...deps,
			genericComponentPatterns: [/\/design\//]
		});
		expect(custom).toContain('Component: <Form> (via <Btn>)');
		expect(custom).toContain('… 1 UI primitive (Btn)');

		const off = formatForAgent(shadcnStack, null, { ...deps, genericComponentPatterns: [] });
		expect(off).toContain('Component: <Button>');
		expect(off).not.toContain('UI primitive');
		expect(isGenericComponentFile('/a/design/X.svelte', ['/design/'])).toBe(true);
		expect(isGenericComponentFile('/a/components/ui/X.svelte', ['/design/'])).toBe(false);
		expect(isGenericComponentFile('/a/X.svelte', [/x\.svelte$/gi])).toBe(true);
		expect(isGenericComponentFile('/a/X.svelte', [/x\.svelte$/gi])).toBe(true); // lastIndex reset
	});

	it('applies to multi-element formatting', () => {
		const a = document.createElement('button');
		const b = document.createElement('span');
		const out = formatMultipleForAgent([a, b], () => shadcnStack, deps);
		expect(out.match(/\(via <Button>\)/g)).toHaveLength(2);
		expect(out.match(/… 2 UI primitives/g)).toHaveLength(2);
	});
});
