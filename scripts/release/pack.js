#!/usr/bin/env node
// Packs the package into one file and records its checksums. Runs on a fresh build.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { onePackedFile } = require('./lib');

const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'release-out');

function main() {
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(out);
	execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', out], {
		cwd: root,
		stdio: 'inherit',
	});
	const file = onePackedFile(fs.readdirSync(out));
	const bytes = fs.readFileSync(path.join(out, file));
	const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
	// The form in which npm states the checksum of a published version.
	const integrity = `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`;
	const lines = `file=${file}\nsha256=${sha256}\nintegrity=${integrity}\n`;
	fs.appendFileSync(process.env.GITHUB_OUTPUT, lines);
	console.log(lines);
}

try {
	main();
} catch (error) {
	console.log(`pack: ${error.message}`);
	process.exitCode = 1;
}
