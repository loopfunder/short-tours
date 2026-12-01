// Local entry point for the same checker and base data used in CI.
import { join } from 'node:path';
import { checkTourFile, tourVerdict } from './tour.mjs';

export function runTemplateCheck({ file, itemId, root }) {
  const result = checkTourFile(file, { itemId, specsDir: join(root, 'desk/items'), existingDir: join(root, 'tours') });
  return tourVerdict(result, itemId);
}
