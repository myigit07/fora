// IP addresses in the audit trail are visible ONLY in the /admin panel (owner
// decision: personal data, kept in the most restricted place). The in-app Log
// Kayıtları never selects `audit_logs.ip_address`; some rows also carry a masked
// IP in `metadata.ip` (data-access exports/downloads, admin password/session
// actions), which is removed here before anything leaves the server.

/** `metadata` without its `ip` key (non-object values pass through unchanged). */
export function withoutIp(metadata: unknown): unknown {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return metadata;
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(metadata)) if (k !== "ip") rest[k] = v;
  return rest;
}
