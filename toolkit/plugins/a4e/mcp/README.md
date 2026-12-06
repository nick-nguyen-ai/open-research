# MCP server

`server.mjs` is the A4E Q&A MCP server: a hand-rolled JSON-RPC 2.0
server over stdio, zero dependencies. It speaks the `initialize` /
`notifications/initialized` / `tools/list` / `tools/call` subset of the
protocol, and imports only from inside the plugin folder (`../lib/bm25.mjs`).

Tools:

- `a4e_search` - lexical (BM25) search over the corpus; returns
  top-k chunks with slug, section, score, and source repo path.
- `a4e_answer` - searches the corpus and returns a citation
  scaffold (top chunks + citation lines) for the calling session to compose
  an answer from. The server never calls an LLM and never invents facts.

Index source: the built `site/public/qa-index.json` when present. When no
index is built the server answers "No search index is built here; run npm run
site:build." and returns no results; it never builds an index itself.

Gating: `platform.config.json`'s `mcp.enabled` is the workflow gate. It
starts `false`; `npx openresearch init` flips it to `true` (preserving every
other key) once the server is confirmed present.

See `site/test/mcp-server.test.js` and `toolkit/installer/test/mcp-install.test.js`
for the protocol tests.
