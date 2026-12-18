import type { ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router";
import { BookOpen, Dumbbell, Play } from "lucide-react";
import { isGameType, type GameType } from "@corpo/shared/client";
import { registerText, useLocale, useT } from "../i18n";
import { howto } from "../i18n/fragments/howto";
import { useSession } from "../store/session";

registerText(howto);

/** The games in lobby order. */
const ORDER: readonly GameType[] = ["joker", "japanese_joker", "bura3", "bura5", "phurti", "durak", "uno", "holdem", "omaha", "dominoes", "backgammon"];

type Sections = Record<string, { t: string; b: string }>;
const SECTIONS = (howto.en.howto as unknown as { games: Record<GameType, Sections> }).games;

/**
 * Renders a rules body: paragraphs split on new lines, runs of "- " lines as a list, and a line
 * that starts with "! " as a marked note about a Georgian table rule or a room option.
 */
function RulesBody({ text, noteLabel }: { text: string; noteLabel: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`l${blocks.length}`} className="rules-list">
        {list.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (const line of text.split("\n")) {
    if (line.startsWith("- ")) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    if (line.startsWith("! ")) {
      blocks.push(
        <p key={`n${blocks.length}`} className="rules-note">
          <span className="rules-note-label">{noteLabel}</span>
          {line.slice(2)}
        </p>,
      );
    } else blocks.push(<p key={`p${blocks.length}`}>{line}</p>);
  }
  flush();
  return <>{blocks}</>;
}

/** /rules and /rules/:gameType: every game's rules as the site plays them, in both languages. */
export default function HowToPlay() {
  const t = useT();
  useLocale((s) => s.textVersion);
  const { gameType } = useParams();
  const signedIn = useSession((s) => s.status === "ready");
  if (gameType && !(isGameType(gameType) && ORDER.includes(gameType))) return <Navigate to="/rules" replace />;
  const game: GameType = gameType && isGameType(gameType) ? gameType : "joker";
  const name = t(`games.${game}.name`);
  const sections = Object.keys(SECTIONS[game]);

  return (
    <div className="rules-page fade-in">
      <header className="doc-head">
        <div className="doc-head-main">
          <div className="doc-kicker">
            <BookOpen size={13} /> <span>{t("howto.kicker")}</span>
          </div>
          <h1>{t("howto.title", { game: name })}</h1>
          <p className="doc-head-sub">{t("howto.lead")}</p>
        </div>
        <div className="doc-head-actions">
          <Link to={`/practice/${game}`} className="btn-primary btn-sm">
            <Dumbbell size={14} aria-hidden="true" /> {t("howto.practice")}
          </Link>
          {signedIn && (
            <Link to={`/games/${game}`} className="btn-secondary btn-sm">
              <Play size={11} className="fill-current" aria-hidden="true" /> {t("howto.play")}
            </Link>
          )}
        </div>
      </header>

      <nav className="rules-picker" aria-label={t("howto.pick")}>
        {ORDER.map((g) => (
          <Link key={g} to={`/rules/${g}`} className="rules-pick" aria-current={g === game ? "page" : undefined}>
            {t(`games.${g}.name`)}
          </Link>
        ))}
      </nav>

      <div className="rules-layout">
        <aside className="rules-toc" aria-label={t("howto.onThisPage")}>
          <p className="rules-toc-title">{t("howto.onThisPage")}</p>
          <ol>
            {sections.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => document.getElementById(`rules-${s}`)?.scrollIntoView({ block: "start" })}>
                  {t(`howto.games.${game}.${s}.t`)}
                </button>
              </li>
            ))}
          </ol>
        </aside>
        <article className="rules-sheet">
          {sections.map((s) => (
            <section key={s} id={`rules-${s}`} className="rules-section" aria-labelledby={`rules-${s}-h`}>
              <h2 id={`rules-${s}-h`}>{t(`howto.games.${game}.${s}.t`)}</h2>
              <RulesBody text={t(`howto.games.${game}.${s}.b`)} noteLabel={t("howto.houseNote")} />
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
