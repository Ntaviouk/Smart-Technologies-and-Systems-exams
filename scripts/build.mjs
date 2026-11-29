// Валідує питання і збирає статичний сайт у dist/
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLectures, validate } from './validate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lectures = loadLectures(join(root, 'data', 'lectures'));
const { errors, warnings, stats } = validate(lectures);

console.log(`Лекцій: ${lectures.length}, питань: ${stats.totalQuestions}`);
console.log(
  `Правильна = найдовша у ${(stats.longestShare * 100).toFixed(0)}% питань з одною відповіддю ` +
    `(${stats.longestCount}/${stats.singles}), найкоротша — ${(stats.shortestShare * 100).toFixed(0)}%, середнє відношення довжини: ${stats.avgRatio.toFixed(2)}`
);
for (const w of warnings) console.warn('⚠️  ' + w);
for (const e of errors) console.error('❌ ' + e);
if (errors.length) {
  console.error(`\nЗбірка зупинена: ${errors.length} помилок.`);
  process.exit(1);
}

const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(root, 'site'), dist, { recursive: true });

const data = {
  generatedAt: new Date().toISOString(),
  lectures: lectures
    .map((l, i) => ({
      id: l.id,
      title: l.title,
      order: l.order ?? i,
      questions: l.questions.map((q) => ({
        id: q.id,
        q: q.q,
        options: q.options,
        correct: q.correct,
        explain: q.explain || '',
        src: q.src,
      })),
    }))
    .sort((a, b) => a.order - b.order),
};
writeFileSync(join(dist, 'data.json'), JSON.stringify(data));
console.log('✅ dist/ готовий');
