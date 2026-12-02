// uuid 14 ships as an ES module only. Node 22 loads it with require(), Jest cannot. next-auth, which is
// CommonJS, requires it for the token id, so the tests get this stand-in. It is not used outside Jest.
const { randomUUID } = require("node:crypto");

module.exports = { v4: () => randomUUID() };
