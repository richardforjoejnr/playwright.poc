import type { Locator } from '@playwright/test';
import type { IgnoreArea } from '@visual-regression-tracker/sdk-js';

import BaseComponent from './Base.component';

/** The page footer: social links and the copyright year, which changes every January. */
export default class FooterComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.getByTestId('footer');
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  /** Where the footer is on the page, for leaving it out of a VRT comparison (`ignoreAreas`). */
  async ignoreArea(): Promise<IgnoreArea[]> {
    const box = await this.root.boundingBox();
    if (!box) return [];
    return [
      { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) },
    ];
  }
}
