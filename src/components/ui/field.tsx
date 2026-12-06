import * as React from "react";

import { fieldAria } from "@/components/ui/field-aria";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FieldProps = {
  label?: React.ReactNode;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
};

/**
 * Form field wrapper: label + control + error/hint text. Keeps spacing and
 * error presentation consistent across forms.
 *
 * The error and hint are not just rendered — fieldAria points the control at
 * whichever one applies, so a screen reader reads it out with the field. See
 * field-aria.ts, which is where that logic lives and is tested.
 */
function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  className,
  children,
}: FieldProps) {
  const { control, errorId, hintId } = fieldAria({ htmlFor, error, hint, children });

  return (
    <div className={cn("grid gap-1.5", className)}>
      {label ? (
        <Label htmlFor={htmlFor}>
          {label}
          {required ? <span className="text-destructive">*</span> : null}
        </Label>
      ) : null}
      {control}
      {error ? (
        // role="alert" so a message that appears after a failed submit is
        // announced then, not only if focus later wanders onto the field.
        <p id={errorId} role="alert" className="text-xs font-semibold text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs font-medium text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export { Field };
