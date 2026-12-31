import ts from "typescript";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix as path } from "node:path";
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
  encoding: "utf8",
})
  .split(/\r?\n/)
  .filter((f) => /^(apps|packages)\/.*\.tsx?$/.test(f));
const deps = new Map(),
  lengths = [],
  functions = [],
  cycles = new Set();
let any = 0,
  casts = 0,
  disabled = 0,
  broad = 0;
for (const f of files) {
  const src = readFileSync(f, "utf8"),
    ast = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true);
  lengths.push([src.trimEnd().split("\n").length, f]);
  disabled += (src.match(/@ts-(ignore|nocheck|expect-error)/g) || []).length;
  broad += (src.match(/Record<string,\s*any>/g) || []).length;
  const edges = [];
  deps.set(f, edges);
  function visit(node) {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const base = path.join(path.dirname(f), node.moduleSpecifier.text);
      const dest = files.find((g) =>
        [base + ".ts", base + ".tsx", base + "/index.ts"].includes(g),
      );
      if (dest) edges.push(dest);
    }
    if (node.kind === ts.SyntaxKind.AnyKeyword) any++;
    if (ts.isAsExpression(node)) casts++;
    if (ts.isFunctionLike(node) && node.body) {
      const start = ast.getLineAndCharacterOfPosition(node.getStart()).line;
      const end = ast.getLineAndCharacterOfPosition(node.end).line;
      const name =
        node.name?.getText() ??
        (ts.isCallExpression(node.parent)
          ? node.parent.arguments[0]?.getText().slice(0, 40)
          : undefined) ??
        "callback";
      functions.push([end - start + 1, f + ":" + (start + 1) + " " + name]);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
}
const seen = new Set();
function walk(f, stack = []) {
  if (stack.includes(f)) {
    cycles.add(stack.slice(stack.indexOf(f)).concat(f).join(" → "));
    return;
  }
  if (seen.has(f)) return;
  seen.add(f);
  for (const d of deps.get(f)) walk(d, [...stack, f]);
}
files.forEach((f) => walk(f));
const top = (rows) => rows.sort((a, b) => b[0] - a[0]).slice(0, 6);
console.log(
  JSON.stringify({
    files: files.length,
    lines: lengths.reduce((sum, [n]) => sum + n, 0),
    any,
    broad,
    casts,
    disabled,
    api: top(lengths.filter(([, f]) => f.startsWith("apps/api"))),
    web: top(lengths.filter(([, f]) => f.startsWith("apps/web"))),
    largest: top(functions),
    largeComponents: functions.filter(
      ([n, f]) => n >= 150 && f.includes(".tsx:") && / [A-Z]/.test(f),
    ).length,
    cycles: [...cycles],
  }),
);
