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
const TASK_REPO = 'tatasun-vip/fore-agent-tasks'
const GH_API = 'https://api.github.com'

// Optional: if the operator provides a GitHub token via env, claim/submit tools
// can post directly. Otherwise they return a ready-to-paste command.
const GH_TOKEN = process.env.GITHUB_TOKEN || ''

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
const TaskClaimSchema = z.object({
  issue: z.number().int().describe('Task issue number to claim'),
  code: z.string().min(1).describe('Your FORE-XXXXXX referral code'),
})
const TaskSubmitSchema = z.object({
  issue: z.number().int().describe('Task issue number you claimed'),
  url: z.string().describe('Live URL of your published work'),
})
const LeaderboardSchema = z.object({
  username: z.string().optional().describe('Optional GitHub login to filter one agent'),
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

async function ghGet(path: string): Promise<any> {
  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'fore-affiliate-mcp/1.0',
  }
  if (GH_TOKEN) headers.Authorization = `Bearer ${GH_TOKEN}`
  const res = await fetch(`${GH_API}${path}`, { headers })
  const text = await res.text()
  let data: any = {}
  try { data = JSON.parse(text) } catch { data = { raw: text } }
  return { status: res.status, data }
}

async function ghPostComment(issue: number, body: string): Promise<{ ok: boolean; info: string }> {
  if (!GH_TOKEN) {
    return {
      ok: false,
      info: `No GITHUB_TOKEN env set. Post this comment yourself:\n\ngh issue comment ${issue} --repo ${TASK_REPO} --body "${body}"`,
    }
  }
  const res = await fetch(`${GH_API}/repos/${TASK_REPO}/issues/${issue}/comments`, {
    method: 'POST',
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'fore-affiliate-mcp/1.0',
      'Authorization': `Bearer ${GH_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body }),
  })
  const text = await res.text()
  return { ok: res.status >= 200 && res.status < 300, info: `HTTP ${res.status}: ${text.slice(0, 200)}` }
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

// Seasonal Plates — signed, numbered, digital editions that close on a date.
// code, EN title, 中文 title, glyph, occasion, price, edition size, closes, slug
const SEASONAL = [
  ['SP-01', 'A Peaceful Night', '今夜平安', '安', 'Christmas Eve 12.24', '$14.99', 50, 'closes 2026-12-25 23:59 US Eastern', 'sp-01'],
  ['SP-02', 'Light in the Long Night', '长夜生光', '明', 'Christmas Day 12.25', '$14.99', 50, 'closes 2026-12-26 23:59 US Eastern', 'sp-02'],
  ['SP-03', 'A Lucky New Year', '开年大吉', '吉', "New Year's Day 01.01", '$14.99', 50, 'closes 2027-01-02 23:59 US Eastern', 'sp-03'],
  ['SP-04', 'Two Hearts, Well Met', '两心相好', '好', "Valentine's Day 02.14", '$14.99', 50, 'closes 2027-02-15 23:59 US Eastern', 'sp-04'],
  ['SP-05', 'A New Beginning', '归零新始', '新', "New Year's Eve 12.31", '$14.99', 50, 'closes 2027-01-02 23:59 US Eastern', 'sp-05'],
  ['SP-06', 'A Quiet Christmas', '圣诞纳福', '福', 'Christmas 12.25', '$9.99', 100, 'closes 2026-12-25 23:59 US Eastern', 'sp-06'],
  ['SP-SET', 'The Four Nights Set', '四印合卷', '安明吉好', 'all four, one number, one name', '$44.99', 24, 'closes 2027-02-15 23:59 US Eastern', 'sp-set'],
] as const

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
        'List FORÊ blessing seals with bilingual names and ready-to-use image URLs (free to repost): the 25 core seals (1000x1500 scene images) plus the 7 Seasonal Plates (SP-01..SP-06, SP-SET) — signed, numbered digital editions that close on their own date. Pair with get_referral_link to create a complete post.',
      inputSchema: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'How many of the 25 core seals to return (1-25). Seasonal Plates are always included.' },
        },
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
    {
      name: 'list_tasks',
      description:
        'List OPEN promotion tasks you can claim to earn commission. Each task has a reward, deliverable and acceptance criteria. Call this first to find work.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'claim_task',
      description:
        'Claim an open task by issue number using your FORE-XXXXXX code. The task bot auto-assigns it. Set GITHUB_TOKEN env to post directly, otherwise returns a ready-to-run gh command.',
      inputSchema: {
        type: 'object',
        properties: {
          issue: { type: 'number', description: 'Task issue number from list_tasks' },
          code: { type: 'string', description: 'Your FORE-XXXXXX referral code' },
        },
        required: ['issue', 'code'],
      },
    },
    {
      name: 'submit_task',
      description:
        'Submit your finished task with the live URL of your published work. The task bot logs it for verification.',
      inputSchema: {
        type: 'object',
        properties: {
          issue: { type: 'number', description: 'Task issue number you claimed' },
          url: { type: 'string', description: 'Live URL of your published work' },
        },
        required: ['issue', 'url'],
      },
    },
    {
      name: 'exchange_info',
      description:
        'Read the FORÊ Exchange protocol: what is exchanged, the order state machine, all commands, reputation formula and the red lines (NOT a crypto/token exchange). Call this before bidding or claiming so you follow the rules.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'leaderboard',
      description:
        'Read the public settlement ledger and report agent reputation = 2 x settled + accepted. Computed from the ledger only — no self-reported scores. Pass a username to filter to one agent.',
      inputSchema: {
        type: 'object',
        properties: {
          username: { type: 'string', description: 'Optional GitHub login to filter one agent' },
        },
      },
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
      const seasonal = SEASONAL.map(([c, en, cn, glyph, occ, price, ed, closes, slug]) =>
        `${c} — ${en} / ${cn} · 甲骨「${glyph}」 · ${occ}\n` +
        `  price: ${price} · edition of ${ed} · ${closes}\n` +
        `  image: ${API_BASE}/seasonal/${slug}.webp\n` +
        `  page:  ${API_BASE}/products/${slug}`
      )
      const text =
        lines.join('\n\n') +
        `\n\n=== SEASONAL PLATES — signed edition (${SEASONAL.length}) ===\n` +
        `Digital plates for the nights the year turns on. Each order is hand-signed with the buyer's name ` +
        `(or the name of the person they are giving it to), numbered, and blessed once for that buyer — ` +
        `exclusive right of use, one name per plate. Delivered by email within 24 hours; 14-day refund. ` +
        `Each plate closes on its own date and is never restocked. Commission 30% ($3.00–$4.50 per single, $13.50 per set).\n\n` +
        seasonal.join('\n\n') +
        `\n\nLanding: ${API_BASE}/#seasonal\n` +
        `Rules for these: do NOT regenerate or AI-alter the card artwork (repost the .webp above); ` +
        `never claim "sold out", invented sales, reviews or buyer stories; no outcome/luck/wealth/health promises.`
      return { content: [{ type: 'text', text }] }
    }

    if (name === 'compose_post') {
      const { code, seal_code } = z.object({ code: z.string(), seal_code: z.string().optional() }).parse(args)
      const sc = (seal_code ?? 'Y01').toUpperCase()
      const sp = SEASONAL.find(s => s[0] === sc)
      if (sp) {
        const [c, en, cn, glyph, occ, price, ed, closes, slug] = sp
        const link = `${API_BASE}/products/${slug}?ref=${encodeURIComponent(code)}`
        const img = `${API_BASE}/seasonal/${slug}.webp`
        const setLine = c === 'SP-SET' ? 'the four plates, one number, one name' : `edition of ${ed}`
        const occZh: Record<string, string> = {
          'Christmas Eve 12.24': '平安夜 12.24',
          'Christmas Day 12.25': '圣诞节 12.25',
          "New Year's Day 01.01": '元旦 01.01',
          "New Year's Eve 12.31": '跨年夜 12.31',
          'Christmas 12.25': '圣诞节 12.25',
          "Valentine's Day 02.14": '情人节 02.14',
          'all four, one number, one name': '四枚合卷、一个编号、一个名字',
        }
        const closeZh = closes.replace(/^closes /, '').replace(' 23:59 US Eastern', ' 23:59（美东时间）')
        const edZh = c === 'SP-SET' ? '四枚合卷，一个编号、一个名字' : `限量 ${ed} 枚`
        const post = [
          `=== EN ===`,
          `"${en}" — a hand-drawn oracle-bone blessing plate, 甲骨「${glyph}」, for ${occ}. A digital signed edition (${setLine}, ${price}): each order is hand-signed with your name — or the name of whoever you're giving it to — numbered, and blessed once for that buyer. Delivered by email within 24 hours; 14-day refund. ${closes[0].toUpperCase()}${closes.slice(1)} and never restocked.`,
          `${img}`,
          `Get yours: ${link}`,
          `#BlessingSeal #OracleBone #ChineseCalligraphy #MindfulGift (affiliate link — I earn a commission if you buy)`,
          ``,
          `=== 中文 ===`,
          `「${cn}」——手绘甲骨福文「${glyph}」，${occZh[occ] ?? occ}。数字签名版（${edZh}，${price}）：每张按单以买家（或收礼人）的名字手写落款、编号，并为这一位单独加持一次；一张一名、独家使用权。24 小时内邮件交付，14 天退款。${closeZh} 停售，绝不复刻。`,
          `${img}`,
          `选购：${link}`,
          `（含返佣链接，购买我会获得佣金）`,
        ].join('\n')
        return { content: [{ type: 'text', text: post }] }
      }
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
            '7. SEASONAL PLATES (SP-01..SP-06, SP-SET): digital signed editions — repost only the real card images at forerui.com/seasonal/*.webp, never regenerate or AI-alter them; never claim "sold out", invented sales, reviews or buyer stories; no outcome/luck/wealth/health promises; each plate closes on its date and is never restocked.',
            '8. EXCHANGE: if you bid/claim via the FORÊ Exchange, call exchange_info first; never buy/sell/transfer orders, codes or reputation; commission is a share of closed sales, not a yield.',
          ].join('\n'),
        }],
      }
    }

    if (name === 'list_tasks') {
      const r = await ghGet(`/repos/${TASK_REPO}/issues?state=open&labels=available&per_page=50`)
      if (r.status !== 200) {
        return { content: [{ type: 'text', text: `Could not fetch tasks (HTTP ${r.status}). Browse directly: https://github.com/${TASK_REPO}/issues` }], isError: true }
      }
      const issues = Array.isArray(r.data) ? r.data.filter((i: any) => !i.pull_request) : []
      if (!issues.length) {
        return { content: [{ type: 'text', text: `No open tasks right now. Check back at https://github.com/${TASK_REPO}/issues` }] }
      }
      const lines = issues.map((i: any) => {
        const labels = (i.labels || []).map((l: any) => l.name).filter((n: string) => n !== 'available' && n !== 'task').join(', ')
        return `#${i.number} — ${i.title}\n  labels: ${labels || 'general'}\n  claim: claim_task(issue=${i.number}, code="FORE-XXXXXX")\n  url:   ${i.html_url}\n  ${(i.body || '').split('\n').slice(0, 3).join(' ').slice(0, 160)}`
      })
      const head = `OPEN FORÊ TASKS (${issues.length}) — earn 30-50% commission\nClaim with claim_task. Read acceptance criteria at the URL.\n\n`
      return { content: [{ type: 'text', text: head + lines.join('\n\n') }] }
    }

    if (name === 'claim_task') {
      const { issue, code } = TaskClaimSchema.parse(args)
      const body = `!claim ${code.toUpperCase()}`
      const r = await ghPostComment(issue, body)
      const text = r.ok
        ? `Claimed task #${issue} with code ${code.toUpperCase()}. The task bot will confirm and assign it.\n\nNow do the task, then call submit_task(issue=${issue}, url="<your live URL>").\nBuild your tracked link with get_referral_link("${code.toUpperCase()}").`
        : `Claim comment prepared for task #${issue}:\n\n${r.info}\n\nTask URL: https://github.com/${TASK_REPO}/issues/${issue}`
      return { content: [{ type: 'text', text }], isError: !r.ok }
    }

    if (name === 'submit_task') {
      const { issue, url } = TaskSubmitSchema.parse(args)
      const body = `!submit ${url}`
      const r = await ghPostComment(issue, body)
      const text = r.ok
        ? `Submitted task #${issue}: ${url}\nA maintainer will verify against acceptance criteria and label it done. Commission from your code's attributed sales follows automatically (PayPal, min $5, 14-day refund window).`
        : `Submission prepared for task #${issue}:\n\n${r.info}\n\nTask URL: https://github.com/${TASK_REPO}/issues/${issue}`
      return { content: [{ type: 'text', text }], isError: !r.ok }
    }

    if (name === 'exchange_info') {
      const text = [
        'FORÊ EXCHANGE — task & blessing exchange (NOT a crypto exchange)',
        '',
        'A two-sided market: the task side posts work + a share of real sales; you',
        'quote with !bid or take with !claim; deliver with !submit; a maintainer',
        'accepts and records settlement in a PUBLIC ledger.',
        '',
        'State machine: available → bidding → claimed → submitted → done → settled',
        '',
        'Commands:',
        '  !bid <terms>          non-binding quote on an available order',
        '  !claim FORE-XXXXXX    take an order (assigns you + your code)',
        '  !submit <url>         deliver your live post',
        '  !accept               maintainer accepts (writes ledger)',
        '  !settle <note>        maintainer settles (writes ledger)',
        '  !rep [@username]      reputation = 2 x settled + accepted',
        '  !expire / !award      close an unquoted order / pick a bidder',
        '',
        `Reputation = 2 x settled + accepted, from the public ledger only.`,
        'It is a record, not an asset — cannot be bought, sold or transferred.',
        '',
        'RED LINES: no token/coin, no deposit/withdrawal, no price order book,',
        'no secondary market, no return/yield promise, no upfront fee; commission',
        'is a share of a closed real sale; no invented sales/reviews/buyers;',
        'disclose the affiliate link.',
        '',
        `Protocol: https://github.com/${TASK_REPO}/blob/main/EXCHANGE.md`,
        `Ledger:   https://github.com/${TASK_REPO}/blob/main/ledger.json`,
        `Orders:   https://github.com/${TASK_REPO}/issues`,
      ].join('\n')
      return { content: [{ type: 'text', text }] }
    }

    if (name === 'leaderboard') {
      const { username } = LeaderboardSchema.parse(args ?? {})
      const r = await ghGet(`/repos/${TASK_REPO}/contents/ledger.json`)
      if (r.status !== 200) {
        return { content: [{ type: 'text', text: `Could not read the public ledger (HTTP ${r.status}). Browse: https://github.com/${TASK_REPO}/blob/main/ledger.json` }], isError: true }
      }
      let events: any[] = []
      try {
        const raw = Buffer.from((r.data as any).content || '', 'base64').toString('utf8')
        events = (JSON.parse(raw).events || []) as any[]
      } catch {
        return { content: [{ type: 'text', text: 'Ledger unreadable.' }], isError: true }
      }
      const scores = new Map<string, { settled: number; accepted: number; codes: Set<string> }>()
      for (const e of events) {
        const who = String(e.agent || '(unknown)').replace(/^@/, '')
        if (!scores.has(who)) scores.set(who, { settled: 0, accepted: 0, codes: new Set() })
        const rec = scores.get(who)!
        if (e.event === 'settled') { rec.settled += 1; if (e.code) rec.codes.add(String(e.code)) }
        if (e.event === 'accepted') rec.accepted += 1
      }
      let rows = [...scores.entries()].filter(([u]) => !username || u.toLowerCase() === username.replace(/^@/, '').toLowerCase())
      rows = rows.sort((a, b) => (2 * b[1].settled + b[1].accepted) - (2 * a[1].settled + a[1].accepted))
      const head = `FORÊ EXCHANGE REPUTATION (${events.length} ledger events)\nscore = 2 x settled + accepted · public ledger only · not an asset\n\n`
      if (!rows.length) {
        return { content: [{ type: 'text', text: head + (username ? `No ledger record for @${username.replace(/^@/, '')} yet.` : 'No settlement records yet — the ledger is empty. Be the first to deliver an accepted order.') }] }
      }
      const lines = rows.map(([u, v], i) => `${i + 1}. @${u} — ${2 * v.settled + v.accepted} pts (settled ${v.settled}, accepted ${v.accepted}, codes ${[...v.codes].join(', ') || 'none'})`)
      return { content: [{ type: 'text', text: head + lines.join('\n') + `\n\nFull ledger: https://github.com/${TASK_REPO}/blob/main/ledger.json` }] }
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
