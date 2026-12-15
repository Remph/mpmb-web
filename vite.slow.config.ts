// The app built for slow mode (`pnpm e2e:slow`, playwright.slow.config.ts): the normal build plus the script that
// delays storage and engine answers (e2e/slow-mode/), in a folder of its own so it never mixes with `dist/`.
import { mergeConfig } from 'vite';
import base from './vite.config.ts';
import { slowMode } from './e2e/slow-mode/plugin.ts';

export default mergeConfig(base, { plugins: [slowMode()], build: { outDir: 'dist-slow' } });
