import type { IDataObject, IExecuteFunctions, NodeParameterValueType } from 'n8n-workflow';

/** Load-option value meaning "remove every label (or attribute)" on a contact update. */
export const REMOVE_ALL = '__none__';

function textFields(fields: IDataObject): IDataObject {
	return {
		firstName: fields.firstName ?? '',
		lastName: fields.lastName ?? '',
		notes: fields.notes ?? '',
	};
}

/** Turns an optional label or attribute choice into the keep / remove / replace the API helpers use. */
function listChange(kind: 'label' | 'attribute', id: unknown): IDataObject {
	const chosen = id === undefined || id === null ? '' : String(id);
	const action = !chosen ? 'keep' : chosen === REMOVE_ALL ? 'remove' : 'replace';
	return { [`${kind}Action`]: action, [`${kind}Id`]: action === 'replace' ? chosen : '' };
}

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
		case 'createContact': {
			const fields = value('additionalFields', {}) as IDataObject;
			return {
				phoneNumber: value('phoneNumber'),
				...textFields(fields),
				isBroadcastAllowed: String(fields.isBroadcastAllowed ?? true),
				...listChange('label', fields.labelId),
				...listChange('attribute', fields.attributeId),
				attributeValue: fields.attributeValue ?? '',
			};
		}
		case 'updateContact': {
			const fields = value('updateFields', {}) as IDataObject;
			return {
				phoneNumber: value('phoneNumber'),
				...textFields(fields),
				isBroadcastAllowed:
					fields.isBroadcastAllowed === undefined ? '' : String(fields.isBroadcastAllowed),
				...listChange('label', fields.labelId),
				...listChange('attribute', fields.attributeId),
				attributeValue: fields.attributeValue ?? '',
			};
		}
		case 'listContacts':
			return {
				labelId: (value('filters', {}) as IDataObject).labelId ?? '',
				returnAll: value('returnAll', false),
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
