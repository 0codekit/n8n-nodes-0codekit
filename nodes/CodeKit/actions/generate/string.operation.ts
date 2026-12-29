import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';

export const option = {
	name: 'String',
	value: OperationType.STRING,
	description: 'Generate a random String',
	action: 'Generate a random string',
};

export const description: INodeProperties[] = [
	{
		displayName: 'Length',
		name: 'length',
		type: 'number',
		required: true,
		displayOptions: {
			show: {
				resource: [ResourceType.GENERATE],
				operation: [OperationType.STRING],
			},
		},
		default: 10,
		description: 'Length of the string to generate',
	},
	{
		displayName: 'Include Numbers',
		name: 'includeNumbers',
		type: 'boolean',
		displayOptions: {
			show: {
				resource: [ResourceType.GENERATE],
				operation: [OperationType.STRING],
			},
		},
		default: true,
		description:
			'Whether to include numbers in the generated string. With all four Include switches off, letters and numbers are used.',
	},
	{
		displayName: 'Include Uppercase',
		name: 'includeUppercase',
		type: 'boolean',
		displayOptions: {
			show: {
				resource: [ResourceType.GENERATE],
				operation: [OperationType.STRING],
			},
		},
		default: true,
		description: 'Whether to include uppercase letters in the generated string',
	},
	{
		displayName: 'Include Lowercase',
		name: 'includeLowercase',
		type: 'boolean',
		displayOptions: {
			show: {
				resource: [ResourceType.GENERATE],
				operation: [OperationType.STRING],
			},
		},
		default: true,
		description: 'Whether to include lowercase letters in the generated string',
	},
	{
		displayName: 'Include Symbols',
		name: 'includeSymbols',
		type: 'boolean',
		displayOptions: {
			show: {
				resource: [ResourceType.GENERATE],
				operation: [OperationType.STRING],
			},
		},
		default: false,
		description: 'Whether to include symbols in the generated string',
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				resource: [ResourceType.GENERATE],
				operation: [OperationType.STRING],
			},
		},
		default: '',
		routing: {
			send: {
				preSend: [setCharacterSet],
			},
			request: {
				method: 'POST',
				url: `/${ResourceType.GENERATE}/${OperationType.STRING}`,
				body: {
					length: '={{$parameter.length}}',
					includeNumbers: '={{$parameter.includeNumbers}}',
					includeUppercase: '={{$parameter.includeUppercase}}',
					includeLowercase: '={{$parameter.includeLowercase}}',
					includeSymbols: '={{$parameter.includeSymbols}}',
				},
			},
		},
	},
];

// The API has no switches. It takes a type, and type 8 takes the characters to use.
const characterGroups = [
	{ parameter: 'includeNumbers', byDefault: true, characters: '0123456789' },
	{ parameter: 'includeUppercase', byDefault: true, characters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
	{ parameter: 'includeLowercase', byDefault: true, characters: 'abcdefghijklmnopqrstuvwxyz' },
	// The symbols of the API's own set with special characters (type 7)
	{ parameter: 'includeSymbols', byDefault: false, characters: '!#§$&/()[]=?+-><@:;,.^€_{}|°' },
];

export async function setCharacterSet(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const groups = characterGroups.map((group) => {
		const value = String(this.getNodeParameter(group.parameter));
		// An empty or unclear expression counts as the default of the switch
		const on = value === 'true' || (value !== 'false' && group.byDefault);
		return { ...group, on };
	});

	// The request stays as it is with the default switches, whose set is the API's default, and
	// with all switches off, which has always given a string from that set
	if (
		groups.every((group) => group.on === group.byDefault) ||
		groups.every((group) => !group.on)
	) {
		return requestOptions;
	}

	const custom = groups.filter((group) => group.on).flatMap((group) => group.characters.split(''));

	requestOptions.body = { ...(requestOptions.body as IDataObject), type: 8, custom };
	return requestOptions;
}
