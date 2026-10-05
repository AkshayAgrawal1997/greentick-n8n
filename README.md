# GreenTick for n8n

Community node package `n8n-nodes-greentick`. It uses a Developer API key (`gt_live_…`) and `https://backend.greentick.ai/v1`.

## Nodes

**GreenTick**

- Send Template Message
- Send Text Message (24-hour customer service window)
- Create Contact
- Find Contact

**GreenTick Trigger**

- New incoming message
- Message delivered
- Message read
- Message failed
- New catalog order

Turning the workflow on calls `POST /v1/webhooks`. Turning it off calls `DELETE /v1/webhooks/:id`. The subscription shows in GreenTick under Developer → Webhooks as `n8n: …`.

## Install for development

```bash
cd integrations/n8n
npm install
npm test
```

In n8n, set `N8N_CUSTOM_EXTENSIONS` to this directory, or from this directory:

```bash
npm link
```

Then in your n8n installation:

```bash
npm link n8n-nodes-greentick
```

Restart n8n. The credential asks for the API key from GreenTick → Developer.

## Publish to the n8n marketplace

Publish this package to npm with the keyword `n8n-community-node-package`, then submit it in the [n8n Creator Portal](https://creators.n8n.io/). The portal review uses the `n8n` paths in `package.json`.
