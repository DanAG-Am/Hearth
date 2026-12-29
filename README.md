# Hearth

Hearth gives a small website an explicit front door for visitor agents. It publishes open capabilities, checks owner policy, asks for human consent and creates portable, browser-verifiable receipts.

**Track:** Open Agentic Web Challenge (Cognizant, Devpost)  
**Protocol:** Hearth 0.1  
**License:** MIT

## Try it locally

### Prerequisites

- Node.js 20 or newer
- npm, included with Node.js
- A modern browser with Web Crypto support: Chrome, Edge, Firefox or Safari
- A terminal

Check that Node.js and npm are available:

```bash
node --version
npm --version
```

### 1. Get the project

If you already have the project folder, open a terminal in the repository root:

```bash
cd C:\Users\amilk\OneDrive\Escritorio\hearth
```

Or clone it after it is published on GitHub:

```bash
git clone https://github.com/YOUR-USERNAME/hearth.git
cd hearth
```

### 2. Install dependencies

```bash
npm install
```

This installs the AJV schema-validation dependencies used by the test suite.

### 3. Start the local site

```bash
npm run serve
```

Keep this terminal running while you view the project. The server must stay available for browser fetches of manifests and policies.

Open these URLs in a browser:

| Page | URL |
|---|---|
| Project landing page | `http://localhost:4173/` |
| Visitor agent | `http://localhost:4173/agent/` |
| Bakery demo | `http://localhost:4173/demos/bakery/` |
| Repair cafe demo | `http://localhost:4173/demos/repair-cafe/` |
| Library room demo | `http://localhost:4173/demos/library-room/` |

Stop the server with `Ctrl+C` in the terminal.

### 4. Try the complete bakery flow

1. Open `http://localhost:4173/agent/`.
2. Confirm that the **Site** field contains `../demos/bakery/`. The demo can also be opened from the bakery page's **Ask with Hearth** link.
3. Enter `cake for 12 on January 15`.
4. Click **Find action**.
5. Review the site, capability, data and quote expiry in the consent panel.
6. Click **Approve & confirm**.
7. Confirm that the receipt preview says **Signature valid**.
8. Click **Export receipts** to download the stored receipts as `hearth-receipts.json`.

Choose a demo from the **Demo** menu in the visitor agent, then try:

- `repair my laptop on January 15`
- `book a library room for 8 people on January 15 at 10:30`

For a blocked request, include `email visitor@example.com` or another field blocked by the selected demo policy. The site should return a clear policy error rather than producing a confirmation.

### 5. Run the automated tests

With the server stopped or running, run:

```bash
npm test
```

The tests validate demo manifests and schemas, blocked fields, lead time, rate limits, confirmation behavior and browser-compatible ECDSA receipt signatures.

### 6. Open the project in VS Code

From the project folder:

```bash
code .
npm run serve
```

In VS Code, open the project folder, use **Terminal > New Terminal**, and run the commands above. Do not open `agent/index.html` directly through `file://`; the demo fetches JSON files and requires an HTTP server.

### 7. Troubleshooting

- **`Cannot find package ajv` or similar:** run `npm install` again from the repository root.
- **Port 4173 is already in use:** stop the existing server or run `npx http-server . -p 4174 -c-1 --cors --dotfiles allow`, then replace port `4173` with `4174` in the URLs.
- **The agent cannot discover a demo:** keep `npm run serve` running, check that the Site field is a relative URL, and confirm the manifest is available at `/.well-known/agent.json`.
- **The receipt is invalid:** return to the same browser session and verify that the receipt was generated from the displayed quote; do not modify the exported JSON before verifying it.
- **The date is rejected:** choose a date at least two days from today. The bakery policy requires a lead time.

## Project layout

```text
hearth/
├── spec/       JSON schemas and protocol documentation
├── lib/        Browser-side policy, receipt signing and verification
├── agent/      Visitor agent UI, planner and local receipt store
├── demos/      Bakery, repair cafe and library room demos
├── tests/      Node policy and receipt tests
├── docs/       Submission notes and video script
└── assets/     Shared static styles
```

## Add Hearth to a static site in under 10 minutes

1. Copy `spec/manifest.schema.json` and `lib/hearth-site.js` into the project.
2. Publish `/.well-known/agent.json` with your site identity, capabilities and policy path.
3. Publish `/.well-known/hearth-policy.json`.
4. Set every changing capability to `"requires_confirmation": true`.
5. Use `HearthSite.processRequest()` for quotes and `processConfirm()` for receipts.
6. Render a consent view before calling `processConfirm()`.
7. Verify receipts with `lib/hearth-verify.js` and store them locally.

Example manifest:

```json
{
  "hearth": "0.1",
  "site": { "name": "Example Shop", "url": "https://example.com/" },
  "capabilities": [{
    "id": "pickup-slot",
    "description": "Reserve a pickup slot",
    "inputs": { "date": "date", "time": "string" },
    "outputs": { "confirmed": "boolean", "slot_id": "string" },
    "requires_confirmation": true
  }],
  "policy": {
    "policy_file": "/.well-known/hearth-policy.json",
    "max_actions_per_visit": 3
  }
}
```

## Security model

- Owner policy is enforced on the site side.
- Visitor data stays in the browser and only capability fields are sent.
- Quotes do not change state.
- Confirmations require a visible approval.
- Receipts use Web Crypto ECDSA P-256 and can be independently verified.
- Demo private keys are not persisted; a production owner should use a key-management process and publish the corresponding public key.

## Challenge spec mapping

| Hearth field | Intended open-agentic-web concept |
|---|---|
| `site.name`, `site.url` | Publishing principal and site identity |
| `capabilities[].id` | Discoverable action |
| `capabilities[].description` | Human-readable action purpose |
| `capabilities[].inputs` | Agent-plannable task parameters |
| `capabilities[].outputs` | Structured response contract |
| `requires_confirmation` | Trust and consent requirement |
| `policy` | Owner constraints and rate/field/availability rules |
| `handoff.checkout` | Human handoff for unsupported or paid actions |
| receipt fields | Portable proof of the agreed state |

The official challenge specification must be checked before final submission because third-party summaries informed this draft.

## Tests

```bash
npm test
```

Tests cover manifests, blocked fields, lead time, rate limits and browser-compatible receipt verification.

## Deployment

GitHub Pages supports every part of Hearth: upload the repository contents and enable Pages from the repository root or a `/docs` branch. Keep the `.well-known` folders at the hosted site root or relative to each demo.
