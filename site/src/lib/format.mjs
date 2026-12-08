const TYPE_LABELS = {
  paper: "Paper",
  "technical-report": "Technical report",
  tutorial: "Tutorial",
  note: "Note"
};

// "Name (team)", or just "Name" for an author without a team.
export function authorLabel(a) {
  return a.team ? `${a.name} (${a.team})` : a.name;
}

export function typeLabel(type) {
  return TYPE_LABELS[type] ?? type;
}

// en-GB, not en-AU: on this Node/ICU (CLDR) build, en-AU's "short" month style
// renders the full month name ("30 June") instead of the abbreviation the spec
// requires ("30 Jun"). en-GB produces the same day/month order and abbreviates
// correctly, so it's used for both styles to keep formatting consistent.
export function fmtDate(d, style = "long") {
  const date = d instanceof Date ? d : new Date(`${d}T00:00:00Z`);
  if (style === "short") {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
  }
  if (style === "full") {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
  }
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

export function readTime(body) {
  const words = body.trim().split(/\s+/).length;
  return `${Math.max(1, Math.round(words / 220))} min read`;
}

// The first sentence, at most 200 characters. A sentence may end after a closing quote or bracket
// ('says "Stop."'); a longer one is cut at its last whole word and ends with an ellipsis.
export function firstSentence(text) {
  const t = text.trim().replace(/\s+/g, " ");
  const m = t.match(/^.*?[.!?]["'”’)\]]*(?=\s|$)/);
  const s = m ? m[0] : t;
  if (s.length <= 200) return s;
  const cut = s.slice(0, 199);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

// Mirrors github-slugger's output for the heading set our templates allow.
export function slugifyHeading(text) {
  return text.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Lowercase-hyphenated person slug used for /people/<handle> routes and Arena handles.
export function slugifyName(name) {
  return name.toLowerCase().trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// The suggested citation for a contribution: authors, title, the platform as the venue, type/category, month.
export function citationLine(fm, venue) {
  const authors = fm.authors.map(authorLabel).join(", ");
  return `${authors}. ${fm.title}. ${venue}, ${typeLabel(fm.type).toLowerCase()}/${fm.category}, ${fmtDate(fm.updated, "long")}.`;
}
