// Copy prompt for AI: text to paste into any AI assistant so it can write a
// formula or an SQL query for the open file. Only built and copied here;
// nothing is sent anywhere.
//
// Both take the columns as [{ name, type, text, formula, result, samples }]: type is
// the column's value type (types.js) or a formula column's format, null for the
// text types; text how a column of text shows ("Chips · multi-select", "URL"), or null;
// formula whether it is a formula column, result then the kind of its results
// (formula.js resultType), when known; samples a few of its cells' text.

import { describe, kindOf } from './types.js'

const SAMPLE_COUNT = 3
const SAMPLE_LENGTH = 40

/** The first few different filled cells of a column, cut short: texts can be any iterable of cell text. */
export function samplesOf(texts) {
  const out = new Set()
  for (const t of texts) {
    const s = String(t ?? '').replace(/\s+/g, ' ').trim()
    if (!s) continue
    out.add(s.length > SAMPLE_LENGTH ? `${s.slice(0, SAMPLE_LENGTH - 1)}…` : s)
    if (out.size >= SAMPLE_COUNT) break
  }
  return [...out]
}

const RESULTS = { number: 'number', date: 'date', boolean: 'TRUE / FALSE', text: 'text' }

/** "Currency · like $1,234.50", "formula column, number results". */
function kind(c) {
  if (!c.formula) return c.type ? describe(c.type) : c.text ?? 'Text'
  if (c.type) return `formula column, ${describe(c.type)}`
  return c.result ? `formula column, ${RESULTS[c.result]} results` : 'formula column'
}

const sampleText = (c) => (c.samples?.length ? `; e.g. ${c.samples.map((s) => JSON.stringify(s)).join(', ')}` : '')

/** A column name as a formula can always refer to it: in braces, with \ and } escaped. */
const braced = (name) => `{${name.replace(/[\\}]/g, '\\$&')}}`

/** How a typed column's values reach a formula. */
const IN_FORMULA = { number: 'a number', date: 'a date', time: 'a fraction of a day', duration: 'seconds', checkbox: 'TRUE or FALSE' }

export function formulaPrompt(columns, samples = true) {
  const list = columns.map((c) => {
    const as = c.formula ? null : IN_FORMULA[kindOf(c.type)]
    return `- ${braced(c.name)}: ${kind(c)}${as ? ` (in formulas: ${as})` : ''}${samples ? sampleText(c) : ''}`
  })
  return `Write a formula for a formula column in CSVmax, a CSV editor. The formula is worked out once per row, from that row's cells, like a spreadsheet formula filled down a column.

How formulas work:
- They are Jexl expressions with Excel-style functions from Formula.js, in any case: IF, AND, OR, ROUND, SUM, CONCAT, LEFT, LEN, UPPER, TEXT, YEAR, MONTH, DATE, TODAY, DATEDIF and the rest of Excel's.
- Refer to a column by its name. A name with spaces or other characters goes in braces: {Unit price}. Inside braces write \\} for } and \\\\ for \\. Braces always work, so the columns below are written that way; bare names work for names of only letters, digits and _.
- Text goes in "double quotes". & joins text: {First name} & " " & {Last name}.
- = and <> compare (== and != work too). Conditions: IF(cond, then, else), AND(), OR(), NOT().
- A blank cell is 0 in arithmetic and "" in text.
- Text, Long text, Markdown, URL, Email and Chips cells are their text as written; a multi-select Chips cell is its values joined by commas ("a, b").
- Checkbox cells are TRUE or FALSE (a blank one is FALSE): IF({Done}, "✓", ""). Rating cells are their number of stars (blank when unrated).
- Number, Currency and Percent cells are numbers, and so is number-like text in a Text column (10% there too). A percent is its digits: 10% is 10, not 0.1, so divide by 100 for a rate: {Price} * {Tax rate} / 100.
- Dates are dates: {Day} + 1 is the next day, {Day} - 7 a week before, {End} - {Start} the number of days between them. YEAR, MONTH, DAY, WEEKDAY and DATEDIF work on them. A time of day is a fraction of a day (18:00 is 0.75); a duration is a number of seconds.
- Other formula columns can be used too, but not one that uses this formula (no cycles).

Columns you can use:
${list.join('\n') || '- (none)'}

Reply with only the formula: no explanation, no code fence, no leading =.

Task: <describe what you want>
`
}

/** How a typed column's values reach a query. */
const IN_SQL = {
  number: 'a number',
  date: "text 'YYYY-MM-DD'",
  datetime: "text 'YYYY-MM-DD HH:mm:ss'",
  time: "text 'HH:mm:ss'",
  duration: 'a number of seconds',
  checkbox: '1 or 0',
}
const sqlKind = (type) => (type ? (type.type === 'datetime' ? IN_SQL.datetime : IN_SQL[kindOf(type)]) : null)

/** A column name as AlaSQL always reads it. */
const bracketed = (name) => (name.includes(']') ? `\`${name}\`` : `[${name}]`)

// Server files listed in the prompt, at most.
const FILE_COUNT = 200

// How queries read columns, for both prompts.
const RULES = `- Write column names in square brackets: [Unit price]. Names are case-sensitive.
- Only SELECT runs (WITH, UNION, subqueries, GROUP BY, ORDER BY, LIMIT are fine); no INSERT, UPDATE, DELETE, CREATE or SELECT … INTO.
- Use SQL and AlaSQL's built-in functions only: no JavaScript (\`\`…\`\`), JSON values (@{…}, @[…]), variables or parameters (@x, ?), the -> operator, NEW, or FROM sources other than the tables above (no CSV(), JSON(), FILE() or other URLs); such queries are refused.
- Typed columns are values: Number, Currency and Percent are numbers, a percent as its digits (12.5% is 12.5, not 0.125). Dates are text 'YYYY-MM-DD' (with ' HH:mm:ss' for date & time), times 'HH:mm:ss', so they compare and sort right against literals like '2024-01-01', and MIN and MAX give the earliest and latest. Durations are numbers of seconds. Ratings are numbers of stars (1 to the column's most). Checkboxes are 1 or 0, a blank checkbox 0: WHERE [Done] = 1, SUM([Done]) counts the checked rows. In other typed columns blank cells are NULL, and in every typed column cells the type can't read are NULL.
- Text columns (and Long text, Markdown, URL, Email and Chips, which are text too): number-like text is a number (and 12.5% is 12.5); a leading zero (007) stays text; a blank cell is ''. A multi-select Chips cell is its values joined by commas ('a, b').
- Formula columns are columns like the rest, as their cells show them (with a format, typed like the columns above); error cells are ''.
- Strings go in 'single quotes'. Dates are text, not date values: use string functions (SUBSTRING([Day], 1, 7) for the month) rather than date arithmetic.`

const columnList = (columns, samples) =>
  columns.map((c) => {
    const as = sqlKind(c.type)
    return `- ${bracketed(c.name)}: ${kind(c)}${as ? ` (in SQL: ${as})` : ''}${samples ? sampleText(c) : ''}`
  })

/** files: the CSV and CSVY files on the connected server, by path, or null when not connected. */
export function sqlPrompt(columns, samples = true, files = null) {
  const list = columnList(columns, samples)
  const tables = files
    ? `- The table is \`data\`: one row per CSV row, in file order.
- Other CSV and CSVY files on the user's server are tables too: write the file's path from the server root in square brackets right after FROM or JOIN, with an alias: SELECT * FROM data d JOIN [sales/2026.csv] s ON d.[id] = s.[id]. Only names ending in .csv or .csvy are files. Their columns are named by their header rows; a CSVY file's typed columns are values as below, and a CSV file's number columns are numbers and its date, date & time and time columns text as below. Formula columns of other files are not available.`
    : '- The table is `data`: one row per CSV row, in file order. There are no other tables.'
  const fileList = files
    ? `\n\nFiles on the server:\n${files.slice(0, FILE_COUNT).map((f) => `- [${f}]`).join('\n') || '- (none)'}${files.length > FILE_COUNT ? `\n- …and ${files.length - FILE_COUNT} more` : ''}`
    : ''
  return `Write an SQL query for CSVmax, a CSV editor that runs it in the browser with AlaSQL (https://alasql.org).

How queries work:
${tables}
${RULES}

Columns of \`data\`:
${list.join('\n') || '- (none)'}${fileList}

Reply with only the query: no explanation, no code fence.

Task: <describe what you want>
`
}

/** A base's SQL report prompt: tables [{ name, columns }] (columns as sqlPrompt takes them), each queried by its name. */
export function baseSqlPrompt(tables, samples = true) {
  const list = tables
    .map((t) => `Table ${bracketed(t.name)}:\n${columnList(t.columns, samples).join('\n') || '- (no columns)'}`)
    .join('\n\n')
  return `Write an SQL query for CSVmax, a CSV editor that runs it in the browser with AlaSQL (https://alasql.org).

How queries work:
- The tables are the base's tables below, each one CSV file, one row per CSV row, in file order. Name a table in square brackets: SELECT * FROM [TV Shows] t JOIN [Movies] m ON t.[Year] = m.[Year]. Table names are case-sensitive. There are no other tables.
${RULES}

${list || '(The base has no tables yet.)'}

Reply with only the query: no explanation, no code fence.

Task: <describe what you want>
`
}

/**
 * A base's Copy prompt for AI for an app: the guide (public/apps-guide.md, as csvmax.com serves it) and the base's
 * tables after it, [{ name, columns }] as baseSqlPrompt takes them; views, the tables the app is a view of (by name),
 * says where it shows: [] for the header; onDemand, an app only Button fields open.
 */
/** Where an app shows, for its prompt: views are the tables it is a view of; onDemand, opened by Button fields only. */
const placement = (views, onDemand) =>
  onDemand
    ? 'It is an on-demand app (`onDemand: true` in the base file): it shows nowhere on its own; a table\'s Button field opens it for one row, in a popup or a desktop window, and CSVmax tells it which as `csvmax.context` (`table`, `param` and `row`), so start from `csvmax.context.row` and read more with `csvmax.rows()` if it needs to.'
    : views.length
    ? `It is a view of the table${views.length > 1 ? 's' : ''} ${views.map((v) => JSON.stringify(v)).join(', ')} (\`viewOf\` in the base file): CSVmax shows it in ${views.length > 1 ? 'each of their view switchers' : 'its view switcher'} and tells it which table it shows as \`csvmax.context.table\`, so read that table with \`csvmax.rows()\` (no name) and redraw on \`change\` events for it.`
    : 'It is a base-level app (no `viewOf`): a button in the base\'s header, not tied to one table.'
export function appPrompt(guide, baseName, tables, samples = true, views = [], onDemand = false) {
  const list = tables
    .map((t) => `Table ${JSON.stringify(t.name)}:\n${columnList(t.columns, samples).join('\n') || '- (no columns)'}`)
    .join('\n\n')
  return `${guide.trim()}

---

Write a CSVmax app for the base ${JSON.stringify(baseName)}. ${placement(views, onDemand)} Its tables, with each column's CSVmax type (in brackets: how SQL and \`csvmax.rows\`' values read it):

${list || '(The base has no tables yet.)'}

Reply with only the complete HTML file: no explanation, no code fence.

Task: <describe what you want>
`
}
