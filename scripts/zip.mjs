import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const browser = process.argv[2];
if (browser !== 'chrome' && browser !== 'firefox') {
  throw new Error('Usage: node scripts/zip.mjs <chrome|firefox>');
}

const root = new URL('../', import.meta.url);
const script = browser === 'chrome' ? 'zip' : 'zip:firefox';
const result = spawnSync('pnpm', ['-r', 'run', script], {
  cwd: fileURLToPath(root),
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const extensions = new URL('extensions/', root);
const output = new URL('dist-zips/', root);
await mkdir(output, { recursive: true });
for (const entry of await readdir(output, { withFileTypes: true })) {
  if ((entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith(`-${browser}.zip`)) {
    await unlink(new URL(encodeURIComponent(entry.name), output));
  }
}
for (const extension of await readdir(extensions, { withFileTypes: true })) {
  if (!extension.isDirectory()) continue;
  const filename = `${extension.name}-${browser}.zip`;
  await copyFile(new URL(`${extension.name}/.output/${filename}`, extensions), new URL(filename, output));
}
