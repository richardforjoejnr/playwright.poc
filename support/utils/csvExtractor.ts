import fs from 'node:fs';
import type { Download, Locator, Page } from '@playwright/test';
import Papa from 'papaparse';

export interface ParsedCsv {
  header: string[];
  rows: Record<string, string>[];
}

/** Parses CSV text with a header row, ignoring a UTF-8 byte-order mark and blank lines. */
export function parseCsv(text: string): ParsedCsv {
  const { data, meta, errors } = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: true,
  });
  const fatal = errors.filter(error => error.type !== 'FieldMismatch');
  if (fatal.length) throw new Error(`Invalid CSV: ${fatal.map(e => e.message).join('; ')}`);
  return { header: meta.fields ?? [], rows: data };
}

export interface CsvDownload extends ParsedCsv {
  fileName: string;
}

/** Clicks `trigger`, waits for the download it starts and parses it. */
export async function downloadCsv(page: Page, trigger: Locator): Promise<CsvDownload> {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
  return { fileName: download.suggestedFilename(), ...parseCsv(await readDownload(download)) };
}

async function readDownload(download: Download): Promise<string> {
  return fs.promises.readFile(await download.path(), 'utf8');
}
