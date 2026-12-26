/**
 * Shown for every page in this group while its code is still on the way, so a
 * click on the navigation always has an immediate effect. Fades in with a short
 * delay to avoid flashing when the page is ready almost at once.
 */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="flex flex-col gap-5 dz-delayed-fade-in"
    >
      <div className="h-9 w-48 rounded-lg bg-[var(--component-background)] animate-pulse" />
      <div className="h-40 rounded-xl bg-[var(--component-background)] animate-pulse" />
      <div className="h-64 rounded-xl bg-[var(--component-background)] animate-pulse" />
    </div>
  );
}
