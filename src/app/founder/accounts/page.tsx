import { FounderShell } from "@/components/founder-shell";
import { FounderAccountsManager, type FounderAccount } from "@/components/founder-accounts-manager";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

export const dynamic = "force-dynamic";

type ProfileRow = { id: string; display_name: string | null; created_at: string };
type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  is_archived: boolean;
  created_by: string;
  country_code: string;
  created_at: string;
};
type ActivityRow = { user_id: string | null; event_name: string; route: string; created_at: string };
type NoteRow = { id: string; account_user_id: string; author_user_id: string; note: string; created_at: string };
type ActionRow = {
  id: string;
  target_user_id: string;
  action: string;
  outcome: string;
  reason: string | null;
  created_at: string;
};

export default async function FounderAccountsPage() {
  const founder = await requireFounder();
  let accounts: FounderAccount[] = [];
  let loadError = false;
  let supportDataWarning = false;

  try {
    const admin = createPlatformAdminClient();
    const authUsers: Array<{
      id: string;
      email?: string;
      phone?: string;
      created_at?: string;
      last_sign_in_at?: string;
      email_confirmed_at?: string;
      banned_until?: string | null;
    }> = [];
    for (let page = 1; page <= 20; page += 1) {
      const result = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (result.error) throw result.error;
      authUsers.push(...result.data.users);
      if (result.data.users.length < 1000) break;
    }

    const [profilesResult, organizationsResult, activityResult, adminsResult, notesResult, actionsResult] = await Promise.all([
      admin.from("profiles").select("id,display_name,created_at"),
      admin.from("organizations").select("id,name,slug,is_archived,created_by,country_code,created_at").order("created_at", { ascending: false }),
      admin.from("platform_events").select("user_id,event_name,route,created_at").not("user_id", "is", null).order("created_at", { ascending: false }).limit(5000),
      admin.from("xiav_platform_admins").select("user_id"),
      admin.from("founder_account_notes").select("id,account_user_id,author_user_id,note,created_at").order("created_at", { ascending: false }).limit(1000),
      admin.from("founder_account_actions").select("id,target_user_id,action,outcome,reason,created_at").order("created_at", { ascending: false }).limit(1000),
    ]);

    if (profilesResult.error || organizationsResult.error || activityResult.error || adminsResult.error) {
      throw new Error("Founder account information could not be loaded.");
    }
    if (notesResult.error || actionsResult.error) supportDataWarning = true;

    const profiles = new Map<string, ProfileRow>(
      ((profilesResult.data ?? []) as ProfileRow[]).map((row) => [row.id, row]),
    );
    const businesses = new Map<string, OrganizationRow[]>();
    for (const business of (organizationsResult.data ?? []) as OrganizationRow[]) {
      const current = businesses.get(business.created_by) ?? [];
      current.push(business);
      businesses.set(business.created_by, current);
    }
    const latestActivity = new Map<string, ActivityRow>();
    for (const activity of (activityResult.data ?? []) as ActivityRow[]) {
      if (activity.user_id && !latestActivity.has(activity.user_id)) latestActivity.set(activity.user_id, activity);
    }
    const founderIds = new Set((adminsResult.data ?? []).map((row) => row.user_id as string));
    const notesByUser = new Map<string, NoteRow[]>();
    for (const note of (notesResult.data ?? []) as NoteRow[]) {
      const rows = notesByUser.get(note.account_user_id) ?? [];
      if (rows.length < 20) rows.push(note);
      notesByUser.set(note.account_user_id, rows);
    }
    const actionsByUser = new Map<string, ActionRow[]>();
    for (const item of (actionsResult.data ?? []) as ActionRow[]) {
      const rows = actionsByUser.get(item.target_user_id) ?? [];
      if (rows.length < 20) rows.push(item);
      actionsByUser.set(item.target_user_id, rows);
    }

    const now = Date.now();
    accounts = authUsers.map((user): FounderAccount => {
      const profile = profiles.get(user.id);
      const banned = Boolean(user.banned_until && new Date(user.banned_until).getTime() > now);
      return {
        id: user.id,
        email: user.email ?? "",
        phone: user.phone ?? "",
        displayName: profile?.display_name?.trim() || user.email || "Unnamed account",
        createdAt: user.created_at ?? profile?.created_at ?? "",
        lastSignInAt: user.last_sign_in_at ?? null,
        emailConfirmed: Boolean(user.email_confirmed_at),
        status: banned ? "suspended" : user.email_confirmed_at ? "active" : "unverified",
        isFounder: founderIds.has(user.id),
        businesses: (businesses.get(user.id) ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          slug: item.slug,
          countryCode: item.country_code,
          archived: item.is_archived,
          createdAt: item.created_at,
        })),
        lastActivity: latestActivity.has(user.id)
          ? {
              eventName: latestActivity.get(user.id)!.event_name,
              route: latestActivity.get(user.id)!.route,
              createdAt: latestActivity.get(user.id)!.created_at,
            }
          : null,
        notes: (notesByUser.get(user.id) ?? []).map((note) => ({
          id: note.id,
          note: note.note,
          createdAt: note.created_at,
          authorUserId: note.author_user_id,
        })),
        actions: (actionsByUser.get(user.id) ?? []).map((item) => ({
          id: item.id,
          action: item.action,
          outcome: item.outcome,
          reason: item.reason,
          createdAt: item.created_at,
        })),
      };
    }).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  } catch {
    loadError = true;
  }

  return (
    <FounderShell email={founder.email} active="accounts">
      <div className="founder-page-heading">
        <div>
          <p className="founder-eyebrow">CUSTOMER RELATIONSHIPS</p>
          <h1>XiAV accounts</h1>
          <p>Understand who has joined, see the businesses they created, and provide direct support from one secure workspace.</p>
        </div>
        <span className="founder-date">{accounts.length.toLocaleString()} accounts</span>
      </div>
      {loadError ? (
        <div className="founder-warning" role="alert">Accounts could not be loaded. Check founder database access and refresh this page.</div>
      ) : (
        <>
          {supportDataWarning ? (
            <div className="founder-warning" role="status">Account data loaded, but some private support history could not be read.</div>
          ) : null}
          <FounderAccountsManager initialAccounts={accounts} />
        </>
      )}
    </FounderShell>
  );
}
