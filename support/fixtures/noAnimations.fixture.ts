import { type BrowserContext, test as base } from '@playwright/test';

export const NO_ANIMATIONS_CSS = `*, *::before, *::after {
  animation-duration: 1ms !important;
  animation-delay: 0s !important;
  transition-duration: 1ms !important;
  transition-delay: 0s !important;
  scroll-behavior: auto !important;
}`;

/** Injects CSS that makes animations and transitions finish at once, so tests never wait on them. */
export async function disableAnimations(context: BrowserContext): Promise<void> {
  await context.addInitScript(css => {
    const inject = () => {
      const style = document.createElement('style');
      style.dataset.test = 'no-animations';
      style.textContent = css;
      document.head.appendChild(style);
    };
    if (document.head) inject();
    else document.addEventListener('DOMContentLoaded', inject, { once: true });
  }, NO_ANIMATIONS_CSS);
}

export const noAnimationsFixture = base.extend<{ disableAnimations: boolean }>({
  disableAnimations: [true, { option: true }],
  context: async ({ context, disableAnimations: enabled }, use) => {
    if (enabled) await disableAnimations(context);
    await use(context);
  },
});
