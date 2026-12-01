const {
  buildTemplateBody,
  contactFields,
  splitTemplateId,
  withoutIds,
} = require("../../lib/payload");

function apiBase(credentials) {
  return String(credentials.baseUrl || "https://api.greentick.ai").replace(
    /\/$/,
    "",
  );
}

function errorMessage(body, status) {
  if (body && typeof body === "object") {
    if (body.message) return String(body.message);
    if (body.error && body.error.message) return String(body.error.message);
  }
  if (typeof body === "string" && body.trim()) return body.trim();
  return `GreenTick request failed (${status || "error"})`;
}

async function greentickRequest(context, method, path, { body, qs } = {}) {
  const credentials = await context.getCredentials("greenTickApi");
  let response;
  try {
    response = await context.helpers.httpRequest({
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
      timeout: 30000,
      returnFullResponse: true,
      ignoreHttpStatusErrors: true,
    });
  } catch (error) {
    const data = error?.response?.data ?? error?.cause?.response?.data;
    const status = error?.response?.status ?? error?.statusCode;
    if (!data && /timeout|ETIMEDOUT|ECONNABORTED/i.test(String(error?.code || error?.message))) {
      throw new Error(`GreenTick did not respond within 30 seconds (${method} ${path}).`);
    }
    throw new Error(errorMessage(data, status));
  }
  const status = response?.statusCode;
  const payload = response && Object.prototype.hasOwnProperty.call(response, "body")
    ? response.body
    : response;
  if ((status && status >= 400) || (payload && payload.success === false)) {
    throw new Error(errorMessage(payload, status));
  }
  return payload;
}

function omitEmpty(query) {
  const qs = {};
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    qs[key] = value;
  }
  return qs;
}

function operationRequest(operation, input) {
  if (operation === "sendTemplate") {
    return { method: "POST", path: "/messages", body: buildTemplateBody(input) };
  }
  if (operation === "createContact") {
    return {
      method: "POST",
      path: "/contacts",
      body: contactFields(
        {
          ...input,
          isBroadcastAllowed:
            input.isBroadcastAllowed === undefined || input.isBroadcastAllowed === ""
              ? "true"
              : input.isBroadcastAllowed,
        },
        { includePhone: true },
      ),
    };
  }
  if (operation === "listContacts") {
    return {
      method: "GET",
      path: "/contacts",
      qs: omitEmpty({
        labelIds: input.labelId,
        page: input.page ?? 0,
        limit: input.limit || 200,
      }),
    };
  }
  if (operation === "createLabel") {
    return { method: "POST", path: "/labels", body: { name: input.name } };
  }
  if (operation === "updateLabel") {
    return {
      method: "PATCH",
      path: `/labels/${input.labelId}`,
      body: { name: input.name },
    };
  }
  if (operation === "deleteLabel") {
    return { method: "DELETE", path: `/labels/${input.labelId}` };
  }
  if (operation === "createAttribute") {
    return { method: "POST", path: "/attributes", body: { name: input.name } };
  }
  if (operation === "updateAttribute") {
    return {
      method: "PATCH",
      path: `/attributes/${input.attributeId}`,
      body: { name: input.name },
    };
  }
  if (operation === "deleteAttribute") {
    return { method: "DELETE", path: `/attributes/${input.attributeId}` };
  }
  throw new Error(`Unknown GreenTick operation: ${operation}`);
}

function dataRows(operation, response) {
  const data = response?.data;
  if (operation === "listContacts") {
    return Array.isArray(data) ? data : [];
  }
  if (data && Array.isArray(data.contacts)) return data.contacts;
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") return [data];
  return [response || { success: true }];
}

function presentContact(row, names) {
  const source = row && typeof row === "object" ? row : {};
  const labels = Array.isArray(source.labels)
    ? source.labels
        .map((item) => {
          if (item && typeof item === "object") {
            return item.name || names.labels.get(String(item.id)) || "";
          }
          return names.labels.get(String(item)) || "";
        })
        .filter(Boolean)
    : [];
  const attributes = Array.isArray(source.attributes)
    ? source.attributes
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const name = item.name || names.attributes.get(String(item.id)) || "";
          const value = item.value ?? "";
          if (!name && value === "") return null;
          return { name, value };
        })
        .filter(Boolean)
    : [];
  const cleaned = withoutIds(source);
  delete cleaned.labels;
  delete cleaned.attributes;
  if (labels.length) cleaned.labels = labels;
  if (attributes.length) cleaned.attributes = attributes;
  return cleaned;
}

async function nameMaps(context) {
  const [labels, attributes] = await Promise.all([
    greentickRequest(context, "GET", "/labels"),
    greentickRequest(context, "GET", "/attributes"),
  ]);
  return {
    labels: new Map(
      (labels?.data || [])
        .filter((item) => item?.id && item?.name)
        .map((item) => [String(item.id), item.name]),
    ),
    attributes: new Map(
      (attributes?.data || [])
        .filter((item) => item?.id && item?.name)
        .map((item) => [String(item.id), item.name]),
    ),
  };
}

async function lookupName(context, path, id) {
  if (!id) return "";
  const response = await greentickRequest(context, "GET", path);
  const match = (response?.data || []).find((item) => String(item.id) === String(id));
  return match?.name || "";
}

function resultItems(operation, response) {
  return dataRows(operation, response).map((row) => {
    const cleaned = withoutIds(row);
    if (Array.isArray(row?.labels)) delete cleaned.labels;
    if (Array.isArray(row?.attributes)) delete cleaned.attributes;
    return cleaned;
  });
}

async function runAndPresent(context, operation, input) {
  if (operation === "deleteLabel" || operation === "updateLabel") {
    input.resolvedName = input.name || (await lookupName(context, "/labels", input.labelId));
  }
  if (operation === "deleteAttribute" || operation === "updateAttribute") {
    input.resolvedName =
      input.name || (await lookupName(context, "/attributes", input.attributeId));
  }

  const response = await runOperation(context, operation, input);

  if (operation === "sendTemplate") {
    const selected = splitTemplateId(input.templateId);
    return [
      {
        status: "Success",
        to: String(input.to || ""),
        template: selected.name,
        language: selected.language,
      },
    ];
  }
  if (
    operation === "createLabel" ||
    operation === "updateLabel" ||
    operation === "deleteLabel" ||
    operation === "createAttribute" ||
    operation === "updateAttribute" ||
    operation === "deleteAttribute"
  ) {
    const name = input.resolvedName || input.name || "";
    return [name ? { status: "Success", name } : { status: "Success" }];
  }
  if (
    operation === "listContacts" ||
    operation === "createContact" ||
    operation === "updateContact"
  ) {
    const names = await nameMaps(context);
    return dataRows(operation, response).map((row) => presentContact(row, names));
  }
  return dataRows(operation, response).map((row) => withoutIds(row));
}

async function runOperation(context, operation, input) {
  if (operation === "updateContact") {
    const found = await greentickRequest(context, "GET", "/contacts", {
      qs: { search: input.phoneNumber, limit: 20 },
    });
    const contact = (found?.data || [])[0];
    if (!contact?.id) {
      throw new Error("No GreenTick contact matched that phone number.");
    }
    const response = await greentickRequest(context, "PATCH", "/contacts", {
      body: { id: contact.id, ...contactFields(input, { includePhone: false }) },
    });
    return response;
  }

  if (operation === "listContacts" && input.returnAll) {
    return listAllContacts(context, input);
  }

  const request = operationRequest(operation, input);
  return greentickRequest(context, request.method, request.path, {
    body: request.body,
    qs: request.qs,
  });
}

const PAGE_SIZE = 1000;
const MAX_PAGES = 500;

// GET /v1/contacts caps a page at 2000 and reports `total`, so walk the pages until done.
async function listAllContacts(context, input) {
  const all = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const request = operationRequest("listContacts", { ...input, page, limit: PAGE_SIZE });
    const response = await greentickRequest(context, request.method, request.path, {
      qs: request.qs,
    });
    const rows = Array.isArray(response?.data) ? response.data : [];
    all.push(...rows);
    const total = Number(response?.total);
    if (rows.length < PAGE_SIZE) break;
    if (Number.isFinite(total) && all.length >= total) break;
  }
  return { success: true, data: all, total: all.length };
}

module.exports = {
  apiBase,
  listAllContacts,
  greentickRequest,
  operationRequest,
  resultItems,
  runOperation,
  runAndPresent,
};
