"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  Search,
  Building2,
  Eye,
  Trash2,
  Star,
  CheckCircle2,
  XCircle,
  Tag,
  RotateCcw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MoreVertical,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Property } from "@/lib/types";
import {
  formatPrice,
  formatDate,
  getStatusColor,
  capitalize,
} from "@/lib/utils";
import {
  approveProperty,
  rejectProperty,
  markAsSold,
  markAsUnsold,
  deleteProperty,
  toggleFeatured,
} from "@/app/actions/properties";

interface PropertiesClientProps {
  properties: Property[];
  total: number;
  page: number;
  totalPages: number;
  filters: {
    status: string;
    property_type: string;
    location: string;
    search: string;
    date: string;
  };
  locationOptions: string[];
}

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

export default function PropertiesClient({
  properties,
  total,
  page,
  totalPages,
  filters,
  locationOptions,
}: PropertiesClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.search);
  const [actionMenu, setActionMenu] = useState<string | null>(null);
  const [rejectModal, setRejectModal] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const effectiveLocationOptions = useMemo(() => {
    const options: string[] = [];
    const seen = new Set<string>();

    locationOptions.forEach((item) => {
      const normalized = item.trim();
      const key = normalized.toLowerCase();
      if (!normalized || seen.has(key)) return;
      seen.add(key);
      options.push(normalized);
    });

    return options;
  }, [locationOptions]);

  const updateFilters = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== "all") {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.delete("page");
    router.push(`/properties?${params.toString()}`);
  };

  const handleSearch = () => {
    updateFilters("search", search);
  };

  const getPublicVisitUrl = (propertyId: string) => {
    const mainURL = process.env.NEXT_PUBLIC_MAIN_SITE_URL || "http://localhost:3000";
    return `${mainURL}/properties/${propertyId}`;
  };

  const handleAction = async (
    action: "approve" | "reject" | "sold" | "unsold" | "delete" | "feature" | "unfeature",
    propertyId: string,
    reason?: string
  ) => {
    setActionMenu(null);
    startTransition(async () => {
      let result;
      switch (action) {
        case "approve":
          result = await approveProperty(propertyId);
          break;
        case "reject":
          result = await rejectProperty(propertyId, reason || "");
          break;
        case "sold":
          result = await markAsSold(propertyId);
          break;
        case "unsold":
          result = await markAsUnsold(propertyId);
          break;
        case "delete":
          if (!confirm("Are you sure you want to delete this property?"))
            return;
          result = await deleteProperty(propertyId);
          break;
        case "feature":
          result = await toggleFeatured(propertyId, true);
          break;
        case "unfeature":
          result = await toggleFeatured(propertyId, false);
          break;
      }

      if (result?.success) {
        const successLabel =
          action === "feature"
            ? "featured"
            : action === "unfeature"
              ? "unfeatured"
              : action === "sold"
                ? "marked as sold out"
                : action === "unsold"
                  ? "marked as unsold"
                : `${action}d`;
        toast.success(
          `Property ${successLabel} successfully`
        );
        router.refresh();
      } else {
        toast.error(result?.error || "Action failed");
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Properties</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage all property listings ({total} total)
          </p>
        </div>
        <Link href="/post-property" className="btn-primary">
          <Building2 className="w-4 h-4" /> Post Property
        </Link>
      </div>

      {/* Filters Bar */}
      <div className="admin-card p-4">
        <div className="flex flex-col gap-3 xl:flex-row">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by title, address, location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-lg text-sm bg-white focus:border-blue-500"
            />
          </div>

          {/* Status filter */}
          <select
            value={filters.status}
            onChange={(e) => updateFilters("status", e.target.value)}
            className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white sm:w-auto xl:min-w-[140px]"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>

          {/* Type filter */}
          <select
            value={filters.property_type}
            onChange={(e) => updateFilters("type", e.target.value)}
            className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white sm:w-auto xl:min-w-[140px]"
          >
            <option value="all">All Types</option>
            <option value="apartment">Apartment</option>
            <option value="villa">Villa</option>
            <option value="house">House</option>
            <option value="condo">Condo</option>
            <option value="retail">Retail</option>
            <option value="commercial">Commercial</option>
          </select>

          <select
            value={filters.location}
            onChange={(e) => updateFilters("location", e.target.value)}
            className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white sm:w-auto xl:min-w-[160px]"
          >
            <option value="all">All Locations</option>
            {effectiveLocationOptions.map((locationOption) => (
              <option key={locationOption} value={locationOption}>
                {locationOption}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={filters.date || ""}
            onChange={(e) => updateFilters("date", e.target.value)}
            className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white text-slate-600 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none cursor-pointer sm:w-auto"
            title="Filter by date"
          />
        </div>
      </div>

      {/* Properties Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200" style={{ minHeight: properties.length > 0 && properties.length < 4 ? "350px" : "auto" }}>
        {properties.length === 0 && (
          <div className="px-4 py-12 text-center text-slate-400 md:hidden">
            <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm font-medium">No properties found</p>
            <p className="text-xs mt-1">Try adjusting your filters</p>
          </div>
        )}

        {properties.length > 0 && (
          <div className="divide-y divide-slate-100 md:hidden">
            {properties.map((prop) => {
              const statusColor = getStatusColor(prop.published_status);

              return (
                <div key={prop.id} className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <div className="relative w-24 h-20 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0">
                      {prop.thumbnail_image_url ? (
                        <Image
                          src={prop.thumbnail_image_url}
                          alt={prop.title}
                          fill
                          unoptimized={isRemoteImageSrc(prop.thumbnail_image_url)}
                          className="object-cover"
                          sizes="96px"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Building2 className="w-5 h-5 text-slate-300" />
                        </div>
                      )}
                      {prop.is_featured && (
                        <div className="absolute top-1.5 right-1.5 rounded-full bg-white/90 p-1 shadow-sm">
                          <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/properties/${prop.id}`}
                          className="text-sm font-semibold text-slate-900 line-clamp-2 hover:text-blue-600 transition-colors"
                        >
                          {prop.title}
                        </Link>
                        <span className={`badge ${statusColor.bg} ${statusColor.text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusColor.dot}`} />
                          {capitalize(prop.published_status)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
                        <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                        <span className="break-words">{prop.location}</span>
                      </div>

                      <p className="mt-2 text-base font-bold text-slate-900">
                        {formatPrice(prop.price, prop.status_type)}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="badge bg-slate-100 text-slate-600">
                          {capitalize(prop.property_type)}
                        </span>
                        <span>{prop.bedrooms}BR / {prop.bathrooms}BA</span>
                        <span>{prop.square_footage} sqft</span>
                        <span>{formatDate(prop.created_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      href={`/properties/${prop.id}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200"
                    >
                      <Eye className="w-3.5 h-3.5" /> View
                    </Link>
                    <a
                      href={getPublicVisitUrl(prop.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Visit
                    </a>
                    {prop.published_status !== "approved" && (
                      <button
                        onClick={() => handleAction("approve", prop.id)}
                        disabled={isPending}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    )}
                    {prop.published_status !== "rejected" && (
                      <button
                        onClick={() => setRejectModal(prop.id)}
                        disabled={isPending}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    )}
                    {prop.published_status !== "sold" ? (
                      <button
                        onClick={() => handleAction("sold", prop.id)}
                        disabled={isPending}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700 transition-colors hover:bg-orange-100 disabled:opacity-50"
                      >
                        <Tag className="w-3.5 h-3.5" /> Sold Out
                      </button>
                    ) : (
                      <button
                        onClick={() => handleAction("unsold", prop.id)}
                        disabled={isPending}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Unsold
                      </button>
                    )}
                    <button
                      onClick={() =>
                        handleAction(
                          prop.is_featured ? "unfeature" : "feature",
                          prop.id
                        )
                      }
                      disabled={isPending}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-yellow-50 px-3 py-2 text-xs font-semibold text-yellow-700 transition-colors hover:bg-yellow-100 disabled:opacity-50"
                    >
                      <Star className="w-3.5 h-3.5" />
                      {prop.is_featured ? "Unfeature" : "Feature"}
                    </button>
                    <button
                      onClick={() => handleAction("delete", prop.id)}
                      disabled={isPending}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="hidden md:block w-full pb-4">
          <table className="w-full admin-table">
            <thead>
              <tr>
                <th>Property</th>
                <th>Location</th>
                <th>Price</th>
                <th>Type</th>
                <th>Status</th>
                <th>Date</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {properties.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="text-center py-12 text-slate-400">
                      <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p className="text-sm font-medium">No properties found</p>
                      <p className="text-xs mt-1">
                        Try adjusting your filters
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                properties.map((prop, index) => {
                  const statusColor = getStatusColor(prop.published_status);
                  const isLastTwo = properties.length > 2 && index >= properties.length - 2;

                  return (
                    <tr key={prop.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="relative w-14 h-10 rounded-lg overflow-hidden bg-slate-100 flex-shrink-0">
                            {prop.thumbnail_image_url ? (
                              <Image
                                src={prop.thumbnail_image_url}
                                alt={prop.title}
                                fill
                                unoptimized={isRemoteImageSrc(prop.thumbnail_image_url)}
                                className="object-cover"
                                sizes="56px"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Building2 className="w-4 h-4 text-slate-300" />
                              </div>
                            )}
                            {prop.is_featured && (
                              <div className="absolute top-0.5 right-0.5">
                                <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-800 truncate max-w-[200px]">
                              {prop.title}
                            </p>
                            <p className="text-xs text-slate-400">
                              {prop.bedrooms}BR • {prop.bathrooms}BA •{" "}
                              {prop.square_footage} sqft
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="align-middle">
                        <div className="flex items-start gap-1.5 text-xs text-slate-500">
                          <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                          <span className="whitespace-normal max-w-[220px] break-words">
                            {prop.location}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="font-semibold text-slate-800 text-sm">
                          {formatPrice(prop.price, prop.status_type)}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-slate-100 text-slate-600">
                          {capitalize(prop.property_type)}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`badge ${statusColor.bg} ${statusColor.text}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${statusColor.dot}`}
                          />
                          {capitalize(prop.published_status)}
                        </span>
                      </td>
                      <td>
                        <span className="text-xs text-slate-400">
                          {formatDate(prop.created_at)}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1 relative">
                          <Link
                            href={`/properties/${prop.id}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-blue-600 transition-colors"
                            title="View"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>

                          <button
                            onClick={() =>
                              setActionMenu(
                                actionMenu === prop.id ? null : prop.id
                              )
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {/* Action dropdown */}
                          {actionMenu === prop.id && (
                            <div className={`absolute right-7 w-44 bg-white rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.15)] border border-slate-200 py-1 z-50 animate-scaleIn ${isLastTwo ? 'bottom-full mb-1 origin-bottom-right' : 'top-full mt-1 origin-top-right'}`}>
                              <a
                                href={getPublicVisitUrl(prop.id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setActionMenu(null)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 transition-colors"
                              >
                                <ExternalLink className="w-4 h-4" /> Visit
                              </a>
                              {prop.published_status !== "approved" && (
                                <button
                                  onClick={() =>
                                    handleAction("approve", prop.id)
                                  }
                                  disabled={isPending}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-emerald-600 hover:bg-emerald-50 transition-colors"
                                >
                                  <CheckCircle2 className="w-4 h-4" /> Approve
                                </button>
                              )}
                              {prop.published_status !== "rejected" && (
                                <button
                                  onClick={() => setRejectModal(prop.id)}
                                  disabled={isPending}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-amber-600 hover:bg-amber-50 transition-colors"
                                >
                                  <XCircle className="w-4 h-4" /> Reject
                                </button>
                              )}
                              {prop.published_status !== "sold" && (
                                <button
                                  onClick={() =>
                                    handleAction("sold", prop.id)
                                  }
                                  disabled={isPending}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-orange-600 hover:bg-orange-50 transition-colors"
                                >
                                  <Tag className="w-4 h-4" /> Sold Out
                                </button>
                              )}
                              {prop.published_status === "sold" && (
                                <button
                                  onClick={() =>
                                    handleAction("unsold", prop.id)
                                  }
                                  disabled={isPending}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 transition-colors"
                                >
                                  <RotateCcw className="w-4 h-4" /> Unsold
                                </button>
                              )}
                              <button
                                onClick={() =>
                                  handleAction(
                                    prop.is_featured ? "unfeature" : "feature",
                                    prop.id
                                  )
                                }
                                disabled={isPending}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-yellow-600 hover:bg-yellow-50 transition-colors"
                              >
                                <Star className="w-4 h-4" />
                                {prop.is_featured ? "Remove Featured" : "Make Featured"}
                              </button>
                              <hr className="my-1 border-slate-100" />
                              <button
                                onClick={() =>
                                  handleAction("delete", prop.id)
                                }
                                disabled={isPending}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" /> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex flex-col gap-3 px-4 py-3 border-t border-slate-100 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-slate-400 text-center sm:text-left">
              Showing {(page - 1) * 10 + 1}-{Math.min(page * 10, total)} of{" "}
              {total}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1 sm:justify-end">
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.max(1, page - 1)));
                  router.push(`/properties?${params.toString()}`);
                }}
                disabled={page <= 1}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                const pn =
                  totalPages <= 5
                    ? i + 1
                    : page <= 3
                      ? i + 1
                      : page >= totalPages - 2
                        ? totalPages - 4 + i
                        : page - 2 + i;
                return (
                  <button
                    key={pn}
                    onClick={() => {
                      const params = new URLSearchParams(
                        searchParams.toString()
                      );
                      params.set("page", String(pn));
                      router.push(`/properties?${params.toString()}`);
                    }}
                    className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                      pn === page
                        ? "bg-blue-600 text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {pn}
                  </button>
                );
              })}
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.min(totalPages, page + 1)));
                  router.push(`/properties?${params.toString()}`);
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

      {/* Reject Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-5 sm:p-6 shadow-2xl animate-scaleIn">
            <h3 className="text-lg font-semibold text-slate-900">
              Reject Property
            </h3>
            <p className="text-sm text-slate-500 mt-1">
              Please provide a reason for rejection
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason for rejection..."
              className="w-full mt-4 border border-slate-200 rounded-xl p-3 text-sm resize-none h-28 focus:border-blue-500"
            />
            <div className="flex flex-col-reverse gap-2 mt-4 sm:flex-row sm:justify-end">
              <button
                onClick={() => {
                  setRejectModal(null);
                  setRejectReason("");
                }}
                className="btn-secondary w-full sm:w-auto"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (rejectReason.trim().length < 5) {
                    toast.error("Please provide a valid reason");
                    return;
                  }
                  handleAction("reject", rejectModal, rejectReason);
                  setRejectModal(null);
                  setRejectReason("");
                }}
                disabled={isPending}
                className="btn-danger w-full sm:w-auto"
              >
                Reject Property
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click outside to close action menu */}
      {actionMenu && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setActionMenu(null)}
        />
      )}
    </div>
  );
}
