// ==========================================
// USER TYPES
// ==========================================
export type UserRole = "owner" | "agent" | "admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone_number?: string;
  profile_image_url?: string;
  bio?: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

// ==========================================
// PROPERTY TYPES
// ==========================================
export type PropertyType =
  | "apartment"
  | "villa"
  | "house"
  | "condo"
  | "retail"
  | "commercial";
export type PropertyStatus = "for_sale" | "for_rent";
export type PublishedStatus = "pending" | "approved" | "rejected" | "sold";

export interface PropertyImage {
  id: string;
  property_id: string;
  image_url: string;
  is_featured: boolean;
  order_index: number;
  created_at: string;
}

export interface PropertyAttachment {
  id: string;
  property_id: string;
  file_url: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  created_at: string;
}

export interface FloorPlan {
  floorName: string;
  floorPrice: string;
  floorPricePostfix: string;
  floorSize: string;
  floorSizePostfix: string;
  floorBedrooms: string;
  floorBathrooms: string;
  floorDescription: string;
  floorImageUrl?: string;
}

export interface AgentContact {
  name: string;
  email: string;
  phone1: string;
  phone2?: string;
}

export interface NearbyPlaces {
  school?: string;
  hospital?: string;
  university?: string;
  metro_station?: string;
  grocery_center?: string;
  gym_wellness?: string;
  market?: string;
  river?: string;
}

export interface Property {
  id: string;
  user_id: string;
  title: string;
  description: string;
  address: string;
  location: string;
  location_city?: string;
  location_locality?: string;
  zip_code?: string;
  country?: string;
  state?: string;
  property_type: PropertyType;
  status_type: PropertyStatus;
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
  amenities: string[];
  thumbnail_image_url: string;
  virtual_tour_type?: string;
  virtual_tour_data?: string;
  video_url?: string;
  floors?: FloorPlan[];
  agent_contact_type?: string;
  agent_contact?: AgentContact;
  nearby_places?: NearbyPlaces;
  published_status: PublishedStatus;
  is_featured: boolean;
  admin_notes?: string;
  approved_at?: string;
  approved_by?: string;
  created_at: string;
  updated_at: string;
  images?: PropertyImage[];
  attachments?: PropertyAttachment[];
  agent?: User;
}

// ==========================================
// CONTACT MESSAGE TYPES
// ==========================================
export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  property_id?: string;
  user_id?: string;
  status: "new" | "read" | "replied";
  created_at: string;
  updated_at: string;
}

// ==========================================
// PROPERTY REVIEW TYPES
// ==========================================
export interface PropertyReview {
  id: string;
  property_id: string;
  user_id: string;
  rating: number;
  review_text: string;
  created_at: string;
  updated_at: string;
  reviewer?: {
    id: string;
    full_name: string;
    email: string;
    profile_image_url?: string;
  };
  property?: {
    id: string;
    title: string;
    thumbnail_image_url: string;
  };
}

// ==========================================
// AUDIT LOG TYPES
// ==========================================
export interface AuditLog {
  id: string;
  admin_id: string;
  property_id: string;
  action: "approved" | "rejected" | "featured" | "unfeatured" | "deleted";
  reason?: string;
  created_at: string;
}

// ==========================================
// DASHBOARD STATS
// ==========================================
export interface DashboardStats {
  totalProperties: number;
  pendingProperties: number;
  approvedProperties: number;
  rejectedProperties: number;
  totalMessages: number;
  soldProperties: number;
  totalReviews: number;
  totalUsers: number;
}
