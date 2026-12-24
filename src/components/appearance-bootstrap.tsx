"use client";

import { useEffect } from "react";
import type { Accent, TextSize, VoicePreference } from "@/lib/profile/prefs";
import { persistVoicePreference } from "@/lib/speech/play-xiav-speech";

export function AppearanceBootstrap({
  accent,
  textSize,
  voicePreference,
}: {
  accent: Accent;
  textSize: TextSize;
  voicePreference: VoicePreference;
}) {
  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    document.documentElement.dataset.textSize = textSize;
    persistVoicePreference(voicePreference);
  }, [accent, textSize, voicePreference]);
  return null;
}
