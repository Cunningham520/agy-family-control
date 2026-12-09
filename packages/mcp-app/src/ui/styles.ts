/**
 * Self-contained Antigravity-native CSS inheriting MCP App host style variables
 * with zero external font/CDN requests and zero light/dark flash on initial load.
 */
export const APP_CSS = `
:root {
  color-scheme: light dark;
  --fc-bg-primary: var(--color-background-primary, #ffffff);
  --fc-bg-secondary: var(--color-background-secondary, #f5f7fa);
  --fc-bg-tertiary: var(--color-background-tertiary, #ebeef4);
  --fc-bg-info: var(--color-background-info, rgba(37, 99, 235, 0.1));
  --fc-bg-success: var(--color-background-success, rgba(16, 185, 129, 0.12));
  --fc-bg-warning: var(--color-background-warning, rgba(245, 158, 11, 0.14));
  --fc-bg-danger: var(--color-background-danger, rgba(239, 68, 68, 0.12));

  --fc-text-primary: var(--color-text-primary, #111827);
  --fc-text-secondary: var(--color-text-secondary, #4b5563);
  --fc-text-tertiary: var(--color-text-tertiary, #6b7280);
  --fc-text-info: var(--color-text-info, #1d4ed8);
  --fc-text-success: var(--color-text-success, #047857);
  --fc-text-warning: var(--color-text-warning, #b45309);
  --fc-text-danger: var(--color-text-danger, #b91c1c);

  --fc-border-primary: var(--color-border-primary, #dde2ec);
  --fc-border-secondary: var(--color-border-secondary, #e7ebf2);
  --fc-ring-primary: var(--color-ring-primary, #2563eb);

  --fc-accent: #2563eb;
  --fc-accent-hover: #1d4ed8;
  --fc-accent-fg: #ffffff;
  --fc-emerald: #10b981;
  --fc-amber: #f59e0b;
  --fc-coral: #ef4444;
  --fc-indigo: #6366f1;

  --fc-font-sans: var(--font-sans, "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif);
  --fc-font-mono: var(--font-mono, "Cascadia Code", "Consolas", ui-monospace, monospace);
  --fc-radius-sm: var(--border-radius-sm, 6px);
  --fc-radius-md: var(--border-radius-md, 10px);
  --fc-radius-lg: var(--border-radius-lg, 14px);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --fc-bg-primary: var(--color-background-primary, #11141a);
    --fc-bg-secondary: var(--color-background-secondary, #181c24);
    --fc-bg-tertiary: var(--color-background-tertiary, #212733);
    --fc-bg-info: var(--color-background-info, rgba(59, 130, 246, 0.16));
    --fc-bg-success: var(--color-background-success, rgba(16, 185, 129, 0.16));
    --fc-bg-warning: var(--color-background-warning, rgba(245, 158, 11, 0.18));
    --fc-bg-danger: var(--color-background-danger, rgba(239, 68, 68, 0.18));

    --fc-text-primary: var(--color-text-primary, #f3f4f6);
    --fc-text-secondary: var(--color-text-secondary, #9ca3af);
    --fc-text-tertiary: var(--color-text-tertiary, #6b7280);
    --fc-text-info: var(--color-text-info, #60a5fa);
    --fc-text-success: var(--color-text-success, #34d399);
    --fc-text-warning: var(--color-text-warning, #fbbf24);
    --fc-text-danger: var(--color-text-danger, #f87171);

    --fc-border-primary: var(--color-border-primary, #293040);
    --fc-border-secondary: var(--color-border-secondary, #202634);
    --fc-ring-primary: var(--color-ring-primary, #60a5fa);

    --fc-accent: #3b82f6;
    --fc-accent-hover: #2563eb;
  }
}

:root[data-theme="dark"] {
  --fc-bg-primary: var(--color-background-primary, #11141a);
  --fc-bg-secondary: var(--color-background-secondary, #181c24);
  --fc-bg-tertiary: var(--color-background-tertiary, #212733);
  --fc-bg-info: var(--color-background-info, rgba(59, 130, 246, 0.16));
  --fc-bg-success: var(--color-background-success, rgba(16, 185, 129, 0.16));
  --fc-bg-warning: var(--color-background-warning, rgba(245, 158, 11, 0.18));
  --fc-bg-danger: var(--color-background-danger, rgba(239, 68, 68, 0.18));

  --fc-text-primary: var(--color-text-primary, #f3f4f6);
  --fc-text-secondary: var(--color-text-secondary, #9ca3af);
  --fc-text-tertiary: var(--color-text-tertiary, #6b7280);
  --fc-text-info: var(--color-text-info, #60a5fa);
  --fc-text-success: var(--color-text-success, #34d399);
  --fc-text-warning: var(--color-text-warning, #fbbf24);
  --fc-text-danger: var(--color-text-danger, #f87171);

  --fc-border-primary: var(--color-border-primary, #293040);
  --fc-border-secondary: var(--color-border-secondary, #202634);
  --fc-ring-primary: var(--color-ring-primary, #60a5fa);

  --fc-accent: #3b82f6;
  --fc-accent-hover: #2563eb;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--fc-bg-primary);
  color: var(--fc-text-primary);
  font-family: var(--fc-font-sans);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

.fc-shell {
  width: 100%;
  max-width: 1140px;
  margin: 0 auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* Header & Surface Telemetry Bar */
.fc-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  background: var(--fc-bg-secondary);
  border: 1px solid var(--fc-border-primary);
  border-radius: var(--fc-radius-md);
}

.fc-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.fc-brand-icon {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: var(--fc-bg-info);
  color: var(--fc-text-info);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid var(--fc-border-primary);
}

.fc-brand-titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fc-title {
  font-weight: 600;
  font-size: 13.5px;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fc-subtitle {
  font-size: 11px;
  color: var(--fc-text-secondary);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.fc-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

/* Segmented Language Switch Pill (中文 | EN) */
.fc-lang-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 999px;
  background: var(--fc-bg-tertiary);
  border: 1px solid var(--fc-border-primary);
  gap: 2px;
}

.fc-lang-opt {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--fc-text-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  padding: 3px 8px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}

.fc-lang-opt:hover {
  color: var(--fc-text-primary);
}

.fc-lang-opt[aria-pressed="true"] {
  background: var(--fc-bg-primary);
  color: var(--fc-text-primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

/* Badges */
.fc-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
  border: 1px solid transparent;
  white-space: nowrap;
}

.fc-badge-success {
  background: var(--fc-bg-success);
  color: var(--fc-text-success);
  border-color: rgba(16, 185, 129, 0.25);
}

.fc-badge-info {
  background: var(--fc-bg-info);
  color: var(--fc-text-info);
  border-color: rgba(59, 130, 246, 0.25);
}

.fc-badge-warning {
  background: var(--fc-bg-warning);
  color: var(--fc-text-warning);
  border-color: rgba(245, 158, 11, 0.28);
}

.fc-badge-danger {
  background: var(--fc-bg-danger);
  color: var(--fc-text-danger);
  border-color: rgba(239, 68, 68, 0.28);
}

.fc-badge-neutral {
  background: var(--fc-bg-tertiary);
  color: var(--fc-text-secondary);
  border-color: var(--fc-border-primary);
}

.fc-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  display: inline-block;
}

/* Navigation Tabs */
.fc-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  background: var(--fc-bg-secondary);
  border: 1px solid var(--fc-border-primary);
  border-radius: var(--fc-radius-md);
}

.fc-tab-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--fc-text-secondary);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  padding: 7px 6px;
  border-radius: var(--fc-radius-sm);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fc-tab-btn:hover {
  color: var(--fc-text-primary);
  background: var(--fc-bg-tertiary);
}

.fc-tab-btn[aria-selected="true"] {
  background: var(--fc-bg-primary);
  color: var(--fc-text-primary);
  font-weight: 600;
  border-color: var(--fc-border-primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

/* Alert & Status Banners */
.fc-banner {
  padding: 10px 12px;
  border-radius: var(--fc-radius-md);
  border: 1px solid var(--fc-border-primary);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.fc-banner-warning {
  background: var(--fc-bg-warning);
  border-color: rgba(245, 158, 11, 0.35);
  color: var(--fc-text-warning);
}

.fc-banner-info {
  background: var(--fc-bg-info);
  border-color: rgba(59, 130, 246, 0.32);
  color: var(--fc-text-info);
}

.fc-banner-success {
  background: var(--fc-bg-success);
  border-color: rgba(16, 185, 129, 0.32);
  color: var(--fc-text-success);
}

.fc-banner-danger {
  background: var(--fc-bg-danger);
  border-color: rgba(239, 68, 68, 0.35);
  color: var(--fc-text-danger);
}

.fc-banner-title {
  font-weight: 600;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.fc-banner-body {
  font-size: 11.5px;
  color: var(--fc-text-primary);
  opacity: 0.92;
}

/* Responsive Grids across 3 Surfaces */
.fc-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 560px) {
  .fc-shell {
    padding: 9px;
    gap: 9px;
  }
  .fc-grid-2 {
    grid-template-columns: minmax(0, 1fr);
  }
  .fc-tab-label-long {
    display: none;
  }
}

@media (min-width: 561px) {
  .fc-tab-label-short {
    display: none;
  }
}

/* Cards */
.fc-card {
  background: var(--fc-bg-secondary);
  border: 1px solid var(--fc-border-primary);
  border-radius: var(--fc-radius-md);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fc-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.fc-card-title {
  font-weight: 600;
  font-size: 13px;
  margin: 0;
}

.fc-card-desc {
  font-size: 11.5px;
  color: var(--fc-text-secondary);
  margin: 2px 0 0 0;
}

/* Dual SVG Quota Ring Layout */
.fc-ring-layout {
  display: flex;
  align-items: center;
  gap: 14px;
}

.fc-ring-svg-wrap {
  position: relative;
  width: 96px;
  height: 96px;
  flex-shrink: 0;
}

.fc-ring-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  font-variant-numeric: tabular-nums;
}

.fc-ring-pct {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.1;
}

.fc-ring-sub {
  font-size: 10px;
  color: var(--fc-text-secondary);
  margin-top: 2px;
}

.fc-ring-metrics {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-variant-numeric: tabular-nums;
}

.fc-metric-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  background: var(--fc-bg-primary);
  border: 1px solid var(--fc-border-secondary);
  border-radius: var(--fc-radius-sm);
}

.fc-metric-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
}

.fc-metric-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
  color: var(--fc-text-secondary);
}

/* 6-Choose-N Guaranteed Floor & Elastic Burst Bar */
.fc-floor-bar-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  background: var(--fc-bg-primary);
  border: 1px solid var(--fc-border-secondary);
  border-radius: var(--fc-radius-sm);
  font-variant-numeric: tabular-nums;
}

.fc-bar-track {
  position: relative;
  height: 10px;
  border-radius: 999px;
  background: var(--fc-bg-tertiary);
  overflow: hidden;
}

.fc-bar-elastic-zone {
  position: absolute;
  top: 0;
  bottom: 0;
  background: rgba(99, 102, 241, 0.16);
  border-right: 1.5px dashed var(--fc-indigo);
}

.fc-bar-floor-marker {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--fc-text-primary);
  opacity: 0.65;
  z-index: 2;
}

.fc-bar-fill {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  border-radius: 999px;
  transition: width 220ms ease;
}

.fc-bar-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
  color: var(--fc-text-secondary);
}

/* Buttons & Inputs */
.fc-btn {
  appearance: none;
  border: 1px solid var(--fc-border-primary);
  background: var(--fc-bg-primary);
  color: var(--fc-text-primary);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 11px;
  border-radius: var(--fc-radius-sm);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: background 120ms ease, border-color 120ms ease, opacity 120ms ease;
}

.fc-btn:hover:not(:disabled) {
  background: var(--fc-bg-tertiary);
}

.fc-btn:focus-visible,
.fc-input:focus-visible,
.fc-select:focus-visible,
.fc-tab-btn:focus-visible {
  outline: 2px solid var(--fc-ring-primary);
  outline-offset: 1px;
}

.fc-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.fc-btn-primary {
  background: var(--fc-accent);
  border-color: var(--fc-accent);
  color: var(--fc-accent-fg);
}

.fc-btn-primary:hover:not(:disabled) {
  background: var(--fc-accent-hover);
  border-color: var(--fc-accent-hover);
}

.fc-btn-danger {
  background: var(--fc-bg-danger);
  border-color: rgba(239, 68, 68, 0.4);
  color: var(--fc-text-danger);
}

.fc-btn-danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.22);
}

.fc-btn-sm {
  padding: 4px 8px;
  font-size: 11px;
}

/* Toggle Switch Rows */
.fc-switch-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 10px;
  background: var(--fc-bg-primary);
  border: 1px solid var(--fc-border-secondary);
  border-radius: var(--fc-radius-sm);
}

.fc-switch-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.fc-switch-label {
  font-weight: 600;
  font-size: 12.5px;
}

.fc-switch-hint {
  font-size: 11px;
  color: var(--fc-text-secondary);
}

.fc-toggle {
  position: relative;
  width: 38px;
  height: 21px;
  border-radius: 999px;
  border: 1px solid var(--fc-border-primary);
  background: var(--fc-bg-tertiary);
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
  transition: background 140ms ease, border-color 140ms ease;
}

.fc-toggle[aria-checked="true"] {
  background: var(--fc-emerald);
  border-color: var(--fc-emerald);
}

.fc-toggle::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #ffffff;
  transition: transform 140ms ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}

.fc-toggle[aria-checked="true"]::after {
  transform: translateX(17px);
}

/* Forms */
.fc-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 520px) {
  .fc-form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.fc-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.fc-field-full {
  grid-column: 1 / -1;
}

.fc-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--fc-text-secondary);
}

.fc-input, .fc-select {
  width: 100%;
  padding: 6px 9px;
  border-radius: var(--fc-radius-sm);
  border: 1px solid var(--fc-border-primary);
  background: var(--fc-bg-primary);
  color: var(--fc-text-primary);
  font-family: inherit;
  font-size: 12px;
}

.fc-mono {
  font-family: var(--fc-font-mono);
}

/* Checklist & Code Inspector */
.fc-check-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

@media (max-width: 520px) {
  .fc-check-list {
    grid-template-columns: minmax(0, 1fr);
  }
}

.fc-check-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--fc-radius-sm);
  background: var(--fc-bg-primary);
  border: 1px solid var(--fc-border-secondary);
  font-size: 12px;
}

.fc-code-box {
  margin: 0;
  padding: 9px 10px;
  border-radius: var(--fc-radius-sm);
  background: var(--fc-bg-primary);
  border: 1px solid var(--fc-border-primary);
  font-family: var(--fc-font-mono);
  font-size: 11px;
  line-height: 1.45;
  overflow-x: auto;
  max-height: 220px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.fc-audit-item {
  border: 1px solid var(--fc-border-secondary);
  border-radius: var(--fc-radius-sm);
  background: var(--fc-bg-primary);
  padding: 7px 9px;
}

.fc-audit-summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.fc-steps-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--fc-text-primary);
}
`;
