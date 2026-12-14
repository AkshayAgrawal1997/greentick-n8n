import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class GreenTickApi implements ICredentialType {
	name = 'greenTickApi';

	displayName = 'GreenTick API';

	icon: Icon = { light: 'file:../icons/greentick.svg', dark: 'file:../icons/greentick.dark.svg' };

	documentationUrl = 'https://docs.greentick.ai/developers/authentication';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'From GreenTick → Developer. Starts with gt_live_. Each key belongs to one WhatsApp Business account.',
		},
		{
			displayName: 'API Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.greentick.ai',
			required: true,
			description: 'Leave the default for production. Do not include /v1.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: "={{$credentials.baseUrl.replace(/\\/$/, '')}}",
			url: '/v1/api-key',
			method: 'GET',
		},
	};
}
