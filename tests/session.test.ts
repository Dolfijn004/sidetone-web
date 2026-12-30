import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  clearCookieHeader,
  createSessionToken,
  getSession,
  parseCookies,
  resolveSessionSecret,
  sessionCookieHeader,
  verifySessionToken,
  type SessionUser,
} from '../src/lib/session.ts';

const SECRET = 'test-secret-one';
const USER: SessionUser = { uid: '1234567', login: 'jason', avatar: 'https://avatars.example/jason.png' };
const NOW = Date.parse('2026-12-30T12:00:00.000Z');

test('a session token round-trips and keeps the user fields', () => {
  const token = createSessionToken(USER, SECRET, NOW);
  const payload = verifySessionToken(token, SECRET, NOW + 1000);
  assert.ok(payload);
  assert.equal(payload.uid, USER.uid);
  assert.equal(payload.login, USER.login);
  assert.equal(payload.avatar, USER.avatar);
  assert.equal(payload.v, 1);
  assert.equal(payload.iat, Math.floor(NOW / 1000));
  assert.equal(payload.exp, Math.floor(NOW / 1000) + SESSION_TTL_SECONDS);
  assert.equal(SESSION_TTL_SECONDS, 30 * 24 * 60 * 60);
});

test('a tampered payload, a wrong secret, a bad shape and an expired token are refused', () => {
  const token = createSessionToken(USER, SECRET, NOW);
  const [body, sig] = token.split('.');
  const forged = Buffer.from(
    JSON.stringify({ v: 1, uid: '999', login: 'evil', avatar: '', iat: 1, exp: 9999999999 }),
    'utf8',
  ).toString('base64url');
  assert.equal(verifySessionToken(`${forged}.${sig}`, SECRET, NOW), null);
  assert.equal(verifySessionToken(token, 'other-secret', NOW), null);
  assert.equal(verifySessionToken(body, SECRET, NOW), null);
  assert.equal(verifySessionToken(`${body}.${sig}.extra`, SECRET, NOW), null);
  assert.equal(verifySessionToken(`.${sig}`, SECRET, NOW), null);
  assert.equal(verifySessionToken('not-a-token', SECRET, NOW), null);
  assert.equal(verifySessionToken('', SECRET, NOW), null);
  assert.equal(verifySessionToken(token, '', NOW), null);
  assert.equal(verifySessionToken(null, SECRET, NOW), null);
  // Valid until the last second, refused after 30 days.
  assert.ok(verifySessionToken(token, SECRET, NOW + SESSION_TTL_SECONDS * 1000 - 1000));
  assert.equal(verifySessionToken(token, SECRET, NOW + SESSION_TTL_SECONDS * 1000), null);

  // A signed payload with a non-numeric GitHub id is still refused.
  const badBody = Buffer.from(
    JSON.stringify({ v: 1, uid: 'abc', login: 'jason', avatar: '', iat: 1, exp: 9999999999 }),
    'utf8',
  ).toString('base64url');
  const badSig = createHmac('sha256', SECRET).update(badBody, 'utf8').digest('base64url');
  assert.equal(verifySessionToken(`${badBody}.${badSig}`, SECRET, NOW), null);
});

test('the session cookie is HttpOnly, Secure, SameSite=Lax and lives 30 days', () => {
  const header = sessionCookieHeader(USER, SECRET, NOW);
  assert.ok(header.startsWith(`${SESSION_COOKIE}=`));
  assert.match(header, /; Path=\//);
  assert.match(header, /; HttpOnly/);
  assert.match(header, /; Secure/);
  assert.match(header, /; SameSite=Lax/);
  assert.match(header, /; Max-Age=2592000$/);
  const clear = clearCookieHeader(SESSION_COOKIE, '/');
  assert.match(clear, /^st_session=;/);
  assert.match(clear, /Max-Age=0$/);
  assert.match(clear, /Path=\//);
  assert.match(clear, /; Secure/);
});

test('the Secure flag is left off when the base URL is http', () => {
  const header = sessionCookieHeader(USER, SECRET, NOW, false);
  assert.match(header, /; HttpOnly/);
  assert.match(header, /; SameSite=Lax/);
  assert.match(header, /; Max-Age=2592000$/);
  assert.doesNotMatch(header, /Secure/);
  const clear = clearCookieHeader(SESSION_COOKIE, '/', false);
  assert.match(clear, /Max-Age=0$/);
  assert.doesNotMatch(clear, /Secure/);
});

test('getSession reads the cookie, checks the secret and the expiry', () => {
  const token = createSessionToken(USER, SECRET, NOW);
  const request = new Request('http://localhost/api/auth/me', {
    headers: { cookie: `other=1; ${SESSION_COOKIE}=${token}; another=2` },
  });
  const session = getSession(request, { sessionSecret: SECRET, now: () => new Date(NOW + 1000) });
  assert.equal(session?.uid, '1234567');
  assert.equal(getSession(request, { sessionSecret: 'wrong', now: () => new Date(NOW) }), null);
  assert.equal(getSession(request, { sessionSecret: null, now: () => new Date(NOW) }), null);
  assert.equal(getSession(request, { sessionSecret: SECRET, now: () => new Date(NOW + SESSION_TTL_SECONDS * 1000) }), null);
  assert.equal(
    getSession(new Request('http://localhost/', { headers: { cookie: `${SESSION_COOKIE}=${token}x` } }), {
      sessionSecret: SECRET,
      now: () => new Date(NOW),
    }),
    null,
  );
  assert.equal(getSession(new Request('http://localhost/'), { sessionSecret: SECRET, now: () => new Date(NOW) }), null);
});

test('parseCookies keeps each name once and trims quoted values', () => {
  const cookies = parseCookies('a=1; b="two"; empty=; weird; c=with=equals');
  assert.equal(cookies.get('a'), '1');
  assert.equal(cookies.get('b'), 'two');
  assert.equal(cookies.get('empty'), '');
  assert.equal(cookies.get('c'), 'with=equals');
  assert.equal(cookies.has('weird'), false);
  assert.equal(parseCookies(null).size, 0);
});

test('resolveSessionSecret reads the override and rejects a blank value', () => {
  assert.equal(resolveSessionSecret({ sessionSecret: 'abc' }), 'abc');
  assert.equal(resolveSessionSecret({ sessionSecret: '' }), null);
  assert.equal(resolveSessionSecret({ sessionSecret: null }), null);
});
