// ตัว render markdown ฝั่ง browser (public/md.js) — กัน XSS และรูปแบบที่ใช้บ่อย
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const g: any = globalThis
g.window = g
new Function(readFileSync('public/md.js', 'utf8'))()
const md: (s: string) => string = g.md

const cases: [string, string, string][] = [
  ['inline', '# H\ntext **b** *i* ~~s~~ `c`', '<h1>H</h1><p>text <b>b</b> <i>i</i> <s>s</s> <code>c</code></p>'],
  ['escape html', '<script>alert(1)</script>', '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'],
  ['block js link', '[x](javascript:alert(1))', 'href="#"'],
  ['data image ok', '![a](data:image/png;base64,AA)', 'src="data:image/png;base64,AA"'],
  ['link', '[ok](https://a.com)', 'href="https://a.com"'],
  ['nested list', '- a\n- b\n  - c\n- d', '<ul><li>a</li><li>b<ul><li>c</li></ul></li><li>d</li></ul>'],
  ['ordered', '1. a\n2. b', '<ol><li>a</li><li>b</li></ol>'],
  ['loose ordered', '1. a\n\n2. b', '<ol><li>a</li><li>b</li></ol>'],
  ['table align', '| a | b |\n|---|--:|\n| 1 | 2 |', '<td style="text-align:right">2</td>'],
  ['quote', '> q\n> r', '<blockquote><p>q<br>r</p></blockquote>'],
  ['code hl', '```js\nconst x = "<b>" // hi\n```', '<span class="tk">const</span> x = <span class="ts">&quot;&lt;b&gt;&quot;</span> <span class="tc">// hi</span>'],
  ['py comment', '```py\n# c\n```', '<span class="tc"># c</span>'],
  ['hr', '---', '<hr>'],
  ['checkbox', '- [x] done', '<input type="checkbox" disabled checked> done'],
  ['unclosed fence', 'a\n\n```\nunclosed', '<pre><code>unclosed</code></pre>'],
  ['money not math', 'price $5 and $6', 'price $5 and $6'],
  ['autolink', 'see https://x.com/a.', '<a href="https://x.com/a"'],
  ['bold link', '**[bold](https://a.com)**', '<b><a href="https://a.com"'],
  ['quotes', `a"b'c`, 'a&quot;b&#39;c'],
  ['para then list', 'intro:\n- a', '<p>intro:</p><ul><li>a</li></ul>'],
  ['code in list', '1. step\n   ```sh\n   ls\n   ```', '<ol><li>step<div class="code">'],
  ['attr injection', '![x" onerror="alert(1)](https://a.com/i.png)', 'alt="x&quot; onerror=&quot;alert(1)"'],
]

for (const [name, src, want] of cases) test(name, () => expect(md(src)).toContain(want))

test('$4$ เป็นสูตร แต่ $5 and $6 ไม่ใช่', () => {
  g.katex = { renderToString: (t: string) => `<K>${t}</K>` }
  expect(md('2+2 = $4$')).toContain('<K>4</K>')
  expect(md('price $5 and $6')).not.toContain('<K>')
  expect(md('$x^2$ and $2x$')).toContain('<K>2x</K>')
  delete g.katex
})
