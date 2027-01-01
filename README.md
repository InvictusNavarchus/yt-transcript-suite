# YouTube Transcript Monorepo

A lightweight Bun workspace monorepo for downloading YouTube transcripts.

Caption selection defaults to Indonesian for Indonesian originals and English for
other or unknown original languages. Dedicated captions take priority, including
dedicated English when an Indonesian original has no dedicated Indonesian captions.
See [language selection and overrides](packages/scraper/README.md#language-support)
for detection limits, regional language tags, and unavailable-language errors.

## Why this exists

YouTube strictly rate-limits or blocks non-residential IP addresses (like those of Cloudflare Workers, AWS, or other cloud edge hosting). To reliably download transcripts, this project uses a client-side architecture:

1. **Userscript**: Runs in the browser and injects a "Transcript" button on YouTube videos.
2. **Local HTTP Server**: A background process listening on `localhost:3456`. When you click the userscript button, it sends the video ID to this server, which scrapes the transcript using your residential IP address and returns it.

---

## Package Directory Layout

- **`packages/scraper`**: Core library that contacts YouTube's Innertube API, fetches the caption track, and parses it (imported directly from source; no build step).
- **`packages/server`**: Background HTTP API server that loads the scraper directly in-memory (no subprocess spawning).
- **`packages/userscript`**: Browser userscript built using Vite and `vite-plugin-monkey`.
- **`packages/cli`**: Command-line interfaces for fetching transcripts and inspecting player responses.

---

## Getting Started

You need [Bun](https://bun.sh), and Tampermonkey or Violentmonkey in your browser.

### 1. Configure Environment Variables

This step is optional -- the server runs on port 3456 without authentication if no `.env` exists. To change either, copy the example and **edit it**:

```bash
cp .env.example .env
```
> **Important:** `.env.example` ships `SERVER_API_KEY=your_secure_api_key_here` as a placeholder. Copying it unedited does not leave auth disabled -- it makes the server require that literal string, so every userscript request comes back `401`. Either set a real key or delete the line entirely.

_(If you change `PORT`, rebuild and reinstall the userscript: it reads the port at build time.)_

_(If you do define a `SERVER_API_KEY`, you should also create `packages/userscript/.env` containing `VITE_TRANSCRIPT_API_KEY=your_key`)_

### 2. Install

```bash
./install.sh
```
This installs dependencies, builds the userscript, and starts the server now and at every login. It finishes by printing the URL to open in your browser to install the userscript, normally <http://localhost:3456>.

The installer needs systemd. Without it, run `bun install`, `bun run build:userscript` and `bun run dev:server`, then open the same URL.

### 3. Update

```bash
git pull && ./install.sh
```
Then open the same URL again. After installing, reload any open YouTube tabs, which keep the old script until you do.

### About the service

The installer creates a systemd **user** service (`yt-transcript-server.service`). Being a user service, it starts with your graphical session rather than at boot proper -- which is what you want, since the server is only useful once your browser is up. Run `loginctl enable-linger $USER` if you additionally need it reachable before login.

Re-running `./install.sh` also applies changes to the unit template. `./install.sh --uninstall` removes the service.

```bash
journalctl --user -u yt-transcript-server -f   # follow logs
systemctl --user stop yt-transcript-server     # stop (frees the port for dev)
```

> **Note:** while the service is running it holds the port, so `bun run dev:server` will fail to bind. Stop the service before hot-reload work.

---

## Development & Utility Commands

Execute these commands from the root directory:

### Running the Server & Userscript

- **Start local server (with hot reload):**

  ```bash
  bun run dev:server
  ```

  _(Stop the systemd service first if you installed it -- see [About the service](#about-the-service) -- otherwise this fails to bind the port)_
- **Build userscript:**

  ```bash
  bun run build:userscript
  ```

  _(Produces output inside `packages/userscript/dist/@youtube-transcript/userscript.user.js`. With the server running, install or update it from <http://localhost:3456>)_

### Using CLI & Inspection Tools

To run `yt-transcript` and `yt-inspect` from any directory, [link the CLI with Bun](packages/cli/README.md#global-commands).

- **Run CLI to print transcript:**

  ```bash
  bun run cli <videoId-or-URL>
  ```
- **Inspect raw Innertube player response (for debugging):**

  ```bash
  bun run inspect <video-id-or-url>
  ```

### Code Quality & Formatting

- **Run unit tests:**

  ```bash
  bun run test
  ```
- **Run workspace typechecks:**

  ```bash
  bun run typecheck
  ```
- **Format & Lint code (handled automatically on commit via Lefthook):**

  ```bash
  bun run format
  bun run lint
  ```

---

## Data Flow & Workflows

### 1. Normal Workflow (Browser Userscript + Local Server)

This is the standard workflow when browsing YouTube. The transcript is fetched via the local server using your home IP and copied to your browser's clipboard automatically.

```mermaid
sequenceDiagram
    autonumber
    actor User as Browser User
    participant Script as Userscript (packages/userscript)
    participant Server as Bun Server (packages/server)
    participant Scraper as Scraper Library (packages/scraper)
    participant YouTube as YouTube API

    User->>Script: Click "Transcript" Button
    Script->>Script: Extract video ID from DOM/URL
    Script->>Server: HTTP GET /transcript?videoId=<id> (x-api-key header)
    Server->>Server: Validate x-api-key
    Server->>Scraper: Call fetchTranscript(videoId) in-memory
    Scraper->>YouTube: Fetch watch page HTML (extract Innertube API Key)
    Scraper->>YouTube: POST /youtubei/v1/player (get captionTracks list)
    Scraper->>YouTube: GET caption track URL (fetch raw XML transcript)
    Scraper->>Scraper: Parse XML, convert to Plaintext, format with YAML metadata
    Scraper-->>Server: Return formatted transcript string
    Server-->>Script: HTTP 200 JSON { videoId, transcript }
    Script->>Script: Write transcript text to Clipboard (GM_setClipboard)
    Script->>Script: Persist video ID to storage (GM_setValue)
    Script-->>User: Show "Copied!" button state & green dot indicators
```

- **Who fetches the transcript?** The `@youtube-transcript/scraper` library (embedded in `@youtube-transcript/server`) coordinates the requests to YouTube.
- **Who copies to the clipboard?** The browser-level userscript processes the returned text and writes it to your system clipboard using Tampermonkey's `GM_setClipboard`.
- **Who persists the state?** The userscript saves the copied video ID locally via Tampermonkey storage so that the button can reflect a "previously copied" indicator (a green dot) if you revisit the page.

---

### 2. Alternative Workflow (Command-Line Interface / CLI)

This is the developer workflow. You run the scraping pipeline directly in your terminal, and can optionally output transcripts, save debug files, or copy to the clipboard.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer / Terminal
    participant CLI as CLI wrapper (packages/cli)
    participant Scraper as Scraper Library (packages/scraper)
    participant YouTube as YouTube API
    participant System as System Clipboard

    Dev->>CLI: bun run cli <videoId-or-URL> --copy --debug
    CLI->>Scraper: Call fetchTranscript(videoId, config) in-memory
    Scraper->>YouTube: Fetch watch page, caption track list, and XML transcript
    Scraper->>Scraper: Parse and format output
    Scraper-->>CLI: Return transcript and metadata
    CLI->>Dev: Print formatted transcript to stdout
    Note over CLI,System: If --copy / -c flag is passed
    CLI->>System: Copy transcript text using clipboardy library
    Note over Scraper: If --debug flag is passed
    Scraper->>CLI: Write raw logs, HTML, and JSON to ./debug/
```

- **Who fetches the transcript?** The `@youtube-transcript/scraper` library (imported by `@youtube-transcript/cli`).
- **Who copies to the clipboard?** The `@youtube-transcript/cli` package, utilizing the `clipboardy` library to interface with your OS clipboard.
- **Who writes debug files?** The `@youtube-transcript/scraper` debug handler writes intermediate HTTP responses to a local `./debug` directory if the `--debug` flag is passed.
- **Where can I diagnose a failed download?** Check `debug/<videoId>/<run>/`. The server enables debugging automatically. The scraper saves the watch page before extracting the API key. For HTTP errors or invalid player JSON, `error.json` records the stage, HTTP status and response body when readable. If the request throws before returning a response, it records the stage and error name. Treat these files as private because raw responses can contain tokens and signed URLs.
