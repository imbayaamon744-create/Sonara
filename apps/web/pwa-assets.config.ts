import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

/** `pnpm --filter @sonara/web pwa:icons` regenerates the app icons from the favicon. */
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#0B0B0F' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#0B0B0F' } },
  },
  images: ['public/favicon.svg'],
});
