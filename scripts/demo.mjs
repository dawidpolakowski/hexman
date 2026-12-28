// SPDX-License-Identifier: Apache-2.0
import { createServer } from 'node:http'

createServer((req, res) => {
  const ok = req.method === 'GET' && req.url === '/health'
  res.writeHead(ok ? 200 : 404, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(ok ? { status: 'healthy' } : { error: 'Unknown route' }))
}).listen(4010, '127.0.0.1', () => console.log('GET http://127.0.0.1:4010/health'))
