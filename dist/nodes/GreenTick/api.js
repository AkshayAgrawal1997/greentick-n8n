const { buildTemplateBody } = require("../../lib/payload");

function apiBase(credentials) {
  return String(credentials.baseUrl || "https://backend.greentick.ai").replace(
    /\/$/,
    "",
  );
}

async function greentickRequest(context, method, path, { body, qs } = {}) {
  const credentials = await context.getCredentials("greenTickApi");
  const response = await context.helpers.httpRequest({
    method,
    url: `${apiBase(credentials)}/v1${path}`,
    headers: {
      Authorization: `Bearer ${credentials.apiKey}`,
      Accept: "application/json",
      "User-Agent": "GreenTick-n8n/1.0",
    },
    body,
    qs,
    json: true,
  });
  if (response && response.success === false) {
    throw new Error(response.message || "GreenTick request failed");
  }
  return response;
}

function operationRequest(operation, input) {
  if (operation === "sendTemplate") {
    return { method: "POST", path: "/messages", body: buildTemplateBody(input) };
  }
  if (operation === "sendText") {
    return {
      method: "POST",
      path: "/messages",
      body: {
        to: input.to,
        type: "text",
        phoneNumberRef: input.phoneNumberRef,
        text: input.text,
      },
    };
  }
  if (operation === "createContact") {
    return {
      method: "POST",
      path: "/contacts",
      body: {
        phoneNumber: input.phoneNumber,
        firstName: input.firstName || "",
        lastName: input.lastName || "",
        notes: input.notes || "",
      },
    };
  }
  if (operation === "findContact") {
    return {
      method: "GET",
      path: "/contacts",
      qs: { search: input.search, limit: 10 },
    };
  }
  throw new Error(`Unknown GreenTick operation: ${operation}`);
}

function resultItems(operation, response) {
  if (operation === "findContact") {
    const contacts = response?.data || [];
    return contacts.length ? contacts : [];
  }
  if (operation === "createContact") {
    const contact = response?.data?.contacts?.[0] || response?.data;
    return contact ? [contact] : [];
  }
  return [response?.data || response];
}

module.exports = {
  apiBase,
  greentickRequest,
  operationRequest,
  resultItems,
};
