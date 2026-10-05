const { flattenEvent } = require("../../lib/payload");
const { greentickRequest } = require("./api");

const EVENTS = [
  {
    name: "New Incoming Message",
    value: "message.received",
    description: "A customer sent a WhatsApp message",
  },
  {
    name: "Message Delivered",
    value: "message.delivered",
    description: "WhatsApp delivered a message you sent",
  },
  {
    name: "Message Read",
    value: "message.read",
    description: "A customer read a message you sent",
  },
  {
    name: "Message Failed",
    value: "message.failed",
    description: "WhatsApp failed to deliver a message you sent",
  },
  {
    name: "New Catalog Order",
    value: "order.received",
    description: "A customer placed a WhatsApp catalog order",
  },
];

class GreenTickTrigger {
  constructor() {
    this.description = {
      displayName: "GreenTick Trigger",
      name: "greenTickTrigger",
      icon: "file:greentick.svg",
      group: ["trigger"],
      version: 1,
      subtitle: '={{$parameter["event"]}}',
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
          displayName: "Event",
          name: "event",
          type: "options",
          options: EVENTS,
          default: "message.received",
          required: true,
        },
      ],
    };

    this.webhookMethods = {
      default: {
        async checkExists() {
          const webhookData = this.getWorkflowStaticData("node");
          return Boolean(webhookData.webhookId);
        },
        async create() {
          const webhookUrl = this.getNodeWebhookUrl("default");
          const event = this.getNodeParameter("event");
          const label =
            EVENTS.find((item) => item.value === event)?.name || event;
          const response = await greentickRequest(this, "POST", "/webhooks", {
            body: {
              url: webhookUrl,
              events: [event],
              description: `n8n: ${label}`,
            },
          });
          const webhookData = this.getWorkflowStaticData("node");
          webhookData.webhookId = response?.data?.id;
          if (!webhookData.webhookId) {
            throw new Error("GreenTick did not return a webhook id");
          }
          return true;
        },
        async delete() {
          const webhookData = this.getWorkflowStaticData("node");
          if (webhookData.webhookId) {
            try {
              await greentickRequest(
                this,
                "DELETE",
                `/webhooks/${webhookData.webhookId}`,
              );
            } catch (error) {
              // Missing subscriptions are already removed.
            }
            delete webhookData.webhookId;
          }
          return true;
        },
      },
    };
  }

  async webhook() {
    const body = this.getBodyData();
    return {
      workflowData: [this.helpers.returnJsonArray(flattenEvent(body))],
    };
  }
}

module.exports = { GreenTickTrigger };
