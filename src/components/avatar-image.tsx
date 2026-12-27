"use client";

import { useEffect, useState } from "react";

const SAMPLE_SIZE = 256;
const MAX_OUTPUT_SIZE = 256;

type Cropped = {
  src: string;
  dataUrl: string;
};

/**
 * Renders an avatar and automatically trims large transparent or near-white
 * margins around logos/screenshots, so the supplied image fills its frame.
 * Normal photos that already touch the edges are left untouched.
 *
 * The trimmed result is cropped to the content's bounding box and drawn at up
 * to 256px; the existing `object-cover` class then makes it fill the entire
 * avatar frame, cropping any excess from the longer side instead of leaving
 * empty bands around the logo.
 */
export function AvatarImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [cropped, setCropped] = useState<Cropped | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function detect() {
      try {
        const source = new Image();
        source.crossOrigin = "anonymous";
        source.src = src;
        await source.decode();
        if (cancelled) return;

        const naturalWidth = source.naturalWidth;
        const naturalHeight = source.naturalHeight;
        if (!naturalWidth || !naturalHeight) return;

        // Match the avatar frame's centered square object-cover crop.
        const sourceSide = Math.min(naturalWidth, naturalHeight);
        const sourceX = (naturalWidth - sourceSide) / 2;
        const sourceY = (naturalHeight - sourceSide) / 2;

        const canvas = document.createElement("canvas");
        canvas.width = SAMPLE_SIZE;
        canvas.height = SAMPLE_SIZE;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;

        context.drawImage(
          source,
          sourceX,
          sourceY,
          sourceSide,
          sourceSide,
          0,
          0,
          SAMPLE_SIZE,
          SAMPLE_SIZE,
        );
        const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;

        let minX = SAMPLE_SIZE;
        let minY = SAMPLE_SIZE;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < SAMPLE_SIZE; y += 1) {
          for (let x = 0; x < SAMPLE_SIZE; x += 1) {
            const index = (y * SAMPLE_SIZE + x) * 4;
            const r = pixels[index];
            const g = pixels[index + 1];
            const b = pixels[index + 2];
            const a = pixels[index + 3];
            const isBackground = a < 16 || (r >= 242 && g >= 242 && b >= 242);
            if (isBackground) continue;

            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }

        if (maxX < minX || maxY < minY || cancelled) return;

        // Trim one sample pixel of anti-aliased edge so no white rim remains.
        if (maxX - minX > 3) {
          minX += 1;
          maxX -= 1;
        }
        if (maxY - minY > 3) {
          minY += 1;
          maxY -= 1;
        }

        const width = (maxX - minX + 1) / SAMPLE_SIZE;
        const height = (maxY - minY + 1) / SAMPLE_SIZE;
        const content = Math.max(width, height);

        // Only trim when there's meaningful padding; otherwise keep the full image.
        if (content > 0.82 || content < 0.05) return;

        const sx = Math.max(
          Math.floor(sourceX),
          sourceX + Math.floor((minX / SAMPLE_SIZE) * sourceSide),
        );
        const sy = Math.max(
          Math.floor(sourceY),
          sourceY + Math.floor((minY / SAMPLE_SIZE) * sourceSide),
        );
        const ex = Math.min(
          Math.ceil(sourceX + sourceSide),
          sourceX + Math.ceil(((maxX + 1) / SAMPLE_SIZE) * sourceSide),
        );
        const ey = Math.min(
          Math.ceil(sourceY + sourceSide),
          sourceY + Math.ceil(((maxY + 1) / SAMPLE_SIZE) * sourceSide),
        );
        const cropWidth = ex - sx;
        const cropHeight = ey - sy;
        if (cropWidth <= 0 || cropHeight <= 0) return;

        const scale = Math.min(1, MAX_OUTPUT_SIZE / Math.max(cropWidth, cropHeight));
        const output = document.createElement("canvas");
        output.width = Math.max(1, Math.round(cropWidth * scale));
        output.height = Math.max(1, Math.round(cropHeight * scale));
        const outputContext = output.getContext("2d");
        if (!outputContext) return;

        outputContext.drawImage(
          source,
          sx,
          sy,
          cropWidth,
          cropHeight,
          0,
          0,
          output.width,
          output.height,
        );

        const dataUrl = output.toDataURL("image/png");
        if (!cancelled) setCropped({ src, dataUrl });
      } catch {
        // Missing CORS or decode failure: keep the original image unchanged.
      }
    }

    void detect();

    return () => {
      cancelled = true;
    };
  }, [src]);

  const displaySrc = cropped?.src === src ? cropped.dataUrl : src;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={displaySrc} alt={alt} className={className} />
  );
}
