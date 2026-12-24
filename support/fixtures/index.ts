import { mergeTests } from '@playwright/test';

import { authFixture } from './auth.fixture';
import { failureDiagnosticsFixture } from './failureDiagnostics.fixture';
import { featureFlagsFixture } from './featureFlags.fixture';
import { logger } from './logManager';
import { mailboxFixture } from './mailbox.fixture';
import { noAnimationsFixture } from './noAnimations.fixture';
import { pageInstance } from './pageManager';
import { pageSetupFixture } from './pageSetup.fixture';
import { secondBrowserFixture } from './secondBrowser.fixture';
import { testDataManagerFixture } from './testDataManager.fixture';
import { vrtFixture } from './vrt.fixture';

/**
 * The one `test` every spec imports. Each fixture lives in its own file and does one job; merging them here means a
 * spec only names what it uses, and Playwright sets up nothing it doesn't.
 */
export const test = mergeTests(
  authFixture,
  noAnimationsFixture,
  pageSetupFixture,
  logger,
  failureDiagnosticsFixture,
  pageInstance,
  secondBrowserFixture,
  featureFlagsFixture,
  mailboxFixture,
  testDataManagerFixture,
  vrtFixture,
);

export { expect } from '@playwright/test';
export type { Mailbox, MailSender, ReceivedEmail } from './mailbox.fixture';
export type { Vrt } from './vrt.fixture';
