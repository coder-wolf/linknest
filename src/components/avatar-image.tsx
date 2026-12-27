"use client";

import { useEffect, useState, type CSSProperties } from "react";

type Crop = {
  originX: number;
  originY: number;
  scale: number;
};

/**
 * Renders an avatar and automatically trims large transparent or near-white
 * margins around logos/screenshots, so the supplied image fills its frame.
 * Normal photos that already touch the edges are left untouched.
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
  const [result, setResult] = useState<{ src: string; crop: Crop } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function detect() {
      try {
        const source = new Image();
        source.crossOrigin = "anonymous";
        source.src = src;
        await source.decode();

        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;

        context.drawImage(source, 0, 0, size, size);
        const pixels = context.getImageData(0, 0, size, size).data;

        let minX = size;
        let minY = size;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < size; y += 1) {
          for (let x = 0; x < size; x += 1) {
            const index = (y * size + x) * 4;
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

        const width = (maxX - minX + 1) / size;
        const height = (maxY - minY + 1) / size;
        const content = Math.max(width, height);

        // Only crop when there's meaningful padding; otherwise keep the full image.
        if (content > 0.82 || content < 0.05) return;

        setResult({
          src,
          crop: {
            originX: ((minX + maxX + 1) / 2 / size) * 100,
            originY: ((minY + maxY + 1) / 2 / size) * 100,
            scale: 1 / content,
          },
        });
      } catch {
        // Missing CORS or decode failure: keep the original image unchanged.
      }
    }

    void detect();

    return () => {
      cancelled = true;
    };
  }, [src]);

  const crop = result?.src === src ? result.crop : null;
  const style: CSSProperties | undefined = crop
    ? {
        transform: `scale(${crop.scale})`,
        transformOrigin: `${crop.originX}% ${crop.originY}%`,
      }
    : undefined;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} style={style} />
  );
}
