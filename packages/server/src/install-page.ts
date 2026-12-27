export type UserscriptStatus =
	{ available: true; version: string } | { available: false; reason: string };

/**
 * The page people open to install or update the userscript.
 *
 * Opening the .user.js URL directly leaves a blank tab behind, because the
 * userscript manager cancels the navigation. Following a link from this page
 * gives the browser something to stay on, and room to say what comes next.
 */
export function renderInstallPage(status: UserscriptStatus): string {
	const body = status.available
		? `<p>Version <strong>${Bun.escapeHTML(status.version)}</strong></p>
<p><a class="button" href="/userscript.user.js">Install or update</a></p>
<h2>After installing</h2>
<ol>
<li>Reload any open YouTube tabs. They run the old script until you do.</li>
<li>Hover over a Transcript button. Its tooltip shows the version that tab is running.</li>
</ol>
<p class="note">Nothing happens when you click, or you see plain code? You need Tampermonkey or Violentmonkey, enabled in this browser.</p>`
		: `<p>${Bun.escapeHTML(status.reason)}</p>`;

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>YouTube Copy Transcript</title>
<style>
:root { color-scheme: light dark; }
body { max-width: 34rem; margin: 15vh auto 0; padding: 0 1.5rem; font: 1rem/1.6 system-ui, sans-serif; }
h1 { margin: 0; font-size: 1.6rem; }
h2 { margin: 2.5rem 0 0; font-size: 1.05rem; }
ol { margin: 0.5rem 0 0; padding-left: 1.25rem; }
.button { display: inline-block; margin-top: 0.5rem; padding: 0.6rem 1.4rem; border-radius: 1.5rem; background: #c00; color: #fff; font-weight: 600; text-decoration: none; }
.button:hover { background: #a00; }
.button:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
.note { margin-top: 2rem; opacity: 0.75; font-size: 0.9rem; }
</style>
</head>
<body>
<h1>YouTube Copy Transcript</h1>
${body}
</body>
</html>
`;
}
