import { useAction, Data, Act, flash, api } from "./ui";
import { useState } from "react";
export function Evidence({ row, me, canEdit, receipt = false }: Data) {
  const [busy, set] = useState(false),
    send = useAction(),
    images = row.images ?? [];
  if (!images.length && !canEdit) return null;
  return (
    <details>
      <summary>
        {receipt ? "Чеки" : "Фотографии"} · {images.length}/3
      </summary>
      <p>
        Перед загрузкой скройте личные и платёжные данные.{" "}
        {receipt
          ? "Снимки доступны составу этого периода, включая архив."
          : "Фото доступны в пределах этой подборки."}
      </p>
      {images.map((x: Data) => (
        <div key={x.id}>
          <img
            loading="lazy"
            alt={receipt ? "Чек" : "Жильё"}
            src={"/api/v1/media?id=" + x.id}
          />
          {me.id === x.uid && (
            <Act
              path="media/link"
              data={{ target: row.id, id: x.id, receipt, remove: true }}
              confirmText="Отозвать доступ к снимку?"
            >
              Убрать снимок
            </Act>
          )}
        </div>
      ))}
      {canEdit && images.length < 3 && (
        <label>
          Снимок до 5 МБ
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > 5242880) return flash("Файл больше 5 МБ");
              const reader = new FileReader();
              set(true);
              reader.onerror = () => {
                set(false);
                flash("Ошибка чтения");
              };
              reader.onload = async () => {
                try {
                  const { id } = await api("media/upload", {
                    purpose: "private",
                    data: reader.result,
                  });
                  await send("media/link", { id, target: row.id, receipt });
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
    </details>
  );
}
