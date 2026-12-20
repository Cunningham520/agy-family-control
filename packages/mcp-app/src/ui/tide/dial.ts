/** Shared, CSP-safe quota instrument. The host owns the selected window, not the data. */
export const windows = [
  "gemini-5h",
  "gemini-weekly",
  "3p-5h",
  "3p-weekly",
] as const;
export interface Sample {
  ppm?: number | null;
  reset?: number | null;
  estimated?: boolean;
}
interface Options {
  locale: string;
  samples: Sample[];
  selected: number;
  onPick: (n: number) => void;
}
function tag<K extends keyof HTMLElementTagNameMap>(
  name: K,
  cls: string,
  text?: string
) {
  const node = document.createElement(name);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}
function svg(name: string, attrs: Record<string, string | number>) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [attr, val] of Object.entries(attrs))
    node.setAttribute(attr, String(val));
  return node;
}
function point(r: number, angle: number) {
  const rad = (angle * Math.PI) / 180;
  return [r * Math.sin(rad), -r * Math.cos(rad)]
    .map((n) => +n.toFixed(3))
    .join(" ");
}
function arc(r: number, a: number) {
  return `M${point(r, -135)}A${r} ${r} 0 ${a > 180 ? 1 : 0} 1 ${point(
    r,
    a - 135
  )}`;
}
function backdrop() {
  const orbit = svg("svg", {
    viewBox: "-500 -250 1000 500",
    class: "th-sky",
    "aria-hidden": "true",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 0.7,
  });
  for (const [rx, ry, deg, dash] of [
    [445, 103, -15, 0],
    [448, 109, -15, 6],
    [380, 142, -15, 0],
    [364, 105, 21, 0],
    [372, 112, 21, 5],
    [236, 236, 0, 4],
    [231, 231, 0, 0],
    [204, 204, 0, 0],
    [208, 208, 0, 3],
  ]) {
    orbit.append(
      svg("ellipse", {
        rx,
        ry,
        transform: `rotate(${deg})`,
        "stroke-dasharray": dash ? `1 ${dash}` : "none",
        opacity: deg ? 0.66 : 0.46,
      })
    );
  }
  for (const [x, y, k] of [
    [-307, -31, 0.9],
    [-241, -132, 0.85],
    [-232, 24, 0.55],
    [251, -149, 0.8],
    [197, 59, 0.6],
    [276, -28, 0.5],
    [-139, -157, 0.52],
    [219, -93, 1.25],
    [-176, 91, 1.1],
    [-105, 189, 0.8],
    [-370, 72, 0.55],
  ]) {
    orbit.append(
      svg("path", {
        d: "M0-12Q.5-1 8 0 .5 1 0 12-.5 1-8 0-.5-1 0-12Z",
        fill: "#ffdf99",
        transform: `translate(${x} ${y}) scale(${k})`,
      })
    );
  }
  for (const r of [29, 24, 17])
    orbit.append(
      svg("circle", {
        cx: -246,
        cy: -88,
        r,
        fill: r === 17 ? "#e6b771" : "none",
        "stroke-dasharray": r === 24 ? "1 3" : "none",
      })
    );
  orbit.append(svg("circle", { cx: 226, cy: 72, r: 6, fill: "#b13927" }));
  const face = svg("svg", {
    viewBox: "-187 -187 374 374",
    class: "th-face",
    "aria-hidden": "true",
    fill: "none",
    stroke: "currentColor",
  });
  for (const r of [178, 165, 161, 115])
    face.append(
      svg("circle", {
        r,
        "stroke-width": r === 161 ? 1.3 : 0.65,
        "stroke-dasharray": r === 178 || r === 115 ? "1 5" : "none",
      })
    );
  face.append(
    svg("path", { d: arc(124, 270), opacity: 0.5 }),
    svg("path", { d: arc(133, 270), "stroke-width": 5, opacity: 0.21 })
  );
  let ticks = "";
  for (let i = 0; i <= 120; i++) {
    const a = i * 2.25 - 135;
    ticks += `M${point(153, a)}L${point(
      i % 10 === 0 ? 140 : i % 5 === 0 ? 144 : 148,
      a
    )}`;
  }
  face.append(svg("path", { d: ticks, opacity: 0.9 }));
  for (const a of [0, 90, 180, 270])
    face.append(
      svg("path", {
        transform: `rotate(${a}) translate(0 -165)`,
        d: "M-10 0 0-13 10 0 0 13Z M0-8 1.5-2 6 0 1.5 2 0 8 -1.5 2-6 0-1.5-2Z",
        fill: "#112739",
        "fill-rule": "evenodd",
      })
    );
  face.append(
    svg("path", {
      d: "M-70 91H-9m18 0h61M-4 91 0 87 4 91 0 95Z",
      "stroke-width": 0.8,
      fill: "currentColor",
    })
  );
  return { orbit, face };
}
export function mountTide(host: HTMLElement, opts: Options) {
  const zh = opts.locale === "zh-CN";
  const labels = zh ? ["5 小时", "本周"] : ["5 hours", "Weekly"];
  const models = ["Gemini", "Claude / GPT"];
  const samples = windows.map((_, i) => {
    const { ppm, reset, estimated } = opts.samples[i] || {};
    const sampled =
      typeof ppm === "number" && Number.isFinite(ppm) && ppm >= 0 && ppm <= 1e6;
    const validDate =
      typeof reset === "number" &&
      reset > 0 &&
      Number.isFinite(new Date(reset).getTime());
    const expired = validDate && reset <= Date.now();
    const n = sampled && !expired ? ppm / 10000 : null;
    const text =
      n === null
        ? "—"
        : (estimated ? "≈" : "") +
          (n > 0 && n < 0.1 ? "<0.1" : Number(n.toFixed(1)).toString());
    const time = validDate
      ? new Date(reset).toLocaleString(zh ? "zh-CN" : "en-GB", {
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : "";
    const untouched = n === 100 && !validDate && !estimated;
    const status = expired
      ? zh
        ? "待重新采样"
        : "Awaiting refresh"
      : n === null
      ? zh
        ? "暂无采样"
        : "No sample"
      : untouched
      ? zh
        ? "未使用（满额）"
        : "Unused (Full)"
      : !time
      ? zh
        ? "重置时间未知"
        : "Reset unknown"
      : zh
      ? time + " 重置"
      : "Resets " + time;
    return { n, text, status };
  });
  const rows = tag("div", "th-rows");
  const titles = tag("div", "th-row th-keys");
  for (const text of [zh ? "模型池" : "Model pool", ...labels])
    titles.append(tag("span", "", text));
  rows.append(titles);
  const dial = tag("div", "th-dial");
  const { orbit, face } = backdrop();
  const valueArc = svg("path", {
    "stroke-width": 5.5,
    class: "th-live",
    d: arc(133, 270),
    pathLength: 100,
    "stroke-dasharray": "100 100",
  });
  const needle = svg("g", { class: "th-needle" });
  for (const r of [14, 8.5, 5])
    needle.append(
      svg("circle", {
        r,
        fill: r === 8.5 ? "#112e40" : "#ffe7a4",
        opacity: r === 14 ? 0.22 : 1,
      })
    );
  face.append(valueArc, needle);
  const readout = tag("button", "th-read");
  readout.type = "button";
  readout.title = zh ? "切换配额周期" : "Switch window";
  const title = tag("span", "th-name"),
    number = tag("span", "th-number"),
    period = tag("span", "th-period"),
    reset = tag("span", "th-reset");
  readout.append(title, number, period, reset);
  dial.append(orbit, face, readout);
  const picks: HTMLButtonElement[] = [];
  let selected =
    Number.isInteger(opts.selected) && samples[opts.selected]
      ? opts.selected
      : 0;
  function select(i: number) {
    selected = i;
    const sample = samples[i];
    const m = Math.floor(i / 2);
    const pct = sample.n;
    const sweep = (pct ?? 0) * 2.7;
    valueArc.setAttribute("stroke-dashoffset", String(100 - (pct ?? 0)));
    needle.setAttribute("visibility", pct == null ? "hidden" : "visible");
    needle.setAttribute(
      "transform",
      `rotate(${sweep - 135}) translate(0 -133)`
    );
    title.className = "th-name th-model-" + m;
    title.textContent = models[m];
    number.textContent = sample.text;
    number.classList.toggle("th-long", sample.text.length > 4);
    if (pct !== null) number.append(tag("small", "", "%"));
    dial.classList.toggle("th-low", pct !== null && pct < 20);
    period.textContent =
      labels[i % 2] +
      (zh ? "剩余" : " left") +
      (pct !== null && pct < 20 ? (zh ? " · 偏低" : " · Low") : "");
    reset.textContent = sample.status;
    readout.setAttribute(
      "aria-label",
      `${models[m]} ${period.textContent} ${number.textContent} · ${sample.status} · ${readout.title}`
    );
    picks.forEach((btn, j) =>
      btn.setAttribute("aria-pressed", String(i === j))
    );
  }
  function pick(i: number) {
    select(i);
    opts.onPick(i);
    if (
      number.animate &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      number.animate(
        [
          { opacity: 0.56, translate: "0 4%" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 260, easing: "ease-out" }
      );
    }
  }
  readout.onclick = () => pick(selected ^ 1);
  models.forEach((model, m) => {
    const row = tag("div", "th-row");
    const name = tag("button", "th-name th-model-" + m, model);
    name.type = "button";
    name.onclick = () => pick(m * 2 + (selected % 2));
    row.append(name);
    for (let j = 0; j < 2; j++) {
      const i = m * 2 + j;
      const { n, text, status } = samples[i];
      const btn = tag("button", "th-amount", text);
      btn.type = "button";
      if (n !== null) btn.append(tag("small", "", "%"));
      if (n !== null && n < 20)
        btn.append(tag("span", "th-warn", zh ? "低" : "Low"));
      btn.setAttribute(
        "aria-label",
        `${model} ${labels[j]} ${btn.textContent} · ${status}`
      );
      const bar = svg("svg", {
        viewBox: "0 0 100 6",
        preserveAspectRatio: "none",
        "aria-hidden": "true",
      });
      bar.append(
        svg("path", {
          d: "M0 3H100",
          stroke: "currentColor",
          "stroke-width": 2.5,
          opacity: 0.25,
        })
      );
      if (n !== null)
        bar.append(
          svg("path", {
            d: `M0 3H${n}`,
            stroke: "currentColor",
            "stroke-width": 2.5,
          })
        );
      btn.append(bar);
      btn.onclick = () => pick(i);
      picks.push(btn);
      row.append(btn);
    }
    rows.append(row);
  });
  select(selected);
  const focusIndex = Array.from(host.querySelectorAll("button")).indexOf(
    document.activeElement as HTMLButtonElement
  );
  host.replaceChildren(dial, rows);
  if (focusIndex >= 0)
    host.querySelectorAll("button")[focusIndex]?.focus({ preventScroll: true });
}
