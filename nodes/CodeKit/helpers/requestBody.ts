import {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	NodeOperationError,
} from 'n8n-workflow';

/**
 * The `key` value of every entry of a fixedCollection. With `multipleValues` it stores a list,
 * without it one object, which counts as an entry only when `key` is filled in.
 */
export function collectionValues(
	entries: IDataObject[] | IDataObject | undefined,
	key: string,
): string[] {
	const list = Array.isArray(entries) ? entries : [entries ?? {}].filter((el) => el[key]);

	return list.map((el) => el[key] as string);
}

/**
 * A `json` field arrives in the request body as the text the user typed, but the API expects the
 * value itself. `fields` maps a body key to the label of its field, which the error names.
 * Arrays and objects (from expressions) pass unchanged.
 */
export function parseJsonFields(fields: Record<string, string>) {
	return async function (
		this: IExecuteSingleFunctions,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		const body = requestOptions.body as IDataObject;

		for (const [key, label] of Object.entries(fields)) {
			const value = body[key];
			if (typeof value !== 'string') continue;

			try {
				body[key] = JSON.parse(value);
			} catch {
				// Without a status, n8n headlines an error thrown here "UNKNOWN ERROR".
				throw Object.assign(
					new NodeOperationError(this.getNode(), `The field "${label}" is not valid JSON`),
					{ statusCode: 400 },
				);
			}
		}

		return requestOptions;
	};
}
