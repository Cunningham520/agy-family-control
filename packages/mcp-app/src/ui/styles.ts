/**
 * Direction 1 · Slate Instrument ("精密光学仪器") self-contained CSS for the
 * 3-surface Antigravity MCP App (`global`, `conversation`, `aux_pane`).
 * Zero external fonts/CDN URLs, zero neon glow, zero glass blur, zero left-stripe cards.
 * Defaults to crisp dark anodized-slate palette while harmonizing with Antigravity host
 * CSS variables (`--color-background-primary`, etc.) and `[data-theme="light"]`.
 */
export const APP_CSS = `
:root {
  color-scheme: dark light;
  --bg: var(--color-background-primary, #0C0E12);
  --surface: var(--color-background-secondary, #13161C);
  --elevated: var(--color-background-tertiary, #1A1E26);
  --well: #0D1015;
  --head-bg: #101319;
  --tick-well: #090B0F;
  --tick-off: #1C212B;
  --hover-bg: #222733;

  --border: var(--color-border-secondary, rgba(255, 255, 255, 0.085));
  --border-medium: rgba(255, 255, 255, 0.13);
  --border-strong: var(--color-border-primary, rgba(255, 255, 255, 0.18));
  --inset-top: inset 0 1px 0 rgba(255, 255, 255, 0.05);

  --ink: var(--color-text-primary, #EEF1F6);
  --ink-2: var(--color-text-secondary, #A4AEBE);
  --ink-meta: var(--color-text-tertiary, #8B95A6);
  --ink-on-accent: #071412;

  --accent: #2DD4BF;
  --accent-hover: #42DFCA;
  --accent-text: #2DD4BF;
  --accent-soft: rgba(45, 212, 191, 0.12);
  --accent-border: rgba(45, 212, 191, 0.38);
  --ring: var(--color-ring-primary, #2DD4BF);

  --l1: #10B981;
  --l2: #0EA5E9;
  --l3: #EAB308;
  --l4: #F97316;
  --l5: #EF4444;
  --l6: #BE123C;

  --ok-bg: rgba(16, 185, 129, 0.12);
  --ok-border: rgba(16, 185, 129, 0.34);
  --ok-ink: #6EE7B7;

  --info-bg: rgba(14, 165, 233, 0.12);
  --info-border: rgba(14, 165, 233, 0.34);
  --info-ink: #7DD3FC;

  --warn-bg: rgba(249, 115, 22, 0.12);
  --warn-border: rgba(249, 115, 22, 0.38);
  --warn-ink: #FDBA74;

  --danger-bg: rgba(190, 18, 60, 0.16);
  --danger-border: rgba(239, 68, 68, 0.42);
  --danger-ink: #FDA4AF;

  --knob-off: #C7D0DD;
  --switch-off-bg: #242A36;
  --code-bg: #080A0E;
  --code-ink: #CBD5E1;

  --fc-font-sans: var(--font-sans, "PingFang SC", "Microsoft YaHei UI", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif);
  --fc-font-mono: var(--font-mono, "Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, monospace);
  --r-sm: 6px;
  --r-md: 8px;
  --r-lg: 10px;
}

:root[data-theme="light"] {
  color-scheme: light;
  --bg: var(--color-background-primary, #F4F6F9);
  --surface: var(--color-background-secondary, #FFFFFF);
  --elevated: var(--color-background-tertiary, #EDF1F6);
  --well: #F7F9FC;
  --head-bg: #FAFBFD;
  --tick-well: #E9EEF4;
  --tick-off: #CFD7E3;
  --hover-bg: #E4E9F1;

  --border: var(--color-border-secondary, rgba(15, 23, 42, 0.11));
  --border-medium: rgba(15, 23, 42, 0.16);
  --border-strong: var(--color-border-primary, rgba(15, 23, 42, 0.24));
  --inset-top: inset 0 1px 0 rgba(255, 255, 255, 0.9);

  --ink: var(--color-text-primary, #0F172A);
  --ink-2: var(--color-text-secondary, #334155);
  --ink-meta: var(--color-text-tertiary, #475569);
  --ink-on-accent: #FFFFFF;

  --accent: #0F766E;
  --accent-hover: #0D635C;
  --accent-text: #0F766E;
  --accent-soft: rgba(15, 118, 110, 0.1);
  --accent-border: rgba(15, 118, 110, 0.36);
  --ring: var(--color-ring-primary, #0F766E);

  --ok-bg: rgba(4, 120, 87, 0.1);
  --ok-border: rgba(4, 120, 87, 0.32);
  --ok-ink: #065F46;

  --info-bg: rgba(3, 105, 161, 0.1);
  --info-border: rgba(3, 105, 161, 0.32);
  --info-ink: #075985;

  --warn-bg: rgba(194, 65, 12, 0.1);
  --warn-border: rgba(194, 65, 12, 0.34);
  --warn-ink: #9A3412;

  --danger-bg: rgba(185, 28, 28, 0.1);
  --danger-border: rgba(185, 28, 28, 0.34);
  --danger-ink: #991B1B;

  --knob-off: #FFFFFF;
  --switch-off-bg: #CBD5E1;
  --code-bg: #F1F5F9;
  --code-ink: #0F172A;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--fc-font-sans);
  font-size: 13.5px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  overflow-x: hidden;
}

@media (min-width: 840px) {
  html, body {
    font-size: 14px;
  }
}

h1, h2, h3, h4, p {
  margin: 0;
}

code {
  font-family: var(--fc-font-mono);
  font-size: 12px;
  background: var(--elevated);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
}

.fc-mono {
  font-family: var(--fc-font-mono);
  font-variant-numeric: tabular-nums;
}

.fc-num {
  font-variant-numeric: tabular-nums;
}

.fc-icon {
  display: inline-block;
  flex-shrink: 0;
  vertical-align: middle;
}

.fc-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  display: inline-block;
  flex-shrink: 0;
}

/* Outer Shell & Three-Surface Adaptive Frame */
.fc-viewport {
  width: 100%;
  padding: 12px;
  container-type: inline-size;
}

.fc-shell {
  width: 100%;
  max-width: 1060px;
  margin: 0 auto;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--r-lg);
  box-shadow: var(--inset-top);
  overflow: hidden;
}

/* Machined Top Header */
.fc-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  background: var(--head-bg);
  border-bottom: 1px solid var(--border);
}

.fc-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 200px;
}

.fc-emblem {
  width: 28px;
  height: 28px;
  border-radius: var(--r-sm);
  object-fit: cover;
  border: 1px solid var(--border-strong);
  background: var(--elevated);
  flex-shrink: 0;
  display: block;
}

.fc-brand-titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.fc-title {
  font-weight: 600;
  font-size: 15px;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fc-subtitle {
  font-size: 12px;
  color: var(--ink-meta);
  display: flex;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.fc-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Segmented Controls (Language / Window Toggle) */
.fc-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border-medium);
  gap: 2px;
}

.fc-seg-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-2);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  height: 26px;
  padding: 0 9px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.fc-seg-btn:hover {
  color: var(--ink);
}

.fc-seg-btn[aria-pressed="true"] {
  background: var(--elevated);
  color: var(--ink);
  font-weight: 600;
  border-color: var(--border-strong);
}

/* Crisp Underline Navigation Bar */
.fc-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 12px;
  background: var(--well);
  border-bottom: 1px solid var(--border);
  overflow-x: hidden;
}

.fc-tab-btn {
  position: relative;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-2);
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 500;
  height: 42px;
  padding: 0 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
  min-width: 0;
  transition: color 120ms ease;
}

.fc-tab-btn:hover {
  color: var(--ink);
}

.fc-tab-btn[aria-selected="true"] {
  color: var(--ink);
  font-weight: 600;
}

.fc-tab-btn[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 0;
  height: 2px;
  background: var(--accent);
  border-radius: 2px 2px 0 0;
}

.fc-count-chip {
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger-ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

/* Main Content Stage */
.fc-main {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* Semantic Pills & Tier Badges */
.fc-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  padding: 2px 8px;
  border-radius: var(--r-sm);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  border: 1px solid var(--border-medium);
  background: var(--well);
  color: var(--ink-2);
  white-space: nowrap;
  flex-shrink: 0;
}

.fc-badge-accent {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent-text);
}

.fc-badge-success {
  background: var(--ok-bg);
  border-color: var(--ok-border);
  color: var(--ok-ink);
}

.fc-badge-info {
  background: var(--info-bg);
  border-color: var(--info-border);
  color: var(--info-ink);
}

.fc-badge-warning {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  color: var(--warn-ink);
}

.fc-badge-danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger-ink);
}

.fc-badge-neutral {
  background: var(--elevated);
  border-color: var(--border-medium);
  color: var(--ink-2);
}

.fc-tier-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 9px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border-medium);
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}

/* Alert & Status Banners (uniform 1px machined border, zero left stripe) */
.fc-banner {
  padding: 11px 14px;
  border-radius: var(--r-md);
  border: 1px solid var(--border-medium);
  background: var(--well);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fc-banner-warning {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  color: var(--warn-ink);
}

.fc-banner-info {
  background: var(--info-bg);
  border-color: var(--info-border);
  color: var(--info-ink);
}

.fc-banner-success {
  background: var(--ok-bg);
  border-color: var(--ok-border);
  color: var(--ok-ink);
}

.fc-banner-danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger-ink);
}

.fc-banner-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.fc-banner-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 13.5px;
  color: var(--ink);
}

.fc-banner-body {
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.5;
}

.fc-lease-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fc-lease-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--ink);
}

/* Cards & Wells */
.fc-card {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  box-shadow: var(--inset-top);
  padding: 15px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.fc-card-ok {
  border-color: var(--ok-border);
}

.fc-card-danger {
  border-color: var(--danger-border);
}

.fc-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.fc-card-titles {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 180px;
}

.fc-card-title {
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--ink);
  line-height: 1.3;
}

.fc-card-desc {
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.45;
}

.fc-meta-note {
  font-size: 12px;
  color: var(--ink-meta);
  line-height: 1.45;
}

.fc-well-row {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

/* 20-Segment Precision Tick-Bar Gauge */
.fc-window-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fc-window-divider {
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.fc-line-split {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}

.fc-window-name {
  font-weight: 500;
  color: var(--ink);
}

.fc-pct-readout {
  font-family: var(--fc-font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
  color: var(--ink-2);
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}

.fc-pct-hero {
  font-size: 16px;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: -0.02em;
}

.tick-track {
  display: grid;
  grid-template-columns: repeat(20, minmax(0, 1fr));
  gap: 2.5px;
  padding: 4px;
  background: var(--tick-well);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
}

.tick-seg {
  height: 13px;
  border-radius: 2px;
  background: var(--tick-off);
  transition: background-color 180ms ease;
}

.tick-seg.on {
  background: var(--seg-color, var(--l1));
}

.tick-track-sm {
  gap: 2px;
  padding: 3px;
}

.tick-track-sm .tick-seg {
  height: 9px;
}

.fc-reset-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-meta);
  font-variant-numeric: tabular-nums;
}

.fc-pace-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  border-radius: var(--r-sm);
  font-size: 12px;
  color: var(--accent-text);
  margin-top: 2px;
}

/* 6-Choose-N Member Sub-Budget Bar */
.fc-floor-box {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  font-variant-numeric: tabular-nums;
}

.fc-elastic-track {
  position: relative;
  height: 14px;
  background: var(--tick-well);
  border: 1px solid var(--border-medium);
  border-radius: 4px;
  overflow: hidden;
}

.fc-elastic-zone {
  position: absolute;
  top: 0;
  bottom: 0;
  background: var(--accent-soft);
  border-right: 1px dashed var(--accent);
}

.fc-elastic-floor {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--ink);
  z-index: 2;
}

.fc-elastic-fill {
  position: absolute;
  left: 0;
  top: 2px;
  bottom: 2px;
  border-radius: 2px;
  transition: width 200ms ease;
}

.fc-legend-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-meta);
}

.fc-stat-cell {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.fc-stat-label {
  font-size: 12px;
  color: var(--ink-meta);
}

.fc-stat-val {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

/* Responsive Grids */
.fc-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.fc-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.fc-tier-legend {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.fc-tier-chip {
  background: var(--surface);
  border: 1px solid var(--border);
  border-top-width: 3px;
  border-radius: var(--r-sm);
  padding: 8px 9px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.fc-tier-chip-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink);
}

.fc-tier-chip-range {
  font-size: 12px;
  color: var(--ink-meta);
  font-variant-numeric: tabular-nums;
}

.fc-inv-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}

.fc-inv-item {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 9px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  font-size: 12px;
  color: var(--ink-2);
  min-width: 0;
}

/* Tactile Switches */
.fc-switch-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fc-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 13px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
}

.fc-switch-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.fc-switch-label {
  font-weight: 500;
  font-size: 13.5px;
  color: var(--ink);
  line-height: 1.35;
}

.fc-switch-hint {
  font-size: 12px;
  color: var(--ink-meta);
  line-height: 1.4;
}

.fc-toggle {
  position: relative;
  width: 40px;
  height: 22px;
  border-radius: 11px;
  border: 1px solid var(--border-medium);
  background: var(--switch-off-bg);
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
  transition: background 150ms ease, border-color 150ms ease;
}

.fc-toggle[aria-checked="true"] {
  background: var(--accent);
  border-color: var(--accent);
}

.fc-toggle::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--knob-off);
  transition: transform 150ms ease, background 150ms ease;
}

.fc-toggle[aria-checked="true"]::after {
  transform: translateX(18px);
  background: var(--ink-on-accent);
}

/* Buttons */
.fc-btn {
  appearance: none;
  border: 1px solid var(--border-medium);
  background: var(--elevated);
  color: var(--ink);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  min-height: 32px;
  padding: 5px 12px;
  border-radius: var(--r-sm);
  box-shadow: var(--inset-top);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
  transition: background 120ms ease, border-color 120ms ease, opacity 120ms ease;
}

.fc-btn:hover:not(:disabled) {
  background: var(--hover-bg);
  border-color: var(--border-strong);
}

.fc-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.fc-btn-sm {
  min-height: 28px;
  padding: 4px 10px;
  font-size: 12px;
}

.fc-btn-icon {
  min-height: 28px;
  width: 28px;
  padding: 0;
}

.fc-btn-ghost {
  background: transparent;
  border-color: var(--border);
  color: var(--ink-2);
  box-shadow: none;
}

.fc-btn-ghost:hover:not(:disabled) {
  background: var(--elevated);
  color: var(--ink);
  border-color: var(--border-medium);
}

.fc-btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--ink-on-accent);
  font-weight: 600;
  box-shadow: none;
}

.fc-btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

.fc-btn-danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger-ink);
  box-shadow: none;
}

.fc-btn-danger:hover:not(:disabled) {
  background: rgba(190, 18, 60, 0.28);
}

.fc-btn:focus-visible,
.fc-seg-btn:focus-visible,
.fc-tab-btn:focus-visible,
.fc-toggle:focus-visible,
.fc-input:focus-visible,
.fc-select:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
}

/* Forms */
.fc-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.fc-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.fc-field-full {
  grid-column: 1 / -1;
}

.fc-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-2);
}

.fc-input,
.fc-select {
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border-medium);
  background: var(--surface);
  color: var(--ink);
  font-family: inherit;
  font-size: 13px;
  transition: border-color 120ms ease;
}

.fc-input::placeholder {
  color: var(--ink-meta);
}

.fc-input:focus,
.fc-select:focus {
  border-color: var(--accent);
}

.fc-input-sm {
  height: 29px;
  font-size: 12.5px;
  padding: 0 8px;
}

.fc-row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.fc-row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

/* Votes */
.fc-vote-bar {
  height: 6px;
  background: var(--tick-well);
  border: 1px solid var(--border);
  border-radius: 3px;
  overflow: hidden;
}

.fc-vote-bar-fill {
  height: 100%;
  background: var(--accent);
  transition: width 180ms ease;
}

/* Chat Stream */
.fc-room-rail {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.fc-member-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.fc-member-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  font-size: 12px;
  color: var(--ink-2);
  cursor: pointer;
}

.fc-chat-feed {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 180px;
  max-height: 290px;
  overflow-y: auto;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
}

.fc-chat-msg {
  padding: 9px 11px;
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.fc-chat-msg-card {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.fc-chat-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-meta);
}

.fc-chat-text {
  font-size: 13.5px;
  color: var(--ink);
  word-break: break-word;
  white-space: pre-wrap;
}

.fc-chat-compose {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fc-chat-compose .fc-input {
  flex: 1 1 180px;
}

/* Local Account Profile Cards */
.fc-acct-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.fc-acct-card-active {
  border-color: var(--accent-border);
}

.fc-acct-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.fc-acct-ident {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  flex: 1;
}

.fc-monogram {
  width: 30px;
  height: 30px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border-medium);
  background: var(--elevated);
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fc-acct-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.fc-acct-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fc-acct-email {
  font-size: 12px;
  color: var(--ink-meta);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fc-acct-badges {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.fc-acct-slot {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.fc-alias-form {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* Pre-Flight Checklist & Steps */
.fc-check-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  min-width: 0;
}

.fc-check-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.fc-check-detail {
  font-size: 12px;
  color: var(--ink-meta);
  font-variant-numeric: tabular-nums;
}

.fc-steps-list {
  margin: 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 13px;
  color: var(--ink-2);
}

/* Code / Audit Inspector */
.fc-code-box {
  margin: 0;
  padding: 11px 12px;
  border-radius: var(--r-sm);
  background: var(--code-bg);
  border: 1px solid var(--border-medium);
  font-family: var(--fc-font-mono);
  font-size: 12px;
  line-height: 1.5;
  color: var(--code-ink);
  overflow-x: auto;
  max-height: 240px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.fc-handoff-bay {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--code-bg);
  border: 1px solid var(--accent-border);
}

.fc-handoff-url {
  font-family: var(--fc-font-mono);
  font-size: 12px;
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}

.fc-audit-item {
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  background: var(--surface);
  padding: 9px 11px;
}

.fc-audit-summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}

/* Tab Label Responsive Visibility */
.fc-tab-label-short {
  display: none;
}

/* Conversation Inline Width (520px – 839px) */
@media (max-width: 839px) {
  .fc-grid-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .fc-tier-legend {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .fc-inv-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .fc-grid-2,
  .fc-grid-3,
  .fc-form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* Aux Side Pane Width (<= 480px) — Zero Horizontal Overflow */
@media (max-width: 520px) {
  .fc-tab-label-long {
    display: none;
  }
  .fc-tab-label-short {
    display: inline;
  }
  .fc-tabs {
    padding: 0 4px;
    gap: 0;
  }
  .fc-tab-btn {
    flex: 1 1 0;
    padding: 0 4px;
    font-size: 12.5px;
    gap: 4px;
  }
  .fc-tab-btn[aria-selected="true"]::after {
    left: 4px;
    right: 4px;
  }
}

@media (max-width: 480px) {
  .fc-viewport {
    padding: 6px;
  }
  .fc-header {
    padding: 10px 12px;
    gap: 8px;
  }
  .fc-title {
    font-size: 14px;
  }
  .fc-main {
    padding: 10px;
    gap: 10px;
  }
  .fc-card {
    padding: 12px;
    gap: 10px;
  }
  .fc-tier-legend {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .fc-inv-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .fc-chat-compose {
    flex-wrap: wrap;
  }
  .fc-chat-compose .fc-input {
    flex-basis: 100%;
  }
  .fc-btn-refresh-text {
    display: none;
  }
}
`;
