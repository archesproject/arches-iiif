// Summaries with bold, italic and links. IIIF reads a summary as HTML when
// it starts with "<" and ends with ">", so a formatted summary is saved
// wrapped in <p>…</p>, and the wrapper is taken off again for editing. The
// server keeps only b, i, a, br and p (summary_html.py).

const MARKUP = /<\s*\/?\s*[a-z!]/i;
const ONE_PARAGRAPH = /^<p>((?:(?!<\/?p[\s>]).)*)<\/p>$/is;
const LINK_PROTOCOLS = ["http:", "https:", "mailto:"];

export type FormatTag = "b" | "i";

// Text with the part to select in the field afterwards.
export interface TextEdit {
    text: string;
    start: number;
    end: number;
}

export function hasMarkup(text: string): boolean {
    return MARKUP.test(text);
}

// A saved summary as it is edited: without a <p> around the whole of it.
export function summaryForEditing(text: string): string {
    return ONE_PARAGRAPH.exec(text)?.[1] ?? text;
}

// An edited summary as it is saved: HTML that doesn't start and end with a
// tag is wrapped in <p>, so viewers read it as HTML.
export function summaryForSaving(text: string): string {
    const trimmed = text.trim();
    const isWrapped = trimmed.startsWith("<") && trimmed.endsWith(">");
    return hasMarkup(trimmed) && !isWrapped ? `<p>${trimmed}</p>` : trimmed;
}

// A summary's words, for places that show it as plain text. Parsing as
// HTML runs no scripts and loads nothing.
export function plainSummary(text: string): string {
    if (!hasMarkup(text)) {
        return text;
    }
    const parsed = new DOMParser().parseFromString(text, "text/html");
    // An element's textContent is never null.
    return String(parsed.body.textContent).replace(/\s+/g, " ").trim();
}

// Puts the selection inside the tag, or takes the tag away when the
// selection is already just inside one.
export function toggleTag(
    text: string,
    start: number,
    end: number,
    tag: FormatTag,
): TextEdit {
    const open = `<${tag}>`;
    const close = `</${tag}>`;
    const isInside =
        text.slice(start - open.length, start) === open &&
        text.slice(end, end + close.length) === close;
    if (isInside) {
        return {
            text:
                text.slice(0, start - open.length) +
                text.slice(start, end) +
                text.slice(end + close.length),
            start: start - open.length,
            end: end - open.length,
        };
    }
    return {
        text:
            text.slice(0, start) +
            open +
            text.slice(start, end) +
            close +
            text.slice(end),
        start: start + open.length,
        end: end + open.length,
    };
}

// Replaces the selection with a link, and puts the cursor after it. The
// link shows its address when it has no text.
export function insertLink(
    text: string,
    start: number,
    end: number,
    address: string,
    linkText: string,
): TextEdit {
    const href = address.trim().replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const link = `<a href="${href}">${linkText.trim() || address.trim()}</a>`;
    const after = start + link.length;
    return {
        text: text.slice(0, start) + link + text.slice(end),
        start: after,
        end: after,
    };
}

// A link must go to a web page or an email address, as the server checks.
export function isLinkAddress(text: string): boolean {
    try {
        return LINK_PROTOCOLS.includes(new URL(text).protocol);
    } catch {
        return false;
    }
}
