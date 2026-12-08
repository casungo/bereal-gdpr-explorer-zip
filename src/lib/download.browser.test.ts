import { format } from "date-fns";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { prepareDownloadArtifact } from "./download";
import type { Media, Post } from "./types";

const primaryMedia: Media = {
  bucket: "browser-test",
  height: 350,
  width: 350,
  path: "primary.jpg",
  mediaType: "image",
  mimeType: "image/jpeg",
};

const secondaryMedia: Media = {
  bucket: "browser-test",
  height: 400,
  width: 300,
  path: "secondary.jpg",
  mediaType: "image",
  mimeType: "image/jpeg",
};

const post: Post = {
  id: "browser-post",
  primary: primaryMedia,
  secondary: secondaryMedia,
  retakeCounter: 0,
  visibility: ["friends"],
  takenAt: "2026-01-01T12:00:00.000Z",
};

async function jpegUrl(
  width: number,
  height: number,
  color: string,
  stripes = false,
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  if (stripes) {
    context.fillStyle = "#00ff00";
    context.fillRect(0, 0, width / 4, height);
    context.fillRect((width * 3) / 4, 0, width / 4, height);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) =>
        result ? resolve(result) : reject(new Error("JPEG encoding failed")),
      "image/jpeg",
      1,
    );
  });
  return URL.createObjectURL(blob);
}

function pixelAt(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
): [number, number, number, number] {
  return [...context.getImageData(x, y, 1, 1).data] as [
    number,
    number,
    number,
    number,
  ];
}

async function decodeJpeg(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(bitmap, 0, 0);
    return context;
  } finally {
    bitmap.close();
  }
}

describe("merged image rendering", () => {
  it("composes primary and secondary pixels in a real browser canvas", async () => {
    const primaryUrl = await jpegUrl(350, 350, "#ff0000");
    const secondaryUrl = await jpegUrl(300, 400, "#0000ff");

    try {
      const artifact = await prepareDownloadArtifact(
        [post],
        {
          [primaryMedia.path]: primaryUrl,
          [secondaryMedia.path]: secondaryUrl,
        },
        "merged",
        "pixel-check",
      );
      const context = await decodeJpeg(artifact.blob);

      expect(artifact.filename).toBe("pixel-check-merged.jpg");
      expect([context.canvas.width, context.canvas.height]).toEqual([350, 350]);

      const primaryPixel = pixelAt(context, 250, 250);
      expect(primaryPixel[0]).toBeGreaterThan(220);
      expect(primaryPixel[1]).toBeLessThan(40);
      expect(primaryPixel[2]).toBeLessThan(40);

      const secondaryPixel = pixelAt(context, 58, 70);
      expect(secondaryPixel[0]).toBeLessThan(40);
      expect(secondaryPixel[1]).toBeLessThan(40);
      expect(secondaryPixel[2]).toBeGreaterThan(220);
      expect(secondaryPixel[3]).toBe(255);

      const shadowPixel = pixelAt(context, 114, 70);
      expect(shadowPixel[0]).toBeLessThan(235);
      expect(shadowPixel[0]).toBeGreaterThan(100);
    } finally {
      URL.revokeObjectURL(primaryUrl);
      URL.revokeObjectURL(secondaryUrl);
    }
  });

  it("swaps cameras and center-crops the bottom-right PiP in a flat ZIP", async () => {
    const primaryUrl = await jpegUrl(400, 200, "#ff0000", true);
    const secondaryUrl = await jpegUrl(300, 400, "#0000ff");

    try {
      const artifact = await prepareDownloadArtifact(
        [post],
        {
          [primaryMedia.path]: primaryUrl,
          [secondaryMedia.path]: secondaryUrl,
        },
        "merged",
        "flat-composition",
        { swapCameras: true, pipPosition: "bottom-right", flatLayout: true },
      );
      const zip = await JSZip.loadAsync(await artifact.blob.arrayBuffer());
      const prefix = format(new Date(post.takenAt), "yyyy-MM-dd-HH-mm-ss");
      const merged = await zip
        .file(`${prefix}_merged.jpg`)!
        .async("arraybuffer");
      const context = await decodeJpeg(
        new Blob([merged], { type: "image/jpeg" }),
      );

      expect([context.canvas.width, context.canvas.height]).toEqual([300, 400]);
      expect(pixelAt(context, 45, 50)[2]).toBeGreaterThan(220);
      // The left edge would be green if the landscape source were stretched.
      const croppedEdge = pixelAt(context, 216, 330);
      expect(croppedEdge[0]).toBeGreaterThan(220);
      expect(croppedEdge[1]).toBeLessThan(40);
    } finally {
      URL.revokeObjectURL(primaryUrl);
      URL.revokeObjectURL(secondaryUrl);
    }
  });
});
