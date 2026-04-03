type DraftMediaPayload = {
  thumbnailFile: File | null;
  galleryFiles: File[];
  tourFile?: File | null;
  floorFiles?: Array<File | null>;
  attachmentFiles?: File[];
};

type StoredDraftMedia = {
  thumbnailBlob: Blob | null;
  galleryBlobs: Blob[];
  tourBlob: Blob | null;
  floorBlobs: Array<Blob | null>;
  attachmentBlobs: Blob[];
  updatedAt: number;
};

const DB_NAME = "bosundhara-realestate";
const DB_VERSION = 1;
const STORE_NAME = "draftMedia";
const DRAFT_MEDIA_KEY = "post-property";

function openDraftMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is unavailable."));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error || new Error("Failed to open IndexedDB."));

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
  });
}

export async function savePropertyDraftMedia(payload: DraftMediaPayload): Promise<void> {
  const db = await openDraftMediaDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const value: StoredDraftMedia = {
        thumbnailBlob: payload.thumbnailFile,
        galleryBlobs: payload.galleryFiles,
        tourBlob: payload.tourFile ?? null,
        floorBlobs: payload.floorFiles ?? [],
        attachmentBlobs: payload.attachmentFiles ?? [],
        updatedAt: Date.now(),
      };

      const request = store.put(value, DRAFT_MEDIA_KEY);

      request.onerror = () => reject(request.error || new Error("Failed to save draft media."));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Failed to save draft media."));
      tx.onabort = () => reject(tx.error || new Error("Draft media save transaction aborted."));
    });
  } finally {
    db.close();
  }
}

export async function loadPropertyDraftMedia(): Promise<StoredDraftMedia | null> {
  const db = await openDraftMediaDb();

  try {
    return await new Promise<StoredDraftMedia | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(DRAFT_MEDIA_KEY);

      request.onsuccess = () => {
        const result = request.result as Partial<StoredDraftMedia> | undefined;
        if (!result) {
          resolve(null);
          return;
        }

        resolve({
          thumbnailBlob: result.thumbnailBlob ?? null,
          galleryBlobs: Array.isArray(result.galleryBlobs) ? result.galleryBlobs : [],
          tourBlob: result.tourBlob ?? null,
          floorBlobs: Array.isArray(result.floorBlobs) ? result.floorBlobs : [],
          attachmentBlobs: Array.isArray(result.attachmentBlobs) ? result.attachmentBlobs : [],
          updatedAt: typeof result.updatedAt === "number" ? result.updatedAt : Date.now(),
        });
      };

      request.onerror = () => reject(request.error || new Error("Failed to load draft media."));
    });
  } finally {
    db.close();
  }
}

export async function clearPropertyDraftMedia(): Promise<void> {
  const db = await openDraftMediaDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.delete(DRAFT_MEDIA_KEY);

      request.onerror = () => reject(request.error || new Error("Failed to clear draft media."));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Failed to clear draft media."));
      tx.onabort = () => reject(tx.error || new Error("Draft media clear transaction aborted."));
    });
  } finally {
    db.close();
  }
}

export type { StoredDraftMedia };
