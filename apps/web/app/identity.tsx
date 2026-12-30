import { useForm } from "react-hook-form";
import { useState } from "react";
import { Fields, Field, Data, useAction, api, flash, Act } from "./ui";
import {
  complete,
  extraFields,
  visibleExtras,
  socialLevels,
  goals,
  yes,
  rules,
  habits,
} from "../../../packages/contracts";
export function Auth({
  signup,
  refData,
  back,
}: {
  signup: boolean;
  refData: Data;
  back: string;
}) {
  const send = useAction();
  const [demo, set] = useState("");
  return (
    <article className="narrow">
      <h1>{signup ? "Регистрация" : "Вход"}</h1>
      <form
        key={demo}
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "auth/" + (signup ? "register" : "login"),
            Object.fromEntries(new FormData(e.currentTarget)),
            signup ? "/profile" : back,
          );
        }}
      >
        {signup && (
          <label>
            Имя
            <input name="name" required />
          </label>
        )}
        <label>
          Электронная почта
          <input
            type="email"
            name="email"
            required
            defaultValue={demo ? demo + "@room.test" : ""}
          />
        </label>
        <label>
          Пароль · от 12 символов
          <input
            name="password"
            type="password"
            minLength={12}
            maxLength={128}
            required
            defaultValue={demo ? refData.password : ""}
          />
        </label>
        {signup && (
          <>
            <label>
              <input type="checkbox" name="adult" required /> Мне есть 18 лет
            </label>
            <label>
              <input type="checkbox" name="terms" required /> Принимаю{" "}
              <a href="/rules" target="_blank">
                правила и обработку данных
              </a>
            </label>
          </>
        )}
        <button>{signup ? "Создать аккаунт" : "Войти"}</button>
      </form>
      <a href={signup ? "/login" : "/register"}>
        {signup ? "Уже есть аккаунт" : "Зарегистрироваться"}
      </a>
      {!signup && refData.demo && (
        <div className="row">
          Заполнить для демо{" "}
          {refData.accounts.map((a: string) => (
            <button className="alt" key={a} onClick={() => set(a)}>
              {a}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
export function Upload({
  ids,
  onChange,
  max = 1,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max?: number;
}) {
  const [busy, set] = useState(false);
  return (
    <div className="stack">
      <div className="row">
        {ids.map((id, i) => (
          <div key={id}>
            <img
              alt={i ? "Фото" : "Обложка"}
              className="avatar"
              src={"/api/v1/media?id=" + id}
            />
            <button
              type="button"
              className="alt"
              onClick={() => onChange(ids.filter((x) => x !== id))}
            >
              Убрать
            </button>
            {i > 0 && (
              <button
                type="button"
                onClick={() => {
                  const copy = [...ids];
                  copy.splice(i, 1);
                  copy.splice(i - 1, 0, id);
                  onChange(copy);
                }}
              >
                ← Раньше
              </button>
            )}
            {i > 0 && (
              <button
                type="button"
                onClick={() => onChange([id, ...ids.filter((x) => x !== id)])}
              >
                На обложку
              </button>
            )}
          </div>
        ))}
      </div>
      {ids.length < max && (
        <label>
          {busy ? "Загрузка…" : "Фото до 5 МБ"}
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 5242880) return flash("Файл больше 5 МБ");
              const reader = new FileReader();
              set(true);
              reader.onload = async () => {
                try {
                  const r = await api("media/upload", { data: reader.result });
                  onChange([...ids, r.id]);
                } catch (e) {
                  flash(String(e));
                } finally {
                  set(false);
                }
              };
              reader.readAsDataURL(file);
            }}
          />
        </label>
      )}
    </div>
  );
}
export function Profile({
  initial,
  refData,
}: {
  initial: Data;
  refData: Data;
}) {
  const { state, resumeOn, ...values } = initial;
  const [until, pause] = useState(resumeOn || "");
  const [step, set] = useState(0),
    send = useAction();
  const { register, getValues, watch, setValue } = useForm<Data>({
    defaultValues: {
      city: refData.cities[0].id,
      districts: [],
      basis: "Все расходы",
      districtRule: "Строго",
      min: 6,
      max: 12,
      size: "2 или 3",
      ...values,
    },
  });
  const steps: Field[][] = [
    [
      ["name", "Имя", "text"],
      ["age", "Возраст (18+, по желанию)", "number", true],
      ["bio", "О себе", "textarea", true],
      ["goal", "Что ищете", [...goals]],
      ["city", "Город", refData.cities.map((c: Data) => c.id)],
    ],
    [
      ["districtRule", "Районы", [...rules]],
      ["budget", "Максимум в месяц, ₽", "number"],
      ["basis", "Что входит", ["Все расходы", "Только аренда"]],
      ["low", "Желательно от, ₽", "number", true],
      ["entry", "На въезд, ₽", "number", true],
      ["startdate", "Заезд с", "date"],
      ["enddate", "Заезд до", "date"],
      ["min", "Минимум месяцев", "number"],
      ["max", "Максимум месяцев", "number"],
      ["size", "Человек вместе со мной", ["2", "3", "2 или 3"]],
    ],
    [
      ...habits.flatMap((h, i): Field[] => [
        [
          h,
          ["Сон", "Чистота", "Шум", "Гости"][i],
          i ? ["1", "2", "3"] : ["Ранний", "Поздний", "Гибкий"],
        ],
        [h + "Rule", "Важность", [...rules]],
      ]),
      ["pet", "Есть питомец", [...yes]],
      ["pets", "Питомцы соседа", ["Можно", "Нежелательно", "Нельзя"]],
      ["smoke", "Курю дома", [...yes]],
      ["smoking", "Курение соседа", ["Можно", "Нежелательно", "Нельзя"]],
      ["remote", "Работаю из дома", [...yes], true],
    ],
  ];
  const save = (state: string) => {
    const data = Object.fromEntries(
      Object.entries(getValues()).filter(([, v]) => v !== "" && v != null),
    );
    if (state !== "Черновик") {
      const r = complete.safeParse(data);
      if (!r.success)
        return flash(
          "Проверьте " +
            r.error.issues
              .map(
                (x) =>
                  steps.flat().find((f) => f[0] === x.path[0])?.[1] ||
                  x.message,
              )
              .join(", "),
        );
    }
    return send(
      "profile",
      { state, data, resumeOn: state === "Пауза" && until ? until : undefined },
      state === "Активна" ? "/people" : "/profile",
    );
  };
  const avatar = watch("avatar"),
    gallery = watch("gallery") || [],
    hidden: string[] = watch("hidden") || [];
  const required = steps.flat().filter((f) => !f[3]);
  const percent = Math.round(
    (100 * required.filter(([k]) => !!watch(k)).length) / required.length,
  );
  return (
    <article className="narrow">
      <h2>Анкета · {state}</h2>
      <p>Основные поля заполнены на {percent}%</p>
      {step === 0 && (
        <details>
          <summary>Больше обо мне · по желанию</summary>
          <p>Дополнительные фотографии видны вместе с анкетой.</p>
          <Upload
            max={4}
            ids={gallery}
            onChange={(v) => setValue("gallery", v)}
          />
          {Object.entries(extraFields).map(([k, label]) => (
            <div key={k}>
              {k !== "remote" && (
                <Fields
                  fields={[
                    [
                      k,
                      label,
                      k === "social" ? [...socialLevels] : "text",
                      true,
                    ],
                  ]}
                  register={register}
                />
              )}
              <label>
                <input
                  type="checkbox"
                  checked={hidden.includes(k)}
                  onChange={(e) =>
                    setValue(
                      "hidden",
                      e.target.checked
                        ? [...hidden, k]
                        : hidden.filter((x) => x !== k),
                    )
                  }
                />{" "}
                Скрыть «{label}»
              </label>
            </div>
          ))}
        </details>
      )}
      <p>
        Шаг {step + 1} из 3 · {["Знакомство", "Условия", "Привычки"][step]}
      </p>
      <progress className="w-full" max="3" value={step + 1} />
      {step === 0 && (
        <Upload
          ids={avatar ? [avatar] : []}
          onChange={(ids) => setValue("avatar", ids[0] || "")}
        />
      )}
      {step === 1 && (
        <details>
          <summary>Районы · {watch("districts")?.length || "любой"}</summary>
          <div className="fields">
            {refData.cities
              .find((c: Data) => c.id === watch("city"))
              ?.districts.map((d: string) => (
                <label key={d}>
                  <input type="checkbox" value={d} {...register("districts")} />{" "}
                  {d}
                </label>
              ))}
          </div>
        </details>
      )}
      {step === 2 && (
        <small>
          1 — минимум, 3 — максимум. Для гостей от редких до частых.
        </small>
      )}
      <form
        key={step}
        onSubmit={(e) => {
          e.preventDefault();
          if (step < 2) set(step + 1);
          else save("Активна");
        }}
      >
        <Fields fields={steps[step]} register={register} />
        <div className="row">
          {step > 0 && (
            <button type="button" className="alt" onClick={() => set(step - 1)}>
              Назад
            </button>
          )}
          <button>{step < 2 ? "Далее" : "Активировать"}</button>
        </div>
      </form>
      <div className="row">
        {[
          "Черновик",
          ...(step === 2 ? ["Заполнена"] : []),
          ...(["Пауза", "Скрыта", "Активна"].includes(state)
            ? ["Пауза", "Скрыта"]
            : []),
        ].map((s) => (
          <button key={s} onClick={() => save(s)} className="alt">
            {s}
          </button>
        ))}
      </div>
      <details>
        <summary>Предпросмотр</summary>
        <h2>
          {watch("name")} {watch("age")}
        </h2>
        <p>{watch("bio")}</p>
        {[avatar, ...gallery].filter(Boolean).map((id) => (
          <img
            key={id}
            className="avatar"
            src={"/api/v1/media?id=" + id}
            alt="Фото анкеты"
          />
        ))}
        {Object.entries(visibleExtras(watch())).map(([k, v]) => (
          <p key={k}>
            {extraFields[k as keyof typeof extraFields]} · {String(v)}
          </p>
        ))}
        {watch("goal")} · {watch("budget")} ₽ ·{" "}
        {watch("districts")?.join(", ") || "Любой район"}
      </details>
      {["Активна", "Пауза", "Скрыта", "Заполнена"].includes(state) && (
        <details>
          <summary>Управление поиском</summary>
          <label>
            Автоматически возобновить с даты (UTC)
            <input
              type="date"
              value={until}
              onChange={(e) => pause(e.target.value)}
            />
          </label>
          <div className="row">
            <button onClick={() => save("Пауза")}>Приостановить поиск</button>
            <button onClick={() => save("Активна")}>
              {state === "Активна"
                ? "Обновить актуальность"
                : "Возобновить поиск"}
            </button>
            <button onClick={() => save("Скрыта")}>
              Жильё найдено · скрыть
            </button>
          </div>
        </details>
      )}
      <a href="/blocks">Настройки, сеансы и поддержка →</a>
      <Act path="auth/logout" next="/">
        Выйти
      </Act>
    </article>
  );
}
