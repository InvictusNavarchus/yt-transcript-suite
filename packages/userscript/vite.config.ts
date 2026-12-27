import { defineConfig, loadEnv } from 'vite';
import monkey from 'vite-plugin-monkey';

// The server reads PORT from this same root .env.
const REPO_ROOT = `${import.meta.dirname}/../..`;

export default defineConfig(({ mode }) => {
	const { PORT } = loadEnv(mode, REPO_ROOT, 'PORT');
	const serverOrigin = `http://localhost:${PORT || 3456}`;
	const installUrl = `${serverOrigin}/userscript.user.js`;

	return {
		define: { __SERVER_ORIGIN__: JSON.stringify(serverOrigin) },
		plugins: [
			monkey({
				entry: 'src/main.ts',
				userscript: {
					name: 'YouTube Copy Transcript',
					namespace: 'https://github.com/InvictusNavarchus/yt-transcript-suite',
					description:
						'Adds a "Copy Transcript" button to every YouTube video card. Remembers which videos you\'ve already copied.',
					author: 'Invictus Navarchus',
					match: ['https://www.youtube.com/*'],
					grant: [
						'GM_xmlhttpRequest',
						'GM_setClipboard',
						'GM_getValue',
						'GM_setValue',
					],
					connect: ['localhost'],
					updateURL: installUrl,
					downloadURL: installUrl,
					'run-at': 'document-idle',
				},
			}),
		],
	};
});
