// The Text tab's editor: CodeMirror 6 with its search panel (find, replace,
// replace all, regex, case, whole word). Loaded on demand so the table view
// doesn't pay for it. Only the visible lines are rendered, so large files stay
// responsive where a textarea would crawl.

import { Compartment, EditorState } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder as placeholderText,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { noFill } from './pickers.js'

// The panel's own labels are lower case; these match the rest of the app.
const phrases = {
  next: 'Next',
  previous: 'Previous',
  all: 'Select all',
  'match case': 'Match case',
  regexp: 'Regex',
  'by word': 'Whole word',
  replace: 'Replace',
  'replace all': 'Replace all',
  close: 'Close',
}

const mono = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"

// Colours come from the app's CSS variables, so a theme switch needs nothing here.
const theme = EditorView.theme({
  '&': { flex: '1', minHeight: '0', height: '100%', background: 'var(--surface)', color: 'var(--ink)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: mono, fontSize: '13px', lineHeight: '1.6' },
  '.cm-content': { padding: '12px 0', caretColor: 'var(--ink)' },
  '.cm-line': { padding: '0 20px 0 12px' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)' },
  '.cm-gutters': { background: 'var(--bg)', color: 'var(--muted)', borderRight: '1px solid var(--line)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 14px', fontSize: '11.5px' },
  '.cm-activeLine': { background: 'color-mix(in srgb, var(--hover) 55%, transparent)' },
  '.cm-activeLineGutter': { background: 'var(--hover)', color: 'var(--ink)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
    { background: 'var(--sel) !important' },
  '.cm-placeholder': { color: 'var(--muted)' },
  '.cm-searchMatch': { background: 'color-mix(in srgb, var(--yellow) 35%, transparent)', outline: 'none' },
  '.cm-searchMatch.cm-searchMatch-selected': { background: 'var(--yellow)', color: '#141414' },
  '.cm-selectionMatch': { background: 'color-mix(in srgb, var(--blue) 18%, transparent)' },

  // Search panel, dressed like the app's toolbars.
  '.cm-panels': { background: 'var(--bg)', color: 'var(--ink)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
  // Left inline: the panel puts a <br> before the replace row.
  '.cm-panel.cm-search': {
    padding: '7px 44px 7px 20px',
    fontFamily: "'Jost', Helvetica, Arial, sans-serif",
    fontSize: '13px',
  },
  '.cm-panel.cm-search input, .cm-panel.cm-search button, .cm-panel.cm-search label': {
    margin: '3px 4px 3px 0',
    verticalAlign: 'middle',
  },
  '.cm-panel.cm-search .cm-textfield': {
    width: '260px',
    maxWidth: '60vw',
    padding: '5px 10px',
    border: '1px solid var(--edge)',
    borderRadius: '0',
    background: 'var(--surface)',
    color: 'var(--ink)',
    fontFamily: mono,
    fontSize: '12.5px',
  },
  '.cm-panel.cm-search .cm-textfield:focus': { outline: '1px solid var(--blue)', outlineOffset: '-1px' },
  '.cm-panel.cm-search .cm-button': {
    padding: '5px 10px',
    border: 'none',
    borderRadius: '0',
    backgroundImage: 'none',
    background: 'transparent',
    color: 'var(--ink)',
    font: 'inherit',
  },
  '.cm-panel.cm-search .cm-button:hover': { background: 'var(--hover)' },
  '.cm-panel.cm-search .cm-button[name=replaceAll]': {
    fontWeight: '600',
    background: 'var(--fill)',
    color: 'var(--fill-ink)',
  },
  '.cm-panel.cm-search .cm-button[name=replaceAll]:hover': { background: 'var(--red)', color: '#fff' },
  '.cm-panel.cm-search label': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    marginLeft: '10px',
    color: 'var(--muted-2)',
    fontSize: '13px',
  },
  '.cm-panel.cm-search input[type=checkbox]': { margin: '0', accentColor: 'var(--blue)' },
  '.cm-panel.cm-search input[name=replace]': { marginLeft: '0' },
  '.cm-panel.cm-search [name=close]': {
    top: '8px',
    right: '14px',
    margin: '0',
    width: '24px',
    height: '24px',
    padding: '0',
    border: 'none',
    background: 'transparent',
    color: 'var(--muted-2)',
    fontSize: '18px',
    lineHeight: '1',
    cursor: 'pointer',
  },
  '.cm-panel.cm-search [name=close]:hover': { background: 'var(--hover)', color: 'var(--ink)' },
})

/** Open the panel with the replace field focused. */
function openReplace(view) {
  openSearchPanel(view)
  view.dom.querySelector('.cm-search input[name=replace]')?.focus()
  return true
}

// CodeMirror normally splits on any line break and joins with \n, which would
// quietly rewrite a Windows file. For a \r\n file, \r\n becomes the only line
// break: rows keep their endings, a bare \n inside a quoted cell stays as it is
// (shown inline as a special character), and pasted text is converted to match.
const separatorOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n')
const lineEndings = (separator) =>
  separator === '\r\n'
    ? [
        EditorState.lineSeparator.of('\r\n'),
        EditorView.clipboardInputFilter.of((text) => text.replace(/\r?\n/g, '\r\n')),
      ]
    : []

// `extensions` adds to the setup, e.g. a language and keys for the SQL editor.
export function createEditor(parent, { doc = '', placeholder = '', label = '', onChange, extensions = [] }) {
  let silent = false
  let separator = separatorOf(doc)
  const endings = new Compartment()
  // sliceDoc joins lines with the state's own line break.
  const text = (state) => state.sliceDoc()

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        search({ top: true }),
        // The find panel's fields are made by CodeMirror; keep password managers out of them too.
        EditorView.updateListener.of((u) => {
          for (const input of u.view.dom.querySelectorAll('.cm-panels .cm-search input:not([data-1p-ignore])')) noFill(input)
        }),
        keymap.of([
          { key: 'Mod-Alt-f', run: openReplace, preventDefault: true },
          ...searchKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        placeholderText(placeholder),
        EditorState.phrases.of(phrases),
        EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !silent) onChange(text(update.state))
        }),
        endings.of(lineEndings(separator)),
        theme,
        extensions,
      ],
    }),
  })

  return {
    /** Replace the whole text from outside (paste, clear, a table edit) without echoing it back. */
    setDoc(next) {
      if (next === text(view.state)) return
      silent = true
      if (separatorOf(next) !== separator) {
        separator = separatorOf(next)
        view.dispatch({ effects: endings.reconfigure(lineEndings(separator)) })
      }
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } })
      silent = false
    },
    openSearch: () => openSearchPanel(view),
    openReplace: () => openReplace(view),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  }
}
