import {
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
	NodeOperationError,
} from 'n8n-workflow';
import { currencies } from '../../resources/currencies';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';

export const option = {
	name: 'Convert Currency',
	value: OperationType.CURRENCY,
	description: 'Convert currency amounts between different currencies at the current rate',
	action: 'Convert Currency',
};

export const description: INodeProperties[] = [
	{
		displayName: 'Amount',
		name: 'amount',
		type: 'number',
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.CURRENCY],
			},
		},
		default: 0,
		description: 'Amount to convert to the target currency',
		placeholder: 'e.g. 100.50',
	},
	{
		displayName: 'From Currency',
		name: 'from',
		type: 'options',
		options: currencies,
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.CURRENCY],
			},
		},
		default: 'EUR',
		description: 'Source currency to convert from',
	},
	{
		displayName: 'To Currency',
		name: 'to',
		type: 'options',
		options: currencies,
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.CURRENCY],
			},
		},
		default: 'USD',
		description: 'Target currency to convert to',
	},
	{
		displayName: 'Date',
		name: 'date',
		type: 'string',
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.CURRENCY],
			},
		},
		default: '',
		description:
			'Leave empty: only the current rate is available. A date stops the node with an error.',
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.CURRENCY],
			},
		},
		default: '',
		routing: {
			send: {
				preSend: [refuseDate],
			},
			request: {
				method: 'POST',
				url: `/${ResourceType.CONVERT}/${OperationType.CURRENCY}`,
				body: {
					amount: '={{$parameter.amount}}',
					sourceCurrency: '={{$parameter.from}}',
					targetCurrency: '={{$parameter.to}}',
				},
			},
		},
	},
];

// The API has no historic rates: a date would silently be answered with today's rate.
export async function refuseDate(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	// With an expression in `resource` or `operation` this function also runs on the request of
	// another operation, which must not be refused.
	if (requestOptions.url !== `/${ResourceType.CONVERT}/${OperationType.CURRENCY}`) {
		return requestOptions;
	}

	const date = this.getNodeParameter('date', '');

	if (String(date ?? '').trim() !== '') {
		// Without a status, n8n headlines an error thrown here "UNKNOWN ERROR".
		throw Object.assign(
			new NodeOperationError(
				this.getNode(),
				'Exchange rates for a past date are not available. Leave the Date field empty to convert with the current rate.',
			),
			{ statusCode: 400 },
		);
	}

	return requestOptions;
}
