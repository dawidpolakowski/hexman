// SPDX-License-Identifier: Apache-2.0
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { SharedResult } from '../shared/ai'
import { parseSheet, SHEET_HELP } from '../shared/sheet'

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['accepted', 'declined']) }),
  z.object({
    type: z.literal('share'),
    results: z
      .array(
        z.object({
          line: z.int().positive(),
          status: z.int().min(100).max(599).nullable(),
          passed: z.boolean(),
          ms: z.int().nonnegative().nullable()
        })
      )
      .min(1)
      .max(100)
  })
])

export interface AiSession {
  connection: { url: string; token: string }
  update: (action: unknown) => void
  close: () => void
}

// Only proposals cross into the editor. There is no MCP tool for sending
// HTTP requests or reading the desktop workspace.
export async function startAiSession(propose: (source: string) => void): Promise<AiSession> {
  let state: 'idle' | 'pending' | 'accepted' | 'declined' = 'idle'
  let summary: SharedResult[] | null = null
  let closed = false
  const reply = (text: string, isError = false): CallToolResult => ({
    content: [{ type: 'text' as const, text }],
    isError
  })
  const schema = z.object({ source: z.string().min(1).max(65536) })
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: 'hexman', version: '1.0.0' })
    server.registerTool(
      'sheet_guide',
      { description: 'Read Hexman .http syntax and the desktop review workflow.' },
      () =>
        reply(
          SHEET_HELP +
            ' Use placeholders for secrets. Propose a sheet for human review. Only the user can send requests and share results.'
        )
    )
    server.registerTool(
      'validate_sheet',
      {
        description:
          'Parse supplied .http text without sending it. Environment and capture values are checked in the editor.',
        inputSchema: schema
      },
      ({ source }) =>
        reply(
          JSON.stringify(
            parseSheet(source).steps.map(({ line, method, expected }) => ({
              line,
              method,
              expected
            }))
          )
        )
    )
    server.registerTool(
      'propose_sheet',
      {
        description:
          'Offer .http text to the desktop user for review. No requests are sent. Wait for the user before reading results.',
        inputSchema: schema
      },
      ({ source }) => {
        if (closed || state === 'pending')
          return reply('The editor is unavailable or another proposal is waiting for review.', true)
        const count = parseSheet(source).steps.length
        propose(source)
        state = 'pending'
        summary = null
        return reply(
          `${count} request(s) proposed. Wait for review and an explicitly shared summary.`
        )
      }
    )
    server.registerTool(
      'read_summary',
      {
        description:
          'Read proposal state and the last manually shared list of line numbers, status codes, pass flags and timings.'
      },
      () => reply(JSON.stringify({ state, summary }))
    )
    return server
  })
  const dispatch = toNodeHandler(handler, { maxRequestBodySize: 512 * 1024 })
  const token = randomBytes(32).toString('hex')
  const http = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (
      closed ||
      req.headers.host !== `127.0.0.1:${req.socket.localPort}` ||
      req.headers.origin !== undefined ||
      req.url !== '/mcp'
    ) {
      res.writeHead(403).end()
      return
    }
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end()
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end()
      return
    }
    void dispatch(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const address = http.address()
  if (!address || typeof address === 'string') throw new Error('Local endpoint unavailable')
  return {
    connection: { url: `http://127.0.0.1:${address.port}/mcp`, token },
    update(input) {
      const action = actionSchema.parse(input)
      if (action.type === 'share') {
        if (state === 'pending') throw new Error('Finish reviewing the proposal first')
        summary = action.results
      } else if (state === 'pending') state = action.type
    },
    close() {
      closed = true
      summary = null
      http.close()
      http.closeAllConnections()
      void handler.close()
    }
  }
}
