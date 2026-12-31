import { csvReport } from "../../../packages/contracts/ledger";
export function pages(i: number, set: (n: number) => void, n: number) {
  return (
    <div className="row">
      {i > 0 && <button onClick={() => set(i - 1)}>Назад</button>}
      {n === 20 && <button onClick={() => set(i + 1)}>Далее</button>}
    </div>
  );
}
export function Download({
  title,
  rows,
}: {
  title: string;
  rows: (string | number)[][];
}) {
  return (
    <button
      className="alt"
      onClick={() => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([csvReport(rows)], { type: "text/csv;charset=utf-8" }),
        );
        a.download = title + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }}
    >
      {title} · CSV {title.startsWith("Итоги") ? "" : "этой страницы"}
    </button>
  );
}
