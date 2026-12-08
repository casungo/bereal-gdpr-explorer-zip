<script lang="ts">
  import { Camera, X } from "@lucide/svelte";
  import { format } from "date-fns";
  import type { Snippet } from "svelte";
  import type { TimelineEntry } from "./MediaTimelineView.svelte";

  let {
    month,
    entries,
    preview,
    metadata,
    actions,
  }: {
    month: Date;
    entries: TimelineEntry[];
    preview: Snippet<[TimelineEntry]>;
    metadata: Snippet<[TimelineEntry]>;
    actions: Snippet<[TimelineEntry]>;
  } = $props();

  const weekdays = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ];
  const days = $derived.by(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const leadingDays = (month.getDay() + 6) % 7;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
    const byDay = new Map<number, TimelineEntry[]>();
    for (const entry of entries) {
      const day = entry.date.getDate();
      const group = byDay.get(day);
      if (group) group.push(entry);
      else byDay.set(day, [entry]);
    }
    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - leadingDays + 1;
      if (day < 1 || day > daysInMonth) return null;
      const dayEntries = byDay.get(day) ?? [];
      const thumbnail = dayEntries
        .map(({ primarySrc, secondarySrc }) => primarySrc ?? secondarySrc)
        .find(Boolean);
      return {
        day,
        date: new Date(year, monthIndex, day),
        entries: dayEntries,
        thumbnail,
      };
    });
  });

  let dialog: HTMLDialogElement;
  let activeDay = $state<number | null>(null);
  let activeEntryIndex = $state(0);
  const day = $derived(days.find((cell) => cell?.day === activeDay));
  const activeEntry = $derived(day?.entries[activeEntryIndex]);
  const dateLabel = $derived(day ? format(day.date, "EEEE, MMMM d, yyyy") : "");

  function openDay(dayNumber: number) {
    activeDay = dayNumber;
    activeEntryIndex = 0;
    dialog.showModal();
  }
</script>

<div class="mx-auto max-w-3xl">
  <div
    class="grid grid-cols-7 gap-1 pb-1 text-center text-xs font-medium text-base-content/70 sm:gap-2"
  >
    {#each weekdays as weekday}
      <abbr class="no-underline" title={weekday}>{weekday.slice(0, 3)}</abbr>
    {/each}
  </div>
  <div class="grid grid-cols-7 gap-1 sm:gap-2">
    {#each days as cell}
      {#if cell?.entries.length}
        <button
          type="button"
          class="relative isolate flex aspect-square min-h-8 items-end justify-start overflow-hidden rounded-md bg-base-200 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:rounded-lg"
          aria-label={`Preview ${format(cell.date, "EEEE, MMMM d, yyyy")}, ${cell.entries.length} ${cell.entries.length === 1 ? "item" : "items"}`}
          aria-haspopup="dialog"
          onclick={() => openDay(cell.day)}
        >
          {#if cell.thumbnail}
            <img
              class="absolute inset-0 -z-10 size-full object-cover"
              src={cell.thumbnail}
              alt=""
              loading="lazy"
              decoding="async"
            />
          {:else}
            <Camera
              class="absolute left-1/2 top-1/2 size-4 -translate-1/2 text-base-content/60"
            />
          {/if}
          <span
            class="m-0.5 min-w-4 rounded bg-black/75 px-1 text-center text-[10px] font-semibold text-white sm:m-1.5 sm:text-xs"
          >
            {cell.day}
          </span>
        </button>
      {:else if cell}
        <div
          class="flex aspect-square min-h-8 items-start rounded-md border border-base-300 bg-base-200/50 px-1 pt-0.5 text-xs text-base-content/65 sm:rounded-lg sm:px-2 sm:pt-1"
        >
          {cell.day}
        </div>
      {:else}
        <div aria-hidden="true"></div>
      {/if}
    {/each}
  </div>
</div>

<dialog
  bind:this={dialog}
  class="modal"
  aria-label="Calendar day preview"
  onclose={() => (activeDay = null)}
>
  <div class="modal-box max-w-sm p-3 sm:p-4">
    <div class="mb-3 flex items-start justify-between gap-2">
      <h4 class="self-center text-base font-semibold">{dateLabel}</h4>
      <form method="dialog">
        <button
          type="submit"
          class="btn btn-ghost btn-sm btn-square"
          aria-label="Close calendar preview"
        >
          <X class="size-5" />
        </button>
      </form>
    </div>

    {#if activeEntry && day}
      {#if day.entries.length > 1}
        <label class="mb-3 flex items-center gap-2 text-sm">
          Item
          <select class="select select-sm" bind:value={activeEntryIndex}>
            {#each day.entries as entry, index (entry.key)}
              <option value={index}
                >{index + 1} of {day.entries.length} · {format(
                  entry.date,
                  "p",
                )}</option
              >
            {/each}
          </select>
        </label>
      {/if}

      {#key activeEntry.key}
        <div
          class="mx-auto overflow-hidden rounded-lg"
          style:max-width={`min(100%, ${activeEntry.imageAspectRatio * 50}dvh)`}
        >
          {@render preview(activeEntry)}
        </div>
      {/key}
      <div class="mt-3 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <time
            class="text-sm text-base-content/70"
            datetime={activeEntry.date.toISOString()}
          >
            {format(activeEntry.date, "p")}
          </time>
          {@render actions(activeEntry)}
        </div>
        {@render metadata(activeEntry)}
      </div>
    {/if}
  </div>
  <form method="dialog" class="modal-backdrop">
    <button type="submit" tabindex="-1" aria-label="Close calendar preview"
    ></button>
  </form>
</dialog>
