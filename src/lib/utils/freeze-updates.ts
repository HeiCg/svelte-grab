/**
 * Freeze page updates while the user selects an element, so a ticking UI
 * (clock, carousel, polling list) does not change under the cursor.
 *
 * Svelte 5 has no public scheduler hook, so this works one level down, on the
 * timer globals: while frozen, callbacks from `setTimeout`, `setInterval` and
 * `requestAnimationFrame` are held back and run, in order, after unfreezing.
 * Interval ticks missed while frozen collapse into one catch-up tick, then the
 * interval keeps ticking. A timeout that is not due yet keeps its delay.
 *
 * It cannot hold microtasks, promise callbacks, network callbacks (fetch, XHR,
 * WebSocket messages), DOM events or Svelte's own reactive flush: a state
 * change from any of those still renders.
 *
 * svelte-grab's own code paths use the `internal*` functions below, which call
 * the saved originals and are never held back.
 */

type TimerId = ReturnType<typeof setTimeout>;
type Callback = (...args: unknown[]) => unknown;

/** The timer globals this module wraps. */
interface TimerGlobals {
	setTimeout: typeof globalThis.setTimeout;
	clearTimeout: typeof globalThis.clearTimeout;
	setInterval: typeof globalThis.setInterval;
	clearInterval: typeof globalThis.clearInterval;
	requestAnimationFrame?: typeof globalThis.requestAnimationFrame;
	cancelAnimationFrame?: typeof globalThis.cancelAnimationFrame;
}

const WRAPPED_KEYS = [
	'setTimeout',
	'clearTimeout',
	'setInterval',
	'clearInterval',
	'requestAnimationFrame',
	'cancelAnimationFrame'
] as const;

/** Auto-unfreeze delay when `timeoutMs` is not given. */
export const DEFAULT_FREEZE_TIMEOUT_MS = 10_000;

export interface FreezePageUpdatesOptions {
	/**
	 * Unfreeze by itself after this many ms, in case the cleanup never runs.
	 * Counted from the latest `freezePageUpdates()` call. `0` or `Infinity`
	 * disables it. Default: 10 000.
	 */
	timeoutMs?: number;
	/** Called when the safety timeout unfroze the page (for every freeze still active then). */
	onAutoUnfreeze?: () => void;
}

interface Deferred {
	kind: 'timer' | 'frame';
	/** The id the page holds (timer id, or frame id), for clear/cancel. */
	id: unknown;
	run: (timestamp?: number) => void;
	cancelled: boolean;
}

const g = globalThis as unknown as TimerGlobals;
/** The same globals, writable by key (install/uninstall). */
const slots = globalThis as unknown as Record<string, unknown>;

/** Originals saved while the interceptors are installed. */
let natives: TimerGlobals | null = null;
let wrappers: TimerGlobals | null = null;
let installRefs = 0;
/** One release function per active freeze (nested freezes are counted), with its onAutoUnfreeze. */
const holds = new Map<() => void, (() => void) | undefined>();
let safetyTimer: TimerId | null = null;

let queue: Deferred[] = [];
const pendingTimers = new Map<unknown, Deferred>();
const pendingFrames = new Map<unknown, Deferred>();
/** Frame id the page holds -> real frame id, for deferred frames rescheduled after unfreeze. */
const rescheduledFrames = new Map<unknown, number>();
/** Ids for frames requested while frozen: negative, so never a real frame id. */
let nextFrozenFrameId = -1;

const noop = () => {};
const hasWindow = () => typeof window !== 'undefined' && !!window;
const frozen = () => holds.size > 0;
const current = (): TimerGlobals => natives ?? g;

/** True while at least one freeze is active. */
export function isPageUpdatesFrozen(): boolean {
	return frozen();
}

// ------------------------------------------------------------
// Internal timers (never held back)
// ------------------------------------------------------------

/** `setTimeout` for svelte-grab's own code: never deferred by a freeze. */
export const internalSetTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
	current().setTimeout.call(g, handler as Callback, timeout, ...args)) as typeof setTimeout;

/** `clearTimeout` counterpart of {@link internalSetTimeout}. */
export const internalClearTimeout = ((id?: TimerId) =>
	current().clearTimeout.call(g, id)) as typeof clearTimeout;

/** `setInterval` for svelte-grab's own code: never deferred by a freeze. */
export const internalSetInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
	current().setInterval.call(g, handler as Callback, timeout, ...args)) as typeof setInterval;

/** `clearInterval` counterpart of {@link internalSetInterval}. */
export const internalClearInterval = ((id?: TimerId) =>
	current().clearInterval.call(g, id)) as typeof clearInterval;

/** `requestAnimationFrame` for svelte-grab's own code: never deferred by a freeze. */
export const internalRequestAnimationFrame = ((cb: FrameRequestCallback) =>
	current().requestAnimationFrame!.call(g, cb)) as typeof requestAnimationFrame;

/** `cancelAnimationFrame` counterpart of {@link internalRequestAnimationFrame}. */
export const internalCancelAnimationFrame = ((id: number) =>
	current().cancelAnimationFrame?.call(g, id)) as typeof cancelAnimationFrame;

// ------------------------------------------------------------
// Interceptors
// ------------------------------------------------------------

function deferTimer(id: unknown, run: () => void): void {
	// An interval that ticks again while frozen keeps its single pending tick.
	if (pendingTimers.has(id)) return;
	const entry: Deferred = { kind: 'timer', id, run, cancelled: false };
	pendingTimers.set(id, entry);
	queue.push(entry);
}

function deferFrame(id: unknown, run: (timestamp?: number) => void): void {
	const entry: Deferred = { kind: 'frame', id, run, cancelled: false };
	pendingFrames.set(id, entry);
	queue.push(entry);
}

function cancelPending(map: Map<unknown, Deferred>, id: unknown): void {
	const entry = map.get(id);
	if (!entry) return;
	entry.cancelled = true;
	map.delete(id);
}

function createWrappers(n: TimerGlobals): TimerGlobals {
	const wrapped: TimerGlobals = {
		setTimeout: ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
			if (typeof handler !== 'function') return n.setTimeout.call(g, handler, timeout, ...args);
			const id: TimerId = n.setTimeout.call(
				g,
				() => {
					if (frozen()) deferTimer(id, () => handler.apply(g, args));
					else handler.apply(g, args);
				},
				timeout
			);
			return id;
		}) as typeof setTimeout,
		clearTimeout: ((id?: TimerId) => {
			cancelPending(pendingTimers, id);
			n.clearTimeout.call(g, id);
		}) as typeof clearTimeout,
		setInterval: ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
			if (typeof handler !== 'function') return n.setInterval.call(g, handler, timeout, ...args);
			const id: TimerId = n.setInterval.call(
				g,
				() => {
					if (frozen()) deferTimer(id, () => handler.apply(g, args));
					else handler.apply(g, args);
				},
				timeout
			);
			return id;
		}) as typeof setInterval,
		clearInterval: ((id?: TimerId) => {
			cancelPending(pendingTimers, id);
			n.clearInterval.call(g, id);
		}) as typeof clearInterval
	};
	const raf = n.requestAnimationFrame;
	const caf = n.cancelAnimationFrame;
	if (raf) {
		wrapped.requestAnimationFrame = ((cb: FrameRequestCallback) => {
			if (frozen()) {
				const id = nextFrozenFrameId--;
				deferFrame(id, (ts) => cb(ts ?? performance.now()));
				return id;
			}
			const id: number = raf.call(g, (ts: number) => {
				if (frozen()) deferFrame(id, (later) => cb(later ?? ts));
				else cb(ts);
			});
			return id;
		}) as typeof requestAnimationFrame;
	}
	if (caf) {
		wrapped.cancelAnimationFrame = ((id: number) => {
			cancelPending(pendingFrames, id);
			const real = rescheduledFrames.get(id);
			if (real !== undefined) {
				rescheduledFrames.delete(id);
				caf.call(g, real);
			}
			if (id >= 0) caf.call(g, id);
		}) as typeof cancelAnimationFrame;
	}
	return wrapped;
}

function install(): void {
	const n: TimerGlobals = {
		setTimeout: g.setTimeout,
		clearTimeout: g.clearTimeout,
		setInterval: g.setInterval,
		clearInterval: g.clearInterval,
		requestAnimationFrame:
			typeof g.requestAnimationFrame === 'function' ? g.requestAnimationFrame : undefined,
		cancelAnimationFrame:
			typeof g.cancelAnimationFrame === 'function' ? g.cancelAnimationFrame : undefined
	};
	natives = n;
	wrappers = createWrappers(n);
	for (const key of WRAPPED_KEYS) {
		if (wrappers[key]) slots[key] = wrappers[key];
	}
}

function uninstall(): void {
	if (!natives || !wrappers) return;
	for (const key of WRAPPED_KEYS) {
		// Leave a global alone if someone wrapped it after us: our wrapper then
		// stays in their chain and passes calls straight through.
		if (wrappers[key] && slots[key] === wrappers[key]) slots[key] = natives[key];
	}
	natives = null;
	wrappers = null;
}

/**
 * Wrap the timer globals with pass-through versions, without freezing. A freeze
 * only holds back callbacks of timers scheduled through the wrappers, so call
 * this early (SvelteGrab does on mount with `freezeUpdates`) to also catch
 * intervals the page starts before the first freeze. Ref-counted: the globals
 * are restored when every returned release function has run. No-op on the server.
 */
export function installUpdateInterceptors(): () => void {
	if (!hasWindow()) return noop;
	if (installRefs++ === 0) install();
	let released = false;
	return () => {
		if (released) return;
		released = true;
		if (--installRefs === 0) uninstall();
	};
}

// ------------------------------------------------------------
// Freeze / unfreeze
// ------------------------------------------------------------

function clearSafetyTimer(): void {
	if (safetyTimer !== null) internalClearTimeout(safetyTimer);
	safetyTimer = null;
}

/** Schedule what was held back, in order: timers on fresh tasks, frames on the next frame. */
function flush(): void {
	const items = queue;
	queue = [];
	const n = current();
	for (const item of items) {
		if (item.cancelled) continue;
		if (item.kind === 'timer') {
			n.setTimeout.call(
				g,
				() => {
					if (item.cancelled) return;
					if (frozen()) {
						queue.push(item); // frozen again before it ran
						return;
					}
					pendingTimers.delete(item.id);
					item.run();
				},
				0
			);
		} else if (n.requestAnimationFrame) {
			const real = n.requestAnimationFrame.call(g, (ts: number) => {
				rescheduledFrames.delete(item.id);
				if (item.cancelled) return;
				if (frozen()) {
					queue.push(item);
					return;
				}
				pendingFrames.delete(item.id);
				item.run(ts);
			});
			rescheduledFrames.set(item.id, real);
		}
	}
}

function forceUnfreeze(): void {
	const all = [...holds];
	holds.clear();
	clearSafetyTimer();
	flush();
	for (const [release] of all) release();
	for (const [, onAutoUnfreeze] of all) onAutoUnfreeze?.();
}

/**
 * Hold back page timers (`setTimeout`, `setInterval` ticks,
 * `requestAnimationFrame`) until the returned cleanup runs. Nested calls are
 * counted: updates resume after the last cleanup. Unfreezes by itself after
 * `timeoutMs` (default 10 s). No-op on the server.
 *
 * Not frozen: microtasks, promises, network callbacks, DOM events and
 * Svelte's own reactive flush.
 */
export function freezePageUpdates(options: FreezePageUpdatesOptions = {}): () => void {
	if (!hasWindow()) return noop;
	const hold = installUpdateInterceptors();
	holds.set(hold, options.onAutoUnfreeze);

	clearSafetyTimer();
	const timeoutMs = options.timeoutMs ?? DEFAULT_FREEZE_TIMEOUT_MS;
	if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
		safetyTimer = internalSetTimeout(() => {
			safetyTimer = null;
			forceUnfreeze();
		}, timeoutMs);
	}

	return () => {
		// Already released, or the safety timeout unfroze everything.
		if (!holds.delete(hold)) return;
		if (!frozen()) {
			clearSafetyTimer();
			flush();
		}
		hold();
	};
}
