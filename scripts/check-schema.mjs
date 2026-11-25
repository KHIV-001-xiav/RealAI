import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const schemaPath = fileURLToPath(new URL("../supabase/schema.sql", import.meta.url));
const sql = readFileSync(schemaPath, "utf8");

const requiredTables = [
  "profiles",
  "organizations",
  "organization_members",
  "customers",
  "products",
  "orders",
  "order_items",
  "stock_movements",
  "audit_events"
];

const failures = [];
const assert = (condition, message) => {
  if (!condition) failures.push(message);
};

for (const table of requiredTables) {
  assert(
    new RegExp("create\\s+table\\s+if\\s+not\\s+exists\\s+public\\." + table + "\\b", "i").test(sql),
    "Missing table definition: public." + table
  );
  assert(
    new RegExp("alter\\s+table\\s+public\\." + table + "\\s+enable\\s+row\\s+level\\s+security", "i").test(sql),
    "RLS is not enabled on public." + table
  );
  assert(
    new RegExp("create\\s+policy\\s+[\\s\\S]*?\\bon\\s+public\\." + table + "\\b", "i").test(sql),
    "No RLS policy found for public." + table
  );
}

// No client-facing grants to anonymous/public roles or the RLS-bypassing
// service role. Service-role access belongs only in trusted server config.
const grantStatements = [...sql.matchAll(new RegExp("\\bgrant\\b[\\s\\S]*?;", "gi"))]
  .map(([statement]) => statement);
for (const statement of grantStatements) {
  assert(
    !new RegExp("\\bto\\s+(?:public|anon|service_role)\\b", "i").test(statement),
    "Unsafe client grant detected: " + statement.replace(new RegExp("\\s+", "g"), " ").trim()
  );
}

// The only SECURITY DEFINER routine must be the private owner-bootstrap
// trigger, with a fixed search_path and an authenticated-creator check.
const securityDefinerCount = [...sql.matchAll(new RegExp("\\bsecurity\\s+definer\\b", "gi"))].length;
assert(securityDefinerCount === 1, "Expected exactly one SECURITY DEFINER routine.");
assert(
  new RegExp("create\\s+or\\s+replace\\s+function\\s+private\\.add_organization_creator_as_owner[\\s\\S]*?security\\s+definer[\\s\\S]*?set\\s+search_path\\s*=\\s*''[\\s\\S]*?auth\\.uid\\(\\)\\s+is\\s+distinct\\s+from\\s+new\\.created_by", "i").test(sql),
  "Private organization-owner trigger must use a fixed search_path and verify auth.uid()."
);
assert(
  new RegExp("revoke\\s+all\\s+on\\s+function\\s+private\\.add_organization_creator_as_owner\\(\\)\\s+from\\s+public,\\s+anon,\\s+authenticated", "i").test(sql),
  "Private owner-bootstrap function must not be directly executable by client roles."
);
assert(
  !new RegExp("create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.[\\s\\S]*?security\\s+definer", "i").test(sql),
  "SECURITY DEFINER functions must not be created in the exposed public schema."
);

// Same-tenant composite foreign keys protect cross-organisation references.
for (const constraint of [
  "orders_customer_same_organization",
  "order_items_order_same_organization",
  "order_items_product_same_organization",
  "stock_movements_product_same_organization",
  "stock_movements_order_same_organization"
]) {
  assert(
    new RegExp("constraint\\s+" + constraint + "\\b", "i").test(sql),
    "Missing tenant-safe foreign key: " + constraint
  );
}

assert(
  new RegExp("create\\s+policy\\s+stock_movements_insert_staff[\\s\\S]*?recorded_by\\s*=\\s*\\(select\\s+auth\\.uid\\(\\)\\)", "i").test(sql),
  "Stock movement inserts must bind recorded_by to the authenticated user."
);
assert(
  !new RegExp("grant\\s+(?:all|update|delete)[\\s\\S]*?on\\s+public\\.stock_movements\\b", "i").test(sql),
  "Stock movements must remain append-only for client roles."
);
assert(
  !new RegExp("grant\\s+insert[\\s\\S]*?on\\s+public\\.audit_events\\b", "i").test(sql),
  "Audit event insertion must remain server-side."
);
assert(
  new RegExp("revoke\\s+all\\s+on\\s+table[\\s\\S]*?public\\.audit_events[\\s\\S]*?from\\s+public,\\s+anon,\\s+authenticated", "i").test(sql),
  "XiAV tables must begin with revoked default client privileges."
);

if (failures.length > 0) {
  console.error("XiAV schema static checks failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exitCode = 1;
} else {
  console.log("XiAV schema static checks passed for " + requiredTables.length + " tenant-scoped tables.");
}
