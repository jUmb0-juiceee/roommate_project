import "./style.css";
import Client from "./client";
export const metadata = {
  title: "ROOMMATE · Жильё и соседи",
  description: "Поиск соседей и совместная аренда",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <Client>{children}</Client>
      </body>
    </html>
  );
}
