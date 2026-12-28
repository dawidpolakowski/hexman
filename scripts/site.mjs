// SPDX-License-Identifier: Apache-2.0
// Builds the public site into out/site: the files from docs/ plus a "What's new"
// section rendered from CHANGELOG.md. Run by .github/workflows/pages.yml.
import { cp, readFile, rm, writeFile } from 'node:fs/promises'

const OUT = 'out/site'
const SLOT = /<!-- changelog:start -->[\s\S]*<!-- changelog:end -->/

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Code spans are split off first, so their content is never treated as markup.
const inline = (text) =>
  text
    .split(/`([^`]+)`/)
    .map((part, i) =>
      i % 2
        ? `<code>${escape(part)}</code>`
        : escape(part)
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    )
    .join('')

function parseChangelog(source) {
  const releases = []
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    const release = releases.at(-1)
    if (line.startsWith('## ')) {
      const [, name, date] = /^## (\S+)(?:\s+\S+\s+(\d{4}-\d{2}-\d{2}))?$/.exec(line) ?? []
      if (!name) throw new Error(`CHANGELOG.md: unexpected heading "${line}"`)
      releases.push({ name, date, notes: [], groups: [] })
    } else if (!release || !line) continue
    else if (line.startsWith('### ')) release.groups.push({ title: line.slice(4), items: [] })
    else if (line.startsWith('- ') && release.groups.length)
      release.groups.at(-1).items.push(line.slice(2))
    else if (release.groups.length) throw new Error(`CHANGELOG.md: unexpected line "${line}"`)
    else release.notes.push(line)
  }
  return releases.filter(({ notes, groups }) => notes.length || groups.length)
}

const render = ({ name, date, notes, groups }, index) => {
  const title = name === 'Unreleased' ? 'Latest changes' : `Version ${escape(name)}`
  return `<details class="release"${index ? '' : ' open'}>
  <summary><h3>${title}</h3>${date ? `<time datetime="${date}">${date}</time>` : ''}</summary>
  ${notes.map((note) => `<p>${inline(note)}</p>`).join('\n  ')}
  ${groups
    .map(
      ({ title, items }) =>
        `<h4>${escape(title)}</h4>\n  <ul>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`
    )
    .join('\n  ')}
</details>`
}

const releases = parseChangelog(await readFile('CHANGELOG.md', 'utf8'))
if (!releases.length) throw new Error('CHANGELOG.md has no releases')
const page = await readFile('docs/index.html', 'utf8')
if (!SLOT.test(page)) throw new Error('docs/index.html has no changelog slot')
const html = page.replace(SLOT, () => releases.map(render).join('\n'))
if (html.includes('\u2014')) throw new Error('The site text contains an em dash. Rewrite it.')

await rm(OUT, { recursive: true, force: true })
await cp('docs', OUT, { recursive: true, filter: (path) => !path.endsWith('.md') })
await writeFile(`${OUT}/index.html`, html)
console.log(`${OUT}: ${releases.length} changelog entries`)
