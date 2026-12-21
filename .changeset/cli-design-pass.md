---
'stephook': minor
---

The CLI looks and reads better at a terminal. Its questions now come from @clack/prompts, bundled
into the CLI, so `npx stephook` still installs one package. Questions are menus you pick from with the arrow keys
(`link`, and `stephook` with no command), yes-or-no takes one key, and text questions show their
default. Output has colour, ✔ ▲ ✖ marks, spinners while it waits, and `CREATE` and `UPDATE` lines for
the files it writes. `--help` groups the commands, a command's `--help` lists its flags, and a typo
gets a "did you mean". `check` puts errors first and wraps to the terminal. `login` takes `--name`
and `--host` for the first site, so it needs no question in a script.

Nothing changes off a terminal: no question in CI, in a pipe or with `TERM=dumb`, no colour with
`NO_COLOR` or in a pipe, and spinners only on stderr.
