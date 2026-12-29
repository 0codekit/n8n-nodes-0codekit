import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';

export const option = {
	name: 'Merge PDF Files',
	value: OperationType.MERGE,
	description: 'Combine multiple PDF files into a single document',
	action: 'Combine multiple PDF files into a single document',
};

export const description: INodeProperties[] = [
	{
		displayName: 'PDF Files to Merge',
		name: 'files',
		type: 'collection',
		required: true,
		default: {},
		typeOptions: {
			multipleValues: true,
		},
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.MERGE],
			},
		},
		description: 'PDF files to merge together',
		routing: { send: { preSend: [resolveFileExpressions] } },
		options: [
			{
				displayName: 'PDF File',
				name: 'files',
				values: [
					{
						displayName: 'File URL or Buffer',
						name: 'filetype',
						type: 'string',
						default: '',
						placeholder: 'https://example.com/document.pdf',
						description: 'URL of the PDF file or the raw binary data',
					},
					{
						displayName: 'Page Ranges',
						name: 'pages',
						type: 'fixedCollection',
						default: {},
						typeOptions: {
							multipleValues: true,
						},
						description: 'Specify page ranges to include from this PDF',
						options: [
							{
								displayName: 'Page Range',
								name: 'range',
								values: [
									{
										displayName: 'Start Page',
										name: 'startPage',
										type: 'number',
										default: 1,
										description: 'Starting page number (1-based)',
									},
									{
										displayName: 'End Page',
										name: 'endPage',
										type: 'number',
										default: 1,
										description: 'Ending page number (1-based)',
									},
								],
							},
						],
					},
				],
			},
		],
	},
	{
		displayName: 'Return as URL',
		name: 'getAsUrl',
		type: 'boolean',
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.MERGE],
			},
		},
		default: false,
		description: 'Whether to return the PDF as a downloadable URL',
	},
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.MERGE],
			},
		},
		default: '',
		description: 'Name for the merged PDF file',
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				resource: [ResourceType.PDF],
				operation: [OperationType.MERGE],
			},
		},
		default: '',
		routing: {
			request: {
				method: 'POST',
				url: `/${ResourceType.PDF}/${OperationType.MERGE}`,
				body: {
					files: '={{$parameter.files}}',
					getAsUrl: '={{$parameter.getAsUrl}}',
					fileName: '={{$parameter.fileName}}',
				},
			},
		},
	},
];

// `$parameter.files` hands a list over as it is stored, so an expression inside it is still its
// text. getNodeParameter resolves every level and leaves the shape as it is.
async function resolveFileExpressions(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	// With an expression in `resource` or `operation` this also runs on a request that holds the
	// fields of other operations. That request is left as it is.
	const { resource, operation, files: stored } = this.getNode().parameters;
	if (resource !== ResourceType.PDF || operation !== OperationType.MERGE) {
		return requestOptions;
	}
	// A field given as one expression is resolved already.
	if (typeof stored !== 'object') {
		return requestOptions;
	}

	const files = this.getNodeParameter('files', {});
	if (Array.isArray(stored)) {
		(stored as IDataObject[]).forEach((entry, index) => {
			const { pages } = entry || ({} as IDataObject);
			if (typeof pages !== 'string' || !pages.startsWith('=')) {
				return;
			}
			const sent = (files as IDataObject[])[index];
			const result = sent.pages;
			// No result would mean "all pages". The text is sent instead, which the API refuses.
			if (
				result === undefined ||
				result === null ||
				result === '' ||
				(Array.isArray(result) && result.length === 0)
			) {
				sent.pages = pages;
			}
		});
	}
	(requestOptions.body as IDataObject).files = files;
	return requestOptions;
}
