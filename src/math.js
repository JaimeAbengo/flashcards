// Maths in cards, the same way Anki does it: MathJax 3 turns \( ... \) (inline) and \[ ... \] (display) into
// typeset equations, including chemistry with \ce{...}. MathJax ships inside the app, so it works offline.
// It's only loaded when a card actually contains maths.

const MATH_RE = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;
export const hasMath = s => /\\\(|\\\[/.test(String(s || ''));

let loading = null, ready = false, css = '';
export const mathReady = () => ready;

export function loadMath() {
  if (ready) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    window.MathJax = {
      tex: { inlineMath: [['\\(', '\\)']], displayMath: [['\\[', '\\]']] },
      svg: { fontCache: 'none' },               // each equation self-contained (needed inside card frames)
      options: { enableMenu: false, enableAssistiveMml: false, enableEnrichment: false },
      startup: {
        typeset: false,
        ready() {
          window.MathJax.startup.defaultReady();
          window.MathJax.startup.promise.then(() => {
            css = window.MathJax.svgStylesheet().textContent;
            const st = document.createElement('style'); st.id = 'mathjax-css'; st.textContent = css; document.head.appendChild(st);
            ready = true; resolve();
          }, reject);
        },
      },
    };
    const s = document.createElement('script');
    s.src = new URL('vendor/mathjax/tex-svg-full.js', location.href).href;
    s.async = true;
    s.onerror = () => { loading = null; reject(new Error("Couldn't load the maths engine")); };
    document.head.appendChild(s);
  });
  return loading;
}
export const mathCss = () => css;

const decoder = document.createElement('textarea');
const decode = s => { decoder.innerHTML = s; return decoder.value; };
function render(tex, display) {
  try { return window.MathJax.tex2svg(tex, { display }); } catch (e) { console.warn('maths error', e); return null; }
}

// HTML string -> HTML string with equations typeset (tags inside an equation, e.g. <br>, are dropped like Anki does)
export function mathify(html) {
  html = String(html ?? '');
  if (!ready || !hasMath(html)) return html;
  return html.replace(MATH_RE, (m, inl, disp) => {
    const raw = inl ?? disp;
    const tex = decode(raw.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''));
    const node = render(tex, disp != null);
    return node ? node.outerHTML : m;
  });
}

// typeset maths found in the text of an element that's already on screen
const SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|CODE|PRE|MJX-CONTAINER)$/;
export function typesetIn(root) {
  if (!ready || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!hasMath(n.data)) return NodeFilter.FILTER_REJECT;
      for (let p = n.parentNode; p && p !== root; p = p.parentNode) if (p.nodeType === 1 && (SKIP.test(p.nodeName.toUpperCase()) || p.isContentEditable)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const frag = document.createDocumentFragment(); let last = 0, m, found = false;
    MATH_RE.lastIndex = 0;
    while ((m = MATH_RE.exec(n.data))) {
      const node = render(m[1] ?? m[2], m[2] != null); if (!node) continue;
      found = true;
      frag.append(n.data.slice(last, m.index), node); last = m.index + m[0].length;
    }
    if (!found) continue;
    frag.append(n.data.slice(last));
    n.replaceWith(frag);
  }
}

// keep an area typeset as content appears in it (used by the games)
export function autoTypeset(root) {
  const run = () => typesetIn(root);
  const obs = new MutationObserver(muts => { if (muts.some(m => m.addedNodes.length || m.type === 'characterData')) run(); });
  obs.observe(root, { childList: true, subtree: true, characterData: true });
  run();
  return () => obs.disconnect();
}
