// SPDX-License-Identifier: Apache-2.0
import { createServer } from 'node:http'

let user
createServer(async (req, res) => {
  function reply(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  if (req.method === 'GET' && req.url === '/health') return reply(200, { status: 'healthy' })
  if (req.method === 'POST' && req.url === '/users') {
    let text = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      text += chunk
      if (text.length > 4096) return reply(413, { error: 'Body too large' })
    }
    try {
      const { name } = JSON.parse(text)
      if (typeof name === 'string' && name.trim()) {
        user = { id: 42, name }
        return reply(201, user)
      }
    } catch {
      return reply(400, { error: 'Expected a JSON object' })
    }
    return reply(400, { error: 'Missing name' })
  }
  if (req.method === 'GET' && req.url === '/users/42' && user) return reply(200, user)
  reply(404, { error: 'Unknown route' })
}).listen(4010, '127.0.0.1', () => console.log('GET http://127.0.0.1:4010/health'))
