"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { ContactMessage } from "@/lib/types";

/**
 * GET ALL CONTACT MESSAGES with pagination and filters
 */
export async function getContactMessages(
  page: number = 1,
  limit: number = 10,
  filters?: { status?: string; search?: string }
) {
  await requireAdmin();

  let query = supabaseAdmin
    .from("contact_messages")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  if (filters?.search) {
    query = query.or(
      `name.ilike.%${filters.search}%,email.ilike.%${filters.search}%,subject.ilike.%${filters.search}%`
    );
  }

  const offset = (page - 1) * limit;
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;

  if (error) {
    console.error("Error fetching messages:", error);
    return { data: [], total: 0, page, limit, total_pages: 0 };
  }

  return {
    data: (data as ContactMessage[]) || [],
    total: count || 0,
    page,
    limit,
    total_pages: Math.ceil((count || 0) / limit),
  };
}

/**
 * GET SINGLE MESSAGE
 */
export async function getMessageById(
  messageId: string
): Promise<ContactMessage | null> {
  await requireAdmin();

  const { data, error } = await supabaseAdmin
    .from("contact_messages")
    .select("*")
    .eq("id", messageId)
    .single();

  if (error || !data) return null;
  return data as ContactMessage;
}

/**
 * UPDATE MESSAGE STATUS
 */
export async function updateMessageStatus(
  messageId: string,
  status: "new" | "read" | "replied"
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();

  const { error } = await supabaseAdmin
    .from("contact_messages")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", messageId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/messages");
  revalidatePath("/");
  return { success: true };
}

/**
 * DELETE MESSAGE
 */
export async function deleteMessage(
  messageId: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();

  const { error } = await supabaseAdmin
    .from("contact_messages")
    .delete()
    .eq("id", messageId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/messages");
  revalidatePath("/");
  return { success: true };
}

