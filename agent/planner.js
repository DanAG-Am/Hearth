export function uuid() {
  return crypto.randomUUID();
}

function dateFromText(goal) {
  const normalized = goal.toLowerCase();
  const iso = normalized.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const monthNames = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const monthMatch = normalized.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b/);
  if (monthMatch) {
    const index = monthNames.findIndex(name => monthMatch[1].startsWith(name));
    let year = new Date().getFullYear();
    let result = `${year}-${String(index + 1).padStart(2, "0")}-${monthMatch[2].padStart(2, "0")}`;
    if (new Date(`${result}T00:00:00`) < new Date(new Date().setHours(0, 0, 0, 0))) {
      year += 1;
      result = `${year}-${String(index + 1).padStart(2, "0")}-${monthMatch[2].padStart(2, "0")}`;
    }
    return result;
  }
  return null;
}

export function planGoal(goal, manifest) {
  const text = goal.toLowerCase();
  if (text.includes("cake") || text.includes("bakery")) {
    const servings = Number(text.match(/(?:for\s+)?(\d{1,3})\s*(?:people|guests|servings)?/)?.[1]) || null;
    const flavor = text.match(/\b(chocolate|vanilla|strawberry|lemon|red velvet)\b/)?.[1] || "chef's choice";
    return {
      capability: "custom-cake-quote",
      payload: { date: dateFromText(text), servings, flavor },
      missing: !dateFromText(text) ? ["date"] : !servings ? ["servings"] : []
    };
  }
  if (text.includes("pickup")) {
    return {
      capability: "pickup-slot",
      payload: { date: dateFromText(text), time: text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)?.[0] || null },
      missing: !dateFromText(text) ? ["date"] : !text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/) ? ["time"] : []
    };
  }
  if (text.includes("repair") || text.includes("bike") || text.includes("laptop")) {
    return {
      capability: "repair-intake",
      payload: { device: text.includes("laptop") ? "laptop" : text.includes("bike") ? "bike" : null, issue: text, date: dateFromText(text) },
      missing: !(text.includes("laptop") || text.includes("bike")) ? ["device"] : !dateFromText(text) ? ["date"] : []
    };
  }
  if (text.includes("room") || text.includes("meeting") || text.includes("library")) {
    return {
      capability: "room-booking",
      payload: { date: dateFromText(text), time: text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)?.[0] || null, group_size: Number(text.match(/\b(\d{1,3})\s*(?:people|guests)?\b/)?.[1]) || null },
      missing: !dateFromText(text) ? ["date"] : !text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/) ? ["time"] : !text.match(/\b\d{1,3}\s*(?:people|guests)/) ? ["group_size"] : []
    };
  }
  const fallback = manifest?.capabilities?.[0];
  return fallback ? { capability: fallback.id, payload: {}, missing: Object.keys(fallback.inputs) } :
    { capability: null, payload: {}, missing: ["goal"] };
}
