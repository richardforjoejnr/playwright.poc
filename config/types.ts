import type { MailProviderName } from '../support/helper/utils/email';

/** Everything that differs between the environments a run can target. */
export interface EnvironmentConfig {
  /** Shown in reports and run titles. */
  name: string;
  /** The application under test. */
  baseUrl: string;
  /** Optional API root for `request`-based helpers. */
  apiUrl?: string;
  /** Qase project code; the Qase reporter is only enabled when this and QASE_TOKEN are set. */
  qaseProject?: string;
  /** Which mail catcher the `mailbox` fixture reads; overridden by MAIL_PROVIDER. */
  mailProvider?: MailProviderName;
  /** The mail catcher's HTTP API; overridden by MAIL_API_URL. */
  mailApiUrl?: string;
}
