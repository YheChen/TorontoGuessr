import Link from "next/link";

/** The line under every form that creates or opens an account. */
export function LegalConsent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <p className="mt-3 text-xs leading-relaxed text-muted-foreground [&_a]:underline [&_a]:underline-offset-2">
      By continuing you agree to the{" "}
      <Link href="/terms" onClick={onNavigate}>
        terms of use
      </Link>{" "}
      and{" "}
      <Link href="/privacy" onClick={onNavigate}>
        privacy policy
      </Link>
      .
    </p>
  );
}
