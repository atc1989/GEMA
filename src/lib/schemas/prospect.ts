import { z } from "zod";

/**
 * ponytail: PH-only normalization to +639…; other countries pass through as
 * typed. Shared by the public registration form and by member-entered
 * suspects, so the same number cannot land on one list twice under two
 * spellings and slip past uniq_prospect_sponsor_phone.
 */
export function normalizePhMobile(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  if (/^09\d{9}$/.test(digits)) return `+63${digits.slice(1)}`;
  if (/^9\d{9}$/.test(digits)) return `+63${digits}`;
  if (/^639\d{9}$/.test(digits)) return `+${digits}`;
  return digits;
}

export const prospectRegistrationSchema = z.object({
  eventId: z.string().uuid(),
  fullName: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: z
    .string()
    .trim()
    .min(7, "Enter a valid mobile number.")
    .max(20)
    .regex(/^[0-9+()\-\s]+$/, "Mobile number contains invalid characters.")
    .transform(normalizePhMobile),
  email: z.string().trim().email("Enter a valid email address.").max(160),
  consentPrivacy: z
    .boolean()
    .refine((v) => v === true, "You must agree to the privacy terms to register."),
  consentMarketing: z.boolean().optional().default(false),
  refCode: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((v) => (v ? v : undefined)),
  /**
   * Arrival window, on scheduled events only. Reaches the parser as "" from the
   * no-JS <select> and as null from an unscheduled booking, so it cannot be a
   * bare .uuid().optional(). The RPC is the real gate: it rejects a missing
   * slot on a scheduled event and a supplied one on an unscheduled event.
   */
  slotId: z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.string().uuid().safeParse(v).success, {
      message: "Pick an arrival time.",
    }),
  /**
   * Joining the queue instead of taking a window, because every window has
   * gone. The RPC enforces the cap and refuses standby on an event that does
   * not offer it.
   */
  standby: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === "true" || v === "on"),
  /**
   * Which day of a multi-day run they mean to come. "YYYY-MM-DD" in the event's
   * timezone. Without it a standby guest belongs to neither Friday nor
   * Saturday and drops out of every per-day count.
   */
  standbyDay: z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || /^\d{4}-\d{2}-\d{2}$/.test(v), {
      message: "Pick the day you are coming.",
    }),
});

export type ProspectRegistrationInput = z.input<typeof prospectRegistrationSchema>;
export type ProspectRegistrationValues = z.output<typeof prospectRegistrationSchema>;

/**
 * A suspect a member typed onto their own list. Name and phone only: the
 * person is not present to be asked anything else, and fields kept "for later"
 * are exactly what data minimisation forbids. Age, birthday and civil status
 * are sensitive personal information in the Philippines and must stay off this
 * form entirely — they would reclassify the row.
 *
 * Phone is optional because the list starts life as names on paper; a member
 * writing down 256 people will not have a number for all of them. Only rows
 * that carry one are covered by uniq_prospect_sponsor_phone.
 */
export const addSuspectSchema = z.object({
  fullName: z.string().trim().min(2, "Enter their full name.").max(120),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9+()\-\s]*$/, "Mobile number contains invalid characters.")
    .transform((v) => (v ? normalizePhMobile(v) : undefined))
    .refine((v) => v === undefined || v.length >= 7, "Enter a valid mobile number, or leave it blank.")
    .optional(),
  /**
   * The member attesting that this person agreed to be listed. It is not the
   * suspect's own consent — they are not here — which is why the row records
   * consent_source = 'member_attested' rather than 'self'.
   */
  consentAttested: z
    .boolean()
    .refine((v) => v === true, "Confirm you have their permission before adding them."),
});

export type AddSuspectInput = z.input<typeof addSuspectSchema>;
export type AddSuspectValues = z.output<typeof addSuspectSchema>;
