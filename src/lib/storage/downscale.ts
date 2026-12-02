"use client";

/**
 * Shrink an image in the browser before it is uploaded.
 *
 * Storage serves whatever was put in it, byte for byte: a host picking a photo
 * straight off their phone put an 8 MB JPEG on a public landing page, once per
 * visitor. Supabase can resize on the fly, but only on a paid plan, so the
 * resize happens here instead — canvas and `createImageBitmap` are native, so
 * this costs no dependency.
 *
 * Fails open. A codec the canvas cannot paint, an encoder that returns
 * nothing, or a result that is somehow larger all fall back to the original
 * file: a slide that uploads heavy beats a slide that does not upload.
 */

/** Longest edge, in pixels, that a landing image ever needs. */
const MAX_EDGE = 1600;

/** Below this there is nothing worth re-encoding. */
const SKIP_UNDER_BYTES = 200 * 1024;

export async function downscaleImage(
  file: File,
  maxEdge: number = MAX_EDGE,
): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  // An animated GIF loses its frames on a canvas, and SVG has no pixel size.
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;
  if (file.size <= SKIP_UNDER_BYTES) return file;
  if (typeof createImageBitmap !== "function") return file;

  let bitmap: ImageBitmap | null = null;
  try {
    // from-image: without it a phone photo comes out rotated, because the
    // canvas drops the EXIF orientation the <img> tag would have honoured.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });

    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    if (!width || !height) return file;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/webp", 0.82),
    );
    if (!blob || blob.size >= file.size) return file;

    const name = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${name}.webp`, {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
