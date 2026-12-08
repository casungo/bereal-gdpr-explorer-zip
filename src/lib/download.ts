import { format } from "date-fns";
import JSZip from "jszip";
import type { Media, MediaMap, Memory, Post } from "@/lib/types";

export type DownloadType =
  "primary" | "secondary" | "both" | "merged" | "video" | "complete";

export interface DownloadSelection {
  primary: boolean;
  secondary: boolean;
  merged: boolean;
  video: boolean;
}

export type DownloadRequest = DownloadType | DownloadSelection;

export type PipPosition =
  "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface DownloadProgress {
  /** Item count during preparation, ZIP progress in item units during compression. */
  completed: number;
  total: number;
  phase: "preparing" | "compressing" | "done";
}

export interface DownloadOptions {
  onProgress?: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
  pipPosition?: PipPosition;
  swapCameras?: boolean;
  flatLayout?: boolean;
}

async function getBlobFromUrl(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch media: ${response.statusText}`);
  }
  return response.blob();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

async function createMergedImage(
  primaryUrl: string,
  secondaryUrl: string,
  { pipPosition = "top-left", swapCameras = false }: DownloadOptions = {},
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not get canvas context");

  const primaryImg = await loadImage(swapCameras ? secondaryUrl : primaryUrl);
  const secondaryImg = await loadImage(swapCameras ? primaryUrl : secondaryUrl);

  const primaryWidth = primaryImg.naturalWidth || primaryImg.width;
  const primaryHeight = primaryImg.naturalHeight || primaryImg.height;
  const margin = Math.floor(Math.min(primaryWidth, primaryHeight) / 40);
  const pipWidth = Math.max(
    1,
    Math.floor(
      Math.min(primaryWidth / 3.5, (primaryHeight - 2 * margin) * 0.75),
    ),
  );
  const pipHeight = Math.floor(pipWidth * (4 / 3));
  const pipX = pipPosition.endsWith("right")
    ? primaryWidth - margin - pipWidth
    : margin;
  const pipY = pipPosition.startsWith("bottom")
    ? primaryHeight - margin - pipHeight
    : margin;
  const borderRadius = Math.min(Math.floor(primaryWidth / 50), pipWidth / 2);

  const secondaryWidth = secondaryImg.naturalWidth || secondaryImg.width;
  const secondaryHeight = secondaryImg.naturalHeight || secondaryImg.height;
  const scale = Math.max(
    pipWidth / secondaryWidth,
    pipHeight / secondaryHeight,
  );
  const cropWidth = pipWidth / scale;
  const cropHeight = pipHeight / scale;

  canvas.width = primaryWidth;
  canvas.height = primaryHeight;

  ctx.drawImage(primaryImg, 0, 0, primaryWidth, primaryHeight);

  ctx.save();

  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 15;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 5;

  roundRect(ctx, pipX, pipY, pipWidth, pipHeight, borderRadius);
  ctx.fillStyle = "black";
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.clip();

  ctx.drawImage(
    secondaryImg,
    (secondaryWidth - cropWidth) / 2,
    (secondaryHeight - cropHeight) / 2,
    cropWidth,
    cropHeight,
    pipX,
    pipY,
    pipWidth,
    pipHeight,
  );

  ctx.restore();

  ctx.lineWidth = Math.max(4, primaryWidth / 200);
  ctx.strokeStyle = "black";
  ctx.stroke();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas to Blob conversion failed"));
      },
      "image/jpeg",
      0.95,
    );
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

function getPostDate(post: Post | Memory): Date {
  const value =
    "takenAt" in post && post.takenAt
      ? post.takenAt
      : (post as Memory).takenTime;
  const date = new Date(value || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function getPostMetadata(post: Post | Memory) {
  const date = getPostDate(post);
  return {
    id: post.id,
    takenAt: date.toISOString(),
    location: post.location ?? null,
    caption: post.caption ?? null,
    isMemory: Boolean("frontImage" in post || post.isMemory),
  };
}

function formatExifDate(date: Date): string {
  return format(date, "yyyy:MM:dd HH:mm:ss");
}

function mediaExtension(media: Media, fallback = "jpg"): string {
  const mimeType = media.mimeType?.toLowerCase();
  if (mimeType?.includes("webp")) return "webp";
  if (mimeType?.includes("jpeg") || mimeType?.includes("jpg")) return "jpg";
  if (mimeType?.includes("png")) return "png";
  if (mimeType?.includes("heic")) return "heic";
  if (mimeType?.includes("mp4")) return "mp4";

  const extension = media.path.split(".").pop()?.toLowerCase();
  return extension && extension.length <= 5 ? extension : fallback;
}

function isImageMedia(media: Media): boolean {
  return media.mediaType === "image" || media.mimeType?.startsWith("image/");
}

function assertImageMedia(media: Media, label: string) {
  if (!isImageMedia(media)) {
    throw new Error(`${label} media is not an image`);
  }
}

function isVideoMedia(media: Media): boolean {
  return media.mediaType === "video" || media.mimeType?.startsWith("video/");
}

function assertVideoMedia(media: Media, label: string) {
  if (!isVideoMedia(media)) {
    throw new Error(`${label} media is not a video`);
  }
}

function getPostMedia(post: Post | Memory): {
  primaryMedia: Media;
  secondaryMedia: Media;
  btsMedia?: Media;
} {
  if ("primary" in post) {
    const postAsPost = post as Post;
    return {
      primaryMedia: postAsPost.primary,
      secondaryMedia: postAsPost.secondary,
      btsMedia: postAsPost.btsMedia,
    };
  }

  const postAsMemory = post as Memory;
  return {
    primaryMedia: postAsMemory.frontImage,
    secondaryMedia: postAsMemory.backImage,
    btsMedia: postAsMemory.btsMedia,
  };
}

export function canDownloadVideo(
  post: Post | Memory,
  mediaMap: MediaMap,
): boolean {
  const { btsMedia } = getPostMedia(post);
  return Boolean(btsMedia && mediaMap[btsMedia.path] && isVideoMedia(btsMedia));
}

export function downloadableVideoCount(
  posts: (Post | Memory)[],
  mediaMap: MediaMap,
): number {
  return posts.filter((post) => canDownloadVideo(post, mediaMap)).length;
}

function selectionFromRequest(request: DownloadRequest): DownloadSelection {
  if (typeof request !== "string") {
    return request;
  }

  switch (request) {
    case "primary":
      return { primary: true, secondary: false, merged: false, video: false };
    case "secondary":
      return { primary: false, secondary: true, merged: false, video: false };
    case "both":
      return { primary: true, secondary: true, merged: false, video: false };
    case "merged":
      return { primary: false, secondary: false, merged: true, video: false };
    case "video":
      return { primary: false, secondary: false, merged: false, video: true };
    case "complete":
      return { primary: true, secondary: true, merged: true, video: true };
  }
}

function isVideoOnly(selection: DownloadSelection): boolean {
  return (
    selection.video &&
    !selection.primary &&
    !selection.secondary &&
    !selection.merged
  );
}

function hasSelectedMedia(selection: DownloadSelection): boolean {
  return (
    selection.primary ||
    selection.secondary ||
    selection.merged ||
    selection.video
  );
}

function isJpegBlob(blob: Blob, filename: string): boolean {
  const type = blob.type.toLowerCase();
  return (
    type.includes("jpeg") ||
    type.includes("jpg") ||
    /\.(jpe?g)$/i.test(filename)
  );
}

async function readBlobHeader(blob: Blob, length = 16): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(0, length).arrayBuffer());
}

function sniffMediaExtensionFromHeader(header: Uint8Array): string | null {
  if (header[0] === 0xff && header[1] === 0xd8) return "jpg";
  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47
  ) {
    return "png";
  }
  if (
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return "webp";
  }
  if (
    header[4] === 0x66 &&
    header[5] === 0x74 &&
    header[6] === 0x79 &&
    header[7] === 0x70
  ) {
    return "mp4";
  }
  return null;
}

export async function detectedMediaExtension(
  media: Media,
  blob: Blob,
  fallback = "jpg",
): Promise<string> {
  const detectedExtension = sniffMediaExtensionFromHeader(
    await readBlobHeader(blob),
  );
  return detectedExtension ?? mediaExtension(media, fallback);
}

function writeU16(view: DataView, offset: number, value: number) {
  view.setUint16(offset, value, false);
}

function writeU32(view: DataView, offset: number, value: number) {
  view.setUint32(offset, value, false);
}

function writeAscii(bytes: Uint8Array, offset: number, value: string) {
  for (let i = 0; i < value.length; i++) {
    bytes[offset + i] = value.charCodeAt(i);
  }
}

function writeIfdEntry(
  view: DataView,
  offset: number,
  tag: number,
  type: number,
  count: number,
  valueOrOffset: number,
) {
  writeU16(view, offset, tag);
  writeU16(view, offset + 2, type);
  writeU32(view, offset + 4, count);
  writeU32(view, offset + 8, valueOrOffset);
}

function coordinateToRationals(value: number): [number, number][] {
  const absolute = Math.abs(value);
  const degrees = Math.floor(absolute);
  const minutesFloat = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = Math.round((minutesFloat - minutes) * 60 * 10000);
  return [
    [degrees, 1],
    [minutes, 1],
    [seconds, 10000],
  ];
}

function createExifSegment(post: Post | Memory): Uint8Array<ArrayBuffer> {
  const date = getPostDate(post);
  const dateString = `${formatExifDate(date)}\0`;
  const timeOffset = `${format(date, "xxx")}\0`;
  const { location, caption } = post;
  // ImageDescription is ASCII. The JSON metadata retains the original caption.
  const description =
    caption && /^[\x20-\x7e]+$/.test(caption) && caption.length <= 65_000
      ? `${caption}\0`
      : "";
  const entryCount0 =
    2 + Number(Boolean(location)) + Number(Boolean(description));
  const exifIfdOffset = 8 + 2 + entryCount0 * 12 + 4;
  const dateOffset = exifIfdOffset + 2 + 4 * 12 + 4;
  const timeOffsetPosition = dateOffset + dateString.length * 2;
  const gpsIfdOffset =
    timeOffsetPosition + timeOffset.length + (timeOffset.length % 2);
  const gpsDataOffset = gpsIfdOffset + 2 + 4 * 12 + 4;
  const descriptionOffset = location ? gpsDataOffset + 48 : gpsIfdOffset;
  const tiffLength =
    descriptionOffset + (description.length > 4 ? description.length : 0);
  const payloadLength = 6 + tiffLength;
  const segment = new Uint8Array(4 + payloadLength);
  const view = new DataView(segment.buffer);

  segment[0] = 0xff;
  segment[1] = 0xe1;
  writeU16(view, 2, payloadLength + 2);
  writeAscii(segment, 4, "Exif\0\0");

  const tiffStart = 10;
  writeAscii(segment, tiffStart, "MM");
  writeU16(view, tiffStart + 2, 42);
  writeU32(view, tiffStart + 4, 8);

  let entryOffset = tiffStart + 10;
  writeU16(view, tiffStart + 8, entryCount0);
  if (description) {
    writeIfdEntry(
      view,
      entryOffset,
      0x010e,
      2,
      description.length,
      description.length <= 4 ? 0 : descriptionOffset,
    );
    if (description.length <= 4) {
      writeAscii(segment, entryOffset + 8, description);
    } else {
      writeAscii(segment, tiffStart + descriptionOffset, description);
    }
    entryOffset += 12;
  }
  writeIfdEntry(view, entryOffset, 0x0132, 2, dateString.length, dateOffset);
  entryOffset += 12;
  writeIfdEntry(view, entryOffset, 0x8769, 4, 1, exifIfdOffset);
  entryOffset += 12;
  if (location) {
    writeIfdEntry(view, entryOffset, 0x8825, 4, 1, gpsIfdOffset);
  }
  writeU32(view, tiffStart + 10 + entryCount0 * 12, 0);

  const exifStart = tiffStart + exifIfdOffset;
  writeU16(view, exifStart, 4);
  writeIfdEntry(view, exifStart + 2, 0x9003, 2, dateString.length, dateOffset);
  writeIfdEntry(
    view,
    exifStart + 14,
    0x9004,
    2,
    dateString.length,
    dateOffset + dateString.length,
  );
  writeIfdEntry(
    view,
    exifStart + 26,
    0x9011,
    2,
    timeOffset.length,
    timeOffsetPosition,
  );
  writeIfdEntry(
    view,
    exifStart + 38,
    0x9012,
    2,
    timeOffset.length,
    timeOffsetPosition,
  );
  writeU32(view, exifStart + 50, 0);
  writeAscii(segment, tiffStart + dateOffset, dateString);
  writeAscii(segment, tiffStart + dateOffset + dateString.length, dateString);
  writeAscii(segment, tiffStart + timeOffsetPosition, timeOffset);

  if (location) {
    const gpsStart = tiffStart + gpsIfdOffset;
    const latitude = coordinateToRationals(location.latitude);
    const longitude = coordinateToRationals(location.longitude);
    const latitudeOffset = gpsDataOffset;
    const longitudeOffset = gpsDataOffset + 24;
    writeU16(view, gpsStart, 4);
    writeIfdEntry(
      view,
      gpsStart + 2,
      0x0001,
      2,
      2,
      location.latitude >= 0 ? 0x4e000000 : 0x53000000,
    );
    writeIfdEntry(view, gpsStart + 14, 0x0002, 5, 3, latitudeOffset);
    writeIfdEntry(
      view,
      gpsStart + 26,
      0x0003,
      2,
      2,
      location.longitude >= 0 ? 0x45000000 : 0x57000000,
    );
    writeIfdEntry(view, gpsStart + 38, 0x0004, 5, 3, longitudeOffset);
    writeU32(view, gpsStart + 50, 0);

    [...latitude, ...longitude].forEach(([numerator, denominator], index) => {
      const offset = tiffStart + gpsDataOffset + index * 8;
      writeU32(view, offset, numerator);
      writeU32(view, offset + 4, denominator);
    });
  }

  return segment;
}

async function withEmbeddedJpegMetadata(
  blob: Blob,
  filename: string,
  post: Post | Memory,
): Promise<Blob> {
  if (!isJpegBlob(blob, filename)) return blob;

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return blob;

  let insertionOffset = 2;
  const exifRanges: { start: number; end: number }[] = [];
  const exifIdentifier = [0x45, 0x78, 0x69, 0x66, 0, 0];
  for (let offset = 2; bytes[offset] === 0xff;) {
    const start = offset;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    // Scan data has its own byte stuffing and restart markers.
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (!marker || offset + 2 > bytes.length) return blob;

    const length = bytes[offset] * 256 + bytes[offset + 1];
    const end = offset + length;
    if (length < 2 || end > bytes.length) return blob;

    if (marker === 0xe0 && start === insertionOffset) {
      insertionOffset = end;
    } else if (
      marker === 0xe1 &&
      length >= 2 + exifIdentifier.length &&
      exifIdentifier.every((byte, index) => bytes[offset + 2 + index] === byte)
    ) {
      exifRanges.push({ start, end });
    }
    offset = end;
  }

  const parts: BlobPart[] = [
    blob.slice(0, insertionOffset),
    createExifSegment(post),
  ];
  let retainedStart = insertionOffset;
  for (const { start, end } of exifRanges) {
    parts.push(blob.slice(retainedStart, start));
    retainedStart = end;
  }
  parts.push(blob.slice(retainedStart));
  return new Blob(parts, { type: blob.type || "image/jpeg" });
}

function escapeXml(value: string): string {
  return value
    .replace(
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function formatXmpCoordinate(
  value: number,
  axis: "latitude" | "longitude",
): string {
  const minuteUnits = Math.round(Math.abs(value) * 60 * 10_000);
  const degrees = Math.floor(minuteUnits / 600_000);
  const minutes = ((minuteUnits % 600_000) / 10_000)
    .toFixed(4)
    .padStart(7, "0");
  const hemisphere =
    axis === "latitude" ? (value < 0 ? "S" : "N") : value < 0 ? "W" : "E";
  return `${String(degrees).padStart(axis === "latitude" ? 2 : 3, "0")},${minutes}${hemisphere}`;
}

function createXmpSidecar(post: Post | Memory): string {
  const { takenAt, location, caption } = getPostMetadata(post);
  const attributes = [
    ["xmp:CreateDate", takenAt],
    ["photoshop:DateCreated", takenAt],
  ];
  if (location) {
    attributes.push(
      ["exif:GPSLatitude", formatXmpCoordinate(location.latitude, "latitude")],
      [
        "exif:GPSLongitude",
        formatXmpCoordinate(location.longitude, "longitude"),
      ],
    );
  }
  const properties = attributes
    .map(([name, value]) => `\n      ${name}="${escapeXml(value)}"`)
    .join("");
  const description = caption
    ? `>
      <dc:description xmlns:dc="http://purl.org/dc/elements/1.1/">
        <rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(caption)}</rdf:li></rdf:Alt>
      </dc:description>
    </rdf:Description>`
    : " />";
  return `<?xml version="1.0" encoding="UTF-8"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description
      xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
      xmlns:exif="http://ns.adobe.com/exif/1.0/"
      xmlns:xmp="http://ns.adobe.com/xap/1.0/"${properties}${description}
  </rdf:RDF>
</x:xmpmeta>
`;
}

async function prepareMediaBlob(
  blob: Blob,
  filename: string,
  post: Post | Memory,
): Promise<Blob> {
  return withEmbeddedJpegMetadata(blob, filename, post);
}

async function needsXmpSidecar(blob: Blob): Promise<boolean> {
  const extension = sniffMediaExtensionFromHeader(await readBlobHeader(blob));
  return extension !== "jpg";
}

function triggerDownload(blob: Blob, filename: string, lastModified?: Date) {
  const downloadable = lastModified
    ? new File([blob], filename, {
        type: blob.type || "application/octet-stream",
        lastModified: lastModified.getTime(),
      })
    : blob;
  const url = URL.createObjectURL(downloadable);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface PreparedDownloadArtifact {
  blob: Blob;
  filename: string;
  lastModified?: Date;
}

export class MissingDownloadMediaError extends Error {
  readonly code = "MISSING_MEDIA";

  constructor(readonly itemCount: number) {
    super(
      `Missing required image media for ${itemCount} ${itemCount === 1 ? "item" : "items"}.`,
    );
    this.name = "MissingDownloadMediaError";
  }
}

function checkDownloadCancellation(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException("Download cancelled", "AbortError");
  }
}

export async function prepareDownloadArtifact(
  posts: (Post | Memory)[],
  mediaMap: MediaMap,
  request: DownloadRequest,
  zipName: string,
  options?: DownloadOptions,
): Promise<PreparedDownloadArtifact> {
  const { signal, onProgress, flatLayout } = options ?? {};
  checkDownloadCancellation(signal);
  const selection = selectionFromRequest(request);
  if (!hasSelectedMedia(selection)) {
    throw new Error("Choose at least one item to download");
  }

  if (
    !flatLayout &&
    posts.length === 1 &&
    typeof request === "string" &&
    request !== "both" &&
    request !== "complete"
  ) {
    onProgress?.({ completed: 0, total: 1, phase: "preparing" });
    checkDownloadCancellation(signal);
    const finish = (artifact: PreparedDownloadArtifact) => {
      checkDownloadCancellation(signal);
      onProgress?.({ completed: 1, total: 1, phase: "preparing" });
      checkDownloadCancellation(signal);
      onProgress?.({ completed: 1, total: 1, phase: "done" });
      return artifact;
    };
    const post = posts[0];
    const { primaryMedia, secondaryMedia, btsMedia } = getPostMedia(post);

    if (request === "primary") {
      if (
        !primaryMedia ||
        !isImageMedia(primaryMedia) ||
        !mediaMap[primaryMedia.path]
      ) {
        throw new MissingDownloadMediaError(1);
      }
      const primaryUrl = mediaMap[primaryMedia.path];
      assertImageMedia(primaryMedia, "Primary");
      const sourceBlob = await getBlobFromUrl(primaryUrl);
      const filename = `${zipName}-primary.${await detectedMediaExtension(primaryMedia, sourceBlob)}`;
      const blob = await prepareMediaBlob(sourceBlob, filename, post);
      return finish({ blob, filename, lastModified: getPostDate(post) });
    } else if (request === "secondary") {
      if (
        !secondaryMedia ||
        !isImageMedia(secondaryMedia) ||
        !mediaMap[secondaryMedia.path]
      ) {
        throw new MissingDownloadMediaError(1);
      }
      const secondaryUrl = mediaMap[secondaryMedia.path];
      assertImageMedia(secondaryMedia, "Secondary");
      const sourceBlob = await getBlobFromUrl(secondaryUrl);
      const filename = `${zipName}-secondary.${await detectedMediaExtension(secondaryMedia, sourceBlob)}`;
      const blob = await prepareMediaBlob(sourceBlob, filename, post);
      return finish({ blob, filename, lastModified: getPostDate(post) });
    } else if (request === "merged") {
      if (
        !primaryMedia ||
        !secondaryMedia ||
        !isImageMedia(primaryMedia) ||
        !isImageMedia(secondaryMedia) ||
        !mediaMap[primaryMedia.path] ||
        !mediaMap[secondaryMedia.path]
      ) {
        throw new MissingDownloadMediaError(1);
      }
      const primaryUrl = mediaMap[primaryMedia.path];
      const secondaryUrl = mediaMap[secondaryMedia.path];
      assertImageMedia(primaryMedia, "Primary");
      assertImageMedia(secondaryMedia, "Secondary");
      const blob = await prepareMediaBlob(
        await createMergedImage(primaryUrl, secondaryUrl, options),
        `${zipName}-merged.jpg`,
        post,
      );
      return finish({
        blob,
        filename: `${zipName}-merged.jpg`,
        lastModified: getPostDate(post),
      });
    } else if (request === "video") {
      if (!btsMedia || !mediaMap[btsMedia.path]) {
        throw new Error("No video is available for this post");
      }
      assertVideoMedia(btsMedia, "Video");
      const blob = await getBlobFromUrl(mediaMap[btsMedia.path]);
      const filename = `${zipName}-video.${await detectedMediaExtension(btsMedia, blob, "mp4")}`;
      return finish({ blob, filename, lastModified: getPostDate(post) });
    }

    throw new Error("Unsupported single-file download request");
  } else {
    const items = posts.map((post) => {
      const { primaryMedia, secondaryMedia, btsMedia } = getPostMedia(post);
      const fileDate = getPostDate(post);
      return {
        post,
        primaryMedia,
        secondaryMedia,
        btsMedia,
        primaryUrl: primaryMedia ? mediaMap[primaryMedia.path] : undefined,
        secondaryUrl: secondaryMedia
          ? mediaMap[secondaryMedia.path]
          : undefined,
        fileDate,
        timestamp: format(fileDate, "yyyy-MM-dd-HH-mm-ss"),
      };
    });

    if (
      isVideoOnly(selection) &&
      downloadableVideoCount(posts, mediaMap) === 0
    ) {
      throw new Error("No videos are available for this selection");
    }

    const missingItemCount = items.filter(
      ({ primaryMedia, secondaryMedia, primaryUrl, secondaryUrl }) =>
        ((selection.primary || selection.merged) &&
          (!primaryMedia || !isImageMedia(primaryMedia) || !primaryUrl)) ||
        ((selection.secondary || selection.merged) &&
          (!secondaryMedia || !isImageMedia(secondaryMedia) || !secondaryUrl)),
    ).length;
    if (missingItemCount > 0) {
      throw new MissingDownloadMediaError(missingItemCount);
    }

    const includedItems = isVideoOnly(selection)
      ? items.filter(({ post }) => canDownloadVideo(post, mediaMap))
      : items;
    const timestampCounts = new Map<string, number>();
    for (const { timestamp } of includedItems) {
      timestampCounts.set(timestamp, (timestampCounts.get(timestamp) ?? 0) + 1);
    }
    const timestampOccurrences = new Map<string, number>();
    const itemsWithFolders = includedItems.map((item) => {
      const occurrence = (timestampOccurrences.get(item.timestamp) ?? 0) + 1;
      timestampOccurrences.set(item.timestamp, occurrence);
      return {
        ...item,
        folderName:
          timestampCounts.get(item.timestamp) === 1
            ? item.timestamp
            : `${item.timestamp}-${occurrence}`,
      };
    });

    const zip = new JSZip();
    const total = itemsWithFolders.length;
    let completed = 0;
    onProgress?.({ completed, total, phase: "preparing" });
    for (const {
      post,
      primaryMedia,
      secondaryMedia,
      btsMedia,
      primaryUrl,
      secondaryUrl,
      fileDate,
      folderName,
    } of itemsWithFolders) {
      checkDownloadCancellation(signal);
      const prefix = flatLayout ? `${folderName}_` : `${folderName}/`;
      const addFile = (name: string, content: string | ArrayBuffer) =>
        zip.file(prefix + name, content, { date: fileDate });
      addFile("metadata.json", JSON.stringify(getPostMetadata(post), null, 2));

      if (selection.video && btsMedia && canDownloadVideo(post, mediaMap)) {
        assertVideoMedia(btsMedia, "Video");
        const videoBlob = await getBlobFromUrl(mediaMap[btsMedia.path]);
        const videoFilename = `video.${await detectedMediaExtension(btsMedia, videoBlob, "mp4")}`;
        addFile(videoFilename, await videoBlob.arrayBuffer());
        addFile("video.xmp", createXmpSidecar(post));
      }

      const needsPrimaryBlob = selection.primary;
      const needsSecondaryBlob = selection.secondary;
      const needsMerged = selection.merged;
      const primaryBlob = needsPrimaryBlob
        ? await getBlobFromUrl(primaryUrl!)
        : null;
      const secondaryBlob = needsSecondaryBlob
        ? await getBlobFromUrl(secondaryUrl!)
        : null;

      if (selection.primary && primaryBlob) {
        assertImageMedia(primaryMedia, "Primary");
        const primaryFilename = `primary.${await detectedMediaExtension(primaryMedia, primaryBlob)}`;
        const preparedBlob = await prepareMediaBlob(
          primaryBlob,
          primaryFilename,
          post,
        );
        addFile(primaryFilename, await preparedBlob.arrayBuffer());
        if (await needsXmpSidecar(primaryBlob)) {
          addFile("primary.xmp", createXmpSidecar(post));
        }
      }
      if (selection.secondary && secondaryBlob) {
        assertImageMedia(secondaryMedia, "Secondary");
        const secondaryFilename = `secondary.${await detectedMediaExtension(secondaryMedia, secondaryBlob)}`;
        const preparedBlob = await prepareMediaBlob(
          secondaryBlob,
          secondaryFilename,
          post,
        );
        addFile(secondaryFilename, await preparedBlob.arrayBuffer());
        if (await needsXmpSidecar(secondaryBlob)) {
          addFile("secondary.xmp", createXmpSidecar(post));
        }
      }
      if (needsMerged) {
        assertImageMedia(primaryMedia, "Primary");
        assertImageMedia(secondaryMedia, "Secondary");
        const mergedBlob = await prepareMediaBlob(
          await createMergedImage(primaryUrl!, secondaryUrl!, options),
          "merged.jpg",
          post,
        );
        addFile("merged.jpg", await mergedBlob.arrayBuffer());
      }
      checkDownloadCancellation(signal);
      onProgress?.({ completed: ++completed, total, phase: "preparing" });
    }
    checkDownloadCancellation(signal);
    onProgress?.({ completed: 0, total, phase: "compressing" });
    checkDownloadCancellation(signal);
    let progressFailure: { error: unknown } | undefined;
    const zipBlob = await zip.generateAsync({ type: "blob" }, ({ percent }) => {
      if (signal?.aborted || progressFailure) return;
      try {
        onProgress?.({
          completed: (percent / 100) * total,
          total,
          phase: "compressing",
        });
      } catch (error) {
        // JSZip invokes this callback from its stream, outside promise error handling.
        progressFailure = { error };
      }
    });
    checkDownloadCancellation(signal);
    if (progressFailure) throw progressFailure.error;
    onProgress?.({ completed: total, total, phase: "done" });
    return { blob: zipBlob, filename: `${zipName}.zip` };
  }
}

export async function downloadPosts(
  posts: (Post | Memory)[],
  mediaMap: MediaMap,
  request: DownloadRequest,
  zipName: string,
  options?: DownloadOptions,
) {
  const artifact = await prepareDownloadArtifact(
    posts,
    mediaMap,
    request,
    zipName,
    options,
  );
  checkDownloadCancellation(options?.signal);
  triggerDownload(artifact.blob, artifact.filename, artifact.lastModified);
}
