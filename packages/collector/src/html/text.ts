/** Trims and collapses runs of whitespace, as a browser renders text. */
export const collapseWhitespace = (text: string): string => text.replace(/\s+/g, " ").trim();
