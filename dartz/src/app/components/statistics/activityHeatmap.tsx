"use client";

import React, { memo, useEffect, useRef } from "react";
import CalendarHeatmap from "react-calendar-heatmap";
import { Tooltip } from "react-tooltip";
import { ActivityDay } from "@/app/utils/types";
import styles from "../../styles/statistics.module.scss";

/** Memoised: a year is 365 cells, and the profile page re-renders on every keystroke in the bio. */
export default memo(function ActivityHeatmap({ activity }: { activity: ActivityDay[] }) {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setFullYear(startDate.getFullYear() - 1);

  // Where the year does not fit, start at today instead of a year ago.
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (container.current) container.current.scrollLeft = container.current.scrollWidth;
  }, []);

  return (
    <div ref={container} className={styles.heatmapContainer}>
      <div className={styles.heatmapYear}>
        <CalendarHeatmap
          startDate={startDate}
          endDate={endDate}
          values={activity}
          classForValue={(value: any) => {
            if (!value || value.count === 0) return "heatmap-empty";
            if (value.count <= 1) return "heatmap-l1";
            if (value.count <= 3) return "heatmap-l2";
            if (value.count <= 5) return "heatmap-l3";
            return "heatmap-l4";
          }}
          tooltipDataAttrs={(value: any) => {
            if (!value || !value.date) return { "data-tooltip-id": "heatmap-tip", "data-tooltip-content": "No matches" } as any;
            const d = new Date(value.date + "T00:00:00");
            const formatted = d.toLocaleDateString("en-GB", {
              weekday: "long",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            });
            return {
              "data-tooltip-id": "heatmap-tip",
              "data-tooltip-content": `${formatted}: ${value.count} match${value.count !== 1 ? "es" : ""}`,
            } as any;
          }}
          showWeekdayLabels
          gutterSize={3}
        />
      </div>
      <Tooltip id="heatmap-tip" />
    </div>
  );
});
