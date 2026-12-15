// No DOM access during module evaluation. Web assets are imported by server tests too.
import { comparison } from "./comparison.mjs";
export { tickComparison, clearComparison } from "./comparison.mjs";
import {
  crest,
  drawCover,
  drawSurf,
  memberSeals,
} from "../../mcp-app/src/ui/tide/engraving.ts";
export function sectionCover(host, section) {
  drawCover(
    host,
    {
      "sec-seats": "family",
      "sec-owner": "owner",
      "sec-votes": "votes",
      "sec-governance": "switch",
      "sec-notify": "notify",
      "sec-chat": "chat",
    }[section] || "privacy"
  );
}
export function motion(canvas, toggle) {
  if (!canvas || !toggle) return;
  if (!window.IntersectionObserver || !window.matchMedia) {
    toggle.hidden = true;
    return;
  }
  const policy = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pref = "agyfc.visual.motion";
  let instance,
    requested = false,
    visible = false,
    enabled = true;
  try {
    enabled = localStorage.getItem(pref) !== "off";
  } catch {}
  const stop = () => {
    instance?.pause();
    canvas.hidden = true;
  };
  async function sync() {
    toggle.disabled = policy.matches;
    toggle.setAttribute("aria-pressed", String(enabled && !policy.matches));
    if (policy.matches || !enabled || !visible || document.hidden) {
      stop();
      return;
    }
    canvas.hidden = false;
    if (instance) {
      instance.play();
      return;
    }
    if (requested) return;
    requested = true;
    try {
      const { startSky } = await import("/tide-motion.js");
      instance = startSky(canvas);
      sync();
    } catch {
      canvas.hidden = true;
      toggle.hidden = true;
    }
  }
  toggle.onclick = () => {
    enabled = !enabled;
    try {
      localStorage.setItem(pref, enabled ? "on" : "off");
    } catch {}
    sync();
  };
  policy.addEventListener?.("change", sync);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", sync);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }).observe(canvas.parentElement);
  sync();
}

function html(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function svg(tag, attrs) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
const get = (id) => document.getElementById(id);
function avatar(i) {
  const badge = svg("svg", {
    viewBox: "0 0 48 48",
    class: "th-portrait",
    "aria-hidden": "true",
    focusable: "false",
  });
  badge.append(svg("use", { href: "#seal-" + (i % 6) }));
  return badge;
}
export function bind() {
  memberSeals();
  document.querySelectorAll(".brand-logo-svg").forEach(crest);
  drawSurf(document.querySelector(".th-surf"));
  motion(get("th-dust"), get("th-motion"));
  for (const btn of document.querySelectorAll("[data-overview-target]")) {
    btn.onclick = () => {
      const target = btn.dataset.overviewTarget;
      const nav = document.querySelector(`[data-nav="${target}"]`);
      if (nav) {
        nav.click();
        return;
      }
      const area = get(target);
      area.scrollIntoView({ block: "start" });
      area.focus({ preventScroll: true });
    };
  }
  const other = get("family-views");
  get("th-family").onclick = () => {
    other.open = !other.open;
    if (other.open) get("view-family-id").focus();
  };
  get("th-seats").onclick = () =>
    document.querySelector('[data-nav="sec-seats"]').click();
  const more = get("btn-topbar-more"),
    menu = get("topbar-secondary");
  // Keep the menu after the trigger in keyboard order.
  more.after(menu);
  menu.addEventListener("focusout", (e) => {
    if (
      e.relatedTarget &&
      !menu.contains(e.relatedTarget) &&
      e.relatedTarget !== more
    )
      close();
  });
  function close() {
    menu.classList.remove("is-open");
    more.setAttribute("aria-expanded", "false");
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.classList.contains("is-open")) {
      close();
      more.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (
      !more.contains(e.target) &&
      (!menu.contains(e.target) ||
        e.target.closest(
          "#btn-toggle-keyring-rail,#btn-toggle-demo,#btn-clear-admin-token"
        ))
    )
      close();
  });
}
const lastChart = new WeakMap();
function chart(data, zh) {
  const host = get("th-graph");
  const series = data
    .filter(
      (d) =>
        typeof d.dayKey === "string" &&
        Number.isFinite(d.totalTokens) &&
        d.totalTokens >= 0
    )
    .slice(-Number(host.dataset.period || 7));
  // Preserve keyboard focus and avoid replaying the reveal on live data refreshes.
  const signature = JSON.stringify([
    zh,
    series.map((d) => [d.dayKey, d.totalTokens]),
  ]);
  if (lastChart.get(host) === signature) return;
  lastChart.set(host, signature);
  host.replaceChildren();
  if (!series.length) {
    host.textContent = zh ? "尚无每日用量记录" : "No daily usage yet";
    return;
  }
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const total = series.reduce((n, d) => n + d.totalTokens, 0);
  const mean = total / series.length;
  const peak = Math.max(...series.map((d) => d.totalTokens), 1);
  const compact = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 2,
  });
  const label = html("div", "th-sum");
  const summary = html("div", "qc-summary");
  const stats = html("div", "qc-trend-stats");
  stats.append(
    html(
      "span",
      "qc-peak",
      (zh ? "峰值 " : "Peak ") + compact.format(peak)
    ),
    html(
      "span",
      "qc-mean",
      (zh ? "日均 " : "Daily avg ") + fmt(Math.round(mean))
    )
  );
  summary.append(label, stats);
  const showTotal = () => {
    label.textContent = (zh ? "合计  " : "Total  ") + fmt(total) + "  Token";
  };
  showTotal();
  const figure = html("div", "th-figure");
  const plot = svg("svg", {
    viewBox: "0 0 700 170",
    preserveAspectRatio: "none",
    "aria-hidden": true,
  });
  const scale = 10 ** Math.floor(Math.log10(peak));
  const max = (Math.ceil(((peak * 1.04) / scale) * 4) * scale) / 4;
  const ticks = html("div", "th-scale");
  for (let i = 4; i >= 0; i--)
    ticks.append(html("span", "", compact.format((max * i) / 4)));
  ticks.setAttribute("aria-hidden", "true");
  const points = series.map((d, i) => [
    series.length === 1 ? 350 : (i * 700) / (series.length - 1),
    164 - (156 * d.totalTokens) / max,
  ]);
  for (let i = 0; i < 5; i++)
    plot.append(
      svg("path", {
        d: `M0 ${8 + 39 * i}h700`,
        stroke: "currentColor",
        "stroke-dasharray": "3 6",
        opacity: 0.21,
      })
    );
  const gradient = svg("linearGradient", {
    id: "th-wash",
    x2: "0%",
    y2: "100%",
  });
  for (const [offset, color] of [
    ["0%", "#155875"],
    ["42%", "#279486"],
    ["87%", "#dbad65"],
    ["100%", "#c76242"],
  ])
    gradient.append(svg("stop", { offset, "stop-color": color }));
  plot.append(gradient);
  const line = points.reduce((s, [x, y], i) => {
    if (!i) return `M${x} ${y}`;
    const [a, b] = points[i - 1],
      mid = (x + a) / 2;
    return s + ` C${mid} ${b} ${mid} ${y} ${x} ${y}`;
  }, "");
  if (points.length > 1) {
    plot.append(
      svg("path", {
        d: line + " V164 H0 Z",
        fill: "url(#th-wash)",
        opacity: 0.68,
      }),
      svg("path", {
        d: line,
        stroke: "var(--th-curve)",
        "stroke-width": 2.3,
        fill: "none",
        "vector-effect": "non-scaling-stroke",
      })
    );
  }
  // Engraved horizontal contours follow the actual daily curve, with the same zero baseline.
  if (points.length > 1) {
    for (let i = 1; i < 31; i++) {
      const k = 1 - i / 31;
      plot.append(
        svg("path", {
          d: line,
          transform: `translate(0 ${164 * (1 - k)}) scale(1 ${k})`,
          fill: "none",
          stroke: i % 5 === 0 ? "#f8e1a4" : "#fff9df",
          opacity: i % 5 === 0 ? 0.58 : 0.31,
          "vector-effect": "non-scaling-stroke",
          "stroke-width": 0.8,
        })
      );
    }
  }
  const avgY = 164 - (156 * mean) / max;
  plot.append(
    svg("line", {
      class: "qc-average",
      x1: 0,
      x2: 700,
      y1: avgY,
      y2: avgY,
      stroke: "var(--th-tint)",
      "stroke-width": 1.7,
      "stroke-dasharray": "6 4",
      "vector-effect": "non-scaling-stroke",
    })
  );
  const vguide = svg("line", {
    class: "qc-vguide",
    x1: 0,
    x2: 0,
    y1: 8,
    y2: 164,
    stroke: "var(--th-gold)",
    "stroke-width": 1.2,
    "stroke-dasharray": "3 3",
    "vector-effect": "non-scaling-stroke",
    opacity: 0,
  });
  plot.append(vguide);
  const axis = html("div", "th-axis");
  const list = html("div", "th-samples");
  series.forEach((d, i) => {
    const [cx, cy] = points[i];
    const active = () => {
      const diff = mean ? (d.totalTokens / mean - 1) * 100 : 0;
      label.textContent =
        d.dayKey.slice(5) +
        "  ·  " +
        fmt(d.totalTokens) +
        "  Token" +
        (zh ? "  较日均 " : "  vs avg ") +
        (diff > 0 ? "+" : "") +
        diff.toFixed(1) +
        "%";
      vguide.setAttribute("x1", cx);
      vguide.setAttribute("x2", cx);
      vguide.setAttribute("opacity", "0.85");
      marker.setAttribute("cx", cx);
      marker.setAttribute("cy", cy);
      marker.setAttribute("opacity", "1");
    };
    const cell = html("button", "th-point");
    cell.type = "button";
    cell.setAttribute(
      "aria-label",
      d.dayKey + " · " + fmt(d.totalTokens) + " Token"
    );
    cell.onpointerenter = cell.onfocus = cell.onclick = active;
    list.append(cell);
    const step = Math.max(1, Math.ceil((series.length - 1) / 6));
    if (
      i === series.length - 1 ||
      (i % step === 0 && series.length - 1 - i >= step * 0.55)
    )
      axis.append(html("span", "", d.dayKey.slice(5).replace("-", "/")));
    plot.append(
      svg("circle", {
        cx,
        cy,
        r: series.length > 7 ? 2.3 : 3.8,
        stroke: "var(--th-curve)",
        fill: "#ffdb96",
      })
    );
  });
  const marker = svg("circle", {
    r: 6.5,
    stroke: "var(--ink)",
    fill: "#ea875e",
    opacity: 0,
  });
  plot.append(marker);
  list.onpointerleave = list.onfocusout = () => {
    showTotal();
    vguide.setAttribute("opacity", 0);
    marker.setAttribute("opacity", 0);
  };
  figure.append(ticks, plot, list);
  host.append(summary, figure, axis);
}
function statusLabel(m, zh) {
  if (m.activeStatus === "installed_online") return zh ? "在线" : "Online";
  if (m.activeStatus === "installed_idle") return zh ? "空闲" : "Idle";
  if (m.pluginInstalled) return zh ? "离线" : "Offline";
  return zh ? "未安装" : "Not installed";
}

export function renderPresence({ members, locale, admin, last, time }) {
  const zh = locale === "zh-CN";
  const online = (m) => m.activeStatus === "installed_online";
  const order = members.map((m, i) => ({ m, i }));
  if (admin)
    order.sort((a, b) => (b.m.lastSeenMs || 0) - (a.m.lastSeenMs || 0));
  const present = order.filter(({ m }) => online(m));
  get("th-faces").replaceChildren(
    ...present.slice(0, 5).map(({ i }) => avatar(i))
  );
  get("th-status").textContent =
    (members.length
      ? present.length + (zh ? " 人在线" : " online") + "   │   "
      : "") +
    (last
      ? (zh ? "已同步 " : "Synced ") + time(last)
      : zh
      ? "等待同步"
      : "Awaiting sync");
  const byId = new Map(members.map(m => [m.accountBlindId, m]));
  for (const node of get("th-feed").querySelectorAll("[data-member-presence]")) {
    const member = byId.get(node.dataset.memberPresence);
    if (!member) continue;
    node.textContent = statusLabel(member, zh);
    node.classList.toggle("th-online", online(member));
  }
  return order;
}

export function renderOverview({
  records,
  locale,
  name,
  admin,
  members,
  names,
  last,
  time,
  daily,
  recons = [],
  ledger = [],
}) {
  const zh = locale === "zh-CN";

  get("th-name").textContent = name;
  get("th-role").textContent = admin
    ? zh
      ? "主号"
      : "Admin"
    : zh
    ? "成员"
    : "Member";
  const order = renderPresence({ members, locale, admin, last, time });
  const feed = get("th-feed");
  feed.replaceChildren();
  function showMembers(sample, title) {
    const usage = new Map();
    const policyMap = new Map();
    if (admin) {
      for (const m of members) {
        const pol = Array.isArray(m.policies)
          ? m.policies.find((p) => p.bucketId === sample.id)
          : null;
        if (
          pol &&
          Number.isFinite(pol.allocatedPpm) &&
          Number.isFinite(pol.burstMaxPpm)
        ) {
          policyMap.set(m.accountBlindId, {
            floor: Math.min(100, Math.max(0, pol.allocatedPpm / 10000)),
            cap: Math.min(100, Math.max(0, pol.burstMaxPpm / 10000)),
          });
        }
      }
      if (sample.rem != null && sample.reset) {
        for (const entry of ledger) {
          if (
            entry.bucketId !== sample.id ||
            entry.windowResetAtMs !== sample.reset ||
            !Number.isFinite(entry.usedEstimatedPpm) ||
            entry.usedEstimatedPpm < 0
          )
            continue;
          usage.set(entry.accountBlindId, entry.usedEstimatedPpm / 10000);
        }
      }
    }
    feed.replaceChildren();
    const intro = html("div", "qc-members-title");
    if (admin) {
      const leftHead = html(
        "span",
        "",
        title + (zh ? " · 回传占池比例" : " · reported share")
      );
      const rightHead = html("span", "qc-members-legend");
      if (policyMap.size > 0) {
        rightHead.append(
          html("span", "qc-floor-key", zh ? "保底 / 弹性上限" : "Floor / cap")
        );
      }
      rightHead.append(html("span", "", zh ? "最近在线" : "Last seen"));
      intro.append(leftHead, rightHead);
      feed.append(intro);
    }
    for (const { m, i } of order.slice(0, 6)) {
      const row = html("div", "th-entry");
      const state = html("span", m.activeStatus === "installed_online" ? "th-online" : "", statusLabel(m, zh));
      state.dataset.memberPresence = m.accountBlindId;
      const memberLabel = names.get(m.accountBlindId);
      row.append(
        avatar(i),
        html("b", "privacy-sensitive", memberLabel),
        state
      );
      if (admin) {
        const n = usage.get(m.accountBlindId);
        const pol = policyMap.get(m.accountBlindId);
        const scale = svg("svg", {
          class: "qc-member-bar",
          height: 12,
          width: "100%",
          "aria-hidden": true,
        });
        scale.append(
          svg("rect", {
            width: "100%",
            height: 6,
            y: 3,
            rx: 1,
            fill: "var(--th-line)",
            opacity: 0.55,
          })
        );
        if (pol && pol.cap > 0) {
          scale.append(
            svg("rect", {
              width: Math.min(pol.cap, 100) + "%",
              height: 8,
              y: 2,
              rx: 1,
              class: "qc-policy-cap",
            })
          );
        }
        if (n != null) {
          const overFloor = pol && pol.floor > 0 && n > pol.floor + 0.05;
          scale.append(
            svg("rect", {
              width: Math.min(n, 100) + "%",
              height: 6,
              y: 3,
              rx: 1,
              class: overFloor ? "qc-member-fill qc-member-fill--over" : "qc-member-fill",
            })
          );
        }
        if (pol && pol.floor > 0) {
          const fx = Math.min(pol.floor, 100) + "%";
          scale.append(
            svg("line", {
              x1: fx,
              x2: fx,
              y1: 0,
              y2: 12,
              class: "qc-policy-floor",
            })
          );
        }
        if (pol && pol.cap > 0 && pol.cap < 100) {
          const cx = Math.min(pol.cap, 100) + "%";
          scale.append(
            svg("line", {
              x1: cx,
              x2: cx,
              y1: 1,
              y2: 11,
              class: "qc-policy-burst",
            })
          );
        }
        const pctTxt =
          n == null ? "—" : (n > 0 && n < 0.1 ? "<0.1" : +n.toFixed(1)) + "%";
        if (pol) {
          row.title = zh
            ? `${memberLabel} · 回传 ${pctTxt} · 保底 ${+pol.floor.toFixed(0)}% / 弹性上限 ${+pol.cap.toFixed(0)}%`
            : `${memberLabel} · Reported ${pctTxt} · Floor ${+pol.floor.toFixed(0)}% / Cap ${+pol.cap.toFixed(0)}%`;
        }
        const number = html("strong", "qc-share", pctTxt);
        row.append(
          scale,
          number,
          html(
            "time",
            "",
            !m.lastSeenMs
              ? "—"
              : new Date(m.lastSeenMs).toDateString() ===
                new Date().toDateString()
              ? time(m.lastSeenMs)
              : new Date(m.lastSeenMs).toLocaleDateString(locale, {
                  day: "numeric",
                  month: "short",
                })
          )
        );
      }
      feed.append(row);
    }
    if (admin && sample.gap != null && sample.gap > 0.051) {
      const gapRow = html("div", "th-entry th-entry--gap");
      const gapBadge = html("span", "qc-gap-mark");
      gapBadge.setAttribute("aria-hidden", "true");
      const gapBar = svg("svg", {
        class: "qc-gap-bar",
        height: 10,
        width: "100%",
        "aria-hidden": true,
      });
      const pat = svg("pattern", {
        id: "qc-feed-gap-hatch",
        width: 6,
        height: 6,
        patternUnits: "userSpaceOnUse",
        patternTransform: "rotate(32)",
      });
      pat.append(
        svg("rect", { width: 6, height: 6, fill: "#bd4629" }),
        svg("rect", { width: 2, height: 6, fill: "#ffa579" })
      );
      gapBar.append(
        pat,
        svg("rect", {
          width: "100%",
          height: 6,
          y: 2,
          rx: 1,
          fill: "var(--th-line)",
          opacity: 0.45,
        }),
        svg("rect", {
          width: Math.min(sample.gap, 100) + "%",
          height: 6,
          y: 2,
          rx: 1,
          fill: "url(#qc-feed-gap-hatch)",
        })
      );
      const gapPct =
        (sample.gap > 0 && sample.gap < 0.1 ? "<0.1" : +sample.gap.toFixed(1)) +
        "%";
      gapRow.append(
        gapBadge,
        html("b", "", zh ? "未归因差额" : "Unattributed gap"),
        html("span", "qc-gap-tag", zh ? "账实差额" : "Gap"),
        gapBar,
        html("strong", "qc-gap-share", gapPct),
        html(
          "span",
          "qc-gap-total",
          zh
            ? `官方 ${+sample.used.toFixed(1)}%`
            : `${+sample.used.toFixed(1)}% tot`
        )
      );
      feed.append(gapRow);
    }
    if (!order.length)
      feed.textContent = zh ? "暂无可见成员" : "No visible members";
  }
  comparison(get("th-meter"), records, recons, locale, showMembers);
  const graph = get("th-graph");
  get("th-trends").hidden = !admin;
  const buttons = document.querySelectorAll("[data-period]");
  function update() {
    for (const b of buttons)
      b.setAttribute(
        "aria-pressed",
        String((graph.dataset.period || "7") === b.dataset.period)
      );
    if (admin) chart(daily, zh);
    else {
      lastChart.delete(graph);
      graph.replaceChildren();
    }
  }
  for (const b of buttons)
    b.onclick = () => {
      graph.dataset.period = b.dataset.period;
      update();
    };
  update();
}
