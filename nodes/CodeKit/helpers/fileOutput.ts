import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	JsonObject,
	NodeApiError,
} from 'n8n-workflow';

// For operations whose reply is a file. The same operations reply with JSON when a URL is asked
// for, when they only read information, and when the call fails.

// Node's Buffer, as far as it is used here: the package has no Node types.
declare const Buffer: { from(text: string): { equals(other: ArrayBufferView): boolean } };

const EXTENSIONS: { [mimeType: string]: string } = {
	'application/octet-stream': 'bin',
	'application/pdf': 'pdf',
	'image/jpeg': 'jpg',
	'image/svg+xml': 'svg',
};

async function requestFile(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	// A request for a URL is sent unchanged.
	if ((requestOptions.body as IDataObject).getAsUrl !== true) {
		requestOptions.encoding = 'arraybuffer';
		// The text of an error arrives as bytes too: receiveFile reads it.
		requestOptions.ignoreHttpStatusErrors = true;
	}
	return requestOptions;
}

// Whether Storage > Get File is what runs. With "Operation Type" as an expression n8n counts the
// fields of Get File as shown for Store, Delete and List too, and runs their hooks. With `resource`
// or `operation` as an expression the request can go to another route, so their stored text counts.
function isGetFile(context: IExecuteSingleFunctions): boolean {
	const { resource, operation } = context.getNode().parameters;
	return (
		resource === 'storage' &&
		operation === 'perm' &&
		context.getNodeParameter('permfilesop') === 'get'
	);
}

async function requestStoredFile(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	return isGetFile(this) ? requestFile.call(this, requestOptions) : requestOptions;
}

function decode(bytes: ArrayBufferView): string {
	return (bytes as unknown as { toString(encoding: string): string }).toString('utf8');
}

// The reply as n8n would have read it without the request for bytes.
function readText(body: unknown): unknown {
	if (!ArrayBuffer.isView(body)) {
		return body;
	}
	// n8n drops a byte order mark before it parses.
	const text = decode(body).replace(/^\uFEFF/, '');
	try {
		return JSON.parse(text);
	} catch (error) {
		return text;
	}
}

// Whether decoding the bytes as UTF-8 loses nothing.
function isText(bytes: ArrayBufferView): boolean {
	return Buffer.from(decode(bytes)).equals(bytes);
}

function nameFromHeader(disposition: string): string {
	const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
	if (encoded) {
		return decodeURIComponent(encoded[1]);
	}
	const plain = /filename="?([^";]+)/i.exec(disposition);
	return plain ? plain[1] : '';
}

// The File Name field, or '' where the operation has none or it is hidden. n8n-workflow 0.107.0
// has a helper that throws for an absent parameter although a fallback is given.
function nameFromField(context: IExecuteSingleFunctions): string {
	try {
		return String(context.getNodeParameter('fileName', '') || '');
	} catch {
		return '';
	}
}

// With `keepText`, a file that is text also stays in `json`, where it was before it became a
// binary property.
async function readReply(
	context: IExecuteSingleFunctions,
	items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
	keepText: boolean,
): Promise<INodeExecutionData[]> {
	const { statusCode, headers, body } = response;

	// The stored-file hook on Store, Delete or List: n8n has read the reply and raised any error,
	// but it does not split an array once there is a postReceive.
	if (keepText && !isGetFile(context)) {
		return Array.isArray(body) ? body.map((json) => ({ json: json as IDataObject })) : items;
	}

	if (statusCode < 200 || statusCode >= 300) {
		// The error n8n raises itself, so that the message and the description shown to the user
		// stay the same. The reply headers are left out: the error is stored with the execution.
		const reply = {
			isAxiosError: true,
			response: { status: statusCode, data: readText(body) },
		};
		const error = new NodeApiError(
			context.getNode(),
			{ message: `Request failed with status code ${statusCode}`, ...reply } as JsonObject,
			{ httpCode: String(statusCode) },
		);
		// n8n-workflow 0.107.0 wraps this error once more and reads the reply from it.
		throw Object.assign(error, reply);
	}

	// Not bytes: n8n has read the reply already, a URL was asked for.
	if (!ArrayBuffer.isView(body)) {
		return items;
	}

	const mimeType =
		String(headers['content-type'] ?? '')
			.split(';')[0]
			.trim()
			.toLowerCase() || 'application/octet-stream';

	// A stored file is a file whatever its type says.
	if (!keepText && /[/+]json$/.test(mimeType)) {
		return items.map((item) => ({ ...item, json: readText(body) as IDataObject }));
	}

	const fileName =
		nameFromHeader(String(headers['content-disposition'] ?? '')) ||
		nameFromField(context) ||
		`file.${EXTENSIONS[mimeType] ?? mimeType.split('/').pop()}`;
	const data = await context.helpers.prepareBinaryData(body, fileName, mimeType);

	if (!keepText || !isText(body)) {
		return items.map((item) => ({ ...item, json: {}, binary: { data } }));
	}

	// As n8n does without a postReceive: an array gives one item per element, none if it is
	// empty. The file is added once, to the first item.
	const content = readText(body);
	return (Array.isArray(content) ? content : [content]).map((json, index) => ({
		json: json as IDataObject,
		...(index === 0 ? { binary: { data } } : {}),
	}));
}

// To be spread into the `routing` of the field that declares the request.
function routingFor(keepText: boolean) {
	return {
		send: { preSend: [keepText ? requestStoredFile : requestFile] },
		output: {
			postReceive: [
				async function receiveFile(
					this: IExecuteSingleFunctions,
					items: INodeExecutionData[],
					response: IN8nHttpFullResponse,
				): Promise<INodeExecutionData[]> {
					return readReply(this, items, response, keepText);
				},
			],
		},
	};
}

export const fileRouting = routingFor(false);

// For Storage > Get File, whose stored files may be text that workflows read from `json`.
export const storedFileRouting = routingFor(true);
