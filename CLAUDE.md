# n8n-nodes-0codekit

The community node `@0codekit/n8n-nodes-0codekit` for n8n, published to npm. Customers install
it into their n8n and build workflows with it; n8n saves those workflows with **our names in
them**. An update replaces the code under every saved workflow at once.

This file holds what is true for this repo and is public. Process rules for maintainers and
agents come from the internal `ock` plugin (minimum version: `ock` 0.3.0); read the notes on
this repo in the plugin's page on integrations before a run.

## Map

| Path | What |
|---|---|
| `nodes/CodeKit/CodeKit.node.ts` | the one node: its description, the list of resources, the base address of every request (`requestDefaults.baseURL`) |
| `nodes/CodeKit/actions/resource.types.ts` | enum of the resource values |
| `nodes/CodeKit/actions/<resource>/operation.types.ts` | enum of the operation values of one resource |
| `nodes/CodeKit/actions/<resource>/<operation>.operation.ts` | one operation: its `option` (name, value, action text) and its `description` (fields, and the request in a hidden `routing` field) |
| `nodes/CodeKit/actions/<resource>/index.ts` | imports the operations of the resource and puts them into the node |
| `credentials/CodeKitApi.credentials.ts` | the credential: one field `apiKey`, sent in the header `auth`, with `ipaas: n8n` |
| `nodes/CodeKit/resources/`, `nodes/CodeKit/helpers/` | option lists (countries, currencies, languages) and helpers |
| `gulpfile.js` | copies the icons into the build folder |
| `baseline/n8n.json` | the stored names of the last published version; the file says which one (`from`) |
| `scripts/verify.sh`, `scripts/verify/name-baseline.js` | the verify command, and the comparison of the built node with the baseline |
| `.github/workflows/publish.yml` | on a version tag, on GitHub only: verify, pack one file, wait for a maintainer's approval, publish it to the npm channel `next`, check the result |
| `scripts/release/` | the checks of that workflow; `node scripts/release/test.js` tries their rules without network |

TypeScript, compiled by `tsc` to CommonJS in the folder dist (the build folder, not in git);
only that folder is published (`files` in `package.json`). Node 20.15 or newer, **pnpm**, lock
file `pnpm-lock.yaml`. Tabs, Prettier, ESLint with `eslint-plugin-n8n-nodes-base`.
**The node has no tests**; only the release rules have some (`scripts/release/test.js`).

## House patterns

- **Stored names are frozen.** The node name `codeKit`, the credential name `codeKitApi` and
  its field `apiKey`, every resource and operation value, every parameter `name`, every option
  `value`, every `default`. Add, never rename or remove. A changed default changes every saved
  workflow that never set the field.
- **The stored values live in the enums.** Options are written `value: OperationType.X`, so the
  text in `operation.types.ts` and `resource.types.ts` is what workflows hold. The member name
  (`VALIDATE_EMAIL`) is code and may change; the text behind it (`'validateemail'`) may not.
- **A wrong request path is repaired in the `url` of the operation, written out.** Many
  operations build the path from the enums (`` `/${ResourceType.BUSINESS}/${OperationType.X}` ``).
  Where the API's path differs from the stored value, write the path as text
  (`` `/${ResourceType.OPERATOR}/utm/build` ``). Never "correct" the enum.
- **What ships is the built description, not the folder.** An operation file that no `index.ts`
  imports is not in the node; a resource whose `index.ts` exports no fields shows none. After a
  change, look at the built node (the file CodeKit.node.js below dist/nodes/CodeKit, there
  after the verify script ran), not only at the diff.
- **Requests are declared, relative to the base address.** `routing.request.url` starts with
  `/`, or with `=/` where the path is an expression. No operation names a host of its own; the
  key travels with every request.
- **No runtime dependencies.** `dependencies` stays empty; `n8n-workflow` is a peer dependency
  (a platform rule for verified community nodes).
- **Paths and body fields are checked against the API itself**, not against this node's
  descriptions. How a maintainer does that is in the plugin.

## Verify

```
scripts/verify.sh
```

Tries the release rules, deletes the build folder, builds, compares the stored names with the
baseline, lint, the stricter lint that runs before publishing, and the list of files the package
would contain (no build cache file among them). The publish workflow runs it on a version tag.
Green means: the script exited 0 and every line of its summary says `ok`. It cannot say that an
operation works: nothing here calls the API.

With pnpm 11, an install leaves a new `pnpm-workspace.yaml` in the folder (it asks whether a
dependency may run its install script). **Do not commit it**: it decides what runs on install.

The baseline for "no name changed" is `baseline/n8n.json`, the stored names of the published
version. The verify script compares the built node and credential with it.

- **Red:** a published name or option value that is missing; a changed default or type; a field
  that takes one value where it took several, or the reverse; a field shown in fewer places; a
  field that becomes required, or a new required one with an empty default in an existing
  operation; same-named fields in another order where their defaults differ; `usableAsTool`
  switched off after a release had it; `displayOptions.hide`, a malformed entry in `options`
  or `values`, or a named and typed entry the check did not read.
- **Green, and listed:** a new name or value.
- **Not seen:** request paths, methods and bodies (`routing`), and hidden fields that only carry
  a request; display texts and the order of options; `typeOptions` other than `multipleValues`
  (limits, loaded options); outputs; what an expression stored by a customer evaluates to; a
  required field with an empty default that a wider condition on a second selector newly shows.
  Not every structure the check does not know is noticed: a new parameter type, or untyped
  entries under a new key, can pass.

Never edit the file to make a change pass. After a release it is written anew from a build of the
published version, never by the verify script:
`node scripts/verify/name-baseline.js --write --from <version>`.

**No test ever runs against the production API.** Live tests are described in the plugin.

## Human decides

- The version number, what goes into a release, and publishing: a maintainer decides. No agent
  runs a publish command, makes a version tag or creates a release. A maintainer pushes the tag
  `v<version>`; the publish workflow starts when that tag reaches GitHub, waits for an approval
  and publishes to `next`. A maintainer moves `latest`. GitHub is to be used only as a mirror of
  this repo: nothing is committed or merged there.
- Every new name and every default, before it is written (it is frozen from the first release).
- Any change to a stored name. The default answer is no.
- Every change to `package.json`, `credentials/**`, the workflows, this file, the verify
  scripts, `scripts/release/**` or `baseline/n8n.json`, and every changed base address.
