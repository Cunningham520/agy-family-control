/** Quiet plucked overtones. Audio only starts on explicit user gestures, never on telemetry. */
export function bindChimes(root: HTMLElement, persist = false) {
  const key = "agyfc.visual.chimes";
  let enabled = false;
  if (persist)
    try {
      enabled = localStorage.getItem(key) === "on";
    } catch {}
  let audio: AudioContext | undefined;
  let last = -Infinity;
  function paint() {
    const toggle = root.querySelector<HTMLButtonElement>("[data-chime]");
    if (!toggle) return;
    toggle.disabled = typeof AudioContext === "undefined";
    toggle.setAttribute("aria-pressed", String(enabled));
  }
  function mute() {
    enabled = false;
    if (persist)
      try {
        localStorage.removeItem(key);
      } catch {}
    paint();
  }
  function play(notes: number[]) {
    if (!enabled || document.hidden || performance.now() - last < 70) return;
    last = performance.now();
    try {
      const ctx = (audio ??= new AudioContext());
      if (ctx.state === "suspended") void ctx.resume().catch(mute);
      notes.forEach((hz, i) => {
        const t = ctx.currentTime + i * 0.058;
        for (const ratio of [1, 2.012]) {
          const wave = ctx.createOscillator();
          wave.frequency.value = hz * ratio;
          const level = ctx.createGain();
          level.gain.setValueAtTime(0, t);
          level.gain.linearRampToValueAtTime(
            ratio === 1 ? 0.037 : 0.007,
            t + 0.009
          );
          level.gain.exponentialRampToValueAtTime(0.00001, t + 0.46 / ratio);
          wave.connect(level).connect(ctx.destination);
          wave.start(t);
          wave.stop(t + 0.48);
        }
      });
    } catch {
      mute();
    }
  }
  root.addEventListener(
    "click",
    (e) => {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const b = e.target.closest("button,a,summary");
      if (!b || b.matches(":disabled")) return;
      if (b.matches("[data-chime]")) {
        if (enabled) {
          mute();
          void audio?.suspend().catch(() => {});
          return;
        }
        enabled = true;
        if (persist)
          try {
            localStorage.setItem(key, "on");
          } catch {}
        paint();
        play([392, 587, 784]);
      } else if (b.matches(".th-read,.th-amount,.th-name")) {
        const i = Array.from(root.querySelectorAll(".th-amount")).indexOf(b);
        play(i < 0 ? [523, 659] : [[523], [784], [440], [659]][i % 4]);
      } else if (b.matches("[data-nav],.fc-tab-btn,.auth-tab"))
        play([392, 523]);
      else if (b.matches("[data-period]")) play([659, 880]);
      else if (
        b.matches(
          'summary,#th-family,#btn-refresh,#btn-toggle-theme,#th-motion,[data-action="refresh"]'
        )
      )
        play([330, 494]);
    },
    true
  );
  paint();
  return paint;
}
