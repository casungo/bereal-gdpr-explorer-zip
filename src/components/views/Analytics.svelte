<script lang="ts">
  import SortButton from "@/components/ui/SortButton.svelte";
  import SortableHeader from "@/components/ui/SortableHeader.svelte";
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import type { AnalyticsEvent } from "@/lib/types";
  import {
    aggregateAnalytics,
    normalizeAnalyticsTimestamp,
  } from "@/lib/analytics";
  import { createSortableData } from "@/lib/sortable.svelte.ts";
  import { exportToCsv } from "@/lib/export";
  import { BarChart3, Download, Search } from "@lucide/svelte";

  interface Props {
    events?: AnalyticsEvent[];
    privacyMode?: boolean;
  }

  let { events = [], privacyMode = false }: Props = $props();

  let search = $state("");
  let pageSize = $state(50);
  let page = $state(1);

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dateFormatter = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone,
  });
  const eventsSortable = createSortableData<AnalyticsEvent>(() => events);
  const summary = $derived(aggregateAnalytics(events, timeZone));
  const maxHourlyCount = $derived(Math.max(1, ...summary.hourlyCounts));

  const matchingEvents = $derived.by(() => {
    const query = search.trim().toLowerCase();
    const sortedEvents = eventsSortable.sortedItems;
    if (!query) return sortedEvents;
    return sortedEvents.filter((event) => {
      const fields = [event.event_type, event.platform, event.device_type];
      if (!privacyMode) fields.push(event.country, event.city);
      return fields.some((value) => value?.toLowerCase().includes(query));
    });
  });
  const pageCount = $derived(
    Math.max(1, Math.ceil(matchingEvents.length / pageSize)),
  );
  const currentPage = $derived(Math.min(page, pageCount));
  const pageStart = $derived((currentPage - 1) * pageSize);
  const pageEvents = $derived(
    matchingEvents.slice(pageStart, pageStart + pageSize),
  );

  function sortEvents(key: "event_type" | "event_time") {
    eventsSortable.requestSort(key);
    page = 1;
  }

  function displayTime(value: number) {
    const date = normalizeAnalyticsTimestamp(value);
    return date ? dateFormatter.format(date) : "Invalid Date";
  }

  function displayValue(value: string | undefined) {
    return value?.trim() || "Unknown";
  }

  function displayLocation(event: AnalyticsEvent) {
    return privacyMode
      ? "Hidden in privacy mode"
      : `${displayValue(event.city)}, ${displayValue(event.country)}`;
  }

  function handleExport() {
    const dataToExport = eventsSortable.sortedItems.map((event) => ({
      event_type: event.event_type,
      event_time: displayTime(event.event_time),
      device_type: `${displayValue(event.device_type)} (${displayValue(event.platform)})`,
      location: displayLocation(event),
    }));
    exportToCsv(dataToExport, "analytics_events.csv");
  }
</script>

{#if events.length === 0}
  <EmptyState icon={BarChart3} title="No analytics events found" />
{:else}
  <div class="space-y-6">
    <div class="card bg-base-100 shadow-xl">
      <div class="card-body">
        <div class="flex flex-wrap justify-between items-start gap-4 mb-4">
          <div>
            <h2 class="card-title">Analytics Events</h2>
            <p class="text-base-content/70">
              A local summary of {events.length} events. Times and active days use
              {timeZone}.
            </p>
          </div>
          <button class="btn btn-outline btn-sm" onclick={handleExport}>
            <Download class="w-4 h-4 mr-2" />
            Export CSV
          </button>
        </div>

        {#if summary.validTotal === 0}
          <div class="alert alert-warning">
            None of the {summary.invalidTotal} analytics events had a usable timestamp.
            The raw rows remain available below.
          </div>
        {:else}
          <div
            class="stats stats-vertical sm:stats-horizontal bg-base-200 mb-6"
          >
            <div class="stat">
              <div class="stat-title">Usable events</div>
              <div class="stat-value text-primary">{summary.validTotal}</div>
            </div>
            <div class="stat">
              <div class="stat-title">Active local days</div>
              <div class="stat-value">{summary.activeDays}</div>
            </div>
          </div>

          {#if summary.invalidTotal > 0}
            <div class="alert alert-warning mb-6">
              {summary.invalidTotal}
              {summary.invalidTotal === 1 ? "event has" : "events have"} an invalid
              timestamp and were excluded from the summary.
            </div>
          {/if}

          <div class="grid lg:grid-cols-2 gap-6">
            <section>
              <h3 class="font-semibold mb-3">Top event types</h3>
              <ol class="space-y-2">
                {#each summary.topEventTypes as item}
                  <li class="flex justify-between gap-4">
                    <span class="truncate">{item.label}</span>
                    <span class="badge badge-ghost">{item.count}</span>
                  </li>
                {/each}
              </ol>
            </section>

            <section>
              <h3 class="font-semibold mb-3">Events by local hour</h3>
              <div class="hour-chart" aria-label="Event counts for each hour">
                {#each summary.hourlyCounts as count, hour}
                  <div class="hour-column" title={`${hour}:00 — ${count}`}>
                    <div
                      class="hour-bar"
                      style:height={`${(count / maxHourlyCount) * 100}%`}
                    ></div>
                    <span>{hour % 6 === 0 ? hour : ""}</span>
                  </div>
                {/each}
              </div>
            </section>

            <section>
              <h3 class="font-semibold mb-3">Platforms</h3>
              <ul class="space-y-2">
                {#each summary.platformCounts as item}
                  <li class="flex justify-between">
                    <span>{item.label}</span><span>{item.count}</span>
                  </li>
                {/each}
              </ul>
            </section>

            <section>
              <h3 class="font-semibold mb-3">Devices</h3>
              <ul class="space-y-2">
                {#each summary.deviceCounts as item}
                  <li class="flex justify-between">
                    <span>{item.label}</span><span>{item.count}</span>
                  </li>
                {/each}
              </ul>
            </section>
          </div>

          {#if !privacyMode}
            <details class="mt-6">
              <summary class="cursor-pointer font-semibold">
                Country counts (sensitive)
              </summary>
              <p class="text-sm text-base-content/60 my-3">
                These values come directly from the local analytics export.
              </p>
              <ul class="max-w-md space-y-2">
                {#each summary.countryCounts as item}
                  <li class="flex justify-between">
                    <span>{item.label}</span><span>{item.count}</span>
                  </li>
                {/each}
              </ul>
            </details>
          {/if}
        {/if}
      </div>
    </div>

    <section class="card bg-base-100 shadow-xl">
      <div class="card-body">
        <h3 class="card-title">Raw source events</h3>

        <div class="flex flex-wrap items-end justify-between gap-3">
          <label class="input w-full sm:max-w-sm">
            <Search class="size-4 opacity-60" />
            <input
              type="search"
              aria-label="Search raw events"
              placeholder={privacyMode
                ? "Search by event type or device"
                : "Search by event type, device, city, or country"}
              bind:value={search}
              oninput={() => (page = 1)}
            />
          </label>
          <label class="flex items-center gap-2 text-sm">
            Rows per page
            <select
              class="select select-sm w-auto"
              bind:value={pageSize}
              onchange={() => (page = 1)}
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        {#if pageEvents.length === 0}
          <EmptyState
            icon={Search}
            title="No events match this search"
            actionLabel="Clear search"
            onAction={() => {
              search = "";
              page = 1;
            }}
          />
        {:else}
          <div class="hidden overflow-x-auto md:block">
            <table class="table table-zebra w-full">
              <thead>
                <tr>
                  <SortableHeader
                    label="Event type"
                    direction={eventsSortable.getSortDirection("event_type")}
                    onSort={() => sortEvents("event_type")}
                  />
                  <SortableHeader
                    label="Time"
                    direction={eventsSortable.getSortDirection("event_time")}
                    onSort={() => sortEvents("event_time")}
                  />
                  <th scope="col">Device</th>
                  <th scope="col">Location</th>
                </tr>
              </thead>
              <tbody>
                {#each pageEvents as event}
                  <tr>
                    <td class="font-medium wrap-anywhere">
                      {event.event_type}
                    </td>
                    <td>{displayTime(event.event_time)}</td>
                    <td>
                      {displayValue(event.device_type)} ({displayValue(
                        event.platform,
                      )})
                    </td>
                    <td>{@render location(event)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          <div class="grid gap-3 md:hidden">
            <div class="flex flex-wrap gap-2">
              <SortButton
                class="btn-outline btn-sm"
                label="Sort by event type"
                direction={eventsSortable.getSortDirection("event_type")}
                onSort={() => sortEvents("event_type")}
                announceDirection
              />
              <SortButton
                class="btn-outline btn-sm"
                label="Sort by time"
                direction={eventsSortable.getSortDirection("event_time")}
                onSort={() => sortEvents("event_time")}
                announceDirection
              />
            </div>
            {#each pageEvents as event}
              <article
                class="space-y-1 rounded-lg border border-base-300 p-3 text-sm wrap-anywhere"
              >
                <h4 class="font-semibold">{event.event_type}</h4>
                <p>{displayTime(event.event_time)}</p>
                <p>
                  {displayValue(event.device_type)} ({displayValue(
                    event.platform,
                  )})
                </p>
                <p>{@render location(event)}</p>
              </article>
            {/each}
          </div>
        {/if}

        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-base-content/70" aria-live="polite">
            {#if matchingEvents.length === 0}
              Showing 0 of 0
            {:else}
              Showing {pageStart + 1}–{pageStart + pageEvents.length} of {matchingEvents.length}
            {/if}
          </p>
          <nav class="join" aria-label="Raw event pages">
            <button
              class="btn btn-outline btn-sm join-item"
              onclick={() => (page = 1)}
              disabled={currentPage === 1}
            >
              First
            </button>
            <button
              class="btn btn-outline btn-sm join-item"
              onclick={() => (page = currentPage - 1)}
              disabled={currentPage === 1}
            >
              Prev
            </button>
            <button
              class="btn btn-outline btn-sm join-item"
              onclick={() => (page = currentPage + 1)}
              disabled={currentPage === pageCount}
            >
              Next
            </button>
            <button
              class="btn btn-outline btn-sm join-item"
              onclick={() => (page = pageCount)}
              disabled={currentPage === pageCount}
            >
              Last
            </button>
          </nav>
        </div>
      </div>
    </section>
  </div>
{/if}

{#snippet location(event: AnalyticsEvent)}
  {displayLocation(event)}
  {#if !privacyMode && event.ip_address}
    <span class="block text-xs text-base-content/70">
      IP {event.ip_address}
    </span>
  {/if}
{/snippet}

<style>
  .hour-chart {
    display: grid;
    grid-template-columns: repeat(24, minmax(0, 1fr));
    align-items: end;
    gap: 0.2rem;
    height: 9rem;
  }

  .hour-column {
    display: grid;
    grid-template-rows: 1fr auto;
    align-items: end;
    height: 100%;
    min-width: 0;
    font-size: 0.65rem;
    text-align: center;
  }

  .hour-bar {
    width: 100%;
    min-height: 0.15rem;
    border-radius: 0.2rem 0.2rem 0 0;
    background: var(--color-primary);
  }
</style>
