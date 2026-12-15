import type { UiLocale } from "./schemas.ts";

export type ErrorLocalizationCategory =
  | "auth"
  | "quota"
  | "governance"
  | "network"
  | "local"
  | "security"
  | "unknown";

export interface LocalizedErrorEntry {
  readonly code: string;
  readonly category: ErrorLocalizationCategory;
  readonly title: string;
  readonly detail: string;
  readonly recoveryHint: string;
}

interface BilingualErrorSpec {
  readonly category: ErrorLocalizationCategory;
  readonly zh: {
    readonly title: string;
    readonly detail: string;
    readonly recoveryHint: string;
  };
  readonly en: {
    readonly title: string;
    readonly detail: string;
    readonly recoveryHint: string;
  };
}

export const ERROR_CODE_DICTIONARY: Readonly<Record<string, BilingualErrorSpec>> =
  Object.freeze({
    device_account_mismatch: {
      category: "auth",
      zh: {
        title: "当前登录账号与家庭设备绑定不一致",
        detail: "本地检测到的 Antigravity 登录账号尚未归属到该家庭组。",
        recoveryHint: "如正在使用个人账号，已自动静默隔离；若需切回家庭账号，请切换登录后等待同步恢复。",
      },
      en: {
        title: "Signed-in account does not match enrolled family device",
        detail: "The active local Antigravity account is not bound to this family group.",
        recoveryHint: "Personal accounts stay isolated automatically; switch back to your family account to resume sync.",
      },
    },
    clock_skew: {
      category: "auth",
      zh: {
        title: "本机时间与云端中心偏差过大",
        detail: "签名时间戳超出允许窗口，已自动尝试对齐服务端时钟。",
        recoveryHint: "若持续报错，请检查 Windows 系统自动同步时间设置。",
      },
      en: {
        title: "Local system clock skew exceeds tolerance",
        detail: "Request signature timestamp drifted beyond the allowed window; automatic clock offset calibration has been triggered.",
        recoveryHint: "If this persists, enable automatic time sync in Windows Date & Time settings.",
      },
    },
    pin_locked: {
      category: "security",
      zh: {
        title: "管理 PIN 已临时锁定",
        detail: "连续验证失败次数过多，系统已触发冷却保护。",
        recoveryHint: "请等待冷却倒计时结束后再重试，或联系家庭组管理员协助。",
      },
      en: {
        title: "Admin PIN temporarily locked",
        detail: "Too many failed PIN verification attempts triggered cooldown protection.",
        recoveryHint: "Wait for the cooldown window to expire before retrying.",
      },
    },
    seat_claim_required: {
      category: "auth",
      zh: {
        title: "需要确认家庭成员席位绑定",
        detail: "当前设备已入组，但尚未与具体成员席位完成配对。",
        recoveryHint: "请在仪表盘或入组向导中完成席位认领。",
      },
      en: {
        title: "Family seat claim required",
        detail: "This device is enrolled but not yet paired with a member seat.",
        recoveryHint: "Complete seat claim in the Family Dashboard or enrollment wizard.",
      },
    },
    rate_limited: {
      category: "network",
      zh: {
        title: "请求频率过高，已触发限流",
        detail: "短时间内向云端发送了过多请求。",
        recoveryHint: "请稍候片刻再重试，后台同步会自动退避恢复。",
      },
      en: {
        title: "Rate limit exceeded",
        detail: "Too many requests were sent within a short window.",
        recoveryHint: "Wait briefly and retry; background sync backs off automatically.",
      },
    },
    enrollment_code_invalid: {
      category: "auth",
      zh: {
        title: "入组邀请码无效",
        detail: "邀请码可能输入有误、已被撤销或已使用。",
        recoveryHint: "请向家庭组管理员重新获取最新入组包或邀请码。",
      },
      en: {
        title: "Invalid enrollment code",
        detail: "The enrollment code may be mistyped, revoked, or already consumed.",
        recoveryHint: "Request a fresh join package or enrollment code from the family admin.",
      },
    },
    enrollment_code_already_consumed: {
      category: "auth",
      zh: {
        title: "一次性绑定码已使用 (HTTP 409)",
        detail: "每个加入串只能绑定一台设备，重复提交也会触发此提示。",
        recoveryHint: "先确认本机是否已绑定。若仍显示“仅本机”，请管理员为这台设备生成新的加入串。",
      },
      en: {
        title: "One-time code already used (HTTP 409)",
        detail: "Each join string can enroll one device. Duplicate submissions also trigger this message.",
        recoveryHint: "Check whether this device is already enrolled. If still local-only, ask the admin for a new join string.",
      },
    },
    enrollment_code_expired: {
      category: "auth",
      zh: {
        title: "入组邀请码已过期",
        detail: "一次性入组码已超过有效期。",
        recoveryHint: "请管理员在家庭仪表盘重新生成邀请码。",
      },
      en: {
        title: "Enrollment code expired",
        detail: "The one-time enrollment code has passed its expiration time.",
        recoveryHint: "Ask the family admin to issue a new enrollment code in the dashboard.",
      },
    },
    family_seat_limit_reached: {
      category: "governance",
      zh: {
        title: "家庭组成员席位已满",
        detail: "当前家庭组已达到席位上限。",
        recoveryHint: "如需更换成员，请先由管理员停用或移除闲置席位（留意 12 个月冷却期）。",
      },
      en: {
        title: "Family seat limit reached",
        detail: "This family group has reached its maximum seat capacity.",
        recoveryHint: "Ask the admin to free an unused seat first (mind the 12-month Google Play cooldown).",
      },
    },
    last_admin_protected: {
      category: "governance",
      zh: {
        title: "无法移除最后一位管理员",
        detail: "家庭组必须至少保留一名管理员以维持治理与应急恢复能力。",
        recoveryHint: "请先指定另一位成员为管理员后再执行此操作。",
      },
      en: {
        title: "Cannot demote or remove the last admin",
        detail: "At least one admin must remain in the family group for governance and recovery.",
        recoveryHint: "Promote another member to admin before making this change.",
      },
    },
    grant_not_pending: {
      category: "governance",
      zh: {
        title: "超额申请已结束",
        detail: "该申请已被批准、拒绝、撤回或过期。",
        recoveryHint: "请刷新申请列表查看最新结果。",
      },
      en: {
        title: "Override grant is no longer pending",
        detail: "This request has already been approved, rejected, withdrawn, or expired.",
        recoveryHint: "Refresh the grants list to view the latest status.",
      },
    },
    grant_duplicate_pending: {
      category: "governance",
      zh: {
        title: "已有待审批的同类申请",
        detail: "当前配额池已存在尚未结束的超额申请。",
        recoveryHint: "请等待同组投票结果，或先撤回原申请后再提交。",
      },
      en: {
        title: "Duplicate pending override request",
        detail: "You already have an active pending request for this quota bucket.",
        recoveryHint: "Wait for peer votes or withdraw the existing request first.",
      },
    },
    grant_expired: {
      category: "governance",
      zh: {
        title: "超额申请已过期",
        detail: "该申请在有效投票窗口内未凑齐所需票数。",
        recoveryHint: "如仍需加量，请重新发起申请并在家庭群内提醒投票。",
      },
      en: {
        title: "Override request expired",
        detail: "The request did not reach quorum before its expiration window.",
        recoveryHint: "Submit a new request if additional quota is still needed.",
      },
    },
    grant_not_found: {
      category: "governance",
      zh: {
        title: "未找到对应超额申请",
        detail: "申请编号不存在或不属于当前家庭组。",
        recoveryHint: "请刷新列表后重试。",
      },
      en: {
        title: "Override request not found",
        detail: "The requested grant ID does not exist in this family group.",
        recoveryHint: "Refresh the list and try again.",
      },
    },
    grant_already_voted: {
      category: "governance",
      zh: {
        title: "您已投过票",
        detail: "每位成员对同一条超额申请只能投票一次。",
        recoveryHint: "无需重复操作，等待其他成员完成表决即可。",
      },
      en: {
        title: "Already voted on this request",
        detail: "Each member can cast only one vote per override grant.",
        recoveryHint: "No further action needed; wait for remaining votes.",
      },
    },
    grant_withdraw_forbidden: {
      category: "governance",
      zh: {
        title: "无权撤回此申请",
        detail: "仅申请发起人本人可撤回待审批的超额申请。",
        recoveryHint: "如需拒绝他人申请，请使用投票拒绝按钮。",
      },
      en: {
        title: "Not allowed to withdraw this grant",
        detail: "Only the original requester can withdraw a pending override grant.",
        recoveryHint: "Use the reject vote action instead if reviewing another member's request.",
      },
    },
    chat_room_forbidden: {
      category: "security",
      zh: {
        title: "无权访问该端到端加密聊天室",
        detail: "当前账号不在该房间成员名单中。",
        recoveryHint: "请联系房间发起人确认成员权限。",
      },
      en: {
        title: "Access denied to E2EE chat room",
        detail: "Your account is not a member of this encrypted room.",
        recoveryHint: "Ask the room creator to verify room membership.",
      },
    },
    chat_room_full: {
      category: "governance",
      zh: {
        title: "聊天室人数已达上限",
        detail: "该房间已达到允许的最大成员数量。",
        recoveryHint: "请使用家庭全员频道或创建新的协作房间。",
      },
      en: {
        title: "Chat room is full",
        detail: "This chat room has reached its maximum participant limit.",
        recoveryHint: "Use the family channel or create a separate room.",
      },
    },
    chat_message_too_long: {
      category: "local",
      zh: {
        title: "消息长度超出 1,000 字上限",
        detail: "为确保端到端加密负载精简，单条聊天消息上限为 1,000 字符。",
        recoveryHint: "请精简内容或拆分为两条消息发送。",
      },
      en: {
        title: "Message exceeds 1,000-character limit",
        detail: "E2EE chat messages are capped at 1,000 characters per message.",
        recoveryHint: "Shorten the message or split it into two messages.",
      },
    },
    webhook_ssrf_blocked: {
      category: "security",
      zh: {
        title: "通知地址被安全策略拦截",
        detail: "禁止指向内网地址、回环地址或非 HTTPS 目标以防 SSRF 风险。",
        recoveryHint: "请填写有效的公网 HTTPS Webhook 或 Telegram Bot API 地址。",
      },
      en: {
        title: "Webhook URL blocked by SSRF policy",
        detail: "Private, loopback, or non-HTTPS webhook targets are blocked for security.",
        recoveryHint: "Provide a valid public HTTPS webhook or Telegram Bot API endpoint.",
      },
    },
    policy_allocation_exceeded: {
      category: "quota",
      zh: {
        title: "成员配额比例总和超过 100%",
        detail: "所有活跃成员的基础配额份额合计不能超过共享池总量。",
        recoveryHint: "请调低部分成员比例后再保存策略。",
      },
      en: {
        title: "Total member allocation exceeds 100%",
        detail: "The sum of active member base quota shares cannot exceed 100%.",
        recoveryHint: "Reduce one or more member shares before saving.",
      },
    },
    policy_burst_invalid: {
      category: "quota",
      zh: {
        title: "弹性借用上限配置无效",
        detail: "弹性超额系数或保留池门槛超出安全范围。",
        recoveryHint: "请检查弹性借用比例与冻结阈值后重新保存。",
      },
      en: {
        title: "Invalid elastic burst policy",
        detail: "Burst allowance or elastic freeze floor values are out of valid bounds.",
        recoveryHint: "Review burst and freeze floor limits and save again.",
      },
    },
    nonce_replayed: {
      category: "security",
      zh: {
        title: "检测到重复请求凭证",
        detail: "云端拒绝了重复的防重放 Nonce。",
        recoveryHint: "请重新发起操作；如频繁出现，请检查是否存在多个重复后台实例。",
      },
      en: {
        title: "Duplicate request nonce rejected",
        detail: "The server rejected a replayed anti-replay nonce.",
        recoveryHint: "Retry the action; if frequent, check for duplicate background instances.",
      },
    },
    invalid_signature: {
      category: "security",
      zh: {
        title: "设备签名验证失败",
        detail: "本地 Ed25519 密钥与云端登记的设备公钥不匹配。",
        recoveryHint: "若曾重装系统或清空密钥库，请重新执行入组流程。",
      },
      en: {
        title: "Device signature verification failed",
        detail: "Local Ed25519 key does not match the public key registered on the Hub.",
        recoveryHint: "If your vault was reset or migrated, re-enroll this device.",
      },
    },
    device_revoked: {
      category: "auth",
      zh: {
        title: "当前设备已被家庭组吊销",
        detail: "管理员已撤销此设备的同步权限。",
        recoveryHint: "如需继续使用，请先清理本地绑定并向管理员申请重新入组。",
      },
      en: {
        title: "Device has been revoked",
        detail: "A family admin revoked this device's sync credentials.",
        recoveryHint: "Clear local enrollment and request a new join package if needed.",
      },
    },
    slot_queue_conflict: {
      category: "quota",
      zh: {
        title: "错峰时段与现有预约冲突",
        detail: "该配额池在所选时段已有其他重任务预约。",
        recoveryHint: "请选择稍后时段或先发起礼貌提醒请求。",
      },
      en: {
        title: "Slot reservation conflicts with an existing booking",
        detail: "Another heavy workload slot is already reserved for this bucket and window.",
        recoveryHint: "Pick a later window or send a grace notice first.",
      },
    },
    lease_ownership_conflict: {
      category: "security",
      zh: {
        title: "无权操作其他设备的并发租约",
        detail: "该重任务租约由家庭组其他设备持有，不可跨设备强行修改或释放。",
        recoveryHint: "如需接力使用，请通过排麦队列发送礼貌宽限提醒。",
      },
      en: {
        title: "Lease belongs to another device",
        detail: "This active heavy workload lease is owned by another device and cannot be modified or released remotely.",
        recoveryHint: "Use the Slot Queue grace-period request to coordinate handover.",
      },
    },
    slot_queue_not_found: {
      category: "quota",
      zh: {
        title: "未找到错峰预约记录",
        detail: "该预约可能已到期或已释放。",
        recoveryHint: "请刷新队列状态。",
      },
      en: {
        title: "Slot queue entry not found",
        detail: "The reservation may have already expired or been released.",
        recoveryHint: "Refresh the slot queue list.",
      },
    },
    prompt_credits_drop: {
      category: "quota",
      zh: {
        title: "检测到 Prompt Credits 异常扣减",
        detail: "免费配额可能已耗尽并触发付费积分消耗，零点锁定保护已启动。",
        recoveryHint: "请暂停高耗任务，核对 Google AI 账单超额开关，待配额窗口重置后再继续。",
      },
      en: {
        title: "Unexpected Prompt Credits drop detected",
        detail: "Quota may have spilled into paid Prompt Credits; Zero-Credit-Burn lock is now active.",
        recoveryHint: "Pause heavy tasks, verify Google AI overage settings, and wait for the quota window to reset.",
      },
    },
    ls_offline: {
      category: "local",
      zh: {
        title: "未检测到运行中的本地 Antigravity 服务",
        detail: "Language Server 尚未启动或处于重启中，当前无法读取实时配额。",
        recoveryHint: "请先打开 Antigravity IDE/CLI，稍候数秒后点击刷新。",
      },
      en: {
        title: "Local Antigravity Language Server offline",
        detail: "The local Language Server is not running or is still starting up.",
        recoveryHint: "Open Antigravity IDE/CLI and refresh after a few seconds.",
      },
    },
    ls_schema_drift: {
      category: "local",
      zh: {
        title: "检测到新版 Antigravity 协议字段变化",
        detail: "本地 Protobuf 元数据中出现未识别的字段编号，可能影响精确费用校准。",
        recoveryHint: "基础官方余量仍可正常读取；建议检查是否有新版 agy-family-control 更新。",
      },
      en: {
        title: "Antigravity metadata schema drift detected",
        detail: "Unknown Protobuf wire tags were observed in local metadata, which may affect precision calibration.",
        recoveryHint: "Official quota remaining still works; check for an agy-family-control update.",
      },
    },
    config_corrupted: {
      category: "local",
      zh: {
        title: "本地配置文件损坏，已自动备份并抢救",
        detail: "原 config.json 存在格式错误，已保留备份至 config.json.bak。",
        recoveryHint: "请打开插件设置检查家庭组配置与偏好选项是否完整。",
      },
      en: {
        title: "Local config corrupted; backed up and salvaged",
        detail: "The previous config.json failed validation and was preserved as config.json.bak.",
        recoveryHint: "Open settings to verify your family binding and preferences.",
      },
    },
    vault_unavailable: {
      category: "local",
      zh: {
        title: "Windows DPAPI 密钥库暂不可用",
        detail: "无法解密本地设备密钥或家庭组端到端密钥。",
        recoveryHint: "请确认以同一 Windows 用户身份运行，且未被安全软件拦截 PowerShell DPAPI 调用。",
      },
      en: {
        title: "Windows DPAPI vault unavailable",
        detail: "Unable to decrypt local device or family E2EE keys via Windows DPAPI.",
        recoveryHint: "Verify you are running under the same Windows user account and security tools are not blocking DPAPI.",
      },
    },
    network_unreachable: {
      category: "network",
      zh: {
        title: "无法连接家庭组云端中心",
        detail: "网络请求超时或连接中断，当前继续使用本地护栏兜底保护。",
        recoveryHint: "请检查网络连接或系统代理设置；网络恢复后本地队列会自动补传。",
      },
      en: {
        title: "Family Hub unreachable",
        detail: "Network connection failed or timed out; local quota guardrails remain active.",
        recoveryHint: "Check your internet connection or proxy settings; queued metrics will sync once back online.",
      },
    },
    proxy_failed: {
      category: "network",
      zh: {
        title: "代理连接失败",
        detail: "通过当前 HTTP/HTTPS 代理访问云端中心失败。",
        recoveryHint: "请核对插件代理地址或系统代理端口，确认代理客户端正常运行。",
      },
      en: {
        title: "Outbound proxy connection failed",
        detail: "Connecting to the Family Hub through the configured HTTP/HTTPS proxy failed.",
        recoveryHint: "Verify your proxy URL or local proxy client status.",
      },
    },
    http_407: {
      category: "network",
      zh: {
        title: "代理身份验证失败（407）",
        detail: "代理没有接受当前的用户名和密码。",
        recoveryHint: "请检查 HTTPS_PROXY 的 Basic 账号密码，特殊字符需用 URL 编码。",
      },
      en: {
        title: "Proxy authentication failed (407)",
        detail: "The proxy rejected the supplied credentials.",
        recoveryHint: "Check Basic credentials in HTTPS_PROXY and URL-encode special characters.",
      },
    },
    http_400: {
      category: "local",
      zh: {
        title: "请求参数格式有误 (HTTP 400)",
        detail: "云端拒绝了本次请求的参数格式，可能存在版本不匹配。",
        recoveryHint: "请确认插件与云端 Hub 均已升级至兼容版本。",
      },
      en: {
        title: "Invalid request payload (HTTP 400)",
        detail: "The server rejected the payload format, possibly due to a version mismatch.",
        recoveryHint: "Ensure both client plugin and Family Hub are on compatible versions.",
      },
    },
    http_401: {
      category: "auth",
      zh: {
        title: "身份或签名认证失败 (HTTP 401)",
        detail: "当前设备凭证无效、已过期或系统时间偏差过大。",
        recoveryHint: "请先运行健康体检核对系统时钟与设备绑定状态。",
      },
      en: {
        title: "Authentication failed (HTTP 401)",
        detail: "Device credentials or signature were rejected, or local clock drifted.",
        recoveryHint: "Run Health Doctor to verify clock offset and device enrollment.",
      },
    },
    http_403: {
      category: "security",
      zh: {
        title: "权限不足或访问受限 (HTTP 403)",
        detail: "当前账号或设备无权执行此操作。",
        recoveryHint: "请确认成员角色权限或设备未被管理员停用。",
      },
      en: {
        title: "Access forbidden (HTTP 403)",
        detail: "This account or device does not have permission for the requested action.",
        recoveryHint: "Verify your member role or device status with the family admin.",
      },
    },
    http_404: {
      category: "network",
      zh: {
        title: "云端接口或资源不存在 (HTTP 404)",
        detail: "所请求的云端接口地址未找到，可能服务端尚未升级。",
        recoveryHint: "请检查 Hub 地址配置，并确认云端 Worker 已部署最新版本。",
      },
      en: {
        title: "Endpoint or resource not found (HTTP 404)",
        detail: "The requested Hub endpoint was not found; the server may need an upgrade.",
        recoveryHint: "Verify your Hub URL and confirm the Worker is deployed with the latest version.",
      },
    },
    http_409: {
      category: "governance",
      zh: {
        title: "操作状态冲突 (HTTP 409)",
        detail: "该资源状态已被其他操作更新。",
        recoveryHint: "请刷新页面后重新尝试。",
      },
      en: {
        title: "State conflict (HTTP 409)",
        detail: "The target resource was modified concurrently.",
        recoveryHint: "Refresh and retry your action.",
      },
    },
    http_413: {
      category: "network",
      zh: {
        title: "单次上传数据包超限 (HTTP 413)",
        detail: "请求体超过了安全字节上限。",
        recoveryHint: "系统已启用自动分片续传，稍后将自动拆包完成同步。",
      },
      en: {
        title: "Payload too large (HTTP 413)",
        detail: "The request body exceeded the maximum allowed size.",
        recoveryHint: "Automatic chunked sync will split and drain pending events on the next cycle.",
      },
    },
    http_429: {
      category: "network",
      zh: {
        title: "云端限流保护 (HTTP 429)",
        detail: "请求过于频繁，云端已暂时限速。",
        recoveryHint: "无需手动操作，后台同步会在冷却后自动重试。",
      },
      en: {
        title: "Too many requests (HTTP 429)",
        detail: "The Hub rate limiter temporarily throttled requests.",
        recoveryHint: "Background sync will retry automatically after backoff.",
      },
    },
    http_500: {
      category: "network",
      zh: {
        title: "云端服务内部错误 (HTTP 500)",
        detail: "家庭组云端中心处理请求时发生异常。",
        recoveryHint: "本地配额护栏不受影响；请稍后重试或查看云端 Worker 日志。",
      },
      en: {
        title: "Family Hub internal error (HTTP 500)",
        detail: "The Family Hub encountered an internal error while handling the request.",
        recoveryHint: "Local guardrails remain active; retry shortly or inspect Worker logs.",
      },
    },
    http_502: {
      category: "network",
      zh: {
        title: "云端网关暂不可用 (HTTP 502)",
        detail: "上游网络或代理链路返回了无效网关响应。",
        recoveryHint: "请检查网络/代理并稍后重试。",
      },
      en: {
        title: "Bad gateway (HTTP 502)",
        detail: "An upstream proxy or edge gateway returned an invalid response.",
        recoveryHint: "Check your network or proxy and retry shortly.",
      },
    },
    http_503: {
      category: "network",
      zh: {
        title: "云端服务暂时维护中 (HTTP 503)",
        detail: "家庭组中心暂时过载或正在部署更新。",
        recoveryHint: "本地护栏仍正常工作，稍后将自动恢复同步。",
      },
      en: {
        title: "Service temporarily unavailable (HTTP 503)",
        detail: "The Family Hub is temporarily overloaded or deploying an update.",
        recoveryHint: "Local protection continues; sync will recover automatically.",
      },
    },
    http_504: {
      category: "network",
      zh: {
        title: "云端请求超时 (HTTP 504)",
        detail: "等待云端中心响应超时。",
        recoveryHint: "请检查网络延迟或代理节点状态后重试。",
      },
      en: {
        title: "Gateway timeout (HTTP 504)",
        detail: "Timed out waiting for a response from the Family Hub.",
        recoveryHint: "Check network latency or switch proxy node, then retry.",
      },
    },
  });

export const LIST_KNOWN_ERROR_CODES: readonly string[] = Object.freeze(
  Object.keys(ERROR_CODE_DICTIONARY),
);

function normalizeErrorCodeInput(raw: string): string {
  const trimmed = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!trimmed) return "unknown";
  const httpMatch = trimmed.match(/^http[\s_-]?(\d{3})$/);
  if (httpMatch) {
    return `http_${httpMatch[1]!}`;
  }
  return trimmed.replace(/[\s-]+/g, "_");
}

/**
 * Translates backend, HTTP, and local core error codes into actionable bilingual `zh-CN` / `en` messages.
 */
export function localizeErrorCode(
  code: string,
  locale: UiLocale = "zh-CN",
): LocalizedErrorEntry {
  const normalized = normalizeErrorCodeInput(code);
  const spec = ERROR_CODE_DICTIONARY[normalized];
  const isEn = locale === "en";

  if (spec) {
    const copy = isEn ? spec.en : spec.zh;
    return {
      code: normalized,
      category: spec.category,
      title: copy.title,
      detail: copy.detail,
      recoveryHint: copy.recoveryHint,
    };
  }

  return {
    code: normalized,
    category: "unknown",
    title: isEn ? `Unexpected error (${normalized})` : `未知错误（${normalized}）`,
    detail: isEn
      ? "An unclassified error occurred during family quota synchronization or local checks."
      : "家庭配额同步或本地检测过程中发生未分类错误。",
    recoveryHint: isEn
      ? "Run Health Doctor and check your network and Antigravity status."
      : "请运行健康体检并检查网络连接与 Antigravity 运行状态。",
  };
}
