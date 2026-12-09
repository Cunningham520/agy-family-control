export type UiLocale = "zh-CN" | "en";

export const DEFAULT_UI_LOCALE: UiLocale = "zh-CN";
export const UI_LOCALE_STORAGE_KEY = "agy_fc_ui_locale";

/**
 * Matches any `en*` locale tag (e.g. `en`, `en-US`, `en-GB`, `en-AU`, `en_CA`) -> `"en"`,
 * defaulting to Simplified Chinese (`"zh-CN"`). (`U37`)
 */
export function normalizeUiLocale(raw: unknown): UiLocale {
  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === "en" || trimmed.startsWith("en-") || trimmed.startsWith("en_")) {
      return "en";
    }
  }
  return "zh-CN";
}

export function formatBucketLabel(
  bucketId: string,
  locale: UiLocale,
  compact = false,
): string {
  const norm = bucketId.trim().toLowerCase();
  const isZh = locale === "zh-CN";

  if (norm === "gemini-5h") {
    if (compact) return isZh ? "Gemini 5小时" : "Gemini 5h";
    return isZh ? "Gemini 模型 · 5小时限额" : "Gemini · 5-Hour Limit";
  }
  if (norm === "gemini-weekly" || norm === "gemini-7d") {
    if (compact) return isZh ? "Gemini 周限额" : "Gemini Weekly";
    return isZh
      ? "Gemini 模型 · 周限额（7天滚动）"
      : "Gemini · Weekly Limit (7d Rolling)";
  }
  if (norm === "3p-5h") {
    if (compact) return isZh ? "Claude/GPT 5小时" : "Claude/GPT 5h";
    return isZh
      ? "Claude / GPT 第三方模型 · 5小时限额"
      : "Claude / GPT · 5-Hour Limit";
  }
  if (norm === "3p-weekly" || norm === "3p-7d") {
    if (compact) return isZh ? "Claude/GPT 周限额" : "Claude/GPT Weekly";
    return isZh
      ? "Claude / GPT 第三方模型 · 周限额（7天滚动）"
      : "Claude / GPT · Weekly Limit (7d Rolling)";
  }
  // Unified Argon bucket display matching `UNIFIED_ARGON_BUCKET_LABELS` in `@agy-family-control/core` (`U14`)
  if (norm === "argon-5h") {
    if (compact) return isZh ? "实验模型 5小时" : "Experimental 5h";
    return isZh
      ? "前沿实验模型 · 5小时限额"
      : "Frontier Experimental · 5-Hour Limit";
  }
  if (norm === "argon-weekly" || norm === "argon-7d") {
    if (compact) return isZh ? "实验模型 周限额" : "Experimental Weekly";
    return isZh
      ? "前沿实验模型 · 周限额（7天滚动）"
      : "Frontier Experimental · Weekly Limit (7d Rolling)";
  }
  if (norm === "o4-5h" || norm === "3p-o4-5h") {
    if (compact) return isZh ? "O4 模型 5小时" : "O4 5h";
    return isZh ? "O4 模型 · 5小时限额" : "O4 · 5-Hour Limit";
  }
  if (norm === "o4-weekly" || norm === "o4-7d" || norm === "3p-o4-weekly") {
    if (compact) return isZh ? "O4 模型 周限额" : "O4 Weekly";
    return isZh ? "O4 模型 · 周限额（7天滚动）" : "O4 · Weekly Limit (7d Rolling)";
  }

  const isWeekly = norm.endsWith("-weekly") || norm.endsWith("-7d");
  const isFiveHour = norm.endsWith("-5h");
  const baseRaw = norm
    .replace(/^3p[-_]?/, "")
    .replace(/-(5h|weekly|7d)$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  const baseLabel = baseRaw
    ? baseRaw.replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
    : isZh
      ? "第三方模型"
      : "Partner Models";

  if (isFiveHour) {
    if (compact) return isZh ? `${baseLabel} 5小时` : `${baseLabel} 5h`;
    return isZh
      ? `${baseLabel} · 5小时限额`
      : `${baseLabel} · 5-Hour Limit`;
  }
  if (isWeekly) {
    if (compact) return isZh ? `${baseLabel} 周限额` : `${baseLabel} Weekly`;
    return isZh
      ? `${baseLabel} · 周限额（7天滚动）`
      : `${baseLabel} · Weekly Limit (7d Rolling)`;
  }
  return baseLabel;
}

const EN_MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatExactResetLocalized(
  resetAtMs: number | null,
  nowMs: number,
  locale: UiLocale,
): string {
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    return "";
  }
  const target = new Date(resetAtMs);
  const now = new Date(nowMs);
  if (Number.isNaN(target.getTime()) || Number.isNaN(now.getTime())) {
    return "";
  }

  const hh = String(target.getHours()).padStart(2, "0");
  const mm = String(target.getMinutes()).padStart(2, "0");
  const clock = `${hh}:${mm}`;

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
  ).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / 86_400_000);

  if (locale === "zh-CN") {
    if (dayDiff === 0) return `今日 ${clock}`;
    if (dayDiff === 1) return `次日 ${clock}`;
    return `${target.getMonth() + 1}月${target.getDate()}日 ${clock}`;
  }

  if (dayDiff === 0) return `Today ${clock}`;
  if (dayDiff === 1) return `Tomorrow ${clock}`;
  const mon = EN_MONTH_SHORT[target.getMonth()] ?? "Jan";
  return `${mon} ${target.getDate()} ${clock}`;
}

export function formatCountdownShortLocalized(
  resetAtMs: number | null,
  nowMs: number,
  locale: UiLocale,
): string {
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    return locale === "zh-CN" ? "满额未使用" : "Untouched (full)";
  }
  const diffMs = resetAtMs - nowMs;
  if (diffMs <= 0) {
    return locale === "zh-CN" ? "已到重置点" : "Reset due";
  }
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (locale === "zh-CN") {
    if (days > 0) return `${days}天 ${hours}小时后`;
    if (hours > 0) return `${hours}小时 ${String(mins).padStart(2, "0")}分后`;
    return `${mins}分 ${String(secs).padStart(2, "0")}秒后`;
  }

  if (days > 0) return `in ${days}d ${hours}h`;
  if (hours > 0) return `in ${hours}h ${String(mins).padStart(2, "0")}m`;
  return `in ${mins}m ${String(secs).padStart(2, "0")}s`;
}

export interface AlertTierMeta {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  code: "L1" | "L2" | "L3" | "L4" | "L5" | "L6";
  color: string;
  label: string;
  creditHardLockActive: boolean;
}

/**
 * Unified 6-tier quota alert scale matching `QUOTA_ALERT_TIERS` / `QUOTA_TIER_THRESHOLDS`
 * in `@agy-family-control/core` (`U14`):
 * `usedPct`: `<50` L1 充裕/Plenty, `50–69` L2 正常/Normal, `70–84` L3 注意/Notice,
 * `85–94` L4 预警/Warning, `95–99` L5 危急/Critical, `>=100` L6 已锁定/Locked.
 */
export function getAlertTierMeta(
  remainingPct: number,
  locale: UiLocale,
  hardLocked = false,
): AlertTierMeta {
  const clampedRem = Math.min(100, Math.max(0, remainingPct));
  const usedPct = 100 - clampedRem;
  const creditHardLockActive = hardLocked || clampedRem <= 1;
  const isZh = locale === "zh-CN";
  if (hardLocked || usedPct >= 100) {
    return {
      level: 6,
      code: "L6",
      color: "#BE123C",
      label: isZh ? "L6 已锁定" : "L6 Locked",
      creditHardLockActive: true,
    };
  }
  if (usedPct >= 95) {
    return {
      level: 5,
      code: "L5",
      color: "#EF4444",
      label: isZh ? "L5 危急" : "L5 Critical",
      creditHardLockActive,
    };
  }
  if (usedPct >= 85) {
    return {
      level: 4,
      code: "L4",
      color: "#F97316",
      label: isZh ? "L4 预警" : "L4 Warning",
      creditHardLockActive,
    };
  }
  if (usedPct >= 70) {
    return {
      level: 3,
      code: "L3",
      color: "#EAB308",
      label: isZh ? "L3 注意" : "L3 Notice",
      creditHardLockActive,
    };
  }
  if (usedPct >= 50) {
    return {
      level: 2,
      code: "L2",
      color: "#0EA5E9",
      label: isZh ? "L2 正常" : "L2 Normal",
      creditHardLockActive,
    };
  }
  return {
    level: 1,
    code: "L1",
    color: "#10B981",
    label: isZh ? "L1 充裕" : "L1 Plenty",
    creditHardLockActive,
  };
}

const ZH_CN_MESSAGES = {
  // Header & Chrome
  app_title: "家庭配额与护栏控制",
  updated_prefix: "更新于",
  btn_refresh: "刷新",
  btn_refreshing: "刷新中",
  btn_refresh_title: "立即刷新本地配额采样与家庭租约状态",
  btn_retry_connect: "重新连接",
  btn_dismiss: "关闭",
  btn_copy: "复制",
  btn_open: "打开",
  lang_switch_aria: "切换界面语言 (中文 / English)",
  lang_zh_title: "切换为简体中文（默认）",
  lang_en_title: "Switch interface to English",
  acct_badge_personal: "个人独享",
  acct_badge_family: "家庭共享池",
  btn_privacy_blur_on: "隐私遮罩已开",
  btn_privacy_blur_off: "隐私遮罩",
  btn_privacy_blur_title: "一键模糊邮箱、备注、域名、投票说明与群聊内容（适合录屏或共享桌面）",
  theme_auto: "跟随宿主",
  theme_dark: "深色",
  theme_light: "浅色",
  theme_toggle_title: "切换明暗主题（自动 / 深色 / 浅色）",
  disconnected_banner_title: "未连接到 Antigravity MCP 服务",
  disconnected_banner_body: "当前面板与本地 MCP 后端断开，显示的配额可能已过期，请点击重新连接。",
  reporting_paused_banner_title: "用量上报已暂停（本地保活模式）",
  reporting_paused_banner_body: "本机当前仅维持心跳与配额只读，已暂停向家庭中心上报用量事件；可随时在「警醒与投票」恢复。",
  ws_live_badge: "WS 实时",
  sync_error_title: "云同步异常提示",

  // Mode Badges
  mode_local_only: "纯本地离线",
  mode_family_e2ee: "家庭加密协同",
  mode_personal_bypass: "私人号静默直通",
  mode_restricted: "受限零配额",
  mode_signed_out: "未登录待机",

  // Navigation Tabs (Long & Short for compact aux_pane)
  tab_quota_long: "实时配额",
  tab_quota_short: "配额",
  tab_guardrails_long: "警醒与投票",
  tab_guardrails_short: "投票",
  tab_chat_long: "家庭群聊",
  tab_chat_short: "群聊",
  tab_switch_long: "账号与切号",
  tab_switch_short: "账号",
  tab_privacy_long: "同步与体检",
  tab_privacy_short: "体检",

  // Tab 1: Live Quota, Burn Rate, Prompt Credits, Swarm Tree & Slot Queue
  lease_alert_title: "防撞车协同租约生效中",
  lease_alert_badge: "180s 租约预警",
  lease_kind_swarm: "/swarm 群智并发",
  lease_kind_goal: "/goal 长循环",
  lease_kind_interactive: "常规交互",
  lease_expires_in: "剩余",
  lease_burn_per_min: "/分钟",
  lease_alert_hint:
    "其他家庭设备正在同一共享池运行重型任务（已匿名隐藏账号）。建议错峰启动并发 /swarm，避免 429 限流。",
  btn_remind_lease: "到期提醒",
  btn_remind_armed: "已设提醒",
  btn_request_grace: "礼貌接力",

  spike_alert_title: "10 分钟突发消耗预警",
  spike_alert_body: "{bucket} 在近 10 分钟内快速消耗 {pct}%，建议先收敛子代理并发或检查循环任务。",
  gemini_fallback_title: "Gemini 充裕池切流建议",
  btn_copy_status_card: "复制零隐私状态卡",
  status_card_copied: "已复制零隐私家庭配额状态卡，可直接粘贴至微信/QQ/Telegram。",

  pool_gemini_title: "Gemini 模型",
  pool_gemini_desc: "Gemini 4 Neon、Gemini Pro、Flash 等 Google 模型",
  pool_claude_title: "Claude / GPT 第三方模型",
  pool_claude_desc: "Claude Opus / Sonnet、GPT 等第三方模型",
  pool_extra_title: "其他动态模型限额",
  binding_bucket_badge: "当前主瓶颈",
  unsampled_pct_label: "--% 待采样",
  unsampled_hint: "等待本机 Language Server 返回首次采样",
  burn_rate_prefix: "EWMA 燃速",
  burn_eta_prefix: "预计耗尽",
  burn_eta_mins: "{m} 分钟",
  burn_eta_hours: "{h} 小时",
  burn_idle_label: "当前低速平稳",
  btn_remind_reset: "重置提醒",
  reminder_armed_toast: "已在本面板预约提醒：{label}。",
  reminder_fired_toast: "配额提醒已到点：{label}。",

  credits_card_title: "付费 AI 积分余额 (Prompt Credits)",
  credits_card_desc: "独立展示 Antigravity 付费 Prompt Credits，与免费共享配额池隔离（不包含 Flow Credits）。",
  credits_available_label: "可用 Prompt Credits",
  credits_monthly_label: "月度基准额度",
  credits_tier_label: "订阅档位",
  credits_flow_excluded_note: "Flow Credits 已按隐私与边界规则永久排除。",
  credits_drop_alert_title: "检测到付费积分异常扣减 — 已触发防超额保护",
  credits_drop_alert_body: "本机检测到 Prompt Credits 在单次采样间异常下降，Zero-Credit-Burn 护栏已自动加固。",
  credits_not_available: "未检测到付费 Prompt Credits（当前仅使用免费共享池）。",

  pace_prefix: "7天领航",
  pace_ahead: "余量充裕",
  pace_on_track: "匀速正常",
  pace_overburn: "消耗过快",
  pace_tip_ahead: "当前消耗低于 7 天线性进度，余量充裕。",
  pace_tip_on_track: "消耗速度与 7 天周期同步，保持当前节奏即可。",
  pace_tip_overburn: "消耗快于 7 天线性进度，建议挂载省流上下文胶囊或错峰复用充裕模型池。",

  window_5h_label: "5小时限额",
  window_7d_label: "周限额（7天滚动）",
  window_generic_label: "限额窗口",
  pct_left_suffix: "剩余",
  rem_used_label: "剩余 {rem}% / 已用 {used}%",
  resets_in_label: "距重置",
  exact_reset_label: "精确重置",
  likely_reset_label: "窗口已到点",
  daily_allowance_label: "日均可用",
  per_day_suffix: "/天",
  countdown_untouched: "未使用 (满额)",
  countdown_elapsed: "已到重置点 / 待 RPC 确认",
  no_flow_note: "仅统计 Antigravity 官方限额与 Prompt Credits，6 档颜色实时警醒，绝不改动所选模型。",

  floor_bar_title: "6 选 N 成员子预算",
  floor_frozen_badge: "弹性已冻结 (<20%)",
  floor_ceiling_prefix: "当前上限",
  floor_my_used_prefix: "我的已用",
  floor_of_cap_suffix: "占个人上限",
  floor_guaranteed_prefix: "保底",
  floor_burst_prefix: "弹性上限",
  floor_grant_suffix: "临时加额",

  swarm_ctx_card_title: "本机会话、缓存节省与 429 归因",
  swarm_ctx_local_badge: "仅本地 · 绝不上传",
  swarm_ctx_tokens_label: "活跃上下文窗口",
  swarm_ctx_cache_label: "前缀缓存命中率",
  swarm_ctx_leases_label: "家庭活跃租约",
  swarm_ctx_savings_label: "本机缓存节省 (参考)",
  swarm_ctx_safety_label: "429 / 安全分类器归因",
  swarm_ctx_safety_clear: "0 次异常",
  swarm_ctx_safety_detail: "429: {c429} · 安全分类: {csafe}",
  swarm_ctx_idle_val: "0 活跃",
  swarm_ctx_not_sampled: "待采样",

  autopilot_card_title: "7 天匀速领航、省流胶囊与原生快捷指令",
  autopilot_card_desc:
    "共享池趋紧时，可挂载含实时只读资源链接的省流胶囊，或在支持对话的视图中一键执行 /compact 与后台周报。",
  surface_chat_active: "当前对话可挂载",
  surface_global_inactive: "全局侧边栏舱",
  pace_used_vs_elapsed: "已用 {used}% / 周进度 {elapsed}% ({delta}%)",
  pace_proj_days: "预计可用 {days} 天",
  pace_steady_label: "节奏平稳",

  btn_inject_pill: "注入省流上下文胶囊",
  btn_update_pill: "更新省流上下文胶囊",
  btn_clear_pill: "清除胶囊",
  btn_send_compact: "一键 /compact 压缩上下文",
  btn_send_weekly_report: "后台生成家庭配额周报",
  toast_compact_sent: "已向当前对话发送 /compact 压缩指令。",
  toast_weekly_report_sent: "已在后台新会话中发起家庭配额周报生成任务。",
  pill_ui_label: "家庭配额：省流护航模式",
  pill_tooltip_enabled: "向当前对话的下一条用户消息挂载省流引导胶囊与实时只读资源链接",
  pill_tooltip_disabled_global:
    "全局侧边栏视图未绑定具体对话；请在对话内联卡片或右侧辅助栏中打开以注入",
  pill_helper_enabled: "将以标签胶囊附加至下一条消息（含实时资源链接），不污染历史轨迹。",
  pill_helper_disabled: "全局舱未绑定活跃对话，已安全禁用。",

  // Global View: Swarm Tree Cost SVG & Slot Queue
  swarm_tree_card_title: "Swarm 任务树成本拆解 (纯本地 SVG)",
  swarm_tree_card_desc: "按根会话聚合子代理步骤、思考开销与上下文压缩令牌，所有路径与正文均零上传。",
  swarm_tree_empty: "本机暂无 Swarm 任务树成本采样，运行多代理任务后将自动汇总。",
  swarm_tree_steps: "{n} 步",
  swarm_tree_thinking: "思考 {k}k",
  swarm_tree_compaction: "压缩 {k}k",
  btn_reload_swarm_trees: "刷新成本树",

  slot_queue_card_title: "重任务排麦 / 错峰预约队列",
  slot_queue_card_desc: "启动大型 /swarm 或 /goal 前可提前登记时段，减少家庭共享池撞车与 429 限流。",
  slot_queue_empty: "当前无排麦预约，可直接评估余量后错峰启动。",
  slot_queue_bucket_label: "预约池",
  slot_queue_duration_label: "预约时长",
  slot_queue_dur_15: "15 分钟",
  slot_queue_dur_30: "30 分钟",
  slot_queue_dur_60: "60 分钟",
  btn_slot_reserve: "登记排麦",
  btn_slot_release: "释放预约",
  btn_slot_reload: "刷新队列",
  slot_queue_own_badge: "我的预约",
  toast_slot_reserved: "已登记重任务排麦预约。",
  toast_slot_released: "已释放我的排麦预约。",
  toast_grace_sent: "已向重任务持有方发送礼貌接力宽限提醒。",

  // 6-Tier Legend (Unified `QUOTA_TIER_SPEC` U14)
  tier_legend_title: "6 档多色警醒刻度 (全端统一标准)",
  tier_l1_name: "L1 充裕",
  tier_l1_range: "已用 <50%",
  tier_l2_name: "L2 正常",
  tier_l2_range: "已用 50–69%",
  tier_l3_name: "L3 注意",
  tier_l3_range: "已用 70–84%",
  tier_l4_name: "L4 预警",
  tier_l4_range: "已用 85–94%",
  tier_l5_name: "L5 危急",
  tier_l5_range: "已用 95–99%",
  tier_l6_name: "L6 已锁定",
  tier_l6_range: "已用 100%",

  // Tab 2: Guardrails, Thresholds, Quiet Hours, Covenant & Majority Voting
  guard_card_title: "警醒护栏、阈值、静默时段与浮层设置",
  guard_card_desc:
    "仅记录 Antigravity 额度并按 6 档颜色实时警醒，绝不替您切换模型。所有输入框与账号明细均严格保存在本机。",
  guard_credits_locked: "0-Token 硬锁已开启",
  guard_credits_unlocked: "防超额硬锁已关闭",
  guard_sw_zero_credit_title: "Antigravity 免费池 ≤1% 防超额硬锁 (Zero-Credit-Burn)",
  guard_sw_zero_credit_hint:
    "免费配额池剩余 ≤ 1% 或付费积分异常扣减时触发 0-Token 安全锁止，防止计划外超额计费。",
  guard_sw_preflight_title: "/goal 与 /swarm 低配额启动提醒",
  guard_sw_preflight_hint:
    "目标 5 小时限额剩余低于 {pct}% 时弹出使用提醒，由您自主决定是否继续。",
  guard_sw_reporting_pause_title: "一键暂停对外用量上报（保留本机心跳与只读）",
  guard_sw_reporting_pause_hint:
    "开启后不向家庭中心上报用量明细事件，同时在顶部明确显示「已暂停上报」状态。",
  guard_sw_hud_title: "在 Antigravity 输入框显示可选被动 CDP 彩色限额（默认开启）",
  guard_sw_hud_hint:
    "可选增强层：通过本机只读被动 CDP 在输入框底栏内联展示 6 档彩色读数，无边框融入宿主。",
  guard_sw_coexist_title: "与 agy-powertools 共存时隐藏重复上下文/速率（推荐）",
  guard_sw_coexist_hint:
    "检测到 agy-powertools 时，自动收敛重复的上下文占比与速率胶囊，仅保留家庭配额读数。",
  guard_sw_local_stats_title: "输入框显示本地上下文与速度统计（默认开启）",
  guard_sw_local_stats_hint:
    "在本地展示上下文占比环、分类构成与实时速度 tok/s，100% 离线隔离，绝不上传。",
  guard_sw_sidebar_switcher_title: "在左下角显示悬浮账号切换浮层（默认开启）",
  guard_sw_sidebar_switcher_hint:
    "在侧栏底部提供本地已保存账号余量概览与合规切号预检入口，不读取任何 OAuth 凭证。",
  guard_sw_vote_popup_title: "单窗口提额审批本地弹窗提醒（默认开启）",
  guard_sw_vote_popup_hint:
    "有权限的家庭成员发起临时提额申请时，在本机弹出轻提示供快速同意或拒绝。",

  guard_thresholds_title: "可调预警阈值与家庭静默时段",
  guard_preflight_pct_label: "低配额预警阈值 (%)",
  guard_quiet_enabled_label: "启用夜间静默时段限流",
  guard_quiet_start_label: "开始小时 (0–23)",
  guard_quiet_end_label: "结束小时 (0–23)",
  guard_quiet_cap_label: "静默期最大消耗上限 (%)",
  btn_save_thresholds: "保存阈值与静默设置",

  recon_alert_title: "检测到 Antigravity 账实差额",
  recon_alert_body:
    "{bucket}：官方已用 {official}%，插件汇总已用 {reported}%（未归因差额 {gap}%）。建议在家庭网页看板核查未装插件席位。",

  votes_card_title: "待处理家庭民主过半投票",
  votes_card_desc:
    "仅限有 Antigravity 权限的成员参与，严格一人一票，过半同意即开放本窗口加额。",
  votes_empty: "当前窗口暂无待投票的临时提额申请。",
  vote_status_pending: "待表决",
  vote_status_approved: "已通过",
  vote_status_rejected: "已拒绝",
  vote_status_withdrawn: "已撤回",
  vote_requester_label: "申请人",
  vote_pool_rem_label: "目标池当前剩余",
  vote_quorum_label: "表决规则",
  vote_quorum_all: "全员过半",
  vote_quorum_active_24h: "24h 活跃成员过半",
  vote_quorum_online: "当前在线成员过半",
  vote_progress_label: "赞成 {approve}/{req} · 反对 {reject}（共 {total} 位有票成员）",
  vote_already_voted_approve: "你已投赞成票",
  vote_already_voted_reject: "你已投反对票",
  vote_expires_prefix: "窗口到期",
  btn_reload_votes: "刷新投票",
  btn_vote_approve: "同意开放",
  btn_vote_reject: "拒绝",
  btn_vote_withdraw: "撤回申请",
  toast_grant_withdrawn: "已撤回该临时提额申请。",
  btn_open_web_handoff: "生成 5 分钟免 PIN 认领直达链接",
  handoff_hint: "一次性免 PIN 认领链接将于 5 分钟后失效，可直接打开或复制至浏览器。",
  handoff_link_title: "免 PIN 认领直达链接",

  grant_card_title: "发起本窗口临时提额申请",
  grant_card_desc:
    "用途说明在出境前经本地 AES-256-GCM 端到端加密，提交后推送至家庭网页与成员本地弹窗。",
  grant_bucket_label: "目标模型与限额窗口",
  grant_ppm_label: "申请临时追加幅度",
  grant_opt_10: "+10% 窗口加额",
  grant_opt_20: "+20% 窗口加额",
  grant_opt_35: "+35% 冲刺加额",
  grant_opt_50: "+50% 发版应急加额",
  grant_reason_label: "加密用途说明（可选）",
  grant_reason_placeholder: "例如：今晚 18:00 前完成版本集成回归测试",
  btn_submit_grant: "提交临时提额表决",

  // Family Covenant & 12-Month Cooldown / Renewal Ledger
  covenant_card_title: "家庭共建公约与 12 个月锁定期/续费备忘",
  covenant_card_desc: "默认软治理、先私聊后群聊、绝不公开点名；下方日期与分摊仅保存在本机。",
  covenant_join_date_label: "加入家庭组日期",
  covenant_paid_through_label: "分摊已付至日期",
  covenant_cost_share_label: "月度分摊参考",
  btn_save_lifecycle: "保存本机备忘",
  covenant_cooldown_active: "Google 12 个月冷却锁定期剩余 {days} 天（预计 {date} 解锁）",
  covenant_cooldown_clear: "已满 12 个月，当前无 Google Play 换组冷却锁定。",
  covenant_renewal_due: "续费分摊提醒：距离 {date} 到期还有 {days} 天。",
  covenant_renewal_overdue: "续费分摊已于 {date} 到期（超期 {days} 天），请及时与管理员核对。",
  covenant_renewal_ok: "续费状态正常，已付至 {date}（剩余 {days} 天）。",
  covenant_empty_dates: "可填写加入日期与已付至日期，自动计算 Google 12 个月冷却期与 T-7/T-3/T-1 续费提醒。",

  // Tab 3: Family Group Chat & Soft-Diplomacy
  chat_card_title: "家庭端到端加密群聊",
  chat_card_desc:
    "AES-256-GCM 独立房间密钥，最多 6 位家庭成员同步交流配额与提额说明，与网页端实时互通。",
  chat_new_room_placeholder: "新群聊名称（如：发版协同群）",
  btn_create_room: "新建群聊",
  btn_reload_chat: "刷新消息",
  chat_msg_placeholder: "输入端到端加密消息…",
  btn_send_chat: "发送",
  btn_send_quota_card: "发配额卡",
  chat_empty_rooms: "暂无群聊。绑定家庭协同中心后，可点击上方新建（最多 6 人）。",
  chat_empty_msgs: "当前群聊暂无消息。",
  chat_member_count: "{n} 人",
  chat_quota_card_prefix: "配额快照",
  chat_quota_card_empty: "Antigravity 配额快照已同步",
  chat_diplomacy_title: "温和沟通快捷话术（先私聊、后群内中性协调）",
  chat_diplomacy_private: "私聊",
  chat_diplomacy_group: "群内",
  chat_char_count: "{used} / {max}",

  // Tab 4: Local Saved Accounts & Windows Compliant Account Switch
  accounts_card_title: "本机已保存账号与额度概览",
  accounts_card_desc:
    "仅读取本地缓存档案（零 OAuth 令牌 / Cookie），窗口到点后离线估算为 ≈100%。",
  accounts_win_5h: "5小时",
  accounts_win_weekly: "周限额",
  accounts_gemini_only: "仅看 Gemini",
  accounts_all_pools: "全部池",
  accounts_mask_emails: "隐藏邮箱",
  accounts_show_emails: "显示邮箱",
  accounts_badge_active: "当前登录",
  accounts_badge_family: "家庭协同",
  accounts_badge_bypass: "静默直通",
  accounts_badge_relogin: "需重新登录",
  accounts_est_reset: "≈100% 估算重置",
  accounts_synced_at: "同步于 {time}",
  accounts_alias_placeholder: "设置本地备注名（≤32字）",
  accounts_alias_edit: "编辑备注",
  accounts_alias_save: "保存",
  accounts_alias_cancel: "取消",
  accounts_remove_btn: "移除缓存",
  accounts_remove_confirm: "确认移除",
  toast_profile_removed: "已移除该本地缓存账号档案。",
  accounts_empty_hint: "尚未缓存其他账号；官方切号并刷新后将自动记录到本地。",
  accounts_personal_note: "非家庭组个人账号，切入后 0 字节上传。",

  switch_card_title: "Windows 合规切号实时安全预检",
  switch_card_desc:
    "核验顶层主对话、Swarm/子代理子会话、本地会话文件锁、存储状态与家庭重型租约，杜绝跨账号串账。",
  switch_target_label: "目标账号类型",
  switch_target_family: "家庭共享号",
  switch_target_personal: "个人独享号",
  switch_badge_safe: "可安全切号",
  switch_badge_unknown: "LS 离线 · 人工确认",
  switch_badge_hold: "建议暂缓 / 推荐 Tier {tier}",
  switch_storage_unverified_badge: "本地存储未核验",
  switch_unknown_banner: "本机 Language Server 当前不可达，无法自动核验运行中的对话，请人工确认所有编辑器标签页已停止输出后再登出。",
  btn_recheck: "重新检测",
  check_top_conv: "顶层主对话空闲",
  check_top_conv_detail: "运行中顶层会话 = {n}",
  check_child_conv: "Swarm / 子代理空闲",
  check_child_conv_detail: "运行中子会话 = {n}",
  check_presence_lock: "本地会话文件锁已释放",
  check_presence_lock_detail: "活跃 presence/*.lock = {n}",
  check_family_lease: "家庭共享池无他人重型租约",
  check_family_lease_detail: "活跃同伴租约 = {n}",
  check_status_clear: "已通过",
  check_status_busy: "忙碌中",
  check_status_unknown: "未知",
  switch_blockers_title: "当前切号阻塞提示",

  tier1_title: "Tier 1 · 官方安全登出重登",
  tier1_badge: "首选推荐",
  tier1_desc:
    "零文件篡改、零封号风险。四项预检均通过后，在 Antigravity 官方账号菜单点击 Sign Out 并登录目标账号；切入私人号将 0 秒进入静默直通。",
  tier2_title: "Tier 2 · 独立系统账户 / WSL2",
  tier2_badge: "并发零冲突",
  tier2_desc:
    "需家庭号与私人号同时在线时，使用第二个 Windows 本地账户（Win + L）或独立 WSL2 发行版，物理隔离目录与守护进程。",
  tier3_title: "Tier 3 · 全进程排空冷切校验",
  tier3_desc:
    "默认锁定关闭。严禁在 Antigravity 进程存活期间替换 state.vscdb 或浏览器 Cookie，避免 SQLite WAL 损坏与跨号串账。",
  tier3_unlocked: "已解锁",
  tier3_locked: "默认锁定",
  tier3_sw_title: "启用 Tier 3 全进程排空冷切校验",
  tier3_sw_hint: "日常保持关闭；需二次确认方可解锁，检测到任一活跃进程仍会拒绝操作。",
  tier3_arm_btn: "申请解锁 Tier 3…",
  tier3_confirm_btn: "确认解锁 Tier 3",
  tier3_lock_btn: "重新锁定 Tier 3",

  // Tab 5: Sync, Onboarding, Notifications, Health Doctor, Disk Cleanup & Privacy Audit
  privacy_card_title: "零知识隐私边界与本机保险箱",
  privacy_card_desc:
    "12 类敏感信息均由闭合 Zod Schema 物理阻断，仅盲化聚合计数与端到端密文允许离开本机。",
  privacy_zero_pii_ok: "12/12 零隐私外泄已验证",
  privacy_zero_pii_fail: "审计告警",
  inv_1: "零对话正文出境",
  inv_2: "零代码与 Diff 上传",
  inv_3: "零工作区路径上传",
  inv_4: "零上下文明细上传",
  inv_5: "零吞吐速率上传",
  inv_6: "零明文/掩码邮箱上传",
  inv_7: "零 OAuth 令牌与 Cookie",
  inv_8: "零系统名与原始 IP",
  inv_9: "私人号 0 字节直通",
  inv_10: "PBKDF2-600k 本机派生",
  inv_11: "盲化席位标识隔离",
  inv_12: "全量出站审计可核验",
  privacy_sync_mode_label: "当前同步模式",
  privacy_sync_mode_cloud: "Cloudflare 端到端加密中心",
  privacy_sync_mode_local: "纯本地离线隔离",
  privacy_hub_origin_label: "同步中心",
  privacy_hub_none: "未配置（纯离线）",
  privacy_family_label: "家庭组",
  privacy_not_enrolled: "未绑定",
  privacy_identity_label: "盲化身份与设备标识",
  privacy_blind_id_label: "盲化账号 ID",
  privacy_local_only_val: "仅限本机",
  privacy_device_label: "设备标识",

  enroll_card_title: "一键加入家庭组 (agy-join://) 与 E2EE 绑定",
  enroll_card_desc:
    "粘贴管理员分享的 agy-join://v1/... 字符串即可自动填充接口与家庭组信息；口令仅在本机 PBKDF2-600k 派生并封存至 Win32 DPAPI。",
  join_pkg_label: "一键加入字符串（可选粘贴）",
  join_pkg_placeholder: "粘贴 agy-join://v1/... 自动解析同步地址、家庭 UUID 与绑定码",
  btn_parse_join: "解析填充",
  btn_test_connection: "测试连通性",
  toast_join_parsed: "已自动解析并填充家庭组绑定参数。",
  enroll_endpoint_label: "同步接口地址（仅 HTTPS）",
  enroll_family_label: "家庭组 UUID",
  enroll_passkey_label: "家庭共享口令（永不出境）",
  btn_show: "显示",
  btn_hide: "隐藏",
  enroll_code_label: "15 分钟一次性绑定码",
  enroll_code_placeholder: "家庭管理员生成的一次性绑定码",
  enroll_device_label: "设备友好备注（本地 AES-256-GCM 加密）",
  enroll_device_placeholder: "例如：书房台式开发机",
  btn_dry_run: "零网络试运行预览 (Dry-Run)",
  btn_enroll_submit: "封存密钥并绑定设备",

  notify_card_title: "外部零隐私告警通知（仅 Generic Webhook / Telegram）",
  notify_card_desc:
    "由家庭管理员在 Web 控制台统一配置，仅支持 Generic Webhook 与 Telegram Bot；所有出站通知不含任何邮箱、提示词或文件路径。",
  notify_webhook_badge: "Generic Webhook",
  notify_telegram_badge: "Telegram Bot",
  notify_zero_pii_hint: "触发事件：低配额阈值、临时提额投票、账实差额预警与成员续费提醒。",

  doctor_card_title: "本机健康体检与脱敏诊断 (Health Doctor)",
  doctor_card_desc:
    "一键核验 Node、LS 延迟与 Schema、Hook/Sidecar 心跳、可选被动 CDP 输入框悬浮条、云同步与时钟偏移。",
  btn_run_doctor: "立即体检",
  btn_copy_diag_json: "复制脱敏诊断 JSON",
  doctor_status_healthy: "全部健康",
  doctor_status_warning: "存在提示",
  doctor_status_error: "检测到异常",
  doctor_hud_note:
    "透明披露：输入框悬浮条（HUD）为可选增强层，使用只读被动 CDP 观察本机窗口状态；即使未附着，原生 MCP 控制舱与 Hooks 护栏仍 100% 正常工作。",
  doctor_hud_attached: "被动 CDP HUD 已附着 ({n} 窗口)",
  doctor_hud_detached: "被动 CDP HUD 未附着（可选增强）",
  doctor_sidecar_alive: "Sidecar 守护运行中",
  doctor_sidecar_offline: "Sidecar 未检测到心跳",
  doctor_empty_hint: "点击「立即体检」运行本机全项诊断，并生成可直接附带至 Issue 的零隐私脱敏 JSON。",

  cleanup_card_title: "本机对话磁盘占用检查与可逆归档",
  cleanup_card_desc:
    "扫描 %USERPROFILE%\\.gemini\\antigravity\\conversations 与 brain 目录体积（超 2 GiB 预警），仅可逆标记 archived: true 并保留原标签，绝不删除数据。",
  btn_scan_disk: "扫描体积",
  btn_archive_stale: "可逆归档 >30天旧会话",
  cleanup_total_label: "总占用",
  cleanup_stale_label: ">30 天旧会话",
  cleanup_over_limit_badge: "超过 2 GiB 阈值",
  cleanup_ok_badge: "空间充裕",
  cleanup_empty_hint: "点击「扫描体积」查看本机对话存储占用；归档操作完全可逆，绝不调用删除接口。",

  dry_run_title: "试运行外发信封预览（POST {path} / {bytes} B / 实际发送 0 B）",
  dry_run_badge: "闭合 Schema 已通过",

  audit_card_title: "本机外发隐私审计日志 (outbound-audit.jsonl)",
  audit_card_desc:
    "所有真实外发与试运行报文均记录于 %LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl（累计 {bytes} 字节）。",
  btn_reload_audit: "刷新日志",
  btn_open_audit_pane: "在侧栏打开审计文件",
  btn_copy_audit_json: "复制审计 JSON",
  audit_open_pane_fallback: "当前宿主未允许直接打开工作区外文件，请直接查看下方内置审计表。",
  audit_empty_hint:
    "当前尚无任何外发记录（100% 纯本地离线）。可点击上方「零网络试运行预览」查看严格闭合的外发信封结构。",
  audit_tag_dry_run: "试运行 0B",

  erase_card_title: "远端抹除并退出家庭组（密码学粉碎）",
  erase_card_desc:
    "使用本机 Ed25519 私钥签名清除云端设备记录，并销毁本机 Win32 DPAPI 根密钥，使历史密文不可逆失效。",
  btn_arm_erase: "远端抹除并退出家庭组…",
  btn_confirm_erase: "确认永久粉碎密钥并退出",
  btn_force_local_erase: "仅强制粉碎本地密钥（跳过远端）",
  erase_retry_warning: "远端中心暂时不可达，本地密钥已安全保留供重试；若已确认云端停服，可点击强制仅粉碎本地。",
  btn_cancel: "取消",
  erase_footer_hint: "执行后立即返回纯本地离线模式。",

  // Toasts & Status Feedback
  toast_cancelled: "操作已取消：{reason}",
  toast_standalone_preview: "当前处于独立预览模式，已在本地模拟状态；请在 Antigravity 内打开以连接实时 MCP 工具。",
  toast_standalone_readonly: "当前处于独立预览模式，请在 Antigravity 内打开面板以执行实时服务端调用。",
  toast_disconnected_error: "尚未连接到本地 MCP 服务，无法刷新实时配额；请点击「重新连接」。",
  toast_tool_error: "服务端工具返回错误。",
  toast_tool_failed: "工具调用失败：{msg}",
  toast_pill_need_chat: "省流上下文胶囊需要绑定活跃对话（全局侧边栏舱内不可用）。",
  toast_pill_cleared: "已清除省流上下文胶囊。",
  toast_pill_attached: "已将省流上下文胶囊（含实时配额资源链接）挂载至下一条对话消息。",
  toast_pill_error: "更新模型上下文失败：{msg}",
  toast_refreshed: "实时配额与护栏快照已刷新。",
  toast_policy_updated: "已保存本机策略设置。",
  toast_alias_saved: "已更新本地账号备注名。",
  toast_copied: "已复制到剪贴板。",
  toast_copy_failed: "剪贴板写入受限，请手动选中下方文本框内容复制。",
  toast_switch_checked: "已完成 Windows 合规切号实时预检。",
  toast_dry_run_ok: "已生成零网络试运行脉冲信封（实际发送 0 字节）。",
  toast_audit_reloaded: "已刷新本机外发审计日志。",
  toast_erase_ok: "密码学粉碎完成，已切回纯本地离线模式。",
  toast_enrolled_ok: "已成功绑定 Cloudflare 零知识家庭中心。",
  toast_vote_ok: "已提交签名投票：{status}（{approve}/{req}）。",
  toast_chat_sent: "端到端加密消息已发送。",
  toast_handoff_ok: "已生成 5 分钟免 PIN 认领直达链接。",
  toast_doctor_done: "本机健康体检已完成。",
  toast_disk_scanned: "已完成本地对话磁盘占用扫描。",
} as const;

export type I18nKey = keyof typeof ZH_CN_MESSAGES;

const EN_MESSAGES: Record<I18nKey, string> = {
  // Header & Chrome
  app_title: "Family Quota & Guardrail Control",
  updated_prefix: "Updated",
  btn_refresh: "Refresh",
  btn_refreshing: "Refreshing",
  btn_refresh_title: "Refresh local quota sample and family lease telemetry",
  btn_retry_connect: "Reconnect",
  btn_dismiss: "Dismiss",
  btn_copy: "Copy",
  btn_open: "Open",
  lang_switch_aria: "Switch interface language (中文 / English)",
  lang_zh_title: "切换为简体中文（默认）",
  lang_en_title: "Switch interface to English",
  acct_badge_personal: "Personal Solo",
  acct_badge_family: "Family Pool",
  btn_privacy_blur_on: "Blur ON",
  btn_privacy_blur_off: "Privacy Blur",
  btn_privacy_blur_title: "Blur emails, aliases, hub origin, vote notes, and chat for screen sharing",
  theme_auto: "Auto",
  theme_dark: "Dark",
  theme_light: "Light",
  theme_toggle_title: "Switch color theme (Auto / Dark / Light)",
  disconnected_banner_title: "Disconnected from Antigravity MCP Server",
  disconnected_banner_body: "Live backend connection is offline; displayed quota may be stale. Click Reconnect to retry.",
  reporting_paused_banner_title: "Usage Reporting Paused (Heartbeat Only)",
  reporting_paused_banner_body: "Usage event egress is paused locally while read-only quota telemetry continues; resume anytime under Alerts & Votes.",
  ws_live_badge: "WS Live",
  sync_error_title: "Cloud Sync Notice",

  // Mode Badges
  mode_local_only: "Local Air-Gapped",
  mode_family_e2ee: "Family E2EE Sync",
  mode_personal_bypass: "Personal Bypass",
  mode_restricted: "Restricted",
  mode_signed_out: "Signed Out",

  // Navigation Tabs
  tab_quota_long: "Live Quota",
  tab_quota_short: "Quota",
  tab_guardrails_long: "Alerts & Votes",
  tab_guardrails_short: "Votes",
  tab_chat_long: "Group Chat",
  tab_chat_short: "Chat",
  tab_switch_long: "Accounts & Switch",
  tab_switch_short: "Accts",
  tab_privacy_long: "Sync & Doctor",
  tab_privacy_short: "Doctor",

  // Tab 1: Live Quota, Burn Rate, Prompt Credits, Swarm Tree & Slot Queue
  lease_alert_title: "Active Anti-Collision Pool Lease",
  lease_alert_badge: "180s Lease Alert",
  lease_kind_swarm: "/swarm fan-out",
  lease_kind_goal: "/goal loop",
  lease_kind_interactive: "Interactive",
  lease_expires_in: "left",
  lease_burn_per_min: "/min",
  lease_alert_hint:
    "Another family device is running a heavy workload on this shared pool (account identity hidden). Stagger concurrent /swarm launches to avoid 429 limits.",
  btn_remind_lease: "Remind",
  btn_remind_armed: "Armed",
  btn_request_grace: "Polite Handover",

  spike_alert_title: "10-Minute Rapid Burn Spike",
  spike_alert_body: "{bucket} burned {pct}% in the last 10 minutes; consider throttling subagents or checking loop guards.",
  gemini_fallback_title: "Gemini Healthy Pool Fallback Tip",
  btn_copy_status_card: "Copy Zero-PII Status Card",
  status_card_copied: "Zero-PII status card copied; safe to paste into WeChat/QQ/Telegram/Discord.",

  pool_gemini_title: "Gemini Models",
  pool_gemini_desc: "Gemini 4 Neon, Gemini Pro, Flash & Google models",
  pool_claude_title: "Claude / GPT Third-Party Models",
  pool_claude_desc: "Claude Opus / Sonnet, GPT & third-party models",
  pool_extra_title: "Additional Dynamic Model Limits",
  binding_bucket_badge: "Binding Limit",
  unsampled_pct_label: "--% Pending",
  unsampled_hint: "Awaiting first local Language Server quota sample",
  burn_rate_prefix: "EWMA Burn",
  burn_eta_prefix: "Runway ETA",
  burn_eta_mins: "{m} min",
  burn_eta_hours: "{h} hr",
  burn_idle_label: "Low steady burn",
  btn_remind_reset: "Remind",
  reminder_armed_toast: "Local reminder armed: {label}.",
  reminder_fired_toast: "Quota reminder due: {label}.",

  credits_card_title: "Paid AI Credits (Prompt Credits)",
  credits_card_desc: "Tracks paid Antigravity Prompt Credits separately from shared free pools (Flow Credits excluded).",
  credits_available_label: "Available Prompt Credits",
  credits_monthly_label: "Monthly Allowance",
  credits_tier_label: "Plan Tier",
  credits_flow_excluded_note: "Flow Credits are permanently excluded by privacy & boundary policy.",
  credits_drop_alert_title: "Unexpected Prompt Credits Drop — Hard Lock Engaged",
  credits_drop_alert_body: "A sudden Prompt Credits drop was detected between samples; Zero-Credit-Burn protection is locked.",
  credits_not_available: "No paid Prompt Credits reported (free shared pools only).",

  pace_prefix: "7d Pace",
  pace_ahead: "Ahead",
  pace_on_track: "On Track",
  pace_overburn: "Overburn",
  pace_tip_ahead: "Usage is below the 7-day linear schedule with comfortable margin.",
  pace_tip_on_track: "Usage tracks closely with the 7-day rolling schedule.",
  pace_tip_overburn: "Usage is faster than the 7-day linear pace; consider attaching the Token-Saver Pill.",

  window_5h_label: "5-Hour Limit",
  window_7d_label: "Weekly Limit (7d Rolling)",
  window_generic_label: "Limit Window",
  pct_left_suffix: "left",
  rem_used_label: "{rem}% left / {used}% used",
  resets_in_label: "Resets in",
  exact_reset_label: "Resets at",
  likely_reset_label: "Window Elapsed",
  daily_allowance_label: "Daily allowance",
  per_day_suffix: "/day",
  countdown_untouched: "Untouched (full)",
  countdown_elapsed: "Reset due / awaiting RPC",
  no_flow_note: "Tracks Antigravity quota and Prompt Credits with 6-tier color alerts; never alters your selected model.",

  floor_bar_title: "6-Choose-N Member Sub-Budget",
  floor_frozen_badge: "Elastic Frozen (<20%)",
  floor_ceiling_prefix: "Ceiling",
  floor_my_used_prefix: "My used",
  floor_of_cap_suffix: "of cap",
  floor_guaranteed_prefix: "Floor",
  floor_burst_prefix: "Burst cap",
  floor_grant_suffix: "grant",

  swarm_ctx_card_title: "Local Session, Cache Savings & 429 Attribution",
  swarm_ctx_local_badge: "Local Only · 0 Egress",
  swarm_ctx_tokens_label: "Active Context Window",
  swarm_ctx_cache_label: "Prefix Cache Hit Ratio",
  swarm_ctx_leases_label: "Active Family Leases",
  swarm_ctx_savings_label: "Local Cache Savings (Ref)",
  swarm_ctx_safety_label: "429 / Safety Classifier",
  swarm_ctx_safety_clear: "0 events",
  swarm_ctx_safety_detail: "429: {c429} · Safety: {csafe}",
  swarm_ctx_idle_val: "0 active",
  swarm_ctx_not_sampled: "Pending",

  autopilot_card_title: "7-Day Pace Autopilot, Context Pill & Native Actions",
  autopilot_card_desc:
    "Attach a live resource-linked Token-Saver Pill, or trigger /compact and background weekly reports directly in chat surfaces.",
  surface_chat_active: "Chat Surface Active",
  surface_global_inactive: "Global Sidebar Cabin",
  pace_used_vs_elapsed: "Used {used}% / {elapsed}% elapsed ({delta}%)",
  pace_proj_days: "Proj. {days}d left",
  pace_steady_label: "Steady",

  btn_inject_pill: "Inject Token-Saving Context Pill",
  btn_update_pill: "Update Token-Saving Context Pill",
  btn_clear_pill: "Clear Pill",
  btn_send_compact: "Run /compact Now",
  btn_send_weekly_report: "Generate Weekly Report in Background",
  toast_compact_sent: "Sent /compact command to the active conversation.",
  toast_weekly_report_sent: "Started background weekly quota report in a new conversation.",
  pill_ui_label: "Family Quota: Token-Saver Mode",
  pill_tooltip_enabled: "Attach concise token-saving guidance pill plus live quota resource link",
  pill_tooltip_disabled_global:
    "Unavailable in Global Sidebar Cabin; open inside a conversation or right side pane to attach",
  pill_helper_enabled: "Attaches as a labeled pill with live quota resource link without polluting trajectory.",
  pill_helper_disabled: "No bound conversation in Global View; disabled cleanly.",

  // Global View: Swarm Tree Cost SVG & Slot Queue
  swarm_tree_card_title: "Swarm Tree Cost Breakdown (Local SVG)",
  swarm_tree_card_desc: "Aggregates root + subagent steps, thinking tokens, and compaction overhead strictly on-device.",
  swarm_tree_empty: "No local Swarm tree rollups recorded yet; run a multi-agent task to populate.",
  swarm_tree_steps: "{n} steps",
  swarm_tree_thinking: "Think {k}k",
  swarm_tree_compaction: "Compact {k}k",
  btn_reload_swarm_trees: "Reload Trees",

  slot_queue_card_title: "Heavy Workload Slot Queue (Reservations)",
  slot_queue_card_desc: "Reserve a window before launching large /swarm or /goal workloads to prevent shared-pool 429 collisions.",
  slot_queue_empty: "No active reservations in queue; check pool runway before launching heavy runs.",
  slot_queue_bucket_label: "Target Pool",
  slot_queue_duration_label: "Duration",
  slot_queue_dur_15: "15 min",
  slot_queue_dur_30: "30 min",
  slot_queue_dur_60: "60 min",
  btn_slot_reserve: "Reserve Slot",
  btn_slot_release: "Release",
  btn_slot_reload: "Refresh Queue",
  slot_queue_own_badge: "My Slot",
  toast_slot_reserved: "Reserved heavy workload slot in family queue.",
  toast_slot_released: "Released your slot reservation.",
  toast_grace_sent: "Sent polite handover grace request to active lease holder.",

  // 6-Tier Legend (Unified `QUOTA_TIER_SPEC` U14)
  tier_legend_title: "6-Tier Color Alert Scale (Unified Spec)",
  tier_l1_name: "L1 Plenty",
  tier_l1_range: "<50% used",
  tier_l2_name: "L2 Normal",
  tier_l2_range: "50–69% used",
  tier_l3_name: "L3 Notice",
  tier_l3_range: "70–84% used",
  tier_l4_name: "L4 Warning",
  tier_l4_range: "85–94% used",
  tier_l5_name: "L5 Critical",
  tier_l5_range: "95–99% used",
  tier_l6_name: "L6 Locked",
  tier_l6_range: "100% used",

  // Tab 2: Guardrails, Thresholds, Quiet Hours, Covenant & Majority Voting
  guard_card_title: "Alerts, Thresholds, Quiet Hours & HUD Controls",
  guard_card_desc:
    "Monitors Antigravity quota only using the 6-tier color scale and never changes your chosen model. Composer and account details remain strictly on-device.",
  guard_credits_locked: "0-Token Lock ON",
  guard_credits_unlocked: "Hard Lock OFF",
  guard_sw_zero_credit_title: "Zero-Credit-Burn Hard Lock (<=1% Free Pool)",
  guard_sw_zero_credit_hint:
    "Engages a 0-Token safety lock at <= 1% remaining free quota or unexpected Prompt Credits drop.",
  guard_sw_preflight_title: "/goal & /swarm Low-Quota Advisory",
  guard_sw_preflight_hint:
    "Shows an advisory notice when the target 5-hour limit falls below {pct}% remaining.",
  guard_sw_reporting_pause_title: "One-Click Pause Usage Reporting (Heartbeat Only)",
  guard_sw_reporting_pause_hint:
    "Pauses outbound usage event reporting while keeping read-only quota sync and a visible paused banner.",
  guard_sw_hud_title: "Optional Passive-CDP Quota HUD in Composer (Default ON)",
  guard_sw_hud_hint:
    "Optional enhancement layer: renders an inline 6-tier quota readout via read-only local passive CDP.",
  guard_sw_coexist_title: "Hide Duplicate Context/Speed Alongside agy-powertools (Recommended)",
  guard_sw_coexist_hint:
    "When agy-powertools is detected in the composer, hides duplicate context and throughput pills.",
  guard_sw_local_stats_title: "Show Local Context Ring & Speed in Composer (Default ON)",
  guard_sw_local_stats_hint:
    "Displays context window ratio, breakdown, and live tok/s strictly on-device with 0 bytes uploaded.",
  guard_sw_sidebar_switcher_title: "Show Bottom-Left Floating Account Switcher (Default ON)",
  guard_sw_sidebar_switcher_hint:
    "Places a cached local balance & compliant pre-flight switcher popover at the bottom-left sidebar (reads zero OAuth tokens).",
  guard_sw_vote_popup_title: "Local Popup for Override Votes (Default ON)",
  guard_sw_vote_popup_hint:
    "Shows a lightweight Approve/Reject dialog whenever an authorized member requests a temporary boost.",

  guard_thresholds_title: "Configurable Threshold & Quiet Hours",
  guard_preflight_pct_label: "Low-Quota Advisory (%)",
  guard_quiet_enabled_label: "Enable Night Quiet Hours Cap",
  guard_quiet_start_label: "Start Hour (0–23)",
  guard_quiet_end_label: "End Hour (0–23)",
  guard_quiet_cap_label: "Quiet Hours Max Cap (%)",
  btn_save_thresholds: "Save Threshold & Quiet Hours",

  recon_alert_title: "Antigravity Reconciliation Gap Detected",
  recon_alert_body:
    "{bucket}: Official used {official}% vs plugins reported {reported}% ({gap}% unattributed). Check unmonitored seats on the Web Dashboard.",

  votes_card_title: "Pending Majority Override Votes",
  votes_card_desc:
    "Authorized members only; strict 1-person-1-vote majority unlocks the extra allowance for the current window.",
  votes_empty: "No pending temporary override votes in this window.",
  vote_status_pending: "Pending",
  vote_status_approved: "Approved",
  vote_status_rejected: "Rejected",
  vote_status_withdrawn: "Withdrawn",
  vote_requester_label: "Requester",
  vote_pool_rem_label: "Pool Remaining",
  vote_quorum_label: "Quorum",
  vote_quorum_all: "All Members Majority",
  vote_quorum_active_24h: "24h Active Majority",
  vote_quorum_online: "Online Members Majority",
  vote_progress_label: "Approve {approve}/{req} · Reject {reject} ({total} eligible voters)",
  vote_already_voted_approve: "You voted Approve",
  vote_already_voted_reject: "You voted Reject",
  vote_expires_prefix: "Expires",
  btn_reload_votes: "Refresh Votes",
  btn_vote_approve: "Approve",
  btn_vote_reject: "Reject",
  btn_vote_withdraw: "Withdraw",
  toast_grant_withdrawn: "Override request withdrawn.",
  btn_open_web_handoff: "Generate 5-Min PIN-less Claim Link",
  handoff_hint: "Single-use PIN-less Web claim link expires in 5 minutes; open directly or copy to browser.",
  handoff_link_title: "PIN-less Web Claim Link",

  grant_card_title: "Request Single-Window Temporary Override",
  grant_card_desc:
    "Notes are encrypted locally with AES-256-GCM before egress and sent to authorized members for majority voting.",
  grant_bucket_label: "Target Model & Limit Window",
  grant_ppm_label: "Requested Boost",
  grant_opt_10: "+10% Window Boost",
  grant_opt_20: "+20% Window Boost",
  grant_opt_35: "+35% Sprint Boost",
  grant_opt_50: "+50% Release Boost",
  grant_reason_label: "Encrypted Purpose Note (Optional)",
  grant_reason_placeholder: "e.g. Completing milestone integration regression run before 18:00",
  btn_submit_grant: "Submit Override Request",

  // Family Covenant & 12-Month Cooldown / Renewal Ledger
  covenant_card_title: "Family Covenant & 12-Month Cooldown / Renewal Ledger",
  covenant_card_desc: "Soft-governance default (private-first, neutral group copy, zero public shaming). Dates stay strictly local.",
  covenant_join_date_label: "Family Join Date",
  covenant_paid_through_label: "Paid Through Date",
  covenant_cost_share_label: "Monthly Share Ref",
  btn_save_lifecycle: "Save Local Notes",
  covenant_cooldown_active: "Google 12-month family switch lock: {days}d remaining (unlocks {date})",
  covenant_cooldown_clear: "12+ months elapsed; no Google Play family cooldown lock active.",
  covenant_renewal_due: "Renewal reminder: {days}d until {date}.",
  covenant_renewal_overdue: "Renewal date {date} passed ({days}d ago); please reconcile with the family organizer.",
  covenant_renewal_ok: "Paid through {date} ({days}d remaining).",
  covenant_empty_dates: "Set Join Date & Paid-Through Date to track the 12-month Google Play cooldown and T-7/T-3/T-1 renewal dates locally.",

  // Tab 3: Family Group Chat & Soft-Diplomacy
  chat_card_title: "E2EE Family Group Chat",
  chat_card_desc:
    "AES-256-GCM room keys shared among up to 6 family members, synced in real time with the Web Dashboard.",
  chat_new_room_placeholder: "New room name (e.g. Release Squad)",
  btn_create_room: "New Room",
  btn_reload_chat: "Refresh",
  chat_msg_placeholder: "Type an end-to-end encrypted message…",
  btn_send_chat: "Send",
  btn_send_quota_card: "Share Quota",
  chat_empty_rooms: "No chat rooms yet. Enroll in a Family Hub and create one (max 6 members).",
  chat_empty_msgs: "No messages in this room yet.",
  chat_member_count: "{n} members",
  chat_quota_card_prefix: "Quota Snapshot",
  chat_quota_card_empty: "Antigravity quota snapshot synced",
  chat_diplomacy_title: "Soft-Diplomacy Quick Templates (Private-First / Group Neutral)",
  chat_diplomacy_private: "Private",
  chat_diplomacy_group: "Group",
  chat_char_count: "{used} / {max}",

  // Tab 4: Local Saved Accounts & Windows Compliant Account Switch
  accounts_card_title: "Saved Local Accounts & Quota Overview",
  accounts_card_desc:
    "Reads strictly local cached profiles (zero OAuth tokens or cookies); elapsed windows estimate ≈100%.",
  accounts_win_5h: "5-Hour",
  accounts_win_weekly: "Weekly",
  accounts_gemini_only: "Gemini Only",
  accounts_all_pools: "All Pools",
  accounts_mask_emails: "Mask Emails",
  accounts_show_emails: "Show Emails",
  accounts_badge_active: "Active",
  accounts_badge_family: "Family Sync",
  accounts_badge_bypass: "Silent Bypass",
  accounts_badge_relogin: "Relogin Needed",
  accounts_est_reset: "≈100% est. reset",
  accounts_synced_at: "Synced {time}",
  accounts_alias_placeholder: "Local alias (max 32 chars)",
  accounts_alias_edit: "Edit alias",
  accounts_alias_save: "Save",
  accounts_alias_cancel: "Cancel",
  accounts_remove_btn: "Remove",
  accounts_remove_confirm: "Confirm Remove",
  toast_profile_removed: "Removed cached local account profile.",
  accounts_empty_hint: "No additional cached accounts yet. Official switches are captured locally after refresh.",
  accounts_personal_note: "Non-family personal account; 0 bytes uploaded while active.",

  switch_card_title: "Windows Compliant Switch Safety Pre-Flight",
  switch_card_desc:
    "Verifies top conversations, Swarm/subagent child trees, presence locks, storage state, and peer leases to prevent cross-account bleed.",
  switch_target_label: "Target Account",
  switch_target_family: "Family Seat",
  switch_target_personal: "Personal Solo",
  switch_badge_safe: "Safe to Switch",
  switch_badge_unknown: "LS Offline · Check Manually",
  switch_badge_hold: "Hold / Tier {tier}",
  switch_storage_unverified_badge: "Storage Unverified",
  switch_unknown_banner: "Local Language Server is unreachable; visually confirm all editor tabs finished streaming before signing out.",
  btn_recheck: "Re-Check",
  check_top_conv: "Top Conversations Idle",
  check_top_conv_detail: "Running top conversations = {n}",
  check_child_conv: "Swarm / Subagent Idle",
  check_child_conv_detail: "Running child sessions = {n}",
  check_presence_lock: "Presence Locks Clear",
  check_presence_lock_detail: "Active presence/*.lock = {n}",
  check_family_lease: "No Peer Heavy Leases",
  check_family_lease_detail: "Active peer leases = {n}",
  check_status_clear: "Clear",
  check_status_busy: "Busy",
  check_status_unknown: "Unknown",
  switch_blockers_title: "Active Pre-Flight Blockers",

  tier1_title: "Tier 1 · Official Sign-Out / Sign-In",
  tier1_badge: "Recommended",
  tier1_desc:
    "Zero file tampering. Once all checks read Clear, use Antigravity's official Account menu to sign out and back in. Personal accounts enter 0-second Silent Bypass.",
  tier2_title: "Tier 2 · Separate OS User / WSL2",
  tier2_badge: "Concurrent Safe",
  tier2_desc:
    "Need family and personal accounts online at once? Use a second Windows local user (Win + L) or separate WSL2 distro for isolated state and daemon processes.",
  tier3_title: "Tier 3 · Process-Drained Cold Check",
  tier3_desc:
    "Locked off by default. Never swap state.vscdb or browser cookies while Antigravity processes are live; doing so corrupts SQLite WAL and mixes quotas.",
  tier3_unlocked: "Unlocked",
  tier3_locked: "Locked",
  tier3_sw_title: "Enable Tier 3 Process-Drained Cold Vault Check",
  tier3_sw_hint: "Keep OFF for daily usage; requires 2-step confirmation. Any live Antigravity process strictly aborts cold operations.",
  tier3_arm_btn: "Unlock Tier 3…",
  tier3_confirm_btn: "Confirm Unlock Tier 3",
  tier3_lock_btn: "Lock Tier 3",

  // Tab 5: Sync, Onboarding, Notifications, Health Doctor, Disk Cleanup & Privacy Audit
  privacy_card_title: "Zero-Knowledge Privacy Boundary & Vault",
  privacy_card_desc:
    "Closed Zod schemas block all 12 sensitive data categories before egress; only blinded aggregate counters and ciphertext leave your device.",
  privacy_zero_pii_ok: "12/12 Zero-PII Verified",
  privacy_zero_pii_fail: "Audit Alert",
  inv_1: "Zero prompts uploaded",
  inv_2: "Zero code or diffs",
  inv_3: "Zero workspace paths",
  inv_4: "Zero context details",
  inv_5: "Zero token speed metrics",
  inv_6: "Zero raw/masked emails",
  inv_7: "Zero OAuth tokens/cookies",
  inv_8: "Zero OS user or raw IP",
  inv_9: "0-byte personal bypass",
  inv_10: "PBKDF2-600k local KDF",
  inv_11: "Blinded seat identity",
  inv_12: "Full egress audit log",
  privacy_sync_mode_label: "Sync Mode",
  privacy_sync_mode_cloud: "Cloudflare E2EE Hub",
  privacy_sync_mode_local: "Local Air-Gapped",
  privacy_hub_origin_label: "Hub Origin",
  privacy_hub_none: "none (offline)",
  privacy_family_label: "Family",
  privacy_not_enrolled: "not enrolled",
  privacy_identity_label: "Blinded Identity & Device",
  privacy_blind_id_label: "Blind ID",
  privacy_local_only_val: "local-only",
  privacy_device_label: "Device",

  enroll_card_title: "One-Click Join (agy-join://) & E2EE Enrollment",
  enroll_card_desc:
    "Paste an admin-generated agy-join://v1/... string to auto-fill hub parameters; your passkey derives locally via PBKDF2-600k into Win32 DPAPI.",
  join_pkg_label: "One-Click Join String (Optional Paste)",
  join_pkg_placeholder: "Paste agy-join://v1/... to auto-fill API URL, Family UUID & Enrollment Code",
  btn_parse_join: "Parse & Fill",
  btn_test_connection: "Test Connection",
  toast_join_parsed: "Join package parsed and enrollment fields filled.",
  enroll_endpoint_label: "Agent Sync HTTPS Endpoint",
  enroll_family_label: "Family Group UUID",
  enroll_passkey_label: "Family Passkey (Never Transmitted)",
  btn_show: "Show",
  btn_hide: "Hide",
  enroll_code_label: "15-Minute One-Time Enrollment Code",
  enroll_code_placeholder: "One-time admin enrollment code",
  enroll_device_label: "Friendly Device Label (AES-256-GCM Local)",
  enroll_device_placeholder: "e.g. Study Room Workstation",
  btn_dry_run: "Preview Dry-Run Pulse (0 Bytes)",
  btn_enroll_submit: "Seal Vault & Enroll Device",

  notify_card_title: "External Zero-PII Notifications (Generic Webhook & Telegram Only)",
  notify_card_desc:
    "Configured by the family admin in the Web Console. Strictly supports Generic Webhook and Telegram Bot with zero emails, prompts, or workspace paths.",
  notify_webhook_badge: "Generic Webhook",
  notify_telegram_badge: "Telegram Bot",
  notify_zero_pii_hint: "Covers low-quota alerts, override votes, reconciliation gaps, and renewal reminders.",

  doctor_card_title: "Local Health Doctor & Redacted Diagnostics",
  doctor_card_desc:
    "Verifies Node, LS latency & schema, Hook/Sidecar heartbeats, optional Passive-CDP HUD attachment, cloud reachability, and clock offset.",
  btn_run_doctor: "Run Doctor",
  btn_copy_diag_json: "Copy Redacted JSON",
  doctor_status_healthy: "Healthy",
  doctor_status_warning: "Warnings",
  doctor_status_error: "Errors Found",
  doctor_hud_note:
    "Disclosure: The Composer HUD is an optional enhancement layer using read-only passive CDP. Native MCP App controls and Hooks guardrails operate 100% independently when detached.",
  doctor_hud_attached: "Passive-CDP HUD Attached ({n} target)",
  doctor_hud_detached: "Passive-CDP HUD Detached (Optional)",
  doctor_sidecar_alive: "Sidecar Alive",
  doctor_sidecar_offline: "Sidecar Heartbeat Missing",
  doctor_empty_hint: "Click Run Doctor to execute local checks and produce a Zero-PII diagnostics JSON.",

  cleanup_card_title: "Local Conversations Disk Cleanup & Reversible Archive",
  cleanup_card_desc:
    "Scans %USERPROFILE%\\.gemini\\antigravity\\conversations & brain (>2 GiB warning) and reversibly sets archived: true while merging tags — never deletes data.",
  btn_scan_disk: "Scan Disk",
  btn_archive_stale: "Archive Stale (>30d)",
  cleanup_total_label: "Total Size",
  cleanup_stale_label: "Stale (>30d)",
  cleanup_over_limit_badge: "Over 2 GiB Threshold",
  cleanup_ok_badge: "Healthy Size",
  cleanup_empty_hint: "Click Scan Disk to measure local conversation storage; archiving is 100% reversible with zero deletions.",

  dry_run_title: "Dry-Run Envelope Preview (POST {path} / {bytes} B / 0 B sent)",
  dry_run_badge: "Strict Schema Passed",

  audit_card_title: "Outbound Privacy Audit Log (outbound-audit.jsonl)",
  audit_card_desc:
    "Every live or dry-run packet is logged to %LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl ({bytes} bytes total).",
  btn_reload_audit: "Reload Log",
  btn_open_audit_pane: "Open Audit in Side Pane",
  btn_copy_audit_json: "Copy Audit JSON",
  audit_open_pane_fallback: "Host declined opening a non-workspace file; use the built-in audit table below.",
  audit_empty_hint:
    "0 outbound packets recorded yet (100% air-gapped). Click \"Preview Dry-Run Pulse\" above to inspect the closed envelope schema.",
  audit_tag_dry_run: "DRY-RUN 0B",

  erase_card_title: "Cryptographic Self-Erase & Leave Family",
  erase_card_desc:
    "Sends an Ed25519-signed delete request to purge the remote device record and permanently destroys local Win32 DPAPI root keys.",
  btn_arm_erase: "Cryptographic Self-Erase & Leave…",
  btn_confirm_erase: "Confirm Permanent Key Shred & Leave",
  btn_force_local_erase: "Force Local-Only Key Shred",
  erase_retry_warning: "Remote hub was unreachable; local vault keys were preserved for retry. Use Force Local-Only Shred only if the hub is permanently retired.",
  btn_cancel: "Cancel",
  erase_footer_hint: "Immediately returns the plugin to Air-Gapped Local Mode.",

  // Toasts & Status Feedback
  toast_cancelled: "Operation cancelled: {reason}",
  toast_standalone_preview: "Standalone preview updated locally; open inside Antigravity for live MCP tools.",
  toast_standalone_readonly: "Standalone preview active; open inside Antigravity to run live server tools.",
  toast_disconnected_error: "Not connected to local MCP server; cannot refresh live quota. Click Reconnect.",
  toast_tool_error: "Server tool returned an error.",
  toast_tool_failed: "Tool call failed: {msg}",
  toast_pill_need_chat: "Context pills require an active conversation (unavailable in Global Sidebar Cabin).",
  toast_pill_cleared: "Cleared Token-Saving Context Pill.",
  toast_pill_attached: "Attached Token-Saving Context Pill with live quota resource link.",
  toast_pill_error: "Unable to update model context: {msg}",
  toast_refreshed: "Quota and guardrail snapshot refreshed.",
  toast_policy_updated: "Local policy preference saved.",
  toast_alias_saved: "Local account alias updated.",
  toast_copied: "Copied to clipboard.",
  toast_copy_failed: "Clipboard blocked in sandbox; select the fallback text box to copy manually.",
  toast_switch_checked: "Completed Windows switch safety pre-flight.",
  toast_dry_run_ok: "Generated verified Dry-Run pulse envelope (0 network bytes sent).",
  toast_audit_reloaded: "Reloaded local outbound-audit.jsonl log.",
  toast_erase_ok: "Cryptographic Self-Erase complete; returned to local air-gapped mode.",
  toast_enrolled_ok: "Enrolled with Cloudflare E2EE Family Hub.",
  toast_vote_ok: "Signed vote recorded: {status} ({approve}/{req}).",
  toast_chat_sent: "End-to-end encrypted message sent.",
  toast_handoff_ok: "Generated 5-minute PIN-less Web Claim Link.",
  toast_doctor_done: "Local Health Doctor diagnostics completed.",
  toast_disk_scanned: "Completed local conversations disk usage scan.",
};

export const I18N_DICTIONARIES: Readonly<
  Record<UiLocale, Readonly<Record<I18nKey, string>>>
> = {
  "zh-CN": ZH_CN_MESSAGES,
  en: EN_MESSAGES,
};

export function t(
  locale: UiLocale,
  key: I18nKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const dict = I18N_DICTIONARIES[locale] ?? ZH_CN_MESSAGES;
  const template = dict[key] ?? ZH_CN_MESSAGES[key];
  if (!params) {
    return template;
  }
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, k: string) => {
    const val = params[k];
    return val === undefined ? `{${k}}` : String(val);
  });
}

export function formatCountdownLocalized(
  resetAtMs: number | null,
  nowMs: number,
  locale: UiLocale,
): string {
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    return t(locale, "countdown_untouched");
  }
  const diffMs = resetAtMs - nowMs;
  if (diffMs <= 0) {
    return t(locale, "countdown_elapsed");
  }
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (locale === "zh-CN") {
    if (days > 0) {
      return `${days}天 ${hours}小时 ${mins}分`;
    }
    if (hours > 0) {
      return `${hours}小时 ${String(mins).padStart(2, "0")}分 ${String(secs).padStart(2, "0")}秒`;
    }
    return `${mins}分 ${String(secs).padStart(2, "0")}秒`;
  }

  if (days > 0) {
    return `${days}d ${hours}h ${mins}m`;
  }
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function localizePaceBadge(
  badge: "Ahead" | "On Track" | "Overburn",
  locale: UiLocale,
): string {
  if (badge === "Overburn") {
    return t(locale, "pace_overburn");
  }
  if (badge === "Ahead") {
    return t(locale, "pace_ahead");
  }
  return t(locale, "pace_on_track");
}
