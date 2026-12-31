/**
 * Runs when the tab becomes visible again or the network is back. Phones suspend tabs
 * in the background, so whatever happened meanwhile was missed. Returns an unsubscribe
 * function.
 */
export function onReturn(listener: () => void): () => void {
  const onVisible = () => {
    if (document.visibilityState === "visible") listener();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", listener);
  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", listener);
  };
}
