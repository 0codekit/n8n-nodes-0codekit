#!/usr/bin/env bash
# The one verify command of n8n-nodes-0codekit. Agents and developers run exactly this.
#   scripts/verify.sh           everything
#   scripts/verify.sh --quick   the same here: every check of this repo is fast
# Exit 0 only if every check ran and passed. A missing tool is a failure, never a skip.
# The node has no tests; only the rules of a release have (scripts/release/test.js). Green says
# the package builds, passes both lint configurations, keeps the stored names of the last
# published version and would contain only built files. It does not say that an operation works.
set -u
# Everything below, including the removal of dist/, needs to run in the repo folder.
CDPATH= cd "$(dirname "$0")/.." || exit 1

fail=0
summary=()
step() {
	local name="$1"
	shift
	echo
	echo "=== $name"
	if "$@"; then
		summary+=("ok    $name")
	else
		summary+=("FAIL  $name")
		fail=1
	fi
}

# pnpm 11 stops an install when a dependency has an install script nobody approved, and checks
# the installed packages again before every script. The publish workflow uses pnpm 10, which
# does neither. Both are switched off for the calls of this script only, so it behaves the same
# with either version, and no install script of a dependency is approved. A pnpm older than 10
# runs such scripts by itself, so the install below also says --ignore-scripts. pnpm 11 still
# leaves a pnpm-workspace.yaml with an open question in the folder after an install: never
# commit it.
PNPM=(pnpm --config.strict-dep-builds=false --config.verify-deps-before-run=false)

# The package must contain the built files, the entry file and the three files npm always adds,
# nothing else: no source, no configuration, no file somebody left in the folder. Everything
# below dist/ counts as built, so dist/ is deleted before the build. An existing node_modules is
# not compared with the lock file. A fresh clone has neither.
package_files() {
	local listing
	listing="$(npm pack --dry-run --json --ignore-scripts 2>/dev/null)" || {
		echo "verify: npm pack --dry-run failed"
		return 1
	}
	printf '%s' "$listing" | node -e '
		let text = "";
		process.stdin.on("data", (chunk) => (text += chunk));
		process.stdin.on("end", () => {
			const files = JSON.parse(text)[0].files.map((f) => f.path);
			const allowed = (p) => p.startsWith("dist/") || ["package.json", "README.md", "LICENSE.md", "index.js"].includes(p);
			const foreign = files.filter((p) => !allowed(p));
			const built = files.filter((p) => p.startsWith("dist/") && p.endsWith(".js"));
			const cache = files.filter((p) => p.endsWith(".tsbuildinfo"));
			console.log(`${files.length} files, ${built.length} built .js files`);
			for (const p of foreign) console.log(`not expected in the package: ${p}`);
			for (const p of cache) console.log(`build cache in the package: ${p}`);
			if (!files.includes("dist/nodes/CodeKit/CodeKit.node.js")) console.log("the built node is missing: dist/nodes/CodeKit/CodeKit.node.js");
			if (!files.includes("dist/credentials/CodeKitApi.credentials.js")) console.log("the built credential is missing: dist/credentials/CodeKitApi.credentials.js");
			const ok = foreign.length === 0 && cache.length === 0 && files.includes("dist/nodes/CodeKit/CodeKit.node.js") && files.includes("dist/credentials/CodeKitApi.credentials.js");
			process.exit(ok ? 0 : 1);
		});
	'
}

if [ ! -d node_modules ]; then
	step "install (pnpm install --frozen-lockfile --ignore-scripts)" "${PNPM[@]}" install --frozen-lockfile --ignore-scripts
fi
step "release rules (scripts/release/test.js)" node scripts/release/test.js
# Without this, files that another branch built stay in dist/ and get into the package.
step "clean (delete dist/)" rm -rf dist
step "build (tsc, icons)" "${PNPM[@]}" run build
step "stored names (baseline/n8n.json)" node scripts/verify/name-baseline.js
step "lint (eslint nodes credentials package.json)" "${PNPM[@]}" run lint
step "lint before publishing (.eslintrc.prepublish.js)" "${PNPM[@]}" exec eslint -c .eslintrc.prepublish.js nodes credentials package.json
step "package content (npm pack --dry-run)" package_files

echo
echo "=== verify n8n-nodes-0codekit"
printf '%s\n' "${summary[@]}"
echo "no tests of the node: nothing here calls the API"
exit "$fail"
