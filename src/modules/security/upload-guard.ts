export interface UploadValidationResult {
  valid: boolean;
  reason?: string;
  sanitizedBuffer?: ArrayBuffer;
}

function startsWithBytes(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((val, i) => bytes[i] === val);
}

/**
 * Validates file magic bytes against declared MIME type and sanitizes SVGs.
 */
export function validateUploadBytes(
  buffer: ArrayBuffer,
  mimeType: string,
): UploadValidationResult {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    return { valid: false, reason: 'Empty file' };
  }

  const mime = mimeType.toLowerCase();

  // Reject executable binaries (ELF, PE/MZ, Mach-O)
  if (
    startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46]) ||
    startsWithBytes(bytes, [0x4d, 0x5a]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe])
  ) {
    return { valid: false, reason: 'Executable files are not allowed' };
  }

  if (mime === 'image/png' && !startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return { valid: false, reason: 'Invalid PNG magic bytes' };
  }
  if (
    (mime === 'image/jpeg' || mime === 'image/jpg') &&
    !startsWithBytes(bytes, [0xff, 0xd8, 0xff])
  ) {
    return { valid: false, reason: 'Invalid JPEG magic bytes' };
  }
  if (mime === 'image/gif' && !startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38])) {
    return { valid: false, reason: 'Invalid GIF magic bytes' };
  }
  if (mime === 'application/pdf' && !startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46])) {
    return { valid: false, reason: 'Invalid PDF magic bytes' };
  }
  if (mime === 'image/svg+xml') {
    const raw = new TextDecoder().decode(bytes);
    const cleaned = raw
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
      .replace(/javascript:/gi, '');
    return {
      valid: true,
      sanitizedBuffer: new TextEncoder().encode(cleaned).buffer as ArrayBuffer,
    };
  }

  return { valid: true };
}
