import { describe, it, expect } from "vitest";
import { validateOutboundUrl } from "@/lib/security/ssrf";

describe("validateOutboundUrl", () => {
  it("blocks loopback, private ranges and local hostnames", async () => {
    for (const url of [
      "http://localhost/hook",
      "http://127.0.0.1/hook",
      "http://127.0.0.2/hook",
      "http://10.0.0.5/hook",
      "http://192.168.1.10/hook",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/hook",
      "http://[::ffff:127.0.0.1]/hook",
      "http://foo.local/hook",
      "file:///etc/passwd",
      "ftp://example.com/hook",
      "http://user:pass@example.com/hook",
    ]) {
      const result = await validateOutboundUrl(url);
      expect(result.ok, url).toBe(false);
    }
  });

  it("allows a public IP literal", async () => {
    const result = await validateOutboundUrl("https://93.184.216.34/hook");
    expect(result.ok).toBe(true);
  });
});
