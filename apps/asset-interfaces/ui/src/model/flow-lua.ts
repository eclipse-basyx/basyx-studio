// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Block, FlowGraph, FlowNode, Ref } from './flow'
import { generatorRevision, inputCount, inputOptional, isFlowGraph, orderNodes, withHeader } from './flow'
import { chainsToLua, fromChains, isBlockGraph } from './flow-v1'
import { commentText, conversion, luaNumber, luaString } from './lua-blocks'

// A flow as Lua for `aimc_main(sources)`, in the subset Lua 5.1 to 5.4 run
// alike (no `//`, no bitwise operators, no `utf8` or `string.pack`). Each
// node is computed in dependency order, only while its inputs have values,
// into `v[i]`; a target is written while what it reads has a value. Helpers
// are written only when a block needs them.

/**
 * `num` fails on what Lua's arithmetic fails on. `text` writes numbers alike
 * in Lua 5.1 to 5.4 and in the JavaScript (whole numbers without the `.0` of
 * Lua 5.3, others as `%.14g`, which Lua 5.1 writes for any number), and
 * tables (JSON objects and arrays) as their JSON where the JSON helpers are
 * there (`json_encode`).
 */
const baseHelpers = `local json_encode
local function num(value)
  local number = tonumber(value)
  if number == nil then error("not a number: " .. tostring(value), 2) end
  return number
end
local function text(value)
  if type(value) == "number" then
    if value == math.floor(value) and value > -1e15 and value < 1e15 then return string.format("%d", value) end
    if value == value and value ~= math.huge and value ~= -math.huge then return string.format("%.14g", value) end
  end
  if type(value) == "table" and json_encode then return json_encode(value) end
  return tostring(value)
end`

/**
 * JSON in plain Lua. Arrays keep their length in their metatable, so empty
 * arrays and `null` in arrays are written back as they came. Objects are
 * written with sorted keys and numbers as `text` writes them, as the
 * JavaScript of the blocks does. Text that is no JSON decodes to nil.
 */
const jsonHelpers = String.raw`local json_decode, json_get
do
  local escapes = { ['"'] = '"', ["\\"] = "\\", ["/"] = "/", b = "\b", f = "\f", n = "\n", r = "\r", t = "\t" }
  local function skip(s, i)
    local _, last = string.find(s, "^[ \n\r\t]*", i)
    return last + 1
  end
  local function utf8_char(code)
    if code < 128 then return string.char(code) end
    if code < 2048 then return string.char(192 + math.floor(code / 64), 128 + code % 64) end
    if code < 65536 then return string.char(224 + math.floor(code / 4096), 128 + math.floor(code / 64) % 64, 128 + code % 64) end
    return string.char(240 + math.floor(code / 262144), 128 + math.floor(code / 4096) % 64, 128 + math.floor(code / 64) % 64, 128 + code % 64)
  end
  local function hex4(s, i)
    local digits = string.sub(s, i, i + 3)
    if not string.find(digits, "^%x%x%x%x$") then error("bad escape") end
    return tonumber(digits, 16)
  end
  local function parse_string(s, i)
    local parts = {}
    i = i + 1
    while true do
      local c = string.sub(s, i, i)
      if c == "" then error("unterminated string") end
      if c == '"' then return table.concat(parts), i + 1 end
      if c == "\\" then
        local e = string.sub(s, i + 1, i + 1)
        if e == "u" then
          local code = hex4(s, i + 2)
          i = i + 6
          if code >= 55296 and code < 56320 and string.sub(s, i, i + 1) == "\\u" then
            local low = hex4(s, i + 2)
            if low >= 56320 and low < 57344 then
              code = 65536 + (code - 55296) * 1024 + (low - 56320)
              i = i + 6
            end
          end
          parts[#parts + 1] = utf8_char(code)
        else
          if escapes[e] == nil then error("bad escape") end
          parts[#parts + 1] = escapes[e]
          i = i + 2
        end
      else
        local stop = string.find(s, '["\\]', i)
        if not stop then error("unterminated string") end
        local piece = string.sub(s, i, stop - 1)
        if string.find(piece, "[\1-\31]") then error("control character") end
        parts[#parts + 1] = piece
        i = stop
      end
    end
  end
  local function parse_number(s, i)
    local whole = string.match(s, "^-?%d+", i)
    if not whole or string.find(whole, "^-?0%d") then error("bad number") end
    local number = whole
    local fraction = string.match(s, "^%.%d+", i + #number)
    if fraction then number = number .. fraction end
    local exponent = string.match(s, "^[eE][-+]?%d+", i + #number)
    if exponent then number = number .. exponent end
    return tonumber(number), i + #number
  end
  local parse
  parse = function(s, i)
    i = skip(s, i)
    local c = string.sub(s, i, i)
    if c == "{" then
      local object = {}
      i = skip(s, i + 1)
      if string.sub(s, i, i) == "}" then return object, i + 1 end
      while true do
        if string.sub(s, i, i) ~= '"' then error("expected a key") end
        local key, value
        key, i = parse_string(s, i)
        i = skip(s, i)
        if string.sub(s, i, i) ~= ":" then error("expected a colon") end
        value, i = parse(s, i + 1)
        object[key] = value
        i = skip(s, i)
        c = string.sub(s, i, i)
        if c == "}" then return object, i + 1 end
        if c ~= "," then error("expected a comma") end
        i = skip(s, i + 1)
      end
    elseif c == "[" then
      local array, length = {}, 0
      i = skip(s, i + 1)
      if string.sub(s, i, i) == "]" then return setmetatable(array, { json_array = 0 }), i + 1 end
      while true do
        local value
        value, i = parse(s, i)
        length = length + 1
        array[length] = value
        i = skip(s, i)
        c = string.sub(s, i, i)
        if c == "]" then return setmetatable(array, { json_array = length }), i + 1 end
        if c ~= "," then error("expected a comma") end
        i = i + 1
      end
    elseif c == '"' then
      return parse_string(s, i)
    elseif string.sub(s, i, i + 3) == "true" then
      return true, i + 4
    elseif string.sub(s, i, i + 4) == "false" then
      return false, i + 5
    elseif string.sub(s, i, i + 3) == "null" then
      return nil, i + 4
    end
    return parse_number(s, i)
  end
  json_decode = function(s)
    if type(s) ~= "string" then return nil end
    local ok, value, i = pcall(parse, s, 1)
    if not ok or skip(s, i) <= #s then return nil end
    return value
  end
  local codes = { [8] = "\\b", [9] = "\\t", [10] = "\\n", [12] = "\\f", [13] = "\\r", [34] = '\\"', [92] = "\\\\" }
  local function encode_string(s)
    local out = {}
    for i = 1, #s do
      local byte = string.byte(s, i)
      out[i] = codes[byte] or (byte < 32 and string.format("\\u%04x", byte)) or string.char(byte)
    end
    return '"' .. table.concat(out) .. '"'
  end
  local function array_length(t)
    local meta = getmetatable(t)
    if type(meta) == "table" and meta.json_array then return meta.json_array end
    local count, last = 0, 0
    for key in pairs(t) do
      if type(key) ~= "number" or key < 1 or key ~= math.floor(key) then return nil end
      count = count + 1
      if key > last then last = key end
    end
    if count == 0 or last ~= count then return nil end
    return count
  end
  json_encode = function(value)
    local kind = type(value)
    if kind == "nil" then return "null" end
    if kind == "boolean" then return tostring(value) end
    if kind == "number" then
      if value ~= value or value == math.huge or value == -math.huge then return "null" end
      return text(value)
    end
    if kind ~= "table" then return encode_string(text(value)) end
    local parts = {}
    local length = array_length(value)
    if length then
      for i = 1, length do parts[i] = json_encode(value[i]) end
      return "[" .. table.concat(parts, ",") .. "]"
    end
    local entries = {}
    for key, item in pairs(value) do entries[#entries + 1] = { text(key), item } end
    table.sort(entries, function(a, b) return a[1] < b[1] end)
    for i, entry in ipairs(entries) do parts[i] = encode_string(entry[1]) .. ":" .. json_encode(entry[2]) end
    return "{" .. table.concat(parts, ",") .. "}"
  end
  json_get = function(value, path)
    for i = 1, #path do
      if type(value) ~= "table" then return nil end
      value = value[path[i]]
    end
    return value
  end
end`

const splitHelper = `local function split_part(s, separator, part)
  if separator == "" then
    if part == 1 then return s end
    return nil
  end
  local index, start = 1, 1
  while true do
    local found = string.find(s, separator, start, true)
    if index == part then
      if found then return string.sub(s, start, found - 1) end
      return string.sub(s, start)
    end
    if not found then return nil end
    index, start = index + 1, found + #separator
  end
end`

/** Characters (UTF-8 sequences) of a text: part of text and length count them, as the JavaScript counts code points. */
const charsHelper = String.raw`local function chars(s)
  local list = {}
  for c in string.gmatch(s, "[^\128-\191][\128-\191]*") do list[#list + 1] = c end
  return list
end
local function sub_chars(s, first, last)
  local list = chars(s)
  if last == nil or last > #list then last = #list end
  if first > last then return "" end
  return table.concat(list, "", first, last)
end`

const replaceHelper = `local function replace_plain(s, find, replacement)
  if find == "" then return s end
  local parts, start = {}, 1
  while true do
    local found = string.find(s, find, start, true)
    if not found then
      parts[#parts + 1] = string.sub(s, start)
      return table.concat(parts)
    end
    parts[#parts + 1] = string.sub(s, start, found - 1)
    parts[#parts + 1] = replacement
    start = found + #find
  end
end`

/** 16-bit words to a number; a table input is the words themselves. NaN gives nil. */
const registerHelper = `local function registers(kind, high_first, a, b)
  -- Not "a, b = a[1], a[2]": gopher-lua assigns a before it reads a[2].
  if type(a) == "table" then b = a[2] a = a[1] end
  if a == nil then return nil end
  local first = num(a) % 65536
  if kind == "uint16" then return first end
  if kind == "int16" then
    if first >= 32768 then return first - 65536 end
    return first
  end
  if b == nil then return nil end
  local second = num(b) % 65536
  local high, low = first, second
  if not high_first then high, low = second, first end
  local word = high * 65536 + low
  if kind == "uint32" then return word end
  if kind == "int32" then
    if word >= 2147483648 then return word - 4294967296 end
    return word
  end
  local sign = 1
  if word >= 2147483648 then sign, word = -1, word - 2147483648 end
  local exponent, mantissa = math.floor(word / 8388608), word % 8388608
  if exponent == 255 then
    if mantissa == 0 then return sign * math.huge end
    return nil
  end
  if exponent == 0 then return sign * mantissa * 2 ^ -149 end
  return sign * (1 + mantissa / 8388608) * 2 ^ (exponent - 127)
end`

/** Hex text (with or without 0x, up to 13 digits) to a number; anything else gives nil. */
const hexHelper = `local function hex(value)
  local digits = string.match(text(value), "^%s*(.-)%s*$")
  digits = (string.gsub(digits, "^0[xX]", ""))
  if #digits > 13 or not string.find(digits, "^%x+$") then return nil end
  return tonumber(digits, 16)
end`

/** A JSON path (`a.b[0].c`) as keys and zero-based indexes; `undefined` for a path it cannot read. */
export function parsePath (path: string): Array<string | number> | undefined {
  const segments: Array<string | number> = []
  const pattern = /\.?([^.[\]]+)|\[(\d+)\]/y
  let index = 0
  while (index < path.length) {
    pattern.lastIndex = index
    const match = pattern.exec(path)
    if (!match) {
      return undefined
    }
    segments.push(match[2] === undefined ? match[1]! : Number(match[2]))
    index = pattern.lastIndex
  }
  return segments
}

const arithmetic: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/' }
const comparisons: Record<string, string> = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '==': '==', '~=': '~=' }

function operator (table: Record<string, string>, value: string): string {
  const found = Object.hasOwn(table, value) ? table[value] : undefined
  if (found === undefined) {
    throw new TypeError(`${JSON.stringify(value)} is no operator of the blocks`)
  }
  return found
}

function literal (value: number | boolean | string): string {
  if (typeof value === 'number') {
    return luaNumber(value)
  }
  return typeof value === 'boolean' ? String(value) : luaString(value)
}

function scaled (factor: number, offset: number): string {
  const product = factor === 1 ? 'num(value)' : `num(value) * ${luaNumber(factor)}`
  return offset === 0 ? product : `${product} + ${luaNumber(offset)}`
}

const aggregates = {
  sum: (values: string[]) => values.map(value => `num(${value})`).join(' + '),
  mean: (values: string[]) => `(${values.map(value => `num(${value})`).join(' + ')}) / ${values.length}`,
  min: (values: string[]) => `math.min(${values.map(value => `num(${value})`).join(', ')})`,
  max: (values: string[]) => `math.max(${values.map(value => `num(${value})`).join(', ')})`,
  all: (values: string[]) => values.map(value => `${value} == true`).join(' and '),
  any: (values: string[]) => values.map(value => `${value} == true`).join(' or '),
  countTrue: (values: string[]) => values.map(value => `(${value} == true and 1 or 0)`).join(' + '),
}

/** The helpers each block needs besides `num` and `text`. */
function helpersOf (block: Block): string[] {
  switch (block.op) {
    case 'jsonParse':
    case 'jsonGet':
    case 'jsonObject':
    case 'jsonWrite': { return ['json'] }
    case 'split': { return ['split'] }
    case 'substring':
    case 'length': { return ['chars'] }
    case 'replace': { return ['replace'] }
    case 'registers': { return ['registers'] }
    case 'hex': { return ['hex'] }
    // The user's code may return tables and use the JSON helpers, as it does in the editor's test.
    case 'lua': { return ['json'] }
    default: { return [] }
  }
}

/**
 * The Lua statements of a block, which change the local `value` (its first
 * input, or nil). `inputs` are the names of its wired inputs, by position.
 */
function statements (block: Block, inputs: Array<string | undefined>): string[] {
  const second = inputs[1]
  switch (block.op) {
    case 'constant': { return [`value = ${literal(block.value)}`] }
    case 'aggregate': {
      const wired = inputs.filter((input): input is string => input !== undefined)
      if (wired.length === 0) {
        return ['value = nil']
      }
      return block.fn === 'maxDeviation'
        ? [`local mean = ${aggregates.mean(wired)}`, `value = math.max(${wired.map(value => `math.abs(num(${value}) - mean)`).join(', ')})`]
        : [`value = ${aggregates[block.fn](wired)}`]
    }
    case 'linear': { return [`value = ${scaled(block.factor, block.offset)}`] }
    case 'arithmetic': { return [`value = num(value) ${operator(arithmetic, block.operator)} num(${second ?? luaNumber(block.value)})`] }
    case 'unit': {
      const factors = conversion(block.from, block.to)
      return factors
        ? [`value = ${scaled(factors.factor, factors.offset)} -- ${commentText(block.from)} to ${commentText(block.to)}`]
        : [`value = nil -- ${commentText(block.from)} cannot be converted to ${commentText(block.to)}`]
    }
    case 'round': {
      // `1e…` is a float in every Lua, so a large whole value does not overflow the integers of Lua 5.3 and later.
      const scale = `1e${Math.max(0, Math.min(10, Math.trunc(block.digits)))}`
      return [`value = math.floor(num(value) * ${scale} + 0.5) / ${scale}`]
    }
    case 'clamp': {
      return [
        ...(block.min === undefined ? [] : [`if num(value) < ${luaNumber(block.min)} then value = ${luaNumber(block.min)} end`]),
        ...(block.max === undefined ? [] : [`if num(value) > ${luaNumber(block.max)} then value = ${luaNumber(block.max)} end`]),
      ]
    }
    case 'abs': { return ['value = math.abs(num(value))'] }
    case 'compare': {
      const op = operator(comparisons, block.operator)
      const operand = second ?? luaNumber(block.value)
      // Equality compares as it is; an order compares numbers.
      return op === '==' || op === '~=' ? [`value = value ${op} ${operand}`] : [`value = num(value) ${op} num(${operand})`]
    }
    case 'not': { return ['value = not value'] }
    case 'map': {
      // Keys compare as text, so 1, 1.0 and "1" all match "1".
      if (block.entries.length === 0) {
        return block.fallback === undefined ? [] : [`value = ${luaString(block.fallback)}`]
      }
      const lines = ['local key = text(value)']
      for (const [index, entry] of block.entries.entries()) {
        lines.push(`${index === 0 ? 'if' : 'elseif'} key == ${luaString(entry.from)} then value = ${luaString(entry.to)}`)
      }
      if (block.fallback !== undefined) {
        lines.push(`else value = ${luaString(block.fallback)}`)
      }
      lines.push('end')
      return lines
    }
    case 'convert': {
      if (block.to === 'number') {
        return ['value = tonumber(value)']
      }
      return block.to === 'string' ? ['value = text(value)'] : ['value = value == true or value == "true" or (type(value) == "number" and value ~= 0)']
    }
    default: { return textStatements(block, inputs) }
  }
}

/** The statements of JSON, text, register, logic and function blocks. */
function textStatements (block: Block, inputs: Array<string | undefined>): string[] {
  const second = inputs[1]
  switch (block.op) {
    case 'jsonParse': { return ['if type(value) ~= "table" then value = json_decode(text(value)) end'] }
    case 'jsonGet': {
      const path = parsePath(block.path)
      if (!path) {
        return ['value = nil -- the path cannot be read']
      }
      return path.length === 0 ? [] : [`value = json_get(value, { ${path.map(segment => (typeof segment === 'number' ? luaNumber(segment + 1) : luaString(segment))).join(', ')} })`]
    }
    case 'jsonObject': {
      const lines = ['value = {}']
      for (const [index, key] of block.keys.entries()) {
        if (inputs[index] !== undefined) {
          lines.push(`if ${inputs[index]} ~= nil then value[${luaString(key)}] = ${inputs[index]} end`)
        }
      }
      return lines
    }
    case 'jsonWrite': { return ['value = json_encode(value)'] }
    case 'format': {
      // The inputs in a table, not as upvalues of the callback: Lua 5.1 allows 60 upvalues.
      const args = inputs.map(input => input ?? 'nil').join(', ')
      return [`local args = { ${args} }`, `value = (string.gsub(${luaString(block.template)}, "{(%d+)}", function(k) local arg = args[tonumber(k)] if arg ~= nil then return text(arg) end return nil end))`]
    }
    case 'substring': {
      const last = block.length === undefined ? 'nil' : luaNumber(block.start + block.length - 1)
      return [`value = sub_chars(text(value), ${luaNumber(block.start)}, ${last})`]
    }
    case 'split': { return [`value = split_part(text(value), ${luaString(block.separator)}, ${luaNumber(block.part)})`] }
    case 'trim': { return ['value = string.match(text(value), "^%s*(.-)%s*$")'] }
    // ASCII letters only, as in the JavaScript: gopher-lua's `string.upper` also changes others.
    case 'case': {
      return [block.to === 'upper'
        ? 'value = (string.gsub(text(value), "[a-z]+", string.upper))'
        : 'value = (string.gsub(text(value), "[A-Z]+", string.lower))']
    }
    case 'textTest': {
      const needle = second === undefined ? luaString(block.text) : `text(${second})`
      const test = {
        contains: 'string.find(s, needle, 1, true) ~= nil',
        startsWith: 'string.sub(s, 1, #needle) == needle',
        endsWith: 'needle == "" or string.sub(s, -#needle) == needle',
      }[block.test]
      return [`local s, needle = text(value), ${needle}`, `value = ${test}`]
    }
    case 'replace': { return [`value = replace_plain(text(value), ${luaString(block.find)}, ${luaString(block.with)})`] }
    case 'length': { return ['value = #chars(text(value))'] }
    case 'registers': { return [`value = registers(${luaString(block.type)}, ${block.order === 'high'}, value, ${second ?? 'nil'})`] }
    case 'bit': { return [`value = math.floor(num(value) / 2 ^ ${block.bit}) % 2 == 1`] }
    case 'hex': { return ['value = hex(value)'] }
    case 'ifElse': { return [`if value ~= false then value = ${second ?? 'nil'} else value = ${inputs[2] ?? 'nil'} end`] }
    case 'default': { return [`if value == nil then value = ${second ?? literal(block.value)} end`] }
    case 'lua': {
      // The code is the body of a function of in1, in2, …, in one statement: nodeLines indents only its first line, so long strings in the code keep their text.
      const parameters = inputs.map((_, position) => `in${position + 1}`).join(', ')
      return [`value = (function (${parameters})\n${block.code}\nend)(${inputs.map(input => input ?? 'nil').join(', ')})`]
    }
    default: { return [] }
  }
}

function refExpression (ref: Ref, index: Map<string, number>): string {
  return 'source' in ref ? `sources[${luaString(ref.source)}]` : `v[${index.get(ref.node)}]`
}

/** Lua for one node: its inputs, the check that they have values, its statements and its result. */
function nodeLines (node: FlowNode, index: Map<string, number>, trace: boolean): string[] {
  const count = inputCount(node)
  const names: Array<string | undefined> = []
  const reads: Array<[string, string]> = []
  const guards: string[] = []
  let unwiredRequired = false
  for (let position = 0; position < count; position++) {
    const ref = node.inputs[position] ?? null
    if (!ref) {
      names.push(undefined)
      unwiredRequired ||= !inputOptional(node.block, position, false)
      continue
    }
    const name = `in${position + 1}`
    names.push(name)
    reads.push([name, refExpression(ref, index)])
    if (!inputOptional(node.block, position, true)) {
      guards.push(`${name} ~= nil`)
    }
  }
  const lines = [`  -- ${node.id}: ${node.block.op}`]
  if (unwiredRequired) {
    return [...lines, '  -- an input is not wired']
  }
  lines.push('  do')
  if (reads.length > 0) {
    lines.push(`    local ${reads.map(([name]) => name).join(', ')} = ${reads.map(([, expression]) => expression).join(', ')}`)
  }
  const body = [`local value = ${names[0] ?? 'nil'}`, ...statements(node.block, names), `v[${index.get(node.id)}] = value`]
  if (trace) {
    body.push(`trace[${luaString(node.id)}] = traced(value)`)
  }
  if (guards.length > 0) {
    lines.push(`    if ${guards.join(' and ')} then`, ...body.map(line => `      ${line}`), '    end')
  } else {
    lines.push(...body.map(line => `    ${line}`))
  }
  lines.push('  end')
  return lines
}

/** The code of a flow, and the lines (from 1, first and last) each node's code takes in it. */
function generate (graph: FlowGraph, options: { trace?: boolean }): { code: string, ranges: Map<string, [number, number]> } {
  const ordered = orderNodes(graph)
  if (!ordered) {
    throw new TypeError('The blocks form a cycle')
  }
  const index = new Map(ordered.map((node, position) => [node.id, position + 1]))
  const needs = new Set(ordered.flatMap(node => helpersOf(node.block)))
  if (options.trace) {
    needs.add('json')
  }
  const lines = ['-- Generated from blocks by BaSyx Studio. Changing the code here leaves the blocks.', baseHelpers]
  if (needs.has('json')) {
    lines.push(jsonHelpers)
  }
  for (const [name, helper] of [['split', splitHelper], ['chars', charsHelper], ['replace', replaceHelper], ['registers', registerHelper], ['hex', hexHelper]] as const) {
    if (needs.has(name)) {
      lines.push(helper)
    }
  }
  lines.push('function aimc_main(sources)', '  local v, result = {}, {}')
  if (options.trace) {
    lines.push('  local trace = {}', '  local function traced(value) if type(value) == "table" then return json_encode(value) end return value end')
  }
  // An entry may hold several lines (helpers, a function block's code).
  const lineCount = (entries: string[]) => entries.join('\n').split('\n').length
  const ranges = new Map<string, [number, number]>()
  for (const node of ordered) {
    const own = nodeLines(node, index, !!options.trace)
    const first = lineCount(lines) + 1
    lines.push(...own)
    ranges.set(node.id, [first, first + lineCount(own) - 1])
  }
  for (const output of graph.outputs) {
    if (!output.from) {
      continue
    }
    lines.push(`  -- ${commentText(output.sinkId)}`, '  do', `    local value = ${refExpression(output.from, index)}`)
    // A table (an object or array) is written as its JSON.
    if (needs.has('json')) {
      lines.push('    if type(value) == "table" then value = json_encode(value) end')
    }
    lines.push(`    if value ~= nil then result[${luaString(output.sinkId)}] = value end`, '  end')
  }
  lines.push(options.trace ? '  return result, trace' : '  return result', 'end', '')
  return { code: lines.join('\n'), ranges }
}

/**
 * The code of a flow, without the header. With `trace`, `aimc_main` also
 * returns each node's value (tables as JSON) for the editor's test.
 */
export function flowToLua (graph: FlowGraph, options: { trace?: boolean } = {}): string {
  return generate(graph, options).code
}

/** The node whose code holds `line` of `flowToLua(graph, options)`, where a run failed; none for the helpers and targets. */
export function nodeAtLine (graph: FlowGraph, line: number, options: { trace?: boolean } = {}): string | undefined {
  for (const [id, [first, last]] of generate(graph, options).ranges) {
    if (line >= first && line <= last) {
      return id
    }
  }
  return undefined
}

/**
 * A script that compiles a function block's code on its own, its first line
 * on line 2, for the editor's check while it is typed. The code is not
 * called; only code that closes the function itself and opens another could
 * run when the script loads, in the same sandbox as the test.
 */
export function functionCheck (code: string, inputs: number): string {
  const parameters = Array.from({ length: inputs }, (_, position) => `in${position + 1}`).join(', ')
  return `local check = function (${parameters})\n${code}\nend\nfunction aimc_main() return {} end\n`
}

/** The script of a flow: the graph in the header, then its Lua. */
export function compileFlow (graph: FlowGraph): string {
  return withHeader(graph, flowToLua(graph))
}

/** The generators by revision (`generatorRevision`), each with the code it writes for a graph. */
const generators: Record<number, (graph: FlowGraph) => string> = { [generatorRevision]: graph => flowToLua(graph) }

/**
 * The graph of a script with a header, and whether the code below it is
 * still what the graph's generator wrote (`edited` when not). Version 2
 * names its generator's revision; version 1 is Studio 0.3.0's chains. The
 * code is compared with the generator's output, not with a hash, which
 * anyone can write: the blocks shown are what runs. `undefined` for a script
 * without a header, with one that is not exactly this editor's, or from a
 * newer generator.
 */
export function readFlow (script: string): { graph: FlowGraph, edited: boolean } | undefined {
  // A script whose line ends were changed to CRLF keeps its blocks.
  const normalized = script.replaceAll('\r\n', '\n')
  const match = /^--\[(=+)\[ basyx-studio-blocks\/(?:1 hash=[\da-f]{8}|2 rev=(\d{1,6}))\n([\s\S]*?)\n\]\1\]\n/.exec(normalized)
  if (!match) {
    return undefined
  }
  const code = normalized.slice(match[0].length)
  // The comment comes with the content, from anyone: a graph that is not
  // exactly this editor's counts as Lua, so its text never reaches code.
  try {
    const parsed: unknown = JSON.parse(match[3]!)
    if (match[2] === undefined) {
      if (!isBlockGraph(parsed)) {
        return undefined
      }
      const graph = fromChains(parsed)
      return isFlowGraph(graph) ? { graph, edited: code !== chainsToLua(parsed) } : undefined
    }
    const generate = generators[Number(match[2])]
    if (!generate || !isFlowGraph(parsed)) {
      return undefined
    }
    return { graph: parsed, edited: code !== generate(parsed) }
  } catch {
    return undefined
  }
}

/** The blocks of a transformation, while its code is what they compile to. */
export function blocksOf (script: string | undefined): FlowGraph | undefined {
  const read = script === undefined ? undefined : readFlow(script)
  return read && !read.edited ? read.graph : undefined
}
