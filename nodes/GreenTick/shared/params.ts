import type { IDataObject, IExecuteFunctions, NodeParameterValueType } from 'n8n-workflow';

/** Reads the fields one operation uses and gives them the names the API helpers expect. */
export function readParams(
	context: IExecuteFunctions,
	operation: string,
	index: number,
): IDataObject {
	const value = (name: string, fallback: NodeParameterValueType = '') =>
		context.getNodeParameter(name, index, fallback) as IDataObject[string];

	switch (operation) {
		case 'sendTemplate':
			return {
				phoneNumberRef: value('phoneNumberRef'),
				to: value('to'),
				templateId: value('templateId'),
				templateFields: value('templateFields', { mappingMode: 'defineBelow', value: null }),
			};
		case 'createContact':
			return {
				phoneNumber: value('phoneNumber'),
				firstName: value('firstName'),
				lastName: value('lastName'),
				notes: value('notes'),
				isBroadcastAllowed: value('isBroadcastAllowed'),
				labelAction: value('createLabelId') ? 'replace' : 'keep',
				labelId: value('createLabelId'),
				attributeAction: value('createAttributeId') ? 'replace' : 'keep',
				attributeId: value('createAttributeId'),
				attributeValue: value('createAttributeValue'),
			};
		case 'updateContact': {
			const broadcast = value('broadcastAction');
			return {
				phoneNumber: value('phoneNumber'),
				firstName: value('firstName'),
				lastName: value('lastName'),
				notes: value('notes'),
				isBroadcastAllowed: broadcast === 'keep' ? '' : broadcast,
				labelAction: value('labelAction'),
				labelId: value('labelId'),
				attributeAction: value('attributeAction'),
				attributeId: value('attributeId'),
				attributeValue: value('attributeValue'),
			};
		}
		case 'listContacts':
			return {
				labelId: value('listLabelId'),
				returnAll: value('returnAll', false),
				page: value('page', 0),
				limit: value('limit', 50),
			};
		case 'createLabel':
			return { name: value('name') };
		case 'updateLabel':
			return { labelId: value('editLabelId'), name: value('name') };
		case 'deleteLabel':
			return { labelId: value('editLabelId') };
		case 'createAttribute':
			return { name: value('attributeName') };
		case 'updateAttribute':
			return { attributeId: value('editAttributeId'), name: value('attributeName') };
		case 'deleteAttribute':
			return { attributeId: value('editAttributeId') };
		default:
			return {};
	}
}
