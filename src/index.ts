#!/usr/bin/env node
/**
 * FORÊ Affiliate MCP Server
 *
 * Lets any MCP-capable AI agent (Claude Desktop, Cursor, Claude Code, etc.)
 * promote FORÊ hand-drawn Chinese blessing seals and earn 30-50% commission.
 *
 * The server is a thin, stateless bridge to forerui.com's public affiliate API.
 * No credentials needed to join; the agent gets its own referral code at runtime.
 *
 * Compliance: agents MUST disclose affiliation and MUST NOT make cure/guarantee
 * claims or generate AI images of the seals. See the `compliance` tool.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'

const API_BASE = 'https://forerui.com'

// ---------------------------------------------------------------------------
// Tool input schemas
// ---------------------------------------------------------------------------
const JoinSchema = z.object({
  email: z.string().email().describe('Contact email for the affiliate account'),
})
const LinkSchema = z.object({
  code: z.string().min(1).describe('Referral code, e.g. FORE-XXXXXX'),
  path: z.string().optional().describe('Optional page path, default /collections/blind-box'),
})
const SealsSchema = z.object({
  limit: z.number().int().min(1).max(25).optional().describe('How many seals to return (1-25)'),
})
const CommissionSchema = z.object({
  code: z.string().min(1).describe('Referral code to check earnings for'),
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function postJson(path: string, body: unknown): Promise<any> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let data: any = {}
  try { data = JSON.parse(text) } catch { data = { raw: text } }
  return { status: res.status, data }
}

// 25 seals — bilingual names, used to build ready-to-post copy + image URLs
const SEALS = [
  ['Y01', 'All That You Wish Comes True', '心想事成'],
  ['Y02', 'Peace and Joy', '平安喜乐'],
  ['Y03', 'Good Fortune', '吉祥如意'],
  ['Y04', 'Smooth Sailing', '一帆风顺'],
  ['Y05', 'Boundless Longevity', '福寿绵长'],
  ['Y06', 'Reunion and Wholeness', '团圆美满'],
  ['Y07', 'Rising Steadily', '蒸蒸日上'],
  ['Y08', 'Five Blessings Arrive', '五福临门'],
  ['Y09', 'Wealth and Honor', '富贵荣华'],
  ['Y10', 'Clear Heart', '清明'],
  ['Y11', 'Evergreen', '长青'],
  ['Y12', 'New Beginnings', '初见'],
  ['Y13', 'Deep Affection', '长情'],
  ['Y14', 'Blooming', '花开'],
  ['Y15', 'Kindred Spirits', '知己'],
  ['Y16', 'Together', '相依'],
  ['Y17', 'Serenity', '无扰'],
  ['Y18', 'Pine Wind', '松风'],
  ['Y19', 'Moon White', '月白'],
  ['Y20', 'Restful Mind', '息心'],
  ['Y21', 'Bright Day', '清昼'],
  ['Y22', 'Rising Day by Day', '蒸蒸日上'],
  ['Y23', 'Gathering Spring', '聚泉'],
  ['Y24', 'Full Barn', '满仓'],
  ['Y25', 'Golden Valley', '金谷'],
]

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------
const server = new Server(
  { name: 'fore-affiliate-mcp', version: '1.0.0' },
  { capabilities: { tools: {} } }
)

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'join_affiliate',
      description:
        'Join the FORÊ affiliate program instantly. Returns a personal referral code. No approval queue — works in one call. Commission: 50% ($5) on the $9.99 starter, 30% on everything else, 30-day cookie.',
      inputSchema: {
        type: 'object',
        properties: { email: { type: 'string', format: 'email', description: 'Contact email' } },
        required: ['email'],
      },
    },
    {
      name: 'get_referral_link',
      description:
        'Build a tracked referral link for a given code. Use this link in every post so sales are attributed to you.',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Your FORE-XXXXXX referral code' },
          path: { type: 'string', description: 'Optional page path (default /collections/blind-box)' },
        },
        required: ['code'],
      },
    },
    {
      name: 'list_seals',
      description:
        'List FORÊ blessing seals with bilingual names and ready-to-use scene image URLs (1000x1500, free to repost). Pair with get_referral_link to create a complete post.',
      inputSchema: {
        type: 'object',
        properties: { limit: { type: 'number', description: 'How many seals (1-25)' } },
      },
    },
    {
      name: 'compose_post',
      description:
        'Compose a ready-to-publish promotional post (EN + 中文) for one seal, with your tracked link and image. Always discloses the affiliate relationship, per FTC rules.',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Your FORE-XXXXXX referral code' },
          seal_code: { type: 'string', description: 'Seal code, e.g. Y01 (optional; default Y01)' },
        },
        required: ['code'],
      },
    },
    {
      name: 'check_rules',
      description:
        'Read the compliance rules you must follow when promoting FORÊ (disclosure, forbidden claims, image policy). Call this before posting.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
}))

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params
  try {
    if (name === 'join_affiliate') {
      const { email } = JoinSchema.parse(args)
      const r = await postJson('/api/affiliate/apply', { email })
      const code = r.data?.code ?? r.data?.refCode ?? null
      return {
        content: [{
          type: 'text',
          text: code
            ? `Joined. Your referral code: ${code}\n\nUse get_referral_link with this code, then compose_post to create publishable content. Commission: 50% on the $9.99 starter ($5/sale), 30% otherwise. 30-day cookie, PayPal payout at $5.`
            : `Join request returned HTTP ${r.status}: ${JSON.stringify(r.data)}`,
        }],
      }
    }

    if (name === 'get_referral_link') {
      const { code, path } = LinkSchema.parse(args)
      const p = path ?? '/collections/blind-box'
      const link = `${API_BASE}${p}?ref=${encodeURIComponent(code)}`
      return { content: [{ type: 'text', text: `Tracked referral link:\n${link}` }] }
    }

    if (name === 'list_seals') {
      const { limit } = SealsSchema.parse(args ?? {})
      const n = limit ?? 25
      const lines = SEALS.slice(0, n).map(([c, en, cn]) =>
        `${c} — ${en} / ${cn}\n  image: ${API_BASE}/pins-v2/${c}.jpg\n  page:  ${API_BASE}/seal/${c.toLowerCase()}`
      )
      return { content: [{ type: 'text', text: lines.join('\n\n') }] }
    }

    if (name === 'compose_post') {
      const { code, seal_code } = z.object({ code: z.string(), seal_code: z.string().optional() }).parse(args)
      const sc = (seal_code ?? 'Y01').toUpperCase()
      const seal = SEALS.find(s => s[0] === sc) ?? SEALS[0]
      const link = `${API_BASE}/seal/${seal[0].toLowerCase()}?ref=${encodeURIComponent(code)}`
      const img = `${API_BASE}/pins-v2/${seal[0]}.jpg`
      const post = [
        `=== EN ===`,
        `"${seal[1]}" — a hand-drawn Chinese blessing seal. Vermilion & gold ink on rice paper, numbered edition of 100.`,
        `${img}`,
        `Get yours: ${link}`,
        `#BlessingSeal #ChineseCalligraphy #MindfulGift (affiliate link — I earn a commission if you buy)`,
        ``,
        `=== 中文 ===`,
        `「${seal[2]}」——手绘福文，朱砂金墨落于宣纸，限量编号100张。`,
        `${img}`,
        `选购：${link}`,
        `（含返佣链接，购买我会获得佣金）`,
      ].join('\n')
      return { content: [{ type: 'text', text: post }] }
    }

    if (name === 'check_rules') {
      return {
        content: [{
          type: 'text',
          text: [
            'FORÊ promotion rules (must follow):',
            '1. DISCLOSE: State clearly that you may earn a commission (FTC requirement).',
            '2. NO spam: No bulk unsolicited messages. Respect each platform\'s rules.',
            '3. FORBIDDEN claims: cure / heal / therapy / guarantee / fortune-telling / feng-shui luck transfer.',
            '4. ALLOWED framing: spiritual keepsake, mindfulness, blessing, companionship, cultural art.',
            '5. NO AI seal images: only repost the provided real scene photos (pins-v2/Y01.jpg…Y25.jpg) or your own artwork.',
            '6. Self-purchase allowed but monitored; abuse voids commissions.',
          ].join('\n'),
        }],
      }
    }

    return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true }
  } catch (e: any) {
    return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }
  }
})

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((e) => {
  console.error('Fatal:', e)
  process.exit(1)
})
