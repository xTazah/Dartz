"use client";

import React, { useContext, useEffect, useState } from "react";
import { UserContext } from "@/app/components/userProvider/userProvider";
import DrillRunner from "@/app/components/training/drillRunner";
import Overview from "@/app/components/training/overview";
import { DrillSpec } from "@/app/gameLogic/training";
import { coachQuery } from "@/app/services/backend/coachQueries";
import { trainingResultsQuery } from "@/app/services/backend/trainingQueries";
import { useQuery } from "@/app/services/backend/useQuery";

export default function TrainingPage() {
  const userId = useContext(UserContext)?.user?.id;
  const tips = useQuery(userId ? coachQuery(userId) : null);
  const results = useQuery(userId ? trainingResultsQuery(userId) : null);
  // The drills being run one after the other; null shows the overview.
  const [session, setSession] = useState<{ specs: DrillSpec[]; index: number } | null>(null);

  // Braces matter: some browsers return a promise, which is not a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [session]);

  if (!session) {
    return (
      <Overview
        tips={tips.data}
        tipsLoading={tips.loading}
        results={results.data}
        resultsFailed={results.error !== undefined}
        onStart={(specs) => setSession({ specs, index: 0 })}
      />
    );
  }

  const { specs, index } = session;
  const last = index === specs.length - 1;
  return (
    <DrillRunner
      key={index}
      spec={specs[index]}
      step={specs.length > 1 ? `Drill ${index + 1} of ${specs.length}` : undefined}
      nextLabel={last ? "Done" : "Next drill"}
      onNext={() => setSession(last ? null : { specs, index: index + 1 })}
      onQuit={() => setSession(null)}
    />
  );
}
