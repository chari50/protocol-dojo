import { units } from "../../content/load";
import { ShareProgress } from "../import/ShareProgress";
import { href } from "../shell/router";

/** Placeholder home. Ticket 03 replaces this with the C design (building cutaway, totals, nextStep). */
export function HomeScreen() {
  const list = units.filter((u) => !u.hidden);
  return (
    <section class="sheet" aria-labelledby="home-h" style={{ marginTop: 0 }}>
      <h1 id="home-h">ホーム</h1>
      <p class="placeholder" style={{ marginTop: 12 }}>
        ここに建物の断面図、次の5分で身につくこと、累計、テーマの一覧が入ります。
      </p>
      <ul>
        {list.map((u) => (
          <li key={u.id}>
            <a href={href.unit(u.id)}>
              {u.id} {u.title}
            </a>
          </li>
        ))}
      </ul>
      <p>
        <a href={href.unit("sample")}>画面の枠の見本を開く</a>
      </p>
      <ShareProgress />
    </section>
  );
}
