import { cn } from "@/lib/utils";

/** Shared period controls for the score table and activity chart. */
export function ScoreRange<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Time range"
      className="grid grid-cols-4 rounded-lg border bg-card p-1 sm:w-fit"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-10 rounded-md px-1 text-xs font-semibold transition-colors min-[380px]:text-sm sm:px-4",
            option.value === value
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
