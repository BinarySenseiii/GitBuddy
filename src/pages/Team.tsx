import { AlertTriangle, Users } from "lucide-react";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import ShareButton from "../components/ShareButton";
import Skeleton from "../components/Skeleton";
import TeamMemberForm from "../components/TeamMemberForm";
import TeamSummary from "../components/TeamSummary";
import TeamTable from "../components/TeamTable";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useGithubProfiles } from "../hooks/useGithubProfile";
import { MAX_TEAM_SIZE } from "../lib/roster";
import { absoluteUrl, navigate } from "../lib/router";
import { summarizeTeam } from "../lib/team";

const EXAMPLES = [
  ["yyx990803", "antfu", "sxzz"],
  ["gaearon", "acdlite", "sebmarkbage", "rickhanlonii"],
];

export default function Team({ members }: { members: string[] }) {
  const results = useGithubProfiles(members);
  useDocumentTitle(members.length > 0 ? `Team of ${members.length}` : "Team dashboard");

  const setMembers = (next: string[]) => navigate({ name: "team", members: next }, { scroll: false });

  const { rows, loaded, failure, totals } = summarizeTeam(
    members.map((login, i) => ({ login, profile: results[i].data, error: results[i].error })),
  );
  const loading = loaded < members.length;
  const counted = rows.filter((r) => r.status === "counted").length;
  const retry = () => results.forEach((r, i) => failure?.logins.includes(members[i]) && void r.refetch());

  return (
    <div className="dashboard">
      <section className={`hero${members.length > 0 ? " hero--compact" : ""}`}>
        <span className="eyebrow">Team dashboard</span>
        <h1>See your team as one</h1>
        <p>Combined stats, repository quality and languages for up to {MAX_TEAM_SIZE} developers.</p>
        <TeamMemberForm members={members} onChange={setMembers} />
        {members.length > 0 && (
          <div className="hero-pdf-row">
            <ShareButton url={absoluteUrl({ name: "team", members })} title="Team dashboard on GitBuddy" />
          </div>
        )}
      </section>

      {members.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Build a team"
          text="Add people one at a time or paste a list. The link always holds the whole team, so you can bookmark or share it."
          examples={EXAMPLES.map((team) => ({ label: team.join(", "), to: { name: "team", members: team } }))}
          points={["Team totals", "Members side by side", "Combined repository health", "Who knows which language"]}
        />
      ) : (
        <div className="analysis-insights">
          <section className="card-vignette analysis-span-2">
            <div className="panel-title-row">
              <h3 id="team-members-title">Members</h3>
              <span className="team-count" role="status">
                {!loading && counted < members.length && <AlertTriangle aria-hidden />}
                {loading
                  ? `Loaded ${loaded} of ${members.length}`
                  : counted < members.length
                    ? `${counted} of ${members.length} counted`
                    : `${counted} ${counted === 1 ? "member" : "members"}`}
              </span>
            </div>
            <TeamTable rows={rows} onRemove={(login) => setMembers(members.filter((m) => m !== login))} />
          </section>

          {!loading && failure && (
            <div className="analysis-span-2">
              <ErrorState error={failure.error} onRetry={retry} />
            </div>
          )}

          {loading ? (
            <div className="card-vignette analysis-span-2" aria-hidden>
              <Skeleton height="9rem" />
            </div>
          ) : (
            totals && <TeamSummary totals={totals} teamSize={members.length} />
          )}
        </div>
      )}
    </div>
  );
}
