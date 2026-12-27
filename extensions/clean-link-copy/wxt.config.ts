import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Clean Link Copy',
    description: 'Copy links without tracking parameters.',
    permissions: [
      'activeTab', 'clipboardWrite', 'contextMenus', 'scripting', 'storage',
      ...(browser === 'chrome' ? ['offscreen'] : []),
    ],
    commands: {
      'copy-clean-link': {
        suggested_key: { default: 'Alt+Shift+L' },
        description: 'Copy the current page link without tracking',
      },
    },
    ...(browser === 'chrome' && { minimum_chrome_version: '116' }),
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'clean-link-copy@browser-extensions.farooqashar.github.io',
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  }),
  zip: {
    artifactTemplate: '{{name}}-{{browser}}.zip',
    zipSources: false,
  },
});
