import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const SHEET_URL = 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet';
const IGNORED_ROOT_SLUGS = new Set(['beginner-problem', 'sorting']);

function extractSheetSyllabus(html) {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)<\/script>/g)].map(m => m[1]);
  if (!chunks.length) throw new Error('Could not find Next.js payload in TakeUforward page.');
  const decoded = chunks.map(c => JSON.parse(`"${c}"`)).join('');
  const idx = decoded.indexOf('"sheet_syllabus":');
  if (idx < 0) throw new Error('Could not locate sheet_syllabus in TakeUforward payload.');
  const start = decoded.indexOf('{', idx);
  let depth = 0, inStr = false, esc = false, end = start;
  for (let i = start; i < decoded.length; i++) {
    const ch = decoded[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) { end = i + 1; break; }
      }
    }
  }
  return JSON.parse(decoded.slice(start, end));
}

function normalizeLeetCodeUrl(raw) {
  if (typeof raw !== 'string') return undefined;
  const match = raw.trim().match(/^https?:\/\/(?:www\.)?leetcode\.com\/problems\/([a-z0-9-]+)/i);
  return match ? `https://leetcode.com/problems/${match[1].toLowerCase()}/` : undefined;
}

async function main() {
  const res = await fetch(SHEET_URL, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${SHEET_URL}`);
  const html = await res.text();
  const syllabus = extractSheetSyllabus(html);
  const { fields, rows, roots } = syllabus;
  const toObj = row => Object.fromEntries(fields[row[0]].map((key, idx) => [key, row[idx + 1]]));

  const problems = [];
  const seen = new Set();

  for (const rootIdx of roots) {
    const top = toObj(rows[rootIdx]);
    if (IGNORED_ROOT_SLUGS.has(top.slug)) continue;
    const topic = String(top.label || '').trim();

    const walk = (idx, subtopic = '') => {
      const obj = toObj(rows[idx]);
      if (obj.type === 'category') {
        const nextSub = idx === rootIdx ? subtopic : String(obj.label || '').trim();
        for (const childIdx of obj.children || []) walk(childIdx, nextSub);
        return;
      }
      if (obj.type !== 'item') return;
      const red = obj.redirectTo || {};
      const layoutType = obj.layoutType || red.layoutType;
      if (layoutType !== 'practice') return;

      const slug = String(obj.slug || red.itemSlug || '').trim();
      const id = `atoz-${slug.replace(/[^a-z0-9-]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}`;
      if (!slug || seen.has(id)) return;
      seen.add(id);

      const url = normalizeLeetCodeUrl(obj.leetcode_link);
      const itemSlug = red.itemSlug || slug;
      const contentType = red.contentType || 'dsa';
      const tufUrl = `https://takeuforward.org/${layoutType}/${contentType}/${itemSlug}?source=strivers-a2z-dsa-sheet`;

      problems.push({
        id,
        title: String(obj.label || '').trim(),
        topic,
        ...(subtopic ? { subtopic } : {}),
        ...(typeof obj.difficulty === 'string' && obj.difficulty ? { difficulty: obj.difficulty } : {}),
        ...(url ? { url } : {}),
        tufUrl,
        track: 'atoz',
        sourceUrl: SHEET_URL,
      });
    };

    walk(rootIdx);
  }

  const outPath = path.join(root, 'content', 'raw', 'atoz-dsa.json');
  await fs.writeFile(outPath, `${JSON.stringify(problems, null, 2)}\n`);
  const withLc = problems.filter(p => p.url).length;
  console.log(`Scraped ${problems.length} Striver A2Z practice problems (${withLc} with LeetCode links, ${problems.length - withLc} TUF-only) -> content/raw/atoz-dsa.json`);
}

main().catch(err => { console.error(err); process.exitCode = 1; });
