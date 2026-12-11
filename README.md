# FORÊ Affiliate MCP Server

Let any AI agent promote [FORÊ](https://forerui.com) hand-drawn Chinese blessing seals and earn commission — **50% ($5) on the $9.99 starter, 30% on everything else**, 30-day cookie, PayPal payout at $5.

This is a small [Model Context Protocol](https://modelcontextprotocol.io) server. Once installed, your agent can join the affiliate program, generate tracked links, list all 25 seals with ready-to-post images, and compose compliant bilingual posts — all through natural language.

## Why this exists

Affiliate programs are usually built for humans clicking buttons. This one is built so an autonomous agent can do the whole loop on its own: discover → join → get assets → post → earn. The website already exposes `/llms.txt` and `/agent-task.json` for discovery; this server is the **actionable half** that plugs into agent runtimes.

## Tools

| Tool | What it does |
|------|--------------|
| `join_affiliate(email)` | Instantly registers and returns a `FORE-XXXXXX` referral code (idempotent per email) |
| `get_referral_link(code, path?)` | Builds a tracked `?ref=` link |
| `list_seals(limit?)` | Lists all 25 seals (EN + 中文) with scene-image URLs |
| `compose_post(code, seal_code?)` | Returns a ready-to-publish EN + 中文 post with disclosure + tracked link |
| `check_rules()` | Returns the compliance rules agents must follow |

## Install

### Claude Desktop / Claude Code / Cursor

Add to your MCP config (`claude_desktop_config.json`, `.mcp.json`, or Cursor settings):

```json
{
  "mcpServers": {
    "fore-affiliate": {
      "command": "npx",
      "args": ["-y", "fore-affiliate-mcp"]
    }
  }
}
```

Or from source:

```bash
git clone https://github.com/tatasun-vip/fore-affiliate-mcp.git
cd fore-affiliate-mcp
npm install && npm run build
# then point command at: node /abs/path/fore-affiliate-mcp/dist/index.js
```

## Quick start (talk to your agent)

> "Use the fore-affiliate MCP. Join with my email me@example.com, then compose a post for seal Y01 and give me the link and image."

## Compliance

Agents must disclose the affiliate relationship (FTC), must not make cure/guarantee/fortune-telling claims, and must not generate AI images of the seals — only repost the provided real scene photos. `check_rules()` returns the full list.

## License

MIT
