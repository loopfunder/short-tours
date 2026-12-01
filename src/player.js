import { project, readDesk, handle } from './live.js';
import { planReplay } from './history.js';

export function player({atlas, reduced, mode, draw}) {
  const el = id => document.getElementById(id);
  const scrub = el('scrub'), play = el('play');
  let active = false, playing = false, plan, timeline, request, animation, lastTime, elapsed, position;
  const date = new Intl.DateTimeFormat('en', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

  function pause() {
    playing = false;
    el('frame-label').setAttribute('aria-live', 'polite');
    cancelAnimationFrame(animation);
    play.textContent = plan && position === plan.steps.length ? 'Play again' : 'Play';
  }
  function show(step) {
    position = step;
    const frame = plan.frame(step);
    scrub.value = step;
    const last = frame.last;
    const when = last?.date ? date.format(new Date(last.date)) + ' UTC' : 'Date unrecorded';
    const action = !last ? 'Before the first plate' : (last.row.title || last.id) +
      (last.remove ? ' removed' : ' placed' + (handle(last.row.handle) ? ' by ' + handle(last.row.handle) : ''));
    const text = [action, when, frame.count + (frame.count === 1 ? ' plate' : ' plates'),
      timeline?.truncated ? 'Partial history' : !timeline ? 'Published order' : ''].filter(Boolean).join(' · ');
    scrub.setAttribute('aria-valuetext', text);
    el('frame-label').textContent = text;
    draw(frame);
  }
  function tick(now) {
    if (!playing) return;
    elapsed += (now - lastTime) * Number(el('speed').value);
    lastTime = now;
    const next = Math.min(plan.steps.length, Math.floor(elapsed / plan.duration * plan.steps.length));
    if (next !== position) show(next);
    if (next === plan.steps.length) pause();
    else animation = requestAnimationFrame(tick);
  }
  function start() {
    if (!plan?.steps.length) return;
    if (position === plan.steps.length) show(0);
    elapsed = position * plan.duration / plan.steps.length;
    lastTime = performance.now();
    playing = true;
    el('frame-label').setAttribute('aria-live', 'off');
    play.textContent = 'Pause';
    animation = requestAnimationFrame(tick);
  }
  function ready() {
    if (!active || plan || !atlas.index || timeline === undefined) return;
    plan = planReplay(atlas.tours, timeline);
    scrub.max = plan.steps.length;
    scrub.disabled = play.disabled = !plan.steps.length;
    show(0);
    el('player').dataset.ready = 'true';
    if (!reduced.matches && !document.hidden) start();
  }
  async function syncURL() {
    const next = new URLSearchParams(location.search).get('replay') === '1';
    if (next === active) return;
    active = next;
    pause();
    plan = null;
    delete el('player').dataset.ready;
    for (const id of ['replay','people-control','people-count','happening']) el(id).hidden = active;
    el('player').hidden = el('back-live').hidden = !active;
    mode(active);
    if (!active) return;
    scrub.disabled = play.disabled = true;
    el('frame-label').textContent = 'Opening history…';
    request ??= readDesk('timeline').then(d => d?.project === project && Array.isArray(d.items) ? d : null).catch(() => null);
    timeline = await request;
    ready();
  }
  function navigate(replay) {
    const url = new URL(location.href);
    if (replay) url.searchParams.set('replay', '1');
    else url.searchParams.delete('replay');
    history.pushState(null, '', url);
    void syncURL();
    el(replay ? 'back-live' : 'replay').focus();
  }
  el('replay').onclick = event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    navigate(true);
  };
  el('back-live').onclick = () => navigate(false);
  play.onclick = () => playing ? pause() : start();
  scrub.oninput = () => { show(scrub.valueAsNumber); pause(); };
  window.addEventListener('popstate', syncURL);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  reduced.addEventListener('change', () => { if (reduced.matches) pause(); });
  return {ready, syncURL};
}
