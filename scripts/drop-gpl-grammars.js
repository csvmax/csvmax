// Shiki's grammars under the GPL or LGPL (tm-grammars' NOTICE: licenses/tm-grammars-NOTICE.txt), left out of the
// app's and the public pages' builds so that they ship no copyleft code. This takes their entries out of Shiki's list
// of languages before Rollup follows its imports, so the grammars aren't bundled and `bundledLanguages` doesn't name
// them: a code block in one of them shows as plain text, as one in a language Shiki doesn't know does. Builds only:
// the dev server pre-bundles Shiki without plugins, so it still colors them.
const GPL = ['ada', 'ahk2', 'gnuplot', 'nginx', 'org', 'racket']

export function dropGplGrammars() {
  return {
    name: 'drop-gpl-grammars',
    apply: 'build',
    transform(code, id) {
      if (!/\/shiki\/dist\/langs-bundle-full-[^/]+\.mjs$/.test(id)) return
      for (const lang of GPL) {
        // An entry is { "id": …, "name": …, "aliases"?: […], "import": () => import(…) }, with no braces inside.
        const entry = new RegExp(`\\{\\s*"id": "${lang}",[^{}]*\\},?`)
        if (!entry.test(code)) throw new Error(`Shiki's ${lang} grammar wasn't found in ${id}: update scripts/drop-gpl-grammars.js for this Shiki`)
        code = code.replace(entry, '')
      }
      return { code, map: null }
    },
  }
}
