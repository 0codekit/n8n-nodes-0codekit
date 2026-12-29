import {
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
	NodeOperationError,
} from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';

export const option = {
	name: 'Convert IP to Geolocation',
	value: OperationType.IP_TO_GEO,
	description: 'Get geolocation information for an IP address',
	action: 'Convert IP to Geolocation',
};

export const description: INodeProperties[] = [
	{
		displayName: 'IP Address',
		name: 'ip',
		type: 'string',
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.IP_TO_GEO],
			},
		},
		default: '',
		description: 'IP address to get geolocation information for',
		placeholder: 'e.g. 8.8.8.8',
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				resource: [ResourceType.CONVERT],
				operation: [OperationType.IP_TO_GEO],
			},
		},
		default: '',
		routing: {
			send: {
				preSend: [validateIPaddress],
			},
			request: {
				method: 'POST',
				url: `/${ResourceType.CONVERT}/${OperationType.IP_TO_GEO}`,
				body: {
					ip: '={{$parameter.ip}}',
				},
			},
		},
	},
];

export async function validateIPaddress(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const ip = this.getNodeParameter('ip');

	// The API takes IPv4, IPv6 and host names and checks them itself.
	if (String(ip ?? '').trim() === '') {
		// The status code gives the error a "Bad request" headline in n8n. Nothing was sent.
		throw Object.assign(
			new NodeOperationError(this.getNode(), 'Please provide an IP address or host name.'),
			{ statusCode: 400 },
		);
	}

	return requestOptions;
}
