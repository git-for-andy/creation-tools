// Setting tips: a short description bubble when you hover over (or tap) a setting's name.
// Descriptions come from window.TIPS, a map of CSS selector -> text, defined per tool in tips.js.
// Any title attribute in the page is turned into the same kind of tip. Shared engine: copy as-is to other tools.
(() => {
  const TIPS = window.TIPS || {};
  const box = document.createElement('div');
  box.className = 'tipbox'; box.id = 'tipbox'; box.setAttribute('role', 'tooltip');
  document.body.appendChild(box);

  let cur = null, timer = 0, queued = false;
  const DELAY = 450;

  function apply() {
    queued = false;
    for (const [sel, text] of Object.entries(TIPS)) {
      let els; try { els = document.querySelectorAll(sel); } catch { continue; }
      for (const el of els) tag(el, text);
    }
    for (const el of document.querySelectorAll('[title]')) {
      if (el === document.documentElement || el.tagName === 'TITLE') continue;
      if (!el.dataset.tip) tag(el, el.getAttribute('title'));
      el.removeAttribute('title');
    }
  }
  function tag(el, text) {
    if (el.dataset.tip === text) return;
    el.dataset.tip = text;
    const ctl = el.htmlFor ? document.getElementById(el.htmlFor) : null;
    (ctl || el).setAttribute('aria-description', text);
  }
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(apply); } })
    .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
  apply();

  function show(el) {
    clearTimeout(timer);
    cur = el; box.textContent = el.dataset.tip;
    box.classList.add('on');
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), m = 8;
    let top = r.top - b.height - 6;
    if (top < m) top = r.bottom + 6;
    const left = Math.min(Math.max(m, r.left + r.width / 2 - b.width / 2), innerWidth - b.width - m);
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }
  function hide() { clearTimeout(timer); cur = null; box.classList.remove('on'); }
  const target = e => e.target.closest ? e.target.closest('[data-tip]') : null;

  // Mouse and pen: hover with a short delay; moving straight to another setting shows it at once.
  // Found from the point under the pointer. Disabled buttons get no pointer events (ui.css passes them to the parent),
  // so they are looked for under the pointer inside whatever element was hit.
  let over = null;
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    let el = hit && hit.closest('[data-tip]');
    if (!el && hit) el = [...hit.querySelectorAll(':disabled[data-tip]')].find(d => { const r = d.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }) || null;
    if (el === over) return;
    over = el; clearTimeout(timer);
    if (!el) { if (cur) hide(); return; }
    if (box.classList.contains('on')) show(el); else timer = setTimeout(() => show(el), DELAY);
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { over = null; hide(); });
  document.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') hide(); }, true);

  // Touch: tapping a setting's name toggles its tip; tapping anything else hides it. Buttons never show tips on touch.
  document.addEventListener('pointerup', e => {
    if (e.pointerType !== 'touch') return;
    const el = target(e);
    if (el && !el.closest('button, input, select, textarea, a, .btn')) { if (cur === el) hide(); else show(el); }
    else hide();
  });

  // Keyboard: focusing a control shows its own tip, or its label's.
  document.addEventListener('focusin', e => {
    const t = e.target; if (!t.matches || !t.matches(':focus-visible')) return;
    const el = t.dataset && t.dataset.tip ? t : (t.id && document.querySelector(`label[for="${CSS.escape(t.id)}"][data-tip]`));
    if (el) show(el);
  });
  document.addEventListener('focusout', hide);
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', hide, true);
  addEventListener('resize', hide);
})();
