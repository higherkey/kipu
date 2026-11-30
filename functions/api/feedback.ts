import {
  ensureSchema, insertFeedback, isRateLimited, listFeedback, MAX_BODY_BYTES, parseSubmission, safeEqual,
} from '../../server/feedback';
import type { FeedbackDatabase } from '../../server/feedback';

// POST /api/feedback stores a note from the feedback button in a game.
// GET /api/feedback lists notes, only with "Authorization: Bearer <FEEDBACK_READ_TOKEN>".
// FEEDBACK_DB is a D1 binding and FEEDBACK_READ_TOKEN a secret, both set on
// the Pages project in Cloudflare (see docs/feedback.md).
export type FeedbackEnv = {
  FEEDBACK_DB?: FeedbackDatabase;
  FEEDBACK_READ_TOKEN?: string;
};

type Context = { request: Request; env: FeedbackEnv };

const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function problem(status: number, title: string, extra: Record<string, string> = {}): Response {
  return Response.json({ type: 'about:blank', title, status }, {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/problem+json', ...extra },
  });
}

export async function onRequest({ request, env }: Context): Promise<Response> {
  if (request.method === 'POST') return handlePost(request, env);
  if (request.method === 'GET') return handleGet(request, env);
  return problem(405, 'Method Not Allowed', { Allow: 'GET, POST' });
}

async function handlePost(request: Request, env: FeedbackEnv): Promise<Response> {
  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    return problem(415, 'Send feedback as application/json');
  }
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > MAX_BODY_BYTES) return problem(413, 'Feedback is too long');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return problem(413, 'Feedback is too long');

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return problem(400, 'Feedback is not valid JSON');
  }

  const parsed = parseSubmission(body);
  if (parsed.ok === 'spam') return new Response(null, { status: 204, headers: BASE_HEADERS });
  if (!parsed.ok) return problem(400, parsed.error);

  const db = env.FEEDBACK_DB;
  if (!db) return problem(503, 'Feedback storage is not set up yet');

  try {
    await ensureSchema(db);
    const now = Date.now();
    if (await isRateLimited(db, now)) return problem(429, 'Too much feedback right now. Try again in a minute.', { 'Retry-After': '60' });
    await insertFeedback(db, parsed.submission, now);
  } catch {
    return problem(503, 'Feedback could not be saved');
  }
  return new Response(null, { status: 204, headers: BASE_HEADERS });
}

async function handleGet(request: Request, env: FeedbackEnv): Promise<Response> {
  const token = env.FEEDBACK_READ_TOKEN ?? '';
  // With no secret set there is no reader at all, rather than an open one.
  if (token.length < 16) return problem(404, 'Not Found');
  const header = request.headers.get('Authorization') ?? '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!safeEqual(supplied, token)) return problem(401, 'Unauthorized', { 'WWW-Authenticate': 'Bearer' });

  const db = env.FEEDBACK_DB;
  if (!db) return problem(503, 'Feedback storage is not set up yet');

  const params = new URL(request.url).searchParams;
  const gameId = params.get('game')?.trim() || undefined;
  try {
    await ensureSchema(db);
    const feedback = await listFeedback(db, { limit: Number(params.get('limit') ?? 100), gameId });
    return Response.json({ feedback }, { headers: BASE_HEADERS });
  } catch {
    return problem(503, 'Feedback could not be read');
  }
}
