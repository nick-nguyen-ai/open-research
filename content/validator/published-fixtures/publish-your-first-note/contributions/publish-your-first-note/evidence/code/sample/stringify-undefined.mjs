// The sample command of the a4e tutorial "Publish your first Note with the a4e plugin".
// It prints what JSON.stringify writes for a field or an item whose value is undefined, next to one that is null.
console.log(JSON.stringify({ id: 7, note: undefined, score: null }));
console.log(JSON.stringify([7, undefined, null]));
