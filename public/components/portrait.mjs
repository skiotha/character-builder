/**
 * `<nagara-portrait>` — portrait section component override (ADR-017).
 *
 * Renders the portrait drop zone / preview once and then patches it in
 * place (`src`, `transform`, `hidden`, `data-portrait`) on every `portrait`
 * subtree change, because `portraitHandler.mjs` captures the inner nodes
 * at init and must keep pointing at the same DOM.
 *
 * The element owns the upload handler in both modes when the field is
 * writable for the current role. In `create` mode the handler only stages
 * the file locally; the creation form reads it back via `getPortraitData()`
 * on submit. In `view` mode a picked file is uploaded immediately (outside
 * the write queue, so a long upload holds back no other edit), then the
 * crop is queued on `api.writeQueues` as six leaves
 * (`portrait.crop.{x,y,scale,rotation}`, `portrait.dimensions.{width,height}`).
 * Settled pan / zoom gestures queue the same six
 * leaves under one key: a newer crop replaces one still waiting, and one in
 * flight is never aborted. Leaving the sheet mid-upload still sends the last
 * staged crop once the upload lands.
 *
 * While a local editing session is active (the handler holds an object URL
 * for a freshly picked file) incoming renders are skipped so the server
 * echo does not fight the preview. If the latest crop fails, restore the
 * saved crop in the handler as well as the preview so editing can continue.
 *
 * DOM contract (consumed by portraitHandler.mjs):
 *   section#portrait
 *     > div[role="region"]             — drop zone / pan-zoom target
 *       > div#portrait-placeholder     — shown when no portrait
 *       > div#portrait-preview         — shown when portrait exists
 *         > img                        — portrait image
 *     > input[type="file"]#portrait-input
 *
 * No descendant carries `data-path` — the view's leaf binding
 * (ADR-017 §leaf-binding) must not pick up the file input.
 */

import * as api from "api";
import { initPortraitUpload } from "../behaviors/portraitHandler.mjs";
import { NagaraElement, componentFactory, isWritable } from "./base.mjs";
import { deepEqual } from "../utils/diff.mjs";
import { planPortraitCrop } from "../utils/portrait.mjs";
import { reportWriteOutcome } from "../utils/sheet-writes.mjs";

const ACCEPTED_TYPES =
  "image/png, image/jpeg, image/jpg, image/webp, image/gif, image/avif";
const CROP_WRITE_KEY = "portrait.crop";

class PortraitElement extends NagaraElement {
  static deps = ["portrait"];

  /** Inner nodes captured on first render; `null` until then. */
  #els = null;
  #handler = null;
  /** Each settled gesture replaces this snapshot, even during an upload. */
  #draft = null;
  #uploading = false;

  /** First render builds the markup; then wires the upload handler if writable. */
  connectedCallback() {
    super.connectedCallback();

    if (isWritable(this.fieldSchema, this.role, this.mode)) {
      this.#handler = initPortraitUpload(this, {
        onFileReady: (file, data) => this.#onFileReady(file, data),
        onCropChange: (_crop, data) => this.#queueCrop(data),
      });
    } else {
      this.#els.fileInput.disabled = true;
      this.#els.dropZone.removeAttribute("tabindex");
    }
  }

  /** Tears down the handler (revoking any object URL); queued crops still go out. */
  disconnectedCallback() {
    this.#handler?.cleanup();
    this.#handler = null;
    if (!this.#uploading) this.#draft = null;
    super.disconnectedCallback();
  }

  /**
   * Staged portrait for the creation form: `{ file, crop, originalSize, … }`
   * or `null` when nothing has been picked.
   * @returns {object | null}
   */
  getPortraitData() {
    return this.#handler?.getPortraitData() ?? null;
  }

  render(character) {
    if (!this.#els) this.#build();
    if (this.#draft) return;

    const value = character?.portrait;
    const hasPortrait = Boolean(value?.path && value?.status === "uploaded");
    const { section, dropZone, placeholder, preview, img } = this.#els;

    if (hasPortrait) {
      section.dataset.portrait = "loaded";
    } else {
      delete section.dataset.portrait;
    }
    dropZone.setAttribute(
      "aria-label",
      hasPortrait ? "Portrait" : "Portrait upload area",
    );
    placeholder.hidden = hasPortrait;
    preview.hidden = !hasPortrait;

    if (hasPortrait) {
      if (img.getAttribute("src") !== value.path) img.src = value.path;
      const crop = value.crop;
      img.style.transform = crop
        ? `translate(${crop.x}px, ${crop.y}px) scale(${crop.scale}) rotate(${crop.rotation ?? 0}deg)`
        : "";
    } else {
      img.removeAttribute("src");
      img.style.transform = "";
    }
  }

  #build() {
    const section = document.createElement("section");
    section.id = "portrait";

    const dropZone = document.createElement("div");
    dropZone.setAttribute("role", "region");
    dropZone.setAttribute("tabindex", "-1");

    const placeholder = document.createElement("div");
    placeholder.id = "portrait-placeholder";

    const placeholderLabel = document.createElement("span");
    placeholderLabel.textContent = "Portrait";
    placeholder.appendChild(placeholderLabel);

    const plusIcon = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    plusIcon.setAttribute("role", "img");
    plusIcon.setAttribute("aria-label", "Upload portrait");
    const plusUse = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "use",
    );
    plusUse.setAttribute("href", "/assets/icons/plus-talent.svg");
    plusIcon.appendChild(plusUse);
    placeholder.appendChild(plusIcon);

    dropZone.appendChild(placeholder);

    const preview = document.createElement("div");
    preview.id = "portrait-preview";

    const img = document.createElement("img");
    img.alt = "Character portrait";
    preview.appendChild(img);
    dropZone.appendChild(preview);

    section.appendChild(dropZone);

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.id = "portrait-input";
    fileInput.accept = ACCEPTED_TYPES;
    fileInput.setAttribute("aria-label", "Upload portrait image");
    section.appendChild(fileInput);

    this.#els = { section, dropZone, placeholder, preview, img, fileInput };
    this.replaceChildren(section);
  }

  /** Stage gestures until the upload succeeds, without blocking other writers. */
  async #onFileReady(file, data) {
    this.#draft = data;
    if (this.mode === "create") return;

    this.#uploading = true;
    let failure;
    try {
      const result = await api.uploadPortrait(this.character.id, file);
      if (!result.success) failure = { status: "rejected", body: result };
    } catch (error) {
      failure = { status: "unknown", error };
    }

    if (this.#draft?.file !== file) return;
    this.#uploading = false;
    if (failure) {
      this.#draft = null;
      reportWriteOutcome(this, failure, "Portrait upload");
      if (this.isConnected) {
        this.#handler.removePortrait();
        this.update();
      }
      return;
    }

    reportWriteOutcome(this, { status: "saved" }, "Portrait upload");
    await this.#queueCrop(this.#draft);
  }

  /**
   * Queue the crop and source dimensions; a newer crop replaces one still waiting.
   * @param {object} data - Snapshot from the portrait handler
   * @returns {Promise<void>}
   */
  async #queueCrop(data) {
    this.#draft = data;
    if (this.mode === "create" || this.#uploading) return;

    const id = this.character.id;
    const outcome = await api.writeQueues.enqueue(
      id,
      (character) => planPortraitCrop(character, data),
      { key: CROP_WRITE_KEY },
    );
    if (outcome.status === "replaced") return;
    reportWriteOutcome(this, outcome, "Portrait crop");

    if (!this.isConnected || this.#draft !== data) return;
    if (outcome.status === "saved" || outcome.status === "skipped") return;
    // A newer gesture may already be visible but not yet settled or queued.
    if (!deepEqual(this.getPortraitData().crop, data.crop)) return;
    const saved = api.writeQueues.snapshot(id) ?? this.character;
    this.#handler.restoreCrop(saved.portrait.crop);
  }
}

customElements.define("nagara-portrait", PortraitElement);

export const renderPortrait = componentFactory(PortraitElement);
