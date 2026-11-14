import { badRequest } from '../errors.js';
const stop = new Set('a an and are can did do does for from had has how in is it of on or show the this to was were what when where which with would'.split(' '));
const tokens = (text) => new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !stop.has(word)));
export function retrieveEvidence(records, question) {
  if (typeof question !== 'string' || !question.trim() || question.length > 500) {
    throw badRequest('Enter a question of up to 500 characters.');
  }
  const requested = tokens(question);
  const citations = records.flatMap((record) => record.evidence.map((entry) => {
    const document = tokens(`${record.title} ${record.campaign} ${entry.text} ${record.conditions.fuel ?? ''}`);
    const score = [...requested].filter((token) => document.has(token)).length;
    return { ...entry, experimentId: record.id, title: record.title, score };
  })).filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.experimentId.localeCompare(b.experimentId))
    .slice(0, 5)
    .map(({ score, ...entry }) => entry);
  return { mode: 'extractive', answer: citations.length ? null : 'Insufficient relevant evidence in the indexed catalog.',
    citations, note: 'Excerpt retrieval only; scientific claims must be verified at the original source.' };
}
