import { expect, type Locator, type Page, type PageAssertionsToHaveScreenshotOptions } from '@playwright/test';

/**
 * A reusable piece of UI (header, menu, product list…): every locator is scoped to its `root`, so the same component
 * works on any page that shows it. Page objects create their components and expose them; components never create
 * each other (the page object wires them together).
 *
 * Sections, as in page objects: Locators (getters, never field initialisers), Actions (do something, return data,
 * never assert), Verifications (`should…`, the only place assertions live).
 */
export default abstract class BaseComponent {
  constructor(protected readonly page: Page) {}

  /** The element that contains the component. */
  abstract get root(): Locator;

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldBeVisible(): Promise<void> {
    await expect(this.root).toBeVisible();
  }

  /**
   * Visual check of the component alone against a committed snapshot (`--project=visual`).
   * @param snapshot file name, e.g. 'login-form.webp'
   * @param options e.g. `{ mask: [component.someChangingPart] }`
   */
  async shouldLookLike(snapshot: string, options: PageAssertionsToHaveScreenshotOptions = {}): Promise<void> {
    await expect(this.root).toHaveScreenshot(snapshot, options);
  }
}
