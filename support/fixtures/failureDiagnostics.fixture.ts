import { test as base, type ConsoleMessage, type Request, type Response } from '@playwright/test';

const timeOf = () => new Date().toISOString().slice(11, 23);

/** Responses worth knowing about when a test fails: rate limiting and server errors. */
export const isNotableStatus = (status: number) => status === 429 || status >= 500;

/**
 * Auto fixture that, when a test fails, attaches the browser console errors, page errors, 429/5xx responses and
 * failed requests it saw. The console only says "the server responded with a status of 502" with no URL; this says
 * which request it was. Passing tests stay quiet, and nothing here ever fails a test.
 */
export const failureDiagnosticsFixture = base.extend<{ failureDiagnostics: undefined }>({
  failureDiagnostics: [
    async ({ page }, use, testInfo) => {
      const consoleErrors: string[] = [];
      const failedRequests: string[] = [];

      const onConsole = (msg: ConsoleMessage) => {
        if (msg.type() === 'error') consoleErrors.push(`${timeOf()} ${msg.text()}`);
      };
      const onPageError = (err: Error) => consoleErrors.push(`${timeOf()} pageerror: ${err.message}`);
      const onResponse = (response: Response) => {
        if (isNotableStatus(response.status())) {
          failedRequests.push(`${timeOf()} ${response.request().method()} ${response.url()} -> ${response.status()}`);
        }
      };
      const onRequestFailed = (request: Request) => {
        const reason = request.failure()?.errorText ?? 'failed';
        // Requests the page fixture blocks on purpose are not failures.
        if (reason.includes('ERR_BLOCKED_BY_CLIENT')) return;
        failedRequests.push(`${timeOf()} ${request.method()} ${request.url()} -> ${reason}`);
      };

      page.on('console', onConsole);
      page.on('pageerror', onPageError);
      page.on('response', onResponse);
      page.on('requestfailed', onRequestFailed);

      await use(undefined);

      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('response', onResponse);
      page.off('requestfailed', onRequestFailed);

      if (testInfo.status === testInfo.expectedStatus) return;
      if (failedRequests.length) {
        await testInfo.attach('failed-network-requests', {
          body: failedRequests.join('\n'),
          contentType: 'text/plain',
        });
      }
      if (consoleErrors.length) {
        await testInfo.attach('browser-console-errors', { body: consoleErrors.join('\n'), contentType: 'text/plain' });
      }
    },
    { auto: true },
  ],
});
