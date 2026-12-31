import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const migrationFiles = await readdir(new URL("../supabase/migrations/", import.meta.url));

const migration = await readFile(
  new URL("../supabase/migrations/20261231114222_xiav_auth_profile_bootstrap.sql", import.meta.url),
  "utf8",
);

test("every new Supabase Auth user receives a profile from a database trigger", () => {
  assert.match(migration, /create or replace function private\.create_profile_for_new_auth_user/i);
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /after insert on auth\.users/i);
  assert.match(migration, /execute function private\.create_profile_for_new_auth_user\(\)/i);
  assert.match(migration, /revoke all on function private\.create_profile_for_new_auth_user\(\)[\s\S]*?from public, anon, authenticated/i);
});

test("profile bootstrap uses safe metadata and cannot overwrite existing preferences", () => {
  assert.match(migration, /new\.raw_user_meta_data ->> 'display_name'/i);
  assert.match(migration, /new\.raw_user_meta_data ->> 'full_name'/i);
  assert.match(migration, /new\.raw_user_meta_data ->> 'name'/i);
  assert.match(migration, /left\([\s\S]*?,\s*120\s*\)/i);
  assert.match(migration, /on conflict \(id\) do nothing/i);
  assert.doesNotMatch(migration, /do update set/i);
  assert.doesNotMatch(migration, /u\\.email|new\\.email/i, "email addresses are not copied into profile display names");
});

test("existing accounts are repaired only when their profile is missing", () => {
  assert.match(migration, /insert into public\.profiles \(id, display_name\)[\s\S]*?from auth\.users as u/i);
  assert.match(migration, /where not exists \([\s\S]*?p\.id = u\.id[\s\S]*?\)/i);
  assert.match(migration, /on conflict \(id\) do nothing/i);
});


test("migration filename matches the version recorded by production Supabase", () => {
  assert.ok(migrationFiles.includes("20261231114222_xiav_auth_profile_bootstrap.sql"));
  assert.ok(!migrationFiles.includes("20261231114500_xiav_auth_profile_bootstrap.sql"));
});
