"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { Property } from "@/lib/types";

const buildFallbackAdminId = (adminEmail: string) =>
  `admin_${adminEmail.replace(/[^a-zA-Z0-9]/g, "_")}`;

async function resolveAdminUserId(): Promise<{ id: string } | null> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  if (!adminEmail) {
    return null;
  }

  const { data: existingAdmin } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("email", adminEmail)
    .maybeSingle();

  if (existingAdmin?.id) {
    return { id: existingAdmin.id };
  }

  const fallbackAdminId = buildFallbackAdminId(adminEmail);
  const { data: createdAdmin, error: upsertError } = await supabaseAdmin
    .from("users")
    .upsert(
      {
        id: fallbackAdminId,
        email: adminEmail,
        full_name: "Admin",
        role: "admin",
      },
      { onConflict: "id" }
    )
    .select("id")
    .single();

  if (upsertError || !createdAdmin) {
    return null;
  }

  return { id: createdAdmin.id };
}

/**
 * GET ALL PROPERTIES with pagination and filters
 */
export async function getAllProperties(
  page: number = 1,
  limit: number = 10,
  filters?: {
    status?: string;
    property_type?: string;
    search?: string;
    date?: string;
    user_id?: string;
  }
) {
  requireAdmin();

  let query = supabaseAdmin
    .from("properties")
    .select(
      `
      id, user_id, title, description, address, location, price,
      status_type, property_type, bedrooms, bathrooms, square_footage,
      thumbnail_image_url, published_status, is_featured, created_at, updated_at,
      agent:user_id(full_name, email, phone_number)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("published_status", filters.status);
  }

  if (filters?.property_type && filters.property_type !== "all") {
    query = query.eq("property_type", filters.property_type);
  }

  if (filters?.user_id) {
    query = query.eq("user_id", filters.user_id);
  }

  if (filters?.search) {
    query = query.or(
      `title.ilike.%${filters.search}%,address.ilike.%${filters.search}%,location.ilike.%${filters.search}%`
    );
  }

  if (filters?.date) {
    const startDate = new Date(filters.date);
    startDate.setUTCHours(0, 0, 0, 0);
    const endDate = new Date(filters.date);
    endDate.setUTCHours(23, 59, 59, 999);
    query = query.gte("created_at", startDate.toISOString());
    query = query.lte("created_at", endDate.toISOString());
  }

  const offset = (page - 1) * limit;
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;

  if (error) {
    console.error("Error fetching properties:", error);
    return { data: [], total: 0, page, limit, total_pages: 0 };
  }

  return {
    data: (data as unknown as Property[]) || [],
    total: count || 0,
    page,
    limit,
    total_pages: Math.ceil((count || 0) / limit),
  };
}

/**
 * GET ADMIN OWNED PROPERTIES
 */
export async function getAdminOwnedProperties() {
  requireAdmin();

  const adminUser = await resolveAdminUserId();
  if (!adminUser) {
    return { data: [], total: 0, page: 1, limit: 1000, total_pages: 0 };
  }

  return getAllProperties(1, 1000, { user_id: adminUser.id });
}

/**
 * GET SINGLE PROPERTY for details/editing
 */
export async function getPropertyById(
  propertyId: string
): Promise<Property | null> {
  requireAdmin();

  const { data, error } = await supabaseAdmin
    .from("properties")
    .select(
      `
      *,
      agent:user_id(id, full_name, email, phone_number, profile_image_url, bio, role),
      images:property_images(id, image_url, is_featured, order_index),
      attachments:property_attachments(id, file_url, file_name, mime_type, file_size_bytes, created_at)
    `
    )
    .eq("id", propertyId)
    .single();

  if (error || !data) {
    console.error("Error fetching property:", error);
    return null;
  }

  return data as unknown as Property;
}

/**
 * APPROVE PROPERTY
 */
export async function approveProperty(
  propertyId: string,
  adminNotes?: string
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const { error } = await supabaseAdmin
    .from("properties")
    .update({
      published_status: "approved",
      approved_at: new Date().toISOString(),
      admin_notes: adminNotes || null,
    })
    .eq("id", propertyId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true };
}

/**
 * REJECT PROPERTY
 */
export async function rejectProperty(
  propertyId: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const { error } = await supabaseAdmin
    .from("properties")
    .update({
      published_status: "rejected",
      admin_notes: reason,
    })
    .eq("id", propertyId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true };
}

/**
 * MARK AS SOLD PROPERTY
 */
export async function markAsSold(
  propertyId: string
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const { error } = await supabaseAdmin
    .from("properties")
    .update({
      published_status: "sold",
    })
    .eq("id", propertyId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true };
}

/**
 * MARK AS UNSOLD PROPERTY (move back to approved)
 */
export async function markAsUnsold(
  propertyId: string
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const { error } = await supabaseAdmin
    .from("properties")
    .update({
      published_status: "approved",
    })
    .eq("id", propertyId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true };
}

/**
 * DELETE PROPERTY
 */
export async function deleteProperty(
  propertyId: string
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const { error } = await supabaseAdmin
    .from("properties")
    .delete()
    .eq("id", propertyId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true };
}

/**
 * TOGGLE FEATURED STATUS
 */
export async function toggleFeatured(
  propertyId: string,
  isFeatured: boolean
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const { error } = await supabaseAdmin
    .from("properties")
    .update({ is_featured: isFeatured })
    .eq("id", propertyId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  return { success: true };
}

/**
 * CREATE PROPERTY (Admin posts as pending for manual approval)
 */
export async function createPropertyAdmin(payload: {
  title: string;
  description: string;
  address: string;
  location: string;
  zip_code?: string;
  country?: string;
  state?: string;
  property_type: string;
  status_type: string;
  price: number;
  unit_price?: string;
  before_price_label?: string;
  after_price_label?: string;
  bedrooms: number;
  bathrooms: number;
  square_footage: number;
  property_label?: string;
  land_area?: number;
  property_custom_id?: string;
  rooms?: number;
  garages?: number;
  garages_size?: number;
  year_built?: number;
  amenities?: string[];
  thumbnail_image_url: string;
  additional_image_urls?: string[];
  virtual_tour_type?: string;
  virtual_tour_data?: string;
  video_url?: string;
  agent_contact_type?: string;
  agent_contact?: {
    name: string;
    email: string;
    phone1: string;
    phone2?: string;
  };
  nearby_places?: Record<string, string>;
  floors?: any[];
  attachments?: {
    file_url: string;
    file_name: string;
    mime_type: string;
    file_size_bytes: number;
  }[];
}): Promise<{ success: boolean; error?: string; property_id?: string }> {
  requireAdmin();

  const adminUser = await resolveAdminUserId();
  if (!adminUser) {
    return {
      success: false,
      error: "Failed to resolve admin user entry. Please run admin bootstrap script.",
    };
  }

  const insertPayload = {
    user_id: adminUser.id,
    title: payload.title,
    description: payload.description,
    address: payload.address,
    location: payload.location,
    zip_code: payload.zip_code || null,
    country: payload.country || null,
    state: payload.state || null,
    property_type: payload.property_type,
    status_type: payload.status_type,
    price: payload.price,
    unit_price: payload.unit_price || "total",
    before_price_label: payload.before_price_label || "",
    after_price_label: payload.after_price_label || "",
    bedrooms: payload.bedrooms,
    bathrooms: payload.bathrooms,
    square_footage: payload.square_footage,
    property_label: payload.property_label || "",
    land_area: payload.land_area || 0,
    property_custom_id: payload.property_custom_id || null,
    rooms: payload.rooms || 0,
    garages: payload.garages || 0,
    garages_size: payload.garages_size || 0,
    year_built: payload.year_built || null,
    amenities: payload.amenities || [],
    thumbnail_image_url: payload.thumbnail_image_url,
    virtual_tour_type: payload.virtual_tour_type || "",
    virtual_tour_data: payload.virtual_tour_data || null,
    video_url: payload.video_url || null,
    floors: payload.floors || [],
    agent_contact_type: payload.agent_contact_type || "current",
    agent_contact: payload.agent_contact || null,
    nearby_places: payload.nearby_places || {},
    published_status: "pending",
    approved_at: null,
    approved_by: null,
  };

  const { data: property, error: insertError } = await supabaseAdmin
    .from("properties")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertError || !property) {
    return {
      success: false,
      error: insertError?.message || "Failed to create property",
    };
  }

  // Insert gallery images
  if (
    payload.additional_image_urls &&
    payload.additional_image_urls.length > 0
  ) {
    const imageInserts = payload.additional_image_urls.map((url, index) => ({
      property_id: property.id,
      image_url: url,
      is_featured: index === 0,
      order_index: index,
    }));

    const { error: imagesError } = await supabaseAdmin
      .from("property_images")
      .insert(imageInserts);

    if (imagesError) {
      // Rollback
      await supabaseAdmin.from("properties").delete().eq("id", property.id);
      return {
        success: false,
        error: "Failed to upload gallery images: " + imagesError.message,
      };
    }
  }

  // Insert attachments if any
  if (payload.attachments && payload.attachments.length > 0) {
    const attachmentsToInsert = payload.attachments.map((att) => ({
      property_id: property.id,
      file_url: att.file_url,
      file_name: att.file_name,
      mime_type: att.mime_type,
      file_size_bytes: att.file_size_bytes,
    }));
    await supabaseAdmin.from("property_attachments").insert(attachmentsToInsert);
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true, property_id: property.id };
}

/**
 * UPDATE PROPERTY
 */
export async function updatePropertyAdmin(
  propertyId: string,
  payload: any
): Promise<{ success: boolean; error?: string }> {
  requireAdmin();

  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  const assignIfDefined = (key: string, dbKey: string = key) => {
    if (payload[key] !== undefined) {
      updateData[dbKey] = payload[key];
    }
  };

  assignIfDefined("title");
  assignIfDefined("description");
  assignIfDefined("address");
  assignIfDefined("location");
  assignIfDefined("zip_code");
  assignIfDefined("country");
  assignIfDefined("state");
  assignIfDefined("property_type");
  assignIfDefined("status_type");
  assignIfDefined("price");
  assignIfDefined("unit_price");
  assignIfDefined("before_price_label");
  assignIfDefined("after_price_label");
  assignIfDefined("bedrooms");
  assignIfDefined("bathrooms");
  assignIfDefined("square_footage");
  assignIfDefined("property_label");
  assignIfDefined("land_area");
  assignIfDefined("property_custom_id");
  assignIfDefined("rooms");
  assignIfDefined("garages");
  assignIfDefined("garages_size");
  assignIfDefined("year_built");
  assignIfDefined("amenities");
  assignIfDefined("thumbnail_image_url");
  assignIfDefined("virtual_tour_type");
  assignIfDefined("virtual_tour_data");
  assignIfDefined("video_url");
  assignIfDefined("floors");
  assignIfDefined("agent_contact_type");
  assignIfDefined("nearby_places");

  if (payload.agent_contact_type === "current") {
    updateData.agent_contact = null;
  } else {
    assignIfDefined("agent_contact");
  }

  const { error: updateError } = await supabaseAdmin
    .from("properties")
    .update(updateData)
    .eq("id", propertyId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  if (Array.isArray(payload.additional_image_urls)) {
    const imageUrls = payload.additional_image_urls
      .map((url: any) => url?.trim())
      .filter((url: any) => Boolean(url));

    const { error: deleteImagesError } = await supabaseAdmin
      .from("property_images")
      .delete()
      .eq("property_id", propertyId);

    if (deleteImagesError) {
      return { success: false, error: deleteImagesError.message };
    }

    if (imageUrls.length > 0) {
      const imageInserts = imageUrls.map((imageUrl: any, index: any) => ({
        property_id: propertyId,
        image_url: imageUrl,
        is_featured: index === 0,
        order_index: index,
      }));

      const { error: imagesInsertError } = await supabaseAdmin
        .from("property_images")
        .insert(imageInserts);

      if (imagesInsertError) {
        return { success: false, error: imagesInsertError.message };
      }
    }
  }

  if (Array.isArray(payload.attachments)) {
    const sanitizedAttachments = payload.attachments.filter(
      (item: any) =>
        Boolean(item?.file_url) &&
        Boolean(item?.file_name) &&
        Boolean(item?.mime_type) &&
        Number(item?.file_size_bytes) > 0
    );

    const { error: deleteAttachmentsError } = await supabaseAdmin
      .from("property_attachments")
      .delete()
      .eq("property_id", propertyId);

    if (deleteAttachmentsError) {
      return { success: false, error: deleteAttachmentsError.message };
    }

    if (sanitizedAttachments.length > 0) {
      const attachmentInserts = sanitizedAttachments.map((attachment: any) => ({
        property_id: propertyId,
        file_url: attachment.file_url,
        file_name: attachment.file_name,
        mime_type: attachment.mime_type,
        file_size_bytes: attachment.file_size_bytes,
      }));

      const { error: attachmentsInsertError } = await supabaseAdmin
        .from("property_attachments")
        .insert(attachmentInserts);

      if (attachmentsInsertError) {
        return { success: false, error: attachmentsInsertError.message };
      }
    }
  }

  revalidatePath("/properties");
  revalidatePath("/my-properties");
  revalidatePath("/");
  return { success: true };
}
