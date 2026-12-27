import { Layout } from "./Layout.tsx";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Printer,
  Upload,
  ChevronLeft,
  ChevronRight,
  FileText,
  LogOut,
  Search,
  ScanLine,
  RefreshCw,
  Inbox,
  History,
} from "lucide-react";
import type { Job, State } from "../server/policy.ts";
import "./style.css";
type Snapshot = {
  pairingId?: string;
  printer: string;
  live: boolean;
  jobs: Job[];
};
const labels: Record<State, string> = {
  pending: "На розгляді",
  queued: "У черзі",
  sending: "Передача",
  sent: "Передано Windows",
  cancelled: "Скасовано",
  unknown: "Перевірте принтер",
  failed: "Помилка",
  simulated: "Тест виконано",
};
const active = (j: Job) => ["pending", "queued", "sending"].includes(j.state);
async function api(path = "", body?: FormData | string, base = "/api/jobs") {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + sessionStorage.getItem("key") },
    body,
  });
  if (response.status === 401) {
    sessionStorage.clear();
    throw Error("Перевірте ключ доступу");
  }
  if (!response.ok)
    throw Error(
      (
        {
          409: "Стан уже змінився",
          404: "Перегляд недоступний",
          413: "Файл перевищує 20 МБ",
          422: "Перевірте формат, кількість сторінок і наявність LibreOffice",
          429: "Триває конвертація іншого документа",
        } as Record<number, string>
      )[response.status] || "Помилка сервісу",
    );
  return response;
}
function layoutQuery(job: Job) {
  return job.layout ? "?layout=" + job.layout : "";
}
function Sheet({ job, ready }: { job: Job; ready: (id: string) => void }) {
  const [page, set] = useState(1),
    [url, show] = useState("");
  useEffect(() => {
    let current = true,
      link = "";
    show("");
    api("/" + job.id + "/" + page + layoutQuery(job))
      .then((r) => r.blob())
      .then((b) => {
        if (current) {
          link = URL.createObjectURL(b);
          show(link);
        }
      })
      .catch(() => {
        if (current) show("error");
      });
    return () => {
      current = false;
      URL.revokeObjectURL(link);
    };
  }, [page, job.id, job.state, job.layout]);
  return (
    <>
      <div className="paper">
        {url && url !== "error" ? (
          <img
            onLoad={() => ready(job.id + job.layout)}
            src={url}
            alt={"Аркуш " + page}
          />
        ) : url ? (
          "Перегляд недоступний"
        ) : (
          "Готуємо аркуш…"
        )}
      </div>
      <footer>
        <button
          aria-label="Назад"
          disabled={page === 1}
          onClick={() => set(page - 1)}
        >
          <ChevronLeft />
        </button>
        {page} / {job.pages}
        <button
          aria-label="Далі"
          disabled={page === job.pages}
          onClick={() => set(page + 1)}
        >
          <ChevronRight />
        </button>
      </footer>
    </>
  );
}
function App() {
  const [code, showCode] = useState<{
    code: string;
    id: string;
    expires: number;
  }>();
  const [seen, ready] = useState("");
  const [notice, notify] = useState("");
  const [data, set] = useState<Snapshot>(),
    [id, pick] = useState(""),
    [history, tab] = useState(false),
    [query, search] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function refresh() {
    try {
      set(await (await api()).json());
    } catch (e) {
      if (!sessionStorage.getItem("key")) set(undefined);
      warn((e as Error).message);
    }
  }
  useEffect(() => {
    if (sessionStorage.getItem("key")) void refresh();
    const timer = setInterval(() => {
      if (sessionStorage.getItem("key")) void refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, []);
  if (!data)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          warn("");
          sessionStorage.setItem(
            "key",
            String(new FormData(e.currentTarget).get("key")).trim(),
          );
          void refresh();
        }}
      >
        <Printer size={38} />
        <h1>PortPrint</h1>
        <p>
          Відкрийте ярлик PortPrint на робочому столі та скопіюйте ключ доступу.
        </p>
        <input type="password" required name="key" placeholder="Ключ доступу" />
        <button className="primary">Відкрити панель</button>
        <p role="alert">{error}</p>
      </form>
    );
  const jobs = data.jobs.filter(
    (j) =>
      active(j) !== history &&
      j.name.toLowerCase().includes(query.toLowerCase()),
  );
  const job = jobs.find((j) => j.id === id) || jobs[0];
  async function mutate(path: string, body: string | FormData) {
    wait(true);
    warn("");
    notify("");
    try {
      const j: Job = await (await api(path, body)).json();
      if (path.split("?")[0].endsWith("print"))
        notify("Завдання прийнято. Результат з’явиться в історії.");
      pick(j.id);
      tab(!active(j));
      search("");
      await refresh();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <header>
        <b>
          <Printer />
          PortPrint
        </b>
        <span>
          {data.printer} · {data.live ? "Друк A4" : "Тестовий режим"}
        </span>
        <button
          disabled={busy}
          onClick={async () => {
            if (
              data.pairingId &&
              !confirm("Новий код анулює попередній. Продовжити?")
            )
              return;
            wait(true);
            warn("");
            try {
              const next = await (await api("", "", "/api/pairing")).json();
              showCode(next);
              await refresh();
            } catch (e) {
              warn((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          Код Telegram
        </button>
        <button
          aria-label="Вийти"
          onClick={() => {
            sessionStorage.clear();
            location.reload();
          }}
        >
          <LogOut />
        </button>
      </header>
      <main>
        <section>
          <div className="title">
            <h1>Центр друку</h1>
            <input
              ref={input}
              hidden
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const body = new FormData();
                  body.set("file", f);
                  void mutate("", body);
                  e.target.value = "";
                }
              }}
            />
            <button
              disabled={busy}
              className="primary"
              onClick={() => input.current?.click()}
            >
              <Upload />
              {busy ? "Обробка…" : "Додати файл"}
            </button>
          </div>
          {code &&
            (code.id === data.pairingId ? (
              <div className="pair" role="status">
                <strong>{code.code}</strong>
                Надішліть код боту в приватному чаті до{" "}
                {new Date(code.expires).toLocaleTimeString("uk-UA")}. Лише для
                одного акаунта.
              </div>
            ) : (
              <p role="status">
                Код більше не діє. Перевірте підтвердження в Telegram.
              </p>
            ))}
          {notice && !history && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
          <nav>
            <button className={!history ? "on" : ""} onClick={() => tab(false)}>
              <Inbox />
              Черга · {data.jobs.filter(active).length}
            </button>
            <button className={history ? "on" : ""} onClick={() => tab(true)}>
              <History />
              Історія
            </button>
            <button
              aria-label="Оновити"
              onClick={() => {
                warn("");
                void refresh();
              }}
            >
              <RefreshCw />
            </button>
          </nav>
          <label>
            <Search />
            <input
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Пошук за назвою"
            />
          </label>
          {!jobs.length && (
            <article>
              <Inbox />
              <h3>
                {query
                  ? "Збігів немає"
                  : history
                    ? "Історія порожня"
                    : "Черга порожня"}
              </h3>
              {!query &&
                !history &&
                "Додайте файл тут або надішліть його боту в Telegram."}
            </article>
          )}
          {jobs.map((j) => (
            <button
              key={j.id}
              className={"row " + (job === j ? "selected" : "")}
              onClick={() => pick(j.id)}
            >
              <FileText />
              <div>
                {j.name}
                <small>
                  {j.owner === "web" ? "Панель" : "Telegram"} ·{" "}
                  {new Date(j.created).toLocaleString("uk-UA")} · {j.pages}{" "}
                  стор.
                </small>
              </div>
              <em>{labels[j.state]}</em>
            </button>
          ))}
          <p>
            PDF, JPG, PNG, WebP та офісні документи · до 20 МБ і 20 сторінок
          </p>
        </section>
        <aside>
          <b>
            <ScanLine />
            Перегляд A4
          </b>
          {job ? (
            <>
              <h3>{job.name}</h3>
              {job.state === "pending" && job.layout && (
                <Layout
                  key={job.id + job.layout}
                  mode={job.layout}
                  busy={busy}
                  apply={(m) => mutate("/" + job.id + "/layout/" + m, "")}
                />
              )}
              <Sheet
                key={"sheet-" + job.id + job.layout}
                job={job}
                ready={ready}
              />
              <footer>
                {["pending", "queued"].includes(job.state) && (
                  <button
                    disabled={busy}
                    onClick={() => mutate("/" + job.id + "/cancel", "")}
                  >
                    Скасувати
                  </button>
                )}
                {job.state === "pending" && (
                  <button
                    className="primary"
                    disabled={
                      busy || (!!job.layout && seen !== job.id + job.layout)
                    }
                    onClick={() =>
                      mutate("/" + job.id + "/print" + layoutQuery(job), "")
                    }
                  >
                    <Printer />
                    {data.live ? "Друкувати всі" : "Тест друку"}
                  </button>
                )}
              </footer>
            </>
          ) : (
            <article>
              <FileText />
              210 × 297 мм
            </article>
          )}
        </aside>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
