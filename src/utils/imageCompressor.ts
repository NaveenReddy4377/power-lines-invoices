/**
 * Utility for memory-safe client-side image compression before upload.
 * Reduces 10MB-25MB mobile camera photos down to ~250KB-500KB JPEG while
 * minimizing peak RAM usage on mobile browsers (Android Chrome / iOS Safari).
 */

export interface PreparedUpload {
  base64: string;
  mimeType: string;
  fileName: string;
  originalSize: number;
  compressedSize: number;
}

const MAX_RAW_FALLBACK_BYTES = 4 * 1024 * 1024; // 4 MB

export async function prepareFileForUpload(file: File): Promise<PreparedUpload> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    const base64 = await readFileAsDataURL(file);
    return {
      base64,
      mimeType: 'application/pdf',
      fileName: file.name,
      originalSize: file.size,
      compressedSize: file.size
    };
  }

  // Primary compression: 1600px max dimension, 0.80 JPEG quality (sharp for AI OCR, ~250-450KB)
  try {
    return await compressImageFile(file, 1600, 1600, 0.8);
  } catch (primaryErr) {
    console.warn('Primary image compression failed, retrying at lower resolution:', primaryErr);
  }

  // Low-memory retry: 1200px max dimension, 0.72 JPEG quality
  try {
    return await compressImageFile(file, 1200, 1200, 0.72);
  } catch (retryErr) {
    console.warn('Low-memory compression retry failed:', retryErr);
  }

  // Only allow raw DataURL fallback for small files to avoid mobile browser OOM crashes
  if (file.size <= MAX_RAW_FALLBACK_BYTES) {
    const base64 = await readFileAsDataURL(file);
    return {
      base64,
      mimeType: file.type || 'image/jpeg',
      fileName: file.name,
      originalSize: file.size,
      compressedSize: file.size
    };
  }

  throw new Error(
    'Unable to process this high-resolution photo due to low device memory. Please take the photo in your Camera app first and select it from Gallery.'
  );
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read file from device storage'));
    reader.readAsDataURL(file);
  });
}

function getScaledDimensions(srcWidth: number, srcHeight: number, maxWidth: number, maxHeight: number) {
  let width = srcWidth > 0 ? srcWidth : 1600;
  let height = srcHeight > 0 ? srcHeight : 1200;

  if (width > maxWidth || height > maxHeight) {
    const ratio = Math.min(maxWidth / width, maxHeight / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  return { width, height };
}

function renderToCompressedJpeg(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality: number
): PreparedUpload {
  const { width, height } = getScaledDimensions(srcWidth, srcHeight, maxWidth, maxHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is not supported');
    }

    // Fill white background so transparent PNGs don't turn black
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    const base64 = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = base64.indexOf(',');
    const rawB64Length = commaIdx >= 0 ? base64.length - commaIdx - 1 : base64.length;
    const compressedSize = Math.round((rawB64Length * 3) / 4);
    const safeName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';

    return {
      base64,
      mimeType: 'image/jpeg',
      fileName: safeName,
      originalSize: file.size,
      compressedSize
    };
  } finally {
    // Explicitly release canvas backing store memory immediately (critical on mobile)
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function compressImageFile(
  file: File,
  maxWidth = 1600,
  maxHeight = 1600,
  quality = 0.8
): Promise<PreparedUpload> {
  // Prefer createImageBitmap (off-main-thread decode + explicit .close() to free native RAM)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      return renderToCompressedJpeg(
        bitmap,
        bitmap.width,
        bitmap.height,
        file,
        maxWidth,
        maxHeight,
        quality
      );
    } catch (bitmapErr) {
      console.warn('createImageBitmap fallback to HTMLImageElement:', bitmapErr);
    } finally {
      if (bitmap) {
        bitmap.close();
      }
    }
  }

  // Fallback to HTMLImageElement + ObjectURL
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const result = renderToCompressedJpeg(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          file,
          maxWidth,
          maxHeight,
          quality
        );
        resolve(result);
      } catch (err) {
        reject(err);
      } finally {
        img.src = '';
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      img.src = '';
      reject(new Error('Failed to load image in browser for compression'));
    };

    img.src = objectUrl;
  });
}
