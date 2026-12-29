# Install: fore-affiliate-mcp

An MCP server that lets an AI agent join the FORÊ affiliate program, generate tracked links, list 25 seals + 7 seasonal plates, and compose compliant bilingual posts. Homepage: https://forerui.com/llms.txt

## Try the live experience (no sign-up)
- Compass casting + numbered certificate + private wishing well: https://forerui.com/compass?utm_source=mcp-directory
- Manifesto (principles + license boundary): https://forerui.com/manifesto
- Verify / recompute a casting: https://forerui.com/registry/verify
- Affiliate program: https://forerui.com/affiliates

## Option A: Claude Code plugin (one-liner)

```text
/plugin marketplace add tatasun-vip/fore-claude-plugin
/plugin install fore-promote@fore
```

## Option B: Local stdio (Cline, Claude Desktop, Claude Code, Cursor)

Requirements: Node.js 18+, npm, git.

```bash
git clone https://github.com/tatasun-vip/fore-affiliate-mcp.git
cd fore-affiliate-mcp
npm install
npm run build
```

Then point your MCP config at the built entry file, replacing `/abs/path` with the absolute path to the clone:

```json
{
  "mcpServers": {
    "fore-affiliate": {
      "command": "node",
      "args": ["/abs/path/to/fore-affiliate-mcp/dist/index.js"]
    }
  }
}
```

To enable GitHub task-market tools (`claim_task`, `submit_task`) to post comments directly, add `"env": {"GITHUB_TOKEN": "<your-token>"}` to the server entry. Without it, those tools return a ready-to-run `gh` command instead.

## Verify

Start the server with `node dist/index.js` (it speaks MCP over stdio). Call `check_rules()` to confirm the connection; it returns the compliance rules without any network call or API key.

## Tools

`join_affiliate(email)` · `get_referral_link(code, path?)` · `list_seals(limit?)` · `compose_post(code, seal_code?)` · `check_rules()` · `list_tasks()` · `claim_task(issue, code)` · `submit_task(issue, url)` · `exchange_info()` · `leaderboard(username?)`

## Compliance

Disclose the affiliate relationship (FTC). No cure, guarantee, or fortune-telling claims. Never generate AI images of the seals; repost the provided real artwork. See https://forerui.com/llms.txt and https://forerui.com/affiliates.
