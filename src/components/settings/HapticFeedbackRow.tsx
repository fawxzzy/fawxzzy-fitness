"use client";

import { useEffect, useState } from "react";
import { SettingsSwitchCard } from "@/components/settings/SettingsSwitchCard";
import { HAPTICS_CHANGE_EVENT, canVibrate, haptic, readHapticsEnabled, writeHapticsEnabled } from "@/lib/haptics";

/**
 * Settings switch "Haptic feedback" (v6 PR 11). Default ON, stored on this device in the boot preferences
 * (`app-boot-preferences.ts`, handoff section 5). On a phone that cannot vibrate (iOS Safari) the switch still stores the
 * choice but the row says so instead of pretending: no sound and no visual stand-in.
 */
export function HapticFeedbackRow() {
  const [enabled, setEnabled] = useState(true);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const sync = () => setEnabled(readHapticsEnabled());
    sync();
    setSupported(canVibrate());
    window.addEventListener(HAPTICS_CHANGE_EVENT, sync);
    return () => window.removeEventListener(HAPTICS_CHANGE_EVENT, sync);
  }, []);

  return (
    <SettingsSwitchCard
      data-settings-haptics-switch="true"
      title="Haptic feedback"
      meta={supported ? "A short buzz on taps, logging and new bests" : "This device cannot vibrate, so there is nothing to feel"}
      checked={enabled}
      ariaLabel="Haptic feedback"
      onChange={(next) => {
        writeHapticsEnabled(next);
        if (next) {
          haptic("ok", { enabled: true });
        }
      }}
    />
  );
}
