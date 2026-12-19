# Agent notes

## Testing

Run the smallest set that covers the change, and leave the full suites to CI.

1. Unit tests for what you touched: `bun run test src/features/notes/noteFormat.test.ts`, or every
   test that imports a changed module: `bunx vitest related --run src/features/notes/noteFormat.ts`.
2. `bun run typecheck` and `bun run lint` (both take seconds).
3. End-to-end only when the change affects how the app behaves in a real browser (rendering,
   layout, pointer or keyboard flows, persistence, service worker, CSP). Run the one spec you
   changed or that covers the area: `bunx playwright test e2e/notes.spec.ts`, or a single test
   with `-g "title"`. `bun run e2e:smoke` runs one broad path per area (about 12 tests).
4. The full `bun run e2e` (about 100 tests, several minutes) and `bun run check` are for the end
   of a change that touches several areas, not for each iteration. CI runs both on every PR.

Conventions:

- Write American English ("color", not "colour") in interface text, docs and code.
- Unit tests run in Node. Add `// @vitest-environment happy-dom` as the first line only when the
  file renders components or uses `document`, `window`, `localStorage` and similar.
- Playwright reuses a server already on its port, even one serving another checkout's build. In a
  worktree, set `E2E_PORT` (for example `E2E_PORT=4400`) so you test your own build.
- Prefer waiting on a visible state over fixed sleeps, and fake timers over real ones in unit tests.
