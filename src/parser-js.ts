import ts from "typescript";
import type { ExportInfo, FileAnalysis, FunctionInfo, ImportInfo } from "./types.js";

/**
 * JS/TS/JSX/TSX parsing with the real TypeScript Compiler API.
 * No regex function extraction, no brace counting, no character cap:
 * function bodies are AST nodes, so strings / comments / template
 * literals can never confuse the boundary, and a 100 kB function is
 * parsed exactly like a 10-line one.
 */

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const mods = (node as { modifiers?: ts.NodeArray<ts.Modifier> }).modifiers;
  return !!mods?.some((m) => m.kind === kind);
}
const isExportedNode = (n: ts.Node) =>
  hasModifier(n, ts.SyntaxKind.ExportKeyword) || hasModifier(n, ts.SyntaxKind.DefaultKeyword);
const isAsyncNode = (n: ts.Node) =>
  hasModifier(n, ts.SyntaxKind.AsyncKeyword);

/** Structural tokens for one function body, by AST role. */
function tokensForBody(body: ts.Node, sf: ts.SourceFile): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    // Identifiers: role depends on the parent.
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      if (ts.isCallExpression(parent) && parent.expression === node) out.push("CALL");
      else if (ts.isPropertyAccessExpression(parent) && parent.name === node) out.push("PROP");
      else if (ts.isPropertyAssignment(parent) && parent.name === node) out.push("PROP");
      else if (ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent)) out.push("ID");
      else out.push("VAR");
      return; // identifiers have no children worth tokenising
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) { out.push("STR"); return; }
    if (ts.isNumericLiteral(node)) { out.push("NUM"); return; }
    if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) { out.push("BOOL"); return; }
    if (node.kind === ts.SyntaxKind.NullKeyword || node.kind === ts.SyntaxKind.UndefinedKeyword) { out.push("NULL"); return; }
    // Keywords / operators: keep the kind name so `if` != `for` != `return`.
    // NOTE: keywords are *tokens*, not child nodes, so we must walk with
    // getChildren() (below), not forEachChild() — otherwise IF/RETURN vanish.
    const kindName = ts.SyntaxKind[node.kind];
    if (/Keyword$/.test(kindName) || node.kind === ts.SyntaxKind.ReturnKeyword) out.push(kindName.replace(/Keyword$/, "").toUpperCase());
    else if (kindName === "PlusToken" || kindName === "MinusToken" || kindName === "AsteriskToken" || kindName === "SlashToken" ||
      kindName === "EqualsToken" || kindName === "LessThanToken" || kindName === "GreaterThanToken" ||
      kindName === "ExclamationToken" || kindName === "AmpersandAmpersandToken" || kindName === "BarBarToken" ||
      kindName === "QuestionToken" || kindName === "ColonToken" || kindName === "CommaToken" ||
      kindName === "OpenBraceToken" || kindName === "CloseBraceToken" || kindName === "OpenParenToken" || kindName === "CloseParenToken" ||
      kindName === "OpenBracketToken" || kindName === "CloseBracketToken" || kindName === "DotToken" ||
      kindName === "ArrowFunction" || kindName === "AwaitExpression") {
      out.push(kindName);
    }
    for (const child of node.getChildren(sf)) visit(child);
  };
  visit(body);
  return out;
}

function paramNames(params: ts.NodeArray<ts.ParameterDeclaration>): string[] {
  return params.map((p) => p.name.getText());
}

/**
 * Module specifier text, or undefined when the specifier is not a string
 * literal. The TS parser error-recovers on intentionally invalid import
 * syntax — test fixtures and error-recovery baselines, e.g.
 * `import { a }, from "./x"` or the not-yet-supported
 * `import defer type * as ns1 from "./a"` — by producing an
 * ImportDeclaration whose moduleSpecifier is a BinaryExpression
 * (`*`, `, from`, `* as`), which has no `.text`. The old unchecked cast
 * `(node.moduleSpecifier as ts.StringLiteral).text` then produced an
 * ImportInfo with `module: undefined`, and buildFixPlan crashed on
 * `i.module.includes(...)` — the whole-repo TypeScript run died on the
 * 5 such imports in `tsc/testdata` (es6ImportNamedImportParsingError,
 * importDeferTypeConflict2, plus their .js baseline copies). An import
 * with no readable module specifier is not a resolvable import, so the
 * caller skips the entry instead of recording a broken one.
 */
function moduleSpecifierText(node: ts.ImportDeclaration | ts.ExportDeclaration): string | undefined {
  const ms = node.moduleSpecifier;
  if (!ms) return undefined;
  return ts.isStringLiteral(ms) ? ms.text : undefined;
}

export function parseJsFile(file: string, content: string): FileAnalysis {
  const isTsx = /\.[tj]sx$/.test(file);
  const scriptKind = file.endsWith(".tsx") ? ts.ScriptKind.TSX
    : file.endsWith(".jsx") ? ts.ScriptKind.JSX
    : file.endsWith(".ts") ? ts.ScriptKind.TS
    : file.endsWith(".js") || file.endsWith(".mjs") || file.endsWith(".cjs") ? ts.ScriptKind.JS
    : ts.ScriptKind.Unknown;
  const sf = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, /* setParentNodes */ true, scriptKind);
  void isTsx;

  const functions: FunctionInfo[] = [];
  const exports: ExportInfo[] = [];
  const imports: ImportInfo[] = [];
  const referenced = new Set<string>();
  const namespaces = new Set<string>();
  const declaredNames = new Set<string>(); // declaration names — never counted as references

  const addFn = (name: string, kind: string, node: ts.Node, body: ts.Node | undefined, exported: boolean, asyncFlag: boolean, params: string[]) => {
    const tokens = body ? tokensForBody(body, sf) : [];
    const kindHistogram: Record<string, number> = {};
    for (const t of tokens) kindHistogram[t] = (kindHistogram[t] ?? 0) + 1;
    functions.push({
      name, file, kind, isExported: exported, isAsync: asyncFlag, params,
      normalizedTokens: tokens, tokenCount: tokens.length,
      start: node.getStart(sf), end: node.getEnd(), kindHistogram,
    });
    declaredNames.add(name);
  };

  const visit = (node: ts.Node): void => {
    // ---- references: every identifier *use*, not just call callees ----
    // The old code only counted a name when it was the callee of a call
    // or a JSX/property name. That missed the most common uses in real
    // code: a function passed as a value (`arr.map(fnv1a)`), a constant
    // read in an expression (`[...LIMITATIONS]`, `x !== CACHE_VERSION`),
    // and — most importantly — a type name (`Partial<AnalyzerConfig>`,
    // a return type, an interface field). Those are all AST identifier
    // uses, and comments/strings still never produce one, so the
    // comment/string test still holds. Declaration names, property keys,
    // and import/export specifier names are *not* uses, so they are
    // excluded here; imports are counted separately via the import list.
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isDeclName =
        parent && (
          (ts.isVariableDeclaration(parent) && parent.name === node) ||
          (ts.isFunctionDeclaration(parent) && parent.name === node) ||
          (ts.isParameter(parent) && parent.name === node) ||
          (ts.isInterfaceDeclaration(parent) && parent.name === node) ||
          (ts.isTypeAliasDeclaration(parent) && parent.name === node) ||
          (ts.isClassDeclaration(parent) && parent.name === node) ||
          (ts.isClassExpression(parent) && parent.name === node) ||
          (ts.isEnumDeclaration(parent) && parent.name === node) ||
          (ts.isEnumMember(parent) && parent.name === node) ||
          (ts.isMethodDeclaration(parent) && parent.name === node) ||
          (ts.isMethodSignature(parent) && parent.name === node) ||
          (ts.isGetAccessorDeclaration(parent) && parent.name === node) ||
          (ts.isSetAccessorDeclaration(parent) && parent.name === node) ||
          (ts.isPropertyDeclaration(parent) && parent.name === node) ||
          (ts.isPropertySignature(parent) && parent.name === node) ||
          (ts.isTypeParameterDeclaration(parent) && parent.name === node)
        );
      const isKeyOrSpecifier =
        parent && (
          (ts.isPropertyAssignment(parent) && parent.name === node) ||
          (ts.isImportSpecifier(parent)) ||
          (ts.isExportSpecifier(parent)) ||
          (ts.isNamespaceImport(parent)) ||
          (ts.isImportClause(parent) && parent.name === node) ||
          (ts.isLabeledStatement(parent)) ||
          (ts.isBreakStatement(parent)) ||
          (ts.isContinueStatement(parent))
        );
      if (!isDeclName && !isKeyOrSpecifier) referenced.add(node.text);
      return; // identifiers have no children worth visiting
    }
    // ---- references (AST only: comments / strings are not nodes) ----
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee)) referenced.add(callee.text);
      else if (ts.isPropertyAccessExpression(callee)) {
        referenced.add(callee.name.text);
        if (ts.isIdentifier(callee.expression)) namespaces.add(callee.expression.text);
      }
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      if (ts.isIdentifier(tag)) referenced.add(tag.text);
      else if (ts.isPropertyAccessExpression(tag)) referenced.add(tag.name.text);
    }
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
      referenced.add(node.name.text);
    }
    if (ts.isImportSpecifier(node) || ts.isImportClause(node)) { /* handled below */ }

    // ---- imports / re-exports ----
    if (ts.isImportDeclaration(node)) {
      // mod === undefined: unparseable module specifier (see
      // moduleSpecifierText) — skip the import entry; the bound names are
      // still recorded below so they are not mistaken for dead exports.
      const mod = moduleSpecifierText(node);
      const clause = node.importClause;
      if (clause?.name) { if (mod !== undefined) imports.push({ importedName: "default", localName: clause.name.text, module: mod, file, kind: "default" }); referenced.add(clause.name.text); }
      if (clause?.namedBindings) {
        if (ts.isNamespaceImport(clause.namedBindings)) {
          namespaces.add(clause.namedBindings.name.text);
          if (mod !== undefined) imports.push({ importedName: "*", localName: clause.namedBindings.name.text, module: mod, file, kind: "namespace" });
        } else if (ts.isNamedImports(clause.namedBindings)) {
          if (mod !== undefined) {
            for (const el of clause.namedBindings.elements) {
              imports.push({ importedName: (el.propertyName ?? el.name).text, localName: el.name.text, module: mod, file, kind: "named" });
            }
          }
        }
      }
    }
    if (ts.isExportDeclaration(node)) {
      const mod = moduleSpecifierText(node) ?? "";
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          const name = (el.propertyName ?? el.name).text;
          // `export type { Foo }` re-exports a type, not a runtime value.
          const isType = node.isTypeOnly || el.isTypeOnly;
          exports.push({ name, file, kind: isType ? "type" : "reexport" });
          if (mod) imports.push({ importedName: name, localName: el.name.text, module: mod, file, kind: "reexport" });
        }
      } else if (node.exportClause === undefined) {
        exports.push({ name: "*", file, kind: "reexport" });
      }
    }
    if (ts.isExportAssignment(node)) {
      exports.push({ name: "default", file, kind: "default" });
      if (ts.isIdentifier(node.expression)) referenced.add(node.expression.text);
    }
    if (ts.isImportEqualsDeclaration(node)) {
      referenced.add(node.name.text);
    }

    // ---- functions: every shape, not just `function f()` / `const f = () =>` ----
    if (ts.isFunctionDeclaration(node)) {
      const name = node.name?.text ?? "default";
      addFn(name, "function", node, node.body, isExportedNode(node), isAsyncNode(node), paramNames(node.parameters));
      if (isExportedNode(node)) exports.push({ name, file, kind: hasModifier(node, ts.SyntaxKind.DefaultKeyword) ? "default" : "function" });
    } else if (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
      const name = node.name ? node.name.getText(sf) : "anonymous";
      const parent = node.parent;
      const kind = ts.isClassDeclaration(parent) || ts.isClassExpression(parent) ? "class-method" : "method";
      addFn(name, kind, node, node.body, isExportedNode(node), isAsyncNode(node), paramNames(node.parameters));
    } else if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      // Name comes from the parent: variable, property, export, or argument.
      const parent = node.parent;
      let name = "anonymous";
      let exported = false;
      if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) { name = parent.name.text; exported = isExportedNode(parent.parent?.parent as ts.Node); }
      else if (ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) name = parent.name.text;
      else if (ts.isExportAssignment(parent)) { name = "default"; exported = true; }
      else if (ts.isCallExpression(parent)) name = "callback";
      addFn(name, ts.isArrowFunction(node) ? "arrow" : "function", node, node.body, exported, isAsyncNode(node), paramNames(node.parameters));
    } else if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      const name = node.name?.text;
      if (name && isExportedNode(node)) exports.push({ name, file, kind: "class" });
      if (name) declaredNames.add(name);
    } else if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && isExportedNode(node)) {
          exports.push({ name: decl.name.text, file, kind: "variable" });
        }
        if (ts.isIdentifier(decl.name)) declaredNames.add(decl.name.text);
      }
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      // Type-only exports are erased at runtime. They are not runtime
      // dead code, and their liveness is decided by the types that use
      // them, not by a call graph — see dead-exports.ts.
      if (node.name && isExportedNode(node)) exports.push({ name: node.name.text, file, kind: "type" });
    }

    ts.forEachChild(node, visit);
  };
  visit(sf);

  // A declaration name is not a use of itself — but declaration identifiers
  // are never added as references in the first place (only call sites,
  // JSX tags and property accesses are), so do NOT delete declared names
  // here: that would erase genuine internal calls to other functions.
  // Namespace bindings themselves are not references to an export name.
  for (const ns of namespaces) referenced.delete(ns);

  return {
    file,
    language: "js",
    isTest: /\.(?:test|spec)\.|__tests__|\/tests?\//.test(file),
    functions, exports, imports,
    referencedNames: [...referenced],
    namespaceBindings: [...namespaces],
  };
}
