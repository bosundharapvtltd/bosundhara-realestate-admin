"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  MapPin,
  Bed,
  Bath,
  Square,
  Car,
  Star,
  CheckCircle2,
  XCircle,
  Trash2,
  Mail,
  Phone,
  FileText,
  ExternalLink,
  Tag,
  ChevronLeft,
  ChevronRight,
  Ban,
  Home,
  LayoutGrid,
  Ruler,
  Wrench,
  Users,
  Clock,
  Download,
  RotateCcw,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Property } from "@/lib/types";
import {
  formatDate,
  getStatusColor,
  capitalize,
} from "@/lib/utils";
import {
  approveProperty,
  rejectProperty,
  deleteProperty,
  toggleFeatured,
  markAsSold,
  markAsUnsold,
} from "@/app/actions/properties";

/* ─────────────────────── helpers ─────────────────────── */
const prettyValue = (
  value: string | number | undefined | null,
  fallback = "-"
) => {
  if (value === null || value === undefined) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
};

const toTitle = (value: string | undefined, fallback = "-") => {
  const raw = (value || "").trim();
  if (!raw) return fallback;
  return raw
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase())
    .join(" ");
};

const formatInr = (amount: number) =>
  `Rs ${amount.toLocaleString("en-IN")}`;

const getYouTubeEmbedUrl = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtu.be")) {
      const id = parsed.pathname.replace("/", "").trim();
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host.includes("youtube.com")) {
      const id = parsed.searchParams.get("v");
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
};

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

const extractIframeSrc = (code: string | undefined): string => {
  if (!code) return "";
  const m = code.match(/src=["']([^"']+)["']/i);
  return m?.[1] || "";
};

const getAttachmentKind = (fileName: string | null | undefined, mimeType: string | null | undefined) => {
  const normalizedMime = (mimeType || "").toLowerCase();
  const extension = (fileName || "").split(".").pop()?.toLowerCase() || "";

  if (normalizedMime.includes("pdf") || extension === "pdf") return "PDF Document";
  if (
    normalizedMime.includes("word") ||
    normalizedMime.includes("officedocument") ||
    extension === "doc" ||
    extension === "docx"
  ) {
    return "Word Document";
  }
  if (
    normalizedMime.includes("sheet") ||
    extension === "xls" ||
    extension === "xlsx" ||
    extension === "csv"
  ) {
    return "Spreadsheet";
  }
  if (normalizedMime.startsWith("image/")) return "Image Document";
  return "Property Document";
};

const getAttachmentDisplayName = (index: number, total: number) =>
  total > 1 ? `Property Details Document ${index + 1}` : "Property Details Document";

/* ──────────────────── card wrapper ──────────────────── */
const Card = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <section
    className={`rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6 ${className}`}
  >
    {children}
  </section>
);

const CardTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-4 text-lg font-bold text-[#111827] sm:mb-5 sm:text-xl">{children}</h3>
);

/* ════════════════════ MAIN COMPONENT ════════════════════ */
export default function PropertyDetailClient({
  property,
}: {
  property: Property;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [rejectModal, setRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [currentSlide, setCurrentSlide] = useState(0);
  const [openFloor, setOpenFloor] = useState<number | null>(0);

  const statusColor = getStatusColor(property.published_status);

  /* hero images */
  const heroImages = useMemo(() => {
    return [...(property.images || [])]
      .sort((a, b) => (a.order_index || 0) - (b.order_index || 0))
      .map((i) => i.image_url)
      .filter((u): u is string => Boolean(u));
  }, [property.images]);

  /* auto-advance slider */
  useEffect(() => {
    if (heroImages.length <= 1) return;
    const t = window.setInterval(
      () => setCurrentSlide((p) => (p + 1) % heroImages.length),
      4000
    );
    return () => clearInterval(t);
  }, [heroImages.length]);

  /* price display */
  const parsedPrice = Number(property.price || 0);
  const displayPrice = parsedPrice ? formatInr(parsedPrice) : "Price not set";

  /* map */
  const mapQuery = encodeURIComponent(
    (property.location || property.address || "India").trim()
  );

  /* nearby */
  const nearbyEntries = [
    { name: "School", dist: property.nearby_places?.school || "" },
    { name: "Hospital", dist: property.nearby_places?.hospital || "" },
    { name: "University", dist: property.nearby_places?.university || "" },
    { name: "Metro station", dist: property.nearby_places?.metro_station || "" },
    { name: "Grocery center", dist: property.nearby_places?.grocery_center || "" },
    { name: "Gym / Wellness", dist: property.nearby_places?.gym_wellness || "" },
    { name: "Market", dist: property.nearby_places?.market || "" },
    { name: "River", dist: property.nearby_places?.river || "" },
  ];
  const hasNearby = nearbyEntries.some((e) => e.dist.trim().length > 0);

  const floors = Array.isArray(property.floors) ? property.floors : [];
  const attachments = Array.isArray(property.attachments)
    ? property.attachments
    : [];
  const amenities = Array.isArray(property.amenities)
    ? property.amenities
    : [];

  const videoEmbedSrc = getYouTubeEmbedUrl(property.video_url || "");
  const iframeSrc = extractIframeSrc(property.virtual_tour_data);

  const renderOwnerCard = (className = "") => {
    if (!property.agent) return null;

    return (
      <Card className={className}>
        <h2 className="mb-4 text-base font-bold text-[#111827]">Property Owner</h2>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-lg font-bold text-white">
            {property.agent.full_name?.charAt(0)?.toUpperCase() || "?"}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#111827]">
              {property.agent.full_name}
            </p>
            <p className="text-xs capitalize text-slate-400">
              {property.agent.role || "Owner"}
            </p>
          </div>
        </div>
        <div className="space-y-2.5">
          <a
            href={`mailto:${property.agent.email}`}
            className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{property.agent.email}</span>
          </a>
          {property.agent.phone_number && (
            <a
              href={`tel:${property.agent.phone_number}`}
              className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>{property.agent.phone_number}</span>
            </a>
          )}
        </div>
      </Card>
    );
  };

  const renderAgentContactCard = (className = "") => (
    <Card className={className}>
      <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-[#111827]">
        <Users className="h-4 w-4 text-blue-600" />
        Agent Contact
      </h2>

      {property.agent_contact_type === "other" && property.agent_contact ? (
        <>
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-lg font-bold text-white">
              {property.agent_contact.name?.charAt(0)?.toUpperCase() || "A"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {property.agent_contact.name || "-"}
              </p>
              <p className="text-xs font-medium text-emerald-600">Custom Agent</p>
            </div>
          </div>
          <div className="space-y-2.5">
            {property.agent_contact.email && (
              <a
                href={`mailto:${property.agent_contact.email}`}
                className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{property.agent_contact.email}</span>
              </a>
            )}
            {property.agent_contact.phone1 && (
              <a
                href={`tel:${property.agent_contact.phone1}`}
                className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span>{property.agent_contact.phone1}</span>
              </a>
            )}
            {property.agent_contact.phone2 && (
              <a
                href={`tel:${property.agent_contact.phone2}`}
                className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {property.agent_contact.phone2}{" "}
                  <span className="text-slate-400">(alt)</span>
                </span>
              </a>
            )}
          </div>
        </>
      ) : property.agent ? (
        <>
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-lg font-bold text-white">
              {property.agent.full_name?.charAt(0)?.toUpperCase() || "?"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {property.agent.full_name}
              </p>
              <p className="text-xs font-medium text-blue-600">Owner (Contact)</p>
            </div>
          </div>
          <div className="space-y-2.5">
            <a
              href={`mailto:${property.agent.email}`}
              className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
            >
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{property.agent.email}</span>
            </a>
            {property.agent.phone_number && (
              <a
                href={`tel:${property.agent.phone_number}`}
                className="flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-blue-600"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span>{property.agent.phone_number}</span>
              </a>
            )}
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-400">
          No agent contact information available.
        </p>
      )}
    </Card>
  );

  const renderMetadataCard = (className = "") => (
    <Card className={className}>
      <h2 className="mb-4 text-base font-bold text-[#111827]">Metadata</h2>
      <div className="space-y-3 text-xs">
        {[
          { label: "Property ID", value: property.property_custom_id || "Null" },
          { label: "Created", value: formatDate(property.created_at) },
          { label: "Updated", value: formatDate(property.updated_at) },
          ...(property.approved_at
            ? [{ label: "Approved", value: formatDate(property.approved_at) }]
            : []),
        ].map((row) => (
          <div
            key={row.label}
            className="flex flex-col gap-1 rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:rounded-none sm:border-0 sm:bg-transparent sm:px-0 sm:py-0"
          >
            <span className="text-slate-400">{row.label}</span>
            <span className="break-all font-mono text-slate-700 sm:text-right">
              {row.value}
            </span>
          </div>
        ))}
        {property.admin_notes && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
              Admin Notes
            </p>
            <p className="text-xs text-amber-700">{property.admin_notes}</p>
          </div>
        )}
      </div>
    </Card>
  );

  const renderGalleryCard = (className = "") => {
    if (!property.images || property.images.length === 0) return null;

    return (
      <Card className={className}>
        <h2 className="mb-4 text-base font-bold text-[#111827]">
          Gallery ({property.images.length})
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
          {property.images.map((img) => (
            <div
              key={img.id}
              className="relative aspect-video overflow-hidden rounded-lg bg-slate-100"
            >
              <Image
                src={img.image_url}
                alt="Gallery"
                fill
                unoptimized={isRemoteImageSrc(img.image_url)}
                className="object-cover"
                sizes="200px"
              />
            </div>
          ))}
        </div>
      </Card>
    );
  };

  /* actions */
  const handleAction = async (
    action: "approve" | "reject" | "delete" | "feature" | "unfeature" | "sold" | "unsold"
  ) => {
    startTransition(async () => {
      let result;
      switch (action) {
        case "approve":
          result = await approveProperty(property.id);
          break;
        case "reject":
          result = await rejectProperty(property.id, rejectReason);
          break;
        case "sold":
          result = await markAsSold(property.id);
          break;
        case "unsold":
          result = await markAsUnsold(property.id);
          break;
        case "delete":
          if (!confirm("Are you sure? This cannot be undone.")) return;
          result = await deleteProperty(property.id);
          if (result?.success) {
            toast.success("Property deleted");
            router.push("/properties");
            return;
          }
          break;
        case "feature":
          result = await toggleFeatured(property.id, true);
          break;
        case "unfeature":
          result = await toggleFeatured(property.id, false);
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
        toast.success(`Property ${successLabel} successfully`);
        router.refresh();
      } else {
        toast.error(result?.error || "Action failed");
      }
    });
  };

  return (
    <div className="-mx-4 -mt-4 space-y-0 sm:-mx-6 sm:-mt-6">
      {/* ── Top bar ── */}
      <div className="sticky top-0 z-30 border-b border-slate-100 bg-white px-4 py-3 shadow-sm sm:px-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Link
          href="/properties"
          className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 transition-colors font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Properties
        </Link>
        <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {property.published_status !== "approved" && (
            <button
              onClick={() => handleAction("approve")}
              disabled={isPending}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" /> Approve
            </button>
          )}
          {property.published_status !== "rejected" && (
            <button
              onClick={() => setRejectModal(true)}
              disabled={isPending}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-60"
            >
              <XCircle className="w-4 h-4" /> Reject
            </button>
          )}
          {property.published_status !== "sold" && (
            <button
              onClick={() => handleAction("sold")}
              disabled={isPending}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-sm font-semibold text-violet-700 transition-colors hover:bg-violet-100 disabled:opacity-60"
            >
              <Ban className="w-4 h-4" /> Mark Sold
            </button>
          )}
          {property.published_status === "sold" && (
            <button
              onClick={() => handleAction("unsold")}
              disabled={isPending}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60"
            >
              <RotateCcw className="w-4 h-4" /> Mark Unsold
            </button>
          )}
          <button
            onClick={() =>
              handleAction(property.is_featured ? "unfeature" : "feature")
            }
            disabled={isPending}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-yellow-200 bg-yellow-50 px-3 py-1.5 text-sm font-semibold text-yellow-700 transition-colors hover:bg-yellow-100 disabled:opacity-60"
          >
            <Star
              className={`w-4 h-4 ${property.is_featured ? "fill-yellow-500 text-yellow-500" : ""}`}
            />
            {property.is_featured ? "Unfeature" : "Feature"}
          </button>
          <button
            onClick={() => handleAction("delete")}
            disabled={isPending}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          >
            <Trash2 className="w-4 h-4" /> Delete
          </button>
        </div>
      </div>
      </div>

      {/* ── Hero slider ── */}
      <div className="group relative h-[42vh] w-full overflow-hidden bg-black sm:h-[55vh] lg:h-[60vh]">
        {heroImages.length > 0 ? (
          <>
            {heroImages.map((src, idx) => (
              <div
                key={src}
                className={`absolute inset-0 transition-opacity duration-700 ${idx === currentSlide ? "opacity-100" : "opacity-0"}`}
              >
                <Image
                  src={src}
                  alt="Property"
                  fill
                  className="object-cover object-center"
                  sizes="100vw"
                  priority={idx === 0}
                />
              </div>
            ))}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/10" />

            {/* slide counter */}
            <div className="absolute bottom-4 right-4 z-10 rounded-full bg-black/50 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm sm:px-3 sm:py-1.5">
              {currentSlide + 1} / {heroImages.length}
            </div>

            {/* status badges */}
            <div className="absolute top-4 left-4 z-10 flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${statusColor.bg} ${statusColor.text} shadow`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusColor.dot}`} />
                {capitalize(property.published_status)}
              </span>
              {property.is_featured && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-yellow-50 text-yellow-700 shadow">
                  <Star className="w-3 h-3 fill-yellow-500 text-yellow-500" /> Featured
                </span>
              )}
              {property.property_label && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 shadow">
                  <Tag className="w-3 h-3" /> {capitalize(property.property_label)}
                </span>
              )}
            </div>

            {/* nav arrows */}
            {heroImages.length > 1 && (
              <>
                <button
                  onClick={() =>
                    setCurrentSlide(
                      (p) => (p - 1 + heroImages.length) % heroImages.length
                    )
                  }
                  className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-all hover:bg-black/70 sm:left-4"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  onClick={() =>
                    setCurrentSlide((p) => (p + 1) % heroImages.length)
                  }
                  className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-all hover:bg-black/70 sm:right-4"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-white/50 gap-3">
            <Building2 className="w-16 h-16 opacity-30" />
            <p className="text-sm">No gallery images uploaded</p>
          </div>
        )}
      </div>

      {/* thumbnail dots */}
      {heroImages.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 bg-white py-4 sm:gap-2">
          {heroImages.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentSlide(idx)}
              className="flex h-6 w-6 items-center justify-center"
              aria-label={`Go to image ${idx + 1}`}
            >
              <span
                className={`block rounded-full transition-all duration-300 ${currentSlide === idx ? "h-2.5 w-2.5 bg-blue-600 ring-4 ring-blue-100" : "h-2 w-2 bg-slate-200 hover:bg-slate-400"}`}
              />
            </button>
          ))}
        </div>
      )}

      {/* ── Main content ── */}
      <div className="bg-[#F8FAFC] px-4 sm:px-6 lg:px-8 py-6">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 lg:flex-row">

          {/* ── LEFT column ── */}
          <div className="flex-1 w-full flex flex-col gap-6">

            {/* Title / Price card */}
            <Card>
              <div className="mb-6 grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    <span>{toTitle(property.property_type, "Property")}</span>
                    <span className="text-[#D1D5DB]">•</span>
                    <span>{toTitle(property.status_type, "Status")}</span>
                    {property.property_label && (
                      <>
                        <span className="text-[#D1D5DB]">•</span>
                        <span>{toTitle(property.property_label)}</span>
                      </>
                    )}
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-extrabold text-[#111827] tracking-tight leading-tight">
                    {prettyValue(property.title, "Untitled Property")}
                  </h1>
                  <div className="flex items-start gap-2.5 mt-4 text-[#6B7280]">
                    <MapPin className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                    <p className="text-sm sm:text-[15px] font-medium leading-relaxed">
                      {prettyValue(property.address, "Address not provided")}
                      {property.location ? `, ${property.location}` : ""}
                    </p>
                  </div>
                </div>
                <div className="w-full rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 md:w-auto md:min-w-[260px] md:rounded-none md:border-0 md:bg-transparent md:p-0 md:text-right">
                  <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B7280] mb-1">
                    Listing Price
                  </p>
                  <p className="text-3xl sm:text-4xl font-extrabold text-[#111827] leading-tight break-words">
                    {displayPrice}
                  </p>
                  {property.unit_price && (
                    <p className="text-xs text-[#6B7280] mt-1.5 font-medium">
                      {toTitle(property.unit_price)}
                    </p>
                  )}
                </div>
              </div>

              {/* Quick stats */}
              <div className="border-t border-[#E5E7EB] pt-5">
                <div className="grid grid-cols-3 gap-2 sm:gap-0">
                  {[
                    { icon: <Bed className="h-5 w-5" />, label: "Bedrooms", value: prettyValue(property.bedrooms, "0") },
                    { icon: <Bath className="h-5 w-5" />, label: "Bathrooms", value: prettyValue(property.bathrooms, "0") },
                    { icon: <Square className="h-5 w-5" />, label: "Square Feet", value: prettyValue(property.square_footage, "0") },
                  ].map((item, idx) => (
                    <div
                      key={item.label}
                      className={`min-w-0 ${idx !== 0 ? "sm:border-l sm:border-[#E5E7EB]" : ""}`}
                    >
                      <div className="flex h-full flex-col items-start gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:rounded-none sm:border-0 sm:bg-transparent sm:px-4 sm:py-2">
                        <div className="shrink-0 text-[#6B7280]">{item.icon}</div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
                            {item.label}
                          </p>
                          <p className="text-base font-bold leading-tight text-[#111827] sm:text-lg">
                            {item.value}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* Description */}
            <Card>
              <CardTitle>Description</CardTitle>
              <p className="text-[#4B5563] text-sm leading-relaxed whitespace-pre-wrap">
                {prettyValue(property.description, "No description provided")}
              </p>
            </Card>

            {/* Overview */}
            <Card>
              <CardTitle>Overview</CardTitle>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
                {[
                  { icon: <Home className="w-4 h-4" />, label: "ID", value: prettyValue(property.property_custom_id, "N/A"), bg: "#EFF6FF", ic: "#1A56DB" },
                  { icon: <LayoutGrid className="w-4 h-4" />, label: "Type", value: toTitle(property.property_type), bg: "#EFF6FF", ic: "#2563EB" },
                  { icon: <Car className="w-4 h-4" />, label: "Garages", value: prettyValue(property.garages, "0"), bg: "#FFF1F2", ic: "#E11D48" },
                  { icon: <Bed className="w-4 h-4" />, label: "Bedrooms", value: `${prettyValue(property.bedrooms, "0")} Rooms`, bg: "#FFF7ED", ic: "#EA580C" },
                  { icon: <Bath className="w-4 h-4" />, label: "Bathrooms", value: `${prettyValue(property.bathrooms, "0")} Rooms`, bg: "#F0F9FF", ic: "#0284C7" },
                  { icon: <Ruler className="w-4 h-4" />, label: "Land Size", value: `${prettyValue(property.land_area, "0")} SqFt`, bg: "#F0FDF4", ic: "#16A34A" },
                  { icon: <Wrench className="w-4 h-4" />, label: "Year Built", value: prettyValue(property.year_built), bg: "#FFF1F2", ic: "#BE123C" },
                  { icon: <Square className="w-4 h-4" />, label: "Size", value: `${prettyValue(property.square_footage, "0")} SqFt`, bg: "#F5F3FF", ic: "#7C3AED" },
                  { icon: <Users className="w-4 h-4" />, label: "Rooms", value: prettyValue(property.rooms, "0"), bg: "#FFF7ED", ic: "#D97706" },
                  { icon: <Clock className="w-4 h-4" />, label: "Status", value: toTitle(property.status_type), bg: "#ECFDF5", ic: "#15803D" },
                  { icon: <Car className="w-4 h-4" />, label: "Garage Size", value: `${prettyValue(property.garages_size, "0")} sq.ft`, bg: "#FEF2F2", ic: "#DC2626" },
                  { icon: <Tag className="w-4 h-4" />, label: "Price Unit", value: toTitle(property.unit_price, "Total"), bg: "#EFF6FF", ic: "#1D4ED8" },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className="h-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 sm:p-4 md:rounded-none md:border-0 md:bg-transparent md:p-0"
                  >
                    <div className="flex h-full flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: item.bg, color: item.ic }}
                      >
                        {item.icon}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-[#9CA3AF] font-medium uppercase tracking-wide leading-none">
                          {item.label}
                        </p>
                        <p className="mt-0.5 break-words text-sm font-bold leading-snug text-[#111827]">
                          {item.value}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Amenities */}
            {amenities.length > 0 && (
              <Card>
                <CardTitle>Amenities &amp; Features</CardTitle>
                <div className="flex flex-wrap gap-2.5 md:grid md:grid-cols-3 md:gap-x-4 md:gap-y-3">
                  {amenities.map((amenity, idx) => (
                    <div key={idx} className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#4B5563] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0">
                      <div className="w-1.5 h-1.5 bg-[#CBD5E1] rounded-full shrink-0" />
                      {amenity}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Video */}
            {!!property.video_url && (
              <Card>
                <CardTitle>Video</CardTitle>
                {videoEmbedSrc ? (
                  <div className="relative w-full aspect-video rounded-xl overflow-hidden">
                    <iframe
                      src={videoEmbedSrc}
                      title="Property video"
                      className="absolute inset-0 w-full h-full rounded-xl"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <a
                    href={property.video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                  >
                    <ExternalLink className="w-4 h-4" /> View Video
                  </a>
                )}
              </Card>
            )}

            {/* Virtual Tour */}
            {iframeSrc && (
              <Card>
                <CardTitle>Virtual Tour</CardTitle>
                <div className="relative w-full aspect-video rounded-xl overflow-hidden">
                  <iframe
                    src={iframeSrc}
                    title="Virtual Tour"
                    className="absolute inset-0 w-full h-full rounded-xl"
                    allowFullScreen
                  />
                </div>
              </Card>
            )}

            {/* File Attachments */}
            {attachments.length > 0 && (
              <Card>
                <CardTitle>File Attachments</CardTitle>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {attachments.map((att, index) => {
                    const attachmentKind = getAttachmentKind(att.file_name, att.mime_type);

                    return (
                    <a
                      key={att.id}
                      href={att.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 transition-colors hover:bg-[#F8FAFC]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <FileText className="w-5 h-5 text-slate-400 shrink-0 group-hover:text-blue-500" />
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-[#111827]">
                            {getAttachmentDisplayName(index, attachments.length)}
                          </p>
                          <p className="text-xs text-slate-400">
                            {attachmentKind}
                          </p>
                        </div>
                      </div>
                      <Download className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-blue-500" />
                    </a>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Map */}
            <Card>
              <CardTitle>Map Location</CardTitle>
              <div className="relative mb-4 h-[280px] w-full overflow-hidden rounded-xl bg-slate-100 sm:h-[300px]">
                <iframe
                  src={`https://maps.google.com/maps?q=${mapQuery}&t=&z=12&ie=UTF8&iwloc=&output=embed`}
                  width="100%"
                  height="100%"
                  style={{ border: 0 }}
                  loading="lazy"
                />
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm md:flex md:flex-wrap md:items-center md:justify-between md:gap-4">
                {[
                  { label: "Address", value: property.address },
                  { label: "Postal Code", value: property.zip_code },
                  { label: "State", value: property.state },
                  { label: "Country", value: property.country },
                ].map((f) => (
                  <div
                    key={f.label}
                    className={`flex min-w-0 flex-col gap-1 rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-4 py-3 md:w-[45%] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0 lg:w-auto ${f.label === "Address" ? "col-span-2" : ""}`}
                  >
                    <span className="text-[#6B7280]">{f.label}</span>
                    <span className="break-words font-semibold text-[#111827]">
                      {prettyValue(f.value)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Nearby */}
            <Card>
              <CardTitle>What&apos;s Nearby?</CardTitle>
              <p className="text-xs text-[#6B7280] mb-5">
                Explore nearby amenities to understand location convenience around the property.
              </p>
              {hasNearby ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-x-6 md:gap-y-3">
                  {nearbyEntries.map((entry) => (
                    <div
                      key={entry.name}
                      className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-sm md:flex md:items-center md:justify-between md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-1 md:border-b md:border-dashed md:border-[#E5E7EB]"
                    >
                      <span className="block text-[#6B7280]">{entry.name}:</span>
                      <span className="mt-1 block font-bold text-[#111827] md:mt-0">
                        {entry.dist || "-"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-sm text-[#64748B]">
                  No nearby information added yet.
                </div>
              )}
            </Card>

            {/* Floor Plans */}
            {floors.length > 0 && (
              <Card className="order-[11] lg:order-none">
                <CardTitle>Floor Plans</CardTitle>
                <div className="flex flex-col gap-3">
                  {floors.map((floor: any, idx: number) => {
                    const isOpen = openFloor === idx;
                    const floorStats = [
                      { label: "Price", value: floor.floorPrice },
                      { label: "Size", value: floor.floorSize },
                      { label: "Bedrooms", value: floor.floorBedrooms },
                      { label: "Bathrooms", value: floor.floorBathrooms },
                      { label: "Price Unit", value: floor.floorPricePostfix },
                    ].filter((item) => item.value);

                    return (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] lg:rounded-2xl"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFloor(isOpen ? null : idx)}
                          className="flex w-full flex-col gap-3 px-4 py-4 text-left lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-6 lg:px-6 lg:py-5"
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-slate-400 lg:h-10 lg:w-10">
                            <ChevronRight
                                className={`h-4 w-4 transition-transform ${isOpen ? "rotate-90" : ""}`}
                            />
                            </span>
                            <div className="min-w-0">
                              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9CA3AF]">
                                Floor Plan
                              </span>
                              <span className="mt-1 block truncate text-sm font-bold text-[#111827] lg:text-base">
                                {floor.floorName || `Floor ${idx + 1}`}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#6B7280] lg:flex lg:items-center lg:justify-end lg:gap-3">
                            <span className="flex items-center justify-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 lg:px-3.5 lg:py-1.5">
                              <Bed className="h-4 w-4" />
                              {floor.floorBedrooms || 0} Bedroom
                            </span>
                            <span className="flex items-center justify-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 lg:px-3.5 lg:py-1.5">
                              <Bath className="h-4 w-4" />
                              {floor.floorBathrooms || 0} Bathroom
                            </span>
                          </div>
                        </button>
                        {isOpen && (
                          <div className="grid grid-cols-1 items-start gap-5 border-t border-[#E5E7EB] bg-white p-4 sm:gap-6 sm:p-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(300px,0.92fr)] lg:gap-8">
                            <div>
                              {floor.floorImageUrl ? (
                                <div className="w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] lg:rounded-2xl">
                                  <div className="aspect-[16/9]">
                                  <Image
                                    src={floor.floorImageUrl}
                                    alt={floor.floorName || `Floor ${idx + 1}`}
                                    width={600}
                                    height={400}
                                    className="h-full w-full object-cover"
                                  />
                                  </div>
                                </div>
                              ) : (
                                <div className="flex aspect-[16/9] w-full items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] text-xs text-[#94A3B8] lg:rounded-2xl">
                                  No floor image
                                </div>
                              )}
                            </div>
                            <div className="space-y-3 lg:space-y-4">
                              <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-0 lg:divide-y lg:divide-[#E5E7EB]">
                                {floorStats.map((f) => (
                                  <div
                                    key={f.label}
                                    className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 lg:flex lg:items-center lg:justify-between lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0 lg:py-4"
                                  >
                                    <span className="text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF]">
                                      {f.label}
                                    </span>
                                    <span className="mt-1 break-words text-sm font-bold text-[#111827] lg:mt-0 lg:text-right">
                                      {f.value}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              {floor.floorDescription && (
                                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 lg:rounded-2xl lg:bg-white lg:px-5 lg:py-4">
                                  <p className="mb-1 text-xs text-[#6B7280]">Description</p>
                                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#475569]">
                                    {floor.floorDescription}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            <div className="flex w-full flex-col gap-6 lg:hidden">
              {renderOwnerCard()}
              {renderAgentContactCard()}
            </div>
          </div>

          {/* ── RIGHT sidebar ── */}
          <div className="hidden w-full shrink-0 flex-col gap-6 lg:flex lg:w-[320px]">
            {renderOwnerCard()}
            {renderAgentContactCard()}
            {renderMetadataCard()}
            {renderGalleryCard()}
          </div>
        </div>
      </div>

      {/* ── Reject Modal ── */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-900">Reject Property</h3>
            <p className="text-sm text-slate-500 mt-1">Provide a reason for rejection</p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason..."
              className="w-full mt-4 border border-slate-200 rounded-xl p-3 text-sm resize-none h-28 focus:border-blue-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => { setRejectModal(false); setRejectReason(""); }}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (rejectReason.trim().length < 5) {
                    toast.error("Reason must be at least 5 characters");
                    return;
                  }
                  handleAction("reject");
                  setRejectModal(false);
                  setRejectReason("");
                }}
                disabled={isPending}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60"
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
