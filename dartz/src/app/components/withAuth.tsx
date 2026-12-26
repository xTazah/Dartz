"use client";
import { useContext, useEffect } from "react";
import { UserContext } from "./userProvider/userProvider";
import { useRouter } from "next/navigation";
import { LoadingSpinner } from "./loadingSpinner/loadingSpinner";

export const withAuth = (WrappedComponent: React.FC<any>) => {
  return function WithAuth(props: any) {
    const router = useRouter();
    // UserProvider only renders its children once the session check is done, so
    // a missing user means "not signed in", never "still loading".
    const user = useContext(UserContext)?.user;

    useEffect(() => {
      if (!user) router.replace("/login");
    }, [user, router]);

    if (!user) {
      return (
        <div className="flex flex-col items-center justify-center h-screen">
          <LoadingSpinner />
        </div>
      );
    }

    return <WrappedComponent {...props} />;
  };
};
