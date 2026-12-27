import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Dark Pattern Spotter',
    description: 'Spot pressure tactics and pre-selected extras as you browse.',
    permissions: ['storage', 'activeTab', 'scripting'],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'dark-pattern-spotter@browser-extensions.farooqashar.github.io',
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
