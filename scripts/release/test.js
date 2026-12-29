#!/usr/bin/env node
// The rules of lib.js, the answer handling of registry.js, the order of pack.js and the checks of
// the packed file written in publish.yml, with invented data. No network and no processes; the only
// file read is publish.yml.
//   node scripts/release/test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const { pack } = require('./pack');
const { fetchPackument } = require('./registry');

const tests = [];
const test = (name, body) => tests.push({ name, body });

const here = { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: lib.REPOSITORY };
const manifest = { name: lib.PACKAGE, version: '1.0.3', publishConfig: { access: 'public' } };
const packument = () => ({
	name: lib.PACKAGE,
	'dist-tags': { latest: '1.0.1' },
	versions: { '1.0.1': {} },
	time: { '1.0.1': 'x', '1.0.0-rc.9': 'x' },
});
const expected = { version: '1.0.2', integrity: 'sha512-abc', latestBefore: '1.0.1' };
const released = () => ({
	'dist-tags': { latest: '1.0.1', next: '1.0.2' },
	versions: {
		'1.0.2': { dist: { integrity: 'sha512-abc', attestations: { provenance: {} } } },
	},
});

test('runs in our repository on github.com', () => lib.checkPlace(here));
test('refused on another host', () =>
	assert.throws(() => lib.checkPlace({ ...here, GITHUB_SERVER_URL: 'https://example.org' })));
test('refused in a fork', () =>
	assert.throws(() => lib.checkPlace({ ...here, GITHUB_REPOSITORY: 'x/n8n-nodes-0codekit' })));

test('final and release candidate tags are read', () => {
	assert.strictEqual(lib.versionFromTag('tag', 'v1.0.2'), '1.0.2');
	assert.strictEqual(lib.versionFromTag('tag', 'v1.0.2-rc.1'), '1.0.2-rc.1');
});
test('a branch is refused', () => assert.throws(() => lib.versionFromTag('branch', 'v1.0.2')));
test('other tag forms are refused', () => {
	const bad = ['1.0.2', 'v1.0', 'v01.0.2', 'v1.0.2-alpha', 'v1.0.2-rc', 'v1.0.2-rc.01'];
	bad.push('v1.0.2+build', 'v1.0.2;id', 'v1.0.2\n', ' v1.0.2', 'v1.0.2 --tag latest', '');
	for (const tag of bad) assert.throws(() => lib.versionFromTag('tag', tag), undefined, tag);
});

test('tag equal to package.json passes', () => lib.checkManifest(manifest, '1.0.3'));
test('tag v1.0.3 on version 1.0.2 is refused', () =>
	assert.throws(() => lib.checkManifest({ ...manifest, version: '1.0.2' }, '1.0.3'), /tag says/));
test('another package name is refused', () =>
	assert.throws(() => lib.checkManifest({ ...manifest, name: 'x' }, '1.0.3')));
test('a channel or registry in publishConfig is refused', () => {
	for (const publishConfig of [{ tag: 'latest' }, { registry: 'https://example.org/' }]) {
		assert.throws(() => lib.checkManifest({ ...manifest, publishConfig }, '1.0.3'));
	}
});

test('publishConfig may hold only access and registry', () => {
	const both = { access: 'public', registry: lib.REGISTRY };
	lib.checkManifest({ ...manifest, publishConfig: both }, '1.0.3');
	for (const extra of [{ provenance: false }, { '@0codekit:registry': 'https://example.org/' }]) {
		const publishConfig = { ...both, ...extra };
		assert.throws(() => lib.checkManifest({ ...manifest, publishConfig }, '1.0.3'), /only access/);
	}
});

test('a tag at the top of package.json is refused, whatever it says', () => {
	for (const tag of ['latest', 'next', '', null, false]) {
		assert.throws(() => lib.checkManifest({ ...manifest, tag }, '1.0.3'), /at the top/);
	}
});

// pack.js with invented files and programs: what `tar` answers stands for the packed manifest.
const packing = (packed) => {
	const written = [];
	const files = {
		rmSync: () => {},
		mkdirSync: () => {},
		readdirSync: () => ['a.tgz'],
		readFileSync: () => Buffer.from('bytes'),
		appendFileSync: (_, lines) => written.push(lines),
	};
	const run = (program) => (program === 'tar' ? JSON.stringify(packed) : '');
	const env = { VERSION: '1.0.3', GITHUB_OUTPUT: 'out' };
	return { written, start: () => pack({ env, files, run, log: () => {} }) };
};
test('the packed manifest is judged before the file is handed over', () => {
	const good = packing(manifest);
	good.start();
	assert.match(good.written.join(''), /^file=a\.tgz\nsha256=/);
	const changed = packing({ ...manifest, publishConfig: { tag: 'latest' } });
	assert.throws(changed.start, /publishConfig/);
	assert.deepStrictEqual(changed.written, []);
});

// The scripts of the publish job's two `node -e`, run here with what each would read: the list of
// entries of the file, then the manifest.
const publishJobCheck = (packed, entries = ['package/package.json', 'package/dist/a.js']) => {
	const workflow = path.join(__dirname, '../../.github/workflows/publish.yml');
	const scripts = /(tar -\S+) "\$FILE"[^|\n]*\| node -e '\n([\s\S]*?)\n +'\n/g;
	const found = [...fs.readFileSync(workflow, 'utf8').matchAll(scripts)];
	assert.deepStrictEqual(
		found.map((match) => match[1]),
		['tar -tzf', 'tar -xOzf'],
		'the checks of the publish job were not found',
	);
	const inputs = [entries.map((entry) => `${entry}\n`).join(''), JSON.stringify(packed)];
	found.forEach((match, i) => {
		const stdin = () => ({ readFileSync: () => inputs[i] });
		new Function('require', 'process', match[2])(stdin, { env: { VERSION: '1.0.3' } });
	});
};
test('the publish job refuses a tag at the top of the packed manifest', () => {
	publishJobCheck({ ...manifest, publishConfig: { access: 'public', registry: lib.REGISTRY } });
	for (const tag of ['latest', '', null]) {
		assert.throws(() => publishJobCheck({ ...manifest, tag }), /has a tag/);
	}
});
test('the publish job refuses other publishConfig keys in the packed manifest', () => {
	for (const publishConfig of [{ tag: 'latest' }, { access: 'public', provenance: false }]) {
		assert.throws(() => publishJobCheck({ ...manifest, publishConfig }), /holds/);
	}
});
test('the publish job refuses another registry in the packed manifest', () => {
	for (const registry of ['https://example.org/', 'https://registry.npmjs.org', '', null]) {
		const publishConfig = { access: 'public', registry };
		assert.throws(() => publishJobCheck({ ...manifest, publishConfig }), /not the npm registry/);
	}
});
test('the publish job refuses another access in the packed manifest', () => {
	for (const access of ['restricted', '', null]) {
		const publishConfig = { access, registry: lib.REGISTRY };
		assert.throws(() => publishJobCheck({ ...manifest, publishConfig }), /not public/);
	}
});

const refusedEntries = (extra, message) =>
	assert.throws(() => publishJobCheck(manifest, ['package/package.json', extra]), message);
test('the publish job refuses a second manifest in another folder', () =>
	refusedEntries('other/package.json', /unexpected entries/));
test('the publish job refuses a doubled package.json', () =>
	refusedEntries('package/package.json', /2 times/));
test('the publish job refuses an entry outside package/', () => {
	const bad = ['a.js', 'package', '/package/a.js', './package/a.js', 'package/../a.js'];
	bad.push('package/./package.json', 'package//package.json');
	for (const entry of bad) refusedEntries(entry, /unexpected entries/);
});
test('the publish job refuses a file without package/package.json', () =>
	assert.throws(() => publishJobCheck(manifest, ['package/a.js']), /0 times/));

test('a new version passes and reports latest', () =>
	assert.deepStrictEqual(lib.checkRegistry(packument(), '1.0.2'), { latest: '1.0.1' }));
test('a published version is refused', () =>
	assert.throws(() => lib.checkRegistry(packument(), '1.0.1'), /before/));
test('an unpublished version is refused', () =>
	assert.throws(() => lib.checkRegistry(packument(), '1.0.0-rc.9'), /before/));
test('an unreadable answer is refused', () => {
	for (const answer of [undefined, {}, { error: 'Not found' }, { ...packument(), name: 'x' }]) {
		assert.throws(() => lib.checkRegistry(answer, '1.0.2'), /not the document/);
	}
});

test('a correct publication has no finding', () =>
	assert.deepStrictEqual(lib.judgePublished(released(), expected), []));
test('a missing version is found', () =>
	assert.strictEqual(lib.judgePublished({ versions: {} }, expected).length, 1));
test('other bytes, no provenance, wrong channels are each found', () => {
	const cases = [
		(p) => (p.versions['1.0.2'].dist.integrity = 'sha512-other'),
		(p) => delete p.versions['1.0.2'].dist.attestations,
		(p) => delete p['dist-tags'].next,
		(p) => (p['dist-tags'].latest = '1.0.2'),
	];
	for (const spoil of cases) {
		const answer = released();
		spoil(answer);
		assert.strictEqual(lib.judgePublished(answer, expected).length, 1, String(spoil));
	}
});

const quiet = (attempts) => ({ attempts, wait: async () => {}, log: () => {} });
test('an npm that cannot be reached is never a pass', async () => {
	const unreachable = async () => {
		throw new Error('offline');
	};
	const found = await lib.awaitPublished(unreachable, expected, quiet(3));
	assert.deepStrictEqual(found, ['npm could not be read: offline']);
	assert.notStrictEqual((await lib.awaitPublished(unreachable, expected, quiet(0))).length, 0);
});
test('a version that shows up late passes', async () => {
	let asked = 0;
	const late = async () => (++asked < 3 ? { versions: {} } : released());
	assert.deepStrictEqual(await lib.awaitPublished(late, expected, quiet(3)), []);
	assert.strictEqual(asked, 3);
});

const failedAt = (check) => ({ status: 'failed', check, message: 'm' });
test('scanner: passed is green', () =>
	assert.strictEqual(lib.judgeScan(0, { status: 'passed' }, true).red, false));
test('scanner: lint findings are red only when blocking', () => {
	assert.strictEqual(lib.judgeScan(2, failedAt('eslint'), false).red, false);
	assert.strictEqual(lib.judgeScan(2, failedAt('eslint'), true).red, true);
});
test('scanner: provenance and source are always red', () => {
	for (const check of ['provenance', 'source', null]) {
		assert.strictEqual(lib.judgeScan(2, failedAt(check), false).red, true, String(check));
	}
});
test('scanner: incomplete, missing or contradicting results are red', () => {
	const cases = [
		[1, { status: 'error' }],
		[0, undefined],
		[0, failedAt('eslint')],
		[2, { status: 'passed' }],
		[null, undefined],
	];
	for (const [code, result] of cases) {
		assert.strictEqual(lib.judgeScan(code, result, false).red, true, `${code}`);
	}
});

test('a commit on main passes, and main is what is asked for', () => {
	const asked = [];
	lib.checkOnMain((args) => (asked.push(...args), 0));
	assert.deepStrictEqual(asked, [
		'merge-base',
		'--is-ancestor',
		'HEAD',
		'refs/remotes/origin/main',
	]);
});
test('a commit that is not on main, or git that cannot tell, is refused', () => {
	assert.throws(() => lib.checkOnMain(() => 1), /not on main/);
	for (const status of [128, null, undefined]) {
		assert.throws(() => lib.checkOnMain(() => status), /could not tell/, String(status));
	}
});

test('an answer without versions, dist-tags or latest is refused', () => {
	const { versions, ...noVersions } = packument();
	const { 'dist-tags': tags, ...noTags } = packument();
	for (const answer of [noVersions, noTags, { ...packument(), 'dist-tags': {} }]) {
		assert.throws(() => lib.checkRegistry(answer, '1.0.2'), /not the document/);
	}
});
test('after publishing, an answer without versions or dist-tags is never a pass', () => {
	const { versions, ...noVersions } = released();
	const { 'dist-tags': tags, ...noTags } = released();
	for (const answer of [undefined, {}, noVersions, noTags]) {
		assert.notStrictEqual(lib.judgePublished(answer, expected).length, 0);
	}
});
test('an answer of the registry that is not OK is an error', async () => {
	const answer = (ok) => async () => ({ ok, status: ok ? 200 : 503, json: async () => 'body' });
	assert.strictEqual(await fetchPackument(answer(true)), 'body');
	await assert.rejects(fetchPackument(answer(false)), /503/);
});

test('exactly one packed file is accepted', () => {
	assert.strictEqual(lib.onePackedFile(['a.tgz']), 'a.tgz');
	for (const files of [[], ['a.tgz', 'b.tgz'], ['a.txt']]) {
		assert.throws(() => lib.onePackedFile(files), /one packed file/);
	}
});

const output = (...lines) =>
	['built node: 1', 'baseline: v1, 1 entries', ...lines, '0 missing or changed, 1 new', ''].join(
		'\n',
	);
const hidden = '(a name that cannot be shown here: read the diff)';
test('new names are taken from the comparison output', () => {
	assert.deepStrictEqual(lib.newNames(output('new: a/b x: value "y"')), ['a/b x: value "y"']);
	assert.deepStrictEqual(lib.newNames(output()), []);
});
test('a name cannot leave the code block of the summary', () => {
	const bad = ['new: ```', 'new: a\r## ok', 'new: <b>', `new: ${'a'.repeat(201)}`, '## ok'];
	for (const line of bad) {
		assert.deepStrictEqual(lib.newNames(output(line)), [hidden], line);
	}
});
test('output of the name check that is cut off is an error', () => {
	for (const text of ['', 'new: a', 'baseline: v1\nnew: a\n']) {
		assert.throws(() => lib.newNames(text), /not complete/, text);
	}
});

async function main() {
	let failed = 0;
	for (const { name, body } of tests) {
		try {
			await body();
			console.log(`ok    ${name}`);
		} catch (error) {
			failed++;
			console.log(`FAIL  ${name}: ${error.message.split('\n')[0]}`);
		}
	}
	console.log(`${tests.length} tests, ${failed} failed`);
	process.exitCode = failed || !tests.length ? 1 : 0;
}

// Stays 1 if a test never finishes and node ends before the count is printed.
process.exitCode = 1;
main();
