export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const SAFE_LANG_PATTERN = /^[a-zA-Z0-9_+-]{1,32}$/;
const SAFE_LINK_URL_PATTERN = /^(?:https?:\/\/|mailto:)/i;
const SAFE_IMAGE_URL_PATTERN = /^https?:\/\//i;
const PARSE_ERROR_PATTERN = /(?:parse entities|can't parse|unsupported start tag|unexpected end tag|entity)/i;

export function isTelegramParseError(err) {
  return err?.code === 400
    && !err.permanentRecipient
    && PARSE_ERROR_PATTERN.test(String(err?.message ?? ''));
}

function formatInline(text) {
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(?<!\w)__([^_\n]+)__(?!\w)/g, '<b>$1</b>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<i>$1</i>')
    .replace(/(?<!\w)_([^_\n]+)_(?!\w)/g, '<i>$1</i>');
}

function formatBlockLines(text) {
  const lines = text.split('\n');
  const out = [];
  let quoteLines = [];

  const flushQuote = () => {
    if (!quoteLines.length) return;
    out.push('<blockquote>' + quoteLines.join('\n') + '</blockquote>');
    quoteLines = [];
  };

  for (const rawLine of lines) {
    const quoteMatch = /^&gt;[ \t]?(.*)$/.exec(rawLine);
    if (quoteMatch) {
      quoteLines.push(quoteMatch[1]);
      continue;
    }
    flushQuote();

    const headingMatch = /^#{1,6}[ \t]+(.+)$/.exec(rawLine);
    if (headingMatch) {
      out.push('<b>' + headingMatch[1] + '</b>');
      continue;
    }

    if (/^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/.test(rawLine)) {
      out.push('———');
      continue;
    }

    const taskMatch = /^([ \t]*)[-*+][ \t]+\[([ xX])\][ \t]+(.+)$/.exec(rawLine);
    if (taskMatch) {
      const box = taskMatch[2].toLowerCase() === 'x' ? '☑ ' : '☐ ';
      out.push(taskMatch[1] + box + taskMatch[3]);
      continue;
    }

    const bulletMatch = /^([ \t]*)[-*+][ \t]+(.+)$/.exec(rawLine);
    if (bulletMatch) {
      out.push(bulletMatch[1] + '• ' + bulletMatch[2]);
      continue;
    }

    out.push(rawLine);
  }

  flushQuote();
  return out.join('\n');
}

/**
 * Converts GFM-style Markdown into the safe Telegram Bot API HTML subset.
 */
export function markdownToTelegramHtml(source) {
  if (!source) return '';

  const blocks = [];
  const inlines = [];
  const links = [];

  let text = String(source).replace(/\r\n?/g, '\n');

  // 1. Extract fenced code blocks before escaping or inline formatting
  text = text.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (_, rawLang, code) => {
    const lang = rawLang.trim();
    const escapedCode = escapeHtml(code.replace(/\n$/, ''));
    const html = SAFE_LANG_PATTERN.test(lang)
      ? `<pre><code class="language-${lang}">${escapedCode}</code></pre>`
      : `<pre>${escapedCode}</pre>`;
    const token = `\u0000BLOCK${blocks.length}\u0000`;
    blocks.push(html);
    return token;
  });

  // 2. Extract inline code spans
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const token = `\u0000INLINE${inlines.length}\u0000`;
    inlines.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  // 3. Escape remaining raw HTML characters
  text = escapeHtml(text);

  // 4. Process block-level syntax (blockquotes, headings, rules, lists)
  text = formatBlockLines(text);

  // 5. Extract Markdown images and links before emphasis so URLs aren't altered
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
    const token = `\u0000LINK${links.length}\u0000`;
    const safeAlt = formatInline(alt || 'Изображение');
    if (SAFE_IMAGE_URL_PATTERN.test(url)) {
      const safeHref = url.replace(/"/g, '&quot;');
      links.push(`<a href="${safeHref}">${safeAlt}</a>`);
    } else {
      links.push(safeAlt);
    }
    return token;
  });

  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const token = `\u0000LINK${links.length}\u0000`;
    const safeLabel = formatInline(label);
    if (SAFE_LINK_URL_PATTERN.test(url)) {
      const safeHref = url.replace(/"/g, '&quot;');
      links.push(`<a href="${safeHref}">${safeLabel}</a>`);
    } else {
      links.push(safeLabel);
    }
    return token;
  });

  // 6. Apply inline emphasis formatting
  text = formatInline(text);

  // 7. Restore placeholders
  text = text.replace(/\u0000LINK(\d+)\u0000/g, (_, i) => links[Number(i)]);
  text = text.replace(/\u0000INLINE(\d+)\u0000/g, (_, i) => inlines[Number(i)]);
  text = text.replace(/\u0000BLOCK(\d+)\u0000/g, (_, i) => blocks[Number(i)]);

  return text;
}
