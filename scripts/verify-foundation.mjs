import { access, readFile } from 'node:fs/promises';

const requiredFiles = [
  '.env.example',
  'docs/quote-agent/01-account-checklist.md',
  'docs/quote-agent/02-architecture-decisions.md',
  'scripts/verify-foundation.mjs',
  'package.json',
];

for (const file of requiredFiles) await access(file);

const packageJson = JSON.parse(await readFile('package.json', 'utf8'));
if (packageJson.private !== true) {
  throw new Error('This repository must remain private.');
}
if (!packageJson.scripts?.['test:foundation']) {
  throw new Error('Missing test:foundation script.');
}

console.log('Stage 1 foundation check passed.');
