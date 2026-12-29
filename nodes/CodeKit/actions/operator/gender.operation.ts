import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';

export const option = {
	name: 'Detect Gender From Name',
	value: OperationType.GENDER,
	description: 'Determine gender based on first name',
	action: 'Determine gender based on first name',
};

export const description: INodeProperties[] = [
	{
		displayName: 'First Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'John',
		description: 'First name to determine gender for',
		displayOptions: {
			show: {
				resource: [ResourceType.OPERATOR],
				operation: [OperationType.GENDER],
			},
		},
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				resource: [ResourceType.OPERATOR],
				operation: [OperationType.GENDER],
			},
		},
		default: '',
		routing: {
			send: {
				preSend: [setNameKey],
			},
			request: {
				method: 'POST',
				url: `/${ResourceType.OPERATOR}/gender`,
			},
		},
	},
];

// The API takes a first name and a full name under different keys.
export async function setNameKey(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const name = this.getNodeParameter('name') as string;
	const key = typeof name === 'string' && name.includes(' ') ? 'fullname' : 'firstname';
	// Added to the body, not replacing it: with an expression in `resource` or `operation` this
	// function also runs on the request of another operation.
	requestOptions.body = { ...(requestOptions.body as IDataObject), [key]: name };

	return requestOptions;
}
