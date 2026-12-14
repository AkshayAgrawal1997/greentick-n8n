import {
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type ResourceMapperFields,
} from 'n8n-workflow';

import { greentickRequest, listOf, runAndPresent } from './shared/api';
import { idNameOptions, phoneLabel, templateFieldList, templateHint } from './shared/options';
import { readParams, REMOVE_ALL } from './shared/params';
import { splitTemplateId } from './shared/payload';

export class GreenTick implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'GreenTick',
		name: 'greenTick',
		icon: { light: 'file:../../icons/greentick.svg', dark: 'file:../../icons/greentick.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle:
			'={{$parameter["resource"] === "message" ? "Send a message" : $parameter["operation"]}}',
		description: 'Send WhatsApp messages and manage GreenTick contacts, labels, and attributes',
		defaults: { name: 'GreenTick' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'greenTickApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Message', value: 'message' },
					{ name: 'Contact', value: 'contact' },
					{ name: 'Label', value: 'label' },
					{ name: 'Attribute', value: 'attribute' },
				],
				default: 'message',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['message'] } },
				options: [
					{
						name: 'Send Template',
						value: 'sendTemplate',
						description: 'Send an approved WhatsApp template',
						action: 'Send a template message',
					},
				],
				default: 'sendTemplate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['contact'] } },
				options: [
					{
						name: 'Create',
						value: 'createContact',
						description: 'Add a customer to the GreenTick contact book',
						action: 'Create a contact',
					},
					{
						name: 'Update',
						value: 'updateContact',
						description: 'Find a contact by phone number and update the fields you fill in',
						action: 'Update a contact',
					},
					{
						name: 'List',
						value: 'listContacts',
						description: 'List contacts, optionally filtered by one label',
						action: 'List contacts',
					},
				],
				default: 'createContact',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['label'] } },
				options: [
					{ name: 'Create', value: 'createLabel', action: 'Create a label' },
					{ name: 'Update', value: 'updateLabel', action: 'Update a label' },
					{ name: 'Delete', value: 'deleteLabel', action: 'Delete a label' },
				],
				default: 'createLabel',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['attribute'] } },
				options: [
					{ name: 'Create', value: 'createAttribute', action: 'Create an attribute' },
					{ name: 'Update', value: 'updateAttribute', action: 'Update an attribute' },
					{ name: 'Delete', value: 'deleteAttribute', action: 'Delete an attribute' },
				],
				default: 'createAttribute',
			},
			{
				displayName: 'WhatsApp Number Name or ID',
				name: 'phoneNumberRef',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPhoneNumbers' },
				default: '',
				required: true,
				description:
					'The GreenTick number that sends the message. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				displayOptions: { show: { resource: ['message'] } },
			},
			{
				displayName: 'To',
				name: 'to',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['message'] } },
				description: 'Customer phone with country code. Example: 919876543210.',
			},
			{
				displayName: 'Template Name or ID',
				name: 'templateId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getTemplates' },
				default: '',
				required: true,
				description:
					'Approved template with named variables. The fields below match that template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				displayOptions: { show: { resource: ['message'] } },
			},
			{
				displayName: 'Template Fields',
				name: 'templateFields',
				type: 'resourceMapper',
				default: { mappingMode: 'defineBelow', value: null },
				required: true,
				displayOptions: { show: { resource: ['message'] }, hide: { templateId: [''] } },
				typeOptions: {
					loadOptionsDependsOn: ['templateId'],
					resourceMapper: {
						resourceMapperMethod: 'getTemplateFields',
						mode: 'add',
						fieldWords: { singular: 'field', plural: 'fields' },
						addAllFields: true,
					},
				},
			},
			{
				displayName: 'Phone Number',
				name: 'phoneNumber',
				type: 'string',
				required: true,
				default: '',
				displayOptions: {
					show: { resource: ['contact'], operation: ['createContact', 'updateContact'] },
				},
				description: 'Digits including the country code. Example: 919876543210.',
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['contact'], operation: ['createContact'] } },
				options: [
					{
						displayName: 'Allow Broadcasts',
						name: 'isBroadcastAllowed',
						type: 'boolean',
						default: true,
						description: 'Whether the contact can receive broadcasts. On by default.',
					},
					{
						displayName: 'Attribute Name or ID',
						name: 'attributeId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getAttributes' },
						default: '',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{
						displayName: 'Attribute Value',
						name: 'attributeValue',
						type: 'string',
						default: '',
						description: 'Value for the selected attribute',
					},
					{ displayName: 'First Name', name: 'firstName', type: 'string', default: '' },
					{
						displayName: 'Label Name or ID',
						name: 'labelId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getLabels' },
						default: '',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{ displayName: 'Last Name', name: 'lastName', type: 'string', default: '' },
					{
						displayName: 'Notes',
						name: 'notes',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
					},
				],
			},
			{
				displayName: 'Update Fields',
				name: 'updateFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['contact'], operation: ['updateContact'] } },
				description: 'Only the fields you add are changed',
				options: [
					{
						displayName: 'Allow Broadcasts',
						name: 'isBroadcastAllowed',
						type: 'boolean',
						default: true,
						description: 'Whether the contact can receive broadcasts',
					},
					{
						displayName: 'Attribute Name or ID',
						name: 'attributeId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getAttributesOrRemove' },
						default: '',
						description:
							'Sets the contact to this one attribute. Choose Remove All Attributes to clear them. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Attribute Value',
						name: 'attributeValue',
						type: 'string',
						default: '',
						description: 'Value for the selected attribute',
					},
					{ displayName: 'First Name', name: 'firstName', type: 'string', default: '' },
					{
						displayName: 'Label Name or ID',
						name: 'labelId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getLabelsOrRemove' },
						default: '',
						description:
							'Sets the contact to this one label. Choose Remove All Labels to clear them. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{ displayName: 'Last Name', name: 'lastName', type: 'string', default: '' },
					{
						displayName: 'Notes',
						name: 'notes',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
					},
				],
			},
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: true,
				displayOptions: { show: { resource: ['contact'], operation: ['listContacts'] } },
				description: 'Whether to return all results or only up to a given limit',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 50,
				displayOptions: {
					show: { resource: ['contact'], operation: ['listContacts'], returnAll: [false] },
				},
				description: 'Max number of results to return',
			},
			{
				displayName: 'Filters',
				name: 'filters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['contact'], operation: ['listContacts'] } },
				options: [
					{
						displayName: 'Label Name or ID',
						name: 'labelId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getLabels' },
						default: '',
						description:
							'Return only contacts with this label. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
				],
			},
			{
				displayName: 'Label Name',
				name: 'name',
				type: 'string',
				required: true,
				default: '',
				displayOptions: {
					show: { resource: ['label'], operation: ['createLabel', 'updateLabel'] },
				},
			},
			{
				displayName: 'Label Name or ID',
				name: 'editLabelId',
				type: 'options',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				typeOptions: { loadOptionsMethod: 'getLabels' },
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['label'], operation: ['updateLabel', 'deleteLabel'] },
				},
			},
			{
				displayName: 'Attribute Name',
				name: 'attributeName',
				type: 'string',
				required: true,
				default: '',
				displayOptions: {
					show: { resource: ['attribute'], operation: ['createAttribute', 'updateAttribute'] },
				},
			},
			{
				displayName: 'Attribute Name or ID',
				name: 'editAttributeId',
				type: 'options',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				typeOptions: { loadOptionsMethod: 'getAttributes' },
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['attribute'], operation: ['updateAttribute', 'deleteAttribute'] },
				},
			},
		],
		usableAsTool: true,
	};

	methods = {
		loadOptions: {
			async getPhoneNumbers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await greentickRequest(this, 'GET', '/phone-numbers');
				return listOf(response)
					.filter((phone) => phone.ref)
					.map((phone) => ({ name: phoneLabel(phone), value: String(phone.ref) }));
			},
			async getTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await greentickRequest(this, 'GET', '/templates', {
					qs: { status: 'APPROVED' },
				});
				return listOf(response)
					.filter((template) => template.name && template.language)
					.filter((template) => String(template.parameterFormat || '').toUpperCase() === 'NAMED')
					.map((template) => ({
						name: `${template.name} (${template.language})`,
						value: `${template.name}::${template.language}`,
						description: templateHint(template),
					}));
			},
			async getLabels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return idNameOptions(await greentickRequest(this, 'GET', '/labels'));
			},
			async getAttributes(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return idNameOptions(await greentickRequest(this, 'GET', '/attributes'));
			},
			async getLabelsOrRemove(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const labels = idNameOptions(await greentickRequest(this, 'GET', '/labels'));
				return [{ name: 'Remove All Labels', value: REMOVE_ALL }, ...labels];
			},
			async getAttributesOrRemove(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const attributes = idNameOptions(await greentickRequest(this, 'GET', '/attributes'));
				return [{ name: 'Remove All Attributes', value: REMOVE_ALL }, ...attributes];
			},
		},
		resourceMapping: {
			async getTemplateFields(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
				const { name, language } = splitTemplateId(this.getCurrentNodeParameter('templateId'));
				if (!name || !language) {
					return { fields: [], emptyFieldsNotice: 'Select a template first.' };
				}
				const response = await greentickRequest(this, 'GET', '/templates', {
					qs: { status: 'APPROVED', name, language },
				});
				const template = listOf(response).find(
					(item) => item.name === name && item.language === language,
				);
				if (!template) {
					return { fields: [], emptyFieldsNotice: 'That template was not found.' };
				}
				const fields = templateFieldList(template);
				return {
					fields,
					emptyFieldsNotice: fields.length ? undefined : 'This template has no variables.',
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i += 1) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation =
					resource === 'message'
						? 'sendTemplate'
						: (this.getNodeParameter('operation', i) as string);
				const rows: IDataObject[] = await runAndPresent(
					this,
					operation,
					readParams(this, operation, i),
				);
				for (const row of rows) {
					returnData.push({ json: row, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
