interface StatCardProps {
  label: string;
  value: number | null;
  suffix?: string;
}

/** One labelled figure in an account summary list. */
export function StatCard({ label, value, suffix }: StatCardProps) {
  return (
    <div className="flex items-baseline justify-between gap-1 py-3 sm:flex-col sm:px-6 sm:py-0 sm:first:pl-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-xl font-semibold tracking-tight tabular sm:text-3xl">
        {value?.toLocaleString("en-CA") ?? "—"}
        {suffix && <span className="text-sm font-medium tracking-normal">{suffix}</span>}
      </dd>
    </div>
  );
}
