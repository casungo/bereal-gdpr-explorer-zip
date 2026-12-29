<script lang="ts">
  import {
    Archive,
    Check,
    Info,
    Loader2,
    SlidersHorizontal,
    X,
  } from "@lucide/svelte";
  import type { Post, Memory, MediaMap } from "@/lib/types";
  import { downloadableVideoCount, downloadPosts } from "@/lib/download";
  import type {
    DownloadOptions,
    DownloadProgress,
    DownloadSelection,
    PipPosition,
  } from "@/lib/download";

  type DownloadPreset = "complete" | "custom";
  type SelectionKey = keyof DownloadSelection;

  interface Props {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    posts: (Post | Memory)[];
    mediaMap: MediaMap;
    defaultZipName: string;
    itemName?: "post" | "memory";
  }

  let {
    isOpen,
    onOpenChange,
    posts,
    mediaMap,
    defaultZipName,
    itemName = "post",
  }: Props = $props();

  let preset: DownloadPreset = $state("complete");
  let customSelection = $state<DownloadSelection>({
    primary: false,
    secondary: false,
    merged: false,
    video: false,
  });
  let isDownloading = $state(false);
  let downloadStarted = $state(false);
  let validationError = $state("");
  let dialogRef = $state<HTMLDialogElement>();
  let controller: AbortController | undefined;
  let isCancelling = $state(false);
  let progress = $state<DownloadProgress>();
  let downloadError = $state("");
  let pipPosition = $state<PipPosition>("top-left");
  let swapCameras = $state(false);
  let flatLayout = $state(false);
  const titleId = $props.id();

  $effect(() => () => controller?.abort());

  const videoCount = $derived(downloadableVideoCount(posts, mediaMap));
  const hasVideoDownloads = $derived(videoCount > 0);
  const completeSelection = $derived<DownloadSelection>({
    primary: true,
    secondary: true,
    merged: true,
    video: true,
  });
  const activeSelection = $derived(
    preset === "complete" ? completeSelection : customSelection,
  );
  const canDownload = $derived(hasSelectedMedia(activeSelection));
  const selectedItemLabel = $derived(
    posts.length === 1
      ? itemName
      : itemName === "memory"
        ? "memories"
        : `${itemName}s`,
  );

  $effect(() => {
    if (!dialogRef) return;

    if (isOpen && !dialogRef.open) {
      downloadStarted = false;
      validationError = "";
      downloadError = "";
      dialogRef.showModal();
    } else if (!isOpen && dialogRef.open) {
      controller?.abort();
      dialogRef.close();
    }
  });

  function handleClose() {
    if (!isDownloading) onOpenChange(false);
  }

  function handleCancel(event: Event) {
    event.preventDefault();
    handleClose();
  }

  function cancelDownload() {
    isCancelling = true;
    controller?.abort();
  }

  function hasSelectedMedia(selection: DownloadSelection): boolean {
    return (
      selection.primary ||
      selection.secondary ||
      selection.merged ||
      selection.video
    );
  }

  function selectComplete() {
    preset = "complete";
    validationError = "";
  }

  function selectCustom() {
    preset = "custom";
  }

  function updateCustomSelection(key: SelectionKey, checked: boolean) {
    preset = "custom";
    customSelection = {
      ...customSelection,
      [key]: checked,
    };

    if (hasSelectedMedia({ ...customSelection, [key]: checked })) {
      validationError = "";
    }
  }

  async function handleDownload() {
    if (isDownloading) return;

    if (!canDownload) {
      validationError = "Choose at least one export item.";
      return;
    }

    if (
      activeSelection.video &&
      !hasVideoDownloads &&
      !activeSelection.primary &&
      !activeSelection.secondary &&
      !activeSelection.merged
    ) {
      validationError = "No videos are available for this selection.";
      return;
    }

    const downloadController = new AbortController();
    controller = downloadController;
    isDownloading = true;
    isCancelling = false;
    validationError = "";
    downloadError = "";
    progress = undefined;
    const options: DownloadOptions = {
      pipPosition,
      swapCameras,
      flatLayout,
      signal: downloadController.signal,
      onProgress: (next) => (progress = next),
    };

    try {
      await downloadPosts(
        posts,
        mediaMap,
        activeSelection,
        defaultZipName,
        options,
      );
      downloadStarted = true;
    } catch (error) {
      if (
        !downloadController.signal.aborted &&
        !(error instanceof Error && error.name === "AbortError")
      ) {
        downloadError =
          error instanceof Error
            ? error.message
            : "The export could not be created.";
      }
    } finally {
      controller = undefined;
      isDownloading = false;
      isCancelling = false;
    }
  }
</script>

<dialog
  bind:this={dialogRef}
  class="modal"
  aria-labelledby={titleId}
  oncancel={handleCancel}
  onclose={() => {
    if (isOpen && !dialogRef?.open) handleClose();
  }}
>
  <div class="modal-box max-w-[430px] rounded-xl p-6 shadow-2xl">
    {#if downloadStarted}
      <div class="flex items-start justify-between gap-4">
        <h2 id={titleId} class="text-xl font-bold">Download</h2>
        <button
          class="btn btn-ghost btn-sm btn-circle"
          aria-label="Close download dialog"
          onclick={handleClose}
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <div
        class="flex min-h-72 flex-col items-center justify-center text-center"
      >
        <div
          class="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-success/15 text-success"
        >
          <Check class="h-10 w-10" />
        </div>
        <h4 class="text-xl font-bold">Download started</h4>
        <p class="mt-2 max-w-64 text-sm opacity-70">
          Check your browser’s downloads for the export.
        </p>
        <a
          class="btn btn-link mt-4 h-auto min-h-0 px-0 text-sm"
          href="https://github.com/casungo/bereal-gdpr-explorer-zip/issues/new?title=Archive%20export%20feedback"
          target="_blank"
          rel="noopener noreferrer"
        >
          Tell us if this was useful
        </a>
        <p class="mt-1 max-w-64 text-xs opacity-60">
          Opens GitHub. No archive data is included.
        </p>
      </div>

      <div class="modal-action">
        <button class="btn btn-primary min-w-28" onclick={handleClose}>
          Done
        </button>
      </div>
    {:else}
      <div class="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 id={titleId} class="text-xl font-bold">Download</h2>
          <p class="mt-1 text-sm opacity-70">
            {posts.length}
            {selectedItemLabel} selected ·
            <span class:text-primary={hasVideoDownloads}>
              {videoCount}
              video{videoCount !== 1 ? "s" : ""} available
            </span>
          </p>
        </div>
        <button
          class="btn btn-ghost btn-sm btn-circle"
          aria-label="Close download dialog"
          disabled={isDownloading}
          onclick={handleClose}
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="space-y-3">
        <label
          class="block w-full cursor-pointer rounded-lg border p-4 text-left transition-all {preset ===
          'complete'
            ? 'border-primary bg-primary/10 shadow-sm'
            : 'border-base-300 bg-base-100 opacity-50 saturate-50 hover:opacity-85 hover:saturate-100'}"
        >
          <span class="flex items-start gap-3">
            <input
              type="radio"
              checked={preset === "complete"}
              class="radio radio-primary radio-sm mt-1"
              name="{titleId}-preset"
              aria-label="Complete archive"
              disabled={isDownloading}
              onchange={selectComplete}
            />
            <Archive class="mt-0.5 h-6 w-6 text-primary" />
            <span>
              <span class="block font-semibold">Complete archive</span>
              <span class="block text-xs leading-relaxed opacity-70">
                Primary, secondary, merged JPEG, metadata, and videos when
                available.
              </span>
            </span>
          </span>
        </label>

        <section
          class="rounded-lg border p-4 transition-all {preset === 'custom'
            ? 'border-primary bg-primary/10 shadow-sm'
            : 'border-base-300 bg-base-100 opacity-50 saturate-50'}"
        >
          <label
            class="mb-4 flex w-full cursor-pointer items-start gap-3 text-left"
          >
            <input
              type="radio"
              checked={preset === "custom"}
              class="radio radio-primary radio-sm mt-1"
              name="{titleId}-preset"
              aria-label="Custom export"
              disabled={isDownloading}
              onchange={selectCustom}
            />
            <SlidersHorizontal class="mt-0.5 h-6 w-6" />
            <span>
              <span class="block font-semibold">Custom export</span>
              <span class="block text-xs leading-relaxed opacity-70">
                Choose exactly what goes in the ZIP.
              </span>
            </span>
          </label>

          <div class="grid grid-cols-2 gap-x-8 gap-y-3">
            <label class="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="checkbox checkbox-primary checkbox-sm"
                checked={customSelection.primary}
                disabled={isDownloading}
                onchange={(e) =>
                  updateCustomSelection("primary", e.currentTarget.checked)}
              />
              Primary
            </label>
            <label class="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="checkbox checkbox-primary checkbox-sm"
                checked={customSelection.secondary}
                disabled={isDownloading}
                onchange={(e) =>
                  updateCustomSelection("secondary", e.currentTarget.checked)}
              />
              Secondary
            </label>
            <label class="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="checkbox checkbox-primary checkbox-sm"
                checked={customSelection.merged}
                disabled={isDownloading}
                onchange={(e) =>
                  updateCustomSelection("merged", e.currentTarget.checked)}
              />
              Merged JPEG
            </label>
            <label
              class="flex items-center gap-2 text-sm {hasVideoDownloads
                ? 'cursor-pointer'
                : 'cursor-not-allowed opacity-50'}"
            >
              <input
                type="checkbox"
                class="checkbox checkbox-primary checkbox-sm"
                checked={customSelection.video && hasVideoDownloads}
                disabled={isDownloading || !hasVideoDownloads}
                onchange={(e) =>
                  updateCustomSelection("video", e.currentTarget.checked)}
              />
              BTS video
              {#if !hasVideoDownloads}
                <Info class="h-3.5 w-3.5 opacity-60" />
              {/if}
            </label>
          </div>

          {#if !hasVideoDownloads}
            <p class="mt-3 pl-7 text-xs opacity-60">No videos available.</p>
          {/if}

          {#if validationError}
            <p class="mt-4 flex items-center gap-2 text-xs text-error">
              <Info class="h-3.5 w-3.5" />
              {validationError}
            </p>
          {/if}
        </section>
      </div>

      <details class="mt-4 rounded-lg border border-base-300 p-3">
        <summary class="cursor-pointer text-sm font-medium">
          Export options
        </summary>
        <fieldset class="mt-3 space-y-3" disabled={isDownloading}>
          <label
            class="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            PiP corner
            <select class="select select-sm w-auto" bind:value={pipPosition}>
              <option value="top-left">Top left</option>
              <option value="top-right">Top right</option>
              <option value="bottom-left">Bottom left</option>
              <option value="bottom-right">Bottom right</option>
            </select>
          </label>
          <label class="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              class="checkbox checkbox-primary checkbox-sm"
              bind:checked={swapCameras}
            />
            Swap cameras in merged JPEG
          </label>
          <label class="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              class="checkbox checkbox-primary checkbox-sm"
              bind:checked={flatLayout}
            />
            Gallery-ready flat folder (Apple/Google Photos)
          </label>
        </fieldset>
      </details>

      {#if downloadError}
        <div class="alert alert-error mt-4" role="alert">
          Download failed. {downloadError}
        </div>
      {/if}

      {#if isDownloading}
        <div class="mt-4 space-y-1">
          <div class="flex justify-between gap-2 text-sm">
            <span role="status">
              {isCancelling
                ? "Cancelling…"
                : progress?.phase === "compressing"
                  ? "Compressing ZIP"
                  : "Preparing export"}
            </span>
            {#if progress && progress.total > 0}
              <span class="tabular-nums">
                {Math.floor(progress.completed)} / {progress.total}
              </span>
            {/if}
          </div>
          <progress
            class="progress progress-primary w-full"
            aria-label="Export progress"
            max={progress?.total || 1}
            value={progress?.total ? progress.completed : undefined}
          ></progress>
        </div>
      {/if}

      <div class="modal-action mt-5">
        <button
          class="btn btn-ghost"
          disabled={isCancelling}
          onclick={isDownloading ? cancelDownload : handleClose}
        >
          {isCancelling
            ? "Cancelling…"
            : isDownloading
              ? "Cancel export"
              : "Cancel"}
        </button>
        <button
          class="btn btn-primary min-w-32"
          disabled={isDownloading || !canDownload}
          onclick={handleDownload}
        >
          {#if isDownloading}
            <Loader2 class="mr-2 h-4 w-4 animate-spin" />
            Exporting…
          {:else}
            Download
          {/if}
        </button>
      </div>
    {/if}
  </div>
  <form method="dialog" class="modal-backdrop" onsubmit={handleCancel}>
    <button
      aria-label="Close download dialog"
      disabled={isDownloading}
      tabindex="-1"
    >
      Close
    </button>
  </form>
</dialog>

<style>
  .modal {
    pointer-events: none;
  }

  .modal:target,
  .modal[open] {
    pointer-events: auto;
  }
</style>
