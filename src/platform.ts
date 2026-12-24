/** Window shell details: Tauri, Electron or a plain browser. */

/** True inside the Tauri build (WebView2 + Rust). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Open a link in the system browser. */
export async function openExternal(url: string): Promise<void> {
  if (isTauri()) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener");
}

/** Listen for `jetedit://auth-callback...` links. Does nothing outside Tauri. */
export async function onDeepLink(
  handler: (url: string) => void,
): Promise<void> {
  if (!isTauri()) return;
  const { onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
  await onOpenUrl((urls) => {
    for (const url of urls) handler(url);
  });
}
