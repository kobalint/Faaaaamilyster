import { describe, expect, it } from 'vitest';
import { generateCodeChallenge, generateRandomString } from './pkce';

describe('PKCE helpers', () => {
  it('generates a random verifier of requested length with valid unreserved characters', () => {
    const verifier = generateRandomString(64);
    expect(verifier).toHaveLength(64);
    expect(/^[A-Za-z0-9\-._~]+$/.test(verifier)).toBe(true);
  });

  it('computes the exact RFC 7636 S256 code challenge', async () => {
    // RFC 7636 Appendix B test vector
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const challenge = await generateCodeChallenge(verifier);
    expect(challenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
});
