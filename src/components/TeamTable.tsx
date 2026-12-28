import { AlertTriangle, Building2, UserX, X } from "lucide-react";
import { normalizedScore } from "../lib/analytics";
import { formatNumber } from "../lib/format";
import { onNavClick } from "../lib/navClick";
import { buildPath, type Route } from "../lib/router";
import type { MemberStats, TeamRow } from "../lib/team";
import type { GitHubProfile } from "../lib/types";
import Skeleton from "./Skeleton";

const ICONS = { organization: Building2, missing: UserX, failed: AlertTriangle };

function MemberCells({ profile, stats }: { profile: GitHubProfile; stats: MemberStats }) {
  const { user, repos, reposTruncated } = profile;
  return (
    <>
      <td>{normalizedScore(stats.score)}</td>
      <td>{stats.health === null ? "–" : `${stats.health}%`}</td>
      <td>{reposTruncated ? `${formatNumber(repos.length)} of ${formatNumber(user.public_repos)}` : formatNumber(repos.length)}</td>
      <td>{formatNumber(stats.active)}</td>
      <td>{formatNumber(stats.stars)}</td>
      <td>{formatNumber(user.followers)}</td>
      <td>{stats.topLanguage ?? "–"}</td>
    </>
  );
}

export default function TeamTable({ rows, onRemove }: { rows: TeamRow[]; onRemove: (login: string) => void }) {
  return (
    <div className="team-table-wrap" role="region" aria-labelledby="team-members-title" tabIndex={0}>
      <table className="team-table">
        <thead>
          <tr>
            <th scope="col">Member</th>
            <th scope="col">Score / 100</th>
            <th scope="col">Repo health</th>
            <th scope="col">Repositories</th>
            <th scope="col">Active (90 days)</th>
            <th scope="col">Stars</th>
            <th scope="col">Followers</th>
            <th scope="col">Top language</th>
            <th scope="col">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { login } = row;
            const to: Route = { name: "analyze", username: login };
            const Icon = row.status === "uncounted" ? ICONS[row.kind] : null;
            return (
              <tr key={login.toLowerCase()}>
                <th scope="row">
                  <a className="team-member" href={buildPath(to)} onClick={onNavClick(to)}>
                    {row.status === "counted" && (
                      <img src={row.profile.user.avatar_url} alt="" width={28} height={28} referrerPolicy="no-referrer" />
                    )}
                    {row.status === "loading" && (
                      <Skeleton width="1.75rem" height="1.75rem" style={{ borderRadius: "50%", flexShrink: 0 }} />
                    )}
                    {Icon && (
                      <span className="team-member__icon" aria-hidden>
                        <Icon />
                      </span>
                    )}
                    <span className="team-member__name">{row.status === "counted" ? row.profile.user.login : login}</span>
                  </a>
                </th>
                {row.status === "counted" ? (
                  <MemberCells profile={row.profile} stats={row.stats} />
                ) : (
                  <td colSpan={7} className="team-table__status">
                    {row.status === "uncounted" ? <span>{row.reason}</span> : <Skeleton height="1rem" />}
                  </td>
                )}
                <td>
                  <button type="button" className="icon-button" aria-label={`Remove ${login}`} onClick={() => onRemove(login)}>
                    <X size={16} aria-hidden />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
