// SPDX-License-Identifier: Apache-2.0
// Regenerate the platform assets from the transparent 1024px PNG on macOS.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const temp = mkdtempSync(join(tmpdir(), 'hexman-icons-'))
const iconset = join(temp, 'Hexman.iconset')
const resize = (size, path) =>
  execFileSync('sips', ['-z', String(size), String(size), 'build/icon.png', '--out', path])

try {
  mkdirSync(iconset)
  for (const size of [16, 32, 128, 256, 512]) {
    resize(size, join(iconset, `icon_${size}x${size}.png`))
    resize(size * 2, join(iconset, `icon_${size}x${size}@2x.png`))
  }
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', 'build/icon.icns'])
  resize(512, 'resources/icon.png')
  resize(96, 'src/renderer/src/assets/rune.png')
  resize(96, 'docs/rune.png')

  // ICO directory with one PNG payload per size. A zero width encodes 256.
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
  const directory = Buffer.alloc(6 + 16 * sizes.length)
  directory.writeUInt16LE(1, 2)
  directory.writeUInt16LE(sizes.length, 4)
  let offset = directory.length
  const images = sizes.map((size, index) => {
    const path = join(temp, `${size}.png`)
    resize(size, path)
    const png = readFileSync(path)
    const start = 6 + 16 * index
    directory[start] = directory[start + 1] = size % 256
    directory.writeUInt16LE(1, start + 4)
    directory.writeUInt16LE(32, start + 6)
    directory.writeUInt32LE(png.length, start + 8)
    directory.writeUInt32LE(offset, start + 12)
    offset += png.length
    return png
  })
  writeFileSync('build/icon.ico', Buffer.concat([directory, ...images]))
} finally {
  rmSync(temp, { recursive: true, force: true })
}
