/**
 * Grabs sent by the page (`POST /context`) and not read by an agent yet.
 *
 * `watch_for_grab` reads them oldest first, so a grab made while the agent is
 * busy with the previous one waits its turn instead of replacing it. A grab
 * that arrives while agents are waiting goes to every waiting agent and is
 * not stored.
 *
 * Bounded: past `maxQueued` the oldest unread grab is dropped and counted, so
 * the next read can report it.
 */

export interface GrabContext {
	content: string[];
	prompt?: string;
	toolName?: string;
}

export interface GrabDelivery {
	context: GrabContext;
	/** Epoch ms when the page sent it. */
	receivedAt: number;
	/** Unread grabs left after this one. */
	remaining: number;
	/** Unread grabs dropped (queue full) since the last delivery. */
	dropped: number;
}

export const MAX_QUEUED_GRABS = 20;
const MAX_WATCHERS = 100;

interface QueuedGrab {
	context: GrabContext;
	receivedAt: number;
}

interface Waiter {
	resolve: (delivery: GrabDelivery) => void;
	reject: (reason: unknown) => void;
}

export class GrabQueue {
	private readonly items: QueuedGrab[] = [];
	private readonly waiters = new Set<Waiter>();
	private dropped = 0;

	constructor(
		private readonly maxQueued = MAX_QUEUED_GRABS,
		private readonly now: () => number = Date.now
	) {}

	/** Unread grabs. */
	get size(): number {
		return this.items.length;
	}

	/** Agents blocked in {@link next}. */
	get waiting(): number {
		return this.waiters.size;
	}

	push(context: GrabContext): void {
		const grab = { context, receivedAt: this.now() };
		if (this.waiters.size > 0) {
			const waiters = [...this.waiters];
			this.waiters.clear();
			for (const waiter of waiters) waiter.resolve({ ...grab, remaining: 0, dropped: 0 });
			return;
		}
		this.items.push(grab);
		if (this.items.length > this.maxQueued) {
			this.items.shift();
			this.dropped++;
		}
	}

	/**
	 * The oldest unread grab, or the next one to arrive. Rejects when `signal`
	 * aborts: a cancelled wait must not swallow the next grab.
	 */
	next(signal?: AbortSignal): Promise<GrabDelivery> {
		if (signal?.aborted) return Promise.reject(abortReason(signal));
		const oldest = this.items.shift();
		if (oldest) return Promise.resolve(this.deliver(oldest));

		return new Promise<GrabDelivery>((resolve, reject) => {
			const onAbort = () => {
				this.waiters.delete(waiter);
				reject(abortReason(signal));
			};
			const waiter: Waiter = {
				resolve: (delivery) => {
					signal?.removeEventListener('abort', onAbort);
					resolve(delivery);
				},
				reject: (reason) => {
					signal?.removeEventListener('abort', onAbort);
					reject(reason);
				}
			};
			if (this.waiters.size >= MAX_WATCHERS) {
				const [stalest] = this.waiters;
				this.waiters.delete(stalest);
				stalest.reject(new Error('Too many agents are waiting for a grab'));
			}
			this.waiters.add(waiter);
			signal?.addEventListener('abort', onAbort, { once: true });
		});
	}

	/** The newest unread grab, left in the queue. */
	peekLatest(): GrabContext | null {
		return this.items.at(-1)?.context ?? null;
	}

	/** Remove and return the newest unread grab; older ones stay queued. */
	takeLatest(): GrabDelivery | null {
		const latest = this.items.pop();
		return latest ? this.deliver(latest) : null;
	}

	private deliver(grab: QueuedGrab): GrabDelivery {
		const dropped = this.dropped;
		this.dropped = 0;
		return { ...grab, remaining: this.items.length, dropped };
	}
}

function abortReason(signal: AbortSignal | undefined): unknown {
	return signal?.reason ?? new Error('Aborted');
}

/** Text an agent gets for a grab: content, instruction, then queue notes. */
export function formatGrab(delivery: GrabDelivery): string {
	const { context, remaining, dropped } = delivery;
	const parts = [...context.content];
	if (context.prompt) parts.push(`\nUser instruction: ${context.prompt}`);
	if (remaining > 0) {
		parts.push(
			`\n[svelte-grab] ${remaining} more unread grab${remaining === 1 ? '' : 's'} queued: call watch_for_grab again after this one.`
		);
	}
	if (dropped > 0) {
		parts.push(
			`\n[svelte-grab] ${dropped} older grab${dropped === 1 ? ' was' : 's were'} dropped (queue full); get_session_history lists recent ones.`
		);
	}
	return parts.join('\n');
}
