"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import { createPropertyAdmin as createProperty } from "@/app/actions/properties";
import { clearPropertyDraftMedia, loadPropertyDraftMedia } from "@/lib/draft-media";
import { createBrowserClient as createClient } from "@/lib/supabase";
import { deletePublicUrlsFromStorage, getLastStorageUploadError, uploadFileToStorage, uploadMultipleImages } from "@/lib/utils";

type DraftFloor = {
  floorName?: string;
  floorPrice?: string;
  floorPricePostfix?: string;
  floorSize?: string;
  floorSizePostfix?: string;
  floorBedrooms?: string;
  floorBathrooms?: string;
  floorDescription?: string;
};

type DraftAttachment = {
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
};

type AttachmentUploadPayload = {
  file_url: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
};

type ParsedLocationInput = {
  mapQuery: string;
};

type CurrentUserContact = {
  name: string;
  email: string;
  phone: string;
};

type DraftData = {
  form?: {
    title?: string;
    description?: string;
    address?: string;
    location?: string;
    locationCity?: string;
    locationLocality?: string;
    zipCode?: string;
    country?: string;
    state?: string;
    property_type?: string;
    status_type?: string;
    propertyLabel?: string;
    propertyId?: string;
    price?: string;
    beforePriceLabel?: string;
    afterPriceLabel?: string;
    unitPrice?: string;
    rooms?: string;
    bedrooms?: string;
    bathrooms?: string;
    garages?: string;
    garagesSize?: string;
    yearBuilt?: string;
    square_footage?: string;
    landArea?: string;
    amenities?: string[];
    tourType?: "embedded" | "image";
    virtualTourCode?: string;
    videoUrl?: string;
    floorPlanEnabled?: boolean;
    agentType?: "current" | "other";
    agentName?: string;
    agentEmail?: string;
    agentPhone1?: string;
    agentPhone2?: string;
    nearbySchool?: string;
    nearbyHospital?: string;
    nearbyUniversity?: string;
    nearbyMetroStation?: string;
    nearbyGroceryCenter?: string;
    nearbyGymWellness?: string;
    nearbyMarket?: string;
    nearbyRiver?: string;
  };
  floors?: DraftFloor[];
  attachments?: DraftAttachment[];
};

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

const getStorageUploadErrorMessage = (label: string) => {
  const raw = getLastStorageUploadError() || "";
  if (/row-level security|rls/i.test(raw)) {
    return `${label} upload is blocked by Supabase Storage RLS policy. Please apply the latest storage SQL migration.`;
  }
  return `Failed to upload ${label.toLowerCase()}.`;
};

function parseLocationInput(rawValue: string | undefined): ParsedLocationInput {
  const value = (rawValue || "").trim();
  if (!value) {
    return { mapQuery: "" };
  }

  try {
    const parsedUrl = new URL(value);
    const host = parsedUrl.hostname.toLowerCase();
    const isGoogleMapsUrl =
      host.includes("google.") ||
      host.includes("maps.app.goo.gl") ||
      host.includes("goo.gl");

    if (!isGoogleMapsUrl) {
      return { mapQuery: value };
    }

    const q = parsedUrl.searchParams.get("q") || parsedUrl.searchParams.get("query") || "";
    if (q.trim()) {
      return { mapQuery: q.trim() };
    }

    const ll = parsedUrl.searchParams.get("ll") || parsedUrl.searchParams.get("sll") || "";
    if (ll.trim()) {
      return { mapQuery: ll.trim() };
    }

    const atMatch = parsedUrl.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) {
      return { mapQuery: `${atMatch[1]},${atMatch[2]}` };
    }

    return { mapQuery: value };
  } catch {
    return { mapQuery: value };
  }
}

const beforePriceMap: Record<string, string> = {
  starting_from: "Starting From",
  ask_for_price: "Ask For Price",
  price_on_call: "Price On Call",
};

const afterPriceMap: Record<string, string> = {
  per_month: "/month",
  per_year: "/year",
  per_sqft: "/sq.ft",
  per_night: "/night",
};

const formatInr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

const prettyValue = (value: string | undefined, fallback = "-") => {
  const v = value?.trim();
  return v ? v : fallback;
};

const safeCount = (value: string | undefined, fallback = "0") => {
  const raw = value?.trim();
  if (!raw) return fallback;
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return fallback;
  return String(Math.max(0, Math.trunc(numeric)));
};

const toTitle = (value: string | undefined, fallback = "-") => {
  const v = value?.trim();
  if (!v) return fallback;
  return v
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
};

const extractIframeSrc = (code: string | undefined): string => {
  if (!code) return "";
  const srcMatch = code.match(/src=["']([^"']+)["']/i);
  return srcMatch?.[1] || "";
};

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

const readableAttachmentType = (mimeType: string | undefined, fileName: string | undefined): string => {
  const mime = mimeType?.toLowerCase() || "";
  if (mime.includes("pdf")) return "PDF";
  if (mime.includes("officedocument") || mime.includes("msword")) return "DOC";

  const ext = fileName?.split(".").pop()?.toUpperCase();
  return ext || "FILE";
};

const previewVideoUrlPattern = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|drive\.google\.com)\/.+/i;

function validateDraftBeforeListing(content: DraftData["form"] | undefined, normalizedLocation: string): string | null {
  if (!content) {
    return "Draft data is missing. Please return to the form and save again.";
  }

  if ((content.title || "").trim().length < 5) {
    return "Title must be at least 5 characters.";
  }

  if ((content.description || "").trim().length < 20) {
    return "Description must be at least 20 characters.";
  }

  if ((content.address || "").trim().length < 5) {
    return "Address must be at least 5 characters.";
  }

  if (!normalizedLocation) {
    return "Location is required.";
  }

  if (Number(content.price || 0) <= 0) {
    return "Price must be greater than 0.";
  }

  if (Number(content.square_footage || 0) <= 0) {
    return "Size (sq.ft) must be greater than 0.";
  }

  const videoUrl = (content.videoUrl || "").trim();
  if (videoUrl && !previewVideoUrlPattern.test(videoUrl)) {
    return "Video URL must be a valid YouTube or Google Drive link.";
  }

  if (content.agentType === "other") {
    if ((content.agentName || "").trim().length < 2) {
      return "Agent name must be at least 2 characters.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((content.agentEmail || "").trim())) {
      return "Agent email is invalid.";
    }
    if (!/^\d{10}$/.test((content.agentPhone1 || "").replace(/\D/g, ""))) {
      return "Agent primary phone must be exactly 10 digits.";
    }
  }

  return null;
}

/* ─── ICONS (matching PropertyDetailsPage) ─── */
const Icons = {
  MapPin: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>,
  Bed: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v10m21-10v10M3 14h18M5 14v4M19 14v4M2 7h20M5 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2" /></svg>,
  Bath: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6v3.5M15 6v3.5M3 10.5h18M3 14h18M2 18h20M6 14v4M18 14v4M5 22h14" /></svg>,
  Sqft: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16v16H4zM4 10h16M10 4v16" /></svg>,
  Play: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>,
  ChevronDown: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>,
  ChevronLeft: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>,
  ChevronRight: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>,
  Check: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>,
  Shield: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  Phone: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" /></svg>,
  Mail: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><polyline points="22,6 12,13 2,6" /></svg>,
  Home: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>,
  Grid: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18" /><path d="M15 3v18" /><path d="M3 9h18" /><path d="M3 15h18" /></svg>,
  Garage: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M4 8v-2a2 2 0 012-2h12a2 2 0 012 2v2" /><path d="M12 16v4" /></svg>,
  Land: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.5 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /></svg>,
  Wrench: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 9.36l-7.1 7.1a1 1 0 01-1.4 0l-2.83-2.83a1 1 0 010-1.4l7.1-7.1a6 6 0 019.36-7.94l-3.77 3.77z" /></svg>,
  ArrowLeft: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>,
  Edit: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>,
};

/* ─── UI COMPONENTS ─── */

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <section className={`rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6 ${className}`}>
    {children}
  </section>
);

const CardTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-4 flex items-center text-lg font-bold text-[#111827] sm:mb-5 sm:text-xl">{children}</h3>
);

/* ─── MAIN PREVIEW PAGE ─── */

export default function PostPropertyPreviewPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [draft, setDraft] = useState<DraftData | null>(null);
  const [gallerySources, setGallerySources] = useState<string[]>([]);
  const [tourSrc, setTourSrc] = useState("");
  const [floorSources, setFloorSources] = useState<string[]>([]);
  const [attachmentSources, setAttachmentSources] = useState<Array<{ fileName: string; mimeType: string; fileUrl: string }>>([]);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [openFloorPlan, setOpenFloorPlan] = useState<number | null>(0);
  const [isListing, setIsListing] = useState(false);
  const [listingStatusText, setListingStatusText] = useState("");
  const [currentUserContact, setCurrentUserContact] = useState<CurrentUserContact | null>(null);
  const [isLoadingCurrentUserContact, setIsLoadingCurrentUserContact] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const createdUrls: string[] = [];

    const loadDraftAndMedia = async () => {
      let parsedDraft: DraftData | null = null;

      try {
        const raw = localStorage.getItem("propertyDraft");
        if (!raw) {
          if (isMounted) setDraft(null);
          return;
        }

        parsedDraft = JSON.parse(raw) as DraftData;
        if (isMounted) setDraft(parsedDraft);
      } catch {
        if (isMounted) setDraft(null);
        return;
      }

      try {
        const media = await loadPropertyDraftMedia();
        if (!isMounted) return;

        const draftAttachments = parsedDraft?.attachments || [];

        if (media?.thumbnailBlob) {
          const thumbUrl = URL.createObjectURL(media.thumbnailBlob);
          createdUrls.push(thumbUrl);
        }

        if (media?.galleryBlobs?.length) {
          const galleryUrls = media.galleryBlobs.map((blob) => {
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            return url;
          });
          setGallerySources(galleryUrls);
        }

        if (media?.tourBlob) {
          const tourUrl = URL.createObjectURL(media.tourBlob);
          createdUrls.push(tourUrl);
          setTourSrc(tourUrl);
        }

        if (media?.floorBlobs?.length) {
          const floors = media.floorBlobs.map((blob) => {
            if (!blob) return "";
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            return url;
          });
          setFloorSources(floors);
        }

        if (media?.attachmentBlobs?.length) {
          const attachments = media.attachmentBlobs.map((blob, idx) => {
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);

            const draftMeta = draftAttachments[idx];
            const mimeType = draftMeta?.mimeType || blob.type || "application/octet-stream";
            const fallbackExt = mimeType.includes("pdf")
              ? "pdf"
              : mimeType.includes("officedocument") || mimeType.includes("msword")
                ? "docx"
                : "file";
            const fileName = draftMeta?.fileName || `Attachment-${idx + 1}.${fallbackExt}`;

            return {
              fileName,
              mimeType,
              fileUrl: url,
            };
          });

          setAttachmentSources(attachments);
        }
      } catch {
        if (!isMounted) return;
      }
    };

    void loadDraftAndMedia();

    return () => {
      isMounted = false;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadCurrentUserContact = async () => {
      setIsLoadingCurrentUserContact(true);

      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!isMounted) return;

        const authUser = session?.user;
        if (!authUser) {
          setCurrentUserContact(null);
          return;
        }

        const { data: profile } = await supabase
          .from("users")
          .select("full_name, email, phone_number")
          .eq("id", authUser.id)
          .maybeSingle();

        if (!isMounted) return;

        const meta = authUser.user_metadata as { full_name?: string; name?: string; phone_number?: string } | null;
        setCurrentUserContact({
          name: (profile?.full_name || meta?.full_name || meta?.name || "").trim(),
          email: (profile?.email || authUser.email || "").trim(),
          phone: (profile?.phone_number || meta?.phone_number || "").trim(),
        });
      } catch {
        if (!isMounted) return;
        setCurrentUserContact(null);
      } finally {
        if (isMounted) {
          setIsLoadingCurrentUserContact(false);
        }
      }
    };

    void loadCurrentUserContact();

    return () => {
      isMounted = false;
    };
  }, [supabase]);

  const content = draft?.form;
  const floors = draft?.floors || [];
  const otherAgentName = (content?.agentName || "").trim();
  const otherAgentEmail = (content?.agentEmail || "").trim();
  const otherAgentPhone1 = (content?.agentPhone1 || "").trim();
  const otherAgentPhone2 = (content?.agentPhone2 || "").trim();
  const currentAgentName = (currentUserContact?.name || "").trim();
  const currentAgentEmail = (currentUserContact?.email || "").trim();
  const currentAgentPhone = (currentUserContact?.phone || "").trim();
  const hasOtherAgentDetails = Boolean(
    otherAgentName || otherAgentEmail || otherAgentPhone1 || otherAgentPhone2
  );
  const hasCurrentAgentDetails = Boolean(
    currentAgentName || currentAgentEmail || currentAgentPhone
  );
  const showAgentContactCard =
    content?.agentType === "other"
      ? hasOtherAgentDetails
      : isLoadingCurrentUserContact || hasCurrentAgentDetails;
  const nearbyPlaces = useMemo(() => {
    const entries = [
      { name: "School", dist: (content?.nearbySchool || "").trim() },
      { name: "Hospital", dist: (content?.nearbyHospital || "").trim() },
      { name: "University", dist: (content?.nearbyUniversity || "").trim() },
      { name: "Metro station", dist: (content?.nearbyMetroStation || "").trim() },
      { name: "Grocery center", dist: (content?.nearbyGroceryCenter || "").trim() },
      { name: "Gym, wellness", dist: (content?.nearbyGymWellness || "").trim() },
      { name: "Market", dist: (content?.nearbyMarket || "").trim() },
      { name: "River", dist: (content?.nearbyRiver || "").trim() },
    ];

    return {
      entries,
      hasAny: entries.some((item) => item.dist.length > 0),
    };
  }, [
    content?.nearbySchool,
    content?.nearbyHospital,
    content?.nearbyUniversity,
    content?.nearbyMetroStation,
    content?.nearbyGroceryCenter,
    content?.nearbyGymWellness,
    content?.nearbyMarket,
    content?.nearbyRiver,
  ]);

  const displayPrice = useMemo<React.ReactNode>(() => {
    const numericPrice = Number(content?.price || 0);
    if (!numericPrice) return "Price not set";

    const before = content?.beforePriceLabel ? beforePriceMap[content.beforePriceLabel] || "" : "";
    const after = content?.afterPriceLabel ? afterPriceMap[content.afterPriceLabel] || "" : "";

    const formatted = formatInr(numericPrice);
    if (before) return `${before} ${formatted}`;
    if (after) return <>{formatted}<span className="text-base font-normal text-[#6B7280]">{after}</span></>;
    return formatted;
  }, [content?.price, content?.beforePriceLabel, content?.afterPriceLabel]);

  const detailPriceText = useMemo(() => {
    const numericPrice = Number(content?.price || 0);
    if (!numericPrice) return "N/A";

    const before = content?.beforePriceLabel ? beforePriceMap[content.beforePriceLabel] || "" : "";
    const after = content?.afterPriceLabel ? afterPriceMap[content.afterPriceLabel] || "" : "";
    const formatted = formatInr(numericPrice);

    return `${before ? `${before} ` : ""}${formatted}${after ? ` ${after}` : ""}`.trim();
  }, [content?.price, content?.beforePriceLabel, content?.afterPriceLabel]);

  const renderAgentContactCard = (className = "") => {
    if (!showAgentContactCard) return null;

    return (
      <Card className={className}>
        <CardTitle>Agent Contact Details</CardTitle>
        {content?.agentType === "other" ? (
          <div className="space-y-3">
            {otherAgentName && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Name</p>
                <p className="mt-1 text-sm font-semibold text-[#111827]">{otherAgentName}</p>
              </div>
            )}
            {otherAgentEmail && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Email</p>
                <p className="mt-1 break-all text-sm font-semibold text-[#111827]">{otherAgentEmail}</p>
              </div>
            )}
            {otherAgentPhone1 && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Phone Number 1</p>
                <p className="mt-1 text-sm font-semibold text-[#111827]">{otherAgentPhone1}</p>
              </div>
            )}
            {otherAgentPhone2 && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Phone Number 2</p>
                <p className="mt-1 text-sm font-semibold text-[#111827]">{otherAgentPhone2}</p>
              </div>
            )}
          </div>
        ) : isLoadingCurrentUserContact ? (
          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
            <p className="text-sm leading-relaxed text-[#4B5563]">Loading your current profile details...</p>
          </div>
        ) : (
          <div className="space-y-3">
            {currentAgentName && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Name</p>
                <p className="mt-1 text-sm font-semibold text-[#111827]">{currentAgentName}</p>
              </div>
            )}
            {currentAgentEmail && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Email</p>
                <p className="mt-1 break-all text-sm font-semibold text-[#111827]">{currentAgentEmail}</p>
              </div>
            )}
            {currentAgentPhone && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">Phone Number</p>
                <p className="mt-1 text-sm font-semibold text-[#111827]">{currentAgentPhone}</p>
              </div>
            )}
          </div>
        )}
      </Card>
    );
  };

  // Hero images = gallery only (no thumbnail)
  const heroImages = useMemo(() => {
    return gallerySources.filter(Boolean);
  }, [gallerySources]);

  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % heroImages.length);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + heroImages.length) % heroImages.length);

  useEffect(() => {
    if (heroImages.length <= 1) return;
    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % heroImages.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [heroImages.length]);

  useEffect(() => {
    if (currentSlide > heroImages.length - 1) {
      setCurrentSlide(0);
    }
  }, [heroImages.length, currentSlide]);

  const sanitizePhoneNumber = (value: string) => value.replace(/\D/g, "").slice(0, 10);

  const handleListNow = async () => {
    if (!draft?.form || isListing) return;

    const media = await loadPropertyDraftMedia();
    if (!media?.thumbnailBlob) {
      toast.error("A thumbnail image is required before listing.");
      return;
    }
    if (!media.galleryBlobs?.length) {
      toast.error("Please add at least one gallery image before listing.");
      return;
    }

    const contentData = draft.form;
    const floorsDataDraft = draft.floors || [];
    const parsedLocation = parseLocationInput(contentData.location);
    const normalizedLocation = parsedLocation.mapQuery.trim();

    const draftValidationError = validateDraftBeforeListing(contentData, normalizedLocation);
    if (draftValidationError) {
      toast.error(draftValidationError);
      return;
    }

    const uploadedPublicUrls: string[] = [];
    const cleanupOrphanUploads = async () => {
      if (uploadedPublicUrls.length === 0) return;
      await deletePublicUrlsFromStorage(uploadedPublicUrls, "property-images");
    };

    try {
      setIsListing(true);
      setListingStatusText("Uploading thumbnail...");

      const thumbnailFile = new File(
        [media.thumbnailBlob],
        `preview-thumbnail-${Date.now()}.jpg`,
        { type: media.thumbnailBlob.type || "image/jpeg" }
      );
      const thumbnailUrl = await uploadFileToStorage(thumbnailFile, "property-images", "thumbnails");
      if (!thumbnailUrl) {
        toast.error(getStorageUploadErrorMessage("Thumbnail image"));
        return;
      }
      uploadedPublicUrls.push(thumbnailUrl);

      setListingStatusText(`Uploading gallery images (${media.galleryBlobs.length})...`);
      const galleryFiles = media.galleryBlobs.map((blob, idx) => new File([blob], `preview-gallery-${idx + 1}.jpg`, { type: blob.type || "image/jpeg" }));
      const imageUrls = await uploadMultipleImages(galleryFiles, "property-images", "properties");
      if (imageUrls.length !== galleryFiles.length) {
        uploadedPublicUrls.push(...imageUrls);
        await cleanupOrphanUploads();
        toast.error("Some gallery images failed to upload. Please retry.");
        return;
      }
      uploadedPublicUrls.push(...imageUrls);

      const attachmentPayload: AttachmentUploadPayload[] = [];
      if (media.attachmentBlobs.length > 0) {
        setListingStatusText(`Uploading attachments (${media.attachmentBlobs.length})...`);
        const uploadedAttachments = await Promise.all(
          media.attachmentBlobs.map(async (blob, idx) => {
            const meta = draft.attachments?.[idx];
            const fallbackExt = blob.type.includes("pdf")
              ? "pdf"
              : blob.type.includes("word") || blob.type.includes("officedocument")
                ? "docx"
                : "bin";
            const fileName = meta?.fileName?.trim() || `preview-attachment-${idx + 1}.${fallbackExt}`;
            const mimeType = meta?.mimeType || blob.type || "application/octet-stream";
            const file = new File([blob], fileName, { type: mimeType });
            const attachmentUrl = await uploadFileToStorage(file, "property-images", "attachments");
            return { file, attachmentUrl, size: meta?.fileSizeBytes || blob.size };
          })
        );

        const failedAttachment = uploadedAttachments.find((item) => !item.attachmentUrl);
        if (failedAttachment) {
          await cleanupOrphanUploads();
          toast.error(`${getStorageUploadErrorMessage("Attachment")} (${failedAttachment.file.name})`);
          return;
        }

        uploadedAttachments.forEach((item) => {
          if (!item.attachmentUrl) return;
          uploadedPublicUrls.push(item.attachmentUrl);
          attachmentPayload.push({
            file_url: item.attachmentUrl,
            file_name: item.file.name,
            mime_type: item.file.type,
            file_size_bytes: item.size,
          });
        });
      }

      let tourData = contentData.virtualTourCode || "";
      if (contentData.tourType === "image" && media.tourBlob) {
        setListingStatusText("Uploading virtual tour image...");
        const tourFile = new File([media.tourBlob], `preview-tour-${Date.now()}.jpg`, { type: media.tourBlob.type || "image/jpeg" });
        const tourUrl = await uploadFileToStorage(tourFile, "property-images", "tours");
        if (!tourUrl) {
          await cleanupOrphanUploads();
          toast.error(getStorageUploadErrorMessage("Virtual tour image"));
          return;
        }
        uploadedPublicUrls.push(tourUrl);
        tourData = tourUrl;
      }

      const floorsPayload: {
        floorName: string;
        floorPrice: string;
        floorPricePostfix: string;
        floorSize: string;
        floorSizePostfix: string;
        floorBedrooms: string;
        floorBathrooms: string;
        floorDescription: string;
        floorImageUrl: string;
      }[] = [];

      if (contentData.floorPlanEnabled !== false && floorsDataDraft.length > 0) {
        setListingStatusText(`Uploading floor plans (${floorsDataDraft.length})...`);
        const floorUploadResults = await Promise.all(
          floorsDataDraft.map(async (floor, idx) => {
            const floorBlob = media.floorBlobs[idx] || null;
            if (!floorBlob) {
              return { floor, floorImageUrl: "" };
            }

            const floorFile = new File([floorBlob], `preview-floor-${idx + 1}.jpg`, { type: floorBlob.type || "image/jpeg" });
            const floorImageUrl = await uploadFileToStorage(floorFile, "property-images", "floors");
            return { floor, floorImageUrl };
          })
        );

        const failedFloorUpload = floorUploadResults.find((item, idx) => media.floorBlobs[idx] && !item.floorImageUrl);
        if (failedFloorUpload) {
          await cleanupOrphanUploads();
          toast.error(getStorageUploadErrorMessage(`Floor ${failedFloorUpload.floor.floorName || "image"}`));
          return;
        }

        floorUploadResults.forEach((item) => {
          if (item.floorImageUrl) uploadedPublicUrls.push(item.floorImageUrl);
          floorsPayload.push({
            floorName: item.floor.floorName || "",
            floorPrice: item.floor.floorPrice || "",
            floorPricePostfix: item.floor.floorPricePostfix || "",
            floorSize: item.floor.floorSize || "",
            floorSizePostfix: item.floor.floorSizePostfix || "",
            floorBedrooms: item.floor.floorBedrooms || "",
            floorBathrooms: item.floor.floorBathrooms || "",
            floorDescription: item.floor.floorDescription || "",
            floorImageUrl: item.floorImageUrl || "",
          });
        });
      }

      setListingStatusText("Saving property listing...");
      const result = await createProperty({
        title: contentData.title || "",
        description: contentData.description || "",
        address: contentData.address || "",
        location: normalizedLocation,
        location_city: contentData.locationCity?.trim() || undefined,
        location_locality: contentData.locationLocality?.trim() || undefined,
        zip_code: contentData.zipCode || "",
        country: contentData.country || "",
        state: contentData.state || "",
        property_type: (contentData.property_type || "apartment") as 'apartment' | 'villa' | 'house' | 'condo' | 'retail' | 'commercial',
        status_type: (contentData.status_type || "for_sale") as 'for_sale' | 'for_rent',
        price: Number(contentData.price) || 0,
        unit_price: (contentData.unitPrice || "total") as 'per_sqft' | 'per_month' | 'total',
        before_price_label: (contentData.beforePriceLabel || "") as '' | 'starting_from' | 'ask_for_price' | 'price_on_call',
        after_price_label: (contentData.afterPriceLabel || "") as '' | 'per_month' | 'per_year' | 'per_sqft' | 'per_night',
        bedrooms: Number(contentData.bedrooms) || 0,
        bathrooms: Number(contentData.bathrooms) || 0,
        square_footage: Number(contentData.square_footage) || 1,
        property_label: (contentData.propertyLabel || "") as '' | 'hot' | 'new' | 'featured',
        land_area: Number(contentData.landArea) || 0,
        property_custom_id: contentData.propertyId || "",
        rooms: Number(contentData.rooms) || 0,
        garages: Number(contentData.garages) || 0,
        garages_size: Number(contentData.garagesSize) || 0,
        year_built: contentData.yearBuilt ? Number(contentData.yearBuilt) : undefined,
        amenities: contentData.amenities || [],
        virtual_tour_type: (contentData.tourType || "") as '' | 'embedded' | 'image',
        virtual_tour_data: tourData,
        video_url: contentData.videoUrl?.trim() || "",
        floors: floorsPayload,
        agent_contact_type: (contentData.agentType || "current") as 'current' | 'other',
        agent_contact: contentData.agentType === "other" ? {
          name: contentData.agentName || "",
          email: contentData.agentEmail || "",
          phone1: sanitizePhoneNumber(contentData.agentPhone1 || ""),
          phone2: sanitizePhoneNumber(contentData.agentPhone2 || ""),
        } : undefined,
        nearby_places: {
          school: contentData.nearbySchool?.trim() || "",
          hospital: contentData.nearbyHospital?.trim() || "",
          university: contentData.nearbyUniversity?.trim() || "",
          metro_station: contentData.nearbyMetroStation?.trim() || "",
          grocery_center: contentData.nearbyGroceryCenter?.trim() || "",
          gym_wellness: contentData.nearbyGymWellness?.trim() || "",
          market: contentData.nearbyMarket?.trim() || "",
          river: contentData.nearbyRiver?.trim() || "",
        },
        thumbnail_image_url: thumbnailUrl,
        additional_image_urls: imageUrls,
        attachments: attachmentPayload,
      });

      if (!result.success) {
        await cleanupOrphanUploads();
        toast.error(result.error || "Failed to create property");
        return;
      }

      toast.success("Property uploaded successfully! Awaiting admin approval.");
      localStorage.removeItem("propertyDraft");
      await clearPropertyDraftMedia();
      setTimeout(() => router.push("/my-properties"), 1500);
    } catch (err: unknown) {
      await cleanupOrphanUploads();
      toast.error(err instanceof Error ? err.message : "An error occurred while listing property.");
    } finally {
      setIsListing(false);
      setListingStatusText("");
    }
  };

  const iframeSrc = extractIframeSrc(content?.virtualTourCode);
  const videoEmbedSrc = getYouTubeEmbedUrl(content?.videoUrl || "");
  const mapQuery = encodeURIComponent(content?.location || content?.locationCity || content?.address || "India");

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24 pt-14 font-sans sm:pt-16">

      {/* ─── TOP IMAGE SLIDER ─── */}
      <div className="group relative h-[42vh] w-full overflow-hidden bg-black sm:h-[50vh] lg:h-[65vh]">
        {heroImages.length > 0 ? (
          <>
            <AnimatePresence mode="wait">
              <motion.div
                key={currentSlide}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5 }}
                className="absolute inset-0"
              >
                <Image
                  src={heroImages[currentSlide]}
                  alt="Property View"
                  fill
                  unoptimized={isRemoteImageSrc(heroImages[currentSlide])}
                  className="object-cover object-center scale-[1.02] opacity-90"
                  priority
                />
              </motion.div>
            </AnimatePresence>

            {/* Gradient overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/10" />

            {/* Back to edit button on hero */}
            <div className="absolute left-4 top-4 z-20 sm:left-6 sm:top-6">
              <Link
                href="/post-property"
                title="Edit draft"
                aria-label="Edit draft"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white/95 px-3 py-2 text-xs font-medium text-[#111827] shadow-sm transition-colors hover:bg-white"
              >
                <Icons.Edit /> Edit Draft
              </Link>
            </div>

            {/* Image counter badge */}
            <div className="absolute bottom-4 right-4 z-20 rounded-full bg-black/50 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm sm:bottom-6 sm:right-6 sm:px-3 sm:py-1.5">
              {currentSlide + 1} / {heroImages.length}
            </div>

            {/* Slider Controls */}
            {heroImages.length > 1 && (
              <>
                <button
                  onClick={prevSlide}
                  className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white shadow-lg backdrop-blur-sm transition-all hover:bg-black/70 sm:left-4 sm:h-12 sm:w-12"
                >
                  <Icons.ChevronLeft />
                </button>
                <button
                  onClick={nextSlide}
                  className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white shadow-lg backdrop-blur-sm transition-all hover:bg-black/70 sm:right-4 sm:h-12 sm:w-12"
                >
                  <Icons.ChevronRight />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center text-white/70 gap-3">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" />
            </svg>
            <p className="text-sm font-medium">No gallery images found</p>
            <p className="text-xs text-white/50">Add gallery images in the property form to see them here</p>
          </div>
        )}
      </div>

      {/* ─── SLIDER DOTS ─── */}
      {heroImages.length > 1 && (
        <div className="flex w-full items-center justify-center gap-1.5 py-4 sm:gap-2 sm:py-6">
          {heroImages.map((_, idx) => (
            <button
              type="button"
              key={idx}
              onClick={() => setCurrentSlide(idx)}
              className="flex h-6 w-6 items-center justify-center"
              aria-label={`Go to image ${idx + 1}`}
            >
              <span
                className={`block cursor-pointer rounded-full transition-all duration-300 ${
                  currentSlide === idx
                    ? "h-2.5 w-2.5 bg-[#1A56DB] ring-4 ring-[#1A56DB]/20"
                    : "h-2 w-2 bg-[#D1D5DB] hover:bg-[#9CA3AF]"
                }`}
              />
            </button>
          ))}
        </div>
      )}

      {/* ─── MAIN CONTENT ─── */}
      <div className="relative z-0 mx-auto mt-4 flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">

        {!content ? (
          <div className="flex-1 w-full rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center">
            <h2 className="text-lg font-semibold text-[#0F172A]">No saved draft found</h2>
            <p className="text-sm text-[#64748B] mt-2">Save your property draft first, then open preview.</p>
            <Link
              href="/post-property"
              className="inline-flex items-center mt-4 rounded-full bg-[#1A56DB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1546b3] transition-colors"
            >
              Go to Property Form
            </Link>
          </div>
        ) : (
          <>
            <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
              {/* LEFT COLUMN (Content) */}
              <div className="flex w-full flex-1 flex-col gap-6">

              {/* TITLE CARD */}
              <Card>
                <div className="mb-6 grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8">
                  <div>
                    {/* Badges */}
                    <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                      <span>
                        {toTitle(content.property_type, "Property")}
                      </span>
                      <span className="text-[#D1D5DB]">•</span>
                      <span>
                        {toTitle(content.status_type, "Status")}
                      </span>
                      {content.propertyLabel && (
                        <>
                          <span className="text-[#D1D5DB]">•</span>
                          <span>
                          {toTitle(content.propertyLabel)}
                          </span>
                        </>
                      )}
                    </div>

                    <h1 className="text-3xl sm:text-4xl font-extrabold text-[#111827] tracking-tight leading-tight">
                      {prettyValue(content.title, "Untitled Property")}
                    </h1>

                    <div className="flex items-start gap-2.5 mt-4 text-[#6B7280]">
                      <span className="text-[#1A56DB] mt-0.5 shrink-0"><Icons.MapPin /></span>
                      <p className="text-sm sm:text-[15px] font-medium leading-relaxed">
                        {prettyValue(content.address, "Address not provided")}
                      </p>
                    </div>
                  </div>

                  <div className="w-full rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 md:w-auto md:min-w-[280px] md:rounded-none md:border-0 md:bg-transparent md:p-0 md:text-right">
                    <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B7280] mb-1">Listing Price</p>
                    <p className="text-3xl sm:text-4xl font-extrabold text-[#111827] leading-tight break-words">{displayPrice}</p>
                    {content.unitPrice && (
                      <p className="text-xs sm:text-sm text-[#6B7280] mt-1.5 font-medium">{toTitle(content.unitPrice)}</p>
                    )}
                  </div>
                </div>

                <div className="border-t border-[#E5E7EB] pt-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="grid flex-1 grid-cols-3 gap-2 sm:gap-0">
                      {[
                        { icon: <Icons.Bed />, label: "Bedrooms", value: safeCount(content.bedrooms) },
                        { icon: <Icons.Bath />, label: "Bathrooms", value: safeCount(content.bathrooms) },
                        { icon: <Icons.Sqft />, label: "Square Feet", value: safeCount(content.square_footage) },
                      ].map((item, idx) => (
                        <div key={item.label} className={`min-w-0 ${idx !== 0 ? "sm:border-l sm:border-[#E5E7EB]" : ""}`}>
                          <div className="flex h-full flex-col items-start gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:rounded-none sm:border-0 sm:bg-transparent sm:px-4 sm:py-2">
                            <div className="shrink-0 text-[#6B7280]">{item.icon}</div>
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9CA3AF]">{item.label}</p>
                              <p className="text-base font-bold leading-tight text-[#111827] sm:text-lg">{item.value}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>

              {/* DESCRIPTION */}
              <Card>
                <CardTitle>Description</CardTitle>
                <div className="text-[#4B5563] text-sm leading-relaxed space-y-4">
                  <p className="whitespace-pre-wrap">{prettyValue(content.description, "No description provided")}</p>
                </div>
              </Card>

              {/* OVERVIEW / FEATURES SNAPSHOT */}
              <Card>
                <CardTitle>Overview</CardTitle>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
                  {[
                    { icon: <Icons.Home />, label: "ID:", value: prettyValue(content.propertyId, "Not set") },
                    { icon: <Icons.Grid />, label: "Type:", value: toTitle(content.property_type) },
                    { icon: <Icons.Garage />, label: "Garages:", value: prettyValue(content.garages, "0") },
                    { icon: <Icons.Bed />, label: "Bedrooms:", value: `${prettyValue(content.bedrooms, "0")} Rooms` },
                    { icon: <Icons.Bath />, label: "Bathrooms:", value: `${prettyValue(content.bathrooms, "0")} Rooms` },
                    { icon: <Icons.Land />, label: "Land Size:", value: `${prettyValue(content.landArea, "0")} SqFt` },
                    { icon: <Icons.Wrench />, label: "Year Built:", value: prettyValue(content.yearBuilt) },
                    { icon: <Icons.Sqft />, label: "Size:", value: `${prettyValue(content.square_footage, "0")} SqFt` },
                  ].map((item, idx) => (
                    <div key={idx} className="h-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 sm:p-4 md:rounded-none md:border-0 md:bg-transparent md:p-0">
                      <div className="flex h-full flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3">
                        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#6B7280] md:bg-[#F8FAFC]">
                          {item.icon}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] text-[#6B7280]">{item.label}</p>
                          <p className="break-words text-sm font-bold text-[#111827]">{item.value}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* VIDEO */}
              {!!content.videoUrl && (
                <Card>
                  <CardTitle>Video</CardTitle>
                  {videoEmbedSrc ? (
                    <div className="relative w-full aspect-video rounded-xl overflow-hidden group cursor-pointer">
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
                      href={content.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative w-full aspect-video rounded-xl overflow-hidden group cursor-pointer bg-[#F8FAFC] border border-[#E5E7EB] flex items-center justify-center"
                    >
                      <div className="flex flex-col items-center gap-2 text-[#6B7280]">
                        <div className="w-16 h-16 bg-white/90 rounded-full flex items-center justify-center text-[#1A56DB] shadow-[0_0_20px_rgba(0,0,0,0.1)]">
                          <Icons.Play />
                        </div>
                        <span className="text-sm font-semibold">Open Video Link</span>
                      </div>
                    </a>
                  )}
                </Card>
              )}

              {/* PROPERTY DETAILS LIST */}
              <Card>
                <CardTitle>Property Details</CardTitle>
                <div className="grid grid-cols-2 gap-3 border-t border-[#E5E7EB] pt-5 md:grid-cols-4">
                  {[
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>, label: "ID", value: prettyValue(content.propertyId, "N/A"), color: "#EFF6FF", iconColor: "#1A56DB" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7v10m21-10v10M3 14h18M5 14v4M19 14v4M2 7h20M5 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2" /></svg>, label: "Beds", value: `${prettyValue(content.bedrooms, "0")} Rooms`, color: "#FFF7ED", iconColor: "#EA580C" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>, label: "Price", value: detailPriceText, color: "#ECFDF5", iconColor: "#16A34A" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>, label: "Year Built", value: prettyValue(content.yearBuilt), color: "#FFF1F2", iconColor: "#BE123C" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16v16H4zM4 10h16M10 4v16" /></svg>, label: "Size", value: `${prettyValue(content.square_footage, "0")} sq.ft`, color: "#F5F3FF", iconColor: "#7C3AED" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.5 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /></svg>, label: "Land Area", value: `${prettyValue(content.landArea, "0")} sq.ft`, color: "#F0FDF4", iconColor: "#16A34A" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18" /><path d="M15 3v18" /><path d="M3 9h18" /><path d="M3 15h18" /></svg>, label: "Type", value: toTitle(content.property_type), color: "#EFF6FF", iconColor: "#2563EB" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>, label: "Rooms", value: prettyValue(content.rooms, "0"), color: "#FFF7ED", iconColor: "#D97706" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>, label: "Status", value: toTitle(content.status_type), color: "#ECFDF5", iconColor: "#15803D" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6v3.5M15 6v3.5M3 10.5h18M3 14h18M2 18h20M6 14v4M18 14v4M5 22h14" /></svg>, label: "Baths", value: `${prettyValue(content.bathrooms, "0")} Rooms`, color: "#F0F9FF", iconColor: "#0284C7" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M4 8v-2a2 2 0 012-2h12a2 2 0 012 2v2" /></svg>, label: "Garage", value: prettyValue(content.garages, "0"), color: "#FFF1F2", iconColor: "#E11D48" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M4 8v-2a2 2 0 012-2h12a2 2 0 012 2v2" /><path d="M12 16v4" /></svg>, label: "Garage Size", value: `${prettyValue(content.garagesSize, "0")} sq.ft`, color: "#FEF2F2", iconColor: "#DC2626" },
                    { icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7h18M3 12h18M3 17h18" /></svg>, label: "Price Unit", value: toTitle(content.unitPrice, "Total"), color: "#EFF6FF", iconColor: "#1D4ED8" },
                  ].map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F9FAFB] border border-[#F3F4F6] hover:border-[#E5E7EB] hover:bg-white transition-all">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: item.color, color: item.iconColor }}>
                        {item.icon}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-[#9CA3AF] font-medium uppercase tracking-wide leading-none">{item.label}</p>
                        <p className="text-sm font-bold text-[#111827] mt-0.5 leading-snug break-words">{item.value}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* AMENITIES */}
              {(content.amenities || []).length > 0 && (
                <Card>
                  <CardTitle>Amenities And Features</CardTitle>
                  <div className="flex flex-wrap gap-2.5 md:grid md:grid-cols-3 md:gap-x-4 md:gap-y-3">
                    {(content.amenities || []).map((amenity, idx) => (
                      <div key={idx} className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#4B5563] transition-colors hover:text-[#111827] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0">
                        <div className="w-1.5 h-1.5 bg-[#CBD5E1] rounded-full shrink-0" />
                        {amenity}
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* FILE ATTACHMENTS */}
              {attachmentSources.length > 0 && (
                <Card>
                  <CardTitle>File Attachments</CardTitle>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {attachmentSources.map((attachment, idx) => (
                      <a
                        key={`${attachment.fileName}-${idx}`}
                        href={attachment.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex flex-col items-start gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 transition-colors hover:bg-[#F8FAFC] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="break-all text-sm font-semibold text-[#111827] sm:truncate">{attachment.fileName}</p>
                          <p className="text-xs text-[#6B7280] mt-0.5">{readableAttachmentType(attachment.mimeType, attachment.fileName)}</p>
                        </div>
                        <span className="text-xs font-semibold text-[#1A56DB] group-hover:text-[#1546b3]">Open</span>
                      </a>
                    ))}
                  </div>
                  <p className="text-xs text-[#6B7280] mt-3">Click any file to open it in a new browser tab.</p>
                </Card>
              )}

              {/* MAP LOCATION */}
              <Card>
                <CardTitle>Map Location</CardTitle>
                <div className="relative mb-4 h-[280px] w-full overflow-hidden rounded-xl bg-gray-100 sm:h-[300px]">
                  <iframe
                    src={`https://maps.google.com/maps?q=${mapQuery}&t=&z=12&ie=UTF8&iwloc=&output=embed`}
                    width="100%" height="100%" style={{ border: 0 }} loading="lazy"
                    className="absolute inset-0"
                  ></iframe>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm md:flex md:flex-wrap md:items-center md:justify-between md:gap-4">
                  <div className="col-span-2 flex min-w-0 flex-col gap-1 rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-4 py-3 md:w-[45%] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0 lg:w-[auto]">
                    <span className="text-[#6B7280]">Address</span>
                    <span className="break-words font-semibold text-[#111827]">{prettyValue(content.address)}</span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-4 py-3 md:w-[45%] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0 lg:w-[auto]">
                    <span className="text-[#6B7280]">Postal code</span>
                    <span className="break-words font-semibold text-[#111827]">{prettyValue(content.zipCode)}</span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-4 py-3 md:w-[45%] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0 lg:w-[auto]">
                    <span className="text-[#6B7280]">State/county</span>
                    <span className="break-words font-semibold text-[#111827]">{prettyValue(content.state)}</span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-4 py-3 md:w-[45%] md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0 lg:w-[auto]">
                    <span className="text-[#6B7280]">Country</span>
                    <span className="break-words font-semibold text-[#111827]">{prettyValue(content.country)}</span>
                  </div>
                </div>
              </Card>

              {/* WHAT'S NEARBY */}
              <Card>
                <CardTitle>What&apos;s Nearby?</CardTitle>
                <p className="text-xs text-[#6B7280] mb-5">
                  Explore nearby amenities to understand location convenience around the property.
                </p>

                {nearbyPlaces.hasAny ? (
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-y-3 md:gap-x-6">
                    {nearbyPlaces.entries.map((item) => (
                      <div key={item.name} className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-sm md:flex md:items-center md:justify-between md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-1 md:border-b md:border-dashed md:border-[#E5E7EB]">
                        <span className="block text-[#6B7280]">{item.name}:</span>
                        <span className="mt-1 block font-bold text-[#111827] md:mt-0">{item.dist || "-"}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-sm text-[#64748B]">
                    No nearby information added yet.
                  </div>
                )}
              </Card>

              {/* FLOOR PLANS */}
              {content.floorPlanEnabled !== false && floors.length > 0 && (
                <Card className="order-[11] lg:order-none">
                  <CardTitle>Floor Plans</CardTitle>
                  <div className="flex flex-col gap-3">
                    {floors.map((floor, idx) => {
                      const isOpen = openFloorPlan === idx;
                      const floorStats = [
                        { label: "Price", value: prettyValue(floor.floorPrice) },
                        ...(floor.floorPricePostfix?.trim()
                          ? [{ label: "Price Unit", value: prettyValue(floor.floorPricePostfix) }]
                          : []),
                        { label: "Size", value: prettyValue(floor.floorSize) },
                        ...(floor.floorSizePostfix?.trim()
                          ? [{ label: "Size Unit", value: prettyValue(floor.floorSizePostfix) }]
                          : []),
                      ];

                      return (
                        <div key={idx} className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] lg:rounded-2xl">
                          <button
                            type="button"
                            onClick={() => setOpenFloorPlan(isOpen ? null : idx)}
                            className="flex w-full flex-col gap-3 px-4 py-4 text-left focus:outline-none lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-6 lg:px-6 lg:py-5"
                          >
                            <div className="flex items-center gap-3">
                              <motion.span
                                animate={{ rotate: isOpen ? 180 : 0 }}
                                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#6B7280] lg:h-10 lg:w-10"
                              >
                                <Icons.ChevronDown />
                              </motion.span>
                              <div className="min-w-0">
                                <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9CA3AF]">Floor Plan</span>
                                <span className="mt-1 block truncate text-sm font-bold text-[#111827] lg:text-base">
                                  {prettyValue(floor.floorName, `Floor ${idx + 1}`)}
                                </span>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#6B7280] lg:flex lg:items-center lg:justify-end lg:gap-3">
                              <span className="flex items-center justify-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 lg:px-3.5 lg:py-1.5">
                                <Icons.Bed /> {safeCount(floor.floorBedrooms)} Bedroom
                              </span>
                              <span className="flex items-center justify-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 lg:px-3.5 lg:py-1.5">
                                <Icons.Bath /> {safeCount(floor.floorBathrooms)} Bathroom
                              </span>
                            </div>
                          </button>
                          <AnimatePresence>
                            {isOpen && (
                              <motion.div
                                initial={{ height: 0 }}
                                animate={{ height: "auto" }}
                                exit={{ height: 0 }}
                                className="overflow-hidden bg-white"
                              >
                                <div className="grid grid-cols-1 items-start gap-5 border-t border-[#E5E7EB] p-4 sm:gap-6 sm:p-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(300px,0.92fr)] lg:gap-8">
                                  <div>
                                    {floorSources[idx] ? (
                                      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] lg:max-w-none lg:rounded-2xl">
                                        <div className="aspect-[16/9]">
                                          <Image src={floorSources[idx]} alt={`Floor ${idx + 1}`} width={600} height={400} unoptimized={isRemoteImageSrc(floorSources[idx])} className="h-full w-full object-cover" />
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="flex aspect-[16/9] w-full max-w-lg items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] text-xs text-[#94A3B8] lg:max-w-none lg:rounded-2xl">
                                        No floor image
                                      </div>
                                    )}
                                  </div>

                                  <div className="space-y-3 lg:space-y-4">
                                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-0 lg:divide-y lg:divide-[#E5E7EB]">
                                      {floorStats.map((stat) => (
                                        <div
                                          key={stat.label}
                                          className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 lg:flex lg:items-center lg:justify-between lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0 lg:py-4"
                                        >
                                          <p className="text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF]">{stat.label}</p>
                                          <p className="mt-1 break-words text-sm font-bold leading-snug text-[#111827] sm:text-base lg:mt-0 lg:text-right lg:text-base">
                                            {stat.value}
                                          </p>
                                        </div>
                                      ))}
                                    </div>
                                    {floor.floorDescription?.trim() && (
                                      <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 lg:rounded-2xl lg:bg-white lg:px-5 lg:py-4">
                                        <p className="text-[#6B7280] text-xs mb-1">Description</p>
                                        <p className="text-[#475569] text-sm leading-relaxed whitespace-pre-wrap">{floor.floorDescription}</p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {renderAgentContactCard("order-[12] lg:hidden")}

              {/* EXPLORE PROPERTY / VIRTUAL TOUR */}
              {((content.tourType === "embedded" && iframeSrc) || (content.tourType === "image" && tourSrc)) && (
                <Card className="order-[10] lg:order-none">
                  <CardTitle>Explore Property</CardTitle>
                  {content.tourType === "embedded" && iframeSrc ? (
                    <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden">
                      <iframe
                        src={iframeSrc}
                        title="Virtual tour"
                        className="absolute inset-0 w-full h-full"
                        loading="lazy"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden">
                      <Image src={tourSrc || ""} alt="360 view" fill unoptimized={isRemoteImageSrc(tourSrc)} className="object-cover" />
                    </div>
                  )}
                </Card>
              )}

              </div>

              {/* ─── RIGHT SIDEBAR ─── */}
              <div className="hidden w-full shrink-0 flex-col gap-6 lg:sticky lg:top-24 lg:flex lg:w-[320px] xl:w-[380px]">

              <Link
                href="/post-property"
                title="Edit draft"
                aria-label="Edit draft"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] shadow-sm transition-colors hover:bg-[#F9FAFB] sm:w-auto sm:self-start"
              >
                <Icons.Edit /> Edit Draft
              </Link>

              {renderAgentContactCard()}

              {/* Why Choose Us */}
              <Card className="hidden lg:block">
                <CardTitle>Why Choose Us?</CardTitle>
                <div className="flex flex-col gap-4">
                  {[
                    { i: <Icons.Shield />, t: "Secure Booking" },
                    { i: <Icons.Check />, t: "Best Price Guarantee" },
                    { i: <Icons.Play />, t: "Easy Booking Process" },
                    { i: <Icons.Phone />, t: "Available Support 24/7" },
                  ].map((item, idx) => (
                    <div key={idx} className="flex items-center gap-3">
                      <div className="text-[#6B7280]">{item.i}</div>
                      <span className="font-medium text-sm text-[#4B5563]">{item.t}</span>
                    </div>
                  ))}
                </div>
              </Card>

              </div>
            </div>

            <div className="w-full pt-2">
              <div className="mx-auto max-w-full rounded-2xl border border-[#E5E7EB] bg-white p-3 sm:max-w-[460px] sm:p-4">
                <button
                  type="button"
                  onClick={() => void handleListNow()}
                  disabled={isListing}
                  className="w-full bg-[#1A56DB] hover:bg-[#1546b3] text-white text-[13px] font-bold py-3.5 rounded-full transition-shadow shadow disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isListing ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      {listingStatusText || "Listing..."}
                    </>
                  ) : (
                    <>
                      <Icons.Check /> List Now
                    </>
                  )}
                </button>
                <p className="text-center text-[11px] text-[#6B7280] font-medium mt-2">
                  This will upload media and submit your listing from preview.
                </p>
                {isListing && (
                  <p className="text-center text-[11px] text-[#B45309] font-semibold mt-1.5">
                    Please do not refresh or go back until listing is successful.
                  </p>
                )}
              </div>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
