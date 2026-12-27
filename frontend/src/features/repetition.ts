type Card = {
  q: string;
  a: string;
  source?: { name: string };
  wrong?: boolean;
  days?: number;
  reviews?: number;
};
export function gradeCard<T extends Card>(
  card: T,
  wrong: boolean,
  now = Date.now(),
) {
  const days = wrong
    ? 0
    : Math.min(180, card.days ? Math.round(card.days * 2.4) : 1);
  return {
    ...card,
    wrong,
    days,
    due: now + (wrong ? 600000 : days * 86400000),
    reviews: (card.reviews || 0) + 1,
  };
}
export function anki(deck: Card[]) {
  const clean = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replace(/\r?\n/g, "<br>")
      .replaceAll("\t", " ");
  return [
    "#separator:tab",
    "#html:true",
    "#columns:Front\tBack\tTags",
    ...deck.map((x) =>
      [
        clean(x.q),
        clean(x.a) +
          (x.source ? "<br><small>" + clean(x.source.name) + "</small>" : ""),
        x.wrong ? "zhike::mistakes" : "zhike",
      ].join("\t"),
    ),
  ].join("\n");
}
