import { describe, expect, it } from 'vitest';
import { onRequest } from '../functions/api/feedback';
import type { FeedbackEnv } from '../functions/api/feedback';
import { parseSubmission, RATE_LIMIT_MAX, redactPersonalInfo, safeEqual } from '../server/feedback';
import type { FeedbackDatabase, FeedbackRow } from '../server/feedback';

// A tiny stand-in for D1 that understands the handful of queries the function sends.
function fakeDatabase(rows: FeedbackRow[] = []): FeedbackDatabase & { rows: FeedbackRow[] } {
  return {
    rows,
    exec: async () => undefined,
    prepare(query: string) {
      return {
        bind: (...values: unknown[]) => ({
          run: async () => {
            if (query.startsWith('INSERT')) {
              const [created_at, game_id, game_name, page, rating, message] = values as [number, string, string, string, number | null, string];
              rows.push({ id: rows.length + 1, created_at, game_id, game_name, page, rating, message });
            }
            return {};
          },
          first: async <T,>() => ({ count: rows.filter((row) => row.created_at > (values[0] as number)).length } as T),
          all: async <T,>() => {
            const filtered = query.includes('game_id = ?') ? rows.filter((row) => row.game_id === values[0]) : rows;
            const limit = values[values.length - 1] as number;
            return { results: [...filtered].sort((a, b) => b.created_at - a.created_at).slice(0, limit) as T[] };
          },
        }),
      };
    },
  };
}

const TOKEN = 'a-long-reader-key-for-tests';

function post(body: unknown, env: FeedbackEnv): Promise<Response> {
  return onRequest({
    request: new Request('https://kipu.test/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  });
}

function get(env: FeedbackEnv, token?: string, query = ''): Promise<Response> {
  return onRequest({
    request: new Request(`https://kipu.test/api/feedback${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
    env,
  });
}

describe('feedback submissions', () => {
  it('stores a note and rating with no personal details', async () => {
    const db = fakeDatabase();
    const response = await post({
      gameId: 'yarnPop', gameName: 'Yarn Pop', page: '/#/yarnPop', rating: 3,
      message: 'More yarn! Email me at kid@example.com or call 555-123-4567',
    }, { FEEDBACK_DB: db });
    expect(response.status).toBe(204);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ game_id: 'yarnPop', game_name: 'Yarn Pop', rating: 3, page: '/#/yarnPop' });
    expect(db.rows[0].message).toBe('More yarn! Email me at [removed] or call [removed]');
  });

  it('quietly drops honeypot submissions', async () => {
    const db = fakeDatabase();
    const response = await post({ gameId: 'yarnPop', message: 'buy now', website: 'spam.example' }, { FEEDBACK_DB: db });
    expect(response.status).toBe(204);
    expect(db.rows).toHaveLength(0);
  });

  it.each([
    [{ gameId: 'bad id!', message: 'hi' }, 400],
    [{ gameId: 'yarnPop' }, 400],
    [{ gameId: 'yarnPop', rating: 5 }, 400],
    [{ gameId: 'yarnPop', message: 'x'.repeat(501) }, 400],
    ['not json', 400],
  ])('rejects bad input %#', async (body, status) => {
    const db = fakeDatabase();
    expect((await post(body, { FEEDBACK_DB: db })).status).toBe(status);
    expect(db.rows).toHaveLength(0);
  });

  it('rejects oversized bodies and other content types', async () => {
    const db = fakeDatabase();
    expect((await post({ gameId: 'yarnPop', message: 'x', pad: 'y'.repeat(5000) }, { FEEDBACK_DB: db })).status).toBe(413);
    const form = await onRequest({
      request: new Request('https://kipu.test/api/feedback', { method: 'POST', body: 'gameId=yarnPop' }),
      env: { FEEDBACK_DB: db },
    });
    expect(form.status).toBe(415);
  });

  it('says so when storage is not set up', async () => {
    expect((await post({ gameId: 'yarnPop', rating: 2 }, {})).status).toBe(503);
  });

  it('limits how much feedback arrives at once', async () => {
    const now = Date.now();
    const db = fakeDatabase(Array.from({ length: RATE_LIMIT_MAX }, (_, index) => ({
      id: index + 1, created_at: now, game_id: 'yarnPop', game_name: 'Yarn Pop', page: '', rating: 2, message: '',
    })));
    const response = await post({ gameId: 'yarnPop', rating: 2 }, { FEEDBACK_DB: db });
    expect(response.status).toBe(429);
    expect(db.rows).toHaveLength(RATE_LIMIT_MAX);
  });

  it('only accepts GET and POST', async () => {
    const response = await onRequest({
      request: new Request('https://kipu.test/api/feedback', { method: 'DELETE' }),
      env: {},
    });
    expect(response.status).toBe(405);
  });
});

describe('reading feedback', () => {
  const rows = (): FeedbackRow[] => [
    { id: 1, created_at: 1, game_id: 'yarnPop', game_name: 'Yarn Pop', page: '', rating: 3, message: 'fun' },
    { id: 2, created_at: 2, game_id: 'patchPals', game_name: 'Patch Pals', page: '', rating: null, message: 'hard' },
  ];

  it('has no reader until a key is set', async () => {
    expect((await get({ FEEDBACK_DB: fakeDatabase(rows()) }, 'anything-at-all-here')).status).toBe(404);
    expect((await get({ FEEDBACK_DB: fakeDatabase(rows()), FEEDBACK_READ_TOKEN: 'short' }, 'short')).status).toBe(404);
  });

  it('turns away a missing or wrong key', async () => {
    const env = { FEEDBACK_DB: fakeDatabase(rows()), FEEDBACK_READ_TOKEN: TOKEN };
    expect((await get(env)).status).toBe(401);
    expect((await get(env, `${TOKEN}x`)).status).toBe(401);
  });

  it('lists feedback newest first, optionally for one game', async () => {
    const env = { FEEDBACK_DB: fakeDatabase(rows()), FEEDBACK_READ_TOKEN: TOKEN };
    const all = await (await get(env, TOKEN)).json() as { feedback: FeedbackRow[] };
    expect(all.feedback.map((row) => row.id)).toEqual([2, 1]);
    const one = await (await get(env, TOKEN, '?game=yarnPop')).json() as { feedback: FeedbackRow[] };
    expect(one.feedback.map((row) => row.id)).toEqual([1]);
  });
});

describe('feedback helpers', () => {
  it('compares keys exactly', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });

  it('leaves ordinary numbers alone', () => {
    expect(redactPersonalInfo('I got 1200 points in level 3')).toBe('I got 1200 points in level 3');
  });

  it('accepts a rating on its own', () => {
    expect(parseSubmission({ gameId: 'kipu', rating: 1 })).toMatchObject({ ok: true, submission: { message: '', rating: 1, gameName: 'kipu' } });
  });
});
