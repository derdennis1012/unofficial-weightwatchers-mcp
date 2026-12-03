// Syntax colouring for code samples, shared by the start page, the reference pages and the renders.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// One pass with a combined pattern, so tokens never nest.
const JS_KEYWORDS = 'import|from|const|let|await|new|async|function|for|of|return|if|else';
export function highlightJs(code) {
  const re = new RegExp(`(\\/\\/[^\\n]*)|('(?:[^'\\\\\\n]|\\\\.)*'|\`[^\`]*\`|"(?:[^"\\\\\\n]|\\\\.)*")|\\b(${JS_KEYWORDS})\\b|\\b(\\d+(?:\\.\\d+)?)\\b|([A-Za-z_$][\\w$]*)(?=\\()`, 'g');
  let out = '';
  let last = 0;
  for (const m of code.matchAll(re)) {
    out += esc(code.slice(last, m.index));
    const [t, comment, str, kw, num, fn] = m;
    if (comment) out += `<span class="tok-c">${esc(t)}</span>`;
    else if (str) out += `<span class="tok-s">${esc(t)}</span>`;
    else if (kw) out += `<span class="tok-k">${esc(t)}</span>`;
    else if (num) out += `<span class="tok-n">${esc(t)}</span>`;
    else if (fn) out += `<span class="tok-f">${esc(t)}</span>`;
    last = m.index + t.length;
  }
  return out + esc(code.slice(last));
}

export function highlightJson(code) {
  return esc(code)
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="tok-k">$1</span>$2')
    .replace(/(:\s*)(&quot;[^&]*?&quot;)/g, '$1<span class="tok-s">$2</span>')
    .replace(/(:\s*|\[\s*|,\s*)(-?\d+(?:\.\d+)?)/g, '$1<span class="tok-n">$2</span>');
}

/** Shell line: prompt, command, flags, quoted strings. */
export function highlightSh(line) {
  return esc(line)
    .replace(/^(\$ )(\S+)/, '<span class="tok-p">$1</span><span class="tok-f">$2</span>')
    .replace(/(\s)(--?[\w-]+)/g, '$1<span class="tok-k">$2</span>')
    .replace(/(&quot;[^&]*?&quot;)/g, '<span class="tok-s">$1</span>');
}

/** Output of `ww`: dim IDs, light up the points. */
export function highlightOut(text) {
  return esc(text)
    .split('\n')
    .map((l) =>
      l
        .replace(/(\[[A-Z]+\/[\w-]+\])/g, '<span class="tok-p">$1</span>')
        .replace(/\b(\d+) P\b/g, '<span class="tok-n">$1 P</span>')
        .replace(/^(\s{2}(?:morning|midday|evening|anytime))$/, '<span class="tok-k">$1</span>')
        .replace(/(Points today\s+)(\d+ of \d+)/, '$1<span class="tok-n">$2</span>')
        .replace(/(remaining: )(\d+)/g, '$1<span class="tok-s">$2</span>')
        .replace(/(→ )(.+)$/, '$1<span class="tok-k">$2</span>')
    )
    .join('\n');
}
