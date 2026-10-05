const test = require("node:test");
const assert = require("node:assert/strict");
const { flattenEvent, buildTemplateBody } = require("../dist/lib/payload");
const { operationRequest, resultItems } = require("../dist/nodes/GreenTick/api");

test("flattens a GreenTick webhook for n8n", () => {
  const row = flattenEvent({
    id: "evt_1",
    type: "message.received",
    data: {
      type: "text",
      from: "919876543210",
      content: { payload: { body: "Hello" } },
    },
  });
  assert.equal(row.eventType, "message.received");
  assert.equal(row.text, "Hello");
  assert.equal(row.from, "919876543210");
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

test("maps contact search results", () => {
  const request = operationRequest("findContact", { search: "9198" });
  assert.equal(request.path, "/contacts");
  assert.equal(request.qs.search, "9198");
  const rows = resultItems("findContact", {
    data: [{ id: "c1", phoneNumber: "9198" }],
  });
  assert.equal(rows[0].id, "c1");
});
