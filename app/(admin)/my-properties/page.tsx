"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import toast from "react-hot-toast";
import { MyPropertiesPageSkeleton } from "@/components/admin/AdminLoading";
import {
  getAdminOwnedProperties,
  deleteProperty,
  approveProperty,
  rejectProperty,
  markAsSold,
  markAsUnsold,
  toggleFeatured,
} from "@/app/actions/properties";
import {
  Building2,
  Search,
  Filter,
  Trash2,
  Edit,
  ExternalLink,
  Eye,
  MapPin,
  MoreVertical,
  Star,
  CheckCircle2,
  XCircle,
  Tag,
  RotateCcw,
} from "lucide-react";
import { formatPrice, getStatusColor, capitalize, formatDate } from "@/lib/utils";

interface Property {
  id: string;
  title: string;
  address: string;
  location: string;
  price: number;
  property_type: string;
  bedrooms: number;
  bathrooms: number;
  square_footage: number;
  status_type: "for_sale" | "for_rent";
  published_status: "pending" | "approved" | "rejected" | "sold";
  is_featured: boolean;
  before_price_label?: string;
  after_price_label?: string;
  thumbnail_image_url: string;
  created_at: string;
}

type PropertyFilter = "all" | "approved" | "pending" | "rejected" | "sold";

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

export default function MyPropertiesPage() {
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [actionMenu, setActionMenu] = useState<string | null>(null);

  const [properties, setProperties] = useState<Property[]>([]);
  const [query, setQuery] = useState("");
  const [propertyFilter, setPropertyFilter] = useState<PropertyFilter>("all");

  useEffect(() => {
    const loadData = async () => {
      try {
        const propertyRes = await getAdminOwnedProperties();

        if (propertyRes.data) {
          setProperties((propertyRes.data || []) as Property[]);
        }
      } catch {
        toast.error("Failed to load your properties.");
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  const stats = useMemo(() => {
    const total = properties.length;
    const approved = properties.filter((p) => p.published_status === "approved").length;
    const pending = properties.filter((p) => p.published_status === "pending").length;
    const sold = properties.filter((p) => p.published_status === "sold").length;
    return { total, approved, pending, sold };
  }, [properties]);

  const filteredProperties = useMemo(() => {
    const q = query.trim().toLowerCase();
    return properties.filter((p) => {
      const matchesStatus = propertyFilter === "all" ? true : p.published_status === propertyFilter;
      const matchesQuery =
        q.length === 0
          ? true
          : p.title.toLowerCase().includes(q) ||
            p.address.toLowerCase().includes(q) ||
            p.location.toLowerCase().includes(q);

      return matchesStatus && matchesQuery;
    });
  }, [properties, propertyFilter, query]);

  const handleDeleteProperty = async (propertyId: string, propertyTitle: string) => {
    const shouldDelete = window.confirm(
      `Are you sure you want to delete "${propertyTitle}"?\n\nThis action is permanent and cannot be undone.`
    );
    if (!shouldDelete) return;

    setDeletingId(propertyId);
    try {
      const result = await deleteProperty(propertyId);
      
      if (!result.success) {
        toast.error(result.error || "Failed to delete property");
        return;
      }

      setProperties((prev) => prev.filter((item) => item.id !== propertyId));
      toast.success("Property deleted");
    } catch {
      toast.error("Failed to delete property");
    } finally {
      setDeletingId(null);
    }
  };

  const handleApprove = async (propertyId: string) => {
    setActioningId(propertyId);
    try {
      const result = await approveProperty(propertyId);
      if (!result.success) {
        toast.error(result.error || "Failed to approve property");
        return;
      }

      setProperties((prev) =>
        prev.map((item) =>
          item.id === propertyId ? { ...item, published_status: "approved" } : item
        )
      );
      toast.success("Property approved");
    } catch {
      toast.error("Failed to approve property");
    } finally {
      setActioningId(null);
    }
  };

  const handleReject = async (propertyId: string, propertyTitle: string) => {
    const reason = window.prompt(`Reject reason for \"${propertyTitle}\":`);
    if (reason === null) return;

    const normalizedReason = reason.trim();
    if (normalizedReason.length < 5) {
      toast.error("Please enter at least 5 characters for rejection reason.");
      return;
    }

    setActioningId(propertyId);
    try {
      const result = await rejectProperty(propertyId, normalizedReason);
      if (!result.success) {
        toast.error(result.error || "Failed to reject property");
        return;
      }

      setProperties((prev) =>
        prev.map((item) =>
          item.id === propertyId ? { ...item, published_status: "rejected" } : item
        )
      );
      toast.success("Property rejected");
    } catch {
      toast.error("Failed to reject property");
    } finally {
      setActioningId(null);
    }
  };

  const handleSoldOut = async (propertyId: string) => {
    setActioningId(propertyId);
    try {
      const result = await markAsSold(propertyId);
      if (!result.success) {
        toast.error(result.error || "Failed to mark property as sold");
        return;
      }

      setProperties((prev) =>
        prev.map((item) =>
          item.id === propertyId ? { ...item, published_status: "sold" } : item
        )
      );
      toast.success("Property marked as sold out");
    } catch {
      toast.error("Failed to mark property as sold");
    } finally {
      setActioningId(null);
    }
  };

  const handleUnsold = async (propertyId: string) => {
    setActioningId(propertyId);
    try {
      const result = await markAsUnsold(propertyId);
      if (!result.success) {
        toast.error(result.error || "Failed to mark property as unsold");
        return;
      }

      setProperties((prev) =>
        prev.map((item) =>
          item.id === propertyId ? { ...item, published_status: "approved" } : item
        )
      );
      toast.success("Property marked as unsold");
    } catch {
      toast.error("Failed to mark property as unsold");
    } finally {
      setActioningId(null);
    }
  };

  const handleToggleFeatured = async (propertyId: string, nextValue: boolean) => {
    setActioningId(propertyId);
    try {
      const result = await toggleFeatured(propertyId, nextValue);
      if (!result.success) {
        toast.error(result.error || "Failed to update featured status");
        return;
      }

      setProperties((prev) =>
        prev.map((item) =>
          item.id === propertyId ? { ...item, is_featured: nextValue } : item
        )
      );
      toast.success(nextValue ? "Property marked as featured" : "Property removed from featured");
    } catch {
      toast.error("Failed to update featured status");
    } finally {
      setActioningId(null);
    }
  };

  const getPublicVisitUrl = (propertyId: string) => {
    // Attempt to correctly route to the main site 
    // Usually main site runs on port 3000 locally, admin on 3001
    // We should fallback to the production URL if defined
    const mainURL = process.env.NEXT_PUBLIC_MAIN_SITE_URL || 'http://localhost:3000';
    return `${mainURL}/properties/${propertyId}`;
  };

  if (loading) {
    return <MyPropertiesPageSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Properties</h1>
          <p className="text-sm text-slate-500 mt-1">Manage and view your listed properties</p>
        </div>
        <Link
          href="/post-property"
          className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 shadow-sm"
        >
          Add New Property
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="admin-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approved</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{stats.approved}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pending</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats.pending}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sold Out</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{stats.sold}</p>
        </div>
      </div>

      <div className="admin-card p-5">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title or address..."
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="relative w-full lg:w-48">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <select
              value={propertyFilter}
              onChange={(e) => setPropertyFilter(e.target.value as PropertyFilter)}
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl appearance-none bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All Status</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="sold">Sold Out</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>

        {filteredProperties.length === 0 ? (
          <div className="text-center py-16 px-4">
            <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-slate-100">
              <Building2 className="w-8 h-8 text-slate-400" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">No properties found</h3>
            <p className="mt-1 text-sm text-slate-500">
              You have not listed any properties matching these filters yet.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200" style={{ minHeight: filteredProperties.length > 0 && filteredProperties.length < 4 ? "350px" : "auto" }}>
            <div className="divide-y divide-slate-100 md:hidden">
              {filteredProperties.map((property) => {
                const statusColor = getStatusColor(property.published_status);

                return (
                  <div key={property.id} className="p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <div className="relative w-24 h-20 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0">
                        {property.thumbnail_image_url ? (
                          <Image
                            src={property.thumbnail_image_url}
                            alt={property.title}
                            fill
                            unoptimized={isRemoteImageSrc(property.thumbnail_image_url)}
                            className="object-cover"
                            sizes="96px"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Building2 className="w-5 h-5 text-slate-300" />
                          </div>
                        )}
                        {property.is_featured && (
                          <div className="absolute top-1.5 right-1.5 rounded-full bg-white/90 p-1 shadow-sm">
                            <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/properties/${property.id}`}
                            className="line-clamp-2 text-sm font-semibold text-slate-900 transition-colors hover:text-blue-600"
                          >
                            {property.title}
                          </Link>
                          <span className={`badge ${statusColor.bg} ${statusColor.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusColor.dot}`} />
                            {capitalize(property.published_status)}
                          </span>
                        </div>

                        <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                          <span className="break-words">{property.location}</span>
                        </div>

                        <p className="mt-2 text-base font-bold text-slate-900">
                          {formatPrice(property.price, property.status_type)}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="badge bg-slate-100 text-slate-600">
                            {capitalize(property.property_type)}
                          </span>
                          <span>{property.bedrooms}BR / {property.bathrooms}BA</span>
                          <span>{property.square_footage} sqft</span>
                          <span>{formatDate(property.created_at)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link
                        href={`/properties/${property.id}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>
                      <Link
                        href={`/post-property?edit=${property.id}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200"
                      >
                        <Edit className="h-3.5 w-3.5" /> Edit
                      </Link>
                      <a
                        href={getPublicVisitUrl(property.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Visit
                      </a>
                      {property.published_status !== "approved" && (
                        <button
                          onClick={() => {
                            void handleApprove(property.id);
                          }}
                          disabled={actioningId === property.id}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                      )}
                      {property.published_status !== "rejected" && (
                        <button
                          onClick={() => {
                            void handleReject(property.id, property.title);
                          }}
                          disabled={actioningId === property.id}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      )}
                      {property.published_status !== "sold" ? (
                        <button
                          onClick={() => {
                            void handleSoldOut(property.id);
                          }}
                          disabled={actioningId === property.id}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700 transition-colors hover:bg-orange-100 disabled:opacity-50"
                        >
                          <Tag className="h-3.5 w-3.5" /> Sold Out
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            void handleUnsold(property.id);
                          }}
                          disabled={actioningId === property.id}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Unsold
                        </button>
                      )}
                      <button
                        onClick={() => {
                          void handleToggleFeatured(property.id, !property.is_featured);
                        }}
                        disabled={actioningId === property.id}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-yellow-50 px-3 py-2 text-xs font-semibold text-yellow-700 transition-colors hover:bg-yellow-100 disabled:opacity-50"
                      >
                        <Star className="h-3.5 w-3.5" />
                        {property.is_featured ? "Unfeature" : "Feature"}
                      </button>
                      <button
                        onClick={() => {
                          void handleDeleteProperty(property.id, property.title);
                        }}
                        disabled={deletingId === property.id || actioningId === property.id}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {deletingId === property.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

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
                  {filteredProperties.map((property, index) => {
                    const statusColor = getStatusColor(property.published_status);
                    const isLastTwo =
                      filteredProperties.length > 2 &&
                      index >= filteredProperties.length - 2;

                    return (
                      <tr key={property.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="relative w-14 h-10 rounded-lg overflow-hidden bg-slate-100 flex-shrink-0">
                              {property.thumbnail_image_url ? (
                                <Image
                                  src={property.thumbnail_image_url}
                                  alt={property.title}
                                  fill
                                  unoptimized={isRemoteImageSrc(property.thumbnail_image_url)}
                                  className="object-cover"
                                  sizes="56px"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Building2 className="w-4 h-4 text-slate-300" />
                                </div>
                              )}
                              {property.is_featured && (
                                <div className="absolute top-0.5 right-0.5">
                                  <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-800 truncate max-w-[200px]">
                                {property.title}
                              </p>
                              <p className="text-xs text-slate-400">
                                {property.bedrooms}BR • {property.bathrooms}BA • {" "}
                                {property.square_footage} sqft
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="align-middle">
                          <div className="flex items-start gap-1.5 text-xs text-slate-500">
                            <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                            <span className="whitespace-normal max-w-[220px] break-words">
                              {property.location}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="font-semibold text-slate-800 text-sm">
                            {formatPrice(property.price, property.status_type)}
                          </span>
                        </td>
                        <td>
                          <span className="badge bg-slate-100 text-slate-600">
                            {capitalize(property.property_type)}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${statusColor.bg} ${statusColor.text}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${statusColor.dot}`}
                            />
                            {capitalize(property.published_status)}
                          </span>
                        </td>
                        <td>
                          <span className="text-xs text-slate-400">
                            {formatDate(property.created_at)}
                          </span>
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-1 relative">
                            <Link
                              href={`/properties/${property.id}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-blue-600 transition-colors"
                              title="View"
                            >
                              <Eye className="w-4 h-4" />
                            </Link>

                            <button
                              onClick={() =>
                                setActionMenu(
                                  actionMenu === property.id ? null : property.id
                                )
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                              title="More actions"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {actionMenu === property.id && (
                              <div
                                className={`absolute right-7 w-44 bg-white rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.15)] border border-slate-200 py-1 z-50 animate-scaleIn ${
                                  isLastTwo
                                    ? "bottom-full mb-1 origin-bottom-right"
                                    : "top-full mt-1 origin-top-right"
                                }`}
                              >
                                <Link
                                  href={`/post-property?edit=${property.id}`}
                                  onClick={() => setActionMenu(null)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                                >
                                  <Edit className="w-4 h-4" /> Edit
                                </Link>
                                <a
                                  href={getPublicVisitUrl(property.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => setActionMenu(null)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 transition-colors"
                                >
                                  <ExternalLink className="w-4 h-4" /> Visit
                                </a>
                                {property.published_status !== "approved" && (
                                  <button
                                    onClick={() => {
                                      setActionMenu(null);
                                      void handleApprove(property.id);
                                    }}
                                    disabled={actioningId === property.id}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-emerald-600 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-4 h-4" /> Approve
                                  </button>
                                )}
                                {property.published_status !== "rejected" && (
                                  <button
                                    onClick={() => {
                                      setActionMenu(null);
                                      void handleReject(property.id, property.title);
                                    }}
                                    disabled={actioningId === property.id}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-amber-600 hover:bg-amber-50 transition-colors disabled:opacity-50"
                                  >
                                    <XCircle className="w-4 h-4" /> Reject
                                  </button>
                                )}
                                {property.published_status !== "sold" && (
                                  <button
                                    onClick={() => {
                                      setActionMenu(null);
                                      void handleSoldOut(property.id);
                                    }}
                                    disabled={actioningId === property.id}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-orange-600 hover:bg-orange-50 transition-colors disabled:opacity-50"
                                  >
                                    <Tag className="w-4 h-4" /> Sold Out
                                  </button>
                                )}
                                {property.published_status === "sold" && (
                                  <button
                                    onClick={() => {
                                      setActionMenu(null);
                                      void handleUnsold(property.id);
                                    }}
                                    disabled={actioningId === property.id}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 transition-colors disabled:opacity-50"
                                  >
                                    <RotateCcw className="w-4 h-4" /> Unsold
                                  </button>
                                )}
                                <button
                                  onClick={() => {
                                    setActionMenu(null);
                                    void handleToggleFeatured(property.id, !property.is_featured);
                                  }}
                                  disabled={actioningId === property.id}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-yellow-600 hover:bg-yellow-50 transition-colors disabled:opacity-50"
                                >
                                  <Star className="w-4 h-4" />
                                  {property.is_featured ? "Remove Featured" : "Mark as Featured"}
                                </button>
                                <hr className="my-1 border-slate-100" />
                                <button
                                  onClick={() => {
                                    setActionMenu(null);
                                    void handleDeleteProperty(property.id, property.title);
                                  }}
                                  disabled={deletingId === property.id || actioningId === property.id}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                                >
                                  <Trash2 className="w-4 h-4" />
                                  {deletingId === property.id ? "Deleting..." : "Delete"}
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {actionMenu && (
        <div className="fixed inset-0 z-10" onClick={() => setActionMenu(null)} />
      )}
    </div>
  );
}
