"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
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
  ChevronDown,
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

const ratingOptions = [
  { value: "0", label: "All Ratings" },
  { value: "5", label: "5 Stars" },
  { value: "4", label: "4 Stars" },
  { value: "3", label: "3 Stars" },
  { value: "2", label: "2 Stars" },
  { value: "1", label: "1 Star" },
] as const;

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
  const [ratingMenuOpen, setRatingMenuOpen] = useState(false);
  const [ratingMenuPosition, setRatingMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const ratingButtonRef = useRef<HTMLButtonElement | null>(null);

  const selectedRatingValue = String(filters.rating || 0);
  const selectedRatingLabel =
    ratingOptions.find((option) => option.value === selectedRatingValue)
      ?.label || ratingOptions[0].label;

  const updateRatingMenuPosition = () => {
    if (!ratingButtonRef.current || typeof window === "undefined") return;

    const rect = ratingButtonRef.current.getBoundingClientRect();
    const viewportPadding = 16;
    const width = Math.min(
      Math.max(rect.width, 150),
      window.innerWidth - viewportPadding * 2
    );
    const left = Math.min(
      Math.max(rect.left, viewportPadding),
      window.innerWidth - width - viewportPadding
    );

    setRatingMenuPosition({
      top: rect.bottom + 8,
      left,
      width,
    });
  };

  useEffect(() => {
    if (!ratingMenuOpen) return;

    updateRatingMenuPosition();

    const handleViewportChange = () => updateRatingMenuPosition();

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [ratingMenuOpen]);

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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {/* Average Rating */}
        <div className="admin-card p-4 sm:p-5">
          <div className="flex items-start gap-3 sm:items-center">
            <div className="p-3 rounded-xl bg-gradient-to-br from-yellow-400 to-amber-500 shadow-lg shadow-yellow-500/20">
              <Star className="w-6 h-6 text-white fill-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 uppercase tracking-wider font-medium">
                Average Rating
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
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
        <div className="admin-card p-4 sm:p-5">
          <div className="flex items-start gap-3 sm:items-center">
            <div className="p-3 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/20">
              <BarChart3 className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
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
        <div className="admin-card p-4 sm:col-span-2 sm:p-5 xl:col-span-1">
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
        <div className="flex flex-col gap-3 lg:flex-row">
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
          <div className="w-full lg:w-auto lg:min-w-[150px]">
            <button
              ref={ratingButtonRef}
              type="button"
              onClick={() => {
                if (ratingMenuOpen) {
                  setRatingMenuOpen(false);
                  return;
                }

                updateRatingMenuPosition();
                setRatingMenuOpen(true);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 transition-colors hover:border-slate-300"
              aria-haspopup="listbox"
              aria-expanded={ratingMenuOpen}
            >
              <span>{selectedRatingLabel}</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${
                  ratingMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>
          <button
            onClick={handleSearch}
            className="btn-secondary w-full justify-center lg:w-auto"
          >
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
                className="px-4 py-4 transition-colors hover:bg-slate-50/50 sm:px-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {/* Avatar */}
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-sm font-bold text-white">
                      {(review.reviewer as any)?.full_name?.charAt(0)?.toUpperCase() || "?"}
                    </div>

                    {/* Content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="break-words text-sm font-semibold text-slate-800">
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
                        <div className="mt-1 flex items-start gap-2 sm:items-center">
                          <div className="relative h-6 w-6 flex-shrink-0 overflow-hidden rounded bg-slate-100">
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
                              <Building2 className="m-1.5 h-3 w-3 text-slate-300" />
                            )}
                          </div>
                          <p className="break-words text-xs font-medium text-blue-600 sm:truncate">
                            {(review.property as any)?.title || "Unknown Property"}
                          </p>
                        </div>
                      )}

                      <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-slate-600 sm:line-clamp-3">
                        {review.review_text}
                      </p>
                    </div>
                  </div>

                  {/* Delete */}
                  <button
                    onClick={() => handleDelete(review.id)}
                    disabled={isPending}
                    className="inline-flex items-center gap-2 self-end rounded-lg px-2 py-2 text-sm text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500 disabled:opacity-60 sm:self-start sm:px-2 sm:text-base"
                    title="Delete review"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span className="sm:hidden">Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-center text-xs text-slate-400 sm:text-left">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center justify-center gap-1">
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.max(1, page - 1)));
                  router.push(`/reviews?${params.toString()}`);
                }}
                disabled={page <= 1}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-30 sm:p-1.5"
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
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-30 sm:p-1.5"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {ratingMenuOpen &&
        ratingMenuPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setRatingMenuOpen(false)}
            />
            <div
              className="fixed z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
              style={{
                top: ratingMenuPosition.top,
                left: ratingMenuPosition.left,
                width: ratingMenuPosition.width,
              }}
              role="listbox"
            >
              {ratingOptions.map((option) => {
                const isActive = selectedRatingValue === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setRatingMenuOpen(false);
                      updateFilters("rating", option.value);
                    }}
                    className={`flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors ${
                      isActive
                        ? "bg-blue-50 text-blue-700 font-medium"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                    role="option"
                    aria-selected={isActive}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
