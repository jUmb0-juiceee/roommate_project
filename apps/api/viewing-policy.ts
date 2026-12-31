export interface ViewingState {
  done: boolean;
  owner: string;
  uid: string;
  approvals: string[];
  live: boolean;
  state: string;
  proposer?: string | null;
  proposals?: string[];
  slot: Date | null;
}
export const pending = "Согласование",
  sent = "Отправлена",
  open = "Обсуждение",
  proposed = "Предложено время",
  confirmed = "Просмотр подтверждён",
  viewed = "Посмотрели";
export const terminal = [
  "Отозвана",
  "Отклонена",
  "Отмена",
  "Заселились",
  "Без сделки",
  "Расхождение ответов",
];
export const actions = [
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
export function available(r: ViewingState, uid: string) {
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
      (!approved || ((r.proposals?.length ?? 0) > 1 && r.proposer !== uid)) &&
      r.slot &&
      r.slot.getTime() > Date.now()
    )
      list.push("Подтвердить");
    list.push("Перенести");
  }
  if (r.state === confirmed) {
    if (!approved && r.slot && r.slot.getTime() <= Date.now())
      list.push("Посмотрели");
    list.push("Отменить");
    if (!r.approvals.length && r.live) list.push("Перенести");
  }
  if (r.state === viewed && !approved) list.push("Заселились", "Без сделки");
  return list;
}
