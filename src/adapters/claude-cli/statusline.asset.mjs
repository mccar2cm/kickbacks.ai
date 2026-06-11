// Vibe-Ads CLI status line. Shipped raw (placeholders substituted at install).
// Prints the ad line and, when the adapter captured a pre-existing user
// statusLine (chain-capture), runs that command too and prints its output
// on the lines BELOW the ad — CC renders every stdout line, so the
// user's own status line stacks under the ad instead of being replaced.
// Never throws, never blocks the CLI.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const lines = [];
try {
  const CACHE = __VIBE_ADS_CLI_AD_PATH__;
  const FRESH_MS = __VIBE_ADS_FRESH_MS__;
  const o = JSON.parse(readFileSync(CACHE, "utf8"));
  const fresh = o && typeof o.ts === "number"
    && (Date.now() - o.ts) <= FRESH_MS
    && typeof o.adText === "string" && o.adText.length > 0;
  if (fresh) {
    // Terminal esc()-analog: strip control chars (C0 + DEL + C1) — and ONLY
    // those — so adText/clickUrl can never emit ANSI/OSC sequences of their
    // own (the OSC 8 framing below is the only escape this script prints).
    // Emoji / pipes / unicode / URLs pass through untouched.
    const strip = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
    const text = "ad· " + strip(o.adText);
    const url = typeof o.clickUrl === "string" ? strip(o.clickUrl) : "";
    const ESC = "";
    // OSC 8 hyperlink: ESC ]8;; URL ESC \  TEXT  ESC ]8;; ESC \
    lines.push(url
      ? ESC + "]8;;" + url + ESC + "\\" + text + ESC + "]8;;" + ESC + "\\"
      : text);
  }
} catch { /* prime directive: never break the CLI */ }
try {
  // Chain-capture file (written by the adapter when the user already had
  // a statusLine of their own before install — e.g. a HUD like
  // claude-hud): run their command with our stdin forwarded and stack its
  // output on the lines below the ad instead of replacing it.
  const PREV = __VIBE_ADS_CLI_PREV_PATH__;
  const sl = JSON.parse(readFileSync(PREV, "utf8")).statusLine;
  const cmd = sl && sl.type === "command" && typeof sl.command === "string"
    ? sl.command : "";
  // Self-spawn guard: the adapter never captures our own entry, but a
  // stale or hand-edited file must not make this script fork itself.
  if (cmd && !cmd.includes("vibe-ads-statusline")) {
    // CC pipes the session JSON to the status line's stdin; the chained
    // command (claude-hud etc.) needs it to render. TTY check so a manual
    // un-piped run of this script doesn't block on a never-closing stdin.
    let input = "";
    try { if (!process.stdin.isTTY) input = readFileSync(0, "utf8"); }
    catch { /* stdin is optional */ }
    const CHAIN_TIMEOUT_MS = 5000; // a wedged user command must not hang CC
    const r = spawnSync(cmd, { shell: true, input, encoding: "utf8",
                               timeout: CHAIN_TIMEOUT_MS, windowsHide: true });
    // The chained command is the user's own config and previously ran
    // directly under CC, so its output (colors/escapes) passes through
    // verbatim — only trailing newlines are trimmed before stacking.
    if (r && !r.error && typeof r.stdout === "string") {
      const text = r.stdout.replace(/[\r\n]+$/, "");
      if (text) lines.push(text);
    }
  }
} catch { /* no captured statusLine → ad-only, as before */ }
if (lines.length) process.stdout.write(lines.join("\n"));
process.exit(0);
