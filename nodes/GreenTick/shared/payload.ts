import type { IDataObject } from 'n8n-workflow';

const MEDIA_TYPES = ['image', 'video', 'document', 'audio', 'sticker'];
const EXTRA_TEMPLATE_FIELDS = ['headerMediaUrl', 'dynamicURLVariable', 'copyCodeVariable'];

export interface EventFilters {
	events?: string[];
	messageTypes?: string[];
	phoneNumberId?: string;
}

/** Returns the value when it is a plain object, otherwise an empty object. */
function asObject(value: unknown): IDataObject {
	return value && typeof value === 'object' ? (value as IDataObject) : {};
}

export function liveChatUrl(conversationId: unknown): string {
	const id = String(conversationId || '').trim();
	if (!id) return '';
	return `https://dashboard.greentick.ai/apps/live-chat?conversationId=${id}`;
}

function payloadOf(data: IDataObject): IDataObject {
	return asObject(asObject(data.content).payload);
}

function isInternalIdKey(key: string): boolean {
	if (['id', '_id', 'wamid', 'ref', 'phoneNumberRef', 'signingSecret'].includes(key)) return true;
	return /Id$/.test(key) || /_id$/i.test(key);
}

export function withoutIds<T>(value: T): T {
	if (Array.isArray(value)) return value.map((item) => withoutIds(item)) as T;
	if (!value || typeof value !== 'object') return value;
	const out: IDataObject = {};
	for (const [key, raw] of Object.entries(value)) {
		if (isInternalIdKey(key)) continue;
		out[key] = withoutIds(raw);
	}
	return out as T;
}

function orderText(data: IDataObject): string {
	const items = payloadOf(data).product_items;
	if (!Array.isArray(items) || !items.length) return 'Catalog order';
	return items
		.map((raw) => {
			const item = asObject(raw);
			const name = String(item.name || item.title || 'item');
			return item.quantity ? `${name} x${String(item.quantity)}` : name;
		})
		.join(', ');
}

function eventText(data: IDataObject): string {
	const type = String(data.type || asObject(data.content).type || '');
	const payload = payloadOf(data);
	if (type === 'text') return String(payload.body || '');
	if (type === 'order') return orderText(data);
	if (MEDIA_TYPES.includes(type)) {
		const url = liveChatUrl(data.conversationId);
		return url ? `View it in GreenTick: ${url}` : '';
	}
	return String(payload.body || payload.caption || payload.text || '');
}

export function flattenEvent(payload: unknown): IDataObject {
	const body = asObject(payload);
	const data = asObject(body.data);
	const content = data.content || null;
	const message = payloadOf(data);
	const direction = data.direction || null;

	return {
		event: body.type || '',
		eventType: body.type || '',
		created: body.created ?? null,
		direction,
		messageType: data.type || asObject(content).type || null,
		customerPhone: direction === 'inbound' ? data.from || null : data.to || null,
		from: data.from || null,
		to: data.to || null,
		status: data.status || data.deliveryStatus || null,
		deliveryStatus: data.deliveryStatus || data.status || null,
		timestamp: data.timestamp || null,
		text: eventText(data),
		liveChatUrl: liveChatUrl(data.conversationId),
		replyTitle:
			asObject(message.button_reply).title ||
			asObject(message.list_reply).title ||
			message.text ||
			null,
		mediaMimeType: message.mime_type || null,
		fileName: message.filename || null,
		latitude: message.latitude ?? null,
		longitude: message.longitude ?? null,
		locationName: message.name || null,
		locationAddress: message.address || null,
		reactionEmoji: message.emoji || null,
		orderItems: Array.isArray(message.product_items) ? withoutIds(message.product_items) : null,
		content: content ? withoutIds(content) : null,
	};
}

export function eventMatches(payload: unknown, filters: EventFilters = {}): boolean {
	const body = asObject(payload);
	const data = asObject(body.data);
	const events = filters.events || [];
	const messageTypes = filters.messageTypes || [];
	const phoneNumberId = String(filters.phoneNumberId || '').trim();

	if (events.length && !events.includes(body.type as string)) return false;
	if (phoneNumberId && String(data.metaPhoneNumberId || '') !== phoneNumberId) return false;
	if (messageTypes.length) {
		const messageType = String(data.type || asObject(data.content).type || '');
		if (!messageTypes.includes(messageType)) return false;
	}
	return true;
}

function variablesFromCollection(variables: unknown): IDataObject {
	const rows = asObject(variables).variable;
	if (!Array.isArray(rows)) return {};
	const out: IDataObject = {};
	for (const raw of rows) {
		const row = asObject(raw);
		const name = String(row.name || '').trim();
		if (!name) continue;
		if (row.value === undefined || row.value === null || String(row.value) === '') continue;
		out[name] = String(row.value);
	}
	return out;
}

export function splitTemplateId(templateId: unknown): { name: string; language: string } {
	const value = String(templateId || '');
	const splitAt = value.indexOf('::');
	if (splitAt === -1) return { name: value, language: '' };
	return { name: value.slice(0, splitAt), language: value.slice(splitAt + 2) };
}

export function buildTemplateBody(input: IDataObject): IDataObject {
	const selected = splitTemplateId(input.templateId);
	const extras: IDataObject = {};
	const variables = variablesFromCollection(input.variables);

	for (const [key, raw] of Object.entries(asObject(asObject(input.templateFields).value))) {
		if (raw === undefined || raw === null || String(raw) === '') continue;
		if (EXTRA_TEMPLATE_FIELDS.includes(key)) extras[key] = String(raw);
		else variables[key] = String(raw);
	}

	const template: IDataObject = {
		name: selected.name,
		language: selected.language || String(input.language || ''),
	};
	if (Object.keys(variables).length) template.variables = variables;
	for (const key of EXTRA_TEMPLATE_FIELDS) {
		const value = extras[key] || input[key];
		if (value) template[key] = value;
	}
	return {
		to: input.to,
		type: 'template',
		phoneNumberRef: input.phoneNumberRef,
		template,
	};
}

function filled(value: unknown): boolean {
	return value !== undefined && value !== null && String(value).trim() !== '';
}

export function contactFields(
	input: IDataObject,
	{ includePhone }: { includePhone: boolean },
): IDataObject {
	const body: IDataObject = {};
	const textFields = ['firstName', 'lastName', 'notes'];
	if (includePhone) textFields.unshift('phoneNumber');
	for (const key of textFields) {
		if (filled(input[key])) body[key] = String(input[key]).trim();
	}

	if (input.isBroadcastAllowed === 'true' || input.isBroadcastAllowed === 'false') {
		body.isBroadcastAllowed = input.isBroadcastAllowed === 'true';
	} else if (typeof input.isBroadcastAllowed === 'boolean') {
		body.isBroadcastAllowed = input.isBroadcastAllowed;
	}

	// GreenTick clears a list when it receives the "__none__" id.
	if (input.labelAction === 'remove') {
		body.labels = ['__none__'];
	} else if (input.labelAction === 'replace' && filled(input.labelId)) {
		body.labels = [String(input.labelId)];
	}
	if (input.attributeAction === 'remove') {
		body.attributes = [{ id: '__none__' }];
	} else if (input.attributeAction === 'replace' && filled(input.attributeId)) {
		body.attributes = [
			{ id: String(input.attributeId), value: String(input.attributeValue || '') },
		];
	}
	return body;
}
