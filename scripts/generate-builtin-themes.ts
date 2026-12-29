// Build the twelve built-in Sidetone themes as real version 2 `.sbtheme`
// files from `content/sidetone/themes.ts`. Run with `npm run generate:themes`.
// The gallery data and preview colours live in src/data/themes.ts.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLOR_TOKENS, THEMES } from '../content/sidetone/themes.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public/themes');
await mkdir(outDir, { recursive: true });

for (const theme of THEMES) {
  const tokens: Record<string, string> = {};
  for (const key of COLOR_TOKENS) {
    const value = theme.tokens[key];
    if (value === undefined) throw new Error(`${theme.id} is missing ${key}`);
    tokens[key] = value;
  }
  const doc = {
    format: 'sidetone-theme',
    version: 2,
    id: theme.id,
    name: theme.name,
    description: theme.description,
    base: theme.base,
    tokens,
  };
  await writeFile(join(outDir, `${theme.id}.sbtheme`), `${JSON.stringify(doc, null, 2)}\n`);
}

console.log(`wrote ${THEMES.length} theme files (${COLOR_TOKENS.length} tokens each)`);
