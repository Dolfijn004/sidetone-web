// Run before every build: regenerate docs and copy the raw AGENTS.md so
// agents can fetch it directly from the site.
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [join(root, 'scripts/generate-docs.mjs')], { stdio: 'inherit' });
await mkdir(join(root, 'public'), { recursive: true });
await copyFile(join(root, 'content/AGENTS.md'), join(root, 'public/AGENTS.md'));
console.log('copied public/AGENTS.md');
