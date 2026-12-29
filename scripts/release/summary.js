#!/usr/bin/env node
// Writes what the approver reads into the summary of the run.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CHANNEL, newNames } = require('./lib');

const root = path.resolve(__dirname, '../..');

const block = (lines) => ['```text', ...lines, '```'];

function facts(env) {
	return [
		`## Release ${env.VERSION}, waiting for approval`,
		'',
		...block([
			`tag            ${env.GITHUB_REF_NAME}`,
			`commit         ${env.GITHUB_SHA}`,
			`channel        ${CHANNEL} (latest stays ${env.LATEST_BEFORE})`,
			`file           ${env.FILE}`,
			`sha256         ${env.SHA256}`,
			`integrity      ${env.INTEGRITY}`,
		]),
		'',
		'**Before approving:** this summary is written by the run itself. Take the commit from the',
		"run's header on GitHub, not from here, open that commit where pull requests are merged, and",
		'see that it is the merged release pull request on `main`.',
	];
}

// New names are frozen from this release on: the approver sees each one.
function names() {
	const output = execFileSync('node', [path.join(root, 'scripts/verify/name-baseline.js')], {
		cwd: root,
		encoding: 'utf8',
	});
	const added = newNames(output);
	return [
		'',
		`### Names that are new against the baseline: ${added.length}`,
		'',
		...block(added.length ? added : ['none']),
	];
}

try {
	// Each part is a list of lines; a later part (change notes) is one more entry here.
	const lines = [facts(process.env), names()].flat();
	fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
} catch (error) {
	console.log(`summary: ${error.message}`);
	process.exitCode = 1;
}
