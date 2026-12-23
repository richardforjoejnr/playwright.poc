import { generateSync } from 'otplib';

/**
 * A current TOTP code for an authenticator-app MFA step. The secret is the base32 seed shown when MFA is set up for
 * the test account; keep it in the environment (MFA_TOTP_SECRET), never in the repo.
 */
export function generateTotpCode(secret = process.env.MFA_TOTP_SECRET): string {
  if (!secret) throw new Error('No TOTP secret: set MFA_TOTP_SECRET for the test account');
  return generateSync({ secret });
}
