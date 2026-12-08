<script lang="ts">
  import { FileArchive, FileJson, UploadCloud, X } from "@lucide/svelte";

  const {
    zipFile,
    gzFile,
    onFilesSelected,
    onRemoveZip,
    onRemoveGz,
  }: {
    zipFile: File | null;
    gzFile: File | null;
    onFilesSelected: (files: FileList | null) => void;
    onRemoveZip: () => void;
    onRemoveGz: () => void;
  } = $props();

  let dragDepth = $state(0);
  let unsupportedFiles = $state<string[]>([]);

  function selectFiles(files: FileList | null) {
    if (!files?.length) return;
    unsupportedFiles = Array.from(files)
      .filter(({ name }) => !/\.(zip|gz)$/i.test(name))
      .map(({ name }) => name);
    onFilesSelected(files);
  }

  function handleDragEnter(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragDepth += 1;
  }

  function handleDragLeave(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = Math.max(0, dragDepth - 1);
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    selectFiles(e.dataTransfer?.files ?? null);
  }

  function handleFileChange(e: Event) {
    const target = e.target as HTMLInputElement;
    selectFiles(target.files);
    target.value = "";
  }
</script>

<div
  class="group focus-within:outline-3 focus-within:outline-primary focus-within:outline-offset-4 relative overflow-hidden rounded-2xl bg-base-100 shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_16px_50px_-30px_oklch(0_0_0/0.35)] transition-[box-shadow,background-color,transform] duration-200 {dragDepth >
  0
    ? 'bg-primary/8 shadow-[0_0_0_3px_color-mix(in_oklch,var(--color-primary)_35%,transparent)] scale-[1.01]'
    : ''} {zipFile || gzFile
    ? 'shadow-[0_0_0_2px_color-mix(in_oklch,var(--color-primary)_28%,transparent)]'
    : ''}"
  role="group"
  aria-labelledby="file-upload-label"
  ondragenter={handleDragEnter}
  ondragleave={handleDragLeave}
  ondragover={handleDragOver}
  ondrop={handleDrop}
>
  <input
    type="file"
    multiple
    accept=".zip,.gz,.json.gz,application/zip,application/gzip"
    class="absolute inset-0 z-10 size-full cursor-pointer opacity-0"
    onchange={handleFileChange}
    id="file-upload"
  />
  <label
    for="file-upload"
    class="flex cursor-pointer flex-col items-center justify-center px-8 pt-8 text-center md:px-12 md:pt-12"
  >
    <UploadCloud
      class="mb-5 h-14 w-14 transition-[color,transform] duration-200 group-hover:-translate-y-1 {zipFile ||
      gzFile
        ? 'text-primary/80'
        : 'opacity-50'}"
    />
    <span
      id="file-upload-label"
      class="text-xl font-bold tracking-tight text-balance md:text-2xl"
    >
      Drop your own BeReal export ZIP here
    </span>
    <span class="mt-2 max-w-xl text-base-content/65 text-pretty">
      Choose the original ZIP with JSON records and media, or drag it here. A
      standalone JSON file cannot be opened. The JSON.GZ analytics file is
      optional.
    </span>
  </label>

  <div
    class="grid px-4 pb-8 md:px-0 md:pb-12 grid-cols-1 md:grid-cols-2 gap-4 max-w-lg mx-auto mt-6 w-full"
  >
    <div
      class="flex min-h-12 items-center justify-center gap-2 rounded-xl p-3 text-sm {gzFile
        ? 'bg-success/20 text-success'
        : 'bg-base-200'}"
    >
      <FileJson class="w-5 h-5 flex-shrink-0" />
      <span class="min-w-0 font-medium truncate" title={gzFile?.name}>
        {gzFile?.name || "Analytics Data (.json.gz)"}
      </span>
      {#if gzFile}
        <button
          type="button"
          class="btn btn-ghost btn-xs btn-circle relative z-20 shrink-0"
          aria-label="Remove analytics file"
          onclick={(event) => {
            event.stopPropagation();
            onRemoveGz();
          }}
        >
          <X class="size-4" />
        </button>
      {/if}
    </div>
    <div
      class="flex min-h-12 items-center justify-center gap-2 rounded-xl p-3 text-sm {zipFile
        ? 'bg-success/20 text-success'
        : 'bg-base-200'}"
    >
      <FileArchive class="w-5 h-5 flex-shrink-0" />
      <span class="min-w-0 font-medium truncate" title={zipFile?.name}>
        {zipFile?.name || "Media Archive (.zip)"}
      </span>
      {#if zipFile}
        <button
          type="button"
          class="btn btn-ghost btn-xs btn-circle relative z-20 shrink-0"
          aria-label="Remove media archive"
          onclick={(event) => {
            event.stopPropagation();
            onRemoveZip();
          }}
        >
          <X class="size-4" />
        </button>
      {/if}
    </div>
  </div>
</div>

{#if unsupportedFiles.length}
  <div class="alert alert-warning mt-3 wrap-anywhere" role="alert">
    <span>
      Unsupported {unsupportedFiles.length === 1 ? "file" : "files"}. Choose the
      BeReal ZIP or an optional analytics file (.json.gz).
      {unsupportedFiles.join(", ")}
    </span>
  </div>
{/if}
