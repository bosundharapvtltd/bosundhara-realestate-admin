"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { PropertyReview } from "@/lib/types";

/**
 * GET ALL REVIEWS with pagination
 */
export async function getAllReviews(
  page: number = 1,
  limit: number = 10,
  filters?: { rating?: number; search?: string }
) {
  await requireAdmin();

  let query = supabaseAdmin
    .from("property_reviews")
    .select(
      `
      id, property_id, user_id, rating, review_text, created_at, updated_at,
      reviewer:user_id(id, full_name, email, profile_image_url),
      property:property_id(id, title, thumbnail_image_url)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false });

  if (filters?.rating && filters.rating > 0) {
    query = query.eq("rating", filters.rating);
  }

  if (filters?.search) {
    query = query.ilike("review_text", `%${filters.search}%`);
  }

  const offset = (page - 1) * limit;
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;

  if (error) {
    console.error("Error fetching reviews:", error);
    return { data: [], total: 0, page, limit, total_pages: 0 };
  }

  return {
    data: (data as unknown as PropertyReview[]) || [],
    total: count || 0,
    page,
    limit,
    total_pages: Math.ceil((count || 0) / limit),
  };
}

/**
 * DELETE REVIEW
 */
export async function deleteReview(
  reviewId: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();

  // Also delete associated feedback
  await supabaseAdmin
    .from("property_review_feedback")
    .delete()
    .eq("review_id", reviewId);

  const { error } = await supabaseAdmin
    .from("property_reviews")
    .delete()
    .eq("id", reviewId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/reviews");
  revalidatePath("/");
  return { success: true };
}

/**
 * GET REVIEW STATS
 */
export async function getReviewStats() {
  await requireAdmin();

  const { data } = await supabaseAdmin
    .from("property_reviews")
    .select("rating");

  if (!data || data.length === 0) {
    return {
      totalReviews: 0,
      averageRating: 0,
      ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    };
  }

  const ratingRows = (data || []) as Array<{ rating: number | null }>;

  const totalReviews = ratingRows.length;
  const sumRating = ratingRows.reduce((sum, row) => sum + Number(row.rating || 0), 0);
  const averageRating = totalReviews > 0 ? sumRating / totalReviews : 0;

  const ratingDistribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  ratingRows.forEach((row) => {
    const key = Number(row.rating) as keyof typeof ratingDistribution;
    if (ratingDistribution[key] !== undefined) {
      ratingDistribution[key]++;
    }
  });

  return { totalReviews, averageRating, ratingDistribution };
}

