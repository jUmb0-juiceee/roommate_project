"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { equipment } from "../../../packages/contracts";
import { useState } from "react";
export type Data = Record<string, any>;
import { apiFailure, balanceResponse } from "../../../packages/contracts/api";
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly requestId?: string,
  ) {
    super(message);
  }
}
export async function api<T = Data>(
  path: string,
  body?: Data,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/v1/" + path, {
      credentials: "same-origin",
      cache: "no-store",
      signal,
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Roommate": "1" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RequestError("Проверьте соединение и повторите запрос", 0);
  }
  const value = await res.json().catch(() => null);
  if (!res.ok || value === null) {
    const parsed = apiFailure.safeParse(value);
    throw new RequestError(
      parsed.success
        ? parsed.data.message
        : res.status === 401
          ? "Войдите в аккаунт"
          : "Запрос не выполнен",
      res.status,
      parsed.data?.requestId ?? res.headers.get("x-request-id") ?? undefined,
    );
  }
  return value;
}
export function useBalance(enabled: boolean) {
  return useQuery({
    queryKey: ["balance"],
    enabled,
    queryFn: async ({ signal }) =>
      balanceResponse.parse(await api<unknown>("balance", undefined, signal)),
    retry: 1,
  });
}
export function useData<T = Data>(path: string, poll = false) {
  return useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<T>(path, undefined, signal),
    enabled: !!path,
    refetchInterval: poll ? (q) => (q.state.error ? 16000 : 4000) : false,
    retry: (count, error) =>
      count < 1 &&
      (!(error instanceof RequestError) ||
        !error.status ||
        error.status >= 500),
  });
}
export function useAction() {
  const qc = useQueryClient();
  return async (path: string, body: Data = {}, next?: string) => {
    try {
      const result = await api(path, body);
      if (next) location.assign(next.replace(":id", result.id));
      else {
        await qc.invalidateQueries();
        flash(result.message || "Готово");
      }
      return true;
    } catch (e) {
      flash(String(e));
      return false;
    }
  };
}
export function flash(message: string) {
  window.dispatchEvent(new CustomEvent("status", { detail: message }));
}
export function Act({
  path,
  data,
  next,
  children,
  danger = false,
  confirmText,
}: {
  path: string;
  data?: Data;
  next?: string;
  children: React.ReactNode;
  danger?: boolean;
  confirmText?: string;
}) {
  const send = useAction(),
    [busy, set] = useState(false);
  return (
    <button
      disabled={busy}
      className={danger ? "danger" : "alt"}
      onClick={async () => {
        if (confirmText && !confirm(confirmText)) return;
        set(true);
        await send(path, data, next);
        set(false);
      }}
    >
      {children}
    </button>
  );
}
export function List({
  path,
  render,
  poll = false,
}: {
  path: string;
  render: (item: Data) => React.ReactNode;
  poll?: boolean;
}) {
  const [page, set] = useState(0);
  const q = useData<Data[]>(
    path + (path.includes("?") ? "&" : "?") + "page=" + page,
    poll,
  );
  if (q.error) return <p role="alert">{q.error.message}</p>;
  if (!q.data)
    return (
      <div role="status" className="skeleton">
        Загрузка…
      </div>
    );
  return (
    <>
      <div className="cards">
        {q.data.map((x) => (
          <article key={x.id}>{render(x)}</article>
        ))}
        {!q.data.length && (
          <p className="panel muted">
            Здесь пока пусто. Новые записи появятся автоматически при
            обновлении.
          </p>
        )}
      </div>
      <div className="row">
        {page > 0 && <button onClick={() => set(page - 1)}>Назад</button>}
        {q.data.length === 20 && (
          <button onClick={() => set(page + 1)}>Дальше</button>
        )}
      </div>
    </>
  );
}
export type Field = [string, string, string | string[], boolean?];
export function Fields({
  fields,
  value = {},
  register,
}: {
  fields: Field[];
  value?: Data;
  register?: (name: string) => Data;
}) {
  return (
    <div className="fields">
      {fields.map(([name, label, type, optional]) => {
        const props = {
          required: !optional,
          defaultValue: value[name] ?? "",
          name,
          ...register?.(name),
        };
        return (
          <label key={name}>
            {label}{" "}
            {type === "checkbox" ? (
              <input
                type="checkbox"
                name={name}
                defaultChecked={!!value[name]}
                required={!optional}
                {...register?.(name)}
              />
            ) : Array.isArray(type) ? (
              <select {...props}>
                <option value="">Выберите</option>
                {type.map((v) => (
                  <option key={v} value={v}>
                    {name === "equipment"
                      ? equipment[v as keyof typeof equipment]
                      : v}
                  </option>
                ))}
              </select>
            ) : type === "textarea" ? (
              <textarea {...props} />
            ) : (
              <input {...props} type={type} />
            )}
          </label>
        );
      })}
    </div>
  );
}
export function Form({
  saved,
  fields,
  path,
  extra,
  next,
  title,
  value,
}: {
  saved?: (data: FormData) => void;
  fields: Field[];
  path: string;
  extra?: Data;
  next?: string;
  title: string;
  value?: Data;
}) {
  const send = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (
          await send(
            path,
            { ...Object.fromEntries(new FormData(form)), ...extra },
            next,
          )
        ) {
          saved?.(new FormData(form));
          form.reset();
        }
      }}
    >
      <Fields fields={fields} value={value} />
      <button>{title}</button>
    </form>
  );
}
