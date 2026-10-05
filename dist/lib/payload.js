function extractText(content) {
  const payload = content?.payload;
  if (!payload) return "";
  if (typeof payload === "string") return payload;
  return String(payload.body || payload.text || payload.caption || "");
}

function flattenEvent(payload) {
  const body = payload && typeof payload === "object" ? payload : {};
  const data = body.data && typeof body.data === "object" ? body.data : {};
  const content = data.content || null;

  return {
    id: body.id || data.messageId || data.wamid || null,
    eventType: body.type || "",
    created: body.created ?? null,
    metaWabaId: body.metaWabaId || null,
    messageId: data.messageId || null,
    wamid: data.wamid || null,
    conversationId: data.conversationId || null,
    direction: data.direction || null,
    messageType: data.type || content?.type || null,
    from: data.from || null,
    to: data.to || null,
    metaPhoneNumberId: data.metaPhoneNumberId || null,
    deliveryStatus: data.deliveryStatus || data.status || null,
    timestamp: data.timestamp || null,
    text: extractText(content),
    status: data.status || null,
    content,
  };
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

function buildTemplateBody(input) {
  const selected = splitTemplateId(input.templateId);
  const template = {
    name: selected.name,
    language: selected.language || String(input.language || ""),
  };
  const variables = variablesFromCollection(input.variables);
  if (Object.keys(variables).length) template.variables = variables;
  if (input.headerMediaUrl) template.headerMediaUrl = String(input.headerMediaUrl);
  if (input.dynamicURLVariable) {
    template.dynamicURLVariable = String(input.dynamicURLVariable);
  }
  if (input.copyCodeVariable) {
    template.copyCodeVariable = String(input.copyCodeVariable);
  }
  return {
    to: input.to,
    type: "template",
    phoneNumberRef: input.phoneNumberRef,
    template,
  };
}

module.exports = {
  extractText,
  flattenEvent,
  variablesFromCollection,
  splitTemplateId,
  buildTemplateBody,
};
