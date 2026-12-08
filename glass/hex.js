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
  const st = document.createElement('style');
  st.textContent = `.hexwrap{display:flex;gap:6px;align-items:center;min-width:0}
.hexwrap[hidden]{display:none}
.hexwrap>input[type=color]{flex:1 1 auto;min-width:44px}
.hexin{flex:none;width:86px;min-height:36px;height:36px;padding:0 10px;font:500 12.5px "JetBrains Mono",ui-monospace,Menlo,monospace;letter-spacing:.02em;text-transform:uppercase;color:var(--ink,#ece7e1);background:var(--field,rgba(255,255,255,.06));border:1px solid var(--line2,rgba(255,255,255,.22));border-radius:999px;outline-offset:2px}
.hexin.bad{border-color:#ff6b6b}
.ink:has(.hexwrap){grid-template-columns:22px minmax(0,1fr) auto}
@media (pointer:coarse){.hexin{min-height:44px;height:44px;font-size:16px;width:100px}}`;
  document.head.appendChild(st);
  function labelFor(el) {
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    const l = el.id && document.querySelector(`label[for="${el.id}"]`);
    return l ? l.textContent.trim() : 'Colour';
  }
  function attach(el) {
    if (el._hex) return;
    const t = document.createElement('input');
    t.type = 'text'; t.className = 'hexin'; t.spellcheck = false; t.autocomplete = 'off'; t.maxLength = 7;
    t.setAttribute('autocapitalize', 'off'); t.setAttribute('aria-label', labelFor(el) + ', hex code');
    el._hex = t;
    const wrap = document.createElement('span'); wrap.className = 'hexwrap';
    el.parentNode.insertBefore(wrap, el); wrap.append(el, t);
    const show = () => { if (document.activeElement !== t) { t.value = D.get.call(el).toUpperCase(); t.classList.remove('bad'); } };
    // the tools set .value directly when they sync their panels: follow that too
    Object.defineProperty(el, 'value', { configurable: true, get() { return D.get.call(this); }, set(v) { D.set.call(this, v); show(); } });
    el.addEventListener('input', show); el.addEventListener('change', show);
    // a tool that hides its picker hides the hex field with it
    const vis = () => { wrap.hidden = el.hidden; }; vis();
    new MutationObserver(vis).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    const apply = commit => {
      const v = norm(t.value); t.classList.toggle('bad', !v && t.value.trim() !== '');
      if (!v) return;
      if (v !== D.get.call(el)) { D.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }
      if (commit) el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    t.addEventListener('input', () => apply(false));
    t.addEventListener('change', () => { apply(true); t.classList.remove('bad'); });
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
