import type JSZip from "jszip";
import type { MediaMap } from "../types";
import { ArchiveParseError, ArchiveReadBudget } from "./limits";
import { normalizePath, relativeExportPath } from "./paths";

const DEFAULT_URL_CAPACITY = 48;

interface MediaResolverOptions {
  exportRoot?: string;
  cacheCapacity?: number;
  readBudget?: ArchiveReadBudget;
}

export class MediaResolver {
  private archive: JSZip | null;
  private staticMedia: MediaMap | null = null;
  private readonly entries = new Map<string, string>();
  private readonly urls = new Map<string, string>();
  private readonly pendingUrls = new Map<string, Promise<string | undefined>>();
  private readonly pendingBlobs = new Map<string, Promise<Blob | null>>();
  private readonly unreadableEntries = new Map<
    string,
    ArchiveParseError | null
  >();
  private readonly lifetime = new AbortController();
  private readonly cacheCapacity: number;
  private readonly readBudget: ArchiveReadBudget;

  constructor(archive: JSZip | null, options: MediaResolverOptions = {}) {
    this.archive = archive;
    this.cacheCapacity = options.cacheCapacity ?? DEFAULT_URL_CAPACITY;
    if (!Number.isSafeInteger(this.cacheCapacity) || this.cacheCapacity < 1) {
      throw new RangeError(
        "Media URL cache capacity must be a positive integer.",
      );
    }
    this.readBudget = options.readBudget ?? new ArchiveReadBudget();

    const normalizedAliases = new Map<string, string>();
    for (const entry of Object.values(archive?.files ?? {})) {
      if (entry.dir) continue;
      const path = relativeExportPath(entry.name, options.exportRoot ?? "");
      if (
        path === null ||
        !["Photos/", "conversations/", "profile-pictures/"].some((prefix) =>
          path.startsWith(prefix),
        )
      ) {
        continue;
      }
      this.entries.set(entry.name, entry.name);
      this.entries.set(path, entry.name);
      const normalized = normalizePath(path);
      if (normalized !== path) normalizedAliases.set(normalized, entry.name);
    }
    for (const [path, name] of normalizedAliases) {
      if (!this.entries.has(path)) this.entries.set(path, name);
    }
  }

  static fromMap(map: MediaMap): MediaResolver {
    const resolver = new MediaResolver(null);
    resolver.staticMedia = map;
    return resolver;
  }

  get invalidMedia(): number {
    return this.unreadableEntries.size;
  }

  get recognizedMedia(): number {
    return new Set(this.entries.values()).size;
  }

  async resolveUrl(path: string): Promise<string | undefined> {
    if (this.staticMedia) return this.staticUrl(path);
    const name = this.entryName(path);
    if (!name) return undefined;

    const cached = this.urls.get(name);
    if (cached !== undefined) {
      this.urls.delete(name);
      this.urls.set(name, cached);
      return cached;
    }

    const pending = this.pendingUrls.get(name);
    if (pending) return pending;

    const request = this.resolveBlob(name)
      .then((blob) => {
        if (!blob || this.lifetime.signal.aborted) return undefined;
        const url = URL.createObjectURL(blob);
        this.urls.set(name, url);
        if (this.urls.size > this.cacheCapacity) {
          const oldest = this.urls.entries().next().value;
          if (oldest) {
            this.urls.delete(oldest[0]);
            URL.revokeObjectURL(oldest[1]);
          }
        }
        return url;
      })
      .finally(() => this.pendingUrls.delete(name));

    this.pendingUrls.set(name, request);
    return request;
  }

  async resolveBlob(path: string): Promise<Blob | null> {
    if (this.staticMedia) {
      const url = this.staticUrl(path);
      if (!url) return null;
      try {
        const response = await fetch(url, { signal: this.lifetime.signal });
        return response.ok ? await response.blob() : null;
      } catch {
        return null;
      }
    }

    const name = this.entryName(path);
    if (!name) return null;
    const failure = this.unreadableEntries.get(name);
    if (failure) throw failure;
    if (failure === null) return null;

    const pending = this.pendingBlobs.get(name);
    if (pending) return pending;

    const entry = this.archive?.files[name];
    if (!entry) return null;

    const request = this.inflate(entry).finally(() =>
      this.pendingBlobs.delete(name),
    );
    this.pendingBlobs.set(name, request);
    return request;
  }

  private async inflate(entry: JSZip.JSZipObject): Promise<Blob | null> {
    const chunks: BlobPart[] = [];
    try {
      await this.readBudget.read(
        entry,
        (chunk) => chunks.push(chunk),
        this.lifetime.signal,
      );
      return new Blob(chunks);
    } catch (error) {
      if (this.lifetime.signal.aborted) return null;
      const archiveFailure = error instanceof ArchiveParseError ? error : null;
      this.unreadableEntries.set(entry.name, archiveFailure);
      if (archiveFailure) throw archiveFailure;
      return null;
    }
  }

  private entryName(path: string): string | undefined {
    const relative = path.replace(/^\/+/, "");
    return (
      this.entries.get(relative) ?? this.entries.get(normalizePath(relative))
    );
  }

  private staticUrl(path: string): string | undefined {
    const map = this.staticMedia;
    if (!map) return undefined;
    if (Object.hasOwn(map, path)) return map[path];
    const normalized = normalizePath(path);
    return Object.hasOwn(map, normalized) ? map[normalized] : undefined;
  }

  // Compatibility for callers that require a synchronous map. They own these URLs.
  async materialize(
    onProgress: (completed: number, total: number) => void,
  ): Promise<MediaMap> {
    const urls = new Map<string, string>();
    const names = new Set(this.entries.values());
    let completed = 0;
    try {
      for (const name of names) {
        const blob = await this.resolveBlob(name);
        if (blob) urls.set(name, URL.createObjectURL(blob));
        onProgress(++completed, names.size);
      }
      const media: MediaMap = {};
      for (const [path, name] of this.entries) {
        const url = urls.get(name);
        if (url !== undefined) media[path] = url;
      }
      return media;
    } catch (error) {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      throw error;
    }
  }

  dispose(): void {
    this.lifetime.abort();
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
    this.pendingUrls.clear();
    this.pendingBlobs.clear();
    this.entries.clear();
    this.archive = null;
    this.staticMedia = null;
  }
}
