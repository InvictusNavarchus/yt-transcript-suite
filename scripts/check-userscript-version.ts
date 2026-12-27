/**
 * Pre-commit check: a commit that changes the userscript must raise its version.
 *
 * Userscript managers compare @version to decide whether an update exists, so a
 * change without a bump would never reach a browser through automatic updates.
 */
import { $, semver } from 'bun';

const MANIFEST = 'packages/userscript/package.json';
const SHIPPED = [
	'packages/userscript/src',
	'packages/userscript/vite.config.ts',
];

const changed = await $`git diff --cached --name-only -- ${SHIPPED}`.text();
if (!changed.trim()) process.exit(0);

// The staged manifest, not the one on disk: that is what gets committed.
const staged = await $`git show :${MANIFEST}`.json();
const committed = await $`git show HEAD:${MANIFEST}`.json();
if (semver.order(staged.version, committed.version) > 0) process.exit(0);

console.error(`The userscript changed, but its version is still ${staged.version}:

${changed.trim().replace(/^/gm, '  ')}

Raise "version" in ${MANIFEST} and stage it, or browsers will not see an update.
If no update is needed: LEFTHOOK_EXCLUDE=userscript-version git commit ...`);
process.exit(1);
