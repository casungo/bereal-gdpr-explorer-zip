<script lang="ts">
  import SortableHeader from "@/components/ui/SortableHeader.svelte";
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import type { Term } from "@/lib/types";
  import { createSortableData } from "@/lib/sortable.svelte.ts";
  import { exportToCsv } from "@/lib/export";
  import { safeExternalUrl } from "@/lib/url";
  import { format, isValid } from "date-fns";
  import { Download, ExternalLink, FileText } from "@lucide/svelte";

  interface Props {
    terms?: Term[];
  }

  let { terms = [] }: Props = $props();

  const termsSortable = createSortableData<Term>(() => terms, {
    key: "date",
    direction: "descending",
  });

  function handleExport() {
    const dataToExport = termsSortable.sortedItems.map((term) => {
      return {
        policy: term.code.replace(/_/g, " "),
        status: term.status.toLowerCase(),
        date: displayDate(term),
        url: safeExternalUrl(term.url ?? term.termUrl),
      };
    });
    exportToCsv(dataToExport, "terms_and_consents.csv");
  }

  function displayDate(term: Term) {
    const date = new Date(term.date ?? term.signedAt ?? "");
    return isValid(date) && date.getFullYear() > 1970
      ? format(date, "PPpp")
      : "N/A";
  }

  function getBadgeClass(status: string) {
    const statusLower = status.toLowerCase();
    if (statusLower === "accepted") return "badge-success";
    if (statusLower === "declined") return "badge-error";
    return "badge-neutral";
  }
</script>

{#if terms.length === 0}
  <EmptyState icon={FileText} title="No terms or consents found" />
{:else}
  <div class="card bg-base-100 shadow-xl">
    <div class="card-body">
      <div class="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div>
          <h2 class="card-title">Terms & Consents</h2>
          <p class="text-base-content/70">
            A record of the terms and policies you've agreed to.
          </p>
        </div>
        <button class="btn btn-outline btn-sm" onclick={handleExport}>
          <Download class="w-4 h-4 mr-2" />
          Export CSV
        </button>
      </div>

      <div class="hidden overflow-x-auto md:block">
        <table class="table table-zebra w-full">
          <thead>
            <tr>
              <SortableHeader
                label="Policy"
                direction={termsSortable.getSortDirection("code")}
                onSort={() => termsSortable.requestSort("code")}
              />
              <SortableHeader
                label="Status"
                direction={termsSortable.getSortDirection("status")}
                onSort={() => termsSortable.requestSort("status")}
              />
              <SortableHeader
                label="Date"
                direction={termsSortable.getSortDirection("date")}
                onSort={() => termsSortable.requestSort("date")}
              />
              <th>Link</th>
            </tr>
          </thead>
          <tbody>
            {#each termsSortable.sortedItems as term}
              <tr>
                <td class="font-medium capitalize"
                  >{term.code.replace(/_/g, " ")}</td
                >
                <td>
                  <div class="badge {getBadgeClass(term.status)}">
                    {term.status.toLowerCase()}
                  </div>
                </td>
                <td>{displayDate(term)}</td>
                <td>
                  {@render policyLink(term)}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="grid gap-3 md:hidden">
        {#each termsSortable.sortedItems as term}
          <article
            class="space-y-2 rounded-lg border border-base-300 p-3 text-sm wrap-anywhere"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-semibold capitalize">
                {term.code.replace(/_/g, " ")}
              </h3>
              <span class="badge {getBadgeClass(term.status)}"
                >{term.status.toLowerCase()}</span
              >
            </div>
            <p>{displayDate(term)}</p>
            {@render policyLink(term)}
          </article>
        {/each}
      </div>
    </div>
  </div>
{/if}

{#snippet policyLink(term: Term)}
  {@const safeUrl = safeExternalUrl(term.url ?? term.termUrl)}
  {#if safeUrl}
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center gap-1 text-primary hover:underline"
    >
      View
      <ExternalLink class="size-3" />
    </a>
  {:else}
    <span class="text-base-content/60">Unavailable</span>
  {/if}
{/snippet}
