import type { Community } from "@/types/models";
import "./CommunityName.css";

export function CommunityName({
  community,
  logoClass,
  nameClass,
}: {
  community: Community;
  logoClass: string;
  nameClass?: string;
}) {
  return (
    <>
      {community.logo && (
        <img
          class={`community-name__logo ${logoClass}`}
          src={community.logo}
          alt={community.name}
        />
      )}
      <span class={`community-name__text ${nameClass ?? ""}`}>{community.name}</span>
    </>
  );
}
