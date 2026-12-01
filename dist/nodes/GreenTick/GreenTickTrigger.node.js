const { flattenEvent, eventMatches } = require("../../lib/payload");
const { greentickRequest } = require("./api");

const EVENTS = [
  { name: "New Message Received", value: "message.received" },
  { name: "Message Sent", value: "message.sent" },
  { name: "Message Delivered", value: "message.delivered" },
  { name: "Message Read", value: "message.read" },
  { name: "Message Failed", value: "message.failed" },
  { name: "Catalog Order Received", value: "order.received" },
];

const MESSAGE_TYPES = [
  { name: "Text", value: "text" },
  { name: "Image", value: "image" },
  { name: "Video", value: "video" },
  { name: "Audio / Voice Note", value: "audio" },
  { name: "Document", value: "document" },
  { name: "Sticker", value: "sticker" },
  { name: "Location", value: "location" },
  { name: "Contact Card", value: "contacts" },
  { name: "Button or List Reply", value: "interactive" },
  { name: "Template Quick Reply", value: "button" },
  { name: "Reaction", value: "reaction" },
  { name: "Catalog Order", value: "order" },
  { name: "Template", value: "template" },
  { name: "System Notice", value: "system" },
  { name: "Unsupported", value: "unsupported" },
  { name: "Unknown", value: "unknown" },
];

class GreenTickTrigger {
  constructor() {
    this.description = {
      displayName: "GreenTick Trigger",
      name: "greenTickTrigger",
      icon: "file:greentick.svg",
      group: ["trigger"],
      version: 1,
      subtitle: '={{$parameter["events"].join(", ")}}',
      description: "Starts a workflow when GreenTick receives a WhatsApp event",
      defaults: { name: "GreenTick Trigger" },
      inputs: [],
      outputs: ["main"],
      credentials: [{ name: "greenTickApi", required: true }],
      webhooks: [
        {
          name: "default",
          httpMethod: "POST",
          responseMode: "onReceived",
          path: "webhook",
        },
      ],
      properties: [
        {
          displayName: "Events",
          name: "events",
          type: "multiOptions",
          options: EVENTS,
          default: ["message.received"],
          required: true,
          description: "The workflow runs when any selected event arrives.",
        },
        {
          displayName: "Message Types",
          name: "messageTypes",
          type: "multiOptions",
          options: MESSAGE_TYPES,
          default: [],
          description:
            "Optional. Leave empty to receive every type. For delivered, read, and failed events this is the type of the message you sent.",
        },
        {
          displayName: "WhatsApp Number",
          name: "phoneNumberId",
          type: "options",
          typeOptions: { loadOptionsMethod: "getPhoneNumberIds" },
          default: "",
          description:
            "Optional. Leave empty to receive events for every WhatsApp number on this API key.",
        },
      ],
    };

    this.methods = {
      loadOptions: {
        async getPhoneNumberIds() {
          const response = await greentickRequest(this, "GET", "/phone-numbers");
          return (response?.data || [])
            .filter((phone) => phone.id)
            .map((phone) => {
              const name = phone.verified_name || "WhatsApp number";
              return {
                name: phone.display_phone_number
                  ? `${name} · ${phone.display_phone_number}`
                  : name,
                value: String(phone.id),
              };
            });
        },
      },
    };

    this.webhookMethods = {
      default: {
        async checkExists() {
          const stored = this.getWorkflowStaticData("node");
          return Boolean(stored.webhookId) && stored.signature === signature(this);
        },
        async create() {
          const events = selectedEvents(this);
          const webhookUrl = this.getNodeWebhookUrl("default");
          if (!/^https:\/\//i.test(String(webhookUrl || ""))) {
            throw new Error(
              `GreenTick only accepts an https webhook. This n8n is offering ${webhookUrl || "no URL"}. Restart n8n with N8N_WEBHOOK_URL (WEBHOOK_URL on older n8n versions) set to a public https address, then test the trigger again.`,
            );
          }
          const stored = this.getWorkflowStaticData("node");
          if (stored.webhookId) {
            await removeWebhook(this, stored.webhookId);
            delete stored.webhookId;
          }
          const response = await greentickRequest(this, "POST", "/webhooks", {
            body: {
              url: webhookUrl,
              events,
              description: `n8n: ${events.join(", ")}`,
            },
          });
          stored.webhookId = response?.data?.id;
          stored.signature = signature(this);
          if (!stored.webhookId) {
            throw new Error("GreenTick did not register the webhook.");
          }
          return true;
        },
        async delete() {
          const stored = this.getWorkflowStaticData("node");
          if (stored.webhookId) {
            await removeWebhook(this, stored.webhookId);
            delete stored.webhookId;
            delete stored.signature;
          }
          return true;
        },
      },
    };
  }

  async webhook() {
    const body = this.getBodyData();
    const filters = {
      events: this.getNodeParameter("events", []),
      messageTypes: this.getNodeParameter("messageTypes", []),
      phoneNumberId: this.getNodeParameter("phoneNumberId", ""),
    };
    if (!eventMatches(body, filters)) {
      return { workflowData: [] };
    }
    return {
      workflowData: [this.helpers.returnJsonArray(flattenEvent(body))],
    };
  }
}

function selectedEvents(context) {
  const events = context.getNodeParameter("events");
  const list = Array.isArray(events) ? events.filter(Boolean) : [];
  if (!list.length) throw new Error("Select at least one GreenTick event.");
  return list;
}

function signature(context) {
  const events = context.getNodeParameter("events", []);
  const url = context.getNodeWebhookUrl("default");
  return `${url}|${JSON.stringify(events)}`;
}

async function removeWebhook(context, webhookId) {
  try {
    await greentickRequest(context, "DELETE", `/webhooks/${webhookId}`);
  } catch (error) {
    // A missing subscription is already gone.
  }
}

module.exports = { GreenTickTrigger };
