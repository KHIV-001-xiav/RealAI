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
          <p className="eyebrow">XIAV CONVERSATIONAL OPERATING SYSTEM</p>
          <h1>Talk to your <span>business.</span></h1>
          <p className="page-lede">
            Speak to XiAV naturally. Ask about your {workspace.default_currency} business,
            customers, products and orders. XiAV will answer aloud and keep listening
            for your next instruction.
          </p>
        </div>
        <div className="assistant-live-badge"><span /> WORKSPACE CONNECTED</div>
      </section>

      <section className="panel xiav-voice-start-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">HANDS-FREE BUSINESS ASSISTANT</p><h2>Your voice is the interface.</h2></div>
          <span className="panel-kicker">VOICE FIRST</span>
        </div>
        <p className="page-lede">
          Tap the blue <strong>Talk to XiAV</strong> button at the bottom of the screen once.
          Allow microphone access when your browser asks, then simply speak. You do not need
          to type an instruction or press Send. XiAV will speak back and listen for your next
          request until you end the conversation.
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
