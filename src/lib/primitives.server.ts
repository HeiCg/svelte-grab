// SSR stub of `svelte-grab/primitives` (the `node` export condition), like
// index.server.ts for the main entry: same exports, nothing to inspect on the
// server. The browser module is the source of truth for the signatures.
import type * as Primitives from './primitives.js';

export type {
	StackEntry,
	EditorId,
	ElementContext,
	FormatElementContextOptions,
	OpenInEditorOptions,
	FreezePageUpdatesOptions
} from './primitives.js';

const noop = () => {};
const needsBrowser = (name: string) => () => {
	throw new Error(`svelte-grab/primitives: ${name}() needs a browser DOM`);
};

export const getComponentStack: typeof Primitives.getComponentStack = () => [];
export const findSvelteOwner: typeof Primitives.findSvelteOwner = () => null;
export const getElementContext: typeof Primitives.getElementContext =
	needsBrowser('getElementContext');
export const formatElementContext: typeof Primitives.formatElementContext =
	needsBrowser('formatElementContext');
export const freezeAnimations: typeof Primitives.freezeAnimations = () => noop;
export const freezePageUpdates: typeof Primitives.freezePageUpdates = () => noop;
export const isPageUpdatesFrozen: typeof Primitives.isPageUpdatesFrozen = () => false;
export const openInEditor: typeof Primitives.openInEditor = noop;
export const isSvelteDevMode: typeof Primitives.isSvelteDevMode = () => false;
