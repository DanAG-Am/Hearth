export class HearthSite {
  constructor({ manifest, policy, siteUrl, cryptoApi = globalThis.crypto }) {
    this.manifest = manifest;
    this.policy = policy;
    this.siteUrl = siteUrl;
    this.cryptoApi = cryptoApi;
    this.requests = [];
  }

  uuid() {
    return this.cryptoApi.randomUUID();
  }

  envelope(type, capability, payload, inReplyTo = null) {
    return { hearth: "0.1", type, id: this.uuid(), in_reply_to: inReplyTo, capability, payload };
  }

  validateManifest() {
    const forbidden = this.manifest.capabilities.filter(capability => {
      if (!Object.prototype.hasOwnProperty.call(capability, "requires_confirmation")) return true;
      return capability.requires_confirmation !== true;
    });
    if (forbidden.length) return "Every capability must declare requires_confirmation.";
    return null;
  }

  checkPolicy(request) {
    const now = Date.now();
    const minuteAgo = now - 60_000;
    this.requests = this.requests.filter(timestamp => timestamp > minuteAgo);
    const limit = this.policy.rate_limit?.requests_per_minute ?? 10;
    if (this.requests.length >= limit) return "Rate limit exceeded.";
    this.requests.push(now);

    for (const field of this.policy.blocked_fields || []) {
      if (Object.prototype.hasOwnProperty.call(request.payload, field)) {
        return `Blocked field: ${field}.`;
      }
    }

    const leadTime = this.policy.lead_time_days ?? 0;
    const date = request.payload.date;
    if (date) {
      const requested = new Date(`${date}T00:00:00`);
      const earliest = new Date();
      earliest.setHours(0, 0, 0, 0);
      earliest.setDate(earliest.getDate() + leadTime);
      if (requested < earliest) return `A ${leadTime}-day lead time is required.`;
    }

    if (request.payload.time && this.policy.hours) {
      const hourRange = Object.values(this.policy.hours)[0];
      if (typeof hourRange === "string") {
        const match = hourRange.match(/(\d{2}:\d{2})-(\d{2}:\d{2})/);
        if (match && (request.payload.time < match[1] || request.payload.time > match[2])) {
          return `Requested time is outside owner hours (${hourRange}).`;
        }
      }
    }
    return null;
  }

  processRequest(request) {
    const manifestError = this.validateManifest();
    if (manifestError) return this.envelope("error", request.capability, { reason: manifestError }, request.id);
    const capability = this.manifest.capabilities.find(item => item.id === request.capability);
    if (!capability) return this.envelope("error", request.capability, { reason: "Unknown capability." }, request.id);
    for (const [field, type] of Object.entries(capability.inputs)) {
      if (!Object.prototype.hasOwnProperty.call(request.payload, field)) {
        return this.envelope("error", request.capability, { reason: `Missing required field: ${field}.` }, request.id);
      }
      if (type === "integer" && !Number.isInteger(Number(request.payload[field]))) {
        return this.envelope("error", request.capability, { reason: `Invalid integer: ${field}.` }, request.id);
      }
      if (type === "date") {
        const date = request.payload[field];
        if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return this.envelope("error", request.capability, { reason: `Invalid date: ${field}.` }, request.id);
        }
        const parsed = new Date(`${date}T00:00:00`);
        if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
          return this.envelope("error", request.capability, { reason: `Invalid date: ${field}.` }, request.id);
        }
      }
      if (type === "string" && typeof request.payload[field] !== "string") {
        return this.envelope("error", request.capability, { reason: `Invalid string: ${field}.` }, request.id);
      }
    }
    const policyError = this.checkPolicy(request);
    if (policyError) return this.envelope("error", request.capability, { reason: policyError }, request.id);

    const quotePayload = this.quoteFor(request.capability, request.payload);
    const quote = this.envelope("quote", request.capability, {
      ...quotePayload,
      expires_at: new Date(Date.now() + (this.policy.max_quote_age_seconds ?? 900) * 1000).toISOString()
    }, request.id);
    this.lastQuote = quote;
    this.lastRequestPayload = request.payload;
    return quote;
  }

  quoteFor(capability, payload) {
    if (capability === "custom-cake-quote") {
      const base = 32;
      return { quote_usd: base + Number(payload.servings) * 2.5, available: true };
    }
    if (capability === "pickup-slot") return { confirmed: false, slot_id: `slot-${payload.date}-${payload.time}` };
    if (capability === "repair-intake") return { estimate_usd: payload.device === "laptop" ? 95 : 65, intake_id: `repair-${Date.now()}` };
    if (capability === "room-booking") return { available: true, room: payload.group_size <= 6 ? "Garden Room" : "Great Room" };
    return { accepted: true };
  }

  async processConfirm(confirm) {
    if (!this.lastQuote || confirm.in_reply_to !== this.lastQuote.id) {
      return this.envelope("error", confirm.capability, { reason: "No valid unexpired quote." }, confirm.id);
    }
    if (confirm.capability !== this.lastQuote.capability) {
      return this.envelope("error", confirm.capability, { reason: "Confirmation does not match the quoted capability." }, confirm.id);
    }
    if (!confirm.payload || typeof confirm.payload !== "object") {
      return this.envelope("error", confirm.capability, { reason: "Invalid confirmation payload." }, confirm.id);
    }
    const stablePayload = value => {
      if (Array.isArray(value)) return `[${value.map(stablePayload).join(",")}]`;
      if (value && typeof value === "object") {
        return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stablePayload(value[key])}`).join(",")}}`;
      }
      return JSON.stringify(value);
    };
    if (!this.lastRequestPayload || stablePayload(confirm.payload) !== stablePayload(this.lastRequestPayload)) {
      return this.envelope("error", confirm.capability, { reason: "Confirmation payload does not match the quote." }, confirm.id);
    }
    if (new Date(this.lastQuote.payload.expires_at) <= new Date()) {
      return this.envelope("error", confirm.capability, { reason: "Quote expired." }, confirm.id);
    }
    const policyError = this.checkPolicy(confirm);
    if (policyError) return this.envelope("error", confirm.capability, { reason: policyError }, confirm.id);
    const capability = this.manifest.capabilities.find(item => item.id === confirm.capability);
    if (!capability) return this.envelope("error", confirm.capability, { reason: "Unknown capability." }, confirm.id);
    for (const [field, type] of Object.entries(capability.inputs)) {
      if (!Object.prototype.hasOwnProperty.call(confirm.payload, field)) {
        return this.envelope("error", confirm.capability, { reason: `Missing required field: ${field}.` }, confirm.id);
      }
      if (type === "integer" && !Number.isInteger(Number(confirm.payload[field]))) {
        return this.envelope("error", confirm.capability, { reason: `Invalid integer: ${field}.` }, confirm.id);
      }
    }
    for (const field of Object.keys(confirm.payload)) {
      if (!Object.prototype.hasOwnProperty.call(capability.inputs, field)) {
        return this.envelope("error", confirm.capability, { reason: `Unexpected field: ${field}.` }, confirm.id);
      }
    }
    const keyPair = await this.cryptoApi.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );
    const unsigned = {
      hearth: "0.1",
      receipt_for: confirm.id,
      site: this.siteUrl,
      capability: confirm.capability,
      agreed: confirm.payload,
      issued_at: new Date().toISOString()
    };
    const stableStringify = value => {
      if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
      if (value && typeof value === "object") {
        return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
      }
      return JSON.stringify(value);
    };
    const canonical = stableStringify(unsigned);
    const signature = await this.cryptoApi.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      keyPair.privateKey,
      new TextEncoder().encode(canonical)
    );
    const publicKey = await this.cryptoApi.subtle.exportKey("spki", keyPair.publicKey);
    const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
    this.lastQuote = null;
    return {
      hearth: "0.1",
      receipt_for: confirm.id,
      site: this.siteUrl,
      capability: confirm.capability,
      agreed: confirm.payload,
      issued_at: unsigned.issued_at,
      signature: base64(signature),
      public_key: base64(publicKey)
    };
  }
}
