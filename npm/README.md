# CSVmax

Open a folder on your computer in [CSVmax](https://csvmax.com), a quick CSV
editor in the browser. Files open from the folder and save back to it as you
edit.

```sh
npx csvmax              # the current folder
npx csvmax ~/data       # another one
```

This serves the folder and CSVmax together at `http://127.0.0.1:<port>/app/`
and opens it in your browser, already connected to the folder. Open bases from **Open file…**
and CSV and CSVY files (or any other file) from **Server files**, edit them as a table, gallery or text, and every
change is written to the file on disk. Press Ctrl+C to stop, or **Stop the local
server** in the folder's panel (the connection button).

Nothing is uploaded anywhere: the page talks only to the server on your own
computer. No account is needed. Works in every browser, Safari included.

Each folder gets its own port, the same every time (from its path), so its
address and settings stay put. Open more tabs or bookmark it
while `npx csvmax` runs; run it in other folders to have several open at once.

## Options

```
npx csvmax [folder] [options]

  --port <n>     port on 127.0.0.1 (default: one from the folder's path,
                 4700 to 4999, or the next free one)
  --app <url>    the CSVmax to serve (default https://csvmax.com/app/)
  --direct       open --app's site itself instead of serving it from
                 127.0.0.1 (asks permission in Chrome and Firefox; not Safari)
  --no-open      print the link instead of opening the browser
  -h, --help     show the options
```

CSVmax itself is fetched from csvmax.com as the browser asks for it, so it is
always the current version (and needs the internet). `--app` serves another
CSVmax instead, such as a self-hosted copy:
`npx csvmax ~/data --app https://csv.example.com/app/`. Give the URL of its app
page, and use a build recent enough to have local mode.

## What CSVmax sees

Every file under the folder, except:

- hidden files and folders (names starting with a dot),
- `node_modules`,
- whatever the folder's `.gitignore` files ignore (at any depth, as git reads
  them),
- symlinks that lead outside the folder.

These are never listed, read or written. Files are written to a temporary
file next to them first and then moved into place, so nothing ever reads half
a file. A change made to a file by another program shows up in CSVmax.

**Upload…** in a Server path column copies files from your computer into the
folder (pick or make a subfolder, then drop or choose the files).

## Security

- The server listens on `127.0.0.1` only, so other computers can't reach it.
- Each run makes a new random token, and every request to the folder must
  carry it. Only a page at the folder's own address can ask for it: the
  browser doesn't let other sites read the answer.
- Only requests addressed to `127.0.0.1` or `localhost` are answered.

It works only while `npx csvmax` runs. Stop it and the page says so within a
few seconds ("npx csvmax stopped") and stops editing. Run it again in the
folder and the open tab reconnects by itself, saving any edits that were
waiting.

## Requirements

Node.js 18.17 or later.

## License

MIT. Source: [github.com/csvmax/csvmax](https://github.com/csvmax/csvmax).
