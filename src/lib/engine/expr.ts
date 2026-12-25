// Tiny pure expression language for engine effects (no eval, no new Function).
// Supports integers, dice strings (e.g. "2d6" or bare 2d6), strings, dotted references,
// arithmetic (+ - * / with integer division), unary -, comparisons, ?:, and whitelisted functions.

export type ExprValue = number | string;

export type ExprNode =
  | { k: 'num'; value: number }
  | { k: 'str'; value: string }
  | { k: 'ref'; name: string }
  | { k: 'unary'; op: '-' | '+' | '!'; arg: ExprNode }
  | { k: 'binary'; op: '+' | '-' | '*' | '/' | '==' | '!=' | '<' | '<=' | '>' | '>=' | '&&' | '||'; left: ExprNode; right: ExprNode }
  | { k: 'ternary'; cond: ExprNode; then: ExprNode; else: ExprNode }
  | { k: 'call'; fn: AllowedFn; args: ExprNode[] };

export type AllowedFn = 'floor' | 'ceil' | 'min' | 'max' | 'half' | 'third';

const FN_ARITY: Record<AllowedFn, { min: number; max: number }> = {
  floor: { min: 1, max: 1 },
  ceil: { min: 1, max: 1 },
  min: { min: 1, max: Infinity },
  max: { min: 1, max: Infinity },
  half: { min: 1, max: 1 },
  third: { min: 1, max: 1 }
};

export class ExprError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExprError';
  }
}

type Token =
  | { t: 'num'; value: number; pos: number }
  | { t: 'str'; value: string; pos: number }
  | { t: 'id'; value: string; pos: number }
  | { t: 'op'; value: string; pos: number }
  | { t: 'eof'; pos: number };

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '&&', '||']);
const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', '<', '>', '!', '?', ':', '(', ')', ',']);
const DICE_RE = /^\d+d\d+$/i;

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const start = i++;
      let value = '';
      while (i < src.length && src[i] !== ch) {
        if (src[i] === '\\' && i + 1 < src.length) {
          i++;
          value += src[i++];
        } else {
          value += src[i++];
        }
      }
      if (src[i] !== ch) throw new ExprError(`Unterminated string literal at position ${start}`);
      i++;
      tokens.push({ t: 'str', value, pos: start });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const start = i;
      while (i < src.length && /[0-9]/.test(src[i])) i++;
      // Allow bare dice literals such as 2d6 or 3d8 as text.
      if (src[i] === 'd' || src[i] === 'D') {
        const dPos = i;
        let j = i + 1;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
        if (j > dPos + 1 && (j >= src.length || !/[a-zA-Z0-9_.]/.test(src[j]))) {
          tokens.push({ t: 'str', value: src.slice(start, j).toLowerCase(), pos: start });
          i = j;
          continue;
        }
      }
      const raw = src.slice(start, i);
      tokens.push({ t: 'num', value: Number.parseInt(raw, 10), pos: start });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < src.length && /[a-zA-Z0-9_.-]/.test(src[i])) {
        // Do not consume '-' when it is a subtraction operator (stop before '-').
        if (src[i] === '-') break;
        i++;
      }
      const value = src.slice(start, i);
      if (value.endsWith('.') || value.includes('..')) {
        throw new ExprError(`Invalid identifier "${value}" at position ${start}`);
      }
      tokens.push({ t: 'id', value, pos: start });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ t: 'op', value: two, pos: i });
      i += 2;
      continue;
    }
    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ t: 'op', value: ch, pos: i });
      i++;
      continue;
    }
    throw new ExprError(`Unexpected character "${ch}" at position ${i}`);
  }
  tokens.push({ t: 'eof', pos: i });
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private matchOp(op: string): boolean {
    const tok = this.peek();
    if (tok.t === 'op' && tok.value === op) {
      this.pos++;
      return true;
    }
    return false;
  }

  private expectOp(op: string): void {
    const tok = this.peek();
    if (tok.t === 'op' && tok.value === op) {
      this.pos++;
      return;
    }
    throw new ExprError(`Expected '${op}' at position ${tok.pos}`);
  }

  parse(): ExprNode {
    const node = this.parseTernary();
    const tok = this.peek();
    if (tok.t !== 'eof') {
      throw new ExprError(`Unexpected token at position ${tok.pos}`);
    }
    return node;
  }

  private parseTernary(): ExprNode {
    const cond = this.parseOr();
    if (this.matchOp('?')) {
      const thenNode = this.parseTernary();
      this.expectOp(':');
      const elseNode = this.parseTernary();
      return { k: 'ternary', cond, then: thenNode, else: elseNode };
    }
    return cond;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.matchOp('||')) {
      left = { k: 'binary', op: '||', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseEquality();
    while (this.matchOp('&&')) {
      left = { k: 'binary', op: '&&', left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseComparison();
    while (true) {
      if (this.matchOp('==')) left = { k: 'binary', op: '==', left, right: this.parseComparison() };
      else if (this.matchOp('!=')) left = { k: 'binary', op: '!=', left, right: this.parseComparison() };
      else break;
    }
    return left;
  }

  private parseComparison(): ExprNode {
    let left = this.parseAdditive();
    while (true) {
      if (this.matchOp('<')) left = { k: 'binary', op: '<', left, right: this.parseAdditive() };
      else if (this.matchOp('<=')) left = { k: 'binary', op: '<=', left, right: this.parseAdditive() };
      else if (this.matchOp('>')) left = { k: 'binary', op: '>', left, right: this.parseAdditive() };
      else if (this.matchOp('>=')) left = { k: 'binary', op: '>=', left, right: this.parseAdditive() };
      else break;
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (true) {
      if (this.matchOp('+')) left = { k: 'binary', op: '+', left, right: this.parseMultiplicative() };
      else if (this.matchOp('-')) left = { k: 'binary', op: '-', left, right: this.parseMultiplicative() };
      else break;
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    while (true) {
      if (this.matchOp('*')) left = { k: 'binary', op: '*', left, right: this.parseUnary() };
      else if (this.matchOp('/')) left = { k: 'binary', op: '/', left, right: this.parseUnary() };
      else break;
    }
    return left;
  }

  private parseUnary(): ExprNode {
    if (this.matchOp('-')) return { k: 'unary', op: '-', arg: this.parseUnary() };
    if (this.matchOp('+')) return { k: 'unary', op: '+', arg: this.parseUnary() };
    if (this.matchOp('!')) return { k: 'unary', op: '!', arg: this.parseUnary() };
    return this.parsePrimary();
  }

  private parsePrimary(): ExprNode {
    const tok = this.consume();
    if (tok.t === 'num') return { k: 'num', value: tok.value };
    if (tok.t === 'str') return { k: 'str', value: tok.value };
    if (tok.t === 'op' && tok.value === '(') {
      const inner = this.parseTernary();
      this.expectOp(')');
      return inner;
    }
    if (tok.t === 'id') {
      if (this.matchOp('(')) {
        if (!Object.prototype.hasOwnProperty.call(FN_ARITY, tok.value)) {
          throw new ExprError(`Unknown function "${tok.value}"`);
        }
        const fn = tok.value as AllowedFn;
        const args: ExprNode[] = [];
        if (!this.matchOp(')')) {
          do {
            args.push(this.parseTernary());
          } while (this.matchOp(','));
          this.expectOp(')');
        }
        const { min, max } = FN_ARITY[fn];
        if (args.length < min || args.length > max) {
          const expected = min === max ? `${min}` : `at least ${min}`;
          throw new ExprError(`Function "${fn}" expects ${expected} argument${min === 1 && max === 1 ? '' : 's'}, got ${args.length}`);
        }
        return { k: 'call', fn, args };
      }
      return { k: 'ref', name: tok.value };
    }
    throw new ExprError(`Expected expression at position ${tok.pos}`);
  }
}

export function parseExpr(source: string | number): ExprNode {
  if (typeof source === 'number') {
    if (!Number.isFinite(source)) throw new ExprError(`Invalid numeric literal: ${source}`);
    return { k: 'num', value: Math.trunc(source) };
  }
  const trimmed = source.trim();
  if (!trimmed) throw new ExprError('Expression cannot be empty');
  const tokens = tokenize(trimmed);
  return new Parser(tokens).parse();
}

export function collectRefs(node: ExprNode): string[] {
  const refs: string[] = [];
  const visit = (n: ExprNode) => {
    switch (n.k) {
      case 'num':
      case 'str':
        return;
      case 'ref':
        refs.push(n.name);
        return;
      case 'unary':
        visit(n.arg);
        return;
      case 'binary':
        visit(n.left);
        visit(n.right);
        return;
      case 'ternary':
        visit(n.cond);
        visit(n.then);
        visit(n.else);
        return;
      case 'call':
        for (const a of n.args) visit(a);
        return;
    }
  };
  visit(node);
  return refs;
}

export function validateExpr(
  source: string | number,
  isKnownRef?: (ref: string) => boolean
): { ok: true; ast: ExprNode } | { ok: false; error: string } {
  try {
    const ast = parseExpr(source);
    if (isKnownRef) {
      for (const ref of collectRefs(ast)) {
        if (!isKnownRef(ref)) {
          return { ok: false, error: `Unknown identifier "${ref}" in expression "${source}"` };
        }
      }
    }
    return { ok: true, ast };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function asNumber(value: ExprValue, context: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new ExprError(`Expected a number for ${context}, got ${JSON.stringify(value)}`);
}

function asBool(value: ExprValue): boolean {
  return typeof value === 'number' ? value !== 0 : value !== '';
}

export function isDiceString(value: ExprValue): value is string {
  return typeof value === 'string' && DICE_RE.test(value);
}

export function evalExpr(node: ExprNode, lookup: (ref: string) => ExprValue | undefined): ExprValue {
  switch (node.k) {
    case 'num':
    case 'str':
      return node.value;
    case 'ref': {
      const value = lookup(node.name);
      if (value === undefined) throw new ExprError(`Unknown identifier "${node.name}"`);
      return value;
    }
    case 'unary': {
      const v = evalExpr(node.arg, lookup);
      if (node.op === '!') return asBool(v) ? 0 : 1;
      const n = asNumber(v, `unary '${node.op}'`);
      return node.op === '-' ? -n : n;
    }
    case 'binary': {
      if (node.op === '&&') return asBool(evalExpr(node.left, lookup)) && asBool(evalExpr(node.right, lookup)) ? 1 : 0;
      if (node.op === '||') return asBool(evalExpr(node.left, lookup)) || asBool(evalExpr(node.right, lookup)) ? 1 : 0;
      const l = evalExpr(node.left, lookup);
      const r = evalExpr(node.right, lookup);
      if (node.op === '==') return l === r ? 1 : 0;
      if (node.op === '!=') return l !== r ? 1 : 0;
      const ln = asNumber(l, `operator '${node.op}'`);
      const rn = asNumber(r, `operator '${node.op}'`);
      switch (node.op) {
        case '+': return ln + rn;
        case '-': return ln - rn;
        case '*': return ln * rn;
        case '/':
          if (rn === 0) throw new ExprError('Division by zero');
          return Math.trunc(ln / rn);
        case '<': return ln < rn ? 1 : 0;
        case '<=': return ln <= rn ? 1 : 0;
        case '>': return ln > rn ? 1 : 0;
        case '>=': return ln >= rn ? 1 : 0;
      }
    }
    case 'ternary':
      return asBool(evalExpr(node.cond, lookup)) ? evalExpr(node.then, lookup) : evalExpr(node.else, lookup);
    case 'call': {
      const nums = node.args.map((a) => asNumber(evalExpr(a, lookup), `${node.fn}()`));
      switch (node.fn) {
        case 'floor': return Math.floor(nums[0]);
        case 'ceil': return Math.ceil(nums[0]);
        case 'min': return Math.min(...nums);
        case 'max': return Math.max(...nums);
        case 'half': return Math.floor(nums[0] / 2);
        case 'third': return Math.floor(nums[0] / 3);
      }
    }
  }
}

export function evalExprSource(source: string | number, lookup: (ref: string) => ExprValue | undefined): ExprValue {
  return evalExpr(parseExpr(source), lookup);
}
