"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { getAdminOwnedProperties, deleteProperty } from "@/app/actions/properties";
import { Building2, Search, Filter, Trash2, Edit, ExternalLink } from "lucide-react";
import { formatPrice, getStatusColor, capitalize } from "@/lib/utils";

interface Property {
  id: string;
  title: string;
  address: string;
  location: string;
  price: number;
  status_type: "for_sale" | "for_rent";
  published_status: "pending" | "approved" | "rejected" | "sold";
  before_price_label?: string;
  after_price_label?: string;
  thumbnail_image_url: string;
  created_at: string;
}

type PropertyFilter = "all" | "approved" | "pending" | "rejected" | "sold";

export default function MyPropertiesPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
      } catch (err) {
        toast.error("Failed to load your properties.");
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [router]);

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

  const getPublicVisitUrl = (propertyId: string) => {
    // Attempt to correctly route to the main site 
    // Usually main site runs on port 3000 locally, admin on 3001
    // We should fallback to the production URL if defined
    const mainURL = process.env.NEXT_PUBLIC_MAIN_SITE_URL || 'http://localhost:3000';
    return `${mainURL}/properties/${propertyId}`;
  };

  if (loading) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin"></div>
        <p className="mt-4 text-sm font-medium text-slate-500">Loading your properties...</p>
      </div>
    );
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
        <div className="flex flex-col md:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title or address..."
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="relative w-full md:w-48">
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
              You haven't listed any properties matching these filters yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProperties.map((property) => (
              <div
                key={property.id}
                className="group flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden hover:shadow-md transition-shadow"
              >
                <div className="relative aspect-[4/3] bg-slate-100 shrink-0">
                  {property.thumbnail_image_url ? (
                    <Image
                      src={property.thumbnail_image_url}
                      alt={property.title}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm font-semibold text-slate-400">
                      No image
                    </div>
                  )}
                  <div className="absolute top-3 left-3">
                    <span className={`px-2.5 py-1 text-xs font-semibold rounded-md border backdrop-blur-md ${getStatusColor(property.published_status)} bg-white/90`}>
                      {capitalize(property.published_status)}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-bold text-slate-900 text-base line-clamp-1" title={property.title}>
                    {property.title}
                  </h3>
                  <p className="text-slate-500 text-xs mt-1 line-clamp-1">{property.location}</p>
                  
                  <div className="mt-3 text-lg font-extrabold text-slate-900">
                    {formatPrice(property.price, property.status_type)}
                  </div>

                  <div className="mt-auto pt-4 flex items-center gap-2">
                    <a
                      href={getPublicVisitUrl(property.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors text-center"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Visit
                    </a>
                    <Link
                      href={`/post-property?edit=${property.id}`}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center"
                    >
                      <Edit className="w-3.5 h-3.5" /> Edit
                    </Link>
                    <button
                      onClick={() => void handleDeleteProperty(property.id, property.title)}
                      disabled={deletingId === property.id}
                      className="flex-none p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-wait"
                      title="Delete Property"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
