import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Tab Time Machine',
    description: 'Save a window of tabs and pick up where you left off.',
    permissions: ['storage', 'tabs', ...(browser === 'chrome' ? ['favicon'] : [])],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'tab-time-machine@browser-extensions.farooqashar.github.io',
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
