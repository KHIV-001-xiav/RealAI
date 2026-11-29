import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export default async function AssistantPage() {
  const { userId, workspace } = await getWorkspaceContext();
  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  return (
    <div className="page-stack assistant-page">
      <section className="welcome-row assistant-welcome">
        <div>
          <p className="eyebrow">XIAV EXECUTIVE AGENT</p>
          <h1>Talk to your <span>business.</span></h1>
          <p className="page-lede">
            Speak to XiAV&apos;s Executive Agent naturally. It can inspect your {workspace.default_currency} business,
            delegate inventory analysis to the Inventory Agent, and explain verified findings.
            Voice is the interface; specialist agents perform the operational analysis.
          </p>
        </div>
        <div className="assistant-live-badge"><span /> WORKSPACE CONNECTED</div>
      </section>

      <section className="panel xiav-voice-start-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">VOICE-FIRST BUSINESS OPERATIONS</p><h2>Your voice directs the workforce.</h2></div>
          <span className="panel-kicker">VOICE FIRST</span>
        </div>
        <p className="page-lede">
          Tap the blue <strong>Talk to XiAV</strong> button at the bottom of the screen once.
          Allow microphone access when your browser asks, then speak naturally. The Executive
          Agent will select the available business tools, delegate inventory reviews when
          needed, and report what it found. It will not place purchases or move money.
        </p>
        <div className="xiav-voice-examples">
          <span>“How much stock do I have?”</span>
          <span>“Add a new customer.”</span>
          <span>“Show me today&apos;s orders.”</span>
          <span>“Record 20 bags of maize received.”</span>
        </div>
      </section>
    </div>
  );
}
