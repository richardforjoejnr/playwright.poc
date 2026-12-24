import { describe, expect, it, vi } from 'vitest';

import { summarize, summaryMarkdown, VrtApi, type VrtTestRun } from './vrtApi';

const run = (name: string, status: VrtTestRun['status'], diffPercent?: number): VrtTestRun => ({
  id: `id-${name}`,
  name,
  status,
  diffPercent,
});

describe('summarize', () => {
  it('counts by status and lists what needs review', () => {
    const summary = summarize([
      run('a', 'ok'),
      run('b', 'new'),
      run('c', 'unresolved', 1.5),
      run('d', 'ok'),
      run('e', 'approved'),
    ]);
    expect(summary.total).toBe(5);
    expect(summary.byStatus).toEqual({ ok: 2, new: 1, unresolved: 1, approved: 1 });
    expect(summary.needsReview.map(r => r.name)).toEqual(['b', 'c']);
  });

  it('handles an empty build', () => {
    expect(summarize([])).toEqual({ total: 0, byStatus: {}, needsReview: [] });
  });
});

describe('summaryMarkdown', () => {
  it('shows counts in a fixed order and a review table', () => {
    const md = summaryMarkdown(
      summarize([run('Cart | list', 'unresolved', 1.234), run('Login', 'new'), run('Home', 'ok')]),
      'http://ui/b',
    );
    expect(md).toBe(
      [
        '### Visual Regression Tracker',
        '',
        '[Build](http://ui/b): 3 screenshots (ok: 1, new: 1, unresolved: 1)',
        '',
        '| Needs review | Status | Diff |',
        '|---|---|---|',
        '| Cart \\| list | unresolved | 1.23% |',
        '| Login | new |  |',
      ].join('\n'),
    );
  });

  it('has no table when nothing needs review, and says none for an empty build', () => {
    expect(summaryMarkdown(summarize([run('Home', 'ok')]), 'u')).toBe(
      '### Visual Regression Tracker\n\n[Build](u): 1 screenshots (ok: 1)',
    );
    expect(summaryMarkdown(summarize([]), 'u')).toContain('0 screenshots (none)');
  });
});

describe('VrtApi', () => {
  const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, ...init });

  it('logs in, then sends the token, and approves the given ids', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ token: 'jwt' }))
      .mockResolvedValueOnce(json([run('a', 'new')]))
      .mockResolvedValueOnce(json({ id: 'b1', projectId: 'p1' }))
      .mockResolvedValueOnce(json([]));
    const api = new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock);

    await api.login();
    expect(await api.testRuns('b 1')).toEqual([run('a', 'new')]);
    expect(await api.build('b1')).toEqual({ id: 'b1', projectId: 'p1' });
    await api.approve(['x', 'y']);

    const [loginUrl, loginInit] = fetchMock.mock.calls[0]!;
    expect(loginUrl).toBe('http://vrt/users/login');
    expect(loginInit).toMatchObject({ method: 'POST', body: '{"email":"e","password":"p"}' });
    expect((loginInit!.headers as Record<string, string>).authorization).toBeUndefined();

    const [runsUrl, runsInit] = fetchMock.mock.calls[1]!;
    expect(runsUrl).toBe('http://vrt/test-runs?buildId=b%201');
    expect(runsInit).toMatchObject({
      method: 'GET',
      headers: { authorization: 'Bearer jwt', accept: 'application/json' },
    });
    expect(runsInit).not.toHaveProperty('body');
    expect((runsInit!.headers as Record<string, string>)['content-type']).toBeUndefined();

    expect(fetchMock.mock.calls[2]![0]).toBe('http://vrt/builds/b1');
    const [approveUrl, approveInit] = fetchMock.mock.calls[3]!;
    expect(approveUrl).toBe('http://vrt/test-runs/approve?merge=false');
    expect(approveInit).toMatchObject({
      method: 'POST',
      body: '["x","y"]',
      headers: { 'content-type': 'application/json' },
    });
  });

  it('does not call the server to approve nothing', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    await new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock).approve([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a failed request with its status and the start of the body', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('x'.repeat(500), { status: 401, statusText: 'Unauthorized' }));
    await expect(new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock).login()).rejects.toThrow(
      new Error(`VRT POST /users/login failed: 401 Unauthorized ${'x'.repeat(200)}`),
    );
  });

  it('reports a failed request whose body cannot be read', async () => {
    const response = new Response(null, { status: 503, statusText: 'Service Unavailable' });
    vi.spyOn(response, 'text').mockRejectedValue(new Error('stream broke'));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock).build('b')).rejects.toThrow(
      new Error('VRT GET /builds/b failed: 503 Service Unavailable'),
    );
  });

  it('rejects a login without a token', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ token: null }));
    await expect(new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock).login()).rejects.toThrow(
      'VRT login returned no token',
    );
  });

  it('builds the review UI link', () => {
    expect(VrtApi.buildUrl('http://ui:8090//', { id: 'b', projectId: 'p' })).toBe('http://ui:8090/p?buildId=b');
  });
});

describe('VrtApi.image', () => {
  it('fetches an image by name, following the redirect to storage', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(Buffer.from('PNG')));
    const bytes = await new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock).image('a b.png');
    expect(bytes?.toString()).toBe('PNG');
    expect(fetchMock).toHaveBeenCalledWith('http://vrt/images/a%20b.png', { redirect: 'follow' });
  });

  it('is undefined when the server cannot give it', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('gone', { status: 404 }));
    expect(await new VrtApi('http://vrt', { email: 'e', password: 'p' }, fetchMock).image('x.png')).toBeUndefined();
  });
});
