const ADMIN_STORAGE_API_ROUTE = '/api/admin/storage';

export const IMAGE_MAX_SIZE_MB = 5;
export const ATTACHMENT_MAX_SIZE_MB = 10;
export const MAX_PROPERTY_ATTACHMENTS = 2;
export const REQUIRED_MEDIA_WIDTH = 1920;
export const REQUIRED_MEDIA_HEIGHT = 1080;
export const REQUIRED_MEDIA_ASPECT_RATIO = REQUIRED_MEDIA_WIDTH / REQUIRED_MEDIA_HEIGHT;

let lastStorageUploadError: string | null = null;

const normalizeStorageErrorMessage = (error: unknown): string => {
  if (error && typeof error === 'object') {
    const maybeMessage = 'message' in error ? (error as { message?: unknown }).message : undefined;
    if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
      return maybeMessage;
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  return 'Unknown storage error';
};

const getApiErrorMessage = async (response: Response): Promise<string> => {
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload?.error?.trim()) {
      return payload.error;
    }
  } catch {
    // Ignore JSON parse errors and fallback below.
  }

  return `Request failed with status ${response.status}`;
};

export const getLastStorageUploadError = (): string | null => lastStorageUploadError;

/**
 * Validate image file: format, size, and dimensions
 * Returns { valid: boolean; error?: string }
 */
export const validateImageFile = async (
  file: File,
  options?: {
    maxSizeMB?: number;
    allowedFormats?: string[];
    minWidth?: number;
    minHeight?: number;
  }
): Promise<{ valid: boolean; error?: string }> => {
  const maxSizeMB = options?.maxSizeMB || IMAGE_MAX_SIZE_MB;
  const allowedFormats = options?.allowedFormats || ['image/jpeg', 'image/png', 'image/webp'];
  const minWidth = options?.minWidth || REQUIRED_MEDIA_WIDTH;
  const minHeight = options?.minHeight || REQUIRED_MEDIA_HEIGHT;

  // Check file type
  if (!allowedFormats.includes(file.type)) {
    return {
      valid: false,
      error: `Invalid image format. Allowed: ${allowedFormats.map((f) => f.split('/')[1]).join(', ').toUpperCase()}`,
    };
  }

  // Check file size
  const fileSizeMB = file.size / (1024 * 1024);
  if (fileSizeMB > maxSizeMB) {
    return {
      valid: false,
      error: `Image size must be under ${maxSizeMB}MB. Your file is ${fileSizeMB.toFixed(2)}MB`,
    };
  }

  // Check image dimensions
  try {
    const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        resolve({ width: img.width, height: img.height });
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = URL.createObjectURL(file);
    });

    if (dimensions.width < minWidth || dimensions.height < minHeight) {
      return {
        valid: false,
        error: `Image dimensions must be at least ${minWidth}x${minHeight}px. Your image is ${dimensions.width}x${dimensions.height}px`,
      };
    }

    return { valid: true };
  } catch {
    return {
      valid: false,
      error: 'Failed to validate image dimensions',
    };
  }
};

/**
 * Upload file to Supabase Storage
 */
export const uploadFileToStorage = async (
  file: File,
  bucket: string,
  folder: string
): Promise<string | null> => {
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('bucket', bucket);
    formData.append('folder', folder);

    const response = await fetch(ADMIN_STORAGE_API_ROUTE, {
      method: 'POST',
      body: formData,
      credentials: 'include',
    });

    if (!response.ok) {
      lastStorageUploadError = await getApiErrorMessage(response);
      console.error('Upload error:', {
        bucket,
        folder,
        message: lastStorageUploadError,
      });
      return null;
    }

    const payload = (await response.json()) as { publicUrl?: string };
    if (!payload?.publicUrl) {
      lastStorageUploadError = 'Upload succeeded but public URL could not be generated';
      return null;
    }

    lastStorageUploadError = null;
    return payload.publicUrl;
  } catch (error) {
    lastStorageUploadError = normalizeStorageErrorMessage(error);
    console.error('Error uploading file:', {
      bucket,
      folder,
      message: lastStorageUploadError,
      error,
    });
    return null;
  }
};

/**
 * Delete file from Supabase Storage
 */
export const deleteFileFromStorage = async (
  filePath: string,
  bucket: string
): Promise<boolean> => {
  try {
    const response = await fetch(ADMIN_STORAGE_API_ROUTE, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ bucket, paths: [filePath] }),
      credentials: 'include',
    });

    if (!response.ok) {
      console.error('Delete error:', await getApiErrorMessage(response));
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error deleting file:', error);
    return false;
  }
};

/**
 * Convert Supabase public URL to storage object path for a given bucket.
 */
export const getStoragePathFromPublicUrl = (publicUrl: string, bucket: string): string | null => {
  try {
    const parsed = new URL(publicUrl);
    const marker = `/storage/v1/object/public/${bucket}/`;
    const markerIndex = parsed.pathname.indexOf(marker);

    if (markerIndex === -1) {
      return null;
    }

    const rawPath = parsed.pathname.slice(markerIndex + marker.length);
    if (!rawPath) {
      return null;
    }

    return decodeURIComponent(rawPath);
  } catch {
    return null;
  }
};

/**
 * Best-effort cleanup for uploaded public URLs.
 */
export const deletePublicUrlsFromStorage = async (
  publicUrls: string[],
  bucket: string
): Promise<void> => {
  if (!publicUrls.length) {
    return;
  }

  const uniquePaths = Array.from(new Set(
    publicUrls
      .map((url) => getStoragePathFromPublicUrl(url, bucket))
      .filter((path): path is string => Boolean(path))
  ));

  if (!uniquePaths.length) {
    return;
  }

  try {
    const response = await fetch(ADMIN_STORAGE_API_ROUTE, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ bucket, paths: uniquePaths }),
      credentials: 'include',
    });

    if (!response.ok) {
      console.error('Cleanup remove error:', await getApiErrorMessage(response));
    }
  } catch (error) {
    console.error('Cleanup remove exception:', error);
  }
};

/**
 * Get file size in MB
 */
export const getFileSizeInMB = (file: File): number => {
  return file.size / (1024 * 1024);
};

export const validateImageAspectRatio = async (
  file: File,
  expectedRatio: number = REQUIRED_MEDIA_ASPECT_RATIO,
  tolerance: number = 0.015,
  ratioLabel: string = '16:9',
  recommendedSize: string = `${REQUIRED_MEDIA_WIDTH}x${REQUIRED_MEDIA_HEIGHT}`
): Promise<{ valid: boolean; error?: string }> => {
  try {
    const objectUrl = URL.createObjectURL(file);
    const result = await new Promise<{ valid: boolean; error?: string }>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / img.height;
        const roundedRatio = ratio.toFixed(2);
        URL.revokeObjectURL(objectUrl);
        if (Math.abs(ratio - expectedRatio) > tolerance) {
          resolve({
            valid: false,
            error: `Image must use a ${ratioLabel} ratio (recommended ${recommendedSize}). Current ratio: ${roundedRatio}:1.`,
          });
          return;
        }
        resolve({ valid: true });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve({ valid: false, error: 'Unable to read image dimensions. Please upload another file.' });
      };
      img.src = objectUrl;
    });

    return result;
  } catch {
    return { valid: false, error: 'Unable to validate image ratio. Please try another image.' };
  }
};

/**
 * Validate property image file (for main listing images)
 * Max 5MB, must be JPEG/PNG/WebP
 */
export const validatePropertyImage = (file: File): { valid: boolean; error?: string } => {
  const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const maxSizeMB = IMAGE_MAX_SIZE_MB;

  if (!validTypes.includes(file.type)) {
    return { valid: false, error: 'Only JPEG, PNG, and WebP images are allowed.' };
  }

  if (getFileSizeInMB(file) > maxSizeMB) {
    return { valid: false, error: `Image must be less than ${maxSizeMB}MB. Current: ${getFileSizeInMB(file).toFixed(1)}MB` };
  }

  return { valid: true };
};

/**
 * Validate floor plan image file
 * Max 5MB, must be JPEG/PNG/WebP
 */
export const validateFloorImage = (file: File): { valid: boolean; error?: string } => {
  const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const maxSizeMB = IMAGE_MAX_SIZE_MB;

  if (!validTypes.includes(file.type)) {
    return { valid: false, error: 'Only JPEG, PNG, and WebP images are allowed.' };
  }

  if (getFileSizeInMB(file) > maxSizeMB) {
    return { valid: false, error: `Floor image must be less than ${maxSizeMB}MB.` };
  }

  return { valid: true };
};

/**
 * Validate virtual tour 360 image
 * Max 5MB, must be JPEG/PNG/WebP
 */
export const validateTourImage = (file: File): { valid: boolean; error?: string } => {
  const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const maxSizeMB = IMAGE_MAX_SIZE_MB;

  if (!validTypes.includes(file.type)) {
    return { valid: false, error: 'Only JPEG, PNG, and WebP images are allowed.' };
  }

  if (getFileSizeInMB(file) > maxSizeMB) {
    return { valid: false, error: `Tour image must be less than ${maxSizeMB}MB.` };
  }

  return { valid: true };
};

/**
 * Validate optional property attachments
 * Max 10MB, PDF/DOC/DOCX only
 */
export const validatePropertyAttachment = (file: File): { valid: boolean; error?: string } => {
  const validTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

  if (!validTypes.includes(file.type)) {
    return { valid: false, error: 'Only PDF, DOC, and DOCX files are allowed.' };
  }

  if (getFileSizeInMB(file) > ATTACHMENT_MAX_SIZE_MB) {
    return {
      valid: false,
      error: `Attachment must be less than ${ATTACHMENT_MAX_SIZE_MB}MB.`,
    };
  }

  return { valid: true };
};

/**
 * Legacy validate image file (backward compat)
 */
export const isValidImageFile = (file: File): boolean => {
  const result = validatePropertyImage(file);
  if (!result.valid) throw new Error(result.error);
  return true;
};

/**
 * Batch upload images with validation
 */
export const uploadMultipleImages = async (
  files: File[],
  bucket: string,
  folder: string
): Promise<string[]> => {
  const uploadTasks = files.map(async (file) => {
    const validation = validatePropertyImage(file);
    if (!validation.valid) {
      return null;
    }

    const url = await uploadFileToStorage(file, bucket, folder);
    return url || null;
  });

  const urls = await Promise.all(uploadTasks);
  return urls.filter((url): url is string => Boolean(url));
};

/**
 * Count words in a string
 */
export const countWords = (text: string): number => {
  return text.trim().split(/\s+/).filter(Boolean).length;
};

/**
 * Validate YouTube or Google Drive URL
 */
export const isValidVideoUrl = (url: string): boolean => {
  if (!url) return true; // empty is valid (optional field)
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be') {
      return parsed.pathname.length > 1;
    }

    if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
      return (
        parsed.pathname === '/watch' ||
        parsed.pathname.startsWith('/shorts/') ||
        parsed.pathname.startsWith('/embed/')
      );
    }

    if (host === 'drive.google.com') {
      return parsed.pathname.startsWith('/file/') || parsed.pathname.startsWith('/open');
    }

    return false;
  } catch {
    return false;
  }
};

/**
 * Format price for display
 */
export const formatPrice = (price: number, type: 'for_sale' | 'for_rent'): string => {
  const formatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

  const formatted = formatter.format(price);
  return type === 'for_rent' ? `${formatted}/month` : formatted;
};

/**
 * Format date
 */
export const formatDate = (date: string | Date): string => {
  const d = new Date(date);
  return d.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

/**
 * Format date and time
 */
export const formatDateTime = (date: string | Date): string => {
  const d = new Date(date);
  return d.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const capitalize = (str: string): string => {
  return str.charAt(0).toUpperCase() + str.slice(1).replace(/_/g, " ");
};

export const truncate = (str: string, length: number): string => {
  if (str.length <= length) return str;
  return str.slice(0, length) + "...";
};

export const timeAgo = (date: string | Date): string => {
  const now = new Date();
  const d = new Date(date);
  const diff = now.getTime() - d.getTime();

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 30) return formatDate(date);
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return "Just now";
};

export const getStatusColor = (
  status: string
): { bg: string; text: string; dot: string } => {
  switch (status) {
    case "approved":
      return { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" };
    case "pending":
      return { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" };
    case "rejected":
      return { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500" };
    case "sold":
      return { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" };
    default:
      return { bg: "bg-gray-50", text: "text-gray-600", dot: "bg-gray-400" };
  }
};
