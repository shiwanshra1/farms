import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderLegalPage } from './render';

const outRoot = resolve(process.cwd(), 'out');

const pages: Array<{ relDir: string; html: string }> = [
  { relDir: '', html: renderLegalPage('en', 'all') },
  { relDir: 'hi', html: renderLegalPage('hi', 'all') },
  { relDir: 'privacy', html: renderLegalPage('en', 'privacy') },
  { relDir: 'terms', html: renderLegalPage('en', 'terms') },
];

for (const page of pages) {
  const dir = page.relDir ? join(outRoot, page.relDir) : outRoot;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), page.html, 'utf8');
}
