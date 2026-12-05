/**
 * The terms the add-suspect collection notice commits us to.
 *
 * These are the values a member sees before they tick the consent box, and the
 * version string is stored on every row so we can prove which notice was on
 * screen at the time. Changing any of them changes what people agreed to:
 * bump SUSPECT_NOTICE_VERSION in the same edit, so old rows keep pointing at
 * the wording they were captured under.
 *
 * Owner-confirmed 2026-12-06: the lawful basis is the suspect's consent, and a
 * member's attestation that they hold it is sufficient to record. The Data
 * Protection Officer is the owner.
 */

/** Stamped on gema.prospects.consent_notice_version at insert time. */
export const SUSPECT_NOTICE_VERSION = "2026-12-06";

/**
 * How long an unconverted suspect is kept after the member's last contact
 * with them. Nothing enforces this yet — no job deletes expired rows — so it
 * is a promise the notice makes and a sweep still has to keep.
 */
export const SUSPECT_RETENTION_MONTHS = 24;

/**
 * Where a suspect writes to exercise their rights. This mailbox has to exist
 * and be read, or the notice is false. Deliberately a role address, never a
 * personal one.
 */
export const PRIVACY_CONTACT = "privacy@gutguard.ph";
