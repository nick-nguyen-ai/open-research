# Count words in a text file with Node.js

A short tutorial: count the words in a text file and list the most frequent ones, with a script that uses only Node.js.
Run every command from this folder.

## Setup

Install from the lock file into a fresh `node_modules`:

    npm ci --no-audit --no-fund

## Steps

1. Count the words in the sample: `node count.mjs sample.txt`
2. List the three most frequent words: `node count.mjs --top 3 sample.txt`

## Verify

`node count.mjs --expect 21 sample.txt` prints `ok: sample.txt has 21 words` when the count is right.
