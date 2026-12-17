import { cn } from "@/lib/utils";

/** A front-facing streetcar with a trolley pole and rails. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg
        viewBox="0 0 36 44"
        fill="none"
        aria-hidden="true"
        className="h-[1.65em] w-auto shrink-0 text-primary"
      >
        <path
          d="M20 8 27 2M22 2h10M10 34l-5 8m21-8 5 8M8 39h20"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M3 14Q3 7 18 7t15 7v17q0 5-5 5H8q-5 0-5-5Z"
          fill="currentColor"
        />
        <path
          d="M7 16h9.7v9H7zm12.3 0H29v9h-9.7z"
          className="fill-background"
        />
        <path
          d="M13 12h10"
          strokeWidth="2"
          strokeLinecap="round"
          className="stroke-background"
        />
        <circle cx="9" cy="30" r="2" className="fill-background" />
        <circle cx="27" cy="30" r="2" className="fill-background" />
      </svg>
      <span className="font-extrabold tracking-[-0.055em]">TorontoGuessr</span>
    </span>
  );
}
