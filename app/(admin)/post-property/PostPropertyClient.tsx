"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  DollarSign,
  Bed,
  Bath,
  Square,
  Car,
  Calendar,
  Tag,
  Image as ImageIcon,
  Upload,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";
import { createPropertyAdmin } from "@/app/actions/properties";

const PROPERTY_TYPES = [
  { value: "apartment", label: "Apartment" },
  { value: "villa", label: "Villa" },
  { value: "house", label: "House" },
  { value: "condo", label: "Condo" },
  { value: "retail", label: "Retail" },
  { value: "commercial", label: "Commercial" },
];

const STATUS_TYPES = [
  { value: "for_sale", label: "For Sale" },
  { value: "for_rent", label: "For Rent" },
];

const AMENITIES_OPTIONS = [
  "Air Conditioning",
  "Heating",
  "Laundry",
  "Washer",
  "Dryer",
  "WiFi",
  "Parking",
  "Swimming Pool",
  "Gym",
  "Elevator",
  "Security",
  "CCTV",
  "Garden",
  "Balcony",
  "Pet Friendly",
  "Furnished",
  "Storage Room",
  "Terrace",
  "Fire Alarm",
  "Intercom",
];

const PROPERTY_LABELS = [
  { value: "", label: "None" },
  { value: "hot", label: "Hot" },
  { value: "new", label: "New" },
  { value: "featured", label: "Featured" },
];

type FormData = {
  title: string;
  description: string;
  address: string;
  location: string;
  zip_code: string;
  country: string;
  state: string;
  property_type: string;
  status_type: string;
  price: string;
  unit_price: string;
  before_price_label: string;
  after_price_label: string;
  bedrooms: string;
  bathrooms: string;
  square_footage: string;
  property_label: string;
  land_area: string;
  property_custom_id: string;
  rooms: string;
  garages: string;
  garages_size: string;
  year_built: string;
  amenities: string[];
  thumbnail_image_url: string;
  video_url: string;
  nearby_places: Record<string, string>;
};

const defaultForm: FormData = {
  title: "",
  description: "",
  address: "",
  location: "",
  zip_code: "",
  country: "India",
  state: "",
  property_type: "apartment",
  status_type: "for_sale",
  price: "",
  unit_price: "total",
  before_price_label: "",
  after_price_label: "",
  bedrooms: "",
  bathrooms: "",
  square_footage: "",
  property_label: "",
  land_area: "",
  property_custom_id: "",
  rooms: "",
  garages: "",
  garages_size: "",
  year_built: "",
  amenities: [],
  thumbnail_image_url: "",
  video_url: "",
  nearby_places: {},
};

export default function PostPropertyClient() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormData>(defaultForm);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const totalSteps = 3;

  const update = (key: keyof FormData, value: any) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const toggleAmenity = (amenity: string) => {
    setForm((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(amenity)
        ? prev.amenities.filter((a) => a !== amenity)
        : [...prev.amenities, amenity],
    }));
  };

  const validateStep = (s: number): boolean => {
    const errs: Record<string, string> = {};

    if (s === 1) {
      if (!form.title || form.title.length < 5)
        errs.title = "Title must be at least 5 characters";
      if (!form.description || form.description.length < 20)
        errs.description = "Description must be at least 20 characters";
      if (!form.address) errs.address = "Address is required";
      if (!form.location) errs.location = "Location is required";
    }

    if (s === 2) {
      if (!form.price || Number(form.price) <= 0)
        errs.price = "Valid price is required";
      if (!form.bedrooms || Number(form.bedrooms) < 0)
        errs.bedrooms = "Bedrooms is required";
      if (!form.bathrooms || Number(form.bathrooms) < 0)
        errs.bathrooms = "Bathrooms is required";
      if (!form.square_footage || Number(form.square_footage) <= 0)
        errs.square_footage = "Square footage is required";
    }

    if (s === 3) {
      if (!form.thumbnail_image_url)
        errs.thumbnail_image_url = "Thumbnail image URL is required";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const nextStep = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(prev + 1, totalSteps));
    }
  };

  const prevStep = () => setStep((prev) => Math.max(prev - 1, 1));

  const handleSubmit = () => {
    if (!validateStep(step)) return;

    startTransition(async () => {
      const result = await createPropertyAdmin({
        title: form.title,
        description: form.description,
        address: form.address,
        location: form.location,
        zip_code: form.zip_code || undefined,
        country: form.country || undefined,
        state: form.state || undefined,
        property_type: form.property_type,
        status_type: form.status_type,
        price: Number(form.price),
        unit_price: form.unit_price || undefined,
        before_price_label: form.before_price_label || undefined,
        after_price_label: form.after_price_label || undefined,
        bedrooms: Number(form.bedrooms) || 0,
        bathrooms: Number(form.bathrooms) || 0,
        square_footage: Number(form.square_footage),
        property_label: form.property_label || undefined,
        land_area: Number(form.land_area) || undefined,
        property_custom_id: form.property_custom_id || undefined,
        rooms: Number(form.rooms) || undefined,
        garages: Number(form.garages) || undefined,
        garages_size: Number(form.garages_size) || undefined,
        year_built: Number(form.year_built) || undefined,
        amenities: form.amenities,
        thumbnail_image_url: form.thumbnail_image_url,
        video_url: form.video_url || undefined,
        nearby_places: form.nearby_places,
      });

      if (result.success) {
        toast.success("Property published successfully!");
        router.push("/properties");
      } else {
        toast.error(result.error || "Failed to create property");
      }
    });
  };

  const renderInput = (
    label: string,
    key: keyof FormData,
    type: string = "text",
    placeholder?: string,
    icon?: React.ReactNode
  ) => (
    <div>
      <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
        {label}
      </label>
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
            {icon}
          </div>
        )}
        <input
          type={type}
          value={form[key] as string}
          onChange={(e) => update(key, e.target.value)}
          placeholder={placeholder || label}
          className={`w-full border rounded-lg py-2.5 text-sm transition-colors ${
            icon ? "pl-10 pr-4" : "px-4"
          } ${
            errors[key]
              ? "border-red-300 bg-red-50/50"
              : "border-slate-200 bg-white"
          }`}
        />
      </div>
      {errors[key] && (
        <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" /> {errors[key]}
        </p>
      )}
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Post Property</h1>
          <p className="text-sm text-slate-500 mt-1">
            Add a new property listing (auto-approved)
          </p>
        </div>
      </div>

      {/* Step Indicator */}
      <div className="admin-card p-4">
        <div className="flex items-center justify-between">
          {[
            { num: 1, label: "Basic Info" },
            { num: 2, label: "Details & Amenities" },
            { num: 3, label: "Media & Submit" },
          ].map((s, i) => (
            <div key={s.num} className="flex items-center flex-1">
              <div
                className={`flex items-center gap-2 ${
                  step >= s.num ? "text-blue-600" : "text-slate-300"
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                    step > s.num
                      ? "bg-blue-600 text-white"
                      : step === s.num
                        ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                        : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {step > s.num ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    s.num
                  )}
                </div>
                <span
                  className={`text-xs font-medium hidden sm:block ${
                    step >= s.num ? "text-slate-700" : "text-slate-400"
                  }`}
                >
                  {s.label}
                </span>
              </div>
              {i < 2 && (
                <div
                  className={`flex-1 h-0.5 mx-3 rounded-full transition-colors ${
                    step > s.num ? "bg-blue-600" : "bg-slate-100"
                  }`}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Form */}
      <div className="admin-card p-6 animate-fade-slide-up">
        {/* Step 1: Basic Info */}
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-base font-semibold text-slate-800 mb-4">
              Basic Information
            </h2>

            {renderInput("Property Title", "title", "text", "e.g. Gorgeous Apartment Building", <Tag className="w-4 h-4" />)}

            <div>
              <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                Description
              </label>
              <textarea
                value={form.description}
                onChange={(e) => update("description", e.target.value)}
                placeholder="Detailed property description (min 20 chars)..."
                rows={4}
                className={`w-full border rounded-lg px-4 py-2.5 text-sm resize-none ${
                  errors.description
                    ? "border-red-300 bg-red-50/50"
                    : "border-slate-200 bg-white"
                }`}
              />
              <div className="flex justify-between mt-1">
                {errors.description ? (
                  <p className="text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> {errors.description}
                  </p>
                ) : (
                  <span />
                )}
                <span className="text-xs text-slate-400">
                  {form.description.length}/1500
                </span>
              </div>
            </div>

            {renderInput("Address", "address", "text", "Full address", <MapPin className="w-4 h-4" />)}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput("Location / City", "location", "text", "e.g. Kolkata")}
              {renderInput("State", "state", "text", "e.g. West Bengal")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {renderInput("Country", "country", "text", "e.g. India")}
              {renderInput("Zip / Pin Code", "zip_code", "text", "e.g. 700001")}
              {renderInput("Property ID (Optional)", "property_custom_id")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                  Property Type
                </label>
                <select
                  value={form.property_type}
                  onChange={(e) => update("property_type", e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm bg-white"
                >
                  {PROPERTY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                  Status
                </label>
                <select
                  value={form.status_type}
                  onChange={(e) => update("status_type", e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm bg-white"
                >
                  {STATUS_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Details */}
        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-base font-semibold text-slate-800 mb-4">
              Property Details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {renderInput("Price (₹)", "price", "number", "e.g. 5000000", <DollarSign className="w-4 h-4" />)}
              <div>
                <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                  Price Unit
                </label>
                <select
                  value={form.unit_price}
                  onChange={(e) => update("unit_price", e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm bg-white"
                >
                  <option value="total">Total</option>
                  <option value="per_sqft">Per Sqft</option>
                  <option value="per_month">Per Month</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                  Label
                </label>
                <select
                  value={form.property_label}
                  onChange={(e) => update("property_label", e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm bg-white"
                >
                  {PROPERTY_LABELS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {renderInput("Bedrooms", "bedrooms", "number", "0", <Bed className="w-4 h-4" />)}
              {renderInput("Bathrooms", "bathrooms", "number", "0", <Bath className="w-4 h-4" />)}
              {renderInput("Sqft", "square_footage", "number", "0", <Square className="w-4 h-4" />)}
              {renderInput("Rooms", "rooms", "number", "0")}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {renderInput("Land Area", "land_area", "number", "0")}
              {renderInput("Garages", "garages", "number", "0", <Car className="w-4 h-4" />)}
              {renderInput("Garage Size", "garages_size", "number", "0")}
              {renderInput("Year Built", "year_built", "number", "2024", <Calendar className="w-4 h-4" />)}
            </div>

            {/* Amenities */}
            <div>
              <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">
                Amenities
              </label>
              <div className="flex flex-wrap gap-2">
                {AMENITIES_OPTIONS.map((amenity) => (
                  <button
                    key={amenity}
                    type="button"
                    onClick={() => toggleAmenity(amenity)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      form.amenities.includes(amenity)
                        ? "bg-blue-600 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {amenity}
                  </button>
                ))}
              </div>
            </div>

            {/* Nearby Places */}
            <div>
              <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">
                Nearby Places (Distance)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  "school",
                  "hospital",
                  "university",
                  "metro_station",
                  "grocery_center",
                  "gym_wellness",
                  "market",
                  "river",
                ].map((place) => (
                  <div key={place} className="flex items-center gap-2">
                    <label className="text-xs text-slate-500 capitalize w-28 flex-shrink-0">
                      {place.replace(/_/g, " ")}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 1.2 km"
                      value={form.nearby_places[place] || ""}
                      onChange={(e) =>
                        update("nearby_places", {
                          ...form.nearby_places,
                          [place]: e.target.value,
                        })
                      }
                      className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Media */}
        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-base font-semibold text-slate-800 mb-4">
              Media & Publish
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                Thumbnail Image URL *
              </label>
              <p className="text-xs text-slate-400 mb-2">
                Paste the Supabase Storage public URL for the property thumbnail
              </p>
              <div className="relative">
                <ImageIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="url"
                  value={form.thumbnail_image_url}
                  onChange={(e) => update("thumbnail_image_url", e.target.value)}
                  placeholder="https://your-supabase-url.supabase.co/storage/v1/object/public/..."
                  className={`w-full pl-10 pr-4 py-2.5 border rounded-lg text-sm ${
                    errors.thumbnail_image_url
                      ? "border-red-300 bg-red-50/50"
                      : "border-slate-200 bg-white"
                  }`}
                />
              </div>
              {errors.thumbnail_image_url && (
                <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />{" "}
                  {errors.thumbnail_image_url}
                </p>
              )}

              {/* Preview */}
              {form.thumbnail_image_url && (
                <div className="mt-3 relative w-full max-w-sm aspect-video rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                  <img
                    src={form.thumbnail_image_url}
                    alt="Thumbnail preview"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
              )}
            </div>

            {renderInput(
              "Video URL (Optional)",
              "video_url",
              "url",
              "YouTube or Google Drive link"
            )}

            {/* Summary */}
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-100">
              <h3 className="text-sm font-semibold text-blue-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Ready to Publish
              </h3>
              <p className="text-xs text-blue-600 mt-1">
                This property will be published immediately as{" "}
                <strong>approved</strong>. It will be visible on the main
                website right away.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-blue-700">
                <p>
                  <strong>Title:</strong> {form.title || "—"}
                </p>
                <p>
                  <strong>Price:</strong>{" "}
                  {form.price
                    ? `₹${Number(form.price).toLocaleString("en-IN")}`
                    : "—"}
                </p>
                <p>
                  <strong>Location:</strong> {form.location || "—"}
                </p>
                <p>
                  <strong>Type:</strong>{" "}
                  {PROPERTY_TYPES.find((t) => t.value === form.property_type)
                    ?.label || "—"}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between mt-8 pt-5 border-t border-slate-100">
          <button
            onClick={prevStep}
            disabled={step === 1}
            className="btn-secondary disabled:opacity-30"
          >
            <ArrowLeft className="w-4 h-4" /> Previous
          </button>

          {step < totalSteps ? (
            <button onClick={nextStep} className="btn-primary">
              Next <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isPending}
              className="btn-primary"
            >
              {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Publishing...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" /> Publish Property
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
