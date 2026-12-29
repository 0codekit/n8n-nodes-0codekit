#!/usr/bin/env node
// Refuses a release before anything is installed or built.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const lib = require('./lib');
const { fetchPackument } = require('./registry');

const root = path.resolve(__dirname, '../..');

const git = (args) => spawnSync('git', args, { cwd: root, stdio: 'inherit' }).status;

async function main() {
	lib.checkPlace(process.env);
	const version = lib.versionFromTag(process.env.GITHUB_REF_TYPE, process.env.GITHUB_REF_NAME);
	const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
	lib.checkManifest(manifest, version);
	lib.checkOnMain(git);
	const { latest } = lib.checkRegistry(await fetchPackument(), version);
	fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\nlatest_before=${latest}\n`);
	console.log(`release ${version} to "${lib.CHANNEL}"; latest is ${latest} and stays`);
}

main().catch((error) => {
	console.log(`release refused: ${error.message}`);
	process.exitCode = 1;
});
