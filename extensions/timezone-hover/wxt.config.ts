import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Time Zone Hover',
    description: 'Hover over a time to see it in your own time zone.',
    permissions: ['storage', 'activeTab'],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'time-zone-hover@browser-extensions.farooqashar.github.io',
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
