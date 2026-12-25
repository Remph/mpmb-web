import { mount } from 'svelte';
// The font ships with the app: under COEP: require-corp nothing may come from another origin.
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/500.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '@fontsource/atkinson-hyperlegible-next/800.css';
// Campfire's display letters (names, card titles), remph.de's own; on screen only that theme asks for them, on paper
// every sheet does. Latin only.
import './fonts/recursive-latin.css';
import './app.css';
import App from './App.svelte';
import { loadTexts, pickLanguage, storedLanguage } from './i18n.ts';
import { look } from './look.svelte.ts';
import { registerOffline } from './offline/register.ts';
import { keepTypingInView } from './keyboard.ts';
import { keepEdgePresses } from './press.ts';

const target = document.getElementById('app');
if (!target) throw new Error('#app is missing in index.html');

registerOffline();
// public/look.js showed the look already; this also covers a page where that script didn't run.
look.show();
// The press animation's shrink can push a press near a button's edge off it: hand that click back to the button.
keepEdgePresses();
// A touch keyboard lies over the page: windows and the box being typed in stay in the part that can be seen.
keepTypingInView();

// Only the language on screen is loaded (src/texts/); the app starts once it is there. Not a top-level await: with
// one, the bundler moves Svelte and the shared code out of this script into chunks of their own.
const startLang = pickLanguage(navigator.languages, storedLanguage());
void loadTexts(startLang).then((startTexts) => mount(App, { target, props: { startLang, startTexts } }));
