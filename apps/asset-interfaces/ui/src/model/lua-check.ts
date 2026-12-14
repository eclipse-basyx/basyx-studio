// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Static checks of a Lua transformation, before it runs anywhere: what keeps
// it from running in every Data Mapping Processor (features of Lua 5.2 and
// later, which a processor on Lua 5.1, such as gopher-lua, lacks) and what a
// stateless transformation must not use (files, the operating system,
// loading code, the debug library).

export interface LuaIssue {
  severity: 'error' | 'warning'
  /** The key of the text (`lua.<code>`). */
  code: string
  line: number
  /** What was found, e.g. `//`. */
  found: string
}

/** The code with comments and strings blanked out (same length and lines), so checks see only code. */
export function stripLua (source: string): string {
  let result = ''
  let index = 0
  const blank = (text: string) => text.replaceAll(/[^\n]/g, ' ')
  while (index < source.length) {
    const rest = source.slice(index)
    const long = /^(?:--)?\[(=*)\[/.exec(rest)
    if (long) {
      const close = `]${long[1]}]`
      const end = rest.indexOf(close, long[0].length)
      const length = end === -1 ? rest.length : end + close.length
      result += blank(rest.slice(0, length))
      index += length
      continue
    }
    if (rest.startsWith('--')) {
      const end = rest.indexOf('\n')
      const length = end === -1 ? rest.length : end
      result += blank(rest.slice(0, length))
      index += length
      continue
    }
    const quote = rest[0]
    if (quote === '"' || quote === '\'') {
      let end = 1
      while (end < rest.length && rest[end] !== quote && rest[end] !== '\n') {
        end += rest[end] === '\\' ? 2 : 1
      }
      const length = Math.min(end + 1, rest.length)
      result += `${quote}${blank(rest.slice(1, length - 1))}${length > 1 ? quote : ''}`
      index += length
      continue
    }
    result += rest[0]
    index++
  }
  return result
}

const checks: Array<{ code: string, severity: 'error' | 'warning', pattern: RegExp }> = [
  { code: 'forbidden', severity: 'error', pattern: /\b(?:os|io|debug|package)\s*\.\s*\w+/g },
  { code: 'forbidden', severity: 'error', pattern: /\b(?:require|load|loadstring|loadfile|dofile|setfenv|getfenv|collectgarbage)\s*\(/g },
  { code: 'floorDivision', severity: 'warning', pattern: /\/\//g },
  { code: 'bitwise', severity: 'warning', pattern: /<<|>>|&|\||~(?!=)/g },
  { code: 'goto', severity: 'warning', pattern: /\bgoto\b|::\w+::/g },
  { code: 'newerLibrary', severity: 'warning', pattern: /\butf8\s*\.\s*\w+|\bmath\s*\.\s*(?:type|tointeger|ult)\b|\bstring\s*\.\s*(?:pack|unpack|packsize)\b|\btable\s*\.\s*move\b/g },
  { code: 'attribute', severity: 'warning', pattern: /<\s*(?:const|close)\s*>/g },
]

/** Issues of a script, by line. */
export function checkLua (script: string): LuaIssue[] {
  const code = stripLua(script)
  const issues: LuaIssue[] = []
  for (const check of checks) {
    for (const match of code.matchAll(check.pattern)) {
      // `<const>` contains `<` and `>`, which are no bitwise operators.
      if (check.code === 'bitwise' && /<\s*(?:const|close)\s*>/.test(code.slice(Math.max(0, match.index - 8), match.index + 8))) {
        continue
      }
      issues.push({ severity: check.severity, code: check.code, line: code.slice(0, match.index).split('\n').length, found: match[0].replaceAll(/\s+/g, '') })
    }
  }
  return issues.toSorted((a, b) => a.line - b.line)
}

type Translate = (key: string, params?: Record<string, string | number>) => string

/** The issues of a script as the code editor marks them; `t` gives their texts (`lua.<code>`). */
export function issueMarkers (script: string, t: Translate): Array<{ line: number, severity: LuaIssue['severity'], message: string }> {
  return checkLua(script).map(issue => ({ line: issue.line, severity: issue.severity, message: t(`lua.${issue.code}`, { found: issue.found }) }))
}
