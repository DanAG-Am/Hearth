import { planGoal, uuid } from "./planner.js";
import { exportReceipts, loadReceipts, saveReceipt } from "./store.js";
import { HearthSite } from "../lib/hearth-site.js";
import { verifyReceipt } from "../lib/hearth-verify.js";

const goalForm = document.querySelector("#goalForm");
const goalInput = document.querySelector("#goal");
const siteInput = document.querySelector("#siteUrl");
const demoPreset = document.querySelector("#demoPreset");
const status = document.querySelector("#status");
const approve = document.querySelector("#approveButton");
const decline = document.querySelector("#declineButton");
const receiptPreview = document.querySelector("#receiptPreview");
let hearthSite = null;
let pendingQuote = null;
let pendingConfirm = null;

demoPreset.addEventListener("change", () => {
  siteInput.value = demoPreset.value;
  setStatus("Demo selected. Enter a goal to begin.");
  setStep(1);
  pendingQuote = null;
  pendingConfirm = null;
  approve.disabled = true;
  decline.disabled = true;
});

function setStatus(message, error = false) {
  status.textContent = message;
  status.className = `status${error ? " error" : ""}`;
}

function setStep(number) {
  for (let i = 1; i <= 4; i++) document.querySelector(`#step${i}`).classList.toggle("active", i <= number);
}

function updateConsent(manifest, plan, quote) {
  document.querySelector("#detailSite").textContent = manifest.site.name;
  document.querySelector("#detailAction").textContent = plan.capability;
  document.querySelector("#detailData").textContent = JSON.stringify(plan.payload);
  document.querySelector("#detailExpiry").textContent = quote.payload.expires_at
    ? new Date(quote.payload.expires_at).toLocaleString()
    : "—";
}

async function discover() {
  const rawUrl = siteInput.value.trim();
  const base = new URL(rawUrl, location.href);
  const manifestUrl = new URL(".well-known/agent.json", base);
  const manifest = await (await fetch(manifestUrl)).json();
  const policyUrl = new URL(manifest.policy.policy_file, base);
  const policy = await (await fetch(policyUrl)).json();
  hearthSite = new HearthSite({
    manifest,
    policy,
    siteUrl: manifest.site.url || base.href
  });
  return { manifest, policy };
}

goalForm.addEventListener("submit", async event => {
  event.preventDefault();
  setStep(1);
  approve.disabled = true;
  decline.disabled = true;
  pendingQuote = null;
  try {
    const { manifest } = await discover();
    const plan = planGoal(goalInput.value, manifest);
    if (plan.missing.length) {
      setStatus(`Please include: ${plan.missing.join(", ")}.`, true);
      setStep(2);
      return;
    }
    const request = {
      hearth: "0.1",
      type: "request",
      id: uuid(),
      in_reply_to: null,
      capability: plan.capability,
      payload: plan.payload
    };
    setStatus("Reading owner policy and preparing a quote...");
    pendingQuote = hearthSite.processRequest(request);
    if (pendingQuote.type === "error") {
      setStatus(pendingQuote.payload.reason, true);
      setStep(2);
      return;
    }
    pendingConfirm = {
      hearth: "0.1",
      type: "confirm",
      id: uuid(),
      in_reply_to: pendingQuote.id,
      capability: pendingQuote.capability,
      payload: plan.payload
    };
    updateConsent(manifest, plan, pendingQuote);
    setStatus("A quote is ready. A confirmation requires your approval.");
    setStep(3);
    approve.disabled = false;
    decline.disabled = false;
  } catch (error) {
    setStatus(`Could not connect: ${error.message}`, true);
  }
});

approve.addEventListener("click", async () => {
  if (!pendingConfirm) return;
  approve.disabled = true;
  decline.disabled = true;
  setStatus("Signing the agreed receipt...");
  try {
    const receipt = await hearthSite.processConfirm(pendingConfirm);
    if (receipt.type === "error") {
      setStatus(receipt.payload.reason, true);
      return;
    }
    saveReceipt(receipt);
    const valid = await verifyReceipt(receipt);
    receiptPreview.innerHTML = `<span class="${valid ? "receipt-valid" : "receipt-invalid"}">${valid ? "Signature valid" : "Signature invalid"}</span>\n${JSON.stringify(receipt, null, 2)}`;
    setStatus(valid ? "Receipt signed and stored locally." : "Receipt verification failed.", !valid);
    setStep(4);
  } catch (error) {
    setStatus(`Could not confirm: ${error.message}`, true);
  }
});

decline.addEventListener("click", () => {
  pendingQuote = null;
  pendingConfirm = null;
  approve.disabled = true;
  decline.disabled = true;
  setStatus("Quote declined. Nothing was confirmed or changed.");
  setStep(2);
});

document.querySelector("#exportButton").addEventListener("click", () => exportReceipts(loadReceipts()));

const params = new URLSearchParams(location.search);
if (params.get("site")) {
  siteInput.value = params.get("site");
  const matchingDemo = Array.from(demoPreset.options).find(option => option.value === params.get("site"));
  if (matchingDemo) demoPreset.value = matchingDemo.value;
}
