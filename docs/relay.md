# Agent relay (maintenance mode)

Back to the [README](../README.md).

## Agent Relay (WebSocket)

> **Maintenance mode.** The relay is still supported (bug and security fixes) but gets no new providers or features. New integrations should use the [MCP server](agents.md#mcp-server-reference), where the agent queries the page itself.

An alternative to MCP for agents that support WebSocket connections. The relay bridges browser selections to agent providers.

### 1. Start the relay server

```bash
npx svelte-grab relay
npx svelte-grab relay --port=4722 --provider=claude-code
```

### 2. Enable in your app

```svelte
<SvelteGrab enableAgentRelay agentRelayUrl="ws://localhost:4722" />
```

### 3. Programmatic relay

```typescript
import { createRelayServer, ClaudeCodeProvider } from 'svelte-grab/relay';

const server = await createRelayServer({
	port: 4722,
	providers: [new ClaudeCodeProvider()]
});
```

### Supported Providers

| Provider    | CLI name      | SDK                              |
| ----------- | ------------- | -------------------------------- |
| Claude Code | `claude-code` | `@anthropic-ai/claude-agent-sdk` |
| Cursor      | `cursor`      | `cursor-agent` CLI               |
| Copilot     | `copilot`     | `copilot` CLI                    |
| Codex       | `codex`       | `@openai/codex-sdk`              |

### Session Management

The relay supports full session lifecycle — undo, redo, resume, and retry.

- **Undo** — Revert the last agent change
- **Resume** — Follow-up instruction in the same session context
- **Retry** — Re-send a failed request
- **History** — Browse all past interactions with timestamps

```typescript
import { AgentClient } from 'svelte-grab/core';

const client = new AgentClient();
client.connect('ws://localhost:4722');

client.undo();
client.redo();
client.resume('Now make it responsive');
client.retry();
client.getHistory();
```
