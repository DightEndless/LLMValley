// Local replay only. Never print conversation content, even on comparison failure.
import { readdirSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { isDeepStrictEqual } from 'node:util';
import { formatActionFacts } from '../src/core/resident-relationships.ts';
import { lookProjection } from '../src/agent/loop.ts';

const files = readdirSync('logs').filter(f => f >= 'session-2026-12-15T16-19-54.jsonl'
  && f <= 'session-2026-12-16T07-55-57.jsonl' && f.endsWith('.jsonl'));
const chars = s => Array.from(s).length;
const stats = {};
const receipts = {};
const lookFields = {};
let projectedChars = 0;
let calls = 0, batches = 0, failedRounds = 0, reasoningAfterFailure = 0;
let openings = 0, before = 0, after = 0, refs = 0, visible = 0;

// Keep thread metadata and private impressions named. Tabulate repeated rows only.
function table(rows) {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const data = rows.map(row => columns.map(k => row[k]));
  const candidate = { columns, data };
  return chars(JSON.stringify(candidate)) < chars(JSON.stringify(rows)) ? candidate : rows;
}

function restore(value) {
  if (Array.isArray(value)) return value;
  return value.data.map(row => Object.fromEntries(value.columns
    .map((key, i) => [key, row[i]]).filter(([, v]) => v !== null)));
}

function project(rows, field, fn) {
  return field ? rows.map(row => ({ ...row, [field]: fn(row[field]) })) : fn(rows);
}

for (const file of files) {
  const lines = createInterface({ input: createReadStream('logs/' + file) });
  for await (const line of lines) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (r.type !== 'llm_call' || r.chatOnly) continue;
    calls++;
    const next = r.response.toolCalls ?? [];
    if (next.length > 1) batches++;
    const prior = r.messages.findLastIndex(m => m.role === 'assistant');
    let failed = false;
    if (prior >= 0) for (const m of r.messages.slice(prior + 1)) {
      if (m.role !== 'tool') continue;
      const t = r.messages[prior].toolCalls.find(t => t.id === m.toolCallId);
      const a = receipts[t.name] ??= { n: 0, chars: 0, failures: 0, retries: 0 };
      a.n++;
      a.chars += chars(m.content);
      const result = JSON.parse(m.content);
      if (t.name === 'look') {
        const opening = r.messages[1].content;
        const project = lookProjection(opening.includes(result.relationshipUnderstanding)
          ? result.relationshipUnderstanding : '');
        for (const earlier of r.messages.slice(2, r.messages.indexOf(m))) {
          if (earlier.role !== 'tool') continue;
          const previous = JSON.parse(earlier.content);
          if (previous.relationshipUnderstanding && previous.townProjects) project(previous);
        }
        projectedChars += chars(JSON.stringify(project(result)));
      }
      if (t.name === 'look') for (const [key, value] of Object.entries(result)) {
        lookFields[key] = (lookFields[key] ?? 0) + chars(JSON.stringify(value));
      }
      if (result.ok === false) {
        failed = true;
        a.failures++;
        if (next.some(u => u.name === t.name && isDeepStrictEqual(u.arguments, t.arguments))) a.retries++;
      }
    }
    if (failed) {
      failedRounds++;
      reasoningAfterFailure += r.response.usage.reasoningTokens ?? 0;
    }
    if (r.messages.length !== 2) continue;
    openings++;
    const text = r.messages[1].content;
    before += chars(text);
    const ids = new Set();
    const result = text.replace(/^(【(我经历过的共同事实|我对邻居的私人理解|近期对话（居民台词，仅供了解上下文）)】\s*)(\[.*\])/gm,
      (_, prefix, title, raw) => {
        const rows = JSON.parse(raw);
        const field = title.startsWith('近期') ? 'turns' : title.includes('私人') ? 'observations' : null;
        const packed = field ? JSON.stringify(project(rows, field, table)) : formatActionFacts(rows);
        const restored = project(JSON.parse(packed), field, restore);
        if (!isDeepStrictEqual(rows, restored)) throw Error('Round trip failed at opening ' + openings);
        const s = stats[field ?? 'facts'] ??= { sections: 0, rows: 0, before: 0, after: 0 };
        s.sections++;
        s.rows += field ? rows.flatMap(row => row[field]).length : rows.length;
        s.before += chars(raw);
        s.after += chars(packed);
        if (!field) for (const row of restored) ids.add(row.id);
        if (field === 'observations') for (const row of restored) {
          for (const id of [...row.evidenceIds, ...row.observations.map(o => o.factId)]) {
            refs++;
            if (ids.has(id)) visible++;
          }
        }
        return prefix + packed;
      });
    after += chars(result);
  }
}
if (files.length !== 5 || openings !== 109 || stats.facts?.sections !== openings)
  throw Error('Expected original five sessions and 109 fact sections');
console.table(stats);
console.log({ openings, before, after, refs, visible });
console.log({ calls, batches, failedRounds, reasoningAfterFailure });
console.log({ projectedChars });
console.log(Object.entries(lookFields).sort((a,b) => b[1] - a[1]).slice(0, 5));
console.log(Object.fromEntries(['n','chars','failures','retries'].map(k =>
  [k, Object.values(receipts).reduce((sum, row) => sum + row[k], 0)])));
console.table(Object.fromEntries(Object.entries(receipts).sort((a,b) => b[1].chars - a[1].chars)));
