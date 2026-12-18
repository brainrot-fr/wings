// A small, forgiving reader for test files: finds each it()/test() call,
// its name and its body, without a full parser.
const START = /\b(it|test)((?:\.(?:only|skip|todo|concurrent|fails|each\([^)]*\)))*)\s*\(\s*(['"`])((?:\\.|(?!\3).)*)\3/g

function bodyFrom(src, i) {
  const open = src.indexOf('{', i)
  if (open < 0) return ''
  let depth = 0
  let quote = null
  for (let j = open; j < src.length; j++) {
    const ch = src[j]
    if (quote) {
      if (ch === '\\') j++
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) return src.slice(open + 1, j)
  }
  return src.slice(open + 1)
}

export function parseTests(src) {
  if (!src) return []
  const out = []
  for (const m of src.matchAll(START)) {
    out.push({ name: m[4], modifiers: m[2], body: bodyFrom(src, m.index + m[0].length) })
  }
  return out
}

const EXACT = /\.(toBe|toEqual|toStrictEqual|toMatchObject|toHaveLength|toThrow(?:Error)?\(\s*['"/]|toHaveBeenCalledWith|toMatchInlineSnapshot|toContainEqual)\b/g
const LOOSE = /\.(toBeDefined|toBeTruthy|toBeFalsy|toBeTypeOf|toBeInstanceOf|toBeGreaterThan(?:OrEqual)?|toBeLessThan(?:OrEqual)?|toContain|toHaveBeenCalled|not\.toThrow|toBeCloseTo|toMatch)\b/g

export function assertionStats(body) {
  const expects = (body.match(/\b(expect|assert)\s*[.(]/g) ?? []).length
  return {
    expects,
    exact: (body.match(EXACT) ?? []).length,
    loose: (body.match(LOOSE) ?? []).length,
    literalOnly: /expect\(\s*(true|false|null|undefined|\d+|['"][^'"]*['"])\s*\)/.test(body),
    expected: [...body.matchAll(/\.(?:toBe|toEqual|toStrictEqual)\(\s*([^)]{1,80})\)/g)].map((m) => m[1].trim()),
  }
}

// Lines present now that weren't there before (as a multiset).
export function addedLines(before, after) {
  const count = new Map()
  for (const l of (before ?? '').split(/\r?\n/)) count.set(l.trim(), (count.get(l.trim()) ?? 0) + 1)
  const out = []
  ;(after ?? '').split(/\r?\n/).forEach((l, i) => {
    const k = l.trim()
    if ((count.get(k) ?? 0) > 0) count.set(k, count.get(k) - 1)
    else out.push({ line: i + 1, text: l })
  })
  return out
}
