import { createHash } from "node:crypto";
import { z } from "zod";
import { route, id, page } from "./routes";
import { query, check, one, sql, notify, Row } from "./db";
import { summary, membership, roster } from "./groups";
import { readers, allowed } from "./contact";
import { text } from "../../packages/contracts";
import { plans } from "./catalog";
import { cost, housingConflicts } from "./cost";
const pending = "Согласование",
  sent = "Отправлена",
  open = "Обсуждение",
  proposed = "Предложено время",
  confirmed = "Просмотр подтверждён",
  viewed = "Посмотрели";
const terminal = [
  "Отозвана",
  "Отклонена",
  "Отмена",
  "Заселились",
  "Без сделки",
  "Расхождение ответов",
];
async function eligibility(
  l: Row,
  people: Row[],
  date: string,
  revision: number,
) {
  check(l.live && l.revision === revision, "Объект изменился или недоступен");
  check(
    l.capacity >= people.length && l.available <= date,
    "Проверьте вместимость и свободную дату",
  );
  if (people.length > 1) {
    const errors = housingConflicts(
      l,
      people.map((p) => p.profile),
    );
    check(!errors.length, errors.join(", "));
    const s = summary(people);
    check(
      !s.conflict &&
        s.sizes.includes(String(people.length)) &&
        l.details.sharing !== "Нет" &&
        s.city === l.city &&
        date >= s.start &&
        date <= s.end &&
        l.details.months <= s.max,
      "Группа или даты не подходят",
    );
    for (const { profile: p } of people)
      check(
        p.districtRule !== "Строго" ||
          !p.districts.length ||
          p.districts.includes(l.district),
        "Район не подходит",
      );
  }
  for (const p of people) await allowed(l.owner, p.id);
}
async function record(r: Row, actor: string, body: string) {
  await query(
    sql`insert into event(rid,actor,body) values(${r.id},${actor},${body})`,
  );
  await notify(
    [...r.participants, ...(r.submitted ? [r.owner] : [])].filter(
      (id) => id !== actor,
    ),
    "Заявка · " + r.state,
    "/applications?id=" + r.id,
  );
}
const revision = z.number().int().positive();
route(
  "POST applications",
  z.strictObject({
    id,
    revision,
    group: z.boolean(),
    date: z.iso.date(),
    intro: text,
    body: z.string().trim().min(1).max(1500),
    slots: text,
  }),
  async (d, u) => {
    const l = await one(
      sql`select id,owner,capacity,city,district,rent,kind,available::text,details,revision,(state='Опубликовано' and expires>now()) live from listing where id=${d.id}`,
    );
    const gid = d.group ? (await membership(u.id)).id : null;
    const people = gid ? await roster(gid) : [{ id: u.id }];
    check(!gid || people.length > 1, "Нужны минимум два участника");
    await eligibility(l, people, d.date, d.revision);
    const estimate = cost(
      l,
      people.length,
      gid ? people.map((p) => ({ ...p.profile, id: p.id })) : [],
      gid ? (await plans(gid)).get(l.id) : undefined,
    );
    const details = {
      split: gid
        ? {
            agreed: estimate.agreed,
            shares: estimate.shares,
            extra: estimate.extra,
            unknown: estimate.entryUnknown,
          }
        : null,
      intro: d.intro,
      date: d.date,
      body: d.body,
      slots: d.slots,
      monthly: estimate.monthly,
      unknown: estimate.monthlyUnknown,
    };
    const r = await one(
      sql`insert into request(lid,uid,gid,revision,participants,details,state,submitted,approvals) values(${l.id},${u.id},${gid},${d.revision}::int,${people.map((p) => p.id)}::text[],${JSON.stringify(details)}::jsonb,${gid ? pending : sent},${!gid},${gid ? [u.id] : []}::text[]) returning id,participants,state,submitted`,
    );
    await record({ ...r, owner: l.owner }, u.id, r.state + " · " + u.name);
    return { id: r.id };
  },
);
const access = (uid: string) =>
  sql`((r.submitted and l.owner=${uid}) or (${uid}=any(r.participants) and (r.gid is null or exists(select from member m where m.gid=r.gid and m.uid=${uid}))))`;
const actions = [
  "Согласовать",
  "Отозвать",
  "Обсудить",
  "Отклонить",
  "Предложить время",
  "Подтвердить",
  "Перенести",
  "Отменить",
  "Посмотрели",
  "Заселились",
  "Без сделки",
] as const;
function available(r: Row, uid: string) {
  if (r.done) return [];
  const owner = uid === r.owner,
    initiator = uid === r.uid,
    approved = r.approvals.includes(uid),
    canSuggest = owner || initiator;
  const list: string[] = [];
  if (!owner && [pending, sent, open, proposed].includes(r.state))
    list.push("Отозвать");
  if (!r.live && ![confirmed, viewed].includes(r.state)) return list;
  if (r.state === pending && !owner && !approved) list.push("Согласовать");
  if (r.state === sent && owner) list.push("Обсудить", "Отклонить");
  if (r.state === open && canSuggest) list.push("Предложить время");
  if (r.state === proposed) {
    if (
      (!approved || (r.proposals?.length > 1 && r.proposer !== uid)) &&
      r.slot.getTime() > Date.now()
    )
      list.push("Подтвердить");
    list.push("Перенести");
  }
  if (r.state === confirmed) {
    if (!approved && r.slot.getTime() <= Date.now()) list.push("Посмотрели");
    list.push("Отменить");
    if (!r.approvals.length && r.live) list.push("Перенести");
  }
  if (r.state === viewed && !approved) list.push("Заселились", "Без сделки");
  return list;
}
route(
  "GET applications",
  z.strictObject({
    id: id.optional(),
    page,
    scope: z.enum(["in", "out"]).optional(),
  }),
  async (f, u) => {
    const rows =
      await query(sql`select (select body from request_note where rid=r.id and uid=${u.id}) private_note,r.proposals,r.proposer,r.preferences->${u.id}::text mine,r.id,r.uid,r.gid,r.version,r.state,r.slot,r.details,r.cid,r.done,r.approvals,cardinality(r.negative) negatives,array(select item from visit_check where uid=${u.id} and rid=r.id) checks,r.participants,l.owner,l.title,(l.state='Опубликовано' and l.expires>now() and l.revision=r.revision) live from request r join listing l on l.id=r.lid where ${access(u.id)}
 ${f.id ? sql`and r.id=${f.id}` : sql``}${f.scope ? sql`and (l.owner=${u.id})=${f.scope === "in"}` : sql``}
 order by (select max(id) from event where rid=r.id) desc,r.id limit 20 offset ${f.page * 20}`);
    return Promise.all(
      rows.map(async (r) => {
        const { participants, approvals, ...data } = r;
        return {
          ...data,
          count: participants.length,
          approved: approvals.length,
          actions: available(r, u.id),
          events: await query(
            sql`select id,body,created from event where rid=${r.id} order by id desc limit 100`,
          ),
        };
      }),
    );
  },
);
route(
  "POST applications/action",
  z.strictObject({
    id,
    version: revision,
    action: z.enum(actions),
    slot: z.iso.datetime().optional(),
    choices: z.array(z.iso.datetime()).max(5).optional(),
    reason: text.optional(),
  }),
  async (d, u) => {
    const r = await one(
      sql`select r.*,l.owner,l.rent,l.kind,l.city,l.district,l.capacity,l.available::text,l.details conditions,l.revision currentrevision,(l.state='Опубликовано' and l.expires>now() and l.revision=r.revision) live from request r join listing l on l.id=r.lid where r.id=${d.id} and ${access(u.id)} for update`,
    );
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(d))
      .digest("hex");
    if (
      d.version < r.version &&
      (
        await query(
          sql`select 1 from request_action where rid=${d.id} and uid=${u.id} and version=${d.version} and payload->>'hash'=${fingerprint}`,
        )
      ).length
    )
      return;
    check(
      d.version === r.version && available(r, u.id).includes(d.action),
      "Состояние изменилось или действие недоступно",
    );
    await query(
      sql`insert into request_action values(${d.id},${d.version}::int,${u.id},jsonb_build_object('hash',${fingerprint}::text))`,
    );
    const all = [...r.participants, r.owner];
    let {
      state,
      slot,
      proposer,
      cid,
      approvals,
      submitted,
      proposals,
      preferences,
    } = r;
    const vote = (ids: string[]) => {
      approvals = [...approvals, u.id];
      return ids.every((x) => approvals.includes(x));
    };
    switch (d.action) {
      case "Согласовать":
        if (vote(r.participants)) {
          const members = await roster(r.gid);
          check(
            members.length === r.participants.length &&
              members.every((p) => r.participants.includes(p.id)),
          );
          await eligibility(
            { ...r, details: r.conditions, revision: r.currentrevision },
            members,
            r.details.date,
            r.revision,
          );
          submitted = true;
          state = sent;
        }
        break;
      case "Отозвать":
        state = "Отозвана";
        break;
      case "Отклонить":
        state = "Отклонена";
        break;
      case "Обсудить":
        state = open;
        cid = (
          await one(sql`insert into chat(kind) values('Заявка') returning id`)
        ).id;
        await readers(cid, all);
        break;
      case "Предложить время":
        check(
          d.slot && Date.parse(d.slot) > Date.now(),
          "Выберите будущее время",
        );
        proposals = Array.from(
          new Set(
            [d.slot, ...(d.choices ?? [])].map((v) =>
              new Date(v).toISOString(),
            ),
          ),
        ).sort();
        check(
          proposals.length <= 5 &&
            proposals.every((v: string) => Date.parse(v) > Date.now()),
          "Выберите до пяти будущих вариантов",
        );
        slot = new Date(proposals[proposals.length - 1]);
        preferences = { [u.id]: proposals };
        proposer = u.id;
        state = proposed;
        break;
      case "Подтвердить":
        check(slot.getTime() > Date.now(), "Время прошло, предложите другое");
        if (proposals.length > 1) {
          check(
            d.choices &&
              d.choices.every(
                (x) => proposals.includes(x) && Date.parse(x) > Date.now(),
              ),
            "Отметьте удобное время",
          );
          preferences[u.id] = d.choices;
          approvals = all.filter((x) => preferences[x]?.length);
          const common = proposals.find(
            (v: string) =>
              Date.parse(v) > Date.now() &&
              all.every((x) => preferences[x]?.includes(v)),
          );
          if (common) {
            state = confirmed;
            slot = new Date(common);
          }
        } else if (vote(all)) state = confirmed;
        if (state === confirmed) {
          const busy = await query(
            sql`select r.id from request r join listing l on l.id=r.lid where r.id<>${r.id} and not r.done and r.state=${confirmed} and r.slot>${slot}::timestamptz-interval '1 hour' and r.slot<${slot}::timestamptz+interval '1 hour' and (r.lid=${r.lid} or l.owner=any(${all}::text[]) or r.participants && ${all}::text[]) limit 1`,
          );
          check(
            !busy.length,
            "Это время уже занято. Выберите вариант с интервалом от часа",
          );
        }

        break;
      case "Перенести":
        await query(sql`delete from visit_check where rid=${d.id}`);
        state = open;
        slot = null;
        proposer = null;
        break;
      case "Отменить":
        check(d.reason, "Укажите причину");
        state = "Отмена";
        break;
      case "Посмотрели":
        if (vote(all)) state = viewed;
        break;
      case "Заселились":
      case "Без сделки":
        if (d.action === "Без сделки") r.negative.push(u.id);
        if (vote(all))
          state =
            r.negative.length === 0
              ? "Заселились"
              : r.negative.length === all.length
                ? "Без сделки"
                : "Расхождение ответов";
        break;
    }
    if (state !== proposed) {
      proposals = [];
      preferences = {};
    }
    if (state !== r.state) approvals = state === proposed ? [u.id] : [];
    const done = terminal.includes(state);
    if (done && cid)
      await query(sql`update chat set closed=true where id=${cid}`);
    await query(
      sql`update request set proposals=${proposals}::text[],preferences=${JSON.stringify(preferences)}::jsonb,alerted=case when state=${confirmed} then alerted else false end,negative=${r.negative}::text[],state=${state},slot=${slot}::timestamptz,proposer=${proposer},approvals=${approvals}::text[],submitted=${submitted},done=${done},cid=${cid},version=version+1 where id=${d.id}`,
    );
    await record(
      { ...r, state, submitted },
      u.id,
      [
        u.name,
        d.action,
        r.state + " → " + state,
        state === proposed
          ? proposals.join(", ")
          : (slot || r.slot)?.toISOString(),
        d.reason,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  },
);
route("GET calendar", z.strictObject({ id }), async (f, u, req, res) => {
  const r = await one(
    sql`select r.id,r.slot,r.version from request r join listing l on l.id=r.lid where r.id=${f.id} and ${access(u.id)} and r.state=${confirmed} and not r.done`,
  );
  const utc = (date: Date) =>
    date
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ROOMMATE//Visit//RU",
    "BEGIN:VEVENT",
    "UID:" + r.id + "@roommate.local",
    "SEQUENCE:" + r.version,
    "DTSTAMP:" + utc(new Date()),
    "DTSTART:" + utc(r.slot),
    "SUMMARY:Просмотр жилья ROOMMATE",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  res.attachment("visit.ics").type("text/calendar").send(lines.join("\r\n"));
});
route(
  "POST applications/check",
  z.strictObject({
    id,
    slot: z.iso.datetime(),
    item: z.number().int().min(0).max(14),
    checked: z.boolean(),
  }),
  async (d, u) => {
    await one(
      sql`select r.id from request r join listing l on l.id=r.lid where r.id=${d.id} and r.slot=${d.slot}::timestamptz and r.state=${confirmed} and ${access(u.id)} for update`,
    );
    if (d.checked)
      await query(
        sql`insert into visit_check values(${d.id},${u.id},${d.item}::int) on conflict do nothing`,
      );
    else
      await query(
        sql`delete from visit_check where rid=${d.id} and uid=${u.id} and item=${d.item}`,
      );
  },
);

route(
  "POST applications/note",
  z.strictObject({ id, private_note: z.string().trim().max(1500) }),
  async (d, u) => {
    await one(
      sql`select r.id from request r join listing l on l.id=r.lid where r.id=${d.id} and ${access(u.id)}`,
    );
    await query(
      sql`insert into request_note values(${d.id},${u.id},${d.private_note}) on conflict(rid,uid) do update set body=excluded.body`,
    );
  },
);
