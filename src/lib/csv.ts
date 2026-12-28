/**
 * CSV for the back-office exports.
 *
 * Two local choices:
 *  - Semicolon-separated, with a UTF-8 byte-order mark. Excel in a French
 *    locale treats a comma as the decimal mark and splits on semicolons, and
 *    without the BOM it reads "Bouaké" as "BouakÃ©". The people opening these
 *    files are operators' accountants in Abidjan and Dakar.
 *  - Text cells that begin with = + - @ are prefixed with an apostrophe, so a
 *    traveller named "=HYPERLINK(...)" cannot run a formula on the machine of
 *    whoever opens the export. Numbers are left alone: -360 is a debit, not
 *    an attack.
 */

export const CSV_SEPARATOR = ';';
const BOM = '﻿';

function cell(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? '1' : '0';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+([.,]\d+)?$/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * `columns` picks and orders the fields; `headers` relabels them (for the
 * reader's language). Missing fields become empty cells.
 */
export function toCsv(
  columns: string[],
  rows: Record<string, unknown>[],
  headers: Record<string, string> = {},
): string {
  const lines = [columns.map((c) => cell(headers[c] ?? c)).join(CSV_SEPARATOR)];
  for (const row of rows) lines.push(columns.map((c) => cell(row[c])).join(CSV_SEPARATOR));
  return BOM + lines.join('\r\n') + '\r\n';
}
