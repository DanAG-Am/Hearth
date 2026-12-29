const KEY = "hearth.receipts";

export function loadReceipts() {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); }
  catch { return []; }
}

export function saveReceipt(receipt) {
  const receipts = loadReceipts();
  receipts.unshift(receipt);
  localStorage.setItem(KEY, JSON.stringify(receipts));
  return receipts;
}

export function exportReceipts(receipts) {
  const blob = new Blob([JSON.stringify(receipts, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "hearth-receipts.json";
  link.click();
  URL.revokeObjectURL(url);
}
