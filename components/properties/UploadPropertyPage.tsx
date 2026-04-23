"use client";

import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { toast } from 'react-hot-toast';
import {
  createPropertyAdmin as createProperty,
  updatePropertyAdmin as updateProperty,
  getPropertyById,
} from "@/app/actions/properties";
import { extractCanonicalLocationFields } from "@/lib/location-utils";
import CropModal from "./CropModal";
import {
  uploadMultipleImages,
  uploadFileToStorage,
  getLastStorageUploadError,
  deletePublicUrlsFromStorage,
  validatePropertyImage,
  validateFloorImage,
  validateTourImage,
  validatePropertyAttachment,
  validateImageAspectRatio,
  isValidVideoUrl,
  IMAGE_MAX_SIZE_MB,
  ATTACHMENT_MAX_SIZE_MB,
  MAX_PROPERTY_ATTACHMENTS,
  REQUIRED_MEDIA_WIDTH,
  REQUIRED_MEDIA_HEIGHT,
} from "@/lib/utils";
import { savePropertyDraftMedia, loadPropertyDraftMedia, clearPropertyDraftMedia } from "@/lib/draft-media";
import type { Property, PropertyType, PropertyStatus } from "@/lib/types";

/* ─── CONSTANTS ─── */
const PROPERTY_TYPES: { value: PropertyType; label: string }[] = [
  { value: "apartment", label: "Apartment" },
  { value: "villa", label: "Villa" },
  { value: "house", label: "House" },
  { value: "condo", label: "Condo" },
  { value: "retail", label: "Retail" },
  { value: "commercial", label: "Commercial" },
];
const STATUS_TYPES: { value: PropertyStatus; label: string }[] = [
  { value: "for_sale", label: "For Sale" },
  { value: "for_rent", label: "For Rent" },
];

const BEFORE_PRICE_OPTIONS = [
  { value: "", label: "None" },
  { value: "starting_from", label: "Starting From" },
  { value: "ask_for_price", label: "Ask For Price" },
  { value: "price_on_call", label: "Price On Call" },
];
const AFTER_PRICE_OPTIONS = [
  { value: "", label: "None" },
  { value: "per_month", label: "Per Month" },
  { value: "per_year", label: "Per Year" },
  { value: "per_sqft", label: "Per Sq.Ft" },
  { value: "per_night", label: "Per Night" },
];

const MAX_GALLERY_IMAGES = 4;
const MAX_TITLE_CHARS = 120;
const MAX_DESC_CHARS = 1500;
const MAX_FLOOR_DESC_CHARS = 300;
const LOCATION_MIN_CHARS = 3;
const THUMBNAIL_RATIO = 4 / 3;
const THUMBNAIL_RATIO_LABEL = "4:3";
const THUMBNAIL_RECOMMENDED_SIZE = "1200x900";
const FLOOR_IMAGE_RECOMMENDED_SIZE = "1280x720";
const PREVIEW_REDIRECT_DELAY_MS = 200;
const REFRESH_CLEAR_FLAG_KEY = "postPropertyPendingRefreshClear";
const EDIT_PROPERTY_CACHE_PREFIX = "editPropertyCache:";
const EDIT_PROPERTY_CACHE_TTL_MS = 5 * 60 * 1000;
const EDIT_PROPERTY_QUERY_TIMEOUT_MS = 6000;
const NEARBY_DISTANCE_PATTERN = /^(\d+(\.\d+)?)\s?(km|m)$/i;

const getStorageUploadErrorMessage = (label: string) => {
  const raw = getLastStorageUploadError() || "";
  if (/row-level security|rls/i.test(raw)) {
    return `${label} upload is blocked by Supabase Storage RLS policy. Please apply the latest storage SQL migration.`;
  }
  return `Failed to upload ${label.toLowerCase()}.`;
};

const revokeObjectUrlIfNeeded = (url: string) => {
  if (url.startsWith("blob:")) {
    URL.revokeObjectURL(url);
  }
};

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

type LocationSuggestion = {
  label: string;
  latitude?: number;
  longitude?: number;
  city?: string;
  locality?: string;
  state?: string;
  country?: string;
};

type ParsedLocationInput = {
  searchQuery: string;
  mapQuery: string;
  isGoogleMapsUrl: boolean;
  didExtract: boolean;
};

const parseCoordinates = (value: string): { latitude: number; longitude: number } | null => {
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;

  const latitude = Number(match[1]);
  const longitude = Number(match[2]);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;

  return { latitude, longitude };
};

const formatAccuracy = (accuracyMeters: number) => {
  if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0) return "unknown";
  if (accuracyMeters < 1000) return `${Math.round(accuracyMeters)} m`;
  return `${(accuracyMeters / 1000).toFixed(1)} km`;
};

const getBestCurrentPosition = async (): Promise<GeolocationPosition> => {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error("Geolocation unavailable");
  }

  return new Promise((resolve, reject) => {
    let bestPosition: GeolocationPosition | null = null;
    let finished = false;
    let watchId: number | null = null;
    const timeoutRef: { current: ReturnType<typeof setTimeout> | null } = {
      current: null,
    };

    const finalize = (position?: GeolocationPosition, error?: GeolocationPositionError | Error) => {
      if (finished) return;
      finished = true;

      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      if (position) {
        resolve(position);
      } else {
        reject(error || new Error("Unable to detect location"));
      }
    };

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (!bestPosition || position.coords.accuracy < bestPosition.coords.accuracy) {
          bestPosition = position;
        }

        // Resolve early when GPS is accurate enough.
        if (position.coords.accuracy <= 80) {
          finalize(position);
        }
      },
      (error) => {
        if (bestPosition) {
          finalize(bestPosition);
          return;
        }

        finalize(undefined, error);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );

    timeoutRef.current = setTimeout(() => {
      if (bestPosition) {
        finalize(bestPosition);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => finalize(position),
        (error) => finalize(undefined, error),
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        }
      );
    }, 9000);
  });
};

function parseLocationInput(rawValue: string): ParsedLocationInput {
  const value = rawValue.trim();
  if (!value) {
    return { searchQuery: "", mapQuery: "", isGoogleMapsUrl: false, didExtract: false };
  }

  try {
    const parsedUrl = new URL(value);
    const host = parsedUrl.hostname.toLowerCase();
    const isGoogleDomain = /^(?:[a-z0-9-]+\.)*google\.[a-z.]{2,}$/i.test(host);
    const isGoogleMapsUrl =
      isGoogleDomain ||
      host === "maps.app.goo.gl" ||
      host === "goo.gl";

    if (!isGoogleMapsUrl) {
      return { searchQuery: value, mapQuery: value, isGoogleMapsUrl: false, didExtract: false };
    }

    const decodeToken = (token: string) => decodeURIComponent(token).replace(/\+/g, " ").trim();
    const queryParamCandidate =
      parsedUrl.searchParams.get("q") ||
      parsedUrl.searchParams.get("query") ||
      parsedUrl.searchParams.get("destination") ||
      parsedUrl.searchParams.get("daddr") ||
      "";

    if (queryParamCandidate.trim()) {
      const cleaned = decodeToken(queryParamCandidate);
      return { searchQuery: cleaned, mapQuery: cleaned, isGoogleMapsUrl: true, didExtract: true };
    }

    const ll = parsedUrl.searchParams.get("ll") || parsedUrl.searchParams.get("sll") || "";
    if (ll.trim()) {
      const cleaned = ll.trim();
      return { searchQuery: cleaned, mapQuery: cleaned, isGoogleMapsUrl: true, didExtract: true };
    }

    const atMatch = parsedUrl.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) {
      const coords = `${atMatch[1]},${atMatch[2]}`;
      return { searchQuery: coords, mapQuery: coords, isGoogleMapsUrl: true, didExtract: true };
    }

    const d3d4Match = parsedUrl.href.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (d3d4Match) {
      const coords = `${d3d4Match[1]},${d3d4Match[2]}`;
      return { searchQuery: coords, mapQuery: coords, isGoogleMapsUrl: true, didExtract: true };
    }

    const placeMatch = parsedUrl.pathname.match(/\/place\/([^/?]+)/);
    if (placeMatch?.[1]) {
      const place = decodeToken(placeMatch[1]);
      if (place) {
        return { searchQuery: place, mapQuery: place, isGoogleMapsUrl: true, didExtract: true };
      }
    }

    return { searchQuery: value, mapQuery: value, isGoogleMapsUrl: true, didExtract: false };
  } catch {
    return { searchQuery: value, mapQuery: value, isGoogleMapsUrl: false, didExtract: false };
  }
}

interface FloorPlanData {
  floorName: string;
  floorPrice: string;
  floorPricePostfix: string;
  floorSize: string;
  floorSizePostfix: string;
  floorBedrooms: string;
  floorBathrooms: string;
  floorDescription: string;
  floorImage: File | null;
  floorImagePreview: string;
}

type DraftAttachmentMeta = {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
};

type ExistingAttachment = {
  file_url: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
};

type EditPropertyCacheEntry = {
  cachedAt: number;
  userId: string;
  property: Property;
};

type FloorFieldErrorKey =
  | "floorName"
  | "floorPrice"
  | "floorSize"
  | "floorBedrooms"
  | "floorBathrooms"
  | "floorDescription"
  | "floorImage";

type LiveValidationErrors = {
  title?: string;
  description?: string;
  address?: string;
  zipCode?: string;
  location?: string;
  locationCity?: string;
  nearbySchool?: string;
  nearbyHospital?: string;
  nearbyUniversity?: string;
  nearbyMetroStation?: string;
  nearbyGroceryCenter?: string;
  nearbyGymWellness?: string;
  nearbyMarket?: string;
  nearbyRiver?: string;
  price?: string;
  square_footage?: string;
  thumbnail?: string;
  gallery?: string;
  attachments?: string;
  virtualTourCode?: string;
  tourImage?: string;
  videoUrl?: string;
  agentName?: string;
  agentEmail?: string;
  agentPhone1?: string;
  agentPhone2?: string;
  floors: Record<number, Partial<Record<FloorFieldErrorKey, string>>>;
};

const emptyFloor = (): FloorPlanData => ({
  floorName: "", floorPrice: "", floorPricePostfix: "", floorSize: "",
  floorSizePostfix: "", floorBedrooms: "", floorBathrooms: "",
  floorDescription: "", floorImage: null, floorImagePreview: "",
});

/* ─── UI COMPONENTS (same original style) ─── */

const SectionCard = ({ title, children }: { title: React.ReactNode; children: React.ReactNode }) => (
  <div className="rounded-2xl border border-[#F3F4F6] bg-white p-4 shadow-sm sm:p-6 lg:p-8">
    <h2 className="mb-5 text-[16px] font-bold tracking-tight text-[#111827] sm:mb-6 sm:text-[17px]">{title}</h2>
    {children}
  </div>
);

const Label = ({ children }: { children: React.ReactNode }) => (
  <label className="text-[11px] sm:text-[13px] font-bold text-[#111827] mb-2 block tracking-tight">
    {children}
  </label>
);

const Input = ({ placeholder, type = "text", value, name, onChange, disabled, maxLength }: {
  placeholder?: string; type?: string; value?: string | number; name?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void; disabled?: boolean; maxLength?: number;
}) => (
  <input
    type={type}
    name={name}
    placeholder={placeholder}
    value={value}
    onChange={onChange}
    disabled={disabled}
    maxLength={maxLength}
    className={`w-full border border-[#E5E7EB] rounded-full px-5 py-3 text-sm text-[#111827] outline-none focus:border-[#1A56DB] focus:ring-1 focus:ring-[#1A56DB] transition-all bg-white placeholder:text-[#9CA3AF] ${disabled ? 'bg-[#F3F4F6] text-[#6B7280] cursor-not-allowed' : ''}`}
  />
);

const Select = ({ placeholder, name, value, onChange, children }: {
  placeholder?: string; name?: string; value?: string;
  onChange?: (value: string) => void;
  children?: React.ReactNode;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const options = useMemo(() => {
    const extractedOptions: Array<{
      value: string;
      label: React.ReactNode;
      disabled?: boolean;
    }> = [];

    if (placeholder) {
      extractedOptions.push({ value: "", label: placeholder });
    }

    React.Children.forEach(children, (child) => {
      if (!React.isValidElement(child)) return;

      const props = child.props as {
        value?: string | number;
        children?: React.ReactNode;
        disabled?: boolean;
      };

      extractedOptions.push({
        value: String(props.value ?? ""),
        label: props.children,
        disabled: props.disabled,
      });
    });

    return extractedOptions;
  }, [children, placeholder]);

  const selectedOption =
    options.find((option) => option.value === (value ?? "")) || options[0];

  const updateMenuPosition = useCallback(() => {
    if (!buttonRef.current || typeof window === "undefined") return;

    const rect = buttonRef.current.getBoundingClientRect();
    const viewportPadding = 16;
    const width = Math.min(
      Math.max(rect.width, 180),
      window.innerWidth - viewportPadding * 2
    );
    const left = Math.min(
      Math.max(rect.left, viewportPadding),
      window.innerWidth - width - viewportPadding
    );
    const estimatedMenuHeight = options.length * 45 + 8;
    const hasRoomBelow =
      rect.bottom + 8 + estimatedMenuHeight <=
      window.innerHeight - viewportPadding;
    const top = hasRoomBelow
      ? rect.bottom + 8
      : Math.max(viewportPadding, rect.top - estimatedMenuHeight - 8);

    setMenuPosition({
      top,
      left,
      width,
    });
  }, [options.length]);

  useEffect(() => {
    if (!isOpen) return;

    updateMenuPosition();

    const handleViewportChange = () => updateMenuPosition();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, updateMenuPosition]);

  return (
    <>
      <div className="relative">
        <input type="hidden" name={name} value={value ?? ""} />
        <button
          ref={buttonRef}
          type="button"
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              return;
            }

            updateMenuPosition();
            setIsOpen(true);
          }}
          className="flex w-full items-center justify-between gap-3 rounded-full border border-[#E5E7EB] bg-white px-5 py-3 text-left text-sm text-[#4B5563] outline-none transition-all hover:border-[#D1D5DB] focus:border-[#1A56DB] focus:ring-1 focus:ring-[#1A56DB]"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
        >
          <span className="min-w-0 truncate">{selectedOption?.label}</span>
          <span className="pointer-events-none shrink-0 text-[#9CA3AF]">
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
            >
              <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
      </div>

      {isOpen &&
        menuPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setIsOpen(false)}
            />
            <div
              className="fixed z-40 max-h-[280px] overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white py-1 shadow-[0_12px_40px_rgba(15,23,42,0.16)]"
              style={{
                top: menuPosition.top,
                left: menuPosition.left,
                width: menuPosition.width,
              }}
              role="listbox"
            >
              {options.map((option, index) => {
                const isActive = option.value === (value ?? "");

                return (
                  <button
                    key={`${name || "select"}-${option.value}-${index}`}
                    type="button"
                    disabled={option.disabled}
                    onClick={() => {
                      if (option.disabled) return;
                      setIsOpen(false);
                      onChange?.(option.value);
                    }}
                    className={`flex w-full items-center px-4 py-3 text-left text-sm transition-colors ${
                      isActive
                        ? "bg-[#EFF6FF] font-semibold text-[#1A56DB]"
                        : "text-[#4B5563] hover:bg-[#F8FAFC]"
                    } ${option.disabled ? "cursor-not-allowed opacity-50" : ""}`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <span className="min-w-0 truncate">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}
    </>
  );
};

const Textarea = ({ placeholder, rows = 4, value, name, onChange, maxLength }: {
  placeholder?: string; rows?: number; value?: string; name?: string;
  onChange?: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  maxLength?: number;
}) => (
  <textarea
    rows={rows}
    name={name}
    placeholder={placeholder}
    value={value}
    onChange={onChange}
    maxLength={maxLength}
    className="w-full border border-[#E5E7EB] rounded-2xl px-5 py-4 text-sm text-[#111827] outline-none focus:border-[#1A56DB] focus:ring-1 focus:ring-[#1A56DB] transition-all bg-white resize-none placeholder:text-[#9CA3AF]"
  ></textarea>
);

const Checkbox = ({ label, checked, onChange }: {
  label: string; checked?: boolean;
  onChange?: (c: boolean) => void;
}) => (
  <label className="flex items-center gap-3 cursor-pointer group w-fit">
    <div className="relative w-[18px] h-[18px] shrink-0 flex items-center justify-center">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange?.(e.target.checked)}
        className="peer appearance-none w-full h-full border border-[#CBD5E1] rounded-[5px] checked:bg-[#1A56DB] checked:border-[#1A56DB] outline-none transition-all cursor-pointer"
      />
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round"
        className="absolute opacity-0 peer-checked:opacity-100 pointer-events-none">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </div>
    <span className="text-[13px] text-[#4B5563] group-hover:text-[#111827] transition-colors">{label}</span>
  </label>
);

const RadioButton = ({ label, name, checked, onChange }: {
  label: string; name: string; checked?: boolean;
  onChange?: () => void;
}) => (
  <label className="flex items-center gap-2.5 cursor-pointer group w-fit">
    <div className="relative w-4 h-4 shrink-0 flex items-center justify-center">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="peer w-full h-full appearance-none border border-[#CBD5E1] rounded-full checked:border-[4px] checked:border-[#1A56DB] outline-none transition-all cursor-pointer"
      />
    </div>
    <span className="text-[13px] font-medium text-[#111827] group-hover:text-black transition-colors">{label}</span>
  </label>
);

const CharacterCounter = ({ current, max }: { current: number; max: number }) => (
  <span className={`text-[11px] font-medium ${current > max ? 'text-red-500' : 'text-[#9CA3AF]'}`}>
    {current}/{max} characters
  </span>
);

const InlineError = ({ message }: { message?: string }) => (
  message ? <p className="text-red-500 text-[11px] mt-1.5">{message}</p> : null
);

const EditPageSkeleton = () => (
  <div className="bg-[#F8FAFC] pb-24 font-sans min-h-screen pt-16 sm:pt-20 animate-pulse">
    <div className="relative w-full h-[50vh] sm:h-[55vh] lg:h-[60vh] overflow-hidden bg-[#dbeafe]" />

    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-8 mt-8 flex flex-col gap-6 sm:gap-8">
      <div className="bg-white rounded-2xl shadow-sm border border-[#F3F4F6] p-6 sm:p-8">
        <div className="h-5 w-40 rounded bg-[#e2e8f0] mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-[220px] rounded-2xl bg-[#eef2f7]" />
          <div className="h-[220px] rounded-2xl bg-[#eef2f7]" />
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-[#F3F4F6] p-6 sm:p-8">
        <div className="h-5 w-36 rounded bg-[#e2e8f0] mb-6" />
        <div className="space-y-5">
          <div className="h-12 rounded-full bg-[#eef2f7]" />
          <div className="h-28 rounded-2xl bg-[#eef2f7]" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="h-12 rounded-full bg-[#eef2f7]" />
            <div className="h-12 rounded-full bg-[#eef2f7]" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-[#F3F4F6] p-6 sm:p-8">
        <div className="h-5 w-32 rounded bg-[#e2e8f0] mb-6" />
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
          <div className="h-12 rounded-full bg-[#eef2f7]" />
          <div className="h-12 rounded-full bg-[#eef2f7]" />
          <div className="h-12 rounded-full bg-[#eef2f7]" />
        </div>
      </div>
    </div>
  </div>
);

const withTimeout = async <T,>(promiseLike: PromiseLike<T>, timeoutMs: number): Promise<T> => {
  return Promise.race([
    Promise.resolve(promiseLike),
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error("Edit query timeout")), timeoutMs);
    }),
  ]);
};

/* ─── MAIN PAGE COMPONENT ─── */

export default function UploadPropertyPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editPropertyId = searchParams.get("edit")?.trim() || "";
  const isEditMode = editPropertyId.length > 0;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const tourImageRef = useRef<HTMLInputElement>(null);
  const floorImageRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatusText, setSubmitStatusText] = useState("");
  const [isPreparingPreview, setIsPreparingPreview] = useState(false);
  const [previewStatusText, setPreviewStatusText] = useState("");
  const [isLoadingEditData, setIsLoadingEditData] = useState(() => isEditMode);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [touchedMedia, setTouchedMedia] = useState<Record<string, boolean>>({});
  const [touchedFloorFields, setTouchedFloorFields] = useState<Record<string, boolean>>({});
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const pendingNavUrl = useRef<string | null>(null);
  const isLeavingConfirmed = useRef(false);
  const [thumbnailImage, setThumbnailImage] = useState<File | null>(null);
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState("");
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [cropModalFile, setCropModalFile] = useState<File | null>(null);
  const [cropMode, setCropMode] = useState<"thumbnail" | "gallery" | "tour" | "floor">("thumbnail");
  const [galleryCropIndex, setGalleryCropIndex] = useState<number | null>(null);
  const [floorCropIndex, setFloorCropIndex] = useState<number | null>(null);
  const [existingGalleryUrls, setExistingGalleryUrls] = useState<string[]>([]);
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const thumbnailPreviewRef = useRef("");
  const galleryPreviewRef = useRef<string[]>([]);
  const tourPreviewRef = useRef("");
  const floorPreviewRef = useRef<string[]>([]);

  // Location autocomplete
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationInputHint, setLocationInputHint] = useState("");
  const [locationLookupNote, setLocationLookupNote] = useState("");
  const locationDebounce = useRef<ReturnType<typeof setTimeout>>();
  const lastLocationToastAt = useRef(0);

  // Pin code fetching
  const [pinLoading, setPinLoading] = useState(false);
  const [pinLookupMessage, setPinLookupMessage] = useState("");
  const [pinLookupStatus, setPinLookupStatus] = useState<"" | "success" | "warning">("");
  const pinRequestRef = useRef(0);

  // Tour image
  const [tourImageFile, setTourImageFile] = useState<File | null>(null);
  const [tourImagePreview, setTourImagePreview] = useState("");
  const [existingAttachments, setExistingAttachments] = useState<ExistingAttachment[]>([]);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);

  // Floors
  const [floors, setFloors] = useState<FloorPlanData[]>([emptyFloor()]);

  // Form data
  const [form, setForm] = useState({
    title: "",
    description: "",
    address: "",
    zipCode: "",
    country: "",
    state: "",
    location: "",
    locationCity: "",
    locationLocality: "",
    price: "",
    unitPrice: "total",
    beforePriceLabel: "",
    afterPriceLabel: "",
    property_type: "apartment" as PropertyType,
    status_type: "for_sale" as PropertyStatus,
    propertyLabel: "",
    square_footage: "",
    landArea: "",
    propertyId: "",
    rooms: "",
    bedrooms: "",
    bathrooms: "",
    garages: "",
    garagesSize: "",
    yearBuilt: "",
    amenities: [] as string[],
    tourType: "" as "" | "embedded" | "image",
    virtualTourCode: "",
    videoUrl: "",
    floorPlanEnabled: true,
    agentType: "current" as "current" | "other",
    agentName: "",
    agentEmail: "",
    agentPhone1: "",
    agentPhone2: "",
    nearbySchool: "",
    nearbyHospital: "",
    nearbyUniversity: "",
    nearbyMetroStation: "",
    nearbyGroceryCenter: "",
    nearbyGymWellness: "",
    nearbyMarket: "",
    nearbyRiver: "",
  });

  const totalGalleryCount = existingGalleryUrls.length + selectedImages.length;
  const allGalleryPreviewUrls = [...existingGalleryUrls, ...previewUrls];
  const totalAttachmentCount = existingAttachments.length + attachmentFiles.length;

  const markFieldTouched = useCallback((name: string) => {
    setTouchedFields((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  }, []);

  const markMediaTouched = (name: string) => {
    setTouchedMedia((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  };

  const markFloorTouched = (index: number, field: FloorFieldErrorKey) => {
    const key = `${index}.${field}`;
    setTouchedFloorFields((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const set = useCallback((name: string, value: string) => {
    markFieldTouched(name);
    setForm((p) => ({ ...p, [name]: value }));
  }, [markFieldTouched]);

  const sanitizePhoneNumber = (value: string) => value.replace(/\D/g, "").slice(0, 10);

  const handleAmenity = (a: string, on: boolean) =>
    setForm((p) => ({
      ...p,
      amenities: on ? [...p.amenities, a] : p.amenities.filter((x) => x !== a),
    }));

  useEffect(() => {
    if (!isEditMode || !editPropertyId) return;

    let isMounted = true;

    const loadEditable = async () => {
      setIsLoadingEditData(true);
      try {
        const user = { id: "admin" };

        const applyEditableProperty = (property: Property) => {
          const loadedFloors = Array.isArray(property.floors) && property.floors.length > 0
            ? property.floors.map((floor) => ({
                floorName: String(floor.floorName || ""),
                floorPrice: String(floor.floorPrice || ""),
                floorPricePostfix: String(floor.floorPricePostfix || ""),
                floorSize: String(floor.floorSize || ""),
                floorSizePostfix: String(floor.floorSizePostfix || ""),
                floorBedrooms: String(floor.floorBedrooms || ""),
                floorBathrooms: String(floor.floorBathrooms || ""),
                floorDescription: String(floor.floorDescription || ""),
                floorImage: null,
                floorImagePreview: String(floor.floorImageUrl || ""),
              }))
            : [emptyFloor()];

          const loadedGalleryUrls = Array.isArray(property.images)
            ? [...property.images]
                .sort((a, b) => (a.order_index || 0) - (b.order_index || 0))
                .map((img) => img.image_url)
                .filter((url): url is string => Boolean(url))
            : [];

          const loadedAttachments: ExistingAttachment[] = Array.isArray(property.attachments)
            ? property.attachments.map((item) => ({
                file_url: item.file_url,
                file_name: item.file_name,
                mime_type: item.mime_type,
                file_size_bytes: item.file_size_bytes,
              }))
            : [];

          setForm((prev) => ({
            ...prev,
            title: property.title || "",
            description: property.description || "",
            address: property.address || "",
            zipCode: property.zip_code || "",
            country: property.country || "",
            state: property.state || "",
            location: property.location || "",
            locationCity: property.location_city || "",
            locationLocality: property.location_locality || "",
            price: String(property.price || ""),
            unitPrice: property.unit_price || "total",
            beforePriceLabel: property.before_price_label || "",
            afterPriceLabel: property.after_price_label || "",
            property_type: property.property_type || "apartment",
            status_type: property.status_type || "for_sale",
            propertyLabel: property.property_label || "",
            square_footage: String(property.square_footage || ""),
            landArea: String(property.land_area || ""),
            propertyId: property.property_custom_id || "",
            rooms: String(property.rooms || ""),
            bedrooms: String(property.bedrooms || ""),
            bathrooms: String(property.bathrooms || ""),
            garages: String(property.garages || ""),
            garagesSize: String(property.garages_size || ""),
            yearBuilt: property.year_built ? String(property.year_built) : "",
            amenities: Array.isArray(property.amenities) ? property.amenities : [],
            tourType: (property.virtual_tour_type as "" | "embedded" | "image") || "",
            virtualTourCode:
              property.virtual_tour_type === "embedded" ? String(property.virtual_tour_data || "") : "",
            videoUrl: property.video_url || "",
            floorPlanEnabled: Array.isArray(property.floors) && property.floors.length > 0,
            agentType: property.agent_contact_type === "other" ? "other" : "current",
            agentName: property.agent_contact?.name || "",
            agentEmail: property.agent_contact?.email || "",
            agentPhone1: sanitizePhoneNumber(property.agent_contact?.phone1 || ""),
            agentPhone2: sanitizePhoneNumber(property.agent_contact?.phone2 || ""),
            nearbySchool: property.nearby_places?.school || "",
            nearbyHospital: property.nearby_places?.hospital || "",
            nearbyUniversity: property.nearby_places?.university || "",
            nearbyMetroStation: property.nearby_places?.metro_station || "",
            nearbyGroceryCenter: property.nearby_places?.grocery_center || "",
            nearbyGymWellness: property.nearby_places?.gym_wellness || "",
            nearbyMarket: property.nearby_places?.market || "",
            nearbyRiver: property.nearby_places?.river || "",
          }));

          setFloors(loadedFloors);
          setThumbnailImage(null);
          setThumbnailPreviewUrl(property.thumbnail_image_url || "");
          setExistingGalleryUrls(loadedGalleryUrls);
          setSelectedImages([]);
          setPreviewUrls([]);
          setTourImageFile(null);
          setTourImagePreview(
            property.virtual_tour_type === "image" ? String(property.virtual_tour_data || "") : ""
          );
          setExistingAttachments(loadedAttachments);
          setAttachmentFiles([]);
          setSubmitAttempted(false);
          setTouchedFields({});
          setTouchedMedia({});
          setTouchedFloorFields({});
        };

        let usedCachedProperty = false;
        const cacheKey = `${EDIT_PROPERTY_CACHE_PREFIX}${editPropertyId}`;

        if (typeof window !== "undefined") {
          try {
            const rawCached = sessionStorage.getItem(cacheKey);
            if (rawCached) {
              const parsed = JSON.parse(rawCached) as EditPropertyCacheEntry;
              const isFresh = Date.now() - Number(parsed.cachedAt || 0) < EDIT_PROPERTY_CACHE_TTL_MS;
              if (isFresh && parsed.userId === user.id && parsed.property?.id === editPropertyId) {
                applyEditableProperty(parsed.property);
                usedCachedProperty = true;
                setIsLoadingEditData(false);
              }
            }
          } catch {
            // ignore malformed cache
          }
        }

        if (!usedCachedProperty) {
          setIsLoadingEditData(true);
        }

        let property: Property | null = null;
        let lastErrorMessage = "";

        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const data = await withTimeout(
              getPropertyById(editPropertyId),
              EDIT_PROPERTY_QUERY_TIMEOUT_MS
            );

            if (data) {
              property = data;
              break;
            }

            lastErrorMessage = "Property not found or inaccessible";
          } catch (queryError) {
            lastErrorMessage =
              queryError instanceof Error ? queryError.message : "Edit query failed";
          }

          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 300));
          }
        }

        if (!isMounted) return;

        if (!property) {
          toast.error(lastErrorMessage || "Could not load property for editing");
          router.push("/properties");
          return;
        }

        applyEditableProperty(property);
        if (typeof window !== "undefined") {
          const payload: EditPropertyCacheEntry = {
            cachedAt: Date.now(),
            userId: user.id,
            property,
          };
          sessionStorage.setItem(cacheKey, JSON.stringify(payload));
        }
      } catch {
        if (!isMounted) return;
        toast.error("Failed to load property for editing");
        router.push("/properties");
      } finally {
        if (isMounted) {
          setIsLoadingEditData(false);
        }
      }
    };

    void loadEditable();

    return () => {
      isMounted = false;
    };
  }, [editPropertyId, isEditMode, router]);

  useEffect(() => {
    if (!isEditMode) {
      setIsLoadingEditData(false);
    }
  }, [isEditMode]);

  const shouldValidateField = (name: string, forceAll = false) => forceAll || submitAttempted || !!touchedFields[name];
  const shouldValidateMedia = (name: string, forceAll = false) => forceAll || submitAttempted || !!touchedMedia[name];
  const shouldValidateFloor = (index: number, field: FloorFieldErrorKey, forceAll = false) => {
    const key = `${index}.${field}`;
    return forceAll || submitAttempted || !!touchedFloorFields[key];
  };

  const computeLiveValidationErrors = (forceAll = false): LiveValidationErrors => {
    const errors: LiveValidationErrors = { floors: {} };

    if (shouldValidateField("title", forceAll)) {
      if (!form.title || form.title.length < 5) errors.title = "Title must be at least 5 characters";
      else if (form.title.length > MAX_TITLE_CHARS) errors.title = `Title must not exceed ${MAX_TITLE_CHARS} characters`;
    }

    if (shouldValidateField("description", forceAll)) {
      if (!form.description || form.description.length < 20) errors.description = "Description must be at least 20 characters";
      else if (form.description.length > MAX_DESC_CHARS) errors.description = `Description must not exceed ${MAX_DESC_CHARS} characters`;
    }

    if (shouldValidateField("address", forceAll) && (!form.address || form.address.length < 5)) {
      errors.address = "Please enter a valid address";
    }

    const normalizedZip = form.zipCode.replace(/[^a-zA-Z0-9]/g, "").trim();
    if (shouldValidateField("zipCode", forceAll) && normalizedZip.length > 0 && normalizedZip.length < 3) {
      errors.zipCode = "Zip/pin code is too short";
    }

    if (shouldValidateField("location", forceAll) && !parseLocationInput(form.location).mapQuery.trim()) {
      errors.location = "Location is required";
    }

    if (shouldValidateField("locationCity", forceAll) && !form.locationCity.trim()) {
      errors.locationCity = "City is required";
    }

    const nearbyFields = [
      { field: "nearbySchool" as const, label: "School" },
      { field: "nearbyHospital" as const, label: "Hospital" },
      { field: "nearbyUniversity" as const, label: "University" },
      { field: "nearbyMetroStation" as const, label: "Metro station" },
      { field: "nearbyGroceryCenter" as const, label: "Grocery center" },
      { field: "nearbyGymWellness" as const, label: "Gym, wellness" },
      { field: "nearbyMarket" as const, label: "Market" },
      { field: "nearbyRiver" as const, label: "River" },
    ];

    nearbyFields.forEach(({ field, label }) => {
      if (!shouldValidateField(field, forceAll)) return;
      const value = form[field].trim();
      if (!value) return;
      if (!NEARBY_DISTANCE_PATTERN.test(value)) {
        errors[field] = `${label}: use format like 0.7 km or 450 m`;
      }
    });

    if (shouldValidateField("price", forceAll) && (!form.price || Number(form.price) <= 0)) {
      errors.price = "Please enter a valid price";
    }

    if (shouldValidateField("square_footage", forceAll) && (!form.square_footage || Number(form.square_footage) <= 0)) {
      errors.square_footage = "Please enter valid square footage";
    }

    if (shouldValidateMedia("thumbnail", forceAll) && !thumbnailImage && !thumbnailPreviewUrl) {
      errors.thumbnail = "A thumbnail image is required";
    }

    if (shouldValidateMedia("gallery", forceAll)) {
      if (totalGalleryCount === 0) errors.gallery = "Please upload at least one gallery image";
      else if (totalGalleryCount > MAX_GALLERY_IMAGES) errors.gallery = `You can upload up to ${MAX_GALLERY_IMAGES} gallery images`;
    }

    if (shouldValidateMedia("attachments", forceAll) && totalAttachmentCount > MAX_PROPERTY_ATTACHMENTS) {
      errors.attachments = `You can upload up to ${MAX_PROPERTY_ATTACHMENTS} attachments`;
    }

    if (shouldValidateField("videoUrl", forceAll) && form.videoUrl.trim() && !isValidVideoUrl(form.videoUrl.trim())) {
      errors.videoUrl = "Video URL must be a valid YouTube or Google Drive link";
    }

    if (form.tourType === "embedded" && shouldValidateField("virtualTourCode", forceAll) && !form.virtualTourCode.trim()) {
      errors.virtualTourCode = "Please paste your virtual tour embed code";
    }

    if (form.tourType === "image" && shouldValidateMedia("tourImage", forceAll) && !tourImageFile && !tourImagePreview) {
      errors.tourImage = "Please upload a virtual tour image";
    }

    if (form.floorPlanEnabled) {
      floors.forEach((floor, index) => {
        const floorErrors: Partial<Record<FloorFieldErrorKey, string>> = {};

        if (shouldValidateFloor(index, "floorName", forceAll) && !floor.floorName) {
          floorErrors.floorName = `Floor ${index + 1}: Name is required`;
        }

        if (shouldValidateFloor(index, "floorPrice", forceAll)) {
          if (!floor.floorPrice || Number(floor.floorPrice) <= 0) floorErrors.floorPrice = `Floor ${index + 1}: Price is required and must be greater than 0`;
          else if (isNaN(Number(floor.floorPrice))) floorErrors.floorPrice = `Floor ${index + 1}: Price must be a number`;
        }

        if (shouldValidateFloor(index, "floorSize", forceAll)) {
          if (!floor.floorSize || Number(floor.floorSize) <= 0) floorErrors.floorSize = `Floor ${index + 1}: Size is required and must be greater than 0`;
          else if (isNaN(Number(floor.floorSize))) floorErrors.floorSize = `Floor ${index + 1}: Size must be a number`;
        }

        if (shouldValidateFloor(index, "floorImage", forceAll) && !floor.floorImage && !floor.floorImagePreview) {
          floorErrors.floorImage = `Floor ${index + 1}: Floor image is required`;
        }

        if (shouldValidateFloor(index, "floorDescription", forceAll) && floor.floorDescription.length > MAX_FLOOR_DESC_CHARS) {
          floorErrors.floorDescription = `Floor ${index + 1}: Description must not exceed ${MAX_FLOOR_DESC_CHARS} characters`;
        }

        if (shouldValidateFloor(index, "floorBedrooms", forceAll)) {
          if (floor.floorBedrooms && isNaN(Number(floor.floorBedrooms))) floorErrors.floorBedrooms = `Floor ${index + 1}: Bedrooms must be a number`;
          else if (Number(floor.floorBedrooms || 0) < 0) floorErrors.floorBedrooms = `Floor ${index + 1}: Bedrooms cannot be negative`;
        }

        if (shouldValidateFloor(index, "floorBathrooms", forceAll)) {
          if (floor.floorBathrooms && isNaN(Number(floor.floorBathrooms))) floorErrors.floorBathrooms = `Floor ${index + 1}: Bathrooms must be a number`;
          else if (Number(floor.floorBathrooms || 0) < 0) floorErrors.floorBathrooms = `Floor ${index + 1}: Bathrooms cannot be negative`;
        }

        if (Object.keys(floorErrors).length > 0) {
          errors.floors[index] = floorErrors;
        }
      });
    }

    if (form.agentType === "other") {
      const phonePattern = /^\d{10}$/;
      const phone1 = sanitizePhoneNumber(form.agentPhone1);
      const phone2 = sanitizePhoneNumber(form.agentPhone2);

      if (shouldValidateField("agentName", forceAll) && (!form.agentName || form.agentName.length < 2)) {
        errors.agentName = "Agent name is required (min 2 chars)";
      }

      if (shouldValidateField("agentEmail", forceAll) && (!form.agentEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.agentEmail))) {
        errors.agentEmail = "Valid agent email is required";
      }

      if (shouldValidateField("agentPhone1", forceAll) && !phonePattern.test(phone1)) {
        errors.agentPhone1 = "Agent primary phone number must be exactly 10 digits";
      }

      if (shouldValidateField("agentPhone2", forceAll) && form.agentPhone2 && !phonePattern.test(phone2)) {
        errors.agentPhone2 = "Agent secondary phone number must be exactly 10 digits";
      }
    }

    return errors;
  };

  const liveValidationErrors = computeLiveValidationErrors(false);

  const getFirstValidationErrorMessage = (errors: LiveValidationErrors): string | null => {
    const orderedFields: Array<Exclude<keyof LiveValidationErrors, "floors">> = [
      "title",
      "description",
      "address",
      "zipCode",
      "location",
      "locationCity",
      "nearbySchool",
      "nearbyHospital",
      "nearbyUniversity",
      "nearbyMetroStation",
      "nearbyGroceryCenter",
      "nearbyGymWellness",
      "nearbyMarket",
      "nearbyRiver",
      "price",
      "square_footage",
      "thumbnail",
      "gallery",
      "attachments",
      "videoUrl",
      "virtualTourCode",
      "tourImage",
      "agentName",
      "agentEmail",
      "agentPhone1",
      "agentPhone2",
    ];

    for (const key of orderedFields) {
      if (errors[key]) return errors[key] || null;
    }

    const floorFieldOrder: FloorFieldErrorKey[] = [
      "floorName",
      "floorPrice",
      "floorSize",
      "floorImage",
      "floorDescription",
      "floorBedrooms",
      "floorBathrooms",
    ];

    const floorIndexes = Object.keys(errors.floors)
      .map((key) => Number(key))
      .filter((value) => Number.isInteger(value))
      .sort((a, b) => a - b);

    for (const floorIndex of floorIndexes) {
      const floorErrors = errors.floors[floorIndex];
      if (!floorErrors) continue;
      for (const field of floorFieldOrder) {
        const message = floorErrors[field];
        if (message) return message;
      }
    }

    return null;
  };

  useEffect(() => {
    thumbnailPreviewRef.current = thumbnailPreviewUrl;
  }, [thumbnailPreviewUrl]);

  useEffect(() => {
    galleryPreviewRef.current = previewUrls;
  }, [previewUrls]);

  useEffect(() => {
    tourPreviewRef.current = tourImagePreview;
  }, [tourImagePreview]);

  useEffect(() => {
    floorPreviewRef.current = floors
      .map((floor) => floor.floorImagePreview)
      .filter((url): url is string => Boolean(url));
  }, [floors]);

  useEffect(() => {
    return () => {
      if (thumbnailPreviewRef.current) {
        revokeObjectUrlIfNeeded(thumbnailPreviewRef.current);
      }

      galleryPreviewRef.current.forEach((url) => revokeObjectUrlIfNeeded(url));

      if (tourPreviewRef.current) {
        revokeObjectUrlIfNeeded(tourPreviewRef.current);
      }

      floorPreviewRef.current.forEach((url) => revokeObjectUrlIfNeeded(url));
    };
  }, []);

  // ── Pin Code Auto-fetch ──
  useEffect(() => {
    const zip = form.zipCode.replace(/[^a-zA-Z0-9]/g, "").trim();
    if (zip.length < 4) {
      set("country", "");
      set("state", "");
      setPinLookupMessage("");
      setPinLookupStatus("");
      return;
    }

    if (isEditMode && !touchedFields.zipCode && form.country && form.state) {
      setPinLookupMessage(`Detected: ${form.country}, ${form.state}`);
      setPinLookupStatus("success");
      return;
    }

    const requestId = ++pinRequestRef.current;

    const fetchPinData = async () => {
      setPinLoading(true);
      setPinLookupMessage("");
      setPinLookupStatus("");

      try {
        const res = await fetch(`/api/pincode?zip=${encodeURIComponent(zip)}`);

        if (requestId !== pinRequestRef.current) return;

        if (!res.ok) {
          setForm(p => ({ ...p, country: "", state: "" }));
          setPinLookupMessage("Could not auto-detect country/state for this pin. You can still continue.");
          setPinLookupStatus("warning");
          return;
        }

        const data = await res.json() as {
          country?: string;
          state?: string;
          city?: string;
          locality?: string;
        };

        if (requestId !== pinRequestRef.current) return;

        const nextCountry = data.country || "";
        const nextState = data.state || "";
        const nextCity = (data.city || "").trim();
        const nextLocality = (data.locality || "").trim();

        setForm((p) => ({
          ...p,
          country: nextCountry,
          state: nextState,
          locationCity:
            nextCity && (!p.locationCity.trim() || !touchedFields.locationCity)
              ? nextCity
              : p.locationCity,
          locationLocality:
            nextLocality && (!p.locationLocality.trim() || !touchedFields.locationLocality)
              ? nextLocality
              : p.locationLocality,
        }));

        if (!nextCountry || !nextState) {
          setPinLookupMessage("No country/state found for this pin code. You can still continue.");
          setPinLookupStatus("warning");
        } else {
          setPinLookupMessage(`Detected: ${nextCountry}, ${nextState}`);
          setPinLookupStatus("success");
        }
      } catch {
        if (requestId !== pinRequestRef.current) return;
        setForm(p => ({ ...p, country: "", state: "" }));
        setPinLookupMessage("Pin lookup failed due to network issues. You can still continue.");
        setPinLookupStatus("warning");
      } finally {
        if (requestId === pinRequestRef.current) {
          setPinLoading(false);
        }
      }
    };

    const t = setTimeout(fetchPinData, 500);
    return () => clearTimeout(t);
  }, [
    form.zipCode,
    form.country,
    form.state,
    isEditMode,
    touchedFields.zipCode,
    touchedFields.locationCity,
    touchedFields.locationLocality,
    set,
  ]);

  const showLocationToast = (message: string) => {
    const now = Date.now();
    if (now - lastLocationToastAt.current > 2500) {
      toast.error(message);
      lastLocationToastAt.current = now;
    }
  };

  const applyAutoLocationContext = useCallback((payload: {
    city?: string;
    locality?: string;
    country?: string;
    state?: string;
  }) => {
    const city = (payload.city || "").trim();
    const locality = (payload.locality || "").trim();
    const country = (payload.country || "").trim();
    const state = (payload.state || "").trim();

    if (!city && !locality && !country && !state) return;

    setForm((prev) => ({
      ...prev,
      country: country || prev.country,
      state: state || prev.state,
      locationCity:
        city && (!prev.locationCity.trim() || !touchedFields.locationCity)
          ? city
          : prev.locationCity,
      locationLocality:
        locality && (!prev.locationLocality.trim() || !touchedFields.locationLocality)
          ? locality
          : prev.locationLocality,
    }));
  }, [touchedFields.locationCity, touchedFields.locationLocality]);

  // ── Location Autocomplete (Nominatim) ──
  const handleLocationInput = useCallback((val: string) => {
    const parsedLocation = parseLocationInput(val);
    if (parsedLocation.isGoogleMapsUrl && parsedLocation.didExtract) {
      set("location", parsedLocation.mapQuery);
    } else {
      set("location", val);
    }
    setLocationLookupNote("");

    if (parsedLocation.isGoogleMapsUrl) {
      if (parsedLocation.didExtract) {
        setLocationInputHint("Google Maps link detected and converted to a searchable location.");
      } else {
        setLocationInputHint("Google Maps short link detected. Trying to resolve it...");
      }
    } else {
      setLocationInputHint("");
    }

    if (locationDebounce.current) clearTimeout(locationDebounce.current);

    locationDebounce.current = setTimeout(async () => {
      setLocationLoading(true);
      try {
        let searchValue = parsedLocation.searchQuery.trim();
        let resolvedCoordinates = parseCoordinates(searchValue);

        if (parsedLocation.isGoogleMapsUrl) {
          try {
            const resolveRes = await fetch(`/api/location-resolve?url=${encodeURIComponent(val)}`);
            if (resolveRes.ok) {
              const resolved = (await resolveRes.json()) as {
                query?: string;
                latitude?: number | null;
                longitude?: number | null;
              };
              const resolvedQuery = (resolved.query || "").trim();
              if (resolvedQuery) {
                searchValue = resolvedQuery;
                set("location", resolvedQuery);
                setLocationInputHint("Google Maps link resolved successfully.");
              }

              const lat = typeof resolved.latitude === "number" ? resolved.latitude : undefined;
              const lng = typeof resolved.longitude === "number" ? resolved.longitude : undefined;
              if (lat !== undefined && lng !== undefined) {
                resolvedCoordinates = { latitude: lat, longitude: lng };
              }
            }
          } catch {
            // fallback to typed value and regular suggestion lookup
          }
        }

        if (resolvedCoordinates) {
          try {
            const reverseRes = await fetch(
              `/api/reverse-geocode?lat=${encodeURIComponent(String(resolvedCoordinates.latitude))}&lng=${encodeURIComponent(String(resolvedCoordinates.longitude))}`
            );
            if (reverseRes.ok) {
              const reverseData = (await reverseRes.json()) as {
                displayName?: string;
                country?: string;
                state?: string;
                city?: string;
                locality?: string;
              };
              const preciseLocation = reverseData.displayName?.trim() || "";
              if (preciseLocation) {
                searchValue = preciseLocation;
                set("location", preciseLocation);
                setLocationInputHint("Exact location extracted from Google Maps coordinates.");
                applyAutoLocationContext({
                  country: reverseData.country,
                  state: reverseData.state,
                  city: reverseData.city,
                  locality: reverseData.locality,
                });
              }
            }
          } catch {
            // Keep best effort resolved query when reverse geocoding is unavailable.
          }
        }

        if (searchValue.length < LOCATION_MIN_CHARS) {
          setLocationSuggestions([]);
          setShowSuggestions(false);
          setLocationLookupNote("");
          return;
        }

        const countryParam = form.country ? `&country=${encodeURIComponent(form.country)}` : "";
        const stateParam = form.state ? `&state=${encodeURIComponent(form.state)}` : "";
        const res = await fetch(`/api/location-search?q=${encodeURIComponent(searchValue)}${countryParam}${stateParam}`);
        if (res.ok) {
          const data = await res.json() as {
            suggestions?: LocationSuggestion[];
            throttled?: boolean;
            message?: string;
          };
          if (data.throttled && data.message) {
            showLocationToast(data.message);
          }
          const suggestions = data.suggestions || [];
          setLocationSuggestions(suggestions);
          setShowSuggestions(suggestions.length > 0);
          if (suggestions.length === 0) {
            setLocationLookupNote("No suggestions found for this input. You can still continue with your typed location.");
          }
        } else {
          showLocationToast("Could not fetch location suggestions right now.");
          setLocationLookupNote("Suggestions are currently unavailable. You can still continue with your typed location.");
        }
      } catch {
        showLocationToast("Could not fetch location suggestions. Please check your connection.");
        setLocationLookupNote("Suggestions are currently unavailable. You can still continue with your typed location.");
      }
      finally { setLocationLoading(false); }
    }, 400);
  }, [applyAutoLocationContext, form.country, form.state, set]);

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Geolocation is not supported by this browser.");
      return;
    }

    setIsDetectingLocation(true);
    const applyCurrentLocation = async () => {
      try {
        const position = await getBestCurrentPosition();
        const latitude = Number(position.coords.latitude.toFixed(6));
        const longitude = Number(position.coords.longitude.toFixed(6));
        const accuracy = Number(position.coords.accuracy || 0);
        const coords = `${latitude},${longitude}`;

        if (accuracy > 6000) {
          toast.error(
            `Location accuracy is too low (about ${formatAccuracy(accuracy)}). Please turn on GPS/high-accuracy mode and try again.`
          );
          return;
        }

        let resolvedReadableAddress = false;

        try {
          const res = await fetch(
            `/api/reverse-geocode?lat=${encodeURIComponent(String(latitude))}&lng=${encodeURIComponent(String(longitude))}`
          );

          if (res.ok) {
            const data = (await res.json()) as {
              displayName?: string;
              country?: string;
              state?: string;
              city?: string;
              locality?: string;
            };

            const displayName = data.displayName?.trim() || "";
            if (displayName) {
              resolvedReadableAddress = true;
              set("location", displayName);
              applyAutoLocationContext({
                country: data.country,
                state: data.state,
                city: data.city,
                locality: data.locality,
              });

              const accuracyNote = formatAccuracy(accuracy);
              setLocationInputHint(`Current location detected (${accuracyNote}) and converted to a readable address.`);
              toast.success("Current location detected successfully.");
            }
          }
        } catch {
          // fall back to coordinates below
        }

        if (!resolvedReadableAddress) {
          set("location", coords);
          setLocationInputHint(
            `Using current coordinates (${formatAccuracy(accuracy)}). You can type an address or landmark to replace this.`
          );
          toast.success("Current coordinates added successfully.");
          showLocationToast("Could not resolve a readable address. Coordinates were used instead.");
        }

        if (accuracy > 1500) {
          showLocationToast(
            `Current position is approximate (${formatAccuracy(accuracy)}). If this looks wrong, enable GPS and retry.`
          );
        }

        setShowSuggestions(false);
        setLocationSuggestions([]);
      } catch (error) {
        const geolocationError = error as { code?: number } | undefined;
        const code = geolocationError?.code;

        if (code === 1) {
          toast.error("Location access denied. Please allow location permission and try again.");
        } else if (code === 2) {
          toast.error("Unable to determine your current location.");
        } else if (code === 3) {
          toast.error("Location request timed out. Please try again.");
        } else {
          toast.error("Failed to get current location.");
        }
      } finally {
        setIsDetectingLocation(false);
      }
    };

    void applyCurrentLocation();
  };

  const validateImageRatio = async (
    file: File,
    label: string,
    expectedRatio: number,
    ratioLabel: string,
    recommendedSize: string
  ) => {
    const tolerance = ratioLabel === THUMBNAIL_RATIO_LABEL ? 0.03 : 0.015;
    const ratioValidation = await validateImageAspectRatio(file, expectedRatio, tolerance, ratioLabel, recommendedSize);
    if (!ratioValidation.valid) {
      toast.error(`${label}: ${ratioValidation.error}`);
      return false;
    }
    return true;
  };

  const handleThumbnailSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    markMediaTouched("thumbnail");
    const file = e.target.files?.[0];
    if (!file) return;

    const fileValidation = validatePropertyImage(file);
    if (!fileValidation.valid) {
      toast.error(fileValidation.error || "Invalid thumbnail image");
      return;
    }

    // Show preview - user can click Crop button if needed
    if (thumbnailPreviewUrl) {
      revokeObjectUrlIfNeeded(thumbnailPreviewUrl);
    }
    setThumbnailImage(file);
    setThumbnailPreviewUrl(URL.createObjectURL(file));
    if (e.target) e.target.value = "";
  };

  const handleThumbnailCropComplete = async (croppedFile: File) => {
    try {
      markMediaTouched("thumbnail");
      // Close modal immediately
      setIsCropModalOpen(false);
      setCropModalFile(null);
      
      const ratioValid = await validateImageRatio(
        croppedFile,
        "Thumbnail image",
        THUMBNAIL_RATIO,
        THUMBNAIL_RATIO_LABEL,
        THUMBNAIL_RECOMMENDED_SIZE
      );
      
      if (!ratioValid) {
        toast.error("Cropped image does not meet aspect ratio requirements");
        return;
      }

      // Clear old preview URL to avoid memory leaks
      if (thumbnailPreviewUrl) {
        revokeObjectUrlIfNeeded(thumbnailPreviewUrl);
      }

      // Update with new cropped image
      const newPreviewUrl = URL.createObjectURL(croppedFile);
      setThumbnailImage(croppedFile);
      setThumbnailPreviewUrl(newPreviewUrl);
      toast.success("Thumbnail cropped successfully!");
    } catch {
      toast.error("Error applying crop. Please try again.");
      setIsCropModalOpen(false);
      setCropModalFile(null);
    }
  };

  const handleGalleryCropComplete = async (croppedFile: File) => {
    markMediaTouched("gallery");
    if (galleryCropIndex === null) {
      toast.error("Could not determine which gallery image to update.");
      setIsCropModalOpen(false);
      setCropModalFile(null);
      return;
    }

    const selectedIndex = galleryCropIndex - existingGalleryUrls.length;
    if (selectedIndex < 0) {
      toast.error("Only newly selected images can be cropped.");
      setIsCropModalOpen(false);
      setCropModalFile(null);
      setGalleryCropIndex(null);
      return;
    }

    try {
      setIsCropModalOpen(false);
      setCropModalFile(null);

      const fileValidation = validatePropertyImage(croppedFile);
      if (!fileValidation.valid) {
        toast.error(fileValidation.error || "Invalid cropped gallery image");
        return;
      }

      const ratioValid = await validateImageRatio(
        croppedFile,
        "Gallery image",
        16 / 9,
        "16:9",
        `${REQUIRED_MEDIA_WIDTH}x${REQUIRED_MEDIA_HEIGHT}`
      );
      if (!ratioValid) {
        return;
      }

      const previousUrl = previewUrls[selectedIndex];
      if (previousUrl) {
        revokeObjectUrlIfNeeded(previousUrl);
      }

      setSelectedImages((prev) => {
        const next = [...prev];
        next[selectedIndex] = croppedFile;
        return next;
      });

      const newPreviewUrl = URL.createObjectURL(croppedFile);
      setPreviewUrls((prev) => {
        const next = [...prev];
        next[selectedIndex] = newPreviewUrl;
        return next;
      });

      toast.success("Gallery image cropped successfully!");
    } catch {
      toast.error("Error applying gallery crop. Please try again.");
      setIsCropModalOpen(false);
      setCropModalFile(null);
    } finally {
      setGalleryCropIndex(null);
    }
  };

  const handleTourCropComplete = async (croppedFile: File) => {
    try {
      markMediaTouched("tourImage");
      setIsCropModalOpen(false);
      setCropModalFile(null);

      const fileValidation = validateTourImage(croppedFile);
      if (!fileValidation.valid) {
        toast.error(fileValidation.error || "Invalid cropped tour image");
        return;
      }

      if (tourImagePreview) {
        revokeObjectUrlIfNeeded(tourImagePreview);
      }

      setTourImageFile(croppedFile);
      setTourImagePreview(URL.createObjectURL(croppedFile));
      toast.success("Virtual tour image cropped successfully!");
    } catch {
      toast.error("Error applying tour image crop. Please try again.");
      setIsCropModalOpen(false);
      setCropModalFile(null);
    }
  };

  const clearThumbnail = () => {
    markMediaTouched("thumbnail");
    if (thumbnailPreviewUrl) {
      revokeObjectUrlIfNeeded(thumbnailPreviewUrl);
    }
    setThumbnailImage(null);
    setThumbnailPreviewUrl("");
  };

  // Gallery images
  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    markMediaTouched("gallery");
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    const remaining = MAX_GALLERY_IMAGES - totalGalleryCount;
    if (remaining <= 0) { toast.error(`Maximum ${MAX_GALLERY_IMAGES} gallery images allowed`); return; }

    if (files.length > remaining) {
      toast.error(`Only ${remaining} gallery image slot${remaining === 1 ? '' : 's'} left. Extra selected images were skipped.`);
    }

    const toAdd: File[] = [];
    for (const file of files.slice(0, remaining)) {
      const v = validatePropertyImage(file);
      if (!v.valid) {
        toast.error(`${file.name}: ${v.error || 'Invalid image file'}`);
        continue;
      }

      const ratioValid = await validateImageRatio(
        file,
        `Gallery image (${file.name})`,
        16 / 9,
        "16:9",
        `${REQUIRED_MEDIA_WIDTH}x${REQUIRED_MEDIA_HEIGHT}`
      );
      if (!ratioValid) continue;
      toAdd.push(file);
    }

    if (toAdd.length === 0) {
      toast.error('No gallery images were added. Please check format (JPEG/PNG/WebP), size (<5MB), and 16:9 ratio.');
      if (e.target) e.target.value = "";
      return;
    }

    const all = [...selectedImages, ...toAdd];
    previewUrls.forEach((url) => revokeObjectUrlIfNeeded(url));
    setSelectedImages(all);
    setPreviewUrls(all.map((f) => URL.createObjectURL(f)));
    toast.success(`${toAdd.length} gallery image${toAdd.length === 1 ? '' : 's'} added.`);
    if (e.target) e.target.value = "";
  };
  const removeImage = (i: number) => {
    markMediaTouched("gallery");
    if (i < existingGalleryUrls.length) {
      setExistingGalleryUrls((prev) => prev.filter((_, idx) => idx !== i));
      return;
    }

    const selectedIndex = i - existingGalleryUrls.length;
    const f = selectedImages.filter((_, idx) => idx !== selectedIndex);
    previewUrls.forEach((url) => revokeObjectUrlIfNeeded(url));
    setSelectedImages(f);
    setPreviewUrls(f.map((x) => URL.createObjectURL(x)));
  };

  const handleAttachmentSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    markMediaTouched("attachments");
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    const remaining = MAX_PROPERTY_ATTACHMENTS - totalAttachmentCount;

    if (remaining <= 0) {
      toast.error(`Maximum ${MAX_PROPERTY_ATTACHMENTS} attachments allowed`);
      e.target.value = "";
      return;
    }

    const toAdd: File[] = [];
    for (const file of files.slice(0, remaining)) {
      const validation = validatePropertyAttachment(file);
      if (!validation.valid) {
        toast.error(`${file.name}: ${validation.error || 'Invalid attachment'}`);
        continue;
      }
      toAdd.push(file);
    }

    if (toAdd.length > 0) {
      setAttachmentFiles((prev) => [...prev, ...toAdd]);
      toast.success(`${toAdd.length} attachment${toAdd.length === 1 ? '' : 's'} added.`);
    }

    if (e.target) e.target.value = "";
  };

  const removeAttachment = (index: number) => {
    markMediaTouched("attachments");
    setAttachmentFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const removeExistingAttachment = (index: number) => {
    markMediaTouched("attachments");
    setExistingAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  // Floor handlers
  const updateFloor = (index: number, field: keyof FloorPlanData, value: string | File | null) => {
    if (field === "floorName" || field === "floorPrice" || field === "floorSize" || field === "floorImage" || field === "floorDescription" || field === "floorBedrooms" || field === "floorBathrooms") {
      markFloorTouched(index, field);
    }
    setFloors(prev => prev.map((f, i) => i === index ? { ...f, [field]: value } : f));
  };
  const addFloor = () => setFloors(prev => [...prev, emptyFloor()]);
  const removeFloor = (index: number) => {
    if (floors.length <= 1) return;
    const previewToRevoke = floors[index]?.floorImagePreview;
    if (previewToRevoke) {
      revokeObjectUrlIfNeeded(previewToRevoke);
    }
    setFloors(prev => prev.filter((_, i) => i !== index));
  };
  const handleFloorImage = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    markFloorTouched(index, "floorImage");
    if (!e.target.files?.[0]) return;
    const file = e.target.files[0];
    const v = validateFloorImage(file);
    if (!v.valid) { toast.error(v.error!); return; }

    setCropMode("floor");
    setFloorCropIndex(index);
    setCropModalFile(file);
    setIsCropModalOpen(true);
  };

  const handleFloorCropComplete = (croppedFile: File) => {
    if (floorCropIndex === null) return;
    const existingPreview = floors[floorCropIndex]?.floorImagePreview;
    if (existingPreview) {
      revokeObjectUrlIfNeeded(existingPreview);
    }
    updateFloor(floorCropIndex, "floorImage", croppedFile);
    updateFloor(floorCropIndex, "floorImagePreview", URL.createObjectURL(croppedFile));
    setIsCropModalOpen(false);
    setCropModalFile(null);
    setFloorCropIndex(null);
  };

  // Tour image handler
  const handleTourImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    markMediaTouched("tourImage");
    if (!e.target.files?.[0]) return;
    const file = e.target.files[0];
    const v = validateTourImage(file);
    if (!v.valid) { toast.error(v.error!); return; }
    if (tourImagePreview) {
      revokeObjectUrlIfNeeded(tourImagePreview);
    }
    setTourImageFile(file);
    setTourImagePreview(URL.createObjectURL(file));
  };

  const handleTourTypeChange = (nextType: "" | "embedded" | "image") => {
    setForm((prev) => {
      const updates: Partial<typeof prev> = { tourType: nextType };

      // Switching away from embedded should clear stale embed code.
      if (nextType !== "embedded") {
        updates.virtualTourCode = "";
      }

      return { ...prev, ...updates };
    });

    // Switching away from image should clear stale uploaded image/preview.
    if (nextType !== "image") {
      if (tourImagePreview) {
        revokeObjectUrlIfNeeded(tourImagePreview);
      }
      setTourImageFile(null);
      setTourImagePreview("");
    }
  };

  // Submit
  const handleSubmit = async () => {
    setSubmitAttempted(true);
    const normalizedVideoUrl = form.videoUrl.trim();
    const parsedLocation = parseLocationInput(form.location);
    const normalizedLocation = parsedLocation.mapQuery.trim();
    const canonicalLocation = extractCanonicalLocationFields({
      location: normalizedLocation,
      address: form.address,
      explicitCity: form.locationCity,
      explicitLocality: form.locationLocality,
    });

    const submitErrors = computeLiveValidationErrors(true);
    const firstError = getFirstValidationErrorMessage(submitErrors);
    if (firstError) {
      toast.error(firstError);
      return;
    }

    if (!thumbnailImage && !thumbnailPreviewUrl) {
      toast.error("A thumbnail image is required");
      return;
    }

    if (totalGalleryCount === 0) {
      toast.error("Please upload at least one gallery image");
      return;
    }

    if (!canonicalLocation.city) {
      toast.error("City is required");
      return;
    }

    setIsSubmitting(true);
    setSubmitStatusText(isEditMode ? "Starting update process..." : "Starting listing process...");

    const uploadedPublicUrls: string[] = [];
    let isSuccess = false;

    const cleanupOrphanUploads = async () => {
      if (uploadedPublicUrls.length === 0) return;
      await deletePublicUrlsFromStorage(uploadedPublicUrls, "property-images");
    };

    try {
      let thumbnailUrl = thumbnailPreviewUrl;
      if (thumbnailImage) {
        setSubmitStatusText("Uploading thumbnail...");
        const uploadedThumbnailUrl = await uploadFileToStorage(thumbnailImage, "property-images", "thumbnails");
        if (!uploadedThumbnailUrl) {
          toast.error(getStorageUploadErrorMessage("Thumbnail image"));
          setIsSubmitting(false);
          return;
        }
        uploadedPublicUrls.push(uploadedThumbnailUrl);
        thumbnailUrl = uploadedThumbnailUrl;
      }

      if (!thumbnailUrl) {
        await cleanupOrphanUploads();
        toast.error("A thumbnail image is required");
        setIsSubmitting(false);
        return;
      }

      let uploadedNewImageUrls: string[] = [];
      if (selectedImages.length > 0) {
        setSubmitStatusText(`Uploading gallery images (${selectedImages.length})...`);
        uploadedNewImageUrls = await uploadMultipleImages(selectedImages, "property-images", "properties");
        if (uploadedNewImageUrls.length !== selectedImages.length) {
          uploadedPublicUrls.push(...uploadedNewImageUrls);
          await cleanupOrphanUploads();
          toast.error("Some gallery images failed to upload. Please retry so all selected images are stored.");
          setIsSubmitting(false);
          return;
        }
        uploadedPublicUrls.push(...uploadedNewImageUrls);
      }

      const imageUrls = [...existingGalleryUrls, ...uploadedNewImageUrls].filter((url) => Boolean(url));
      if (imageUrls.length === 0) {
        await cleanupOrphanUploads();
        toast.error(getStorageUploadErrorMessage("Gallery images"));
        setIsSubmitting(false);
        return;
      }

      const attachmentPayload: ExistingAttachment[] = [...existingAttachments];

      if (attachmentFiles.length > 0) {
        setSubmitStatusText(`Uploading attachments (${attachmentFiles.length})...`);
        const uploadedAttachments = await Promise.all(
          attachmentFiles.map(async (file) => {
            const attachmentUrl = await uploadFileToStorage(file, "property-images", "attachments");
            return {
              file,
              attachmentUrl,
            };
          })
        );

        const failedAttachment = uploadedAttachments.find((item) => !item.attachmentUrl);
        if (failedAttachment) {
          await cleanupOrphanUploads();
          const detail = getStorageUploadErrorMessage("Attachment");
          toast.error(`${detail} (${failedAttachment.file.name})`);
          setIsSubmitting(false);
          return;
        }

        uploadedAttachments.forEach((item) => {
          if (!item.attachmentUrl) return;
          uploadedPublicUrls.push(item.attachmentUrl);
          attachmentPayload.push({
            file_url: item.attachmentUrl,
            file_name: item.file.name,
            mime_type: item.file.type,
            file_size_bytes: item.file.size,
          });
        });
      }

      // Upload tour image if applicable
      let tourData = form.virtualTourCode;
      if (form.tourType === "image") {
        if (tourImageFile) {
          setSubmitStatusText("Uploading virtual tour image...");
          const tourUrl = await uploadFileToStorage(tourImageFile, "property-images", "tours");
          if (!tourUrl) {
            await cleanupOrphanUploads();
            toast.error(getStorageUploadErrorMessage("Virtual tour image"));
            setIsSubmitting(false);
            return;
          }
          uploadedPublicUrls.push(tourUrl);
          tourData = tourUrl;
        } else {
          tourData = tourImagePreview || "";
        }
      } else if (form.tourType === "") {
        tourData = "";
      }

      // Upload floor images
      const floorsData: {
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
      if (form.floorPlanEnabled) {
        setSubmitStatusText(`Uploading floor plans (${floors.length})...`);
        const floorUploadResults = await Promise.all(
          floors.map(async (floor) => {
            if (!floor.floorImage) {
              return { floor, floorImageUrl: floor.floorImagePreview || "" };
            }

            const floorImageUrl = await uploadFileToStorage(floor.floorImage, "property-images", "floors");
            return {
              floor,
              floorImageUrl,
            };
          })
        );

        const failedFloorUpload = floorUploadResults.find((item) => item.floor.floorImage && !item.floorImageUrl);
        if (failedFloorUpload) {
          await cleanupOrphanUploads();
          toast.error(getStorageUploadErrorMessage(`Floor ${failedFloorUpload.floor.floorName || "image"}`));
          setIsSubmitting(false);
          return;
        }

        floorUploadResults.forEach((item) => {
          if (item.floorImageUrl) {
            uploadedPublicUrls.push(item.floorImageUrl);
          }

          const floor = item.floor;
          floorsData.push({
            floorName: floor.floorName,
            floorPrice: floor.floorPrice,
            floorPricePostfix: floor.floorPricePostfix,
            floorSize: floor.floorSize,
            floorSizePostfix: floor.floorSizePostfix,
            floorBedrooms: floor.floorBedrooms,
            floorBathrooms: floor.floorBathrooms,
            floorDescription: floor.floorDescription,
            floorImageUrl: item.floorImageUrl || "",
          });
        });
      }

      const basePayload = {
        title: form.title,
        description: form.description,
        address: form.address,
        location: normalizedLocation,
        location_city: canonicalLocation.city,
        location_locality: canonicalLocation.locality || undefined,
        zip_code: form.zipCode,
        country: form.country,
        state: form.state,
        property_type: form.property_type,
        status_type: form.status_type,
        price: Number(form.price),
        unit_price: form.unitPrice as 'per_sqft' | 'per_month' | 'total',
        before_price_label: form.beforePriceLabel as '' | 'starting_from' | 'ask_for_price' | 'price_on_call',
        after_price_label: form.afterPriceLabel as '' | 'per_month' | 'per_year' | 'per_sqft' | 'per_night',
        bedrooms: Number(form.bedrooms) || 0,
        bathrooms: Number(form.bathrooms) || 0,
        square_footage: Number(form.square_footage) || 1,
        property_label: form.propertyLabel as '' | 'hot' | 'new' | 'featured',
        land_area: Number(form.landArea) || 0,
        property_custom_id: form.propertyId,
        rooms: Number(form.rooms) || 0,
        garages: Number(form.garages) || 0,
        garages_size: Number(form.garagesSize) || 0,
        year_built: form.yearBuilt ? Number(form.yearBuilt) : undefined,
        amenities: form.amenities,
        virtual_tour_type: form.tourType as '' | 'embedded' | 'image',
        virtual_tour_data: tourData,
        video_url: normalizedVideoUrl,
        floors: floorsData,
        agent_contact_type: form.agentType,
        agent_contact: form.agentType === "other" ? {
          name: form.agentName,
          email: form.agentEmail,
          phone1: sanitizePhoneNumber(form.agentPhone1),
          phone2: sanitizePhoneNumber(form.agentPhone2),
        } : undefined,
        nearby_places: {
          school: form.nearbySchool.trim(),
          hospital: form.nearbyHospital.trim(),
          university: form.nearbyUniversity.trim(),
          metro_station: form.nearbyMetroStation.trim(),
          grocery_center: form.nearbyGroceryCenter.trim(),
          gym_wellness: form.nearbyGymWellness.trim(),
          market: form.nearbyMarket.trim(),
          river: form.nearbyRiver.trim(),
        },
        thumbnail_image_url: thumbnailUrl,
        additional_image_urls: imageUrls,
        attachments: attachmentPayload,
      };

      if (isEditMode) {
        setSubmitStatusText("Updating property listing...");
        const result = await updateProperty(editPropertyId, {
          ...basePayload,
          agent_contact: form.agentType === "other"
            ? basePayload.agent_contact
            : undefined,
        });

        if (!result.success) {
          await cleanupOrphanUploads();
          toast.error(result.error || "Failed to update property");
          return;
        }

        isSuccess = true;
        setSubmitStatusText("Property updated. Redirecting...");
        toast.success("Property updated successfully.");
        setTimeout(() => router.push("/my-properties"), 1200);
        return;
      }

      setSubmitStatusText("Saving property listing...");
      const result = await createProperty(basePayload);

      if (!result.success) {
        await cleanupOrphanUploads();
        toast.error(result.error || "Failed to create property");
        return;
      }

      isSuccess = true;
      setSubmitStatusText("Listing submitted. Redirecting...");
      toast.success("Property uploaded successfully! Awaiting admin approval.");

      localStorage.removeItem("propertyDraft");
      await clearPropertyDraftMedia();
      isLeavingConfirmed.current = true;
      setTimeout(() => router.push("/my-properties"), 2000);
    } catch (err: unknown) {
      await cleanupOrphanUploads();
      toast.error(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setIsSubmitting(false);
      if (!isSuccess) {
        setSubmitStatusText("");
      }
    }
  };

  // Save & Preview
  const handleSavePreview = async () => {
    if (isSubmitting || isPreparingPreview) return;

    if (isEditMode) {
      toast.error("Preview mode is only available while creating a new property.");
      return;
    }

    setIsPreparingPreview(true);
    setPreviewStatusText("Saving Draft...");

    const draft = {
      form,
      floors: floors.map(f => ({ ...f, floorImage: null, floorImagePreview: "" })),
      attachments: attachmentFiles.map((file) => ({
        fileName: file.name,
        mimeType: file.type,
        fileSizeBytes: file.size,
      })),
    };

    let openingPreview = false;

    try {
      await savePropertyDraftMedia({
        thumbnailFile: thumbnailImage,
        galleryFiles: selectedImages,
        tourFile: tourImageFile,
        floorFiles: floors.map((f) => f.floorImage),
        attachmentFiles,
      });
      localStorage.setItem("propertyDraft", JSON.stringify(draft));
      setPreviewStatusText("Opening Preview...");
      toast.success("Draft saved. Opening preview...");
      await new Promise((resolve) => {
        window.setTimeout(resolve, PREVIEW_REDIRECT_DELAY_MS);
      });
      openingPreview = true;
      isLeavingConfirmed.current = true;
      router.push("/post-property/preview");
    } catch {
      toast.error("Could not save preview media. Please try again.");
    } finally {
      if (!openingPreview) {
        setIsPreparingPreview(false);
        setPreviewStatusText("");
      }
    }
  };

  // Load draft on mount
  useEffect(() => {
    if (isEditMode) return;

    let isMounted = true;
    const restoredUrls: string[] = [];

    const loadDraft = async () => {
      try {
        // Only wipe draft after an actual hard-refresh attempt on this page.
        const navEntries = window.performance?.getEntriesByType?.("navigation") || [];
        const isReload = 
          (navEntries.length > 0 && (navEntries[0] as PerformanceNavigationTiming).type === "reload") ||
          (window.performance?.navigation?.type === 1);

        const pendingRefreshClear = sessionStorage.getItem(REFRESH_CLEAR_FLAG_KEY) === "1";
        if (!isReload && pendingRefreshClear) {
          sessionStorage.removeItem(REFRESH_CLEAR_FLAG_KEY);
        }

        if (isReload && pendingRefreshClear) {
          sessionStorage.removeItem(REFRESH_CLEAR_FLAG_KEY);
          localStorage.removeItem("propertyDraft");
          await clearPropertyDraftMedia();
          window.alert("Page refreshed. Unsaved draft data has been cleared.");
          return;
        }

        const saved = localStorage.getItem("propertyDraft");
        if (!saved) return;

        const parsed = JSON.parse(saved);
        if (!isMounted) return;

        if (parsed.form) setForm((prev: typeof form) => ({ ...prev, ...parsed.form }));
        if (parsed.floors) setFloors(parsed.floors);
        const savedAttachments: DraftAttachmentMeta[] = Array.isArray(parsed.attachments) ? parsed.attachments : [];

        const media = await loadPropertyDraftMedia();
        if (!isMounted || !media) return;

        if (media.thumbnailBlob) {
          const file = new File([media.thumbnailBlob], "draft-thumbnail.jpg", { type: media.thumbnailBlob.type || "image/jpeg" });
          const url = URL.createObjectURL(file);
          restoredUrls.push(url);
          setThumbnailImage(file);
          setThumbnailPreviewUrl(url);
        }

        if (media.galleryBlobs.length > 0) {
          const files = media.galleryBlobs.map((blob, idx) => new File([blob], `draft-gallery-${idx + 1}.jpg`, { type: blob.type || "image/jpeg" }));
          const urls = files.map((file) => {
            const url = URL.createObjectURL(file);
            restoredUrls.push(url);
            return url;
          });
          setSelectedImages(files);
          setPreviewUrls(urls);
        }

        if (media.tourBlob) {
          const file = new File([media.tourBlob], "draft-tour.jpg", { type: media.tourBlob.type || "image/jpeg" });
          const url = URL.createObjectURL(file);
          restoredUrls.push(url);
          setTourImageFile(file);
          setTourImagePreview(url);
        }

        if (media.floorBlobs.length > 0) {
          setFloors((prev) => {
            const next = [...prev];
            media.floorBlobs.forEach((blob, idx) => {
              if (!blob || !next[idx]) return;
              const file = new File([blob], `draft-floor-${idx + 1}.jpg`, { type: blob.type || "image/jpeg" });
              const url = URL.createObjectURL(file);
              restoredUrls.push(url);
              next[idx] = { ...next[idx], floorImage: file, floorImagePreview: url };
            });
            return next;
          });
        }

        if (media.attachmentBlobs.length > 0) {
          const files = media.attachmentBlobs.map((blob, idx) => {
            const meta = savedAttachments[idx];
            const fallbackExt = blob.type.includes("pdf")
              ? "pdf"
              : blob.type.includes("word") || blob.type.includes("officedocument")
                ? "docx"
                : "bin";
            const fileName = meta?.fileName?.trim() || `draft-attachment-${idx + 1}.${fallbackExt}`;
            const mimeType = meta?.mimeType || blob.type || "application/octet-stream";
            return new File([blob], fileName, { type: mimeType });
          });
          setAttachmentFiles(files);
        }
      } catch {
        // ignore malformed draft state
      }
    };

    void loadDraft();

    return () => {
      isMounted = false;
      restoredUrls.forEach((url) => revokeObjectUrlIfNeeded(url));
    };
  }, [isEditMode]);

  /* ─── Unsaved Data Guard ─── */
  const hasUnsavedData = useMemo(() => {
    if (isEditMode) return false;

    const nonEmptyFields = Object.entries(form).some(([key, val]) => {
      if (key === 'property_type' || key === 'status_type' || key === 'unitPrice' || key === 'tourType' || key === 'agentType' || key === 'floorPlanEnabled') return false;
      if (Array.isArray(val)) return val.length > 0;
      return typeof val === 'string' && val.trim().length > 0;
    });
    return nonEmptyFields || thumbnailImage !== null || selectedImages.length > 0 || attachmentFiles.length > 0;
  }, [isEditMode, form, thumbnailImage, selectedImages, attachmentFiles]);

  // Browser refresh / tab close guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedData || isLeavingConfirmed.current) return;
      sessionStorage.setItem(REFRESH_CLEAR_FLAG_KEY, "1");
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedData]);

  // Next.js route-change guard (popstate / browser back)
  useEffect(() => {
    const handlePopState = () => {
      if (!hasUnsavedData || isLeavingConfirmed.current) return;
      // Push state back so the page doesn't actually leave yet
      window.history.pushState(null, '', window.location.href);
      pendingNavUrl.current = null; // back nav — just show modal
      setShowLeaveModal(true);
    };
    window.history.pushState(null, '', window.location.href);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [hasUnsavedData]);

  const cleanDraftAndLeave = async (destination?: string | null) => {
    isLeavingConfirmed.current = true;
    try {
      localStorage.removeItem('propertyDraft');
      await clearPropertyDraftMedia();
    } catch { /* ignore */ }
    setShowLeaveModal(false);
    if (destination) {
      router.push(destination);
    } else {
      // was a back/refresh — just reload cleanly
      window.location.reload();
    }
  };

  const mapLocationQuery = parseLocationInput(form.location).mapQuery || form.locationCity || "India";

  if (isEditMode && isLoadingEditData) {
    return <EditPageSkeleton />;
  }

  return (
    <>
      {/* ─── UNSAVED DATA LEAVE CONFIRMATION MODAL ─── */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)' }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-7 animate-[fadeSlideUp_0.2s_ease_both]">
            <div className="flex items-start gap-4 mb-5">
              <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/>
                  <line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
              </div>
              <div>
                <h2 className="text-[#111827] font-bold text-lg leading-tight">Leave without saving?</h2>
                <p className="text-[#6B7280] text-sm mt-1.5 leading-relaxed">
                  You have unsaved changes on this page. If you leave now, all your entered data and uploaded images will be permanently cleared.
                </p>
              </div>
            </div>
            <div className="bg-[#FEF3C7] border border-[#FDE68A] rounded-xl px-4 py-3 mb-6">
              <p className="text-[#92400E] text-xs font-medium flex items-center gap-2">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                This will also delete your saved preview draft from this browser.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => { setShowLeaveModal(false); pendingNavUrl.current = null; }}
                className="flex-1 border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] font-semibold py-3 rounded-xl transition-colors text-sm"
              >
                Stay on Page
              </button>
              <button
                onClick={() => void cleanDraftAndLeave(pendingNavUrl.current)}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold py-3 rounded-xl transition-colors text-sm"
              >
                Yes, Leave & Clear Data
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-[#F8FAFC] pb-24 font-sans min-h-screen pt-16 sm:pt-20">

      {/* FORM CONTAINER */}
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-8 mt-6 flex flex-col gap-6 sm:mt-8 sm:gap-8">
        
        {/* Upload Media */}
        <SectionCard title="Upload Media">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <Label>Thumbnail Image*</Label>
                <span className="text-[11px] text-[#6B7280]">{THUMBNAIL_RECOMMENDED_SIZE} recommended • {THUMBNAIL_RATIO_LABEL}</span>
              </div>
              <input
                ref={thumbnailInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleThumbnailSelect}
                className="hidden"
              />
              <div
                onClick={() => thumbnailInputRef.current?.click()}
                className="border border-dashed border-[#CBD5E1] rounded-2xl bg-white hover:bg-[#F8FAFC] transition-colors cursor-pointer p-4 min-h-[220px] flex items-center justify-center"
              >
                {thumbnailPreviewUrl ? (
                  <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden">
                    <Image src={thumbnailPreviewUrl} alt="Thumbnail preview" fill unoptimized={isRemoteImageSrc(thumbnailPreviewUrl)} className="object-cover" />
                    <div className="absolute left-2 bottom-2 bg-[#1A56DB] text-white text-[10px] font-semibold px-2 py-1 rounded-full">Thumbnail</div>
                    <div className="absolute top-2 right-2 flex gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (thumbnailImage) {
                            setCropMode("thumbnail");
                            setGalleryCropIndex(null);
                            setCropModalFile(thumbnailImage);
                            setIsCropModalOpen(true);
                          }
                        }}
                        className="bg-[#1A56DB]/80 hover:bg-[#1A56DB] text-white px-3 py-1.5 rounded-full flex items-center justify-center transition-colors text-[12px] font-semibold"
                        title="Crop thumbnail"
                      >
                        Crop
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearThumbnail();
                        }}
                        className="w-7 h-7 bg-black/50 hover:bg-black/70 text-white rounded-full flex items-center justify-center"
                        title="Remove thumbnail"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center">
                    <button type="button" className="bg-[#1A56DB] text-white font-bold py-2.5 px-6 rounded-full text-[12px] hover:bg-[#1546b3]">Upload thumbnail</button>
                    <p className="text-[11px] text-[#6B7280] mt-2">Used in property cards and feature sections (4:3, with auto-crop option)</p>
                  </div>
                )}
              </div>
              <InlineError message={liveValidationErrors.thumbnail} />
            </div>

            <div>
              <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <Label>Gallery Images*</Label>
                <span className="text-[11px] text-[#6B7280]">{totalGalleryCount}/{MAX_GALLERY_IMAGES}</span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageSelect}
                className="hidden"
                disabled={totalGalleryCount >= MAX_GALLERY_IMAGES}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="mb-4 flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white py-6 transition-colors hover:bg-[#F8FAFC] sm:py-8"
              >
                <button type="button" className="bg-[#1A56DB] text-white font-bold py-2.5 px-6 rounded-full flex items-center gap-2 mb-2 hover:bg-[#1546b3] text-[12px] shadow-sm">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
                  Add gallery photos
                </button>
                <p className="text-[11px] text-[#6B7280] text-center px-4">JPEG, PNG, or WebP • Max {IMAGE_MAX_SIZE_MB}MB • 16:9 ratio</p>
              </div>
              <InlineError message={liveValidationErrors.gallery} />
            </div>

          </div>

          {allGalleryPreviewUrls.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-4">
              {allGalleryPreviewUrls.map((url, i) => {
                const isExistingGalleryItem = i < existingGalleryUrls.length;
                const selectedIndex = i - existingGalleryUrls.length;

                return (
                <div key={i} className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#E5E7EB] group sm:w-[200px]">
                  <Image src={url} alt={`Gallery ${i + 1}`} fill unoptimized={isRemoteImageSrc(url)} className="object-cover" />
                  {!isExistingGalleryItem && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const fileToCrop = selectedImages[selectedIndex];
                        if (!fileToCrop) {
                          toast.error("Could not load selected gallery image for cropping.");
                          return;
                        }
                        setCropMode("gallery");
                        setGalleryCropIndex(i);
                        setCropModalFile(fileToCrop);
                        setIsCropModalOpen(true);
                      }}
                      className="absolute top-1.5 left-1.5 bg-[#1A56DB]/80 hover:bg-[#1A56DB] text-white px-2 py-1 rounded-full text-[10px] font-semibold z-10"
                    >
                      Crop
                    </button>
                  )}
                  {isExistingGalleryItem && (
                    <span className="absolute top-1.5 left-1.5 bg-[#0f172a]/70 text-white px-2 py-1 rounded-full text-[10px] font-semibold z-10">
                      Existing
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeImage(i);
                    }}
                    className="absolute top-1.5 right-1.5 w-6 h-6 bg-black/40 hover:bg-black/70 transition-colors text-white rounded-full flex items-center justify-center backdrop-blur-sm z-10"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6V20a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>
                  </button>
                </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* Information */}
        <SectionCard title="Information">
          <div className="flex flex-col gap-6">
            <div>
              <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <Label>Title*</Label>
                <CharacterCounter current={form.title.length} max={MAX_TITLE_CHARS} />
              </div>
              <Input placeholder="Enter property title (max 120 characters)" value={form.title} name="title" maxLength={MAX_TITLE_CHARS} onChange={(e) => set("title", e.target.value)} />
              <InlineError message={liveValidationErrors.title} />
            </div>
            <div>
              <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <Label>Description*</Label>
                <CharacterCounter current={form.description.length} max={MAX_DESC_CHARS} />
              </div>
              <Textarea placeholder="Describe your property in detail (max 1500 characters)" rows={5} value={form.description} name="description" maxLength={MAX_DESC_CHARS} onChange={(e) => set("description", e.target.value)} />
              <InlineError message={liveValidationErrors.description} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
              <div>
                <Label>Full Address*</Label>
                <Input placeholder="Enter property full address" value={form.address} name="address" onChange={(e) => set("address", e.target.value)} />
                <InlineError message={liveValidationErrors.address} />
              </div>
              <div>
                <Label>Pin/Zip Code*</Label>
                <div className="relative">
                  <Input
                    placeholder="Enter pin code to auto-fetch country & state"
                    value={form.zipCode}
                    name="zipCode"
                    maxLength={10}
                    onChange={(e) => {
                      const cleanedZip = e.target.value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10);
                      set("zipCode", cleanedZip);
                    }}
                  />
                  {pinLoading && <div className="absolute right-4 top-1/2 -translate-y-1/2"><div className="w-4 h-4 border-2 border-[#1A56DB]/30 border-t-[#1A56DB] rounded-full animate-spin" /></div>}
                </div>
                <InlineError message={liveValidationErrors.zipCode} />
                {pinLookupMessage && (
                  <p className={`text-[11px] mt-1.5 ${pinLookupStatus === 'success' ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {pinLookupMessage}
                  </p>
                )}
              </div>
              <div>
                <Label>Country {form.country ? '✓' : ''}</Label>
                <Input placeholder="Auto-detected from pin code" value={form.country} name="country" disabled={true} />
              </div>
              <div>
                <Label>Province/State {form.state ? '✓' : ''}</Label>
                <Input placeholder="Auto-detected from pin code" value={form.state} name="state" disabled={true} />
              </div>
              <div className="md:col-span-2 relative">
                <div className="mb-2 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Label>Location*</Label>
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    disabled={isDetectingLocation}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1A56DB] hover:text-[#1546b3] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isDetectingLocation ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-[#1A56DB]/30 border-t-[#1A56DB] rounded-full animate-spin" />
                        Detecting...
                      </>
                    ) : (
                      <>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 2v4m0 12v4m10-10h-4M6 12H2m15.07-7.07l-2.83 2.83M9.76 14.24l-2.83 2.83m0-12.14l2.83 2.83m4.48 4.48l2.83 2.83"/><circle cx="12" cy="12" r="3"/></svg>
                        Use Current Location
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <Input placeholder="Type area/city, or paste Google Maps link, or use current location" value={form.location} name="location" onChange={(e) => handleLocationInput(e.target.value)} />
                  {locationLoading && <div className="absolute right-4 top-1/2 -translate-y-1/2"><div className="w-4 h-4 border-2 border-[#1A56DB]/30 border-t-[#1A56DB] rounded-full animate-spin" /></div>}
                </div>
                {showSuggestions && locationSuggestions.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-white border border-[#E5E7EB] rounded-2xl shadow-lg overflow-hidden max-h-[200px] overflow-y-auto">
                    {locationSuggestions.map((s, idx) => (
                      <button key={idx} type="button" onClick={() => {
                        set("location", s.label);
                        applyAutoLocationContext({
                          country: s.country,
                          state: s.state,
                          city: s.city,
                          locality: s.locality,
                        });
                        setShowSuggestions(false);
                      }}
                        className="w-full text-left px-4 py-3 text-sm text-[#111827] hover:bg-[#EFF6FF] transition-colors border-b border-[#F3F4F6] last:border-b-0 flex items-start gap-2">
                        <svg className="w-4 h-4 mt-0.5 shrink-0 text-[#1A56DB]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></svg>
                        <span className="flex flex-col">
                          <span className="line-clamp-2">{s.label}</span>
                          {(s.city || s.locality || s.state || s.country) ? (
                            <span className="text-[11px] text-[#6B7280] mt-0.5 line-clamp-1">
                              {[s.locality, s.city, s.state, s.country].filter(Boolean).join(", ")}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {locationInputHint && (
                  <p className="text-[11px] text-[#1A56DB] mt-1.5">{locationInputHint}</p>
                )}
                {locationLookupNote && (
                  <p className="text-[11px] text-[#6B7280] mt-1.5">{locationLookupNote}</p>
                )}
                <p className="text-[11px] text-[#6B7280] mt-1.5">Suggestions are automatically prioritized by the detected country from your pin code.</p>
                <InlineError message={liveValidationErrors.location} />
              </div>
              <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                <div>
                  <Label>City*</Label>
                  <Input
                    placeholder="Enter city (for filter results)"
                    value={form.locationCity}
                    name="locationCity"
                    onChange={(e) => set("locationCity", e.target.value)}
                  />
                  <InlineError message={liveValidationErrors.locationCity} />
                </div>
                <div>
                  <Label>Locality / Area (optional)</Label>
                  <Input
                    placeholder="Example: Salt Lake Sector 5"
                    value={form.locationLocality}
                    name="locationLocality"
                    onChange={(e) => set("locationLocality", e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="relative mt-2 h-[240px] w-full overflow-hidden rounded-2xl border border-[#E5E7EB] bg-gray-100 sm:h-[400px]">
              <iframe
                src={`https://maps.google.com/maps?q=${encodeURIComponent(mapLocationQuery)}&t=&z=11&ie=UTF8&iwloc=&output=embed`}
                width="100%" height="100%" style={{ border: 0 }} loading="lazy"
                className="absolute inset-0"
              ></iframe>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="What's Nearby?">
          <p className="text-xs text-[#6B7280] mb-5">
            Add nearby landmarks with approximate distance in km or m (for example: 0.7 km, 450 m).
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            <div>
              <Label>School</Label>
              <Input placeholder="e.g., 0.7 km" value={form.nearbySchool} name="nearbySchool" onChange={(e) => set("nearbySchool", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbySchool} />
            </div>
            <div>
              <Label>Hospital</Label>
              <Input placeholder="e.g., 0.4 km" value={form.nearbyHospital} name="nearbyHospital" onChange={(e) => set("nearbyHospital", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyHospital} />
            </div>
            <div>
              <Label>University</Label>
              <Input placeholder="e.g., 1.3 km" value={form.nearbyUniversity} name="nearbyUniversity" onChange={(e) => set("nearbyUniversity", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyUniversity} />
            </div>
            <div>
              <Label>Metro station</Label>
              <Input placeholder="e.g., 1.8 km" value={form.nearbyMetroStation} name="nearbyMetroStation" onChange={(e) => set("nearbyMetroStation", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyMetroStation} />
            </div>
            <div>
              <Label>Grocery center</Label>
              <Input placeholder="e.g., 0.6 km" value={form.nearbyGroceryCenter} name="nearbyGroceryCenter" onChange={(e) => set("nearbyGroceryCenter", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyGroceryCenter} />
            </div>
            <div>
              <Label>Gym, wellness</Label>
              <Input placeholder="e.g., 1.3 km" value={form.nearbyGymWellness} name="nearbyGymWellness" onChange={(e) => set("nearbyGymWellness", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyGymWellness} />
            </div>
            <div>
              <Label>Market</Label>
              <Input placeholder="e.g., 1.1 km" value={form.nearbyMarket} name="nearbyMarket" onChange={(e) => set("nearbyMarket", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyMarket} />
            </div>
            <div>
              <Label>River</Label>
              <Input placeholder="e.g., 2.1 km" value={form.nearbyRiver} name="nearbyRiver" onChange={(e) => set("nearbyRiver", e.target.value)} />
              <InlineError message={liveValidationErrors.nearbyRiver} />
            </div>
          </div>
        </SectionCard>

        {/* Price */}
        <SectionCard title="Price">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            <div>
              <Label>Price (₹)*</Label>
              <Input placeholder="e.g., 2500000" type="number" value={form.price} name="price" onChange={(e) => set("price", e.target.value)} />
              <InlineError message={liveValidationErrors.price} />
            </div>
            <div>
              <Label>Unit Price*</Label>
              <Select name="unitPrice" value={form.unitPrice} onChange={(nextValue) => set("unitPrice", nextValue)}>
                <option value="total">Total Price</option>
                <option value="per_sqft">Per Sq.Ft</option>
                <option value="per_month">Per Month</option>
              </Select>
            </div>
            <div>
              <Label>Before Price Label</Label>
              <Select placeholder="Select prefix label" name="beforePriceLabel" value={form.beforePriceLabel} onChange={(nextValue) => set("beforePriceLabel", nextValue)}>
                {BEFORE_PRICE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
            <div>
              <Label>After Price Label</Label>
              <Select placeholder="Select suffix label" name="afterPriceLabel" value={form.afterPriceLabel} onChange={(nextValue) => set("afterPriceLabel", nextValue)}>
                {AFTER_PRICE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
          </div>
        </SectionCard>

        {/* Additional Information */}
        <SectionCard title="Additional Information">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5 sm:gap-6">
            <div>
              <Label>Property Type*</Label>
              <Select name="property_type" value={form.property_type} onChange={(nextValue) => set("property_type", nextValue)}>
                {PROPERTY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </div>
            <div>
              <Label>Property Status*</Label>
              <Select name="status_type" value={form.status_type} onChange={(nextValue) => set("status_type", nextValue)}>
                {STATUS_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </div>
            <div>
              <Label>Property Label*</Label>
              <Select placeholder="Choose" name="propertyLabel" value={form.propertyLabel} onChange={(nextValue) => set("propertyLabel", nextValue)}>
                <option value="hot">Hot</option>
                <option value="new">New</option>
                <option value="featured">Featured</option>
              </Select>
            </div>
            
            <div>
              <Label>Size (SqFt)*</Label>
              <Input placeholder="Total built-up area in SqFt" type="number" value={form.square_footage} name="square_footage" onChange={(e) => set("square_footage", e.target.value)} />
              <InlineError message={liveValidationErrors.square_footage} />
            </div>
            <div>
              <Label>Land Area (SqFt)*</Label>
              <Input placeholder="Land size in SqFt" type="number" value={form.landArea} name="landArea" onChange={(e) => set("landArea", e.target.value)} />
            </div>
            <div>
              <Label>Property ID (optional)</Label>
              <Input 
                placeholder="Unique property reference (optional)" 
                value={form.propertyId} 
                name="propertyId" 
                maxLength={20}
                onChange={(e) => set("propertyId", e.target.value.slice(0, 20))} 
              />
            </div>

            <div>
              <Label>Rooms*</Label>
              <Input placeholder="Total rooms" type="number" value={form.rooms} name="rooms" onChange={(e) => set("rooms", e.target.value)} />
            </div>
            <div>
              <Label>Bedrooms*</Label>
              <Input placeholder="Number of bedrooms" type="number" value={form.bedrooms} name="bedrooms" onChange={(e) => set("bedrooms", e.target.value)} />
            </div>
            <div>
              <Label>Bathrooms*</Label>
              <Input placeholder="Number of bathrooms" type="number" value={form.bathrooms} name="bathrooms" onChange={(e) => set("bathrooms", e.target.value)} />
            </div>

            <div>
              <Label>Garages*</Label>
              <Input placeholder="Number of garage spaces" type="number" value={form.garages} name="garages" onChange={(e) => set("garages", e.target.value)} />
            </div>
            <div>
              <Label>Garages Size (SqFt)*</Label>
              <Input placeholder="Total garage size in SqFt" type="number" value={form.garagesSize} name="garagesSize" onChange={(e) => set("garagesSize", e.target.value)} />
            </div>
            <div>
              <Label>Year Built*</Label>
              <Input placeholder="Construction year (e.g., 2020)" type="number" value={form.yearBuilt} name="yearBuilt" onChange={(e) => set("yearBuilt", e.target.value)} />
            </div>
          </div>
        </SectionCard>

        {/* Amenities */}
        <SectionCard title={<>Amenities<span className="text-red-500 font-bold ml-1">*</span></>}>
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 md:grid-cols-3">
            {/* Home safety */}
            <div className="flex flex-col gap-4">
              <h4 className="font-bold text-[13px] text-[#111827]">Home safety</h4>
              <div className="grid grid-cols-1 gap-x-2 gap-y-4 sm:grid-cols-2">
                {["Smoke alarm", "Carbon monoxide alarm", "Self check-in with lockbox", "Security cameras"].map((a) => (
                  <Checkbox key={a} label={a} checked={form.amenities.includes(a)} onChange={(c) => handleAmenity(a, c)} />
                ))}
              </div>
            </div>
            {/* Bedroom */}
            <div className="flex flex-col gap-4">
              <h4 className="font-bold text-[13px] text-[#111827]">Bedroom</h4>
              <div className="grid grid-cols-1 gap-x-2 gap-y-4 sm:grid-cols-2">
                {["Hangers", "Bed linens", "Extra pillows & blankets", "TV with standard cable"].map((a) => (
                  <Checkbox key={a} label={a} checked={form.amenities.includes(a)} onChange={(c) => handleAmenity(a, c)} />
                ))}
              </div>
            </div>
            {/* Kitchen */}
            <div className="flex flex-col gap-4">
              <h4 className="font-bold text-[13px] text-[#111827]">Kitchen</h4>
              <div className="grid grid-cols-1 gap-x-2 gap-y-4 sm:grid-cols-2">
                {["Refrigerator", "Microwave", "Dishwasher", "Coffee maker"].map((a) => (
                  <Checkbox key={a} label={a} checked={form.amenities.includes(a)} onChange={(c) => handleAmenity(a, c)} />
                ))}
              </div>
            </div>
          </div>
        </SectionCard>

        {/* Virtual Tour 360 */}
        <SectionCard title="Virtual Tour 360">
          <div className="mb-6">
            <Label>Virtual Tour Type:</Label>
            <div className="flex flex-col gap-3 mt-3">
              <RadioButton name="tour-type" label="No virtual tour" checked={form.tourType === ""} onChange={() => handleTourTypeChange("")} />
              <RadioButton name="tour-type" label="Embedded code" checked={form.tourType === "embedded"} onChange={() => handleTourTypeChange("embedded")} />
              <RadioButton name="tour-type" label="Upload image" checked={form.tourType === "image"} onChange={() => handleTourTypeChange("image")} />
            </div>
          </div>
          {form.tourType === "embedded" && (
            <div>
              <Label>Embedded Code Virtual 360</Label>
              <Textarea placeholder="Paste iframe/embed HTML from Matterport or another 360 provider" rows={5} value={form.virtualTourCode} name="virtualTourCode" onChange={(e) => set("virtualTourCode", e.target.value)} />
              <InlineError message={liveValidationErrors.virtualTourCode} />
            </div>
          )}
          {form.tourType === "image" && (
            <div>
              <Label>Upload 360° Tour Image</Label>
              <input ref={tourImageRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleTourImage} className="hidden" />
              <div onClick={() => tourImageRef.current?.click()} className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-5 transition-colors hover:bg-[#F8FAFC] sm:p-8">
                {tourImagePreview ? (
                  <div className="relative w-full max-w-[320px] aspect-[16/9] rounded-xl overflow-hidden border border-[#CBD5E1] bg-[#F8FAFC]">
                    <Image src={tourImagePreview} alt="Tour preview" fill unoptimized={isRemoteImageSrc(tourImagePreview)} className="object-contain" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!tourImageFile) {
                          toast.error("Could not load tour image for cropping.");
                          return;
                        }
                        setCropMode("tour");
                        setGalleryCropIndex(null);
                        setCropModalFile(tourImageFile);
                        setIsCropModalOpen(true);
                      }}
                      className="absolute top-1.5 left-1.5 bg-[#1A56DB]/80 hover:bg-[#1A56DB] text-white px-2 py-1 rounded-full text-[10px] font-semibold z-10"
                    >
                      Crop
                    </button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); if (tourImagePreview) revokeObjectUrlIfNeeded(tourImagePreview); setTourImageFile(null); setTourImagePreview(""); }} className="absolute top-2 right-2 w-7 h-7 bg-black/50 hover:bg-black/70 text-white rounded-full flex items-center justify-center">✕</button>
                  </div>
                ) : (
                  <>
                    <button type="button" className="bg-[#1A56DB] text-white text-xs font-bold px-5 py-2.5 rounded-full mb-2 hover:bg-[#1546b3]">Choose Image</button>
                    <p className="text-[10px] text-[#9CA3AF]">JPEG, PNG, WebP • Max {IMAGE_MAX_SIZE_MB}MB • Any ratio</p>
                  </>
                )}
              </div>
              <InlineError message={liveValidationErrors.tourImage} />
            </div>
          )}
        </SectionCard>

        {/* Videos */}
        <SectionCard title="Videos">
          <div>
            <Label>Video URL</Label>
            <Input placeholder="Example: YouTube or Google Drive public video link" value={form.videoUrl} name="videoUrl" onChange={(e) => set("videoUrl", e.target.value)} />
            <InlineError message={liveValidationErrors.videoUrl} />
          </div>
        </SectionCard>

        {/* Floors */}
        <SectionCard title="Floors">
          <div className="mb-6">
            <Label>Enable Floor Plan:</Label>
            <div className="flex flex-col gap-3 mt-3">
              <RadioButton name="floor-plan" label="Enable" checked={form.floorPlanEnabled} onChange={() => setForm((p) => ({ ...p, floorPlanEnabled: true }))} />
              <RadioButton name="floor-plan" label="Disable" checked={!form.floorPlanEnabled} onChange={() => setForm((p) => ({ ...p, floorPlanEnabled: false }))} />
            </div>
          </div>

          {form.floorPlanEnabled && floors.map((floor, fi) => (
            <div key={fi} className="relative mt-4 rounded-2xl border border-[#F3F4F6] bg-[#F8FAFC] p-4 sm:p-8">
              <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-[15px] font-bold text-[#111827]">Floor {fi + 1}</h3>
                {floors.length > 1 && (
                  <button type="button" onClick={() => removeFloor(fi)} className="text-red-500 hover:text-red-700 text-xs font-bold px-3 py-1 rounded-full border border-red-200 hover:bg-red-50 transition-colors">Remove</button>
                )}
              </div>
              <div className="flex flex-col gap-5">
                <div>
                  <Label>Floor Name*</Label>
                  <Input placeholder="Example: Ground Floor" value={floor.floorName} onChange={(e) => updateFloor(fi, "floorName", e.target.value)} />
                  <InlineError message={liveValidationErrors.floors[fi]?.floorName} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <Label>Floor Price (digits only)*</Label>
                    <Input placeholder="Example: 500000" type="number" value={floor.floorPrice} onChange={(e) => updateFloor(fi, "floorPrice", e.target.value)} />
                    <InlineError message={liveValidationErrors.floors[fi]?.floorPrice} />
                  </div>
                  <div><Label>Price Postfix</Label><Input placeholder="Example: /month" value={floor.floorPricePostfix} onChange={(e) => updateFloor(fi, "floorPricePostfix", e.target.value)} /></div>
                  <div>
                    <Label>Floor Size (digits only)*</Label>
                    <Input placeholder="Example: 800" type="number" value={floor.floorSize} onChange={(e) => updateFloor(fi, "floorSize", e.target.value)} />
                    <InlineError message={liveValidationErrors.floors[fi]?.floorSize} />
                  </div>
                  <div><Label>Size Postfix</Label><Input placeholder="Example: SqFt" value={floor.floorSizePostfix} onChange={(e) => updateFloor(fi, "floorSizePostfix", e.target.value)} /></div>
                  <div>
                    <Label>Bedrooms</Label>
                    <Input placeholder="Example: 2" type="number" value={floor.floorBedrooms} onChange={(e) => updateFloor(fi, "floorBedrooms", e.target.value)} />
                    <InlineError message={liveValidationErrors.floors[fi]?.floorBedrooms} />
                  </div>
                  <div>
                    <Label>Bathrooms</Label>
                    <Input placeholder="Example: 1" type="number" value={floor.floorBathrooms} onChange={(e) => updateFloor(fi, "floorBathrooms", e.target.value)} />
                    <InlineError message={liveValidationErrors.floors[fi]?.floorBathrooms} />
                  </div>
                  <div className="flex flex-col h-full">
                    <Label>Floor Image*</Label>
                    <input ref={(el) => { floorImageRefs.current[fi] = el; }} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => handleFloorImage(fi, e)} className="hidden" />
                    <div onClick={() => floorImageRefs.current[fi]?.click()} className="flex-1 border border-dashed border-[#CBD5E1] rounded-2xl flex items-center justify-center p-4 bg-white hover:bg-gray-50 transition-colors cursor-pointer min-h-[120px]">
                      {floor.floorImagePreview ? (
                        <div className="relative w-full max-w-[320px] aspect-[16/9] rounded-xl overflow-hidden border border-[#CBD5E1] bg-[#F8FAFC]">
                          <Image src={floor.floorImagePreview} alt="Floor" fill unoptimized={isRemoteImageSrc(floor.floorImagePreview)} className="object-contain" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!floor.floorImage) {
                                toast.error("Could not load floor image for cropping.");
                                return;
                              }
                              setCropMode("floor");
                              setFloorCropIndex(fi);
                              setCropModalFile(floor.floorImage as File);
                              setIsCropModalOpen(true);
                            }}
                            className="absolute top-1.5 left-1.5 bg-[#1A56DB]/80 hover:bg-[#1A56DB] text-white px-2 py-1 rounded-full text-[10px] font-semibold z-10"
                          >
                            Crop
                          </button>
                          <button 
                            type="button" 
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              if (floor.floorImagePreview) revokeObjectUrlIfNeeded(floor.floorImagePreview); 
                              updateFloor(fi, "floorImage", null); 
                              updateFloor(fi, "floorImagePreview", ""); 
                            }} 
                            className="absolute top-2 right-2 w-7 h-7 bg-black/50 hover:bg-black/70 text-white rounded-full flex items-center justify-center z-10"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                          <button type="button" className="bg-[#1A56DB] text-white text-xs font-bold px-4 py-2.5 rounded-full flex items-center gap-2 hover:bg-[#1546b3] shrink-0">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
                            Choose File
                          </button>
                          <span className="text-[10px] sm:text-xs text-[#9CA3AF]">Max {IMAGE_MAX_SIZE_MB}MB • JPEG/PNG/WebP • Any ratio (recommended {FLOOR_IMAGE_RECOMMENDED_SIZE} / 16:9)</span>
                        </div>
                      )}
                    </div>
                    <InlineError message={liveValidationErrors.floors[fi]?.floorImage} />
                  </div>
                  <div className="flex flex-col h-full">
                    <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <Label>Description</Label>
                      <CharacterCounter current={floor.floorDescription.length} max={MAX_FLOOR_DESC_CHARS} />
                    </div>
                    <Textarea placeholder="Brief description of this floor (max 300 characters)" rows={4} value={floor.floorDescription} maxLength={MAX_FLOOR_DESC_CHARS} onChange={(e) => updateFloor(fi, "floorDescription", e.target.value)} />
                    <InlineError message={liveValidationErrors.floors[fi]?.floorDescription} />
                  </div>
                </div>
              </div>
            </div>
          ))}

          {form.floorPlanEnabled && (
            <div className="flex justify-center mt-8">
              <button type="button" onClick={addFloor} className="inline-flex items-center gap-2 rounded-full border border-[#1A56DB] px-5 py-2.5 text-sm font-semibold text-[#1A56DB] hover:bg-[#EFF6FF] transition-colors shadow-sm outline-none">
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
                Add another floor
              </button>
            </div>
          )}
        </SectionCard>

        {/* File Attachments */}
        <SectionCard title="File Attachments">
          <div>
            <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <Label>File Attachments (Optional)</Label>
              <span className="text-[11px] text-[#6B7280]">{totalAttachmentCount}/{MAX_PROPERTY_ATTACHMENTS}</span>
            </div>
            <input
              ref={attachmentInputRef}
              type="file"
              multiple
              accept="application/pdf,.pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleAttachmentSelect}
              className="hidden"
              disabled={totalAttachmentCount >= MAX_PROPERTY_ATTACHMENTS}
            />
            <div
              onClick={() => attachmentInputRef.current?.click()}
              className="border border-dashed border-[#CBD5E1] rounded-2xl flex flex-col items-center justify-center py-6 bg-white hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              <button type="button" className="bg-[#1A56DB] text-white font-bold py-2.5 px-6 rounded-full flex items-center gap-2 mb-2 hover:bg-[#1546b3] text-[12px] shadow-sm">
                Add documents
              </button>
              <p className="text-[11px] text-[#6B7280] text-center px-4">PDF, DOC, or DOCX • Max {ATTACHMENT_MAX_SIZE_MB}MB each • Up to {MAX_PROPERTY_ATTACHMENTS} files</p>
            </div>
            <InlineError message={liveValidationErrors.attachments} />

            {totalAttachmentCount > 0 && (
              <div className="mt-3 space-y-2">
                {existingAttachments.map((file, index) => (
                  <div key={`${file.file_url}-${index}`} className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="pr-3 text-[12px] text-[#111827] break-all sm:truncate">
                      {file.file_name}
                      <span className="ml-1 text-[#6B7280]">(existing)</span>
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeExistingAttachment(index);
                      }}
                      className="self-end text-[12px] font-semibold text-[#9CA3AF] hover:text-red-500 sm:self-auto"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {attachmentFiles.map((file, index) => (
                  <div key={`${file.name}-${index}`} className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="pr-3 text-[12px] text-[#111827] break-all sm:truncate">{file.name}</p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeAttachment(index);
                      }}
                      className="self-end text-[12px] font-semibold text-[#9CA3AF] hover:text-red-500 sm:self-auto"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SectionCard>

        {/* Agent Information */}
        <SectionCard title="Agent Information">
          <div>
            <Label>Choose type of agent information:</Label>
            <div className="flex flex-col gap-3 mt-3">
              <RadioButton name="agent-type" label="Your current user information" checked={form.agentType === "current"} onChange={() => set("agentType", "current")} />
              <RadioButton name="agent-type" label="Other contact" checked={form.agentType === "other"} onChange={() => set("agentType", "other")} />
            </div>
          </div>
          {form.agentType === "other" && (
            <div className="mt-6 rounded-2xl border border-[#F3F4F6] bg-[#F8FAFC] p-4 sm:p-6">
              <h3 className="text-[14px] font-bold text-[#111827] mb-4">Contact Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <Label>Full Name*</Label>
                  <Input placeholder="Contact person name" value={form.agentName} name="agentName" onChange={(e) => set("agentName", e.target.value)} />
                  <InlineError message={liveValidationErrors.agentName} />
                </div>
                <div>
                  <Label>Email*</Label>
                  <Input placeholder="email@example.com" type="email" value={form.agentEmail} name="agentEmail" onChange={(e) => set("agentEmail", e.target.value)} />
                  <InlineError message={liveValidationErrors.agentEmail} />
                </div>
                <div>
                  <Label>Phone Number 1* (10 digits)</Label>
                  <Input placeholder="10-digit number" value={form.agentPhone1} name="agentPhone1" maxLength={10} onChange={(e) => set("agentPhone1", sanitizePhoneNumber(e.target.value))} />
                  <InlineError message={liveValidationErrors.agentPhone1} />
                </div>
                <div>
                  <Label>Phone Number 2 (optional, 10 digits)</Label>
                  <Input placeholder="10-digit number" value={form.agentPhone2} name="agentPhone2" maxLength={10} onChange={(e) => set("agentPhone2", sanitizePhoneNumber(e.target.value))} />
                  <InlineError message={liveValidationErrors.agentPhone2} />
                </div>
              </div>
            </div>
          )}
        </SectionCard>

        {/* Bottom Actions */}
        <div className="mt-6 pb-8">
          <div className="mx-auto max-w-full rounded-2xl border border-[#E5E7EB] bg-white p-3 sm:max-w-[460px] sm:p-4">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || isPreparingPreview}
            className={`w-full bg-[#1A56DB] hover:bg-[#1546b3] text-white text-[13px] font-bold py-3.5 rounded-full transition-shadow shadow disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${isEditMode ? "" : "sm:w-[195px]"}`}
          >
            {isSubmitting ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />{submitStatusText || "Uploading..."}</> : isEditMode ? "Update Now" : "List Now"}
          </button>
          {!isEditMode && (
            <button
              type="button"
              disabled={isSubmitting || isPreparingPreview}
              onClick={handleSavePreview}
              className="w-full sm:w-[195px] bg-white border border-[#1A56DB] text-[#1A56DB] hover:bg-[#EFF6FF] text-[13px] font-bold py-3.5 rounded-full transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              aria-busy={isPreparingPreview}
            >
              {isPreparingPreview ? (
                <>
                  <div className="w-4 h-4 border-2 border-[#1A56DB]/30 border-t-[#1A56DB] rounded-full animate-spin" />
                  {previewStatusText || "Preparing Preview..."}
                </>
              ) : (
                "Save Draft & Preview"
              )}
            </button>
          )}
            </div>

            {isPreparingPreview && (
              <div
                className="mt-3 rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-3 py-3 text-center"
                aria-live="polite"
              >
                <p className="text-xs font-semibold text-[#1D4ED8]">
                  {previewStatusText === "Opening Preview..."
                    ? "Draft saved successfully. Preview page is opening now."
                    : "Saving your current draft and preparing the preview page."}
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#4B5563]">
                  Please wait a moment. You do not need to click the button again.
                </p>
              </div>
            )}

            {isEditMode && !isPreparingPreview && (
              <p className="mt-2 text-center text-[11px] font-medium text-[#6B7280]">
                You are editing an existing property. Changes will update this listing directly.
              </p>
            )}

            {!isPreparingPreview && !isEditMode && (
              <p className="mt-2 text-center text-[11px] font-medium text-[#6B7280]">
                Saves your current form to this browser, then opens the preview page.
              </p>
            )}

            {isSubmitting && (
              <p className="text-center text-[11px] text-[#B45309] font-semibold mt-2">
                Please do not refresh or go back until listing is successful.
              </p>
            )}
          </div>
        </div>

      </div>

      {/* Crop Modal */}
      {cropModalFile && (
        <CropModal
          isOpen={isCropModalOpen}
          imageFile={cropModalFile}
          targetRatio={cropMode === "thumbnail" ? THUMBNAIL_RATIO : 16 / 9}
          lockAspectRatio={cropMode === "thumbnail" || cropMode === "gallery"}
          onCropComplete={
            cropMode === "thumbnail"
              ? handleThumbnailCropComplete
              : cropMode === "gallery"
                ? handleGalleryCropComplete
                : cropMode === "floor"
                  ? handleFloorCropComplete
                  : handleTourCropComplete
          }
          onCancel={() => {
            setIsCropModalOpen(false);
            setCropModalFile(null);
            setGalleryCropIndex(null);
            setFloorCropIndex(null);
          }}
          title={
            cropMode === "thumbnail"
              ? "Crop Thumbnail Image to 4:3 Ratio"
              : cropMode === "gallery"
                ? "Crop Gallery Image to 16:9 Ratio"
                : cropMode === "floor"
                  ? "Crop Floor Plan Image (Free Ratio)"
                  : "Crop Virtual Tour Image (Free Ratio)"
          }
        />
      )}
    </div>
  </>
  );
}
