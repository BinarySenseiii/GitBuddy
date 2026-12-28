import { useState } from "react";
import { UserPlus } from "lucide-react";
import { addMembers } from "../lib/roster";

export default function TeamMemberForm({ members, onChange }: { members: string[]; onChange: (members: string[]) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  return (
    <form
      className="search-form"
      onSubmit={(e) => {
        e.preventDefault();
        const result = addMembers(members, value);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        setValue("");
        onChange(result.members);
      }}
    >
      <div className="search-field">
        <UserPlus className="search-field__icon" size={18} aria-hidden />
        <input
          aria-label="GitHub usernames to add"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "team-error" : undefined}
          placeholder="Usernames or profile links, separated by commas"
          value={value}
          autoFocus={members.length === 0}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
        />
      </div>
      <button type="submit" disabled={!value.trim()}>
        Add
      </button>
      {error && (
        <p id="team-error" className="search-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
