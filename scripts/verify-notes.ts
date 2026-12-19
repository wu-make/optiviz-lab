import assert from 'node:assert/strict';
import { ALGO_SPECS, STAGE_ALGOS } from '../src/i18n';
import { BEGINNER_NOTES } from '../src/notes';
import type { AnyAlgoId } from '../src/types';

const ids = [...new Set(Object.values(STAGE_ALGOS).flat())] as AnyAlgoId[];
assert.deepEqual(Object.keys(BEGINNER_NOTES).sort(), [...ids].sort(), 'Every algorithm needs a beginner note');

for (const id of ids) {
  const n = BEGINNER_NOTES[id];
  assert(n.question.zh.length >= 8 && n.question.en.length >= 8, `${id} question is too short`);
  assert(n.plain.zh.length >= 30 && n.plain.en.length >= 30, `${id} plain explanation is too short`);
  assert(n.mechanism.zh.length >= 30 && n.mechanism.en.length >= 30, `${id} mechanism is too short`);
  assert(n.watch.zh.length >= 15 && n.watch.en.length >= 15, `${id} watch guide is too short`);
  assert(n.caveat.zh.length >= 15 && n.caveat.en.length >= 15, `${id} model boundary is missing`);
  assert(n.glossary.length >= 3, `${id} glossary is too small`);
  assert.equal(ALGO_SPECS[id].id, id);
  console.log(`[PASS] beginner note ${id.toUpperCase()} | ${n.glossary.length} glossary terms`);
}

console.log(`ALL ${ids.length} BEGINNER NOTES PASSED!`);
