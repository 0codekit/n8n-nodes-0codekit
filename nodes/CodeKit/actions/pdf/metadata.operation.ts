import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';
import { fileRouting } from '../../helpers/fileOutput';

export const option = {
	name: 'Manage PDF Metadata',
	value: OperationType.METADATA,
	description: 'View or edit PDF document metadata information',
	action: 'View or edit PDF document metadata information',
};

// The value of the field as it is stored. Left out only when it is empty and the switch is on:
// the API blanks a field it receives empty, and leaves a field it does not receive.
const keepingExisting = (field: 'title' | 'author' | 'subject') =>
	`={{String($parameter.keepExistingValues) === "true" && ($parameter.${field} === "" || $parameter.${field} === null) ? undefined : $parameter.${field}}}`;

export const description: INodeProperties[] = [
	{
		displayName: 'Metadata Operation',
		name: 'metadataop',
		type: 'options',
		options: [
			{
				name: 'Edit Metadata',
				value: 'edit',
			},
			{
				name: 'Get Metadata',
				value: 'info',
			},
		],
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
			},
		},
		default: 'edit',
		description: 'Choose to view or edit PDF metadata',
	},
	{
		displayName: 'PDF URL',
		name: 'url',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
			},
		},
		default: '',
		placeholder: 'https://example.com/document.pdf',
		description: 'Public URL of the PDF file',
	},
	{
		displayName: 'PDF Buffer',
		name: 'buffer',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
			},
		},
		default: '',
		description: 'Binary buffer data of the PDF file',
	},
	{
		displayName: 'Return as URL',
		name: 'getAsUrl',
		type: 'boolean',
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
			},
		},
		default: false,
		description: 'Whether to return the PDF as a downloadable URL',
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
				metadataop: ['edit'],
			},
		},
		default: '',
		description: 'Title of the PDF document',
	},
	{
		displayName: 'Author',
		name: 'author',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
				metadataop: ['edit'],
			},
		},
		default: '',
		description: 'Author of the PDF document',
	},
	{
		displayName: 'Subject',
		name: 'subject',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
				metadataop: ['edit'],
			},
		},
		default: '',
		description: 'Subject of the PDF document',
	},
	{
		displayName: 'Keep Existing Values',
		name: 'keepExistingValues',
		type: 'boolean',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
				metadataop: ['edit'],
			},
		},
		default: false,
		description:
			'Whether to keep the current title, author or subject when its field is empty. When off, an empty field clears the value in the PDF.',
	},
	{
		displayName: 'Keywords',
		name: 'keywords',
		type: 'fixedCollection',
		typeOptions: {
			multipleValues: true,
		},
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
				metadataop: ['edit'],
			},
		},
		default: {},
		description: 'Keywords for the PDF document',
		options: [
			{
				name: 'items',
				displayName: 'Keyword',
				values: [
					{
						displayName: 'Keyword',
						name: 'keyword',
						type: 'string',
						default: '',
						description: 'A keyword for the PDF document',
					},
				],
			},
		],
		routing: { send: { preSend: [setKeywords] } },
	},
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.METADATA],
				metadataop: ['edit'],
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
				operation: [OperationType.METADATA],
			},
		},
		default: '',
		routing: {
			...fileRouting,
			request: {
				method: 'POST',
				url: `=/${ResourceType.PDF}/${OperationType.METADATA}/{{$parameter.metadataop}}`,
				body: {
					url: '={{$parameter.url}}',
					buffer: '={{$parameter.buffer}}',
					getAsUrl: '={{$parameter.getAsUrl}}',
					title: keepingExisting('title'),
					author: keepingExisting('author'),
					subject: keepingExisting('subject'),
					keywords:
						'={{$parameter.keywords.items ? $parameter.keywords.items.map(k => k.keyword) : undefined}}',
					fileName: '={{$parameter.fileName}}',
				},
			},
		},
	},
];

// The list is built here because the arrow function in the body expression does not run in every
// n8n version. With an expression in `resource`, `operation` or Metadata Operation this also runs
// on other requests, Get Metadata among them: those are left as they are.
async function setKeywords(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const { resource, operation } = this.getNode().parameters;
	if (
		resource !== ResourceType.PDF ||
		operation !== OperationType.METADATA ||
		requestOptions.url !== `/${ResourceType.PDF}/${OperationType.METADATA}/edit`
	) {
		return requestOptions;
	}

	const { items } = (this.getNodeParameter('keywords', {}) || {}) as {
		items?: Array<{ keyword: unknown }>;
	};
	// Only entries that are text with something in it. The API replaces the keywords of the PDF
	// with what it receives: with no such entry typed rows are sent as they are, and a list with an
	// expression is left out, because the body expression can hold that expression's own text.
	const keywords = (items || [])
		.map((entry) => entry.keyword)
		.filter((keyword) => typeof keyword === 'string' && keyword.trim() !== '') as string[];
	if (keywords.length) {
		(requestOptions.body as IDataObject).keywords = keywords;
		return requestOptions;
	}
	const stored = this.getNode().parameters.keywords as { items?: Array<{ keyword?: unknown }> };
	if ((stored?.items || []).some((entry) => String(entry.keyword).startsWith('='))) {
		delete (requestOptions.body as IDataObject).keywords;
	}
	return requestOptions;
}
