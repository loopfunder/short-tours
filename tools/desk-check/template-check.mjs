// Local entry point for the same checker and base data used in CI.
import { join } from 'node:path';
import { checkTourFile, tourVerdict } from './tour.mjs';

export function runTemplateCheck({ file, itemId, root, published = false }) {
  const result = checkTourFile(file, { itemId, published, specsDir: join(root, 'desk/items'), existingDir: join(root, 'tours') });
  return tourVerdict(result, itemId);
}
