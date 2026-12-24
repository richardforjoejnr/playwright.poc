import type { Page } from '@playwright/test';

import FooterComponent from '../components/Footer.component';
import HeaderComponent from '../components/Header.component';
import MenuComponent from '../components/Menu.component';
import BasePage from './Base.page';

/** A page behind sign-in: the header, side menu and footer are on every one. */
export default abstract class SignedInPage extends BasePage {
  readonly header: HeaderComponent;
  readonly menu: MenuComponent;
  readonly footer: FooterComponent;

  constructor(page: Page, path: string) {
    super(page, path);
    this.header = new HeaderComponent(page);
    this.menu = new MenuComponent(page);
    this.footer = new FooterComponent(page);
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  async logout(): Promise<void> {
    await this.header.openMenu();
    await this.menu.logout();
  }

  async resetAppState(): Promise<void> {
    await this.header.openMenu();
    await this.menu.resetAppState();
  }

  async goToCart(): Promise<void> {
    await this.header.openCart();
  }
}
