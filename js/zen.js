// "Plan your day" as a calm, full-screen ritual, in the spirit of focus mode:
// one gentle step at a time over the same soft background.
import { state, workHours, getProject, rootOf, byOrder, topProjects, descendants, saveSettings } from './store.js';
import { esc, today, addDays, longDate, fmtMinutes, niceDate } from './util.js';
import { emojiOf } from './look.js';
import { dayItems, load, tray, timeline, projectTimeForm, toTime, DAY_START, DAY_END } from './plan.js';
import { bgStyle } from './focus.js';

export const STEPS = ['arrive', 'carry', 'choose', 'shape', 'ready'];

// Everything the ritual needs to know about today.
export function planData() {
  const t = today();
  const earlier = state.tasks.filter((x) => !x.done && x.planned_date && x.planned_date < t)
    .sort((a, b) => (b.ongoing - a.ongoing) || a.planned_date.localeCompare(b.planned_date));
  const past = state.time_blocks.filter((b) => b.day < t).map((b) => b.day).sort();
  const last = past[past.length - 1];
  const lastBlocks = last ? state.time_blocks.filter((b) => b.day === last && getProject(b.project_id)?.status === 'active'
    && !state.time_blocks.some((x) => x.day === t && x.project_id === b.project_id)) : [];
  const notPlanned = (x) => !x.done && (!x.planned_date || x.planned_date > t);
  const dueSoon = state.tasks.filter((x) => notPlanned(x) && x.deadline && x.deadline <= addDays(t, 7)).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const inbox = state.tasks.filter((x) => notPlanned(x) && !x.project_id && !dueSoon.includes(x)).sort(byOrder);
  const projects = topProjects().filter((p) => p.status === 'active').map((p) => {
    const ids = new Set([p.id, ...descendants(p.id).filter((id) => getProject(id)?.status !== 'done')]);
    return { p, tasks: state.tasks.filter((x) => ids.has(x.project_id) && notPlanned(x) && !dueSoon.includes(x)).sort((a, b) => (b.ongoing - a.ongoing) || byOrder(a, b)) };
  }).filter((g) => g.tasks.length);
  return { t, earlier, lastBlocks, dueSoon, inbox, projects };
}

export const intentionFor = (day) => (state.settings.intentions || {})[day] || '';
export function saveIntention(text) {
  const all = { ...(state.settings.intentions || {}) };
  const cutoff = addDays(today(), -30);
  Object.keys(all).forEach((d) => { if (d < cutoff) delete all[d]; });
  if (text) all[today()] = text; else delete all[today()];
  saveSettings({ intentions: all });
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

// A thin, quiet meter of how full the working day is.
function meter(day) {
  const l = load(day);
  const n = dayItems(day).length;
  if (l.hours && !l.work && n) return `<div class="zen-meter"><div class="zen-meter-bar"><span style="width:0"></span></div><span class="zen-meter-text">${n} chosen · ${fmtMinutes(l.cap)} of working time · add time estimates to see how full the day is</span></div>`;
  if (!l.hours) return `<div class="zen-meter"><span class="zen-meter-text">A day off${l.outside ? ` · ${fmtMinutes(l.outside)} planned` : ''}</span></div>`;
  const pct = Math.min(100, (l.work / Math.max(1, l.cap)) * 100);
  const over = l.work > l.cap;
  return `<div class="zen-meter${over ? ' over' : ''}">
    <div class="zen-meter-bar"><span style="width:${pct}%"></span></div>
    <span class="zen-meter-text">${fmtMinutes(l.work) || 'Nothing yet'}${l.work ? ` of ${fmtMinutes(l.cap)}` : ` · ${fmtMinutes(l.cap)} of working time`}${over ? ` · ${fmtMinutes(l.work - l.cap)} more than your hours` : ''}${l.outside ? ` · ${fmtMinutes(l.outside)} after work` : ''}</span>
  </div>`;
}

const meta = (x) => {
  const p = x.project_id ? rootOf(getProject(x.project_id)) : null;
  return [p ? `${emojiOf(p) ? `${emojiOf(p)} ` : ''}${p.name}` : '', x.deadline ? `due ${niceDate(x.deadline).toLowerCase()}` : '', x.estimate_minutes ? fmtMinutes(x.estimate_minutes) : ''].filter(Boolean).map(esc).join(' · ');
};

function stepArrive(d) {
  const w = workHours(d.t);
  const hoursOpts = (sel) => Array.from({ length: (DAY_END - DAY_START) * 2 + 1 }, (_, i) => toTime(DAY_START * 60 + i * 30)).map((v) => `<option${v === sel ? ' selected' : ''}>${v}</option>`).join('');
  return `<div class="zen-breath" aria-hidden="true"><span class="zen-orb"></span><span class="zen-breath-in">Breathe in</span><span class="zen-breath-out">Breathe out</span></div>
    <p class="zen-eyebrow">${esc(longDate(d.t))}</p>
    <h1 class="zen-title">${greeting()}.</h1>
    <p class="zen-lead">Let’s give today a gentle shape.</p>
    <form class="zen-hours" data-form="zen-hours">
      <label class="zen-check"><input type="checkbox" id="zh-work"${w ? ' checked' : ''}> <span>I’m working today</span></label>
      <span class="zen-hours-times"${w ? '' : ' hidden'}>
        <select id="zh-start" aria-label="From">${hoursOpts(w?.start || '08:00')}</select>
        <span>to</span>
        <select id="zh-end" aria-label="To">${hoursOpts(w?.end || '16:00')}</select>
      </span>
    </form>`;
}

function stepCarry(d) {
  const n = d.earlier.length + d.lastBlocks.length;
  return `<p class="zen-eyebrow">Carry over</p>
    <h1 class="zen-title">What comes with you?</h1>
    <p class="zen-lead">${n ? `${n} thing${n === 1 ? '' : 's'} from earlier days. Decide each one, gently.` : 'Nothing is waiting from earlier days. A clean start.'}</p>
    <ul class="zen-list">
      ${d.lastBlocks.map((b) => { const p = getProject(b.project_id); return `<li class="zen-card">
        <div class="zen-card-text"><strong>${emojiOf(p) ? `${esc(emojiOf(p))} ` : ''}${esc(p.name)}</strong><span>Project time · ${fmtMinutes(b.block_minutes)} on ${esc(niceDate(b.day).toLowerCase())}</span></div>
        <div class="zen-choices"><button type="button" data-act="block-again-today" data-id="${b.id}">Again today</button></div>
      </li>`; }).join('')}
      ${d.earlier.map((x) => `<li class="zen-card">
        <div class="zen-card-text"><strong>${esc(x.title)}${x.ongoing ? ' <em>↻ ongoing</em>' : ''}</strong><span>${meta(x) || '&nbsp;'}${meta(x) ? ' · ' : ''}${x.ongoing ? 'last' : ''} planned ${esc(niceDate(x.planned_date).toLowerCase())}</span></div>
        <div class="zen-choices">
          <button type="button" data-act="plan" data-id="${x.id}" data-when="today">Today</button>
          <button type="button" data-act="plan" data-id="${x.id}" data-when="tomorrow">Tomorrow</button>
          <button type="button" data-act="plan" data-id="${x.id}" data-when="none">Let it wait</button>
          ${x.ongoing ? '' : `<button type="button" class="zen-done" data-act="toggle-done" data-id="${x.id}" aria-label="Already done">✓</button>`}
        </div>
      </li>`).join('')}
    </ul>`;
}

function stepChoose(d, ui) {
  const todays = dayItems(d.t);
  const pick = (x) => `<li><button type="button" class="zen-pick" data-act="plan" data-id="${x.id}" data-when="today">
      <span class="zen-plus" aria-hidden="true">+</span><span class="zen-pick-text"><span>${esc(x.title)}${x.ongoing ? ' <em>↻</em>' : ''}${x.priority ? ' <em class="zen-flag">●</em>' : ''}</span><small>${meta(x)}</small></span>
    </button></li>`;
  const group = (id, title, list, open) => `<details class="zen-group"${open ? ' open' : ''} data-remember-plan="${id}"><summary>${title}<span>${list.length}</span></summary><ul>${list.map(pick).join('')}</ul></details>`;
  return `<p class="zen-eyebrow">Choose</p>
    <h1 class="zen-title">What matters today?</h1>
    <form class="zen-intention" data-form="zen-intention">
      <label for="zen-int">One intention for the day <span>(optional)</span></label>
      <input type="text" id="zen-int" maxlength="120" value="${esc(intentionFor(d.t))}" placeholder="e.g. Finish the section on reception history" autocomplete="off">
    </form>
    <div class="zen-today">
      <div class="zen-today-head"><span>Today</span>${meter(d.t)}</div>
      ${todays.length ? `<ul class="zen-chosen">${todays.map((i) => `<li class="${i.done ? 'done' : ''}"><span>${i.emoji ? `${esc(i.emoji)} ` : ''}${esc(i.title)}</span><small>${fmtMinutes(i.kind === 'block' ? i.len : i.estimate) || ''}</small>${i.kind === 'task' && !i.done ? `<button type="button" data-act="plan" data-id="${i.id}" data-when="none" aria-label="Take ${esc(i.title)} off today">×</button>` : ''}</li>`).join('')}</ul>` : '<p class="zen-empty">Nothing yet. Tap a task below to bring it into today.</p>'}
      <form class="add-task zen-add" data-form="add-task" data-project="" data-planned="${d.t}"><span class="add-icon">+</span><input type="text" id="add-zen" placeholder="A new task for today" aria-label="A new task for today" autocomplete="off"></form>
      ${projectTimeForm(d.t)}
    </div>
    <div class="zen-groups">
      ${d.dueSoon.length ? group('due', 'Deadlines this week', d.dueSoon, true) : ''}
      ${d.projects.map((g) => group(g.p.id, `${emojiOf(g.p) ? `${esc(emojiOf(g.p))} ` : ''}${esc(g.p.name)}`, g.tasks, ui.planOpen?.[g.p.id])).join('')}
      ${d.inbox.length ? group('inbox', 'Inbox', d.inbox, ui.planOpen?.inbox) : ''}
    </div>`;
}

function stepShape(d) {
  const w = workHours(d.t);
  const unplaced = dayItems(d.t).filter((i) => !i.start && !i.done).length;
  return `<p class="zen-eyebrow">Shape</p>
    <h1 class="zen-title">Give it a shape.</h1>
    <p class="zen-lead">Drag each task to a time, or let the day fill itself.</p>
    <div class="zen-shape-bar">${meter(d.t)}${unplaced && w ? '<button type="button" class="zen-soft" data-act="fill-day">Fill my working hours</button>' : ''}</div>
    <div class="zen-sheet day-grid">${tray(d.t)}${timeline(d.t)}</div>`;
}

function stepReady(d) {
  const items = dayItems(d.t);
  const first = items.filter((i) => i.start && !i.done).sort((a, b) => a.start.localeCompare(b.start))[0] || items.find((i) => !i.done);
  const intention = intentionFor(d.t);
  const l = load(d.t);
  return `<div class="zen-bloom" aria-hidden="true"></div>
    <p class="zen-eyebrow">Ready</p>
    <h1 class="zen-title">Your day is ready.</h1>
    ${intention ? `<p class="zen-intention-show">“${esc(intention)}”</p>` : ''}
    <p class="zen-lead">${items.length ? `${items.length} thing${items.length === 1 ? '' : 's'} on the day${l.hours ? `, ${fmtMinutes(l.work) || 'nothing'} of your ${fmtMinutes(l.cap)} working time` : ''}.` : 'An open day, with room for whatever comes.'}</p>
    ${first ? `<p class="zen-first">First: <strong>${first.emoji ? `${esc(first.emoji)} ` : ''}${esc(first.title)}</strong>${first.start ? ` at ${String(first.start).slice(0, 5)}` : ''}</p>` : ''}
    <div class="zen-final">
      <button type="button" class="zen-primary" data-act="zen-finish">Begin the day</button>
      ${first ? `<button type="button" class="zen-soft focus-btn" data-act="zen-focus" data-id="${first.key}">Focus on the first thing</button>` : ''}
    </div>`;
}

export function zenHTML(ui) {
  const d = planData();
  let step = Math.max(0, Math.min(STEPS.length - 1, ui.zenStep || 0));
  const { style, tone } = bgStyle();
  const body = [stepArrive, stepCarry, stepChoose, stepShape, stepReady][step](d, ui);
  return `<div class="fx zen tone-${tone} step-${STEPS[step]}" style="${style}">
    <div class="fx-bar">
      <div class="zen-dots" aria-label="Step ${step + 1} of ${STEPS.length}">${STEPS.map((s, i) => `<button type="button" class="${i === step ? 'on' : i < step ? 'past' : ''}" data-act="zen-go" data-id="${i}" aria-label="Step ${i + 1}"></button>`).join('')}</div>
      <div class="fx-tools"><button type="button" class="fx-icon" data-act="zen-close" aria-label="Close planning"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    </div>
    <div class="zen-step" id="zen-step">${body}</div>
    ${step < STEPS.length - 1 ? `<div class="zen-nav">
      ${step > 0 ? '<button type="button" class="zen-back" data-act="zen-back">Back</button>' : '<span></span>'}
      <button type="button" class="zen-primary" data-act="zen-next">${step === 0 ? 'Begin' : 'Continue'}</button>
    </div>` : ''}
  </div>`;
}
