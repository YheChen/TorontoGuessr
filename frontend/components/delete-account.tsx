"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteAccount } from "@/lib/api";
import { signOut } from "@/lib/auth-client";
import { forgetName } from "@/lib/leaderboard-name";
import { clearStreak } from "@/lib/streak";

/** Self-serve account deletion, for guest accounts as well as email ones. */
export function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not delete your account. Please try again.",
      );
      setDeleting(false);
      return;
    }

    // The account is gone. Clear what this browser kept from it, or the next
    // account made here would inherit the old streak and name.
    clearStreak();
    forgetName();
    try {
      await signOut();
    } catch {
      // The server has nothing left to sign out of.
    }
    onDeleted();
  };

  return (
    <section
      aria-labelledby="delete-account-heading"
      className="mt-12 border-t pt-8"
    >
      <h2
        id="delete-account-heading"
        className="text-xl font-semibold tracking-tight"
      >
        Delete account
      </h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
        This erases your email, display name, streaks and sign-in. Your past
        games stay on the leaderboard without your name.
      </p>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (deleting) return;
          setError(null);
          setOpen(next);
        }}
      >
        <AlertDialogTrigger asChild>
          <Button type="button" variant="outline" className="mt-4 text-destructive">
            <Trash2 aria-hidden="true" />
            Delete account
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              Your streaks, display name and game history will be gone for good.
              We can’t bring them back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              Keep my account
            </AlertDialogCancel>
            {/* Not an AlertDialogAction: that closes the dialog on click, which
                would hide the error when a deletion fails. */}
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
