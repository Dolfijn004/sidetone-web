import { SESSION_COOKIE, createSessionToken, type SessionUser } from '../../src/lib/session.ts';

export const TEST_SESSION_SECRET = 'test-session-secret';

/** `Cookie` header value with a signed session for a test user. */
export function sessionCookieHeader(
  user: SessionUser,
  nowMs: number,
  secret: string = TEST_SESSION_SECRET,
): string {
  return `${SESSION_COOKIE}=${createSessionToken(user, secret, nowMs)}`;
}
