// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
	freezePageUpdates,
	installUpdateInterceptors,
	isPageUpdatesFrozen,
	internalSetTimeout,
	internalSetInterval,
	internalClearInterval,
	internalRequestAnimationFrame,
	DEFAULT_FREEZE_TIMEOUT_MS
} from '../src/lib/utils/freeze-updates.js';

// Fake timers replace the globals first, so the freeze wraps (and restores) the fakes.
beforeEach(() => {
	vi.useFakeTimers({
		toFake: [
			'setTimeout',
			'clearTimeout',
			'setInterval',
			'clearInterval',
			'requestAnimationFrame',
			'cancelAnimationFrame',
			'Date'
		]
	});
});

afterEach(() => {
	// Every test releases what it takes; a leak would show up as a wrapped global.
	expect(isPageUpdatesFrozen()).toBe(false);
	vi.useRealTimers();
});

describe('freezePageUpdates', () => {
	it('defers a setTimeout that fires while frozen and runs it after unfreeze', () => {
		const fake = window.setTimeout;
		const unfreeze = freezePageUpdates();
		expect(isPageUpdatesFrozen()).toBe(true);
		expect(window.setTimeout).not.toBe(fake);

		const calls: string[] = [];
		window.setTimeout((a: string) => calls.push(a), 100, 'arg');
		vi.advanceTimersByTime(500);
		expect(calls).toEqual([]);

		unfreeze();
		expect(window.setTimeout).toBe(fake);
		expect(calls).toEqual([]); // runs on a fresh task, not inside unfreeze()
		vi.advanceTimersByTime(0);
		expect(calls).toEqual(['arg']);
	});

	it('runs deferred timers in the order they were due', () => {
		const unfreeze = freezePageUpdates();
		const calls: number[] = [];
		window.setTimeout(() => calls.push(2), 20);
		window.setTimeout(() => calls.push(1), 10);
		window.setTimeout(() => calls.push(3), 30);
		vi.advanceTimersByTime(100);
		unfreeze();
		vi.advanceTimersByTime(0);
		expect(calls).toEqual([1, 2, 3]);
	});

	it('keeps the delay of a timeout that is not due yet when unfrozen', () => {
		const unfreeze = freezePageUpdates();
		const cb = vi.fn();
		window.setTimeout(cb, 1000);
		vi.advanceTimersByTime(100);
		unfreeze();
		vi.advanceTimersByTime(800);
		expect(cb).not.toHaveBeenCalled();
		vi.advanceTimersByTime(100);
		expect(cb).toHaveBeenCalledTimes(1);
	});

	it('clearTimeout cancels a deferred callback', () => {
		const unfreeze = freezePageUpdates();
		const cb = vi.fn();
		const id = window.setTimeout(cb, 10);
		vi.advanceTimersByTime(50);
		window.clearTimeout(id);
		unfreeze();
		vi.advanceTimersByTime(50);
		expect(cb).not.toHaveBeenCalled();
	});

	it('coalesces interval ticks while frozen into one, then the interval resumes', () => {
		const release = installUpdateInterceptors();
		const tick = vi.fn();
		const id = window.setInterval(tick, 100);
		vi.advanceTimersByTime(250);
		expect(tick).toHaveBeenCalledTimes(2);

		const unfreeze = freezePageUpdates();
		vi.advanceTimersByTime(1000);
		expect(tick).toHaveBeenCalledTimes(2);

		unfreeze();
		vi.advanceTimersByTime(0);
		expect(tick).toHaveBeenCalledTimes(3); // one catch-up tick
		vi.advanceTimersByTime(100);
		expect(tick).toHaveBeenCalledTimes(4); // ticking again
		window.clearInterval(id);
		release();
	});

	it('defers requestAnimationFrame callbacks and reschedules them on the next frame', () => {
		const unfreeze = freezePageUpdates();
		const frame = vi.fn();
		const cancelled = vi.fn();
		window.requestAnimationFrame(frame);
		const id = window.requestAnimationFrame(cancelled);
		window.cancelAnimationFrame(id);
		vi.advanceTimersByTime(200);
		expect(frame).not.toHaveBeenCalled();

		unfreeze();
		expect(frame).not.toHaveBeenCalled();
		vi.advanceTimersByTime(20);
		expect(frame).toHaveBeenCalledTimes(1);
		expect(typeof frame.mock.calls[0][0]).toBe('number');
		expect(cancelled).not.toHaveBeenCalled();
	});

	it('holds a requestAnimationFrame loop started before the freeze', () => {
		const release = installUpdateInterceptors();
		let frames = 0;
		let id = 0;
		const loop = () => {
			frames++;
			id = window.requestAnimationFrame(loop);
		};
		id = window.requestAnimationFrame(loop);
		vi.advanceTimersByTime(50);
		const before = frames;
		expect(before).toBeGreaterThan(0);

		const unfreeze = freezePageUpdates();
		vi.advanceTimersByTime(500);
		expect(frames).toBe(before);
		unfreeze();
		vi.advanceTimersByTime(50);
		expect(frames).toBeGreaterThan(before);
		window.cancelAnimationFrame(id);
		release();
	});

	it("never defers svelte-grab's own timers (internal*)", () => {
		const unfreeze = freezePageUpdates();
		const timeout = vi.fn();
		const interval = vi.fn();
		const frame = vi.fn();
		internalSetTimeout(timeout, 10);
		const id = internalSetInterval(interval, 10);
		internalRequestAnimationFrame(frame);
		vi.advanceTimersByTime(35);
		expect(timeout).toHaveBeenCalledTimes(1);
		expect(interval).toHaveBeenCalledTimes(3);
		expect(frame).toHaveBeenCalledTimes(1);
		internalClearInterval(id);
		unfreeze();
	});

	it('nested freezes are counted: updates stay frozen until the last unfreeze', () => {
		const outer = freezePageUpdates();
		const inner = freezePageUpdates();
		const cb = vi.fn();
		window.setTimeout(cb, 10);
		inner();
		inner(); // calling a cleanup twice is a no-op
		vi.advanceTimersByTime(50);
		expect(isPageUpdatesFrozen()).toBe(true);
		expect(cb).not.toHaveBeenCalled();
		outer();
		vi.advanceTimersByTime(0);
		expect(cb).toHaveBeenCalledTimes(1);
	});

	it('unfreezes by itself after the safety timeout (default 10 s)', () => {
		expect(DEFAULT_FREEZE_TIMEOUT_MS).toBe(10_000);
		const onAutoUnfreeze = vi.fn();
		const unfreeze = freezePageUpdates({ onAutoUnfreeze });
		const nested = freezePageUpdates();
		const cb = vi.fn();
		window.setTimeout(cb, 10);
		vi.advanceTimersByTime(9_999);
		expect(isPageUpdatesFrozen()).toBe(true);
		vi.advanceTimersByTime(1);
		expect(isPageUpdatesFrozen()).toBe(false);
		expect(onAutoUnfreeze).toHaveBeenCalledTimes(1);
		// Scheduled from inside a timer callback: the fake clock runs it one tick later.
		vi.advanceTimersByTime(1);
		expect(cb).toHaveBeenCalledTimes(1);
		// Stale cleanups after the auto-unfreeze do nothing (and do not unfreeze a later freeze).
		const later = freezePageUpdates({ timeoutMs: 50 });
		unfreeze();
		nested();
		expect(isPageUpdatesFrozen()).toBe(true);
		later();
	});

	it('custom timeoutMs, and 0 disables the safety timeout', () => {
		const short = freezePageUpdates({ timeoutMs: 100 });
		vi.advanceTimersByTime(100);
		expect(isPageUpdatesFrozen()).toBe(false);
		short();

		const forever = freezePageUpdates({ timeoutMs: 0 });
		vi.advanceTimersByTime(60_000);
		expect(isPageUpdatesFrozen()).toBe(true);
		forever();
	});

	it('restores the original globals once nothing holds the interceptors', () => {
		const original = window.setInterval;
		const release = installUpdateInterceptors();
		const unfreeze = freezePageUpdates();
		unfreeze();
		expect(window.setInterval).not.toBe(original); // still held by installUpdateInterceptors
		release();
		release();
		expect(window.setInterval).toBe(original);
	});

	it('passes callbacks straight through when not frozen', () => {
		const release = installUpdateInterceptors();
		const cb = vi.fn();
		window.setTimeout(cb, 10);
		vi.advanceTimersByTime(10);
		expect(cb).toHaveBeenCalledTimes(1);
		release();
	});
});

describe('freezePageUpdates on the server', () => {
	it('is a no-op without window', async () => {
		vi.stubGlobal('window', undefined);
		try {
			const unfreeze = freezePageUpdates();
			expect(isPageUpdatesFrozen()).toBe(false);
			expect(() => unfreeze()).not.toThrow();
			expect(() => installUpdateInterceptors()()).not.toThrow();
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
