import { mkdir, writeFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';

const icons = {
  'clean-link-copy': ['#145E64', '<path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5m2.2 4.8a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>'],
  'timezone-hover': ['#225CC1', '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>'],
  'why-am-i-here': ['#713FB2', '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M10 9a2 2 0 1 1 3 1.8c-.7.4-1 .7-1 1.2m0 2h.01"/>'],
  'tab-time-machine': ['#9C3C70', '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16m-7 2-2 3 2 3m-2-3h5"/>'],
  'text-from-screenshot': ['#377442', '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M8 9h8m-4 0v7m-2 0h4"/>'],
  'page-change-watcher': ['#9B4F1E', '<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>'],
  'dark-pattern-spotter': ['#A83145', '<path d="M12 4 21 20H3L12 4zm0 6v4m0 3h.01"/>'],
};

for (const [name, [color, glyph]] of Object.entries(icons)) {
  const directory = new URL(`../extensions/${name}/public/icon/`, import.meta.url);
  await mkdir(directory, { recursive: true });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
    <rect width="24" height="24" rx="5" fill="${color}"/>
    <g fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>
  </svg>`;

  for (const size of [16, 32, 48, 128]) {
    const icon = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render();
    await writeFile(new URL(`${size}.png`, directory), icon.asPng());
  }
}
