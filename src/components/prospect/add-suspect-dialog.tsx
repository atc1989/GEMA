"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { UserPlus, X } from "lucide-react";

import { addSuspect, type FieldErrors } from "@/lib/actions/prospects";
import { PRIVACY_CONTACT, SUSPECT_RETENTION_MONTHS } from "@/lib/privacy";
import { addSuspectSchema, type AddSuspectInput } from "@/lib/schemas/prospect";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Adds one suspect to the member's own list.
 *
 * The notice below is the collection notice required at the point of
 * collection, carrying the seven elements the Philippine Data Privacy Act
 * asks for. Its terms live in src/lib/privacy.ts, and the version string is
 * stored on every row — so edit the wording and the version together, or we
 * lose the ability to say what a given person actually agreed to.
 */
export function AddSuspectDialog({ className }: { className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<AddSuspectInput>({
    resolver: zodResolver(addSuspectSchema),
    defaultValues: { fullName: "", phone: "", consentAttested: false },
  });

  /**
   * Closing has to clear the form itself. Base UI only calls onOpenChange for
   * changes it originates, so flipping `open` from our own buttons would leave
   * the typed values and the red validation messages sitting there, waiting to
   * greet whoever opens the dialog next.
   */
  const closeDialog = () => {
    setOpen(false);
    reset();
  };

  const applyFieldErrors = (fieldErrors?: FieldErrors) => {
    if (!fieldErrors) return;
    for (const [name, messages] of Object.entries(fieldErrors)) {
      if (messages?.length) {
        setError(name as keyof AddSuspectInput, { message: messages[0] });
      }
    }
  };

  const onSubmit = handleSubmit((values) => {
    startTransition(async () => {
      const result = await addSuspect(values);

      if (!result.ok) {
        applyFieldErrors(result.fieldErrors);
        setError("root", { message: result.error });
        return;
      }

      // The row carries a consent record, so nothing is patched into the list
      // by hand: the server is the only place that knows what was stored.
      closeDialog();
      router.refresh();
    });
  });

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        // Closing mid-save would strip the pending state off the screen while
        // the insert is still running.
        if (pending) return;
        if (next) setOpen(true);
        else closeDialog();
      }}
    >
      <Dialog.Trigger
        className={cn(buttonVariants({ variant: "brand" }), className)}
        disabled={pending}
      >
        <UserPlus aria-hidden="true" />
        Add suspect
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl bg-card shadow-xl outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[80vh] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
          <div className="flex items-start justify-between gap-3 border-b border-border/60 px-5 py-4">
            <Dialog.Title className="font-heading text-base font-black tracking-tight">
              Add a suspect
            </Dialog.Title>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close"
              onClick={closeDialog}
              disabled={pending}
            >
              <X aria-hidden="true" />
            </Button>
          </div>

          <form onSubmit={onSubmit} className="grid gap-4 overflow-y-auto px-5 py-4">
            <Field
              label="Full name"
              htmlFor="suspectFullName"
              required
              error={errors.fullName?.message}
            >
              <Input
                id="suspectFullName"
                autoComplete="off"
                className="text-base"
                {...register("fullName")}
              />
            </Field>

            <Field
              label="Mobile number"
              htmlFor="suspectPhone"
              error={errors.phone?.message}
              hint="Optional. Add it when you have it, so nobody lands on your list twice."
            >
              <Input
                id="suspectPhone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                className="text-base"
                {...register("phone")}
              />
            </Field>

            <div className="grid gap-2 rounded-2xl bg-secondary/60 px-4 py-3">
              <p className="text-xs font-bold tracking-tight">What Gutguard does with this</p>
              {/* Not text-muted-foreground: on bg-secondary/60 it measures 4.45:1,
                  a hair under the 4.5:1 axe requires. The bold <dt> already
                  separates term from detail without dimming the detail. */}
              <dl className="grid gap-1.5 text-xs font-medium leading-5">
                <div>
                  <dt className="inline font-bold text-foreground">What we keep: </dt>
                  <dd className="inline">their full name and mobile number, nothing else.</dd>
                </div>
                <div>
                  <dt className="inline font-bold text-foreground">Why: </dt>
                  <dd className="inline">
                    so you can invite them to Gutguard events and keep track of your follow-ups.
                  </dd>
                </div>
                <div>
                  <dt className="inline font-bold text-foreground">Our basis: </dt>
                  <dd className="inline">their consent, which you are confirming below.</dd>
                </div>
                <div>
                  <dt className="inline font-bold text-foreground">Who sees it: </dt>
                  <dd className="inline">
                    you and Gutguard admins. We do not sell it or pass it to anyone else.
                  </dd>
                </div>
                <div>
                  <dt className="inline font-bold text-foreground">How long: </dt>
                  <dd className="inline">
                    until you delete them, or {SUSPECT_RETENTION_MONTHS} months after your last
                    contact with them, whichever comes first.
                  </dd>
                </div>
                <div>
                  <dt className="inline font-bold text-foreground">Their rights: </dt>
                  <dd className="inline">
                    they can ask to see, correct or delete what we hold. You can delete them here;
                    for anything else they can write to{" "}
                    <a className="font-bold text-foreground underline" href={`mailto:${PRIVACY_CONTACT}`}>
                      {PRIVACY_CONTACT}
                    </a>
                    , which also reaches our Data Protection Officer.
                  </dd>
                </div>
              </dl>
            </div>

            <label className="flex items-start gap-3" htmlFor="suspectConsentAttested">
              <Checkbox
                id="suspectConsentAttested"
                aria-invalid={errors.consentAttested ? true : undefined}
                aria-describedby={
                  errors.consentAttested ? "suspectConsentAttestedError" : undefined
                }
                {...register("consentAttested")}
              />
              <span className="text-sm font-semibold leading-5">
                This person agreed to be on my list.
                <span className="text-destructive"> *</span>
              </span>
            </label>
            {errors.consentAttested?.message ? (
              <p
                id="suspectConsentAttestedError"
                className="text-xs font-semibold text-destructive"
              >
                {errors.consentAttested.message}
              </p>
            ) : null}

            {/* role="alert" so a refusal from the server — a duplicate number,
                or an insert the policy rejected — is announced, not just shown. */}
            {errors.root?.message ? (
              <p role="alert" className="text-sm font-semibold text-destructive">
                {errors.root.message}
              </p>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                type="button"
                onClick={closeDialog}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="brand" disabled={pending}>
                {pending ? "Adding…" : "Add suspect"}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
