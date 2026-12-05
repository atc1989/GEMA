"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { UserPlus, X } from "lucide-react";

import { addSuspect, type FieldErrors } from "@/lib/actions/prospects";
import { addSuspectSchema, type AddSuspectInput } from "@/lib/schemas/prospect";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Adds one suspect to the member's own list.
 *
 * The collection notice below is deliberately incomplete and must not be
 * treated as finished. Under the Philippine Data Privacy Act a notice at the
 * point of collection carries seven elements; the four that are true of this
 * code are stated. The remaining three — the lawful basis, how long an
 * unconverted prospect is kept, and the DPO's contact details — are not
 * invented here, and GEMA has no privacy notice page to link to either. They
 * are the launch gate for this feature, not a detail to fill in later.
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
              <p className="text-xs font-medium leading-5 text-muted-foreground">
                Their name and number are stored so you can invite them to your events and track
                your follow-ups. Only you and a Gutguard admin can see this entry. To have it
                corrected or removed, ask your admin.
              </p>
            </div>

            <label className="flex items-start gap-3" htmlFor="suspectConsentAttested">
              <Checkbox id="suspectConsentAttested" {...register("consentAttested")} />
              <span className="text-sm font-semibold leading-5">
                This person agreed to be on my list.
                <span className="text-destructive"> *</span>
              </span>
            </label>
            {errors.consentAttested?.message ? (
              <p className="text-xs font-semibold text-destructive">
                {errors.consentAttested.message}
              </p>
            ) : null}

            {errors.root?.message ? (
              <p className="text-sm font-semibold text-destructive">{errors.root.message}</p>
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
