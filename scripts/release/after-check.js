#!/usr/bin/env node
// After publishing: what npm holds, and what n8n's scanner says about it. Changes nothing.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const lib = require('./lib');
const { fetchPackument } = require('./registry');

const SCANNER = '@n8n/scan-community-package@1.9.0';
const ATTEMPTS = 20;
const WAIT_MS = 30000;
// One scan; a scan that is stopped here has no exit code, which counts as red.
const SCAN_TIMEOUT_MS = 5 * 60000;

const wait = () => new Promise((resolve) => setTimeout(resolve, WAIT_MS));

async function scan(version) {
	const file = path.join(os.tmpdir(), 'scan-result.json');
	let exitCode;
	let result;
	for (let attempt = 1; attempt <= 3; attempt++) {
		fs.rmSync(file, { force: true });
		const run = spawnSync(
			'npx',
			['--yes', SCANNER, `${lib.PACKAGE}@${version}`, '--output', file],
			{ stdio: 'inherit', timeout: SCAN_TIMEOUT_MS },
		);
		exitCode = run.status;
		result = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined;
		if (exitCode !== 1) break;
		if (attempt < 3) await wait();
	}
	return { exitCode, result };
}

function report(lines) {
	fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
	console.log(lines.join('\n'));
}

async function main() {
	const expected = {
		version: process.env.VERSION,
		integrity: process.env.INTEGRITY,
		latestBefore: process.env.LATEST_BEFORE,
	};
	if (!expected.version || !expected.integrity || !expected.latestBefore) {
		throw new Error('VERSION, INTEGRITY and LATEST_BEFORE must be set');
	}
	const found = await lib.awaitPublished(fetchPackument, expected, {
		attempts: ATTEMPTS,
		wait,
		log: console.log,
	});
	// Written before the scan, so that a slow or failing scan cannot lose it.
	report([
		`## After-check of ${expected.version}`,
		'',
		found.length
			? `npm: RED: ${found.join('; ')}`
			: `npm: ok (checksum, provenance, ${lib.CHANNEL}, latest unchanged)`,
	]);
	if (found.length) process.exitCode = 1;
	const { exitCode, result } = await scan(expected.version);
	const verdict = lib.judgeScan(exitCode, result, process.env.SCAN_BLOCKING === 'true');
	report([`n8n scanner: ${verdict.red ? 'RED: ' : ''}${verdict.text}`]);
	if (verdict.red) process.exitCode = 1;
}

main().catch((error) => {
	console.log(`after-check: ${error.message}`);
	process.exitCode = 1;
});
