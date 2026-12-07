/**
 * Strips Markdown syntax into compact plain text for short card previews and single-line subtitles.
 * Preserves underscores inside identifiers such as snake_case_var or CTF{flag_name}.
 */
export function stripMarkdown(source?: string | null): string {
  if (!source) {
    return "";
  }

  return source
    .replace(/\r\n?/g, "\n")
    // Remove fenced code block opening/closing lines while keeping their inner content
    .replace(/^[ \t]*(?:```|~~~)[^\n]*\n?/gm, "")
    // Unwrap inline code
    .replace(/`([^`]+)`/g, "$1")
    // Unwrap images and links
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Remove headings, blockquotes, horizontal rules, and list markers
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*>[ \t]?/gm, "")
    .replace(/^[ \t]*(?:[-*_]){3,}[ \t]*$/gm, "")
    .replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+(?:\[[ xX]\][ \t]+)?/gm, "")
    // Remove bold, strikethrough, and asterisk italic markers
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    // Remove underscore italics only when bounded by non-word characters
    .replace(/(^|[^\w])_([^_\n]+)_([^\w]|$)/g, "$1$2$3")
    // Collapse whitespace and newlines into single spaces
    .replace(/\s+/g, " ")
    .trim();
}
