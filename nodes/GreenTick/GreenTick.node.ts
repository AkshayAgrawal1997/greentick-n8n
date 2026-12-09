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
import { readParams } from './shared/params';
import { splitTemplateId } from './shared/payload';

export class GreenTick implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'GreenTick',
		name: 'greenTick',
		icon: 'file:../../icons/greentick.svg',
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
				displayOptions: { show: { resource: ['message'] } },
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
				displayName: 'First Name',
				name: 'firstName',
				type: 'string',
				default: '',
				displayOptions: {
					show: { resource: ['contact'], operation: ['createContact', 'updateContact'] },
				},
				description: 'On update, leave blank to keep the current first name',
			},
			{
				displayName: 'Last Name',
				name: 'lastName',
				type: 'string',
				default: '',
				displayOptions: {
					show: { resource: ['contact'], operation: ['createContact', 'updateContact'] },
				},
				description: 'On update, leave blank to keep the current last name',
			},
			{
				displayName: 'Notes',
				name: 'notes',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				displayOptions: {
					show: { resource: ['contact'], operation: ['createContact', 'updateContact'] },
				},
				description: 'On update, leave blank to keep the current notes',
			},
			{
				displayName: 'Allow Broadcasts',
				name: 'isBroadcastAllowed',
				type: 'options',
				options: [
					{ name: 'Yes', value: 'true' },
					{ name: 'No', value: 'false' },
				],
				default: 'true',
				displayOptions: { show: { resource: ['contact'], operation: ['createContact'] } },
			},
			{
				displayName: 'Allow Broadcasts',
				name: 'broadcastAction',
				type: 'options',
				options: [
					{ name: 'Leave Unchanged', value: 'keep' },
					{ name: 'Yes', value: 'true' },
					{ name: 'No', value: 'false' },
				],
				default: 'keep',
				displayOptions: { show: { resource: ['contact'], operation: ['updateContact'] } },
			},
			{
				displayName: 'Labels Name or ID',
				name: 'createLabelId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getLabelsOrNone' },
				default: '',
				displayOptions: { show: { resource: ['contact'], operation: ['createContact'] } },
				description:
					'Optional. Choose No Label to add none. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Labels',
				name: 'labelAction',
				type: 'options',
				options: [
					{ name: 'Leave Unchanged', value: 'keep' },
					{ name: 'Remove', value: 'remove' },
					{ name: 'Replace with One', value: 'replace' },
				],
				default: 'keep',
				displayOptions: { show: { resource: ['contact'], operation: ['updateContact'] } },
				description: 'Replace sets the contact to that one label. Remove clears every label.',
			},
			{
				displayName: 'Label Name or ID',
				name: 'labelId',
				type: 'options',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				typeOptions: { loadOptionsMethod: 'getLabels' },
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['contact'], operation: ['updateContact'], labelAction: ['replace'] },
				},
			},
			{
				displayName: 'Attributes Name or ID',
				name: 'createAttributeId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getAttributesOrNone' },
				default: '',
				displayOptions: { show: { resource: ['contact'], operation: ['createContact'] } },
				description:
					'Optional. Choose No Attribute to add none. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Attribute Value',
				name: 'createAttributeValue',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['contact'], operation: ['createContact'] } },
				description: 'Used only when an attribute is selected',
			},
			{
				displayName: 'Attributes',
				name: 'attributeAction',
				type: 'options',
				options: [
					{ name: 'Leave Unchanged', value: 'keep' },
					{ name: 'Remove', value: 'remove' },
					{ name: 'Replace with One', value: 'replace' },
				],
				default: 'keep',
				displayOptions: { show: { resource: ['contact'], operation: ['updateContact'] } },
				description:
					'Replace sets the contact to that one attribute. Remove clears every attribute.',
			},
			{
				displayName: 'Attribute Name or ID',
				name: 'attributeId',
				type: 'options',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				typeOptions: { loadOptionsMethod: 'getAttributes' },
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['contact'],
						operation: ['updateContact'],
						attributeAction: ['replace'],
					},
				},
			},
			{
				displayName: 'Attribute Value',
				name: 'attributeValue',
				type: 'string',
				default: '',
				displayOptions: {
					show: {
						resource: ['contact'],
						operation: ['updateContact'],
						attributeAction: ['replace'],
					},
				},
			},
			{
				displayName: 'Label Name or ID',
				name: 'listLabelId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getLabelFilter' },
				default: '',
				displayOptions: { show: { resource: ['contact'], operation: ['listContacts'] } },
				description:
					'Optional. Choose All Contacts to return every contact. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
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
				displayName: 'Page',
				name: 'page',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
				displayOptions: {
					show: { resource: ['contact'], operation: ['listContacts'], returnAll: [false] },
				},
				description: 'Page 0 is the first page',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 2000 },
				default: 50,
				displayOptions: {
					show: { resource: ['contact'], operation: ['listContacts'], returnAll: [false] },
				},
				description: 'Max number of results to return',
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
			async getLabelFilter(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const labels = idNameOptions(await greentickRequest(this, 'GET', '/labels'));
				return [{ name: 'All Contacts', value: '' }, ...labels];
			},
			async getLabelsOrNone(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const labels = idNameOptions(await greentickRequest(this, 'GET', '/labels'));
				return [{ name: 'No Label', value: '' }, ...labels];
			},
			async getAttributesOrNone(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const attributes = idNameOptions(await greentickRequest(this, 'GET', '/attributes'));
				return [{ name: 'No Attribute', value: '' }, ...attributes];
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
