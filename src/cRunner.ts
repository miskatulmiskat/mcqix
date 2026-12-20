// Safe in-browser interpreter for the HSC chapter-5 subset of C.
// Supports: int/float/double/char variables, 1-D arrays, arithmetic,
// if/else, for/while/do-while, break/continue, user functions,
// printf (%d %f %.2f %c %s %% ...), scanf from a preset input,
// puts/putchar, and sqrt/pow/abs. No arbitrary code execution —
// this is a small tree-walking interpreter with a step limit.

export interface CRunResult {
  output: string;
  error: string | null;
}

type Value = number | string;
interface Var { type: string; value: Value }
interface Arr { type: string; items: Value[] }
type Scope = Map<string, Var | Arr>;

class CError extends Error {}
class BreakSignal {}
class ContinueSignal {}
class ReturnSignal { constructor(public value: Value) {} }

/* ---------------- tokenizer ---------------- */
interface Tok { kind: "num" | "str" | "chr" | "id" | "op"; text: string; line: number }

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  let line = 1;
  const push = (kind: Tok["kind"], text: string) => toks.push({ kind, text, line });
  while (i < src.length) {
    const c = src[i] as string;
    if (c === "\n") { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { if (src[i] === "\n") line++; i++; }
      i += 2; continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j] as string)) j++;
      if (src[j] === "e" || src[j] === "E") {
        j++;
        if (src[j] === "+" || src[j] === "-") j++;
        while (j < src.length && /[0-9]/.test(src[j] as string)) j++;
      }
      push("num", src.slice(i, j));
      i = j; continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1;
      let out = "";
      while (j < src.length && src[j] !== quote) {
        if (src[j] === "\\") {
          const n = src[j + 1] ?? "";
          out += n === "n" ? "\n" : n === "t" ? "\t" : n === "0" ? "\0" : n === "\\" ? "\\" : n === '"' ? '"' : n === "'" ? "'" : n;
          j += 2;
        } else { out += src[j]; j++; }
      }
      if (j >= src.length) throw new CError(`লাইন ${line}: ${quote === '"' ? "স্ট্রিং" : "ক্যারেক্টার"} শেষ হয়নি (কোটেশন মিসিং)।`);
      push(quote === '"' ? "str" : "chr", out);
      i = j + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j] as string)) j++;
      push("id", src.slice(i, j));
      i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (["++", "--", "+=", "-=", "*=", "/=", "%=", "==", "!=", "<=", ">=", "&&", "||"].includes(two)) {
      push("op", two); i += 2; continue;
    }
    if ("+-*/%<>=!(){}[];,?:&".includes(c)) { push("op", c); i++; continue; }
    throw new CError(`লাইন ${line}: অচেনা চিহ্ন "${c}" — C কোডটা আবার দেখো।`);
  }
  return toks;
}

/* ---------------- parser (AST) ---------------- */
type Node = { t: string; line: number; [k: string]: unknown };

const TYPES = ["int", "float", "double", "char", "long", "void", "short", "unsigned"];

class Parser {
  pos = 0;
  constructor(private toks: Tok[]) {}
  peek(): Tok | undefined { return this.toks[this.pos]; }
  next(): Tok {
    const t = this.toks[this.pos++];
    if (!t) throw new CError("কোড হঠাৎ শেষ হয়ে গেছে — ব্র্যাকেট/সেমিকোলন মিলিয়ে দেখো।");
    return t;
  }
  at(text: string): boolean { return this.peek()?.text === text; }
  eat(text: string): boolean { if (this.at(text)) { this.pos++; return true; } return false; }
  expect(text: string): Tok {
    const t = this.next();
    if (t.text !== text) throw new CError(`লাইন ${t.line}: "${text}" আশা করেছিলাম, পেলাম "${t.text}"।`);
    return t;
  }
  isType(): boolean {
    const t = this.peek();
    return !!t && t.kind === "id" && TYPES.includes(t.text);
  }
  parseType(): string {
    let type = this.next().text;
    if (type === "unsigned" || type === "long" || type === "short") {
      if (this.isType()) type = this.next().text;
      else type = "int";
    }
    if (type === "long") type = "int";
    return type;
  }

  parseProgram(): { functions: Map<string, Node>; globals: Node[] } {
    const functions = new Map<string, Node>();
    const globals: Node[] = [];
    while (this.pos < this.toks.length) {
      if (!this.isType()) {
        const t = this.peek() as Tok;
        throw new CError(`লাইন ${t.line}: "${t.text}" বুঝতে পারিনি। ফাংশন বা ভ্যারিয়েবল ডিক্লেয়ারেশন দিয়ে শুরু করো (যেমন int main() { ... })।`);
      }
      const type = this.parseType();
      const nameTok = this.next();
      if (nameTok.kind !== "id") throw new CError(`লাইন ${nameTok.line}: নাম আশা করেছিলাম, পেলাম "${nameTok.text}"।`);
      if (this.at("(")) {
        this.next();
        const params: { type: string; name: string }[] = [];
        if (!this.at(")")) {
          for (;;) {
            if (this.at("void") && this.toks[this.pos + 1]?.text === ")") { this.next(); break; }
            const pt = this.parseType();
            const pn = this.next();
            if (this.at("[")) { this.next(); if (!this.at("]")) this.parseExpr(); this.expect("]"); }
            params.push({ type: pt, name: pn.text });
            if (!this.eat(",")) break;
          }
        }
        this.expect(")");
        if (this.eat(";")) continue; // prototype
        const body = this.parseBlock();
        functions.set(nameTok.text, { t: "func", line: nameTok.line, name: nameTok.text, retType: type, params, body });
      } else {
        // global declaration(s)
        globals.push(this.parseDeclRest(type, nameTok));
        while (this.eat(",")) {
          const n = this.next();
          globals.push(this.parseDeclRest(type, n));
        }
        this.expect(";");
      }
    }
    return { functions, globals };
  }

  parseDeclRest(type: string, nameTok: Tok): Node {
    let size: Node | null = null;
    let isArray = false;
    if (this.eat("[")) {
      isArray = true;
      if (!this.at("]")) size = this.parseExpr();
      this.expect("]");
    }
    let init: Node | null = null;
    let initList: Node[] | null = null;
    if (this.eat("=")) {
      if (this.eat("{")) {
        initList = [];
        if (!this.at("}")) {
          for (;;) {
            initList.push(this.parseExpr());
            if (!this.eat(",")) break;
            if (this.at("}")) break;
          }
        }
        this.expect("}");
      } else if (this.peek()?.kind === "str" && type === "char") {
        init = { t: "str", line: nameTok.line, value: this.next().text };
        isArray = true;
      } else {
        init = this.parseExpr();
      }
    }
    return { t: "decl", line: nameTok.line, type, name: nameTok.text, isArray, size, init, initList };
  }

  parseBlock(): Node {
    const open = this.expect("{");
    const stmts: Node[] = [];
    while (!this.at("}")) {
      if (this.pos >= this.toks.length) throw new CError(`লাইন ${open.line}: "{"-এর জোড়া "}" পাওয়া যায়নি।`);
      stmts.push(this.parseStmt());
    }
    this.expect("}");
    return { t: "block", line: open.line, stmts };
  }

  parseStmt(): Node {
    const tok = this.peek() as Tok;
    if (this.at("{")) return this.parseBlock();
    if (this.eat(";")) return { t: "empty", line: tok.line };
    if (tok.kind === "id") {
      if (tok.text === "if") {
        this.next(); this.expect("(");
        const cond = this.parseExpr(); this.expect(")");
        const then = this.parseStmt();
        const els = this.eat("else") ? this.parseStmt() : null;
        return { t: "if", line: tok.line, cond, then, els };
      }
      if (tok.text === "while") {
        this.next(); this.expect("(");
        const cond = this.parseExpr(); this.expect(")");
        return { t: "while", line: tok.line, cond, body: this.parseStmt() };
      }
      if (tok.text === "do") {
        this.next();
        const body = this.parseStmt();
        this.expect("while"); this.expect("(");
        const cond = this.parseExpr(); this.expect(")"); this.expect(";");
        return { t: "dowhile", line: tok.line, cond, body };
      }
      if (tok.text === "for") {
        this.next(); this.expect("(");
        let init: Node | null = null;
        if (!this.at(";")) {
          if (this.isType()) {
            const type = this.parseType();
            const decls: Node[] = [this.parseDeclRest(type, this.next())];
            while (this.eat(",")) decls.push(this.parseDeclRest(type, this.next()));
            init = { t: "decls", line: tok.line, decls };
          } else {
            init = { t: "exprstmt", line: tok.line, expr: this.parseExpr() };
          }
        }
        this.expect(";");
        const cond = this.at(";") ? null : this.parseExpr();
        this.expect(";");
        const step = this.at(")") ? null : this.parseExpr();
        this.expect(")");
        return { t: "for", line: tok.line, init, cond, step, body: this.parseStmt() };
      }
      if (tok.text === "return") {
        this.next();
        const value = this.at(";") ? null : this.parseExpr();
        this.expect(";");
        return { t: "return", line: tok.line, value };
      }
      if (tok.text === "break") { this.next(); this.expect(";"); return { t: "break", line: tok.line }; }
      if (tok.text === "continue") { this.next(); this.expect(";"); return { t: "continue", line: tok.line }; }
      if (this.isType()) {
        const type = this.parseType();
        const decls: Node[] = [this.parseDeclRest(type, this.next())];
        while (this.eat(",")) decls.push(this.parseDeclRest(type, this.next()));
        this.expect(";");
        return { t: "decls", line: tok.line, decls };
      }
    }
    const expr = this.parseExpr();
    this.expect(";");
    return { t: "exprstmt", line: tok.line, expr };
  }

  parseExpr(): Node { return this.parseAssign(); }

  parseAssign(): Node {
    const left = this.parseTernary();
    const tok = this.peek();
    if (tok && ["=", "+=", "-=", "*=", "/=", "%="].includes(tok.text)) {
      this.next();
      const value = this.parseAssign();
      return { t: "assign", line: tok.line, op: tok.text, target: left, value };
    }
    return left;
  }

  parseTernary(): Node {
    const cond = this.parseOr();
    if (this.eat("?")) {
      const line = cond.line;
      const a = this.parseExpr();
      this.expect(":");
      const b = this.parseTernary();
      return { t: "ternary", line, cond, a, b };
    }
    return cond;
  }

  parseOr(): Node {
    let left = this.parseAnd();
    while (this.at("||")) { const op = this.next(); left = { t: "bin", line: op.line, op: "||", left, right: this.parseAnd() }; }
    return left;
  }
  parseAnd(): Node {
    let left = this.parseEq();
    while (this.at("&&")) { const op = this.next(); left = { t: "bin", line: op.line, op: "&&", left, right: this.parseEq() }; }
    return left;
  }
  parseEq(): Node {
    let left = this.parseRel();
    while (this.at("==") || this.at("!=")) { const op = this.next(); left = { t: "bin", line: op.line, op: op.text, left, right: this.parseRel() }; }
    return left;
  }
  parseRel(): Node {
    let left = this.parseAdd();
    while (["<", ">", "<=", ">="].includes(this.peek()?.text ?? "")) {
      const op = this.next();
      left = { t: "bin", line: op.line, op: op.text, left, right: this.parseAdd() };
    }
    return left;
  }
  parseAdd(): Node {
    let left = this.parseMul();
    while (this.at("+") || this.at("-")) { const op = this.next(); left = { t: "bin", line: op.line, op: op.text, left, right: this.parseMul() }; }
    return left;
  }
  parseMul(): Node {
    let left = this.parseUnary();
    while (this.at("*") || this.at("/") || this.at("%")) { const op = this.next(); left = { t: "bin", line: op.line, op: op.text, left, right: this.parseUnary() }; }
    return left;
  }
  parseUnary(): Node {
    const tok = this.peek() as Tok;
    if (["-", "+", "!", "++", "--", "&"].includes(tok.text)) {
      this.next();
      return { t: "unary", line: tok.line, op: tok.text, expr: this.parseUnary() };
    }
    if (tok.text === "(" && this.toks[this.pos + 1] && TYPES.includes(this.toks[this.pos + 1]?.text ?? "") && this.toks[this.pos + 2]?.text === ")") {
      this.next();
      const type = this.parseType();
      this.expect(")");
      return { t: "cast", line: tok.line, type, expr: this.parseUnary() };
    }
    return this.parsePostfix();
  }
  parsePostfix(): Node {
    let expr = this.parsePrimary();
    for (;;) {
      if (this.at("[")) {
        const open = this.next();
        const index = this.parseExpr();
        this.expect("]");
        expr = { t: "index", line: open.line, arr: expr, index };
      } else if (this.at("++") || this.at("--")) {
        const op = this.next();
        expr = { t: "postfix", line: op.line, op: op.text, expr };
      } else break;
    }
    return expr;
  }
  parsePrimary(): Node {
    const tok = this.next();
    if (tok.kind === "num") return { t: "num", line: tok.line, value: parseFloat(tok.text), isFloat: /[.eE]/.test(tok.text) };
    if (tok.kind === "str") return { t: "str", line: tok.line, value: tok.text };
    if (tok.kind === "chr") return { t: "chr", line: tok.line, value: tok.text };
    if (tok.text === "(") {
      const e = this.parseExpr();
      this.expect(")");
      return e;
    }
    if (tok.kind === "id") {
      if (this.at("(")) {
        this.next();
        const args: Node[] = [];
        if (!this.at(")")) {
          for (;;) {
            args.push(this.parseExpr());
            if (!this.eat(",")) break;
          }
        }
        this.expect(")");
        return { t: "call", line: tok.line, name: tok.text, args };
      }
      return { t: "var", line: tok.line, name: tok.text };
    }
    throw new CError(`লাইন ${tok.line}: "${tok.text}" এখানে আশা করিনি।`);
  }
}

/* ---------------- interpreter ---------------- */
const MAX_STEPS = 300000;
const MAX_OUTPUT = 20000;

class Interpreter {
  steps = 0;
  output = "";
  inputTokens: string[];
  inputPos = 0;
  globals: Scope = new Map();

  constructor(
    private functions: Map<string, Node>,
    input: string,
  ) {
    this.inputTokens = input.split(/\s+/).filter((s) => s.length > 0);
  }

  step(line: number) {
    if (++this.steps > MAX_STEPS) {
      throw new CError(`লাইন ${line}: প্রোগ্রাম অনেকক্ষণ ধরে চলছে — লুপের শর্ত (condition) ঠিক আছে তো? ইনফিনিট লুপ হতে পারে।`);
    }
  }
  print(s: string) {
    this.output += s;
    if (this.output.length > MAX_OUTPUT) throw new CError("আউটপুট অনেক বড় হয়ে গেছে — লুপ কমিয়ে আবার চেষ্টা করো।");
  }

  lookup(scopes: Scope[], name: string): Var | Arr | undefined {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const v = scopes[i]?.get(name);
      if (v) return v;
    }
    return this.globals.get(name);
  }

  coerce(type: string, v: Value): Value {
    if (type === "int" || type === "short") return typeof v === "string" ? v.charCodeAt(0) || 0 : Math.trunc(v);
    if (type === "char") return typeof v === "string" ? v : String.fromCharCode(Math.trunc(v) & 0xff);
    if (type === "float" || type === "double") return typeof v === "string" ? v.charCodeAt(0) || 0 : v;
    return v;
  }
  num(v: Value): number { return typeof v === "string" ? v.charCodeAt(0) || 0 : v; }
  truthy(v: Value): boolean { return this.num(v) !== 0; }

  declare(scopes: Scope[], node: Node) {
    const scope = scopes[scopes.length - 1] as Scope;
    const type = node.type as string;
    const name = node.name as string;
    if (node.isArray) {
      let items: Value[] = [];
      if (node.initList) {
        items = (node.initList as Node[]).map((e) => this.coerce(type, this.evalExpr(scopes, e)));
      } else if (node.init && (node.init as Node).t === "str") {
        items = [...((node.init as Node).value as string), "\0"];
      }
      const size = node.size ? Math.trunc(this.num(this.evalExpr(scopes, node.size as Node))) : items.length;
      if (size < 0 || size > 10000) throw new CError(`লাইন ${node.line}: অ্যারের সাইজ ঠিক নয়।`);
      while (items.length < size) items.push(type === "char" ? "\0" : 0);
      scope.set(name, { type, items: items.slice(0, Math.max(size, items.length)) });
    } else {
      const init = node.init ? this.coerce(type, this.evalExpr(scopes, node.init as Node)) : (type === "char" ? "\0" : 0);
      scope.set(name, { type, value: init });
    }
  }

  execBlock(scopes: Scope[], node: Node, newScope = true) {
    const inner = newScope ? [...scopes, new Map()] : scopes;
    for (const stmt of node.stmts as Node[]) this.exec(inner, stmt);
  }

  exec(scopes: Scope[], node: Node) {
    this.step(node.line);
    switch (node.t) {
      case "empty": return;
      case "block": this.execBlock(scopes, node); return;
      case "decls":
        for (const d of node.decls as Node[]) this.declare(scopes, d);
        return;
      case "exprstmt": this.evalExpr(scopes, node.expr as Node); return;
      case "if":
        if (this.truthy(this.evalExpr(scopes, node.cond as Node))) this.exec(scopes, node.then as Node);
        else if (node.els) this.exec(scopes, node.els as Node);
        return;
      case "while":
        while (this.truthy(this.evalExpr(scopes, node.cond as Node))) {
          this.step(node.line);
          try { this.exec(scopes, node.body as Node); }
          catch (e) { if (e instanceof BreakSignal) break; if (!(e instanceof ContinueSignal)) throw e; }
        }
        return;
      case "dowhile":
        for (;;) {
          this.step(node.line);
          try { this.exec(scopes, node.body as Node); }
          catch (e) { if (e instanceof BreakSignal) break; if (!(e instanceof ContinueSignal)) throw e; }
          if (!this.truthy(this.evalExpr(scopes, node.cond as Node))) break;
        }
        return;
      case "for": {
        const inner = [...scopes, new Map()];
        if (node.init) this.exec(inner, node.init as Node);
        for (;;) {
          this.step(node.line);
          if (node.cond && !this.truthy(this.evalExpr(inner, node.cond as Node))) break;
          try { this.exec(inner, node.body as Node); }
          catch (e) { if (e instanceof BreakSignal) break; if (!(e instanceof ContinueSignal)) throw e; }
          if (node.step) this.evalExpr(inner, node.step as Node);
        }
        return;
      }
      case "return":
        throw new ReturnSignal(node.value ? this.evalExpr(scopes, node.value as Node) : 0);
      case "break": throw new BreakSignal();
      case "continue": throw new ContinueSignal();
      default:
        throw new CError(`লাইন ${node.line}: এই অংশটা এখনো সাপোর্ট করে না।`);
    }
  }

  readTarget(scopes: Scope[], node: Node): { get: () => Value; set: (v: Value) => void; type: string } {
    if (node.t === "var") {
      const name = node.name as string;
      const v = this.lookup(scopes, name);
      if (!v) throw new CError(`লাইন ${node.line}: "${name}" নামে কোনো ভ্যারিয়েবল ডিক্লেয়ার করা হয়নি। আগে int/float/char দিয়ে ডিক্লেয়ার করো।`);
      if ("items" in v) throw new CError(`লাইন ${node.line}: "${name}" একটা অ্যারে — ইনডেক্স দাও, যেমন ${name}[0]।`);
      return { get: () => v.value, set: (nv) => { v.value = this.coerce(v.type, nv); }, type: v.type };
    }
    if (node.t === "index") {
      const arrNode = node.arr as Node;
      if (arrNode.t !== "var") throw new CError(`লাইন ${node.line}: অ্যারে ইনডেক্স বুঝতে পারিনি।`);
      const name = arrNode.name as string;
      const v = this.lookup(scopes, name);
      if (!v || !("items" in v)) throw new CError(`লাইন ${node.line}: "${name}" নামে কোনো অ্যারে পাওয়া যায়নি।`);
      const idx = Math.trunc(this.num(this.evalExpr(scopes, node.index as Node)));
      if (idx < 0 || idx >= v.items.length) {
        throw new CError(`লাইন ${node.line}: ${name}[${idx}] অ্যারের বাইরে — সাইজ ${v.items.length}, ইনডেক্স ০ থেকে ${v.items.length - 1} পর্যন্ত।`);
      }
      return {
        get: () => v.items[idx] as Value,
        set: (nv) => { v.items[idx] = this.coerce(v.type, nv); },
        type: v.type,
      };
    }
    throw new CError(`লাইন ${node.line}: এখানে মান বসানো (assign) যায় না।`);
  }

  evalExpr(scopes: Scope[], node: Node): Value {
    this.step(node.line);
    switch (node.t) {
      case "num": return node.value as number;
      case "str": return node.value as string;
      case "chr": return node.value as string;
      case "var": {
        const name = node.name as string;
        const v = this.lookup(scopes, name);
        if (!v) throw new CError(`লাইন ${node.line}: "${name}" নামে কোনো ভ্যারিয়েবল ডিক্লেয়ার করা হয়নি।`);
        if ("items" in v) {
          if (v.type === "char") return v.items.join("").replace(/\0.*$/s, "");
          throw new CError(`লাইন ${node.line}: "${name}" একটা অ্যারে — ইনডেক্স দাও, যেমন ${name}[0]।`);
        }
        return v.value;
      }
      case "index": return this.readTarget(scopes, node).get();
      case "cast": {
        const v = this.evalExpr(scopes, node.expr as Node);
        return this.coerce(node.type as string, v);
      }
      case "unary": {
        const op = node.op as string;
        if (op === "&") return this.evalExpr(scopes, node.expr as Node); // handled specially in scanf
        if (op === "++" || op === "--") {
          const target = this.readTarget(scopes, node.expr as Node);
          const nv = this.num(target.get()) + (op === "++" ? 1 : -1);
          target.set(nv);
          return target.get();
        }
        const v = this.evalExpr(scopes, node.expr as Node);
        if (op === "-") return -this.num(v);
        if (op === "+") return this.num(v);
        if (op === "!") return this.truthy(v) ? 0 : 1;
        throw new CError(`লাইন ${node.line}: "${op}" অপারেটর সাপোর্ট করে না।`);
      }
      case "postfix": {
        const target = this.readTarget(scopes, node.expr as Node);
        const old = target.get();
        target.set(this.num(old) + ((node.op as string) === "++" ? 1 : -1));
        return old;
      }
      case "assign": {
        const target = this.readTarget(scopes, node.target as Node);
        const op = node.op as string;
        let value = this.evalExpr(scopes, node.value as Node);
        if (op !== "=") {
          const cur = this.num(target.get());
          const rhs = this.num(value);
          value = op === "+=" ? cur + rhs : op === "-=" ? cur - rhs : op === "*=" ? cur * rhs
            : op === "/=" ? (target.type === "int" ? Math.trunc(cur / rhs) : cur / rhs)
            : cur % rhs;
        }
        target.set(value);
        return target.get();
      }
      case "ternary":
        return this.truthy(this.evalExpr(scopes, node.cond as Node))
          ? this.evalExpr(scopes, node.a as Node)
          : this.evalExpr(scopes, node.b as Node);
      case "bin": {
        const op = node.op as string;
        if (op === "&&") {
          return this.truthy(this.evalExpr(scopes, node.left as Node)) &&
            this.truthy(this.evalExpr(scopes, node.right as Node)) ? 1 : 0;
        }
        if (op === "||") {
          return this.truthy(this.evalExpr(scopes, node.left as Node)) ||
            this.truthy(this.evalExpr(scopes, node.right as Node)) ? 1 : 0;
        }
        const l = this.evalExpr(scopes, node.left as Node);
        const r = this.evalExpr(scopes, node.right as Node);
        const ln = this.num(l);
        const rn = this.num(r);
        switch (op) {
          case "+": return ln + rn;
          case "-": return ln - rn;
          case "*": return ln * rn;
          case "/": {
            if (rn === 0) throw new CError(`লাইন ${node.line}: শূন্য দিয়ে ভাগ করা যায় না!`);
            const bothInt = Number.isInteger(ln) && Number.isInteger(rn) &&
              this.exprIsInt(scopes, node.left as Node) && this.exprIsInt(scopes, node.right as Node);
            return bothInt ? Math.trunc(ln / rn) : ln / rn;
          }
          case "%": {
            if (Math.trunc(rn) === 0) throw new CError(`লাইন ${node.line}: শূন্য দিয়ে ভাগশেষ (%) বের করা যায় না!`);
            return Math.trunc(ln) % Math.trunc(rn);
          }
          case "<": return ln < rn ? 1 : 0;
          case ">": return ln > rn ? 1 : 0;
          case "<=": return ln <= rn ? 1 : 0;
          case ">=": return ln >= rn ? 1 : 0;
          case "==": return ln === rn ? 1 : 0;
          case "!=": return ln !== rn ? 1 : 0;
        }
        throw new CError(`লাইন ${node.line}: "${op}" অপারেটর সাপোর্ট করে না।`);
      }
      case "call": return this.callFunction(scopes, node);
      default:
        throw new CError(`লাইন ${node.line}: এই এক্সপ্রেশনটা এখনো সাপোর্ট করে না।`);
    }
  }

  exprIsInt(scopes: Scope[], node: Node): boolean {
    if (node.t === "num") return !(node.isFloat as boolean);
    if (node.t === "chr") return true;
    if (node.t === "var") {
      const v = this.lookup(scopes, node.name as string);
      return !!v && !("items" in v) && (v.type === "int" || v.type === "char");
    }
    if (node.t === "index") {
      const arrNode = node.arr as Node;
      if (arrNode.t === "var") {
        const v = this.lookup(scopes, arrNode.name as string);
        return !!v && "items" in v && (v.type === "int" || v.type === "char");
      }
      return false;
    }
    if (node.t === "cast") return node.type === "int" || node.type === "char";
    if (node.t === "bin") return this.exprIsInt(scopes, node.left as Node) && this.exprIsInt(scopes, node.right as Node);
    if (node.t === "unary" || node.t === "postfix") return this.exprIsInt(scopes, node.expr as Node);
    if (node.t === "call") {
      const fn = this.functions.get(node.name as string);
      return fn ? fn.retType === "int" || fn.retType === "char" : false;
    }
    return false;
  }

  formatPrintf(format: string, args: Value[], line: number): string {
    let ai = 0;
    return format.replace(/%([-+ 0#]*)(\d+)?(?:\.(\d+))?(l|h)?([difcseEg%])/g, (_whole, _flags, width, prec, _len, spec) => {
      if (spec === "%") return "%";
      if (ai >= args.length) throw new CError(`লাইন ${line}: printf-এ ফরম্যাট অনুযায়ী মান কম দেওয়া হয়েছে।`);
      const v = args[ai++] as Value;
      let s: string;
      if (spec === "d" || spec === "i") s = String(Math.trunc(this.num(v)));
      else if (spec === "f" || spec === "e" || spec === "E" || spec === "g") {
        const p = prec !== undefined ? parseInt(prec, 10) : 6;
        s = spec === "f" ? this.num(v).toFixed(p) : String(this.num(v));
      } else if (spec === "c") s = typeof v === "string" ? v.charAt(0) : String.fromCharCode(Math.trunc(v));
      else s = typeof v === "string" ? v : String(v);
      if (width) {
        const w = parseInt(width, 10);
        const leftAlign = (_flags as string).includes("-");
        const padChar = (_flags as string).includes("0") && !leftAlign ? "0" : " ";
        while (s.length < w) s = leftAlign ? s + " " : padChar + s;
      }
      return s;
    });
  }

  callFunction(scopes: Scope[], node: Node): Value {
    const name = node.name as string;
    const argNodes = node.args as Node[];
    if (name === "printf") {
      if (argNodes.length === 0) throw new CError(`লাইন ${node.line}: printf-এর ভিতরে স্ট্রিং দিতে হবে।`);
      const fmt = this.evalExpr(scopes, argNodes[0] as Node);
      if (typeof fmt !== "string") throw new CError(`লাইন ${node.line}: printf-এর প্রথমটা স্ট্রিং হতে হবে, যেমন printf("Hello");`);
      const args = argNodes.slice(1).map((a) => this.evalExpr(scopes, a));
      this.print(this.formatPrintf(fmt, args, node.line));
      return 0;
    }
    if (name === "puts") {
      const v = argNodes[0] ? this.evalExpr(scopes, argNodes[0]) : "";
      this.print(`${typeof v === "string" ? v : String(v)}\n`);
      return 0;
    }
    if (name === "putchar") {
      const v = argNodes[0] ? this.evalExpr(scopes, argNodes[0]) : 0;
      this.print(typeof v === "string" ? v.charAt(0) : String.fromCharCode(Math.trunc(v)));
      return 0;
    }
    if (name === "scanf") {
      if (argNodes.length < 2) throw new CError(`লাইন ${node.line}: scanf-এ ফরম্যাট আর ভ্যারিয়েবলের ঠিকানা (&) দিতে হবে।`);
      const fmt = this.evalExpr(scopes, argNodes[0] as Node);
      if (typeof fmt !== "string") throw new CError(`লাইন ${node.line}: scanf-এর প্রথমটা স্ট্রিং হতে হবে।`);
      const specs = [...fmt.matchAll(/%(l|h)?([difcs])/g)].map((m) => m[2] as string);
      let read = 0;
      specs.forEach((spec, i) => {
        const argNode = argNodes[i + 1];
        if (!argNode) return;
        const targetNode = argNode.t === "unary" && argNode.op === "&" ? (argNode.expr as Node) : argNode;
        const token = this.inputTokens[this.inputPos];
        if (token === undefined) {
          throw new CError(`লাইন ${node.line}: scanf ইনপুট চাইছে, কিন্তু ইনপুট বক্সে আর মান নেই। নিচের ইনপুট বক্সে মান লিখে আবার রান করো।`);
        }
        this.inputPos++;
        read++;
        if (spec === "s") {
          if (targetNode.t === "var") {
            const v = this.lookup(scopes, targetNode.name as string);
            if (v && "items" in v) { v.items = [...token, "\0"]; return; }
          }
          throw new CError(`লাইন ${node.line}: %s দিয়ে পড়তে char অ্যারে লাগবে, যেমন char name[50];`);
        }
        const target = this.readTarget(scopes, targetNode);
        if (spec === "c") target.set(token.charAt(0));
        else if (spec === "f") target.set(parseFloat(token) || 0);
        else target.set(parseInt(token, 10) || 0);
      });
      return read;
    }
    if (name === "sqrt" || name === "pow" || name === "abs" || name === "fabs") {
      const vals = argNodes.map((a) => this.num(this.evalExpr(scopes, a)));
      if (name === "sqrt") return Math.sqrt(vals[0] ?? 0);
      if (name === "pow") return Math.pow(vals[0] ?? 0, vals[1] ?? 0);
      return Math.abs(vals[0] ?? 0);
    }
    const fn = this.functions.get(name);
    if (!fn) {
      throw new CError(`লাইন ${node.line}: "${name}" নামে কোনো ফাংশন পাওয়া যায়নি। printf/scanf ছাড়া নিজের ফাংশন হলে আগে ডিফাইন করো।`);
    }
    const params = fn.params as { type: string; name: string }[];
    const local: Scope = new Map();
    params.forEach((p, i) => {
      const argNode = argNodes[i];
      const v = argNode ? this.evalExpr(scopes, argNode) : 0;
      local.set(p.name, { type: p.type, value: this.coerce(p.type, v) });
    });
    try {
      this.execBlock([local], fn.body as Node, false);
    } catch (e) {
      if (e instanceof ReturnSignal) return this.coerce(fn.retType as string, e.value);
      throw e;
    }
    return 0;
  }

  run(globals: Node[]) {
    for (const g of globals) this.declare([this.globals], g);
    const main = this.functions.get("main");
    if (!main) throw new CError("main() ফাংশন পাওয়া যায়নি। int main() { ... } দিয়ে প্রোগ্রাম শুরু করো।");
    try {
      this.execBlock([new Map()], main.body as Node, false);
    } catch (e) {
      if (!(e instanceof ReturnSignal)) throw e;
    }
  }
}

export function runC(source: string, input: string): CRunResult {
  const interpHolder: { interp: Interpreter | null } = { interp: null };
  try {
    const toks = tokenize(source);
    if (toks.length === 0) return { output: "", error: "কোড বক্স খালি — কিছু C কোড লিখে রান করো।" };
    const parser = new Parser(toks);
    const { functions, globals } = parser.parseProgram();
    const interp = new Interpreter(functions, input);
    interpHolder.interp = interp;
    interp.run(globals);
    return { output: interp.output, error: null };
  } catch (e) {
    const partial = interpHolder.interp?.output ?? "";
    if (e instanceof CError) return { output: partial, error: e.message };
    if (e instanceof BreakSignal || e instanceof ContinueSignal) {
      return { output: partial, error: "break/continue শুধু লুপের ভিতরে ব্যবহার করা যায়।" };
    }
    return { output: partial, error: "কোডে কোথাও ভুল আছে — ব্র্যাকেট, সেমিকোলন আর বানান মিলিয়ে দেখো।" };
  }
}

export const C_EXAMPLES: { name: string; code: string; input: string }[] = [
  {
    name: "Hello World",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    char name[] = "Miskatul Miskat";\n    printf("Hello, %s!\\n", name);\n    printf("Chapter 5: Programming Language\\n");\n    return 0;\n}`,
  },
  {
    name: "যোগ-বিয়োগ",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int a = 25, b = 10;\n    int sum = a + b;\n    int sub = a - b;\n    printf("Sum = %d\\n", sum);\n    printf("Sub = %d\\n", sub);\n    printf("Average = %.2f\\n", (float)sum / 2);\n    return 0;\n}`,
  },
  {
    name: "scanf ইনপুট",
    input: "15 7",
    code: `#include <stdio.h>\nint main() {\n    int a, b;\n    printf("Two numbers: ");\n    scanf("%d %d", &a, &b);\n    printf("%d + %d = %d\\n", a, b, a + b);\n    return 0;\n}`,
  },
  {
    name: "জোড়-বিজোড় (if-else)",
    input: "17",
    code: `#include <stdio.h>\nint main() {\n    int n;\n    scanf("%d", &n);\n    if (n % 2 == 0) {\n        printf("%d is Even\\n", n);\n    } else {\n        printf("%d is Odd\\n", n);\n    }\n    return 0;\n}`,
  },
  {
    name: "গ্রেড (else if)",
    input: "82",
    code: `#include <stdio.h>\nint main() {\n    int mark;\n    scanf("%d", &mark);\n    printf("Name: Miskatul Miskat\\n");\n    if (mark >= 80) printf("Grade: A+\\n");\n    else if (mark >= 70) printf("Grade: A\\n");\n    else if (mark >= 60) printf("Grade: A-\\n");\n    else if (mark >= 50) printf("Grade: B\\n");\n    else printf("Grade: F\\n");\n    return 0;\n}`,
  },
  {
    name: "for লুপ: যোগফল",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int i, sum = 0;\n    for (i = 1; i <= 10; i++) {\n        sum = sum + i;\n    }\n    printf("1+2+...+10 = %d\\n", sum);\n    return 0;\n}`,
  },
  {
    name: "while লুপ: নামতা",
    input: "7",
    code: `#include <stdio.h>\nint main() {\n    int n, i = 1;\n    scanf("%d", &n);\n    while (i <= 10) {\n        printf("%d x %d = %d\\n", n, i, n * i);\n        i++;\n    }\n    return 0;\n}`,
  },
  {
    name: "অ্যারে",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int marks[5] = {85, 92, 78, 90, 88};\n    int i, sum = 0, max = marks[0];\n    for (i = 0; i < 5; i++) {\n        sum += marks[i];\n        if (marks[i] > max) max = marks[i];\n    }\n    printf("Total = %d\\n", sum);\n    printf("Average = %.2f\\n", (float)sum / 5);\n    printf("Highest = %d\\n", max);\n    return 0;\n}`,
  },
  {
    name: "ফাংশন",
    input: "",
    code: `#include <stdio.h>\nint square(int x) {\n    return x * x;\n}\nint main() {\n    int i;\n    for (i = 1; i <= 5; i++) {\n        printf("%d er borggo = %d\\n", i, square(i));\n    }\n    return 0;\n}`,
  },
  {
    name: "তারার প্যাটার্ন",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int i, j;\n    for (i = 1; i <= 5; i++) {\n        for (j = 1; j <= i; j++) {\n            printf("* ");\n        }\n        printf("\\n");\n    }\n    return 0;\n}`,
  },
];
