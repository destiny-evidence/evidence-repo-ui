import { Spinner } from "@/components/common/Spinner";
import { CommunityName } from "@/components/common/CommunityName";
import { useCommunity } from "@/community/CommunityContext";
import { login, register } from "./keycloak";

export function Landing() {
  const community = useCommunity();
  return (
    <div class="auth-gate">
      <div class="auth-gate__panel">
        {community?.logo && (
          <CommunityName community={community} logoClass="auth-gate__logo" />
        )}
        <p>Welcome to the Evidence Repository.</p>
        <div class="auth-gate__actions">
          <button
            type="button"
            class="auth-gate__button auth-gate__button--primary"
            onClick={login}
          >
            Sign in
          </button>
          <button type="button" class="auth-gate__button" onClick={register}>
            Create account
          </button>
        </div>
      </div>
    </div>
  );
}

export function Loading() {
  return (
    <div class="auth-gate">
      <Spinner size={36} />
    </div>
  );
}

export function AuthError() {
  return (
    <div class="auth-gate">
      <div class="auth-gate__panel">
        <p>Unable to sign in.</p>
        <button
          type="button"
          class="auth-gate__retry"
          onClick={() => location.reload()}
        >
          Try again
        </button>
      </div>
    </div>
  );
}
