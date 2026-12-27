import { getIngressBasePath } from '../../utils/ha-env';

/** Stored recipe photos are served by Beacon itself. */
export function recipeImageUrl(image?: string): string {
  return image ? `${getIngressBasePath()}/${image}` : '';
}

/** Fork: the 480 px copy, for grids and cards. The full photo is slow to unpack on the kitchen frame. */
export function recipeThumbUrl(image?: string): string {
  const url = recipeImageUrl(image);
  return url ? `${url}?w=480` : '';
}
