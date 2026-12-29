import { INodeProperties } from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';
import { fileRouting } from '../../helpers/fileOutput';

export const option = {
	name: 'Decrypt PDF',
	value: OperationType.DECRYPT,
	description: 'Remove password protection from PDF file',
	action: 'Remove password protection from PDF file',
};

export const description: INodeProperties[] = [
	{
		displayName: 'PDF URL',
		name: 'url',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.DECRYPT],
			},
		},
		default: '',
		placeholder: 'https://example.com/encrypted.pdf',
		description: 'Public URL of the encrypted PDF file',
	},
	{
		displayName: 'PDF Buffer',
		name: 'buffer',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.DECRYPT],
			},
		},
		default: '',
		description: 'Binary buffer data of the encrypted PDF file',
	},
	{
		displayName: 'Return as URL',
		name: 'getAsUrl',
		type: 'boolean',
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.DECRYPT],
			},
		},
		default: false,
		description: 'Whether to return the PDF as a downloadable URL',
	},
	{
		displayName: 'Password',
		name: 'password',
		type: 'string',
		typeOptions: {
			password: true,
		},
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.DECRYPT],
			},
		},
		default: '',
		description: 'Password to decrypt the PDF',
	},
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.DECRYPT],
			},
		},
		default: '',
		description: 'Name for the output PDF file',
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.DECRYPT],
			},
		},
		default: '',
		routing: {
			...fileRouting,
			request: {
				method: 'POST',
				url: `/${ResourceType.PDF}/${OperationType.DECRYPT}`,
				body: {
					url: '={{$parameter.url}}',
					buffer: '={{$parameter.buffer}}',
					getAsUrl: '={{$parameter.getAsUrl}}',
					password: '={{$parameter.password}}',
					fileName: '={{$parameter.fileName}}',
				},
			},
		},
	},
];
