/**
 * Adaptive inline titanium-gauge emblem SVG (zero external URLs, zero disk I/O).
 * Uses CSS variables from `styles.ts` so both host theme & manual Light/Dark override
 * adapt immediately (`U35`).
 */
export const EMBLEM_ADAPTIVE_SVG = `<svg class="fc-emblem" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 128 128" fill="none" role="img" aria-label="Family Quota Control Emblem">
  <rect x="10" y="10" width="108" height="108" rx="26" fill="var(--emblem-body)" stroke="var(--emblem-rim)" stroke-width="3" />
  <circle cx="26" cy="26" r="2.6" fill="var(--emblem-screw)" />
  <circle cx="102" cy="26" r="2.6" fill="var(--emblem-screw)" />
  <circle cx="26" cy="102" r="2.6" fill="var(--emblem-screw)" />
  <circle cx="102" cy="102" r="2.6" fill="var(--emblem-screw)" />
  <circle cx="64" cy="64" r="40" fill="var(--emblem-well)" stroke="var(--emblem-rim)" stroke-width="2" />
  <circle cx="64" cy="64" r="30" stroke="var(--emblem-groove)" stroke-width="7.5" />
  <circle cx="64" cy="64" r="30" stroke="var(--accent)" stroke-width="7.5" stroke-linecap="round" stroke-dasharray="98 18 46 27" transform="rotate(-128 64 64)" />
  <circle cx="64" cy="64" r="19.5" stroke="var(--emblem-groove)" stroke-width="5.8" />
  <circle cx="64" cy="64" r="19.5" stroke="var(--emblem-inner-arc)" stroke-width="5.8" stroke-linecap="round" stroke-dasharray="58 14 28 23" transform="rotate(42 64 64)" />
  <circle cx="64" cy="64" r="8.8" fill="var(--emblem-hub)" stroke="var(--emblem-rim)" stroke-width="2" />
  <circle cx="64" cy="64" r="3.6" fill="var(--accent)" />
</svg>`;
