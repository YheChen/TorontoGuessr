"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingScreen, ErrorCard } from "@/components/site/states";
import { readAuthCallback } from "@/lib/auth-callback";
import { getSession } from "@/lib/auth-client";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";

/**
 * Where Supabase sign-in links land.
 *
 * Two shapes can arrive. With the default implicit flow the tokens are in the
 * URL hash and the shared Supabase client consumes them itself on construction,
 * so the work here is mostly waiting for the session to appear and reporting
 * failure clearly. The `code` shape is what PKCE produces and is exchanged
 * explicitly, so switching flowType later does not silently break sign-in.
 *
 * Deliberately reads location directly rather than through useSearchParams:
 * hash fragments are not visible to it at all, and it would force this route
 * into a Suspense boundary at build time for no benefit.
 */

type Stage = "working" | "done" | "failed" | "nothing";

/** How long the success state is shown before moving on. */
const REDIRECT_DELAY_MS = 1200;

/**
 * The implicit flow leaves credentials in the hash. Supabase clears it once it
 * has read them, but clear it again defensively so a token cannot be copied out
 * of the address bar or leak through a shared link.
 */
function scrubUrl() {
  if (typeof window === "undefined") return;
  window.history.replaceState(null, "", window.location.pathname);
}

type CallbackOutcome = { stage: Exclude<Stage, "working">; message?: string };

const INVALID_LINK = "That sign-in link could not be used. Request a new one.";

async function completeSignIn(): Promise<CallbackOutcome> {
  if (!isSupabaseConfigured) {
    return {
      stage: "failed",
      message: "Accounts are not available right now.",
    };
  }

  const result = readAuthCallback(window.location.search, window.location.hash);
  if (result.kind === "error") {
    return { stage: "failed", message: result.message };
  }

  if (result.kind === "code") {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        stage: "failed",
        message: "Accounts are not available right now.",
      };
    }
    const { error } = await supabase.auth.exchangeCodeForSession(result.code);
    return error
      ? { stage: "failed", message: INVALID_LINK }
      : { stage: "done" };
  }

  // An implicit sign-in may still be consuming the tokens in the URL.
  const attempts = result.kind === "tokens" ? 12 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (await getSession()) return { stage: "done" };
    if (attempt + 1 < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  return result.kind === "tokens"
    ? { stage: "failed", message: INVALID_LINK }
    : { stage: "nothing" };
}

export function AuthCallbackClient() {
  const router = useRouter();
  const [{ stage, message }, setOutcome] = useState<{
    stage: Stage;
    message?: string;
  }>({ stage: "working" });
  const request = useRef<Promise<CallbackOutcome> | null>(null);

  useEffect(() => {
    // Strict Mode runs setup twice. Both subscriptions share the same exchange
    // so a single-use link is spent once and the active one gets the result.
    let active = true;
    request.current ??= completeSignIn().catch((): CallbackOutcome => ({
      stage: "failed",
      message:
        "Couldn’t complete sign-in. Check your connection and try again.",
    }));
    void request.current.then((result) => {
      if (!active) return;
      scrubUrl();
      setOutcome(result);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (stage !== "done") return;
    const timer = setTimeout(() => router.replace("/"), REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [stage, router]);

  return (
    <section className="container max-w-5xl py-10 sm:py-14">
      <div className="mx-auto max-w-xl">
        {stage !== "done" && <h1 className="sr-only">Signing in</h1>}
        {stage === "working" && (
          <LoadingScreen
            title="Signing you in…"
            description="Checking your TorontoGuessr link."
          />
        )}

        {stage === "done" && (
          <div className="flex flex-col items-center gap-4 py-12 text-center">
            <CheckCircle2 aria-hidden="true" className="size-8 text-success" />
            <div role="status" className="space-y-2">
              <h1 className="text-2xl font-bold tracking-tight">
                You’re signed in
              </h1>
              <p className="text-sm text-muted-foreground">
                Taking you back to the home page…
              </p>
            </div>
            <Button asChild className="mt-1">
              <Link href="/">Continue</Link>
            </Button>
          </div>
        )}

        {stage === "nothing" && (
          <ErrorCard
            title="Nothing to confirm"
            message="Open the sign-in link from your email, or keep playing as a guest."
          />
        )}

        {stage === "failed" && (
          <ErrorCard title="That link did not work" message={message} />
        )}

        {stage !== "done" && (
          <div className="mt-5 flex justify-center">
            <Button asChild variant="outline">
              <Link href="/">Back home</Link>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
