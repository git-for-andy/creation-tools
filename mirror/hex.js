/* Hex codes for every colour picker (shared by all the tools; the same file sits in each tool's folder).
   Each input[type=color] gets a small text field beside it. Typing a hex code (#ff5a1f, ff5a1f or #f52) sets the
   picker and fires its usual input event, so the tool updates live; Enter or leaving the field fires change, which
   saves it in the tool's undo history. When the tool or the picker changes the colour, the field follows. */
(() => {
  const D = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const norm = v => {
    v = String(v).trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(v)) v = v.replace(/./g, c => c + c);
    return /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toLowerCase() : null;
  };
  // styles live in the shared ui.css (daisyUI input; .hexwrap and .hexin lay it out)
  function labelFor(el) {
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    const l = el.id && document.querySelector(`label[for="${el.id}"]`);
    return l ? l.textContent.trim() : 'Colour';
  }
  function attach(el) {
    if (el._hex) return;
    const t = document.createElement('input');
    t.type = 'text'; t.className = 'hexin input input-sm'; t.spellcheck = false; t.autocomplete = 'off'; t.maxLength = 7;
    t.setAttribute('autocapitalize', 'off'); t.setAttribute('aria-label', labelFor(el) + ', hex code');
    el._hex = t;
    const wrap = document.createElement('span'); wrap.className = 'hexwrap';
    el.parentNode.insertBefore(wrap, el); wrap.append(el, t);
    const show = () => { if (document.activeElement !== t) { t.value = D.get.call(el).toUpperCase(); t.classList.remove('input-error'); } };
    // the tools set .value directly when they sync their panels: follow that too
    Object.defineProperty(el, 'value', { configurable: true, get() { return D.get.call(this); }, set(v) { D.set.call(this, v); show(); } });
    el.addEventListener('input', show); el.addEventListener('change', show);
    // a tool that hides its picker hides the hex field with it
    const vis = () => { wrap.hidden = el.hidden; }; vis();
    new MutationObserver(vis).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    const apply = commit => {
      const v = norm(t.value); t.classList.toggle('input-error', !v && t.value.trim() !== '');
      if (!v) return;
      if (v !== D.get.call(el)) { D.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }
      if (commit) el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    t.addEventListener('input', () => apply(false));
    t.addEventListener('change', () => { apply(true); t.classList.remove('input-error'); });
    t.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') t.blur(); if (e.key === 'Escape') { t.value = ''; t.blur(); } });
    t.addEventListener('focus', () => t.select());
    t.addEventListener('blur', show);
    show();
  }
  const scan = root => root.querySelectorAll && root.querySelectorAll('input[type=color]').forEach(attach);
  scan(document);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('input[type=color]')) attach(n); else scan(n); } })
    .observe(document.documentElement, { childList: true, subtree: true });
})();
