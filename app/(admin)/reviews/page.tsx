import { getAllReviews, getReviewStats } from "@/app/actions/reviews";
import ReviewsClient from "./ReviewsClient";

export const dynamic = "force-dynamic";

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; rating?: string; search?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const filters = {
    rating: Number(params.rating) || 0,
    search: params.search || "",
  };

  const [result, reviewStats] = await Promise.all([
    getAllReviews(page, 10, filters),
    getReviewStats(),
  ]);

  return (
    <ReviewsClient
      reviews={result.data}
      total={result.total}
      page={result.page}
      totalPages={result.total_pages}
      filters={filters}
      stats={reviewStats}
    />
  );
}
