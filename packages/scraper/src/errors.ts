export type YoutubeTranscriptRequestStage = 'watch' | 'player' | 'transcript';

const stageLabel: Record<YoutubeTranscriptRequestStage, string> = {
	watch: 'watch page',
	player: 'player',
	transcript: 'transcript',
};

export class YoutubeTranscriptTooManyRequestError extends Error {
	constructor(stage?: YoutubeTranscriptRequestStage) {
		super(
			stage
				? `YouTube rate-limited the ${stageLabel[stage]} request (HTTP 429). Please try again later.`
				: 'YouTube detected unusual traffic and is asking you to complete a CAPTCHA. Please try again later.',
		);
		this.name = 'YoutubeTranscriptTooManyRequestError';
	}
}

export class YoutubeTranscriptHttpError extends Error {
	constructor(
		public readonly videoId: string,
		public readonly stage: YoutubeTranscriptRequestStage,
		public readonly status: number,
	) {
		super(
			`YouTube returned HTTP ${status} for the ${stageLabel[stage]} request (video ID "${videoId}").`,
		);
		this.name = 'YoutubeTranscriptHttpError';
	}
}

export class YoutubeTranscriptVideoUnavailableError extends Error {
	public readonly videoId: string;

	constructor(videoId: string) {
		super(
			`The video with ID "${videoId}" is no longer available or has been removed. Please check the video URL or ID and try again.`,
		);
		this.name = 'YoutubeTranscriptVideoUnavailableError';
		this.videoId = videoId;
	}
}

export class YoutubeTranscriptDisabledError extends Error {
	public readonly videoId: string;

	constructor(videoId: string) {
		super(
			`Transcripts are disabled for the video with ID "${videoId}". This may be due to the video owner disabling captions or the video not supporting transcripts.`,
		);
		this.name = 'YoutubeTranscriptDisabledError';
		this.videoId = videoId;
	}
}

export class YoutubeTranscriptNotAvailableError extends Error {
	public readonly videoId: string;

	constructor(videoId: string) {
		super(
			`No transcripts are available for the video with ID "${videoId}". This may be because the video does not have captions or the captions are not accessible.`,
		);
		this.name = 'YoutubeTranscriptNotAvailableError';
		this.videoId = videoId;
	}
}

export class YoutubeTranscriptUnplayableError extends Error {
	public readonly videoId: string;
	public readonly reason: string;

	constructor(videoId: string, reason: string) {
		// YouTube's reason goes first so it survives truncation in small UI.
		super(`${reason} (video ID "${videoId}")`);
		this.name = 'YoutubeTranscriptUnplayableError';
		this.videoId = videoId;
		this.reason = reason;
	}
}

export class YoutubeTranscriptLoginRequiredError extends Error {
	public readonly videoId: string;

	constructor(videoId: string) {
		super(
			`YouTube is asking you to sign in to confirm you're not a bot for video with ID "${videoId}". This typically happens when YouTube detects too many requests. Please try again later or reduce the frequency of requests.`,
		);
		this.name = 'YoutubeTranscriptLoginRequiredError';
		this.videoId = videoId;
	}
}

export class YoutubeTranscriptNotAvailableLanguageError extends Error {
	public readonly videoId: string;
	public readonly lang: string;
	public readonly availableLangs: string[];

	constructor(lang: string, availableLangs: string[], videoId: string) {
		super(
			`No transcripts are available in "${lang}" for the video with ID "${videoId}". Available languages: ${availableLangs.join(
				', ',
			)}. Please try a different language.`,
		);
		this.name = 'YoutubeTranscriptNotAvailableLanguageError';
		this.videoId = videoId;
		this.lang = lang;
		this.availableLangs = availableLangs;
	}
}

export class YoutubeTranscriptInvalidVideoIdError extends Error {
	constructor() {
		super(
			'Invalid YouTube video ID or URL. Please provide a valid video ID or URL. Example: "dQw4w9WgXcQ" or "https://www.youtube.com/watch?v=dQw4w9WgXcQ".',
		);
		this.name = 'YoutubeTranscriptInvalidVideoIdError';
	}
}
