import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { HearthSite } from "../lib/hearth-site.js";
import { verifyReceipt } from "../lib/hearth-verify.js";
import { planGoal } from "../agent/planner.js";

const root = path.resolve(import.meta.dirname, "..");

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
}

test("all demo manifests are valid at the top level", () => {
  for (const demo of ["bakery", "repair-cafe", "library-room"]) {
    const manifest = readJson(`demos/${demo}/.well-known/agent.json`);
    assert.equal(manifest.hearth, "0.1");
    assert.ok(manifest.capabilities.length > 0);
    assert.ok(manifest.capabilities.every(capability =>
      Object.prototype.hasOwnProperty.call(capability, "requires_confirmation") &&
      capability.requires_confirmation === true
    ));
  }
});

test("manifests reject capabilities that do not require confirmation", () => {
  const manifest = readJson("demos/bakery/.well-known/agent.json");
  manifest.capabilities[0].requires_confirmation = false;
  const policy = readJson("demos/bakery/.well-known/hearth-policy.json");
  const site = new HearthSite({ manifest, policy, siteUrl: "https://example.test" });
  const response = site.processRequest({
    hearth: "0.1", type: "request", id: crypto.randomUUID(), in_reply_to: null,
    capability: "custom-cake-quote",
    payload: { date: "2027-12-15", servings: 12, flavor: "chocolate" }
  });
  assert.equal(response.type, "error");
  assert.match(response.payload.reason, /requires_confirmation/);
});

test("bakery goal without a flavor gets a usable default", () => {
  const manifest = readJson("demos/bakery/.well-known/agent.json");
  const plan = planGoal("cake for 12 on January 15", manifest);
  assert.equal(plan.capability, "custom-cake-quote");
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.payload.servings, 12);
  assert.equal(plan.payload.flavor, "chef's choice");
});

test("demo manifests validate against the manifest schema", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(readJson("spec/manifest.schema.json"));
  for (const demo of ["bakery", "repair-cafe", "library-room"]) {
    const manifest = readJson(`demos/${demo}/.well-known/agent.json`);
    assert.equal(validate(manifest), true, JSON.stringify(validate.errors));
  }
});

test("policy refuses blocked fields", () => {
  const manifest = readJson("demos/bakery/.well-known/agent.json");
  const policy = readJson("demos/bakery/.well-known/hearth-policy.json");
  const site = new HearthSite({ manifest, policy, siteUrl: "https://example.test" });
  const request = {
    hearth: "0.1", type: "request", id: crypto.randomUUID(), in_reply_to: null,
    capability: "pickup-slot", payload: { date: "2027-01-15", time: "10:30", email: "visitor@example.test" }
  };
  const response = site.processRequest(request);
  assert.equal(response.type, "error");
  assert.match(response.payload.reason, /Blocked field: email/);
});

test("policy refuses dates before the lead-time window", () => {
  const manifest = readJson("demos/bakery/.well-known/agent.json");
  const policy = readJson("demos/bakery/.well-known/hearth-policy.json");
  const site = new HearthSite({ manifest, policy, siteUrl: "https://example.test" });
  const request = {
    hearth: "0.1", type: "request", id: crypto.randomUUID(), in_reply_to: null,
    capability: "pickup-slot", payload: { date: "2020-01-01", time: "10:30" }
  };
  const response = site.processRequest(request);
  assert.equal(response.type, "error");
  assert.match(response.payload.reason, /lead time/);
});

test("policy enforces request rate limit", () => {
  const manifest = readJson("demos/bakery/.well-known/agent.json");
  const policy = readJson("demos/bakery/.well-known/hearth-policy.json");
  policy.rate_limit.requests_per_minute = 1;
  const site = new HearthSite({ manifest, policy, siteUrl: "https://example.test" });
  const request = {
    hearth: "0.1", type: "request", id: crypto.randomUUID(), in_reply_to: null,
    capability: "pickup-slot", payload: { date: "2027-12-15", time: "10:30" }
  };
  assert.equal(site.processRequest(request).type, "quote");
  assert.match(site.processRequest({ ...request, id: crypto.randomUUID() }).payload.reason, /Rate limit/);
});

test("quote and receipt flow signs a portable receipt", async () => {
  const manifest = readJson("demos/bakery/.well-known/agent.json");
  const policy = readJson("demos/bakery/.well-known/hearth-policy.json");
  const site = new HearthSite({ manifest, policy, siteUrl: "https://example.test" });
  const request = {
    hearth: "0.1", type: "request", id: crypto.randomUUID(), in_reply_to: null,
    capability: "pickup-slot", payload: { date: "2027-12-15", time: "10:30" }
  };
  const quote = site.processRequest(request);
  assert.equal(quote.type, "quote");
  const confirm = {
    hearth: "0.1", type: "confirm", id: crypto.randomUUID(),
    in_reply_to: quote.id, capability: "pickup-slot", payload: request.payload
  };
  const receipt = await site.processConfirm(confirm);
  assert.ok(receipt.signature);
  assert.ok(receipt.public_key);

  assert.equal(await verifyReceipt(receipt), true);
});
