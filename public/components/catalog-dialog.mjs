/**
 * Catalog picker dialog — a transient, promise-returning popup over a native
 * `<dialog>` (ADR-012) for choosing traits, talents and rituals.
 *
 * Not a `NagaraElement` and not schema-bound: callers `await
 * openCatalogDialog(...)` and save the result themselves; the dialog never
 * PATCHes. Layout: header (title, optional caller node, ✕), a scrolling
 * card list on the left, a right column with search, filter groups, the
 * selection preview and the (disabled) remember / recall stubs, and a
 * footer with the commit reason, Cancel and the primary commit button.
 * CSS places the same search / filter tools above the list on narrower
 * layouts; resizing never rebuilds the controls or selection. Compact
 * tools disclose their filters; the same preview becomes a native popover
 * opened by the footer on one-column layouts (DS §responsive).
 * Coarse pointers open without focusing search. Search's Enter action
 * focuses the first visible result, never a choice or the commit button.
 *
 * Lifetime invariants:
 *   - Mounted on `document.body`, not inside the calling host: hosts
 *     `rebuild()` their children on every render, and inside the creation
 *     `<form>` the dialog would nest in it. `showModal()` puts it in the top
 *     layer, so placement only affects lifetime.
 *   - Because nothing tears it down with the view, it closes itself on
 *     `hashchange` (browser Back) and on the caller's `AbortSignal`.
 *   - Every close path — ✕, Cancel, Escape, outside click, navigation,
 *     abort, commit — funnels through the native `close` event, which
 *     settles the promise exactly once and restores focus. An inert shell
 *     remains only for its CSS exit transition; reopening removes it first.
 *     Only commit resolves non-`null`.
 *   - One dialog at a time: opening while one is open resolves `null`.
 *   - The search controls and filter checkboxes sit outside the
 *     `method="dialog"` forms, so Enter in them can never implicitly submit
 *     the ✕ / Cancel buttons; the commit button is `type="button"` for the
 *     same reason.
 *   - `entries` may be a promise: the dialog opens at once, showing and
 *     announcing a loader only after 300 ms (DS §motion). A rejection
 *     shows an error with Retry (via the caller's `reload()`). A load
 *     that resolves after close, or after a newer retry, is dropped.
 *
 * Selection model:
 *   - Cards only select (via the `select(detail)` callback); the primary
 *     button commits. It is disabled until something is selected and while
 *     `canCommit(selection)` returns anything but `true`; a string return is
 *     shown as the reason.
 *   - Header and selection-status renderers receive the current selection
 *     and commit verdict, so projections stay in sync with the commit guard.
 *   - The rendered data is frozen at open; a selection change re-renders
 *     only the previously and newly selected cards, keeping focus on the
 *     control at the same position in the new card.
 *   - Search and filters hide list items rather than re-rendering them, and
 *     the selection survives its card being hidden.
 */

import {
  excludeEntries,
  matchesFilters,
  matchesQuery,
  parseQuery,
  searchHaystack,
} from "../utils/catalog-filter.mjs";

const TITLE_ID = "catalog-dialog-title";
const PREVIEW_TITLE_ID = "catalog-dialog-preview-title";
const PREVIEW_ID = "catalog-dialog-preview";
const STATUS_ID = "catalog-dialog-status";
const FILTERS_ID = "catalog-dialog-filters";
const FOCUSABLE =
  "a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])";

/** @type {HTMLDialogElement|null} */
let openDialog = null;
/** @type {HTMLDialogElement|null} */
let exitingDialog = null;

/**
 * @typedef {object} Selection
 * @property {object} entry - The selected catalog entry (frozen at open)
 * @property {object} detail - What the card passed to `select()`, e.g.
 *   `{ tier: "adept" }`; `{}` when it passed nothing
 */

/** @typedef {true|string|false} CommitVerdict */

/**
 * @typedef {object} FilterOption
 * @property {string} label - Checkbox caption
 * @property {(entry: object) => boolean} predicate - Entry passes the option
 * @property {boolean} [checked] - Initial state
 */

/**
 * @typedef {object} FilterGroup
 * @property {string} legend - Fieldset caption
 * @property {FilterOption[]} options - OR-ed when checked; an unchecked
 *   group does not restrict, and groups are AND-ed
 */

/**
 * @typedef {object} CatalogDialogOptions
 * @property {string} title - Dialog heading
 * @property {Node | ((selection: Selection|null, verdict: CommitVerdict) => Element|null)} [header]
 *   - Static extra header content, or a renderer called on initial open and
 *   each selection change (e.g. an XP balance projection)
 * @property {object[] | Promise<object[]>} entries - Catalog entries, or a
 *   promise of them (e.g. a `createCatalogCache` `get()`)
 * @property {() => object[] | Promise<object[]>} [reload] - Called by Retry
 *   after `entries` (or a previous reload) rejects; without it no Retry
 *   button is offered
 * @property {Iterable<string>} [exclude] - Entry ids left out of the list
 *   (e.g. those already learned)
 * @property {{ fields: import("../utils/catalog-filter.mjs").SearchField[], placeholder?: string }} [search]
 *   - Searched keys / accessors (defaults to `["name"]`) and an optional
 *   hint describing them; the hint defaults to "Type to search"
 * @property {FilterGroup[]} [filters] - Filter chip groups
 * @property {(entry: object, select: (detail?: object) => void, selection: Selection|null) => Node} renderCard
 *   - Builds one card for the left column. `selection` is non-`null` only
 *   when this card's entry is the selected one; the card is rebuilt when
 *   that changes
 * @property {(selection: Selection) => Node} [renderPreview] - Builds the
 *   preview of the current selection; without it the entry's name is shown
 * @property {string} [previewHint] - Empty-preview hint; defaults to
 *   "Select a rank to see it here." Callers can name an untiered choice.
 * @property {string} commitLabel - Primary button caption (e.g. "Learn")
 * @property {(selection: Selection) => true | string} [canCommit] - `true`
 *   enables the primary button; a string disables it and is shown as the
 *   reason
 * @property {(selection: Selection|null, verdict: CommitVerdict) => Node|null} [renderSelectionStatus]
 *   - Builds the live footer status for the current selection and commit
 *   verdict. Without it, a `canCommit` reason is shown as plain text.
 *   A ready status may use `data-part="selection"` with child spans
 *   `data-part="name"` and `data-part="detail"` to truncate only the name.
 * @property {AbortSignal} [signal] - Aborting closes the dialog with `null`
 * @property {Element | (() => Element|null)} [returnFocus] - Focus target
 *   on close when the opener is no longer in the document
 */

/**
 * @typedef {object} CardRecord
 * @property {object} entry
 * @property {HTMLLIElement} item - Stable wrapper; its children are rebuilt
 * @property {string[]} haystack - Folded search strings, built once
 */

/**
 * Open the catalog picker. Resolves `[selection]` when the primary button
 * commits, `null` on every dismissal (✕, Cancel, Escape, outside click,
 * `hashchange`, `signal` abort), and `null` immediately when another
 * catalog dialog is already open or `signal` is already aborted.
 * @param {CatalogDialogOptions} options
 * @returns {Promise<Selection[] | null>} The committed selections, or `null`
 */
export function openCatalogDialog(options) {
  const {
    title,
    header,
    entries,
    reload,
    exclude,
    search,
    filters = [],
    renderCard,
    renderPreview,
    previewHint = "Select a rank to see it here.",
    commitLabel,
    canCommit,
    renderSelectionStatus,
    signal,
    returnFocus,
  } = options;

  if (openDialog || signal?.aborted) return Promise.resolve(null);
  exitingDialog?.remove();
  exitingDialog = null;

  const opener =
    document.activeElement instanceof HTMLElement &&
    document.activeElement !== document.body
      ? document.activeElement
      : null;

  const { promise, resolve } = Promise.withResolvers();
  let settled = false;
  /** @type {Selection[] | null} */
  let result = null;

  const fields = search?.fields ?? ["name"];
  /** @type {boolean[][]} */
  const checkedState = filters.map((group) =>
    group.options.map((option) => Boolean(option.checked)),
  );

  const staticHeader = typeof header === "function" ? undefined : header;
  const dialog = buildSkeleton(title, staticHeader, commitLabel);
  const motion = createMotion(dialog);
  const heading = /** @type {HTMLElement} */ (
    dialog.querySelector("h2")
  );
  const listRegion = /** @type {HTMLElement} */ (
    dialog.querySelector(":scope > section")
  );
  const announcement = /** @type {HTMLElement} */ (
    dialog.querySelector(":scope > .catalog-announcement")
  );
  const searchInput = /** @type {HTMLInputElement} */ (
    dialog.querySelector(":scope > aside input[type=search]")
  );
  const clearSearchButton = /** @type {HTMLButtonElement} */ (
    dialog.querySelector(".catalog-tools > search button")
  );
  searchInput.placeholder = search?.placeholder ?? "Type to search";
  searchInput.autofocus = !matchMedia("(pointer: coarse)").matches;
  const previewRegion = /** @type {HTMLElement} */ (
    dialog.querySelector(":scope > aside > section > .preview-content")
  );
  // Region-scoped lookups: a caller header sits inside the dialog and may
  // carry its own `<output>` or button.
  const commitButton = /** @type {HTMLButtonElement} */ (
    dialog.querySelector(":scope > footer button.primary")
  );
  const reasonLine = /** @type {HTMLOutputElement} */ (
    dialog.querySelector(":scope > footer output")
  );
  const reasonContent = /** @type {HTMLElement} */ (
    reasonLine.querySelector("span")
  );
  const previewButton = /** @type {HTMLButtonElement} */ (
    dialog.querySelector(".preview-toggle")
  );
  const filterButton = /** @type {HTMLButtonElement} */ (
    dialog.querySelector(".filter-toggle")
  );
  const filterCount = /** @type {HTMLElement} */ (
    filterButton.querySelector("[data-part=count]")
  );
  const filterRow = document.createElement("div");
  filterRow.id = FILTERS_ID;
  filterRow.className = "filters";
  let filtersExpanded = false;
  let layoutFrame = 0;

  const closePreviewHints = () => {
    for (const hint of previewRegion.querySelectorAll("[popover]:popover-open")) {
      hint.hidePopover();
    }
  };

  const updateFilters = () => {
    const compact = getComputedStyle(filterButton).display !== "none";
    filterRow.hidden = compact && !filtersExpanded;
    filterButton.setAttribute("aria-expanded", String(!filterRow.hidden));
    const count = checkedState.flat().filter(Boolean).length;
    filterButton.setAttribute(
      "aria-label", count ? `Filters, ${count} on` : "Filters",
    );
    filterCount.textContent = String(count);
    filterCount.hidden = count === 0;
    if (filterRow.isConnected && !filterRow.hidden) sizeFilterChips(dialog);
  };

  // CSS owns the breakpoints; observe the controls it reveals, not a second
  // set of JS media queries. Defer box-changing work out of the resize delivery.
  const syncLayout = () => {
    layoutFrame = 0;
    if (settled) return;
    if (filters.length) updateFilters();
    const compact = getComputedStyle(previewButton).display !== "none";
    if (compact === (previewRegion.popover === "auto")) return;
    const restore = previewRegion.contains(document.activeElement) ||
      document.activeElement === previewButton;
    closePreviewHints();
    if (compact) {
      previewRegion.popover = "auto";
    } else {
      if (previewRegion.matches(":popover-open")) previewRegion.hidePopover();
      previewRegion.removeAttribute("popover");
    }
    if (restore) {
      (compact && selection ? previewButton : searchInput)
        .focus({ preventScroll: true });
    }
  };
  const layoutObserver = new ResizeObserver(() => {
    if (!layoutFrame) layoutFrame = requestAnimationFrame(syncLayout);
  });
  layoutObserver.observe(previewButton);
  if (filters.length) layoutObserver.observe(filterButton);

  previewRegion.addEventListener("beforetoggle", (event) => {
    previewButton.setAttribute("aria-expanded", String(event.newState === "open"));
    if (event.newState === "closed") closePreviewHints();
  });

  // CSS can blur a disappearing control before ResizeObserver runs.
  dialog.addEventListener("focusout", (event) => {
    if (
      event.relatedTarget || !dialog.open ||
      !(event.target instanceof HTMLElement) || event.target.checkVisibility()
    ) return;
    const fromPreview = previewRegion.contains(event.target) ||
      event.target === previewButton;
    const fromFilters = filterRow.contains(event.target) ||
      event.target === filterButton;
    if (!fromPreview && !fromFilters) return;
    const toggle = fromPreview ? previewButton : filterButton;
    (toggle.checkVisibility() && !toggle.disabled ? toggle : searchInput)
      .focus({ preventScroll: true });
  });

  // DS §controls: native gutter widths vary by browser, zoom and scrollbar mode.
  const listObserver = new ResizeObserver(([entry]) => {
    const style = getComputedStyle(listRegion);
    const gutter = Math.max(
      0,
      entry.borderBoxSize[0].inlineSize - entry.contentBoxSize[0].inlineSize -
        Number.parseFloat(style.paddingInlineStart) -
        Number.parseFloat(style.paddingInlineEnd) -
        Number.parseFloat(style.borderInlineStartWidth) -
        Number.parseFloat(style.borderInlineEndWidth),
    );
    listRegion.style.setProperty("--list-scrollbar-gutter", `${gutter}px`);
    listRegion.toggleAttribute("data-scrollbar-gutter", gutter >= 1);
  });
  listObserver.observe(listRegion);

  // A collapsed preview must not leave an invisible hint in the top layer.
  const previewObserver = new ResizeObserver(() => {
    if (previewRegion.checkVisibility()) return;
    closePreviewHints();
  });
  previewObserver.observe(previewRegion);

  /** @type {CardRecord[]} */
  let records = [];
  /** @type {HTMLElement | null} */
  let noMatches = null;
  /** @type {Selection | null} */
  let selection = null;
  /** @type {CardRecord | null} */
  let selectedRecord = null;
  /** @type {Element|null} */
  let renderedHeader = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let loadingTimer = null;

  const clearLoading = () => {
    clearTimeout(loadingTimer);
    loadingTimer = null;
    announcement.textContent = "";
  };

  const close = () => dialog.close();
  const dismissImmediately = () => {
    dialog.dataset.skipMotion = "";
    close();
  };

  dialog.addEventListener("close", () => {
    if (settled) return;
    settled = true;
    clearLoading();
    listObserver.disconnect();
    previewObserver.disconnect();
    layoutObserver.disconnect();
    cancelAnimationFrame(layoutFrame);
    openDialog = null;
    window.removeEventListener("hashchange", dismissImmediately);
    signal?.removeEventListener("abort", dismissImmediately);
    motion.dispose();
    dialog.inert = true;
    dialog.setAttribute("aria-hidden", "true");
    const exit = dialog.getAnimations();
    if (exit.length) {
      exitingDialog = dialog;
      // Cancellation (reduced motion or an immediate reopen) also ends the exit.
      Promise.allSettled(exit.map((animation) => animation.finished)).then(() => {
        dialog.remove();
        if (exitingDialog === dialog) exitingDialog = null;
      });
    } else {
      dialog.remove();
    }
    restoreFocus(opener, returnFocus);
    resolve(result);
  });

  // `closedby="any"` handles outside clicks natively; browsers without it
  // get a backdrop-click fallback. Clicks on the backdrop target the dialog
  // itself, so a target check plus a bounds check isolates them.
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) close();
    });
  }

  window.addEventListener("hashchange", dismissImmediately);
  signal?.addEventListener("abort", dismissImmediately);

  // A hover-opened hint need not have its own native Escape gesture.
  // Consume that key here rather than letting it also cancel the modal.
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const hint = dialog.querySelector('[role="tooltip"]:popover-open');
    if (hint) {
      event.preventDefault();
      hint.hidePopover();
    } else if (previewRegion.matches(":popover-open")) {
      event.preventDefault();
      previewRegion.hidePopover();
      previewButton.focus({ preventScroll: true });
    }
  });

  /** Hide the cards the current query and filters rule out. */
  const applyVisibility = () => {
    const tokens = parseQuery(searchInput.value);
    const groups = filters.map((group, g) =>
      group.options
        .filter((_, o) => checkedState[g]?.[o])
        .map((option) => option.predicate),
    );
    let shown = 0;
    for (const record of records) {
      const visible =
        matchesQuery(record.haystack, tokens) &&
        matchesFilters(record.entry, groups);
      record.item.hidden = !visible;
      if (visible) shown++;
    }
    if (noMatches) {
      noMatches.hidden = shown > 0;
      announcement.textContent = shown > 0 ? "" : "Nothing matches.";
    }
  };

  /**
   * (Re)build one card from the current selection.
   * @param {CardRecord} record
   */
  const renderRecord = (record) => {
    const own = record === selectedRecord ? selection : null;
    if (own) record.item.setAttribute("aria-current", "true");
    else record.item.removeAttribute("aria-current");
    record.item.replaceChildren(
      renderCard(record.entry, (detail) => select(record, detail), own),
    );
  };

  /**
   * Rebuild a card, keeping focus on the control at the same position when
   * focus was inside it.
   * @param {CardRecord} record
   */
  const rerender = (record) => {
    const before = focusables(record.item);
    const index = before.findIndex((el) => el === document.activeElement);
    const paint = entryPaint(record.item);
    renderRecord(record);
    entryPaint(record.item).forEach(({ element, color }, i) => {
      const previous = paint[i];
      if (!previous || color === previous.color) return;
      if (element instanceof SVGElement) {
        motion.animate(element, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
      } else {
        motion.animate(element, [
          { backgroundColor: previous.color }, { backgroundColor: color },
        ], { duration: 160, pseudoElement: "::before" });
      }
    });
    if (index < 0) return;

    const after = focusables(record.item);
    after[Math.min(index, after.length - 1)]?.focus();
    if (!record.item.contains(document.activeElement)) {
      const fallback = after.find(
        (el) => !(/** @type {HTMLButtonElement} */ (el).disabled),
      );
      (fallback ?? searchInput).focus();
    }
  };

  /**
   * Make `record` the selection with `detail`.
   * @param {CardRecord} record
   * @param {object | undefined} detail
   */
  const select = (record, detail) => {
    if (settled || !records.includes(record)) return;
    const previous = selectedRecord;
    selection = { entry: record.entry, detail: { ...detail } };
    selectedRecord = record;
    if (previous && previous !== record) rerender(previous);
    rerender(record);
    showPreview();
    updateCommit();
  };

  const showPreview = () => {
    const previous = previewRegion.textContent;
    let content;
    previewRegion.dataset.state = selection ? "selected" : "empty";
    if (!selection) {
      content = document.createElement("p");
      content.textContent = previewHint;
    } else if (renderPreview) {
      content = renderPreview(selection);
    } else {
      content = document.createElement("p");
      const { entry } = /** @type {{ entry: { name?: string, id?: string } }} */ (
        selection
      );
      content.textContent = entry.name ?? entry.id ?? "";
    }
    previewRegion.replaceChildren(content);
    if (previous !== content.textContent) motion.reveal(content);
  };

  const updateCommit = () => {
    previewButton.disabled = !selection;
    const verdict = selection
      ? canCommit
        ? canCommit(selection)
        : true
      : false;
    commitButton.disabled = verdict !== true;

    if (typeof header === "function") {
      const nextHeader = header(selection, verdict);
      if (nextHeader !== renderedHeader) {
        const before = counterPositions(renderedHeader);
        for (const animation of renderedHeader?.getAnimations({ subtree: true }) ?? []) {
          animation.cancel();
        }
        renderedHeader?.parentNode?.removeChild(renderedHeader);
        if (nextHeader) heading.after(nextHeader);
        renderedHeader = nextHeader;
        for (const part of nextHeader?.matches(".picker-counter")
          ? nextHeader.children : []) {
          if (!(part instanceof HTMLElement) || !part.checkVisibility()) continue;
          const old = before.get(part.dataset.part);
          const rect = part.getBoundingClientRect();
          if (old && old.text === part.textContent) {
            if (old.x !== rect.x) {
              motion.animate(part, [
                { translate: `${old.x - rect.x}px 0` },
                { translate: "0 0" },
              ]);
            }
          } else {
            motion.reveal(part);
          }
        }
      }
    }

    const previousReason = reasonContent.textContent;
    if (renderSelectionStatus) {
      reasonLine.dataset.state = !selection
        ? "empty"
        : typeof verdict === "string"
          ? "blocked"
          : "ready";
      const content = renderSelectionStatus(selection, verdict);
      const children = [];
      if (typeof verdict === "string") {
        const alert = document.createElement("span");
        alert.className = "selection-alert";
        alert.setAttribute("aria-hidden", "true");
        alert.textContent = "!";
        children.push(alert);
      }
      if (content) children.push(content);
      reasonContent.replaceChildren(...children);
    } else {
      delete reasonLine.dataset.state;
      reasonContent.textContent = typeof verdict === "string" ? verdict : "";
    }
    if (previousReason !== reasonContent.textContent) motion.reveal(reasonContent);
  };

  commitButton.addEventListener("click", () => {
    if (!selection || commitButton.disabled) return;
    result = [selection];
    close();
  });

  const updateSearch = () => {
    clearSearchButton.disabled = searchInput.value.length === 0;
    applyVisibility();
  };
  searchInput.addEventListener("input", updateSearch);
  searchInput.addEventListener("keydown", (event) => {
    // IME confirmation can follow compositionend: isComposing is then false,
    // but the legacy 229 marker still prevents Search from moving focus.
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    // Focus the result wrapper, not a radio or hint: navigation must not select.
    records.find(({ item }) => !item.hidden)?.item.focus();
  });
  clearSearchButton.addEventListener("click", () => {
    searchInput.value = "";
    updateSearch();
    searchInput.focus();
  });
  dialog.addEventListener("pointerdown", (event) => {
    if (
      event.pointerType !== "mouse" || event.button !== 0 ||
      document.activeElement !== searchInput || !(event.target instanceof Element)
    ) return;
    // Suppress the mouse's default focus transfer, not the subsequent activation.
    // Pointer type excludes touch's compatibility mouse events (DS §controls).
    if (event.target.closest(
      ".catalog-tools > search button, .filters label, .catalog-message button",
    )) event.preventDefault();
  });

  if (filters.length) {
    filterRow.append(
      ...buildFilters(filters, (g, o, checked) => {
        const group = checkedState[g];
        if (group) group[o] = checked;
        updateFilters();
        applyVisibility();
      }),
    );
    // Label activation otherwise focuses its input even after pointerdown was
    // cancelled. Forward just the mouse activation; keyboard/touch stay native.
    filterRow.addEventListener("click", (event) => {
      if (event.pointerType !== "mouse") return;
      if (event.target instanceof HTMLInputElement) {
        searchInput.focus();
      } else if (document.activeElement === searchInput && event.target instanceof Element) {
        const input = event.target.closest("label")?.querySelector("input");
        if (input) {
          event.preventDefault();
          input.click();
        }
      }
    });
    filterButton.after(filterRow);
    filterButton.addEventListener("click", () => {
      filtersExpanded = !filtersExpanded;
      updateFilters();
    });
  } else {
    filterButton.remove();
  }

  const clearFilters = () => {
    searchInput.value = "";
    for (const group of checkedState) group.fill(false);
    for (const input of dialog.querySelectorAll(".catalog-tools > .filters input")) {
      input.checked = false;
    }
    if (filters.length) updateFilters();
    updateSearch();
    searchInput.focus();
  };

  /**
   * Render the card list for a loaded catalog.
   * @param {object[]} items
   */
  const showEntries = (items) => {
    listRegion.removeAttribute("aria-busy");
    const visible = excludeEntries(items, exclude);

    if (visible.length === 0) {
      records = [];
      noMatches = null;
      listRegion.replaceChildren(
        buildMessage("empty", "Nothing left to learn here."),
      );
      announcement.textContent = "Nothing left to learn here.";
      return;
    }

    const list = document.createElement("ul");
    records = visible.map((entry) => {
      const item = document.createElement("li");
      item.tabIndex = -1;
      /** @type {CardRecord} */
      const record = { entry, item, haystack: searchHaystack(entry, fields) };
      list.append(item);
      return record;
    });
    for (const record of records) renderRecord(record);

    noMatches = buildMessage(
      "no-matches",
      "Nothing matches.",
      { label: "Clear filters", run: clearFilters },
    );
    listRegion.replaceChildren(list, noMatches);
    applyVisibility();
  };

  let loadToken = 0;

  /**
   * Show `source` in the list region, through the loader when it is a
   * promise. Only the most recent load may paint.
   * @param {object[] | Promise<object[]>} source
   */
  const load = (source) => {
    const token = ++loadToken;
    clearLoading();
    if (Array.isArray(source)) {
      showEntries(source);
      return;
    }

    records = [];
    noMatches = null;
    listRegion.setAttribute("aria-busy", "true");
    listRegion.replaceChildren();
    loadingTimer = setTimeout(() => {
      if (settled || !dialog.open || token !== loadToken) return;
      loadingTimer = null;
      showLoading(listRegion);
      announcement.textContent = "Loading…";
    }, 300);
    Promise.resolve(source).then(
      (items) => {
        if (settled || !dialog.open || token !== loadToken) return;
        clearLoading();
        showEntries(Array.isArray(items) ? items : []);
      },
      () => {
        if (settled || !dialog.open || token !== loadToken) return;
        clearLoading();
        showError(listRegion, reload ? retry : null);
      },
    );
  };

  const retry = () => {
    // The Retry button is about to disappear; keep focus inside the dialog.
    searchInput.focus();
    let next;
    try {
      next = /** @type {() => object[] | Promise<object[]>} */ (reload)();
    } catch (error) {
      next = Promise.reject(error);
    }
    load(next);
  };

  showPreview();
  updateCommit();
  document.body.append(dialog);
  openDialog = dialog;
  load(entries);
  dialog.showModal();
  syncLayout();

  if (filters.length) {
    document.fonts.ready.then(() => {
      if (dialog.isConnected) sizeFilterChips(dialog);
    });
  }

  return promise;
}

/**
 * Build the dialog's static regions. Caller strings are set as text, never
 * parsed as markup.
 * @param {string} title
 * @param {Node | undefined} header
 * @param {string} commitLabel
 * @returns {HTMLDialogElement}
 */
function buildSkeleton(title, header, commitLabel) {
  const dialog = document.createElement("dialog");
  dialog.classList.add("catalog-dialog");
  dialog.setAttribute("closedby", "any");
  dialog.setAttribute("aria-labelledby", TITLE_ID);

  // TODO(trait-recall): Remember / Recall are inert placeholders for the
  // roadmap "Catalog picker: remember / recall to compare" item.
  dialog.innerHTML = `
    <header>
      <h2 id="${TITLE_ID}"></h2>
      <form method="dialog">
        <button value="close" aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="/assets/icons/close-dialog.svg"></use>
          </svg>
        </button>
      </form>
    </header>
    <section aria-label="Catalog entries"></section>
    <p class="catalog-announcement" role="status"></p>
    <aside>
      <div class="catalog-tools">
        <search>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="/assets/icons/search.svg"></use>
          </svg>
          <label>
            <span>Search</span>
            <input type="search" autocomplete="off" enterkeyhint="search" />
          </label>
          <button type="button" aria-label="Clear search" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <use href="/assets/icons/close-clear.svg"></use>
            </svg>
          </button>
        </search>
        <button type="button" class="filter-toggle"
          aria-label="Filters" aria-controls="${FILTERS_ID}" aria-expanded="false">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <use href="/assets/icons/filter.svg"></use>
          </svg>
          <span data-part="count" aria-hidden="true" hidden></span>
        </button>
      </div>
      <section aria-labelledby="${PREVIEW_TITLE_ID}">
        <h3 id="${PREVIEW_TITLE_ID}">On your sheet</h3>
        <div class="preview-content" id="${PREVIEW_ID}"></div>
      </section>
      <menu aria-label="Compare">
        <li><button id="catalog-remember" type="button" disabled>Remember</button></li>
        <li><button id="catalog-recall" type="button" disabled>Recall</button></li>
      </menu>
    </aside>
    <footer>
      <form method="dialog">
        <div class="selection-status">
          <output><span id="${STATUS_ID}"></span></output>
          <button type="button" class="preview-toggle" disabled
            popovertarget="${PREVIEW_ID}"
            aria-controls="${PREVIEW_ID}" aria-expanded="false"
            aria-labelledby="${PREVIEW_TITLE_ID} ${STATUS_ID}">
            <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
              <use href="/assets/icons/details-marker.svg"></use>
            </svg>
          </button>
        </div>
        <button id="catalog-cancel" value="cancel">Cancel</button>
        <button id="catalog-commit" type="button" class="primary" disabled></button>
      </form>
    </footer>
  `;

  const heading = /** @type {HTMLElement} */ (dialog.querySelector("h2"));
  heading.textContent = title;
  if (header) heading.after(header);

  const commit = /** @type {HTMLButtonElement} */ (
    dialog.querySelector(":scope > footer button.primary")
  );
  commit.textContent = commitLabel;
  for (const button of dialog.querySelectorAll(
    ":scope > aside > menu button, :scope > footer button:not(.preview-toggle)",
  )) {
    decorateTextButton(button);
  }

  return dialog;
}

/**
 * Keep hand-made angles stable across rebuilds (DS §motion).
 * @param {string} id
 * @returns {string}
 */
function tiltFor(id) {
  let seed = 0;
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  return `${seed % 7 - 3}deg`;
}

/**
 * Capture only visible counter parts before their caller replaces the header.
 * @param {Element|null} counter
 * @returns {Map<string, { x: number, text: string|null }>}
 */
function counterPositions(counter) {
  const positions = new Map();
  if (!counter?.isConnected || !counter.matches(".picker-counter")) return positions;
  for (const part of counter.children) {
    if (part instanceof HTMLElement && part.dataset.part && part.checkVisibility()) {
      positions.set(part.dataset.part, {
        x: part.getBoundingClientRect().x, text: part.textContent,
      });
    }
  }
  return positions;
}

/**
 * Capture selection paint, in stable card order, across a card rebuild.
 * @param {Element} root
 * @returns {{ element: Element, color: string }[]}
 */
function entryPaint(root) {
  return [...root.querySelectorAll(
    '.trait-entry > ol > li, .talent-entry > [data-part="body"], ' +
    '.ritual-entry > [data-part="body"], svg',
  )].map((element) => ({
    element,
    color: element instanceof SVGElement
      ? getComputedStyle(element).getPropertyValue("--grade-disc")
      : getComputedStyle(element, "::before").backgroundColor,
  }));
}

/**
 * Own scripted motion for this dialog's lifetime. CSS owns persistent state
 * transitions; replacement content and pressed feedback use Web Animations.
 * @param {HTMLDialogElement} dialog
 * @returns {{ animate: (element: Element, frames: Keyframe[], options?: KeyframeAnimationOptions) => void, reveal: (node: Node) => void, dispose: () => void }}
 */
function createMotion(dialog) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const listeners = new AbortController();
  /** @type {Set<Animation>} */
  const animations = new Set();
  const cancel = () => {
    for (const animation of animations) animation.cancel();
    animations.clear();
  };
  reduced.addEventListener("change", () => {
    if (reduced.matches) cancel();
  }, { signal: listeners.signal });
  const animate = (element, frames, options = {}) => {
    if (reduced.matches || !dialog.open || !element.isConnected) return;
    const animation = element.animate(frames, {
      duration: 220, easing: "ease-out", ...options,
    });
    animations.add(animation);
    const release = () => animations.delete(animation);
    animation.addEventListener("finish", release, { once: true });
    animation.addEventListener("cancel", release, { once: true });
  };
  const press = (target) => {
    if (!(target instanceof Element)) return;
    const control = target.closest("button, .filters label, .talent-entry label");
    if (!control || control.matches(":disabled, [aria-disabled=true]")) return;
    const art = control.querySelector(":scope > svg, :scope > span") ?? control;
    for (const animation of art.getAnimations()) {
      if (animation.id === "picker-press") animation.cancel();
    }
    animate(art, [
      { transform: "rotate(0deg)" },
      { transform: "rotate(-5deg)", offset: 0.3 },
      { transform: "rotate(3deg)", offset: 0.65 },
      { transform: "rotate(0deg)" },
    ], { duration: 180, id: "picker-press" });
  };
  dialog.addEventListener("pointerdown", (event) => {
    if (event.button === 0) press(event.target);
  }, { signal: listeners.signal });
  dialog.addEventListener("keydown", (event) => {
    if (!event.repeat && (event.key === " " || event.key === "Enter")) {
      press(event.target);
    }
  }, { signal: listeners.signal });
  return {
    animate,
    reveal: (node) => {
      if (node instanceof Element) animate(node, [
        { opacity: 0, translate: "0 0.25rem" },
        { opacity: 1, translate: "0 0" },
      ]);
    },
    dispose: () => {
      listeners.abort();
      cancel();
    },
  };
}

/**
 * Separate the caption's focus / tilt from the border and native hit area.
 * @param {HTMLButtonElement} button - An identified button containing plain text
 * @returns {void}
 */
function decorateTextButton(button) {
  const caption = document.createElement("span");
  caption.textContent = button.textContent;
  button.replaceChildren(caption);
  button.classList.add("text-button");
  button.style.setProperty("--tilt-caption", tiltFor(button.id));
  button.style.setProperty("--tilt-border", tiltFor(`${button.id}-border`));
}

/**
 * Build one `<fieldset>` of checkboxes per filter group. Caller strings are
 * set as text.
 * @param {FilterGroup[]} groups
 * @param {(group: number, option: number, checked: boolean) => void} onToggle
 * @returns {HTMLFieldSetElement[]}
 */
function buildFilters(groups, onToggle) {
  return groups.map((group, g) => {
    const fieldset = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = group.legend;
    fieldset.append(legend);

    group.options.forEach((option, o) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      const caption = document.createElement("span");
      input.id = `catalog-filter-${g}-${o}`;
      input.type = "checkbox";
      input.checked = Boolean(option.checked);
      input.addEventListener("change", () => onToggle(g, o, input.checked));
      caption.textContent = option.label;

      label.style.setProperty("--chip-tilt", tiltFor(input.id));
      label.append(input, caption);
      fieldset.append(label);
    });

    return fieldset;
  });
}

/**
 * Pick the S / M / L stroke from the caption's loaded-font width (DS §assets).
 * Call after mounting and `document.fonts.ready`; longer captions can still
 * expand the largest stroke rather than being clipped.
 * @param {HTMLDialogElement} dialog
 * @returns {void}
 */
function sizeFilterChips(dialog) {
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  for (const label of dialog.querySelectorAll(".catalog-tools > .filters label")) {
    const caption = /** @type {HTMLElement} */ (label.querySelector("span"));
    const width = caption.offsetWidth + 1.5 * rem;
    /** @type {HTMLElement} */ (label).dataset.size =
      width <= 4 * rem ? "s" : width <= 6 * rem ? "m" : "l";
  }
}

/**
 * Keyboard-focusable candidates inside `root`, in tree order. Disabled
 * controls are included so positions stay stable across a rebuild that
 * toggles `disabled`.
 * @param {Element} root
 * @returns {HTMLElement[]}
 */
function focusables(root) {
  return /** @type {HTMLElement[]} */ ([...root.querySelectorAll(FOCUSABLE)]);
}

/**
 * Show the delayed visual loader. Its live announcement is outside the
 * busy region, where `aria-busy` cannot defer it until loading finishes.
 * @param {HTMLElement} region
 */
function showLoading(region) {
  const message = document.createElement("div");
  message.className = "catalog-message";
  message.dataset.state = "loading";
  const loader = document.createElement("span");
  loader.className = "loader";
  loader.setAttribute("aria-hidden", "true");
  message.append(loader);
  region.replaceChildren(message);
}

/**
 * Build a list message with an optional plain action. Quiet messages use
 * the dialog's persistent live region; errors announce as alerts.
 * @param {"empty" | "no-matches" | "error"} state
 * @param {string} text
 * @param {{ label: string, run: () => void }} [action]
 * @returns {HTMLDivElement}
 */
function buildMessage(state, text, action) {
  const wrapper = document.createElement("div");
  wrapper.className = "catalog-message";
  wrapper.dataset.state = state;
  const message = document.createElement("p");
  if (state === "error") {
    message.setAttribute("role", "alert");
    message.innerHTML = `
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <use href="/assets/icons/alert.svg"></use>
      </svg>
    `;
  }
  message.append(document.createTextNode(text));
  wrapper.append(message);

  if (action) {
    const button = document.createElement("button");
    button.id = `catalog-${state}-action`;
    button.type = "button";
    button.textContent = action.label;
    decorateTextButton(button);
    button.addEventListener("click", action.run);
    wrapper.append(button);
  }
  return wrapper;
}

/**
 * Show the load-failure state, with a Retry button when `retry` is given.
 * @param {HTMLElement} region
 * @param {(() => void) | null} retry
 */
function showError(region, retry) {
  region.removeAttribute("aria-busy");
  region.replaceChildren(buildMessage(
    "error",
    "Couldn't load the list.",
    retry ? { label: "Retry", run: retry } : undefined,
  ));
}

/**
 * Return focus to the opener, or to the caller's fallback when the opener
 * has left the document (hosts rebuild their children, so the button that
 * opened the dialog is often gone by now).
 * @param {HTMLElement | null} opener
 * @param {CatalogDialogOptions["returnFocus"]} fallback
 */
function restoreFocus(opener, fallback) {
  if (opener?.isConnected) {
    opener.focus();
    return;
  }
  const target = typeof fallback === "function" ? fallback() : fallback;
  if (target instanceof HTMLElement && target.isConnected) target.focus();
}
