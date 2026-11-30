// node scripts/public-export.mjs <empty target folder>
// Copies the public tracked files (see public-guard.mjs) into the target, for the first commit of the public repository.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isPublic } from './public-guard.mjs';

const root = join(import.meta.dirname, '..');
const target = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('usage: node scripts/public-export.mjs <empty target folder>');
if (existsSync(target) && readdirSync(target).length) throw new Error(`${target} is not empty`);
if (execSync('git status --porcelain', { cwd: root }).toString().trim()) throw new Error('commit or discard changes first');
const files = execSync('git ls-files', { cwd: root }).toString().trim().split('\n').filter((f) => f && isPublic(f));
for (const f of files) {
  mkdirSync(dirname(join(target, f)), { recursive: true });
  copyFileSync(join(root, f), join(target, f));
}
console.log(`copied ${files.length} files to ${target}`);
