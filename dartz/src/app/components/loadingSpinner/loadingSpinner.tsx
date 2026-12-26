import React from "react";

/**
 * Same markup and classes as NextUI's <Spinner color="success">, but without
 * pulling the NextUI runtime into the root layout. The animations come from the
 * NextUI Tailwind plugin.
 */
const RING =
  "absolute w-full h-full rounded-full border-3 border-t-transparent border-l-transparent border-r-transparent border-b-success";

export const LoadingSpinner = ({
  label = "Loading...",
}: {
  label?: string;
}) => {
  return (
    <div
      aria-label={label}
      className="relative inline-flex flex-col gap-2 items-center justify-center"
    >
      <div className="relative flex w-8 h-8">
        <i className={`${RING} border-solid animate-spinner-ease-spin`} />
        <i className={`${RING} border-dotted opacity-75 animate-spinner-linear-spin`} />
      </div>
      <span className="text-foreground font-regular text-medium">{label}</span>
    </div>
  );
};
