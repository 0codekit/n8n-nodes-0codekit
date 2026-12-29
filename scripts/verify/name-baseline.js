#!/usr/bin/env node
// Compares the stored names of the built node with those of the last published version.
// n8n keeps these names in saved workflows: a missing or changed one is red, a new one is listed.
//
//   node scripts/verify/name-baseline.js [--root <dir>] [--baseline <file>]
//   node scripts/verify/name-baseline.js --write --from <version> [--root <dir>] [--baseline <file>]
//
// --write replaces the baseline. Run it only on a build of a published version; verify.sh never
// passes it.
'use strict';
const fs = require('fs');
const path = require('path');
const Module = require('module');

// Below these numbers the node is empty or half loaded, whatever the comparison says.
const MINIMUM = { resources: 10, operations: 100, parameters: 300 };

// The descriptions need nothing from n8n-workflow, but built files may require it, and the
// installed version cannot always be loaded. Stand in for it only when loading it fails.
const originalLoad = Module._load;
let standIn;
Module._load = function (request, ...rest) {
	if (request === 'n8n-workflow' && standIn) return standIn;
	try {
		return originalLoad.call(this, request, ...rest);
	} catch (error) {
		if (request !== 'n8n-workflow') throw error;
		console.log(`n8n-workflow cannot be loaded, stood in for: ${error.message.split('\n')[0]}`);
		standIn = new Proxy({}, { get: (_, key) => (key === '__esModule' ? true : class extends Error {}) });
		return standIn;
	}
};

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Object keys sorted, so that equal data gives equal text.
function stable(value) {
	if (Array.isArray(value)) return value.map(stable);
	if (value === null || typeof value !== 'object') return value;
	return Object.fromEntries(
		Object.keys(value)
			.sort(byCodePoint)
			.map((key) => [key, stable(value[key])]),
	);
}
const text = (value) => JSON.stringify(stable(value));
const sortValues = (values) => [...values].sort((a, b) => byCodePoint(text(a), text(b)));

// A hidden field that only carries the request. Its value is always the empty default, which n8n
// does not store, so these are left out on purpose.
const carriesRequestOnly = (property) =>
	property.type === 'hidden' && property.routing !== undefined && property.default === '';

// What an entry of `options` or `values` is. Anything else stops the check.
function kind(item, at) {
	if (typeof item.name === 'string') {
		if (typeof item.type === 'string') return 'field';
		if (item.type === undefined && Array.isArray(item.values)) return 'group';
		if (item.type === undefined && item.values === undefined && item.value !== undefined) {
			return 'value';
		}
	}
	throw new Error(`unknown structure at ${at}: ${JSON.stringify(item).slice(0, 120)}`);
}

// One entry per parameter and per resource and operation it belongs to. `where` says where a
// parameter of a collection sits: in the resource and operation of its parent.
function walk(properties, prefix, where, inherited, found) {
	for (const property of properties) {
		const name = `${prefix}${property.name}`;
		if (kind(property, name) !== 'field') throw new Error(`not a parameter: ${name}`);
		found.seen.add(property);
		if (carriesRequestOnly(property)) {
			found.leftOut.add(property);
			continue;
		}
		const display = property.displayOptions || {};
		if (display.hide) throw new Error(`displayOptions.hide is not supported: ${name}`);

		// Conditions other than resource and operation, for example a second selector.
		const when = { ...inherited };
		let places = [where];
		for (const [key, values] of Object.entries(display.show || {})) {
			if (!Array.isArray(values)) throw new Error(`display condition is not a list: ${name}`);
			if (!prefix && !where.credential && (key === 'resource' || key === 'operation')) continue;
			when[key] = sortValues(values);
		}
		if (!prefix && !where.credential) {
			const show = display.show || {};
			places = (show.resource || ['*']).flatMap((resource) =>
				(show.operation || ['*']).map((operation) => ({ resource, operation })),
			);
		}

		// A collection can hold parameters, named groups of parameters, or both.
		const options = property.options || [];
		const kinds = options.map((item) => kind(item, name));
		const groups = options.filter((_, index) => kinds[index] === 'group');
		const fields = options.filter((_, index) => kinds[index] === 'field');
		const allowed = {
			options: ['value'],
			multiOptions: ['value'],
			collection: ['field', 'group'],
			fixedCollection: ['group'],
		}[property.type];
		if (kinds.some((item) => !(allowed || []).includes(item))) {
			throw new Error(`unknown structure: options of ${property.type} ${name}`);
		}
		if (property.modes && property.type !== 'resourceLocator') {
			throw new Error(`unknown structure: modes of ${property.type} ${name}`);
		}

		let values;
		if (property.type === 'options' || property.type === 'multiOptions') {
			values = options.map((option) => option.value);
		} else if (property.type === 'fixedCollection' || groups.length) {
			values = groups.map((group) => group.name);
		} else if (property.type === 'resourceLocator') {
			values = (property.modes || []).map((mode) => mode.name);
			for (const mode of property.modes || []) found.seen.add(mode);
		}

		for (const place of places) {
			const entry = { ...place, path: name, type: property.type };
			if (property.typeOptions && property.typeOptions.multipleValues) entry.multiple = true;
			if (property.required === true) entry.required = true;
			if (Object.keys(when).length) entry.when = stable(when);
			if (property.default !== undefined) entry.default = stable(property.default);
			if (values) entry.values = sortValues(values);
			found.entries.push(entry);

			walk(fields, `${name}.`, place, when, found);
			for (const group of groups) {
				walk(group.values, `${name}.${group.name}.`, place, when, found);
			}
		}
	}
}

// A second look that knows nothing about the node type: every object with a name and a type must
// have been walked. `routing` and `default` hold request and value data, not parameters.
function unread(value, seen, at, looked = new Set()) {
	if (value === null || typeof value !== 'object' || looked.has(value)) return [];
	looked.add(value);
	const here =
		typeof value.name === 'string' && typeof value.type === 'string' && !seen.has(value)
			? [`${at} (${value.name})`]
			: [];
	return here.concat(
		Object.entries(value)
			.filter(([key]) => key !== 'routing' && key !== 'default')
			.flatMap(([key, child]) => unread(child, seen, `${at}.${key}`, looked)),
	);
}

// Same name, same place, same conditions, different defaults: their order decides which default
// counts, so it is recorded.
function numberAlike(entries) {
	const alike = new Map();
	for (const entry of entries) {
		const key = text([identity(entry), entry.when || null]);
		if (!alike.has(key)) alike.set(key, []);
		alike.get(key).push(entry);
	}
	for (const list of alike.values()) {
		if (new Set(list.map((entry) => text(entry.default))).size < 2) continue;
		list.forEach((entry, index) => (entry.nth = index + 1));
	}
}

function instances(root, files) {
	return files.flatMap((file) => {
		const exported = require(path.join(root, file));
		const classes = Object.values(exported).filter((value) => typeof value === 'function');
		if (!classes.length) throw new Error(`no class exported by ${file}`);
		return classes.map((Class) => new Class());
	});
}

// What the package in `root` would register in n8n.
function read(root) {
	const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
	const names = [`package ${manifest.name}`];
	const found = { entries: [], seen: new Set(), leftOut: new Set() };
	const missed = [];
	for (const credential of instances(root, manifest.n8n.credentials)) {
		names.push(`credential ${credential.name}`);
		walk(credential.properties, '', { credential: credential.name }, {}, found);
		missed.push(...unread(credential, found.seen, `credential ${credential.name}`));
	}
	for (const { description } of instances(root, manifest.n8n.nodes)) {
		names.push(`node ${description.name}`);
		for (const version of [].concat(description.version)) {
			names.push(`node ${description.name} version ${version}`);
		}
		for (const credential of description.credentials || []) {
			names.push(`node ${description.name} uses credential ${credential.name}`);
		}
		// Once published, the tool variant of the node is a stored name like any other.
		if (description.usableAsTool) names.push(`node ${description.name} usable as tool`);
		walk(description.properties, '', {}, {}, found);
		missed.push(...unread(description, found.seen, `node ${description.name}`));
	}
	if (missed.length) throw new Error(`not read by this check:\n${missed.join('\n')}`);
	numberAlike(found.entries);
	return {
		names: names.sort(byCodePoint),
		entries: found.entries,
		fields: found.seen.size,
		leftOut: found.leftOut.size,
	};
}

function count({ entries }) {
	const node = entries.filter((entry) => !entry.credential);
	const sum = (list) => list.reduce((total, entry) => total + (entry.values || []).length, 0);
	return {
		resources: sum(node.filter((entry) => entry.path === 'resource')),
		operations: sum(node.filter((entry) => entry.path === 'operation')),
		parameters: node.length,
		'credential fields': entries.length - node.length,
		values: sum(entries),
	};
}

function tooFew(label, data) {
	const found = count(data);
	return Object.entries(MINIMUM)
		.filter(([what, minimum]) => found[what] < minimum)
		.map(([what, minimum]) => `${label}: only ${found[what]} ${what}, expected at least ${minimum}`);
}

const identity = (entry) =>
	text([entry.credential || entry.resource, entry.operation || '', entry.path]);

function label(entry) {
	const place = entry.credential
		? `credential ${entry.credential}`
		: `${entry.resource}/${entry.operation}`;
	const when = entry.when ? ` (shown when ${text(entry.when)})` : '';
	return `${place} ${entry.path}${when}`;
}

// A parameter must still be shown everywhere it was shown before; showing it in more places is fine.
const shownAsBefore = (before, now) =>
	Object.entries(now.when || {}).every(
		([key, values]) =>
			before.when && before.when[key] && before.when[key].every((value) => values.includes(value)),
	);

function differences(before, now) {
	const found = [];
	for (const field of ['type', 'multiple', 'default']) {
		if (text(before[field]) !== text(now[field])) {
			found.push(`${field} was ${text(before[field])}, is ${text(now[field])}`);
		}
	}
	const values = new Set((now.values || []).map(text));
	for (const value of before.values || []) {
		if (!values.has(text(value))) found.push(`value ${text(value)} is gone`);
	}
	if (!shownAsBefore(before, now)) {
		found.push(`display condition was ${text(before.when)}, is ${text(now.when)}`);
	}
	// n8n refuses to start a workflow with an empty required field. No longer required is fine.
	if (now.required && !before.required) found.push('is required now');
	if ((before.nth || 1) !== (now.nth || 1)) {
		found.push('order among same-named parameters changed, and with it which default counts');
	}
	return found;
}

// Where an entry can answer for this one: its own place, or shown for all operations.
function lookup(map, entry) {
	const keys = [identity(entry)];
	if (!entry.credential) {
		keys.push(identity({ ...entry, operation: '*' }));
		keys.push(identity({ ...entry, resource: '*', operation: '*' }));
	}
	return [...new Set(keys)].flatMap((key) => map.get(key) || []);
}

function byIdentity(entries, wrap) {
	const map = new Map();
	for (const entry of entries) {
		const key = identity(entry);
		if (!map.has(key)) map.set(key, []);
		map.get(key).push(wrap(entry));
	}
	return map;
}

const isEmpty = (value) =>
	value === undefined ||
	value === null ||
	value === '' ||
	(typeof value === 'object' && Object.keys(value).length === 0);

// A saved workflow has no value for a new parameter. If it is required and its default is empty,
// every saved workflow of an existing operation stops starting.
function newRequired(baseline, entries) {
	const operations = new Map();
	for (const entry of baseline.entries) {
		if (entry.path === 'operation' && !entry.credential) {
			operations.set(entry.resource, entry.values || []);
		}
	}
	const before = byIdentity(baseline.entries, (entry) => entry);
	const places = ({ credential, resource, operation, path: name }) => {
		if (credential) {
			return baseline.names.includes(`credential ${credential}`)
				? [{ credential, path: name }]
				: [];
		}
		return (resource === '*' ? [...operations.keys()] : [resource]).flatMap((one) =>
			(operations.get(one) || [])
				.filter((known) => operation === '*' || operation === known)
				.map((known) => ({ resource: one, operation: known, path: name })),
		);
	};
	return entries
		.filter((entry) => entry.required && isEmpty(entry.default))
		.filter((entry) =>
			places(entry).some((place) => {
				// Below a parameter that is new itself, nothing saved can lack the value.
				const top = { ...place, path: place.path.split('.')[0] };
				const parentKnown = top.path === place.path || lookup(before, top).length > 0;
				return parentKnown && lookup(before, place).length === 0;
			}),
		)
		.map((entry) => `new and required with an empty default: ${label(entry)}`);
}

function compare(baseline, current) {
	const red = [];
	const added = [];
	for (const name of baseline.names) {
		if (!current.names.includes(name)) red.push(`missing: ${name}`);
	}
	for (const name of current.names) {
		if (!baseline.names.includes(name)) added.push(name);
	}

	// A condition on the node version that covers every published version hides nothing.
	const versions = baseline.names
		.map((name) => / version ([\d.]+)$/.exec(name))
		.filter(Boolean)
		.map((match) => Number(match[1]));
	const entries = current.entries.map((entry) => {
		const shown = entry.when && entry.when['@version'];
		if (!shown || !versions.every((version) => shown.includes(version))) return entry;
		const when = { ...entry.when };
		delete when['@version'];
		const copy = { ...entry, when };
		if (!Object.keys(when).length) delete copy.when;
		return copy;
	});
	const candidates = byIdentity(entries, (entry) => ({ entry, used: new Set() }));
	const slot = (entry) => text([entry.credential || entry.resource, entry.operation || '']);
	red.push(...newRequired(baseline, entries));

	// The same name can occur more than once in one operation. Identical entries pair up first,
	// then compatible ones; a current entry answers for one baseline entry per place only.
	const matched = new Map();
	const fits = [
		(before, now) => text(before) === text(now),
		(before, now) => differences(before, now).length === 0,
	];
	for (const fit of fits) {
		for (const before of baseline.entries) {
			if (matched.has(before)) continue;
			const hit = lookup(candidates, before).find(
				(candidate) => !candidate.used.has(slot(before)) && fit(before, candidate.entry),
			);
			if (!hit) continue;
			hit.used.add(slot(before));
			matched.set(before, hit.entry);
		}
	}

	for (const before of baseline.entries) {
		const now = matched.get(before);
		if (now) {
			const known = new Set((before.values || []).map(text));
			for (const value of now.values || []) {
				if (!known.has(text(value))) added.push(`${label(before)}: value ${text(value)}`);
			}
			continue;
		}
		const same = lookup(candidates, before);
		const closest = same.find((candidate) => !candidate.used.has(slot(before))) || same[0];
		red.push(
			closest
				? `changed: ${label(before)}: ${differences(before, closest.entry).join('; ') || 'one of several is gone'}`
				: `missing: ${label(before)}`,
		);
	}
	for (const list of candidates.values()) {
		for (const { entry, used } of list) {
			if (!used.size) added.push(`${label(entry)}: parameter, default ${text(entry.default)}`);
		}
	}
	return { red, added };
}

// One entry per line; a long one is spread out, so that a diff shows the value that changed.
function serialise(from, { names, entries }) {
	const lines = entries
		.map((entry) => ({ entry, sort: text([identity(entry), entry]) }))
		.sort((a, b) => byCodePoint(a.sort, b.sort))
		.map(({ entry }) => {
			const line = JSON.stringify(entry);
			return line.length <= 160 ? line : JSON.stringify(entry, null, '\t');
		});
	return [
		'{',
		`"from": ${JSON.stringify(from)},`,
		`"names": ${JSON.stringify(names, null, '\t')},`,
		'"entries": [',
		lines.join(',\n'),
		']',
		'}',
		'',
	].join('\n');
}

function main(args) {
	const options = { root: path.resolve(__dirname, '../..'), baseline: undefined, write: false };
	while (args.length) {
		const flag = args.shift();
		if (flag === '--write') options.write = true;
		else if (['--root', '--baseline', '--from'].includes(flag) && args.length) {
			options[flag.slice(2)] = args.shift();
		} else throw new Error(`unknown or incomplete argument: ${flag}`);
	}
	const root = path.resolve(options.root);
	const file = path.resolve(options.baseline || path.join(__dirname, '../../baseline/n8n.json'));
	const current = read(root);
	const found = Object.entries(count(current))
		.map(([what, number]) => `${number} ${what}`)
		.join(', ');

	if (options.write) {
		if (!options.from) throw new Error('--write needs --from <published version>');
		const short = tooFew('built node', current);
		if (short.length) throw new Error(short.join('\n'));
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, serialise(options.from, current));
		console.log(`baseline written from ${options.from}: ${found}`);
		return 0;
	}

	const baseline = JSON.parse(fs.readFileSync(file, 'utf8'));
	const short = [...tooFew('baseline', baseline), ...tooFew('built node', current)];
	const { red, added } = compare(baseline, current);
	console.log(`built node: ${found}`);
	console.log(
		`read ${current.fields} parameter objects, ${current.leftOut} of them left out (hidden, request only)`,
	);
	console.log(`baseline: ${baseline.from}, ${baseline.entries.length} entries`);
	for (const line of added) console.log(`new: ${line}`);
	for (const line of [...short, ...red]) console.log(line);
	console.log(`${red.length} missing or changed, ${added.length} new`);
	return red.length || short.length ? 1 : 0;
}

try {
	process.exitCode = main(process.argv.slice(2));
} catch (error) {
	console.log(`name baseline: ${error.message}`);
	process.exitCode = 1;
}
