import type { IDataObject, INodePropertyOptions, ResourceMapperField } from 'n8n-workflow';

import { listOf, type GreenTickResponse } from './api';

export function phoneLabel(phone: IDataObject): string {
	const name = String(phone.verified_name || 'WhatsApp number');
	return phone.display_phone_number ? `${name} · ${phone.display_phone_number}` : name;
}

export function idNameOptions(response: GreenTickResponse): INodePropertyOptions[] {
	return listOf(response)
		.filter((item) => item.id && item.name)
		.map((item) => ({ name: String(item.name), value: String(item.id) }));
}

function variableNames(template: IDataObject): string[] {
	const variables = Array.isArray(template.variables) ? (template.variables as IDataObject[]) : [];
	return variables.filter((variable) => variable?.name).map((variable) => String(variable.name));
}

/** Returns "image", "video" or "document" when the template needs a header media URL. */
function headerMedia(template: IDataObject): string {
	const header = (template.header || {}) as IDataObject;
	const format = String(header.format || '').toLowerCase();
	return header.requiresMediaUrl && ['image', 'video', 'document'].includes(format) ? format : '';
}

export function templateHint(template: IDataObject): string {
	const bits: string[] = [];
	const names = variableNames(template);
	if (names.length) bits.push(names.map((name) => `{{${name}}}`).join(', '));
	const media = headerMedia(template);
	if (media) bits.push(`Header ${media} URL`);
	if (template.requiresDynamicURLVariable) bits.push('Button link');
	if (template.requiresCopyCodeVariable) bits.push('Copy code');
	return bits.join('. ') || 'No variables';
}

function mapperField(id: string, displayName: string): ResourceMapperField {
	return { id, displayName, required: false, defaultMatch: false, display: true, type: 'string' };
}

export function templateFieldList(template: IDataObject): ResourceMapperField[] {
	const fields = variableNames(template).map((name) => mapperField(name, name));
	const media = headerMedia(template);
	if (media) fields.push(mapperField('headerMediaUrl', `Header ${media} URL`));
	if (template.requiresDynamicURLVariable) {
		fields.push(mapperField('dynamicURLVariable', 'Button link'));
	}
	if (template.requiresCopyCodeVariable) fields.push(mapperField('copyCodeVariable', 'Copy code'));
	return fields;
}
