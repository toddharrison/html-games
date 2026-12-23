/** Prints a markdown table: the header, the separator row, a row each, then a blank line. Cells are printed as they are. */
export function printTable(head, rows) {
  console.log(`| ${head.join(' | ')} |`);
  console.log(`|${head.map(() => '---').join('|')}|`);
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
  console.log('');
}

/**
 * Prints a plain-text table: the header and a line a row, each indented two spaces, every column padded to its widest
 * cell (the last too) with two spaces between. No blank line after.
 */
export function printColumns(head, rows) {
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  console.log('  ' + head.map((h, i) => h.padEnd(width[i])).join('  '));
  for (const r of rows) console.log('  ' + r.map((v, i) => String(v).padEnd(width[i])).join('  '));
}
