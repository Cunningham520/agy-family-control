/** The artwork is constructed from curves in CSS pixels. No image decoder, fetch or raster cache. */
type Attrs = Record<string, string | number>;
function put(parent: Element, tag: string, attrs: Attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent.append(node);
  return node;
}
function path(
  parent: Element,
  d: string,
  fill: string,
  stroke = "none",
  width = 1,
  opacity = 1
) {
  return put(parent, "path", {
    d,
    fill,
    stroke,
    "stroke-width": width,
    opacity,
  });
}
function group(parent: Element, transform: string) {
  return put(parent, "g", { transform });
}
function line(
  parent: Element,
  d: string,
  stroke: string,
  width = 1,
  opacity = 1
) {
  return path(parent, d, "none", stroke, width, opacity);
}
function dot(
  parent: Element,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  opacity = 1
) {
  return put(parent, "circle", { cx, cy, r, fill, opacity });
}
function grad(parent: Element, id: string, colors: string[], vertical = false) {
  const g = put(parent, "linearGradient", {
    id,
    x2: vertical ? 0 : 1,
    y2: vertical ? 1 : 0,
  });
  colors.forEach((color, i) =>
    put(g, "stop", { offset: i / (colors.length - 1), "stop-color": color })
  );
  return `url(#${id})`;
}
const gold = "#ecc680",
  ivory = "#ffefc6";
function rand(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function leafDust(parent: Element, count: number, w: number, h: number) {
  const r = rand(127);
  const bands = ["#ffde93", "#faefce", "#ef9958"];
  for (let layer = 0; layer < 3; layer++) {
    let d = "";
    for (let i = 0; i < count; i++) {
      const x = +(r() * w).toFixed(1),
        y = +(r() * h).toFixed(1),
        a = +(r() ** 6 * 2.5 + 0.35).toFixed(2);
      d += `M${x} ${y}l${a} -.5 .35 ${a} -${a} .4Z`;
    }
    path(parent, d, bands[layer], "none", 0, 0.55 - layer * 0.095);
  }
}
function paper(host: Element, box: string, aspect = "xMidYMid slice") {
  const root = put(host, "svg", {
    viewBox: box,
    "aria-hidden": "true",
    focusable: "false",
    preserveAspectRatio: aspect,
    class: "th-print",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  return { root, defs: put(root, "defs", {}) };
}
export function crest(host: Element) {
  host.replaceChildren();
  host.setAttribute("viewBox", "0 0 52 52");
  const g = put(host, "g", {
    fill: "none",
    stroke: gold,
    "stroke-width": 1.55,
    "stroke-linecap": "round",
  });
  for (const r of [21, 23.6])
    put(g, "circle", { cx: 26, cy: 26, r, "stroke-width": 1.1 });
  path(g, "M26 6Q25 14 18 15Q25 16 26 24Q27 16 34 15Q27 14 26 6Z", gold);
  put(g, "path", {
    d: "M6 32Q14 21 26 31Q36 19 46 25M8 36Q14 26 26 35Q36 24 46 29M10 39Q16 31 26 39Q36 28 45 33M13 42Q17 36 26 43Q36 33 43 37M6 27Q12 19 20 23M23 28Q34 17 45 23",
  });
}
// A plum blossom plate, with five lobes, fine veins, stamens and a small crescent of light.
function plum(defs: Element, id: string, light: boolean) {
  const g = put(defs, "g", { id });
  const ink = light ? "#ae6848" : "#711c30";
  const fill = grad(
    defs,
    id + "-p",
    light
      ? ["#ffedbf", "#fff8dc", "#cf715b"]
      : ["#e5613e", "#d63924", "#801332"],
    true
  );
  for (let i = 0; i < 5; i++) {
    const p = group(g, `rotate(${i * 72})`);
    path(
      p,
      "M0 2C-8 -3 -12 -12 -8 -17Q-4 -22 1 -19C7 -23 14 -12 6 -5Z",
      fill,
      gold,
      0.7
    );
    line(
      p,
      "M0 0Q-3 -8 -1 -16M-1 -2Q-6 -8 -6 -14M1 -1Q6 -10 4 -13",
      ink,
      0.5,
      0.66
    );
    line(p, "M-6 -15Q-4 -19 -1 -17M4 -16L6 -13", ivory, 0.8, 0.74);
  }
  dot(g, 0, 0, 4, ink);
  for (let i = 0; i < 15; i++) {
    const a = (i * 6.283) / 15,
      t = i % 2 ? 8 : 5.6,
      x = Math.cos(a) * t,
      y = Math.sin(a) * t;
    line(g, `M0 0L${x} ${y}`, gold, 0.55);
    dot(g, x, y, 0.83, ivory);
  }
}
function plumBough(parent: Element, defs: Element, id: string) {
  plum(defs, id + "b", false);
  plum(defs, id + "p", true);
  const leaf = put(defs, "g", { id: id + "l" });
  path(leaf, "M0 0Q14 -16 38 -5Q28 -3 20 2Q12 8 0 0", "#16454a", gold, 0.65);
  line(
    leaf,
    "M0 0Q15 -5 33 -5M9 -2L16 -7M12 -2L23 0M17 -3L24 -7",
    gold,
    0.56,
    0.88
  );
  const b = group(parent, "translate(8 1)");
  const wood =
    "M1225 -23Q1148 28 1086 36L1037 52L1004 48Q977 50 941 69L899 60L866 75L825 68L862 80L898 67L941 76L1023 58L1046 65L1094 49L1141 48L1221 28Z";
  path(b, wood, "#171f2d", gold, 1);
  line(
    b,
    "M1211 1Q1133 42 1087 41L1045 57L1015 53L941 72M1195 25L1115 45L1090 47M1100 39L1117 37",
    "#b77746",
    1.5
  );
  const branches = [
    "M1104 44L1062 11L1022 17L987 -9",
    "M1023 53L988 104L945 112L900 144L855 144L839 158",
    "M1148 33L1111 78L1071 86L1040 138L1005 132L960 163",
    "M940 72L874 34L827 39L792 20L748 19",
    "M908 64L856 92L810 89L782 112L738 111L716 102",
    "M1089 86L1136 105L1174 87L1213 99",
  ];
  for (const d of branches) {
    line(b, d, gold, 4);
    line(b, d, "#182534", 2.9);
  }
  for (const [x, y, a] of [
    [836, 37, 161],
    [867, 76, 203],
    [922, 66, 100],
    [980, 60, 153],
    [1070, 17, 182],
    [1095, 36, 77],
    [1029, 53, 270],
    [1030, 129, 200],
    [1114, 78, -38],
    [1133, 102, 64],
    [973, 108, 94],
    [848, 92, 125],
    [751, 105, 197],
    [794, 22, 80],
    [916, 136, 149],
    [1169, 11, 34],
  ]) {
    put(b, "use", {
      href: "#" + id + "l",
      transform: `translate(${x} ${y}) rotate(${a}) scale(${
        x % 2 ? 0.74 : 1.2
      })`,
    });
  }
  for (const [x, y, k, c] of [
    [795, 19, 0.68, 1],
    [859, 39, 1.05, 0],
    [898, 67, 0.46, 0],
    [969, 57, 1.36, 0],
    [1032, 18, 0.73, 1],
    [1068, 58, 1, 1],
    [1114, 81, 1.32, 0],
    [1156, 35, 0.82, 0],
    [1141, 103, 0.62, 1],
    [1019, 128, 1.2, 0],
    [984, 105, 0.63, 1],
    [904, 139, 0.7, 0],
    [825, 87, 0.68, 1],
    [757, 111, 0.47, 0],
    [1185, 92, 0.57, 0],
  ]) {
    put(b, "use", {
      href: "#" + id + (c ? "p" : "b"),
      transform: `translate(${x} ${y}) rotate(${x}) scale(${k})`,
    });
  }
  for (const [x, y] of [
    [751, 18],
    [838, 160],
    [811, 95],
    [1002, 89],
    [924, 123],
    [1078, 83],
    [1170, 80],
    [1042, 132],
    [899, 134],
    [723, 102],
  ]) {
    dot(b, x, y, 4.8, gold);
    dot(b, x, y, 4, "#ba3425");
  }
}
// A winding cloud bank. The negative space and contour intervals scale with the viewBox.
function cloudPlate(defs: Element, id: string) {
  const g = put(defs, "g", { id });
  const d =
    "M-6 40Q12 33 45 35C24 18 62 1 76 24C70 -7 125 -6 123 22C148 8 174 33 153 40C146 48 187 44 213 43Q173 55 105 51L42 50L75 45Z";
  path(g, d, "currentColor", gold, 1.1);
  line(
    g,
    "M50 33C32 11 83 6 65 32C58 40 46 22 61 26M83 25C78 0 125 2 116 25C108 42 84 21 100 15Q107 12 106 20M123 30C132 13 165 35 142 39Q128 42 136 31Q143 29 142 34M27 39H83L111 46L169 47M80 34Q95 40 124 38",
    gold,
    1.2,
    0.8
  );
  line(
    g,
    "M41 40H72M84 31Q76 26 80 18M98 5Q122 4 120 22M55 17Q73 11 72 28M123 26Q148 16 154 31M76 41H97M122 44H143",
    ivory,
    0.75
  );
}
const inks: Record<string, string[]> = {
  family: ["#0b2639", "#22505a", "#42766d", "#d8b27b", "#f4d8ac"],
  switch: ["#241d39", "#622137", "#a4392c", "#bb5a36", "#572039"],
  chat: ["#10243a", "#143451", "#176473", "#348382", "#163e52"],
  privacy: ["#171c35", "#28325a", "#4b456b", "#213453", "#172338"],
  votes: ["#241937", "#593149", "#a34a3c", "#b67652", "#743747"],
  notify: ["#142940", "#234957", "#436b72", "#216268", "#193342"],
  owner: ["#08172d", "#193456", "#304c7c", "#375e82", "#1b344c"],
};
export function drawCover(host: HTMLElement, theme: string, compact = false) {
  if (host.dataset.plate === theme) return;
  host.dataset.plate = theme;
  const id = "ink-" + theme + (compact ? "-p" : "-w");
  host.querySelector(".th-print")?.remove();
  const { root, defs } = paper(host, "0 0 1200 170", "xMaxYMid slice");
  const colors = inks[theme] || inks.privacy;
  put(root, "rect", {
    width: 1200,
    height: 170,
    fill: grad(defs, id + "-ink", colors),
  });
  const r = rand(9);
  for (let n = 0; n < 3; n++) {
    const y = 117 + n * 24;
    const ridge = Array.from({ length: 121 }, (_, i) =>
      Math.round(
        y -
          22 * Math.sin(i * 0.085 + n * 2) -
          16 * Math.cos(i * 0.24 + n) -
          r() * 7 -
          (i > 75 ? 18 : 0)
      )
    );
    const contour = ridge.map((h, i) => `${i * 10} ${h}`).join("L");
    path(
      root,
      "M" + contour + "V190H0Z",
      ["#123b46", "#13334a", "#131f37"][n],
      gold,
      0.7,
      0.45 + n * 0.13
    );
    for (let i = 1; i <= 5; i++)
      put(root, "path", {
        d: "M" + contour,
        transform: `translate(0 ${i * 3})`,
        fill: "none",
        stroke: gold,
        "stroke-width": 0.4,
        opacity: 0.24,
      });
  }
  const sun = theme === "family" ? 705 : 865;
  const sunFill = grad(
    defs,
    id + "-sun",
    theme === "family"
      ? ["#f7984e", "#c7371e", "#972d2c"]
      : ["#fff1be", "#e8b360", "#c65b3d"],
    true
  );
  dot(root, sun, 75, 49, sunFill);
  for (const radius of [51, 55, 69, 101, 145, 204, 258])
    put(root, "circle", {
      cx: sun,
      cy: 75,
      r: radius,
      fill: "none",
      stroke: gold,
      "stroke-width": radius === 55 ? 2 : 0.72,
      "stroke-dasharray": radius === 69 ? "1 3" : "none",
      opacity: 0.82,
    });
  for (let k = -8; k <= 8; k++) {
    const dx = Math.sqrt(49 ** 2 - (k * 5.6) ** 2);
    line(root, `M${sun - dx} ${75 + k * 5.6}h${dx * 2}`, ivory, 0.55, 0.34);
  }
  cloudPlate(defs, id + "cloud");
  const cloud = (x: number, y: number, k: number, color: string) =>
    put(root, "use", {
      href: "#" + id + "cloud",
      transform: `translate(${x} ${y}) scale(${k})`,
      color,
    });
  cloud(390, 40, 0.68, "#25485a");
  cloud(496, 84, 1.26, "#175965");
  cloud(343, 119, 0.95, "#0c364a");
  cloud(640, 119, 0.7, "#bb7543");
  if (theme === "family") plumBough(root, defs, id);
  else {
    for (let i = 0; i < 36; i++)
      line(
        root,
        `M620 ${188 + i * 2} Q${940 - i * 4} ${87 + i * 5} 1087 101 T1284 ${
          8 + i * 1.7
        }`,
        i % 7 === 0 ? ivory : gold,
        i % 7 === 0 ? 1.8 : 0.7,
        0.55
      );
    if (theme === "owner" || theme === "privacy") {
      for (let j = 0; j < 7; j++)
        put(root, "ellipse", {
          cx: 866,
          cy: 76,
          rx: 254 + j * 23,
          ry: 36 + j * 10,
          transform: `rotate(${j % 2 ? 17 : -15} 866 76)`,
          fill: "none",
          stroke: gold,
          "stroke-width": 0.85,
          opacity: 0.82,
        });
      for (const [x, y, k] of [
        [696, 42, 7],
        [1074, 52, 15],
        [971, 133, 9],
        [1034, 97, 4],
        [589, 81, 4],
      ])
        dot(root, x, y, k, gold);
    } else {
      cloud(916, 44, 1.55, "#963932");
      cloud(1064, 10, 1.25, "#297580");
      cloud(1038, 80, 1.2, "#d39a55");
      cloud(810, 94, 1.14, "#133b50");
      cloud(989, 109, 1.52, "#1b555c");
    }
  }
  leafDust(root, compact ? 155 : 425, 1200, 170);
}
// The sun and flowers scale uniformly. The shoreline can flow across a wide or narrow stage.
export function drawSurf(host: Element, compact = false) {
  const { root, defs } = paper(host, "0 0 1600 320", "none");
  const r = rand(488),
    id = compact ? "fc-surf" : "web-surf";
  // Continuous wave fronts extend past both sides of the sheet. The engraved striations
  // follow the same displacement field as each crest, keeping them inside the water.
  function swell(
    n: number,
    y: number,
    amp: number,
    colors: string[],
    edge: string
  ) {
    const fill = grad(defs, id + "-wash" + n, colors, true);
    function curve(t: number) {
      const ordinate = (x: number) =>
        +(
          y +
          t +
          amp *
            (0.59 * Math.sin(x / 104 + n * 2.6 + t * 0.014) +
              0.33 * Math.cos(x / 58 + n * 5 + t * 0.008) +
              0.16 * Math.sin(x / 31 + n + t * 0.021))
        ).toFixed(1);
      let d = `M-40 ${ordinate(-40)}`;
      for (let x = -20; x <= 1640; x += 32) {
        const mid = (ordinate(x) + ordinate(x + 32)) / 2;
        d += `Q${x} ${ordinate(x)} ${x + 16} ${mid.toFixed(1)}`;
      }
      return d;
    }
    path(root, curve(0) + "V400H-40Z", fill, edge, 1.6);
    for (let j = 1; j <= (compact ? 10 : 16); j++) {
      line(
        root,
        curve(j * (compact ? 5 : 3.2)),
        j % 5 === 0 ? edge : j % 2 ? "#75c4bb" : gold,
        j % 5 === 0 ? 1.8 : 0.9,
        0.35 + r() * 0.4
      );
    }
  }
  // One breaking wave is cut from a single closed silhouette, with tapering foam fingers.
  const plate = put(defs, "g", { id });
  const roll =
    "M-310 248C-60 226 2 162 78 72C166 -32 287 3 278 78Q275 117 227 122C279 94 217 44 171 99C126 153 219 229 418 252Q243 281 78 265Q-80 249 -310 248Z";
  path(plate, roll, "currentColor", gold, 1.5);
  for (let i = 0; i < 27; i++) {
    const t = i / 27;
    const d = `M${-203 + i * 12} ${244 + t * 14} C${-7 + 55 * t} ${
      209 + t * 50
    } ${38 + 78 * t} ${136 + 84 * t} ${90 + 60 * t} ${76 + 59 * t} Q${
      162 - 19 * t
    } ${-18 + 77 * t} ${243 - 36 * t} ${37 + 41 * t}`;
    line(
      plate,
      d,
      i % 6 === 0 ? ivory : i % 3 === 0 ? "#eec780" : "#79bdba",
      i % 6 === 0 ? 2 : 1.05,
      0.72
    );
  }
  for (let i = 0; i < 15; i++)
    line(
      plate,
      `M${164 - i * 3} ${106 + i * 5} Q${144 - i} ${211 + i * 3} ${
        372 - i * 13
      } ${248 + i}`,
      i % 4 ? gold : ivory,
      i % 4 ? 1 : 2,
      0.74
    );
  const foam =
    "M-43 185Q5 157 50 99Q66 74 76 73C80 55 91 60 95 46Q97 39 111 39Q111 28 132 27Q144 9 160 15Q172 3 188 11C202 3 213 16 222 13Q244 12 253 27Q267 25 271 41Q281 41 283 61Q292 72 284 84C285 100 269 107 265 111Q249 126 219 124Q244 119 244 109Q258 101 244 91Q241 79 222 84Q236 76 215 70Q202 67 185 74Q190 57 173 64C147 69 142 92 129 106Q136 88 136 80Q116 91 96 124Q100 107 119 80Q108 74 97 92Q97 74 56 120Q64 104 77 92C55 118 8 172 -43 185Z";
  path(plate, foam, ivory, "#e5b065", 1);
  line(
    plate,
    "M82 78Q108 42 131 42Q149 18 177 24Q204 8 233 32Q249 31 256 52M136 58Q162 27 189 38C201 32 227 40 234 54Q251 51 255 68Q264 65 269 79Q276 73 277 61M181 52Q198 38 220 52Q239 51 238 66Q252 60 256 79Q269 78 266 96M270 53Q256 25 243 26M249 112Q279 92 263 88M113 67Q130 47 150 42M166 37Q178 33 182 35",
    "#b77841",
    1.5,
    0.92
  );
  // Scattered spray, batched into two paths to keep the plugin's DOM small.
  for (const pigment of [ivory, gold]) {
    let spray = "";
    for (let i = 0; i < (compact ? 55 : 103); i++) {
      const a = r() * Math.PI * 1.16 - 0.3,
        k = 94 + r() ** 2 * 65;
      const x = +(190 + k * Math.cos(a)).toFixed(1),
        y = +(102 - k * Math.sin(a)).toFixed(1),
        s = +(0.38 + 3.6 * r() ** 3).toFixed(1);
      spray += `M${x} ${y}q${-s} ${s * 2} ${-2 * s} 0t${2 * s} 0`;
    }
    path(plate, spray, pigment, "none", 0, 0.9);
  }
  function wave(
    x: number,
    y: number,
    scale: number,
    color: string,
    flip = false
  ) {
    put(root, "use", {
      href: "#" + id,
      color,
      transform: `translate(${x} ${y}) scale(${
        flip ? -scale : scale
      } ${scale})`,
    });
  }
  swell(0, 249, 38, ["#548884", "#155666", "#152c49"], "#e2be80");
  wave(1678, 65, 0.98, "#167377", true);
  wave(-109, 168, 0.69, "#2c7377");
  swell(1, 271, 31, ["#19606f", "#0e394d", "#151f3d"], "#efc990");
  wave(1487, 201, 0.45, "#8e3835", true);
  wave(466, 228, 0.39, "#18626b", true);
  wave(797, 209, 0.53, "#205678");
  wave(31, 244, 0.39, "#963831");
  swell(2, 296, 25, ["#a4563e", "#733234", "#301d39"], "#eab673");
  wave(1694, 187, 0.68, "#173a57", true);
  wave(-28, 246, 0.67, "#153f58");
  swell(3, 313, 28, ["#23777a", "#0a394d", "#0b283e"], "#e8c881");
  leafDust(root, compact ? 65 : 174, 1600, 320);
}

/** Small, reusable seals distinguish seats without fetching profile photos. */
export function memberSeals() {
  const book = put(document.body, "svg", {
    class: "th-seals",
    width: 0,
    height: 0,
    "aria-hidden": "true",
    focusable: "false",
  });
  const defs = put(book, "defs", {});
  plum(defs, "seal-flower", false);
  cloudPlate(defs, "seal-cloud");
  for (const [i, ink] of [
    "#f7e1b2",
    "#11475c",
    "#b74d32",
    "#22315b",
    "#614161",
    "#236562",
  ].entries()) {
    const g = put(defs, "g", { id: `seal-${i}` });
    dot(g, 24, 24, 24, ink);
    if (i === 0) {
      line(g, "M4 45L22 21L47 10M16 31Q7 29 6 20M25 19L27 6", "#332633", 2);
      put(g, "use", {
        href: "#seal-flower",
        transform: "translate(29 30) rotate(25) scale(.87)",
      });
      put(g, "use", {
        href: "#seal-flower",
        transform: "translate(11 15) scale(.44)",
      });
    } else if (i % 2) {
      const sky = group(g, `rotate(${i === 3 ? -24 : 0} 24 24)`);
      dot(sky, 32, 13, 7, i === 3 ? gold : "#ee8750");
      for (let j = 0; j < 7; j++)
        line(
          sky,
          `M-5 ${17 + j * 4}q9 ${-10 + j} 23 2T53 ${16 + j * 4}`,
          j % 3 ? gold : ivory,
          j % 3 ? 1 : 2.2
        );
      for (const x of [10, 13, 15, 21, 35])
        dot(sky, x, 5 + (x % 7), 0.8, ivory);
    } else {
      dot(g, 17, 20, 12, gold);
      for (const [x, y, c] of [
        [-27, 22, "#22515c"],
        [8, 13, "#7e2c32"],
        [-7, 30, "#154256"],
      ] as const)
        put(g, "use", {
          href: "#seal-cloud",
          color: c,
          transform: `translate(${x} ${y}) scale(.31)`,
        });
      for (let j = 0; j < 4; j++)
        line(g, `M-3 ${39 + j * 3}q16 -6 54 1`, gold, 1);
    }
    put(g, "circle", {
      cx: 24,
      cy: 24,
      r: 23,
      fill: "none",
      stroke: gold,
      "stroke-width": 1.3,
    });
  }
}
