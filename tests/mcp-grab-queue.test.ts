import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { formatGrab, GrabQueue } from '../src/mcp/grab-queue.js';
import { startMcpServer } from '../src/mcp/server.js';

const grab = (name: string) => ({ content: [name] });

describe('GrabQueue', () => {
	it('returns grabs made while nobody was waiting oldest first, none lost', async () => {
		const queue = new GrabQueue();
		queue.push(grab('a'));
		queue.push(grab('b'));
		expect(await queue.next()).toMatchObject({ context: { content: ['a'] }, remaining: 1 });
		expect(await queue.next()).toMatchObject({ context: { content: ['b'] }, remaining: 0 });
		expect(queue.size).toBe(0);
	});

	it('hands a new grab to every waiting agent without storing it', async () => {
		const queue = new GrabQueue();
		const both = Promise.all([queue.next(), queue.next()]);
		expect(queue.waiting).toBe(2);
		queue.push(grab('a'));
		expect((await both).map((d) => d.context.content[0])).toEqual(['a', 'a']);
		expect(queue).toMatchObject({ size: 0, waiting: 0 });
	});

	it('a cancelled wait does not swallow the next grab', async () => {
		const queue = new GrabQueue();
		const abort = new AbortController();
		const pending = queue.next(abort.signal);
		abort.abort(new Error('gone'));
		await expect(pending).rejects.toThrow('gone');
		expect(queue.waiting).toBe(0);
		queue.push(grab('a'));
		expect((await queue.next()).context.content).toEqual(['a']);
		queue.push(grab('b'));
		await expect(queue.next(abort.signal)).rejects.toThrow('gone');
		expect(queue.size).toBe(1);
	});

	it('drops the oldest past the cap and reports it once', async () => {
		const queue = new GrabQueue(2);
		for (const name of ['a', 'b', 'c']) queue.push(grab(name));
		expect(await queue.next()).toMatchObject({ context: { content: ['b'] }, dropped: 1 });
		expect(await queue.next()).toMatchObject({ context: { content: ['c'] }, dropped: 0 });
	});

	it('takeLatest reads the newest and leaves older ones queued', () => {
		const queue = new GrabQueue();
		expect(queue.takeLatest()).toBeNull();
		queue.push(grab('a'));
		queue.push(grab('b'));
		expect(queue.peekLatest()).toEqual(grab('b'));
		expect(queue.takeLatest()).toMatchObject({ context: { content: ['b'] }, remaining: 1 });
		expect(queue.size).toBe(1);
	});

	it('formatGrab adds the instruction and the queue notes', () => {
		const context = { content: ['<li>'], prompt: 'bold' };
		expect(formatGrab({ context, receivedAt: 0, remaining: 0, dropped: 0 })).toBe(
			'<li>\n\nUser instruction: bold'
		);
		const text = formatGrab({ context, receivedAt: 0, remaining: 2, dropped: 1 });
		expect(text).toContain('2 more unread grabs queued');
		expect(text).toContain('1 older grab was dropped');
	});
});

describe('watch_for_grab over HTTP', () => {
	let base: string;
	let close: () => void;
	const client = new Client({ name: 'test', version: '1.0.0' });

	const post = (content: string) =>
		fetch(`${base}/context`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ content: [content], prompt: `do ${content}` })
		});
	const health = async () => (await fetch(`${base}/health`)).json();
	const text = (result: unknown) =>
		(result as { content: { text: string }[] }).content.map((c) => c.text).join('\n');

	beforeAll(async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const started = await startMcpServer({ port: 4790 });
		if (!started) throw new Error('server did not start');
		base = `http://127.0.0.1:${started.port}`;
		close = started.close;
		await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
	});

	afterAll(async () => {
		await client.close();
		close?.();
		vi.restoreAllMocks();
	});

	it('delivers grabs sent while the agent was busy, in order', async () => {
		await post('first');
		await post('second');
		expect(await health()).toMatchObject({ queuedGrabs: 2, hasContext: true });
		const first = text(await client.callTool({ name: 'watch_for_grab' }));
		expect(first).toContain('do first');
		expect(first).toContain('1 more unread grab queued');
		expect(text(await client.callTool({ name: 'watch_for_grab' }))).toContain('do second');
	});

	it('keeps a grab made after the waiting client went away', async () => {
		const abort = new AbortController();
		// A raw request, so closing the connection is the only cancellation signal.
		const request = fetch(`${base}/mcp`, {
			method: 'POST',
			signal: abort.signal,
			headers: {
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream'
			},
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: { name: 'watch_for_grab', arguments: {} }
			})
		}).catch(() => undefined);
		await vi.waitFor(async () => expect(await health()).toMatchObject({ watcherCount: 1 }));
		abort.abort();
		await request;
		await vi.waitFor(async () =>
			expect(await health()).toMatchObject({ watcherCount: 0, agentWatching: false })
		);
		await post('late');
		expect(text(await client.callTool({ name: 'watch_for_grab' }))).toContain('do late');
	});
});
