# stephook-js

The open-source packages for StepHook. Nothing is released yet.

| Package                                   | What it is                                            |
| ----------------------------------------- | ----------------------------------------------------- |
| [`@stephook/protocol`](packages/protocol) | The journey format: types, JSON Schema and validator. |
| [`@stephook/sdk`](packages/sdk)           | The runtime. For now, the statechart interpreter.     |

## Working here

Needs Node 26 (see `.nvmrc`) and pnpm.

```sh
pnpm install
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
pnpm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

[Apache-2.0](LICENSE)
