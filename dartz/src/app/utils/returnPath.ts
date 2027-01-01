const KEY = "dartz-return-path";
/** Pages that are opened by a link or QR code from somebody else. */
const SHARED_PAGES = ["/lobby", "/camera"];

/** Called before the detour to the login page. */
export function rememberReturnPath(): void {
  const { pathname, search } = window.location;
  if (!SHARED_PAGES.includes(pathname) || !search) return;
  try {
    sessionStorage.setItem(KEY, pathname + search);
  } catch {
    // Without storage the login leads to the homescreen.
  }
}

/** Where to go after the login. */
export function takeReturnPath(): string {
  try {
    const path = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return path ?? "/";
  } catch {
    return "/";
  }
}
