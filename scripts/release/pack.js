#!/usr/bin/env node
// Packs the package into one file, checks the manifest inside it and records its checksums.
// Runs on a fresh build.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { checkManifest, onePackedFile } = require('./lib');

const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'release-out');

// test.js passes its own `files`, `run` and `log`.
function pack({ env, files = fs, run = execFileSync, log = console.log }) {
	files.rmSync(out, { recursive: true, force: true });
	files.mkdirSync(out);
	run('npm', ['pack', '--ignore-scripts', '--pack-destination', out], {
		cwd: root,
		stdio: 'inherit',
	});
	const file = onePackedFile(files.readdirSync(out));
	// The manifest that was packed, not the one in the folder: the build ran in between.
	const manifest = run('tar', ['-xOzf', path.join(out, file), 'package/package.json'], {
		encoding: 'utf8',
	});
	checkManifest(JSON.parse(manifest), env.VERSION);
	const bytes = files.readFileSync(path.join(out, file));
	const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
	// The form in which npm states the checksum of a published version.
	const integrity = `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`;
	const lines = `file=${file}\nsha256=${sha256}\nintegrity=${integrity}\n`;
	files.appendFileSync(env.GITHUB_OUTPUT, lines);
	log(lines);
}

module.exports = { pack };

if (require.main === module) {
	try {
		pack({ env: process.env });
	} catch (error) {
		console.log(`pack: ${error.message}`);
		process.exitCode = 1;
	}
}
