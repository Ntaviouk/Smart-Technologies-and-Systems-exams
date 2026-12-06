// Валідатор питань. Головна задача: не пропустити питання, де правильна відповідь
// "палиться" довжиною (класична біда питань, згенерованих ШІ).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RULES = {
  minOptions: 3,
  maxOptions: 6,
  // правильна відповідь не може бути довшою за середню довжину неправильних більше ніж у стільки разів
  maxRatioError: 1.35,
  // якщо вона найдовша і довша за середню більше ніж у стільки разів — попередження
  ratioWarn: 1.15,
  // глобально: частка питань, де правильна — унікально найдовша. Випадково було б ~1/N (≈25% на 4 варіанти)
  maxLongestShare: 0.4,
  // дзеркально: щоб не з'явився зворотний перекіс «правильна завжди найкоротша»
  maxShortestShare: 0.4,
  minQuestionsForGlobalCheck: 12,
};

const TELLS =
  /(вс[іе]\s+(з\s+)?(перелічен|вищезазнач|вищенаведен|наведен|відповід)|ус[іе]\s+(з\s+)?(перелічен|вищезазнач|вищенаведен|наведен|відповід)|жодн(а|ої|е)\s+з\s+(перелічен|наведен|вищезазнач)|все\s+перелічене|all of the above|none of the above)/i;

export function loadLectures(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  return files.map((f) => {
    let json;
    try {
      json = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch (e) {
      throw new Error(`${f}: невалідний JSON — ${e.message}`);
    }
    json.__file = f;
    return json;
  });
}

const len = (s) => [...String(s).trim()].length;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

export function validate(lectures) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  const lectureIds = new Set();
  let singles = 0;
  let longestCount = 0;
  let shortestCount = 0;
  let totalQuestions = 0;
  const ratios = [];

  for (const lec of lectures) {
    const F = lec.__file;
    if (!lec.id || typeof lec.id !== 'string') errors.push(`${F}: нема поля "id"`);
    if (lectureIds.has(lec.id)) errors.push(`${F}: дубль id лекції "${lec.id}"`);
    lectureIds.add(lec.id);
    if (!lec.title) errors.push(`${F}: нема "title"`);
    if (!Array.isArray(lec.questions) || !lec.questions.length) {
      errors.push(`${F}: нема питань`);
      continue;
    }

    lec.questions.forEach((q, i) => {
      totalQuestions++;
      q.id = q.id || `${lec.id}-q${String(i + 1).padStart(2, '0')}`;
      const P = `${F} / ${q.id}`;
      if (ids.has(q.id)) errors.push(`${P}: дубль id питання`);
      ids.add(q.id);

      if (!q.q || typeof q.q !== 'string') return void errors.push(`${P}: нема тексту питання "q"`);
      if (!Array.isArray(q.options)) return void errors.push(`${P}: "options" має бути масивом`);
      if (q.options.length < RULES.minOptions || q.options.length > RULES.maxOptions)
        errors.push(`${P}: варіантів має бути ${RULES.minOptions}-${RULES.maxOptions}, а є ${q.options.length}`);
      if (!Array.isArray(q.correct) || !q.correct.length)
        return void errors.push(`${P}: "correct" має бути масивом індексів, напр. [0]`);
      if (q.correct.some((c) => !Number.isInteger(c) || c < 0 || c >= q.options.length))
        return void errors.push(`${P}: "correct" містить неіснуючий індекс`);
      if (new Set(q.correct).size !== q.correct.length) errors.push(`${P}: дубль в "correct"`);
      if (q.correct.length === q.options.length) errors.push(`${P}: усі варіанти правильні — це не питання`);
      if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length)
        errors.push(`${P}: є однакові варіанти відповіді`);
      if (!['lecture', 'gen', 'case'].includes(q.src)) errors.push(`${P}: "src" має бути "lecture", "gen" або "case"`);
      if (!q.explain) warnings.push(`${P}: нема "explain" (пояснення) — додай, воно допомагає вчити`);
      for (const o of q.options) if (TELLS.test(o)) warnings.push(`${P}: варіант "${o}" — шаблонний 'всі/жодна з перелічених', краще без цього`);

      // ---- анти-"найдовша = правильна" ----
      const lens = q.options.map(len);
      const okSet = new Set(q.correct);
      const lc = mean(q.correct.map((i) => lens[i]));
      const lw = mean(lens.filter((_, i) => !okSet.has(i)));
      const ratio = lc / lw;
      ratios.push(ratio);
      const max = Math.max(...lens);
      const longestIdx = lens.filter((l) => l === max).length === 1 ? lens.indexOf(max) : -1;
      const correctIsLongest = longestIdx >= 0 && okSet.has(longestIdx);
      const min = Math.min(...lens);
      const shortestIdx = lens.filter((l) => l === min).length === 1 ? lens.indexOf(min) : -1;
      const correctIsShortest = shortestIdx >= 0 && okSet.has(shortestIdx);

      if (q.correct.length === 1) {
        singles++;
        if (correctIsLongest) longestCount++;
        if (correctIsShortest) shortestCount++;
      }
      if (ratio > RULES.maxRatioError)
        errors.push(`${P}: правильна відповідь задовга (у ${ratio.toFixed(2)}x довша за неправильні) — вирівняй довжини`);
      else if (correctIsLongest && ratio > RULES.ratioWarn)
        warnings.push(`${P}: правильна відповідь найдовша (${ratio.toFixed(2)}x) — підозріло`);
    });
  }

  const share = singles ? longestCount / singles : 0;
  if (singles >= RULES.minQuestionsForGlobalCheck && share > RULES.maxLongestShare)
    errors.push(
      `Глобально: у ${(share * 100).toFixed(0)}% питань правильна відповідь найдовша (ліміт ${RULES.maxLongestShare * 100}%). Це і є "ШІ-перекіс" — перепиши частину питань.`
    );

  const shortShare = singles ? shortestCount / singles : 0;
  if (singles >= RULES.minQuestionsForGlobalCheck && shortShare > RULES.maxShortestShare)
    errors.push(
      `Глобально: у ${(shortShare * 100).toFixed(0)}% питань правильна відповідь найкоротша (ліміт ${RULES.maxShortestShare * 100}%) — зворотний перекіс, вирівняй довжини.`
    );

  return {
    errors,
    warnings,
    stats: { totalQuestions, singles, longestCount, longestShare: share, shortestShare: shortShare, avgRatio: ratios.length ? mean(ratios) : 0 },
  };
}
