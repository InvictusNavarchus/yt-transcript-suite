#!/usr/bin/env bun

/**
 * inspect.ts
 *
 * Fetches the raw YouTube Innertube /player JSON for a given video and
 * pretty-prints the full response. Use this to verify that our
 * `YouTubePlayerResponse` types in the scraper still match reality,
 * or to discover new fields whenever YouTube changes their API.
 *
 * The requests go through the scraper's own inspector, so this shows exactly
 * what the real transcript pipeline receives.
 *
 * Usage:
 *   bun run inspect <video-id-or-url>
 *   bun run inspect dQw4w9WgXcQ
 *
 * Optional flags:
 *   --captions-only   Print only the captions subtree (smaller output)
 */

import type { YouTubePlayerResponse } from '@youtube-transcript/scraper';
import { inspectPlayerResponseDebug } from '@youtube-transcript/scraper';

const args = process.argv.slice(2);

if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
	console.log(`
Usage: bun run inspect <video-id-or-url> [options]
       yt-inspect <video-id-or-url> [options]

Options:
  --captions-only   Print only the captions subtree
  --help, -h        Show this help

Example:
  bun run inspect dQw4w9WgXcQ
  bun run inspect dQw4w9WgXcQ --captions-only
`);
	process.exit(0);
}

const videoId = args.find((a) => !a.startsWith('--'));
const captionsOnly = args.includes('--captions-only');

if (!videoId) {
	console.error('Error: No video ID provided.');
	process.exit(1);
}

// ── Steps 1-3: Resolve the ID, extract the API key, call /player ─────────────
console.log(`\nInspecting video: ${videoId}`);
const inspection = await inspectPlayerResponseDebug(videoId, undefined, {
	includeRawData: true,
});

const { steps } = inspection.debug;
steps.forEach(({ step, status, details }, index) => {
	const marker = status === 'success' ? '✓' : '✗';
	console.log(`[${index + 1}/3] ${marker} ${step}`);
	if (status === 'error') {
		console.error(`      ${String(details.error)}`);
	}
});

if (inspection.error) {
	process.exit(1);
}

console.log(
	`      API key: ${inspection.debug.watchPageHtml?.apiKeySnippet ?? '(unknown)'}\n`,
);

// Present whenever no step failed, because includeRawData is set.
const playerJson = inspection.debug.playerResponse
	?.content as YouTubePlayerResponse;

// ── Step 4: Print results ─────────────────────────────────────────────────────

if (captionsOnly) {
	const tracklist =
		playerJson?.captions?.playerCaptionsTracklistRenderer ??
		playerJson?.playerCaptionsTracklistRenderer;

	if (!tracklist) {
		console.log('No captions data found in this response.\n');
		console.log(
			'playabilityStatus:',
			JSON.stringify(playerJson?.playabilityStatus, null, 2),
		);
	} else {
		console.log('playerCaptionsTracklistRenderer:');
		console.log(JSON.stringify(tracklist, null, 2));
	}
} else {
	console.log('Full /player response:');
	console.log(JSON.stringify(playerJson, null, 2));
}

// ── Step 5: Type-check our model against the actual shape ────────────────────
// These checks serve as a smoke-test: if the key paths are missing, surface it.
console.log(
	'\n── Type model smoke check ──────────────────────────────────────',
);
console.log(
	`playabilityStatus.status : ${playerJson?.playabilityStatus?.status ?? '(missing)'}`,
);

const tracklist =
	playerJson?.captions?.playerCaptionsTracklistRenderer ??
	playerJson?.playerCaptionsTracklistRenderer;

const tracks = tracklist?.captionTracks ?? [];
console.log(`captionTracks count      : ${tracks.length}`);

for (const track of tracks) {
	console.log(
		`  → [${track.languageCode}]  baseUrl: ${track.baseUrl?.slice(0, 60)}…`,
	);
}

if (tracks.length === 0) {
	console.log('  (no caption tracks — video may not have captions)');
}
console.log(
	'───────────────────────────────────────────────────────────────\n',
);
