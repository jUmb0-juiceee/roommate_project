import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { basename } from "node:path";
const { total, ...files } = JSON.parse(
  readFileSync("coverage/coverage-summary.json", "utf8"),
);
const metrics = ["statements", "branches", "functions", "lines"];
const baseline = [12.14, 16.23, 11.75, 11.7];
const lines = [
  "## ROOMMATE · Vitest V8",
  "",
  "|Область|Statements|Branches|Functions|Lines|",
  "|---|---:|---:|---:|---:|",
];
function row(label, values) {
  lines.push("|" + [label, ...values.map((x) => x.toFixed(2))].join("|") + "|");
}
row("v0.7", baseline);
row(
  "Сейчас",
  metrics.map((k) => total[k].pct),
);
row(
  "Разница, п.п.",
  metrics.map((k, i) => total[k].pct - baseline[i]),
);
const groups = {
  Backend: (p) => p.includes("/apps/api/"),
  Контракты: (p) => p.includes("/packages/contracts/"),
  "Доменное ядро": (p) =>
    [
      "balance.ts",
      "cost.ts",
      "group-policy.ts",
      "matching.ts",
      "ranking.ts",
      "viewing-policy.ts",
      "split.ts",
    ].includes(basename(p)),
  Адаптеры: (p) =>
    [
      "db.ts",
      "stream.ts",
      "operations.ts",
      "monitor.ts",
      "media.ts",
      "throttle.ts",
    ].includes(basename(p)),
};
for (const [label, match] of Object.entries(groups)) {
  const samples = Object.entries(files).filter(([p]) =>
    match(p.replaceAll("\\", "/")),
  );
  if (!samples.length) throw Error(label);
  row(
    label,
    metrics.map((k) => {
      const sum = (field) => samples.reduce((n, [, x]) => n + x[k][field], 0);
      return (100 * sum("covered")) / sum("total");
    }),
  );
}
lines.push(
  "",
  "Группы пересекаются. Frontend, SQL и отдельные процессы Playwright не измеряются.",
  "",
);
const report = lines.join("\n");
writeFileSync("coverage/comparison.md", report);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
console.log(report);
