import { Volume1, Volume2, VolumeX } from "lucide-react";
import { useT } from "../../i18n";
import { gameSound, playSound } from "./player";
import { useSoundPrefs, type SoundLevel } from "./prefs";

const ICONS = { on: Volume2, quiet: Volume1, off: VolumeX } as const;
const LABELS: Record<SoundLevel, "game.soundOn" | "game.soundQuiet" | "game.soundOff"> = { on: "game.soundOn", quiet: "game.soundQuiet", off: "game.soundOff" };

/**
 * The game screen's sound button: on → low → off. The click itself is the user gesture that lets
 * audio start, and a short tap previews the new volume.
 */
export function SoundToggle({ className, showLabel = false }: { className: string; showLabel?: boolean }) {
  const t = useT();
  const level = useSoundPrefs((s) => s.level);
  const cycle = useSoundPrefs((s) => s.cycle);
  const Icon = ICONS[level];
  const label = t(LABELS[level]);
  return (
    <button
      type="button"
      className={className}
      data-sound-level={level}
      aria-label={`${label}. ${t("game.soundHint")}`}
      title={`${label} · ${t("game.soundHint")}`}
      onClick={() => {
        if (cycle() === "off") return;
        gameSound.unlock();
        playSound("tap");
      }}
    >
      <Icon size={15} aria-hidden="true" />
      {showLabel && <span className="gbar-btn-label">{label}</span>}
    </button>
  );
}
