const MEDIA_TYPES = ["image", "video", "document", "audio", "sticker"];
const EXTRA_TEMPLATE_FIELDS = [
  "headerMediaUrl",
  "dynamicURLVariable",
  "copyCodeVariable",
];

function liveChatUrl(conversationId) {
  const id = String(conversationId || "").trim();
  if (!id) return "";
  return `https://dashboard.greentick.ai/apps/live-chat?conversationId=${id}`;
}

function payloadOf(data) {
  const payload = data?.content?.payload;
  return payload && typeof payload === "object" ? payload : {};
}

function isInternalIdKey(key) {
  const name = String(key || "");
  if (name === "id" || name === "_id" || name === "wamid" || name === "ref") return true;
  if (name === "phoneNumberRef" || name === "signingSecret") return true;
  return /Id$/.test(name) || /_id$/i.test(name);
}

function withoutIds(value) {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, raw] of Object.entries(value)) {
    if (isInternalIdKey(key)) continue;
    out[key] = withoutIds(raw);
  }
  return out;
}

function orderText(data) {
  const items = payloadOf(data).product_items;
  if (!Array.isArray(items) || !items.length) return "Catalog order";
  return items
    .map((item) => {
      const name = String(item?.name || item?.title || "item");
      const quantity = item?.quantity;
      return quantity ? `${name} x${quantity}` : name;
    })
    .join(", ");
}

function eventText(data) {
  const type = String(data?.type || data?.content?.type || "");
  const payload = payloadOf(data);
  if (type === "text") return String(payload.body || "");
  if (type === "order") return orderText(data);
  if (MEDIA_TYPES.includes(type)) {
    const url = liveChatUrl(data?.conversationId);
    return url ? `View it in GreenTick: ${url}` : "";
  }
  return String(payload.body || payload.caption || payload.text || "");
}

function flattenEvent(payload) {
  const body = payload && typeof payload === "object" ? payload : {};
  const data = body.data && typeof body.data === "object" ? body.data : {};
  const content = data.content || null;
  const messagePayload = payloadOf(data);
  const direction = data.direction || null;
  const conversationId = data.conversationId || null;

  return {
    event: body.type || "",
    eventType: body.type || "",
    created: body.created ?? null,
    direction,
    messageType: data.type || content?.type || null,
    customerPhone: direction === "inbound" ? data.from || null : data.to || null,
    from: data.from || null,
    to: data.to || null,
    status: data.status || data.deliveryStatus || null,
    deliveryStatus: data.deliveryStatus || data.status || null,
    timestamp: data.timestamp || null,
    text: eventText(data),
    liveChatUrl: liveChatUrl(conversationId),
    replyTitle:
      messagePayload.button_reply?.title ||
      messagePayload.list_reply?.title ||
      messagePayload.text ||
      null,
    mediaMimeType: messagePayload.mime_type || null,
    fileName: messagePayload.filename || null,
    latitude: messagePayload.latitude ?? null,
    longitude: messagePayload.longitude ?? null,
    locationName: messagePayload.name || null,
    locationAddress: messagePayload.address || null,
    reactionEmoji: messagePayload.emoji || null,
    orderItems: Array.isArray(messagePayload.product_items)
      ? withoutIds(messagePayload.product_items)
      : null,
    content: content ? withoutIds(content) : null,
  };
}

function eventMatches(payload, filters = {}) {
  const body = payload && typeof payload === "object" ? payload : {};
  const data = body.data && typeof body.data === "object" ? body.data : {};
  const events = filters.events || [];
  const messageTypes = filters.messageTypes || [];
  const phoneNumberId = String(filters.phoneNumberId || "").trim();

  if (events.length && !events.includes(body.type)) return false;
  if (phoneNumberId && String(data.metaPhoneNumberId || "") !== phoneNumberId) {
    return false;
  }
  if (messageTypes.length) {
    const messageType = String(data.type || data.content?.type || "");
    if (!messageTypes.includes(messageType)) return false;
  }
  return true;
}

function variablesFromCollection(variables) {
  const rows = variables?.variable;
  if (!Array.isArray(rows)) return {};
  const out = {};
  for (const row of rows) {
    const name = String(row?.name || "").trim();
    if (!name) continue;
    const value = row?.value;
    if (value === undefined || value === null || String(value) === "") continue;
    out[name] = String(value);
  }
  return out;
}

function splitTemplateId(templateId) {
  const value = String(templateId || "");
  const splitAt = value.indexOf("::");
  if (splitAt === -1) {
    return { name: value, language: "" };
  }
  return {
    name: value.slice(0, splitAt),
    language: value.slice(splitAt + 2),
  };
}

function templatePieces(input) {
  const mapped = input?.templateFields?.value;
  const extras = {};
  const variables = {};

  if (mapped && typeof mapped === "object") {
    for (const [key, raw] of Object.entries(mapped)) {
      if (raw === undefined || raw === null || String(raw) === "") continue;
      if (EXTRA_TEMPLATE_FIELDS.includes(key)) extras[key] = String(raw);
      else variables[key] = String(raw);
    }
  }

  const legacy = variablesFromCollection(input?.variables);
  return {
    variables: { ...legacy, ...variables },
    headerMediaUrl: extras.headerMediaUrl || input?.headerMediaUrl || "",
    dynamicURLVariable: extras.dynamicURLVariable || input?.dynamicURLVariable || "",
    copyCodeVariable: extras.copyCodeVariable || input?.copyCodeVariable || "",
  };
}

function buildTemplateBody(input) {
  const selected = splitTemplateId(input.templateId);
  const pieces = templatePieces(input);
  const template = {
    name: selected.name,
    language: selected.language || String(input.language || ""),
  };
  if (Object.keys(pieces.variables).length) template.variables = pieces.variables;
  if (pieces.headerMediaUrl) template.headerMediaUrl = pieces.headerMediaUrl;
  if (pieces.dynamicURLVariable) {
    template.dynamicURLVariable = pieces.dynamicURLVariable;
  }
  if (pieces.copyCodeVariable) template.copyCodeVariable = pieces.copyCodeVariable;
  return {
    to: input.to,
    type: "template",
    phoneNumberRef: input.phoneNumberRef,
    template,
  };
}

function filled(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function choiceList(action, selectedId) {
  if (action === "remove") return ["__none__"];
  if (action === "replace" && filled(selectedId)) return [String(selectedId)];
  return undefined;
}

function contactFields(input, { includePhone }) {
  const body = {};
  if (includePhone && filled(input.phoneNumber)) body.phoneNumber = String(input.phoneNumber).trim();
  if (filled(input.firstName)) body.firstName = String(input.firstName).trim();
  if (filled(input.lastName)) body.lastName = String(input.lastName).trim();
  if (filled(input.notes)) body.notes = String(input.notes).trim();
  if (input.isBroadcastAllowed === "true" || input.isBroadcastAllowed === "false") {
    body.isBroadcastAllowed = input.isBroadcastAllowed === "true";
  } else if (typeof input.isBroadcastAllowed === "boolean") {
    body.isBroadcastAllowed = input.isBroadcastAllowed;
  }
  const labels = choiceList(input.labelAction, input.labelId);
  if (labels) body.labels = labels;
  const attributes = choiceList(input.attributeAction, input.attributeId);
  if (attributes) {
    body.attributes =
      input.attributeAction === "remove"
        ? [{ id: "__none__" }]
        : [{ id: String(input.attributeId), value: String(input.attributeValue || "") }];
  }
  return body;
}

module.exports = {
  flattenEvent,
  eventMatches,
  variablesFromCollection,
  splitTemplateId,
  buildTemplateBody,
  contactFields,
  liveChatUrl,
  withoutIds,
};
