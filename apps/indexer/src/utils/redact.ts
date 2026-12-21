const RPC_URL_VARS = ["FAST_RPC_URL", "ARCHIVE_RPC_URL", "FALLBACK_RPC_URL"]
const TOKEN_VARS = ["FAST_RPC_TOKEN", "ARCHIVE_RPC_TOKEN", "FALLBACK_RPC_TOKEN", "CONDUIT_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ETHERSCAN_API_KEY"]

/**
 * Hide configured credentials in `text`. RPC providers put the API key in the
 * URL, and viem repeats the full URL in its error messages, so RPC URLs keep
 * only their host. Reads process.env on each call: the logger is created
 * before dotenv has necessarily run.
 */
export function redactSecrets(text: string): string {
  const replacements: [secret: string, shown: string][] = []
  for (const name of RPC_URL_VARS) {
    const [, credentials, host, rest] = process.env[name]?.trim().match(/^\w+:\/\/([^/?#]*@)?([^/?#]+)(.*)$/) ?? []
    if (credentials) replacements.push([credentials, "***@"])
    if (host && rest && rest !== "/") replacements.push([host + rest, `${host}/***`])
  }
  for (const name of TOKEN_VARS) {
    const token = process.env[name]?.trim()
    if (token) replacements.push([token, "***"])
  }
  // Longest first, so a value that is a prefix of another cannot expose its tail.
  replacements.sort((a, b) => b[0].length - a[0].length)
  return replacements.reduce((out, [secret, shown]) => out.split(secret).join(shown), text)
}
