import * as React from "react";

/**
 * The screen-reader wiring behind <Field>, kept out of field.tsx so it can be
 * tested. Node's test runner strips types from .ts but cannot parse the JSX in
 * a .tsx, and this repo has no transform step — so logic that needs a test
 * lives here and field.tsx stays markup.
 */

/**
 * Finds the control a field labels and hands it the id of the error or hint
 * text, so a screen reader reads them out with the field instead of leaving
 * them as loose paragraphs nobody is pointed at.
 *
 * The control is identified by `id === htmlFor` — the same pairing the <label>
 * already relies on. Matching on the id rather than on the element's type is
 * what keeps the aria off layout wrappers: a third of the fields in this app
 * wrap their input in a flex or grid <div>, and `aria-invalid` on a <div> is
 * invalid ARIA, not a near miss. Recursing means those wrapped controls are
 * wired too; when nothing matches, the tree is returned untouched.
 *
 * A control that already sets its own value keeps it — some forms set
 * aria-invalid by hand, and silently overriding them would be a regression
 * dressed up as a fix.
 */
function describeControl(
  node: React.ReactNode,
  htmlFor: string,
  describedBy: string | undefined,
  invalid: boolean,
): React.ReactNode {
  if (!React.isValidElement(node)) return node;

  const props = node.props as Record<string, unknown> & { children?: React.ReactNode };

  if (props.id === htmlFor) {
    const own =
      typeof props["aria-describedby"] === "string" ? props["aria-describedby"] : undefined;
    const merged = [own, describedBy].filter(Boolean).join(" ");

    return React.cloneElement(node as React.ReactElement<Record<string, unknown>>, {
      "aria-describedby": merged || undefined,
      "aria-invalid": props["aria-invalid"] ?? (invalid ? true : undefined),
    });
  }

  if (props.children == null) return node;

  return React.cloneElement(
    node as React.ReactElement<Record<string, unknown>>,
    undefined,
    React.Children.map(props.children, (child) =>
      describeControl(child, htmlFor, describedBy, invalid),
    ),
  );
}

export type FieldAria = {
  /** The children, with the control wired to whichever text describes it. */
  control: React.ReactNode;
  /** id for the error paragraph, or undefined when there is no htmlFor. */
  errorId: string | undefined;
  /** id for the hint paragraph, or undefined when there is no htmlFor. */
  hintId: string | undefined;
};

export function fieldAria({
  htmlFor,
  error,
  hint,
  children,
}: {
  htmlFor?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}): FieldAria {
  const errorId = htmlFor ? `${htmlFor}-error` : undefined;
  const hintId = htmlFor ? `${htmlFor}-hint` : undefined;

  // Error wins: when a field has been rejected, the reason matters more than
  // the hint that failed to prevent it.
  const describedBy = error ? errorId : hint ? hintId : undefined;

  // Without an htmlFor there is no way to tell which descendant is the control,
  // so the field renders exactly as it always has rather than guessing.
  const control = htmlFor
    ? React.Children.map(children, (child) =>
        describeControl(child, htmlFor, describedBy, Boolean(error)),
      )
    : children;

  return { control, errorId, hintId };
}
