// The one place that asks npm. Everything that judges the answer is in lib.js.
'use strict';
const { PACKAGE, REGISTRY } = require('./lib');

// `get` is the fetch function; test.js passes its own.
async function fetchPackument(get = fetch) {
	const url = `${REGISTRY}${PACKAGE.replace('/', '%2F')}`;
	const response = await get(url, {
		headers: { accept: 'application/json', 'cache-control': 'no-cache' },
		signal: AbortSignal.timeout(30000),
	});
	// The package exists, so "not found" is an error too.
	if (!response.ok) throw new Error(`registry answered ${response.status}`);
	return response.json();
}

module.exports = { fetchPackument };
