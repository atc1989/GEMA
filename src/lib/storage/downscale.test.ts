import assert from "node:assert/strict";
import test from "node:test";

import { downscaleImage } from "./downscale.ts";

/**
 * The upload path must never be the thing that fails. Every branch here is a
 * reason to hand back the original file untouched; the one happy path checks
 * that a shrunk image comes back as WebP with the right extension.
 */

type Stubs = {
  bitmap?: { width: number; height: number };
  blobSize?: number | null;
  bitmapThrows?: boolean;
  noCanvasContext?: boolean;
};

let drawnTo: { width: number; height: number } | null = null;
let closed = false;

function install({ bitmap, blobSize, bitmapThrows, noCanvasContext }: Stubs) {
  drawnTo = null;
  closed = false;
  const g = globalThis as Record<string, unknown>;

  g.createImageBitmap = async () => {
    if (bitmapThrows) throw new Error("decode");
    return {
      width: bitmap?.width ?? 3200,
      height: bitmap?.height ?? 2400,
      close: () => {
        closed = true;
      },
    };
  };

  g.document = {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => (noCanvasContext ? null : { drawImage: () => {} }),
        toBlob: (cb: (b: { size: number; type: string } | null) => void) => {
          drawnTo = { width: canvas.width, height: canvas.height };
          cb(blobSize == null ? null : { size: blobSize, type: "image/webp" });
        },
      };
      return canvas;
    },
  };
}

function fileOf(name: string, type: string, size: number): File {
  // Enough of a File for the helper: it reads name, type and size, and only
  // hands the thing itself to createImageBitmap, which is stubbed above.
  return { name, type, size, lastModified: 0 } as unknown as File;
}

const big = () => fileOf("photo.jpg", "image/jpeg", 8 * 1024 * 1024);

test("a large photo comes back smaller, as webp, with a webp name", async () => {
  install({ bitmap: { width: 3200, height: 2400 }, blobSize: 400 * 1024 });
  const out = await downscaleImage(big());

  assert.equal(out.type, "image/webp");
  assert.equal(out.name, "photo.webp");
  assert.ok(out.size < big().size, "the upload should be smaller than the pick");
  // Longest edge capped at 1600, aspect ratio kept.
  assert.deepEqual(drawnTo, { width: 1600, height: 1200 });
  assert.ok(closed, "the bitmap must be released");
});

test("an image already under the cap is not upscaled", async () => {
  install({ bitmap: { width: 800, height: 600 }, blobSize: 100 * 1024 });
  await downscaleImage(big());
  assert.deepEqual(drawnTo, { width: 800, height: 600 });
});

test("a re-encode that came out bigger keeps the original", async () => {
  const original = big();
  install({ blobSize: original.size + 1 });
  assert.equal(await downscaleImage(original), original);
});

test("a codec the canvas cannot read keeps the original", async () => {
  const original = big();
  install({ bitmapThrows: true });
  assert.equal(await downscaleImage(original), original);
});

test("no 2d context keeps the original", async () => {
  const original = big();
  install({ noCanvasContext: true });
  assert.equal(await downscaleImage(original), original);
});

test("an encoder that returns nothing keeps the original", async () => {
  const original = big();
  install({ blobSize: null });
  assert.equal(await downscaleImage(original), original);
});

test("videos, gifs, svgs and small files are passed straight through", async () => {
  install({ blobSize: 1 });
  for (const f of [
    fileOf("clip.mp4", "video/mp4", 40 * 1024 * 1024),
    fileOf("loop.gif", "image/gif", 4 * 1024 * 1024),
    fileOf("logo.svg", "image/svg+xml", 1024 * 1024),
    fileOf("thumb.jpg", "image/jpeg", 50 * 1024),
  ]) {
    assert.equal(await downscaleImage(f), f, `${f.name} should be untouched`);
  }
});

test("a browser without createImageBitmap keeps the original", async () => {
  const original = big();
  install({ blobSize: 1 });
  (globalThis as Record<string, unknown>).createImageBitmap = undefined;
  assert.equal(await downscaleImage(original), original);
});
