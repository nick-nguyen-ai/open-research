export function applyFilter(cards, { type = "all", category = "all", tag = null } = {}) {
  return cards.filter((c) =>
    (type === "all" || c.type === type) &&
    (category === "all" || c.category === category) &&
    (!tag || c.tags.includes(tag))
  );
}
