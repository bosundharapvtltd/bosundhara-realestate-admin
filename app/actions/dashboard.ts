"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/auth";
import type { DashboardStats } from "@/lib/types";

export async function getDashboardStats(): Promise<DashboardStats> {
  await requireAdmin();

  const [
    { count: totalProperties },
    { count: pendingProperties },
    { count: approvedProperties },
    { count: rejectedProperties },
    { count: totalMessages },
    { count: soldProperties },
    { count: totalReviews },
    { count: totalUsers },
  ] = await Promise.all([
    supabaseAdmin
      .from("properties")
      .select("*", { count: "exact", head: true }),
    supabaseAdmin
      .from("properties")
      .select("*", { count: "exact", head: true })
      .eq("published_status", "pending"),
    supabaseAdmin
      .from("properties")
      .select("*", { count: "exact", head: true })
      .eq("published_status", "approved"),
    supabaseAdmin
      .from("properties")
      .select("*", { count: "exact", head: true })
      .eq("published_status", "rejected"),
    supabaseAdmin
      .from("contact_messages")
      .select("*", { count: "exact", head: true }),
    supabaseAdmin
      .from("properties")
      .select("*", { count: "exact", head: true })
      .eq("published_status", "sold"),
    supabaseAdmin
      .from("property_reviews")
      .select("*", { count: "exact", head: true }),
    supabaseAdmin
      .from("users")
      .select("*", { count: "exact", head: true })
      .neq("role", "admin"),
  ]);

  return {
    totalProperties: totalProperties || 0,
    pendingProperties: pendingProperties || 0,
    approvedProperties: approvedProperties || 0,
    rejectedProperties: rejectedProperties || 0,
    totalMessages: totalMessages || 0,
    soldProperties: soldProperties || 0,
    totalReviews: totalReviews || 0,
    totalUsers: totalUsers || 0,
  };
}

export async function getRecentProperties() {
  await requireAdmin();

  const { data, error } = await supabaseAdmin
    .from("properties")
    .select(
      `
      id, title, price, status_type, property_type, published_status, 
      thumbnail_image_url, created_at, location,
      agent:user_id(full_name, email)
    `
    )
    .order("created_at", { ascending: false })
    .limit(5);

  if (error) {
    console.error("Error fetching recent properties:", error);
    return [];
  }

  return data || [];
}

export async function getRecentMessages() {
  await requireAdmin();

  const { data, error } = await supabaseAdmin
    .from("contact_messages")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(5);

  if (error) {
    console.error("Error fetching recent messages:", error);
    return [];
  }

  return data || [];
}

export async function getRecentReviews() {
  await requireAdmin();

  const { data, error } = await supabaseAdmin
    .from("property_reviews")
    .select(
      `
      id, rating, review_text, created_at,
      reviewer:user_id(full_name, profile_image_url),
      property:property_id(title)
    `
    )
    .order("created_at", { ascending: false })
    .limit(5);

  if (error) {
    console.error("Error fetching recent reviews:", error);
    return [];
  }

  return data || [];
}

/**
 * GET INSIGHTS DATA â€” time-series counts for properties, messages, reviews
 */
export async function getInsightsData(
  fromDate: string,
  toDate: string
): Promise<{
  properties: { date: string; count: number }[];
  messages: { date: string; count: number }[];
  reviews: { date: string; count: number }[];
}> {
  await requireAdmin();

  const [{ data: propsData }, { data: msgsData }, { data: revsData }] =
    await Promise.all([
      supabaseAdmin
        .from("properties")
        .select("created_at")
        .gte("created_at", fromDate)
        .lte("created_at", toDate)
        .order("created_at", { ascending: true }),
      supabaseAdmin
        .from("contact_messages")
        .select("created_at")
        .gte("created_at", fromDate)
        .lte("created_at", toDate)
        .order("created_at", { ascending: true }),
      supabaseAdmin
        .from("property_reviews")
        .select("created_at")
        .gte("created_at", fromDate)
        .lte("created_at", toDate)
        .order("created_at", { ascending: true }),
    ]);

  // Group by date (YYYY-MM-DD)
  const groupByDate = (items: { created_at: string }[] | null) => {
    const map: Record<string, number> = {};
    (items || []).forEach((item) => {
      const day = item.created_at.split("T")[0];
      map[day] = (map[day] || 0) + 1;
    });
    return Object.entries(map).map(([date, count]) => ({ date, count }));
  };

  return {
    properties: groupByDate(propsData),
    messages: groupByDate(msgsData),
    reviews: groupByDate(revsData),
  };
}

