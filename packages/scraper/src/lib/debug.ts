import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Manages debug file writes in an organized directory structure.
 * Structure: baseDir/videoId/runNumber/<filename>
 * Each run gets its own numbered folder (1, 2, 3, etc.)
 */
export class DebugWriter {
	private baseDir: string;
	private videoId: string;
	private videoDir: string;
	private runDir: string = '';

	constructor(videoId: string, baseDir: string = 'debug') {
		this.videoId = videoId;
		this.baseDir = baseDir;
		this.videoDir = path.join(this.baseDir, this.videoId);
	}

	/**
	 * Ensure the run directory exists
	 */
	private async ensureDir(): Promise<void> {
		if (this.runDir) return;

		await mkdir(this.videoDir, { recursive: true, mode: 0o700 });
		const entries = await readdir(this.videoDir);
		const numbers = entries.filter((name) => /^\d+$/.test(name)).map(Number);
		for (let run = Math.max(0, ...numbers) + 1; ; run++) {
			const runDir = path.join(this.videoDir, String(run));
			try {
				// Reserve the directory so overlapping downloads cannot share a run.
				await mkdir(runDir, { mode: 0o700 });
				this.runDir = runDir;
				return;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
			}
		}
	}

	/**
	 * Get the full file path for a debug file
	 */
	private getFilePath(filename: string): string {
		return path.join(this.runDir, filename);
	}

	/**
	 * Write a debug file
	 */
	async write(filename: string, content: string | Buffer): Promise<string> {
		await this.ensureDir();
		const filePath = this.getFilePath(filename);
		await writeFile(filePath, content, { encoding: 'utf-8', mode: 0o600 });
		return filePath;
	}

	/**
	 * Write JSON debug file
	 */
	async writeJson(filename: string, data: unknown): Promise<string> {
		const jsonStr = JSON.stringify(data, null, 2);
		return this.write(filename, jsonStr);
	}

	/**
	 * Get the video directory path
	 */
	getVideoDir(): string {
		return this.videoDir;
	}

	getRunDir(): string {
		return this.runDir ? path.resolve(this.runDir) : '';
	}

	/**
	 * Get the base debug directory
	 */
	getBaseDir(): string {
		return this.baseDir;
	}
}
/**
 * Debug handler that either writes files or does nothing based on enabled state.
 * This eliminates the need for `if (debugWriter)` checks throughout the code.
 */
export class DebugHandler {
	private writer: DebugWriter | null;
	private pending: Map<string, string | Buffer> | null;

	constructor(
		videoId: string,
		baseDir?: string,
		enabled: boolean | 'on-failure' = false,
	) {
		this.writer = enabled ? new DebugWriter(videoId, baseDir) : null;
		this.pending = enabled === 'on-failure' ? new Map() : null;
	}

	/**
	 * Write a debug file if debug mode is enabled
	 */
	async write(filename: string, content: string | Buffer): Promise<void> {
		if (this.pending) {
			this.pending.set(filename, content);
		} else {
			await this.writer?.write(filename, content);
		}
	}

	/**
	 * Write JSON debug file if debug mode is enabled
	 */
	async writeJson(filename: string, data: unknown): Promise<void> {
		if (!this.writer) return;
		await this.write(filename, JSON.stringify(data, null, 2));
	}

	async saveFailure(error: unknown): Promise<void> {
		if (!this.pending || !this.writer) return;

		const failure = this.pending.get('error.json');
		if (failure === undefined) {
			// Error messages can embed signed URLs or text from a response.
			await this.writer.writeJson('error.json', {
				error: error instanceof Error ? error.name : 'UnknownError',
			});
		} else {
			await this.writer.write('error.json', failure);
		}
		for (const [filename, content] of this.pending) {
			if (filename !== 'error.json') await this.writer.write(filename, content);
		}
		this.pending.clear();
	}

	getRunDir(): string {
		return this.writer?.getRunDir() ?? '';
	}

	/**
	 * Get the video directory path (returns empty string if debug disabled)
	 */
	getVideoDir(): string {
		return this.writer?.getVideoDir() ?? '';
	}

	/**
	 * Check if debug mode is enabled
	 */
	isEnabled(): boolean {
		return this.writer !== null;
	}
}
