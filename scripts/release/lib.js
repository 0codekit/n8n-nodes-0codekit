// The rules of a release, without network, files or processes, so that test.js can try each one.
'use strict';

const PACKAGE = '@0codekit/n8n-nodes-0codekit';
const REPOSITORY = '0codekit/n8n-nodes-0codekit';
const SERVER = 'https://github.com';
const REGISTRY = 'https://registry.npmjs.org/';
// The only channel a workflow writes to. A person moves `latest`.
const CHANNEL = 'next';

// v1.2.3 or v1.2.3-rc.4. No other suffix, no leading zeros, nothing before or after.
const NUMBER = '(?:0|[1-9][0-9]*)';
const TAG = new RegExp(`^v(${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-rc\\.${NUMBER})?)$`);

function checkPlace(env) {
	if (env.GITHUB_SERVER_URL !== SERVER || env.GITHUB_REPOSITORY !== REPOSITORY) {
		throw new Error(`a release runs only in ${SERVER}/${REPOSITORY}`);
	}
}

function versionFromTag(refType, refName) {
	if (refType !== 'tag') throw new Error('a release starts from a tag, not from a branch');
	const match = TAG.exec(refName || '');
	if (!match) {
		throw new Error(`tag ${JSON.stringify(refName)} is not v<major>.<minor>.<patch>[-rc.<n>]`);
	}
	return match[1];
}

// `git` runs git with these arguments and returns its exit status: 0 yes, 1 no. Anything else
// means git could not tell, which is refused too.
function checkOnMain(git) {
	const status = git(['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main']);
	if (status === 1) throw new Error('the tagged commit is not on main');
	if (status !== 0) throw new Error(`could not tell whether the commit is on main (${status})`);
}

// The one file that is published.
function onePackedFile(files) {
	if (files.length !== 1 || !files[0].endsWith('.tgz')) {
		throw new Error(`expected one packed file, found: ${files.join(', ') || 'none'}`);
	}
	return files[0];
}

function checkManifest(manifest, version) {
	if (manifest.name !== PACKAGE) throw new Error(`package name is not ${PACKAGE}`);
	if (manifest.version !== version) {
		throw new Error(`tag says ${version}, package.json says ${manifest.version}`);
	}
	// A `tag` at the top of package.json could redirect the channel, whatever it says.
	if (Object.hasOwn(manifest, 'tag')) {
		throw new Error('package.json has a tag at the top: the workflow alone chooses the channel');
	}
	const publishConfig = manifest.publishConfig || {};
	if (publishConfig.tag !== undefined) {
		throw new Error('publishConfig.tag is set: the workflow alone chooses the channel');
	}
	if (publishConfig.registry !== undefined && publishConfig.registry !== REGISTRY) {
		throw new Error(`publishConfig.registry is not ${REGISTRY}`);
	}
	// A key here could change how the file is published, so only the two needed are accepted.
	const unknown = Object.keys(publishConfig).filter((key) => !['access', 'registry'].includes(key));
	if (unknown.length) {
		throw new Error(`publishConfig may hold only access and registry, not: ${unknown.join(', ')}`);
	}
}

// `packument` is the registry's document of the whole package. Anything unexpected is an error:
// "could not tell" must never read as "not published yet".
function checkRegistry(packument, version) {
	const tags = packument && packument['dist-tags'];
	if (!packument || packument.name !== PACKAGE || !packument.versions || !tags || !tags.latest) {
		throw new Error('the answer of the registry is not the document of this package');
	}
	// `time` also keeps versions that were unpublished; their number cannot be used again.
	if (packument.versions[version] || (packument.time || {})[version]) {
		throw new Error(`version ${version} has been on npm before`);
	}
	return { latest: tags.latest };
}

// What is wrong with the published version; empty when nothing is.
function judgePublished(packument, { version, integrity, latestBefore }) {
	const found = [];
	const published = ((packument && packument.versions) || {})[version];
	if (!published) return [`version ${version} is not on npm`];
	const dist = published.dist || {};
	if (dist.integrity !== integrity) {
		found.push(`checksum on npm is ${dist.integrity}, packed was ${integrity}`);
	}
	if (!dist.attestations || !dist.attestations.provenance) {
		found.push('no provenance attestation on this version');
	}
	const tags = packument['dist-tags'] || {};
	if (tags[CHANNEL] !== version) found.push(`${CHANNEL} points to ${tags[CHANNEL]}`);
	if (tags.latest !== latestBefore) {
		found.push(`latest was ${latestBefore} before publishing and is ${tags.latest} now`);
	}
	return found;
}

// npm shows a new version only after some minutes, so ask again. The result of the last attempt
// counts; an npm that cannot be reached is a finding, never a pass.
async function awaitPublished(fetchPackument, expected, { attempts, wait, log }) {
	let found = ['npm was not asked'];
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			// Called without arguments: registry.js takes its own fetch function.
			found = judgePublished(await fetchPackument(), expected);
		} catch (error) {
			found = [`npm could not be read: ${error.message}`];
		}
		if (!found.length) return found;
		log(`attempt ${attempt}: ${found.join('; ')}`);
		if (attempt < attempts) await wait();
	}
	return found;
}

// n8n's scanner: exit 0 passed, 1 incomplete, 2 failed; the JSON result says the same in words.
// Lint findings are reported only until `blocking` is true. Missing provenance, a source the
// scanner rejects, an incomplete scan and an answer that contradicts itself are always red.
function judgeScan(exitCode, result, blocking) {
	const status = result && result.status;
	if (exitCode === 0 && status === 'passed') return { red: false, text: 'passed' };
	if (exitCode === 2 && status === 'failed') {
		const text = `failed at "${result.check}": ${result.message}`;
		return { red: blocking || result.check !== 'eslint', text };
	}
	return {
		red: true,
		text: `no usable result (exit code ${exitCode}, status ${status || 'missing'})`,
	};
}

// What a name may consist of in the run summary. No backtick and no control character, so that
// nothing can leave the code block it is shown in.
const SHOWABLE = /^[A-Za-z0-9 _.,:/"'()[\]{}*@=+-]{1,200}$/;

// The lines of name-baseline.js that name what the published version did not have. They stand
// between its "baseline:" line and its closing count; any other line there (a name with a line
// break) or a name outside the pattern is shown as such, never dropped.
function newNames(output) {
	const lines = output.split('\n');
	const start = lines.findIndex((line) => line.startsWith('baseline: '));
	let end = lines.length - 1;
	while (end > start && !/^[0-9]+ missing or changed, [0-9]+ new$/.test(lines[end])) end--;
	if (start < 0 || end <= start) throw new Error('the output of the name check is not complete');
	return lines.slice(start + 1, end).map((line) => {
		const name = line.startsWith('new: ') ? line.slice('new: '.length) : '';
		return SHOWABLE.test(name) ? name : '(a name that cannot be shown here: read the diff)';
	});
}

module.exports = {
	PACKAGE,
	REPOSITORY,
	SERVER,
	REGISTRY,
	CHANNEL,
	checkPlace,
	checkOnMain,
	onePackedFile,
	versionFromTag,
	checkManifest,
	checkRegistry,
	judgePublished,
	awaitPublished,
	judgeScan,
	newNames,
};
