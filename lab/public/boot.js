const root = document.querySelector("#lab");
async function boot(key) {
  if (key) {
    history.replaceState(null, "", "/lab/");
    const r = await fetch("/lab/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-product-lab": "1" },
      body: JSON.stringify({ key }),
    });
    if (!r.ok) throw Error();
  }
  const app = await import("./app.js");
  await app.start();
}
boot(new URLSearchParams(location.hash.slice(1)).get("key")).catch(() => {
  root.innerHTML = `<article class="login"><small>ROOMMATE · PRODUCT LAB</small><h2>Вход в лабораторию</h2><p>Выполните <code>pnpm lab:open</code> в папке проекта. Откройте личную ссылку или вставьте её ниже. Не передавайте ссылку другим людям.</p><form><label>Личная ссылка или ключ<input type="password" autocomplete="off" required></label><button>Открыть лабораторию</button></form></article>`;
  root.querySelector("form").onsubmit = (ev) => {
    ev.preventDefault();
    const k = root.querySelector("input").value.trim().split("#key=").pop();
    if (/^[a-f0-9]{64}$/.test(k)) {
      location.hash = "key=" + k;
      location.reload();
    } else root.querySelector("input").value = "";
  };
});
