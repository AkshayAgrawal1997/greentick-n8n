const { greentickRequest, operationRequest, resultItems } = require("./api");

class GreenTick {
  constructor() {
    this.description = {
      displayName: "GreenTick",
      name: "greenTick",
      icon: "file:greentick.svg",
      group: ["output"],
      version: 1,
      subtitle: '={{$parameter["operation"]}}',
      description: "Send WhatsApp messages and manage GreenTick contacts",
      defaults: { name: "GreenTick" },
      inputs: ["main"],
      outputs: ["main"],
      credentials: [{ name: "greenTickApi", required: true }],
      properties: [
        {
          displayName: "Resource",
          name: "resource",
          type: "options",
          noDataExpression: true,
          options: [
            { name: "Message", value: "message" },
            { name: "Contact", value: "contact" },
          ],
          default: "message",
        },
        {
          displayName: "Operation",
          name: "operation",
          type: "options",
          noDataExpression: true,
          displayOptions: { show: { resource: ["message"] } },
          options: [
            {
              name: "Send Template",
              value: "sendTemplate",
              description:
                "Send an approved WhatsApp template. This can start a conversation.",
              action: "Send a template message",
            },
            {
              name: "Send Text",
              value: "sendText",
              description:
                "Send a text message inside the 24-hour customer service window",
              action: "Send a text message",
            },
          ],
          default: "sendTemplate",
        },
        {
          displayName: "Operation",
          name: "operation",
          type: "options",
          noDataExpression: true,
          displayOptions: { show: { resource: ["contact"] } },
          options: [
            {
              name: "Create",
              value: "createContact",
              description: "Add a customer to the GreenTick contact book",
              action: "Create a contact",
            },
            {
              name: "Find",
              value: "findContact",
              description: "Find contacts by phone number or name",
              action: "Find a contact",
            },
          ],
          default: "createContact",
        },
        {
          displayName: "WhatsApp Number",
          name: "phoneNumberRef",
          type: "options",
          typeOptions: { loadOptionsMethod: "getPhoneNumbers" },
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["message"] },
          },
          description: "The GreenTick number that sends the message.",
        },
        {
          displayName: "To",
          name: "to",
          type: "string",
          required: true,
          default: "",
          displayOptions: { show: { resource: ["message"] } },
          description: "Customer phone with country code. Example: 919876543210.",
        },
        {
          displayName: "Template",
          name: "templateId",
          type: "options",
          typeOptions: { loadOptionsMethod: "getTemplates" },
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["message"], operation: ["sendTemplate"] },
          },
        },
        {
          displayName: "Variables",
          name: "variables",
          type: "fixedCollection",
          typeOptions: { multipleValues: true },
          default: {},
          displayOptions: {
            show: { resource: ["message"], operation: ["sendTemplate"] },
          },
          placeholder: "Add variable",
          options: [
            {
              displayName: "Variable",
              name: "variable",
              values: [
                {
                  displayName: "Name",
                  name: "name",
                  type: "string",
                  default: "",
                  description: "Template variable name, such as customer_name.",
                },
                {
                  displayName: "Value",
                  name: "value",
                  type: "string",
                  default: "",
                },
              ],
            },
          ],
        },
        {
          displayName: "Header Media URL",
          name: "headerMediaUrl",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["message"], operation: ["sendTemplate"] },
          },
          description:
            "Public image, video, or document URL. Leave empty to use the approved sample.",
        },
        {
          displayName: "Dynamic URL Suffix",
          name: "dynamicURLVariable",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["message"], operation: ["sendTemplate"] },
          },
        },
        {
          displayName: "Copy Code",
          name: "copyCodeVariable",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["message"], operation: ["sendTemplate"] },
          },
          description: "Required only for copy-code buttons. 20 characters maximum.",
        },
        {
          displayName: "Message",
          name: "text",
          type: "string",
          typeOptions: { rows: 4 },
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["message"], operation: ["sendText"] },
          },
        },
        {
          displayName: "Phone Number",
          name: "phoneNumber",
          type: "string",
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact"] },
          },
          description: "Include the country code. Example: 919876543210.",
        },
        {
          displayName: "First Name",
          name: "firstName",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact"] },
          },
        },
        {
          displayName: "Last Name",
          name: "lastName",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact"] },
          },
        },
        {
          displayName: "Notes",
          name: "notes",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact"] },
          },
        },
        {
          displayName: "Phone Number or Name",
          name: "search",
          type: "string",
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["findContact"] },
          },
        },
      ],
    };

    this.methods = {
      loadOptions: {
        async getPhoneNumbers() {
          const response = await greentickRequest(this, "GET", "/phone-numbers");
          return (response?.data || []).map((phone) => ({
            name:
              [phone.display_phone_number, phone.verified_name]
                .filter(Boolean)
                .join(" · ") || phone.ref,
            value: phone.ref,
          }));
        },
        async getTemplates() {
          const response = await greentickRequest(this, "GET", "/templates");
          return (response?.data || []).map((template) => ({
            name: `${template.name} (${template.language})`,
            value: `${template.name}::${template.language}`,
          }));
        },
      },
    };
  }

  async execute() {
    const items = this.getInputData();
    const returnData = [];

    for (let i = 0; i < items.length; i += 1) {
      try {
        const operation = this.getNodeParameter("operation", i);
        const params = readParams(this, operation, i);
        const request = operationRequest(operation, params);
        const response = await greentickRequest(this, request.method, request.path, {
          body: request.body,
          qs: request.qs,
        });
        for (const row of resultItems(operation, response)) {
          returnData.push({ json: row, pairedItem: { item: i } });
        }
      } catch (error) {
        if (this.continueOnFail()) {
          returnData.push({
            json: { error: error.message },
            pairedItem: { item: i },
          });
          continue;
        }
        throw error;
      }
    }

    return [returnData];
  }
}

function readParams(context, operation, index) {
  const names = {
    sendTemplate: [
      "phoneNumberRef",
      "to",
      "templateId",
      "variables",
      "headerMediaUrl",
      "dynamicURLVariable",
      "copyCodeVariable",
    ],
    sendText: ["phoneNumberRef", "to", "text"],
    createContact: ["phoneNumber", "firstName", "lastName", "notes"],
    findContact: ["search"],
  };
  const input = {};
  for (const name of names[operation] || []) {
    input[name] = context.getNodeParameter(name, index);
  }
  return input;
}

module.exports = { GreenTick };
