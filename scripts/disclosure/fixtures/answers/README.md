# Answer email fixtures

Each `.eml` here is parsed exactly as the answer bot will parse it (`answer-fixtures.test.ts`), against the MP and figures in `spec.json`, and must give the result in its `.expected.json`.

The four files here now are made up, in the shapes Outlook desktop, Outlook web, Gmail and iPhone Mail produce. Before the pilot, add real ones (ADR-020, v2 build plan Phase 0):

1. Print a block for the spec's figures: render `spec.json` with `renderBlock`, or use `pnpm disclosure block <round> <slug>` on a local round with the same figures.
2. Email it to yourself, reply from the client you want to test (top-posted, inline, with a signature, HTML-only), and save the reply as `.eml` (Outlook: File, Save As; Gmail: Show original, Download).
3. Write `<name>.expected.json`: `{ "ok": true, "action": "explain", "answer": { ... } }`, or `{ "ok": false, "problems": ["part of the expected message"] }`.
4. Remove any real names or addresses that aren't yours before committing.
