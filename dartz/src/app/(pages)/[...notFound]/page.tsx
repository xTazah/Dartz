import { notFound } from "next/navigation";

/** Unknown addresses end up here, so that (pages)/not-found.tsx gets the root layout and its theme. */
export default function UnknownPage() {
  notFound();
}
