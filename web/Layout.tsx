import { useState } from "react";
const options = [
  ["fit", "Вписати повністю"],
  ["cover", "Заповнити з обрізанням"],
  ["fill", "Розтягнути на область друку"],
  ...["1x1", "2x3", "3x4", "4x5", "3x2", "4x3", "16x9"].map((m) => [
    m,
    "Кадрування " + m.replace("x", ":"),
  ]),
  ["m100x150", "10 × 15 см"],
];
export function Layout({
  mode,
  busy,
  apply,
}: {
  mode: string;
  busy: boolean;
  apply: (mode: string) => void;
}) {
  const custom = mode.startsWith("m") && !options.some(([v]) => v === mode);
  const [manual, setManual] = useState(custom);
  const [x, y] = mode.startsWith("m")
    ? mode.slice(1).split("x")
    : ["100", "150"];
  const [w, width] = useState(x),
    [h, height] = useState(y);
  const valid = (s: string, max: number) =>
    /^[1-9]\d{0,2}$/.test(s) && Number(s) <= max;
  return (
    <fieldset disabled={busy} className="layout">
      <legend>Пропорції фото</legend>
      <select
        aria-label="Пропорції фото"
        value={manual ? "manual" : mode}
        onChange={(e) => {
          const m = e.target.value;
          setManual(m === "manual");
          if (m !== "manual" && m !== mode) apply(m);
        }}
      >
        {options.map(([value, label]) => (
          <option value={value} key={value}>
            {label}
          </option>
        ))}
        <option value="manual">Свій розмір у мм</option>
      </select>
      {manual && (
        <div>
          <input
            aria-label="Ширина, мм"
            inputMode="numeric"
            value={w}
            onChange={(e) => width(e.target.value)}
          />{" "}
          ×
          <input
            aria-label="Висота, мм"
            inputMode="numeric"
            value={h}
            onChange={(e) => height(e.target.value)}
          />{" "}
          мм
          <button
            disabled={!valid(w, 190) || !valid(h, 277)}
            onClick={() => apply("m" + w + "x" + h)}
          >
            Застосувати
          </button>
        </div>
      )}
      <small>
        {manual
          ? "Ширина до 190 мм, висота до 277 мм. Центр залишається, краї обрізаються."
          : mode === "fit"
            ? "Усе фото без обрізання."
            : mode === "fill"
              ? "Фото розтягується. Форма об’єктів зміниться."
              : "Фото обрізається по центру без спотворення."}
      </small>
    </fieldset>
  );
}
