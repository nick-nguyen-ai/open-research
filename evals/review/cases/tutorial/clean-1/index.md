---
id: find-duplicate-prompt-keys
title: Find duplicate keys in a YAML prompt library with the yaml package
type: tutorial
authors:
  - name: Fixture Author
    handle: fixture-author
category: prompting
tags: [yaml, prompts, node]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Node.js
    version: "24.12.0"
  - name: npm
    version: "11.6.2"
  - name: yaml
    version: "2.9.1"
  - name: GNU bash
    version: "5.2.37(1)-release"
  - name: GNU sed
    version: "4.9"
---

## Outcome

> **You will have:** a prompt library, `prompts.yaml`, whose report from `find-duplicate-keys.mjs` lists no duplicate key.
> **Why it matters:** a duplicated key gives two different prompts the same name, so the library no longer says which prompt that name means.
> **You should already know:** how to run commands in bash, and that a YAML file maps keys to values.
> **Time:** 10 minutes.
> **For:** a colleague who keeps model prompts in one YAML file and wants a check before each release.

The end result is this report from the Verify step, with an empty list of duplicates:

```output file=results/other-01/a4e-clean-runs/find-duplicate-prompt-keys/other-01/out/verify.json
{
  "file": "prompts.yaml",
  "top_level_keys": 13,
  "duplicates": []
}
```

## Prerequisites

You need these tools and access before step 1; the Setup section installs the one package the steps use.

- Node.js 24.12.0 and npm 11.6.2, as the author declared them.
- GNU bash 5.2.37, which the clean run used, and GNU sed 4.9, as the author declared it; step 3 uses its `-i` option.
- Access to the npm registry for the one install in Setup.
- No cost: no step calls a model or a paid service.

## Setup

Make a new empty folder and copy this Tutorial's `evidence/` folder into it, so that the new folder holds `evidence/code/`. Run these lines from the new folder.

```bash
npm install yaml@2.9.1
mkdir -p out
```

The first line installs yaml 2.9.1, pinned, into `node_modules/` in this folder. The second makes the folder where the steps save their reports.

## Steps

The steps check the sample library, then fix its one duplicate key in a copy, so the sample itself stays unchanged.

### 1. Check the sample prompt library for duplicate keys

Run the finder on the sample library and save its report.

```bash
node evidence/code/find-duplicate-keys.mjs evidence/code/sample/prompts.yaml > out/step-1.json
```

```output file=results/other-01/a4e-clean-runs/find-duplicate-prompt-keys/other-01/out/step-1.json
{
  "file": "evidence/code/sample/prompts.yaml",
  "top_level_keys": 13,
  "duplicates": [
    {
      "key": "refund-reply",
      "first_line": 6,
      "line": 22
    }
  ]
}
```

The report counts 13 top-level keys and names `refund-reply` twice: on line 6 and again on line 22. [claim:sample-keys]

### 2. Copy the sample library into this folder

Copy the sample library to `prompts.yaml`, the file the next steps change.

```bash
cp evidence/code/sample/prompts.yaml prompts.yaml
```

This step prints nothing.

### 3. Rename the second refund-reply key

Rename the key on line 22 of `prompts.yaml` to `refund-reply-short`, a name for the shorter prompt it holds.

```bash
sed -i '22s/^refund-reply:/refund-reply-short:/' prompts.yaml
```

This step prints nothing. In your own library, rename or remove each duplicate the report names, by hand.

## Verify

Check the renamed library again and save the report in `out/verify.json`.

```bash
node evidence/code/find-duplicate-keys.mjs prompts.yaml > out/verify.json
```

```output file=results/other-01/a4e-clean-runs/find-duplicate-prompt-keys/other-01/out/verify.json
{
  "file": "prompts.yaml",
  "top_level_keys": 13,
  "duplicates": []
}
```

You have the outcome when `duplicates` is an empty list. The library still has 13 top-level keys, because the renamed key now names its own prompt. [claim:fixed-keys]

## Troubleshooting

None found in testing.

## Tested on

- Work: run other-01 of commit c43899fb40f57ec07dcbcb38296671e8ab249496 of our `yaml-duplicate-keys` repository, from a fresh uncommitted folder holding copies of the files under evidence/code/, as the author states. The run record does not capture these input files.
- Environment: Windows 11, as the author declared it. GNU bash, version 5.2.37(1)-release (x86_64-pc-msys), from the run record. Node.js 24.12.0, npm 11.6.2 and GNU sed 4.9, as the author declared them.
- Date: 2026-12-07

The clean run covered one machine and one shell, so another operating system, Node.js version or sed may behave differently.

## Next steps

- Run `find-duplicate-keys.mjs` on your own prompt library before each release.
- Add the Verify command to your continuous integration, and fail the build when `duplicates` is not empty.
