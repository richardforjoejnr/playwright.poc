import path from 'node:path';
import dotenv from 'dotenv';

let loaded = false;

/** Loads `.env` from the repo root once. Real environment variables always win over the file. */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  dotenv.config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });
}
