import { formatNumber } from "../lib/format";
import { MAX_REPOS } from "../lib/github";
import type { TeamTotals } from "../lib/team";
import LanguageChart from "./LanguageChart";
import RepoAuditPanel from "./RepoAuditPanel";

const LANGUAGES_SHOWN = 8;

function LanguageCoverage({ sharedLanguages: shared, soloLanguages: solo, counted }: TeamTotals) {
  const hiddenShared = shared.length - LANGUAGES_SHOWN;
  const hiddenSolo = solo.length - LANGUAGES_SHOWN;

  return (
    <>
      <h3>Who knows what</h3>
      {shared.length > 0 ? (
        <ul className="team-languages">
          {shared.slice(0, LANGUAGES_SHOWN).map((l) => (
            <li key={l.name}>
              <strong>{l.name}</strong>
              <span>
                {l.members.length} of {counted}
              </span>
              <small>{l.members.join(", ")}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-panel-message">No language is shared by two or more members yet.</p>
      )}
      {hiddenShared > 0 && <p className="team-note">+{hiddenShared} more shared languages</p>}
      {solo.length > 0 && (
        <p className="team-note">
          <strong>Only one person:</strong>{" "}
          {solo
            .slice(0, LANGUAGES_SHOWN)
            .map((l) => `${l.name} (${l.members[0]})`)
            .join(", ")}
          {hiddenSolo > 0 && ` and ${hiddenSolo} more`}
        </p>
      )}
      <p className="team-note">Counts each member's own repositories, not forks.</p>
    </>
  );
}

export default function TeamSummary({ totals, teamSize }: { totals: TeamTotals; teamSize: number }) {
  const { counted, repos, capped } = totals;
  const repoCount = `${formatNumber(repos.length)} ${repos.length === 1 ? "repository" : "repositories"}`;

  const stats = [
    { label: "Repositories", value: repos.length },
    { label: "Active (90 days)", value: totals.active },
    { label: "Total stars", value: totals.stars },
    { label: "Total forks", value: totals.forks },
  ];

  return (
    <>
      <section className="card-vignette analysis-span-2" aria-labelledby="team-totals-title">
        <div className="panel-title-row">
          <h3 id="team-totals-title">Team totals</h3>
          {counted < teamSize && (
            <span className="team-partial">
              Based on {counted} of {teamSize} members
            </span>
          )}
        </div>
        <div className="analysis-stat-grid team-stats">
          {stats.map((s) => (
            <div key={s.label} className="analysis-stat">
              <span>{s.label}</span>
              <strong>{formatNumber(s.value)}</strong>
            </div>
          ))}
        </div>
        {capped.length > 0 && (
          <p className="team-note">
            Only the {formatNumber(MAX_REPOS)} most recently updated repositories are loaded for {capped.join(", ")}, so their numbers
            and the team totals are partial.
          </p>
        )}
      </section>

      {repos.length > 0 && (
        <>
          <div className="card-vignette analysis-audit-panel">
            <RepoAuditPanel repos={repos} />
            <p className="team-note">
              Across all {repoCount}. Members with more repositories count for more here, so compare with each person's own repo
              health above.
            </p>
          </div>
          <div className="card-vignette">
            <LanguageChart repos={repos} />
          </div>
          <div className="card-vignette">
            <LanguageCoverage {...totals} />
          </div>
        </>
      )}
    </>
  );
}
