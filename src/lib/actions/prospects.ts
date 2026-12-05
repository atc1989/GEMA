"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireMember } from "@/lib/auth/require-member";
import type { ProspectStage } from "@/lib/database/types";
import { addSuspectSchema, type AddSuspectInput } from "@/lib/schemas/prospect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type FieldErrors = Record<string, string[] | undefined>;

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

const updateProspectStageSchema = z.object({
  prospectId: z.string().uuid(),
  stage: z.enum(["new", "registered", "attended", "followup", "expired"]),
});

export async function updateProspectStage(input: {
  prospectId: string;
  stage: ProspectStage;
}): Promise<ActionResult<{ id: string; stage: ProspectStage; lastContactedAt: string | null }>> {
  const ctx = await requireMember();

  if (ctx.member.status !== "active") {
    return { ok: false, error: "Only active members can update prospects." };
  }

  const parsed = updateProspectStageSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid prospect update." };
  }

  const values = parsed.data;
  const supabase = await createSupabaseServerClient();
  const lastContactedAt = values.stage === "followup" ? new Date().toISOString() : undefined;

  const { data, error } = await supabase
    .from("prospects")
    .update({
      stage: values.stage,
      ...(lastContactedAt ? { last_contacted_at: lastContactedAt } : {}),
    })
    .eq("id", values.prospectId)
    .eq("sponsor_member_id", ctx.member.id)
    .is("converted_member_id", null)
    .select("id, stage, last_contacted_at")
    .maybeSingle();

  if (error) {
    return { ok: false, error: "Could not update prospect. Please try again." };
  }

  if (!data) {
    return { ok: false, error: "Prospect not found or already converted." };
  }

  revalidatePath("/member/prospects");

  return {
    ok: true,
    data: {
      id: data.id,
      stage: data.stage,
      lastContactedAt: data.last_contacted_at,
    },
  };
}

/**
 * Which version of the collection notice the add-suspect dialog was showing
 * when consent was recorded. "draft-0" is deliberate and temporary: the
 * approved notice wording has not been issued yet, so every row captured
 * before it lands stays identifiable.
 */
const SUSPECT_NOTICE_VERSION = "draft-0";

/**
 * Adds a suspect to the signed-in member's own list — a person they wrote
 * down, who has not registered for anything. This is the only way a prospect
 * row gets created by a member; every other path runs off a registration.
 */
export async function addSuspect(input: AddSuspectInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireMember();

  if (ctx.member.status !== "active") {
    return { ok: false, error: "Only active members can add suspects." };
  }

  const parsed = addSuspectSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const values = parsed.data;
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("prospects")
    .insert({
      // Never taken from the client. prospects_insert_public does not constrain
      // this column, so the signed-in member is the only trustworthy source
      // for it — a submitted sponsor id would otherwise be honoured.
      sponsor_member_id: ctx.member.id,
      full_name: values.fullName,
      phone: values.phone ?? null,
      stage: "new",
      source: "member_entry",
      // The INSERT policy requires consent_privacy, and the three columns
      // beside it carry who consented, when, and under which notice. The
      // suspect is not present, so this is the member's attestation.
      consent_privacy: true,
      consent_source: "member_attested",
      consent_recorded_at: new Date().toISOString(),
      consent_notice_version: SUSPECT_NOTICE_VERSION,
    })
    .select("id")
    .maybeSingle();

  if (error) {
    // 23505 is unique_violation: uniq_prospect_sponsor_phone already holds
    // this number for this member.
    if (error.code === "23505") {
      return {
        ok: false,
        error: "That number is already on your list.",
        fieldErrors: { phone: ["This person is already one of your prospects."] },
      };
    }

    return { ok: false, error: "Could not add this suspect. Please try again." };
  }

  if (!data) {
    return { ok: false, error: "Could not add this suspect. Please try again." };
  }

  revalidatePath("/member/prospects");

  return { ok: true, data: { id: data.id } };
}

/**
 * Removes a suspect the member typed in themselves.
 *
 * The real guard is prospects_delete_own_member_entry (see
 * supabase/suspect_delete.sql), which refuses anything that arrived through
 * registration or has event registrations pointing at it. The filters repeated
 * here are so a blocked delete comes back as a sentence the member can act on
 * instead of a silent no-op.
 */
export async function deleteSuspect(input: {
  prospectId: string;
}): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireMember();

  if (ctx.member.status !== "active") {
    return { ok: false, error: "Only active members can remove suspects." };
  }

  const parsed = z.object({ prospectId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid suspect." };
  }

  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("prospects")
    .delete()
    .eq("id", parsed.data.prospectId)
    .eq("sponsor_member_id", ctx.member.id)
    .eq("source", "member_entry")
    .is("converted_member_id", null)
    .is("converted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, error: "Could not remove this suspect. Please try again." };
  }

  // RLS filtered it out: it is someone who registered, or already converted,
  // or has event registrations attached. Deleting it would detach that history.
  if (!data) {
    return {
      ok: false,
      error: "Only suspects you added by hand can be removed. This one has event history.",
    };
  }

  revalidatePath("/member/prospects");

  return { ok: true, data: { id: data.id } };
}
