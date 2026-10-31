// Copy as Markdown, for the table's current view and for SQL results: a
// GitHub-style table. Cells are their text, so typed values stay formatted and
// Markdown columns keep their source; pipes are escaped and line breaks become
// <br>, so every row stays on one line.

const cell = (v) =>
  String(v ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r\n|\r|\n/g, '<br>')

/**
 * header: the column names; rows: arrays of cells; right[i]: whether column i
 * holds numbers, which are right-aligned.
 */
export function markdownTable(header, rows, right = []) {
  const line = (cells) => `| ${cells.join(' | ')} |`
  return [
    line(header.map((h) => cell(h) || ' ')),
    line(header.map((_, i) => (right[i] ? '---:' : '---'))),
    ...rows.map((r) => line(header.map((_, i) => cell(r[i])))),
  ].join('\n') + '\n'
}
