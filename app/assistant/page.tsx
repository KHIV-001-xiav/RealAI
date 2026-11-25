import { redirect } from "next/navigation";
import { AssistantConsole } from "@/components/assistant-console";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export default async function AssistantPage() {
  const { userId, workspace } = await getWorkspaceContext();
  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  return (
    <div className="page-stack assistant-page">
      <section className="welcome-row assistant-welcome">
        <div>
          <p className="eyebrow">XIAV CONVERSATIONAL OPERATING SYSTEM</p>
          <h1>Talk to your <span>business.</span></h1>
          <p className="page-lede">Give XiAV an instruction, ask a question, or speak naturally. It can read your live business records and carry out a small set of approved routine tasks.</p>
        </div>
        <div className="assistant-live-badge"><span /> WORKSPACE CONNECTED</div>
      </section>
      <AssistantConsole currency={workspace.default_currency} />
    </div>
  );
}
