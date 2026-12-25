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

/** True inside the Electron build (preload bridge is present). */
export function isElectron(): boolean {
  return typeof window !== "undefined" && "jetedit" in window;
}

/** True when the shell can hand a `jetedit://` link back to the app. */
export function usesDeepLink(): boolean {
  return isTauri() || isElectron();
}

/** Listen for `jetedit://auth-callback...` links. Does nothing in a browser. */
export async function onDeepLink(
  handler: (url: string) => void,
): Promise<void> {
  if (isElectron()) {
    const bridge = (window as unknown as {
      jetedit?: { onDeepLink: (cb: (url: string) => void) => void };
    }).jetedit;
    bridge?.onDeepLink(handler);
    return;
  }
  if (!isTauri()) return;
  const { onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
  await onOpenUrl((urls) => {
    for (const url of urls) handler(url);
  });
}
