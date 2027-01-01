# @youtube-transcript/cli

Command-line interfaces and developer utilities for fetching, formatting, and debugging YouTube transcripts directly from your terminal.

---

## Global commands

With Bun installed, run these commands from the monorepo root (tested on Linux with Bun 1.5.0).

```bash
bun install --frozen-lockfile
(cd packages/cli && bun link)
yt-transcript --help
yt-inspect --help
```

Bun creates links in your user account's global bin directory. Make sure the directory printed by `bun pm bin -g` is on your `PATH`. Keep Bun, this checkout, and its dependencies in place.

Use `yt-transcript` anywhere you see `bun run cli` below, and `yt-inspect` for `bun run inspect`. The project commands also work without linking.

Source edits and branch switches take effect on the next invocation. After pulling updates that change dependencies, run `bun install --frozen-lockfile` from the root again.

Before moving or deleting the checkout, remove both links from the monorepo root with `(cd packages/cli && bun unlink)`. This leaves your checkout and saved files intact.

## Commands

Run these commands from the monorepo root:

### 1. Fetch Transcripts (`cli`)

Fetches the transcript for a video and prints it to `stdout`.

```bash
bun run cli <video-id-or-url> [options]
```

#### Options:

- **`--format <json|srt|vtt|text>`**: Output format (default: `text`).
- **`--lang <code>`**: Language code, e.g. `en`, `fr` (default: auto-detect).
- **`--metadata`**: Include video metadata (title, author, keywords, duration) as YAML header.
- **`--copy` or `-c`**: Copy the final formatted output directly to the system clipboard.
- **`--debug`**: Save debug files on successful downloads as well.
- **`--no-debug`**: Disable automatic debug files on download failure.
- **`--debug-dir <path>`**: Location of the debug folder (default: `./debug`).

Failed downloads save diagnostics under `debug/<videoId>/<run>/` by default and
print the run path to stderr. Treat the files as private because responses can contain
signed URLs and tokens.

#### Examples:

```bash
# Print plaintext transcript
bun run cli https://www.youtube.com/watch?v=dQw4w9WgXcQ

# Print French transcript in SRT format
bun run cli dQw4w9WgXcQ --lang fr --format srt

# Copy JSON transcript with metadata to clipboard
bun run cli dQw4w9WgXcQ --format json --metadata -c
```

---

### 2. Inspect Innertube Player Response (`inspect`)

Fetches YouTube's raw `/youtubei/v1/player` JSON payload through the scraper's own inspector, so it sees exactly what the transcript pipeline sees. Use this to verify data structures or inspect changes in YouTube's internal API schemas.

```bash
bun run inspect <video-id-or-url> [options]
```

#### Options:

- **`--captions-only`**: Print only the captions subtree (significantly smaller output).

#### Example:

```bash
bun run inspect dQw4w9WgXcQ --captions-only
```
