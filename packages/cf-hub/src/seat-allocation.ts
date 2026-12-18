/**
 * Shared Pure Seat Allocation Solver (Q38 + Section 3).
 *
 * Guarantees exact integer ppm allocation summing to <= 1,000,000 ppm (and exact 1,000,000 ppm
 * for full-pool auto splits across 5–6 seats) using largest-remainder integer distribution.
 * Preserves explicit `fixed` shares and explicit `excluded` (0%) non-participating seats.
 *
 * Zero Node-only imports so Cloudflare Workers, Node self-hosting, and tests share identical math.
 */

import { DEFAULT_ALLOCATED_PPM, type SeatAllocationMode } from "./types.ts";

export const POOL_TOTAL_PPM = 1_000_000;

export interface SeatAllocationInput {
  accountBlindId: string;
  mode: SeatAllocationMode;
  requestedAllocatedPpm?: number;
  isActiveEligible: boolean;
}

export interface SeatAllocationResultItem {
  accountBlindId: string;
  mode: SeatAllocationMode;
  allocatedPpm: number;
  autoRemainderBonus: number;
}

export interface SeatAllocationSolution {
  bucketId: string;
  items: SeatAllocationResultItem[];
  byAccount: Map<string, SeatAllocationResultItem>;
  totalAllocatedPpm: number;
  fixedSumPpm: number;
  autoCount: number;
  fixedExceedsPool: boolean;
  noAutoHeadroom: boolean;
}

function clampPpm(val: number | undefined): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(POOL_TOTAL_PPM, Math.round(val)));
}

export function inferSeatAllocationMode(
  allocatedPpm: number,
  explicitMode?: SeatAllocationMode | null,
): SeatAllocationMode {
  if (
    explicitMode === "auto" ||
    explicitMode === "fixed" ||
    explicitMode === "excluded"
  ) {
    return explicitMode;
  }
  return allocatedPpm <= 0 ? "excluded" : "auto";
}

/**
 * Pure largest-remainder integer ppm seat solver for a single quota bucket.
 *
 * Rules:
 *  - Inactive / revoked / expired / restricted seats (`!isActiveEligible`) always receive `0 ppm` (`excluded`).
 *  - Explicit `excluded` seats always receive `0 ppm` and never steal or consume pool share.
 *  - Explicit `fixed` seats keep their requested `pinnedPpm` intact (NEVER silently reduced).
 *  - Remaining `max(0, poolTotalPpm - fixedSum)` is distributed across `auto` seats using
 *    largest-remainder integer ppm so 6 equal seats yield `[166667, 166667, 166667, 166667, 166666, 166666]`
 *    summing to exactly `1,000,000 ppm`.
 */
export function resolveSeatAllocationsPpm(params: {
  bucketId: string;
  seats: readonly SeatAllocationInput[];
  poolTotalPpm?: number;
}): SeatAllocationSolution {
  const poolTotal = clampPpm(params.poolTotalPpm ?? POOL_TOTAL_PPM);
  const deduped = new Map<string, SeatAllocationInput>();
  for (const seat of params.seats) {
    deduped.set(seat.accountBlindId, seat);
  }
  const orderedSeats = Array.from(deduped.values());

  let fixedSumPpm = 0;
  const autoIds: string[] = [];
  const prelim = new Map<string, { mode: SeatAllocationMode; ppm: number }>();

  for (const seat of orderedSeats) {
    if (!seat.isActiveEligible || seat.mode === "excluded") {
      prelim.set(seat.accountBlindId, { mode: "excluded", ppm: 0 });
      continue;
    }
    if (seat.mode === "fixed") {
      const pinned = clampPpm(seat.requestedAllocatedPpm);
      fixedSumPpm += pinned;
      prelim.set(seat.accountBlindId, { mode: "fixed", ppm: pinned });
      continue;
    }
    autoIds.push(seat.accountBlindId);
    prelim.set(seat.accountBlindId, { mode: "auto", ppm: 0 });
  }

  const fixedExceedsPool = fixedSumPpm > poolTotal;
  const remainingPpm = Math.max(0, poolTotal - fixedSumPpm);
  const autoCount = autoIds.length;
  const noAutoHeadroom = autoCount > 0 && remainingPpm === 0;

  const autoBonusByAccount = new Map<string, number>();
  if (autoCount > 0 && remainingPpm > 0) {
    const baseShare = Math.floor(remainingPpm / autoCount);
    const remainder = remainingPpm - baseShare * autoCount;
    // Deterministic order so repeated invocations across invite/preview/save/DO produce identical ppm
    const sortedAutoIds = [...autoIds].sort((a, b) => a.localeCompare(b));
    for (let i = 0; i < sortedAutoIds.length; i++) {
      const id = sortedAutoIds[i]!;
      const bonus = i < remainder ? 1 : 0;
      autoBonusByAccount.set(id, bonus);
      prelim.set(id, { mode: "auto", ppm: baseShare + bonus });
    }
  }

  const items: SeatAllocationResultItem[] = [];
  const byAccount = new Map<string, SeatAllocationResultItem>();
  let totalAllocatedPpm = 0;
  for (const seat of orderedSeats) {
    const p = prelim.get(seat.accountBlindId) ?? { mode: "excluded" as const, ppm: 0 };
    const item: SeatAllocationResultItem = {
      accountBlindId: seat.accountBlindId,
      mode: p.mode,
      allocatedPpm: p.ppm,
      autoRemainderBonus: autoBonusByAccount.get(seat.accountBlindId) ?? 0,
    };
    items.push(item);
    byAccount.set(seat.accountBlindId, item);
    totalAllocatedPpm += item.allocatedPpm;
  }

  return {
    bucketId: params.bucketId,
    items,
    byAccount,
    totalAllocatedPpm,
    fixedSumPpm,
    autoCount,
    fixedExceedsPool,
    noAutoHeadroom,
  };
}

/**
 * Resolves the safe fallback `allocatedPpm` for an unconfigured active authorized member
 * in a family bucket without exceeding `1,000,000 ppm`:
 * - Preserves legacy `DEFAULT_ALLOCATED_PPM` (`250,000` / 25%) when all active eligible seats
 *   fit within `1,000,000 ppm` (e.g. 1–4 seat families).
 * - Automatically switches to exact largest-remainder integer ppm (`resolveSeatAllocationsPpm`)
 *   for 5–6+ seat families or whenever `configuredSum + unconfiguredCount * 250_000 > 1_000_000`,
 *   eliminating the Q38 5-seat=125% / 6-seat=150% over-allocation bug!
 */
export function resolveDefaultUnconfiguredAllocatedPpm(params: {
  bucketId: string;
  accountBlindId: string;
  activeAuthorizedBlindIds: readonly string[];
  configuredPolicies?: ReadonlyMap<
    string,
    { allocatedPpm: number; allocationMode?: SeatAllocationMode }
  >;
}): number {
  const uniqueIds = Array.from(new Set(params.activeAuthorizedBlindIds)).sort(
    (a, b) => a.localeCompare(b),
  );
  if (!uniqueIds.includes(params.accountBlindId)) {
    return 0;
  }
  const configured = params.configuredPolicies;
  let configuredSum = 0;
  let unconfiguredCount = 0;
  const seats: SeatAllocationInput[] = [];

  for (const id of uniqueIds) {
    const existing = configured?.get(id);
    if (existing) {
      const mode = inferSeatAllocationMode(
        existing.allocatedPpm,
        existing.allocationMode,
      );
      if (mode === "excluded" || existing.allocatedPpm <= 0) {
        seats.push({
          accountBlindId: id,
          mode: "excluded",
          requestedAllocatedPpm: 0,
          isActiveEligible: true,
        });
      } else if (mode === "fixed") {
        configuredSum += clampPpm(existing.allocatedPpm);
        seats.push({
          accountBlindId: id,
          mode: "fixed",
          requestedAllocatedPpm: existing.allocatedPpm,
          isActiveEligible: true,
        });
      } else {
        configuredSum += clampPpm(existing.allocatedPpm);
        seats.push({
          accountBlindId: id,
          mode: "auto",
          requestedAllocatedPpm: existing.allocatedPpm,
          isActiveEligible: true,
        });
      }
    } else {
      unconfiguredCount += 1;
      seats.push({
        accountBlindId: id,
        mode: "auto",
        isActiveEligible: true,
      });
    }
  }

  // If 25% default for each unconfigured seat fits cleanly within 1,000,000 ppm (1–4 seat default),
  // preserve exact configured / 25% baseline; otherwise split remaining budget cleanly across auto seats.
  if (
    unconfiguredCount > 0 &&
    configuredSum + unconfiguredCount * DEFAULT_ALLOCATED_PPM <= POOL_TOTAL_PPM
  ) {
    const ownExisting = configured?.get(params.accountBlindId);
    return ownExisting ? clampPpm(ownExisting.allocatedPpm) : DEFAULT_ALLOCATED_PPM;
  }

  const solved = resolveSeatAllocationsPpm({
    bucketId: params.bucketId,
    seats,
  });
  return solved.byAccount.get(params.accountBlindId)?.allocatedPpm ?? 0;
}
