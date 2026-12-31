import { DEFAULT_USER_AGENT } from '../constants';
import {
	YoutubeTranscriptNotAvailableError,
	YoutubeTranscriptTooManyRequestError,
	YoutubeTranscriptVideoUnavailableError,
} from '../errors';
import type {
	FetchParams,
	TranscriptConfig,
	YouTubePlayerResponse,
} from '../types';
import { defaultFetch } from '../utils';
import type { DebugHandler } from './debug';

const BASE_URL = 'https://www.youtube.com';

async function request(
	stage: 'watch' | 'player' | 'transcript',
	fetcher: typeof defaultFetch,
	params: FetchParams,
	debug?: DebugHandler,
): Promise<Response> {
	let response: Response;
	try {
		response = await fetcher(params);
	} catch (error) {
		// Transport errors can include signed URLs in their messages.
		await debug?.writeJson('error.json', {
			stage,
			error: error instanceof Error ? error.name : 'FetchError',
		});
		throw error;
	}
	if (!response.ok && debug?.isEnabled()) {
		await debug.writeJson('error.json', {
			stage,
			status: response.status,
			body: await response.text().catch(() => null),
		});
	}
	return response;
}

export async function fetchApiKey(
	identifier: string,
	config?: TranscriptConfig,
	debug?: DebugHandler,
): Promise<{ apiKey: string; html: string }> {
	const lang = config?.lang;
	const userAgent = config?.userAgent ?? DEFAULT_USER_AGENT;
	const watchUrl = `${BASE_URL}/watch?v=${identifier}`;

	const videoPageResponse = await request(
		'watch',
		config?.videoFetch ?? defaultFetch,
		{ url: watchUrl, lang, userAgent },
		debug,
	);

	if (!videoPageResponse.ok) {
		throw new YoutubeTranscriptVideoUnavailableError(identifier);
	}

	const videoPageBody = await videoPageResponse.text();
	await debug?.write('00-watch-page.html', videoPageBody);

	if (videoPageBody.includes('class="g-recaptcha"')) {
		throw new YoutubeTranscriptTooManyRequestError();
	}

	const apiKeyMatch =
		videoPageBody.match(/"INNERTUBE_API_KEY":"([^"]+)"/) ||
		videoPageBody.match(/INNERTUBE_API_KEY\\":\\"([^\\"]+)\\"/);

	if (!apiKeyMatch) {
		throw new YoutubeTranscriptNotAvailableError(identifier);
	}

	return { apiKey: apiKeyMatch[1], html: videoPageBody };
}

export async function fetchPlayerResponse(
	identifier: string,
	apiKey: string,
	config?: TranscriptConfig,
	debug?: DebugHandler,
): Promise<YouTubePlayerResponse> {
	const lang = config?.lang;
	const userAgent = config?.userAgent ?? DEFAULT_USER_AGENT;
	const playerEndpoint = `${BASE_URL}/youtubei/v1/player?key=${apiKey}`;

	const playerBody = {
		context: {
			client: {
				clientName: 'ANDROID',
				clientVersion: '20.10.38',
			},
		},
		videoId: identifier,
	};

	const playerFetchParams: FetchParams = {
		url: playerEndpoint,
		method: 'POST',
		lang,
		userAgent,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(playerBody),
	};

	const playerRes = await request(
		'player',
		config?.playerFetch ?? defaultFetch,
		playerFetchParams,
		debug,
	);

	if (!playerRes.ok) {
		throw new YoutubeTranscriptVideoUnavailableError(identifier);
	}

	if (!debug?.isEnabled()) return playerRes.json();

	const body = await playerRes.text();
	let playerJson: YouTubePlayerResponse;
	try {
		playerJson = JSON.parse(body);
	} catch (error) {
		await debug.writeJson('error.json', {
			stage: 'player',
			status: playerRes.status,
			body,
		});
		throw error;
	}
	await debug.writeJson('01-player-response.json', playerJson);
	return playerJson;
}

export async function fetchTranscriptXml(
	transcriptUrl: string,
	identifier: string,
	config?: TranscriptConfig,
	debug?: DebugHandler,
): Promise<string> {
	const lang = config?.lang;
	const userAgent = config?.userAgent ?? DEFAULT_USER_AGENT;

	const transcriptResponse = await request(
		'transcript',
		config?.transcriptFetch ?? defaultFetch,
		{ url: transcriptUrl, lang, userAgent },
		debug,
	);

	if (!transcriptResponse.ok) {
		if (transcriptResponse.status === 429) {
			throw new YoutubeTranscriptTooManyRequestError();
		}
		throw new YoutubeTranscriptNotAvailableError(identifier);
	}

	return transcriptResponse.text();
}
