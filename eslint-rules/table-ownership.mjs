/**
 * Module table ownership for core-api (design rule: each module owns its tables).
 *
 * A module may query a Prisma model directly only if it owns it. Anything else must call the
 * owning module's service. Code that already crossed this line before the rule existed is listed in
 * KNOWN_EXCEPTIONS so the build stays green; adding to that list is a deliberate, reviewable
 * decision, and any new violation outside it fails lint.
 */

// Prisma delegate name -> modules allowed to query it directly.
const OWNERS = {
  parcel: ["parcels", "lifecycle"],
  parcelHistory: ["parcels", "lifecycle"],
  merchant: ["merchants"],
  merchantApiClient: ["merchants"],
  merchantWebhookConfig: ["merchants"],
  quote: ["pricing"],
  zone: ["pricing"],
  priceVersion: ["pricing"],
};

// Existing cross-module reads and writes, recorded as of 22 November 2026.
// Each entry is "<module>/<file>" and covers every model in OWNERS.
const KNOWN_EXCEPTIONS = new Set([
  "dispatch/service.ts", // assigns and lists parcels under optimistic locking
  "merchants/service.ts", // merchant order list reads parcels
  "realtime/access.ts", // room authorisation reads parcels
  "realtime/gateway.ts",
  "realtime/policy.ts",
  "receipts/service.ts", // receipt generation reads the delivered parcel
  "reports/service.ts", // daily report aggregates parcels
  "services/notifications.ts", // worker contact lookup reads the parcel
  "parcels/service.ts", // booking reads quotes, zones, price versions and the merchant
  "assistant/service.ts", // assistant reads zones and prices
]);

const DB_NAMES = new Set(["tx", "db", "client"]);

function moduleAndFile(filename) {
  const match = /[\\/]modules[\\/]([^\\/]+)[\\/](.+)$/.exec(filename);
  return match ? { module: match[1], file: match[2].replaceAll("\\", "/") } : null;
}

export default {
  meta: {
    type: "problem",
    docs: { description: "Disallow querying another module's tables directly" },
    schema: [],
    messages: {
      foreignTable:
        "Module '{{module}}' does not own '{{model}}' (owned by {{owners}}). Call the owning module's service instead.",
    },
  },
  create(context) {
    const where = moduleAndFile(context.filename);
    if (!where || KNOWN_EXCEPTIONS.has(`${where.module}/${where.file}`)) return {};
    return {
      MemberExpression(node) {
        if (node.property.type !== "Identifier") return;
        if (!Object.hasOwn(OWNERS, node.property.name)) return;
        const owners = OWNERS[node.property.name];
        if (owners.includes(where.module)) return;
        const base = node.object;
        const isDatabase =
          (base.type === "MemberExpression" &&
            base.property.type === "Identifier" &&
            base.property.name === "db") ||
          (base.type === "Identifier" && DB_NAMES.has(base.name));
        if (!isDatabase) return;
        context.report({
          node,
          messageId: "foreignTable",
          data: {
            module: where.module,
            model: node.property.name,
            owners: owners.join(" or "),
          },
        });
      },
    };
  },
};
