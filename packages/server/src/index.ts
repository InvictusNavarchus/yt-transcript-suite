import { fetchTranscript } from '@youtube-transcript/scraper';
import { renderInstallPage } from './install-page';

const API_KEY = process.env.SERVER_API_KEY;
const PORT = Number(process.env.PORT ?? 3456);

// Build output of packages/userscript. Read by path, never imported: the
// transcript endpoint must keep working when the script has not been built.
const USERSCRIPT_PATH = `${import.meta.dir}/../../userscript/dist/@youtube-transcript/userscript.user.js`;

// ─── Auth ─────────────────────────────────────────────────────────────────────

function isAuthorized(req: Request): boolean {
	if (!API_KEY) return true; // No key set → local-only trust model
	const header =
		req.headers.get('x-api-key') ??
		req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
	return header === API_KEY;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractVideoId(raw: string): string {
	// Accept full YouTube URLs or bare IDs
	try {
		const url = new URL(raw);
		return url.searchParams.get('v') ?? url.pathname.split('/').pop() ?? raw;
	} catch {
		return raw; // Already a bare ID
	}
}

function jsonError(message: string, status: number): Response {
	return Response.json({ error: message }, { status });
}

type Userscript =
	| { ok: true; file: Bun.BunFile }
	| { ok: false; reason: string; status: number };

async function findUserscript(): Promise<Userscript> {
	// The build embeds the API key, and a manager's update check cannot send
	// one, so serving it would hand the key to any caller.
	if (API_KEY) {
		return {
			ok: false,
			reason:
				'Not served while SERVER_API_KEY is set, because the built userscript contains the key. Paste the file from packages/userscript/dist into your userscript manager instead.',
			status: 403,
		};
	}

	const file = Bun.file(USERSCRIPT_PATH);
	if (!(await file.exists())) {
		return {
			ok: false,
			reason: 'The userscript is not built yet. Run: bun run build:userscript',
			status: 404,
		};
	}

	return { ok: true, file };
}

// ─── Server ───────────────────────────────────────────────────────────────────

const server = Bun.serve({
	port: PORT,
	// Loopback only. Bun defaults to 0.0.0.0, which published the
	// unauthenticated /transcript endpoint to the whole LAN — anyone on the
	// network could pull transcripts through this machine's residential IP.
	// The only client is the userscript, which always calls localhost.
	hostname: '127.0.0.1',
	idleTimeout: 60, // transcripts can take a moment

	routes: {
		'/transcript': {
			GET: async (req) => {
				console.log(`[server] received request: ${req.method} ${req.url}`);
				if (!isAuthorized(req)) {
					console.log(
						`[server] unauthorized request: ${req.method} ${req.url}`,
					);
					return jsonError('Unauthorized', 401);
				}

				const raw = new URL(req.url).searchParams.get('videoId');
				if (!raw) return jsonError('Missing video ID', 400);

				const videoId = extractVideoId(raw);
				console.log(`[transcript] running for: ${videoId}`);

				try {
					const transcript = await fetchTranscript(videoId, {
						format: 'text',
						includeMetadata: true,
						debug: true,
					});

					console.log(`[transcript] success for: ${videoId}`);
					return Response.json({ videoId, transcript: transcript.trim() });
				} catch (err) {
					const message = err instanceof Error ? err.message : String(err);
					console.error(`[transcript] error for ${videoId}: ${message}`);
					return Response.json(
						{ error: message || 'Failed to fetch transcript' },
						{ status: 502 },
					);
				}
			},
		},

		'/': {
			GET: async () => {
				const script = await findUserscript();
				const html = renderInstallPage(
					script.ok
						? {
								available: true,
								// Read from the build, so it is the version on offer.
								version:
									(await script.file.text()).match(
										/^\/\/ @version\s+(\S+)/m,
									)?.[1] ?? 'unknown',
							}
						: { available: false, reason: script.reason },
				);
				return new Response(html, {
					status: script.ok ? 200 : script.status,
					headers: {
						'Content-Type': 'text/html; charset=utf-8',
						'Cache-Control': 'no-cache',
					},
				});
			},
		},

		// Userscript managers offer to install any URL ending in .user.js, and
		// poll the same URL for updates.
		'/userscript.user.js': {
			GET: async () => {
				const script = await findUserscript();
				if (!script.ok) return jsonError(script.reason, script.status);

				return new Response(script.file, {
					headers: {
						'Content-Type': 'text/javascript; charset=utf-8',
						'Cache-Control': 'no-cache',
					},
				});
			},
		},
	},

	// Fallback
	fetch(req) {
		console.log(`[server] received request: ${req.method} ${req.url}`);
		return Response.json(
			{
				error: 'Not found',
				hint: 'GET /transcript?videoId=<id-or-url>, or open / to install the userscript',
			},
			{ status: 404 },
		);
	},

	error(err) {
		console.error('[server] unhandled error:', err);
		return Response.json({ error: 'Internal server error' }, { status: 500 });
	},
});

console.log(`🎬 Transcript server listening on ${server.url}`);
if (!API_KEY) {
	console.warn(
		'⚠️  No SERVER_API_KEY set — requests are unauthenticated. Set it for security.',
	);
} else {
	console.log('🔑 API key auth enabled (x-api-key header or Bearer token).');
}
