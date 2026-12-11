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
 * in `@agy-family-control/core` (`U14`).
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
  btn_refresh: "刷新配额",
  btn_refreshing: "刷新中",
  btn_refresh_title: "立即刷新本地配额与租约状态",
  btn_retry_connect: "重新连接",
  btn_dismiss: "关闭",
  btn_copy: "复制",
  btn_open: "打开",
  lang_switch_aria: "切换界面语言 (中文 / English)",
  lang_zh_title: "切换为简体中文",
  lang_en_title: "Switch to English",
  acct_badge_personal: "个人直通",
  acct_badge_family: "家庭共享",
  acct_badge_restricted: "无权限家庭号",
  btn_privacy_blur_on: "遮蔽已开",
  btn_privacy_blur_off: "隐私遮蔽",
  btn_privacy_blur_title: "一键模糊邮箱、别名与群聊",
  theme_auto: "跟随宿主",
  theme_dark: "深色",
  theme_light: "浅色",
  theme_toggle_title: "切换明暗主题",
  disconnected_banner_title: "未连接到本地 MCP 服务",
  disconnected_banner_body: "实时连接已断开，点击「重新连接」恢复。",
  ws_live_badge: "实时推送",
  sync_error_title: "云同步提示",

  // Mode Badges
  mode_local_only: "本地离线",
  mode_family_e2ee: "家庭共享",
  mode_personal_bypass: "个人直通",
  mode_restricted: "无权限家庭号",
  mode_signed_out: "未登录",

  // 5 Streamlined Navigation Tabs
  tab_quota_long: "配额",
  tab_quota_short: "配额",
  tab_family_long: "家庭成员",
  tab_family_short: "成员",
  tab_switch_long: "账号",
  tab_switch_short: "账号",
  tab_chat_long: "群聊投票",
  tab_chat_short: "投票",
  tab_privacy_long: "绑定与安全",
  tab_privacy_short: "安全",

  // Tab 1: Quota
  lease_alert_title: "同伴重任务运行中",
  lease_alert_badge: "180s 租约",
  lease_kind_swarm: "/swarm 并发",
  lease_kind_goal: "/goal 长循环",
  lease_kind_interactive: "常规任务",
  lease_burn_per_min: "/分",
  lease_alert_hint: "同组共享池正运行重任务，建议错峰并发。",
  btn_remind_lease: "到期提醒",
  btn_remind_armed: "已设提醒",
  btn_request_grace: "礼貌接力",

  spike_alert_title: "突发消耗提醒",
  spike_alert_body: "{bucket} 近 10 分钟快速消耗 {pct}%。",
  gemini_fallback_title: "Gemini 池余量充裕",
  btn_copy_status_card: "复制状态卡",
  btn_copy_status_card_title: "复制零隐私配额摘要",
  status_card_copied: "已复制零隐私状态卡。",

  pool_gemini_title: "Gemini 模型池",
  pool_gemini_desc: "Gemini Pro / Flash 等 Google 模型",
  pool_claude_title: "Claude / GPT 第三方池",
  pool_claude_desc: "Claude Opus / Sonnet、GPT 等第三方模型",
  pool_extra_title: "其他动态模型池",
  binding_bucket_badge: "主瓶颈",
  unsampled_pct_label: "--% 待采样",
  unsampled_hint: "等待本机 LS 首次采样",
  burn_rate_prefix: "燃速",
  burn_eta_prefix: "预计耗尽",
  burn_eta_mins: "{m} 分钟",
  burn_eta_hours: "{h} 小时",
  burn_idle_label: "低速平稳",
  btn_remind_reset: "重置提醒",
  reminder_armed_toast: "已设提醒：{label}。",
  reminder_fired_toast: "配额提醒到点：{label}。",

  credits_card_title: "付费 AI 积分 (Prompt Credits)",
  credits_card_desc: "独立追踪付费积分，不含 Flow 积分。",
  credits_available_label: "可用积分",
  credits_monthly_label: "月度基准",
  credits_tier_label: "订阅档位",
  credits_flow_excluded_note: "Flow Credits 已永久排除。",
  credits_drop_alert_title: "付费积分异常扣减 — 硬锁激活",
  credits_drop_alert_body: "已启用 Zero-Credit-Burn 护栏防止继续扣费。",
  credits_not_available: "当前仅使用免费共享池。",

  pace_prefix: "7天配速",
  pace_ahead: "余量充裕",
  pace_on_track: "匀速正常",
  pace_overburn: "消耗偏快",
  pace_tip_ahead: "低于 7 天线性进度，余量充裕。",
  pace_tip_on_track: "与 7 天周期节奏同步。",
  pace_tip_overburn: "高于线性进度，建议开启省流胶囊。",

  window_5h_label: "5小时限额",
  window_7d_label: "周限额（7天滚动）",
  pct_left_suffix: "剩余",
  rem_used_label: "剩余 {rem}% / 已用 {used}%",
  exact_reset_label: "重置",
  daily_allowance_label: "日均可用",
  per_day_suffix: "/天",
  countdown_untouched: "未使用 (满额)",
  countdown_elapsed: "已到重置点",
  no_flow_note: "仅统计 Antigravity 额度与 Prompt Credits，绝不改动所选模型。",

  floor_bar_title: "我的个人子预算",
  floor_frozen_badge: "弹性冻结 (<20%)",
  floor_ceiling_prefix: "当前上限",
  floor_my_used_prefix: "我已用",
  floor_of_cap_suffix: "占上限",
  floor_guaranteed_prefix: "保底",
  floor_burst_prefix: "弹性上限",
  floor_grant_suffix: "临时加额",

  swarm_ctx_card_title: "本机会话与缓存节省",
  swarm_ctx_local_badge: "仅本地 · 0 上传",
  swarm_ctx_tokens_label: "上下文窗口",
  swarm_ctx_cache_label: "缓存命中",
  swarm_ctx_leases_label: "活跃租约",
  swarm_ctx_savings_label: "缓存节省",
  swarm_ctx_safety_label: "429 / 安全分类",
  swarm_ctx_safety_clear: "0 次异常",
  swarm_ctx_safety_detail: "429: {c429} · 安全: {csafe}",
  swarm_ctx_idle_val: "0 活跃",
  swarm_ctx_not_sampled: "待采样",

  autopilot_card_title: "省流胶囊与对话快捷动作",
  autopilot_card_desc: "仅在当前对话按需挂载，不污染历史记录。",
  surface_chat_active: "对话可用",
  surface_global_inactive: "全局侧栏",
  pace_used_vs_elapsed: "已用 {used}% / 进度 {elapsed}% ({delta}%)",
  pace_proj_days: "预计可用 {days} 天",
  pace_steady_label: "节奏平稳",

  btn_inject_pill: "开启省流胶囊",
  btn_update_pill: "更新省流胶囊",
  btn_clear_pill: "清除胶囊",
  btn_send_compact: "压缩上下文",
  btn_send_weekly_report: "生成周报",
  toast_compact_sent: "已发送 /compact 压缩指令。",
  toast_weekly_report_sent: "已在后台发起周报生成。",
  pill_ui_label: "家庭配额：省流模式",
  pill_tooltip_enabled: "为下条消息挂载省流引导胶囊",
  pill_tooltip_disabled_global: "全局侧栏未绑定对话",
  pill_helper_enabled: "附加到下一条消息，零历史污染。",
  pill_helper_disabled: "全局视图未绑定对话。",

  swarm_tree_card_title: "Swarm 任务树成本",
  swarm_tree_card_desc: "按根会话汇总子代理消耗（仅存本机）。",
  swarm_tree_empty: "暂无 Swarm 任务树记录。",
  swarm_tree_steps: "{n} 步",
  swarm_tree_thinking: "思考 {k}k",
  swarm_tree_compaction: "压缩 {k}k",
  btn_reload_swarm_trees: "刷新成本",

  slot_queue_card_title: "重任务排麦预约",
  slot_queue_card_desc: "大型 /swarm 前先登记时段，减少撞车。",
  slot_queue_empty: "当前无排麦预约。",
  slot_queue_bucket_label: "预约池",
  slot_queue_duration_label: "时长",
  slot_queue_dur_15: "15 分钟",
  slot_queue_dur_30: "30 分钟",
  slot_queue_dur_60: "60 分钟",
  btn_slot_reserve: "登记排麦",
  btn_slot_release: "释放预约",
  btn_slot_reload: "刷新队列",
  slot_queue_own_badge: "我的预约",
  toast_slot_reserved: "已登记排麦预约。",
  toast_slot_released: "已释放排麦预约。",
  toast_grace_sent: "已发送礼貌接力提醒。",

  // Tab 2: NEW Real-Time Family Members, Permissions, Tags, Usage Analysis & Fair Violations
  family_card_title: "家庭成员与共享权限（实时同步）",
  family_card_desc: "全员透明可见：脱敏邮箱、各项权限「有/无」、自定义标签、插件在线状态与防篡改自检。",
  btn_reload_roster: "刷新成员",
  btn_reload_roster_title: "从云端拉取最新成员名册与状态",
  family_empty_unenrolled: "当前为本地离线模式，绑定家庭组后即可实时查看全组成员与权限。",
  family_empty_members: "管理员尚未录入家庭成员，或正在等待首次同步。",
  family_role_admin: "管理员",
  family_role_member: "成员",
  family_perm_yes: "有",
  family_perm_no: "无",
  family_perm_antigravity: "Antigravity AI",
  family_perm_google_one: "Google One 云盘",
  family_perm_youtube: "YouTube Premium",
  family_perm_gemini: "Gemini Pro/Ultra",
  family_perm_play: "Play 家庭媒体库",
  family_status_online: "已安装·在线",
  family_status_idle: "已安装·空闲",
  family_status_offline: "已安装·离线",
  family_status_not_installed: "未安装插件",
  family_integrity_verified: "正常",
  family_integrity_mismatch: "插件被修改",
  family_integrity_state_tampered: "状态篡改",
  family_integrity_hook_suspect: "Hook 异常",
  family_integrity_unknown: "待校验",
  family_usage_window_label: "当前窗口已用",
  family_usage_today_label: "今日步数",
  family_no_tags: "无自定义标签",
  family_unmonitored_banner_ok: "账实一致 · 所有活跃权限席位状态正常",
  family_unmonitored_banner_pending: "待装插件提示（当前池无未归因消耗）",
  family_unmonitored_banner_warn: "用量关联警醒：检测到未归因消耗",
  family_unmonitored_banner_critical: "严重警醒：存在未归因消耗或违规使用",
  family_unmonitored_metrics: "官方已用 {official}% / 插件上报 {reported}% / 未归因 {gap}%",
  family_unmonitored_not_installed_list: "有 Antigravity 权限但未安装插件：{list}",
  family_unmonitored_offline_list: "已安装但离线/自检异常：{list}",
  family_unmonitored_restricted_list: "无权限席位异常触发：{list}",
  family_violations_title: "全组公开公平告警动态",
  family_violations_desc: "无论成员还是无权限管理员，越权使用或插件篡改均对全组透明公示。",
  family_violations_empty: "近期无违规或防篡改告警记录。",
  violation_restricted_attempt: "无权限尝试调用 Antigravity",
  violation_restricted_recorded: "无权限席位产生受限消耗",
  violation_integrity_mismatch: "客户端文件完整性异常",
  violation_state_tamper: "本地策略/状态印章被篡改",
  violation_hook_suspect: "Hook 活性停滞/疑似被禁用",
  toast_roster_loaded: "已刷新家庭成员名册与权限。",

  // Tab 3: Accounts (Zero-bloat, action-only!)
  accounts_live_isolation_badge: "换号实时隔离中",
  accounts_live_hint: "支持对话中途自由切换，切入个人号自动 0 字节隔离。",
  btn_refresh_account: "刷新账号",
  btn_refresh_account_title: "立即读取当前登录账号与最新余量",
  btn_open_menu_guide: "打开账户菜单指引",
  btn_open_menu_guide_title: "查看官方账户菜单切换指引",
  toast_account_menu_guide: "请直接点击 Antigravity 左下角账户/设置图标切换账号，无需关闭当前对话。",
  accounts_card_title: "本机已记录账号",
  accounts_card_desc: "仅保存只读配额快照，绝不读取 OAuth 凭据。",
  accounts_win_5h: "5小时",
  accounts_win_weekly: "周限额",
  accounts_gemini_only: "仅 Gemini",
  accounts_all_pools: "全部池",
  accounts_mask_emails: "隐私遮蔽",
  accounts_show_emails: "完整邮箱",
  accounts_badge_active: "当前登录",
  accounts_badge_family: "家庭共享",
  accounts_badge_restricted: "无权限家庭号",
  accounts_badge_bypass: "个人直通",
  accounts_badge_relogin: "需重登",
  accounts_est_reset: "≈100% 估算重置",
  accounts_synced_at: "同步于 {time}",
  accounts_alias_placeholder: "设置本地别名（≤32字）",
  accounts_alias_edit: "编辑别名",
  accounts_alias_save: "保存别名",
  accounts_alias_cancel: "取消",
  accounts_remove_btn: "移出记录",
  accounts_remove_confirm: "确认移出",
  toast_profile_removed: "已移出本地账号记录。",
  accounts_empty_hint: "切换其他账号后点击「刷新账号」即会自动记录。",
  accounts_personal_note: "非家庭个人号 · 已物理断连（0 字节上传）。",

  // Tab 4: Chat & Votes (Merged cleanly!)
  recon_alert_title: "检测到共享池未归因差额",
  recon_alert_body: "{bucket}：官方已用 {official}% / 插件上报 {reported}% / 未归因 {gap}%。",
  votes_card_title: "临时提额投票",
  votes_card_desc: "仅限有 Antigravity 权限成员投票，过半即生效。",
  votes_empty: "当前无待表决的提额申请。",
  vote_status_pending: "待表决",
  vote_status_approved: "已通过",
  vote_status_rejected: "已拒绝",
  vote_status_withdrawn: "已撤回",
  vote_requester_label: "申请人",
  vote_pool_rem_label: "当前余量",
  vote_quorum_label: "规则",
  vote_quorum_all: "全员过半",
  vote_quorum_active_24h: "24h 活跃过半",
  vote_quorum_online: "在线过半",
  vote_progress_label: "赞成 {approve}/{req} · 反对 {reject}（共 {total} 人）",
  vote_already_voted_approve: "已投赞成",
  vote_already_voted_reject: "已投反对",
  vote_expires_prefix: "到期",
  btn_reload_votes: "刷新投票",
  btn_vote_approve: "同意开放",
  btn_vote_reject: "拒绝",
  btn_vote_withdraw: "撤回申请",
  toast_grant_withdrawn: "已撤回提额申请。",
  btn_open_web_handoff: "打开网页看板链接",
  handoff_hint: "生成 5 分钟一次性免 PIN 网页直达链接。",
  handoff_link_title: "免 PIN 网页直达链接",

  grant_card_title: "发起临时提额",
  grant_card_desc: "用途说明经 AES-256-GCM 本地加密后提交投票。",
  grant_bucket_label: "目标限额池",
  grant_ppm_label: "追加幅度",
  grant_opt_10: "+10% 加额",
  grant_opt_20: "+20% 加额",
  grant_opt_35: "+35% 冲刺",
  grant_opt_50: "+50% 应急",
  grant_reason_label: "加密用途（可选）",
  grant_reason_placeholder: "例如：发版前完成回归验证",
  btn_submit_grant: "提交申请",

  chat_card_title: "家庭加密群聊",
  chat_card_desc: "端到端加密，与网页端实时同步。",
  chat_new_room_placeholder: "新群聊名称",
  btn_create_room: "新建群聊",
  btn_reload_chat: "刷新消息",
  chat_msg_placeholder: "输入端到端加密消息…",
  btn_send_chat: "发送消息",
  btn_send_quota_card: "发配额卡",
  chat_empty_rooms: "暂无群聊，绑定家庭组后可新建。",
  chat_empty_msgs: "当前群聊暂无消息。",
  chat_member_count: "{n} 人",
  chat_quota_card_prefix: "配额快照",
  chat_quota_card_empty: "Antigravity 配额快照",
  chat_diplomacy_title: "快捷沟通话术",
  chat_diplomacy_private: "私聊",
  chat_diplomacy_group: "群内",
  chat_char_count: "{used} / {max}",

  // Tab 5: Sync, Guardrails, Integrity & Collapsible More Diagnostics
  integrity_card_title: "本机插件完整性与安全护栏",
  integrity_card_desc: "实时校验构建清单与本地 DPAPI-HMAC 状态印章，防止文件被修改。",
  integrity_status_ok: "完整有效",
  integrity_status_modified: "检测到本地文件变动",
  integrity_status_unknown: "本地开发构建 / 待生成清单",
  integrity_hash_label: "构建指纹",
  integrity_modified_label: "变动文件",

  guard_credits_locked: "防扣硬锁已开",
  guard_credits_unlocked: "防扣硬锁已关",
  guard_sw_zero_credit_title: "免费池 ≤1% 防扣硬锁",
  guard_sw_zero_credit_hint: "防计划外扣减付费积分 (Zero-Credit-Burn)",
  guard_sw_preflight_title: "/goal 与 /swarm 低配额提醒",
  guard_sw_preflight_hint: "5小时余量低于 {pct}% 时提醒",
  guard_sw_hud_title: "输入框 6 档配额 HUD",
  guard_sw_hud_hint: "可选只读被动 CDP 输入框读数",
  guard_sw_coexist_title: "与 agy-powertools 精简共存",
  guard_sw_coexist_hint: "隐藏重复上下文与速率胶囊",
  guard_sw_local_stats_title: "本地上下文与速率统计",
  guard_sw_local_stats_hint: "仅留存本机，绝不上传",
  guard_sw_sidebar_switcher_title: "左下角悬浮账号切换器",
  guard_sw_sidebar_switcher_hint: "快捷查看本地缓存账号余量",
  guard_sw_vote_popup_title: "提额投票本地轻提醒",
  guard_sw_vote_popup_hint: "收到提额投票时弹出确认",

  privacy_card_title: "零知识隐私边界",
  privacy_card_desc: "12 类敏感信息物理阻断，仅盲化计数与 E2EE 密文出境。",
  privacy_zero_pii_ok: "12/12 零隐私外泄",
  privacy_zero_pii_fail: "审计告警",
  privacy_sync_mode_label: "同步模式",
  privacy_sync_mode_cloud: "Cloudflare E2EE 中心",
  privacy_sync_mode_local: "本地离线",
  privacy_hub_origin_label: "同步地址",
  privacy_hub_none: "未配置",
  privacy_family_label: "家庭组",
  privacy_not_enrolled: "未绑定",
  privacy_blind_id_label: "盲化 ID",
  privacy_local_only_val: "仅本机",
  privacy_device_label: "设备 ID",

  enroll_card_title: "绑定家庭组 (agy-join://)",
  enroll_card_desc: "粘贴加入码自动填充，口令仅存本机 DPAPI。",
  join_pkg_label: "一键加入字符串",
  join_pkg_placeholder: "粘贴 agy-join://v1/...",
  btn_parse_join: "解析填充",
  btn_test_connection: "测试连通",
  toast_join_parsed: "已解析并填充绑定参数。",
  enroll_endpoint_label: "同步接口 (HTTPS)",
  enroll_family_label: "家庭组 UUID",
  enroll_passkey_label: "家庭共享口令（永不出境）",
  btn_show: "显示",
  btn_hide: "隐藏",
  enroll_code_label: "15 分钟一次性绑定码",
  enroll_code_placeholder: "管理员生成的绑定码",
  enroll_device_label: "设备备注（本地加密）",
  enroll_device_placeholder: "例如：书房台式机",
  btn_enroll_submit: "绑定设备",

  // Collapsible More Diagnostics & Ops
  more_ops_title: "更多诊断与运维（磁盘清理 · 外发预览 · 诊断 · 退出抹除）",
  more_ops_badge: "低频工具",

  guard_thresholds_title: "预警阈值与静默时段",
  guard_preflight_pct_label: "低配额提醒 (%)",
  guard_quiet_enabled_label: "启用夜间静默",
  guard_quiet_start_label: "开始 (0–23)",
  guard_quiet_end_label: "结束 (0–23)",
  guard_quiet_cap_label: "静默上限 (%)",
  btn_save_thresholds: "保存阈值",

  covenant_card_title: "家庭公约与 12 个月冷却备忘",
  covenant_join_date_label: "加入日期",
  covenant_paid_through_label: "已付至",
  covenant_cost_share_label: "月均分摊",
  btn_save_lifecycle: "保存备忘",
  covenant_cooldown_active: "12 个月冷却剩余 {days} 天（{date} 解锁）",
  covenant_cooldown_clear: "已满 12 个月，无换组冷却。",
  covenant_renewal_due: "续费提醒：距 {date} 还有 {days} 天。",
  covenant_renewal_overdue: "已超期 {days} 天（{date}）。",
  covenant_renewal_ok: "已付至 {date}（余 {days} 天）。",
  covenant_empty_dates: "选填日期，本地计算冷却与续费提醒。",

  notify_card_title: "外部零隐私通知",
  notify_card_desc: "由管理员在网页端配置 Generic Webhook / Telegram Bot。",
  notify_webhook_badge: "Generic Webhook",
  notify_telegram_badge: "Telegram Bot",

  doctor_card_title: "本机健康体检",
  btn_run_doctor: "运行体检",
  btn_copy_diag_json: "复制诊断",
  doctor_hud_attached: "被动 CDP HUD 已附着 ({n})",
  doctor_hud_detached: "被动 CDP HUD 未附着",
  doctor_sidecar_alive: "Sidecar 运行中",
  doctor_sidecar_offline: "Sidecar 离线",
  doctor_empty_hint: "点击「运行体检」检查本地服务与同步健康。",

  cleanup_card_title: "对话磁盘清理（可逆归档）",
  btn_scan_disk: "扫描磁盘",
  btn_archive_stale: "归档旧会话",
  cleanup_total_label: "总占用",
  cleanup_stale_label: ">30 天旧会话",
  cleanup_over_limit_badge: "超过 2 GiB",
  cleanup_ok_badge: "空间充裕",
  cleanup_empty_hint: "仅标记 archived，绝不删除历史数据。",

  btn_dry_run: "外发报文预览",
  dry_run_title: "试运行预览（POST {path} / {bytes} B / 实发 0 B）",
  dry_run_badge: "Schema 通过",

  audit_card_title: "外发隐私审计日志",
  audit_card_desc: "累计 {bytes} 字节，严格零 PII。",
  btn_reload_audit: "刷新日志",
  btn_open_audit_pane: "侧栏打开",
  btn_copy_audit_json: "复制日志",
  audit_open_pane_fallback: "宿主限制打开外部文件，请查看下方列表。",
  audit_empty_hint: "当前 0 条外发记录。",
  audit_tag_dry_run: "试运行 0B",

  erase_card_title: "退出并抹除密钥",
  erase_card_desc: "清除云端设备并粉碎本机 DPAPI 密钥。",
  btn_arm_erase: "退出并抹除…",
  btn_confirm_erase: "确认粉碎并退出",
  btn_force_local_erase: "仅粉碎本地密钥",
  erase_retry_warning: "远端暂不可达，已保留本地密钥供重试。",
  btn_cancel: "取消",

  // Toasts
  toast_cancelled: "已取消：{reason}",
  toast_standalone_preview: "独立预览模式已更新。",
  toast_standalone_readonly: "请在 Antigravity 内打开面板以执行实时工具。",
  toast_disconnected_error: "未连接到本地 MCP 服务，请点击「重新连接」。",
  toast_tool_error: "服务端工具返回错误。",
  toast_tool_failed: "调用失败：{msg}",
  toast_pill_need_chat: "省流胶囊需在对话或右侧栏中使用。",
  toast_pill_cleared: "已清除省流胶囊。",
  toast_pill_attached: "已挂载省流胶囊至下条消息。",
  toast_pill_error: "挂载失败：{msg}",
  toast_refreshed: "已刷新最新配额与账号状态。",
  toast_policy_updated: "设置已保存。",
  toast_alias_saved: "本地别名已保存。",
  toast_copied: "已复制到剪贴板。",
  toast_copy_failed: "剪贴板受限，请手动复制下方内容。",
  toast_dry_run_ok: "已生成外发试运行预览（实发 0 B）。",
  toast_audit_reloaded: "已刷新审计日志。",
  toast_erase_ok: "密钥已粉碎，已切回本地模式。",
  toast_enrolled_ok: "已绑定家庭中心。",
  toast_vote_ok: "投票已提交：{status}（{approve}/{req}）。",
  toast_chat_sent: "加密消息已发送。",
  toast_handoff_ok: "已生成 5 分钟网页直达链接。",
  mode_local_only_title: "点击前往「绑定与安全」页接入家庭中枢",
  offline_banner_title: "纯本地离线模式 · 绑定家庭中枢解锁协同功能",
  offline_banner_body: "当前仅本地保护免费池与本机统计；成员实时水位、180s 重任务防撞车租约、临时提额投票与 E2EE 群聊需先完成入组绑定。",
  btn_go_to_enroll: "立即去绑定",
  chat_offline_title: "绑定家庭组后启用投票与 E2EE 群聊",
  chat_offline_body: "单窗口临时提额投票、网页控制台免 PIN 跳转及端到端加密群聊需要连接至您的家庭中枢。前往「绑定与安全」页粘贴 agy-join:// 串即可 10 秒完成入组。",
  chat_room_rekey_title: "私密群聊需要重新分发密钥",
  chat_room_rekey_body: "群成员近期发生变更，密钥版本已递增。请由群主或家庭管理员在网页控制台完成重新分发密钥（Rekey）后再发送新消息。",
  upgrade_required_title: "需要升级客户端版本（HTTP 426）",
  upgrade_required_body: "家庭中枢要求最低客户端版本 v{minVer}（当前 v{curVer}）。请运行安装更新脚本或 agy-fc update 升级插件以恢复云同步。",
  auth_revoked_title: "设备凭据已失效或被移除",
  auth_revoked_body: "当前设备已被家庭中枢吊销或重置，云同步已暂停。请前往「绑定与安全」页使用新邀请码重新绑定。",
  btn_clear_tamper_state: "核验并清除误报标记",
  toast_tamper_cleared: "所有清单与状态封签核验通过，已清除历史篡改标记。",
  toast_tamper_still_invalid: "核验未通过：仍存在文件修改或封签不匹配，无法清除。",
  toast_doctor_done: "健康体检完成。",
  toast_disk_scanned: "磁盘扫描完成。",
} as const;

export type I18nKey = keyof typeof ZH_CN_MESSAGES;

const EN_MESSAGES: Record<I18nKey, string> = {
  // Header & Chrome
  app_title: "Family Quota Control",
  updated_prefix: "Updated",
  btn_refresh: "Refresh Quota",
  btn_refreshing: "Syncing",
  btn_refresh_title: "Refresh local quota and family lease state",
  btn_retry_connect: "Reconnect",
  btn_dismiss: "Dismiss",
  btn_copy: "Copy",
  btn_open: "Open",
  lang_switch_aria: "Switch interface language (中文 / English)",
  lang_zh_title: "切换为简体中文",
  lang_en_title: "Switch to English",
  acct_badge_personal: "Personal Solo",
  acct_badge_family: "Family Shared",
  acct_badge_restricted: "Restricted Seat",
  btn_privacy_blur_on: "Blur ON",
  btn_privacy_blur_off: "Privacy Blur",
  btn_privacy_blur_title: "Blur emails, aliases, and chat content",
  theme_auto: "Auto",
  theme_dark: "Dark",
  theme_light: "Light",
  theme_toggle_title: "Switch color theme",
  disconnected_banner_title: "Disconnected from Local MCP Server",
  disconnected_banner_body: "Live backend is offline. Click Reconnect to retry.",
  ws_live_badge: "Live WS",
  sync_error_title: "Cloud Sync Notice",

  // Mode Badges
  mode_local_only: "Local Offline",
  mode_family_e2ee: "Family Shared",
  mode_personal_bypass: "Personal Bypass",
  mode_restricted: "Restricted Seat",
  mode_signed_out: "Signed Out",

  // 5 Streamlined Navigation Tabs
  tab_quota_long: "Quota",
  tab_quota_short: "Quota",
  tab_family_long: "Family",
  tab_family_short: "Team",
  tab_switch_long: "Accounts",
  tab_switch_short: "Accts",
  tab_chat_long: "Chat & Votes",
  tab_chat_short: "Votes",
  tab_privacy_long: "Sync & Safety",
  tab_privacy_short: "Safety",

  // Tab 1: Quota
  lease_alert_title: "Peer Heavy Task Running",
  lease_alert_badge: "180s Lease",
  lease_kind_swarm: "/swarm fan-out",
  lease_kind_goal: "/goal loop",
  lease_kind_interactive: "Interactive",
  lease_burn_per_min: "/min",
  lease_alert_hint: "Another family device is running a heavy task. Staggering is advised.",
  btn_remind_lease: "Remind Free",
  btn_remind_armed: "Armed",
  btn_request_grace: "Polite Handover",

  spike_alert_title: "Rapid Burn Spike",
  spike_alert_body: "{bucket} burned {pct}% in the last 10 minutes.",
  gemini_fallback_title: "Gemini Pool Plentiful",
  btn_copy_status_card: "Copy Status Card",
  btn_copy_status_card_title: "Copy Zero-PII quota summary",
  status_card_copied: "Zero-PII status card copied.",

  pool_gemini_title: "Gemini Pool",
  pool_gemini_desc: "Gemini Pro / Flash & Google models",
  pool_claude_title: "Claude / GPT Pool",
  pool_claude_desc: "Claude Opus / Sonnet, GPT & partner models",
  pool_extra_title: "Additional Dynamic Pools",
  binding_bucket_badge: "Binding",
  unsampled_pct_label: "--% Pending",
  unsampled_hint: "Waiting for local LS sample",
  burn_rate_prefix: "Burn",
  burn_eta_prefix: "ETA",
  burn_eta_mins: "{m} min",
  burn_eta_hours: "{h} hr",
  burn_idle_label: "Low steady",
  btn_remind_reset: "Remind Reset",
  reminder_armed_toast: "Reminder set: {label}.",
  reminder_fired_toast: "Reminder due: {label}.",

  credits_card_title: "Paid AI Credits (Prompt Credits)",
  credits_card_desc: "Tracks paid Prompt Credits separately (Flow excluded).",
  credits_available_label: "Available",
  credits_monthly_label: "Monthly",
  credits_tier_label: "Plan Tier",
  credits_flow_excluded_note: "Flow Credits are permanently excluded.",
  credits_drop_alert_title: "Prompt Credits Drop — Hard Lock Active",
  credits_drop_alert_body: "Zero-Credit-Burn protection engaged to stop further charges.",
  credits_not_available: "Free shared pools only (no paid Prompt Credits).",

  pace_prefix: "7d Pace",
  pace_ahead: "Ahead",
  pace_on_track: "On Track",
  pace_overburn: "Overburn",
  pace_tip_ahead: "Below 7-day linear pace with healthy margin.",
  pace_tip_on_track: "Tracking closely with the 7-day schedule.",
  pace_tip_overburn: "Faster than linear pace; consider Token-Saver Pill.",

  window_5h_label: "5-Hour Limit",
  window_7d_label: "Weekly Limit (7d Rolling)",
  pct_left_suffix: "left",
  rem_used_label: "{rem}% left / {used}% used",
  exact_reset_label: "Resets",
  daily_allowance_label: "Daily budget",
  per_day_suffix: "/day",
  countdown_untouched: "Untouched (full)",
  countdown_elapsed: "Reset due",
  no_flow_note: "Tracks Antigravity limits & Prompt Credits only; never alters your model.",

  floor_bar_title: "My Sub-Budget",
  floor_frozen_badge: "Elastic Frozen (<20%)",
  floor_ceiling_prefix: "Ceiling",
  floor_my_used_prefix: "Used",
  floor_of_cap_suffix: "of cap",
  floor_guaranteed_prefix: "Floor",
  floor_burst_prefix: "Burst",
  floor_grant_suffix: "grant",

  swarm_ctx_card_title: "Local Session & Cache Savings",
  swarm_ctx_local_badge: "Local Only · 0 Egress",
  swarm_ctx_tokens_label: "Context Window",
  swarm_ctx_cache_label: "Cache Hit",
  swarm_ctx_leases_label: "Active Leases",
  swarm_ctx_savings_label: "Cache Savings",
  swarm_ctx_safety_label: "429 / Safety",
  swarm_ctx_safety_clear: "0 events",
  swarm_ctx_safety_detail: "429: {c429} · Safety: {csafe}",
  swarm_ctx_idle_val: "0 active",
  swarm_ctx_not_sampled: "Pending",

  autopilot_card_title: "Token-Saver Pill & Chat Actions",
  autopilot_card_desc: "Attach on demand without polluting chat history.",
  surface_chat_active: "Chat Active",
  surface_global_inactive: "Global Pane",
  pace_used_vs_elapsed: "Used {used}% / {elapsed}% elapsed ({delta}%)",
  pace_proj_days: "Proj. {days}d left",
  pace_steady_label: "Steady",

  btn_inject_pill: "Enable Saver Pill",
  btn_update_pill: "Update Saver Pill",
  btn_clear_pill: "Clear Pill",
  btn_send_compact: "Compact Context",
  btn_send_weekly_report: "Weekly Report",
  toast_compact_sent: "Sent /compact to active chat.",
  toast_weekly_report_sent: "Started background weekly report.",
  pill_ui_label: "Family Quota: Token-Saver Mode",
  pill_tooltip_enabled: "Attach token-saving guidance pill to next message",
  pill_tooltip_disabled_global: "No bound conversation in Global view",
  pill_helper_enabled: "Attaches to next message with live resource link.",
  pill_helper_disabled: "No active conversation in Global view.",

  swarm_tree_card_title: "Swarm Tree Costs",
  swarm_tree_card_desc: "Local root + subagent cost rollups (0 egress).",
  swarm_tree_empty: "No local Swarm tree rollups yet.",
  swarm_tree_steps: "{n} steps",
  swarm_tree_thinking: "Think {k}k",
  swarm_tree_compaction: "Compact {k}k",
  btn_reload_swarm_trees: "Refresh Trees",

  slot_queue_card_title: "Heavy Task Slot Queue",
  slot_queue_card_desc: "Reserve a window before large /swarm runs.",
  slot_queue_empty: "No active slot reservations.",
  slot_queue_bucket_label: "Pool",
  slot_queue_duration_label: "Duration",
  slot_queue_dur_15: "15 min",
  slot_queue_dur_30: "30 min",
  slot_queue_dur_60: "60 min",
  btn_slot_reserve: "Reserve Slot",
  btn_slot_release: "Release Slot",
  btn_slot_reload: "Refresh Queue",
  slot_queue_own_badge: "My Slot",
  toast_slot_reserved: "Slot reservation recorded.",
  toast_slot_released: "Slot reservation released.",
  toast_grace_sent: "Polite handover request sent.",

  // Tab 2: NEW Real-Time Family Members, Permissions, Tags, Usage Analysis & Fair Violations
  family_card_title: "Family Members & Permissions (Live)",
  family_card_desc: "Visible to all members: masked emails, service permissions, tags, live plugin install status, and integrity.",
  btn_reload_roster: "Refresh Roster",
  btn_reload_roster_title: "Fetch latest family roster & live online status",
  family_empty_unenrolled: "Air-gapped local mode. Enroll in a Family Hub to view live family seats & permissions.",
  family_empty_members: "No family members entered by admin yet, or awaiting first sync.",
  family_role_admin: "Admin",
  family_role_member: "Member",
  family_perm_yes: "Yes",
  family_perm_no: "No",
  family_perm_antigravity: "Antigravity AI",
  family_perm_google_one: "Google One",
  family_perm_youtube: "YouTube Premium",
  family_perm_gemini: "Gemini Pro/Ultra",
  family_perm_play: "Play Family Library",
  family_status_online: "Installed · Online",
  family_status_idle: "Installed · Idle",
  family_status_offline: "Installed · Offline",
  family_status_not_installed: "Not Installed",
  family_integrity_verified: "Verified",
  family_integrity_mismatch: "Modified",
  family_integrity_state_tampered: "State Tampered",
  family_integrity_hook_suspect: "Hook Suspect",
  family_integrity_unknown: "Pending",
  family_usage_window_label: "Window Used",
  family_usage_today_label: "Steps Today",
  family_no_tags: "No custom tags",
  family_unmonitored_banner_ok: "Reconciled · All active authorized seats accounted for",
  family_unmonitored_banner_pending: "Pending Plugin Installs (0% unattributed drop)",
  family_unmonitored_banner_warn: "Usage-Linked Alert: Unattributed Pool Consumption",
  family_unmonitored_banner_critical: "Critical Alert: Unattributed Drop or Restricted Usage",
  family_unmonitored_metrics: "Official used {official}% / Plugins reported {reported}% / Unattributed {gap}%",
  family_unmonitored_not_installed_list: "Authorized for Antigravity without plugin: {list}",
  family_unmonitored_offline_list: "Installed but offline / integrity suspect: {list}",
  family_unmonitored_restricted_list: "Restricted seat alerts: {list}",
  family_violations_title: "Public Fair Violation & Integrity Alerts",
  family_violations_desc: "Transparent to all members — unauthorized usage (including restricted admins) and tamper events cannot be hidden.",
  family_violations_empty: "No recent policy violations or tamper alerts.",
  violation_restricted_attempt: "Restricted account attempted Antigravity usage",
  violation_restricted_recorded: "Restricted seat recorded unauthorized usage",
  violation_integrity_mismatch: "Client file integrity mismatch",
  violation_state_tamper: "Local state/policy seal tampered",
  violation_hook_suspect: "Hook heartbeat stalled / suspected bypass",
  toast_roster_loaded: "Family roster and permissions refreshed.",

  // Tab 3: Accounts (Zero-bloat, action-only!)
  accounts_live_isolation_badge: "Live Switch Isolation",
  accounts_live_hint: "Switch freely mid-conversation; personal accounts isolate with 0 egress.",
  btn_refresh_account: "Refresh Account",
  btn_refresh_account_title: "Refresh active account identity & quota now",
  btn_open_menu_guide: "Account Menu Guide",
  btn_open_menu_guide_title: "How to switch via Antigravity official account menu",
  toast_account_menu_guide: "Click Antigravity's bottom-left Account / Settings icon to switch anytime — no need to close chats.",
  accounts_card_title: "Saved Local Accounts",
  accounts_card_desc: "Read-only local quota snapshots; zero OAuth credentials accessed.",
  accounts_win_5h: "5h",
  accounts_win_weekly: "Weekly",
  accounts_gemini_only: "Gemini Only",
  accounts_all_pools: "All Pools",
  accounts_mask_emails: "Mask Emails",
  accounts_show_emails: "Full Emails",
  accounts_badge_active: "Active",
  accounts_badge_family: "Family Shared",
  accounts_badge_restricted: "Restricted Seat",
  accounts_badge_bypass: "Personal Solo",
  accounts_badge_relogin: "Relogin",
  accounts_est_reset: "≈100% est. reset",
  accounts_synced_at: "Synced {time}",
  accounts_alias_placeholder: "Local alias (max 32 chars)",
  accounts_alias_edit: "Edit Alias",
  accounts_alias_save: "Save Alias",
  accounts_alias_cancel: "Cancel",
  accounts_remove_btn: "Remove",
  accounts_remove_confirm: "Confirm Remove",
  toast_profile_removed: "Removed local account record.",
  accounts_empty_hint: "Switch accounts and click Refresh Account to capture local snapshots.",
  accounts_personal_note: "Non-family personal account · 0 bytes uploaded.",

  // Tab 4: Chat & Votes (Merged cleanly!)
  recon_alert_title: "Unattributed Shared Pool Gap",
  recon_alert_body: "{bucket}: Official {official}% / Reported {reported}% / Unattributed {gap}%.",
  votes_card_title: "Temporary Boost Votes",
  votes_card_desc: "Authorized members only; majority approval unlocks boost immediately.",
  votes_empty: "No pending override votes in this window.",
  vote_status_pending: "Pending",
  vote_status_approved: "Approved",
  vote_status_rejected: "Rejected",
  vote_status_withdrawn: "Withdrawn",
  vote_requester_label: "Requester",
  vote_pool_rem_label: "Pool Left",
  vote_quorum_label: "Quorum",
  vote_quorum_all: "All Majority",
  vote_quorum_active_24h: "24h Active",
  vote_quorum_online: "Online Majority",
  vote_progress_label: "Approve {approve}/{req} · Reject {reject} ({total} voters)",
  vote_already_voted_approve: "Voted Approve",
  vote_already_voted_reject: "Voted Reject",
  vote_expires_prefix: "Expires",
  btn_reload_votes: "Refresh Votes",
  btn_vote_approve: "Approve",
  btn_vote_reject: "Reject",
  btn_vote_withdraw: "Withdraw",
  toast_grant_withdrawn: "Override request withdrawn.",
  btn_open_web_handoff: "Open Web Dashboard Link",
  handoff_hint: "Generates a 5-minute single-use PIN-less web claim link.",
  handoff_link_title: "PIN-less Web Claim Link",

  grant_card_title: "Request Quota Boost",
  grant_card_desc: "Encrypted locally with AES-256-GCM before submitting.",
  grant_bucket_label: "Target Pool",
  grant_ppm_label: "Boost Amount",
  grant_opt_10: "+10% Boost",
  grant_opt_20: "+20% Boost",
  grant_opt_35: "+35% Sprint",
  grant_opt_50: "+50% Release",
  grant_reason_label: "Encrypted Note (Optional)",
  grant_reason_placeholder: "e.g. Pre-release regression run",
  btn_submit_grant: "Submit Request",

  chat_card_title: "E2EE Family Group Chat",
  chat_card_desc: "End-to-end encrypted and synced with the Web Dashboard.",
  chat_new_room_placeholder: "New room name",
  btn_create_room: "New Room",
  btn_reload_chat: "Refresh Chat",
  chat_msg_placeholder: "Type an E2EE message…",
  btn_send_chat: "Send Message",
  btn_send_quota_card: "Share Quota",
  chat_empty_rooms: "No rooms yet. Enroll in a Family Hub to create one.",
  chat_empty_msgs: "No messages yet.",
  chat_member_count: "{n} members",
  chat_quota_card_prefix: "Quota Snapshot",
  chat_quota_card_empty: "Antigravity Quota Snapshot",
  chat_diplomacy_title: "Quick Neutral Templates",
  chat_diplomacy_private: "Private",
  chat_diplomacy_group: "Group",
  chat_char_count: "{used} / {max}",

  // Tab 5: Sync, Guardrails, Integrity & Collapsible More Diagnostics
  integrity_card_title: "Local Integrity & Safety Guardrails",
  integrity_card_desc: "Verifies build manifest & DPAPI-HMAC state seal against tampering.",
  integrity_status_ok: "Verified Intact",
  integrity_status_modified: "Local File Changes Detected",
  integrity_status_unknown: "Dev Build / Manifest Pending",
  integrity_hash_label: "Build Hash",
  integrity_modified_label: "Modified",

  guard_credits_locked: "Hard Lock ON",
  guard_credits_unlocked: "Hard Lock OFF",
  guard_sw_zero_credit_title: "Zero-Credit-Burn Lock (<=1%)",
  guard_sw_zero_credit_hint: "Blocks accidental paid credit charges",
  guard_sw_preflight_title: "/goal & /swarm Low-Quota Notice",
  guard_sw_preflight_hint: "Advises when 5h pool drops below {pct}%",
  guard_sw_hud_title: "Composer 6-Tier Quota HUD",
  guard_sw_hud_hint: "Optional passive-CDP composer readout",
  guard_sw_coexist_title: "Powertools Compact Coexist",
  guard_sw_coexist_hint: "Hides duplicate context & speed pills",
  guard_sw_local_stats_title: "Local Context & Speed Stats",
  guard_sw_local_stats_hint: "Strictly on-device, 0 bytes uploaded",
  guard_sw_sidebar_switcher_title: "Sidebar Floating Account Switcher",
  guard_sw_sidebar_switcher_hint: "Quick view of cached local accounts",
  guard_sw_vote_popup_title: "Override Vote Local Popup",
  guard_sw_vote_popup_hint: "Alerts when a family vote needs review",

  privacy_card_title: "Zero-Knowledge Privacy Boundary",
  privacy_card_desc: "12 sensitive categories physically blocked; only blinded counts & E2EE blobs exit.",
  privacy_zero_pii_ok: "12/12 Zero-PII Verified",
  privacy_zero_pii_fail: "Audit Alert",
  privacy_sync_mode_label: "Sync Mode",
  privacy_sync_mode_cloud: "Cloudflare E2EE Hub",
  privacy_sync_mode_local: "Local Offline",
  privacy_hub_origin_label: "Hub Origin",
  privacy_hub_none: "none",
  privacy_family_label: "Family",
  privacy_not_enrolled: "not enrolled",
  privacy_blind_id_label: "Blind ID",
  privacy_local_only_val: "local-only",
  privacy_device_label: "Device",

  enroll_card_title: "Enroll Family Hub (agy-join://)",
  enroll_card_desc: "Paste join string to auto-fill; passkey stays in local DPAPI.",
  join_pkg_label: "Join String",
  join_pkg_placeholder: "Paste agy-join://v1/...",
  btn_parse_join: "Parse & Fill",
  btn_test_connection: "Test Link",
  toast_join_parsed: "Join package parsed and filled.",
  enroll_endpoint_label: "Sync Endpoint (HTTPS)",
  enroll_family_label: "Family UUID",
  enroll_passkey_label: "Family Passkey (Never Uploaded)",
  btn_show: "Show",
  btn_hide: "Hide",
  enroll_code_label: "15-Min One-Time Code",
  enroll_code_placeholder: "Admin enrollment code",
  enroll_device_label: "Device Label (Local E2EE)",
  enroll_device_placeholder: "e.g. Study Workstation",
  btn_enroll_submit: "Enroll Device",

  // Collapsible More Diagnostics & Ops
  more_ops_title: "More Diagnostics & Ops (Disk · Dry-Run · Doctor · Self-Erase)",
  more_ops_badge: "Advanced",

  guard_thresholds_title: "Threshold & Quiet Hours",
  guard_preflight_pct_label: "Low-Quota (%)",
  guard_quiet_enabled_label: "Night Quiet Hours",
  guard_quiet_start_label: "Start (0–23)",
  guard_quiet_end_label: "End (0–23)",
  guard_quiet_cap_label: "Quiet Cap (%)",
  btn_save_thresholds: "Save Thresholds",

  covenant_card_title: "Family Covenant & 12-Month Cooldown",
  covenant_join_date_label: "Join Date",
  covenant_paid_through_label: "Paid Through",
  covenant_cost_share_label: "Monthly Share",
  btn_save_lifecycle: "Save Notes",
  covenant_cooldown_active: "12-mo cooldown: {days}d left ({date})",
  covenant_cooldown_clear: "12+ months elapsed; no cooldown lock.",
  covenant_renewal_due: "Renewal due in {days}d ({date}).",
  covenant_renewal_overdue: "Overdue by {days}d ({date}).",
  covenant_renewal_ok: "Paid through {date} ({days}d left).",
  covenant_empty_dates: "Optional local dates for cooldown & renewal tracking.",

  notify_card_title: "External Zero-PII Notifications",
  notify_card_desc: "Configured by admin on Web: Generic Webhook & Telegram Bot only.",
  notify_webhook_badge: "Generic Webhook",
  notify_telegram_badge: "Telegram Bot",

  doctor_card_title: "Local Health Doctor",
  btn_run_doctor: "Run Doctor",
  btn_copy_diag_json: "Copy Diagnostics",
  doctor_hud_attached: "Passive-CDP HUD Attached ({n})",
  doctor_hud_detached: "Passive-CDP HUD Detached",
  doctor_sidecar_alive: "Sidecar Alive",
  doctor_sidecar_offline: "Sidecar Offline",
  doctor_empty_hint: "Click Run Doctor to check local services and sync health.",

  cleanup_card_title: "Conversations Disk Cleanup (Reversible)",
  btn_scan_disk: "Scan Disk",
  btn_archive_stale: "Archive Stale",
  cleanup_total_label: "Total Size",
  cleanup_stale_label: "Stale (>30d)",
  cleanup_over_limit_badge: "Over 2 GiB",
  cleanup_ok_badge: "Healthy",
  cleanup_empty_hint: "Marks archived only; never deletes data.",

  btn_dry_run: "Preview Outbound",
  dry_run_title: "Dry-Run Preview (POST {path} / {bytes} B / 0 B sent)",
  dry_run_badge: "Schema Passed",

  audit_card_title: "Outbound Privacy Audit Log",
  audit_card_desc: "{bytes} bytes logged; strictly Zero-PII.",
  btn_reload_audit: "Reload Log",
  btn_open_audit_pane: "Open in Pane",
  btn_copy_audit_json: "Copy Audit",
  audit_open_pane_fallback: "Host blocked external file view; inspect table below.",
  audit_empty_hint: "0 outbound packets recorded.",
  audit_tag_dry_run: "DRY-RUN 0B",

  erase_card_title: "Leave & Erase Keys",
  erase_card_desc: "Purges remote device record and shreds local DPAPI keys.",
  btn_arm_erase: "Leave & Erase…",
  btn_confirm_erase: "Confirm Key Shred",
  btn_force_local_erase: "Force Local Shred",
  erase_retry_warning: "Hub unreachable; local vault preserved for retry.",
  btn_cancel: "Cancel",

  // Toasts
  toast_cancelled: "Cancelled: {reason}",
  toast_standalone_preview: "Preview state updated locally.",
  toast_standalone_readonly: "Open inside Antigravity to execute live tools.",
  toast_disconnected_error: "Disconnected from MCP server. Click Reconnect.",
  toast_tool_error: "Server tool returned an error.",
  toast_tool_failed: "Tool call failed: {msg}",
  toast_pill_need_chat: "Saver Pill requires an active chat or side pane.",
  toast_pill_cleared: "Saver Pill cleared.",
  toast_pill_attached: "Saver Pill attached to next message.",
  toast_pill_error: "Unable to attach pill: {msg}",
  toast_refreshed: "Quota & account snapshot refreshed.",
  toast_policy_updated: "Settings saved.",
  toast_alias_saved: "Local alias saved.",
  toast_copied: "Copied to clipboard.",
  toast_copy_failed: "Clipboard blocked; copy from box below.",
  toast_dry_run_ok: "Generated Dry-Run preview (0 bytes sent).",
  toast_audit_reloaded: "Reloaded audit log.",
  toast_erase_ok: "Keys shredded; returned to local mode.",
  toast_enrolled_ok: "Enrolled with Family Hub.",
  toast_vote_ok: "Vote recorded: {status} ({approve}/{req}).",
  toast_chat_sent: "Encrypted message sent.",
  toast_handoff_ok: "Generated 5-minute Web Dashboard link.",
  mode_local_only_title: "Click to open 'Sync & Safety' and connect your Family Hub",
  offline_banner_title: "Local-Only Mode · Connect Family Hub",
  offline_banner_body: "Local free-pool guardrails are active, while family peer heavy-lease visibility, override voting, and E2EE group chat require hub enrollment.",
  btn_go_to_enroll: "Go to Enroll",
  chat_offline_title: "Connect Family Hub for Votes & E2EE Chat",
  chat_offline_body: "Temporary quota override voting, PIN-less Web Dashboard handoff, and end-to-end encrypted group chat require enrolling in your Family Hub. Open 'Sync & Safety' and paste your agy-join:// invite string.",
  chat_room_rekey_title: "Private Room Requires Rekey",
  chat_room_rekey_body: "Room membership recently changed and bumped the key version. Ask the room creator or family admin to rekey this room on the Web Dashboard before sending new messages.",
  upgrade_required_title: "Client Upgrade Required (HTTP 426)",
  upgrade_required_body: "Your Family Hub requires client version v{minVer} or newer (current: v{curVer}). Update the plugin via the release installer or `agy-fc update` to resume cloud sync.",
  auth_revoked_title: "Device Credentials Revoked",
  auth_revoked_body: "This device was revoked or reset by the Family Hub and cloud sync is halted. Open 'Sync & Safety' to re-enroll with a fresh invite code.",
  btn_clear_tamper_state: "Verify & Clear Tamper Flag",
  toast_tamper_cleared: "All manifest and state seals verified cleanly; stale tamper flag cleared.",
  toast_tamper_still_invalid: "Verification failed: modified files or seal mismatches still remain.",
  toast_doctor_done: "Health Doctor completed.",
  toast_disk_scanned: "Disk scan completed.",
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
