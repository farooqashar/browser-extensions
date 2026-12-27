import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Why Am I Here?',
    description: 'Set an intention and get a gentle nudge before a quick visit turns into a long one.',
    permissions: ['storage', 'tabs'],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'why-am-i-here@browser-extensions.farooqashar.github.io',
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
