export type SendEmailResult = {
  ok: boolean;
  skipped: boolean;
  message: string;
};

export async function sendResendEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      message: "Email is not set up yet. You can still share the link on WhatsApp.",
    };
  }

  const to = input.to.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return { ok: false, skipped: false, message: "That email address does not look valid." };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "XiAV <noreply@xiav.business>",
        to: [to],
        subject: input.subject.slice(0, 180),
        text: input.text.slice(0, 8000),
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        skipped: false,
        message: "The email could not be sent. You can still share the link on WhatsApp.",
      };
    }

    return { ok: true, skipped: false, message: "Email sent." };
  } catch {
    return {
      ok: false,
      skipped: false,
      message: "The email could not be sent. You can still share the link on WhatsApp.",
    };
  }
}
