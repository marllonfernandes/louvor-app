import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { renderAuthorizePage } from '../authorizePage.js';
import {
  consumeAuthorizationCode,
  createAuthorizationCode,
  issueOAuthTokens,
  isValidRedirectUri,
  verifyOAuthAccessToken,
  verifyOAuthRefreshToken,
  verifyPkceS256,
} from '../tokens.js';

test('OAuth 2.1: PKCE S256 e uso único de authorization code', () => {
  process.env.OAUTH_JWT_SECRET = 'test-jwt-secret-123';
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');

  assert.equal(verifyPkceS256(verifier, challenge), true);
  assert.equal(verifyPkceS256('wrong-verifier', challenge), false);

  const code = createAuthorizationCode({
    sub: 'uid_123',
    email: 'lider@igreja.com',
    name: 'Líder',
    systemRole: 'Admin',
    clientId: 'louvor-gemini-mcp',
    redirectUri: 'https://gemini.google.com/oauth/callback',
    codeChallenge: challenge,
    codeChallengeMethod: 'S256',
    scope: 'louvor:read louvor:write',
  });

  const firstConsume = consumeAuthorizationCode(code);
  assert.ok(firstConsume);
  assert.equal(firstConsume.sub, 'uid_123');
  assert.equal(firstConsume.systemRole, 'Admin');

  // Replay do mesmo code deve falhar
  assert.equal(consumeAuthorizationCode(code), null);
});

test('OAuth 2.1: emissão e validação de access_token e refresh_token JWT', () => {
  process.env.OAUTH_JWT_SECRET = 'test-jwt-secret-123';
  const tokens = issueOAuthTokens({
    sub: 'uid_abc',
    email: 'vocal@igreja.com',
    name: 'Ana',
    systemRole: 'Editor',
    clientId: 'louvor-gemini-mcp',
    scope: 'louvor:read louvor:write',
  });

  const access = verifyOAuthAccessToken(tokens.access_token);
  assert.ok(access);
  assert.equal(access.sub, 'uid_abc');
  assert.equal(access.systemRole, 'Editor');
  assert.equal(verifyOAuthAccessToken(tokens.refresh_token), null);

  const refresh = verifyOAuthRefreshToken(tokens.refresh_token);
  assert.ok(refresh);
  assert.equal(refresh.sub, 'uid_abc');
  assert.equal(verifyOAuthRefreshToken(tokens.access_token), null);
});

test('OAuth 2.1: validação de redirect_uri', () => {
  assert.equal(isValidRedirectUri('https://gemini.google.com/oauth/callback', []), true);
  assert.equal(isValidRedirectUri('http://localhost:3000/cb', []), true);
  assert.equal(isValidRedirectUri('http://evil.com/cb', []), false);
  assert.equal(
    isValidRedirectUri('https://evil.com/cb', ['https://gemini.google.com/oauth/callback']),
    false
  );
  assert.equal(
    isValidRedirectUri(
      'https://gemini.google.com/oauth/callback',
      ['https://gemini.google.com/oauth/callback']
    ),
    true
  );
  // Prevenção contra bypass por prefixo
  assert.equal(
    isValidRedirectUri(
      'https://gemini.google.com/oauth/callback.evil.com',
      ['https://gemini.google.com/oauth/callback']
    ),
    false
  );
  assert.equal(
    isValidRedirectUri(
      'https://gemini.google.com/oauth/callback/extra',
      ['https://gemini.google.com/oauth/callback']
    ),
    false
  );
});

test('OAuth 2.1: renderAuthorizePage escapa </script> contra Reflected XSS', () => {
  const html = renderAuthorizePage({
    firebaseApiKey: 'AIzaTestKey',
    firebaseProjectId: 'proj',
    clientId: 'client-1',
    redirectUri: 'https://gemini.google.com/oauth/callback',
    state: '</script><script>alert(1)</script>',
    codeChallenge: 'abc',
    codeChallengeMethod: 'S256',
    scope: 'louvor:read</script>',
  });
  assert.equal(html.includes('</script><script>'), false);
  assert.equal(html.includes('\\u003c/script\\u003e'), true);
});
