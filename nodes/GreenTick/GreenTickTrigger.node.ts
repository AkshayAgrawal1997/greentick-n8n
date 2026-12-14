import {
	NodeConnectionTypes,
	NodeOperationError,
	type IHookFunctions,
	type ILoadOptionsFunctions,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import { greentickRequest, listOf } from './shared/api';
import { phoneLabel } from './shared/options';
import { eventMatches, flattenEvent } from './shared/payload';

/** Identifies the subscription, so changing the URL or the events registers a new one. */
function subscriptionSignature(context: IHookFunctions): string {
	const events = context.getNodeParameter('events', []);
	return `${context.getNodeWebhookUrl('default')}|${JSON.stringify(events)}`;
}

async function removeWebhook(context: IHookFunctions, webhookId: unknown): Promise<void> {
	try {
		await greentickRequest(context, 'DELETE', `/webhooks/${webhookId}`);
	} catch (error) {
		// The subscription may already be gone in GreenTick. That must not block the workflow.
		context.logger.warn(`GreenTick webhook was not removed: ${(error as Error).message}`);
	}
}

export class GreenTickTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'GreenTick Trigger',
		name: 'greenTickTrigger',
		icon: { light: 'file:../../icons/greentick.svg', dark: 'file:../../icons/greentick.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts a workflow when GreenTick receives a WhatsApp event',
		defaults: { name: 'GreenTick Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'greenTickApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				options: [
					{ name: 'Catalog Order Received', value: 'order.received' },
					{ name: 'Message Delivered', value: 'message.delivered' },
					{ name: 'Message Failed', value: 'message.failed' },
					{ name: 'Message Read', value: 'message.read' },
					{ name: 'Message Sent', value: 'message.sent' },
					{ name: 'New Message Received', value: 'message.received' },
				],
				default: ['message.received'],
				required: true,
				description: 'The workflow runs when any selected event arrives',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Message Types',
						name: 'messageTypes',
						type: 'multiOptions',
						options: [
							{ name: 'Audio / Voice Note', value: 'audio' },
							{ name: 'Button or List Reply', value: 'interactive' },
							{ name: 'Catalog Order', value: 'order' },
							{ name: 'Contact Card', value: 'contacts' },
							{ name: 'Document', value: 'document' },
							{ name: 'Image', value: 'image' },
							{ name: 'Location', value: 'location' },
							{ name: 'Reaction', value: 'reaction' },
							{ name: 'Sticker', value: 'sticker' },
							{ name: 'System Notice', value: 'system' },
							{ name: 'Template', value: 'template' },
							{ name: 'Template Quick Reply', value: 'button' },
							{ name: 'Text', value: 'text' },
							{ name: 'Unknown', value: 'unknown' },
							{ name: 'Unsupported', value: 'unsupported' },
							{ name: 'Video', value: 'video' },
						],
						default: [],
						description:
							'Optional. Leave empty to receive every type. For delivered, read, and failed events this is the type of the message you sent.',
					},
					{
						displayName: 'WhatsApp Number Name or ID',
						name: 'phoneNumberId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getPhoneNumberIds' },
						default: '',
						description:
							'Optional. Leave empty to receive events for every WhatsApp number on this API key. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getPhoneNumberIds(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await greentickRequest(this, 'GET', '/phone-numbers');
				return listOf(response)
					.filter((phone) => phone.id)
					.map((phone) => ({ name: phoneLabel(phone), value: String(phone.id) }));
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const stored = this.getWorkflowStaticData('node');
				return Boolean(stored.webhookId) && stored.signature === subscriptionSignature(this);
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const selected = this.getNodeParameter('events') as string[];
				const events = Array.isArray(selected) ? selected.filter(Boolean) : [];
				if (!events.length) {
					throw new NodeOperationError(this.getNode(), 'Select at least one GreenTick event.');
				}
				const webhookUrl = this.getNodeWebhookUrl('default');
				if (!/^https:\/\//i.test(String(webhookUrl || ''))) {
					throw new NodeOperationError(
						this.getNode(),
						`GreenTick only accepts an https webhook. This n8n is offering ${webhookUrl || 'no URL'}. Restart n8n with N8N_WEBHOOK_URL (WEBHOOK_URL on older n8n versions) set to a public https address, then test the trigger again.`,
					);
				}
				const stored = this.getWorkflowStaticData('node');
				if (stored.webhookId) {
					await removeWebhook(this, stored.webhookId);
					delete stored.webhookId;
				}
				const response = await greentickRequest(this, 'POST', '/webhooks', {
					body: { url: webhookUrl, events, description: `n8n: ${events.join(', ')}` },
				});
				const webhookId = (response?.data as { id?: string } | undefined)?.id;
				if (!webhookId) {
					throw new NodeOperationError(this.getNode(), 'GreenTick did not register the webhook.');
				}
				stored.webhookId = webhookId;
				stored.signature = subscriptionSignature(this);
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const stored = this.getWorkflowStaticData('node');
				if (stored.webhookId) {
					await removeWebhook(this, stored.webhookId);
					delete stored.webhookId;
					delete stored.signature;
				}
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const body = this.getBodyData();
		const options = this.getNodeParameter('options', {}) as {
			messageTypes?: string[];
			phoneNumberId?: string;
		};
		const matches = eventMatches(body, {
			events: this.getNodeParameter('events', []) as string[],
			messageTypes: options.messageTypes ?? [],
			phoneNumberId: options.phoneNumberId ?? '',
		});
		// Without workflowData, n8n acknowledges the event and does not start the workflow.
		if (!matches) return {};
		return { workflowData: [this.helpers.returnJsonArray(flattenEvent(body))] };
	}
}
