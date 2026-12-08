<script lang="ts" module>
  import type { Memory, Post } from "@/lib/types";

  export interface TimelineEntry {
    key: number;
    item: Post | Memory;
    date: Date;
    primarySrc?: string;
    secondarySrc?: string;
    videoSrc?: string;
    imageAspectRatio: number;
    videoAspectRatio: number;
  }
</script>

<script lang="ts">
  import {
    CalendarDays,
    Camera,
    ChevronDown,
    Clock,
    Download,
    Eye,
    LayoutGrid,
    MapPin,
    MessageCircle,
    Music2,
    RefreshCcw,
    Search,
    Video,
  } from "@lucide/svelte";
  import { format, formatDistanceToNow } from "date-fns";
  import type { Comment, MediaMap } from "@/lib/types";
  import { safeExternalUrl } from "@/lib/url";
  import DownloadDialog from "./DownloadDialog.svelte";
  import EmptyState from "./EmptyState.svelte";
  import FilterBar, { type SortOption } from "./FilterBar.svelte";
  import MediaPreview from "./MediaPreview.svelte";
  import MemoryCalendar from "./MemoryCalendar.svelte";

  type DateRange = { from?: Date; to?: Date };

  let {
    items,
    itemName,
    media,
    comments,
  }: {
    items: (Post | Memory)[];
    itemName: "post" | "memory";
    media: MediaMap;
    comments?: Comment[];
  } = $props();

  const isPosts = $derived(itemName === "post");
  const pluralName = $derived(isPosts ? "posts" : "memories");
  const emptyIcon = $derived(isPosts ? Camera : Clock);
  const sortOptions = $derived<SortOption[]>([
    { value: "takenAt-desc", label: "Newest first" },
    { value: "takenAt-asc", label: "Oldest first" },
    ...(isPosts
      ? [
          { value: "lateInSeconds-asc", label: "On time first" },
          { value: "lateInSeconds-desc", label: "Latest first" },
        ]
      : []),
  ]);

  let sort = $state("takenAt-desc");
  let dateRange = $state<DateRange>();
  let visibility = $state("all");
  let search = $state("");
  let view = $state<"grid" | "calendar">("grid");
  let openMonths = $state<string[] | null>(null);
  let selectedKeys = $state<Set<number>>(new Set());
  let download = $state({
    open: false,
    items: [] as (Post | Memory)[],
    name: "",
  });

  const commentsByPost = $derived.by(() => {
    const matches = new Map<string, Comment[]>();
    for (const comment of comments ?? []) {
      const group = matches.get(comment.postId);
      if (group) group.push(comment);
      else matches.set(comment.postId, [comment]);
    }
    return matches;
  });

  const entries = $derived(
    items.map((item, key): TimelineEntry => {
      const memory = "takenTime" in item ? item : undefined;
      const date = new Date(memory?.takenTime ?? item.takenAt ?? "");
      const primary = memory?.frontImage ?? item.primary;
      const secondary = memory?.backImage ?? item.secondary;
      const video = item.btsMedia ?? memory?.video;
      return {
        key,
        item,
        date,
        primarySrc: primary?.path ? media[primary.path] : undefined,
        secondarySrc: secondary?.path ? media[secondary.path] : undefined,
        videoSrc: video?.path ? media[video.path] : undefined,
        imageAspectRatio:
          primary?.width && primary.height
            ? primary.width / primary.height
            : 3 / 4,
        videoAspectRatio:
          video?.width && video.height ? video.width / video.height : 16 / 9,
      };
    }),
  );

  const filtered = $derived.by(() => {
    const from = dateRange?.from
      ? new Date(dateRange.from).setHours(0, 0, 0, 0)
      : -Infinity;
    const to = dateRange?.to
      ? new Date(dateRange.to).setHours(23, 59, 59, 999)
      : Infinity;
    const searchTerms = search.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = entries.filter(({ item, date }) => {
      const timestamp = date.getTime();
      if (!Number.isFinite(timestamp) || timestamp < from || timestamp > to)
        return false;

      const audiences = item.visibility;
      const isFriendsOfFriends = audiences?.includes("friends-of-friends");
      if (
        visibility === "friends" &&
        (!audiences?.length || isFriendsOfFriends)
      )
        return false;
      if (visibility === "friends-of-friends" && !isFriendsOfFriends)
        return false;

      if (!searchTerms.length) return true;
      const music = "music" in item ? item.music : undefined;
      const location = locationLabel(item);
      const coordinates = item.location
        ? `${item.location.latitude},${item.location.longitude}`
        : "";
      const searchable = [
        item.caption,
        location,
        coordinates,
        music?.track,
        music?.artist,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return searchTerms.every((term) => searchable.includes(term));
    });
    return matches.sort((a, b) => {
      switch (sort) {
        case "takenAt-asc":
          return a.date.getTime() - b.date.getTime();
        case "lateInSeconds-asc":
          return (a.item.lateInSeconds ?? 0) - (b.item.lateInSeconds ?? 0);
        case "lateInSeconds-desc":
          return (b.item.lateInSeconds ?? 0) - (a.item.lateInSeconds ?? 0);
        default:
          return b.date.getTime() - a.date.getTime();
      }
    });
  });

  const months = $derived.by(() => {
    const grouped = new Map<string, TimelineEntry[]>();
    for (const entry of filtered) {
      const key = format(entry.date, "yyyy-MM");
      const month = grouped.get(key);
      if (month) month.push(entry);
      else grouped.set(key, [entry]);
    }
    return [...grouped].map(([key, entries]) => {
      const [year, month] = key.split("-").map(Number);
      return { key, date: new Date(year, month - 1, 1), entries };
    });
  });

  const expandedMonths = $derived(
    openMonths ??
      months
        .slice(0, months.length > 3 ? 2 : months.length)
        .map(({ key }) => key),
  );
  const visibleEntries = $derived(
    months
      .filter(({ key }) => expandedMonths.includes(key))
      .flatMap(({ entries }) => entries),
  );
  const selectedEntries = $derived(
    entries.filter(({ key }) => selectedKeys.has(key)),
  );
  const allVisibleSelected = $derived(
    visibleEntries.every(({ key }) => selectedKeys.has(key)),
  );

  function clearFilters() {
    dateRange = undefined;
    visibility = "all";
    search = "";
    openMonths = null;
  }

  function toggleMonth(key: string) {
    openMonths = expandedMonths.includes(key)
      ? expandedMonths.filter((month) => month !== key)
      : [...expandedMonths, key];
  }

  function selectEntry(key: number, checked: boolean) {
    const selection = new Set(selectedKeys);
    if (checked) selection.add(key);
    else selection.delete(key);
    selectedKeys = selection;
  }

  function selectVisible() {
    selectedKeys = new Set([
      ...selectedKeys,
      ...visibleEntries.map(({ key }) => key),
    ]);
  }

  function openDownload(entries: TimelineEntry[], name: string) {
    download = { open: true, items: entries.map(({ item }) => item), name };
  }

  function locationLabel(item: Post | Memory): string {
    return item.location
      ? `${item.location.latitude.toFixed(4)}, ${item.location.longitude.toFixed(4)}`
      : "";
  }
</script>

{#snippet preview(entry: TimelineEntry)}
  <MediaPreview
    primarySrc={entry.primarySrc}
    secondarySrc={entry.secondarySrc}
    videoSrc={entry.videoSrc}
    altPrimary={`Primary ${itemName} image`}
    altSecondary={`Secondary ${itemName} image`}
    imageAspectRatio={entry.imageAspectRatio}
    videoAspectRatio={entry.videoAspectRatio}
  />
{/snippet}

{#snippet actions(entry: TimelineEntry)}
  {@const dateLabel = format(entry.date, "MMMM d, yyyy")}
  <div class="flex shrink-0 items-center gap-1">
    <label class="flex size-8 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        class="checkbox checkbox-primary checkbox-sm"
        aria-label={`Select ${itemName} from ${dateLabel}`}
        checked={selectedKeys.has(entry.key)}
        onchange={(event) =>
          selectEntry(entry.key, event.currentTarget.checked)}
      />
    </label>
    <button
      type="button"
      class="btn btn-ghost btn-sm btn-square"
      aria-label={`Download ${itemName} from ${dateLabel}`}
      title={`Download ${itemName}`}
      onclick={() =>
        openDownload(
          [entry],
          `bereal-${itemName}-${format(entry.date, "yyyy-MM-dd")}`,
        )}
    >
      <Download class="size-4" />
    </button>
  </div>
{/snippet}

{#snippet metadata(entry: TimelineEntry)}
  {@const { item } = entry}
  {@const music = "music" in item ? item.music : undefined}
  {@const musicLink = safeExternalUrl(music?.openUrl)}
  {@const location = item.location}
  {@const locationLink =
    location &&
    safeExternalUrl(
      `https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=16/${location.latitude}/${location.longitude}`,
    )}
  {@const matchingComments =
    isPosts && item.id ? commentsByPost.get(item.id) : undefined}
  {@const isLate =
    "isLate" in item
      ? item.isLate
      : typeof item.lateInSeconds === "number"
        ? item.lateInSeconds > 300
        : undefined}

  {#if item.caption}
    <p class="text-sm wrap-anywhere whitespace-pre-wrap">{item.caption}</p>
  {/if}

  {#if isPosts}
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/70">
      <span class="inline-flex items-center gap-1.5">
        <RefreshCcw class="size-4 shrink-0" />
        {item.retakeCounter === undefined
          ? "Retakes unavailable"
          : `${item.retakeCounter} retake${item.retakeCounter === 1 ? "" : "s"}`}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <Eye class="size-4 shrink-0" />
        {item.visibility?.length
          ? item.visibility.join(", ")
          : "Audience unavailable"}
      </span>
    </div>
  {/if}

  {#if isLate !== undefined || entry.videoSrc || (isPosts && item.isMemory) || locationLink || music}
    <div class="flex flex-wrap items-center gap-2">
      {#if isLate !== undefined}
        <span
          class="badge badge-sm"
          class:badge-warning={isLate}
          class:badge-success={!isLate}
        >
          {isLate ? "Late" : "On time"}{isLate &&
          typeof item.lateInSeconds === "number"
            ? ` (${Math.round(item.lateInSeconds / 60)}m)`
            : ""}
        </span>
      {/if}
      {#if entry.videoSrc}
        <span class="badge badge-sm badge-soft"
          ><Video class="size-3" /> Video</span
        >
      {/if}
      {#if isPosts && item.isMemory}
        <span class="badge badge-sm badge-soft">Memory</span>
      {/if}
      {#if locationLink}
        <a
          class="badge badge-sm badge-outline h-auto min-h-5 max-w-full py-0.5 hover:bg-base-200"
          href={locationLink}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open location ${locationLabel(item)} in OpenStreetMap`}
        >
          <MapPin class="size-3 shrink-0" />
          <span class="wrap-anywhere">{locationLabel(item)}</span>
        </a>
      {/if}
      {#if music}
        {#snippet musicLabel()}
          <Music2 class="size-3 shrink-0" />
          <span class="wrap-anywhere">{music.track} · {music.artist}</span>
        {/snippet}
        {#if musicLink}
          <a
            class="badge badge-sm badge-outline h-auto min-h-5 max-w-full py-0.5 hover:bg-base-200"
            href={musicLink}
            target="_blank"
            rel="noopener noreferrer"
          >
            {@render musicLabel()}
          </a>
        {:else}
          <span
            class="badge badge-sm badge-soft h-auto min-h-5 max-w-full py-0.5"
          >
            {@render musicLabel()}
          </span>
        {/if}
      {/if}
    </div>
  {/if}

  {#if matchingComments?.length}
    <details class="rounded-lg border border-base-300 px-3 py-2 text-sm">
      <summary class="cursor-pointer">
        <span class="inline-flex items-center gap-1 align-middle">
          <MessageCircle class="size-3.5" />
          {matchingComments.length}
          {matchingComments.length === 1 ? "comment" : "comments"}
        </span>
      </summary>
      <ul class="mt-2 space-y-2">
        {#each matchingComments as comment}
          <li class="wrap-anywhere">
            {#if comment.author?.username}<strong
                >{comment.author.username}</strong
              >{/if}
            <p class="whitespace-pre-wrap">{comment.text}</p>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
{/snippet}

{#if items.length === 0}
  <EmptyState
    icon={emptyIcon}
    title={`No ${pluralName} found`}
    description={isPosts
      ? "This export does not include regular BeReal posts."
      : "This export does not include BeReal memories."}
  />
{:else}
  <div class="space-y-4">
    <div class="flex flex-wrap items-center gap-3">
      <label class="input input-sm min-w-0 flex-1">
        <Search class="size-4 shrink-0 text-base-content/70" />
        <input
          type="search"
          placeholder={isPosts
            ? "Search captions or locations"
            : "Search captions, locations or music"}
          aria-label={`Search ${pluralName}`}
          bind:value={search}
          oninput={() => (openMonths = null)}
        />
      </label>
      <div class="join" role="group" aria-label="Timeline view">
        <button
          type="button"
          class="btn btn-sm join-item"
          class:btn-active={view === "grid"}
          aria-pressed={view === "grid"}
          onclick={() => (view = "grid")}
        >
          <LayoutGrid class="size-4" /> Grid
        </button>
        <button
          type="button"
          class="btn btn-sm join-item"
          class:btn-active={view === "calendar"}
          aria-pressed={view === "calendar"}
          onclick={() => (view = "calendar")}
        >
          <CalendarDays class="size-4" /> Calendar
        </button>
      </div>
    </div>

    <FilterBar
      {sortOptions}
      {sort}
      onSortChange={(value) => {
        sort = value;
        openMonths = null;
      }}
      {dateRange}
      onDateRangeChange={(range) => {
        dateRange = range;
        openMonths = null;
      }}
      {visibility}
      onVisibilityChange={(value) => {
        visibility = value;
        openMonths = null;
      }}
      onCollapseAll={() => (openMonths = [])}
      onExpandAll={() => (openMonths = months.map(({ key }) => key))}
      onDownloadAll={() => openDownload(filtered, `bereal-${pluralName}-all`)}
      showVisibilityFilter={isPosts}
      resultSummary={`${filtered.length} of ${items.length} ${pluralName}`}
      downloadDisabled={filtered.length === 0}
    />

    <div
      class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-base-300 bg-base-100 px-3 py-2"
    >
      <span class="mr-auto text-sm font-medium" aria-live="polite">
        {selectedEntries.length} selected
      </span>
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        onclick={selectVisible}
        disabled={allVisibleSelected}
      >
        Select all visible
      </button>
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        onclick={() => (selectedKeys = new Set())}
        disabled={!selectedEntries.length}
      >
        Clear
      </button>
      <button
        type="button"
        class="btn btn-primary btn-sm"
        onclick={() =>
          openDownload(selectedEntries, `bereal-${pluralName}-selected`)}
        disabled={!selectedEntries.length}
      >
        <Download class="size-4" /> Download selected
      </button>
    </div>

    {#each months as month (month.key)}
      {@const expanded = expandedMonths.includes(month.key)}
      {@const monthLabel = format(month.date, "MMMM yyyy")}
      <section
        class="card overflow-hidden border border-base-300 bg-base-100 shadow-sm"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 p-3 sm:p-4"
        >
          <h3 class="min-w-0 flex-1">
            <button
              type="button"
              class="btn btn-ghost h-auto min-h-9 w-full justify-start gap-x-2 px-2 py-1 text-left"
              aria-expanded={expanded}
              onclick={() => toggleMonth(month.key)}
            >
              <ChevronDown
                class="size-4 shrink-0 transition-transform motion-reduce:transition-none {expanded
                  ? 'rotate-180'
                  : ''}"
              />
              <span class="text-base font-semibold">{monthLabel}</span>
              <span class="text-sm font-normal text-base-content/70"
                >({month.entries.length})</span
              >
            </button>
          </h3>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-label={`Download ${monthLabel}`}
            onclick={() =>
              openDownload(month.entries, `bereal-${pluralName}-${month.key}`)}
          >
            <Download class="size-4" /> Download Month
          </button>
        </div>

        {#if expanded}
          {#if view === "calendar"}
            <div class="px-3 pb-3 sm:px-4 sm:pb-4">
              <MemoryCalendar
                month={month.date}
                entries={month.entries}
                {preview}
                {metadata}
                {actions}
              />
            </div>
          {:else}
            <div
              class="grid gap-4 p-3 pt-0 sm:p-4 sm:pt-0 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {#each month.entries as entry (entry.key)}
                <article
                  class="card min-w-0 overflow-hidden border border-base-300 bg-base-100 shadow-sm"
                >
                  {@render preview(entry)}
                  <div class="card-body gap-3 p-4">
                    <div
                      class="flex flex-wrap items-start justify-between gap-1"
                    >
                      <div>
                        <h4 class="text-sm font-semibold">
                          <time datetime={entry.date.toISOString()}
                            >{format(entry.date, "MMMM d, yyyy")}</time
                          >
                        </h4>
                        <p class="text-xs text-base-content/70">
                          {formatDistanceToNow(entry.date, { addSuffix: true })}
                        </p>
                      </div>
                      {@render actions(entry)}
                    </div>
                    {@render metadata(entry)}
                  </div>
                </article>
              {/each}
            </div>
          {/if}
        {/if}
      </section>
    {:else}
      <EmptyState
        icon={emptyIcon}
        title={`No ${pluralName} match these filters`}
        description="Try a different search or date range."
        actionLabel="Clear filters"
        onAction={clearFilters}
      />
    {/each}
  </div>
{/if}

<DownloadDialog
  isOpen={download.open}
  onOpenChange={(open) => (download.open = open)}
  posts={download.items}
  mediaMap={media}
  defaultZipName={download.name}
  {itemName}
/>
