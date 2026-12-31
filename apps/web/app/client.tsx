"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Auth, Profile } from "./identity";
import { useData, Data, List } from "./ui";
import type { Me } from "../../../packages/contracts";
import { People } from "./people";
import { Housing } from "./housing";
import { Groups } from "./groups";
import { Incoming } from "./joining";
import { Journey } from "./journey";
import { Admin } from "./admin";
function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname().slice(1);
  const [msg, set] = useState(""),
    [params, update] = useState<URLSearchParams>();
  useEffect(() => {
    update(new URLSearchParams(location.search));
    let timer: ReturnType<typeof setTimeout>;
    const show = (e: Event) => {
      if (!(e instanceof CustomEvent) || typeof e.detail !== "string") return;
      set(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => set(""), 5500);
    };
    window.addEventListener("status", show);
    return () => window.removeEventListener("status", show);
  }, []);
  const reference = useData("reference"),
    refData = reference.data;
  const auth = useData<Me>("session", true),
    me = auth.data?.id ? auth.data : undefined;
  const profile = useData(path === "profile" && me ? "profile" : "");
  const nav: Data = me
    ? {
        app: "Обзор",
        people: "Соседи",
        housing: "Жильё",
        messages: "Чаты " + (me.messages || ""),
        group: "Группа",
        applications: "Заявки",
        notifications: "Уведомления " + (me.unread || ""),
        profile: me.name,
        ...(me.role !== "user" && { admin: "Управление" }),
      }
    : { housing: "Жильё", login: "Войти", register: "Регистрация" };
  function content() {
    if (!path) return children;
    if (path === "rules")
      return (
        <article>
          <h1>Правила локального демо</h1>Только 18+. Используйте вымышленные
          сведения. Данные и сообщения сохраняются локально. Анкета видна
          участникам поиска, объявления публичны. Не публикуйте контакты, адреса
          и документы. Не переводите деньги до проверки жилья и полномочий
          автора. Модерация не гарантирует безопасность. Деактивация сохраняет
          историю. Удаление в настройках обезличивает данные. Копии у других
          участников, аудит, обращения модерации и резервные копии могут
          остаться. Текст не проходил юридическую проверку.
        </article>
      );
    if (auth.error || reference.error) return "Сервис временно недоступен";
    if (!params || !refData || auth.isPending) return "Загрузка…";
    const props = { path, params, me, refData };
    if (path === "housing") return <Housing {...props} />;
    if (!me)
      return (
        <Auth
          signup={path === "register"}
          refData={refData}
          back={
            ["login", "register"].includes(path)
              ? "/app"
              : "/" + encodeURIComponent(path) + location.search
          }
        />
      );
    if (path === "profile")
      return profile.data ? (
        <Profile initial={profile.data} refData={refData} />
      ) : (
        profile.error?.message || "Загрузка…"
      );
    if (["people", "messages", "notifications", "blocks"].includes(path))
      return <People {...props} />;
    if (["saved", "listings"].includes(path)) return <Housing {...props} />;
    if (path === "group") return <Groups {...props} />;
    if (path === "applications") return <Journey {...props} />;
    if (path === "admin")
      return me.role === "user" ? "Нет прав" : <Admin {...props} />;
    return (
      <>
        <h1>Здравствуйте, {me.name}</h1>
        <div className="cards">
          <article>
            <h2>Анкета · {me.state}</h2>
            <a
              className="btn"
              href={me.state === "Активна" ? "/people" : "/profile"}
            >
              {me.state === "Активна" ? "Искать соседей" : "Заполнить анкету"}
            </a>
            <a href="/blocks">Блокировки и настройки</a>
          </article>
          <article>
            <h2>Моё жильё</h2>
            <a href="/saved">Избранное и ссылки</a>
            <a href="/listings">Мои объявления → разместить</a>
            <a href="/applications">Заявки и просмотры</a>
          </article>
        </div>
        <Overview />
        <h2>Последние события</h2>
        <List
          path="notifications"
          render={(n) => <a href={n.path}>{n.body}</a>}
        />
      </>
    );
  }
  return (
    <>
      {refData?.demo && (
        <div className="demo">
          Демонстрационные данные · люди и объявления вымышлены
        </div>
      )}
      <header>
        <a className="logo" href="/">
          ROOMMATE
        </a>
        <nav>
          {Object.entries(nav).map(([k, v]) => (
            <a key={k} className={path === k ? "active" : ""} href={"/" + k}>
              {v}
            </a>
          ))}
        </nav>
      </header>
      <main className="stack">
        <Incoming me={me} path={path} />
        {content()}
      </main>
      <footer>
        <a href="/rules">Правила, безопасность и данные · 18+</a>
      </footer>
      {msg && (
        <div role="status" className="alert">
          {msg}
        </div>
      )}
    </>
  );
}
export default function Client({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Shell>{children}</Shell>
    </QueryClientProvider>
  );
}
function Overview() {
  const { data: o } = useData("overview", true);
  if (!o) return null;
  return (
    <div className="cards">
      <article>
        <h2>Совместный поиск</h2>
        <a href="/messages">Взаимные интересы · {o.matches}</a>
        <a href="/group">
          {o.members ? "В группе · " + o.members : "Приглашения в группу"} →
        </a>
        {o.visit && (
          <a href={"/applications?id=" + o.visit.id}>
            Просмотр · {o.visit.title} ·{" "}
            {new Date(o.visit.slot).toLocaleString("ru")}
          </a>
        )}
      </article>
      <article>
        <h2>Новые объявления</h2>
        {o.offers.map((x: Data) => (
          <a key={x.id} href={"/housing?id=" + x.id}>
            {x.title} · {x.rent} ₽ за{" "}
            {x.kind === "Место"
              ? "место"
              : x.kind === "Комната"
                ? "комнату"
                : "квартиру"}
          </a>
        ))}
        {!o.offers.length && "Нет активных объявлений"}
      </article>
    </div>
  );
}
