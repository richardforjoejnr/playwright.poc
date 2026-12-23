# Reading email in tests

Many journeys end in an inbox: sign-up verification, password reset, notifications. This framework reads them from a
**mail catcher** (a fake mail server with an HTTP API), so tests can assert on the email and follow its links.

## How it works

- `MailProvider` (`support/helper/utils/email/types.ts`) is the only thing that knows a catcher's API. It has one
  method: `fetchMessages(to)` → `{ to, subject, sentAt, html, text? }[]`.
- `Mailbox` (`support/helper/utils/email/mailbox.ts`) does everything else the same way for every provider: filters by
  recipient and by "sent since this test started", matches the subject, polls, and extracts links.
- The `mailbox` fixture (`support/fixtures/mailbox.fixture.ts`) builds a `Mailbox` for the configured catcher, and
  **skips the test** when none is configured.

Two providers are included:

| Provider        | What the app under test does                   | API the provider reads                             |
| --------------- | ---------------------------------------------- | -------------------------------------------------- |
| `mailpit`       | Sends real SMTP to Mailpit (`localhost:1025`)  | `GET /api/v1/messages`, `GET /api/v1/message/{id}` |
| `sendgrid-mock` | Calls the SendGrid v3 API, pointed at the mock | `GET /api/mails?to=…`                              |

Adding another (MailHog, smtp4dev, a cloud inbox API) means one class implementing `fetchMessages`, plus a line in
`createMailProvider`.

## Configure

Either in a `config/*.ts` environment file:

```ts
const localhost: EnvironmentConfig = {
  name: 'localhost',
  baseUrl: 'http://localhost:3000/',
  mailProvider: 'mailpit',
  mailApiUrl: 'http://localhost:8025',
};
```

or per run, which wins over the file:

```sh
MAIL_PROVIDER=mailpit MAIL_API_URL=http://localhost:8025 npx playwright test
```

`MAIL_API_KEY` is optional: `user:password` is sent as Basic auth (Mailpit's `--ui-auth`), anything else as a Bearer
token.

The quickest start is the `email` project, which starts Mailpit itself only when selected (a project-specific
`webServer`, Playwright 1.66):

```sh
npx playwright test --project=email
```

Or run the catchers yourself: `npm run mail:up` (Mailpit UI on http://localhost:8025, SendGrid mock on
http://localhost:3025) and `npm run mail:down`.

## Use it in a test

```ts
import { test } from '../../support/fixtures';
import { generateEmail } from '../../support/helper/utils/helpers/dataGenerators';

test('resets a forgotten password from the emailed link @email', async ({ page, mailbox }) => {
  const to = generateEmail('reset');
  // …ask the app to send a reset email to `to`…

  const path = await mailbox.linkFor({ to, subject: /reset your password/i }, /\/reset\?token=/);
  await page.goto(path);
});
```

| Method                                                    | What it does                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `waitForEmail({ to, subject? }, { timeout?, interval? })` | Polls (default 30 s) and returns the newest match. Apps usually send after they respond, so always wait. |
| `list({ to, subject? })`                                  | Every match since the test started, oldest first. `subject` is an exact string or a RegExp.              |
| `linkPath(email, pattern)`                                | Path and query of the first link whose URL matches `pattern` (HTML `href`s, else URLs in the text body). |
| `linkFor(query, pattern)`                                 | `waitForEmail` + `linkPath`.                                                                             |
| `expectNoEmail(query, { within?, after? })`               | Waits out `within` ms and throws if anything matching arrived.                                           |

## Rules

- **Use an address of the test's own** (`generateEmail()`). The catcher is shared by every worker, so the mailbox
  filters on recipient and start time.
- **Never clear the catcher.** Deleting messages would delete email that parallel tests are waiting for.
- **Open links by path.** Apps build links from their public domain, which may not be the host the test reaches; pass
  the path to `page.goto` so it resolves against `baseURL`.
- **Prefer a positive check.** `expectNoEmail` has to wait out its window and proves less.
- **Tag email tests `@email`** so they can be selected or excluded.

## Troubleshooting

| Symptom                                    | Check                                                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Test skipped: "No mail catcher configured" | `MAIL_PROVIDER` and `MAIL_API_URL`, or the environment file.                                                                  |
| Test skipped: "not reachable"              | `curl http://localhost:8025/api/v1/info` (Mailpit) or `curl http://localhost:3025/api/mails` (mock).                          |
| `No email … arrived within 30000 ms`       | Is the app pointed at the catcher (SMTP host/port, or the SendGrid base URL)? Is the address exactly the one the app sent to? |
| Wrong link                                 | Print `extractLinks(email)` to see every link the mailbox found.                                                              |
