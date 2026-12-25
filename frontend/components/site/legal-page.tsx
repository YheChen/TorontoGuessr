import type { ReactNode } from "react";
import { LEGAL_UPDATED, PRIVACY_EMAIL } from "@/lib/legal";

/** The shared shape of the privacy policy and the terms. */
export function LegalPage({
  title,
  intro,
  sections,
  children,
}: {
  title: string;
  intro: ReactNode;
  /** Id and heading of each section, for the contents list. */
  sections: readonly (readonly [id: string, heading: string])[];
  children: ReactNode;
}) {
  return (
    <article className="container max-w-5xl py-10 sm:py-14">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
        {title}
      </h1>
      <p className="mt-4 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground">
        {intro}
      </p>
      <p className="mt-4 text-sm text-muted-foreground">
        Last updated {LEGAL_UPDATED}
      </p>
      <nav aria-label="On this page" className="mt-8 border-y py-6">
        <ul className="grid gap-x-8 gap-y-2 text-sm font-medium sm:grid-cols-2 lg:grid-cols-3">
          {sections.map(([id, heading]) => (
            <li key={id}>
              <a href={`#${id}`} className="hover:text-primary hover:underline">
                {heading}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="max-w-3xl divide-y">{children}</div>
    </article>
  );
}

export function LegalSection({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 py-8 leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5"
    >
      <h2
        id={id}
        className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
      >
        {heading}
      </h2>
      {children}
    </section>
  );
}

export function PrivacyEmail() {
  return <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>;
}
