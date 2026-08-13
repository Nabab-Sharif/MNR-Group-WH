// File validation utilities for secure uploads

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

// Allowed MIME types by category
const ALLOWED_TYPES = {
  profile: ["image/jpeg", "image/png", "image/gif", "image/webp"],
  chat: [
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "application/pdf",
    "text/plain",
  ],
  voice: ["audio/webm", "audio/ogg", "audio/wav", "audio/mp3", "audio/mpeg"],
};

// Size limits in bytes
const SIZE_LIMITS = {
  profile: 5 * 1024 * 1024, // 5MB for profile pictures
  chat: 10 * 1024 * 1024, // 10MB for chat files
  voice: 25 * 1024 * 1024, // 25MB for voice messages
};

// File extension whitelist
const ALLOWED_EXTENSIONS = {
  profile: ["jpg", "jpeg", "png", "gif", "webp"],
  chat: ["jpg", "jpeg", "png", "gif", "webp", "pdf", "txt"],
  voice: ["webm", "ogg", "wav", "mp3"],
};

export const validateFile = (
  file: File,
  category: "profile" | "chat" | "voice",
): FileValidationResult => {
  // Check file size
  const maxSize = SIZE_LIMITS[category];
  if (file.size > maxSize) {
    const sizeMB = Math.round(maxSize / (1024 * 1024));
    return {
      valid: false,
      error: `File too large. Maximum size is ${sizeMB}MB.`,
    };
  }

  // Check MIME type
  const allowedTypes = ALLOWED_TYPES[category];
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: `Invalid file type. Allowed types: ${allowedTypes.join(", ")}`,
    };
  }

  // Check file extension
  const extension = file.name.split(".").pop()?.toLowerCase();
  const allowedExtensions = ALLOWED_EXTENSIONS[category];
  if (!extension || !allowedExtensions.includes(extension)) {
    return {
      valid: false,
      error: `Invalid file extension. Allowed extensions: ${allowedExtensions.join(", ")}`,
    };
  }

  // Check for double extensions (potential bypass attempt)
  const nameParts = file.name.split(".");
  if (nameParts.length > 2) {
    const suspiciousExtensions = [
      "exe",
      "bat",
      "cmd",
      "sh",
      "php",
      "js",
      "html",
      "htm",
    ];
    for (const part of nameParts.slice(0, -1)) {
      if (suspiciousExtensions.includes(part.toLowerCase())) {
        return {
          valid: false,
          error: "Suspicious file name detected.",
        };
      }
    }
  }

  return { valid: true };
};

// Sanitize filename to prevent path traversal
export const sanitizeFilename = (filename: string): string => {
  // Remove path separators and null bytes
  return filename
    .replace(/[/\\]/g, "_")
    .replace(/\0/g, "")
    .replace(/\.\./g, "_")
    .trim();
};

// Generate safe file path for uploads
export const generateSafeFilePath = (
  userId: string,
  filename: string,
  category: "profile" | "chat" | "voice",
): string => {
  const sanitized = sanitizeFilename(filename);
  const timestamp = Date.now();
  const extension = sanitized.split(".").pop()?.toLowerCase() || "bin";

  switch (category) {
    case "profile":
      return `${userId}.${extension}`;
    case "chat":
      return `chat-files/${userId}/${timestamp}-${sanitized}`;
    case "voice":
      return `voice-messages/${userId}/${timestamp}.${extension}`;
    default:
      return `${userId}/${timestamp}-${sanitized}`;
  }
};
