import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nock from 'nock';
import { vi } from 'vitest';
import {
	YoutubeTranscriptDisabledError,
	YoutubeTranscriptHttpError,
	YoutubeTranscriptInvalidVideoIdError,
	YoutubeTranscriptNotAvailableError,
	YoutubeTranscriptNotAvailableLanguageError,
	YoutubeTranscriptTooManyRequestError,
	YoutubeTranscriptUnplayableError,
} from '../errors';
import { fetchTranscript } from '../index';

const fixturesDir = path.join(process.cwd(), 'src', '__tests__', 'fixtures');

const VIDEO_ID = 'TESTVIDEOID';
const API_KEY = 'test-key';

const loadFixture = (name: string): string =>
	fs.readFileSync(path.join(fixturesDir, name), 'utf8');
const loadJsonFixture = (name: string): object =>
	JSON.parse(loadFixture(name)) as object;

const mockWatchPage = (protocol = 'https', body?: string) =>
	nock(`${protocol}://www.youtube.com`)
		.get('/watch')
		.query({ v: VIDEO_ID })
		.reply(200, body ?? loadFixture('watch.html'));

const mockPlayer = (body: object, protocol = 'https') =>
	nock(`${protocol}://www.youtube.com`)
		.post('/youtubei/v1/player')
		.query({ key: API_KEY })
		.reply(200, body);

const mockTranscript = (protocol = 'https', fixture = 'transcript.xml') =>
	nock(`${protocol}://www.youtube.com`)
		.get('/api/timedtext')
		.query({ lang: 'en', v: VIDEO_ID })
		.reply(200, loadFixture(fixture));

const originalFetch = global.fetch;

beforeAll(() => {
	if (!global.fetch) {
		throw new Error('global fetch is not available in this test environment');
	}
	nock.disableNetConnect();
});

afterEach(() => {
	nock.cleanAll();
	vi.restoreAllMocks();
});

afterAll(() => {
	nock.enableNetConnect();
	global.fetch = originalFetch;
});

describe('fetchTranscript', () => {
	it('should fetch transcript successfully', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript();

		const transcript = await fetchTranscript(VIDEO_ID);

		expect(transcript).toEqual([
			{ text: 'Hello world', duration: 1.5, offset: 0 },
			{ text: 'Second line', duration: 2.0, offset: 1.5 },
		]);
	});

	it('should decode XML entities in transcript text', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript('https', 'transcript-entities.xml');

		const transcript = await fetchTranscript(VIDEO_ID);

		expect(transcript).toEqual([
			{ text: 'rock & roll', duration: 1.5, offset: 0 },
			{ text: 'it\'s a "test"', duration: 2.0, offset: 1.5 },
		]);
	});

	it('downloads Indonesian captions when the original audio is Indonesian and English is a dub', async () => {
		mockWatchPage();
		mockPlayer({
			playabilityStatus: { status: 'OK' },
			captions: {
				playerCaptionsTracklistRenderer: {
					captionTracks: ['en', 'id'].map((languageCode) => ({
						baseUrl: `https://www.youtube.com/api/timedtext?lang=${languageCode}&v=${VIDEO_ID}`,
						languageCode,
						kind: 'asr',
					})),
				},
			},
			streamingData: {
				adaptiveFormats: [
					{ audioTrack: { id: 'id.4', displayName: 'Indonesian original' } },
					{
						audioTrack: {
							id: 'en-US.10',
							displayName: 'English (US)',
							audioIsDefault: true,
							isAutoDubbed: true,
						},
					},
				],
			},
		});
		const captions = nock('https://www.youtube.com')
			.get('/api/timedtext')
			.query({ lang: 'id', v: VIDEO_ID })
			.reply(
				200,
				'<transcript><text start="0" dur="1">Halo dunia</text></transcript>',
			);
		expect(await fetchTranscript(VIDEO_ID)).toEqual([
			{ text: 'Halo dunia', duration: 1, offset: 0 },
		]);
		expect(captions.isDone()).toBe(true);
	});

	it('should throw YoutubeTranscriptInvalidVideoIdError when video is invalid', async () => {
		const videoId = 'invalidVideoId';
		await expect(fetchTranscript(videoId)).rejects.toThrow(
			YoutubeTranscriptInvalidVideoIdError,
		);
	});

	it('should throw YoutubeTranscriptDisabledError when transcript is disabled', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-disabled.json'));

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptDisabledError,
		);
	});

	it('should throw YoutubeTranscriptNotAvailableLanguageError when transcript is not available in the specified language', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));

		await expect(fetchTranscript(VIDEO_ID, { lang: 'fr' })).rejects.toThrow(
			YoutubeTranscriptNotAvailableLanguageError,
		);
	});

	it('should use custom playerFetch when provided', async () => {
		const mockPlayerFetch = vi.fn().mockResolvedValue({
			ok: true,
			json: () =>
				Promise.resolve({
					captions: {
						playerCaptionsTracklistRenderer: {
							captionTracks: [
								{
									baseUrl: 'https://example.com/transcript',
									languageCode: 'en',
								},
							],
						},
					},
					playabilityStatus: { status: 'OK' },
				}),
		});

		const mockVideoFetch = vi.fn().mockResolvedValue({
			ok: true,
			text: () => Promise.resolve('{"INNERTUBE_API_KEY":"test-key"}'),
		});

		const mockTranscriptFetch = vi.fn().mockResolvedValue({
			ok: true,
			text: () =>
				Promise.resolve(
					'<transcript><text start="0" dur="1.5">Hello world</text></transcript>',
				),
		});

		const result = await fetchTranscript('dQw4w9WgXcQ', {
			playerFetch: mockPlayerFetch,
			videoFetch: mockVideoFetch,
			transcriptFetch: mockTranscriptFetch,
		});

		expect(mockPlayerFetch).toHaveBeenCalledWith({
			url: expect.stringContaining('youtubei/v1/player'),
			method: 'POST',
			lang: undefined,
			userAgent: expect.any(String),
			headers: { 'Content-Type': 'application/json' },
			body: expect.stringContaining('"videoId":"dQw4w9WgXcQ"'),
		});
		expect(result).toEqual([{ text: 'Hello world', duration: 1.5, offset: 0 }]);
	});

	it('should use custom videoFetch and transcriptFetch when provided', async () => {
		const mockVideoFetch = vi.fn().mockResolvedValue({
			ok: true,
			text: () => Promise.resolve('{"INNERTUBE_API_KEY":"custom-key"}'),
		});

		const mockTranscriptFetch = vi.fn().mockResolvedValue({
			ok: true,
			text: () =>
				Promise.resolve(
					'<transcript><text start="0" dur="2.0">Custom transcript</text></transcript>',
				),
		});

		nock('https://www.youtube.com')
			.post('/youtubei/v1/player')
			.query({ key: 'custom-key' })
			.reply(200, {
				captions: {
					playerCaptionsTracklistRenderer: {
						captionTracks: [
							{ baseUrl: 'https://example.com/transcript', languageCode: 'fr' },
						],
					},
				},
				playabilityStatus: { status: 'OK' },
			});

		const result = await fetchTranscript('dQw4w9WgXcQ', {
			videoFetch: mockVideoFetch,
			transcriptFetch: mockTranscriptFetch,
			lang: 'fr',
			userAgent: 'CustomAgent/1.0',
		});

		expect(mockVideoFetch).toHaveBeenCalledWith({
			url: expect.stringContaining('youtube.com/watch'),
			lang: 'fr',
			userAgent: 'CustomAgent/1.0',
		});
		expect(mockTranscriptFetch).toHaveBeenCalledWith({
			url: expect.stringContaining('example.com/transcript'),
			lang: 'fr',
			userAgent: 'CustomAgent/1.0',
		});
		expect(result).toEqual([
			{ text: 'Custom transcript', duration: 2.0, offset: 0 },
		]);
	});

	it('should return transcript in SRT format when requested', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript();

		const result = await fetchTranscript(VIDEO_ID, { format: 'srt' });

		expect(result).toBe(
			'1\n00:00:00,000 --> 00:00:01,500\nHello world\n\n2\n00:00:01,500 --> 00:00:03,500\nSecond line\n',
		);
	});

	it('should return transcript in VTT format when requested', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript();

		const result = await fetchTranscript(VIDEO_ID, { format: 'vtt' });

		expect(result).toBe(
			'WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHello world\n\n00:00:01.500 --> 00:00:03.500\nSecond line\n',
		);
	});

	it('should return transcript in plain text format when requested', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript();

		const result = await fetchTranscript(VIDEO_ID, { format: 'text' });

		expect(result).toBe('Hello world\nSecond line');
	});

	it('should include metadata when requested', async () => {
		mockWatchPage();
		const playerResponse = {
			...loadJsonFixture('player-success.json'),
			videoDetails: {
				title: 'Test Video',
				author: 'Test Author',
			},
		};
		mockPlayer(playerResponse);
		mockTranscript();

		const result = await fetchTranscript(VIDEO_ID, { includeMetadata: true });

		expect(result).toEqual({
			transcript: [
				{ text: 'Hello world', duration: 1.5, offset: 0 },
				{ text: 'Second line', duration: 2.0, offset: 1.5 },
			],
			metadata: {
				title: 'Test Video',
				description: undefined,
				durationSeconds: undefined,
				author: 'Test Author',
				channelId: undefined,
				keywords: undefined,
				publishedDate: undefined,
				url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
				videoId: VIDEO_ID,
			},
		});
	});

	it('should trigger debug logs when debug is enabled', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript();

		const { DebugWriter } = await import('../lib/debug');
		const writeSpy = vi
			.spyOn(DebugWriter.prototype, 'write')
			.mockResolvedValue('mock-path');

		await fetchTranscript(VIDEO_ID, {
			debug: true,
			debugDir: 'custom-debug-dir',
		});

		expect(writeSpy).toHaveBeenCalled();
		expect(writeSpy).toHaveBeenCalledWith(
			'00-watch-page.html',
			expect.any(String),
		);
		const decision = writeSpy.mock.calls.find(
			([filename]) => filename === '03-selection-decision.json',
		);
		expect(JSON.parse(String(decision?.[1]))).toMatchObject({
			targetLanguage: 'en',
			selectedLanguage: 'en',
			reason: 'dedicated-target-language',
		});
	});
});

describe('debug capture on failure', () => {
	let debugDir: string;
	const read = (name: string) =>
		fs.readFileSync(path.join(debugDir, VIDEO_ID, '1', name), 'utf8');

	beforeEach(() => {
		debugDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-debug-'));
	});
	afterEach(() => {
		fs.rmSync(debugDir, { recursive: true, force: true });
	});

	it('discards buffered diagnostics after a successful download', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		mockTranscript();

		await expect(
			fetchTranscript(VIDEO_ID, { debug: 'on-failure', debugDir }),
		).resolves.toHaveLength(2);
		expect(fs.readdirSync(debugDir)).toEqual([]);
	});

	it('saves the original responses in separate directories for overlapping failures', async () => {
		const videoFetch = vi.fn(
			async () => new Response(loadFixture('watch.html')),
		);
		const fail = (status: number) =>
			fetchTranscript(VIDEO_ID, {
				debug: 'on-failure',
				debugDir,
				videoFetch,
				playerFetch: async () =>
					new Response(`Rejected with ${status}`, { status }),
			});

		const results = await Promise.allSettled([fail(429), fail(503)]);
		expect(results).toMatchObject([
			{
				status: 'rejected',
				reason: expect.any(YoutubeTranscriptTooManyRequestError),
			},
			{ status: 'rejected', reason: expect.any(YoutubeTranscriptHttpError) },
		]);
		expect(videoFetch).toHaveBeenCalledTimes(2);

		const videoDir = path.join(debugDir, VIDEO_ID);
		const runs = fs.readdirSync(videoDir).sort();
		expect(runs).toEqual(['1', '2']);
		const errors = runs.map((run) => {
			const runDir = path.join(videoDir, run);
			expect(
				fs.readFileSync(path.join(runDir, '00-watch-page.html'), 'utf8'),
			).toBe(loadFixture('watch.html'));
			return JSON.parse(
				fs.readFileSync(path.join(runDir, 'error.json'), 'utf8'),
			);
		});
		expect(errors).toEqual(
			expect.arrayContaining([
				{ stage: 'player', status: 429, body: 'Rejected with 429' },
				{ stage: 'player', status: 503, body: 'Rejected with 503' },
			]),
		);
	});

	it('keeps the download error when the debug directory cannot be created', async () => {
		const blockedDir = path.join(debugDir, 'file');
		fs.writeFileSync(blockedDir, '');
		const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(
			fetchTranscript(VIDEO_ID, {
				debug: 'on-failure',
				debugDir: blockedDir,
				videoFetch: async () => new Response('busy', { status: 429 }),
			}),
		).rejects.toThrow(YoutubeTranscriptTooManyRequestError);
		expect(stderr).toHaveBeenCalledWith(
			'Could not save all debug files:',
			expect.any(Error),
		);
	});

	it('captures a rejected watch page', async () => {
		await expect(
			fetchTranscript(VIDEO_ID, {
				debug: true,
				debugDir,
				videoFetch: async () => new Response('busy', { status: 503 }),
			}),
		).rejects.toThrow(YoutubeTranscriptHttpError);
		expect(JSON.parse(read('error.json'))).toEqual({
			stage: 'watch',
			status: 503,
			body: 'busy',
		});
	});

	it('keeps the watch page even when API key extraction fails', async () => {
		mockWatchPage('https', 'missing key');
		await expect(
			fetchTranscript(VIDEO_ID, { debug: true, debugDir }),
		).rejects.toThrow(YoutubeTranscriptNotAvailableError);
		expect(read('00-watch-page.html')).toBe('missing key');
	});

	it.each([429, 200])(
		'keeps both responses when the player returns HTTP %i with HTML',
		async (status) => {
			mockWatchPage();
			await expect(
				fetchTranscript(VIDEO_ID, {
					debug: true,
					debugDir,
					playerFetch: async () => new Response('<html>', { status }),
				}),
			).rejects.toThrow(
				status === 200 ? SyntaxError : YoutubeTranscriptTooManyRequestError,
			);
			expect(read('00-watch-page.html')).toBe(loadFixture('watch.html'));
			expect(JSON.parse(read('error.json'))).toEqual({
				stage: 'player',
				status,
				body: '<html>',
			});
		},
	);

	it('records the failing stage without logging a signed request URL', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		const error = new TypeError('failed to fetch ?signature=secret');
		await expect(
			fetchTranscript(VIDEO_ID, {
				debug: true,
				debugDir,
				transcriptFetch: async () => {
					throw error;
				},
			}),
		).rejects.toBe(error);
		expect(JSON.parse(read('error.json'))).toEqual({
			stage: 'transcript',
			error: 'TypeError',
		});
	});
});

describe('Error Handling', () => {
	it('should throw YoutubeTranscriptTooManyRequestError when too many requests are made', async () => {
		mockWatchPage('https', loadFixture('watch-recaptcha.html'));

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptTooManyRequestError,
		);
	});

	it('should throw YoutubeTranscriptNotAvailableError when no transcript is available', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-not-available.json'));

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptNotAvailableError,
		);
	});

	it("should report YouTube's own reason when the video is unplayable", async () => {
		const reason = 'Join this channel to get access to members-only content.';
		mockWatchPage();
		mockPlayer({ playabilityStatus: { status: 'UNPLAYABLE', reason } });

		const error = await fetchTranscript(VIDEO_ID).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(YoutubeTranscriptUnplayableError);
		expect(error).toMatchObject({ reason, videoId: VIDEO_ID });
		expect((error as Error).message).toMatch(reason);
	});

	it('reports HTTP failures from the watch page', async () => {
		nock('https://www.youtube.com')
			.get('/watch')
			.query({ v: VIDEO_ID })
			.reply(404);

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptHttpError,
		);
	});

	it('reports HTTP failures from the player endpoint', async () => {
		mockWatchPage();
		nock('https://www.youtube.com')
			.post('/youtubei/v1/player')
			.query({ key: API_KEY })
			.reply(500);

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptHttpError,
		);
	});

	it('should throw YoutubeTranscriptTooManyRequestError when transcript fetch returns 429', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		nock('https://www.youtube.com')
			.get('/api/timedtext')
			.query({ lang: 'en', v: VIDEO_ID })
			.reply(429);

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptTooManyRequestError,
		);
	});

	it('reports HTTP failures when fetching transcript XML', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		nock('https://www.youtube.com')
			.get('/api/timedtext')
			.query({ lang: 'en', v: VIDEO_ID })
			.reply(500);

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptHttpError,
		);
	});

	it('should throw YoutubeTranscriptNotAvailableError when transcript body has no matches', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));
		nock('https://www.youtube.com')
			.get('/api/timedtext')
			.query({ lang: 'en', v: VIDEO_ID })
			.reply(200, '<transcript></transcript>');

		await expect(fetchTranscript(VIDEO_ID)).rejects.toThrow(
			YoutubeTranscriptNotAvailableError,
		);
	});

	it('should include videoId on error instances', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-not-available.json'));

		try {
			await fetchTranscript(VIDEO_ID);
		} catch (error) {
			expect(error).toBeInstanceOf(YoutubeTranscriptNotAvailableError);
			expect((error as YoutubeTranscriptNotAvailableError).videoId).toBe(
				VIDEO_ID,
			);
		}
	});

	it('should include lang and availableLangs on language error', async () => {
		mockWatchPage();
		mockPlayer(loadJsonFixture('player-success.json'));

		try {
			await fetchTranscript(VIDEO_ID, { lang: 'fr' });
		} catch (error) {
			expect(error).toBeInstanceOf(YoutubeTranscriptNotAvailableLanguageError);
			const langError = error as YoutubeTranscriptNotAvailableLanguageError;
			expect(langError.lang).toBe('fr');
			expect(langError.availableLangs).toEqual(['en']);
			expect(langError.videoId).toBe(VIDEO_ID);
		}
	});
});
