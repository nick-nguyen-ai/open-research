// Deliberately fake secrets for the plugin's safety tests, kept in one place. The key is built from parts, and no line
// pairs a key-like name with the long value, so secret scanners such as gitleaks do not read a test as a leak.
const BODY = "Zq7Lm2Vx9TpR4wYb8NcK1hGd5FsJ3aUe6OiXt0Bn";
const PARTS = ["sk", "ant", "api03"];

// An Anthropic-shaped API key that the safety rules must flag.
export const FAKE_KEY = [...PARTS, BODY].join("-");

// The same key in lower case, for names of files and folders.
export const FAKE_KEY_ID = [...PARTS, BODY.toLowerCase()].join("-");
