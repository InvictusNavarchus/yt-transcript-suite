import type { Storage } from '../services/storage';
import { createButton, setButtonState } from '../ui/button';

// ─── SHARED ───────────────────────────────────────────────────────────────────

function getShortId(pathname: string): string | null {
	return pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/)?.[1] ?? null;
}

export function extractVideoId(card: Element): string | null {
	const anchors = card.querySelectorAll('a[href*="/watch?v="]');
	for (const a of anchors) {
		try {
			const url = new URL(
				(a as HTMLAnchorElement).href,
				'https://www.youtube.com',
			);
			const videoId = url.searchParams.get('v');
			if (videoId) return videoId;
		} catch {
			// skip malformed hrefs
		}
	}

	const shortLink = card.querySelector<HTMLAnchorElement>(
		'a[href*="/shorts/"]',
	);
	const shortId = shortLink && getShortId(new URL(shortLink.href).pathname);
	if (shortId) return shortId;

	const el = card.querySelector('[class*="content-id-"]');
	if (el) {
		const match = el.className.match(/content-id-([A-Za-z0-9_-]{11})/);
		if (match?.[1]) return match[1];
	}

	return null;
}

function isWatchPage(): boolean {
	return window.location.pathname === '/watch';
}

/** Point an existing button at the video it now sits beside. */
function syncButton(
	btn: HTMLButtonElement,
	videoId: string,
	storage: Storage,
): void {
	const expectedState = storage.hasCopied(videoId) ? 'copied' : 'idle';
	if (btn.getAttribute('data-video-id') !== videoId) {
		btn.setAttribute('data-video-id', videoId);
		setButtonState(btn, expectedState);
		return;
	}

	// Same video, but it may have been copied through another button
	const currentState = btn.getAttribute('data-state');
	if (
		(currentState === 'idle' || currentState === 'copied') &&
		currentState !== expectedState
	) {
		setButtonState(btn, expectedState);
	}
}

// ─── CURRENT VIDEO (/watch and /shorts) ──────────────────────────────────────

const WATCH_OWNER_ROW = 'ytd-watch-metadata #owner';
const SHORTS_ACTION_BAR = 'ytd-reel-video-renderer reel-action-bar-view-model';

function injectCurrentVideo(storage: Storage): void {
	// The URL is the only reliable source here: links inside the metadata
	// block can point to other videos. The Shorts player is also reused while
	// scrolling, with the URL following the Short on screen.
	const { pathname, search } = window.location;
	const shortId = getShortId(pathname);
	const videoId =
		shortId ?? (isWatchPage() ? new URLSearchParams(search).get('v') : null);
	const slot = document.querySelector(
		shortId ? SHORTS_ACTION_BAR : WATCH_OWNER_ROW,
	);
	if (!videoId || !slot) return;

	const existing = slot.querySelector<HTMLButtonElement>('.yt-transcript-btn');
	if (existing) {
		syncButton(existing, videoId, storage);
		return;
	}

	const btn = createButton(
		videoId,
		storage,
		storage.hasCopied(videoId) ? 'copied' : 'idle',
	);
	if (shortId) {
		// On top: the column is anchored to the bottom, so it grows upwards.
		btn.classList.add('yt-transcript-btn--reel');
		slot.prepend(btn);
	} else {
		btn.classList.add('yt-transcript-btn--current');
		slot.appendChild(btn);
	}
}

// ─── WATCH PAGE (/watch — sidebar recommendations) ────────────────────────────

const WATCH_TEXT_CONTAINER = '.ytLockupMetadataViewModelTextContainer';

function injectWatchPage(metadataVM: Element, btn: HTMLButtonElement): void {
	const textContainer = metadataVM.querySelector(WATCH_TEXT_CONTAINER);
	if (!textContainer) return;

	btn.classList.add('yt-transcript-btn--stacked');
	textContainer.appendChild(btn);
}

// ─── FEED / HOMEPAGE (yt-lockup-view-model outside /watch) ───────────────────

const FEED_MENU_BUTTON = '.yt-lockup-metadata-view-model__menu-button';

function injectFeedCard(metadataVM: Element, btn: HTMLButtonElement): void {
	const menuBtn = metadataVM.querySelector(FEED_MENU_BUTTON);
	if (menuBtn) {
		metadataVM.insertBefore(btn, menuBtn);
	} else {
		metadataVM.appendChild(btn);
	}
}

// ─── SEARCH RESULTS (ytd-video-renderer) ─────────────────────────────────────

const SEARCH_BUTTONS_SLOT = '#buttons';

function injectSearchCard(card: Element, btn: HTMLButtonElement): void {
	card.querySelector(SEARCH_BUTTONS_SLOT)?.appendChild(btn);
}

// ─── SHORTS CARDS (feeds, channel pages, search) ─────────────────────────────

const SHORTS_TITLE = '.shortsLockupViewModelHostOutsideMetadataTitle';

function injectShortsCard(title: Element, btn: HTMLButtonElement): void {
	// Under the title and view count: the card is too narrow for a button
	// beside them.
	btn.classList.add('yt-transcript-btn--stacked');
	title.parentElement?.appendChild(btn);
}

// ─── ORCHESTRATOR ─────────────────────────────────────────────────────────────

const METADATA_VM = 'yt-lockup-metadata-view-model';

export function injectIntoCard(card: Element, storage: Storage): void {
	const videoId = extractVideoId(card);
	if (!videoId) {
		// Clean up button if it exists but no video ID is found
		const btn = card.querySelector('.yt-transcript-btn');
		if (btn) {
			btn.remove();
		}
		return;
	}

	// Check if a button already exists in this card
	const btn = card.querySelector<HTMLButtonElement>('.yt-transcript-btn');
	if (btn) {
		syncButton(btn, videoId, storage);
		return;
	}

	const initialState = storage.hasCopied(videoId) ? 'copied' : 'idle';
	const newBtn = createButton(videoId, storage, initialState);

	const metadataVM = card.querySelector(METADATA_VM);
	const shortsTitle = card.querySelector(SHORTS_TITLE);
	if (shortsTitle) {
		injectShortsCard(shortsTitle, newBtn);
	} else if (metadataVM) {
		if (metadataVM.querySelector('.yt-transcript-btn')) return;

		if (isWatchPage()) {
			injectWatchPage(metadataVM, newBtn);
		} else {
			injectFeedCard(metadataVM, newBtn);
		}
	} else {
		injectSearchCard(card, newBtn);
	}
}

// ─── ENTRY POINT ─────────────────────────────────────────────────────────────
// Card-level selectors — update here if YouTube renames its custom elements

const CARD_SELECTORS = [
	'ytd-rich-item-renderer',
	'ytd-video-renderer',
	'ytd-compact-video-renderer',
	'ytd-grid-video-renderer',
	'yt-lockup-view-model',
	'ytm-shorts-lockup-view-model-v2',
];

export function injectAll(storage: Storage): void {
	injectCurrentVideo(storage);

	const selector = CARD_SELECTORS.join(',');

	document.querySelectorAll(selector).forEach((card) => {
		injectIntoCard(card, storage);
	});
}
