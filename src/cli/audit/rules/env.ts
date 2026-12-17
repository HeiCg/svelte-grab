/**
 * `.env*` rule `env/public-secret`: client-exposed values that look like
 * secrets. Exposed means a `PUBLIC_` (`$env/*\/public`) or `VITE_`
 * (`import.meta.env`) prefix or, with SvelteKit 3's explicit variables, any
 * name declared `public: true` in `src/env.(ts|js)` (no prefix needed).
 *
 * The declaration itself is reported when the name says secret and no scanned
 * `.env*` file holds a value to judge (they are usually gitignored, so CI
 * never sees them).
 *
 * Supabase `anon` / `authenticated` JWTs are public by design and skipped;
 * a `service_role` JWT is high. Example files (`.env.example`, `.sample`,
 * `.template`) are reported as needs_validation (often placeholders).
 */
import {
	decodeJwt,
	findSecrets,
	isHighEntropyToken,
	isMeaningfulSecretValue,
	redact,
	sensitiveKeyKind
} from '../secrets.js';
import { isEnvFile, lineAt, maskComments, matchBracket, splitTopLevel } from '../source.js';
import type { SourceFile } from '../types.js';
import { FindingSink, type RuleContext } from './shared.js';

const PUBLIC_PREFIX = /^(PUBLIC_|VITE_)/;
const SECRET_NAMES = new Set(['secret', 'private-key', 'password']);

function unquote(raw: string): string {
	const v = raw.trim();
	const q = v[0];
	if ((q === '"' || q === "'" || q === '`') && v.length > 1) {
		const end = v.indexOf(q, 1);
		return end === -1 ? v.slice(1) : v.slice(1, end);
	}
	const hash = v.search(/\s#/);
	return (hash === -1 ? v : v.slice(0, hash)).trim();
}

const ENV_DECLARATION = /^(.*\/)?src\/env\.[cm]?[jt]s$/;
const PRIVATE_ENV_FIX =
	'read it on the server only ($app/env/private in SvelteKit 3, $env/static/private in SvelteKit 2)';

/** Variables declared `public: true` in a SvelteKit 3 `src/env.(ts|js)`, with their offsets. */
export function publicEnvDeclarations(file: SourceFile): Map<string, number> {
	const names = new Map<string, number>();
	if (!ENV_DECLARATION.test(file.rel)) return names;
	const code = maskComments(file.text);
	const start = /\bvariables\b[^=;]*=\s*(?:defineEnvVars\s*(?:<[^>]*>)?\s*\(\s*)?\{/.exec(code);
	if (!start) return names;
	const open = start.index + start[0].length - 1;
	const close = matchBracket(code, open);
	if (close === -1) return names;
	for (const entry of splitTopLevel(code.slice(open + 1, close - 1), open + 1)) {
		const m = /^(['"]?)([A-Za-z_]\w*)\1\s*:\s*\{/.exec(entry.text);
		if (!m) continue;
		const options = entry.text.slice(m[0].length, entry.text.lastIndexOf('}'));
		const isPublic = splitTopLevel(options, 0).some((o) =>
			/^(['"]?)public\1\s*:\s*true\b/.test(o.text)
		);
		if (isPublic) names.set(m[2], entry.start);
	}
	return names;
}

/** Names the app(s) served by this `.env*` file declare public: an app at or below its folder. */
function declaredPublicFor(envRel: string, ctx: RuleContext): Set<string> {
	const dir = envRel.slice(0, envRel.lastIndexOf('/') + 1);
	const names = new Set<string>();
	for (const [rel, file] of ctx.files) {
		if (!rel.startsWith(dir)) continue;
		for (const name of publicEnvDeclarations(file).keys()) names.add(name);
	}
	return names;
}

/** `src/env.(ts|js)`: secret-named variables declared public, unless an `.env*` value covers them. */
export function envDeclarationRules(file: SourceFile, ctx: RuleContext): FindingSink {
	const sink = new FindingSink(file);
	const appDir = ENV_DECLARATION.exec(file.rel)?.[1] ?? '';
	for (const [name, offset] of publicEnvDeclarations(file)) {
		const kind = sensitiveKeyKind(name);
		if (!(kind && SECRET_NAMES.has(kind)) && !/secret/i.test(name)) continue;
		const hasValue = [...ctx.files].some(
			([rel, env]) =>
				isEnvFile(rel) &&
				appDir.startsWith(rel.slice(0, rel.lastIndexOf('/') + 1)) &&
				new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=[ \\t]*\\S`, 'm').test(env.text)
		);
		if (hasValue) continue;
		sink.add(
			'env/public-secret',
			offset,
			'high',
			'needs_validation',
			`Secret-named env var ${name} declared public`,
			lineAt(file.text, offset),
			`\`public: true\` sends the value to the browser. Remove it and ${PRIVATE_ENV_FIX}; rotate the credential if it was ever deployed.`
		);
	}
	return sink;
}

export function envRules(file: SourceFile, ctx: RuleContext): FindingSink {
	const sink = new FindingSink(file);
	const declaredPublic = declaredPublicFor(file.rel, ctx);
	const example = /\.(?:example|sample|template|dist)$/.test(file.rel);
	let offset = 0;
	for (const line of file.text.split('\n')) {
		const lineStart = offset;
		offset += line.length + 1;
		const m = /^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=\s*(.*)$/.exec(line);
		if (!m) continue;
		const [, key, raw] = m;
		const prefix = PUBLIC_PREFIX.exec(key)?.[1] ?? '';
		if (!prefix && !declaredPublic.has(key)) continue;
		const value = unquote(raw.replace(/\r$/, ''));
		if (!value) continue;
		const at = lineStart + line.indexOf(key);
		const report = (
			severity: 'high' | 'medium' | 'low',
			confirmed: boolean,
			title: string,
			redacted: string
		) => {
			sink.add(
				'env/public-secret',
				at,
				severity,
				confirmed && !example ? 'confirmed' : 'needs_validation',
				title,
				`${key}=${redacted}`,
				prefix
					? `${prefix} variables are inlined into the client bundle. Rename it without the prefix and ${PRIVATE_ENV_FIX}; rotate the credential.`
					: `${key} is declared \`public: true\` in src/env, so browsers receive it. Remove that and ${PRIVATE_ENV_FIX}; rotate the credential.`
			);
		};

		const shaped = findSecrets(value, { entropy: false })[0];
		if (shaped) {
			if (shaped.kind === 'jwt') {
				const role = decodeJwt(shaped.value)?.payload.role;
				if (role === 'anon' || role === 'authenticated') continue;
				report('medium', false, `JWT in client-exposed env var ${key}`, shaped.redacted);
				continue;
			}
			const weak = shaped.kind === 'bearer';
			report(
				weak ? 'medium' : 'high',
				!weak,
				`${shaped.label} in client-exposed env var ${key}`,
				shaped.redacted
			);
			continue;
		}
		const nameKind = sensitiveKeyKind(key.slice(prefix.length));
		if (nameKind && SECRET_NAMES.has(nameKind) && isMeaningfulSecretValue(value, 8)) {
			report('high', false, `Secret-named client-exposed env var ${key}`, redact(value, nameKind));
			continue;
		}
		if ((nameKind === 'token' || nameKind === 'api-key') && isHighEntropyToken(value)) {
			report(
				'low',
				false,
				`Possible credential in client-exposed env var ${key}`,
				redact(value, nameKind)
			);
		}
	}
	return sink;
}
