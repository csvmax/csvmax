# csvmax

Open a folder on your computer in [csvmax](https://csvmax.com), a quick CSV
editor in the browser. Files open from the folder and save back to it as you
edit.

```sh
npx csvmax              # the current folder
npx csvmax ~/data       # another one
```

This starts a small file server for the folder on `127.0.0.1` and opens
csvmax in your browser, already connected to it. Open CSV and CSVY files and
bases from **Open file…**, edit them as a table, gallery or text, and every
change is written to the file on disk. Press Ctrl+C to stop.

Nothing is uploaded anywhere: the page talks only to the server on your own
computer. No account is needed.

## Options

```
npx csvmax [folder] [options]

  --port <n>     port on 127.0.0.1 (default 4747, or the next free one)
  --app <url>    the csvmax to open (default https://csvmax.com/app/)
  --no-open      print the link instead of opening the browser
  -h, --help     show the options
```

`--app` opens another csvmax instead of csvmax.com, such as a self-hosted
copy: `npx csvmax ~/data --app https://csv.example.com/app/`. Give the URL of
its app page, and use a build recent enough to have local mode.

## What csvmax sees

Every file under the folder, except:

- hidden files and folders (names starting with a dot),
- `node_modules`,
- whatever the folder's `.gitignore` files ignore (at any depth, as git reads
  them),
- symlinks that lead outside the folder.

These are never listed, read or written. Files are written to a temporary
file next to them first and then moved into place, so nothing ever reads half
a file. A change made to a file by another program shows up in csvmax.

**Upload…** in a Server path column copies files from your computer into the
folder (pick or make a subfolder, then drop or choose the files).

## Browsers

csvmax.com is an https page, and the folder is served over
`http://127.0.0.1`.

- **Chrome and Firefox** ask once whether csvmax.com may reach apps on your
  device: allow it.
- **Safari** blocks this, so local mode doesn't work in Safari.

## Security

- The server listens on `127.0.0.1` only, so other computers can't reach it.
- Each run makes a new random token, and every request must carry it. The
  link passes the token to the page in its `#` part, which the browser never
  sends to csvmax.com, and the page removes it from the address bar.
- Only csvmax's own sites (and `--app`'s) are allowed to call it from a
  browser, and only requests addressed to `127.0.0.1` or `localhost` are
  answered.

The link works only while `npx csvmax` runs. Stop it and the page says so
within a few seconds ("npx csvmax stopped"): edits aren't saved from then on,
so download anything unsaved, then run it again for a new tab.

## Requirements

Node.js 18.17 or later.

## License

MIT. Source: [github.com/csvmax/csvmax](https://github.com/csvmax/csvmax).
