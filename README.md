# GreenTick for n8n

`n8n-nodes-greentick` is an n8n community node package for [GreenTick](https://greentick.ai), the WhatsApp Business API platform. Send approved WhatsApp templates, manage GreenTick contacts, labels, and attributes, and start workflows from WhatsApp events.

The package has two nodes:

- **GreenTick**: actions for messages, contacts, labels, and attributes.
- **GreenTick Trigger**: starts a workflow when a WhatsApp event happens.

## Installation

In n8n, go to **Settings → Community Nodes → Install**. Enter `n8n-nodes-greentick` and confirm.

For more help, see n8n's [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Prerequisites

- A GreenTick account on a plan that includes the API (Starter, Standard, or Premium).
- A connected WhatsApp Business account.
- For **GreenTick Trigger**, n8n must be reachable at a public `https` address. GreenTick only sends webhooks to `https` URLs. When self-hosting, set `N8N_WEBHOOK_URL` (`WEBHOOK_URL` on older n8n versions) to that public address.

## Credentials

The **GreenTick API** credential uses a Developer API key.

1. In GreenTick, open **Developer** and choose the WhatsApp Business account.
2. Enter a **Key name** and click **Create API key**.
3. Copy the key. It starts with `gt_live_` and is shown only once.
4. In n8n, create a **GreenTick API** credential and paste the key. Leave **API Base URL** as `https://api.greentick.ai`.

Each key belongs to one WhatsApp Business account. n8n sends it as `Authorization: Bearer gt_live_…`. Saving the credential checks the key against `GET /v1/api-key`.

More detail: [GreenTick API authentication](https://docs.greentick.ai/developers/authentication).

## GreenTick node

| Resource | Operations |
| --- | --- |
| Message | Send a template |
| Contact | Create, Update, List |
| Label | Create, Update, Delete |
| Attribute | Create, Update, Delete |

**Send a template** sends one approved WhatsApp template. It loads your WhatsApp numbers and the approved templates that use named variables. After you pick a template, open **Template Fields** and choose **Add all fields** to list that template's `{{variables}}`. A header URL, button link, or copy code appears only when the template needs it. A template with no variables has no fields.

**Create a contact** needs the phone number with country code. Under **Additional Fields** you can add a first and last name, notes, a label, an attribute and its value, and whether broadcasts are allowed (on by default).

**Update a contact** asks for the phone number with country code, finds that contact, and changes only the fields you add under **Update Fields**. Choosing a label or attribute sets the contact to that one. Choose **Remove All Labels** or **Remove All Attributes** to clear them.

**List contacts** returns every contact by default (**Return All**). It fetches 1000 per request until it reaches the total. Turn **Return All** off to get up to **Limit** contacts (50 by default). To list one label's contacts, add it under **Filters**.

Results show names, phone numbers, labels, attributes, and a success status. Internal ids are left out.

## GreenTick Trigger

Activating the workflow registers a webhook in GreenTick. Deactivating it, or changing the selected events, removes that subscription. It appears in GreenTick under **Developer → Webhooks** as `n8n: …`.

Events:

- New message received (`message.received`)
- Message sent (`message.sent`)
- Message delivered (`message.delivered`)
- Message read (`message.read`)
- Message failed (`message.failed`)
- Catalog order received (`order.received`)

Select one or more events. Under **Options**, **Message Types** and **WhatsApp Number** are optional filters. Events that don't match are acknowledged and don't start the workflow.

Each item includes the event, message type, customer phone, text, live chat link, order items, button or list reply, and status. Image, video, and document events put a live chat link in `text`, because the file itself isn't in the webhook.

More detail: [GreenTick webhooks](https://docs.greentick.ai/developers/webhooks).

## Example workflows

**Log incoming WhatsApp messages to Google Sheets**

1. **GreenTick Trigger**: event **New Message Received**.
2. **Google Sheets → Append row**: map `customerPhone`, `text`, and `liveChatUrl`.

**Welcome new leads on WhatsApp**

1. A trigger for your lead source, for example **Typeform Trigger** or **Webhook**.
2. **GreenTick → Contact → Create**: phone number with country code, then the first name and a label such as `lead` under **Additional Fields**.
3. **GreenTick → Message → Send a template**: pick an approved welcome template and map its variables.

**Export a labelled audience**

1. **Manual Trigger** or **Schedule Trigger**.
2. **GreenTick → Contact → List**: add a label under **Filters**, keep **Return All** on.
3. **Google Sheets** or **Convert to File** to save the list.

Tip: to test an action on its own, start the workflow with **Manual Trigger**. When an action follows **GreenTick Trigger**, running the workflow waits for a real WhatsApp event first.

## Compatibility

Tested with n8n 2.49.

## Resources

- [GreenTick website](https://greentick.ai)
- [GreenTick developer docs](https://docs.greentick.ai/developers/overview)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## Support

Email [hello@greentick.ai](mailto:hello@greentick.ai) or [open an issue](https://github.com/AkshayAgrawal1997/greentick-n8n/issues).

## Development

The source is TypeScript in `credentials/` and `nodes/`. The build goes to `dist/`, which isn't committed.

```bash
npm install
npm run lint
npm test        # builds, then runs the tests
npm run dev     # starts a local n8n with these nodes loaded
```

To load the package into your own n8n instead, run `npm run build` and link it into `~/.n8n/custom`, or set `N8N_CUSTOM_EXTENSIONS` to this directory, then restart n8n.

## Releasing

Releases are published to npm with provenance by GitHub Actions (`.github/workflows/publish.yml`) when a version tag is pushed:

```bash
npm version patch
git push --follow-tags
```

## License

[MIT](LICENSE)
