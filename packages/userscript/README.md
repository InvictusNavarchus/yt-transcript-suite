# @youtube-transcript/userscript

A browser userscript (compatible with Tampermonkey, Violentmonkey, etc.) that injects a **"Transcript"** button next to YouTube video and Shorts cards (feeds, search, and the watch sidebar) and beside the video or Short you are watching.

When clicked, it sends a request to the local background server, receives the plaintext transcript, copies it directly to your system clipboard, and updates its local copy history.

---

## Features

- **DOM Injection**: Automatically polls and injects buttons into YouTube's dynamic custom elements (video feeds, search results, the watch sidebar, the current video, and the Shorts player).
- **Local Copy History**: Remembers which videos you have already copied, rendering a green dot indicator next to the button.
- **Visible version**: Hover over a button to see which version of the script the tab is running.
- **Readable errors**: Shows the server's error message on the button, with the full text on hover. It stays until you click to retry.
- **Background API calls**: Employs `GM_xmlhttpRequest` to request transcripts from the local server without CORS issues.

---

## Configuration

The script calls the local server on the `PORT` set in the root `.env` (default `3456`). The port is fixed at build time, so rebuild and reinstall the script after changing it.

If you configured a `SERVER_API_KEY` on your local server, you must provide it to the userscript at build time:

1. Create `packages/userscript/.env` (or copy from `packages/userscript/.env.example`):

   ```ini
   VITE_TRANSCRIPT_API_KEY=your_secure_api_key_here
   ```

---

## Commands

### 1. Build for Production

Run from the root of the monorepo:

```bash
bun run build:userscript
```
This builds and outputs a single file:
`packages/userscript/dist/@youtube-transcript/userscript.user.js`

**Installation:**

With the local server running, open <http://localhost:3456> (use your own `PORT` if you changed it), click **Install or update**, and confirm in Tampermonkey or Violentmonkey.

If you set a `SERVER_API_KEY`, the server refuses to serve the script because it contains the key. Paste the contents of the built file into a new script instead.

**Updating:**

Rebuild, install again from the same page, and reload any open YouTube tabs. The script also names `/userscript.user.js` as its `@updateURL` and `@downloadURL`, so the manager can check for updates itself. It only sees an update when `@version` rises, so bump `version` in this package's `package.json` with each change. A commit hook checks this.

### 2. Development Mode

To develop and see changes instantly without rebuilding:

1. Start the Vite development script from the root:

   ```bash
   bun run dev:userscript
   ```
2. Tampermonkey will output a helper script pointing to your local server. Install that helper script, and it will load files dynamically from `http://localhost:5173/` with Hot Module Replacement (HMR).
