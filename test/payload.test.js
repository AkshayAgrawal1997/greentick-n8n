const test = require("node:test");
const assert = require("node:assert/strict");
const {
  flattenEvent,
  eventMatches,
  buildTemplateBody,
  contactFields,
} = require("../dist/nodes/GreenTick/shared/payload");
const {
  greentickRequest,
  operationRequest,
  presentContact,
  listAllContacts,
} = require("../dist/nodes/GreenTick/shared/api");
const { GreenTickTrigger } = require("../dist/nodes/GreenTick/GreenTickTrigger.node");

const node = { name: "GreenTick", type: "greenTick", typeVersion: 1, parameters: {} };

function contextWith(respond) {
  return {
    getCredentials: async () => ({ apiKey: "gt_live_test" }),
    getNode: () => node,
    helpers: {
      httpRequestWithAuthentication: async (credential, options) => {
        assert.equal(credential, "greenTickApi");
        return respond(options);
      },
    },
  };
}

test("flattens a GreenTick webhook for n8n", () => {
  const row = flattenEvent({
    id: "evt_1",
    type: "message.received",
    data: {
      type: "text",
      direction: "inbound",
      from: "919876543210",
      conversationId: "conv_1",
      content: { payload: { body: "Hello" } },
    },
  });
  assert.equal(row.event, "message.received");
  assert.equal(row.eventType, "message.received");
  assert.equal(row.text, "Hello");
  assert.equal(row.from, "919876543210");
  assert.equal(row.customerPhone, "919876543210");
  assert.equal(row.eventId, undefined);
  assert.equal(row.messageId, undefined);
  assert.equal(row.conversationId, undefined);
  assert.equal(
    row.liveChatUrl,
    "https://dashboard.greentick.ai/apps/live-chat?conversationId=conv_1",
  );
});

test("flattens a catalog order and a media message", () => {
  const order = flattenEvent({
    type: "order.received",
    data: {
      type: "order",
      messageId: "order_1",
      content: { payload: { catalog_id: "cat_1", product_items: [{ quantity: 2 }] } },
    },
  });
  assert.equal(order.text, "item x2");
  assert.equal(order.orderId, undefined);
  assert.equal(order.orderCatalogId, undefined);
  assert.equal(order.orderItems[0].quantity, 2);
  assert.equal(order.content.payload.catalog_id, undefined);

  const image = flattenEvent({
    type: "message.received",
    data: {
      type: "image",
      conversationId: "conv_9",
      content: { payload: { id: "media_1", mime_type: "image/jpeg" } },
    },
  });
  assert.match(image.text, /^View it in GreenTick:/);
  assert.equal(image.mediaId, undefined);
  assert.equal(image.content.payload.id, undefined);
  assert.equal(image.content.payload.mime_type, "image/jpeg");
});

test("drops events that do not match the trigger filters", () => {
  const payload = {
    type: "message.received",
    data: { type: "text", metaPhoneNumberId: "100" },
  };
  assert.equal(eventMatches(payload, { events: ["message.delivered"] }), false);
  assert.equal(
    eventMatches(payload, { events: ["message.received"], messageTypes: ["image"] }),
    false,
  );
  assert.equal(
    eventMatches(payload, {
      events: ["message.received"],
      phoneNumberId: "200",
    }),
    false,
  );
  assert.equal(eventMatches(payload, { events: ["message.received"] }), true);
});

test("builds a template send from n8n fields", () => {
  const body = buildTemplateBody({
    to: "919876543210",
    phoneNumberRef: "phone_1",
    templateId: "order_update::en_US",
    variables: { variable: [{ name: "customer_name", value: "Ada" }] },
  });
  assert.equal(body.template.name, "order_update");
  assert.equal(body.template.language, "en_US");
  assert.equal(body.template.variables.customer_name, "Ada");
});

test("builds template fields selected for that template", () => {
  const body = buildTemplateBody({
    to: "919876543210",
    phoneNumberRef: "phone_1",
    templateId: "order_update::en_US",
    templateFields: {
      mappingMode: "defineBelow",
      value: {
        customer_name: "Ada",
        headerMediaUrl: "https://cdn.example/header.jpg",
        copyCodeVariable: "",
      },
    },
  });
  assert.equal(body.template.variables.customer_name, "Ada");
  assert.equal(body.template.headerMediaUrl, "https://cdn.example/header.jpg");
  assert.equal(body.template.copyCodeVariable, undefined);
});

test("keeps blank contact fields off an update", () => {
  assert.deepEqual(
    contactFields(
      {
        firstName: "Ada",
        lastName: "",
        notes: "",
        isBroadcastAllowed: "",
        labelAction: "keep",
        attributeAction: "remove",
      },
      { includePhone: false },
    ),
    { firstName: "Ada", attributes: [{ id: "__none__" }] },
  );
});

test("maps listed contact results", () => {
  assert.throws(() => operationRequest("findContact", { search: "9198" }), /Unknown/);
  const names = { labels: new Map([["lab_1", "Lead"]]), attributes: new Map() };
  const row = presentContact({ id: "c1", phoneNumber: "9198", labels: ["lab_1", "lab_2"] }, names);
  assert.deepEqual(row, { phoneNumber: "9198", labels: ["Lead"] });
});

test("plans label, attribute, and list requests", () => {
  assert.equal(operationRequest("deleteLabel", { labelId: "lab_1" }).path, "/labels/lab_1");
  assert.equal(
    operationRequest("updateAttribute", { attributeId: "attr_1", name: "City" }).method,
    "PATCH",
  );
  const listed = operationRequest("listContacts", { labelId: "", page: 0, limit: 200 });
  assert.equal(listed.qs.labelIds, undefined);
  assert.equal(listed.qs.page, 0);
  const created = operationRequest("createContact", {
    phoneNumber: "919876543210",
    firstName: "Ada",
    isBroadcastAllowed: "true",
    labelAction: "keep",
    attributeAction: "keep",
  });
  assert.equal(created.body.phoneNumber, "919876543210");
  assert.equal(created.body.isBroadcastAllowed, true);
  assert.equal(created.body.labels, undefined);
});

test("list all contacts walks every page until total is reached", async () => {
  const contacts = Array.from({ length: 2345 }, (_, i) => ({ id: String(i) }));
  const calls = [];
  const context = contextWith(({ qs }) => {
    calls.push(qs);
    const start = qs.page * qs.limit;
    return {
      statusCode: 200,
      body: {
        success: true,
        data: contacts.slice(start, start + qs.limit),
        total: contacts.length,
      },
    };
  });
  const result = await listAllContacts(context, { labelId: "vvip" });
  assert.equal(result.data.length, 2345);
  assert.deepEqual(
    calls.map((qs) => [qs.page, qs.limit, qs.labelIds]),
    [[0, 1000, "vvip"], [1, 1000, "vvip"], [2, 1000, "vvip"]],
  );
});

test("shows GreenTick's own error message", async () => {
  const rejected = contextWith(() => ({
    statusCode: 400,
    body: { success: false, message: "Phone number is invalid" },
  }));
  await assert.rejects(greentickRequest(rejected, "GET", "/labels"), {
    name: "NodeApiError",
    message: "Phone number is invalid",
  });

  const timedOut = contextWith(() => {
    throw Object.assign(new Error("timeout of 30000ms exceeded"), { code: "ECONNABORTED" });
  });
  await assert.rejects(greentickRequest(timedOut, "GET", "/labels"), {
    message: "GreenTick did not respond within 30 seconds (GET /labels).",
  });
});

test("the trigger starts a workflow only for matching events", async () => {
  const run = (events) =>
    new GreenTickTrigger().webhook.call({
      getBodyData: () => ({
        type: "message.received",
        data: { type: "text", content: { payload: { body: "Hello" } } },
      }),
      getNodeParameter: (name, fallback) => (name === "events" ? events : fallback),
      helpers: { returnJsonArray: (item) => [{ json: item }] },
    });
  assert.deepEqual(await run(["message.read"]), {});
  assert.equal((await run(["message.received"])).workflowData[0][0].json.text, "Hello");
});

test("reads contact fields from the Additional Fields and Update Fields collections", () => {
  const { readParams, REMOVE_ALL } = require("../dist/nodes/GreenTick/shared/params");
  const read = (operation, params) =>
    readParams({ getNodeParameter: (name, _i, fallback) => params[name] ?? fallback }, operation, 0);

  const created = operationRequest(
    "createContact",
    read("createContact", {
      phoneNumber: "919876543210",
      additionalFields: { firstName: "Ada", labelId: "lab_1", attributeId: "attr_1", attributeValue: "Pune" },
    }),
  ).body;
  assert.deepEqual(created, {
    phoneNumber: "919876543210",
    firstName: "Ada",
    isBroadcastAllowed: true,
    labels: ["lab_1"],
    attributes: [{ id: "attr_1", value: "Pune" }],
  });

  const updated = contactFields(
    read("updateContact", {
      phoneNumber: "919876543210",
      updateFields: { lastName: "Lovelace", isBroadcastAllowed: false, labelId: REMOVE_ALL },
    }),
    { includePhone: false },
  );
  assert.deepEqual(updated, { lastName: "Lovelace", isBroadcastAllowed: false, labels: ["__none__"] });
  assert.deepEqual(contactFields(read("updateContact", { phoneNumber: "91" }), { includePhone: false }), {});
});

test("list contacts stops at the limit", async () => {
  const contacts = Array.from({ length: 2345 }, (_, i) => ({ id: String(i) }));
  const calls = [];
  const context = contextWith(({ qs }) => {
    calls.push([qs.page, qs.limit]);
    const start = qs.page * qs.limit;
    return { statusCode: 200, body: { success: true, data: contacts.slice(start, start + qs.limit), total: 2345 } };
  });
  assert.equal((await listAllContacts(context, {}, 50)).data.length, 50);
  assert.deepEqual(calls, [[0, 50]]);
  calls.length = 0;
  assert.equal((await listAllContacts(context, {}, 1500)).data.length, 1500);
  assert.deepEqual(calls, [[0, 1000], [1, 1000]]);
});
