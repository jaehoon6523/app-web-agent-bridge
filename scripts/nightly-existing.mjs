import fs from 'node:fs';
import path from 'node:path';

// The legacy launcher puts the flow in the Worker input path and Query opening.
// Evidence, responses and role prompts can legitimately mention other flows.
export function existingNightlyRuns(root, flow) {
  const hits = [];
  for (const entry of fs.readdirSync(root, {withFileTypes:true})) {
    if (!entry.isDirectory() || !/^plain-(worker|query)-/u.test(entry.name)) continue;
    const file = path.join(root, entry.name, 'run.json');
    if (!fs.existsSync(file)) continue;
    const run = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
    const owner = entry.name.startsWith('plain-worker-')
      ? /(?:^|[\\/])nightly[\\/](H03-F\d{2})[\\/]review-input\.txt(?=$|[\s."'])/iu.exec(run.objective)?.[1]
      : /^(H03-F\d{2})(?=\s|$)/iu.exec(run.question)?.[1];
    if (owner?.toUpperCase() === flow) hits.push(entry.name);
  }
  return hits;
}
