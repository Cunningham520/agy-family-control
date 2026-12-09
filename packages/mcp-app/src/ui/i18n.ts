export type UiLocale = "zh-CN" | "en";

export const DEFAULT_UI_LOCALE: UiLocale = "zh-CN";
export const UI_LOCALE_STORAGE_KEY = "agy_fc_ui_locale";

export function normalizeUiLocale(raw: unknown): UiLocale {
  if (raw === "en" || raw === "en-US" || raw === "en-GB") {
    return "en";
  }
  return "zh-CN";
}

const ZH_CN_MESSAGES = {
  // Header & Chrome
  app_title: "家庭配额与护栏控制",
  updated_prefix: "更新于",
  btn_refresh: "刷新",
  btn_refreshing: "刷新中...",
  btn_refresh_title: "立即刷新本地配额采样与家庭租约状态",
  btn_dismiss: "关闭",
  lang_switch_aria: "切换界面语言 (中文 / English)",
  lang_zh_title: "切换为简体中文（默认）",
  lang_en_title: "Switch interface to English",

  // Mode Badges
  mode_local_only: "纯本地离线模式",
  mode_family_e2ee: "家庭端到端加密协同",
  mode_personal_bypass: "私人号静默直通",
  mode_restricted: "受限零配额",
  mode_signed_out: "未登录待机",

  // Navigation Tabs (Long & Short for compact aux_pane)
  tab_quota_long: "实时配额",
  tab_quota_short: "配额",
  tab_guardrails_long: "预算护栏",
  tab_guardrails_short: "护栏",
  tab_switch_long: "合规切号",
  tab_switch_short: "切号",
  tab_privacy_long: "隐私与云同步",
  tab_privacy_short: "隐私",

  // Tab 1: Live Quota & Pace
  lease_alert_title: "检测到家庭共享池活跃高负载租约",
  lease_alert_badge: "防撞车预警",
  lease_kind_swarm: "/swarm 群智并发",
  lease_kind_goal: "/goal 自动长循环",
  lease_expires_in: "租约剩余",
  lease_burn_per_min: "/分钟",
  lease_alert_hint:
    "家庭组其他设备正在共享池运行重型任务。建议暂缓在同一模型池并发启动多代理 /swarm，避免触发 429 限流。",

  pool_gemini_title: "Gemini 模型池 (5h & 7d)",
  pool_gemini_desc: "Gemini 2.5 Pro 与 Flash 家庭共享配额桶",
  pool_claude_title: "Claude 与第三方模型池 (5h & 7d)",
  pool_claude_desc: "Claude Sonnet / Opus 及第三方模型共享配额桶",
  pool_extra_title: "其他动态模型配额桶",

  pace_prefix: "7天领航:",
  pace_ahead: "余量充裕",
  pace_on_track: "匀速正常",
  pace_overburn: "消耗过快",
  pace_tip_ahead: "当前消耗低于 7 天线性进度，余量充裕，可正常开展开发任务。",
  pace_tip_on_track: "消耗速度与 7 天周期基本同步，保持当前节奏即可平稳过渡到重置日。",
  pace_tip_overburn: "消耗速度明显快于 7 天线性预算，建议挂载下方「省流胶囊」或切换充裕模型池。",

  window_5h_label: "5小时窗口",
  window_7d_label: "7天周窗口",
  window_generic_label: "周期",
  pct_left_suffix: "剩余",
  resets_in_label: "距重置",
  likely_reset_label: "窗口已到点",
  daily_allowance_label: "日均可用",
  per_day_suffix: "/天",
  countdown_untouched: "未使用 (满额)",
  countdown_elapsed: "已到重置点 · 待 RPC 确认",

  floor_bar_title: "6 选 N 成员子预算与公共弹性池",
  floor_frozen_badge: "弹性池已冻结 (总池 <20%)",
  floor_ceiling_prefix: "当前上限",
  floor_my_used_prefix: "我的已用:",
  floor_of_cap_suffix: "占个人上限",
  floor_guaranteed_prefix: "保底",
  floor_burst_prefix: "弹性上限",
  floor_grant_suffix: "临时加额",

  swarm_ctx_card_title: "本机会话与 Swarm 全树上下文概览",
  swarm_ctx_tokens_label: "当前活跃上下文窗口",
  swarm_ctx_cache_label: "前缀缓存命中率",
  swarm_ctx_leases_label: "家庭活跃协同租约",
  swarm_ctx_idle_val: "无活跃重型租约",
  swarm_ctx_not_sampled: "待采样",

  autopilot_card_title: "7 天匀速领航与一键省流胶囊",
  autopilot_card_desc:
    "当共享池趋紧时，可向下一条对话消息挂载零污染「省流上下文胶囊」，引导模型精准按行读取并收敛子代理开销。",
  surface_chat_active: "当前对话表面可挂载",
  surface_global_inactive: "全局侧边栏舱 (无活跃对话)",
  pace_used_vs_elapsed: "已消耗 {used}% · 周进度 {elapsed}% ({delta}%)",
  pace_proj_days: "预计可用 {days} 天",
  pace_steady_label: "节奏平稳",

  btn_inject_pill: "注入省流上下文胶囊",
  btn_update_pill: "更新省流上下文胶囊",
  btn_clear_pill: "清除胶囊",
  pill_ui_label: "家庭配额：省流护航模式",
  pill_tooltip_enabled: "向当前对话的下一条用户消息挂载精简省流引导胶囊",
  pill_tooltip_disabled_global:
    "全局侧边栏视图无绑定活跃对话；请在对话内联卡片或右侧常驻面板中打开以注入省流胶囊",
  pill_helper_enabled: "将以可视化标签胶囊附加至您的下一条消息，不污染历史轨迹。",
  pill_helper_disabled: "全局舱视图下已安全禁用（无关联会话上下文，零异常抛出）。",

  // Tab 2: Guardrails & AI Credits Lock
  guard_card_title: "0-Token 生命周期护栏与付费 AI Credits 硬锁",
  guard_card_desc:
    "在每轮对话起点 (invocationNum === 0) 以 <20ms 本地热路径同步执行，绝不中途打断正在写文件的工具链。",
  guard_credits_locked: "付费积分已锁定保护",
  guard_credits_unlocked: "付费积分锁已关闭",
  guard_tier_label: "当前账号等级:",
  guard_tier_standard: "标准版",
  guard_credits_summary: "Prompt 积分: {prompt} · Flow 积分: {flow}",

  guard_sw_zero_credit_title: "付费 AI Credits 防扣硬锁 (Zero-Credit-Burn)",
  guard_sw_zero_credit_hint:
    "当免费配额桶剩余不足 ≤ 1% 时立即触发 0-Token 安全拦截，防止系统静默回退扣减账户付费 Prompt / Flow Credits。",
  guard_sw_preflight_title: "/goal 与 /swarm 低配额启动预检 (<20%)",
  guard_sw_preflight_hint:
    "当目标 5h 模型池可用余量低于 {pct}% 时拦截新建无人值守长任务，避免运行中途遭遇 429 断流。",
  guard_sw_downgrade_title: "子代理自动降档省流 (PreToolUse Overwrite)",
  guard_sw_downgrade_hint:
    "当共享配额进入省流区间 (剩余 ≤ {pct}%) 时，自动通过原生 overwrite.model 将派生的子代理无感切换为经济主力模型。",
  guard_fallback_label: "自动降档目标模型 (PreToolUse overwrite.model)",
  guard_thresholds_strip:
    "四级护栏水位：80% 零上下文温和提醒 · 95% 冲刺收尾预警 · 100% 新轮次起点 0-Token 拦截 · 105% 长循环硬保险丝",

  grant_card_title: "一键申请本周期临时提额",
  grant_card_desc:
    "向家庭管理员申请当前重置窗口内的单次弹性加额；可选备注在出境前由本机 AES-256-GCM 端到端加密 (grant_note AAD)。",
  grant_bucket_label: "目标配额桶",
  grant_ppm_label: "申请临时追加额度",
  grant_opt_10: "+10% 窗口加额 (100,000 PPM)",
  grant_opt_20: "+20% 窗口加额 (200,000 PPM)",
  grant_opt_35: "+35% 冲刺加额 (350,000 PPM)",
  grant_opt_50: "+50% 发版应急加额 (500,000 PPM)",
  grant_reason_label: "致家庭管理员的可选备注 (出境前本地端到端加密)",
  grant_reason_placeholder: "例如：今晚 18:00 前需跑完里程碑集成回归测试",
  btn_submit_grant: "申请本周期临时提额",

  // Tab 3: Windows Compliant Account Switch (Tier 1-3)
  switch_card_title: "Windows 合规切号四项实时安全预检",
  switch_card_desc:
    "联合核验顶层活跃会话、Swarm/子代理子会话树、本地会话文件锁与家庭租约，配合 canRecordQuota 杜绝跨账号串账。",
  switch_badge_safe: "可安全切号",
  switch_badge_hold: "建议暂缓 · 推荐方案 T{tier}",
  btn_recheck: "重新检测",
  check_top_conv: "顶层会话全部空闲",
  check_top_conv_detail: "运行中顶层会话 (RUN_STATE_RUNNING) = {n}",
  check_child_conv: "Swarm/子代理子会话空闲",
  check_child_conv_detail: "运行中子代理/群智会话 = {n}",
  check_presence_lock: "本地会话文件锁已释放",
  check_presence_lock_detail: "活跃 presence/*.lock 文件锁 = {n}",
  check_family_lease: "家庭共享池无他人重型租约",
  check_family_lease_detail: "家庭同伴活跃 /swarm 租约 = {n}",
  check_status_clear: "空闲就绪",
  check_status_busy: "忙碌中",
  switch_blockers_title: "当前切号阻塞项提示",

  tier1_title: "方案一 (Tier 1) · 官方安全登出重登向导",
  tier1_badge: "首选推荐",
  tier1_desc:
    "零文件篡改、零封号风险。确认上方四项指标均为「空闲就绪」后，在 Antigravity 官方账户菜单点击 Sign Out 并重新登录目标账号。若切入非家庭组个人账号，插件将在 0 秒内自动进入「私人号静默直通」（0 网络发包、0 账单归集）。",
  tier2_title: "方案二 (Tier 2) · Windows 独立系统账户 / WSL2 真并发双开",
  tier2_badge: "真并发零冲突",
  tier2_desc:
    "需要家庭共享号与个人账号同时在线工作？请使用第二个 Windows 10/11 本地系统用户（Win + L 快速切换）或独立 WSL2 发行版环境，使两侧拥有物理隔离的 %APPDATA%、state.vscdb 与 Language Server 守护进程。",
  tier3_title: "方案三 (Tier 3) · 纯本地全进程排空冷切说明（默认锁定关闭）",
  tier3_desc:
    "在 Antigravity.exe 或 language_server_windows_x64.exe 存活期间热替换 state.vscdb 或浏览器凭据会导致 SQLite WAL 损坏与跨账号配额串账（Chimera 状态）。任何冷归档操作均强制要求 tasklist === 0 全进程排空。",
  tier3_unlocked: "已解锁",
  tier3_locked: "默认锁定",
  tier3_sw_title: "启用 Tier 3 全进程排空冷备份校验开关",
  tier3_sw_hint: "日常使用请保持关闭；即使开启，只要检测到任一 Antigravity 进程存活也会自动拒绝冷切换。",

  // Tab 4: Zero-Knowledge Sync & Privacy Audit
  privacy_card_title: "四层零知识同步态势与 Win32 DPAPI 本机保险箱",
  privacy_card_desc:
    "提示词正文、代码 Diff、工作区路径、明文/半掩码邮箱、OAuth 令牌、系统用户名、IP 与原始会话 UUID 均由 12 类禁传闭合 Zod Schema 物理阻断。",
  privacy_zero_pii_ok: "12/12 类零隐私外泄已验证",
  privacy_zero_pii_fail: "审计告警",
  privacy_sync_mode_label: "当前同步运行模式",
  privacy_sync_mode_cloud: "Cloudflare 端到端加密中心",
  privacy_sync_mode_local: "纯本地离线隔离 (0 字节出境)",
  privacy_hub_origin_label: "同步中心域名:",
  privacy_hub_none: "未配置 (纯离线)",
  privacy_family_label: "家庭组:",
  privacy_not_enrolled: "未绑定",
  privacy_identity_label: "不可逆盲化身份与设备标识",
  privacy_blind_id_label: "盲化账号 ID:",
  privacy_local_only_val: "仅限本机",
  privacy_device_label: "设备标识:",

  enroll_card_title: "Cloudflare 零知识家庭中心绑定向导 (E2EE)",
  enroll_card_desc:
    "家庭共享口令仅在本机经 PBKDF2-HMAC-SHA256 (600,000 次迭代) 派生子密钥并封存至 Windows 凭据管理器 / CurrentUser DPAPI，绝不发往网络。",
  enroll_endpoint_label: "Agent 同步接口地址 (仅限 HTTPS)",
  enroll_family_label: "家庭组 UUID (Family ID)",
  enroll_passkey_label: "家庭共享口令 (本机 DPAPI 封存 · 永不出境)",
  btn_show: "显示",
  btn_hide: "隐藏",
  enroll_code_label: "15 分钟一次性设备绑定码",
  enroll_code_placeholder: "家庭管理员生成的一次性绑定码",
  enroll_device_label: "可选设备友好备注 (出境前本地 AES-256-GCM 加密)",
  enroll_device_placeholder: "例如：书房台式开发机",
  btn_dry_run: "零网络试运行预览 (Dry-Run)",
  btn_enroll_submit: "封存 DPAPI 密钥并绑定设备",

  dry_run_title: "试运行外发报文预览 (POST {path} · {bytes} 字节 · 实际网络发送 0 字节)",
  dry_run_badge: "严格闭合 Schema 已通过",

  audit_card_title: "本机外发隐私审计日志检视器 (outbound-audit.jsonl)",
  audit_card_desc:
    "每一条真实外发或试运行报文均透明记录于 %LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl（累计 {bytes} 字节）。",
  btn_reload_audit: "刷新日志",
  audit_empty_hint:
    "当前尚无任何外发报文记录（100% 纯本地离线运行）。您可点击上方「零网络试运行预览 (Dry-Run)」检视精确的闭合外发信封格式。",
  audit_tag_dry_run: "试运行 (0 网络外发)",

  erase_card_title: "一键远端抹除并退出家庭组 (密码学粉碎)",
  erase_card_desc:
    "使用本机 Ed25519 私钥签名发送 DELETE /api/v1/agent/self-erase 原子清除云端设备记录，并彻底销毁本机 Win32 CredMan / DPAPI 根密钥，对历史密文实现不可逆密码学粉碎。",
  btn_arm_erase: "一键远端抹除并退出家庭组...",
  btn_confirm_erase: "确认永久密码学粉碎并退出家庭组",
  btn_cancel: "取消",
  erase_footer_hint: "执行后插件将立即回到 100% 纯本地离线隔离模式。",

  // Toasts & Status Feedback
  toast_cancelled: "操作已取消: {reason}",
  toast_standalone_preview: "当前处于独立预览模式 —— 请在 Antigravity 内打开面板以调用实时本地 MCP 工具。",
  toast_tool_error: "服务端工具返回错误。",
  toast_tool_failed: "工具调用失败: {msg}",
  toast_pill_need_chat: "省流上下文胶囊需要绑定活跃会话（全局侧边栏舱内不可用）。",
  toast_pill_cleared: "已从下一条对话消息移除省流上下文胶囊。",
  toast_pill_attached: "已将「省流上下文胶囊」挂载至您的下一条对话消息。",
  toast_pill_error: "更新模型上下文失败: {msg}",
  toast_refreshed: "实时配额与护栏快照已刷新。",
  toast_policy_updated: "已保存本地护栏策略 ({key})。",
  toast_model_updated: "已将子代理自动降档目标模型更新为 {model}。",
  toast_switch_checked: "已完成 Windows 合规切号四项实时预检。",
  toast_dry_run_ok: "已生成零网络试运行脉冲报文预览（实际发送 0 字节）。",
  toast_audit_reloaded: "已重新加载本机 outbound-audit.jsonl 审计记录。",
  toast_erase_ok: "密码学粉碎已完成：本机 Win32 CredMan/DPAPI 密钥已销毁，已切回纯本地离线模式。",
  toast_enrolled_ok: "已成功绑定 Cloudflare 零知识家庭中心，子密钥已安全封存于 Win32 DPAPI。",
} as const;

export type I18nKey = keyof typeof ZH_CN_MESSAGES;

const EN_MESSAGES: Record<I18nKey, string> = {
  // Header & Chrome
  app_title: "Family Quota & Guardrail Control",
  updated_prefix: "Updated",
  btn_refresh: "Refresh",
  btn_refreshing: "Refreshing...",
  btn_refresh_title: "Refresh local quota sample and family lease telemetry",
  btn_dismiss: "Dismiss",
  lang_switch_aria: "Switch interface language (中文 / English)",
  lang_zh_title: "切换为简体中文（默认）",
  lang_en_title: "Switch interface to English",

  // Mode Badges
  mode_local_only: "Air-Gapped Local",
  mode_family_e2ee: "Family E2EE Synced",
  mode_personal_bypass: "Personal Bypass (Silent)",
  mode_restricted: "Restricted (0 Quota)",
  mode_signed_out: "Signed Out (Standby)",

  // Navigation Tabs
  tab_quota_long: "Live Quota",
  tab_quota_short: "Quota",
  tab_guardrails_long: "Guardrails",
  tab_guardrails_short: "Guards",
  tab_switch_long: "Account Switch",
  tab_switch_short: "Switch",
  tab_privacy_long: "Sync & Privacy",
  tab_privacy_short: "Privacy",

  // Tab 1: Live Quota & Pace
  lease_alert_title: "Active Family Shared Pool Lease Detected",
  lease_alert_badge: "Anti-Collision Advisory",
  lease_kind_swarm: "/swarm fan-out",
  lease_kind_goal: "/goal loop",
  lease_expires_in: "expires in",
  lease_burn_per_min: "/min",
  lease_alert_hint:
    "Another family device is running a high-load workload on this shared pool. Avoid launching concurrent multi-agent /swarm runs on the same pool to prevent 429 rate-limiting.",

  pool_gemini_title: "Gemini Pool (5h & 7d)",
  pool_gemini_desc: "Gemini 2.5 Pro & Flash shared family buckets",
  pool_claude_title: "Claude & 3P Pool (5h & 7d)",
  pool_claude_desc: "Claude Sonnet / Opus & third-party model buckets",
  pool_extra_title: "Additional Dynamic Model Buckets",

  pace_prefix: "7d Pace:",
  pace_ahead: "Ahead",
  pace_on_track: "On Track",
  pace_overburn: "Overburn",
  pace_tip_ahead: "Consumption is well below the 7-day linear schedule with healthy buffer.",
  pace_tip_on_track: "Consumption matches the 7-day linear schedule; current pace is sustainable.",
  pace_tip_overburn: "Burning faster than the 7-day linear schedule; consider attaching the Token-Saver Pill.",

  window_5h_label: "5h Window",
  window_7d_label: "7d Window",
  window_generic_label: "Window",
  pct_left_suffix: "left",
  resets_in_label: "Resets in",
  likely_reset_label: "Likely Reset",
  daily_allowance_label: "Allowance",
  per_day_suffix: "/day",
  countdown_untouched: "Untouched (full)",
  countdown_elapsed: "Window elapsed · awaiting RPC",

  floor_bar_title: "6-Choose-N Member Sub-Budget",
  floor_frozen_badge: "Elastic Frozen (<20% Pool)",
  floor_ceiling_prefix: "Ceiling",
  floor_my_used_prefix: "My Used:",
  floor_of_cap_suffix: "of my cap",
  floor_guaranteed_prefix: "Floor",
  floor_burst_prefix: "Burst",
  floor_grant_suffix: "grant",

  swarm_ctx_card_title: "Local Session & Swarm Full-Tree Context Summary",
  swarm_ctx_tokens_label: "Active Local Context Tokens",
  swarm_ctx_cache_label: "Prefix Cache Hit Ratio",
  swarm_ctx_leases_label: "Active Family Shared Leases",
  swarm_ctx_idle_val: "0 active heavy leases",
  swarm_ctx_not_sampled: "Pending sample",

  autopilot_card_title: "7-Day Weekly Pace Autopilot & Token-Saver Context Pill",
  autopilot_card_desc:
    "Attach a zero-pollution token-saving steering pill to your next user turn when shared family pools tighten.",
  surface_chat_active: "Conversation Surface Active",
  surface_global_inactive: "Global / Non-Chat Surface",
  pace_used_vs_elapsed: "Used {used}% vs {elapsed}% week elapsed ({delta}%)",
  pace_proj_days: "Proj. {days}d left",
  pace_steady_label: "Steady",

  btn_inject_pill: "Inject Token-Saving Context Pill",
  btn_update_pill: "Update Token-Saving Context Pill",
  btn_clear_pill: "Clear Pill",
  pill_ui_label: "Family Quota: Token-Saver Mode",
  pill_tooltip_enabled: "Attach surgical token-saving guidance pill to your next chat turn",
  pill_tooltip_disabled_global:
    "Unavailable in Global Sidebar Cabin (open panel inside an active conversation or right side pane to attach a context pill)",
  pill_helper_enabled: "Attaches cleanly as a labeled pill on your next prompt without polluting trajectory.",
  pill_helper_disabled: "Disabled cleanly in Global View (no active conversation context, zero throws).",

  // Tab 2: Guardrails & AI Credits Lock
  guard_card_title: "0-Token Lifecycle Guardrails & Paid AI Credits Lock",
  guard_card_desc:
    "Enforced synchronously in <20ms at turn start (invocationNum === 0) without interrupting mid-turn file edits.",
  guard_credits_locked: "AI Credits Protected",
  guard_credits_unlocked: "Credits Lock Off",
  guard_tier_label: "Detected Account Tier:",
  guard_tier_standard: "Standard",
  guard_credits_summary: "Prompt Credits: {prompt} · Flow Credits: {flow}",

  guard_sw_zero_credit_title: "Zero-Credit-Burn (Protect Paid Prompt / Flow Credits)",
  guard_sw_zero_credit_hint:
    "Automatically triggers a 0-Token circuit-breaker when free model pool drops to <= 1%, preventing silent fallback charges against paid AI Credits.",
  guard_sw_preflight_title: "/goal & /swarm <20% Low-Quota Preflight Block",
  guard_sw_preflight_hint:
    "Blocks launching new heavy autonomous loops when remaining 5h pool is below {pct}%, preventing mid-run 429 stalls.",
  guard_sw_downgrade_title: "Automatic PreToolUse Subagent / Swarm Model Downgrade",
  guard_sw_downgrade_hint:
    "Uses native overwrite.model when shared budget enters the economy band (<= {pct}% left).",
  guard_fallback_label: "Economy Fallback Target Model (PreToolUse overwrite.model)",
  guard_thresholds_strip:
    "4-Stage Guardrail Bands: 80% 0-Context Advisory · 95% Sprint Warning · 100% Turn-Start 0-Token Gate · 105% Runaway Loop Hard Fuse",

  grant_card_title: "1-Click Temporary Quota Override Request",
  grant_card_desc:
    "Request a single-window burst boost from your family admin. Optional note is AES-256-GCM E2EE encrypted locally (grant_note AAD).",
  grant_bucket_label: "Target Quota Bucket",
  grant_ppm_label: "Requested Extra Allowance",
  grant_opt_10: "+10% Window Boost (100,000 PPM)",
  grant_opt_20: "+20% Window Boost (200,000 PPM)",
  grant_opt_35: "+35% Sprint Boost (350,000 PPM)",
  grant_opt_50: "+50% Release Boost (500,000 PPM)",
  grant_reason_label: "Optional E2EE Note for Family Admin (Encrypted Before Egress)",
  grant_reason_placeholder: "e.g. Finishing milestone release test run before 18:00",
  btn_submit_grant: "Request Temporary Quota Override",

  // Tab 3: Windows Compliant Account Switch (Tier 1-3)
  switch_card_title: "Live Account Switch Pre-Flight Checklist",
  switch_card_desc:
    "Verifies top-level conversations, Swarm/Subagent child trees, presence locks, and canRecordQuota anti-Chimera guard.",
  switch_badge_safe: "SAFE TO SWITCH",
  switch_badge_hold: "HOLD · TIER {tier}",
  btn_recheck: "Re-Check",
  check_top_conv: "Top Conversations Idle",
  check_top_conv_detail: "RUN_STATE_RUNNING = {n}",
  check_child_conv: "Swarm / Subagent Children Idle",
  check_child_conv_detail: "Active child workers = {n}",
  check_presence_lock: "Presence Locks Clear",
  check_presence_lock_detail: "Active presence/*.lock = {n}",
  check_family_lease: "Family Shared Lease Clear",
  check_family_lease_detail: "Peer /swarm leases = {n}",
  check_status_clear: "CLEAR",
  check_status_busy: "BUSY",
  switch_blockers_title: "Active Pre-Flight Blockers",

  tier1_title: "Tier 1 · Official Sign-Out / Sign-In Guide",
  tier1_badge: "Recommended",
  tier1_desc:
    "Zero file tampering. Once all 4 pre-flight indicators read CLEAR, sign out from Antigravity's official Account menu and sign in with your target account. Non-family personal accounts enter 0-second Personal Bypass (0 network packets, 0 quota attribution).",
  tier2_title: "Tier 2 · Windows OS User / WSL2 Isolation",
  tier2_badge: "Concurrent Safe",
  tier2_desc:
    "Need family and personal accounts running simultaneously? Use a second Windows 10/11 Local OS User Account (Win + L Fast User Switching) or an isolated WSL2 distro so each instance owns a physically separate %APPDATA%, state.vscdb, and Language Server daemon.",
  tier3_title: "Tier 3 · Cold Process-Drained Vault Notice (Locked by Default)",
  tier3_desc:
    "Hot-swapping state.vscdb or Chromium session cookies while Antigravity.exe or language_server_windows_x64.exe is alive corrupts SQLite WAL and causes Chimera cross-account quota misattribution. Cold offline archival requires tasklist === 0.",
  tier3_unlocked: "Unlocked",
  tier3_locked: "Locked",
  tier3_sw_title: "Enable Tier 3 Cold-Only Process-Drained Vault Check",
  tier3_sw_hint: "Keep OFF for daily usage. Even when unlocked, any live Antigravity process strictly aborts cold vault operations.",

  // Tab 4: Zero-Knowledge Sync & Privacy Audit
  privacy_card_title: "Zero-Knowledge Sync Posture & Win32 DPAPI Vault",
  privacy_card_desc:
    "Prompts, code diffs, file paths, raw/masked emails, OAuth tokens, OS usernames, IPs, and raw session UUIDs are physically blocked by 12-category closed Zod schemas.",
  privacy_zero_pii_ok: "12/12 Zero-PII Verified",
  privacy_zero_pii_fail: "Audit Alert",
  privacy_sync_mode_label: "Current Sync Mode",
  privacy_sync_mode_cloud: "Cloudflare E2EE Hub",
  privacy_sync_mode_local: "Air-Gapped Local (0 Egress)",
  privacy_hub_origin_label: "Hub Origin:",
  privacy_hub_none: "none (offline)",
  privacy_family_label: "Family:",
  privacy_not_enrolled: "not enrolled",
  privacy_identity_label: "Blinded Identity & Device",
  privacy_blind_id_label: "Blind ID:",
  privacy_local_only_val: "local-only",
  privacy_device_label: "Device:",

  enroll_card_title: "Cloudflare E2EE Family Hub Enrollment Wizard",
  enroll_card_desc:
    "Family Passkey derives K_blind / K_e2ee / K_sess locally via PBKDF2-HMAC-SHA256 (600,000 iter) and seals exclusively in Windows Credential Manager / CurrentUser DPAPI.",
  enroll_endpoint_label: "Agent Sync HTTPS Endpoint",
  enroll_family_label: "Family Group UUID",
  enroll_passkey_label: "Family Passkey (DPAPI-Sealed · Never Transmitted)",
  btn_show: "Show",
  btn_hide: "Hide",
  enroll_code_label: "15-Minute One-Time Enrollment Code",
  enroll_code_placeholder: "One-time admin enrollment code",
  enroll_device_label: "Optional Friendly Device Label (AES-256-GCM Encrypted Locally)",
  enroll_device_placeholder: "e.g. Study Room Workstation",
  btn_dry_run: "Preview Dry-Run Pulse (0 Network Bytes)",
  btn_enroll_submit: "Seal DPAPI Vault & Enroll Device",

  dry_run_title: "Dry-Run Envelope Preview (POST {path} · {bytes} bytes · 0 bytes sent)",
  dry_run_badge: "Strict Schema Passed",

  audit_card_title: "Live outbound-audit.jsonl Packet Inspector",
  audit_card_desc:
    "Every outbound or dry-run packet is logged to %LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl ({bytes} bytes total).",
  btn_reload_audit: "Reload Log",
  audit_empty_hint:
    "0 outbound packets recorded yet (100% Air-Gapped). Click \"Preview Dry-Run Pulse\" above to inspect an exact wire envelope.",
  audit_tag_dry_run: "DRY-RUN (0 NET)",

  erase_card_title: "Cryptographic Self-Erase & Leave Family",
  erase_card_desc:
    "Sends an Ed25519-signed DELETE /api/v1/agent/self-erase to purge remote device records and permanently destroys local Win32 CredMan / DPAPI keys (cryptographic erasure).",
  btn_arm_erase: "Cryptographic Self-Erase & Leave Family...",
  btn_confirm_erase: "Confirm Permanent Cryptographic Self-Erase",
  btn_cancel: "Cancel",
  erase_footer_hint: "Returns plugin immediately to Air-Gapped Local Mode.",

  // Toasts & Status Feedback
  toast_cancelled: "Operation cancelled: {reason}",
  toast_standalone_preview:
    "Standalone preview active — open inside Antigravity to execute live MCP server tools.",
  toast_tool_error: "Server tool returned an error.",
  toast_tool_failed: "Tool call failed: {msg}",
  toast_pill_need_chat:
    "Context pills require an active conversation (unavailable in Global Sidebar Cabin).",
  toast_pill_cleared: "Cleared Token-Saving Context Pill from next message.",
  toast_pill_attached:
    "Attached Token-Saving Context Pill to your next conversation message.",
  toast_pill_error: "Unable to update model context: {msg}",
  toast_refreshed: "Quota & guardrail snapshot refreshed.",
  toast_policy_updated: "Updated guardrail setting ({key}).",
  toast_model_updated:
    "Updated PreToolUse auto-downgrade target model to {model}.",
  toast_switch_checked: "Completed live Windows switch safety check.",
  toast_dry_run_ok:
    "Generated verified Dry-Run pulse envelope (0 network bytes transmitted).",
  toast_audit_reloaded: "Reloaded local outbound-audit.jsonl entries.",
  toast_erase_ok:
    "Cryptographic Self-Erase complete: local Win32 CredMan/DPAPI keys destroyed & returned to Air-Gapped Local Mode.",
  toast_enrolled_ok:
    "Enrolled with Cloudflare E2EE Hub. Subkeys sealed in Win32 CredMan/DPAPI.",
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
