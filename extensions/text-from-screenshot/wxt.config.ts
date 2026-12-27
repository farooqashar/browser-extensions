import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Text from Screenshot',
    description: 'Copy text from a selected area of a page with offline OCR.',
    permissions: ['activeTab', 'scripting', 'contextMenus', 'storage', 'clipboardWrite',
      ...(browser === 'chrome' ? ['offscreen' as const] : [])],
    commands: {
      'capture-region': {
        suggested_key: { default: 'Alt+Shift+S' },
        description: 'Select area to OCR',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; connect-src 'self'",
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'text-from-screenshot@browser-extensions.farooqashar.github.io',
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  }),
  hooks: {
    'build:publicAssets': ({ config }, files) => {
      const deps = `${config.root}/node_modules`;
      files.push(
        { relativeDest: 'ocr/worker.min.js', absoluteSrc: `${deps}/tesseract.js/dist/worker.min.js` },
        { relativeDest: 'ocr/eng.traineddata.gz', absoluteSrc: `${deps}/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz` },
        ...['tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm', 'LICENSE'].map((name) => ({
          relativeDest: `ocr/${name}`,
          absoluteSrc: `${deps}/tesseract.js-core/${name}`,
        })),
      );
    },
  },
  zip: {
    artifactTemplate: '{{name}}-{{browser}}.zip',
    zipSources: false,
  },
});
