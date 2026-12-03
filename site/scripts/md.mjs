// Markdown from docs/*.md to HTML for the reference pages.
//   render(md, { linkMap })  -> { html, toc }   toc: [{ id, text }] of the h2 headings
//   section(md, heading)     -> the markdown under one heading, up to the next heading of the same level
// Code blocks get the same colouring and copy button as the start page; links between docs are mapped
// to the pages of this site, everything else in the repository goes to GitHub.
import { Marked } from 'marked';
import { esc, highlightJs, highlightJson, highlightSh } from './highlight.mjs';

export const slugify = (s) =>
  String(s)
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;|&#\d+;/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');

const stripTags = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function highlight(text, lang) {
  if (lang === 'json') return highlightJson(text);
  if (lang === 'js' || lang === 'ts' || lang === 'javascript') return highlightJs(text);
  if (lang === 'bash' || lang === 'sh') {
    // Comments after a command stay dim; commands get the prompt colouring.
    return text
      .split('\n')
      .map((l) => {
        const m = l.match(/^(.*?)(\s+#.*)$/);
        const [cmd, comment] = m ? [m[1], m[2]] : [l, ''];
        const body = cmd.trim() && !cmd.startsWith(' ') ? highlightSh(`$ ${cmd}`).replace(/^<span class="tok-p">\$ <\/span>/, '') : esc(cmd);
        return body + (comment ? `<span class="tok-c">${esc(comment)}</span>` : '');
      })
      .join('\n');
  }
  return esc(text);
}

const LABEL = { json: 'JSON', js: 'JavaScript', ts: 'TypeScript', bash: 'Terminal', sh: 'Terminal' };

export function codeBlock(text, lang = '', { label } = {}) {
  const copy = lang === 'bash' || lang === 'sh' || lang === 'json';
  const name = label ?? LABEL[lang] ?? 'Text';
  return `<div class="term doc-term">
  <div class="term-bar" aria-hidden="true"><i></i><i></i><i></i><span>${esc(name)}</span></div>
  <div class="relative">${copy ? `<button type="button" class="copy-btn" data-copy aria-label="Copy the ${esc(name === 'Terminal' ? 'commands' : name + ' example')}">Copy</button>` : ''}
    <pre tabindex="0" class="code overflow-x-auto px-5 py-4 text-[12.5px] sm:text-[13px]"${copy ? ' data-copy-src' : ''}><code>${highlight(text.replace(/\n$/, ''), lang)}</code></pre></div>
</div>`;
}

/** The markdown below `heading` (exact text, any level), without the heading itself. */
export function section(md, heading) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '').trim() === heading);
  if (start < 0) throw new Error(`section not found: ${heading}`);
  const level = lines[start].match(/^#+/)[0].length;
  let end = lines.length;
  let fence = false;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith('```')) fence = !fence;
    if (fence) continue;
    const m = lines[i].match(/^(#+) /);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join('\n').trim();
}

/** Drop sections by heading text (and everything under them). */
export function without(md, ...headings) {
  let out = md;
  for (const h of headings) {
    const body = section(out, h);
    const re = new RegExp(`^#{1,6} ${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n`, 'm');
    out = out.replace(re, '').replace(body, '');
  }
  return out.replace(/\n{3,}/g, '\n\n');
}

export function render(md, { linkMap = () => null, shift = 0 } = {}) {
  const toc = [];
  const used = new Set();
  const labels = new Set();
  let lastHeading = 'Table';
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const level = Math.min(6, depth + shift);
        let id = slugify(inner);
        while (used.has(id)) id += '-2';
        used.add(id);
        if (level === 2) toc.push({ id, text: stripTags(inner) });
        lastHeading = stripTags(inner);
        return `<h${level} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${inner}</h${level}>\n`;
      },
      code({ text, lang }) {
        return codeBlock(text, (lang ?? '').trim());
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const to = linkMap(href) ?? href;
        const ext = /^https?:/.test(to);
        return `<a class="link" href="${esc(to)}"${title ? ` title="${esc(title)}"` : ''}${ext && !to.includes('qadsoft.dev') ? ' rel="noopener"' : ''}>${text}</a>`;
      },
      blockquote({ tokens }) {
        return `<aside class="note">${this.parser.parse(tokens)}</aside>\n`;
      },
      table(token) {
        const cell = (c) => this.parser.parseInline(c.tokens);
        const head = `<tr>${token.header.map((c) => `<th scope="col">${cell(c)}</th>`).join('')}</tr>`;
        const body = token.rows.map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`).join('\n');
        let label = `${lastHeading}: table`;
        for (let n = 2; labels.has(label); n++) label = `${lastHeading}: table ${n}`;
        labels.add(label);
        return `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(label)}"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>\n`;
      },
    },
  });
  return { html: marked.parse(md), toc };
}
