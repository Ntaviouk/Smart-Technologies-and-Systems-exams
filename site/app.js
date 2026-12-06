(async function () {
  'use strict';
  const LS_PROGRESS = 'stse-progress-v1';
  const LS_PREFS = 'stse-prefs-v1';
  const app = document.getElementById('app');

  // ---------- helpers ----------
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return e;
  }
  // `код` у бектіках -> <code>
  function rich(text) {
    const f = document.createDocumentFragment();
    String(text).split(/(`[^`]+`)/g).forEach((p) => {
      if (p.length > 2 && p.startsWith('`') && p.endsWith('`')) f.append(h('code', {}, p.slice(1, -1)));
      else f.append(document.createTextNode(p));
    });
    return f;
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const plural = (n, one, few, many) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  };

  // ---------- data ----------
  let DATA;
  try {
    DATA = await (await fetch('data.json', { cache: 'no-cache' })).json();
  } catch (e) {
    app.replaceChildren(h('p', {}, 'Не вдалося завантажити data.json. Якщо відкриваєш файл напряму — запусти через `npm run serve`.'));
    return;
  }
  const ALL = DATA.lectures.flatMap((l) => l.questions.map((q) => ({ ...q, lec: l.id, lecTitle: l.title })));
  let progress = load(LS_PROGRESS, {}); // id -> {n, c, last}
  let prefs = load(LS_PREFS, { src: 'all', count: 20, topics: null });
  let session = null;

  const srcFilter = (q) => prefs.src === 'all' || q.src === prefs.src;
  const pool = () => ALL.filter(srcFilter);
  const isMastered = (q) => progress[q.id]?.last === 1;
  const isMistake = (q) => progress[q.id]?.last === 0;

  // ---------- home ----------
  function renderHome() {
    session = null;
    app.classList.remove('quiz');
    const P = pool();
    const mastered = P.filter(isMastered).length;
    const mistakes = P.filter(isMistake).length;
    const seen = P.filter((q) => progress[q.id]).length;

    const selected = new Set(prefs.topics ?? DATA.lectures.map((l) => l.id));

    const srcSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Джерело питань' },
      [['all', 'Усі'], ['lecture', 'З лекцій'], ['gen', 'Згенеровані'], ['case', 'Кейси']].map(([v, t]) =>
        h('button', { class: prefs.src === v ? 'on' : '', onclick: () => { prefs.src = v; save(LS_PREFS, prefs); renderHome(); } }, t)));

    const topicCards = DATA.lectures.map((l) => {
      const qs = l.questions.map((q) => ALL.find((a) => a.id === q.id)).filter(srcFilter);
      const m = qs.filter(isMastered).length;
      const pct = qs.length ? Math.round((m / qs.length) * 100) : 0;
      return h('div', { class: 'card' },
        h('b', {}, l.title),
        h('div', { class: 'muted small' }, `${qs.length} ${plural(qs.length, 'питання', 'питання', 'питань')} · засвоєно ${m}`),
        h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` })),
        h('div', { class: 'row' },
          h('button', { class: 'primary', disabled: !qs.length, onclick: () => start(qs, l.title) }, 'Пройти тест')));
    });

    const topicChecks = DATA.lectures.map((l) =>
      h('label', { class: 'chk' },
        h('input', { type: 'checkbox', checked: selected.has(l.id), onchange: (e) => {
          e.target.checked ? selected.add(l.id) : selected.delete(l.id);
          prefs.topics = [...selected]; save(LS_PREFS, prefs);
        } }),
        l.title));

    const countSel = h('select', { onchange: (e) => { prefs.count = e.target.value === 'all' ? 'all' : +e.target.value; save(LS_PREFS, prefs); } },
      [10, 20, 30, 50, 'all'].map((n) => h('option', { value: n, selected: prefs.count === n }, n === 'all' ? 'Усі' : n)));

    app.replaceChildren(
      h('h1', {}, 'Смарт-технології та системи'),
      h('div', { class: 'muted' }, 'Підготовка до екзамену: тести по темах, рандом і робота над помилками'),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', {}, P.length), 'питань'),
        h('div', { class: 'stat' }, h('b', {}, seen), 'переглянуто'),
        h('div', { class: 'stat' }, h('b', {}, mastered), 'засвоєно'),
        h('div', { class: 'stat' }, h('b', {}, mistakes), 'помилок')),
      h('div', { class: 'src-row' }, h('span', { class: 'muted' }, 'Джерело питань:'), srcSeg),

      h('h2', {}, 'Тести по темах'),
      h('div', { class: 'grid' }, topicCards),

      h('h2', {}, 'Рандомний тест'),
      h('div', { class: 'card' },
        h('div', { class: 'muted small' }, 'Обери теми і кількість — питання й варіанти відповідей перемішаються.'),
        h('div', { style: 'margin:10px 0' }, topicChecks),
        h('div', { class: 'row rand-row' }, h('span', {}, 'Кількість:'), countSel,
          h('button', { class: 'primary grow', onclick: () => {
            const ids = new Set(prefs.topics ?? DATA.lectures.map((l) => l.id));
            let list = shuffle(pool().filter((q) => ids.has(q.lec)));
            if (prefs.count !== 'all') list = list.slice(0, prefs.count);
            if (!list.length) return alert('Нема питань за цими фільтрами.');
            start(list, 'Рандомний тест');
          } }, 'Поїхали'))),

      h('h2', {}, 'Слабкі місця'),
      h('div', { class: 'row stack' },
        h('button', { disabled: !mistakes, onclick: () => start(P.filter(isMistake), 'Робота над помилками') }, `Повторити помилки (${mistakes})`),
        h('button', { disabled: !P.filter((q) => !progress[q.id]).length, onclick: () => start(P.filter((q) => !progress[q.id]), 'Нові питання') },
          `Лише нові (${P.filter((q) => !progress[q.id]).length})`)),

      h('p', { class: 'muted small', style: 'margin-top:32px' },
        `Збірка від ${new Date(DATA.generatedAt).toLocaleString('uk-UA')} · `,
        h('button', { class: 'ghost danger small', onclick: () => {
          if (confirm('Скинути весь прогрес?')) { progress = {}; save(LS_PROGRESS, progress); renderHome(); }
        } }, 'скинути прогрес')));
  }

  // ---------- quiz ----------
  function start(list, title) {
    session = { title, items: shuffle(list), i: 0, log: [], cur: null };
    renderQuestion();
  }

  function renderQuestion() {
    const s = session;
    if (s.i >= s.items.length) return renderResult();
    const q = s.items[s.i];
    const multi = q.correct.length > 1;
    const opts = shuffle(q.options.map((text, idx) => ({ text, ok: q.correct.includes(idx) })));
    s.cur = { q, opts, picked: new Set(), done: false, multi };

    const optEls = opts.map((o, n) =>
      h('button', { class: 'opt', onclick: () => pick(n) },
        h('span', { class: 'k' }, n + 1), h('span', {}, rich(o.text))));
    s.cur.els = optEls;

    // нижня панель з головною кнопкою (під великим пальцем): "Перевірити" -> "Далі"
    const dock = h('div', { class: 'dock' });
    if (multi) dock.append(h('button', { class: 'primary', onclick: () => finish() }, 'Перевірити'));
    s.cur.dock = dock;
    s.cur.slot = h('div', { class: 'result-slot' });

    app.classList.add('quiz');
    app.replaceChildren(
      h('div', { class: 'qhead' },
        h('button', { class: 'ghost', onclick: () => { if (confirm('Вийти з тесту? Прогрес відповідей збережений.')) renderHome(); } }, '← Меню'),
        h('span', { class: 'muted qtitle' }, `${s.title} · ${s.i + 1}/${s.items.length}`),
        h('div', { class: 'bar' }, h('i', { style: `width:${(s.i / s.items.length) * 100}%` }))),
      h('div', { class: 'card' },
        h('div', { class: 'row spread' },
          h('span', { class: 'badge' }, q.lecTitle),
          h('span', { class: 'badge' }, ({ lecture: 'з лекції', gen: 'згенероване', case: 'кейс як на екзамені' })[q.src])),
        h('div', { class: 'qtext' }, rich(q.q)),
        multi && h('div', { class: 'muted small multi-hint' }, 'Обери всі правильні відповіді'),
        h('div', { class: 'opts' }, optEls),
        s.cur.slot),
      dock);
    window.scrollTo(0, 0);
  }

  function pick(n) {
    const c = session.cur;
    if (c.done) return;
    if (!c.multi) { c.picked = new Set([n]); return finish(); }
    c.picked.has(n) ? c.picked.delete(n) : c.picked.add(n);
    c.els[n].classList.toggle('sel');
  }

  function finish() {
    const s = session, c = s.cur;
    if (c.done || !c.picked.size) return;
    c.done = true;
    const correctIdx = c.opts.map((o, i) => (o.ok ? i : -1)).filter((i) => i >= 0);
    const ok = correctIdx.length === c.picked.size && correctIdx.every((i) => c.picked.has(i));

    c.els.forEach((el, i) => {
      el.disabled = true; el.classList.remove('sel');
      const o = c.opts[i], was = c.picked.has(i);
      if (o.ok && was) el.classList.add('correct');
      else if (!o.ok && was) el.classList.add('wrong');
      else if (o.ok && !was) el.classList.add('missed');
    });
    c.dock.replaceChildren();

    const p = progress[c.q.id] || { n: 0, c: 0, last: null };
    p.n++; if (ok) p.c++; p.last = ok ? 1 : 0;
    progress[c.q.id] = p; save(LS_PROGRESS, progress);
    s.log.push({ q: c.q, ok, picked: [...c.picked].map((i) => c.opts[i].text) });

    const last = s.i === s.items.length - 1;
    c.slot.replaceChildren(
      h('div', { class: 'verdict ' + (ok ? 'ok' : 'bad') }, ok ? '✓ Правильно' : '✗ Неправильно'),
      c.q.explain && h('div', { class: 'explain' }, rich(c.q.explain)));
    c.dock.append(h('button', { class: 'primary', id: 'next', onclick: next }, last ? 'Результат' : 'Далі →'));
    document.getElementById('next')?.focus({ preventScroll: true });
    // щоб пояснення не ховалось за нижньою панеллю
    c.slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function next() { session.i++; renderQuestion(); }

  // ---------- result ----------
  function renderResult() {
    const s = session;
    s.cur = null;
    app.classList.remove('quiz');
    const good = s.log.filter((l) => l.ok).length;
    const wrong = s.log.filter((l) => !l.ok);
    const pct = s.log.length ? Math.round((good / s.log.length) * 100) : 0;
    app.replaceChildren(
      h('h1', {}, s.title),
      h('div', { class: 'card' },
        h('div', { class: 'big' }, `${pct}%`),
        h('div', { class: 'muted' }, `${good} з ${s.log.length} правильно`),
        h('div', { class: 'actions' },
          wrong.length > 0 && h('button', { class: 'primary', onclick: () => start(wrong.map((w) => w.q), 'Робота над помилками') }, `Повторити помилки (${wrong.length})`),
          h('button', { onclick: renderHome }, 'У меню'))),
      wrong.length > 0 && h('h2', {}, 'Де помилився'),
      wrong.map((w) =>
        h('div', { class: 'card wrong-item', style: 'margin-bottom:10px' },
          h('b', {}, rich(w.q.q)),
          h('p', {}, h('span', { class: 'muted' }, 'Твоя відповідь: '), rich(w.picked.join('; '))),
          h('p', {}, h('span', { class: 'muted' }, 'Правильно: '), rich(w.q.correct.map((i) => w.q.options[i]).join('; '))),
          w.q.explain && h('p', { class: 'muted small' }, rich(w.q.explain)))));
    window.scrollTo(0, 0);
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', (e) => {
    if (!session?.cur || e.target.matches('input,select,textarea')) return;
    const c = session.cur;
    if (e.key >= '1' && e.key <= '9') {
      const n = +e.key - 1;
      if (n < c.opts.length) pick(n);
    } else if (e.key === 'Enter') {
      // preventDefault обов'язково: після finish() фокус іде на кнопку "Далі",
      // і той самий Enter інакше одразу її "натисне"
      e.preventDefault();
      if (!c.done && c.multi) finish();
      else if (c.done) next();
    }
  });

  renderHome();
})();
