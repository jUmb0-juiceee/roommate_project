import type { Row } from "./db";
import { match } from "./matching";
function constraints(ps: Row[]) {
  const narrow = ps.map((p) => p.districts || []).filter((ds) => ds.length);
  const districts = narrow.length
    ? narrow.reduce((a: string[], b: string[]) =>
        a.filter((d) => b.includes(d)),
      )
    : [];
  const sizes = ["2", "3"].filter((n) => ps.every((p) => p.size?.includes(n)));
  const strict = ps.filter(
    (p) => p.districtRule === "Строго" && p.districts?.length,
  );
  const strictConflict =
    strict.length > 0 &&
    !strict[0].districts.some((d: string) =>
      strict.every((p) => p.districts.includes(d)),
    );
  const conflict =
    strictConflict ||
    ps.some((p) => !p.budget) ||
    !sizes.some((n) => Number(n) >= ps.length) ||
    (!!narrow.length &&
      !districts.length &&
      ps.every((p) => p.districtRule === "Строго"));
  return { conflict, sizes, districts };
}
export function summary(rows: Row[]) {
  const ps = rows.map((x) => x.profile);
  const { conflict: invalid, sizes, districts } = constraints(ps);
  const conflict =
    invalid || ps.some((p, i) => ps.slice(i + 1).some((q) => !match(p, q)));
  return {
    conflict,
    sizes,
    districts,
    city: ps[0]?.city,
    budget: ps.reduce((s, p) => s + (p.budget || 0), 0),
    uncertain: ps.some((p) => p.basis !== "Все расходы"),
    start: ps
      .map((p) => p.startdate)
      .sort()
      .at(-1),
    end: ps.map((p) => p.enddate).sort()[0],
    min: Math.max(...ps.map((p) => p.min)),
    max: Math.min(...ps.map((p) => p.max)),
    members: rows.map(({ id, name }) => ({ id, name })),
  };
}

// Compute the invariant compatibility of the recruiting pair once per search.
export function assessThird(members: Row[]) {
  const profiles = members.map((x) => x.profile);
  const eligible = profiles.every(
    (x, i) =>
      x.size?.includes("3") && profiles.slice(i + 1).every((y) => match(x, y)),
  );
  return (p: Row) => {
    if (
      !eligible ||
      !p.size?.includes("3") ||
      constraints([...profiles, p]).conflict
    )
      return null;
    const scores: number[] = [];
    for (const x of profiles) {
      const result = match(x, p);
      if (!result) return null;
      scores.push(result.score ?? 0);
    }
    return scores;
  };
}
export function fitsThird(members: Row[], p: Row) {
  return assessThird(members)(p) !== null;
}
