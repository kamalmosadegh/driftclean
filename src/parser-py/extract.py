#!/usr/bin/env python3
"""DriftClean Python extractor — stdlib `ast` only, no third-party deps.

Reads one .py file, prints one JSON object to stdout:
  functions: [{name, kind, is_async, params, tokens, start, end, histogram}]
  exports:   top-level defs/classes/assignments + __all__ members.
             A file guarded by `if __name__ == "__main__"` is a script, not
             a library: its top-level defs are internal helpers, not a
             public export surface, so it reports no exports.
  imports:   [{imported_name, local_name, module, kind}]
  references: identifier names actually used (Name/Attribute), never comments/strings
  error:     parse error message, if any

Tokens are AST-derived, by role: VAR / CALL / ATTR / STR / NUM / BOOL,
plus node-type names (If/For/Return/Await/…). A string literal that merely
*mentions* a function name is never a reference, because ast never yields it.
Usage: python3 extract.py <file.py>
"""
import ast
import json
import sys


def tokens_for(body_nodes):
    out = []
    for node in ast.walk(ast.Module(body=body_nodes, type_ignores=[])):
        kind = type(node).__name__
        if isinstance(node, ast.Name):
            out.append("CALL" if isinstance(node.ctx, ast.Load) and _is_callee(node) else "VAR")
        elif isinstance(node, ast.Attribute):
            out.append("ATTR")
        elif isinstance(node, ast.Constant):
            if isinstance(node.value, str):
                out.append("STR")
            elif isinstance(node.value, bool):
                out.append("BOOL")
            elif isinstance(node.value, (int, float)):
                out.append("NUM")
            elif node.value is None:
                out.append("NULL")
        elif kind in ("If", "For", "While", "Return", "Await", "AsyncFor",
                      "AsyncWith", "Try", "ExceptHandler", "Raise", "Yield",
                      "Assign", "AugAssign", "Call", "BinOp", "Compare",
                      "BoolOp", "ListComp", "DictComp", "With", "Import"):
            out.append(kind.upper())
    return out


_CALLEE_IDS = set()


def _is_callee(node):
    return id(node) in _CALLEE_IDS


def collect(node):
    """Walk a function body; record callee Name nodes for role tagging."""
    for child in ast.walk(node):
        if isinstance(child, ast.Call) and isinstance(child.func, ast.Name):
            _CALLEE_IDS.add(id(child.func))
    toks = tokens_for(node.body)
    hist = {}
    for t in toks:
        hist[t] = hist.get(t, 0) + 1
    return toks, hist


def main():
    path = sys.argv[1]
    try:
        src = open(path, encoding="utf-8", errors="strict").read()
    except Exception as exc:  # unreadable file
        print(json.dumps({"error": str(exc)}))
        return
    try:
        tree = ast.parse(src, filename=path)
    except SyntaxError as exc:
        print(json.dumps({"error": f"SyntaxError line {exc.lineno}: {exc.msg}"}))
        return

    functions, exports, imports, refs, declared = [], [], [], set(), set()
    all_names = None

    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            toks, hist = collect(node)
            functions.append({
                "name": node.name, "kind": "python-def",
                "is_async": isinstance(node, ast.AsyncFunctionDef),
                "params": [a.arg for a in node.args.args],
                "tokens": toks, "histogram": hist,
                "start": node.lineno, "end": node.end_lineno or node.lineno,
            })
            exports.append({"name": node.name, "kind": "function"})
            declared.add(node.name)
        elif isinstance(node, ast.ClassDef):
            exports.append({"name": node.name, "kind": "class"})
            declared.add(node.name)
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    toks, hist = collect(item)
                    functions.append({
                        "name": f"{node.name}.{item.name}", "kind": "python-method",
                        "is_async": isinstance(item, ast.AsyncFunctionDef),
                        "params": [a.arg for a in item.args.args],
                        "tokens": toks, "histogram": hist,
                        "start": item.lineno, "end": item.end_lineno or item.lineno,
                    })
                    declared.add(item.name)
        elif isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name):
                    exports.append({"name": t.id, "kind": "variable"})
                    declared.add(t.id)
                    if isinstance(node.value, ast.Lambda):
                        toks, hist = collect(node.value)
                        functions.append({
                            "name": t.id, "kind": "lambda",
                            "is_async": False, "params": [a.arg for a in node.value.args.args],
                            "tokens": toks, "histogram": hist,
                            "start": node.lineno, "end": node.end_lineno or node.lineno,
                        })
        elif isinstance(node, ast.Import):
            for a in node.names:
                local = (a.asname or a.name).split(".")[0]
                imports.append({"imported_name": a.name, "local_name": local,
                                "module": a.name, "kind": "namespace" if a.asname else "named"})
        elif isinstance(node, ast.ImportFrom):
            for a in node.names:
                imports.append({"imported_name": a.name, "local_name": a.asname or a.name,
                                "module": node.module or "", "kind": "named"})
        elif isinstance(node, ast.Assign) and False:
            pass
        # __all__ = [...] — the authoritative export list, when present
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id == "__all__":
                    try:
                        all_names = [e.value for e in node.value.elts
                                     if isinstance(e, ast.Constant) and isinstance(e.value, str)]
                    except Exception:
                        pass

    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            refs.add(node.id)
        elif isinstance(node, ast.Attribute):
            refs.add(node.attr)
    # Do NOT subtract declared names from refs. A declaration is a Store
    # (or a parameter), never a Load, so a Load of the same name is a
    # genuine use — e.g. `collect()` calling `tokens_for()`. The old
    # `refs -= declared` erased every internal call, so every helper in
    # a Python file looked dead even when it was called in its own file.

    # A `if __name__ == "__main__"` guard marks a script, not a library.
    is_script = False
    for node in ast.walk(tree):
        if isinstance(node, ast.If) and isinstance(node.test, ast.Compare):
            test = node.test
            if (isinstance(test.left, ast.Name) and test.left.id == "__name__"
                    and len(test.comparators) == 1
                    and isinstance(test.comparators[0], ast.Constant)
                    and test.comparators[0].value == "__main__"):
                is_script = True

    if all_names is not None:
        exports = [{"name": n, "kind": "variable"} for n in all_names]
    elif is_script:
        exports = []

    print(json.dumps({
        "functions": functions, "exports": exports, "imports": imports,
        "references": sorted(refs), "namespaces": [],
    }))


if __name__ == "__main__":
    main()
