import { getPathValue } from "./sheet-writes.mjs";

/**
 * A crop and the dimensions of its source image are one edit. Send all six
 * leaves together unless the latest revision already has the whole edit.
 * @param {object} character - Newest revision when the write is sent
 * @param {{ crop: object, originalSize: object }} data - Local portrait snapshot
 * @returns {{ type: "send", updates: { field: string, value: number }[] } | { type: "nothing" }}
 */
export function planPortraitCrop(character, { crop, originalSize }) {
  const updates = [
    { field: "portrait.crop.x", value: crop.x },
    { field: "portrait.crop.y", value: crop.y },
    { field: "portrait.crop.scale", value: crop.scale },
    { field: "portrait.crop.rotation", value: crop.rotation ?? 0 },
    { field: "portrait.dimensions.width", value: originalSize.width },
    { field: "portrait.dimensions.height", value: originalSize.height },
  ];
  const unchanged = updates.every(
    ({ field, value }) => getPathValue(character, field) === value,
  );
  return unchanged ? { type: "nothing" } : { type: "send", updates };
}

/**
 * Scale a portrait crop from one container size to another.
 * Duplicated from src/lib/general.mts for client-side use.
 *
 * @param {{ x: number, y: number, scale: number, rotation: number }} originalCrop
 * @param {{ width: number, height: number }} fromSize
 * @param {{ width: number, height: number }} toSize
 * @returns {{ x: number, y: number, scale: number, rotation: number }}
 */
export function scaleCropForContainer(originalCrop, fromSize, toSize) {
  const widthRatio = toSize.width / fromSize.width;
  const heightRatio = toSize.height / fromSize.height;

  const scaledX = originalCrop.x * widthRatio;
  const scaledY = originalCrop.y * heightRatio;

  const scaledScale = originalCrop.scale * Math.min(widthRatio, heightRatio);

  return {
    x: scaledX,
    y: scaledY,
    scale: scaledScale,
    rotation: originalCrop.rotation,
  };
}
