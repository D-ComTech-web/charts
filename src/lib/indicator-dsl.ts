import type { Candle } from "./types";
import { atr as atrPrimitive, rsi } from "./indicators";
import type { IndicatorSeries } from "./indicators";

/**
 * Safe declarative indicator DSL.
 *
 * This is a purpose-built expression language (tokenizer → recursive-descent
 * parser → tree-walking evaluator over typed number/series values). It never
 * compiles or executes dynamic code, has no loops or recursion, cannot access
 * the host environment, and only calls whitelisted pure maths functions.
 */

export interface ScriptIssue {
  line: number;
  column: number;
  message: string;
}

export interface CustomIndicatorInputDef {
  key: string;
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface CustomIndicatorPlotDef {
  key: string;
  label: string;
}

export interface CustomIndicatorParsed {
  name: string;
  description: string;
  pane: "overlay" | "oscillator";
  inputs: CustomIndicatorInputDef[];
  plots: CustomIndicatorPlotDef[];
}

export interface CustomIndicatorScript {
  id: string;
  name: string;
  description: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomIndicatorValidation {
  ok: boolean;
  errors: ScriptIssue[];
  parsed?: CustomIndicatorParsed;
}

export interface CustomIndicatorComputation {
  ok: boolean;
  errors: ScriptIssue[];
  parsed: CustomIndicatorParsed;
  series: IndicatorSeries[];
}

export const DSL_LIMITS = {
  maxSourceLength: 8000,
  maxInputs: 12,
  maxPlots: 6,
  maxTokens: 1500,
  maxDepth: 32,
  maxErrors: 20,
  maxSteps: 5_000_000,
} as const;

export const CUSTOM_SCRIPT_TEMPLATE = `# Safe indicator DSL — pure math only (no JavaScript, no eval)
pane: oscillator
input length = 14 min 2 max 100 step 1
input smooth = 5 min 1 max 50 step 1
plot momentum = rsi(close, length)
plot signal = sma(momentum, smooth)
plot spread = momentum - signal
`;

const BUILTIN_SERIES = ["open", "high", "low", "close", "volume", "hl2", "hlc3", "ohlc4"] as const;
const BUILTIN_SET = new Set<string>(BUILTIN_SERIES);

interface FnSpec {
  arity: number;
  /** arg indexes (0-based) that must evaluate to a positive whole-number scalar. */
  periodArgs?: number[];
}

const FUNCTIONS: Record<string, FnSpec> = {
  sma: { arity: 2, periodArgs: [1] },
  ema: { arity: 2, periodArgs: [1] },
  wma: { arity: 2, periodArgs: [1] },
  rsi: { arity: 2, periodArgs: [1] },
  stdev: { arity: 2, periodArgs: [1] },
  highest: { arity: 2, periodArgs: [1] },
  lowest: { arity: 2, periodArgs: [1] },
  shift: { arity: 2 },
  change: { arity: 2 },
  roc: { arity: 2 },
  atr: { arity: 1, periodArgs: [0] },
  cum: { arity: 1 },
  abs: { arity: 1 },
  sqrt: { arity: 1 },
  log: { arity: 1 },
  round: { arity: 1 },
  floor: { arity: 1 },
  ceil: { arity: 1 },
  sign: { arity: 1 },
  pow: { arity: 2 },
  min: { arity: 2 },
  max: { arity: 2 },
  crossOver: { arity: 2 },
  select: { arity: 3 },
};

const FUNCTION_SET = new Set(Object.keys(FUNCTIONS));
const DEFAULT_PLOT_COLORS = ["#0072f5", "#ffb224", "#45a557", "#ea3e83", "#8e4ec6", "#12a594"];

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

type TokenType = "number" | "ident" | "op" | "lparen" | "rparen" | "comma" | "eof";

interface Token {
  type: TokenType;
  value: string;
  col: number;
}

class ScriptParseError extends Error {
  line: number;
  column: number;
  constructor(line: number, column: number, message: string) {
    super(message);
    this.name = "ScriptParseError";
    this.line = line;
    this.column = column;
  }
}

class ScriptRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScriptRuntimeError";
  }
}

function tokenize(expr: string, line: number, baseCol: number): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const start = i;
    if (/[0-9.]/.test(ch)) {
      const match = /^(\d+(\.\d+)?|\.\d+)/.exec(expr.slice(i));
      if (!match) throw new ScriptParseError(line, baseCol + i, `Invalid number near "${expr.slice(i, i + 8)}"`);
      tokens.push({ type: "number", value: match[0], col: start + 1 });
      i += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(expr.slice(i))!;
      tokens.push({ type: "ident", value: match[0], col: start + 1 });
      i += match[0].length;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (["<=", ">=", "==", "!=", "&&", "||"].includes(two)) {
      tokens.push({ type: "op", value: two, col: start + 1 });
      i += 2;
      continue;
    }
    if ("+-*/%^<>!".includes(ch)) {
      tokens.push({ type: "op", value: ch, col: start + 1 });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen", value: "(", col: start + 1 });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen", value: ")", col: start + 1 });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma", value: ",", col: start + 1 });
      i++;
      continue;
    }
    throw new ScriptParseError(line, baseCol + i, `Unexpected character "${ch}"`);
  }
  if (tokens.length > DSL_LIMITS.maxTokens) {
    throw new ScriptParseError(line, baseCol, `Expression exceeds ${DSL_LIMITS.maxTokens} tokens`);
  }
  tokens.push({ type: "eof", value: "", col: expr.length + 1 });
  return tokens;
}

// ---------------------------------------------------------------------------
// AST + parser
// ---------------------------------------------------------------------------

type Expr =
  | { kind: "number"; value: number; line: number; column: number }
  | { kind: "ident"; name: string; line: number; column: number }
  | { kind: "call"; name: string; args: Expr[]; line: number; column: number }
  | { kind: "unary"; op: "-" | "!"; arg: Expr; line: number; column: number }
  | { kind: "binary"; op: string; left: Expr; right: Expr; line: number; column: number };

class Parser {
  private tokens: Token[];
  private index = 0;
  private line: number;
  private baseCol: number;
  private depth = 0;

  constructor(tokens: Token[], line: number, baseCol: number) {
    this.tokens = tokens;
    this.line = line;
    this.baseCol = baseCol;
  }

  private peek(): Token {
    return this.tokens[this.index] ?? this.tokens[this.tokens.length - 1]!;
  }

  private next(): Token {
    const tok = this.peek();
    this.index += 1;
    return tok;
  }

  private column(tok: Token): number {
    return this.baseCol + tok.col - 1;
  }

  private fail(tok: Token, message: string): never {
    throw new ScriptParseError(this.line, this.column(tok), message);
  }

  private isOp(value: string): boolean {
    const tok = this.peek();
    return tok.type === "op" && tok.value === value;
  }

  private enter(tok: Token): void {
    this.depth += 1;
    if (this.depth > DSL_LIMITS.maxDepth) this.fail(tok, "Expression nesting is too deep");
  }

  parse(): Expr {
    const expr = this.parseOr();
    const tok = this.peek();
    if (tok.type !== "eof") this.fail(tok, `Unexpected token "${tok.value}"`);
    return expr;
  }

  private parseOr(): Expr {
    return this.parseBinary("||", () => this.parseAnd());
  }

  private parseAnd(): Expr {
    return this.parseBinary("&&", () => this.parseEquality());
  }

  private parseEquality(): Expr {
    return this.parseBiOps(["==", "!="], () => this.parseComparison());
  }

  private parseComparison(): Expr {
    return this.parseBiOps(["<", "<=", ">", ">="], () => this.parseAdditive());
  }

  private parseAdditive(): Expr {
    return this.parseBiOps(["+", "-"], () => this.parseMultiplicative());
  }

  private parseMultiplicative(): Expr {
    return this.parseBiOps(["*", "/", "%"], () => this.parseUnary());
  }

  private parseBinary(op: string, next: () => Expr): Expr {
    let left = next();
    while (this.isOp(op)) {
      const tok = this.next();
      const right = next();
      left = { kind: "binary", op, left, right, line: this.line, column: this.column(tok) };
    }
    return left;
  }

  private parseBiOps(ops: string[], next: () => Expr): Expr {
    let left = next();
    while (true) {
      const tok = this.peek();
      if (tok.type !== "op" || !ops.includes(tok.value)) break;
      this.next();
      const right = next();
      left = { kind: "binary", op: tok.value, left, right, line: this.line, column: this.column(tok) };
    }
    return left;
  }

  private parseUnary(): Expr {
    const tok = this.peek();
    if (tok.type === "op" && (tok.value === "-" || tok.value === "!")) {
      this.enter(tok);
      this.next();
      const arg = this.parseUnary();
      this.depth -= 1;
      return { kind: "unary", op: tok.value as "-" | "!", arg, line: this.line, column: this.column(tok) };
    }
    return this.parsePower();
  }

  private parsePower(): Expr {
    const base = this.parsePrimary();
    if (this.isOp("^")) {
      const tok = this.next();
      const exponent = this.parseUnary();
      return { kind: "binary", op: "^", left: base, right: exponent, line: this.line, column: this.column(tok) };
    }
    return base;
  }

  private parsePrimary(): Expr {
    const tok = this.peek();
    if (tok.type === "number") {
      this.next();
      const value = Number(tok.value);
      if (!Number.isFinite(value)) this.fail(tok, "Invalid number literal");
      return { kind: "number", value, line: this.line, column: this.column(tok) };
    }
    if (tok.type === "ident") {
      this.next();
      if (this.peek().type === "lparen") {
        this.next();
        const args: Expr[] = [];
        if (this.peek().type !== "rparen") {
          while (true) {
            args.push(this.parseOr());
            if (this.peek().type === "comma") {
              this.next();
              continue;
            }
            break;
          }
        }
        const close = this.peek();
        if (close.type !== "rparen") this.fail(close, `Expected ")" to close ${tok.value}()`);
        this.next();
        return { kind: "call", name: tok.value, args, line: this.line, column: this.column(tok) };
      }
      return { kind: "ident", name: tok.value, line: this.line, column: this.column(tok) };
    }
    if (tok.type === "lparen") {
      this.enter(tok);
      this.next();
      const inner = this.parseOr();
      const close = this.peek();
      if (close.type !== "rparen") this.fail(close, 'Expected ")"');
      this.next();
      this.depth -= 1;
      return inner;
    }
    this.fail(tok, tok.type === "eof" ? "Incomplete expression" : `Unexpected token "${tok.value}"`);
  }
}

// ---------------------------------------------------------------------------
// Statements + compiler
// ---------------------------------------------------------------------------

interface PlotStatement {
  name: string;
  expr: Expr;
  line: number;
  column: number;
}

interface CompiledProgram {
  source: string;
  meta: CustomIndicatorParsed;
  plots: PlotStatement[];
  errors: ScriptIssue[];
}

interface LogicalStatement {
  line: number;
  column: number;
  text: string;
}

function splitStatements(source: string): LogicalStatement[] {
  const out: LogicalStatement[] = [];
  const lines = source.split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li]!;
    let code = raw;
    const hash = code.indexOf("#");
    if (hash >= 0) code = code.slice(0, hash);
    if (!code.trim()) continue;
    let offset = 0;
    for (const part of code.split(";")) {
      const leading = part.length - part.trimStart().length;
      const text = part.trim();
      if (text) out.push({ line: li + 1, column: offset + leading + 1, text });
      offset += part.length + 1;
    }
  }
  return out;
}

function parseInputStatement(stmt: LogicalStatement, errors: ScriptIssue[]): CustomIndicatorInputDef | null {
  const match = /^input\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\s*(.*)$/.exec(stmt.text);
  if (!match) {
    errors.push({ line: stmt.line, column: stmt.column, message: "Expected: input name = default [min n] [max n] [step n]" });
    return null;
  }
  const key = match[1]!;
  const def = Number(match[2]);
  const rest = match[3]!.trim();
  let min: number | undefined;
  let max: number | undefined;
  let step: number | undefined;
  if (rest) {
    const parts = rest.split(/\s+/);
    for (let i = 0; i < parts.length; i += 2) {
      const keyword = parts[i];
      const valueRaw = parts[i + 1];
      if (!valueRaw || !/^-?\d+(?:\.\d+)?$/.test(valueRaw)) {
        errors.push({ line: stmt.line, column: stmt.column, message: `Input "${key}" options must be min/max/step followed by a number` });
        return null;
      }
      const value = Number(valueRaw);
      if (keyword === "min") min = value;
      else if (keyword === "max") max = value;
      else if (keyword === "step") step = value;
      else {
        errors.push({ line: stmt.line, column: stmt.column, message: `Unknown input option "${keyword ?? ""}" (use min, max or step)` });
        return null;
      }
    }
  }
  const finalMin = min ?? Math.min(0, def - 100);
  const finalMax = max ?? Math.max(100, def + 100);
  const finalStep = step ?? 1;
  if (!Number.isFinite(def)) {
    errors.push({ line: stmt.line, column: stmt.column, message: `Input "${key}" must have a finite default` });
    return null;
  }
  if (finalMin > finalMax) {
    errors.push({ line: stmt.line, column: stmt.column, message: `Input "${key}" min must be <= max` });
    return null;
  }
  if (def < finalMin || def > finalMax) {
    errors.push({ line: stmt.line, column: stmt.column, message: `Input "${key}" default ${def} must be within ${finalMin}..${finalMax}` });
    return null;
  }
  if (!(finalStep > 0)) {
    errors.push({ line: stmt.line, column: stmt.column, message: `Input "${key}" step must be positive` });
    return null;
  }
  if (BUILTIN_SET.has(key) || FUNCTION_SET.has(key)) {
    errors.push({ line: stmt.line, column: stmt.column, message: `Input "${key}" cannot reuse a built-in name` });
    return null;
  }
  return { key, label: key, default: def, min: finalMin, max: finalMax, step: finalStep };
}

function checkExpression(expr: Expr, available: Set<string>, errors: ScriptIssue[]): void {
  switch (expr.kind) {
    case "number":
      return;
    case "ident":
      if (!available.has(expr.name)) {
        errors.push({ line: expr.line, column: expr.column, message: `Unknown identifier "${expr.name}"` });
      }
      return;
    case "unary":
      checkExpression(expr.arg, available, errors);
      return;
    case "binary":
      checkExpression(expr.left, available, errors);
      checkExpression(expr.right, available, errors);
      return;
    case "call": {
      const spec = FUNCTIONS[expr.name];
      if (!spec) {
        errors.push({ line: expr.line, column: expr.column, message: `Unknown function "${expr.name}()"` });
      } else if (expr.args.length !== spec.arity) {
        errors.push({
          line: expr.line,
          column: expr.column,
          message: `${expr.name}() expects ${spec.arity} argument${spec.arity === 1 ? "" : "s"}, got ${expr.args.length}`,
        });
      }
      for (const arg of expr.args) checkExpression(arg, available, errors);
      return;
    }
  }
}

function compile(source: string): CompiledProgram {
  const meta: CustomIndicatorParsed = { name: "", description: "", pane: "overlay", inputs: [], plots: [] };
  const errors: ScriptIssue[] = [];
  const plots: PlotStatement[] = [];
  if (typeof source !== "string" || source.trim().length === 0) {
    return { source: "", meta, plots, errors: [{ line: 1, column: 1, message: "Script is empty" }] };
  }
  if (source.length > DSL_LIMITS.maxSourceLength) {
    return {
      source,
      meta,
      plots,
      errors: [{ line: 1, column: 1, message: `Script is too long (max ${DSL_LIMITS.maxSourceLength} characters)` }],
    };
  }
  const statements = splitStatements(source);
  const inputs: CustomIndicatorInputDef[] = [];
  const inputNames = new Set<string>();
  const plotNames = new Set<string>();

  for (const stmt of statements) {
    if (errors.length >= DSL_LIMITS.maxErrors) break;
    const nameMatch = /^name\s*:\s*(.*)$/i.exec(stmt.text);
    if (nameMatch) {
      meta.name = nameMatch[1]!.trim().slice(0, 80);
      continue;
    }
    const descMatch = /^description\s*:\s*(.*)$/i.exec(stmt.text);
    if (descMatch) {
      meta.description = descMatch[1]!.trim().slice(0, 240);
      continue;
    }
    const paneMatch = /^pane\s*:\s*(.*)$/i.exec(stmt.text);
    if (paneMatch) {
      const value = paneMatch[1]!.trim().toLowerCase();
      if (value === "overlay" || value === "oscillator") meta.pane = value;
      else errors.push({ line: stmt.line, column: stmt.column, message: `Unknown pane "${paneMatch[1]!.trim()}" (use overlay or oscillator)` });
      continue;
    }
    if (/^input\b/i.test(stmt.text)) {
      if (inputs.length >= DSL_LIMITS.maxInputs) {
        errors.push({ line: stmt.line, column: stmt.column, message: `Too many inputs (max ${DSL_LIMITS.maxInputs})` });
        continue;
      }
      const input = parseInputStatement(stmt, errors);
      if (!input) continue;
      if (inputNames.has(input.key)) {
        errors.push({ line: stmt.line, column: stmt.column, message: `Duplicate input "${input.key}"` });
        continue;
      }
      inputNames.add(input.key);
      inputs.push(input);
      continue;
    }
    const plotMatch = /^plot\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(stmt.text);
    if (plotMatch) {
      if (plotNames.size >= DSL_LIMITS.maxPlots) {
        errors.push({ line: stmt.line, column: stmt.column, message: `Too many plots (max ${DSL_LIMITS.maxPlots})` });
        continue;
      }
      const plotName = plotMatch[1]!;
      const exprText = plotMatch[2]!;
      if (BUILTIN_SET.has(plotName) || FUNCTION_SET.has(plotName)) {
        errors.push({ line: stmt.line, column: stmt.column, message: `Plot "${plotName}" cannot reuse a built-in name` });
        continue;
      }
      if (inputNames.has(plotName) || plotNames.has(plotName)) {
        errors.push({ line: stmt.line, column: stmt.column, message: `Duplicate name "${plotName}"` });
        continue;
      }
      const exprColumn = stmt.column + stmt.text.indexOf(exprText);
      try {
        const tokens = tokenize(exprText, stmt.line, exprColumn);
        const expr = new Parser(tokens, stmt.line, exprColumn).parse();
        const available = new Set<string>([...BUILTIN_SERIES, ...inputNames, ...plotNames]);
        const before = errors.length;
        checkExpression(expr, available, errors);
        if (errors.length === before) {
          plotNames.add(plotName);
          plots.push({ name: plotName, expr, line: stmt.line, column: stmt.column });
          meta.plots.push({ key: plotName, label: plotName });
        }
      } catch (err) {
        if (err instanceof ScriptParseError) {
          errors.push({ line: err.line, column: err.column, message: err.message });
        } else {
          errors.push({ line: stmt.line, column: stmt.column, message: err instanceof Error ? err.message : "Could not parse expression" });
        }
      }
      continue;
    }
    errors.push({ line: stmt.line, column: stmt.column, message: `Unknown statement "${stmt.text.slice(0, 24)}"` });
  }

  if (plots.length === 0 && errors.length === 0) {
    errors.push({ line: 1, column: 1, message: "Script must define at least one plot" });
  }
  meta.inputs = inputs;
  if (errors.length > 0) return { source, meta, plots: [], errors };
  return { source, meta, plots, errors };
}

const compileCache = new Map<string, CompiledProgram>();

function compileCached(source: string): CompiledProgram {
  const cached = compileCache.get(source);
  if (cached) return cached;
  const compiled = compile(source);
  compileCache.set(source, compiled);
  if (compileCache.size > 60) {
    const oldest = compileCache.keys().next().value;
    if (oldest !== undefined) compileCache.delete(oldest);
  }
  return compiled;
}

// ---------------------------------------------------------------------------
// Evaluator
// ---------------------------------------------------------------------------

type Val = number | number[];

function isSeries(v: Val): v is number[] {
  return Array.isArray(v);
}

function finiteOrNaN(v: number | null | undefined): number {
  return v === null || v === undefined || !Number.isFinite(v) ? NaN : v;
}

function nullsToNaN(values: Array<number | null>): number[] {
  return values.map((v) => (v === null || v === undefined ? NaN : v));
}

interface EvalContext {
  candles: Candle[];
  n: number;
  series: Record<string, number[]>;
  inputs: Record<string, number>;
  plots: Map<string, Val>;
  steps: number;
}

function tick(ctx: EvalContext, cost = 1): void {
  ctx.steps += cost;
  if (ctx.steps > DSL_LIMITS.maxSteps) {
    throw new ScriptRuntimeError("Evaluation limit exceeded — simplify the script");
  }
}

function periodArg(ctx: EvalContext, value: Val, fn: string): number {
  if (isSeries(value)) throw new ScriptRuntimeError(`${fn}() period must be a constant number`);
  if (!Number.isFinite(value) || value < 1 || value > 100_000) {
    throw new ScriptRuntimeError(`${fn}() period must be a positive whole number`);
  }
  return Math.max(1, Math.round(value));
}

function sourceArg(ctx: EvalContext, value: Val): number[] {
  if (isSeries(value)) return value;
  return new Array<number>(ctx.n).fill(value);
}

function elementUnary(value: Val, fn: (x: number) => number): Val {
  if (isSeries(value)) return value.map(fn);
  return fn(value);
}

function elementBinary(a: Val, b: Val, fn: (x: number, y: number) => number): Val {
  if (!isSeries(a) && !isSeries(b)) return fn(a, b);
  const len = isSeries(a) ? a.length : isSeries(b) ? b.length : 0;
  const out = new Array<number>(len);
  for (let i = 0; i < len; i++) {
    out[i] = fn(isSeries(a) ? a[i]! : a, isSeries(b) ? b[i]! : b);
  }
  return out;
}

function applyNumericOp(op: string, a: number, b: number): number {
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return b === 0 ? NaN : a / b;
    case "%":
      return b === 0 ? NaN : a % b;
    case "^":
      return a ** b;
    case "==":
      return a === b ? 1 : 0;
    case "!=":
      return a !== b ? 1 : 0;
    case "<":
      return a < b ? 1 : 0;
    case "<=":
      return a <= b ? 1 : 0;
    case ">":
      return a > b ? 1 : 0;
    case ">=":
      return a >= b ? 1 : 0;
    case "&&":
      return a !== 0 && Number.isFinite(a) && b !== 0 && Number.isFinite(b) ? 1 : 0;
    case "||":
      return (a !== 0 && Number.isFinite(a)) || (b !== 0 && Number.isFinite(b)) ? 1 : 0;
    default:
      return NaN;
  }
}

/** Windowed SMA that tolerates leading warmup gaps (NaN) so scripts can chain indicators. */
function smaSeries(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j]!;
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v;
    }
    if (ok) out[i] = sum / period;
  }
  return out;
}

function wmaSeries(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < period; j++) {
      const v = values[i - period + 1 + j]!;
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v * (j + 1);
    }
    if (ok) out[i] = sum / denom;
  }
  return out;
}

function emaSeries(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const k = 2 / (period + 1);
  let consecutive = 0;
  let sum = 0;
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (prev === null) {
      if (!Number.isFinite(v)) {
        consecutive = 0;
        sum = 0;
        continue;
      }
      sum += v;
      consecutive += 1;
      if (consecutive === period) {
        prev = sum / period;
        out[i] = prev;
      }
      continue;
    }
    if (!Number.isFinite(v)) continue;
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function rsiSeries(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let first = 0;
  while (first < values.length && !Number.isFinite(values[first]!)) first += 1;
  if (values.length - first <= period) return out;
  const compact = values.slice(first);
  const computed = rsi(compact, period);
  for (let i = 0; i < computed.length; i++) {
    const v = computed[i];
    if (v !== null && v !== undefined && Number.isFinite(v)) out[first + i] = v;
  }
  return out;
}

function rollingStdev(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j]!;
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v;
    }
    if (!ok) continue;
    const mean = sum / period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (values[j]! - mean) ** 2;
    out[i] = Math.sqrt(variance / period);
  }
  return out;
}

function rollingExtreme(values: number[], period: number, mode: "max" | "min"): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  for (let i = period - 1; i < values.length; i++) {
    let best = mode === "max" ? -Infinity : Infinity;
    let ok = true;
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j]!;
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      best = mode === "max" ? Math.max(best, v) : Math.min(best, v);
    }
    if (ok) out[i] = best;
  }
  return out;
}

function shiftSeries(values: number[], amount: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const k = Math.round(amount);
  for (let i = 0; i < values.length; i++) {
    const src = i - k;
    if (src >= 0 && src < values.length) out[i] = values[src]!;
  }
  return out;
}

function callFunction(ctx: EvalContext, name: string, args: Val[]): Val {
  const spec = FUNCTIONS[name]!;
  tick(ctx, 1 + ctx.n);
  for (const periodIdx of spec.periodArgs ?? []) {
    // Ensure period arguments are checked even when the function calls primitives below.
    periodArg(ctx, args[periodIdx]!, name);
  }
  switch (name) {
    case "sma":
      return smaSeries(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name));
    case "ema":
      return emaSeries(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name));
    case "wma":
      return wmaSeries(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name));
    case "rsi":
      return rsiSeries(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name));
    case "stdev":
      return rollingStdev(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name));
    case "highest":
      return rollingExtreme(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name), "max");
    case "lowest":
      return rollingExtreme(sourceArg(ctx, args[0]!), periodArg(ctx, args[1]!, name), "min");
    case "shift":
      return shiftSeries(sourceArg(ctx, args[0]!), periodArgScalar(args[1]!, name));
    case "change": {
      const src = sourceArg(ctx, args[0]!);
      const shifted = shiftSeries(src, periodArgScalar(args[1]!, name));
      return src.map((v, i) => v - shifted[i]!);
    }
    case "roc": {
      const src = sourceArg(ctx, args[0]!);
      const shifted = shiftSeries(src, periodArgScalar(args[1]!, name));
      return src.map((v, i) => (shifted[i] === 0 || !Number.isFinite(shifted[i]!) ? NaN : (v / shifted[i]! - 1) * 100));
    }
    case "atr":
      return nullsToNaN(atrPrimitive(ctx.candles, periodArg(ctx, args[0]!, name)));
    case "cum": {
      const src = sourceArg(ctx, args[0]!);
      let total = 0;
      return src.map((v) => {
        if (Number.isFinite(v)) total += v;
        return total;
      });
    }
    case "abs":
      return elementUnary(args[0]!, Math.abs);
    case "sqrt":
      return elementUnary(args[0]!, (x) => (x < 0 ? NaN : Math.sqrt(x)));
    case "log":
      return elementUnary(args[0]!, (x) => (x <= 0 ? NaN : Math.log(x)));
    case "round":
      return elementUnary(args[0]!, Math.round);
    case "floor":
      return elementUnary(args[0]!, Math.floor);
    case "ceil":
      return elementUnary(args[0]!, Math.ceil);
    case "sign":
      return elementUnary(args[0]!, Math.sign);
    case "pow":
      return elementBinary(args[0]!, args[1]!, (a, b) => a ** b);
    case "min":
      return elementBinary(args[0]!, args[1]!, (a, b) => Math.min(a, b));
    case "max":
      return elementBinary(args[0]!, args[1]!, (a, b) => Math.max(a, b));
    case "crossOver": {
      const a = sourceArg(ctx, args[0]!);
      const b = sourceArg(ctx, args[1]!);
      const out = new Array<number>(ctx.n).fill(0);
      for (let i = 1; i < ctx.n; i++) {
        const curA = a[i]!;
        const curB = b[i]!;
        const prevA = a[i - 1]!;
        const prevB = b[i - 1]!;
        out[i] = Number.isFinite(curA) && Number.isFinite(curB) && Number.isFinite(prevA) && Number.isFinite(prevB) && curA > curB && prevA <= prevB ? 1 : 0;
      }
      return out;
    }
    case "select": {
      const cond = args[0]!;
      const whenTrue = args[1]!;
      const whenFalse = args[2]!;
      if (!isSeries(cond) && !isSeries(whenTrue) && !isSeries(whenFalse)) {
        return cond !== 0 && Number.isFinite(cond) ? whenTrue : whenFalse;
      }
      const len = isSeries(cond) ? cond.length : isSeries(whenTrue) ? whenTrue.length : isSeries(whenFalse) ? whenFalse.length : ctx.n;
      const out = new Array<number>(len);
      for (let i = 0; i < len; i++) {
        const c = isSeries(cond) ? cond[i]! : cond;
        out[i] = c !== 0 && Number.isFinite(c) ? (isSeries(whenTrue) ? whenTrue[i]! : whenTrue) : isSeries(whenFalse) ? whenFalse[i]! : whenFalse;
      }
      return out;
    }
    default:
      throw new ScriptRuntimeError(`Unknown function "${name}()"`);
  }
}

function periodArgScalar(value: Val, fn: string): number {
  if (isSeries(value)) throw new ScriptRuntimeError(`${fn}() period must be a constant number`);
  if (!Number.isFinite(value)) throw new ScriptRuntimeError(`${fn}() period must be a finite number`);
  if (Math.abs(value) > 100_000) throw new ScriptRuntimeError(`${fn}() offset is too large`);
  return Math.round(value);
}

function evaluateExpr(ctx: EvalContext, expr: Expr): Val {
  tick(ctx);
  switch (expr.kind) {
    case "number":
      return expr.value;
    case "ident": {
      if (Object.prototype.hasOwnProperty.call(ctx.inputs, expr.name)) return ctx.inputs[expr.name]!;
      if (Object.prototype.hasOwnProperty.call(ctx.series, expr.name)) return ctx.series[expr.name]!;
      if (ctx.plots.has(expr.name)) return ctx.plots.get(expr.name)!;
      throw new ScriptRuntimeError(`Unknown identifier "${expr.name}"`);
    }
    case "unary": {
      const arg = evaluateExpr(ctx, expr.arg);
      if (expr.op === "-") return elementUnary(arg, (x) => -x);
      return elementUnary(arg, (x) => (x === 0 || !Number.isFinite(x) ? 1 : 0));
    }
    case "binary": {
      const left = evaluateExpr(ctx, expr.left);
      const right = evaluateExpr(ctx, expr.right);
      tick(ctx, 1 + (isSeries(left) || isSeries(right) ? ctx.n : 0));
      return elementBinary(left, right, (a, b) => applyNumericOp(expr.op, a, b));
    }
    case "call": {
      const args = expr.args.map((a) => evaluateExpr(ctx, a));
      return callFunction(ctx, expr.name, args);
    }
  }
}

function evaluateProgram(
  program: CompiledProgram,
  params: Record<string, number> | undefined,
  candles: Candle[],
  colors?: string[],
): { series: IndicatorSeries[]; errors: ScriptIssue[] } {
  const n = candles.length;
  const inputs: Record<string, number> = {};
  for (const def of program.meta.inputs) {
    const raw = params?.[def.key];
    const value = typeof raw === "number" && Number.isFinite(raw) ? raw : def.default;
    inputs[def.key] = Math.min(def.max, Math.max(def.min, value));
  }
  const series: Record<string, number[]> = {
    open: candles.map((c) => c.open),
    high: candles.map((c) => c.high),
    low: candles.map((c) => c.low),
    close: candles.map((c) => c.close),
    volume: candles.map((c) => (Number.isFinite(c.volume) ? c.volume : NaN)),
    hl2: candles.map((c) => (c.high + c.low) / 2),
    hlc3: candles.map((c) => (c.high + c.low + c.close) / 3),
    ohlc4: candles.map((c) => (c.open + c.high + c.low + c.close) / 4),
  };
  const ctx: EvalContext = { candles, n, series, inputs, plots: new Map(), steps: 0 };
  const out: IndicatorSeries[] = [];
  const palette = colors && colors.length > 0 ? colors : DEFAULT_PLOT_COLORS;
  for (let pi = 0; pi < program.plots.length; pi++) {
    const stmt = program.plots[pi]!;
    let value: Val;
    try {
      value = evaluateExpr(ctx, stmt.expr);
    } catch (err) {
      if (err instanceof ScriptRuntimeError) {
        return { series: out, errors: [{ line: stmt.line, column: stmt.column, message: err.message }] };
      }
      return { series: out, errors: [{ line: stmt.line, column: stmt.column, message: err instanceof Error ? err.message : "Evaluation failed" }] };
    }
    const arr = isSeries(value) ? value : new Array<number>(n).fill(value);
    ctx.plots.set(stmt.name, value);
    const color = palette[pi % palette.length] ?? DEFAULT_PLOT_COLORS[0]!;
    const data = [];
    for (let i = 0; i < n && i < arr.length; i++) {
      const v = arr[i]!;
      if (Number.isFinite(v)) data.push({ time: candles[i]!.time, value: v });
    }
    out.push({ key: stmt.name, label: stmt.name, type: "line", color, data });
  }
  return { series: out, errors: [] };
}

// Deterministic fixture used to validate that a script actually evaluates.
function validationCandles(): Candle[] {
  const out: Candle[] = [];
  let prevClose = 100;
  for (let i = 0; i < 80; i++) {
    const close = 100 + Math.sin(i / 5) * 4 + i * 0.1;
    out.push({
      time: 1_700_000_000 + i * 3600,
      open: prevClose,
      high: Math.max(prevClose, close) + 0.5,
      low: Math.min(prevClose, close) - 0.5,
      close,
      volume: 100 + (i % 7) * 10,
    });
    prevClose = close;
  }
  return out;
}

/** Parse, statically check, and trial-evaluate a custom indicator script. */
export function validateCustomIndicator(source: string): CustomIndicatorValidation {
  const program = compileCached(source);
  if (program.errors.length > 0) return { ok: false, errors: program.errors };
  const trial = evaluateProgram(program, undefined, validationCandles());
  if (trial.errors.length > 0) return { ok: false, errors: trial.errors, parsed: program.meta };
  return { ok: true, errors: [], parsed: program.meta };
}

/** Read parsed metadata (pane, inputs, plots) for a saved script. */
export function parseCustomIndicator(source: string): CustomIndicatorParsed | null {
  const program = compileCached(source);
  if (program.errors.length > 0) return null;
  return program.meta;
}

/** Compute output series for a custom indicator script against loaded candles. */
export function computeCustomIndicator(
  source: string,
  params: Record<string, number> | undefined,
  candles: Candle[],
  colors?: string[],
): CustomIndicatorComputation {
  const program = compileCached(source);
  if (program.errors.length > 0) {
    return { ok: false, errors: program.errors, parsed: program.meta, series: [] };
  }
  const result = evaluateProgram(program, params, candles, colors);
  if (result.errors.length > 0) {
    return { ok: false, errors: result.errors, parsed: program.meta, series: result.series };
  }
  return { ok: true, errors: [], parsed: program.meta, series: result.series };
}

/** Default parameter values for a script's inputs. */
export function customScriptDefaults(parsed: CustomIndicatorParsed | null, source: string): Record<string, number> {
  const meta = parsed ?? parseCustomIndicator(source);
  if (!meta) return {};
  return Object.fromEntries(meta.inputs.map((i) => [i.key, i.default]));
}
