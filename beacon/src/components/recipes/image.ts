import { getIngressBasePath } from '../../utils/ha-env';

/** Stored recipe photos are served by Beacon itself. */
export function recipeImageUrl(image?: string): string {
  return image ? `${getIngressBasePath()}/${image}` : '';
}
