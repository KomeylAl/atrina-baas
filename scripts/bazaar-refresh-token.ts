/**
 * Exchange a CafeBazaar OAuth authorization code for a refresh token.
 *
 * Steps:
 *   1. Create a client at https://pardakht.cafebazaar.ir/panel/developer-api/
 *      with a redirect URI you control.
 *   2. Open (logged in as the Bazaar account that owns the app):
 *      https://pardakht.cafebazaar.ir/devapi/v2/auth/authorize/?response_type=code&access_type=offline&redirect_uri=<REDIRECT_URI>&client_id=<CLIENT_ID>
 *      Approve; Bazaar redirects to <REDIRECT_URI>?code=<CODE>.
 *   3. Run:
 *      BAZAAR_CLIENT_ID=... BAZAAR_CLIENT_SECRET=... BAZAAR_REDIRECT_URI=... BAZAAR_AUTH_CODE=... \
 *        npx tsx scripts/bazaar-refresh-token.ts
 *
 * The printed refresh_token goes into the store form (not the RSA key, not the
 * Developer-API access token).
 */
const TOKEN_URL = "https://pardakht.cafebazaar.ir/devapi/v2/auth/token/";

async function main() {
  const clientId = process.env.BAZAAR_CLIENT_ID ?? "";
  const clientSecret = process.env.BAZAAR_CLIENT_SECRET ?? "";
  const redirectUri = process.env.BAZAAR_REDIRECT_URI ?? "";
  const code = process.env.BAZAAR_AUTH_CODE ?? "";

  const missing = [
    ["BAZAAR_CLIENT_ID", clientId],
    ["BAZAAR_CLIENT_SECRET", clientSecret],
    ["BAZAAR_REDIRECT_URI", redirectUri],
    ["BAZAAR_AUTH_CODE", code],
  ].filter(([, v]) => !v);
  if (missing.length) {
    console.error("Missing environment variables:", missing.map(([k]) => k).join(", "));
    process.exit(1);
  }

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.refresh_token !== "string") {
    console.error("Bazaar rejected the code exchange:", response.status, body);
    process.exit(1);
  }

  console.log("refresh_token:", body.refresh_token);
  if (typeof body.access_token === "string") {
    console.log("access_token (short-lived, ignore):", body.access_token.slice(0, 12) + "…");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
