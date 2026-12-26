import Image from "next/image";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex items-center justify-center min-h-screen p-4">
      <div className="w-full max-w-[400px] p-6 flex flex-col items-center gap-4 rounded-2xl shadow-lg text-center bg-[var(--component-background)]">
        <Image src="/images/dartz-logo.svg" width={200} height={100} alt="Dartz" className="dz-logo" />
        <h1 className="text-xl font-bold">Off the board</h1>
        <p className="text-sm text-[var(--font-color-muted)]">This page does not exist.</p>
        <Link
          href="/"
          className="w-full px-4 py-2.5 rounded-xl text-sm font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] transition-colors"
        >
          Back to the dashboard
        </Link>
      </div>
    </main>
  );
}
