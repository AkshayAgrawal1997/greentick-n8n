const { greentickRequest, runAndPresent } = require("./api");

const CHOICE = [
  { name: "Leave unchanged", value: "keep" },
  { name: "Remove", value: "remove" },
  { name: "Replace with one", value: "replace" },
];

function show(resource, operation) {
  return { show: { resource: [resource], operation: [operation] } };
}

function optionField(name, displayName, method, extra = {}) {
  return {
    displayName,
    name,
    type: "options",
    typeOptions: { loadOptionsMethod: method },
    default: "",
    ...extra,
  };
}

class GreenTick {
  constructor() {
    this.description = {
      displayName: "GreenTick",
      name: "greenTick",
      icon: "file:greentick.svg",
      group: ["output"],
      version: 1,
      subtitle:
        '={{$parameter["resource"] === "message" ? "Send a message" : $parameter["operation"]}}',
      description: "Send WhatsApp messages and manage GreenTick contacts, labels, and attributes",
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
            { name: "Label", value: "label" },
            { name: "Attribute", value: "attribute" },
          ],
          default: "message",
        },
        {
          displayName: "Operation",
          name: "operation",
          type: "hidden",
          displayOptions: { show: { resource: ["message"] } },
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
              name: "Update",
              value: "updateContact",
              description: "Find a contact by phone number and update the fields you fill in",
              action: "Update a contact",
            },
            {
              name: "List",
              value: "listContacts",
              description: "List contacts, optionally filtered by one label",
              action: "List contacts",
            },
          ],
          default: "createContact",
        },
        {
          displayName: "Operation",
          name: "operation",
          type: "options",
          noDataExpression: true,
          displayOptions: { show: { resource: ["label"] } },
          options: [
            { name: "Create", value: "createLabel", action: "Create a label" },
            { name: "Update", value: "updateLabel", action: "Update a label" },
            { name: "Delete", value: "deleteLabel", action: "Delete a label" },
          ],
          default: "createLabel",
        },
        {
          displayName: "Operation",
          name: "operation",
          type: "options",
          noDataExpression: true,
          displayOptions: { show: { resource: ["attribute"] } },
          options: [
            { name: "Create", value: "createAttribute", action: "Create an attribute" },
            { name: "Update", value: "updateAttribute", action: "Update an attribute" },
            { name: "Delete", value: "deleteAttribute", action: "Delete an attribute" },
          ],
          default: "createAttribute",
        },
        optionField("phoneNumberRef", "WhatsApp Number", "getPhoneNumbers", {
          required: true,
          description: "The GreenTick number that sends the message.",
          displayOptions: { show: { resource: ["message"] } },
        }),
        {
          displayName: "To",
          name: "to",
          type: "string",
          required: true,
          default: "",
          displayOptions: { show: { resource: ["message"] } },
          description: "Customer phone with country code. Example: 919876543210.",
        },
        optionField("templateId", "Template", "getTemplates", {
          required: true,
          description:
            "Approved template with named variables. The fields below match that template.",
          displayOptions: { show: { resource: ["message"] } },
        }),
        {
          displayName: "Template Fields",
          name: "templateFields",
          type: "resourceMapper",
          default: { mappingMode: "defineBelow", value: null },
          required: false,
          displayOptions: { show: { resource: ["message"] } },
          typeOptions: {
            loadOptionsDependsOn: ["templateId"],
            resourceMapper: {
              resourceMapperMethod: "getTemplateFields",
              mode: "add",
              fieldWords: { singular: "field", plural: "fields" },
              addAllFields: true,
            },
          },
        },
        {
          displayName: "Phone Number",
          name: "phoneNumber",
          type: "string",
          required: true,
          default: "",
          displayOptions: {
            show: {
              resource: ["contact"],
              operation: ["createContact", "updateContact"],
            },
          },
          description: "Digits including the country code. Example: 919876543210.",
        },
        {
          displayName: "First Name",
          name: "firstName",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact", "updateContact"] },
          },
          description: "On update, leave blank to keep the current first name.",
        },
        {
          displayName: "Last Name",
          name: "lastName",
          type: "string",
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact", "updateContact"] },
          },
          description: "On update, leave blank to keep the current last name.",
        },
        {
          displayName: "Notes",
          name: "notes",
          type: "string",
          typeOptions: { rows: 3 },
          default: "",
          displayOptions: {
            show: { resource: ["contact"], operation: ["createContact", "updateContact"] },
          },
          description: "On update, leave blank to keep the current notes.",
        },
        {
          displayName: "Allow Broadcasts",
          name: "isBroadcastAllowed",
          type: "options",
          options: [
            { name: "Yes", value: "true" },
            { name: "No", value: "false" },
          ],
          default: "true",
          displayOptions: show("contact", "createContact"),
        },
        {
          displayName: "Allow Broadcasts",
          name: "broadcastAction",
          type: "options",
          options: [
            { name: "Leave unchanged", value: "keep" },
            { name: "Yes", value: "true" },
            { name: "No", value: "false" },
          ],
          default: "keep",
          displayOptions: show("contact", "updateContact"),
        },
        {
          displayName: "Labels",
          name: "createLabelId",
          type: "options",
          typeOptions: { loadOptionsMethod: "getLabelsOrNone" },
          default: "",
          displayOptions: show("contact", "createContact"),
          description: "Optional. Choose \"No label\" to add none.",
        },
        {
          displayName: "Labels",
          name: "labelAction",
          type: "options",
          options: CHOICE,
          default: "keep",
          displayOptions: show("contact", "updateContact"),
          description: "Replace sets the contact to that one label. Remove clears every label.",
        },
        optionField("labelId", "Label", "getLabels", {
          required: true,
          displayOptions: {
            show: { resource: ["contact"], operation: ["updateContact"], labelAction: ["replace"] },
          },
        }),
        {
          displayName: "Attributes",
          name: "createAttributeId",
          type: "options",
          typeOptions: { loadOptionsMethod: "getAttributesOrNone" },
          default: "",
          displayOptions: show("contact", "createContact"),
          description: "Optional. Choose \"No attribute\" to add none.",
        },
        {
          displayName: "Attribute Value",
          name: "createAttributeValue",
          type: "string",
          default: "",
          displayOptions: show("contact", "createContact"),
          description: "Used only when an attribute is selected.",
        },
        {
          displayName: "Attributes",
          name: "attributeAction",
          type: "options",
          options: CHOICE,
          default: "keep",
          displayOptions: show("contact", "updateContact"),
          description: "Replace sets the contact to that one attribute. Remove clears every attribute.",
        },
        optionField("attributeId", "Attribute", "getAttributes", {
          required: true,
          displayOptions: {
            show: {
              resource: ["contact"],
              operation: ["updateContact"],
              attributeAction: ["replace"],
            },
          },
        }),
        {
          displayName: "Attribute Value",
          name: "attributeValue",
          type: "string",
          default: "",
          displayOptions: {
            show: {
              resource: ["contact"],
              operation: ["updateContact"],
              attributeAction: ["replace"],
            },
          },
        },
        optionField("listLabelId", "Label", "getLabelFilter", {
          displayOptions: show("contact", "listContacts"),
          description: "Optional. Choose \"All contacts\" to return every contact.",
        }),
        {
          displayName: "Return All",
          name: "returnAll",
          type: "boolean",
          default: true,
          displayOptions: show("contact", "listContacts"),
          description: "Whether to fetch every matching contact. Turn off to fetch one page.",
        },
        {
          displayName: "Page",
          name: "page",
          type: "number",
          typeOptions: { minValue: 0 },
          default: 0,
          displayOptions: {
            show: { resource: ["contact"], operation: ["listContacts"], returnAll: [false] },
          },
          description: "Page 0 is the first page.",
        },
        {
          displayName: "Limit",
          name: "limit",
          type: "number",
          typeOptions: { minValue: 1, maxValue: 2000 },
          default: 200,
          displayOptions: {
            show: { resource: ["contact"], operation: ["listContacts"], returnAll: [false] },
          },
          description: "Contacts per page, up to 2000.",
        },
        {
          displayName: "Label Name",
          name: "name",
          type: "string",
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["label"], operation: ["createLabel", "updateLabel"] },
          },
        },
        optionField("editLabelId", "Label", "getLabels", {
          required: true,
          displayOptions: {
            show: { resource: ["label"], operation: ["updateLabel", "deleteLabel"] },
          },
        }),
        {
          displayName: "Attribute Name",
          name: "attributeName",
          type: "string",
          required: true,
          default: "",
          displayOptions: {
            show: { resource: ["attribute"], operation: ["createAttribute", "updateAttribute"] },
          },
        },
        optionField("editAttributeId", "Attribute", "getAttributes", {
          required: true,
          displayOptions: {
            show: { resource: ["attribute"], operation: ["updateAttribute", "deleteAttribute"] },
          },
        }),
      ],
    };

    this.methods = {
      loadOptions: {
        async getPhoneNumbers() {
          const response = await greentickRequest(this, "GET", "/phone-numbers");
          return (response?.data || [])
            .filter((phone) => phone.ref)
            .map((phone) => ({
              name: phoneLabel(phone),
              value: phone.ref,
            }));
        },
        async getTemplates() {
          const response = await greentickRequest(this, "GET", "/templates", {
            qs: { status: "APPROVED" },
          });
          return (response?.data || [])
            .filter((template) => template.name && template.language)
            .filter((template) => String(template.parameterFormat || "").toUpperCase() === "NAMED")
            .map((template) => ({
              name: `${template.name} (${template.language})`,
              value: `${template.name}::${template.language}`,
              description: templateHint(template),
            }));
        },
        async getLabels() {
          return labelOptions(this);
        },
        async getAttributes() {
          return attributeOptions(this);
        },
        async getLabelFilter() {
          return [{ name: "All contacts", value: "" }, ...(await labelOptions(this))];
        },
        async getLabelsOrNone() {
          return [{ name: "No label", value: "" }, ...(await labelOptions(this))];
        },
        async getAttributesOrNone() {
          return [{ name: "No attribute", value: "" }, ...(await attributeOptions(this))];
        },
      },
      resourceMapping: {
        async getTemplateFields() {
          const templateId = String(this.getCurrentNodeParameter("templateId") || "");
          const splitAt = templateId.indexOf("::");
          if (splitAt <= 0) {
            return { fields: [], emptyFieldsNotice: "Select a template first." };
          }
          const name = templateId.slice(0, splitAt);
          const language = templateId.slice(splitAt + 2);
          const response = await greentickRequest(this, "GET", "/templates", {
            qs: { status: "APPROVED", name, language },
          });
          const template =
            (response?.data || []).find(
              (item) => item.name === name && item.language === language,
            ) || null;
          if (!template) {
            return { fields: [], emptyFieldsNotice: "That template was not found." };
          }
          const fields = templateFieldList(template);
          return {
            fields,
            emptyFieldsNotice: fields.length
              ? undefined
              : "This template has no variables.",
          };
        },
      },
    };
  }

  async execute() {
    const items = this.getInputData();
    const returnData = [];

    for (let i = 0; i < items.length; i += 1) {
      try {
        const resource = this.getNodeParameter("resource", i);
        const operation =
          resource === "message" ? "sendTemplate" : this.getNodeParameter("operation", i);
        const params = readParams(this, operation, i);
        const rows = await runAndPresent(this, operation, params);
        if (!rows.length) continue;
        for (const row of rows) {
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

function phoneLabel(phone) {
  const name = phone.verified_name || "WhatsApp number";
  return phone.display_phone_number ? `${name} · ${phone.display_phone_number}` : name;
}

function templateHint(template) {
  const names = (template.variables || [])
    .map((variable) => (variable?.name ? `{{${variable.name}}}` : ""))
    .filter(Boolean);
  const bits = [];
  if (names.length) bits.push(names.join(", "));
  const format = String(template.header?.format || "").toUpperCase();
  if (
    template.header?.requiresMediaUrl &&
    ["IMAGE", "VIDEO", "DOCUMENT"].includes(format)
  ) {
    bits.push(`Header ${format.toLowerCase()} URL`);
  }
  if (template.requiresDynamicURLVariable) bits.push("Button link");
  if (template.requiresCopyCodeVariable) bits.push("Copy code");
  return bits.join(". ") || "No variables";
}

function mapperField(id, displayName) {
  return {
    id,
    displayName,
    required: false,
    defaultMatch: false,
    display: true,
    type: "string",
  };
}

function templateFieldList(template) {
  const fields = [];
  for (const variable of template.variables || []) {
    if (variable?.name) fields.push(mapperField(variable.name, variable.name));
  }
  const format = String(template.header?.format || "").toUpperCase();
  if (
    template.header?.requiresMediaUrl &&
    ["IMAGE", "VIDEO", "DOCUMENT"].includes(format)
  ) {
    fields.push(mapperField("headerMediaUrl", `Header ${format.toLowerCase()} URL`));
  }
  if (template.requiresDynamicURLVariable) {
    fields.push(mapperField("dynamicURLVariable", "Button link"));
  }
  if (template.requiresCopyCodeVariable) {
    fields.push(mapperField("copyCodeVariable", "Copy code"));
  }
  return fields;
}

async function labelOptions(context) {
  const response = await greentickRequest(context, "GET", "/labels");
  return (response?.data || [])
    .filter((label) => label.id && label.name)
    .map((label) => ({ name: label.name, value: label.id }));
}

async function attributeOptions(context) {
  const response = await greentickRequest(context, "GET", "/attributes");
  return (response?.data || [])
    .filter((attribute) => attribute.id && attribute.name)
    .map((attribute) => ({ name: attribute.name, value: attribute.id }));
}

function readParams(context, operation, index) {
  const value = (name, fallback = "") =>
    context.getNodeParameter(name, index, fallback);
  if (operation === "sendTemplate") {
    return {
      phoneNumberRef: value("phoneNumberRef"),
      to: value("to"),
      templateId: value("templateId"),
      templateFields: value("templateFields", {
        mappingMode: "defineBelow",
        value: null,
      }),
    };
  }
  if (operation === "createContact") {
    return {
      phoneNumber: value("phoneNumber"),
      firstName: value("firstName"),
      lastName: value("lastName"),
      notes: value("notes"),
      isBroadcastAllowed: value("isBroadcastAllowed"),
      labelAction: value("createLabelId") ? "replace" : "keep",
      labelId: value("createLabelId"),
      attributeAction: value("createAttributeId") ? "replace" : "keep",
      attributeId: value("createAttributeId"),
      attributeValue: value("createAttributeValue"),
    };
  }
  if (operation === "updateContact") {
    const broadcast = value("broadcastAction");
    return {
      phoneNumber: value("phoneNumber"),
      firstName: value("firstName"),
      lastName: value("lastName"),
      notes: value("notes"),
      isBroadcastAllowed: broadcast === "keep" ? "" : broadcast,
      labelAction: value("labelAction"),
      labelId: value("labelId"),
      attributeAction: value("attributeAction"),
      attributeId: value("attributeId"),
      attributeValue: value("attributeValue"),
    };
  }
  if (operation === "listContacts") {
    return {
      labelId: value("listLabelId"),
      returnAll: value("returnAll", false),
      page: value("page", 0),
      limit: value("limit", 200),
    };
  }
  if (operation === "createLabel") return { name: value("name") };
  if (operation === "updateLabel") {
    return { labelId: value("editLabelId"), name: value("name") };
  }
  if (operation === "deleteLabel") return { labelId: value("editLabelId") };
  if (operation === "createAttribute") return { name: value("attributeName") };
  if (operation === "updateAttribute") {
    return { attributeId: value("editAttributeId"), name: value("attributeName") };
  }
  if (operation === "deleteAttribute") return { attributeId: value("editAttributeId") };
  return {};
}

module.exports = { GreenTick };
