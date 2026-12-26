import { UserIcon } from "@heroicons/react/24/solid";
import styles from "../../styles/friendList.module.scss";

interface UserProps {
  username: string;
  ProfilePicture:string;
}

const UserComponent = ({ username, ProfilePicture }: UserProps) => {
  return (
    <div className="flex flex-row items-center gap-2 min-w-0">
      <div className={`${styles.friendCircle}`}>
        {ProfilePicture ? (
          <img loading="lazy" decoding="async" src={ProfilePicture} alt="" className={`${styles.friendListImage}`} />
        ) : (
          <UserIcon className="size-5" aria-hidden="true" />
        )}
      </div>
      <div className="truncate" title={username}>{username}</div>
    </div>
  );
};

export default UserComponent;
