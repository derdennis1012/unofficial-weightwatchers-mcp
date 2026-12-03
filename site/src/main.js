// Progressive enhancement only. Every element in the HTML is already in its finished, visible
// state; this script adds motion on top. Without JS, with reduced motion, or if anything here
// fails, the page is complete.
//   ?demo=final   skip the hero animation (screenshots)

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finalOnly = new URLSearchParams(location.search).get('demo') === 'final';
const EASE = 'cubic-bezier(.2,.75,.15,1)';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ------------------------------------------------------------------ nav hairline */
const nav = $('[data-nav]');
const onScroll = () => nav?.classList.toggle('!border-line', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ------------------------------------------------------------------ menu (small screens)
   A <details> element: works without JS. Here it only closes on a link, Escape or a click outside. */
const menu = $('[data-menu]');
if (menu) {
  menu.addEventListener('click', (e) => e.target instanceof Element && e.target.closest('a') && menu.removeAttribute('open'));
  addEventListener('keydown', (e) => e.key === 'Escape' && menu.open && (menu.removeAttribute('open'), $('summary', menu).focus()));
  document.addEventListener('click', (e) => menu.open && !menu.contains(e.target) && menu.removeAttribute('open'));
}

/* ------------------------------------------------------------------ "on this page": mark the section being read */
const tocLinks = $$('.toc a[href^="#"]');
if (tocLinks.length && 'IntersectionObserver' in window) {
  const byId = new Map(tocLinks.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
  const targets = [...byId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  const visible = new Set();
  const mark = () => {
    const first = targets.find((t) => visible.has(t));
    if (!first) return;
    tocLinks.forEach((a) => a.classList.remove('is-current'));
    byId.get(first.id)?.classList.add('is-current');
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
    mark();
  }, { rootMargin: '-80px 0px -55% 0px' });
  targets.forEach((t) => io.observe(t));
}

/* ------------------------------------------------------------------ copy buttons */
for (const btn of $$('[data-copy]')) {
  btn.addEventListener('click', async () => {
    const src = btn.parentElement.querySelector('[data-copy-src]');
    const text = src.innerText.trim().split('\n').map((l) => l.replace(/^\$ /, '')).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(src);
      btn.textContent = 'Press ⌘C';
    }
    setTimeout(() => (btn.textContent = 'Copy'), 1600);
  });
}

/* ------------------------------------------------------------------ motion on enter
   Animations run *from* a hidden state *to* the normal one with fill: backwards. Outside a
   running animation nothing is hidden, so a missed observer callback cannot blank a section. */
function onEnter(els, fn, { margin = '0px 0px -8% 0px', threshold = 0 } = {}) {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        fn(e.target);
      }
    },
    { rootMargin: margin, threshold }
  );
  els.forEach((el) => io.observe(el));
}

function countUp(el, to, { from = 0, duration = 900, delay = 0 } = {}) {
  const start = performance.now() + delay;
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    const e = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(from + (to - from) * e));
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = String(from);
  requestAnimationFrame(step);
}

if (!reduce) {
  onEnter($$('[data-reveal]'), (el) => {
    if (el.matches('[data-demo]') && finalOnly) return;
    // Already on screen when the page opened, or jumped to: it is being read, do not fade it.
    if (el.getBoundingClientRect().top < innerHeight * 0.55 && scrollY > 0) return;
    const delay = parseFloat(getComputedStyle(el).getPropertyValue('--d')) || 0;
    el.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay, easing: EASE, fill: 'backwards' });
  });

  // Recipe matcher: rows arrive one by one, the wire draws, then the total counts up.
  onEnter($$('[data-matcher]'), (el) => {
    $$('[data-row]', el).forEach((row, i) => {
      const d = 250 + i * 170;
      row.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: d, easing: EASE, fill: 'backwards' });
      $('.wire', row)?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 500, delay: d + 150, easing: EASE, fill: 'backwards' });
    });
    const total = $('[data-count]', el);
    if (total) countUp(total, Number(total.dataset.count), { delay: 250 + 7 * 170, duration: 800 });
  }, { margin: '0px 0px -20% 0px' });

  // Tool coverage: the bar grows, the counts run, the index rows follow.
  onEnter($$('[data-bar]'), (el) => {
    $$('.bar-seg', el).forEach((s, i) => s.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: 150 + i * 220, easing: EASE, fill: 'backwards' }));
    $$('#tools [data-count]').forEach((n) => countUp(n, Number(n.dataset.count), { duration: 1000, delay: 150 }));
  });
  onEnter($$('[data-reveal-row]'), (el) => {
    $$('.tool', el).forEach((t, i) => t.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: 60 + i * 45, easing: EASE, fill: 'backwards' }));
  }, { margin: '0px 0px -6% 0px' });
}

/* ------------------------------------------------------------------ ways: auto-advancing tabs */
const ways = $('[data-ways]');
if (ways) {
  const radios = $$('input[name="way"]', ways);
  const DUR = 7000;
  let timer = null;
  const show = (r) => {
    const panel = $(`[data-panel="${r.value}"]`, ways);
    if (!reduce && panel) {
      panel.classList.remove('panel-enter');
      void panel.offsetWidth;
      panel.classList.add('panel-enter');
    }
  };
  radios.forEach((r) => r.addEventListener('change', () => show(r)));
  const stopAuto = () => {
    clearInterval(timer);
    timer = null;
    ways.classList.remove('is-auto');
  };
  if (!reduce) {
    ways.style.setProperty('--dur', `${DUR}ms`);
    onEnter([ways], () => {
      ways.classList.add('is-auto');
      timer = setInterval(() => {
        const i = radios.findIndex((r) => r.checked);
        const next = radios[(i + 1) % radios.length];
        next.checked = true;
        show(next);
      }, DUR);
    }, { margin: '0px 0px -30% 0px' });
    // Any deliberate interaction ends the tour.
    ['pointerdown', 'keydown', 'focusin'].forEach((ev) => ways.addEventListener(ev, stopAuto, { once: true }));
  }
}

/* ------------------------------------------------------------------ hero demo */
class Clock {
  paused = false;
  wait(ms) {
    return new Promise((resolve) => {
      let left = ms;
      let last = performance.now();
      const tick = (now) => {
        if (!this.paused) left -= now - last;
        last = now;
        if (left <= 0) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
}

const demo = $('[data-demo]');
if (demo && !reduce && !finalOnly) {
  const clock = new Clock();
  const user = $('[data-user]', demo);
  const intro = $('[data-step="intro"]', demo);
  const chips = Object.fromEntries($$('[data-chip]', demo).map((c) => [c.dataset.chip, c]));
  const reply = $('[data-reply]', demo);
  const typing = $('[data-typing]', demo);
  const recipe = $('[data-recipe]', demo);
  const recipePts = $('[data-recipe-pts]', demo);
  const meal = $('[data-meal]', demo);
  const arcNew = $('[data-arc-new]', demo);
  const left = $('[data-left]', demo);
  const used = $('[data-used]', demo);
  const searchN = $('[data-n]', chips.search);
  const MSG = 'Log my lunch: this recipe, I had one of the four servings.';
  const NEW = '76.24 400';

  // Split the reply into words once, keeping the <strong>.
  const words = [];
  const splitWords = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const part of child.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) frag.append(part);
          else {
            const s = document.createElement('span');
            s.className = 'w';
            s.textContent = part;
            words.push(s);
            frag.append(s);
          }
        }
        child.replaceWith(frag);
      } else splitWords(child);
    }
  };
  splitWords(reply);

  const reset = () => {
    demo.classList.add('is-resetting');
    for (const el of [user, intro, ...Object.values(chips)]) el.classList.add('is-pending');
    reply.classList.add('is-pending');
    words.forEach((w) => (w.style.opacity = '0'));
    recipe.classList.add('is-pending');
    recipePts.textContent = '0';
    meal.classList.add('is-empty');
    arcNew.style.strokeDasharray = '0 400';
    left.textContent = '16';
    used.textContent = '14';
    searchN.textContent = '1';
    typing.textContent = '';
    typing.classList.remove('text-ink');
    void demo.offsetWidth; // apply the reset without transitions
    demo.classList.remove('is-resetting');
  };

  const run = async (name, ms) => {
    const c = chips[name];
    c.classList.remove('is-pending');
    c.classList.add('is-running');
    await clock.wait(ms);
    c.classList.remove('is-running');
  };

  const play = async () => {
    reset();
    await clock.wait(350);
    typing.classList.add('caret', 'text-ink');
    for (let i = 1; i <= MSG.length; i++) {
      typing.textContent = MSG.slice(0, i);
      await clock.wait(MSG[i - 1] === ' ' ? 55 : 26);
    }
    await clock.wait(380);
    typing.classList.remove('caret', 'text-ink');
    typing.textContent = 'Reply…';
    user.classList.remove('is-pending');
    await clock.wait(800);
    intro.classList.remove('is-pending');
    await clock.wait(700);

    chips.search.classList.remove('is-pending');
    chips.search.classList.add('is-running');
    for (let n = 1; n <= 7; n++) {
      searchN.textContent = String(n);
      await clock.wait(190);
    }
    chips.search.classList.remove('is-running');
    await clock.wait(200);

    await run('create', 900);
    recipe.classList.remove('is-pending');
    countUp(recipePts, 7, { duration: 700 });
    await clock.wait(900);

    await run('track', 800);
    meal.classList.remove('is-empty');
    meal.classList.add('is-flash');
    arcNew.style.strokeDasharray = NEW;
    countUp(left, 9, { from: 16, duration: 1000 });
    countUp(used, 21, { from: 14, duration: 1000 });
    setTimeout(() => meal.classList.remove('is-flash'), 1400);
    await clock.wait(700);

    await run('day', 600);
    await clock.wait(250);
    reply.classList.remove('is-pending');
    for (const w of words) {
      w.style.opacity = '1';
      await clock.wait(34);
    }
    await clock.wait(4200);
  };

  // The page opens on the finished moment (the HTML as written). After a pause in view, the demo
  // fades, rewinds and plays the conversation; it loops only while on screen.
  const HOLD = 4000;
  let playing = false;
  let visible = false;
  let held = false;
  const loop = async () => {
    if (playing) return;
    playing = true;
    if (!held) {
      await clock.wait(HOLD);
      held = true;
    }
    while (visible) {
      await demo.animate([{ opacity: 1 }, { opacity: 0.35 }], { duration: 250, easing: 'ease-in', fill: 'forwards' }).finished;
      reset();
      demo.getAnimations().forEach((a) => a.cancel());
      await play();
    }
    playing = false;
  };
  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) loop();
  }, { threshold: 0.25 }).observe(demo);

  const toggle = $('[data-demo-toggle]');
  toggle?.addEventListener('click', () => {
    clock.paused = !clock.paused;
    toggle.setAttribute('aria-pressed', String(clock.paused));
    $('[data-toggle-label]', toggle).textContent = clock.paused ? 'Play animation' : 'Pause animation';
    $('[data-icon-pause]', toggle).classList.toggle('hidden', clock.paused);
    $('[data-icon-play]', toggle).classList.toggle('hidden', !clock.paused);
  });
}
