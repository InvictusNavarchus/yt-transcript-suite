#!/usr/bin/env bun

/**
 * CLI script to fetch and print a YouTube transcript.
 *
 * Usage:
 *   bun run cli <video-id-or-url> [options]
 *
 * Options:
 *   --format <json|srt|vtt|text>   Output format (default: text)
 *   --lang <code>                  Language code, e.g. "en", "fr" (default: auto)
 *   --metadata                     Include video metadata in output
 *   --help, -h                     Show this help message
 *
 * Examples:
 *   bun run cli https://www.youtube.com/watch?v=dQw4w9WgXcQ
 *   bun run cli dQw4w9WgXcQ --format srt
 *   bun run cli dQw4w9WgXcQ --format json --metadata
 *   bun run cli dQw4w9WgXcQ --lang fr --format text
 */

import type { TranscriptConfig } from '@youtube-transcript/scraper';
import { fetchTranscript } from '@youtube-transcript/scraper';
import clipboardy from 'clipboardy';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const HELP = `
Usage: bun run cli <video-id-or-url> [options]
       yt-transcript <video-id-or-url> [options]

Options:
  --format <json|srt|vtt|text>   Output format  (default: text)
  --lang   <code>                Language code  (default: auto-detect)
  --metadata                     Include video metadata in the output
  --debug                        Save debug files on successful runs too
  --no-debug                     Disable automatic debug files on download failure
  --debug-dir <path>             Debug directory (default: ./debug)
  --copy, -c                     Copy the output to the clipboard
  --help, -h                     Show this help message

Examples:
  bun run cli https://www.youtube.com/watch?v=dQw4w9WgXcQ
  bun run cli dQw4w9WgXcQ --format srt
  bun run cli dQw4w9WgXcQ --format json --metadata
  bun run cli dQw4w9WgXcQ --lang fr
  bun run cli dQw4w9WgXcQ --debug
  bun run cli dQw4w9WgXcQ --debug --debug-dir /tmp/yt-debug
  bun run cli dQw4w9WgXcQ --copy
`.trim();

function parseArgs(argv: string[]): {
	videoId: string | undefined;
	format: TranscriptConfig['format'];
	lang: string | undefined;
	metadata: boolean;
	help: boolean;
	copy: boolean;
	debug: TranscriptConfig['debug'];
	debugDir: string;
} {
	const args = argv.slice(2); // strip "bun" and script path
	let videoId: string | undefined;
	let format: TranscriptConfig['format'] = 'text';
	let lang: string | undefined;
	let metadata = false;
	let help = false;
	let copy = false;
	let debug: TranscriptConfig['debug'] = 'on-failure';
	let debugDir = './debug';

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];

		if (arg === '--help' || arg === '-h') {
			help = true;
		} else if (arg === '--copy' || arg === '-c') {
			copy = true;
		} else if (arg === '--debug') {
			debug = true;
		} else if (arg === '--no-debug') {
			debug = false;
		} else if (arg === '--debug-dir') {
			const value = args[++i];
			if (!value) {
				console.error('Error: --debug-dir requires a path');
				process.exit(1);
			}
			debugDir = value;
		} else if (arg === '--metadata') {
			metadata = true;
		} else if (arg === '--format') {
			const value = args[++i];
			if (!value || !['json', 'srt', 'vtt', 'text'].includes(value)) {
				console.error(
					`Error: --format must be one of: json, srt, vtt, text. Got: "${value ?? ''}"`,
				);
				process.exit(1);
			}
			format = value as TranscriptConfig['format'];
		} else if (arg === '--lang') {
			lang = args[++i];
			if (!lang) {
				console.error('Error: --lang requires a language code, e.g. "en"');
				process.exit(1);
			}
		} else if (!arg.startsWith('-')) {
			videoId = arg;
		} else {
			console.error(`Error: Unknown option "${arg}"`);
			console.error('Run with --help to see available options.');
			process.exit(1);
		}
	}

	return { videoId, format, lang, metadata, help, copy, debug, debugDir };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const { videoId, format, lang, metadata, help, copy, debug, debugDir } =
	parseArgs(process.argv);

if (help) {
	console.log(HELP);
	process.exit(0);
}

if (!videoId) {
	console.error('Error: A YouTube video ID or URL is required.\n');
	console.error(HELP);
	process.exit(1);
}

const config: TranscriptConfig = {
	format,
	...(lang ? { lang } : {}),
	...(metadata ? { includeMetadata: true } : {}),
	debug,
	debugDir,
};

try {
	const result = await fetchTranscript(videoId, config);
	const output =
		typeof result === 'string' ? result : JSON.stringify(result, null, 2);
	process.stdout.write(output);
	// Ensure there's a trailing newline for clean terminal output
	process.stdout.write('\n');

	if (copy) {
		try {
			await clipboardy.write(output);
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			throw new Error(`Could not copy to the clipboard: ${reason}`);
		}
		console.error('\n✅ Copied to clipboard!');
	}
} catch (err) {
	const message = err instanceof Error ? err.message : String(err);
	console.error(`Error: ${message}`);
	process.exit(1);
}
