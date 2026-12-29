import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
	NodeOperationError,
} from 'n8n-workflow';
import { ResourceType } from '../resource.types';
import { OperationType } from './operation.types';

export const option = {
	name: 'Switch Time Zone',
	value: OperationType.SWITCH_TIME_ZONE,
	description: 'Convert date and time between different time zones',
	action: 'Switch Time Zone',
};

export const description: INodeProperties[] = [
	{
		displayName: 'Date/Time',
		name: 'dateTime',
		type: 'string',
		required: true,
		description: 'Date and time to convert, without an offset: its zone goes into From Time Zone',
		displayOptions: {
			show: {
				operation: [OperationType.SWITCH_TIME_ZONE],
				resource: [ResourceType.DATE_AND_TIME],
			},
		},
		default: '',
		placeholder: 'e.g. 2023-01-01 12:00:00',
	},
	{
		displayName: 'From Time Zone',
		name: 'fromTimeZone',
		type: 'string',
		required: true,
		description: 'Source time zone',
		displayOptions: {
			show: {
				operation: [OperationType.SWITCH_TIME_ZONE],
				resource: [ResourceType.DATE_AND_TIME],
			},
		},
		default: 'UTC',
		placeholder: 'e.g. UTC, America/New_York, Europe/Berlin',
	},
	{
		displayName: 'To Time Zone',
		name: 'toTimeZone',
		type: 'string',
		required: true,
		description: 'Target time zone',
		displayOptions: {
			show: {
				operation: [OperationType.SWITCH_TIME_ZONE],
				resource: [ResourceType.DATE_AND_TIME],
			},
		},
		default: 'UTC',
		placeholder: 'e.g. UTC, America/New_York, Europe/Berlin',
	},
	{
		displayName: '',
		name: 'routing',
		type: 'hidden',
		displayOptions: {
			show: {
				operation: [OperationType.SWITCH_TIME_ZONE],
				resource: [ResourceType.DATE_AND_TIME],
			},
		},
		default: '',
		routing: {
			send: {
				preSend: [refuseOffset],
			},
			request: {
				method: 'POST',
				url: `/${ResourceType.DATE_AND_TIME}/${OperationType.SWITCH_TIME_ZONE}`,
				body: {
					inputTime: '={{$parameter.dateTime}}',
					inputTimeZone: '={{$parameter.fromTimeZone}}',
					destinationTimeZone: '={{$parameter.toTimeZone}}',
				},
			},
		},
	},
];

// An offset or zone that follows a time of day at the end of the text. A zone name in brackets,
// as in the text of a JavaScript Date, may come after it.
// The check stays fast for long texts only while no two `\s*` can follow each other: keep the
// blanks after the brackets inside their optional group.
const OFFSET_AFTER_TIME =
	/(?:\d:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:\s*[ap]\.?m\.?)?|T\d{2}(?:\d{2}(?:\d{2}(?:[.,]\d+)?)?)?)\s*(Z|(?:GMT|UTC)(?:\s*[+-]\d{1,2}(?::?\d{2})?)?|[+-]\d{1,2}(?::?\d{2})?)\s*(?:(?:\([^()]*\)|\[[^[\]]*\])\s*)?$/i;

const UTC_ZONES = ['utc', 'etc/utc', 'gmt'];

// The API reads the wall time in From Time Zone and ignores an offset in the text, so the result
// would be wrong without an error.
export async function refuseOffset(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	// With an expression in `resource` or `operation` this function also runs on the request of
	// another operation, which must not be refused.
	if (requestOptions.url !== `/${ResourceType.DATE_AND_TIME}/${OperationType.SWITCH_TIME_ZONE}`) {
		return requestOptions;
	}

	const body = requestOptions.body as IDataObject;
	// The value as it goes over the wire: a DateTime or Date object becomes text with an offset.
	const sent: unknown = JSON.parse(JSON.stringify(body.inputTime ?? null));
	const offset = typeof sent === 'string' ? OFFSET_AFTER_TIME.exec(sent)?.[1] : undefined;

	// A zero offset is correct when the source zone is UTC itself.
	const isUtc =
		offset !== undefined &&
		!/[1-9]/.test(offset) &&
		UTC_ZONES.includes(String(body.inputTimeZone).toLowerCase());

	if (offset !== undefined && !isUtc) {
		// Without a status, n8n headlines an error thrown here "UNKNOWN ERROR".
		throw Object.assign(
			new NodeOperationError(
				this.getNode(),
				"Date/Time must not carry a time zone offset. Give the time without an offset, for example with .toFormat('yyyy-MM-dd HH:mm:ss'), and put its time zone into From Time Zone.",
			),
			{ statusCode: 400 },
		);
	}

	return requestOptions;
}
