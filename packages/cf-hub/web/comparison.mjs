// A common 0–100% scale for the four quota windows. All inputs are read-only snapshots.
import { mountTide, windows } from "../../mcp-app/src/ui/tide/dial.ts";
const get = (id) => document.getElementById(id);
function text(cls, value) {
  const el = document.createElement("span");
  el.className = cls;
  if (value != null) el.textContent = value;
  return el;
}
function graphic(tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, val] of Object.entries(attrs))
    el.setAttribute(key, String(val));
  return el;
}
const percent = (n) =>
  n == null ? "—" : (n > 0 && n < 0.1 ? "<0.1" : +n.toFixed(1)) + "%";
const order = [0, 2, 1, 3];
const numeric = (n) => Number.isFinite(n) && n >= 0;
const labels = ["Gemini", "Claude / GPT"];
const model = (i) => labels[Math.floor(i / 2)];
const period = (i, zh) =>
  i % 2 ? (zh ? "本周" : "Week") : zh ? "5 小时" : "5h";
const name = (i, zh) => model(i) + " · " + period(i, zh);

// Only split official usage if the reconciliation and the active sample agree to rounding precision.
export function compareWindow(id, row, rec, now) {
  const reset = row?.windowResetAtMs;
  const timed =
    Number.isFinite(reset) &&
    reset > 0 &&
    Number.isFinite(new Date(reset).getTime());
  const expired = timed && reset <= now;
  const estimated =
    row?.officialRemPpm == null && numeric(row?.usedEstimatedPpm);
  const raw = estimated
    ? Math.max(0, 1e6 - row.usedEstimatedPpm)
    : row?.officialRemPpm;
  const ppm =
    !row?.unsampled && !expired && numeric(raw) && raw <= 1e6 ? raw : null;
  const rem = ppm == null ? null : ppm / 10000;
  const used = rem == null ? null : (1e6 - ppm) / 10000;
  const duration = (id.endsWith("weekly") ? 168 : 5) * 3600000;
  const elapsed =
    used != null && timed && reset - now <= duration
      ? 100 * (1 - (reset - now) / duration)
      : null;
  const synced =
    used != null &&
    !estimated &&
    rec?.bucketId === id &&
    numeric(rec.officialUsedPct) &&
    Math.abs(used - rec.officialUsedPct) <= 0.051 &&
    numeric(rec.reportedTotalUsedPct) &&
    numeric(rec.unattributedGapPct) &&
    Math.abs(
      Math.max(0, rec.officialUsedPct - rec.reportedTotalUsedPct) -
        rec.unattributedGapPct
    ) < 0.11;
  const untouched = Boolean(
    row?.untouched || (!timed && !estimated && ppm === 1e6),
  );
  return {
    id,
    reset: timed ? reset : null,
    ppm,
    estimated,
    expired,
    untouched,
    rem,
    used,
    elapsed,
    reported: synced ? rec.reportedTotalUsedPct : null,
    gap: synced ? rec.unattributedGapPct : null,
  };
}
function countdown(ms, zh) {
  if (!(ms > 0)) return "—";
  const mins = Math.ceil(ms / 60000),
    h = Math.floor(mins / 60),
    d = Math.floor(h / 24);
  if (d) return zh ? `${d}天 ${h % 24}时` : `${d}d ${h % 24}h`;
  if (h) return zh ? `${h}时 ${mins % 60}分` : `${h}h ${mins % 60}m`;
  return mins + (zh ? " 分钟" : "m");
}
function tierOf(used) {
  if (used == null) return null;
  if (used < 50) return "L1";
  if (used < 70) return "L2";
  if (used < 85) return "L3";
  if (used < 95) return "L4";
  if (used < 100) return "L5";
  return "L6";
}
function burnNote(s, now, zh) {
  if (s.used == null || s.expired || !(s.reset > now) || s.elapsed == null)
    return "";
  const leftMs = s.reset - now;
  const weekly = s.id.endsWith("weekly");
  if (weekly) {
    const daysLeft = Math.max(0.25, leftMs / 86400000);
    const daily = Math.min(s.rem, s.rem / daysLeft);
    return zh
      ? `日均可用 ${daily.toFixed(1)}%/天`
      : `${daily.toFixed(1)}%/d budget`;
  }
  if (s.used < 5) return "";
  const dur = 5 * 3600000;
  const elapsedMs = Math.max(5 * 60000, dur - Math.min(dur, leftMs));
  const etaMs = s.rem > 0 ? s.rem / (s.used / elapsedMs) : 0;
  if (etaMs < leftMs)
    return zh
      ? `按当前燃速约 ${countdown(etaMs, true)} 触底`
      : `~${countdown(etaMs, false)} to empty at current pace`;
  return zh ? "按当前燃速预计安全度过重置" : "On track through reset";
}
function bar(sample, index) {
  const svg = graphic("svg", {
    "aria-hidden": true,
    class: "qc-bar",
    height: 20,
    width: "100%",
  });
  const rect = (x, w, cls, rx = 0) => {
    if (w > 0)
      svg.append(
        graphic("rect", {
          x: x + "%",
          width: w + "%",
          y: 3,
          height: 14,
          rx,
          class: cls,
        })
      );
  };
  const { used, reported, elapsed } = sample;
  rect(0, 100, "qc-base", 2);
  if (used != null) {
    if (reported == null) rect(0, used, "qc-unknown");
    else {
      const shown = Math.min(used, reported);
      rect(0, shown, "qc-reported");
      if (used - shown > 0.051) {
        const id = "qc-hatch-" + index;
        const pattern = graphic("pattern", {
          id,
          width: 6,
          height: 6,
          patternUnits: "userSpaceOnUse",
          patternTransform: "rotate(32)",
        });
        pattern.append(
          graphic("rect", { width: 6, height: 6, fill: "#bd4629" }),
          graphic("rect", { width: 2, height: 6, fill: "#ffa579" })
        );
        svg.append(
          pattern,
          graphic("rect", {
            x: shown + "%",
            width: used - shown + "%",
            y: 3,
            height: 14,
            fill: `url(#${id})`,
            class: "qc-gap",
          })
        );
      }
    }
    rect(used, 100 - used, "qc-remaining");
  }
  for (let x = 5; x < 100; x += 5) {
    const major = x % 25 === 0;
    svg.append(
      graphic("line", {
        x1: x + "%",
        x2: x + "%",
        y1: major ? 2 : 13,
        y2: major ? 18 : 17,
        stroke: major ? "#f3d59c" : "#071a2c",
        "stroke-opacity": major ? 0.28 : 0.48,
      })
    );
  }
  if (elapsed != null) {
    const at = elapsed + "%";
    svg.append(
      graphic("line", {
        class: "qc-reference",
        x1: at,
        x2: at,
        y1: 0,
        y2: 20,
        stroke: "#ffebad",
        "stroke-width": 2,
      }),
      graphic("circle", {
        cx: at,
        cy: 3,
        r: 3,
        fill: "#ffdf8e",
        stroke: "#0a2337",
      })
    );
  }
  return svg;
}
function reference(s, zh) {
  if (s.elapsed == null) return "—";
  const diff = +(s.used - s.elapsed).toFixed(1);
  if (zh)
    return diff === 0 ? "持平" : (diff > 0 ? "快 " : "慢 ") + Math.abs(diff);
  return (diff > 0 ? "+" : diff < 0 ? "−" : "") + Math.abs(diff);
}
function buildRows(container, samples, zh, now) {
  const buttons = [...container.querySelectorAll("button.th-amount")];
  const main = document.createElement("div");
  main.className = "qc-chart";
  main.setAttribute("role", "group");
  main.setAttribute(
    "aria-label",
    zh
      ? "模型配额对比，选择一行查看用量"
      : "Model quotas. Select a row for usage."
  );
  const legend = text("qc-key");
  for (const [color, cn, en] of [
    ["report", "插件回传", "Reported"],
    ["diff", "未归因", "Gap"],
    ["plain", "已用未核对", "Used, unverified"],
    ["left", "剩余", "Left"],
    ["pace", "均速参考（已过时间）", "Elapsed"],
  ])
    legend.append(text("qc-" + color, zh ? cn : en));
  const head = text("qc-line qc-head");
  const axis = text("qc-axis");
  for (const tick of [0, 25, 50, 75, 100]) axis.append(text("", tick + "%"));
  head.append(
    text("", zh ? "周期 / 模型" : "Period / model"),
    axis,
    text("qc-used", zh ? "已用" : "Used"),
    text("", zh ? "剩余" : "Left"),
    text("", zh ? "比均速 (百分点)" : "Vs pace (pp)"),
    text("", zh ? "距重置" : "Resets in")
  );
  main.append(legend, head);
  for (const i of order) {
    const b = buttons[i],
      s = samples[i];
    const time = s.expired
      ? zh
        ? "待采样"
        : "Expired"
      : s.untouched
      ? zh
        ? "未使用（满额）"
        : "Unused (Full)"
      : countdown(s.reset - now, zh);
    const delta = reference(s, zh);
    const label = text("qc-label");
    label.append(
      text("qc-period", period(i, zh)),
      text("th-name th-model-" + Math.floor(i / 2), model(i))
    );
    b.className = "th-amount qc-line";
    b.dataset.window = s.id;
    const tier = tierOf(s.used);
    if (tier) b.dataset.tier = tier;
    else delete b.dataset.tier;
    const remaining = text("qc-rem");
    if (tier) {
      const pip = text("qc-tier-pip");
      pip.dataset.tier = tier;
      pip.setAttribute("aria-hidden", "true");
      remaining.append(pip);
    }
    remaining.append(
      document.createTextNode(
        (s.estimated && s.rem != null ? "≈" : "") + percent(s.rem)
      )
    );
    const pace = text("qc-delta", delta);
    if (s.elapsed != null)
      pace.dataset.tone =
        s.used > s.elapsed + 0.05
          ? "hot"
          : s.used < s.elapsed - 0.05
          ? "cool"
          : "even";
    b.replaceChildren(
      label,
      bar(s, i),
      text(
        "qc-used",
        (s.estimated && s.rem != null ? "≈" : "") + percent(s.used)
      ),
      remaining,
      pace,
      text("qc-reset", time)
    );
    const info = [
      b.getAttribute("aria-label"),
      (zh ? "已用 " : "Used ") + percent(s.used),
      (zh ? "插件回传 " : "Reported ") + percent(s.reported),
      (zh ? "未归因 " : "Gap ") + percent(s.gap),
      (zh ? "时间进度 " : "Time elapsed ") + percent(s.elapsed),
      (zh ? "比均速 " : "Vs pace ") +
        delta +
        (s.elapsed == null ? "" : zh ? " 个百分点" : " pp"),
    ];
    b.title = info.join(" · ");
    b.setAttribute("aria-label", b.title);
    main.append(b);
  }
  const insight = text("qc-insight");
  insight.setAttribute("role", "status");
  main.append(insight);
  container.replaceWith(main);
  return insight;
}
function selection(samples, i, zh, insight, now) {
  const s = samples[i],
    other = samples[i ^ 2];
  const selected = name(i, zh);
  const used =
    s.used == null ? "—" : (s.estimated ? "≈" : "") + percent(s.used);
  get("kpi-today-cost").textContent = used;
  get("kpi-primary-bucket-hint").textContent = selected;
  const report = get("kpi-today-steps");
  report.textContent = percent(s.reported) + " / " + percent(s.gap);
  report.classList.toggle("kpi-value--danger", s.gap >= 8);
  report.classList.toggle("kpi-value--warn", s.gap > 0.5 && s.gap < 8);
  get("qc-recon-hint").textContent =
    s.reported == null
      ? zh
        ? "该窗口暂无匹配的核对记录"
        : "No matching reconciliation"
      : s.reported > s.used + 0.051
      ? zh
        ? "回传高于官方用量"
        : "Reported exceeds official use"
      : zh
      ? "与官方总用量核对"
      : "Compared with official usage";
  const parts = [];
  if (s.used == null)
    parts.push([
      "",
      s.expired
        ? zh
          ? "窗口已结束，等待采样"
          : "Window ended, awaiting sample"
        : zh
        ? "暂无采样"
        : "No sample",
    ]);
  else {
    if (s.untouched) {
      parts.push([
        "qc-burn",
        zh ? "未使用（满额 100%）· 首次调用后开始计时" : "Unused (100% full) · timer starts on first use",
      ]);
    } else {
      parts.push(["", (zh ? "官方已用 " : "Official used ") + used]);
      if (s.reported != null && s.gap != null) {
        parts.push([
          "",
          zh
            ? `成员回传 ${percent(s.reported)} + 未归因 ${percent(s.gap)}`
            : `Reported ${percent(s.reported)} + Gap ${percent(s.gap)}`,
        ]);
      }
      if (s.elapsed != null)
        parts.push(["", (zh ? "时间已过 " : "Elapsed ") + percent(s.elapsed)]);
      if (other.rem != null && !s.estimated && !other.estimated) {
        const delta = +(s.rem - other.rem).toFixed(1);
        parts.push([
          "",
          zh
            ? `余量比 ${model(i ^ 2)} ${
                delta === 0
                  ? "相同"
                  : (delta > 0 ? "多 " : "少 ") + Math.abs(delta) + " 个百分点"
              }`
            : `Remaining vs ${model(i ^ 2)} ${delta > 0 ? "+" : ""}${delta} pp`,
        ]);
      }
      const forecast = burnNote(s, now, zh);
      if (forecast) parts.push(["qc-burn", forecast]);
      if (s.gap != null && s.gap > 0.051)
        parts.push([
          "qc-gap-note",
          (zh ? "未归因 " : "Gap ") + percent(s.gap),
        ]);
    }
  }
  insight.replaceChildren(
    text("qc-selected", selected),
    ...parts.map(([cls, part]) => text(cls, part))
  );
}
// Use the same live clock as the rest of the dashboard. Refresh on minute boundaries or expiry.
let repaint;
export function tickComparison(now) {
  repaint?.(now);
}
export function clearComparison() {
  repaint = undefined;
  const host = get("th-meter");
  if (host) {
    host.replaceChildren();
    delete host.dataset.selected;
  }
  get("th-feed")?.replaceChildren();
  for (const id of ["kpi-today-cost", "kpi-today-steps"]) {
    const target = get(id);
    if (target) target.textContent = "—";
  }
}
export function comparison(host, records, recons, locale, onWindow) {
  const zh = locale === "zh-CN";
  const byId = new Map(recons.map((r) => [r.bucketId, r]));
  let next = 0;
  function draw(now) {
    if (now < next || !host.isConnected) return;
    const samples = windows.map((id) =>
      compareWindow(id, records.get(id), byId.get(id), now)
    );
    next = Math.min(
      now + 60000,
      ...samples
        .filter((s) => s.reset > now)
        .map((s) => now + ((s.reset - now) % 60000 || 60000))
    );
    const focus = host.contains(document.activeElement)
      ? document.activeElement
      : null;
    const selected =
      host.dataset.selected == null
        ? samples.reduce(
            (best, s, i) =>
              s.rem != null && s.rem < (samples[best].rem ?? Infinity)
                ? i
                : best,
            0
          )
        : Number(host.dataset.selected);
    const plate = document.createElement("div");
    function choose(i) {
      host.dataset.selected = String(i);
      selection(samples, i, zh, insight, now);
      onWindow(samples[i], name(i, zh));
    }
    mountTide(plate, { locale, samples, selected, onPick: choose });
    const insight = buildRows(
      plate.querySelector(".th-rows"),
      samples,
      zh,
      now
    );
    host.replaceChildren(...plate.children);
    choose(selected);
    if (focus)
      host
        .querySelector(
          focus.dataset.window
            ? `[data-window="${focus.dataset.window}"]`
            : ".th-read"
        )
        ?.focus({ preventScroll: true });
  }
  draw(Date.now());
  repaint = draw;
}
