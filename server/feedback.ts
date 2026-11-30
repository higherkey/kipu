// Validation and storage for player feedback, shared by the Pages Function in
// functions/api/feedback.ts. Kipu is a kids' site, so nothing that identifies
// a person is stored: no IP address, no user agent, no recordings. Email
// addresses and phone numbers that slip into a note are blanked out.

export const MAX_MESSAGE_LENGTH = 500;
export const MAX_BODY_BYTES = 4096;
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX = 30;

export type FeedbackRating = 1 | 2 | 3;

export type FeedbackSubmission = {
  gameId: string;
  gameName: string;
  page: string;
  rating: FeedbackRating | null;
  message: string;
};

export type FeedbackRow = {
  id: number;
  created_at: number;
  game_id: string;
  game_name: string;
  page: string;
  rating: number | null;
  message: string;
};

// The few D1 calls this module uses, so tests can pass a fake.
export interface FeedbackDatabase {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results: T[] }>;
    };
  };
  exec(query: string): Promise<unknown>;
}

const GAME_ID = /^[A-Za-z0-9_-]{1,40}$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// Seven or more digits, allowing spaces, dots, dashes and brackets between them.
const PHONE = /\+?\d(?:[\s().-]*\d){6,}/g;

function cleanLine(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

export function redactPersonalInfo(text: string): string {
  return text.replace(EMAIL, '[removed]').replace(PHONE, '[removed]');
}

export type ParseResult =
  | { ok: true; submission: FeedbackSubmission }
  | { ok: false; error: string }
  | { ok: 'spam' };

export function parseSubmission(body: unknown): ParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Send feedback as a JSON object.' };
  }
  const input = body as Record<string, unknown>;

  // Honeypot: a field people never see. Bots that fill it get a quiet "thanks".
  if (typeof input.website === 'string' && input.website.trim() !== '') return { ok: 'spam' };

  const gameId = typeof input.gameId === 'string' ? input.gameId.trim() : '';
  if (!GAME_ID.test(gameId)) return { ok: false, error: 'Unknown game.' };
  const gameName = cleanLine(input.gameName, 60) || gameId;
  const page = cleanLine(input.page, 200);

  let rating: FeedbackRating | null = null;
  if (input.rating !== undefined && input.rating !== null) {
    if (input.rating !== 1 && input.rating !== 2 && input.rating !== 3) {
      return { ok: false, error: 'Rating must be 1, 2 or 3.' };
    }
    rating = input.rating;
  }

  if (input.message !== undefined && typeof input.message !== 'string') {
    return { ok: false, error: 'Message must be text.' };
  }
  const raw = typeof input.message === 'string' ? input.message.trim() : '';
  if (raw.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, error: `Feedback must be ${MAX_MESSAGE_LENGTH} characters or fewer.` };
  }
  const message = redactPersonalInfo(raw);
  if (!message && rating === null) return { ok: false, error: 'Add a note or a rating.' };

  return { ok: true, submission: { gameId, gameName, page, rating, message } };
}

const CREATE_TABLE = 'CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL, game_id TEXT NOT NULL, game_name TEXT NOT NULL, page TEXT NOT NULL DEFAULT \'\', rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 3), message TEXT NOT NULL DEFAULT \'\')';
const CREATE_INDEX = 'CREATE INDEX IF NOT EXISTS feedback_created_at ON feedback (created_at)';

const ready = new WeakMap<FeedbackDatabase, Promise<void>>();

// Same schema as migrations/0001_feedback.sql, so a fresh database works
// without running the migration by hand.
export function ensureSchema(db: FeedbackDatabase): Promise<void> {
  let promise = ready.get(db);
  if (!promise) {
    promise = (async () => {
      await db.prepare(CREATE_TABLE).bind().run();
      await db.prepare(CREATE_INDEX).bind().run();
    })();
    promise.catch(() => ready.delete(db));
    ready.set(db, promise);
  }
  return promise;
}

export async function isRateLimited(db: FeedbackDatabase, now: number): Promise<boolean> {
  const row = await db.prepare('SELECT COUNT(*) AS count FROM feedback WHERE created_at > ?')
    .bind(now - RATE_LIMIT_WINDOW_MS)
    .first<{ count: number }>();
  return (row?.count ?? 0) >= RATE_LIMIT_MAX;
}

export async function insertFeedback(db: FeedbackDatabase, submission: FeedbackSubmission, now: number): Promise<void> {
  await db.prepare('INSERT INTO feedback (created_at, game_id, game_name, page, rating, message) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(now, submission.gameId, submission.gameName, submission.page, submission.rating, submission.message)
    .run();
}

export async function listFeedback(db: FeedbackDatabase, options: { limit: number; gameId?: string }): Promise<FeedbackRow[]> {
  const limit = Math.min(Math.max(Math.trunc(options.limit) || 100, 1), 500);
  const statement = options.gameId
    ? db.prepare('SELECT * FROM feedback WHERE game_id = ? ORDER BY created_at DESC, id DESC LIMIT ?').bind(options.gameId, limit)
    : db.prepare('SELECT * FROM feedback ORDER BY created_at DESC, id DESC LIMIT ?').bind(limit);
  const { results } = await statement.all<FeedbackRow>();
  return results;
}

// Compares two strings in time that doesn't depend on where they differ.
export function safeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let difference = left.length ^ right.length;
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}
