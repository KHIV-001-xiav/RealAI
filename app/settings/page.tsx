import type { Metadata } from "next";
import { Icon } from "@/components/icon";

export const metadata: Metadata = { title: "Settings" };

const settingsGroups = [
  { title: "Business profile", description: "Business name, industry, operating country, currency and contact details.", status: "Workspace setup", icon: "grid" as const },
  { title: "Team and permissions", description: "Invite team members and assign owner, manager or staff permissions.", status: "Authentication required", icon: "users" as const },
  { title: "Connected services", description: "Manage future messaging, mobile-money, accounting and supplier integrations.", status: "No integrations connected", icon: "globe" as const },
  { title: "Security and audit", description: "Review access boundaries, approval requirements and important workspace activity.", status: "Security foundation planned", icon: "shield-check" as const }
];

export default function SettingsPage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">WORKSPACE CONFIGURATION</p><h1>Settings</h1><p className="page-lede">Configure how your business workspace will operate as XiAV capabilities come online.</p></div><span className="count-chip">Setup preview</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>This is a read-only setup preview. Authentication, workspace settings and integration management are not yet connected.</span></div>
      <section className="settings-profile panel">
        <div className="settings-profile-avatar">X</div><div className="settings-profile-copy"><p className="eyebrow">CURRENT WORKSPACE</p><h2>Demo business</h2><p>Sample workspace · Uganda Shilling (UGX) · East Africa</p></div><span className="status-badge status-badge--info">Preview</span>
      </section>
      <section className="settings-grid">
        {settingsGroups.map((group) => <article className="settings-card" key={group.title}>
          <div className="settings-card-icon"><Icon name={group.icon} size={20} /></div>
          <h2>{group.title}</h2><p>{group.description}</p>
          <div className="settings-card-footer"><span>{group.status}</span><Icon name="arrow-up-right" size={15} /></div>
        </article>)}
      </section>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">PRODUCT SAFETY</p><h2>Workspace protection principles</h2></div></div>
        <div className="security-principles"><div><Icon name="check" size={15} /><span>Business records will be isolated by organisation.</span></div><div><Icon name="check" size={15} /><span>Important actions will require the right permission and approval.</span></div><div><Icon name="check" size={15} /><span>Secrets and provider credentials will remain server-side.</span></div></div>
      </section>
    </div>
  );
}
