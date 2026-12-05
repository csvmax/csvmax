// Workers refuse to make code from strings (eval, new Function) while a request runs, and AlaSQL compiles
// every query into JavaScript functions with new Function. This is a stand-in for the Function constructor:
// it parses the source with acorn and compiles it into closures, so AlaSQL's generated code runs without
// eval. sql.ts swaps it in for globalThis.Function only while a query runs, synchronously, and puts the real
// one back before anything else can run.
//
// It covers the JavaScript AlaSQL generates (and a little more): var/let/const, functions and arrows,
// if/for/for-in/for-of/while/switch/try, and every expression form but classes, generators, async,
// labels and getters/setters, which throw when compiled. Block-scoped names get their own slot, but a
// loop shares one binding across iterations. Code only sees the globals in GLOBALS; it can't reach
// fetch, the bindings or globalThis.

import { parse } from 'acorn'

// a signal: NORMAL, BREAK, CONTINUE or RETURN; the returned value is in f.a.r

const NORMAL = 0
const BREAK = 1
const CONTINUE = 2
const RETURN = 3

/** The globals generated code may use. Anything else is a ReferenceError. */
const GLOBALS = Object.assign(Object.create(null), {
  undefined,
  NaN,
  Infinity,
  Math,
  JSON,
  Object,
  Array,
  String,
  Number,
  Boolean,
  Date,
  RegExp,
  Error,
  TypeError,
  RangeError,
  Symbol,
  Map,
  Set,
  isNaN,
  isFinite,
  parseInt,
  parseFloat,
  encodeURIComponent,
  decodeURIComponent,
})

/** Undeclared names the code assigned to, as sloppy-mode code makes globals of them. clearSloppy empties it. */
let SLOPPY = Object.create(null)

/** Forget the values code left in undeclared names, so none outlive a query. */
export function clearSloppy() {
  SLOPPY = Object.create(null)
}

class Unsupported extends Error {}

/** A function's compile-time scope: names to slots in its frame, with block scopes inside it. */
class FnScope {
  count = 1 // slot 0 holds the returned value
  blocks = [new Map()]
  usesArguments = false
  parent
  arrow
  constructor(parent, arrow) {
    this.parent = parent
    this.arrow = arrow
  }
  declare(name, block = false) {
    const map = block ? this.blocks[this.blocks.length - 1] : this.blocks[0]
    let slot = map.get(name)
    if (slot === undefined) map.set(name, (slot = this.count++))
    return slot
  }
  find(name) {
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const slot = this.blocks[i].get(name)
      if (slot !== undefined) return slot
    }
    return undefined
  }
}

function resolve(scope, name) {
  let depth = 0
  for (let s = scope; s; s = s.parent, depth++) {
    const slot = s.find(name)
    if (slot !== undefined) return { depth, slot }
  }
  return null
}

const frameAt = (f, depth) => {
  while (depth--) f = f.p
  return f
}

/** The nearest non-arrow function's depth, for this and arguments. */
function thisDepth(scope) {
  let depth = 0
  for (let s = scope; s && s.arrow; s = s.parent) depth++
  return depth
}

// --- Hoisting -------------------------------------------------------------

/** Declares a function body's var names and function declarations, not looking into nested functions. */
function hoist(node, scope) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) return node.forEach((n) => hoist(n, scope))
  switch (node.type) {
    case 'VariableDeclaration':
      if (node.kind === 'var') for (const d of node.declarations) patternNames(d.id).forEach((n) => scope.declare(n))
      return node.declarations.forEach((d) => hoist(d.init, scope))
    case 'FunctionDeclaration':
      scope.declare(node.id.name)
      return
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return
    case 'Identifier':
      if (node.name === 'arguments') scope.usesArguments = true
      return
  }
  for (const key in node) {
    if (key !== 'type' && key !== 'start' && key !== 'end') hoist(node[key], scope)
  }
}

function patternNames(p) {
  switch (p.type) {
    case 'Identifier':
      return [p.name]
    case 'ArrayPattern':
      return p.elements.filter(Boolean).flatMap(patternNames)
    case 'ObjectPattern':
      return p.properties.flatMap((q) => patternNames(q.type === 'RestElement' ? q.argument : q.value))
    case 'AssignmentPattern':
      return patternNames(p.left)
    case 'RestElement':
      return patternNames(p.argument)
  }
  throw new Unsupported(`pattern ${p.type}`)
}

// --- Statements -------------------------------------------------------------

function compileBlock(body, scope, newBlock = true) {
  if (newBlock) scope.blocks.push(new Map())
  // let, const and function declarations are known throughout the block.
  for (const s of body) {
    if (s.type === 'VariableDeclaration' && s.kind !== 'var') for (const d of s.declarations) patternNames(d.id).forEach((n) => scope.declare(n, true))
  }
  const fns = body
    .filter((s) => s.type === 'FunctionDeclaration')
    .map((s) => {
      const slot = scope.find(s.id.name)
      const make = compileFunction(s, scope)
      return (f) => (f.v[slot] = make(f))
    })
  const list = body.filter((s) => s.type !== 'FunctionDeclaration').map((s) => compileStmt(s, scope))
  if (newBlock) scope.blocks.pop()
  const n = list.length
  if (!fns.length && n === 1) return list[0]
  return (f) => {
    for (let i = 0; i < fns.length; i++) fns[i](f)
    for (let i = 0; i < n; i++) {
      const s = list[i](f)
      if (s) return s
    }
    return NORMAL
  }
}

function compileStmt(node, scope) {
  switch (node.type) {
    case 'ExpressionStatement': {
      const e = compileExpr(node.expression, scope)
      return (f) => (e(f), NORMAL)
    }
    case 'VariableDeclaration': {
      const parts = node.declarations
        .map((d) => {
          if (!d.init) {
            // var x; keeps x. let x; is undefined.
            if (node.kind === 'var') return null
            return assigner(d.id, scope, () => undefined)
          }
          return assigner(d.id, scope, compileExpr(d.init, scope))
        })
        .filter(Boolean)
      return (f) => {
        for (let i = 0; i < parts.length; i++) parts[i](f)
        return NORMAL
      }
    }
    case 'ReturnStatement': {
      const e = node.argument ? compileExpr(node.argument, scope) : () => undefined
      return (f) => ((f.v[0] = e(f)), RETURN)
    }
    case 'IfStatement': {
      const test = compileExpr(node.test, scope)
      const yes = compileStmt(node.consequent, scope)
      const no = node.alternate ? compileStmt(node.alternate, scope) : null
      return no ? (f) => (test(f) ? yes(f) : no(f)) : (f) => (test(f) ? yes(f) : NORMAL)
    }
    case 'BlockStatement':
      return compileBlock(node.body, scope)
    case 'EmptyStatement':
      return () => NORMAL
    case 'ForStatement': {
      scope.blocks.push(new Map())
      if (node.init?.type === 'VariableDeclaration' && node.init.kind !== 'var') {
        for (const d of node.init.declarations) patternNames(d.id).forEach((n) => scope.declare(n, true))
      }
      const init = node.init ? (node.init.type === 'VariableDeclaration' ? compileStmt(node.init, scope) : exprStmt(compileExpr(node.init, scope))) : null
      const test = node.test ? compileExpr(node.test, scope) : null
      const update = node.update ? compileExpr(node.update, scope) : null
      const body = compileStmt(node.body, scope)
      scope.blocks.pop()
      return (f) => {
        if (init) init(f)
        for (; !test || test(f); update && update(f)) {
          const s = body(f)
          if (s === BREAK) break
          if (s === RETURN) return s
        }
        return NORMAL
      }
    }
    case 'ForInStatement':
    case 'ForOfStatement': {
      scope.blocks.push(new Map())
      let left = node.left
      if (left.type === 'VariableDeclaration') {
        if (left.kind !== 'var') patternNames(left.declarations[0].id).forEach((n) => scope.declare(n, true))
        left = left.declarations[0].id
      }
      let current
      const assign = assigner(left, scope, () => current)
      const right = compileExpr(node.right, scope)
      const body = compileStmt(node.body, scope)
      scope.blocks.pop()
      const of = node.type === 'ForOfStatement'
      return (f) => {
        const target = right(f)
        let items
        if (of) items = target
        else {
          const keys = []
          if (target != null) for (const k in target) keys.push(k)
          items = keys
        }
        for (const item of items) {
          current = item
          assign(f)
          const s = body(f)
          if (s === BREAK) break
          if (s === RETURN) return s
        }
        return NORMAL
      }
    }
    case 'WhileStatement':
    case 'DoWhileStatement': {
      const test = compileExpr(node.test, scope)
      const body = compileStmt(node.body, scope)
      const first = node.type === 'DoWhileStatement'
      return (f) => {
        for (let go = first || test(f); go; go = test(f)) {
          const s = body(f)
          if (s === BREAK) break
          if (s === RETURN) return s
        }
        return NORMAL
      }
    }
    case 'BreakStatement':
    case 'ContinueStatement':
      if (node.label) throw new Unsupported('labels')
      return node.type === 'BreakStatement' ? () => BREAK : () => CONTINUE
    case 'ThrowStatement': {
      const e = compileExpr(node.argument, scope)
      return (f) => {
        throw e(f)
      }
    }
    case 'TryStatement': {
      const block = compileStmt(node.block, scope)
      let handler = null
      let param = null
      let caught
      if (node.handler) {
        scope.blocks.push(new Map())
        if (node.handler.param) {
          patternNames(node.handler.param).forEach((n) => scope.declare(n, true))
          param = assigner(node.handler.param, scope, () => caught)
        }
        handler = compileStmt(node.handler.body, scope)
        scope.blocks.pop()
      }
      const finalizer = node.finalizer ? compileStmt(node.finalizer, scope) : null
      return (f) => {
        try {
          return block(f)
        } catch (e) {
          if (!handler) throw e
          caught = e
          param?.(f)
          return handler(f)
        } finally {
          if (finalizer) {
            const s = finalizer(f)
            // A return in finally wins, as in JavaScript.
            if (s) return s
          }
        }
      }
    }
    case 'SwitchStatement': {
      const disc = compileExpr(node.discriminant, scope)
      scope.blocks.push(new Map())
      const cases = node.cases.map((c) => ({ test: c.test ? compileExpr(c.test, scope) : null, body: compileBlock(c.consequent, scope, false) }))
      scope.blocks.pop()
      return (f) => {
        const v = disc(f)
        let start = cases.findIndex((c) => c.test && c.test(f) === v)
        if (start < 0) start = cases.findIndex((c) => !c.test)
        if (start < 0) return NORMAL
        for (let i = start; i < cases.length; i++) {
          const s = cases[i].body(f)
          if (s === BREAK) return NORMAL
          if (s) return s
        }
        return NORMAL
      }
    }
    case 'FunctionDeclaration':
      // Hoisted by compileBlock.
      return () => NORMAL
  }
  throw new Unsupported(node.type)
}

const exprStmt = (e) => (f) => (e(f), NORMAL)

// --- Assignment targets ------------------------------------------------------

/** Writes a value to a name or member: (f, value) => value. */
function writer(target, scope) {
  if (target.type === 'Identifier') {
    const at = resolve(scope, target.name)
    if (!at) {
      // Sloppy mode: AlaSQL's code assigns to undeclared temporaries (__alasql_tmp).
      const name = target.name
      return (_f, v) => (SLOPPY[name] = v)
    }
    const { depth, slot } = at
    if (depth === 0) return (f, v) => (f.v[slot] = v)
    if (depth === 1) return (f, v) => (f.p.v[slot] = v)
    return (f, v) => (frameAt(f, depth).v[slot] = v)
  }
  if (target.type === 'MemberExpression') {
    const obj = compileExpr(target.object, scope)
    if (!target.computed) {
      const key = target.property.name
      return (f, v) => (obj(f)[key] = v)
    }
    const key = compileExpr(target.property, scope)
    return (f, v) => {
      const o = obj(f)
      return (o[key(f)] = v)
    }
  }
  throw new Unsupported(`assignment to ${target.type}`)
}

/** An expression that assigns value() to a pattern (a name, member, or destructuring). */
function assigner(pattern, scope, value) {
  if (pattern.type === 'Identifier' || pattern.type === 'MemberExpression') {
    const write = writer(pattern, scope)
    return (f) => write(f, value(f))
  }
  if (pattern.type === 'AssignmentPattern') {
    const fallback = compileExpr(pattern.right, scope)
    return assigner(pattern.left, scope, (f) => {
      const v = value(f)
      return v === undefined ? fallback(f) : v
    })
  }
  if (pattern.type === 'ArrayPattern') {
    let items = []
    const parts = pattern.elements
      .map((el, i) => {
        if (!el) return null
        if (el.type === 'RestElement') return assigner(el.argument, scope, () => items.slice(i))
        return assigner(el, scope, () => items[i])
      })
      .filter(Boolean)
    return (f) => {
      const v = value(f)
      items = [...v]
      for (const p of parts) p(f)
      return v
    }
  }
  if (pattern.type === 'ObjectPattern') {
    let obj
    const used = []
    const parts = pattern.properties.map((prop) => {
      if (prop.type === 'RestElement') {
        return assigner(prop.argument, scope, (f) => {
          const out = { ...obj }
          for (const k of used) delete out[k(f)]
          return out
        })
      }
      const key = prop.computed ? compileExpr(prop.key, scope) : () => prop.key.name ?? prop.key.value
      used.push(key)
      return assigner(prop.value, scope, (f) => obj[key(f)])
    })
    return (f) => {
      obj = value(f)
      for (const p of parts) p(f)
      return obj
    }
  }
  throw new Unsupported(`pattern ${pattern.type}`)
}

// --- Expressions ------------------------------------------------------------

const BINARY = {
  '==': (a, b) => a == b,
  '!=': (a, b) => a != b,
  '===': (a, b) => a === b,
  '!==': (a, b) => a !== b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a % b,
  '**': (a, b) => a ** b,
  '&': (a, b) => a & b,
  '|': (a, b) => a | b,
  '^': (a, b) => a ^ b,
  '<<': (a, b) => a << b,
  '>>': (a, b) => a >> b,
  '>>>': (a, b) => a >>> b,
  in: (a, b) => a in b,
  instanceof: (a, b) => a instanceof b,
}

function compileExprs(nodes, scope) {
  const parts = nodes.map((n) =>
    n.type === 'SpreadElement' ? { spread: true, e: compileExpr(n.argument, scope) } : { spread: false, e: compileExpr(n, scope) },
  )
  if (parts.every((p) => !p.spread)) {
    const es = parts.map((p) => p.e)
    const n = es.length
    if (n === 0) return () => []
    if (n === 1) return (f) => [es[0](f)]
    if (n === 2) return (f) => [es[0](f), es[1](f)]
    return (f) => {
      const out = new Array(n)
      for (let i = 0; i < n; i++) out[i] = es[i](f)
      return out
    }
  }
  return (f) => {
    const out = []
    for (const p of parts) {
      if (p.spread) out.push(...p.e(f))
      else out.push(p.e(f))
    }
    return out
  }
}

function compileExpr(node, scope) {
  switch (node.type) {
    case 'Literal': {
      if (node.regex) {
        const { pattern, flags } = node.regex
        return () => new RegExp(pattern, flags)
      }
      const v = node.value
      return () => v
    }
    case 'Identifier': {
      const name = node.name
      if (name === 'arguments' && !resolve(scope, name)) {
        const depth = thisDepth(scope)
        return (f) => frameAt(f, depth).a.args
      }
      const at = resolve(scope, name)
      if (at) {
        const { depth, slot } = at
        if (depth === 0) return (f) => f.v[slot]
        if (depth === 1) return (f) => f.p.v[slot]
        if (depth === 2) return (f) => f.p.p.v[slot]
        return (f) => frameAt(f, depth).v[slot]
      }
      if (name in GLOBALS) {
        const v = GLOBALS[name]
        return () => v
      }
      return () => {
        if (name in SLOPPY) return SLOPPY[name]
        throw new ReferenceError(`${name} is not defined`)
      }
    }
    case 'ThisExpression': {
      const depth = thisDepth(scope)
      if (depth === 0) return (f) => f.t
      return (f) => frameAt(f, depth).t
    }
    case 'TemplateLiteral': {
      const quasis = node.quasis.map((q) => q.value.cooked)
      const exprs = node.expressions.map((e) => compileExpr(e, scope))
      return (f) => {
        let s = quasis[0]
        for (let i = 0; i < exprs.length; i++) s += String(exprs[i](f)) + quasis[i + 1]
        return s
      }
    }
    case 'ArrayExpression': {
      if (node.elements.some((e) => e === null)) throw new Unsupported('array holes')
      return compileExprs(node.elements, scope)
    }
    case 'ObjectExpression': {
      const props = node.properties.map((p) => {
        if (p.type === 'SpreadElement') return { spread: compileExpr(p.argument, scope) }
        if (p.kind !== 'init') throw new Unsupported('getters and setters')
        const key = p.computed
          ? compileExpr(p.key, scope)
          : (() => {
              const k = p.key.type === 'Identifier' ? p.key.name : String(p.key.value)
              return () => k
            })()
        const value =
          p.value.type === 'FunctionExpression' || p.value.type === 'ArrowFunctionExpression' || !p.shorthand
            ? compileExpr(p.value, scope)
            : compileExpr(p.key, scope)
        return { key, value }
      })
      return (f) => {
        const o = {}
        for (const p of props) {
          if (p.spread) Object.assign(o, p.spread(f))
          else o[p.key(f)] = p.value(f)
        }
        return o
      }
    }
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return compileFunction(node, scope)
    case 'UnaryExpression': {
      const op = node.operator
      if (op === 'typeof' && node.argument.type === 'Identifier' && !resolve(scope, node.argument.name) && !(node.argument.name in GLOBALS)) {
        const name = node.argument.name
        return () => (name in SLOPPY ? typeof SLOPPY[name] : 'undefined')
      }
      if (op === 'delete') {
        const arg = node.argument
        if (arg.type !== 'MemberExpression') return () => true
        const obj = compileExpr(arg.object, scope)
        const key = arg.computed ? compileExpr(arg.property, scope) : () => arg.property.name
        return (f) => delete obj(f)[key(f)]
      }
      const a = compileExpr(node.argument, scope)
      switch (op) {
        case '!':
          return (f) => !a(f)
        case '-':
          return (f) => -a(f)
        case '+':
          return (f) => +a(f)
        case '~':
          return (f) => ~a(f)
        case 'typeof':
          return (f) => typeof a(f)
        case 'void':
          return (f) => void a(f)
      }
      throw new Unsupported(`operator ${op}`)
    }
    case 'BinaryExpression': {
      const a = compileExpr(node.left, scope)
      const b = compileExpr(node.right, scope)
      // The common ones inline, without a call through the table.
      switch (node.operator) {
        case '==':
          return (f) => a(f) == b(f)
        case '===':
          return (f) => a(f) === b(f)
        case '!==':
          return (f) => a(f) !== b(f)
        case '!=':
          return (f) => a(f) != b(f)
        case '<':
          return (f) => a(f) < b(f)
        case '>':
          return (f) => a(f) > b(f)
        case '+':
          return (f) => a(f) + b(f)
      }
      const op = BINARY[node.operator]
      if (!op) throw new Unsupported(`operator ${node.operator}`)
      return (f) => op(a(f), b(f))
    }
    case 'LogicalExpression': {
      const a = compileExpr(node.left, scope)
      const b = compileExpr(node.right, scope)
      if (node.operator === '&&') return (f) => a(f) && b(f)
      if (node.operator === '||') return (f) => a(f) || b(f)
      return (f) => a(f) ?? b(f)
    }
    case 'ConditionalExpression': {
      const test = compileExpr(node.test, scope)
      const yes = compileExpr(node.consequent, scope)
      const no = compileExpr(node.alternate, scope)
      return (f) => (test(f) ? yes(f) : no(f))
    }
    case 'SequenceExpression': {
      const es = node.expressions.map((e) => compileExpr(e, scope))
      const n = es.length
      return (f) => {
        let v
        for (let i = 0; i < n; i++) v = es[i](f)
        return v
      }
    }
    case 'AssignmentExpression': {
      const op = node.operator
      if (op === '=') {
        if (node.left.type === 'Identifier' || node.left.type === 'MemberExpression') {
          const write = writer(node.left, scope)
          const value = compileExpr(node.right, scope)
          return (f) => write(f, value(f))
        }
        return assigner(node.left, scope, compileExpr(node.right, scope))
      }
      const read = compileExpr(node.left, scope)
      const write = writer(node.left, scope)
      const value = compileExpr(node.right, scope)
      if (op === '||=') return (f) => read(f) || write(f, value(f))
      if (op === '&&=') return (f) => read(f) && write(f, value(f))
      if (op === '??=') return (f) => read(f) ?? write(f, value(f))
      const bin = BINARY[op.slice(0, -1)]
      if (!bin) throw new Unsupported(`operator ${op}`)
      // A member target's object and key are evaluated twice; generated code only has plain ones.
      return (f) => write(f, bin(read(f), value(f)))
    }
    case 'UpdateExpression': {
      const read = compileExpr(node.argument, scope)
      const write = writer(node.argument, scope)
      const d = node.operator === '++' ? 1 : -1
      if (node.prefix) return (f) => write(f, +read(f) + d)
      return (f) => {
        const old = +read(f)
        write(f, old + d)
        return old
      }
    }
    case 'MemberExpression': {
      const obj = compileExpr(node.object, scope)
      const optional = node.optional
      if (!node.computed) {
        const key = node.property.name
        if (optional) return (f) => obj(f)?.[key]
        return (f) => obj(f)[key]
      }
      const key = compileExpr(node.property, scope)
      if (optional) return (f) => obj(f)?.[key(f)]
      return (f) => obj(f)[key(f)]
    }
    case 'ChainExpression':
      return compileExpr(node.expression, scope)
    case 'CallExpression': {
      const args = compileExprs(node.arguments, scope)
      const callee = node.callee
      if (callee.type === 'MemberExpression') {
        const obj = compileExpr(callee.object, scope)
        const key = callee.computed
          ? compileExpr(callee.property, scope)
          : (() => {
              const k = callee.property.name
              return () => k
            })()
        const optional = node.optional || callee.optional
        return (f) => {
          const o = obj(f)
          if (optional && o == null) return undefined
          const fn = o[key(f)]
          if (optional && fn == null) return undefined
          return fn.apply(o, args(f))
        }
      }
      const fn = compileExpr(callee, scope)
      return (f) => {
        const g = fn(f)
        if (node.optional && g == null) return undefined
        return g.apply(undefined, args(f))
      }
    }
    case 'NewExpression': {
      const ctor = compileExpr(node.callee, scope)
      const args = compileExprs(node.arguments, scope)
      return (f) => Reflect.construct(ctor(f), args(f))
    }
    case 'SpreadElement':
      throw new Unsupported('spread here')
  }
  throw new Unsupported(node.type)
}

/** A function or arrow: compiled once, made into a real function each time the expression runs. */
function compileFunction(node, outer) {
  if (node.generator || node.async) throw new Unsupported('generators and async functions')
  const arrow = node.type === 'ArrowFunctionExpression'
  const scope = new FnScope(outer, arrow)
  const simple = node.params.every((p) => p.type === 'Identifier')
  const slots = simple ? node.params.map((p) => scope.declare(p.name)) : []
  const params = simple
    ? null
    : node.params.map((p, i) => {
        patternNames(p).forEach((n) => scope.declare(n))
        if (p.type === 'RestElement') return assigner(p.argument, scope, (f) => f.a.args.slice(i))
        return assigner(p, scope, (f) => f.a.args[i])
      })
  // A named function expression can call itself.
  const self = node.type === 'FunctionExpression' && node.id ? scope.declare(node.id.name) : -1
  let body
  if (node.expression) {
    const e = compileExpr(node.body, scope)
    body = (f) => ((f.v[0] = e(f)), RETURN)
  } else {
    hoist(node.body.body, scope)
    body = compileBlock(node.body.body, scope, false)
  }
  const size = scope.count
  const keepArgs = !simple || scope.usesArguments
  const n = slots.length
  return (parent) => {
    const fn = function (...args) {
      const f = { v: new Array(size), p: parent, t: arrow ? undefined : this, a: keepArgs ? { args } : null }
      for (let i = 0; i < n; i++) f.v[slots[i]] = args[i]
      if (self >= 0) f.v[self] = fn
      if (params) for (const p of params) p(f)
      return body(f) === RETURN ? f.v[0] : undefined
    }
    return fn
  }
}

/**
 * The stand-in for Function: new NoEvalFunction('a, b', 'return a + b') is a function as new Function would
 * make, and so is calling it without new. A parse error is a SyntaxError, as Function throws.
 */
export function NoEvalFunction(...args) {
  const body = String(args.length ? args.pop() : '')
  const params = args.map(String).join(',')
  const key = `${params}\0${body}`
  let make = compiled.get(key)
  if (!make) {
    let program
    try {
      program = parse(`(function anonymous(${params}\n) {\n${body}\n})`, { ecmaVersion: 'latest' })
    } catch (e) {
      throw new SyntaxError(e.message)
    }
    const fnNode = program.body[0].expression
    const top = new FnScope(null, false)
    try {
      make = compileFunction(fnNode, top)
    } catch (e) {
      if (e instanceof Unsupported) throw new Error(`CSVmax can't run this query: its compiled code uses ${e.message}`)
      throw e
    }
    if (compiled.size >= MAX_CACHED) compiled.clear()
    compiled.set(key, make)
  }
  return make({ v: [], p: null, t: undefined, a: null })
}

/** Compiled sources kept for reuse: AlaSQL makes the same functions for the same query. */
const compiled = new Map()
const MAX_CACHED = 2000
