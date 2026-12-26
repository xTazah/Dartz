import { CoachTips } from "../../components/coach/types";
import { Query } from "./queryCache";
import TrainingService from "./trainingService";

const trainingService = new TrainingService();

/** Under `stats/`, so it is reloaded after a match like the other statistics. */
export const coachQuery = (userId: number): Query<CoachTips> => ({
  key: `stats/${userId}/coach`,
  staleTime: 30_000,
  fetch: async () => (await trainingService.getTips()).data,
});
