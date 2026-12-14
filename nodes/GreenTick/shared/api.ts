import {
	NodeApiError,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type IHookFunctions,
	type IHttpRequestMethods,
	type IHttpRequestOptions,
	type ILoadOptionsFunctions,
	type JsonObject,
} from 'n8n-workflow';

import { buildTemplateBody, contactFields, splitTemplateId, withoutIds } from './payload';

type GreenTickContext = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export interface GreenTickResponse extends IDataObject {
	success?: boolean;
	total?: number;
}

interface GreenTickRequest {
	method: IHttpRequestMethods;
	path: string;
	body?: IDataObject;
	qs?: IDataObject;
}

interface NameMaps {
	labels: Map<string, string>;
	attributes: Map<string, string>;
}

const REQUEST_TIMEOUT_MS = 30000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 500;

function errorMessage(body: unknown, status?: number | string): string {
	if (body && typeof body === 'object') {
		const { message, error } = body as { message?: unknown; error?: { message?: unknown } };
		if (message) return String(message);
		if (error?.message) return String(error.message);
	}
	if (typeof body === 'string' && body.trim()) return body.trim();
	return `GreenTick request failed (${status || 'error'})`;
}

function isTimeout(error: unknown): boolean {
	const seen = [error, (error as { cause?: unknown })?.cause];
	return seen.some((item) => {
		const { code, message } = (item ?? {}) as { code?: string; message?: string };
		return /timeout|timed out|ETIMEDOUT|ECONNABORTED/i.test(`${code ?? ''} ${message ?? ''}`);
	});
}

export async function greentickRequest(
	context: GreenTickContext,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs }: { body?: IDataObject; qs?: IDataObject } = {},
): Promise<GreenTickResponse> {
	const credentials = await context.getCredentials('greenTickApi');
	const baseUrl = String(credentials.baseUrl || 'https://api.greentick.ai').replace(/\/$/, '');
	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}/v1${path}`,
		headers: { Accept: 'application/json', 'User-Agent': 'GreenTick-n8n/1.0' },
		body,
		qs,
		json: true,
		timeout: REQUEST_TIMEOUT_MS,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};

	let response: { statusCode?: number; body?: unknown };
	try {
		response = await context.helpers.httpRequestWithAuthentication.call(
			context,
			'greenTickApi',
			options,
		);
	} catch (error) {
		// NodeApiError swaps in its own text when it sees a network error code, so pass only the message.
		const message = isTimeout(error)
			? `GreenTick did not respond within 30 seconds (${method} ${path}).`
			: `Could not reach GreenTick: ${(error as Error).message}`;
		throw new NodeApiError(context.getNode(), { message }, { message });
	}

	const status = response.statusCode;
	const payload = response.body as GreenTickResponse;
	if ((status && status >= 400) || payload?.success === false) {
		throw new NodeApiError(context.getNode(), (payload || {}) as JsonObject, {
			message: errorMessage(payload, status),
			httpCode: status ? String(status) : undefined,
		});
	}
	return payload;
}

/** The `data` array of a GreenTick list response, or an empty array. */
export function listOf(response: GreenTickResponse | undefined): IDataObject[] {
	return Array.isArray(response?.data) ? (response.data as IDataObject[]) : [];
}

function omitEmpty(query: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(query).filter(
			([, value]) => value !== undefined && value !== null && value !== '',
		),
	);
}

export function operationRequest(operation: string, input: IDataObject): GreenTickRequest {
	switch (operation) {
		case 'sendTemplate':
			return { method: 'POST', path: '/messages', body: buildTemplateBody(input) };
		case 'createContact':
			return {
				method: 'POST',
				path: '/contacts',
				body: contactFields(
					{
						...input,
						isBroadcastAllowed:
							input.isBroadcastAllowed === '' ? 'true' : (input.isBroadcastAllowed ?? 'true'),
					},
					{ includePhone: true },
				),
			};
		case 'listContacts':
			return {
				method: 'GET',
				path: '/contacts',
				qs: omitEmpty({
					labelIds: input.labelId,
					page: input.page ?? 0,
					limit: input.limit || 50,
				}),
			};
		case 'createLabel':
			return { method: 'POST', path: '/labels', body: { name: input.name } };
		case 'updateLabel':
			return { method: 'PATCH', path: `/labels/${input.labelId}`, body: { name: input.name } };
		case 'deleteLabel':
			return { method: 'DELETE', path: `/labels/${input.labelId}` };
		case 'createAttribute':
			return { method: 'POST', path: '/attributes', body: { name: input.name } };
		case 'updateAttribute':
			return {
				method: 'PATCH',
				path: `/attributes/${input.attributeId}`,
				body: { name: input.name },
			};
		case 'deleteAttribute':
			return { method: 'DELETE', path: `/attributes/${input.attributeId}` };
		default:
			throw new Error(`Unknown GreenTick operation: ${operation}`);
	}
}

/**
 * GET /v1/contacts caps a page at 2000 and reports `total`, so walk the pages until done,
 * or until `max` contacts have been collected.
 */
export async function listAllContacts(
	context: GreenTickContext,
	input: IDataObject,
	max = Infinity,
): Promise<GreenTickResponse> {
	const all: IDataObject[] = [];
	const pageSize = Math.min(PAGE_SIZE, max);
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const { method, path, qs } = operationRequest('listContacts', {
			...input,
			page,
			limit: pageSize,
		});
		const response = await greentickRequest(context, method, path, { qs });
		const rows = listOf(response);
		for (const row of rows) all.push(row);
		const total = Number(response?.total);
		if (all.length >= max || rows.length < pageSize) break;
		if (Number.isFinite(total) && all.length >= total) break;
	}
	const data = all.slice(0, max);
	return { success: true, data, total: data.length };
}

async function updateContact(
	context: GreenTickContext,
	input: IDataObject,
): Promise<GreenTickResponse> {
	const found = await greentickRequest(context, 'GET', '/contacts', {
		qs: { search: input.phoneNumber, limit: 20 },
	});
	const contact = listOf(found)[0];
	if (!contact?.id) {
		throw new NodeOperationError(
			context.getNode(),
			'No GreenTick contact matched that phone number.',
		);
	}
	return await greentickRequest(context, 'PATCH', '/contacts', {
		body: { id: contact.id, ...contactFields(input, { includePhone: false }) },
	});
}

async function runOperation(
	context: GreenTickContext,
	operation: string,
	input: IDataObject,
): Promise<GreenTickResponse> {
	if (operation === 'updateContact') return await updateContact(context, input);
	if (operation === 'listContacts') {
		const max = input.returnAll ? Infinity : Math.max(1, Number(input.limit) || 50);
		return await listAllContacts(context, input, max);
	}
	const { method, path, body, qs } = operationRequest(operation, input);
	return await greentickRequest(context, method, path, { body, qs });
}

function contactRows(operation: string, response: GreenTickResponse): IDataObject[] {
	const data = response?.data as IDataObject | IDataObject[] | undefined;
	if (operation === 'listContacts') return listOf(response);
	if (Array.isArray(data)) return data;
	if (data && Array.isArray(data.contacts)) return data.contacts as IDataObject[];
	if (data && typeof data === 'object') return [data];
	return [response || { success: true }];
}

export function presentContact(row: IDataObject, names: NameMaps): IDataObject {
	const cleaned = withoutIds(row);
	delete cleaned.labels;
	delete cleaned.attributes;

	if (Array.isArray(row.labels)) {
		const labels = (row.labels as Array<IDataObject | string>)
			.map((item) =>
				item && typeof item === 'object'
					? item.name || names.labels.get(String(item.id)) || ''
					: names.labels.get(String(item)) || '',
			)
			.filter(Boolean) as string[];
		if (labels.length) cleaned.labels = labels;
	}
	if (Array.isArray(row.attributes)) {
		const attributes = (row.attributes as IDataObject[])
			.filter((item) => item && typeof item === 'object')
			.map((item) => ({
				name: item.name || names.attributes.get(String(item.id)) || '',
				value: item.value ?? '',
			}))
			.filter((item) => item.name || item.value !== '');
		if (attributes.length) cleaned.attributes = attributes;
	}
	return cleaned;
}

function nameMap(response: GreenTickResponse): Map<string, string> {
	return new Map(
		listOf(response)
			.filter((item) => item?.id && item?.name)
			.map((item) => [String(item.id), String(item.name)]),
	);
}

async function nameMaps(context: GreenTickContext): Promise<NameMaps> {
	const [labels, attributes] = await Promise.all([
		greentickRequest(context, 'GET', '/labels'),
		greentickRequest(context, 'GET', '/attributes'),
	]);
	return { labels: nameMap(labels), attributes: nameMap(attributes) };
}

/** Runs one operation and returns the rows n8n shows, without GreenTick's internal ids. */
export async function runAndPresent(
	context: GreenTickContext,
	operation: string,
	input: IDataObject,
): Promise<IDataObject[]> {
	if (operation.endsWith('Contact') || operation === 'listContacts') {
		const response = await runOperation(context, operation, input);
		const names = await nameMaps(context);
		return contactRows(operation, response).map((row) => presentContact(row, names));
	}

	if (operation === 'sendTemplate') {
		await runOperation(context, operation, input);
		const { name, language } = splitTemplateId(input.templateId);
		return [{ status: 'Success', to: String(input.to || ''), template: name, language }];
	}

	// Labels and attributes. A delete only has the id, so look the name up before it is gone.
	let name = input.name;
	const needsName = !name && !operation.startsWith('create');
	if (needsName && operation.endsWith('Label')) {
		name = nameMap(await greentickRequest(context, 'GET', '/labels')).get(String(input.labelId));
	} else if (needsName) {
		name = nameMap(await greentickRequest(context, 'GET', '/attributes')).get(
			String(input.attributeId),
		);
	}
	await runOperation(context, operation, input);
	return [name ? { status: 'Success', name } : { status: 'Success' }];
}
