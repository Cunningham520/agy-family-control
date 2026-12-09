export type UiLocale = "zh-CN" | "en";

export const DEFAULT_UI_LOCALE: UiLocale = "zh-CN";
export const UI_LOCALE_STORAGE_KEY = "agy_fc_ui_locale";

export function normalizeUiLocale(raw: unknown): UiLocale {
  if (raw === "en" || raw === "en-US" || raw === "en-GB") {
    return "en";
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
  if (norm === "argon-5h") {
    if (compact) return isZh ? "前沿实验 5小时" : "Experimental 5h";
    return isZh
      ? "前沿实验模型 · 5小时限额"
      : "Frontier Experimental · 5-Hour Limit";
  }
  if (norm === "argon-weekly" || norm === "argon-7d") {
    if (compact) return isZh ? "前沿实验 周限额" : "Experimental Weekly";
    return isZh
      ? "前沿实验模型 · 周限额（7天滚动）"
      : "Frontier Experimental · Weekly Limit (7d Rolling)";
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
}

export function getAlertTierMeta(
  remainingPct: number,
  locale: UiLocale,
): AlertTierMeta {
  const clampedRem = Math.min(100, Math.max(0, remainingPct));
  const usedPct = 100 - clampedRem;
  const isZh = locale === "zh-CN";
  if (usedPct >= 100) {
    return {
      level: 6,
      code: "L6",
      color: "#BE123C",
      label: isZh ? "L6 已锁定" : "L6 Locked",
    };
  }
  if (usedPct >= 95) {
    return {
      level: 5,
      code: "L5",
      color: "#EF4444",
      label: isZh ? "L5 危急" : "L5 Critical",
    };
  }
  if (usedPct >= 85) {
    return {
      level: 4,
      code: "L4",
      color: "#F97316",
      label: isZh ? "L4 警戒" : "L4 Warning",
    };
  }
  if (usedPct >= 70) {
    return {
      level: 3,
      code: "L3",
      color: "#EAB308",
      label: isZh ? "L3 留意" : "L3 Notice",
    };
  }
  if (usedPct >= 50) {
    return {
      level: 2,
      code: "L2",
      color: "#0EA5E9",
      label: isZh ? "L2 平稳" : "L2 Steady",
    };
  }
  return {
    level: 1,
    code: "L1",
    color: "#10B981",
    label: isZh ? "L1 充裕" : "L1 Plenty",
  };
}

const ZH_CN_MESSAGES = {
  // Header & Chrome
  app_title: "家庭配额与护栏控制",
  updated_prefix: "更新于",
  btn_refresh: "刷新",
  btn_refreshing: "刷新中",
  btn_refresh_title: "立即刷新本地配额采样与家庭租约状态",
  btn_dismiss: "关闭",
  btn_copy: "复制",
  lang_switch_aria: "切换界面语言 (中文 / English)",
  lang_zh_title: "切换为简体中文（默认）",
  lang_en_title: "Switch interface to English",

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
  tab_privacy_long: "隐私与云同步",
  tab_privacy_short: "隐私",

  // Tab 1: Live Quota & Pace
  lease_alert_title: "防撞车协同租约生效中",
  lease_alert_badge: "180s 租约预警",
  lease_kind_swarm: "/swarm 群智并发",
  lease_kind_goal: "/goal 长循环",
  lease_expires_in: "剩余",
  lease_burn_per_min: "/分钟",
  lease_alert_hint:
    "其他家庭设备正在同一共享池运行重型任务（已匿名隐藏账号）。建议错峰启动并发 /swarm，避免 429 限流。",

  pool_gemini_title: "Gemini 模型",
  pool_gemini_desc: "Gemini 4 Neon、Gemini Pro、Flash 等 Google 模型",
  pool_claude_title: "Claude / GPT 第三方模型",
  pool_claude_desc: "Claude Opus / Sonnet、GPT 等第三方模型",
  pool_extra_title: "其他动态模型限额",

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
  no_flow_note: "仅统计 Antigravity 官方限额，6 档颜色实时警醒，绝不改动所选模型。",

  floor_bar_title: "6 选 N 成员子预算",
  floor_frozen_badge: "弹性已冻结 (<20%)",
  floor_ceiling_prefix: "当前上限",
  floor_my_used_prefix: "我的已用",
  floor_of_cap_suffix: "占个人上限",
  floor_guaranteed_prefix: "保底",
  floor_burst_prefix: "弹性上限",
  floor_grant_suffix: "临时加额",

  swarm_ctx_card_title: "本机会话与协同摘要",
  swarm_ctx_local_badge: "仅本地 · 绝不上传",
  swarm_ctx_tokens_label: "活跃上下文窗口",
  swarm_ctx_cache_label: "前缀缓存命中率",
  swarm_ctx_leases_label: "家庭活跃租约",
  swarm_ctx_idle_val: "0 活跃",
  swarm_ctx_not_sampled: "待采样",

  autopilot_card_title: "7 天匀速领航与省流上下文胶囊",
  autopilot_card_desc:
    "共享池趋紧时，可向下一条对话消息挂载零污染省流胶囊，引导按行读取并收敛子代理开销。",
  surface_chat_active: "当前对话可挂载",
  surface_global_inactive: "全局侧边栏舱",
  pace_used_vs_elapsed: "已用 {used}% / 周进度 {elapsed}% ({delta}%)",
  pace_proj_days: "预计可用 {days} 天",
  pace_steady_label: "节奏平稳",

  btn_inject_pill: "注入省流上下文胶囊",
  btn_update_pill: "更新省流上下文胶囊",
  btn_clear_pill: "清除胶囊",
  pill_ui_label: "家庭配额：省流护航模式",
  pill_tooltip_enabled: "向当前对话的下一条用户消息挂载省流引导胶囊",
  pill_tooltip_disabled_global:
    "全局侧边栏视图未绑定具体对话；请在对话内联卡片或右侧辅助栏中打开以注入",
  pill_helper_enabled: "将以标签胶囊附加至下一条消息，不污染历史轨迹。",
  pill_helper_disabled: "全局舱未绑定活跃对话，已安全禁用。",

  // 6-Tier Legend
  tier_legend_title: "6 档多色警醒刻度",
  tier_l1_name: "L1 充裕",
  tier_l1_range: "剩余 51–100%",
  tier_l2_name: "L2 平稳",
  tier_l2_range: "剩余 31–50%",
  tier_l3_name: "L3 留意",
  tier_l3_range: "剩余 16–30%",
  tier_l4_name: "L4 警戒",
  tier_l4_range: "剩余 6–15%",
  tier_l5_name: "L5 危急",
  tier_l5_range: "剩余 1–5%",
  tier_l6_name: "L6 已锁定",
  tier_l6_range: "剩余 0%",

  // Tab 2: Guardrails, Composer HUD & Majority Voting
  guard_card_title: "警醒护栏、输入框显示与浮层设置",
  guard_card_desc:
    "仅记录 Antigravity 额度并按 6 档颜色实时警醒，绝不替您切换模型。所有输入框与账号明细均严格保存在本机。",
  guard_credits_locked: "0-Token 硬锁已开启",
  guard_credits_unlocked: "防超额硬锁已关闭",
  guard_sw_zero_credit_title: "Antigravity 免费池 ≤1% 防超额硬锁 (Zero-Credit-Burn)",
  guard_sw_zero_credit_hint:
    "免费配额池剩余 ≤ 1% 时触发 0-Token 安全锁止，防止产生计划外超额计费。",
  guard_sw_preflight_title: "/goal 与 /swarm 低配额启动提醒 (<20%)",
  guard_sw_preflight_hint:
    "目标 5 小时限额剩余低于 {pct}% 时弹出使用提醒，由您自主决定是否继续。",
  guard_sw_hud_title: "在 Antigravity 输入框显示 6 档彩色限额（默认开启）",
  guard_sw_hud_hint:
    "在输入框底栏内联展示 Antigravity 彩色限额读数，无边框融入宿主界面。",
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
  vote_progress_label: "已同意 {approve}/{req}（共 {total} 位可投票成员）",
  btn_reload_votes: "刷新投票",
  btn_vote_approve: "同意开放",
  btn_vote_reject: "拒绝",
  btn_open_web_handoff: "生成 5 分钟网页直达链接",
  handoff_hint: "一次性免密链接将于 5 分钟后失效，请复制到浏览器打开。",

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

  // Tab 3: Family Group Chat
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

  // Tab 4: Local Saved Accounts & Windows Compliant Account Switch
  accounts_card_title: "本机已保存账号与额度概览",
  accounts_card_desc:
    "仅读取本地缓存档案（零 OAuth 令牌 / Cookie），窗口到点后离线估算为 ≈100%。",
  accounts_win_5h: "5小时",
  accounts_win_weekly: "周限额",
  accounts_mask_emails: "隐藏邮箱",
  accounts_show_emails: "显示邮箱",
  accounts_badge_active: "当前登录",
  accounts_badge_family: "家庭协同",
  accounts_badge_bypass: "静默直通",
  accounts_badge_relogin: "需重新登录",
  accounts_est_reset: "≈100% 估算重置",
  accounts_alias_placeholder: "设置本地备注名（≤32字）",
  accounts_alias_edit: "编辑备注",
  accounts_alias_save: "保存",
  accounts_alias_cancel: "取消",
  accounts_empty_hint: "尚未缓存其他账号；官方切号并刷新后将自动记录到本地。",
  accounts_personal_note: "非家庭组个人账号，切入后 0 字节上传。",

  switch_card_title: "Windows 合规切号四项实时安全预检",
  switch_card_desc:
    "核验顶层主对话、Swarm/子代理子会话、本地会话文件锁与家庭重型租约，杜绝跨账号串账。",
  switch_badge_safe: "可安全切号",
  switch_badge_hold: "建议暂缓 / 推荐 Tier {tier}",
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
  tier3_sw_hint: "日常保持关闭；即使解锁，检测到任一活跃进程仍会拒绝操作。",

  // Tab 5: Zero-Knowledge Sync & Privacy Audit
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

  enroll_card_title: "Cloudflare 零知识家庭中心绑定 (E2EE)",
  enroll_card_desc:
    "家庭口令仅在本机经 PBKDF2-HMAC-SHA256（600,000 次迭代）派生子密钥并封存至 Win32 凭据管理器 / DPAPI，永不上传。",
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

  dry_run_title: "试运行外发信封预览（POST {path} / {bytes} B / 实际发送 0 B）",
  dry_run_badge: "闭合 Schema 已通过",

  audit_card_title: "本机外发隐私审计日志 (outbound-audit.jsonl)",
  audit_card_desc:
    "所有真实外发与试运行报文均记录于 %LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl（累计 {bytes} 字节）。",
  btn_reload_audit: "刷新日志",
  audit_empty_hint:
    "当前尚无任何外发记录（100% 纯本地离线）。可点击上方「零网络试运行预览」查看严格闭合的外发信封结构。",
  audit_tag_dry_run: "试运行 0B",

  erase_card_title: "远端抹除并退出家庭组（密码学粉碎）",
  erase_card_desc:
    "使用本机 Ed25519 私钥签名清除云端设备记录，并销毁本机 Win32 DPAPI 根密钥，使历史密文不可逆失效。",
  btn_arm_erase: "远端抹除并退出家庭组…",
  btn_confirm_erase: "确认永久粉碎密钥并退出",
  btn_cancel: "取消",
  erase_footer_hint: "执行后立即返回纯本地离线模式。",

  // Toasts & Status Feedback
  toast_cancelled: "操作已取消：{reason}",
  toast_standalone_preview: "当前处于独立预览模式，已在本地模拟状态；请在 Antigravity 内打开以连接实时 MCP 工具。",
  toast_standalone_readonly: "当前处于独立预览模式，请在 Antigravity 内打开面板以执行实时服务端调用。",
  toast_tool_error: "服务端工具返回错误。",
  toast_tool_failed: "工具调用失败：{msg}",
  toast_pill_need_chat: "省流上下文胶囊需要绑定活跃对话（全局侧边栏舱内不可用）。",
  toast_pill_cleared: "已清除省流上下文胶囊。",
  toast_pill_attached: "已将省流上下文胶囊挂载至下一条对话消息。",
  toast_pill_error: "更新模型上下文失败：{msg}",
  toast_refreshed: "实时配额与护栏快照已刷新。",
  toast_policy_updated: "已保存本机策略设置。",
  toast_alias_saved: "已更新本地账号备注名。",
  toast_copied: "已复制到剪贴板。",
  toast_switch_checked: "已完成 Windows 合规切号四项实时预检。",
  toast_dry_run_ok: "已生成零网络试运行脉冲信封（实际发送 0 字节）。",
  toast_audit_reloaded: "已刷新本机外发审计日志。",
  toast_erase_ok: "密码学粉碎完成，已切回纯本地离线模式。",
  toast_enrolled_ok: "已成功绑定 Cloudflare 零知识家庭中心。",
  toast_vote_ok: "已提交签名投票：{status}（{approve}/{req}）。",
  toast_chat_sent: "端到端加密消息已发送。",
  toast_handoff_ok: "已生成 5 分钟一次性网页直达链接。",
} as const;

export type I18nKey = keyof typeof ZH_CN_MESSAGES;

const EN_MESSAGES: Record<I18nKey, string> = {
  // Header & Chrome
  app_title: "Family Quota & Guardrail Control",
  updated_prefix: "Updated",
  btn_refresh: "Refresh",
  btn_refreshing: "Refreshing",
  btn_refresh_title: "Refresh local quota sample and family lease telemetry",
  btn_dismiss: "Dismiss",
  btn_copy: "Copy",
  lang_switch_aria: "Switch interface language (中文 / English)",
  lang_zh_title: "切换为简体中文（默认）",
  lang_en_title: "Switch interface to English",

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
  tab_privacy_long: "Sync & Privacy",
  tab_privacy_short: "Privacy",

  // Tab 1: Live Quota & Pace
  lease_alert_title: "Active Anti-Collision Pool Lease",
  lease_alert_badge: "180s Lease Alert",
  lease_kind_swarm: "/swarm fan-out",
  lease_kind_goal: "/goal loop",
  lease_expires_in: "left",
  lease_burn_per_min: "/min",
  lease_alert_hint:
    "Another family device is running a heavy workload on this shared pool (account identity hidden). Stagger concurrent /swarm launches to avoid 429 limits.",

  pool_gemini_title: "Gemini Models",
  pool_gemini_desc: "Gemini 4 Neon, Gemini Pro, Flash & Google models",
  pool_claude_title: "Claude / GPT Third-Party Models",
  pool_claude_desc: "Claude Opus / Sonnet, GPT & third-party models",
  pool_extra_title: "Additional Dynamic Model Limits",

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
  no_flow_note: "Tracks Antigravity quota only with 6-tier color alerts; never alters your selected model.",

  floor_bar_title: "6-Choose-N Member Sub-Budget",
  floor_frozen_badge: "Elastic Frozen (<20%)",
  floor_ceiling_prefix: "Ceiling",
  floor_my_used_prefix: "My used",
  floor_of_cap_suffix: "of cap",
  floor_guaranteed_prefix: "Floor",
  floor_burst_prefix: "Burst cap",
  floor_grant_suffix: "grant",

  swarm_ctx_card_title: "Local Session & Coordination Summary",
  swarm_ctx_local_badge: "Local Only · 0 Egress",
  swarm_ctx_tokens_label: "Active Context Window",
  swarm_ctx_cache_label: "Prefix Cache Hit Ratio",
  swarm_ctx_leases_label: "Active Family Leases",
  swarm_ctx_idle_val: "0 active",
  swarm_ctx_not_sampled: "Pending",

  autopilot_card_title: "7-Day Pace Autopilot & Token-Saver Context Pill",
  autopilot_card_desc:
    "Attach a zero-pollution steering pill to your next prompt when shared family pools tighten.",
  surface_chat_active: "Chat Surface Active",
  surface_global_inactive: "Global Sidebar Cabin",
  pace_used_vs_elapsed: "Used {used}% / {elapsed}% elapsed ({delta}%)",
  pace_proj_days: "Proj. {days}d left",
  pace_steady_label: "Steady",

  btn_inject_pill: "Inject Token-Saving Context Pill",
  btn_update_pill: "Update Token-Saving Context Pill",
  btn_clear_pill: "Clear Pill",
  pill_ui_label: "Family Quota: Token-Saver Mode",
  pill_tooltip_enabled: "Attach concise token-saving guidance pill to your next turn",
  pill_tooltip_disabled_global:
    "Unavailable in Global Sidebar Cabin; open inside a conversation or right side pane to attach",
  pill_helper_enabled: "Attaches as a labeled pill on your next prompt without polluting trajectory.",
  pill_helper_disabled: "No bound conversation in Global View; disabled cleanly.",

  // 6-Tier Legend
  tier_legend_title: "6-Tier Color Alert Scale",
  tier_l1_name: "L1 Plenty",
  tier_l1_range: "51–100% left",
  tier_l2_name: "L2 Steady",
  tier_l2_range: "31–50% left",
  tier_l3_name: "L3 Notice",
  tier_l3_range: "16–30% left",
  tier_l4_name: "L4 Warning",
  tier_l4_range: "6–15% left",
  tier_l5_name: "L5 Critical",
  tier_l5_range: "1–5% left",
  tier_l6_name: "L6 Locked",
  tier_l6_range: "0% left",

  // Tab 2: Guardrails, Composer HUD & Majority Voting
  guard_card_title: "Alerts, Composer HUD & Switcher Controls",
  guard_card_desc:
    "Monitors Antigravity quota only using the 6-tier color scale and never changes your chosen model. Composer and account details remain strictly on-device.",
  guard_credits_locked: "0-Token Lock ON",
  guard_credits_unlocked: "Hard Lock OFF",
  guard_sw_zero_credit_title: "Zero-Credit-Burn Hard Lock (<=1% Free Pool)",
  guard_sw_zero_credit_hint:
    "Engages a 0-Token safety lock at <= 1% remaining free quota to prevent accidental overage charges.",
  guard_sw_preflight_title: "/goal & /swarm Low-Quota Advisory (<20%)",
  guard_sw_preflight_hint:
    "Shows an advisory notice when the target 5-hour limit falls below {pct}% remaining.",
  guard_sw_hud_title: "Show 6-Tier Quota Readout in Composer (Default ON)",
  guard_sw_hud_hint:
    "Renders a borderless inline colored Antigravity quota readout inside the composer footer bar.",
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
  vote_progress_label: "{approve}/{req} approvals ({total} eligible voters)",
  btn_reload_votes: "Refresh Votes",
  btn_vote_approve: "Approve",
  btn_vote_reject: "Reject",
  btn_open_web_handoff: "Generate 5-Min Web Link",
  handoff_hint: "Single-use passwordless link expires in 5 minutes; copy and open in your browser.",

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

  // Tab 3: Family Group Chat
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

  // Tab 4: Local Saved Accounts & Windows Compliant Account Switch
  accounts_card_title: "Saved Local Accounts & Quota Overview",
  accounts_card_desc:
    "Reads strictly local cached profiles (zero OAuth tokens or cookies); elapsed windows estimate ≈100%.",
  accounts_win_5h: "5-Hour",
  accounts_win_weekly: "Weekly",
  accounts_mask_emails: "Mask Emails",
  accounts_show_emails: "Show Emails",
  accounts_badge_active: "Active",
  accounts_badge_family: "Family Sync",
  accounts_badge_bypass: "Silent Bypass",
  accounts_badge_relogin: "Relogin Needed",
  accounts_est_reset: "≈100% est. reset",
  accounts_alias_placeholder: "Local alias (max 32 chars)",
  accounts_alias_edit: "Edit alias",
  accounts_alias_save: "Save",
  accounts_alias_cancel: "Cancel",
  accounts_empty_hint: "No additional cached accounts yet. Official switches are captured locally after refresh.",
  accounts_personal_note: "Non-family personal account; 0 bytes uploaded while active.",

  switch_card_title: "Windows Compliant Switch Safety Pre-Flight",
  switch_card_desc:
    "Verifies top conversations, Swarm/subagent child trees, presence locks, and peer leases to prevent cross-account bleed.",
  switch_badge_safe: "Safe to Switch",
  switch_badge_hold: "Hold / Tier {tier}",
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
  switch_blockers_title: "Active Pre-Flight Blockers",

  tier1_title: "Tier 1 · Official Sign-Out / Sign-In",
  tier1_badge: "Recommended",
  tier1_desc:
    "Zero file tampering. Once all 4 checks read Clear, use Antigravity's official Account menu to sign out and back in. Personal accounts enter 0-second Silent Bypass.",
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
  tier3_sw_hint: "Keep OFF for daily usage. Any live Antigravity process strictly aborts cold operations.",

  // Tab 5: Zero-Knowledge Sync & Privacy Audit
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

  enroll_card_title: "Cloudflare E2EE Family Hub Enrollment",
  enroll_card_desc:
    "Your passkey derives subkeys locally via PBKDF2-HMAC-SHA256 (600,000 iter) and seals exclusively in Win32 Credential Manager / DPAPI.",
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

  dry_run_title: "Dry-Run Envelope Preview (POST {path} / {bytes} B / 0 B sent)",
  dry_run_badge: "Strict Schema Passed",

  audit_card_title: "Outbound Privacy Audit Log (outbound-audit.jsonl)",
  audit_card_desc:
    "Every live or dry-run packet is logged to %LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl ({bytes} bytes total).",
  btn_reload_audit: "Reload Log",
  audit_empty_hint:
    "0 outbound packets recorded yet (100% air-gapped). Click \"Preview Dry-Run Pulse\" above to inspect the closed envelope schema.",
  audit_tag_dry_run: "DRY-RUN 0B",

  erase_card_title: "Cryptographic Self-Erase & Leave Family",
  erase_card_desc:
    "Sends an Ed25519-signed delete request to purge the remote device record and permanently destroys local Win32 DPAPI root keys.",
  btn_arm_erase: "Cryptographic Self-Erase & Leave…",
  btn_confirm_erase: "Confirm Permanent Key Shred & Leave",
  btn_cancel: "Cancel",
  erase_footer_hint: "Immediately returns the plugin to Air-Gapped Local Mode.",

  // Toasts & Status Feedback
  toast_cancelled: "Operation cancelled: {reason}",
  toast_standalone_preview: "Standalone preview updated locally; open inside Antigravity for live MCP tools.",
  toast_standalone_readonly: "Standalone preview active; open inside Antigravity to run live server tools.",
  toast_tool_error: "Server tool returned an error.",
  toast_tool_failed: "Tool call failed: {msg}",
  toast_pill_need_chat: "Context pills require an active conversation (unavailable in Global Sidebar Cabin).",
  toast_pill_cleared: "Cleared Token-Saving Context Pill.",
  toast_pill_attached: "Attached Token-Saving Context Pill to your next message.",
  toast_pill_error: "Unable to update model context: {msg}",
  toast_refreshed: "Quota and guardrail snapshot refreshed.",
  toast_policy_updated: "Local policy preference saved.",
  toast_alias_saved: "Local account alias updated.",
  toast_copied: "Copied to clipboard.",
  toast_switch_checked: "Completed Windows switch safety pre-flight.",
  toast_dry_run_ok: "Generated verified Dry-Run pulse envelope (0 network bytes sent).",
  toast_audit_reloaded: "Reloaded local outbound-audit.jsonl log.",
  toast_erase_ok: "Cryptographic Self-Erase complete; returned to local air-gapped mode.",
  toast_enrolled_ok: "Enrolled with Cloudflare E2EE Family Hub.",
  toast_vote_ok: "Signed vote recorded: {status} ({approve}/{req}).",
  toast_chat_sent: "End-to-end encrypted message sent.",
  toast_handoff_ok: "Generated 5-minute single-use Web Dashboard link.",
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
