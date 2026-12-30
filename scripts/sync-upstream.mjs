// Copy docs and theme sources from the Sidetone repository into this repo.
// Run with `npm run sync-upstream`. The copies are committed so builds do not
// need network access. A failed download keeps the existing local copy.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = 'https://raw.githubusercontent.com/Dolfijn004/Sidetone/main';

const files = [
  { remote: 'THEMING.md', local: 'content/THEMING.md', optional: false },
  { remote: 'AGENTS.md', local: 'content/AGENTS.md', optional: true },
  { remote: 'src/shared/themes.ts', local: 'content/sidetone/themes.ts', optional: false },
];

for (const file of files) {
  const target = join(root, file.local);
  try {
    const response = await fetch(`${raw}/${file.remote}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text);
    console.log(`updated ${file.local}`);
  } catch (error) {
    if (file.optional) {
      console.log(`skipped ${file.local}: ${error.message} (keeping local copy)`);
      continue;
    }
    try {
      await readFile(target);
      console.log(`kept ${file.local}: ${error.message}`);
    } catch {
      console.error(`failed ${file.local}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
