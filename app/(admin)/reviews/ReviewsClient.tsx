"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import {
  Search,
  Star,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Building2,
  BarChart3,
  Filter,
} from "lucide-react";
import toast from "react-hot-toast";
import type { PropertyReview } from "@/lib/types";
import { timeAgo } from "@/lib/utils";
import { deleteReview } from "@/app/actions/reviews";

interface ReviewsClientProps {
  reviews: PropertyReview[];
  total: number;
  page: number;
  totalPages: number;
  filters: { rating: number; search: string };
  stats: {
    totalReviews: number;
    averageRating: number;
    ratingDistribution: { 1: number; 2: number; 3: number; 4: number; 5: number };
  };
}

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

export default function ReviewsClient({
  reviews,
  total,
  page,
  totalPages,
  filters,
  stats,
}: ReviewsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.search);

  const updateFilters = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== "0" && value !== "all") {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.delete("page");
    router.push(`/reviews?${params.toString()}`);
  };

  const handleSearch = () => {
    updateFilters("search", search);
  };

  const handleDelete = (id: string) => {
    if (!confirm("Delete this review permanently?")) return;
    startTransition(async () => {
      const result = await deleteReview(id);
      if (result.success) {
        toast.success("Review deleted");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to delete");
      }
    });
  };

  const maxRatingCount = Math.max(
    ...Object.values(stats.ratingDistribution),
    1
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Reviews</h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage property reviews ({total} total)
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Average Rating */}
        <div className="admin-card p-5">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-xl bg-gradient-to-br from-yellow-400 to-amber-500 shadow-lg shadow-yellow-500/20">
              <Star className="w-6 h-6 text-white fill-white" />
            </div>
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wider font-medium">
                Average Rating
              </p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-3xl font-bold text-slate-900">
                  {stats.averageRating.toFixed(1)}
                </span>
                <div className="flex items-center gap-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={`w-4 h-4 ${
                        i < Math.round(stats.averageRating)
                          ? "text-yellow-400 fill-yellow-400"
                          : "text-slate-200"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Total Reviews */}
        <div className="admin-card p-5">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/20">
              <BarChart3 className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wider font-medium">
                Total Reviews
              </p>
              <span className="text-3xl font-bold text-slate-900">
                {stats.totalReviews}
              </span>
            </div>
          </div>
        </div>

        {/* Rating Distribution */}
        <div className="admin-card p-5">
          <p className="text-xs text-slate-400 uppercase tracking-wider font-medium mb-3">
            Distribution
          </p>
          <div className="space-y-1.5">
            {[5, 4, 3, 2, 1].map((rating) => {
              const count =
                stats.ratingDistribution[
                  rating as keyof typeof stats.ratingDistribution
                ];
              const percentage = (count / maxRatingCount) * 100;
              return (
                <div key={rating} className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 w-3">{rating}</span>
                  <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full transition-all duration-500"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400 w-5 text-right">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="admin-card p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search review content..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-lg text-sm bg-white"
            />
          </div>
          <select
            value={filters.rating}
            onChange={(e) => updateFilters("rating", e.target.value)}
            className="px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white min-w-[130px]"
          >
            <option value="0">All Ratings</option>
            <option value="5">5 Stars</option>
            <option value="4">4 Stars</option>
            <option value="3">3 Stars</option>
            <option value="2">2 Stars</option>
            <option value="1">1 Star</option>
          </select>
          <button onClick={handleSearch} className="btn-secondary">
            <Filter className="w-4 h-4" /> Filter
          </button>
        </div>
      </div>

      {/* Reviews List */}
      <div className="admin-card overflow-hidden">
        {reviews.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <Star className="w-16 h-16 mx-auto mb-4 opacity-20" />
            <p className="text-sm font-medium">No reviews found</p>
            <p className="text-xs mt-1">Reviews will appear here when users submit them</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reviews.map((review) => (
              <div
                key={review.id}
                className="flex items-start gap-4 px-5 py-4 hover:bg-slate-50/50 transition-colors"
              >
                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                  {(review.reviewer as any)?.full_name?.charAt(0)?.toUpperCase() || "?"}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-slate-800">
                      {(review.reviewer as any)?.full_name || "Anonymous"}
                    </p>
                    <div className="flex items-center gap-0.5">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${
                            i < review.rating
                              ? "text-yellow-400 fill-yellow-400"
                              : "text-slate-200"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {timeAgo(review.created_at)}
                    </span>
                  </div>

                  {/* Property info */}
                  {review.property && (
                    <div className="flex items-center gap-2 mt-1">
                      <div className="relative w-6 h-6 rounded overflow-hidden bg-slate-100 flex-shrink-0">
                        {(review.property as any)?.thumbnail_image_url ? (
                          <Image
                            src={(review.property as any).thumbnail_image_url}
                            alt=""
                            fill
                            unoptimized={isRemoteImageSrc((review.property as any)?.thumbnail_image_url)}
                            className="object-cover"
                            sizes="24px"
                          />
                        ) : (
                          <Building2 className="w-3 h-3 text-slate-300 m-1.5" />
                        )}
                      </div>
                      <p className="text-xs text-blue-600 font-medium truncate">
                        {(review.property as any)?.title || "Unknown Property"}
                      </p>
                    </div>
                  )}

                  <p className="text-sm text-slate-600 mt-2 leading-relaxed line-clamp-3">
                    {review.review_text}
                  </p>
                </div>

                {/* Delete */}
                <button
                  onClick={() => handleDelete(review.id)}
                  disabled={isPending}
                  className="p-2 rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-500 transition-colors flex-shrink-0"
                  title="Delete review"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
            <p className="text-xs text-slate-400">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.max(1, page - 1)));
                  router.push(`/reviews?${params.toString()}`);
                }}
                disabled={page <= 1}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 text-sm font-medium text-slate-600">
                {page}
              </span>
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.min(totalPages, page + 1)));
                  router.push(`/reviews?${params.toString()}`);
                }}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
