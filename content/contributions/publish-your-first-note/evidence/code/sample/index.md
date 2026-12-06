---
id: json-stringify-drops-undefined
title: JSON.stringify drops an object field whose value is undefined
type: note
authors:
  - name: Example Author
    handle: example-author
category: tooling
tags: [json, javascript, worked-example]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Node.js
    version: "24.12.0"
---

## Summary

`JSON.stringify` left out an object field whose value was `undefined`, and kept a field whose value was `null`. [claim:object-fields] Inside an array, it wrote an `undefined` item as `null` instead. [claim:array-items] We are confident of what the call printed for these two inputs, because the script and its output are in the evidence. We did not try other values or other JavaScript runtimes.

## Context

A request to a model or an API is often built as a JavaScript object and sent as text made by `JSON.stringify`. A field left as `undefined` would then never reach the receiver, and nothing would say so. This Note is the worked example of the a4e tutorial "Publish your first Note with the a4e plugin".

## Evidence

Run other-01 ran the script `stringify-undefined.mjs` with Node.js and saved what it printed. [claim:sample-run] The script is two calls:

```javascript
console.log(JSON.stringify({ id: 7, note: undefined, score: null }));
console.log(JSON.stringify([7, undefined, null]));
```

It printed `{"id":7,"score":null}` for the object: the field `note` is missing and the field `score` is kept. [claim:object-fields] It printed `[7,null,null]` for the array: the `undefined` item keeps its place, written as `null`. [claim:array-items] The script and its output are `evidence/results/other-01/stringify-undefined.mjs` and `evidence/results/other-01/stringify-undefined.txt`.

## Limitations

We ran the script once, with the one Node.js version named above, so other runtimes and versions are untested. We tried only `undefined` and `null`, in a flat object and a flat array. Nested objects, functions, symbols and objects with a `toJSON` method were not tried.

## References

None.
