import { lookup } from "dns/promises";
import { isIP } from "net";

export type OutboundUrlResult =
  | { ok: true; url: URL }
  | { ok: false; error: string };

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("::ffff:")) {
    const rest = normalized.slice("::ffff:".length);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(rest)) return isPrivateOrReservedIpv4(rest);
    const groups = rest.split(":");
    if (groups.length === 2) {
      const hi = Number.parseInt(groups[0], 16);
      const lo = Number.parseInt(groups[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = [(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join(".");
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    return true;
  }
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // unique local fc00::/7
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true; // link-local fe80::/10
  }
  if (normalized.startsWith("ff")) return true; // multicast
  if (normalized.startsWith("2001:db8:")) return true; // documentation
  return false;
}

function isBlockedIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

/**
 * Validate a user-supplied outbound webhook URL and reject SSRF targets:
 * non-http(s) schemes, credentials in URL, loopback/private/link-local IPs
 * (literal or via DNS), and local hostnames.
 */
export async function validateOutboundUrl(rawUrl: string): Promise<OutboundUrlResult> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, error: "آدرس URL نامعتبر است." };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "فقط آدرس‌های http و https مجاز هستند." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "URL نباید شامل نام کاربری یا رمز باشد." };
  }

  const hostname = url.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return { ok: false, error: "آدرس‌های داخلی مجاز نیستند." };
  }

  const literal = hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;
  if (isIP(literal)) {
    if (isBlockedIp(literal)) return { ok: false, error: "آدرس‌های داخلی مجاز نیستند." };
    return { ok: true, url };
  }

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (addresses.length === 0) return { ok: false, error: "دامنه پیدا نشد." };
    for (const entry of addresses) {
      if (isBlockedIp(entry.address)) {
        return { ok: false, error: "آدرس‌های داخلی مجاز نیستند." };
      }
    }
  } catch {
    return { ok: false, error: "دامنه پیدا نشد." };
  }

  return { ok: true, url };
}
